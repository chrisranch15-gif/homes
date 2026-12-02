/* ============================================================
   DURABLE SAVES, v2 (Dec 2, 2026). Founder's mandate: "I should never have to wonder whether something I entered, approved, corrected or
   created will still be there tomorrow." Reviewed by ChatGPT (homes#2, round 1): no fuzzy matching, unknown is never treated as absent,
   nothing is written twice, a newer edit is never overwritten, nothing is evicted.
   Shared by the Office and the Desk. Only Google Sheets append_values / update_values go through here.

   Every write is first kept on this device (before any network call), then:
   APPEND  1. count the tab's rows (the "base"). If that read fails, nothing has been written: it stays kept, untried.
           2. write. A confirmed answer (rows written / engine ok) means saved.
           3. otherwise look only BELOW the base for the exact rows, compared by type (dates, numbers and text normalized, nothing
              skipped). Found: saved. Read failed: UNKNOWN, so never written again until a later read can tell. Not found: written once more.
   UPDATE  1. read the cells first (the "before"). If they already hold the new values: saved. If the read fails: kept, untried.
           2. write; confirmed means saved.
           3. otherwise, and on every later retry, read again: new values there = saved; still the "before" = write again;
              anything else = someone changed it since. That's a CONFLICT: never overwritten, kept, and shown to Chris.
   Kept writes retry in order every minute and on every open, one browser tab at a time. A device that can't keep a copy (storage full
   or blocked) says so plainly instead of claiming it's kept.
   ============================================================ */
