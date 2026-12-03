/* ============================================================
   DURABLE SAVES, v4 (Dec 3, 2026). Founder's mandate: "I should never have to wonder whether something I entered, approved, corrected or
   created will still be there tomorrow." Shared by the Office and the Desk. Reviewed in homes#2 (three rounds); v4 answers the Dec 2 verdict.

   Two ways out, one promise (nothing is lost quietly; nothing is applied twice; nothing newer is overwritten):
   1. THE SAVE PATH (preferred; office.ranchpnw.com and its Desk today, every writer at cutover). Writes go to the engine's one save endpoint
      (saveEndpoint_ in Code.gs; source/design/save-path.md). Each kept change carries an operation ID made when Chris made the change, and
      the revision (or, for an old-style cell write, the cell values) he was looking at. The SERVER checks the key, takes the lock, compares,
      writes once and returns a receipt. Sending the same operation again is always safe (the server answers with the first receipt), so these
      are retried automatically until the server gives a definite answer. A conflict comes back with the newer version; nothing is
      overwritten, and this file never decides what is "newer".
   2. THE SHEETS CONNECTOR (the claude.ai copies until they move to the save path). No server-side operation ID exists there, so:
      sent automatically at most once; an update's "before" is read WHEN CHRIS MAKES THE CHANGE and never re-read later (a stale queued edit
      can't overwrite a newer one; "Send it again" keeps the original baseline); an append that wasn't confirmed is never "proved" by
      reading rows back (another writer's identical row could fool it), it goes to Chris. Automatic retries of these only with Web Locks.

   Storage: each kept change is its own localStorage key (ranch.outbox.v4.<id>), so two tabs never overwrite each other's list. Every
   change to it happens inside the lock (one in this page; Web Locks across tabs where the browser has them). The lock is never held
   while a change is on the network: a change is "claimed" by this tab with a lease under the lock, sent with the lock released (so a new
   change Chris makes is kept at once, never stuck behind a slow send), then settled under the lock again. Another tab, or a page
   starting up, leaves a claimed change alone until its lease runs out. If the device can't store a change, nothing is sent and the
   caller is told plainly; nothing is kept only in memory.

   Who: nothing is sent, retried or shown until signIn() names a principal the server verified (the Office's ping) or claude.ai verified
   (its own sign-in). Each change is bound to that principal and only ever sent or shown for it. With a sign-in secret (the office
   password), the change's content is sealed with a key derived from it (AES-GCM): after sign-out, or for anyone else on a shared device,
   it is unreadable, and it opens again when the same person signs back in.
   ============================================================ */
