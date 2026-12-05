/* ---------- R6 · Writes that matter, by record identity (source/app/src/records.js) ----------
   Shared by the Office (source/office/index.html, injected at the Records marker by inject_sites.py) and the Desk (build.py).
   The plan block below is a copy of the one in source/apps-script/Code.gs, kept identical (source/apps-script/test_records.js). */
/* ---------- R6 record plan: BEGIN (this block is identical in source/apps-script/Code.gs and source/app/src/records.js; test_records.js checks) ----------
   Writes that matter (an offer's status, a marketing change's OK, an improvement call, a seller question's answer) find their record by
   its id, or, before the record has one, by its exact words; check the version (a fingerprint of the record's own cells) the screen read;
   and only then say which cells change. Nothing here reads or writes the Sheet: the engine (record_) runs this plan under its lock,
   and the Office and the Desk use the same functions to say which records they showed, so both sides agree on what is meant. */
const REC_TABS = {
  'Offers': { width: 17, id: 18 },               // A Received .. Q SOC asked; R Record id
  'Marketing changes': { width: 7, id: 8 },      // A When .. G Note; H Record id
  'Improvement review': { width: 14, id: 15 },   // A Week of .. N Undo; O Record id
  'Seller questions': { width: 11, id: 12 }      // A When asked .. K Source of the answer; L Record id
};
const REC_KINDS = { offer: 'Offers', mchange: 'Marketing changes', review: 'Improvement review', answer: 'Seller questions' };
const REC_ID = /^rec-[a-z0-9]{8,32}$/, REC_CHANGED = 'This changed since you opened it. Refresh.';
const REC_CONFLICT = 'This changed while it was saving, so I stopped. Check it in the Sheet before you tap again.', REC_OFFICE = 'Open the Office to do this.';
const REC_HELD = 'This is still being finished. Check What happened.';
const REC_CALLS = /^(Approve|Not quite|None of these|I don't understand|Skip|Picked [A-D])$/;
function recCells_(row, width) { const out = []; for (let i = 0; i < width; i++) { const v = row ? row[i] : ''; out.push(v === null || v === undefined ? '' : String(v)); } return out; }
// the record's version: a 53-bit fingerprint of its own cells (never its id), as the Sheet displays them
function recFp_(row, width) {
  const s = JSON.stringify(recCells_(row, width)); let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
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
// Which listing an offer belongs to: the whole address, word for word after the usual short forms (unit, city and direction included),
// never just the number and street. Listings rows are one home only when street address and city agree word for word (", WA" and a
// ZIP aside); a row with its city left blank or written differently is a separate home, so it never borrows another row's city. Each
// offer goes to the one home it fits best (its whole street address, then the most city words that agree); an offer that fits two
// equally (an offer without a city, when the street was listed in two cities), or none though it has the home's number, is unclear,
// and a save on that home is refused until the Offers tab or the Listings tab says which.
const REC_SHORT = { street: 'st', avenue: 'ave', av: 'ave', road: 'rd', drive: 'dr', lane: 'ln', court: 'ct', place: 'pl', boulevard: 'blvd', highway: 'hwy', parkway: 'pkwy', terrace: 'ter',
  circle: 'cir', north: 'n', south: 's', east: 'e', west: 'w', northeast: 'ne', northwest: 'nw', southeast: 'se', southwest: 'sw', apartment: 'unit', apt: 'unit', suite: 'unit', ste: 'unit', washington: 'wa' };
function recAddr_(s) { const out = []; String(s || '').toLowerCase().replace(/#/g, ' unit ').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).forEach(w => { if (!w) return; w = REC_SHORT[w] || w;
  if (!(w === 'unit' && out[out.length - 1] === 'unit')) out.push(w); }); return out.join(' '); }
function recTok_(s) { const a = recAddr_(s); return a ? a.split(' ') : []; }
function recPre_(x, y) { if (x.length > y.length) return false; for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false; return true; }   // y starts with x
function recPlace_(c) { return c.filter((w, i) => w !== 'wa' && w !== 'usa' && w !== 'us' && !/^\d{5}$/.test(w) && !(/^\d{4}$/.test(w) && /^\d{5}$/.test(c[i - 1] || ''))); }   // city words only: never the state, a ZIP (or the +4 right after it) or the country
function recCity_(x, y) { const n = Math.min(x.length, y.length); for (let i = 0; i < n; i++) if (x[i] !== y[i]) return false; return true; }   // a row's city agrees when every word matches as far as the shorter goes; a row without one agrees with any (it then binds only where its street address names one home)
// the Listings tab (A address, B city, D status) as homes: { a: street address words, c: city words }
function recHomes_(listings) { const out = [];
  (listings || []).forEach(r => { r = r || []; let a = recTok_(r[0]); const w = recTok_(r[1]), c = recPlace_(w);
    if (a.length < 2 || /^address$/i.test(String(r[0]).trim()) || /removed/i.test(String(r[3] || ''))) return;
    [w, c].some(v => v.length && a.length > v.length + 1 && recPre_(v, a.slice(a.length - v.length)) && (a = a.slice(0, a.length - v.length)));   // the city written in the address too, as the City column has it ("…, Bonney Lake, WA") or as its city words
    if (!out.some(x => x.a.join(' ') === a.join(' ') && x.c.join(' ') === c.join(' '))) out.push({ a: a, c: c }); });   // one home per street address and city exactly: a row without its city is never merged into one with a city (or the other way), so it never borrows one
  return out; }
// the home an address means: { h }, { amb: [homes] } when more than one fits as well, or {} when none does
function recOwner_(homes, s) { const t = recTok_(s); if (t.length < 2) return {};
  const score = homes.map(h => { const c = recPlace_(t.slice(h.a.length));
    return recPre_(h.a, t) && t[h.a.length] !== 'unit' && recCity_(h.c, c) ? 2 + h.a.length + Math.min(h.c.length, c.length) : 0; });   // the whole street address, then the city words that agree (none when either has no city: a tie, so held); a shorter one (no direction or unit) fits nothing
  const top = Math.max.apply(null, [0].concat(score)), best = homes.filter((h, i) => top && score[i] === top);
  return best.length === 1 ? { h: best[0] } : best.length ? { amb: best } : {}; }
// the offers that count for a listing (rows: the Offers tab with its header): { at, odd } row indexes, and err when a save must wait
function recOffersOn_(rows, address, listings) { const homes = recHomes_(listings), want = recOwner_(homes, address);
  if (recTok_(address).length < 2) return { at: [], odd: [], err: 'This doesn’t say which home.' };
  if (want.amb) return { at: [], odd: [], err: want.amb.some(h => !h.c.length) ? 'A Listings row for ' + String(address || '').trim() + ' has no city, so I can’t tell which listing it is. Add the city (or remove the extra row) in the Listings tab, then refresh.'
    : 'More than one listing matches ' + String(address || '').trim() + '. Make the addresses in the Listings tab tell them apart (unit or city), then refresh.' };
  const t0 = recTok_(address), longer = want.h ? [] : homes.filter(h => t0.length < h.a.length && recPre_(t0, h.a));   // the screen's address is a shorter form of a listing's
  const L = want.h || { a: t0, c: [] }, all = want.h ? homes : homes.concat([L]), at = [], odd = [];
  if (longer.length) { for (let i = 1; i < (rows || []).length; i++) { const r = rows[i] || [], o = r[1] && !/withdrawn|rejected|expired/i.test(String(r[9] || '')) ? recOwner_(homes, r[1]) : {}; if (o.h && longer.indexOf(o.h) >= 0) odd.push(i); }
    return { at: [], odd: odd, err: 'The Listings tab has ' + String(address || '').trim() + ' with more to its address (direction or unit). Use the whole address here, then refresh.' }; }
  for (let i = 1; i < (rows || []).length; i++) { const r = rows[i] || []; if (!r[1] || /withdrawn|rejected|expired/i.test(String(r[9] || ''))) continue;
    const o = recOwner_(all, r[1]);
    if (o.h === L) at.push(i);
    else if (o.amb ? o.amb.indexOf(L) >= 0 : !o.h && recTok_(r[1])[0] === L.a[0]) odd.push(i); }   // could be this home, or has its number and fits none
  return { at: at, odd: odd, err: odd.length ? 'The Offers tab has ' + odd.map(i => recWho_(rows[i])).join(', ') + ' under an address I can’t match to one listing. Make it match the Listings tab (unit and city too), then refresh.'
    : want.h && !want.h.c.length ? 'Add the city for ' + String(address || '').trim() + ' in the Listings tab, then refresh.' : '' }; }   // a listing without its city isn't a whole address: shown, never saved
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
// req: what the screen asked; tabs: { [tab]: display values, header first; Listings for an offer }; ctx: { who, now (the save's time, as text) }.
// Gives { ok: false, code, reason } (nothing to write), or { ok: true, tab, cells: [{ at, col, value, text }], targets, hub, what }.
// cells: at = index in rows (Sheet row = at + 1), col = 1-based column; text = keep as typed (never a formula).
function recPlan_(req, tabs, ctx) {
  const no = (code, reason) => ({ ok: false, code: code, reason: reason || REC_CHANGED });
  const who = recText_(ctx && ctx.who, 40).replace(/[^\p{L} .'’-]/gu, '') || 'Agent';
  const tab = REC_KINDS[req && req.kind]; if (!tab) return no('kind', 'That isn’t something this can save.');
  const rows = (tabs && tabs[tab]) || [];
  const one = ref => { const f = recFind_(tab, rows, ref); if (!f.err) return { at: f.at, r: rows[f.at] };
    return { bad: f.err === 'same' ? no('same', 'Two rows in ' + tab + ' read exactly the same, so I can’t tell which one you meant. Remove the extra one in the Sheet, then refresh.') : no(f.err === 'twice' ? 'twice' : 'changed') }; };
  const done = (cells, targets, what, hub) => ({ ok: true, tab: tab, cells: cells, targets: targets, what: what, hub: hub || null });
  if (req.kind === 'offer') {
    const on = recOffersOn_(rows, req.address, tabs.Listings), k = recHome_(req.address); if (on.err) return no('home', on.err);   // never another listing's offer
    const live = on.at, seen = Array.isArray(req.seen) ? req.seen : [];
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
  return done([{ at: f.at, col: 7, value: text, text: true }, { at: f.at, col: 8, value: who }, { at: f.at, col: 9, value: req.fix ? 'Fixed by ' + who : 'Answered' }, { at: f.at, col: 10, value: String((ctx && ctx.now) || ''), text: true }],
    [f.at], (req.fix ? 'Answer fixed: ' : 'Answered: ') + recText_(f.r[4], 60));
}
// The row as it must read after the save: its cells with the planned values.
function recAfter_(row, width, cells, at) { const out = recCells_(row, width); cells.forEach(c => { if (c.at === at) out[c.col - 1] = String(c.value); }); return out; }
// One fingerprint of a request, without its save id or sign-in, so a reused save id with different words is told apart from a retry.
function recSig_(req) { const keep = {}; ['kind', 'address', 'accept', 'seen', 'ref', 'status', 'note', 'call', 'undo', 'text', 'fix', 'who'].forEach(k => { if (req && req[k] !== undefined) keep[k] = req[k]; });
  return recFp_([JSON.stringify(keep)], 1); }
/* ---------- R6 record plan: END ---------- */
/* ---------- the client side, shared by the Office and the Desk (rule 19: one op, both screens) ----------
   Records.ref(tab, row)       what a screen sends for a record it shows (row: the loaded cells; the Record id rides at REC_TABS[tab].width)
   Records.offersOn(rows, address, listings)  the offers the engine counts for that listing: { at: row indexes, err }
   Records.withIds(rows, ids, tab, header)  joins a separately read Record id column onto loaded rows (that read may fail on an old grid)
   Records.save(req, host)     one save. host: { engine(body) -> answer, or null where there's no engine; who }
     office.ranchpnw.com and the web Desk: the engine's op 'record' (record id, version, script lock, a durable intent, read-back, save id).
     claude.ai has no engine and no lock, so these writes aren't made there at all: it says "Open the Office to do this." and writes nothing.
   It always resolves (never throws) to { ok, records, same, changed, unsure, conflict, code, reason, message }; message is what to show. */
const Records = (() => {
  const MSG = { busy: 'Busy for a moment. Try again.', unsure: 'I couldn’t confirm this saved. Refresh and check it before you tap again.',
    reach: 'Couldn’t reach your Sheet, so nothing is confirmed. Refresh and check it before you tap again.', signin: 'Sign in again, then try.' };
  const vals = r => (r && (r.values || (r.valueRanges && r.valueRanges[0] && r.valueRanges[0].values))) || [];
  function newOp() { const a = new Uint8Array(12); try { crypto.getRandomValues(a); } catch (e) { for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); }
    return 'rec-op-' + Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); }
  // ids: the Record id column read from row 1; header: whether rows[0] is the tab's header row (otherwise rows[0] is Sheet row 2)
  function withIds(rows, ids, tab, header) { const t = REC_TABS[tab], idv = vals(ids), off = header ? 0 : 1;
    (rows || []).forEach((r, i) => { const v = String(((idv[i + off] || [])[0]) || '').trim(); if (Array.isArray(r) && REC_ID.test(v)) { while (r.length < t.width) r.push(''); r[t.width] = v; } }); return rows; }
  function done(o) { o = o || {};
    if (o.ok) return Object.assign({ message: '' }, o);
    const message = o.changed || o.code === 'changed' || o.code === 'twice' ? REC_CHANGED : o.conflict ? REC_CONFLICT : o.code === 'held' ? REC_HELD : o.code === 'office' ? REC_OFFICE : o.busy ? MSG.busy : o.unsure ? MSG.unsure : o.reach ? MSG.reach : o.reason === 'locked' ? MSG.signin : o.reason || MSG.unsure;
    return Object.assign({}, o, { ok: false, message }); }
  const inflight = {};
  // One save. A tap while the same save is still out is not sent again. A save with no answer, or an engine error part way, goes once more
  // with the same save id: the engine then finishes what it started (or finds it done) and never writes twice.
  async function save(req, host) {
    req = Object.assign({}, req, { who: host.who }); if (!req.opId) req.opId = newOp();
    if (!host.engine) return done({ code: 'office', nowrite: true });   // no engine here (claude.ai): nothing is written by this path
    const key = req.kind + '|' + JSON.stringify(req.ref || req.accept || req.address || '');
    if (inflight[key]) return done({ busy: true, nowrite: true, code: 'inflight' });
    inflight[key] = 1;
    try {
      let last = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        let a; try { a = await host.engine(Object.assign({ op: 'record' }, req)); } catch (e) { a = null; }
        if (a && a.busy && attempt) return done({ unsure: true });   // the first try may still be writing: never say "nothing was written"
        if (a && (a.ok || a.nowrite || a.unsure || a.conflict || a.refused || a.reason === 'locked')) return done(a);
        last = a;   // no answer, or an engine error: ask once more with the same save id
      }
      return done(last ? Object.assign({ unsure: true }, last) : { reach: true });
    } finally { delete inflight[key]; }
  }
  return { ref: recRef_, fp: recFp_, find: recFind_, plan: recPlan_, offersOn: recOffersOn_, withIds, save, newOp, CHANGED: REC_CHANGED, CONFLICT: REC_CONFLICT, HELD: REC_HELD, OFFICE: REC_OFFICE, TABS: REC_TABS };
})();
if (typeof module !== 'undefined') module.exports = Records;