const Durable = (function () {
  const KEY = 'ranch.outbox.v2';
  let raw = null, onChange = null, enabled = () => true, connected = () => true, timer = null, busy = false, cannotKeep = false, mem = null;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function load() { if (mem) return mem.slice(); try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } }
  function keep(list) {   // true only if the list is really stored on this device
    let ok = true;
    try { localStorage.setItem(KEY, JSON.stringify(list)); mem = null; cannotKeep = false; } catch (e) { mem = list.slice(); cannotKeep = true; ok = false; }
    try { (onChange || bar)(list.filter(x => x.state !== 'conflict').length, list.filter(x => x.state === 'conflict').length); } catch (e) {}
    return ok;
  }
  const put = item => keep(load().filter(x => x.id !== item.id).concat([item]));
  const drop = id => keep(load().filter(x => x.id !== id));
  const isWrite = (server, name) => server === 'Google Sheets' && (name === 'append_values' || name === 'update_values');
  const confirmed = res => { const s = JSON.stringify(res == null ? {} : res); return /"updatedRows"\s*:\s*[1-9]/.test(s) || /"updatedCells"\s*:\s*[1-9]/.test(s) || /"ok"\s*:\s*true/.test(s); };
  const tabOf = range => String(range || '').split('!')[0].replace(/^'|'$/g, '').replace(/''/g, "'");
  const quote = t => "'" + t.replace(/'/g, "''") + "'";

  // ---- typed comparison: how the Sheet shows a value vs how we wrote it ----
  function dateKey(s) {
    const p = n => ('0' + n).slice(-2);
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::\d{2})?)?$/);
    if (m) return m[1] + '-' + p(m[2]) + '-' + p(m[3]) + (m[4] != null ? ' ' + p(m[4]) + ':' + m[5] : '');
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?)?$/i);
    if (!m) return null;
    let h = m[4] == null ? null : Number(m[4]);
    if (h != null && m[6]) { if (/pm/i.test(m[6]) && h < 12) h += 12; if (/am/i.test(m[6]) && h === 12) h = 0; }
    return m[3] + '-' + p(m[1]) + '-' + p(m[2]) + (h != null ? ' ' + p(h) + ':' + m[5] : '');
  }
  function norm(v) {
    let s = String(v == null ? '' : v).trim();
    if (s.charAt(0) === "'") s = s.slice(1);                     // a leading apostrophe only tells the Sheet "this is text"
    if (s === '') return '';
    const d = dateKey(s); if (d) return 'D' + d;
    const n = s.replace(/[$,\s]/g, ''); if (/^-?\d+(\.\d+)?%?$/.test(n)) return 'N' + parseFloat(n) + (/%$/.test(n) ? '%' : '');
    if (/^(true|false)$/i.test(s)) return 'B' + s.toLowerCase();
    return 'S' + s.replace(/\r\n/g, '\n');
  }
  const cellEq = (have, want) => { const w = String(want == null ? '' : want); if (/^=/.test(w)) return true; return norm(have) === norm(w); };   // a formula's result can't be predicted
  const rowEq = (have, want) => { const n = Math.max((have || []).length, (want || []).length); for (let i = 0; i < n; i++) if (!cellEq((have || [])[i], (want || [])[i])) return false; return true; };
  const blockEq = (have, want) => want.every((r, i) => rowEq((have || [])[i] || [], r));

  async function read(sheet, range) { try { const r = await raw('Google Sheets', 'get_values', { spreadsheetId: sheet, range }); if (!r || !Array.isArray(r.values) && r.values !== undefined) return { ok: false }; return { ok: true, values: (r && r.values) || [] }; } catch (e) { return { ok: false }; } }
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
  async function landedAppend(it) {   // 'yes' | 'no' | 'unknown', looking only at rows added after the base
    const want = it.input.values, r = await read(it.sheet, quote(it.tab) + '!A' + (it.base + 1) + ':AZ' + (it.base + 400));
    if (!r.ok) return 'unknown';
    const have = r.values; for (let i = 0; i + want.length <= have.length; i++) if (blockEq(have.slice(i, i + want.length), want)) return 'yes';
    return 'no';
  }
  async function updateState(it) {   // 'done' | 'before' | 'conflict' | 'unknown'
    const want = it.input.values, sp = span(it.input.range, want), r = await read(it.sheet, sp.range);
    if (!r.ok) return 'unknown';
    const now = pad(r.values, want.length, sp.cols);
    if (blockEq(now, want)) return 'done';
    if (blockEq(now, it.before)) return 'before';
    return 'conflict';
  }
  async function send(it) { try { return confirmed(await raw(it.server, it.name, it.input)); } catch (e) { return false; } }

  // One pass at one kept write: 'saved' | 'kept' | 'unknown' | 'conflict'.
  async function step(it) {
    if (it.name === 'append_values') {
      if (it.base == null) { const b = await rowCount(it.sheet, it.tab); if (b == null) return 'kept'; it.base = b; put(it); if (await send(it)) return 'saved'; }
      for (let tries = 0; tries < 2; tries++) {
        await sleep(600 * (tries + 1));
        const s = await landedAppend(it); if (s === 'yes') return 'saved'; if (s === 'unknown') return 'unknown';
        if (await send(it)) return 'saved';
      }
      return 'kept';
    }
    if (it.before == null) {
      const want = it.input.values, sp = span(it.input.range, want), r = await read(it.sheet, sp.range);
      if (!r.ok) return 'kept';
      it.before = pad(r.values, want.length, sp.cols); put(it);
      if (blockEq(it.before, want)) return 'saved';
      if (await send(it)) return 'saved';
    }
    for (let tries = 0; tries < 2; tries++) {
      await sleep(600 * (tries + 1));
      const s = await updateState(it); if (s === 'done') return 'saved'; if (s !== 'before') return s;
      if (await send(it)) return 'saved';
    }
    return 'kept';
  }
  function settle(it, how) { if (how === 'saved') { drop(it.id); return true; } if (how === 'conflict') { it.state = 'conflict'; put(it); } return false; }
  async function withLock(fn) {   // one browser tab at a time works the list
    if (typeof navigator !== 'undefined' && navigator.locks && navigator.locks.request) return navigator.locks.request('ranch-outbox', () => fn());
    return fn();
  }
  async function call(server, name, input) {
    if (!raw) throw new Error('Saving isn’t ready yet. Try again in a moment.');
    if (!isWrite(server, name) || !enabled()) return raw(server, name, input);   // reads, and anyone who isn't Chris: straight through
    const it = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), at: Date.now(), server, name, input, tab: tabOf(input.range), sheet: input.spreadsheetId, base: null, before: null, state: 'pending' };
    const kept = put(it);   // kept on this device BEFORE anything goes over the network
    if (connected()) {
      const how = await withLock(() => step(it)).catch(() => 'unknown');
      if (settle(it, how)) return { ok: true, saved: true };
      if (how === 'conflict') { const e = new Error('Not saved: this was changed somewhere else since. Your version is kept for you to look at.'); e.conflict = true; throw e; }
    }
    const e = new Error(kept ? 'Not saved yet. It’s kept on this device and will keep trying.' : 'Not saved, and this device couldn’t keep a copy. Please try again.'); e.queued = kept; throw e;
  }
  async function flush() {
    const open = () => load().filter(x => x.state !== 'conflict').length;
    if (busy || !raw || !enabled() || !connected()) return open();
    busy = true;
    try { await withLock(async () => {
      for (const it of load().filter(x => x.state !== 'conflict')) {
        const how = await step(it).catch(() => 'unknown');
        if (!settle(it, how) && how !== 'conflict') break;   // keep order: stop at the first one that still can't be settled
      } }); }
    finally { busy = false; }
    return open();
  }
  const forget = id => drop(id);   // only from the "needs a look" card, after Chris has seen it

  // The bar: shows only while something is kept or in conflict. Never says "saved" unless the Sheet confirmed it. No pop-up dialogs.
  function bar(n, c) {
    if (typeof document === 'undefined' || !document.body) return;
    let el = document.getElementById('savebar');
    if (!n && !c && !cannotKeep) { if (el) el.remove(); return; }
    const btn = (a, t) => '<button type="button" data-a="' + a + '" style="all:unset;cursor:pointer;text-decoration:underline">' + t + '</button>';
    if (!el) { el = document.createElement('div'); el.id = 'savebar'; el.setAttribute('role', 'alert');
      el.setAttribute('style', 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom));z-index:60;max-width:calc(100vw - 24px);display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:center;padding:10px 16px;border-radius:22px;background:#7A2E1F;color:#FBF7F2;font:500 14px Inter,system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.25)');
      el.addEventListener('click', e => { const a = e.target.dataset.a; if (!a) return;
        const c = load().filter(x => x.state === 'conflict')[0];
        if (a === 'retry') { e.target.textContent = 'Saving…'; flush(); }
        if (a === 'look' && c) { const text = c.tab + ': ' + c.input.values.map(r => r.join(' | ')).join(' / ');
          try { navigator.clipboard.writeText(text); } catch (x) {}
          el.innerHTML = '<span style="white-space:normal;max-width:520px">Not saved, because ' + c.tab.replace(/</g, '&lt;') + ' changed since. Your version (copied): ' + text.slice(0, 300).replace(/</g, '&lt;') + '</span>' + btn('clear', 'I’ve handled it') + btn('keep', 'Keep it'); }
        if (a === 'clear' && c) forget(c.id);
        if (a === 'keep') keep(load()); });
      document.body.appendChild(el); }
    const parts = [];
    if (n) parts.push('<span>' + n + ' change' + (n > 1 ? 's' : '') + ' not saved yet</span>' + btn('retry', 'Retry'));
    if (c) parts.push('<span>' + c + ' change' + (c > 1 ? 's' : '') + ' need' + (c > 1 ? '' : 's') + ' a look</span>' + btn('look', 'Look'));
    if (cannotKeep) parts.push('<span>This device can’t keep unsaved changes</span>');
    el.innerHTML = parts.join('<span aria-hidden="true">·</span>');
  }
  function start(rawCall, changed, isEnabled, isConnected) {
    raw = rawCall; onChange = changed || null; enabled = isEnabled || enabled; connected = isConnected || connected;
    keep(load());
    if (!timer) timer = setInterval(() => { if (load().length) flush(); }, 60000);
    if (load().length) setTimeout(flush, 1500);
  }
  return { start, call, flush, bar, forget, waiting: () => load(), count: () => load().filter(x => x.state !== 'conflict').length, _norm: norm, _rowEq: rowEq };
})();
if (typeof module !== 'undefined') module.exports = Durable;