const Durable = (function () {
  const MAILBOX = { deskState: 1 };   // the only record type the Desk sends through the Save requests mailbox (the engine's mailbox allowlist: SAVE_MAILBOX_OPTIONS / saveMailboxRule_ in Code.gs; deskState under every option)
  const PRE = 'ranch.outbox.v4.', LEASE = 120000, me = Math.random().toString(36).slice(2, 10);
  let raw = null, engine = null, mbox = null, onChange = null, enabled = () => true, connected = () => true, scope = '', who = null, aes = null, timer = null, cannotKeep = false, sealedAway = 0, seq = 0;
  const now = () => Date.now();
  const hasLocks = () => typeof navigator !== 'undefined' && !!(navigator.locks && navigator.locks.request);
  const isWrite = (server, name) => server === 'Google Sheets' && (name === 'append_values' || name === 'update_values');
  const tabOf = range => String(range || '').split('!')[0].replace(/^'|'$/g, '').replace(/''/g, "'");
  const quote = t => "'" + t.replace(/'/g, "''") + "'";
  const newOp = () => { const a = new Uint8Array(12); try { crypto.getRandomValues(a); } catch (e) { for (let i = 0; i < 12; i++) a[i] = Math.floor(Math.random() * 256); } return 'op' + Array.from(a, b => ('0' + b.toString(16)).slice(-2)).join(''); };

  // ---- storage: one key per change; failures are reported, never papered over ----
  function list() {   // every change on this device, oldest first (throws if storage can't be read)
    const out = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf(PRE) === 0) { try { const x = JSON.parse(localStorage.getItem(k)); if (x && x.id) out.push(x); } catch (e) {} } }
    return out.sort((a, b) => a.at - b.at || a.seq - b.seq || (a.id < b.id ? -1 : 1));
  }
  const get = id => { const s = localStorage.getItem(PRE + id); return s ? JSON.parse(s) : null; };
  function put(it) { try { localStorage.setItem(PRE + it.id, JSON.stringify(it)); cannotKeep = false; return true; } catch (e) { cannotKeep = true; return false; } }
  function drop(id) { try { localStorage.removeItem(PRE + id); return true; } catch (e) { return false; } }
  const mine = x => who && x.principal === who.principal && (x.scope || '') === scope;
  const safeList = () => { try { return list(); } catch (e) { cannotKeep = true; return []; } };
  const waitingStates = { pending: 1, claimed: 1, sending: 1 };
  function expire() {   // a tab that stopped while working a change: once its lease runs out, a claimed change was never sent (pending again);
    // a "sending" one goes again through the engine (safe: same operation), or to Chris if it went through the connector. Inside the lock.
    safeList().filter(mine).forEach(x => { if ((x.state === 'claimed' || x.state === 'sending') && !(x.until > now())) {
      x.state = x.state === 'claimed' || x.kind === 'engine' ? 'pending' : 'uncertain'; delete x.owner; delete x.until; put(x); } });
  }
  function show() {
    const l = who ? safeList().filter(mine) : [];
    try { (onChange || bar)(l.filter(x => waitingStates[x.state]).length, l.filter(x => !waitingStates[x.state]).length); } catch (e) {}
  }

  // ---- sealing: content readable only with the signed-in person's secret ----
  const te = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null, td = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function deriveKey(secret, principal) {
    const s = crypto.subtle, base = await s.importKey('raw', te.encode(secret), 'PBKDF2', false, ['deriveKey']);
    return s.deriveKey({ name: 'PBKDF2', salt: te.encode('ranch.outbox|' + principal), iterations: 150000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function seal(it, body) {
    delete it.body; delete it.iv; delete it.ct;
    if (!aes) { it.body = body; return it; }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    it.iv = b64(iv); it.ct = b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, te.encode(JSON.stringify(body))))); return it;
  }
  async function open(it) {
    if (it.body) return it.body; if (!aes || !it.ct) return null;
    try { return JSON.parse(td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(it.iv) }, aes, unb64(it.ct)))); } catch (e) { return null; }
  }

  // ---- the lock: everything that reads-and-changes the kept changes runs inside it ----
  let chain = Promise.resolve();
  function withLock(fn) {
    const cross = () => hasLocks() ? navigator.locks.request('ranch-outbox', () => fn()) : fn();
    const run = chain.then(cross, cross); chain = run.catch(() => {}); return run;
  }
  async function claim(id) {   // take one change for this tab (lease); another tab's live claim is left alone
    const it = get(id); if (!it || !mine(it) || it.state !== 'pending') return null;
    it.state = 'claimed'; it.owner = me; it.until = now() + LEASE; if (!put(it)) return null;
    if (!hasLocks()) { await new Promise(r => setTimeout(r, 40)); const again = get(id); if (!again || again.owner !== me) return null; }   // best effort without Web Locks (sheet-kind changes aren't retried then)
    return it;
  }

  // ---- strict comparison of what the Sheet shows vs what we wrote (connector path only) ----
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
    if (s.charAt(0) === "'") return 'S' + s.slice(1);
    if (s === '') return '';
    const d = dateKey(s); if (d) return 'D' + d;
    if (/^-?0\d/.test(s)) return 'S' + s;
    const m = /^(-)?\$?((?:\d{1,3}(?:,\d{3})+)|\d+)(\.\d+)?(%)?$/.exec(s);
    if (m) return 'N' + (m[1] || '') + parseFloat(m[2].replace(/,/g, '') + (m[3] || '')) + (m[4] || '');
    if (/^(true|false)$/i.test(s)) return 'B' + s.toLowerCase();
    return 'S' + s.replace(/\r\n/g, '\n');
  }
  const hasFormula = rows => rows.some(r => r.some(c => /^=/.test(String(c == null ? '' : c))));
  const rowEq = (have, want) => { const n = Math.max((have || []).length, (want || []).length); for (let i = 0; i < n; i++) if (norm((have || [])[i]) !== norm((want || [])[i])) return false; return true; };
  const blockEq = (have, want) => want.length === (have || []).length && want.every((r, i) => rowEq(have[i] || [], r));
  async function read(sheet, range) {
    try {
      const r = await raw('Google Sheets', 'get_values', { spreadsheetId: sheet, range });
      if (!r || typeof r !== 'object' || Array.isArray(r) || r.error || r.isError) return { ok: false };
      if (Array.isArray(r.values) && r.values.every(Array.isArray)) return { ok: true, values: r.values };
      if (r.values === undefined && typeof r.range === 'string') return { ok: true, values: [] };
      return { ok: false };
    } catch (e) { return { ok: false }; }
  }
  const colNum = s => s.toUpperCase().split('').reduce((x, c) => x * 26 + c.charCodeAt(0) - 64, 0);
  const colName = n => { let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
  function span(range, want) {
    const i = String(range).lastIndexOf('!'), t = String(range).slice(0, i), a = String(range).slice(i + 1), m = /^([A-Z]+)(\d+)/i.exec(a);
    const cols = Math.max.apply(null, want.map(r => r.length));
    if (!m) return { range, cols, ok: false };
    return { range: t + '!' + m[1].toUpperCase() + m[2] + ':' + colName(colNum(m[1]) + cols - 1) + (Number(m[2]) + want.length - 1), cols, ok: true };
  }
  const pad = (rows, n, cols) => Array.from({ length: n }, (_, i) => { const r = (rows[i] || []).slice(0, cols).map(v => String(v == null ? '' : v)); while (r.length < cols) r.push(''); return r; });
  function receipt(res, n, name) {
    if (!res || typeof res !== 'object' || res.error || res.isError) return false;
    if (res.ok === true && Object.keys(res).length === 1) return true;
    const u = name === 'append_values' ? res.updates : res;
    return !!u && typeof u === 'object' && u.updatedRows === n;
  }

  // ---- one pass at one claimed change. Returns { how, current?, receipt? } ----
  async function stepEngine(it, body) {
    let res;
    try { res = await (engine || mbox)(Object.assign({ action: 'save', op: it.op }, body.req)); } catch (e) { return { how: 'kept' }; }   // network: same operation goes again later
    if (!res || typeof res !== 'object') return { how: 'kept' };
    if (res.ok === true && res.receipt && res.receipt.op === it.op) {
      let records = res.records;   // a replay (res.repeat) answers as committed then: only records still at that revision are shown; a newer one is read, never overwritten
      if (res.repeat) { const now = {}; (res.latest || []).forEach(l => { now[l.id] = l.revision; }); records = (records || []).filter(r => now[r.id] === r.revision && !r.omitted); }
      return { how: 'saved', receipt: res.receipt, records, latest: res.latest };
    }
    if (res.busy || res.unknown || res.maint || res.held) return { how: 'kept' };   // held: a stopped save still has this record open; nothing was written, try again later
    if (res.reason === 'locked') return { how: 'kept', signedOut: true };
    if (res.conflict) return { how: 'conflict', current: res.current, reason: res.reason };
    return { how: 'refused', reason: String(res.reason || res.state || (res.stale ? 'A newer run took over.' : 'Not saved.')).slice(0, 300), stale: !!res.stale };
  }
  // The engine's save path is on but this copy signed in without it (its ping failed): the engine refuses the old write before touching
  // anything. That is a definite "not saved", never "uncertain", so it doesn't hold later changes; reloading signs in with the save path.
  const pathRefusal = e => /go through the save path/.test(String(e && e.message || e));
  // Cutover gate (save-path.md, "Before cutover: both routes"). A copy that writes straight through the Sheets connector (claude.ai)
  // can't be checked by the engine (revision, agent, held saves), so once the save path has been set up on this Sheet (it has a Saves
  // journal) it only reads: every change it would write, new or kept from before, is refused and stays on the device for Chris.
  // Can't tell: kept and tried later (never written blind). The office copy's old route goes through the engine, which has its own gate.
  const NO_TAB = /unable to parse range|range not found/i;   // the connector's and the engine's (older versions) words for "no such tab"
  const mailboxRow = body => body && body.name === 'append_values' && /^'?Save requests'?!/.test(String(body.input && body.input.range || ''));   // the engine checks these itself
  const CUTOVER = 'This copy only reads your Sheet now: changes are made in your Office outside Claude, where they are checked first. Nothing was saved.';
  async function connectorGate(sheet) {
    const no = x => NO_TAB.test(String(x));
    try { const r = await raw('Google Sheets', 'get_values', { spreadsheetId: sheet, range: "'Saves'!A1:A1" });
      if (!r || typeof r !== 'object' || Array.isArray(r) || r.error || r.isError) return no(JSON.stringify(r || '').slice(0, 400)) ? 'open' : 'unknown';
      return 'closed'; } catch (e) { return no(e && e.message || e) ? 'open' : 'unknown'; }
  }
  async function stepSheet(it, body) {
    if (who && who.connector && !mailboxRow(body)) { const g = await connectorGate(it.sheet); if (g === 'closed') return { how: 'refused', reason: CUTOVER }; if (g !== 'open') return { how: 'kept' }; }
    try { return await stepSheet_(it, body); } catch (e) { if (pathRefusal(e)) return { how: 'refused', reason: String(e.message || e).slice(0, 300) }; throw e; }
  }
  async function stepSheet_(it, body) {
    const inp = body.input, want = inp.values;
    if (body.name === 'append_values') {
      if (!(await markSending(it))) return { how: 'kept' };
      try { if (receipt(await raw(body.server, body.name, inp), want.length, body.name)) return { how: 'saved' }; } catch (e) { if (pathRefusal(e)) throw e; }
      return { how: 'uncertain' };   // never "proved" by reading rows back
    }
    if (!body.before) return { how: 'unbased' };
    const sp = span(inp.range, want); if (!sp.ok) return { how: 'unbased' };
    if (body.guard) { const g = await read(it.sheet, body.guard.range); if (!g.ok) return { how: 'kept' };   // best effort here (no server lock on this path)
      const gv = body.guard.values; if (!blockEq(pad(g.values, gv.length, Math.max.apply(null, gv.map(x => x.length))), gv)) return { how: 'conflict', current: [{ range: body.guard.range, values: g.values }] }; }
    const r = await read(it.sheet, sp.range); if (!r.ok) return { how: 'kept' };
    const cur = pad(r.values, want.length, sp.cols);
    if (!hasFormula(want) && blockEq(cur, want)) return { how: 'saved' };
    if (!blockEq(cur, body.before)) return { how: 'conflict', current: [{ range: sp.range, values: cur }] };   // changed since Chris made his change: never overwritten
    if (!(await markSending(it))) return { how: 'kept' };
    try { if (receipt(await raw(body.server, body.name, inp), want.length, body.name)) return { how: 'saved' }; } catch (e) { if (pathRefusal(e)) throw e; }
    const back = await read(it.sheet, sp.range); if (!back.ok || hasFormula(want)) return { how: 'uncertain' };
    const now2 = pad(back.values, want.length, sp.cols);
    return blockEq(now2, want) ? { how: 'saved' } : blockEq(now2, body.before) ? { how: 'uncertain' } : { how: 'conflict', current: [{ range: sp.range, values: now2 }] };
  }
  function markSending(it) {   // recorded on the device (under the lock) before the network call; only while this tab still holds the claim
    return withLock(async () => { const cur = get(it.id); if (!cur || cur.owner !== me) return false; it.state = 'sending'; it.until = now() + LEASE; return put(it); });
  }
  const done = {};   // what this tab saved, so a caller whose change was saved by an earlier flush still gets its answer
  async function settle(it, out, body) {
    if (out.how === 'saved') { drop(it.id); done[it.id] = out; if (out.receipt) rebaseAfter(it, out.receipt); return 'saved'; }
    if (out.how === 'kept') { it.state = 'pending'; delete it.owner; delete it.until; put(it); return 'kept'; }
    if (out.how === 'unreadable') { it.state = 'unreadable'; delete it.owner; delete it.until; put(it); return 'unreadable'; }   // sealed with another sign-in: waits for a look (Discard), opens again for that sign-in
    it.state = out.how; delete it.owner; delete it.until; it.reason = out.reason || ''; it.stale = !!out.stale;
    if (out.current) { body.current = out.current; await seal(it, body); }
    put(it); return out.how;
  }
  // Two changes to the same record made on this device, the second before the first reached the server: once the server's receipt
  // proves revision n+1 is our own first change, the second (made on n) moves onto n+1. Nothing else is ever rebased automatically.
  function rebaseAfter(done, rc) {
    const revs = {}; (rc.records || []).forEach(r => { revs[r.id] = r.revision; });
    safeList().filter(x => mine(x) && x.kind === 'engine' && x.at >= done.at && x.id !== done.id && x.state === 'pending' && x.keys).forEach(x => {
      x.rebase = x.rebase || []; x.keys.forEach(k => { const id = k.split(':')[1]; if (revs[id]) x.rebase.push({ id, from: revs[id] - 1, to: revs[id] }); }); put(x); });
  }
  function keysOf(kind, body) {   // what a change touches, so a later change to the same thing waits its turn
    if (kind === 'sheet') return ['tab:' + body.sheet + ':' + tabOf(body.input.range)];
    return (body.req.steps || []).map(s => s.entity ? 'rec:' + (s.id || 'new') : 'tab:' + tabOf(s.range || s.append + '!A1'));
  }
  function rebase(steps, list) {   // follow the chain: our 1st change took n to n+1, our 2nd n+1 to n+2, so a 3rd made on n goes on n+2
    steps.forEach(s => { for (let k = 0; k <= list.length; k++) { const r = list.find(x => x.id === s.id && Number(s.base) === x.from); if (!r) break; s.base = r.to; } });
  }
  async function step(it) {
    const body = await open(it); if (!body) return { how: 'unreadable' };
    if (it.kind === 'engine') {
      if (!engine && !(mbox && (body.req.steps || []).every(s => MAILBOX[s.entity]))) return { how: 'kept' };   // the mailbox takes only mailbox record types; the rest wait for the engine
      if (it.rebase && it.rebase.length) { rebase(body.req.steps || [], it.rebase); it.rebase = []; await seal(it, body);
        if (!(await withLock(async () => { const cur = get(it.id); return cur && cur.owner === me && put(it); }))) return { how: 'kept' }; }
      return stepEngine(it, body);
    }
    return stepSheet(it, body);
  }
  // Works this principal's changes in order, inside the lock. A later change waits behind an earlier one to the same thing whose outcome
  // isn't known yet (not sent, being sent, uncertain, or held without a baseline). A conflict or refusal is a definite "nothing was
  // written", so it waits for Chris without holding up later changes.
  const definite = { conflict: 1, refused: 1 };
  const running = new Set();   // this page's passes in progress
  function work(onlyId, byHand) { const p = work_(onlyId, byHand); running.add(p); const end = () => running.delete(p); p.then(end, end); return p; }
  async function workFor(id) {   // one change's pass; if it waited behind a change this page is sending right now, wait for that, then look again
    let out = await work(id);
    for (let k = 0; k < 5; k++) { const cur = get(id); if (!cur || cur.state !== 'pending' || out[id] || !running.size || !connected()) break;
      await Promise.all(Array.from(running, p => p.catch(() => {}))); out = await work(id); }
    return out;
  }
  async function work_(onlyId, byHand) {
    const out = {}, blocked = new Set(), seen = new Set();
    for (;;) {
      // 1. under the lock: find the next change to send and claim it (or stop)
      const it = await withLock(async () => {
        if (!who) return null;
        expire();
        for (const x of safeList().filter(mine)) {
          if (seen.has(x.id)) continue;
          const keys = x.keys || [], isBlocked = keys.some(k => blocked.has(k));
          const take = x.state === 'pending' && !isBlocked && (x.kind === 'engine' || hasLocks() || byHand || x.id === onlyId);   // connector changes are retried on their own only with Web Locks
          if (!take || !connected()) { seen.add(x.id); if (take) out[x.id] = 'kept'; if (!take && definite[x.state]) { if (x.id === onlyId) return null; continue; }
            keys.forEach(k => blocked.add(k)); if (x.id === onlyId) return null; continue; }
          seen.add(x.id);
          const c = await claim(x.id); if (!c) { keys.forEach(k => blocked.add(k)); if (x.id === onlyId) return null; continue; }
          return c;
        }
        return null;
      });
      if (!it) break;
      // 2. lock released: the network call
      let res; try { res = await step(it); } catch (e) { res = { how: it.state === 'sending' ? (it.kind === 'engine' ? 'kept' : 'uncertain') : 'kept' }; }
      // 3. under the lock again: settle (only while this tab still holds the claim; a saved change is dropped either way)
      await withLock(async () => {
        const cur = get(it.id);
        if (res.how !== 'saved' && (!cur || cur.owner !== me)) { out[it.id] = cur ? 'kept' : 'refused'; out[it.id + ':res'] = cur ? res : { reason: 'it was discarded on this device' }; return; }
        const body = res.current ? await open(it) : null;
        out[it.id] = await settle(it, res, body); out[it.id + ':res'] = res;
      });
      if (out[it.id] !== 'saved' && !definite[out[it.id]]) (it.keys || []).forEach(k => blocked.add(k));
      if (it.id === onlyId) break;
    }
    show(); return out;
  }
  async function keep(kind, body, label) {   // stored (sealed) before any network call, inside the lock
    if (!who && signingIn) await signingIn.catch(() => {});
    return withLock(async () => {
      if (!who) { const e = new Error('Not signed in, so nothing was saved. Sign in and try again.'); e.queued = false; throw e; }
      const it = { id: now().toString(36) + Math.random().toString(36).slice(2, 7), seq: ++seq, op: newOp(), at: now(), principal: who.principal, scope, kind, label: String(label || '').slice(0, 60), state: body.before === null ? 'unbased' : 'pending', keys: keysOf(kind, body), sheet: body.sheet || '' };
      await seal(it, body);
      if (!put(it)) { show(); const e = new Error('Not saved, and this device couldn’t keep a copy. Please try again.'); e.queued = false; throw e; }
      return it;
    });
  }
  function fail(how, res, kept, kind) {
    const msg = {
      conflict: 'Not saved: this was changed somewhere else since you opened it. Your version is kept for you to look at; nothing was overwritten.',
      uncertain: 'I couldn’t confirm this saved. It’s kept for you to check before anything is sent again.',
      refused: 'Not saved: ' + ((res && res.reason) || 'the save was refused.') + ' Your version is kept for you to look at.',
      unreadable: 'Not sent: this change was kept under another sign-in and can’t be opened with this password. It’s kept for you to look at.',
      unbased: 'Not sent: I couldn’t check this against the Sheet when you made it, so it’s kept for you to look at before it goes.'
    }[how] || (!kept ? 'Not saved, and this device couldn’t keep a copy. Please try again.' : kind === 'sheet' && !hasLocks() ? 'Not saved yet. It’s kept on this device; tap Retry to send it.' : 'Not saved yet. It’s kept on this device and will keep trying.');
    const e = new Error(msg); e.queued = kept; e[how] = true; if (res && res.current) e.current = res.current; return e;
  }

  async function outcome(it, out) {   // this change's result, even if another pass (this tab or another) finished it first
    if (out[it.id]) return { how: out[it.id], res: out[it.id + ':res'] };
    if (done[it.id]) return { how: 'saved', res: done[it.id] };
    const now2 = get(it.id); if (now2) return { how: now2.state === 'pending' || now2.state === 'claimed' ? 'kept' : now2.state, res: { reason: now2.reason } };
    if (it.kind === 'engine' && (engine || mbox)) { try { const st = await (engine || mbox)({ action: 'status', op: it.op }); if (st && st.ok && st.receipt) return { how: 'saved', res: { receipt: st.receipt } }; } catch (e) {} }
    return { how: 'saved', res: {} };   // a change leaves this device only when it was saved (or Chris discarded it)
  }
  // ---- the two entry points ----
  /** Record-addressed save through the engine (or, in a copy that can only reach the Sheet, the "Save requests" mailbox the engine drains
      under the same lock and journal: signIn({ mailbox }); only record types marked mailbox go that way). req: { steps:[{entity,id?,base?,changes,links}], requires, fence, label } */
  async function save(req) {
    if (!who && signingIn) await signingIn.catch(() => {});
    if (!engine && !(mbox && (req.steps || []).every(s => MAILBOX[s.entity]))) throw new Error('Saving through the engine isn’t available in this copy yet.');
    const it = await keep('engine', { req }, req.label || (req.steps || []).map(s => s.entity || tabOf(s.range || s.append + '!A1')).join(', '));
    const o = await outcome(it, await workFor(it.id));
    if (o.how === 'saved') return { ok: true, saved: true, receipt: o.res.receipt, records: o.res.records, latest: o.res.latest };
    throw Object.assign(fail(o.how, o.res, !!get(it.id), 'engine'), { op: it.op });   // #7: the caller knows which operation was its own
  }
  /** Old-style Sheets writes. Through the engine when this copy has it; else the connector, at most once on its own. */
  async function call(server, name, input) {
    if (!raw) throw new Error('Saving isn’t ready yet. Try again in a moment.');
    if (!isWrite(server, name) || !enabled()) return raw(server, name, input);
    if (!who && signingIn) await signingIn.catch(() => {});   // a change made while sign-in is finishing waits for it
    if (!who) { const e = new Error('Not signed in, so nothing was saved. Sign in and try again.'); e.queued = false; throw e; }
    // input.guard (optional): { range, values } the row's identity as the screen showed it; checked before writing (by the server on the save path)
    const guard = input.guard || null; if (guard) { input = Object.assign({}, input); delete input.guard; }
    const tab = tabOf(input.range), want = input.values || [[]];
    let before = undefined;
    if (name === 'update_values') {   // what the cells hold NOW, when Chris makes the change: the baseline for ever after
      const sp = span(input.range, want), r = sp.ok && connected() ? await read(input.spreadsheetId, sp.range) : { ok: false };
      before = r.ok ? pad(r.values, want.length, sp.cols) : null;
    }
    let it;
    if (engine) {
      const st = name === 'append_values' ? { append: tab, values: want } : { range: input.range, values: want, expect: before };
      if (guard && name === 'update_values') st.guard = guard;
      it = await keep('engine', { req: { steps: [st], label: tab }, before: name === 'update_values' ? before : undefined, sheet: input.spreadsheetId }, tab);
    } else it = await keep('sheet', { server, name, input, before: before === undefined ? undefined : before, sheet: input.spreadsheetId, guard: guard || undefined }, tab);
    if (it.state === 'unbased') { show(); throw fail('unbased', null, true); }
    const o = await outcome(it, await workFor(it.id));
    if (o.how === 'saved') return { ok: true, saved: true, receipt: o.res.receipt };
    throw fail(o.how, o.res, !!get(it.id), it.kind);
  }
  let flushing = Promise.resolve();
  function flush(byHand) {   // flushes queue behind each other (never "already busy, return"): the caller sees the finished state
    const open2 = () => (who ? safeList().filter(x => mine(x) && x.state === 'pending').length : 0);
    const run = flushing.then(async () => { if (!who || !enabled() || !connected()) return open2(); try { await work(null, !!byHand); } catch (e) {} return open2(); });
    flushing = run.catch(() => {}); return run;
  }
  // Chris's choices on a change that needs a look. Each runs inside the lock and re-reads the change first.
  const act = fn => id => withLock(async () => { const it = get(id); if (!it || !mine(it)) return false; const r = await fn(it); show(); return r; });
  const forget = act(async it => drop(it.id));                                   // "It's in the Sheet" / "Discard mine"
  const again = act(async it => {                                                // "Send it again": same baseline, same operation
    if (it.state !== 'uncertain' && it.state !== 'unbased') return false;
    if (it.state === 'unbased') { const body = await open(it); if (!body) return false;   // Chris chose to send without a baseline: take today's cells, shown to him
      const inp = body.input || {}, sp = span(inp.range || (body.req.steps[0] || {}).range, (inp.values || body.req.steps[0].values)), r = await read(it.sheet || inp.spreadsheetId, sp.range); if (!r.ok) return false;
      const b = pad(r.values, (inp.values || body.req.steps[0].values).length, sp.cols); if (body.req) body.req.steps[0].expect = b; else body.before = b; await seal(it, body); }
    it.state = 'pending'; it.retriedByChris = now(); return put(it);
  });
  const useMine = act(async it => {                                              // a conflict on a record: put mine on top of the newer version (Chris saw it)
    if (it.state !== 'conflict' || it.kind !== 'engine') return false;
    const body = await open(it); if (!body || !body.current) return false;
    const revs = {}; body.current.forEach(c => { if (c.id) revs[c.id] = c.revision; });
    body.req.steps.forEach(s => { if (s.id && revs[s.id] !== undefined) s.base = revs[s.id]; if (s.range) { const c = body.current.find(x => x.range); if (c) s.expect = c.values; } });
    delete body.current; it.op = newOp(); it.state = 'pending'; it.at = now(); await seal(it, body); return put(it);
  });

  // ---- sign-in, sign-out ----
  let signingIn = null;
  // Changes kept by v3 (one shared list, no principal) move into v4 the first time a verified person signs in here, in their state:
  // never-sent updates had no baseline from when they were made, so they wait for a look instead of going on their own.
  async function importV3() {
    let l = null; try { l = JSON.parse(localStorage.getItem('ranch.outbox.v3') || 'null'); } catch (e) { return; }
    if (!Array.isArray(l) || !l.length) return;
    const left = [];
    for (const x of l) {
      if ((x.scope || '') !== scope || !x.input) { left.push(x); continue; }
      const kind = 'sheet', body = { server: x.server, name: x.name, input: x.input, before: x.name === 'update_values' ? null : undefined, sheet: x.sheet };
      const st = x.state === 'pending' ? (x.name === 'update_values' ? 'unbased' : 'pending') : x.state === 'sending' ? 'uncertain' : x.state;
      const it = { id: 'v3' + x.id, seq: ++seq, op: newOp(), at: x.at || now(), principal: who.principal, scope, kind, label: String(x.tab || '').slice(0, 60), state: st, keys: keysOf(kind, body), sheet: x.sheet || '' };
      await seal(it, body); if (!put(it)) left.push(x);
    }
    try { if (left.length) localStorage.setItem('ranch.outbox.v3', JSON.stringify(left)); else localStorage.removeItem('ranch.outbox.v3'); } catch (e) {}
  }
  function signIn(o) { signingIn = Promise.resolve(o).then(signIn_); return signingIn; }   // o may be a promise (the engine's ping on its way): changes made meanwhile wait for it
  async function signIn_(o) {
    o = o || {}; if (!o.principal) throw new Error('signIn needs the principal the server (or claude.ai) verified');
    aes = null; if (o.secret && typeof crypto !== 'undefined' && crypto.subtle && te) aes = await deriveKey(String(o.secret), String(o.principal));
    engine = o.engine || null; mbox = engine ? null : (o.mailbox || null); who = { principal: String(o.principal), connector: o.connector !== undefined ? !!o.connector : String(o.principal) === 'claude.ai' };   // mailbox: record saves only (save()), never Sheets writes; connector: writes straight to the Sheet (read-only once the save path is set up)
    // a page that stopped while working a change: once its lease runs out, a claimed change was never sent (pending again);
    // a "sending" one goes again through the engine (safe), or to Chris if it went through the connector.
    await withLock(async () => { await importV3(); expire();
      for (const x of safeList().filter(mine)) if (x.state === 'unreadable' && (await open(x))) { x.state = 'pending'; put(x); } });   // the same person back: their sealed changes go again
    sealedAway = 0; for (const x of safeList().filter(mine)) if (x.state !== 'unreadable' && !(await open(x))) sealedAway++;   // (an "unreadable" one is listed under "needs a look")
    show();
    if (!timer && typeof setInterval !== 'undefined') timer = setInterval(() => { if (who && safeList().some(x => mine(x) && x.state === 'pending')) flush(); }, 60000);
    if (safeList().some(x => mine(x) && x.state === 'pending')) setTimeout(() => flush(), 1500);
    return { kept: safeList().filter(mine).length, unreadable: sealedAway };
  }
  function signOut() { who = null; aes = null; engine = null; mbox = null; signingIn = null; if (timer) { clearInterval(timer); timer = null; } show(); }   // kept changes stay on the device, sealed

  // The bar: shows only while something is kept or needs a look. Never says "saved" unless the server or Sheet confirmed it. No pop-ups.
  function bar(n, c) {
    if (typeof document === 'undefined' || !document.body) return;
    let el = document.getElementById('savebar');
    if (!n && !c && !cannotKeep && !sealedAway) { if (el) el.remove(); return; }
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const btn = (a, t) => '<button type="button" data-a="' + a + '" style="all:unset;cursor:pointer;text-decoration:underline">' + t + '</button>';
    if (!el) { el = document.createElement('div'); el.id = 'savebar'; el.setAttribute('role', 'alert');
      el.setAttribute('style', 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom));z-index:60;max-width:calc(100vw - 24px);display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:center;padding:10px 16px;border-radius:22px;background:#7A2E1F;color:#FBF7F2;font:500 14px Inter,system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.25)');
      el.addEventListener('click', async e => { const a = e.target.dataset.a; if (!a) return;
        const c = who ? safeList().filter(x => mine(x) && !waitingStates[x.state])[0] : null;
        if (a === 'retry') { e.target.textContent = 'Saving…'; flush(true); }
        if (a === 'look' && c) { const body = await open(c) || {}, vals = body.input ? body.input.values : ((body.req && body.req.steps) || []).map(s => s.values ? s.values.map(r => r.join(' | ')).join(' / ') : JSON.stringify(s.changes || {}));
          const text = c.label + ': ' + (Array.isArray(vals) ? vals.map(r => Array.isArray(r) ? r.join(' | ') : r).join(' / ') : '');
          try { navigator.clipboard.writeText(text); } catch (x) {}
          const why = { conflict: 'Not saved, because ' + esc(c.label) + ' changed since you opened it.', refused: 'Not saved: ' + esc(c.reason || 'refused') + '.', unbased: 'Not sent: I couldn’t check ' + esc(c.label) + ' against the Sheet when you made this.', uncertain: 'I couldn’t confirm this reached ' + esc(c.label) + '. Please check before sending it again.', unreadable: 'This change to ' + esc(c.label) + ' was kept under another sign-in and can’t be opened with this password. Sign in with that password to send it, or discard it.' }[c.state] || '';
          const acts = c.state === 'conflict' ? (c.kind === 'engine' && !(body.req && body.req.steps.some(s => s.range || s.append)) ? btn('mine', 'Use mine on the newer version') + btn('clear', 'Discard mine') : btn('clear', 'I’ve handled it'))
            : c.state === 'uncertain' ? btn('clear', 'It’s in the Sheet') + btn('again', 'Send it again') : c.state === 'unbased' ? btn('again', 'Check and send') + btn('clear', 'Discard') : btn('clear', 'Discard');
          el.innerHTML = '<span style="white-space:normal;max-width:520px">' + why + ' Your version (copied): ' + esc(text.slice(0, 300)) + '</span>' + acts + btn('keep', 'Later'); el.dataset.item = c.id; }
        const id = el.dataset.item;
        if (a === 'clear' && id) await forget(id);
        if (a === 'again' && id) { await again(id); flush(true); }
        if (a === 'mine' && id) { await useMine(id); flush(true); }
        if (a === 'keep' || a === 'clear' || a === 'again' || a === 'mine') { delete el.dataset.item; show(); } });
      document.body.appendChild(el); }
    const parts = [];
    if (n) parts.push('<span>' + n + ' change' + (n > 1 ? 's' : '') + ' not saved yet</span>' + btn('retry', 'Retry'));
    if (c) parts.push('<span>' + c + ' change' + (c > 1 ? 's' : '') + ' need' + (c > 1 ? '' : 's') + ' a look</span>' + btn('look', 'Look'));
    if (sealedAway) parts.push('<span>' + sealedAway + ' kept change' + (sealedAway > 1 ? 's' : '') + ' from an earlier sign-in can’t be opened with this password</span>');
    if (cannotKeep) parts.push('<span>This device can’t keep unsaved changes</span>');
    el.innerHTML = parts.join('<span aria-hidden="true">·</span>');
  }
  /** sheetHeld(rawCall, sheet, since): what a stopped save still has open, read straight from the Sheet (the claude.ai copies read through
      the Sheets connector, outside the engine's lock, so they check this themselves; see save-path.md, "Reading through the connector").
      Shared by the Office (loadSheet) and the Desk (#7). From the journal ("Saves"), every row in an open state holds:
        ids[recordId], recordTabs[tab] (the tab of each record in its receipt), tabs[tab] (each tab of a cell range: the whole tab).
      An open migration, an open row whose receipt can't be read or names nothing, or a record type this doesn't know: all (everything).
      No Saves tab: nothing is held (the save path never ran). Anything else that can't be read, or a journal whose columns moved, throws:
      the caller shows nothing new (fail closed). since: a row count from an earlier call; the tabs any row after it touched (whatever its
      state: a save that landed in between) come back in since[tab] ('*': unknown, or the journal got shorter). 0 is a count too (no journal
      yet). rows: the row count now. */
  const SAVE_TABS = { listing: 'Listings', seller: 'Sellers', offer: 'Offers', buyerDeal: 'Buyer deals', document: 'Documents', job: 'Jobs', deskState: 'Desk state' };
  const OPEN_SAVE = { intent: 1, undoing: 1, 'needs a look': 1 };
  async function sheetHeld(rawCall, sheet, since) {
    const call = rawCall || raw, missing = x => NO_TAB.test(String(x));   // only "no such tab"; any other error fails closed
    const get = async range => { let r; try { r = await call('Google Sheets', 'get_values', { spreadsheetId: sheet, range }); } catch (e) { if (missing(e && e.message || e)) return null; throw new Error('the list of saves can’t be read'); }
      if (!r || typeof r !== 'object' || Array.isArray(r) || r.error || r.isError) { if (missing(JSON.stringify(r || '').slice(0, 400))) return null; throw new Error('the list of saves can’t be read'); }
      if (r.values === undefined) return []; if (!Array.isArray(r.values) || !r.values.every(Array.isArray)) throw new Error('the list of saves can’t be read'); return r.values; };
    const out = { all: '', ids: {}, tabs: {}, recordTabs: {}, since: {}, rows: 0 }, v = await get("'Saves'!A1:G");
    const has = typeof since === 'number';
    if (v === null) { if (has && since > 0) out.since['*'] = 1; return out; }   // no journal: nothing is open (one that went away since: unknown)
    if (v.length && ['Op', 'When', 'Agent', 'Actor', 'Verified by', 'Kind', 'State'].some((h, i) => String(v[0][i] || '') !== h)) throw new Error('the list of saves has moved columns');
    out.rows = v.length; if (has && v.length < since) out.since['*'] = 1;
    const want = []; v.forEach((r, i) => { if (i && (OPEN_SAVE[String(r[6] || '')] || (has && i >= since))) want.push(i); });
    if (!want.length) return out;
    const h = await get("'Saves'!H" + (want[0] + 1) + ':H' + (want[want.length - 1] + 1)); if (h === null) throw new Error('the list of saves can’t be read');
    const tabOfRange = x => String(x).split('!')[0].replace(/^'|'$/g, '').replace(/''/g, "'");
    want.forEach(i => {
      const r = v[i], op = String(r[0] || ''), open = OPEN_SAVE[String(r[6] || '')], why = 'a save that stopped part way (' + op + ') still has it open';
      let rc = null; try { rc = JSON.parse(String(((h[i - want[0]] || [])[0]) || 'null')); } catch (e) { rc = null; }
      const recs = rc && Array.isArray(rc.records) ? rc.records : null, ranges = rc && Array.isArray(rc.ranges) ? rc.ranges : [];
      if (has && i >= since) { if (!recs) out.since['*'] = 1; else { recs.forEach(x => { out.since[SAVE_TABS[x.entity] || '*'] = 1; }); ranges.forEach(x => { out.since[tabOfRange(x)] = 1; }); } }
      if (!open) return;
      if (/^migrate/.test(String(r[5] || ''))) { out.all = out.all || 'saving is closed until the ID migration checks out'; return; }
      if (!recs || (!recs.length && !ranges.length) || recs.some(x => !SAVE_TABS[x.entity])) { out.all = out.all || why; return; }   // touched something unknown: fail closed
      recs.forEach(x => { out.ids[x.id] = why; out.recordTabs[SAVE_TABS[x.entity]] = why; });
      ranges.forEach(x => { const t = tabOfRange(x); if (t) out.tabs[t] = why; });
    });
    return out;
  }
  /** sheetSnapshot(rawCall, sheet, readAll, tries, wait): one coherent view of several tabs, as of one committed point in the journal.
      readAll() reads every tab the view needs and answers { values, held } (held: a reason, when the engine refused a tab as held).
      Accepted only when the journal shows no open save before and after the read and gained no row in between (every save adds its
      row before any part lands), so no tab comes from a different moment than another. Otherwise it starts again from the top (up to
      tries, default 3); when a save was open (most are, for a moment, while they land) it first waits (wait: ms, default 1500, or an
      async function). Answers { ok:true, values, rows } or { held: reason } (keep the whole earlier view; never a mix). */
  const heldAny = h => !!(h.all || Object.keys(h.ids).length || Object.keys(h.tabs).length);
  async function sheetSnapshot(rawCall, sheet, readAll, tries, wait) {
    const check = async () => { try { return await sheetHeld(rawCall, sheet); } catch (e) { return { failed: 'unfinished saves couldn’t be checked' }; } };
    const why = h => h.failed || h.all || Object.values(h.ids)[0] || Object.values(h.tabs)[0] || '';
    const n = tries || 3, pause = typeof wait === 'function' ? wait : () => new Promise(r => setTimeout(r, wait == null ? 1500 : wait));
    let last = '';
    for (let t = 0; t < n; t++) {
      if (t && last) await pause();
      const h1 = await check(); if (h1.failed) return { held: h1.failed }; if (heldAny(h1)) { last = why(h1); continue; }   // a save in flight: wait and try again
      const got = await readAll(); if (got && got.held) return { held: got.held };
      const h2 = await check(); if (h2.failed) return { held: h2.failed }; if (heldAny(h2)) { last = why(h2); continue; }
      if (h2.rows === h1.rows) return { ok: true, values: got.values, rows: h2.rows };
      last = 'saves are landing right now';   // a save started or finished during the read: read it all again
    }
    return { held: last };
  }
  /** start(rawCall, changed, isEnabled, isConnected, scopeName): wiring only. Nothing is sent or shown until signIn(). */
  function start(rawCall, changed, isEnabled, isConnected, scopeName) {
    raw = rawCall; onChange = changed || null; enabled = isEnabled || enabled; connected = isConnected || connected; scope = String(scopeName || '');
  }
  return { start, signIn, signOut, call, save, flush, bar, forget, again, useMine, sheetHeld, sheetSnapshot,
    waiting: () => (who ? safeList().filter(mine) : []), count: () => (who ? safeList().filter(x => mine(x) && x.state === 'pending').length : 0),
    principal: () => (who ? who.principal : null), route: () => (!who ? null : engine ? 'engine' : mbox ? 'mailbox' : 'sheet'), _norm: norm, _rowEq: rowEq, _open: open };
})();
if (typeof module !== 'undefined') module.exports = Durable;
