/* ---------- R6 · Writes that matter, by record identity (source/app/src/records.js) ----------
   Shared by the Office (source/office/index.html, injected at the Records marker by inject_sites.py) and the Desk (build.py).
   The plan block below is a copy of the one in source/apps-script/Code.gs, kept identical (source/apps-script/test_records.js). */
/* ---------- R6 record plan: BEGIN (this block is identical in source/apps-script/Code.gs and source/app/src/records.js; test_records.js checks) ----------
   Writes that matter (an offer's status, a marketing change's OK, an improvement call, a seller question's answer) find their record by
   its id, or, before the record has one, by its exact words; check the version (a fingerprint of the record's own cells) the screen read;
   and only then say which cells change. Nothing here reads or writes the Sheet: the engine (record_) and the claude.ai copy
   (Records.save) both run this plan, so both decide exactly the same way. */
const REC_TABS = {
  'Offers': { width: 17, id: 18 },               // A Received .. Q SOC asked; R Record id
  'Marketing changes': { width: 7, id: 8 },      // A When .. G Note; H Record id
  'Improvement review': { width: 14, id: 15 },   // A Week of .. N Undo; O Record id
  'Seller questions': { width: 11, id: 12 }      // A When asked .. K Source of the answer; L Record id
};
const REC_KINDS = { offer: 'Offers', mchange: 'Marketing changes', review: 'Improvement review', answer: 'Seller questions' };
const REC_ID = /^rec-[a-z0-9]{8,32}$/, REC_CHANGED = 'This changed since you opened it. Refresh.';
const REC_CALLS = /^(Approve|Not quite|None of these|I don't understand|Skip|Picked [A-D])$/;
function recCells_(row, width) { const out = []; for (let i = 0; i < width; i++) { const v = row ? row[i] : ''; out.push(v === null || v === undefined ? '' : String(v)); } return out; }
// the record's version: a 53-bit fingerprint of its own cells (never its id), as the Sheet displays them
function recFp_(row, width) {
  const s = recCells_(row, width).join('␟'); let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 'v' + (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
function recIdOf_(tab, row) { const id = String((row && row[REC_TABS[tab].width]) || '').trim(); return REC_ID.test(id) ? id : ''; }
// what a screen sends for a record it shows: its id (blank until the engine gives it one) and the version it read
function recRef_(tab, row) { return { id: recIdOf_(tab, row), ver: recFp_(row, REC_TABS[tab].width) }; }
function recHome_(s) { const m = String(s || '').toLowerCase().replace(/street/g, 'st').replace(/[^a-z0-9 ]/g, ' ').match(/^\s*(\d+)\s+(\S+)(?:\s+(\S+))?/); return m ? m.slice(1).filter(Boolean).join(' ') : ''; }
function recAccepted_(st) { st = String(st || ''); return /accept|mutual|pending|under contract/i.test(st) && !/not accepted|unaccepted/i.test(st); }
function recWho_(r) { const t = String(r[2] || 'Offer'), m = /\(([^)]+)\)/.exec(t); return m ? m[1] : t.trim().split(/\s+/).slice(-1)[0]; }
// the offers that count for a home (rows is the Offers tab with its header): the same home key the engine, ripple and the Desk use
function recOffersOn_(rows, address) { const k = recHome_(address), out = []; if (!k) return out;
  for (let i = 1; i < (rows || []).length; i++) { const r = rows[i] || []; if (r[1] && recHome_(r[1]) === k && !/withdrawn|rejected|expired/i.test(String(r[9] || ''))) out.push(i); }
  return out; }
// Find the record a screen means. By id when it has one; otherwise the one row whose words are exactly what the screen read.
function recFind_(tab, rows, ref) {
  const t = REC_TABS[tab]; if (!t || !ref || typeof ref.ver !== 'string' || typeof ref.id !== 'string') return { err: 'changed' };
  const hits = [], blank = recFp_([], t.width);   // a blank row is never a record, so a screen that lost its row can't land in an empty one
  if (ref.ver === blank) return { err: 'changed' };
  if (ref.id) { for (let i = 1; i < rows.length; i++) if (String((rows[i] || [])[t.width] || '').trim() === ref.id) hits.push(i);
    if (hits.length !== 1) return { err: hits.length ? 'twice' : 'changed' };
    return recFp_(rows[hits[0]], t.width) === ref.ver ? { at: hits[0] } : { err: 'changed' }; }
  for (let i = 1; i < rows.length; i++) if (recFp_(rows[i], t.width) === ref.ver) hits.push(i);
  return hits.length === 1 ? { at: hits[0] } : { err: hits.length ? 'same' : 'changed' };
}
function recText_(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, n); }
// req: what the screen asked; tabs: { [tab]: display values, header first }; ctx: { who }.
// Gives { ok: false, code, reason } (nothing to write), or { ok: true, tab, cells: [{ at, col, value, text, stamp }], targets, hub, what }.
// cells: at = index in rows (Sheet row = at + 1), col = 1-based column; text = keep as typed (never a formula); stamp = the time of the save.
function recPlan_(req, tabs, ctx) {
  const no = (code, reason) => ({ ok: false, code: code, reason: reason || REC_CHANGED });
  const who = recText_(ctx && ctx.who, 40).replace(/[^\p{L} .'’-]/gu, '') || 'Agent';
  const tab = REC_KINDS[req && req.kind]; if (!tab) return no('kind', 'That isn’t something this can save.');
  const rows = (tabs && tabs[tab]) || [];
  const one = ref => { const f = recFind_(tab, rows, ref); if (!f.err) return { at: f.at, r: rows[f.at] };
    return { bad: f.err === 'same' ? no('same', 'Two rows in ' + tab + ' read exactly the same, so I can’t tell which one you meant. Remove the extra one in the Sheet, then refresh.') : no(f.err === 'twice' ? 'twice' : 'changed') }; };
  const done = (cells, targets, what, hub) => ({ ok: true, tab: tab, cells: cells, targets: targets, what: what, hub: hub || null });
  if (req.kind === 'offer') {
    const k = recHome_(req.address); if (!k) return no('home', 'This doesn’t say which home.');
    const live = recOffersOn_(rows, req.address), seen = Array.isArray(req.seen) ? req.seen : [];
    if (!seen.length || seen.length !== live.length) return no('changed');   // an offer was logged, withdrawn or moved since the screen loaded
    const at = []; for (let i = 0; i < seen.length; i++) { const f = one(seen[i]); if (f.bad) return f.bad; if (live.indexOf(f.at) < 0 || at.indexOf(f.at) >= 0) return no('changed'); at.push(f.at); }
    let acc = -1; if (req.accept) { const f = one(req.accept); if (f.bad) return f.bad; if (at.indexOf(f.at) < 0) return no('changed'); acc = f.at;
      if (at.some(i => i !== acc && recAccepted_(rows[i][9]))) return no('changed'); }   // another offer is already marked accepted
    const cells = [], moves = [];
    at.forEach(i => { const st = String(rows[i][9] || '');
      const to = acc >= 0 ? (i === acc ? 'Accepted' : /^received|^countered/i.test(st) ? 'Not accepted' : st) : (recAccepted_(st) || /not accepted/i.test(st) ? 'Received' : st);
      if (to !== st) { cells.push({ at: i, col: 10, value: to }); moves.push(recWho_(rows[i]) + ' → ' + to); } });
    if (!cells.length) return no('changed');   // nothing would change: the screen is out of date
    const what = acc >= 0 ? 'offer accepted' : 'offers reopened';
    return done(cells, at, what + ': ' + moves.join('; '), ['offer-status:' + k, what, moves.join('; ')]);
  }
  const f = one(req.ref); if (f.bad) return f.bad;
  if (req.kind === 'mchange') {
    if (req.status === 'Approved') return done([{ at: f.at, col: 5, value: 'Approved' }], [f.at], 'Marketing change approved: ' + recText_(f.r[2], 60));
    const note = recText_(req.note, 1000); if (req.status !== 'Redo' || !note) return no('kind', 'Say what should change.');
    return done([{ at: f.at, col: 4, value: (String(f.r[3] || '') + ' · ' + who + ': ' + note).replace(/^ · /, '').slice(0, 4000), text: true }, { at: f.at, col: 5, value: 'Redo' }], [f.at], 'Marketing change sent back: ' + recText_(f.r[2], 60));
  }
  if (req.kind === 'review') {
    if (req.undo === true) return done([{ at: f.at, col: 14, value: 'Undo' }], [f.at], 'Improvement undo: ' + recText_(f.r[2], 60));
    if (!REC_CALLS.test(String(req.call || ''))) return no('kind', 'That isn’t one of the choices.');
    return done([{ at: f.at, col: 10, value: String(req.call) }, { at: f.at, col: 11, value: recText_(req.note, 1000), text: true }], [f.at], 'Improvement ' + req.call + ': ' + recText_(f.r[2], 60));
  }
  // answer: a seller's question, answered (or an auto-answer fixed) in the agent's words
  const text = recText_(req.text, 2000); if (!text) return no('kind', 'Write the answer first.');
  return done([{ at: f.at, col: 7, value: text, text: true }, { at: f.at, col: 8, value: who }, { at: f.at, col: 9, value: req.fix ? 'Fixed by ' + who : 'Answered' }, { at: f.at, col: 10, value: '', stamp: true }],
    [f.at], (req.fix ? 'Answer fixed: ' : 'Answered: ') + recText_(f.r[4], 60));
}
// The row as it must read after the save: its cells with the planned values (a stamp cell reads back as whatever time the Sheet shows).
function recAfter_(row, width, cells, at, got) { const out = recCells_(row, width); cells.forEach(c => { if (c.at === at) out[c.col - 1] = c.stamp ? String((got || [])[c.col - 1] == null ? '' : got[c.col - 1]) : String(c.value); }); return out; }
// One fingerprint of a request, without its save id or sign-in, so a reused save id with different words is told apart from a retry.
function recSig_(req) { const keep = {}; ['kind', 'address', 'accept', 'seen', 'ref', 'status', 'note', 'call', 'undo', 'text', 'fix', 'who'].forEach(k => { if (req && req[k] !== undefined) keep[k] = req[k]; });
  return recFp_([JSON.stringify(keep)], 1); }
/* ---------- R6 record plan: END ---------- */
/* ---------- the client side, shared by the Office and the Desk (rule 19: one op, both screens) ----------
   Records.ref(tab, row)       what a screen sends for a record it shows (row: the loaded cells; the Record id rides at REC_TABS[tab].width)
   Records.withIds(rows, ids, tab, header)  joins a separately read Record id column onto loaded rows (that read may fail on an old grid)
   Records.save(req, host)     one save. host: { engine(body) -> answer, or null on claude.ai; call(server, name, input); sheet; who; stamp() }
     office.ranchpnw.com and the web Desk: the engine's op 'record' (record id, version, script lock, read-back, save id).
     claude.ai (no engine): the same plan, run here against a fresh read through the Sheets connector, then a read-back. There's no
     script lock on this path, so the fresh re-read and the read-back narrow the window; they don't close it.
   It always resolves (never throws) to { ok, records, same, changed, unsure, code, reason, message }; message is what to show. */
const Records = (() => {
  const MSG = { busy: 'Busy for a moment. Try again.', unsure: 'I couldn’t confirm this saved. Refresh and check it before you tap again.',
    reach: 'Couldn’t reach your Sheet, so nothing is confirmed. Refresh and check it before you tap again.', signin: 'Sign in again, then try.' };
  const col = n => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
  const q = tab => "'" + tab.replace(/'/g, "''") + "'";
  const vals = r => (r && (r.values || (r.valueRanges && r.valueRanges[0] && r.valueRanges[0].values))) || [];
  function newOp() { const a = new Uint8Array(12); try { crypto.getRandomValues(a); } catch (e) { for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); }
    return 'rec-op-' + Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); }
  // ids: the Record id column read from row 1; header: whether rows[0] is the tab's header row (otherwise rows[0] is Sheet row 2)
  function withIds(rows, ids, tab, header) { const t = REC_TABS[tab], idv = vals(ids), off = header ? 0 : 1;
    (rows || []).forEach((r, i) => { const v = String(((idv[i + off] || [])[0]) || '').trim(); if (Array.isArray(r) && REC_ID.test(v)) { while (r.length < t.width) r.push(''); r[t.width] = v; } }); return rows; }
  function done(o) { o = o || {};
    if (o.ok) return Object.assign({ message: '' }, o);
    const message = o.changed || o.code === 'changed' || o.code === 'twice' ? REC_CHANGED : o.busy ? MSG.busy : o.unsure ? MSG.unsure : o.reach ? MSG.reach : o.reason === 'locked' ? MSG.signin : o.reason || MSG.unsure;
    return Object.assign({}, o, { ok: false, message }); }
  // claude.ai: the plan against a fresh read, written by the record's row as it is NOW, then read back
  async function viaSheet(req, host) {
    const tab = REC_KINDS[req.kind]; if (!tab) return done({ code: 'kind', reason: 'That isn’t something this can save.' });
    const t = REC_TABS[tab], call = (n, i) => host.call('Google Sheets', n, Object.assign({ spreadsheetId: host.sheet }, i));
    const get = range => call('get_values', { range }).then(vals);
    let rows, logged = [];
    try {
      const [data, idc, log] = await Promise.all([get(q(tab) + '!A1:' + col(t.width) + '5000'), get(q(tab) + '!' + col(t.id) + '1:' + col(t.id) + '5000').catch(() => []), get("'Record saves'!A1:I").catch(() => [])]);
      rows = data.map((r, i) => { r = r.slice(); while (r.length < t.id) r.push(''); r[t.id - 1] = String(((idc[i] || [])[0]) || ''); return r; }); logged = log;
    } catch (e) { return done({ reach: true, nowrite: true }); }
    const sig = recSig_(req), prior = logged.filter(r => r[5] === req.opId).pop();
    if (prior) { if (prior[6] !== sig) return done({ code: 'reused', nowrite: true, reason: 'This save id was already used for something else. Refresh, then try again.' });
      return done(prior[8] === 'Saved' ? { ok: true, same: true, what: prior[4], records: [] } : { unsure: true, same: true }); }
    const head = String((rows[0] || [])[t.id - 1] || '').trim();
    if (head && head !== 'Record id') return done({ code: 'setup', nowrite: true, reason: 'Column ' + col(t.id) + ' of the ' + tab + ' tab is used for something else, so nothing was saved.' });
    const plan = recPlan_(req, { [tab]: rows }, { who: host.who });
    if (!plan.ok) return done({ nowrite: true, changed: plan.code === 'changed' || plan.code === 'twice', code: plan.code, reason: plan.reason });
    const val = c => c.stamp ? host.stamp() : c.text && c.value !== '' ? "'" + c.value : c.value;
    const runs = []; plan.cells.slice().sort((a, b) => a.at - b.at || a.col - b.col).forEach(c => { const r = runs[runs.length - 1];
      if (r && r.at === c.at && r.col + r.v.length === c.col) r.v.push(val(c)); else runs.push({ at: c.at, col: c.col, v: [val(c)] }); });
    let wrote = 0;
    try { for (const r of runs) { await call('update_values', { range: q(tab) + '!' + col(r.col) + (r.at + 1) + ':' + col(r.col + r.v.length - 1) + (r.at + 1), values: [r.v] }); wrote++; } }
    catch (e) { return done(wrote ? { unsure: true } : { reach: true, nowrite: true }); }
    let good = true, recs = [];
    try { const after = await Promise.all(plan.targets.map(i => get(q(tab) + '!A' + (i + 1) + ':' + col(t.id) + (i + 1)).then(v => { const r = (v[0] || []).slice(); while (r.length < t.id) r.push(''); return r; })));
      recs = plan.targets.map((i, k) => { const got = after[k], want = recAfter_(rows[i], t.width, plan.cells, i, got);
        if (recIdOf_(tab, got) !== recIdOf_(tab, rows[i]) || recFp_(want, t.width) !== recFp_(got, t.width)) good = false;
        return { tab, id: recIdOf_(tab, got), row: i + 1, ver: recFp_(got, t.width), values: recCells_(got, t.width) }; }); }
    catch (e) { good = false; }
    call('append_values', { range: "'Record saves'!A1", values: [[host.stamp(), req.kind, tab, plan.targets.map(i => recIdOf_(tab, rows[i])).join(' '), "'" + plan.what, req.opId, sig, 'claude.ai', good ? 'Saved' : 'Check']] }).catch(() => {});   // where the tab exists; the engine makes it on its first save
    if (!good) return done({ unsure: true, records: recs });
    if (plan.hub) call('append_values', { range: "'Hub done'!A1", values: [[host.stamp()].concat(plan.hub)] }).catch(() => {});
    return done({ ok: true, what: plan.what, records: recs });
  }
  const inflight = {};
  // One save. A tap while the same save is still out is not sent again; a save that got no answer goes once more with the same save id.
  async function save(req, host) {
    req = Object.assign({}, req, { who: host.who }); if (!req.opId) req.opId = newOp();
    const key = req.kind + '|' + JSON.stringify(req.ref || req.accept || req.address || '');
    if (inflight[key]) return done({ busy: true, nowrite: true, code: 'inflight' });
    inflight[key] = 1;
    try {
      if (!host.engine) return await viaSheet(req, host);
      for (let attempt = 0; attempt < 2; attempt++) {
        let a; try { a = await host.engine(Object.assign({ op: 'record' }, req)); } catch (e) { a = null; }
        if (a && a.busy && attempt) return done({ unsure: true });   // the first try may still be writing: never say "nothing was written"
        if (a && (a.ok || a.nowrite || a.unsure || a.refused || a.reason === 'locked')) return done(a);
        if (a && a.reason && !/maintenance|timeout|unknown/i.test(a.reason)) return done(Object.assign({ unsure: true }, a));   // an engine error mid-save: it may or may not have landed
      }
      return done({ reach: true });
    } finally { delete inflight[key]; }
  }
  return { ref: recRef_, fp: recFp_, find: recFind_, plan: recPlan_, offersOn: recOffersOn_, withIds, save, newOp, CHANGED: REC_CHANGED, TABS: REC_TABS };
})();
if (typeof module !== 'undefined') module.exports = Records;
