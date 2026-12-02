/* ============================================================
   DURABLE SAVES, v3 (Dec 2, 2026). Founder's mandate: "I should never have to wonder whether something I entered, approved, corrected or
   created will still be there tomorrow." Reviewed by ChatGPT (homes#2, rounds 1 and 2).
   Shared by the Office and the Desk. Only Google Sheets append_values / update_values go through here.

   What this promises, and what it doesn't:
   - Nothing Chris saves disappears quietly. Every write is kept on this device before any network call, and stays visible until the
     Sheet confirms it or Chris decides.
   - A write is sent AUTOMATICALLY at most once. It is retried automatically only while it has provably never been sent (the read it needs
     first failed, or the device was offline). Once a send was attempted and the answer wasn't a valid receipt, it is never re-sent on its
     own: either a strict read-back proves it landed, or it becomes "uncertain" and Chris chooses "It's in the Sheet" or "Send it again".
   - NOT exactly-once across devices. The Google Sheets connector has no server-side operation ID or compare-and-set, so two devices (or
     a person editing the Sheet) can still race between our read and our write. Updates check the cells' "before" value first and never
     overwrite a change they can see; they can't stop a change made in the same instant. A server-side operation ledger would need every
     writer to go through the engine; that is an infrastructure decision for Chris, not something this file claims.

   APPEND  1. count the tab's rows (base). Read fails: kept, never sent, retried later.
           2. mark "sending" ON THIS DEVICE FIRST (if the device can't store that, nothing is sent), then send once.
           3. valid receipt (exactly the rows asked for) = saved. Otherwise: saved only if the tab now has exactly base + n rows and those
              rows equal ours cell for cell; anything else = uncertain, shown to Chris.
   UPDATE  1. read the cells (before). Read fails: kept, never sent. Already the new values: saved without sending.
           2. mark "sending" first, then send once.
           3. valid receipt = saved. Otherwise read back: new values = saved; still "before" = uncertain (the write may yet land);
              anything else = conflict (someone changed it): never overwritten, shown to Chris.
   A page that closes mid-send comes back with that write as "uncertain", never re-sent blindly.
   One browser tab at a time works the list, and the whole load / send / settle cycle runs inside that lock. Writes to a tab wait behind
   any earlier unsettled write to the same tab, so a later change never overtakes an earlier one.
   ============================================================ */
const Durable = (function () {
  const KEY = 'ranch.outbox.v3';
  let raw = null, onChange = null, enabled = () => true, connected = () => true, timer = null, cannotKeep = false, mem = null, scope = '';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function loadAll() { if (mem) return mem.slice(); try { const l = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
  const mine = x => (x.scope || '') === scope;
  const load = () => loadAll().filter(mine);
  function show() { const l = load(); try { (onChange || bar)(l.filter(x => x.state === 'pending').length, l.filter(x => x.state === 'uncertain' || x.state === 'conflict').length); } catch (e) {} }
  function keepAll(list) {   // true only if the list is really stored on this device
    let ok = true;
    try { localStorage.setItem(KEY, JSON.stringify(list)); mem = null; cannotKeep = false; } catch (e) { mem = list.slice(); cannotKeep = true; ok = false; }
    show(); return ok;
  }
  // Replace in place, so an item keeps its place in line; new items go to the end.
  const put = item => { const l = loadAll(), i = l.findIndex(x => x.id === item.id); if (i >= 0) l[i] = item; else l.push(item); return keepAll(l); };
  const drop = id => keepAll(loadAll().filter(x => x.id !== id));
  const fresh = id => loadAll().find(x => x.id === id) || null;
  const isWrite = (server, name) => server === 'Google Sheets' && (name === 'append_values' || name === 'update_values');
  const tabOf = range => String(range || '').split('!')[0].replace(/^'|'$/g, '').replace(/''/g, "'");
  const quote = t => "'" + t.replace(/'/g, "''") + "'";

  // ---- receipts: only an exact, recognized answer counts ----
  function receipt(res, it) {
    if (!res || typeof res !== 'object' || res.error || res.isError) return false;
    const n = it.input.values.length;
    if (res.ok === true && Object.keys(res).length === 1) return true;   // the engine: the write ran synchronously in Apps Script or it threw
    const u = it.name === 'append_values' ? res.updates : res;
    return !!u && typeof u === 'object' && u.updatedRows === n;
  }

  // ---- strict comparison: how the Sheet shows a value vs how we wrote it. Unsure = not equal. ----
  function dateKey(s) {
    const p = n => ('0' + n).slice(-2);
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/), h, mi, se;
    if (m) { h = m[4]; mi = m[5]; se = m[6]; }
    else {
      m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i);
      if (!m) return null;
      const y = m[3]; m = [m[0], y, m[1], m[2], m[4], m[5], m[6], m[7]];
      h = m[4]; mi = m[5]; se = m[6];
      if (h != null && m[7]) { h = Number(h); if (/pm/i.test(m[7]) && h < 12) h += 12; if (/am/i.test(m[7]) && h === 12) h = 0; }
    }
    return m[1] + '-' + p(m[2]) + '-' + p(m[3]) + (h != null ? ' ' + p(h) + ':' + mi + ':' + (se || '00') : '');
  }
  function norm(v) {
    let s = String(v == null ? '' : v).trim();
    if (s.charAt(0) === "'") return 'S' + s.slice(1);                   // forced text stays text: '001 is not 1
    if (s === '') return '';
    const d = dateKey(s); if (d) return 'D' + d;
    if (/^-?0\d/.test(s)) return 'S' + s;                                // leading zeros are an identifier, not a number
    const m = /^(-)?\$?((?:\d{1,3}(?:,\d{3})+)|\d+)(\.\d+)?(%)?$/.exec(s);  // plain or correctly grouped numbers only
    if (m) return 'N' + (m[1] || '') + parseFloat(m[2].replace(/,/g, '') + (m[3] || '')) + (m[4] || '');
    if (/^(true|false)$/i.test(s)) return 'B' + s.toLowerCase();
    return 'S' + s.replace(/\r\n/g, '\n');
  }
  const hasFormula = rows => rows.some(r => r.some(c => /^=/.test(String(c == null ? '' : c))));   // a formula's result can't be predicted, so read-back can't prove it
  const cellEq = (have, want) => norm(have) === norm(want);
  const rowEq = (have, want) => { const n = Math.max((have || []).length, (want || []).length); for (let i = 0; i < n; i++) if (!cellEq((have || [])[i], (want || [])[i])) return false; return true; };
  const blockEq = (have, want) => want.length === (have || []).length && want.every((r, i) => rowEq(have[i] || [], r));

  // ---- reads: a reply only counts if it has the right shape ----
  async function read(sheet, range) {
    try {
      const r = await raw('Google Sheets', 'get_values', { spreadsheetId: sheet, range });
      if (!r || typeof r !== 'object' || Array.isArray(r) || r.error || r.isError) return { ok: false };
      if (Array.isArray(r.values) && r.values.every(Array.isArray)) return { ok: true, values: r.values };
      if (r.values === undefined && typeof r.range === 'string') return { ok: true, values: [] };   // the Sheets API leaves out values for empty cells
      return { ok: false };
    } catch (e) { return { ok: false }; }
  }
  async function rowCount(sheet, tab) { const r = await read(sheet, quote(tab) + '!A:A'); return r.ok ? r.values.length : null; }
  const colNum = s => s.toUpperCase().split('').reduce((x, c) => x * 26 + c.charCodeAt(0) - 64, 0);
  const colName = n => { let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
  function span(range, want) {   // exactly the cells an update covers: 'Tab'!B5 + 2x3 values -> 'Tab'!B5:D6
    const i = String(range).lastIndexOf('!'), t = String(range).slice(0, i), a = String(range).slice(i + 1), m = /^([A-Z]+)(\d+)/i.exec(a);
    const cols = Math.max.apply(null, want.map(r => r.length));
    if (!m) return { range, cols };
    return { range: t + '!' + m[1].toUpperCase() + m[2] + ':' + colName(colNum(m[1]) + cols - 1) + (Number(m[2]) + want.length - 1), cols };
  }
  const pad = (rows, n, cols) => Array.from({ length: n }, (_, i) => { const r = (rows[i] || []).slice(0, cols); while (r.length < cols) r.push(''); return r; });

  async function appendLanded(it) {   // strict: the tab grew by exactly our rows, and they are ours cell for cell
    const want = it.input.values;
    if (hasFormula(want)) return false;
    const n = await rowCount(it.sheet, it.tab); if (n !== it.base + want.length) return false;
    const cols = Math.max.apply(null, want.map(r => r.length));
    const r = await read(it.sheet, quote(it.tab) + '!A' + (it.base + 1) + ':' + colName(Math.max(cols, 1) + 5) + (it.base + want.length));
    return r.ok && blockEq(pad(r.values, want.length, cols + 5).map(x => x.slice(0, cols)), want) &&
      r.values.every(x => x.slice(cols).every(c => String(c) === ''));
  }
  async function updateState(it) {   // 'done' | 'before' | 'conflict' | 'unknown'
    const want = it.input.values, sp = span(it.input.range, want), r = await read(it.sheet, sp.range);
    if (!r.ok || hasFormula(want)) return 'unknown';
    const now = pad(r.values, want.length, sp.cols);
    if (blockEq(now, want)) return 'done';
    if (blockEq(now, it.before)) return 'before';
    return 'conflict';
  }
  async function send(it) { try { return receipt(await raw(it.server, it.name, it.input), it); } catch (e) { return false; } }
  function mark(it, state) { it.state = state; return put(it); }   // false = this device couldn't store it

  // One pass at one pending write: 'saved' | 'kept' (never sent) | 'uncertain' | 'conflict'.
  async function step(it) {
    if (it.name === 'append_values') {
      const b = await rowCount(it.sheet, it.tab); if (b == null) return 'kept';
      it.base = b;
      if (!mark(it, 'sending')) { it.base = null; mark(it, 'pending'); return 'kept'; }   // can't record that we're sending: don't send
      if (await send(it)) return 'saved';
      await sleep(600);
      return (await appendLanded(it)) ? 'saved' : 'uncertain';
    }
    const want = it.input.values, sp = span(it.input.range, want), r = await read(it.sheet, sp.range);
    if (!r.ok) return 'kept';
    it.before = pad(r.values, want.length, sp.cols);
    if (!hasFormula(want) && blockEq(it.before, want)) return 'saved';
    if (!mark(it, 'sending')) { it.before = null; mark(it, 'pending'); return 'kept'; }
    if (await send(it)) return 'saved';
    await sleep(600);
    const s = await updateState(it);
    return s === 'done' ? 'saved' : s === 'conflict' ? 'conflict' : 'uncertain';
  }
  function settle(it, how) {   // the stored state always matches what happened
    if (how === 'saved') return drop(it.id), 'saved';
    if (how === 'kept') { it.state = 'pending'; it.base = null; it.before = null; put(it); return 'kept'; }
    it.state = how; put(it); return how;
  }
  let chain = Promise.resolve();
  function withLock(fn) {   // one at a time in this page (a promise chain), and one browser tab at a time (Web Locks, where the browser has them)
    const cross = () => (typeof navigator !== 'undefined' && navigator.locks && navigator.locks.request) ? navigator.locks.request('ranch-outbox', () => fn()) : fn();
    const run = chain.then(cross, cross); chain = run.catch(() => {}); return run;
  }
  // Works the list in order, inside the lock. A tab with an unsettled earlier write is blocked: later writes to it wait their turn.
  // Returns what happened to each id it touched.
  async function work(onlyUpTo) {
    const out = {};
    await withLock(async () => {
      const blocked = new Set();
      for (const id of load().map(x => x.id)) {
        const it = fresh(id); if (!it || !mine(it)) continue;
        const key = it.sheet + '\u0001' + it.tab;
        if (it.state !== 'pending' || blocked.has(key)) { blocked.add(key); if (id === onlyUpTo) break; continue; }
        if (!connected()) { blocked.add(key); out[id] = 'kept'; if (id === onlyUpTo) break; continue; }
        const how = await step(it).catch(() => it.state === 'sending' ? 'uncertain' : 'kept');
        out[id] = settle(it, how);
        if (out[id] !== 'saved') blocked.add(key);
        if (id === onlyUpTo) break;
      }
    });
    return out;
  }
  async function call(server, name, input) {
    if (!raw) throw new Error('Saving isn’t ready yet. Try again in a moment.');
    if (!isWrite(server, name) || !enabled()) return raw(server, name, input);   // reads, and anyone who isn't Chris: straight through
    const it = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), at: Date.now(), scope, server, name, input, tab: tabOf(input.range), sheet: input.spreadsheetId, base: null, before: null, state: 'pending' };
    if (!put(it)) {   // couldn't keep a copy: don't pretend it's kept, and don't leave a phantom in memory
      if (mem) mem = mem.filter(x => x.id !== it.id); cannotKeep = true; show();
      const e = new Error('Not saved, and this device couldn’t keep a copy. Please try again.'); e.queued = false; throw e;
    }
    const how = (await work(it.id).catch(() => ({})))[it.id] || 'kept';
    if (how === 'saved') return { ok: true, saved: true };
    const kept = !!fresh(it.id) && !mem;
    if (how === 'conflict') { const e = new Error('Not saved: this was changed somewhere else since. Your version is kept for you to look at.'); e.conflict = true; e.queued = kept; throw e; }
    if (how === 'uncertain') { const e = new Error('I couldn’t confirm this saved. It’s kept for you to check before anything is sent again.'); e.uncertain = true; e.queued = kept; throw e; }
    const e = new Error(kept ? 'Not saved yet. It’s kept on this device and will keep trying.' : 'Not saved, and this device couldn’t keep a copy. Please try again.'); e.queued = kept; throw e;
  }
  let busy = false;
  async function flush() {
    const open = () => load().filter(x => x.state === 'pending').length;
    if (busy || !raw || !enabled() || !connected()) return open();
    busy = true;
    try { await work(null); } catch (e) {} finally { busy = false; }
    return open();
  }
  const forget = id => drop(id);   // "It's in the Sheet" / "I've handled it", only after Chris has looked
  function again(id) {             // "Send it again": Chris's explicit choice for an uncertain write
    const it = fresh(id); if (!it || it.state !== 'uncertain') return false;
    it.state = 'pending'; it.base = null; it.before = null; it.retriedByChris = Date.now(); put(it); flush(); return true;
  }

  // The bar: shows only while something is kept or needs a look. Never says "saved" unless the Sheet confirmed it. No pop-up dialogs.
  function bar(n, c) {
    if (typeof document === 'undefined' || !document.body) return;
    let el = document.getElementById('savebar');
    if (!n && !c && !cannotKeep) { if (el) el.remove(); return; }
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const btn = (a, t) => '<button type="button" data-a="' + a + '" style="all:unset;cursor:pointer;text-decoration:underline">' + t + '</button>';
    if (!el) { el = document.createElement('div'); el.id = 'savebar'; el.setAttribute('role', 'alert');
      el.setAttribute('style', 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom));z-index:60;max-width:calc(100vw - 24px);display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:center;padding:10px 16px;border-radius:22px;background:#7A2E1F;color:#FBF7F2;font:500 14px Inter,system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.25)');
      el.addEventListener('click', e => { const a = e.target.dataset.a; if (!a) return;
        const c = load().filter(x => x.state !== 'pending')[0];
        if (a === 'retry') { e.target.textContent = 'Saving…'; flush(); }
        if (a === 'look' && c) { const text = c.tab + ': ' + c.input.values.map(r => r.join(' | ')).join(' / ');
          try { navigator.clipboard.writeText(text); } catch (x) {}
          const why = c.state === 'conflict' ? 'Not saved, because ' + esc(c.tab) + ' changed since.' : 'I couldn’t confirm this reached ' + esc(c.tab) + '. Please check the Sheet before sending it again.';
          el.innerHTML = '<span style="white-space:normal;max-width:520px">' + why + ' Your version (copied): ' + esc(text.slice(0, 300)) + '</span>' +
            (c.state === 'conflict' ? btn('clear', 'I’ve handled it') : btn('clear', 'It’s in the Sheet') + btn('again', 'Send it again')) + btn('keep', 'Later'); }
        if (a === 'clear' && c) forget(c.id);
        if (a === 'again' && c) again(c.id);
        if (a === 'keep') show(); });
      document.body.appendChild(el); }
    const parts = [];
    if (n) parts.push('<span>' + n + ' change' + (n > 1 ? 's' : '') + ' not saved yet</span>' + btn('retry', 'Retry'));
    if (c) parts.push('<span>' + c + ' change' + (c > 1 ? 's' : '') + ' need' + (c > 1 ? '' : 's') + ' a look</span>' + btn('look', 'Look'));
    if (cannotKeep) parts.push('<span>This device can’t keep unsaved changes</span>');
    el.innerHTML = parts.join('<span aria-hidden="true">·</span>');
  }
  function start(rawCall, changed, isEnabled, isConnected, scopeName) {
    raw = rawCall; onChange = changed || null; enabled = isEnabled || enabled; connected = isConnected || connected; scope = String(scopeName || '');
    // A page that closed mid-send: that write may or may not have landed. Never re-send it blindly.
    const l = loadAll(); let moved = false; l.forEach(x => { if (mine(x) && x.state === 'sending') { x.state = 'uncertain'; moved = true; } });
    if (moved) keepAll(l); else show();
    if (!timer) timer = setInterval(() => { if (load().some(x => x.state === 'pending')) flush(); }, 60000);
    if (load().some(x => x.state === 'pending')) setTimeout(flush, 1500);
  }
  return { start, call, flush, bar, forget, again, waiting: () => load(), count: () => load().filter(x => x.state === 'pending').length, _norm: norm, _rowEq: rowEq };
})();
if (typeof module !== 'undefined') module.exports = Durable;
