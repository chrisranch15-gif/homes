// R6 · writes that matter, by record identity (engine side): node source/apps-script/test_records.js
// Runs the real Code.gs in the practice simulator on made-up rows. Nothing here touches Google.
// Each write type gets the release's acceptance cases: a normal tap, a row inserted above between the load and the tap, the record
// changed between the load and the tap, a double tap or retry, and an engine failure; plus the shared plan being the same code here
// and in the Office and Desk (source/app/src/records.js).
'use strict';
const fs = require('fs'), path = require('path');
const { loadEngine, Book } = require('../practice/gas_sim'), F = require('../practice/fixture'), Records = require('../app/src/records.js');
const KEY = 'practice-office-key-0123456789abcdef', HOME = F.HOME, CHANGED = 'This changed since you opened it. Refresh.';
let n = 0; const fails = [];
const check = (what, got, want) => { n++; const a = JSON.stringify(got), b = JSON.stringify(want); if (a !== b) fails.push(what + ': got ' + a + ', want ' + b); };
const OFFER_HEAD = ['Received', 'Address', 'Buyers', "Buyer's agent", 'Brokerage', 'Price', 'Financing', 'Earnest money', 'Seller credit asked', 'Status', 'Response due', 'Notes', 'Doc', 'Closing', 'Inspection', 'SOC offered', 'SOC asked'];
const TAG = Records.tag(F.data().Listings[1]), TIE = HOME + ' · ' + TAG;   // the practice listing's tag: offers logged from it carry it in their Listing cell (S)
const offer = (who, price, st) => ['2026-12-01 09:00', HOME, 'Practice Buyers (' + who + ')', 'Agent ' + who, 'Practice Realty', price, 'Conventional', 10000, 0, st || 'Received', '', '', '', '2027-01-15', '10 days', '', '', '', TIE];
function fresh(extra) {
  const data = F.data();
  data.Offers = [OFFER_HEAD, offer('Ana', 640000), offer('Ben', 655000), offer('Cy', 630000, 'Countered'), ['2026-11-01 09:00', '77 Other Home Rd', 'Other (Dee)', '', '', 400000, '', '', '', 'Received', '', '', '', '', '', '', '']];
  data['Marketing changes'] = [['When', 'Listing', 'Piece', 'Change asked', 'Status', 'Result link', 'Note'], ['2026-12-02 10:00', HOME, 'Flyer', 'Swap the hero photo', 'Ready', 'https://example.invalid/a', 'New hero'], ['2026-12-02 11:00', HOME, 'Page words', 'Write the story', 'Ready', '', 'LEDE: x']];
  data['Improvement review'] = [['Week of', '#', 'Title', 'What happened', "What I'd change", 'Before', 'After', 'Where', 'Test', "Chris's call", 'Note', 'Applied', 'Did it help?', 'Undo'], ['2026-11-30', 1, 'Title emails use first names', 'x', 'y', 'Hi team', 'Hi Pat', 'title emails', 'ok', '', '', '', '', ''], ['2026-11-30', 2, 'Shorter check-ins', 'x', 'y', 'a', 'b', 'TC', 'ok', 'Approve', '', '2026-12-01', '', '']];
  data['Seller questions'] = [['When asked', 'Seller code', 'Home', 'Stage', 'Question', 'Kind', 'Answer', 'Answered by', 'Status', 'Answered at', 'Source of the answer'], ['2026-12-03 09:00', F.CODE, HOME, '', 'When is the appraisal?', '', '', '', 'For Chris', '', ''], ['2026-12-03 09:05', F.CODE, HOME, '', 'Who pays escrow?', '', 'Split 50/50', 'Auto', 'Answered', '2026-12-03 09:06', 'contract']];
  data['Hub done'] = [['When', 'Thread', 'How', 'Subject']];
  if (extra) extra(data);
  const book = new Book('P', data);
  const E = loadEngine({ books: { P: book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid' });
  const tab = name => book.getSheetByName(name) ? book.getSheetByName(name).getDataRange().getDisplayValues() : null;
  const call = b => E.post(Object.assign({ type: 'office', key: KEY, op: 'record', who: 'Chris' }, b));
  // what a screen holds after loading: the display values (the Record id rides at the end when the tab has one)
  const load = name => { const t = Records.TABS[name], v = tab(name); return v.map(r => { r = r.slice(); while (r.length < Math.max(t.id, t.bind || 0)) r.push(''); return r; }); };
  const ref = (name, rows, i) => Records.ref(name, rows[i]);
  return { E, book, tab, call, load, ref, raw: name => book.getSheetByName(name).rows };
}
let op = 0; const id = () => 'op-test-' + String(++op).padStart(6, '0');
const insertAbove = (x, name, at, row) => x.book.getSheetByName(name).rows.splice(at, 0, row);
const json = x => JSON.stringify(x);
const on = rows => Records.offersOn(rows, HOME, F.data().Listings).at;   // the offers the engine counts for the practice listing

// 0. One plan, both sides: the block in Code.gs is the very same text the Office and Desk run (source/app/src/records.js)
{
  const cut = s => { const a = s.indexOf('/* ---------- R6 record plan: BEGIN'), b = s.indexOf('/* ---------- R6 record plan: END ---------- */'); return a >= 0 && b > a ? s.slice(a, b) : null; };
  const gs = cut(fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8')), js = cut(fs.readFileSync(path.join(__dirname, '../app/src/records.js'), 'utf8'));
  check('the plan block is in both files', [!!gs, !!js], [true, true]);
  check('the plan block is identical in the engine and in the Office/Desk module', gs === js, true);
  check('the version never includes the Record id', Records.fp(['a', 'b'], 2) === Records.fp(['a', 'b', 'rec-abcdef123456'], 2), true);
  check('any change to a cell changes the version', Records.fp(['a', 'b'], 2) === Records.fp(['a', 'c'], 2), false);
  check('a short row reads as blanks (the Sheets API drops trailing blanks)', Records.fp(['a'], 3) === Records.fp(['a', '', ''], 3), true);
}

const grab0 = (src, name) => { const i = src.indexOf('function ' + name + '('); if (i < 0) throw new Error('missing ' + name); let d = 0, j = src.indexOf('{', i); for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && !--d) break; } return src.slice(i, j + 1); };
// 0b. The Desk and the improvement loop use the same op (rule 19), and nothing in them writes these records by row number any more
{
  const src = f => fs.readFileSync(path.join(__dirname, '..', 'app', f), 'utf8'), ex = src('src/extras.js'), imp = src('src/improve.js'), ad = src('build_office.py'), bd = src('build.py'), app = src('src/app.js');
  check('Desk: no Offers!J or Marketing changes D/E written by row number', [/Offers!J' \+/.test(ex), /'Marketing changes'!(?:D|E)" \+ row/.test(ex)], [false, false]);
  check('Desk: offers and both marketing change taps use Records.save', [/Records\.save\(\{ kind: 'offer'/.test(ex), (ex.match(/Records\.save\(\{ kind: 'mchange'/g) || []).length], [true, 2]);
  check('Desk: the web Desk reaches the engine’s record op; claude.ai has no engine, so it doesn’t make these writes', [/window\.RANCH_RECORD = function/.test(ad), /engine: typeof window !== 'undefined' && typeof window\.RANCH_RECORD === 'function' \? window\.RANCH_RECORD : null, call: callTool/.test(ex)], [true, true]);
  { // the Desk's offers without their Listing cells (that read failed): nothing saved or tied, the reason shown
    const fn = new Function('Records', 'street', 'ui', grab0(ex, 'deskOffersOn') + '; return deskOffersOn;'), L = F.data().Listings, rows = [OFFER_HEAD.concat(['', 'Listing']), offer('Ana', 640000), offer('Ben', 650000).map((c, i) => i === 18 ? '' : c)];
    const on = fn(Records, () => HOME, { listRows: L, offersUnread: true })(rows), ok = fn(Records, () => HOME, { listRows: L })(rows);
    check('Desk: when the Listing column wasn’t read, offer saves and ties wait (err, no tie), and every offer path reads it', [!!on.err && /Listing column/.test(on.err), on.tie.length, on.cur, ok.cur === TAG, (ex.match(/on = deskOffersOn\(tab\)/g) || []).length, /ui\.offersUnread = !!\(r\[6\] && !r\[13\]\)/.test(ex)], [true, 0, '', true, 3, true]); }
  check('Desk: it reads every Listings row, and a grid that ends before S still loads its offers (only a grid error falls back to R)', [/range: 'Listings!A1:K' \}/.test(ex), /range: 'Offers!R1:S300' \}\)\.catch\(e => \/grid\|exceeds\|out of range\/i\.test\(\(e && e\.message\) \|\| String\(e\)\) \? callTool\('Google Sheets', 'get_values', \{ spreadsheetId: LIVE_SHEET, range: 'Offers!R1:R300' \}\)/.test(ex)], [true, true]);
  check('Desk: its stage, portal code and seller names come from the home’s Listings row that isn’t Removed (as the Office and the engine)', (ex.match(/filter\(x => homeKeyJs\(x\[0\]\) === k && !\/removed\/i\.test\(String\(x\[3\] \|\| ''\)\)\)\.pop\(\)/g) || []).length, 3);
  check('Desk: records.js is built in, before the tests and the app', bd.indexOf("open('src/records.js')") > 0 && bd.indexOf("open('src/records.js')") < bd.indexOf("open('src/tests.js')"), true);
  check('Desk: the improvement loop gets the op', /ImproveUI\.init\(\{ call: callTool, record: req => Records\.save\(req, deskRecHost\(\)\)/.test(app), true);
  check('Improve: review calls, Undo and answers are not written by row number', [/'Improvement review'!J\$\{row\}/.test(imp), /'Improvement review'!N\$\{row\}/.test(imp), /'Seller questions'!G\$\{row\}/.test(imp)], [false, false, false]);
  check('Improve: the playbook hears the row where the record is now', /improvement row \$\{at\}/.test(imp) && /improvement row \$\{x\.now \|\| row\}/.test(imp), true);
  // a save whose answer was lost comes back "same" on the retry: it landed, and this screen never ran its follow-ups, so they run now
  const oh = fs.readFileSync(path.join(__dirname, '..', 'office', 'index.html'), 'utf8');
  check('a “same” answer still runs the follow-ups (playbook, redo wake-up, Edits row) on the Office, the Desk and the loop', [/!res\.same &&/.test(imp), /if \(!res\.same\) (?:fire|\{)/.test(imp + ex + oh)], [false, false]);
  check('a marketing change tap sends the record its button was drawn for', [/data-act="mch-ok" data-row="\$\{row\}" \$\{deskMchAttrs\(r\)\}/.test(ex), /data-form="mch-redo" data-row="\$\{row\}" \$\{deskMchAttrs\(r\)\}/.test(ex)], [true, true]);
}

// 1. Offers (O12, D15): Mark accepted / Not accepted after all
{ // a normal tap
  const x = fresh(), rows = x.load('Offers'), seen = on(rows).map(i => x.ref('Offers', rows, i)), facing = () => ['Seller timeline', 'Listings', 'Sellers'].map(t0 => json(x.tab(t0))), before = facing();
  check('the home has its three offers (the other home’s offer is not one of them)', seen.length, 3);
  const r = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 2), seen, opId: id() });
  const now = x.tab('Offers');
  check('accept: ok', [r.ok, r.what], [true, 'offer accepted: Ana → Not accepted; Ben → Accepted; Cy → Not accepted']);
  check('accept: Ben accepted, Ana not accepted, Cy (countered) not accepted, the other home untouched', now.slice(1).map(r0 => r0[9]), ['Not accepted', 'Accepted', 'Not accepted', 'Received']);
  check('accept: the answer is the records as written, each with its new Record id', r.records.map(q => [q.row, q.values[9], /^rec-[a-z0-9]{16}$/.test(q.id)]), [[2, 'Not accepted', true], [3, 'Accepted', true], [4, 'Not accepted', true]]);
  check('accept: the Record id header is made once, in column R', now[0][17], 'Record id');
  check('accept: the other home’s offer gets no id (only records this save touched)', now[4][17] || '', '');
  check('accept: Hub done gets the line the screens used to write, tagged with its save id (so it is there once)', x.tab('Hub done').slice(1).map(r0 => [r0[1], r0[2].replace(/ · save:op-test-\d+$/, ''), r0[3], / · save:op-test-\d+$/.test(r0[2])]), [['offer-status:4242 practice ln', 'offer accepted', 'Ana → Not accepted; Ben → Accepted; Cy → Not accepted', true]]);
  check('accept: one “Record saves” row, done, with its plan (ids, versions before and after, cells)', x.tab('Record saves').slice(1).map(r0 => { const p = JSON.parse(r0[10]); return [r0[1], r0[2], r0[8], p.rows.length, p.rows.every(q => /^rec-/.test(q.id) && /^v/.test(q.old) && /^v/.test(q.new))]; }), [['offer', 'Offers', 'done', 3, true]]);
  check('accept: nothing seller-facing is written by the op (no timeline, listing or seller status)', facing(), before);
  // ripple (rule 22): the engine's next pass carries it, exactly as before
  x.E.call('ripple_'); x.E.call('ripple_');
  check('ripple still sees the accepted offer and marks the listing Pending', x.tab('Listings')[1][3], 'Pending');
  // reopen from the records as written (the screen redraws from the answer)
  const rows2 = x.load('Offers'), seen2 = on(rows2).map(i => x.ref('Offers', rows2, i));
  check('the answer’s versions are the Sheet’s versions', r.records.map(q => q.ver), seen2.map(s => s.ver));
  const re = x.call({ kind: 'offer', address: HOME, accept: null, seen: seen2, opId: id() });
  check('reopen: back to comparing', [re.ok, x.tab('Offers').slice(1, 4).map(r0 => r0[9])], [true, ['Received', 'Received', 'Received']]);
  check('reopen: found by id now, so the ids stay put', re.records.map(q => q.id), r.records.map(q => q.id));
}
{ // a row inserted above between the load and the tap
  const x = fresh(), rows = x.load('Offers'), seen = on(rows).map(i => x.ref('Offers', rows, i)), ben = x.ref('Offers', rows, 2);
  insertAbove(x, 'Offers', 1, ['2026-11-20 08:00', '500 Elsewhere Ave', 'Someone (Eve)', '', '', 1, '', '', '', 'Received', '', '', '', '', '', '', '']);
  const r = x.call({ kind: 'offer', address: HOME, accept: ben, seen, opId: id() }), now = x.tab('Offers');
  check('inserted above: still Ben (now Sheet row 4) is accepted', [r.ok, now[3][2], now[3][9], r.records.find(q => q.values[9] === 'Accepted').row], [true, 'Practice Buyers (Ben)', 'Accepted', 4]);
  check('inserted above: the inserted row is untouched', now[1].slice(0, 17), ['2026-11-20 08:00', '500 Elsewhere Ave', 'Someone (Eve)', '', '', '1', '', '', '', 'Received', '', '', '', '', '', '', '']);
}
{ // the record changed between the load and the tap; and a new offer logged since the load
  const x = fresh(), rows = x.load('Offers'), seen = on(rows).map(i => x.ref('Offers', rows, i)), ben = x.ref('Offers', rows, 2);
  x.raw('Offers')[2][5] = 660000;   // Ben's price corrected in the Sheet
  const before = json(x.tab('Offers')), w0 = x.book.writes, r = x.call({ kind: 'offer', address: HOME, accept: ben, seen, opId: id() });
  check('changed: refused with the plain message, nothing written', [r.ok, r.changed, r.nowrite, r.reason, json(x.tab('Offers')) === before, x.book.writes === w0, x.tab('Record saves')], [false, true, true, CHANGED, true, true, null]);
  const y = fresh(), rows2 = y.load('Offers'), seen2 = on(rows2).map(i => y.ref('Offers', rows2, i));
  y.raw('Offers').push(offer('Dot', 700000));
  const r2 = y.call({ kind: 'offer', address: HOME, accept: y.ref('Offers', rows2, 1), seen: seen2, opId: id() });
  check('a new offer logged since the load: refused (the comparison he saw is out of date)', [r2.ok, r2.changed, y.tab('Offers').slice(1).map(r0 => r0[9]).join()], [false, true, 'Received,Received,Countered,Received,Received']);
  const z = fresh(), rows3 = z.load('Offers'), seen3 = on(rows3).map(i => z.ref('Offers', rows3, i));
  z.raw('Offers')[3][9] = 'Accepted';   // accepted on another device
  const r3 = z.call({ kind: 'offer', address: HOME, accept: z.ref('Offers', rows3, 1), seen: seen3, opId: id() });
  check('another device accepted one meanwhile: refused, never two accepted', [r3.ok, r3.changed, z.tab('Offers').slice(1).filter(r0 => r0[9] === 'Accepted').length], [false, true, 1]);
}
{ // a double tap or retry writes once
  const x = fresh(), rows = x.load('Offers'), seen = on(rows).map(i => x.ref('Offers', rows, i)), o = id();
  const req = { kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 1), seen, opId: o };
  const a = x.call(req), w1 = x.book.writes, b = x.call(req);
  check('retry with the same save id: ok, “same”, nothing written again', [a.ok, b.ok, b.same, x.book.writes === w1, x.tab('Record saves').length - 1, x.tab('Hub done').length - 1], [true, true, true, true, 1, 1]);
  check('retry: gives back the records as they are', b.records.map(q => q.values[9]), ['Accepted', 'Not accepted', 'Not accepted']);
  const c = x.call(Object.assign({}, req, { accept: x.ref('Offers', rows, 2) }));
  check('the same save id with a different request: refused, nothing written', [c.ok, c.code, x.book.writes === w1], [false, 'reused', true]);
  const d = x.call(Object.assign({}, req, { opId: id() }));
  check('a second tap with its own save id after the first landed: refused as changed (never a second write)', [d.ok, d.changed, x.book.writes === w1], [false, true, true]);
}
{ // an engine failure gives an honest answer
  const x = fresh(), rows = x.load('Offers'), seen = on(rows).map(i => x.ref('Offers', rows, i));
  const lock = x.E.ctx.LockService.getScriptLock; x.E.ctx.LockService.getScriptLock = () => ({ tryLock: () => false, releaseLock() {}, hasLock: () => false });
  const busy = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 1), seen, opId: id() }); x.E.ctx.LockService.getScriptLock = lock;
  check('lock busy: not written, says so', [busy.ok, busy.busy, busy.nowrite, x.tab('Offers')[1][9]], [false, true, true, 'Received']);
  const rp = x.book.getSheetByName('Offers').getRange(1, 1).constructor.prototype, sv = rp.setValues;
  rp.setValues = function (v) { if (this.sheet.name === 'Offers' && this.col === 10) return this; return sv.call(this, v); };   // a write the Sheet silently drops
  const lost = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 1), seen, opId: id() }); rp.setValues = sv;
  check('a write the Sheet didn’t keep: a conflict, never “saved”; it says so, and What happened lists it for Chris', [lost.ok, lost.unsure, lost.message || lost.reason, x.tab('Record saves').slice(-1)[0][8], /A save didn’t finish/.test(json(x.tab('What happened')))], [false, true, Records.CONFLICT, 'conflict', true]);
  const blocked = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 1), seen, opId: id() });
  check('while that conflict is open, a new save of those offers is refused, nothing written', [blocked.ok, blocked.code, blocked.reason], [false, 'held', Records.HELD]);
  { const lr = x.raw('Record saves'); lr[lr.length - 1][8] = 'Checked'; }   // Chris looked and wrote Checked
  rp.setValues = function () { throw new Error('Service Spreadsheets failed while accessing document'); };
  const thrown = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 1), seen, opId: id() }); rp.setValues = sv;
  check('the Sheet throws mid-save: not ok, the reason comes back (the screens treat it as unsure)', [thrown.ok, /Service Spreadsheets failed/.test(thrown.reason)], [false, true]);
  const locked = x.E.post({ type: 'office', key: 'wrong', op: 'record', kind: 'offer' });
  check('wrong office password: locked, nothing read or written', locked.reason, 'locked');
  check('no save id: refused before anything is read', x.call({ kind: 'offer', address: HOME, seen, accept: null }).code, 'opid');
}

// 2. Marketing changes (O29, D14): Approve / Not quite with a note
{
  const x = fresh(), rows = x.load('Marketing changes');
  const r = x.call({ kind: 'mchange', ref: x.ref('Marketing changes', rows, 1), status: 'Approved', opId: id() });
  check('approve: row 2 Approved, row 3 untouched', [r.ok, x.tab('Marketing changes').slice(1).map(r0 => r0[4])], [true, ['Approved', 'Ready']]);
  const y = fresh(), rows2 = y.load('Marketing changes');
  insertAbove(y, 'Marketing changes', 1, ['2026-12-04 08:00', '77 Other Home Rd', 'Postcard', 'New one', 'Ready', '', '']);
  const r2 = y.call({ kind: 'mchange', ref: y.ref('Marketing changes', rows2, 2), status: 'Redo', note: '=SUM(1) make it warmer', opId: id() }), now = y.tab('Marketing changes');
  check('redo after a row was inserted above: the page words row (now row 4) gets it, with the note', [r2.ok, now[3][2], now[3][4], now[3][3]], [true, 'Page words', 'Redo', 'Write the story · Chris: =SUM(1) make it warmer']);
  check('redo: the inserted row and the flyer row are untouched', [now[1][4], now[2][4]], ['Ready', 'Ready']);
  { const rp = y.book.getSheetByName('Offers').getRange(1, 1).constructor.prototype, sv = rp.setValues, raw = []; rp.setValues = function (v) { raw.push(v[0]); return sv.call(this, v); };
    y.call({ kind: 'review', ref: y.ref('Improvement review', y.load('Improvement review'), 1), call: 'Not quite', note: '=HYPERLINK("http://x.invalid")', opId: id() }); rp.setValues = sv;
    check('a note that looks like a formula is written as text (with the apostrophe Sheets hides)', [raw.some(r => r.indexOf('\'=HYPERLINK("http://x.invalid")') >= 0), y.tab('Improvement review')[1][10]], [true, '=HYPERLINK("http://x.invalid")']); }
  const z = fresh(), rows3 = z.load('Marketing changes'); z.raw('Marketing changes')[1][6] = 'New hero, v2';
  const r3 = z.call({ kind: 'mchange', ref: z.ref('Marketing changes', rows3, 1), status: 'Approved', opId: id() });
  check('changed since load (the marketer revised it): refused, still Ready', [r3.ok, r3.reason, z.tab('Marketing changes')[1][4]], [false, CHANGED, 'Ready']);
  const o = id(), req = { kind: 'mchange', ref: x.ref('Marketing changes', rows, 2), status: 'Approved', opId: o };
  x.call(req); const w = x.book.writes, again = x.call(req);
  check('double tap: one write', [again.same, x.book.writes === w], [true, true]);
  check('“Not quite” needs a note', x.call({ kind: 'mchange', ref: x.ref('Marketing changes', x.load('Marketing changes'), 1), status: 'Redo', note: ' ', opId: id() }).code, 'kind');
}

// 3. Improvement review (O39): a call, a pick, Undo
{
  const x = fresh(), rows = x.load('Improvement review');
  const r = x.call({ kind: 'review', ref: x.ref('Improvement review', rows, 1), call: 'Not quite', note: 'Use their first name only', opId: id() });
  check('call: J and K on the right row', [r.ok, x.tab('Improvement review')[1].slice(9, 11), r.records[0].row], [true, ['Not quite', 'Use their first name only'], 2]);
  const y = fresh(), rows2 = y.load('Improvement review');
  insertAbove(y, 'Improvement review', 1, ['2026-12-07', 1, 'A new item', '', '', '', '', '', '', '', '', '', '', '']);
  const u = y.call({ kind: 'review', ref: y.ref('Improvement review', rows2, 2), undo: true, opId: id() }), now = y.tab('Improvement review');
  check('undo after an insert above: the approved item (now row 4) is undone, the new one untouched', [u.ok, now[3][2], now[3][13], now[1][13], u.records[0].row], [true, 'Shorter check-ins', 'Undo', '', 4]);
  check('a pick is one of the choices', y.call({ kind: 'review', ref: y.ref('Improvement review', y.load('Improvement review'), 2), call: 'Picked B', opId: id() }).ok, true);
  check('anything else is refused', y.call({ kind: 'review', ref: y.ref('Improvement review', y.load('Improvement review'), 3), call: 'Delete everything', opId: id() }).code, 'kind');
  const z = fresh(), rows3 = z.load('Improvement review'); z.raw('Improvement review')[1][6] = 'Hi Pat,';
  check('changed since load (reworked): refused, no call written', [z.call({ kind: 'review', ref: z.ref('Improvement review', rows3, 1), call: 'Approve', opId: id() }).changed, z.tab('Improvement review')[1][9]], [true, '']);
}

// 4. Seller questions (O39): answer, or fix an auto-answer
{
  const x = fresh(), rows = x.load('Seller questions');
  const r = x.call({ kind: 'answer', ref: x.ref('Seller questions', rows, 1), text: 'The appraiser visits next Tuesday.', opId: id() }), now = x.tab('Seller questions');
  check('answer: G..I on the right row, the time in J', [r.ok, now[1].slice(6, 9), !!now[1][9]], [true, ['The appraiser visits next Tuesday.', 'Chris', 'Answered'], true]);
  check('answer: the portal shows it (answered, at a real time)', /^answered/i.test(now[1][8]) && !isNaN(new Date(x.raw('Seller questions')[1][9]).getTime()), true);
  const y = fresh(), rows2 = y.load('Seller questions');
  insertAbove(y, 'Seller questions', 1, ['2026-12-04 07:00', F.OTHER, '77 Other Home Rd', '', 'Other question', '', '', '', 'For Chris', '', '']);
  const f = y.call({ kind: 'answer', ref: y.ref('Seller questions', rows2, 2), text: '1/2 each, per the contract', fix: true, opId: id() }), now2 = y.tab('Seller questions');
  check('fix after an insert above: the escrow question (now row 4) is fixed; the other seller’s question untouched', [f.ok, now2[3][4], now2[3][6], now2[3][8], now2[1][6]], [true, 'Who pays escrow?', '1/2 each, per the contract', 'Fixed by Chris', '']);
  check('a date-looking answer stays as typed', y.raw('Seller questions')[3][6], '1/2 each, per the contract');
  const z = fresh(), rows3 = z.load('Seller questions'); z.raw('Seller questions')[2][6] = 'Changed by the auto-answer';
  check('changed since load: refused', z.call({ kind: 'answer', ref: z.ref('Seller questions', rows3, 2), text: 'Mine', fix: true, opId: id() }).reason, CHANGED);
  const o = id(), req = { kind: 'answer', ref: x.ref('Seller questions', x.load('Seller questions'), 2), text: 'Each side pays half.', fix: true, opId: o };
  x.call(req); const w = x.book.writes; check('retry of an answer: one write', [x.call(req).same, x.book.writes === w], [true, true]);
  check('the name comes from the agent’s profile, never fixed to one agent', fresh().call({ kind: 'answer', ref: fresh().ref('Seller questions', fresh().load('Seller questions'), 1), text: 'x', who: 'Dana', opId: id() }).records[0].values.slice(7, 9), ['Dana', 'Answered']);
}

// 5. Identity: the Record id column, duplicates, backfill
{
  const x = fresh(d => { d['Marketing changes'][0][7] = 'Owner'; });
  check('column H used for something else: refused, nothing written', [x.call({ kind: 'mchange', ref: x.ref('Marketing changes', x.load('Marketing changes'), 1), status: 'Approved', opId: id() }).code, x.tab('Marketing changes')[1][4]], ['setup', 'Ready']);
  const y = fresh(d => d.Offers.push(offer('Ana', 640000)));   // the same offer logged twice
  const rows = y.load('Offers'), seen = on(rows).map(i => y.ref('Offers', rows, i));
  const r = y.call({ kind: 'offer', address: HOME, accept: y.ref('Offers', rows, 1), seen, opId: id() });
  check('two identical rows and no ids yet: refused with what to do, nothing written', [r.ok, r.code, /read exactly the same/.test(r.reason), y.tab('Offers').slice(1).map(r0 => r0[9]).join()], [false, 'same', true, 'Received,Received,Countered,Received,Received']);
  const msg = y.E.call('recordIds'); const ids = y.tab('Offers').slice(1).map(r0 => r0[17]);
  check('recordIds gives every row an id once', [/Offers: 5 new ids/.test(msg), new Set(ids).size, ids.every(v => /^rec-/.test(v))], [true, 5, true]);
  check('recordIds again: nothing new', /Offers: 0 new ids/.test(y.E.call('recordIds')), true);
  const rows2 = y.load('Offers'), seen2 = on(rows2).map(i => y.ref('Offers', rows2, i));
  const r2 = y.call({ kind: 'offer', address: HOME, accept: y.ref('Offers', rows2, 5), seen: seen2, opId: id() });
  check('with ids, the duplicate can be told apart: the one he tapped is accepted', [r2.ok, y.tab('Offers')[5][9], y.tab('Offers')[1][9]], [true, 'Accepted', 'Not accepted']);
  const z = fresh(); z.E.call('recordIds'); const zr = z.load('Offers'), ben = z.ref('Offers', zr, 2);
  z.raw('Offers').splice(2, 1);   // Ben's offer deleted from the Sheet
  check('a record that is gone: refused as changed', z.call({ kind: 'offer', address: HOME, accept: ben, seen: on(zr).map(i => z.ref('Offers', zr, i)), opId: id() }).changed, true);
  // a blank row is never a record: a screen that lost its row (and sends an empty one) can't land in an empty row of the tab
  const v = fresh(d => d['Marketing changes'].splice(2, 0, ['', '', '', '', '', '', '']));
  const vb = v.call({ kind: 'mchange', ref: Records.ref('Marketing changes', []), status: 'Approved', opId: id() });
  check('an empty row sent: refused as changed, the blank row in the tab untouched', [vb.ok, vb.changed, v.tab('Marketing changes')[2].join('')], [false, true, '']);
  const u = fresh(); u.E.call('recordIds'); const ur = u.load('Marketing changes'), keep = u.ref('Marketing changes', ur, 1);
  for (let i = 0; i < 7; i++) u.raw('Marketing changes')[1][i] = '';   // the row was cleared by hand; only its id is left
  const ub = u.call({ kind: 'mchange', ref: { id: keep.id, ver: Records.ref('Marketing changes', []).ver }, status: 'Approved', opId: id() });
  check('a cleared row that kept its id: refused, nothing written into it', [ub.ok, u.tab('Marketing changes')[1].slice(0, 7).join('')], [false, '']);
  // names come from the agent's profile, accents and all (rule 18)
  const w = fresh(), wr = w.load('Seller questions');
  const wa = w.call({ kind: 'answer', ref: w.ref('Seller questions', wr, 1), text: 'Tuesday at 10.', who: 'José', opId: id() });
  check('an agent named José is saved as José (Answered by), never cut short', [wa.ok, w.tab('Seller questions')[1][7]], [true, 'José']);
}

// 6. The screens' side (source/app/src/records.js): the engine path's retry, and the claude.ai path (no engine: the Sheets connector)
(async () => {
  const conn = x => ({ calls: [], fail: null, call(server, name, input) { this.calls.push(name); if (this.fail && this.fail(name, input)) return Promise.reject(new Error('Connector error'));
    const r = x.E.post({ type: 'office', key: KEY, op: 'tool', server, name, input }); return r.ok ? Promise.resolve(r.result) : Promise.reject(new Error(r.reason)); } });
  const host = (x, c, engine) => ({ engine: engine || null, call: (a, b, i) => c.call(a, b, i), sheet: 'P', who: 'Chris', stamp: () => '2026-12-05 10:00' });
  { // engine path: a request that got no answer goes once more with the same save id, and lands once
    const x = fresh(), rows = x.load('Offers'), seen = on(rows).map(i => x.ref('Offers', rows, i)); let sent = 0;
    const engine = b => { sent++; const a = x.E.post(Object.assign({ type: 'office', key: KEY }, b)); if (sent === 1) return Promise.reject(new Error('Failed to fetch')); return Promise.resolve(a); };   // the first answer is lost on the way back
    const r = await Records.save({ kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 1), seen }, host(x, conn(x), engine));
    check('engine path: lost answer, sent again with the same save id: ok, “same”, one write', [r.ok, r.same, sent, x.tab('Record saves').length - 1, x.tab('Offers')[1][9]], [true, true, 2, 1, 'Accepted']);
    const dead = await Records.save({ kind: 'offer', address: HOME, accept: null, seen }, host(x, conn(x), () => Promise.reject(new Error('Failed to fetch'))));
    check('engine path: no answer at all: says nothing is confirmed (never “saved”)', [dead.ok, dead.reach, /nothing is confirmed/.test(dead.message)], [false, true, true]);
    let tries = 0; const slow = await Records.save({ kind: 'offer', address: HOME, accept: null, seen }, host(x, conn(x), () => ++tries === 1 ? Promise.reject(new Error('The operation was aborted')) : Promise.resolve({ ok: false, nowrite: true, busy: true, reason: 'Busy for a moment. Try again.' })));
    check('engine path: no answer, then “busy” on the retry (the first may still be writing): unsure, never “nothing written”', [slow.ok, slow.unsure, !!slow.nowrite, slow.message], [false, true, false, 'I couldn\u2019t confirm this saved. Refresh and check it before you tap again.']);
    let asked = 0; const hold = await Records.save({ kind: 'offer', address: HOME, accept: null, seen }, host(x, conn(x), () => { asked++; return Promise.resolve({ ok: false, nowrite: true, refused: true, code: 'held', reason: Records.HELD }); }));
    check('Office and Desk: a save refused because another is still being finished says so in those words, asked once (no retry)', [hold.ok, hold.message, asked], [false, 'This is still being finished. Check What happened.', 1]);
    const err = await Records.save({ kind: 'offer', address: HOME, accept: null, seen }, host(x, conn(x), () => Promise.resolve({ ok: false, reason: 'Exceeded maximum execution time' })));
    check('engine path: an engine error mid-save: unsure, with the honest message', [err.ok, err.unsure, err.message], [false, true, 'I couldn\u2019t confirm this saved. Refresh and check it before you tap again.']);
  }
  { // claude.ai (no engine, no lock): these writes aren't made there at all; it says where to do them and touches nothing
    const x = fresh(), c = conn(x), before = x.book.writes, rows = x.load('Offers'), mrows = x.load('Marketing changes'), irows = x.load('Improvement review'), qrows = x.load('Seller questions');
    const reqs = [{ kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 2), seen: on(rows).map(i => x.ref('Offers', rows, i)) }, { kind: 'mchange', ref: x.ref('Marketing changes', mrows, 1), status: 'Approved' },
      { kind: 'review', ref: x.ref('Improvement review', irows, 1), call: 'Approve' }, { kind: 'answer', ref: x.ref('Seller questions', qrows, 1), text: 'Tuesday at 10.' }];
    const got = await Promise.all(reqs.map(q => Records.save(q, host(x, c))));
    check('claude.ai: every one of these writes says “Open the Office to do this.” and writes nothing (no connector call at all)', [got.map(g => [g.ok, g.message]), c.calls.length, x.book.writes - before],
      [reqs.map(() => [false, 'Open the Office to do this.']), 0, 0]);
  }
  // 7. P1 (Dec 5 review): a save that stops part way is finished exactly once, or held as a conflict; never left half-done
  { const clean = fresh(), cr = clean.load('Offers'), cseen = on(cr).map(i => clean.ref('Offers', cr, i));
    const want = (() => { const r = clean.call({ kind: 'offer', address: HOME, accept: clean.ref('Offers', cr, 2), seen: cseen, opId: 'op-fault-000000' }); return [r.ok, clean.tab('Offers').slice(1).map(r0 => r0[9]).join()]; })();
    const total = (() => { const x = fresh(); let w = 0; x.book.onWrite = () => { w++; }; const rows = x.load('Offers'); x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 2), seen: on(rows).map(i => x.ref('Offers', rows, i)), opId: 'op-fault-000000' }); return w; })();
    check('faults: a clean accept is the reference (Ben accepted, Ana and Cy not, the other home untouched)', want, [true, 'Not accepted,Accepted,Not accepted,Received']);
    const kinds = []; let finishedByRetry = 0, finishedByPass = 0, partialHeld = 0;
    for (let k = 1; k <= total; k++) for (const how of ['retry', 'pass']) {
      const x = fresh(), rows = x.load('Offers'), req = { kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 2), seen: on(rows).map(i => x.ref('Offers', rows, i)), opId: 'op-fault-' + String(k).padStart(6, '0') };
      let w = 0; x.book.onWrite = (name) => { if (++w === k) { x.book.onWrite = null; throw new Error('Practice: Sheets stopped after write ' + k + ' (' + name + ')'); } };
      const first = x.call(req); x.book.onWrite = null;
      const mid = x.tab('Offers').slice(1).map(r0 => r0[9]).join(), log = x.tab('Record saves'), st = log ? log.slice(-1)[0][8] : '';
      if (first.ok) { kinds.push('ok@' + k); continue; }
      if (st === 'pending' && mid !== want[1]) {   // part-written: the queue and ripple must not act on it
        const held = x.E.call('recHide_', x.book, 'Offers', x.book.getSheetByName('Offers').getDataRange().getValues()).slice(1).filter(r0 => r0.length).map(r0 => r0[2]);
        if (held.join() === 'Other (Dee)') partialHeld++; else fails.push('faults: write ' + k + ' left a part-written save the queue could read: ' + held.join()); }
      let after;
      if (how === 'retry') { after = x.call(req); if (after.ok) finishedByRetry++; }
      else { x.E.call('recSettle_'); after = { ok: x.tab('Record saves') && x.tab('Record saves').slice(-1)[0][8] === 'done' }; if (after.ok) finishedByPass++; else if (!x.tab('Record saves') || x.tab('Record saves').length < 2) after = x.call(req); }
      const end = x.tab('Offers').slice(1).map(r0 => r0[9]).join(), hub = x.tab('Hub done').slice(1).filter(r0 => r0[1] === 'offer-status:4242 practice ln').length, saves = (x.tab('Record saves') || [[]]).slice(1);
      if (!after.ok || end !== want[1] || hub !== 1 || saves.length !== 1 || saves[0][8] !== 'done' || (x.tab('Open saves') || [[]]).length > 1) fails.push('faults: stopped after write ' + k + ', then ' + how + ': ' + json([after.ok, end, hub, saves.map(r0 => r0[8])]));
      n++;
    }
    check('faults: every stopping point was tried (ids, the Open saves listing, the log, the intent, each row, the saved mark, the Hub done marks either side of its line, the done mark), by retry and by the next pass', [total, kinds.length], [20, 0]);
    check('faults: part-written saves existed, and the queue saw none of their records', partialHeld > 0, true);
    check('faults: all finished exactly once (one Hub done line, one log row, done)', [finishedByRetry, finishedByPass > 0], [total, true]);
  }
  { // the same for a one-row save (a seller's answer, with its time): stopped after any write, then retried: answered once, as planned
    const go = (x, k) => { const q = x.load('Seller questions'); return { kind: 'answer', ref: x.ref('Seller questions', q, 1), text: 'Tuesday at 10.', opId: 'op-ans-' + String(k).padStart(6, '0') }; };
    const total = (() => { const x = fresh(); let w = 0; x.book.onWrite = () => { w++; }; x.call(go(x, 0)); return w; })(); let good = 0;
    for (let k = 1; k <= total; k++) { const x = fresh(), req = go(x, k); let w = 0; x.book.onWrite = () => { if (++w === k) { x.book.onWrite = null; throw new Error('Practice: stopped'); } };
      x.call(req); x.book.onWrite = null; const r2 = x.call(req), row = x.tab('Seller questions')[1], log = x.tab('Record saves').slice(1);
      if (r2.ok && row[6] === 'Tuesday at 10.' && row[7] === 'Chris' && row[8] === 'Answered' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[-+]\d\d:\d\d$/.test(row[9]) && log.length === 1 && log[0][8] === 'done') good++; else fails.push('answer fault after write ' + k + ': ' + json([r2.ok, row.slice(6, 10), log.map(r0 => r0[8])])); }
    check('faults (one row): every stopping point, retried with the same save id: answered once, as planned, time stamped with its offset', [good, total > 5], [total, true]);
  }
  { // a part-written save whose record then changed by hand: a conflict, nothing more written, held until a later save of it finishes
    const x = fresh(), rows = x.load('Offers'), req = { kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 2), seen: on(rows).map(i => x.ref('Offers', rows, i)), opId: 'op-conflict-0001' };
    // stop right after the first status cell is written
    x.book.onWrite = (name, row) => { if (name === 'Offers' && row > 1) { const v = x.tab('Offers')[row - 1][9]; if (/accepted/i.test(v)) { x.book.onWrite = null; throw new Error('Practice: stopped'); } } };
    const first = x.call(req); x.book.onWrite = null;
    const part = x.tab('Offers').slice(1).map(r0 => r0[9]).join();
    x.raw('Offers')[3][5] = 640001;   // Cy's price corrected by hand in between
    const again = x.call(req), saves = x.tab('Record saves').slice(1);
    check('conflict: part-written, then a record changed: the retry stops, writes nothing more, and says so', [first.ok, part !== 'Not accepted,Accepted,Not accepted,Received', again.ok, again.conflict, x.tab('Offers').slice(1).map(r0 => r0[9]).join() === part, saves[0][8]], [false, true, false, true, true, 'conflict']);
    check('conflict: What happened lists it for Chris; the queue leaves those offers alone', [/A save didn’t finish/.test(json(x.tab('What happened'))), x.E.call('recHide_', x.book, 'Offers', x.book.getSheetByName('Offers').getDataRange().getValues()).slice(1).filter(r0 => r0.length).length], [true, 1]);
    x.E.call('recSettle_');
    check('conflict: the next pass leaves it as a conflict (never finishes it over a change)', x.tab('Record saves').slice(1)[0][8], 'conflict');
    const rows2 = x.load('Offers'), req2 = { kind: 'offer', address: HOME, accept: null, seen: on(rows2).map(i => x.ref('Offers', rows2, i)), opId: 'op-conflict-0002' }, snap = json(x.tab('Offers')), w0 = x.book.writes, no2 = x.call(req2);
    check('conflict: a new save of those offers is refused (“still being finished”), nothing written, still held', [no2.ok, no2.code, no2.reason, json(x.tab('Offers')) === snap, x.book.writes - w0, x.tab('Record saves').length - 1], [false, 'held', 'This is still being finished. Check What happened.', true, 0, 1]);
    x.raw('Record saves')[1][8] = 'Checked';   // Chris looks, puts it right and writes Checked
    const rows3 = x.load('Offers'), ok2 = x.call(Object.assign({}, req2, { seen: on(rows3).map(i => x.ref('Offers', rows3, i)), opId: 'op-conflict-0003' }));
    check('conflict: once Chris writes Checked, it is released and the next save goes through', [ok2.ok, x.E.call('recHide_', x.book, 'Offers', x.book.getSheetByName('Offers').getDataRange().getValues()).slice(1).filter(r0 => r0.length).length, (x.tab('Open saves') || []).length - 1], [true, 4, 0]);
  }
  { // ripple_ and the queue never act on a save still in flight
    const x = fresh(), rows = x.load('Offers'), req = { kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 2), seen: on(rows).map(i => x.ref('Offers', rows, i)), opId: 'op-held-000001' };
    x.book.onWrite = (name, row) => { if (name === 'Offers' && row > 1 && /^Accepted$/.test(x.tab('Offers')[row - 1][9])) { x.book.onWrite = null; throw new Error('Practice: stopped'); } };
    x.call(req); x.book.onWrite = null;
    const st = x.tab('Record saves').slice(-1)[0][8], ben = x.tab('Offers')[2][9];
    check('held: Ben’s offer reads Accepted while its save is still pending', [st, ben], ['pending', 'Accepted']);
    check('held: pageStatus_ and the queue read no accepted offer for this home yet', x.E.call('recHide_', x.book, 'Offers', x.book.getSheetByName('Offers').getDataRange().getValues()).slice(1).filter(r0 => r0.length && /^Accepted$/.test(r0[9])).length, 0);
  }
  { // ripple: a home whose offer save is a conflict keeps its last state (never "back on the market" because a save didn't finish)
    const x = fresh(); x.E.call('recordIds'); x.E.call('ripple_');   // the engine's memory of every home, as it is now
    const rows = x.load('Offers'), acc = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 2), seen: on(rows).map(i => x.ref('Offers', rows, i)), opId: id() });
    x.E.call('ripple_'); const pend = [x.tab('Listings')[1][3], x.tab('Seller timeline').filter(r0 => /Mutual acceptance/.test(r0[2])).length];
    const rows2 = x.load('Offers'), req = { kind: 'offer', address: HOME, accept: null, seen: on(rows2).map(i => x.ref('Offers', rows2, i)), opId: 'op-reopen-00001' };
    x.book.onWrite = (name, row) => { if (name === 'Offers' && row > 1 && /^Received$/.test(x.tab('Offers')[row - 1][9])) { x.book.onWrite = null; throw new Error('Practice: stopped'); } };
    x.call(req); x.book.onWrite = null; x.raw('Offers')[3][5] = 630001;   // a part-written "Not accepted after all", then Cy's price edited by hand
    x.E.call('ripple_');
    const st = x.tab('Record saves').slice(-1)[0][8], back = x.tab('Seller timeline').filter(r0 => /Back on the market/.test(r0[2])).length;
    check('ripple: Pending after Accepted (unchanged, owner decision); then a part-written reopen that conflicts: the home stays Pending, no “Back on the market”', [acc.ok, pend, st, x.tab('Listings')[1][3], back], [true, ['Pending', 1], 'conflict', 'Pending', 0]);
  }
  { // a save the Sheet keeps refusing: tried each pass; after an hour it's a conflict, listed in What happened (never held silently)
    const x = fresh(), q = x.load('Seller questions'), req = { kind: 'answer', ref: x.ref('Seller questions', q, 1), text: 'Tuesday at 10.', opId: 'op-stuck-000001' };
    const rp = x.book.getSheetByName('Seller questions').getRange(1, 1).constructor.prototype, sv = rp.setValues;
    rp.setValues = function (v) { if (this.sheet.name === 'Seller questions' && this.row > 1) throw new Error('Practice: protected range'); return sv.call(this, v); };
    const r1 = x.call(req); x.E.call('recSettle_'); const st1 = x.tab('Record saves').slice(-1)[0][8];
    const log = x.book.getSheetByName('Record saves'), pl = JSON.parse(log.rows[1][10]); pl.t -= 2 * 3600e3; log.rows[1][10] = JSON.stringify(pl);   // two hours later
    x.E.call('recSettle_'); rp.setValues = sv;
    check('stuck: a refused write stays pending at first (nothing claimed), then after an hour is a conflict Chris sees', [r1.ok, st1, x.tab('Record saves').slice(-1)[0][8], /kept refusing it/.test(json(x.tab('What happened')))], [false, 'pending', 'conflict', true]);
  }
  // 8. P1 (Dec 5 review): which listing an offer belongs to is its whole address, never a short key that two listings share
  { const L = [['Address', 'City', 'Price', 'Status'], ['4242 Practice Ln E', 'Bonney Lake', 1, 'Active'], ['4242 Practice Ln W', 'Bonney Lake', 1, 'Active'], ['100 Main St', 'Tacoma', 1, 'Active'], ['100 Main St Unit 2', 'Tacoma', 1, 'Active'], ['9 Elm St', 'Tacoma', 1, 'Active'], ['9 Elm St', 'Renton', 1, 'Active']];
    const H = ['Received', 'Address', 'Buyers', 'Agent', 'Brokerage', 'Price', 'Financing', 'EM', 'Credit', 'Status'], o = (a, w, st) => ['2026-12-01', a, 'B (' + w + ')', '', '', 1, '', '', '', st || 'Received'];
    const rows = [H, o('4242 Practice Ln E', 'East'), o('4242 Practice Ln W', 'West'), o('4242 Practice Ln E, Bonney Lake WA 98391', 'EastCity'), o('100 Main St', 'Plain'), o('100 Main St #2', 'Unit'), o('100 Main St, Tacoma', 'PlainCity')];
    const who = (r, rs) => r.at.map(i => (rs || rows)[i][2]).join();
    const odd = (r, rs) => (r.odd || []).map(i => (rs || rows)[i][2]).join();
    check('identity: E and W share the short key, never each other’s offers (an offer without its city is only ever unclear)', [who(Records.offersOn(rows, '4242 Practice Ln E', L)), odd(Records.offersOn(rows, '4242 Practice Ln E', L)), who(Records.offersOn(rows, '4242 Practice Ln W', L)), odd(Records.offersOn(rows, '4242 Practice Ln W', L))], ['B (EastCity)', 'B (East)', '', 'B (West)']);
    check('identity: a unit is its own listing; "#2" is "Unit 2"; beside a unit at the same street, an untied offer is never bound by address (round 10)', [who(Records.offersOn(rows, '100 Main St', L)), /PlainCity/.test(odd(Records.offersOn(rows, '100 Main St', L))), odd(Records.offersOn(rows, '100 Main St', L)).indexOf('Unit') < 0, odd(Records.offersOn(rows, '100 Main St Unit 2', L))], ['', true, true, 'B (Unit)']);
    check('identity: two listings at the same street address in different cities: refused, nothing decided', [!!Records.offersOn(rows, '9 Elm St', L).err, /More than one listing/.test(Records.offersOn(rows, '9 Elm St', L).err)], [true, true]);
    const rows2 = [H, o('9 Elm St Tacoma', 'T'), o('9 Elm St', 'Unclear')], L2 = [L[0], L[5], L[6]];
    check('identity: an offer that could be either listing is named and refused; with the same street address in another city on the tab, even the one naming its city is held (round 10: a city never rules a row out)', [/Unclear/.test(Records.offersOn(rows2, '9 Elm St Tacoma', L2).err || ''), who(Records.offersOn(rows2, '9 Elm St Tacoma', L2), rows2)], [true, '']);
    // through the engine: accepting East never marks West "Not accepted"
    const x = fresh(d => { d.Listings.push(['4242 Practice Ln W', 'Bonney Lake (Tehaleh)', 1, 'Active', '', '', '', '', '', '']); d.Offers.push(['2026-12-01 09:00', '4242 Practice Ln W', 'Practice Buyers (West)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '4242 Practice Ln W · ' + Records.tag(d.Listings[d.Listings.length - 1])]); });
    const xr = x.load('Offers'), xl = x.tab('Listings'), mine = Records.offersOn(xr, HOME, xl).at;
    const r = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', xr, 2), seen: mine.map(i => x.ref('Offers', xr, i)), opId: id() });
    check('identity (engine): accept on E: E’s offers change, W’s offer stays Received', [r.ok, x.tab('Offers').slice(1).map(r0 => r0[2] + ':' + r0[9]).filter(v => /West/.test(v))[0]], [true, 'Practice Buyers (West):Received']);
    const L3 = [L[0], ['19917 145th St E', 'Bonney Lake', 1, 'Sold', '', '', '', 'OLD-0001'], ['19917 145th St E', 'Bonney Lake', 1, 'Active', '', '', '', 'NEW-0001']], r3 = [H, o('19917 145th St E', 'Ben'), o('19917 145th St, Bonney Lake', 'Ana', 'Accepted')];
    const on3 = Records.offersOn(r3, '19917 145th St E', L3);
    check('identity: one home listed twice (an old Sold row and the new one) is one home, never “more than one listing”', /More than one listing/.test(on3.err || ''), false);
    const L3b = [L[0], L3[1], ['19917 145th St E', 'Bonney Lake (Tehaleh)', 1, 'Active']];
    { const T6 = [L[0], ['19917 145th St E', 'Bonney Lake (Tehaleh)', 1, 'Active']], A = s0 => [H, o(s0, 'Zed', 'Accepted')];
      check('identity (round 6): an offer with a ZIP+4 or USA after a three-word city is still the listing’s', ['19917 145th St E, Bonney Lake (Tehaleh), WA 98391-1234', '19917 145th St E, Bonney Lake Tehaleh WA 98391 USA'].map(v => who(Records.offersOn(A(v), '19917 145th St E', T6), A(v))), ['B (Zed)', 'B (Zed)']);
      const Lb = [L[0], ['19917 145th St E', '', 1, 'Sold'], T6[1]], Lc = [L[0], ['19917 145th St E', 'Bonney Lake', 1, 'Sold'], T6[1]], full = A('19917 145th St E, Bonney Lake (Tehaleh)');
      const W6 = '19917 145th St E, Bonney Lake (Tehaleh)';
      check('identity (round 6, round 10): an older row with a blank or shorter city: an untied offer is held even with the whole city (that row could be this home); one with no city, or only the shorter one, is held too', [who(Records.offersOn(full, W6, Lb), full), who(Records.offersOn(full, W6, Lc), full), !!Records.offersOn(A('19917 145th St E'), '19917 145th St E', Lb).err, !!Records.offersOn(A('19917 145th St E, Bonney Lake'), '19917 145th St E', Lc).err], ['', '', true, true]);
      const Lw = [L[0], ['19917 145th St E', 'Bonney Lake, WA', 1, 'Sold'], ['19917 145th St E', 'Bonney Lake WA 98391', 1, 'Active']], bl = A('19917 145th St E, Bonney Lake');
      check('identity (round 6): rows whose city differs only by “, WA” or a ZIP are one home (listed twice with no codes, so the two can’t be told apart: nothing counts until one has its code)', [/More than one listing/.test(Records.offersOn(bl, '19917 145th St E', Lw).err || ''), who(Records.offersOn(bl, '19917 145th St E', Lw), bl), odd(Records.offersOn(bl, '19917 145th St E', Lw), bl)], [false, '', '']);
      const Lx = [L[0], ['19917 145th St E, Bonney Lake, WA', 'Bonney Lake, WA', 1, 'Active']], Lu = [L[0], ['100 Main St', 'Tacoma', 1, 'Active']], u = A('100 Main St 1201, Tacoma');
      check('identity (round 6): the City column’s “, WA” repeated in the address cell still reads as that home; a bare unit number is never taken for a ZIP', [who(Records.offersOn(A('19917 145th St E, Bonney Lake'), '19917 145th St E', Lx), A('19917 145th St E, Bonney Lake')), Records.offersOn(u, '100 Main St', Lu).at.length, !!Records.offersOn(u, '100 Main St', Lu).err], ['B (Zed)', 0, true]);
      const Ly = [L[0], ['19917 145th St E, Bonney Lake', 'Bonney Lake, WA 98391', 1, 'Active']];
      check('identity (round 6): the address cell carrying only the city words of a City column with a ZIP still reads as that home', who(Records.offersOn(A('19917 145th St E, Bonney Lake'), '19917 145th St E', Ly), A('19917 145th St E, Bonney Lake')), 'B (Zed)');
      const Ld = [L[0], T6[1], ['19917 145th St E', '', 1, 'Active']];
      check('identity (round 6): one home on the market twice, one row without its city: the save asks for the city, never to tell two homes apart', /has no city, so I can’t tell which listing it is/.test(Records.offersOn(A('19917 145th St E, Bonney Lake (Tehaleh)'), '19917 145th St E', Ld).err || ''), true); }
    check('identity (round 6): the same street written with a different city is never merged by guess: refused, nothing decided', [/More than one listing/.test(Records.offersOn(r3, '19917 145th St E', L3b).err || ''), Records.plan({ kind: 'offer', address: '19917 145th St E', accept: Records.ref('Offers', r3[1]), seen: [Records.ref('Offers', r3[1])] }, { Offers: r3, Listings: L3b }, { who: 'Chris' }).ok], [true, false]);
    check('identity: a home listed twice: an offer without its city, or with the home’s number and no direction, is named and stops the save, never dropped', [who(on3, r3), /has Ben that I can’t tie/.test(on3.err || '') && /has Ana under an address that isn’t quite/.test(on3.err || '')], ['', true]);
    const p3 = Records.plan({ kind: 'offer', address: '19917 145th St E', accept: Records.ref('Offers', r3[1]), seen: on3.at.map(i => Records.ref('Offers', r3[i])) }, { Offers: r3, Listings: L3 }, { who: 'Chris' });
    check('identity: so a second offer is never accepted while one sits unclear', [p3.ok, p3.code], [false, 'home']);
    check('identity: versions use JSON, so cells that join the same way read differently', Records.fp(['a␟b', 'c'], 2) !== Records.fp(['a', 'b␟c'], 2), true);
  }
  // 9. P0 (Dec 5 review, second round): two homes under one short key never move each other, through the whole ripple
  { const W = '4242 Practice Ln W', WCODE = 'WW-WEST0001';
    const x = fresh(d => { d.Listings.push([W, 'Bonney Lake (Tehaleh)', 610000, 'Active', 'West Owners', 'https://homes.ranchpnw.com/4242w', '', WCODE, '', '']);
      d.Sellers.push([WCODE, 'West Owners', W, '4242w', '', 'Active', '', '', 'west@example.invalid', '']);
      d['Seller timeline'].push([new Date(), W, 'Live on the market', '', 'Done']);
      d.Offers.push(['2026-12-01 09:00', W, 'Practice Buyers (West)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '']); });
    x.E.call('ripple_');   // the engine's memory of every home
    const before = ['Listings', 'Sellers', 'Seller timeline', 'To do'].map(t0 => json(x.tab(t0)));
    const xr = x.load('Offers'), mine = Records.offersOn(xr, HOME, x.tab('Listings')).at;
    const r = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', xr, 2), seen: mine.map(i => x.ref('Offers', xr, i)), opId: id() });
    x.E.call('ripple_'); x.E.call('ripple_');
    const notes = x.tab('What happened').slice(1).filter(r0 => /Two homes share a short address/.test(r0[2]));
    check('collision (E and W both listed): E’s offer is accepted, but no listing, seller portal, timeline or queued task moves for either home', [r.ok, ['Listings', 'Sellers', 'Seller timeline', 'To do'].map(t0 => json(x.tab(t0)))], [true, before]);
    check('collision: Chris is told once, naming both homes', [notes.length, notes[0] && /4242 Practice Ln E/.test(notes[0][2]) && /4242 Practice Ln W/.test(notes[0][2])], [1, true]);
    check('collision: no follower notice or under-contract task was queued', x.tab('What happened').slice(1).some(r0 => /Under contract/.test(r0[2])), false);
  }
  { // only E is listed; W is a past client (its seller row comes first, its timeline already says Mutual acceptance) with a pending deal
    const W = '4242 Practice Ln W', WCODE = 'WW-WEST0001';
    const x = fresh(d => { d.Sellers.splice(1, 0, [WCODE, 'West Owners', W, '4242w', '', 'Closed', '', '', 'west@example.invalid', '']);
      d['Seller timeline'].push([new Date(), W, 'Mutual acceptance', '', 'Done']);
      d.Deals.push(['2026-12-01', W, 'Buyer', 'Pending', 600000, '', '', '', '', '']); });
    x.E.call('ripple_'); x.E.call('ripple_');
    const skipNote = x.tab('What happened').slice(1).filter(r0 => /isn’t counted for 4242 Practice Ln E/.test(r0[2]));
    check('identity through ripple: W’s pending deal doesn’t make E pending; Chris is told once', [x.tab('Listings')[1][3], skipNote.length, /4242 Practice Ln W/.test((skipNote[0] || [])[2] || '')], ['Ready for review', 1, true]);
    const xr = x.load('Offers'), r = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', xr, 2), seen: on(xr).map(i => x.ref('Offers', xr, i)), opId: id() });
    x.E.call('ripple_');
    const sel = x.tab('Sellers').slice(1).map(r0 => r0[2] + ':' + r0[5]), tl = x.tab('Seller timeline').slice(1).filter(r0 => /Mutual acceptance/.test(r0[2])).map(r0 => r0[1]);
    check('identity through ripple: E’s own acceptance moves E’s listing and E’s seller row, never W’s', [r.ok, x.tab('Listings')[1][3], sel.filter(v => /Ln W/.test(v))[0], sel.filter(v => /Ln E/.test(v))[0]], [true, 'Pending', '4242 Practice Ln W:Closed', '4242 Practice Ln E:Pending']);
    check('identity through ripple: E gets its own Mutual acceptance line (W’s line doesn’t stand in for it), and E’s page task is queued', [tl.sort(), x.tab('To do').slice(1).some(r0 => r0[4] === 'marketing|page-pending:4242 practice ln e, bonney lake tehaleh')], [[HOME, '4242 Practice Ln W'], true]);
  }
  { // a sold neighbor under the same short key never blocks the home on the market; a seller row with a ZIP is still this home's; the public page agrees
    const W = '4242 Practice Ln W';
    const x = fresh(d => { d.Listings.splice(1, 0, [W, 'Bonney Lake (Tehaleh)', 590000, 'Sold', 'West Owners', 'https://homes.ranchpnw.com/4242w', '', 'WW-WEST0001', '', '']);
      d.Sellers[1][2] = HOME + ' 98391'; d.Deals.push(['2026-12-01', W, 'Buyer', 'Pending', 600000, '', '', '', '', '']); });
    x.E.call('ripple_'); x.E.call('ripple_');
    const page0 = x.E.call('pageStatus_', '4242');
    const xr = x.load('Offers'), r = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', xr, 2), seen: on(xr).map(i => x.ref('Offers', xr, i)), opId: id() });
    x.E.call('ripple_');
    check('sold neighbor: no shared-address hold; E’s acceptance moves E’s listing and E’s seller row (written with a ZIP), W’s sold row untouched', [r.ok, x.tab('What happened').slice(1).some(r0 => /Two homes share/.test(r0[2])), x.tab('Listings').slice(1).map(r0 => r0[0] + ':' + r0[3]).slice(0, 2), x.tab('Sellers')[1][5]],
      [true, false, [W + ':Sold', HOME + ':Pending'], 'Pending']);
    check('public page: another home’s pending deal under the short key never shows this page as under contract', [page0.label, x.E.call('pageStatus_', '4242w').label], ['', 'Sold']);
  }
  // 9b. P1 (Dec 5 review, third round): a short key used by one home, then another: each home is compared only with its own past
  { const W = '4242 Practice Ln W';
    const seq = Bst => { const x = fresh();
      x.E.call('ripple_');
      const xr = x.load('Offers'); x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', xr, 2), seen: on(xr).map(i => x.ref('Offers', xr, i)), opId: id() });
      x.E.call('ripple_');   // A (E) accepted: Pending
      const a = x.tab('Listings')[1][3]; x.raw('Listings')[1][3] = 'Withdrawn';   // A off the market
      x.raw('Listings').push([W, 'Bonney Lake (Tehaleh)', 610000, Bst, 'West Owners', 'https://homes.ranchpnw.com/4242w', '', 'WW-WEST0001', '', '']);
      x.raw('Sellers').push(['WW-WEST0001', 'West Owners', W, '4242w', '', Bst, '', '', 'west@example.invalid', '']);
      x.raw('Offers').push(['2026-12-04 09:00', W, 'Practice Buyers (West)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', W + ' · ' + Records.tag(x.raw('Listings').slice(-1)[0])]);   // logged from B's listing
      x.E.call('ripple_');   // B (W) takes the short key
      return { x, a }; };
    { const { x, a } = seq('Pending');   // B comes in already marked Pending (no accepted offer of its own)
      x.E.call('ripple_');
      const wl = x.tab('Listings').slice(1).filter(r0 => r0[0] === W)[0][3], back = x.tab('Seller timeline').slice(1).filter(r0 => /Back on the market/.test(r0[2])).length;
      check('sequence: A accepted, then off market; B listed Pending under the same short key: never “back on the market” from A’s past; Chris told once', [a, wl, back, x.tab('What happened').slice(1).filter(r0 => /isn’t the one I tracked last time/.test(r0[2])).length], ['Pending', 'Pending', 0, 1]); }
    { const { x } = seq('Active');
      const xr = x.load('Offers'), wOn = Records.offersOn(xr, W, x.tab('Listings')).at;
      const r = x.call({ kind: 'offer', address: W, accept: x.ref('Offers', xr, wOn[0]), seen: wOn.map(i => x.ref('Offers', xr, i)), opId: id() });
      x.E.call('ripple_');   // B's own acceptance: a real transition, never hidden by A's past
      const wl = x.tab('Listings').slice(1).filter(r0 => r0[0] === W)[0][3], ws = x.tab('Sellers').slice(1).filter(r0 => r0[2] === W)[0][5], refs = x.tab('To do').slice(1).map(r0 => r0[4]).filter(v => /page-pending/.test(v)).sort();
      check('sequence: B listed, then its own offer accepted: B goes Pending everywhere, with its own page task (task keys are each home’s whole address)', [r.ok, wl, ws, refs], [true, 'Pending', 'Pending', ['marketing|page-pending:4242 practice ln e, bonney lake tehaleh', 'marketing|page-pending:4242 practice ln w, bonney lake tehaleh']]); }
    { // a home whose address only adds to an earlier one's ("… Unit 2") never inherits that home's past
      const x = fresh(); x.E.call('ripple_');
      const xr = x.load('Offers'); x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', xr, 2), seen: on(xr).map(i => x.ref('Offers', xr, i)), opId: id() }); x.E.call('ripple_');
      x.raw('Listings')[1][3] = 'Withdrawn'; x.raw('Listings').push([HOME + ' Unit 2', 'Bonney Lake (Tehaleh)', 410000, 'Active', 'Unit Owners', 'https://homes.ranchpnw.com/4242u2', '', 'UU-UNIT0002', '', '']);
      x.E.call('ripple_');
      check('sequence: “' + HOME + ' Unit 2” after ' + HOME + ': a new home, told once, never compared with ' + HOME + '’s past', x.tab('What happened').slice(1).filter(r0 => /isn’t the one I tracked last time/.test(r0[2]) && /Unit 2/.test(r0[1])).length, 1); }
    { // an accepted offer written without the direction (a shorter address): never counted for the home, never ignored: the home is held, Chris told once
      const x = fresh(d => { d.Offers[2][1] = '4242 Practice Ln'; }); x.E.call('ripple_'); x.raw('Offers')[2][9] = 'Accepted'; x.E.call('ripple_');
      const p0 = x.tab('Listings')[1][3]; x.raw('Listings').push([W, 'Bonney Lake (Tehaleh)', 590000, 'Sold', 'West Owners', 'https://homes.ranchpnw.com/4242w', '', 'WW-WEST0001', '', '']);
      x.E.call('ripple_'); x.E.call('ripple_');
      check('doubt: an accepted offer at “4242 Practice Ln” (no direction) never makes E pending, and a sold W added later changes nothing; told once', [p0, x.tab('Listings')[1][3], x.tab('Seller timeline').slice(1).filter(r0 => /Back on the market|Mutual acceptance/.test(r0[2])).length, x.tab('What happened').slice(1).filter(r0 => /could be 4242 Practice Ln E or a home listed here before/.test(r0[2])).length], ['Ready for review', 'Ready for review', 0, 1]); }
    { // a listing without its city isn't a whole address: nothing under it moves, even for the only listing there, and an offer can't be saved
      const x = fresh(d => { d.Listings[1][1] = ''; }); x.E.call('ripple_');
      x.raw('Offers').push(['2026-12-04 09:00', '4242 Practice Ln E, Tacoma', 'Practice Buyers (Tacoma)', '', '', 500000, '', '', '', 'Accepted', '', '', '', '', '', '', '', '']);   // a different home in another city
      const facing = () => ['Listings', 'Sellers', 'Seller timeline', 'To do'].map(t0 => json(x.tab(t0))), before = facing();
      x.E.call('ripple_'); x.E.call('ripple_');
      const xr = x.load('Offers'), sv = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', xr, 2), seen: [1, 2, 3].map(i => x.ref('Offers', xr, i)), opId: id() });
      check('missing city: another city’s accepted offer moves nothing for the listing (Listings, Sellers, timeline, To do), told once, and a save asks for the city', [facing().join() === before.join(), x.tab('What happened').slice(1).filter(r0 => /as a whole address/.test(r0[2])).length, sv.ok, sv.reason], [true, 1, false, 'Add the city for 4242 Practice Ln E in the Listings tab, then refresh.']);
      // the city is added later: that is a new identity. The pass that sees it moves nothing and says so once; tracking then resumes
      x.raw('Listings')[1][1] = 'Bonney Lake'; const before2 = facing(); x.E.call('ripple_'); const mid = facing(); x.E.call('ripple_');
      x.raw('Listings')[1][2] = 655000; x.E.call('ripple_');
      check('city added after a snapshot: no side effect on that pass, one notice; the next real change (a new price) is carried again', [mid.join() === before2.join(), x.tab('What happened').slice(1).filter(r0 => /isn’t the one I tracked last time/.test(r0[2])).length, x.tab('To do').slice(1).some(r0 => /price:4242 practice ln e, bonney lake:655000/.test(r0[4]))], [true, 1, true]);
    }
    // round 6 (Dec 5 review, sixth round): a missing city is never borrowed from another listing at the same street, in either row order
    for (const first of [false, true]) {
      const T = [HOME, 'Tacoma', 480000, 'Withdrawn', 'Tacoma Owners', 'https://homes.ranchpnw.com/4242t', '', 'TT-TACO0001', '', ''];
      const x = fresh(d => { d.Listings[1][1] = ''; if (first) d.Listings.splice(1, 0, T); else d.Listings.push(T); }); x.E.call('ripple_');
      x.raw('Offers').push(['2026-12-04 09:00', HOME + ', Tacoma', 'Practice Buyers (Tacoma)', '', '', 500000, '', '', '', 'Accepted', '', '', '', '', '', '', '', '']);   // clearly the withdrawn Tacoma home's
      const facing = () => ['Listings', 'Sellers', 'Seller timeline', 'To do', 'Follower notices'].map(t0 => json(x.tab(t0) || [])), before = facing();
      x.E.call('ripple_'); x.E.call('ripple_');
      const xr = x.load('Offers'), L0 = x.tab('Listings'), mine = Records.offersOn(xr, HOME, L0);
      const sv = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', xr, 2), seen: mine.at.map(i => x.ref('Offers', xr, i)), opId: id() });
      const tac = Records.offersOn(xr, HOME + ', Tacoma', L0);
      check('missing city beside a withdrawn ' + HOME + ' in Tacoma (' + (first ? 'Tacoma row first' : 'Tacoma row last') + '): never one home; the Tacoma offer moves nothing (Listings, Sellers, timeline, To do, followers), Chris told once to fix its address, a save refused with the same ask', [facing().join() === before.join(), x.tab('What happened').slice(1).filter(r0 => /as a whole address/.test(r0[2])).length, /has no city/.test(mine.err), sv.ok, /has no city/.test(sv.reason || '')], [true, 1, true, false, true]);
      check('… and the untied Tacoma offer is never counted for the city-less one, nor bound to the Tacoma listing by address while the city-less row could be it too (' + (first ? 'Tacoma row first' : 'Tacoma row last') + ')', [tac.at.map(i => xr[i][2]).join(), mine.at.length], ['', 0]);
    }
    { // one home on the market in two Listings rows, one without its city: Chris is asked for the city, never told it's two homes
      const x = fresh(d => { d.Listings.push([HOME, '', 650000, 'Ready for review', 'Sam and Alex Sample', '', '', '', '', '']); }); x.E.call('ripple_'); x.E.call('ripple_');
      const n = x.tab('What happened').slice(1).map(r0 => r0[2]);
      check('one home, a second row without its city: one notice asking for the city, never “two homes share”', [n.filter(v => /has no city, so I can’t tell it from the other row/.test(v)).length, n.filter(v => /Two homes share/.test(v)).length], [1, 0]); }
    { // two different homes on the market (E without its city, W in Tacoma): told they share a short address, never that a row lacks its city
      const x = fresh(d => { d.Listings[1][1] = ''; d.Listings.push(['4242 Practice Ln W', 'Tacoma', 480000, 'Active', '', '', '', '', '', '']); }); x.E.call('ripple_'); x.E.call('ripple_');
      const n = x.tab('What happened').slice(1).map(r0 => r0[2]);
      check('E without its city beside W in Tacoma: “two homes share”, never “has no city, so I can’t tell it from the other row”', [n.filter(v => /Two homes share/.test(v)).length, n.filter(v => /can’t tell it from the other row/.test(v)).length], [1, 0]); }
    { // memory saved while the city still carried ", WA": the same home on the next pass, so an acceptance then still carries everywhere
      const x = fresh(d => { d.Listings[1][1] = 'Bonney Lake, WA'; });
      const old = { a: HOME, id: '4242 practice ln e, bonney lake wa', status: 'Ready for review', price: 650000, page: '4242', oh: [], accepted: 0, pending: false, closed: false };
      x.E.props.ripple = JSON.stringify({ [old.id]: old }); x.raw('Offers')[2][9] = 'Accepted'; x.E.call('ripple_');
      check('identity saved with “, WA”: no “started fresh” notice, and the acceptance makes the listing Pending on that pass', [x.tab('What happened').slice(1).filter(r0 => /isn’t the one I tracked last time/.test(r0[2])).length, x.tab('Listings')[1][3]], [0, 'Pending']); }
    { // a city-less offer when the same street was listed in two cities: bound to neither, so the home on the market is held, never moved
      const x = fresh(d => { d.Listings.push([HOME, 'Tacoma', 480000, 'Sold', 'Tacoma Owners', 'https://homes.ranchpnw.com/4242t', '', 'TT-TACO0001', '', '']); }); x.E.call('ripple_');
      const facing = () => ['Listings', 'Sellers', 'Seller timeline', 'To do', 'Follower notices'].map(t0 => json(x.tab(t0) || [])), before = facing();
      x.raw('Offers')[2][9] = 'Accepted'; x.raw('Offers')[2][18] = '';   // Ben's offer reads only "4242 Practice Ln E" and was never tied
      x.E.call('ripple_'); x.E.call('ripple_');
      const xr = x.load('Offers'), mine = Records.offersOn(xr, HOME, x.tab('Listings'));
      const sv = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', xr, 1), seen: [1, 2, 3].map(i => x.ref('Offers', xr, i)), opId: id() });
      check('city-less offer, same street listed in Bonney Lake (Tehaleh) and Tacoma: never counted for either; nothing moves, Chris told once, a save names the offers and stops', [facing().join() === before.join(), x.tab('What happened').slice(1).filter(r0 => /could be 4242 Practice Ln E or a home listed here before/.test(r0[2])).length, mine.at.length, !!mine.err, sv.ok], [true, 1, 0, true, false]);
    }
    { // a truncated listing address ("4242 Practice", city given) never takes a longer address's rows
      const x = fresh(d => { d.Listings[1][0] = '4242 Practice'; d.Sellers[1][2] = '4242 Practice'; }); x.E.call('ripple_');
      x.raw('Offers')[2][9] = 'Accepted';   // Ben's offer is at 4242 Practice Ln E
      const before = ['Listings', 'Sellers', 'Seller timeline'].map(t0 => json(x.tab(t0))); x.E.call('ripple_');
      const on4 = Records.offersOn(x.load('Offers'), '4242 Practice', x.tab('Listings'));
      check('truncated address: 4242 Practice Ln E’s accepted offer never makes “4242 Practice” pending, and a save there names it instead of guessing', [['Listings', 'Sellers', 'Seller timeline'].map(t0 => json(x.tab(t0))).join() === before.join(), on4.at.length, /The offers from Ana, Ben, Cy carry this listing’s tag, but their addresses aren’t this listing’s, so a tie won’t settle them\. If they’re this listing’s, make its address and the Listings tab agree\./.test(on4.err)], [true, 0, true]);   // (round 13: tagged rows get the engine’s advice, a tie won’t settle them)
    }
    { // the switch-over from the memory kept by short key (main): that pass only records each home, never a false "Back on the market"
      const x = fresh(d => { d.Listings[1][3] = 'Pending'; d.Offers[2][1] = '4242 Practice Ln E, Tehaleh'; d.Offers[2][9] = 'Accepted'; });
      x.E.props.ripple = JSON.stringify({ '4242 practice ln': { a: HOME, status: 'Pending', price: 650000, page: '4242', oh: [], accepted: 1, pending: true, closed: false } });
      x.E.call('ripple_'); x.E.call('ripple_');
      check('switch-over: an offer main counted by short key no longer counts; the home stays Pending, no “Back on the market”, no follower notice', [x.tab('Listings')[1][3], x.tab('Seller timeline').slice(1).filter(r0 => /Back on the market/.test(r0[2])).length, (x.tab('Follower notices') || [[]]).length - 1], ['Pending', 0, 0]);
      check('switch-over: the memory kept by short key (street address only) is this home’s, never a false “isn’t the one I tracked”', (x.tab('What happened') || []).slice(1).filter(r0 => /isn’t the (?:one|listing) I tracked/.test(r0[2])).length, 0); }
    { // a shorter address that carries a city ("4242 Practice Ln, Bonney Lake") is held like one without, never ignored
      const x = fresh(d => { d.Offers[2][1] = '4242 Practice Ln, Bonney Lake'; }); x.E.call('ripple_'); x.raw('Offers')[2][9] = 'Accepted'; x.E.call('ripple_');
      check('shorter address with a city: never counted, held and told once', [x.tab('Listings')[1][3], x.tab('What happened').slice(1).filter(r0 => /could be 4242 Practice Ln E or a home listed here before/.test(r0[2])).length], ['Ready for review', 1]); }
    { // the screens: a listing without its city still shows its offers (a save says what to add); a screen address shorter than the listing's names the fix
      const L0 = F.data().Listings; L0[1][1] = ''; const rows = fresh().load('Offers');
      const a = Records.offersOn(rows, HOME, L0), b = Records.offersOn(rows, '4242 Practice Ln', F.data().Listings);
      check('screens: no city: offers still listed, the save asks for the city; a shorter screen address: offers listed, the save names the fix', [a.at.length, a.err, b.at.length + b.odd.length, /with more to its address/.test(b.err)], [3, 'Add the city for 4242 Practice Ln E in the Listings tab, then refresh.', 3, true]); }
    { // both page slugs: the sold A page and the active B page each read only their own offers and deals
      const x = fresh(d => { d.Listings[1][3] = 'Sold'; d.Offers[2][9] = 'Accepted'; d.Listings.push([W, 'Bonney Lake (Tehaleh)', 610000, 'Active', 'West Owners', 'https://homes.ranchpnw.com/4242w', '', 'WW-WEST0001', '', '']); });
      const before = [x.E.call('pageStatus_', '4242').label, x.E.call('pageStatus_', '4242w').label];
      check('page slugs: A’s accepted offer never shows B’s page as under contract; A’s page reads its own row', before, ['Sold', 'For sale']);
      const y = fresh(d => { d.Listings[1][3] = 'Withdrawn'; d.Listings.push([W, 'Bonney Lake (Tehaleh)', 610000, 'Active', 'West Owners', 'https://homes.ranchpnw.com/4242w', '', 'WW-WEST0001', '', '']);
        d.Deals.push(['2026-12-02', W + ', Bonney Lake', 'List', 'Pending', 610000, '', '', '', '', '']); });   // a deal names its city (or carries the listing's tag)
      check('page slugs: B’s pending deal shows on B’s page only, never on the old A page', [y.E.call('pageStatus_', '4242').label, y.E.call('pageStatus_', '4242w').label], ['', 'Under contract']);
    }
  }
  // 10. P1 (Dec 5 review, second round): an unfinished save is never forgotten or planned over
  { // history rollover: a conflict, then more than the log window of finished saves after it
    const x = fresh(), rows = x.load('Offers'), req = { kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 2), seen: on(rows).map(i => x.ref('Offers', rows, i)), opId: 'op-roll-0000001' };
    x.book.onWrite = (name, row) => { if (name === 'Offers' && row > 1 && /^Not accepted$/.test(x.tab('Offers')[row - 1][9])) { x.book.onWrite = null; throw new Error('Practice: stopped'); } };
    x.call(req); x.book.onWrite = null; x.raw('Offers')[3][5] = 640001; x.E.call('recSettle_');   // part-written, then changed by hand: a conflict
    const lr = x.raw('Record saves'), fill = lr[1].slice(); fill[8] = 'done';
    for (let i = 0; i < 3100; i++) { const f = fill.slice(); f[5] = 'op-fill-' + String(i).padStart(7, '0'); lr.push(f); }
    const held = Object.keys(x.E.call('recHeld_', x.book).Offers || {}).length, rows2 = x.load('Offers');
    const no = x.call({ kind: 'offer', address: HOME, accept: null, seen: on(rows2).map(i => x.ref('Offers', rows2, i)), opId: 'op-roll-0000002' });
    check('rollover: 3,100 finished saves later, the conflict still holds its three offers and a new save of them is refused', [lr[1][8], held, no.ok, no.code], ['conflict', 3, false, 'held']);
    const y = fresh(), q = y.load('Seller questions'), rq = { kind: 'answer', ref: y.ref('Seller questions', q, 1), text: 'Tuesday at 10.', opId: 'op-roll-0000003' };
    y.book.onWrite = (name, row) => { if (name === 'Seller questions' && row > 1 && y.tab('Seller questions')[row - 1][6]) { y.book.onWrite = null; throw new Error('Practice: stopped'); } };
    y.call(rq); y.book.onWrite = null; const yl = y.raw('Record saves'), yf = yl[1].slice(); yf[8] = 'done';
    for (let i = 0; i < 3100; i++) { const f = yf.slice(); f[5] = 'op-fill-' + String(i).padStart(7, '0'); yl.push(f); }
    y.E.call('recSettle_');
    check('rollover: a pending save older than the window is still finished by the next pass, answered once', [yl[1][8], y.tab('Seller questions')[1][6], (y.tab('Open saves') || []).length - 1], ['done', 'Tuesday at 10.', 0]);
  }
  { // overlap: two open saves name Ben; checking one leaves Ben held until the other is checked too; a finished save elsewhere releases nothing
    const x = fresh(), rows = x.load('Offers'), req = { kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 2), seen: on(rows).map(i => x.ref('Offers', rows, i)), opId: 'op-over-0000001' };
    x.book.onWrite = (name, row) => { if (name === 'Offers' && row > 1 && /^Not accepted$/.test(x.tab('Offers')[row - 1][9])) { x.book.onWrite = null; throw new Error('Practice: stopped'); } };
    x.call(req); x.book.onWrite = null; x.raw('Offers')[3][5] = 640001; x.E.call('recSettle_');
    const ids = x.tab('Offers').slice(1, 4).map(r0 => r0[17]), lr = x.raw('Record saves'), second = lr[1].slice();
    second[3] = ids[1]; second[5] = 'op-over-0000002'; second[8] = 'conflict'; lr.push(second);
    x.raw('Open saves').push(['op-over-0000002', 'Offers', ids[1], lr.length, '']);   // a second unfinished save that names Ben only
    const m = x.load('Marketing changes'), mc = x.call({ kind: 'mchange', ref: x.ref('Marketing changes', m, 1), status: 'Approved', opId: 'op-over-0000003' });
    const heldNow = () => Object.keys(x.E.call('recHeld_', x.book).Offers || {}).sort().join();
    const a0 = heldNow(); lr[1][8] = 'Checked'; const a1 = heldNow(); second[8] = 'Checked'; const a2 = heldNow();
    check('overlap: a finished save of another record releases nothing; checking one save releases only what no other open save names', [mc.ok, a0 === ids.slice().sort().join(), a1, a2], [true, true, ids[1], '']);
    x.E.call('recSettle_');
    check('overlap: once both are checked, the next pass clears Open saves', (x.tab('Open saves') || []).length - 1, 0);
  }
  { // the log row of an unfinished save removed by hand: never silently released; held, refused, and Chris is told once
    const x = fresh(), rows = x.load('Offers'), req = { kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 2), seen: on(rows).map(i => x.ref('Offers', rows, i)), opId: 'op-lost-0000001' };
    x.book.onWrite = (name, row) => { if (name === 'Offers' && row > 1 && /^Not accepted$/.test(x.tab('Offers')[row - 1][9])) { x.book.onWrite = null; throw new Error('Practice: stopped'); } };
    x.call(req); x.book.onWrite = null; x.raw('Offers')[3][5] = 640001; x.E.call('recSettle_');
    x.raw('Record saves').splice(1, 1); x.raw('Record saves').push(x.raw('Record saves')[0].map(() => ''));   // archived by hand (a blank row keeps the log's length)
    x.E.call('recSettle_'); x.E.call('recSettle_');
    const rows2 = x.load('Offers'), no = x.call({ kind: 'offer', address: HOME, accept: null, seen: on(rows2).map(i => x.ref('Offers', rows2, i)), opId: 'op-lost-0000002' });
    check('lost log row: still listed in Open saves, its offers still held, a new save refused, Chris told once', [(x.tab('Open saves') || []).length - 1, Object.keys(x.E.call('recHeld_', x.book).Offers || {}).length, no.code, x.tab('What happened').slice(1).filter(r0 => /no longer in Record saves/.test(r0[2])).length], [1, 3, 'held', 1]);
  }
  { // Hub done exactly once even when its history rolls past the newest-rows scan: the save's own row carries the "appended" mark
    const x = fresh(), rows = x.load('Offers'), req = { kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 2), seen: on(rows).map(i => x.ref('Offers', rows, i)), opId: 'op-hubroll-00001' };
    x.book.onWrite = (name, row) => { if (name === 'Record saves' && row > 1 && /^appended=/.test(x.tab('Record saves')[row - 1][11] || '')) { x.book.onWrite = null; throw new Error('Practice: stopped'); } };
    x.call(req); x.book.onWrite = null;
    const st = x.tab('Record saves')[1][8], hr = x.raw('Hub done');
    for (let i = 0; i < 3100; i++) hr.push(['2026-12-05 09:00', 'thread-' + i, 'handled', 'x']);
    x.E.call('recSettle_');
    check('Hub done rollover: stopped after the line and its mark; 3,100 Hub done rows later the pass finishes it without a second line', [st, x.tab('Record saves')[1][8], x.tab('Hub done').filter(r0 => / · save:op-hubroll-00001$/.test(r0[2])).length], ['saved', 'done', 1]);
  }
  for (const where of ['after the append', 'before the append']) { // the gap around the Hub done line: a stop there, 3,100 Hub done rows, then the retry: one line
    const x = fresh(), rows = x.load('Offers'), req = { kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 2), seen: on(rows).map(i => x.ref('Offers', rows, i)), opId: 'op-hubgap-' + (where[0] === 'a' ? 'after1' : 'befor1') };
    x.book.onWrite = where[0] === 'a' ? (name, row) => { if (name === 'Hub done' && row > 1) { x.book.onWrite = null; throw new Error('Practice: stopped'); } }
      : (name, row) => { if (name === 'Record saves' && row > 1 && /^appending=/.test(x.tab('Record saves')[row - 1][11] || '')) { x.book.onWrite = null; throw new Error('Practice: stopped'); } };
    x.call(req); x.book.onWrite = null;
    const mark = x.tab('Record saves')[1][11], hr = x.raw('Hub done');
    for (let i = 0; i < 3100; i++) hr.push(['2026-12-05 09:00', 'thread-' + i, 'handled', 'x']);
    const again = x.call(req);
    check('Hub done gap (' + where + '): stopped with “appending”, 3,100 rows later the retry finds what is there: exactly one line, done', [/^appending=/.test(mark), again.ok, x.tab('Hub done').filter(r0 => r0[2].endsWith(' · save:' + req.opId)).length, x.tab('Record saves')[1][8], /^appended=/.test(x.tab('Record saves')[1][11])], [true, true, 1, 'done', true]);
  }
  // 11. P1 (Dec 6 review, seventh round): a city prefix, or no city, is a candidate, never a match; a relisting is a new transaction
  { const facing = x => ['Listings', 'Sellers', 'Seller timeline', 'To do', 'Follower notices'].map(t0 => json(x.tab(t0) || [])).join();
    const told = (x, re) => (x.tab('What happened') || []).slice(1).filter(r0 => re.test(r0[2])).length;
    const BL = d => { d.Listings[1][1] = 'Bonney Lake'; d.Offers.forEach((r0, i) => { if (i && r0[1] === HOME) r0[18] = ''; }); };   // a listing in Bonney Lake; these offers were never tied
    { // a city that only starts the same ("Bonney Lake Heights", not in Listings) is never this listing's
      const x = fresh(BL); x.E.call('ripple_'); const before = facing(x);
      x.raw('Offers').push(['2026-12-04 09:00', HOME + ', Bonney Lake Heights', 'Practice Buyers (Heights)', '', '', 700000, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', '']);
      x.E.call('ripple_'); x.E.call('ripple_');
      const xr = x.load('Offers'), o = Records.offersOn(xr, HOME, x.tab('Listings'));
      check('city prefix: an accepted offer naming “Bonney Lake Heights” never makes the Bonney Lake listing pending; held, Chris told once, shown as unclear', [facing(x) === before, told(x, /could be 4242 Practice Ln E or a home listed here before/), o.at.length, o.odd.map(i => xr[i][2]).indexOf('Practice Buyers (Heights)') >= 0], [true, 1, 0, true]); }
    { // a street-only offer, and one for a city nobody listed: neither counts
      const x = fresh(BL); x.E.call('ripple_'); const before = facing(x);
      x.raw('Offers')[2][9] = 'Accepted';   // Ben's offer reads only "4242 Practice Ln E"
      x.raw('Offers').push(['2026-12-04 09:00', HOME + ', Kent', 'Practice Buyers (Kent)', '', '', 700000, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', '']);
      x.E.call('ripple_'); x.E.call('ripple_');
      const xr = x.load('Offers'), o = Records.offersOn(xr, HOME, x.tab('Listings'));
      check('street only, and an unlisted city: an accepted offer at “4242 Practice Ln E” or “…, Kent” never makes the listing pending; held and named', [facing(x) === before, told(x, /could be 4242 Practice Ln E/), o.at.length, /Ben/.test(o.err) && /Kent/.test(o.err)], [true, 1, 0, true]);
      const sv = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', xr, 2), seen: [], opId: id() });
      check('… and no save goes through on that listing until they are tied', [sv.ok, sv.code], [false, 'home']); }
    { // a city written exactly (or as the City cell's words outside its bracket) is a verified binding for a home listed once
      const x = fresh(d => { d.Offers.forEach((r0, i) => { if (i && r0[1] === HOME) { r0[18] = ''; r0[1] = HOME + ', Bonney Lake'; } }); }); x.E.call('ripple_');
      x.raw('Offers')[2][9] = 'Accepted'; x.E.call('ripple_');
      check('exact city: “…, Bonney Lake” for the listing in “Bonney Lake (Tehaleh)”, listed once, counts', x.tab('Listings')[1][3], 'Pending'); }
    { // relisted: the same address and city, a new portal code; the old listing's accepted offer, deal and portal row never move the new one
      const OLD = ['4242 Practice Ln E', 'Bonney Lake (Tehaleh)', 600000, 'Sold', 'Earlier Owners', 'https://homes.ranchpnw.com/4242-2024', '', 'OLD-CODE0001', '2024-03-01', ''];
      const OTAG = Records.tag(OLD);
      const x = fresh(d => { d.Listings.splice(1, 0, OLD); d.Listings[2][3] = 'Active';
        d.Offers.push(['2024-03-10 09:00', HOME, 'Earlier Buyers (Old)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', HOME + ' · ' + OTAG]);
        d.Deals.push(['2024-03-12', HOME, 'List', 'Pending', 600000, '', '', '', '', '']);
        d.Sellers.push(['OLD-CODE0001', 'Earlier Owners', HOME, '4242-2024', '', 'Active', '', '', 'earlier@example.invalid', '']); });
      x.E.call('ripple_'); const before = facing(x);
      x.raw('Offers').forEach(r0 => { if (/Old/.test(r0[2])) r0[9] = 'Accepted'; }); x.E.call('ripple_'); x.E.call('ripple_');   // accepted after the new listing is tracked: a change the ripple would carry if it were this listing's
      const xr = x.load('Offers'), o = Records.offersOn(xr, HOME, x.tab('Listings'));
      check('relisted: the old listing’s accepted offer (tied to it), a pending deal without a tie and its portal row never make the new listing pending', [facing(x) === before, x.tab('Listings').slice(1).filter(r0 => r0[7] === F.CODE)[0][3], x.E.call('pageStatus_', '4242').label], [true, 'Active', 'For sale']);
      check('relisted: the new listing’s own (tied) offers count; the old one’s tied offer is its history, never unclear here', [o.at.map(i => xr[i][2]).join(), o.odd.map(i => xr[i][2]).join(), o.err], ['Practice Buyers (Ana),Practice Buyers (Ben),Practice Buyers (Cy)', '', '']);
      check('relisted: the untied pending deal is held and Chris is told once, with the tag to write', told(x, new RegExp('could be 4242 Practice Ln E.*' + TAG)), 1);
      const r = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', xr, 2), seen: o.at.map(i => x.ref('Offers', xr, i)), opId: id() });
      check('relisted: a save on the new listing goes through and touches only its own offers', [r.ok, x.tab('Offers').slice(1).filter(r0 => /Old/.test(r0[2]))[0][9]], [true, 'Accepted']); }
    { // a tag that names no listing now (the portal code was changed) is read as no tie: the row's own address decides, never dropped
      const L0 = F.data().Listings, rows = [OFFER_HEAD.concat(['', 'Listing'])];
      rows.push(offer('Sam', 640000).map((c, i) => i === 1 ? HOME + ', Bonney Lake' : i === 18 ? HOME + ' · L-zzzzzzzz' : c), offer('Tia', 650000).map((c, i) => i === 18 ? HOME + ' · L-zzzzzzzz' : c));
      const o = Records.offersOn(rows, HOME, L0);
      check('stale tag: a tag that names no listing is never read as untied, even with the exact city: both are unclear until Chris ties them', [o.at, o.odd, o.tie], [[], [1, 2], [1, 2]]); }
    { // relisted, nothing else held: the old listing's offer, tied to it and accepted after the new listing is tracked, never moves it
      const OLD = ['4242 Practice Ln E', 'Bonney Lake (Tehaleh)', 600000, 'Sold', 'Earlier Owners', 'https://homes.ranchpnw.com/4242-2024', '', 'OLD-CODE0001', '2024-03-01', ''];
      const x = fresh(d => { d.Listings.splice(1, 0, OLD); d.Listings[2][3] = 'Active';
        d.Offers.push(['2024-03-10 09:00', HOME, 'Earlier Buyers (Old)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', HOME + ' · ' + Records.tag(OLD)]); });
      x.E.call('ripple_'); x.raw('Offers').forEach(r0 => { if (/Old/.test(r0[2])) r0[9] = 'Accepted'; }); x.E.call('ripple_'); x.E.call('ripple_');
      check('relisted: an offer tied to the earlier listing, accepted now, is that listing’s history; the new listing stays Active and nothing is held', [x.tab('Listings').slice(1).filter(r0 => r0[7] === F.CODE)[0][3], told(x, /could be 4242/), told(x, /Under contract/), x.tab('Seller timeline').slice(1).filter(r0 => /Mutual/.test(r0[2])).length], ['Active', 0, 0, 0]); }
    { // relisted with the same portal code: the two rows can't be told apart, so nothing is bound to either and Chris is told once
      const OLD = ['4242 Practice Ln E', 'Bonney Lake (Tehaleh)', 600000, 'Expired', 'Earlier Owners', '', '', F.CODE, '2026-01-01', ''];
      const x = fresh(d => { d.Listings.splice(1, 0, OLD); d.Listings[2][3] = 'Active'; d.Offers.push(['2026-01-10 09:00', HOME + ', Bonney Lake', 'Earlier Buyers (Old)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']); });
      x.E.call('ripple_'); x.raw('Offers').forEach(r0 => { if (/Old/.test(r0[2])) r0[9] = 'Accepted'; }); x.E.call('ripple_'); x.E.call('ripple_');
      const xr = x.load('Offers'), o = Records.offersOn(xr, HOME, x.tab('Listings'));
      check('same portal code twice: no offer counts, the save names the fix, the new listing never goes Pending and Chris is told once', [o.at.length, /same portal code/.test(o.err || ''), x.tab('Listings').slice(-2)[0][3], told(x, /same portal code/), told(x, /Under contract/)], [0, true, 'Active', 1, 0]);
      x.raw('Offers').forEach(r0 => { if (/Ana/.test(r0[2])) r0[9] = 'Accepted'; });   // tied with the shared tag: still either listing's
      check('same portal code twice: the public page stays For sale for an accepted offer it can’t place (untied with its city, or tied by the shared tag)', x.E.call('pageStatus_', '4242').label, 'For sale'); }
    { // an offer's Received stamp as the Office writes it ("2024-03-10 09:00") reads as its day in a browser that can't parse it (Safari)
      const L2 = [F.data().Listings[0], ['4242 Practice Ln E', 'Bonney Lake (Tehaleh)', 600000, 'Sold', '', '', '', 'OLD-CODE0001', '2024-03-01', ''], [HOME, 'Bonney Lake (Tehaleh)', 650000, 'Active', '', '', '', F.CODE, '2026-12-01', '']];
      const rows = [OFFER_HEAD.concat(['', 'Listing']), ['2024-03-10 09:00', HOME, 'Earlier Buyers (Old)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']], RealDate = Date;
      global.Date = class extends RealDate { constructor(...a) { if (a.length === 1 && typeof a[0] === 'string' && / \d\d:\d\d/.test(a[0])) super(NaN); else super(...a); } };
      let o; try { o = Records.offersOn(rows, HOME, L2); } finally { global.Date = RealDate; }
      check('dates: an untied offer stamped “2024-03-10 09:00” is the earlier listing’s even where the browser can’t parse the stamp', [o.odd.length, o.err], [0, '']); }
    { // before its portal code a listing has no tag anyone writes: an untied offer without its city waits for the code, and nothing is tied to it
      const L0 = F.data().Listings.map((r0, i) => i ? r0.map((c, j) => j === 7 ? '' : c) : r0), rows = [OFFER_HEAD.concat(['', 'Listing']), offer('Pre', 600000).map((c, i) => i === 18 ? '' : c)], o = Records.offersOn(rows, HOME, L0);
      check('no portal code yet: no tag to tie with, the offer is shown as unclear and the save says to add the code first', [o.cur, o.tie, o.odd, /until it has its portal code/.test(o.err || '')], ['', [], [1], true]); }
    { // relisted (its own code): a seller row tied by the tag written in it counts; the old listing's timeline line never stands in for the new one's; a later shoot reaches it
      const OLD = ['4242 Practice Ln E', 'Bonney Lake (Tehaleh)', 600000, 'Sold', 'Earlier Owners', '', '', 'OLD-CODE0001', '2024-03-01', ''];
      const x = fresh(d => { d.Listings.splice(1, 0, OLD); d.Listings[2][3] = 'Active'; d.Sellers.slice(1).forEach(r0 => { if (r0[0] === F.CODE) { r0[0] = ''; r0[9] = 'Tied ' + TAG; } });
        d['Seller timeline'].push(['2024-04-01', HOME, 'Mutual acceptance', '', 'Done']); });
      x.E.call('ripple_'); const key = x.E.call('homeKey_', HOME);
      x.raw('Offers')[1][9] = 'Accepted'; const ps = x.E.call('tab_', 'Photo shoots', ['Key', 'Address', 'Status', 'Order', 'Package', 'Total', 'Ordered', 'Ready', 'Download page', 'Photos', 'Updated', 'Appointment']);
      ps.appendRow([key, HOME, 'Booked', '', '', '', '', '', '', '', '', 'Thursday, December 10, 2026 at 10:00 AM']); x.E.call('ripple_'); x.E.call('ripple_');
      check('relisted: a seller row with the tag in it is this listing’s (nothing held); the new listing gets its own Mutual acceptance line; a city-less shoot row moves nothing', [told(x, /could be 4242/), x.tab('Seller timeline').slice(1).filter(r0 => /Mutual/.test(r0[2])).length, told(x, /Photos booked/), x.tab('Listings')[2][3]], [0, 2, 0, 'Pending']); }   // a city-less shoot row at a relisted home is nobody's without a verified booking (R7's check)
    { // New portal code (the Office moves tied offers to the new tag in the same pass): the same listing, tracked on, nothing started fresh
      const x = fresh(); x.E.call('ripple_'); const NEW = 'PX-NEWCODE1', nt = Records.tag(['', '', '', '', '', '', '', NEW]);
      x.raw('Hub done').push(['2026-12-06 10:00', 'code:' + HOME, 'listing tag moved', TAG + ' > ' + nt]); x.raw('Listings')[1][7] = NEW; x.raw('Sellers').forEach(r0 => { if (r0[0] === F.CODE) r0[0] = NEW; }); x.raw('Offers').forEach(r0 => { if (Records.tagIn(r0[18]) === TAG) r0[18] = r0[18].replace(TAG, nt); }); x.raw('Offers')[2][9] = 'Accepted'; x.E.call('ripple_');
      check('new portal code: the listing is tracked on (no fresh start) and an offer accepted in the same window still makes it pending', [told(x, /isn’t the (?:one|listing) I tracked/), x.tab('Listings')[1][3], told(x, /Under contract/)], [0, 'Pending', 1]); }
    { // relisted (its own code, Listed Dec 1): untied offers received before that are the earlier listing's, never unclear here or held
      const OLD = ['4242 Practice Ln E', 'Bonney Lake (Tehaleh)', 600000, 'Sold', 'Earlier Owners', '', '', 'OLD-CODE0001', '2024-03-01', ''];
      const x = fresh(d => { d.Listings.splice(1, 0, OLD); d.Listings[2][3] = 'Active'; d.Listings[2][8] = '2026-12-01';
        d.Offers.push(['2024-03-10 09:00', HOME, 'Earlier Buyers (Old)', '', '', 600000, '', '', '', 'Not accepted', '', '', '', '', '', '', '', '', ''], ['2024-03-11 09:00', HOME, 'Earlier Buyers (Won)', '', '', 610000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']); });
      x.E.call('ripple_'); x.raw('Offers').forEach(r0 => { if (/Won/.test(r0[2])) r0[9] = 'Accepted'; }); x.E.call('ripple_');
      const xr = x.load('Offers'), o = Records.offersOn(xr, HOME, x.tab('Listings'));
      check('relisted: untied offers received before this listing’s Listed date are history: not unclear, nothing held, never moving it', [o.odd.length, o.err, told(x, /could be 4242/), told(x, /Under contract/), told(x, /doesn’t match this listing’s whole address/)], [0, '', 0, 0, 0]);
      x.raw('Offers')[1][9] = 'Accepted'; x.E.call('ripple_'); x.raw('Offers')[1][9] = 'Received'; x.E.call('ripple_'); x.raw('Offers')[1][9] = 'Accepted'; x.E.call('ripple_');
      check('relisted: accepted, undone and accepted again writes the new listing’s Mutual acceptance line once (its date is on or after the Listed date)', x.tab('Seller timeline').slice(1).filter(r0 => /Mutual/.test(r0[2])).length, 1); }
    { // round 8: the earlier listing's row Removed, or deleted from the tab. Its tied accepted offer, tied pending and closed deals and its
      // portal row never move the new listing: nothing changes on its own (stage, timeline, portal, posts); a deleted row's ties are unclear
      const OLD = ['4242 Practice Ln E', 'Bonney Lake (Tehaleh)', 600000, 'Removed', 'Earlier Owners', '', '', 'OLD-CODE0001', '2024-03-01', ''], OT = HOME + ' · ' + Records.tag(OLD);
      const on2 = (a, b, addr, extra) => Records.offersOn([OFFER_HEAD.concat(['', 'Listing']), ['', addr, 'Some Buyers', '', '', 1, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', '']], a, [F.data().Listings[0], [a, b, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']].concat(extra)).at;
      const old = [['123 Main St E', 'North Bend', 1, 'Removed', 'Earlier Owners', '', '', 'OLD-CODE0001', '', '']];
      check('round 11: the home side fails closed too: a live A that runs into its city (B “North Bend (Tanner)”, or “WA 98045” in A) never rules out an earlier “123 Main St E”, so the offer is held (round 14: a city starting with a direction run into A with no comma disagrees with the row itself, so nothing binds that listing even alone)', [on2('123 Main St E North Bend', 'North Bend (Tanner)', '123 Main St E North Bend, North Bend', []), on2('123 Main St E North Bend', 'North Bend (Tanner)', '123 Main St E North Bend, North Bend', old), on2('123 Main St E North Bend WA 98045', 'North Bend', '123 Main St E North Bend WA 98045, North Bend', old)], [[], [], []]);
      check('round 11: a row with no street type (“123 Main North Bend”, B “North Bend”) can’t say where its street ends, so it holds the offer', on2('123 Main St E', 'North Bend', '123 Main St E, North Bend', [['123 Main North Bend', 'North Bend', 1, 'Removed', '', '', '', 'OLD-CODE0001', '', '']]), []);
      check('round 11: a unit is always written as one, so another unit of the building (even with B blank, or no city) never holds unit 1', [on2('1200 Pine St Unit 1', 'Seattle', '1200 Pine St Unit 1, Seattle', [['1200 Pine St Unit 5', '', 1, 'Removed', '', '', '', 'OLD-CODE0001', '', '']]), on2('1200 Pine St Unit 1', 'Seattle', '1200 Pine St Unit 1, Seattle', [['1200 Pine St Unit 1', '', 1, 'Removed', '', '', '', 'OLD-CODE0001', '', '']])], [[1], []]);
      const facing = x => ['Listings', 'Sellers', 'Seller timeline', 'To do', 'Follower notices', 'Social', 'Marketing'].map(t0 => json(x.tab(t0) || [])).join();
      const run = (keep, flip) => { const x = fresh(d => { if (keep) d.Listings.splice(1, 0, OLD); d.Listings[keep ? 2 : 1][3] = 'Active'; d.Listings[keep ? 2 : 1][8] = '2026-12-01';
          d.Offers.push(['2024-03-10 09:00', HOME, 'Earlier Buyers (Old)', '', '', 600000, '', '', '', flip ? 'Received' : 'Accepted', '', '', '', '', '', '', '', '', OT]);
          d.Deals.push(['2024-03-12', HOME, 'List', flip ? 'Active' : 'Pending', 600000, '', '', '', '', OT], ['2024-04-30', HOME, 'List', 'Closed', 600000, '', '', '', '2024-04-30', OT]);
          d.Sellers.push(['OLD-CODE0001', 'Earlier Owners', HOME, '4242-2024', '', 'Pending', '', '', 'earlier@example.invalid', '']); });
        const before = facing(x); x.E.call('ripple_');
        if (flip) { x.raw('Offers').forEach(r0 => { if (/Old/.test(r0[2])) r0[9] = 'Accepted'; }); x.raw('Deals').forEach(r0 => { if (r0[3] === 'Active') r0[3] = 'Pending'; }); }
        x.E.call('ripple_'); x.E.call('ripple_');
        const xr = x.load('Offers'), o = Records.offersOn(xr, HOME, x.tab('Listings')), old = xr.findIndex(r0 => /Old/.test(r0[2]));
        return { same: facing(x) === before, at: o.at.indexOf(old) >= 0, odd: o.odd.indexOf(old) >= 0, page: x.E.call('pageStatus_', '4242').label, told: told(x, /could be 4242/), uc: told(x, /Under contract/), held: told(x, /Two Listings rows|share a short address/), err: o.err }; };
      const rm = run(true, false), rmf = run(true, true), gone = run(false, false), gonef = run(false, true);
      check('earlier listing Removed: its tied accepted offer, pending and closed deals and portal row move nothing (no stage, timeline, portal or posts), its offer is its history', [rm.same, rm.at, rm.odd, rm.page, rm.uc, rm.told, rm.held, rm.err, rmf.same, rmf.uc], [true, false, false, 'For sale', 0, 0, 0, '', true, 0]);
      check('earlier listing deleted from the tab: its tied rows are never read as untied, nothing moves, they show as unclear and Chris is told once', [gone.same, gone.at, gone.odd, gone.page, gone.uc, gone.told, gonef.same, gonef.uc], [true, false, true, 'For sale', 0, 1, true, 0]); }
    { // a Removed row of another home on the same street (another city) is never on the market and never makes the listing ambiguous
      const x = fresh(d => { d.Listings.push(['4242 Practice Ln E', 'Tacoma', 500000, 'Removed', '', '', '', 'TAC-0001', '', '']); });
      x.E.call('ripple_'); x.raw('Offers')[2][9] = 'Accepted'; x.E.call('ripple_');
      const o = Records.offersOn(x.load('Offers'), HOME, x.tab('Listings'));
      check('a Removed row in another city: the listing still saves and moves (Pending), no hold, no “more than one listing”', [o.err, o.at.length, x.tab('Listings')[1][3], told(x, /share a short address|Two Listings rows/)], ['', 3, 'Pending', 0]); }
    { // launch: the same row gets its first portal code (and goes Active): the same listing, tracked on; a respelled city is too
      const SR = F.data().Sellers.filter(r0 => r0[0] === F.CODE)[0], x = fresh(d => { d.Listings[1][7] = ''; d.Sellers = d.Sellers.filter(r0 => r0[0] !== F.CODE); d.Offers = d.Offers.slice(0, 1); });   // before launch: no code, no portal, no offers
      x.E.call('ripple_'); x.E.call('ripple_'); x.raw('Listings')[1][1] = 'Bonney Lake (Tehaleh), WA 98391'; x.E.call('ripple_');
      x.raw('Listings')[1][7] = F.CODE; x.raw('Sellers').push(SR.slice()); x.raw('Listings')[1][3] = 'Active'; x.E.call('ripple_');
      check('launch: a code written into the row and Active is the same listing (no fresh start), “Live on the market” once; a respelled city too', [told(x, /isn’t the listing I tracked/), told(x, /^Live on the market$/)], [0, 1]); }
    { // launch on a row that already had its Listed date (no code yet): the same listing, tracked on
      const SR = F.data().Sellers.filter(r0 => r0[0] === F.CODE)[0], x = fresh(d => { d.Listings[1][7] = ''; d.Listings[1][8] = '2026-11-19'; d.Sellers = d.Sellers.filter(r0 => r0[0] !== F.CODE); d.Offers = d.Offers.slice(0, 1); });
      x.E.call('ripple_'); x.E.call('ripple_'); x.raw('Listings')[1][7] = F.CODE; x.raw('Sellers').push(SR.slice()); x.raw('Listings')[1][3] = 'Active'; x.E.call('ripple_');
      check('launch with its Listed date already set: the code written into the same row is the same listing (no fresh start), “Live on the market” once', [told(x, /isn’t the listing I tracked/), told(x, /^Live on the market$/)], [0, 1]); }
    { // a codeless earlier listing marked Removed (not deleted), then a new coded row: its tag is still evidence, so never taken for a launch
      const x = fresh(d => { d.Listings[1][7] = ''; d.Listings[1][8] = ''; d.Listings[1][3] = 'Active'; d.Sellers = d.Sellers.filter(r0 => r0[0] !== F.CODE); d.Offers = d.Offers.slice(0, 1); });   // (on the market when last seen: only the Removed row says it's another listing)
      x.E.call('ripple_'); x.raw('Listings')[1][3] = 'Removed'; x.raw('Listings').push([HOME, 'Bonney Lake (Tehaleh)', 700000, 'Active', 'New Owners', '', '', 'NEW-CODE0001', '2026-12-01', '']); x.E.call('ripple_');
      check('a codeless listing marked Removed, then a new coded row: a fresh start, told once', told(x, /isn’t the listing I tracked/), 1); }
    { // a Removed row without a code, its city spelled another way, is never a home of its own: the exact-city offer still binds
      const L0 = F.data().Listings.concat([[HOME, 'Bonney Lake', 600000, 'Removed', '', '', '', '', '2024-03-01', '']]);
      const rows = [OFFER_HEAD.concat(['', 'Listing']), offer('Cy', 630000).map((c, i) => i === 1 ? HOME + ', Bonney Lake' : i === 18 ? '' : c)], o = Records.offersOn(rows, HOME, L0);
      check('a codeless Removed row in “Bonney Lake” (the same city, written another way): no extra home, but it is history, so the untied exact-city offer is unclear and tie-able, never counted', [/can’t tie to this listing on my own/.test(o.err), o.at, o.odd, o.tie], [true, [], [1], [1]]); }
    { // two live rows with the same code and Listed date but a different status (or price): never one listing, held and told once
      const x = fresh(d => { d.Listings[1][8] = '2026-12-01'; const c = d.Listings[1].slice(); c[3] = 'Pending'; d.Listings.push(c); });
      x.E.call('ripple_'); x.E.call('ripple_');
      const o = Records.offersOn(x.load('Offers'), HOME, x.tab('Listings')), y = fresh(d => { d.Listings[1][8] = '2026-12-01'; d.Listings.push(d.Listings[1].slice()); }); y.E.call('ripple_'); y.E.call('ripple_');
      check('the same code and date written twice: alike is one listing; a different status is two that can’t be told apart (held, told once)', [told(x, /same portal code/), o.at.length, /same portal code/.test(o.err || ''), told(y, /same portal code/)], [1, 0, true, 0]); }
    { // New portal code part way through (its Hub done line written first): the old tag and the new one are the same listing either way
      const NEW = 'PX-NEWCODE1', nt = Records.tag(['', '', '', '', '', '', '', NEW]);
      const a = fresh(); a.E.call('ripple_'); a.raw('Hub done').push(['2026-12-06 10:00', 'code:' + HOME, 'listing tag moved', TAG + ' > ' + nt]); a.raw('Sellers').forEach(r0 => { if (r0[0] === F.CODE) r0[0] = NEW; }); a.E.call('ripple_');   // the Sellers code saved, Listings not yet
      const b = fresh(); b.E.call('ripple_'); b.raw('Hub done').push(['2026-12-06 10:00', 'code:' + HOME, 'listing tag moved', TAG + ' > ' + nt]); b.raw('Listings')[1][7] = NEW; b.raw('Sellers').forEach(r0 => { if (r0[0] === F.CODE) r0[0] = NEW; }); b.raw('Offers')[2][9] = 'Accepted'; b.E.call('ripple_');   // offers not retagged yet
      check('new portal code part way: the seller row with the new code holds nothing; an offer still tied by the old tag counts (Pending), no fresh start', [told(a, /could be 4242/), told(a, /isn’t the listing I tracked/), told(b, /could be 4242/), told(b, /isn’t the listing I tracked/), b.tab('Listings')[1][3]], [0, 0, 0, 0, 'Pending']); }
    { // an earlier listing marked Removed without a code, on another Listed date, is evidence: an untied exact-city offer never binds by address
      const OLDNC = [HOME, 'Bonney Lake (Tehaleh)', 600000, 'Removed', 'Earlier Owners', '', '', '', '2024-03-01', ''];
      const L1 = F.data().Listings.map((r0, i) => i ? r0.map((c, j) => j === 8 ? '' : c) : r0).concat([OLDNC]), L2 = F.data().Listings.map((r0, i) => i ? r0.map((c, j) => j === 8 ? '2026-12-01' : c) : r0).concat([OLDNC]);
      const rows = [OFFER_HEAD.concat(['', 'Listing']), ['2024-03-10 09:00', HOME + ', Bonney Lake', 'Earlier Buyers (Old)', '', '', 600000, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', '']];
      const a = Records.offersOn(rows, HOME, L1), b = Records.offersOn(rows, HOME, L2);
      const x = fresh(d => { d.Listings[1][3] = 'Active'; d.Listings[1][8] = ''; d.Listings.push(OLDNC.slice()); d.Offers.push(['2024-03-10 09:00', HOME + ', Bonney Lake', 'Earlier Buyers (Old)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']); });
      x.E.call('ripple_'); x.raw('Offers').forEach(r0 => { if (/Old/.test(r0[2])) r0[9] = 'Accepted'; }); x.E.call('ripple_');
      check('a codeless Removed earlier listing (dated): its untied exact-city offer is unclear (new listing undated) or history (dated after it), never counted; nothing goes Pending', [a.at, a.odd, b.at.length, b.odd, x.tab('Listings')[1][3], told(x, /Under contract/)], [[], [1], 0, [], 'Active', 0]); }
    { // a Sold listing without a code or a Listed date, deleted, then a new coded row: never taken for a launch
      const x = fresh(d => { d.Listings[1][7] = ''; d.Listings[1][8] = ''; d.Listings[1][3] = 'Sold'; d.Sellers = d.Sellers.filter(r0 => r0[0] !== F.CODE); d.Offers = d.Offers.slice(0, 1); });
      x.E.call('ripple_'); x.raw('Listings').splice(1, 1, [HOME, 'Bonney Lake (Tehaleh)', 700000, 'Active', 'New Owners', '', '', 'NEW-CODE0001', '2026-12-01', '']); x.E.call('ripple_');
      check('a sold codeless undated listing deleted, then a new coded row: a fresh start, told once', told(x, /isn’t the listing I tracked/), 1); }
    { // a codeless listing deleted and relisted without a code on a new Listed date: the same tag, but another listing: a fresh start
      const mk = st => fresh(d => { d.Listings[1][7] = ''; d.Listings[1][8] = '2024-03-01'; d.Listings[1][3] = st; d.Sellers = d.Sellers.filter(r0 => r0[0] !== F.CODE); d.Offers = d.Offers.slice(0, 1); });
      const x = mk('Expired'); x.E.call('ripple_'); x.raw('Listings').splice(1, 1, x.raw('Listings')[1].map((c, j) => j === 8 ? '2026-12-01' : j === 3 ? 'Active' : c)); x.E.call('ripple_');
      const y = mk('Active'); y.E.call('ripple_'); y.raw('Listings')[1][8] = '2024-03-02'; y.E.call('ripple_');   // a Listed date corrected on the listing still on the market
      check('a codeless listing off the market, relisted on a new Listed date: a fresh start, told once; a date corrected while it’s on the market is the same listing', [told(x, /isn’t the listing I tracked/), told(y, /isn’t the listing I tracked/)], [1, 0]); }
    { // an old untied deal re-saved after the relisting (Updated is new; its contract date is old): never this listing's
      const x = fresh(d => { d.Listings[1][3] = 'Active'; d.Listings[1][8] = '2026-12-01'; d.Offers = d.Offers.slice(0, 1); });
      x.E.call('ripple_'); x.raw('Deals').push(['2026-12-10', HOME + ', Bonney Lake', 'List', 'Pending', 600000, '', '', '2024-03-12', '', '']); x.E.call('ripple_'); x.E.call('ripple_');
      check('an old deal re-saved (contract date before the Listed date): not this listing’s, held and told once, nothing goes Pending', [x.tab('Listings')[1][3], told(x, /Under contract/), told(x, /could be 4242/), x.E.call('pageStatus_', '4242').label], ['Active', 0, 1, 'For sale']); }
    { // a screen address that's a shorter form of only a Removed listing: "no listing", never "use the whole address"
      const o = Records.offersOn([OFFER_HEAD.concat(['', 'Listing'])], '4242 Practice Ln', [F.data().Listings[0], [HOME, 'Bonney Lake (Tehaleh)', 600000, 'Removed', '', '', '', 'OLD-CODE0001', '2024-03-01', '']]);
      check('only a Removed listing has more to the address: the error says there’s no listing', /no listing for 4242 Practice Ln/.test(o.err), true); }
    { // a shoot row that only could be this listing (no city yet, before R7 writes one) is never counted, and never dropped silently
      const x = fresh(); x.E.call('ripple_'); const key = x.E.call('homeKey_', HOME), ps = x.E.call('tab_', 'Photo shoots', ['Key', 'Address', 'Status', 'Order', 'Package', 'Total', 'Ordered', 'Ready', 'Download page', 'Photos', 'Updated', 'Appointment']);
      ps.appendRow([key, HOME, 'Booked', '', '', '', '', '', '', '', '', 'Thursday, December 10, 2026 at 10:00 AM']); x.E.call('ripple_'); x.E.call('ripple_');
      check('an unclear shoot row: not counted (no Photos booked), named to Chris once as not counted', [told(x, /Photos booked/), told(x, new RegExp('isn’t counted for 4242|A Rainier booking \\(.*\\) on the Photo shoots row under “4242 practice ln” doesn’t match one listing'))], [0, 1]); }   // merge: R7's one item for the Photo shoots row stands in for R6's notice
    { // round 9: an earlier codeless listing marked Removed (other sellers), the new coded listing, no Listed date on either, the earlier one's
      // city written as the City cell's words or without its neighborhood: its untied accepted offer, Pending and Closed deals and old
      // seller row move nothing clients see (stage, timeline, portal, posts); they are held and Chris is told once
      const facing = x => ['Listings', 'Sellers', 'Seller timeline', 'To do', 'Follower notices', 'Social', 'Marketing'].map(t0 => json(x.tab(t0) || [])).join();
      const run = (city, flip) => { const x = fresh(d => { d.Listings[1][3] = 'Active'; d.Listings[1][8] = ''; d.Listings.push([HOME, city, 600000, 'Removed', 'Earlier Owners', '', '', '', '', '']);
          d.Offers.push(['2024-03-10 09:00', HOME + ', Bonney Lake', 'Earlier Buyers (Old)', '', '', 600000, '', '', '', flip ? 'Received' : 'Accepted', '', '', '', '', '', '', '', '', '']);
          d.Deals.push(['2024-03-12', HOME + ', Bonney Lake', 'List', flip ? 'Active' : 'Pending', 600000, '', '', '', '', ''], ['2024-04-30', HOME + ', Bonney Lake', 'List', 'Closed', 600000, '', '', '2024-03-12', '2024-04-30', '']); });
        const before = facing(x); x.E.call('ripple_');
        if (flip) { x.raw('Offers').forEach(r0 => { if (/Old/.test(r0[2])) r0[9] = 'Accepted'; }); x.raw('Deals').forEach(r0 => { if (r0[3] === 'Active') r0[3] = 'Pending'; }); }
        x.E.call('ripple_'); x.E.call('ripple_');
        const xr = x.load('Offers'), o = Records.offersOn(xr, HOME, x.tab('Listings')), old = xr.findIndex(r0 => /Old/.test(r0[2]));
        return [facing(x) === before, o.at.indexOf(old) >= 0, o.odd.indexOf(old) >= 0, x.E.call('pageStatus_', '4242').label, told(x, /Under contract/), told(x, /could be 4242/)]; };
      const want = [true, false, true, 'For sale', 0, 1];
      check('round 9: an earlier codeless Removed listing, no Listed dates: its untied accepted offer and Pending/Closed deals change nothing clients see; held, told once', [run('Bonney Lake (Tehaleh)', false), run('Bonney Lake (Tehaleh)', true)], [want, want]);
      check('round 9: the same with the earlier city written “Bonney Lake”, “Bonney Lake, WA 98391” or left blank', [run('Bonney Lake', false), run('Bonney Lake, WA 98391', true), run('', true)], [want, want, want]); }
    { // round 9: the verified code change still carries its ties with an earlier codeless listing on the tab (Removed, no dates)
      const x = fresh(d => { d.Listings.push([HOME, 'Bonney Lake (Tehaleh)', 600000, 'Removed', 'Earlier Owners', '', '', '', '', '']); }); x.E.call('ripple_'); const NEW = 'PX-NEWCODE1', nt = Records.tag(['', '', '', '', '', '', '', NEW]);
      x.raw('Hub done').push(['2026-12-06 10:00', 'code:' + HOME, 'listing tag moved', TAG + ' > ' + nt]); x.raw('Listings')[1][7] = NEW; x.raw('Sellers').forEach(r0 => { if (r0[0] === F.CODE) r0[0] = NEW; }); x.raw('Offers').forEach(r0 => { if (Records.tagIn(r0[18]) === TAG) r0[18] = r0[18].replace(TAG, nt); }); x.raw('Offers')[2][9] = 'Accepted'; x.E.call('ripple_');
      check('round 9: New portal code with an earlier codeless listing on the tab: tracked on, the tied offer accepted makes it pending', [told(x, /isn’t the (?:one|listing) I tracked/), x.tab('Listings')[1][3], told(x, /Under contract/)], [0, 'Pending', 1]); }
    { // round 9 review: history found wherever it could be the live home (another city spelling, a shorter street, with or without a code); sellers compared by name
      const LIVE = [F.data().Listings[0], [HOME, 'Bonney Lake (Tehaleh)', 650000, 'Active', 'John  Smith', '', '', 'NEW-CODE0001', '2026-11-01', '']];
      const rows = [OFFER_HEAD.concat(['', 'Listing']), ['2026-11-05 09:00', HOME + ', Bonney Lake (Tehaleh)', 'Some Buyers', '', '', 640000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']];
      const on = extra => Records.offersOn(rows, HOME, LIVE.concat(extra)).at.length;
      check('round 9 review: an earlier listing at “Bonney Lake” (coded, or codeless next to it) or at “4242 Practice Ln” (codeless), or a Removed copy (sellers alike or not), holds the untied exact-city offer',
        [on([]), on([[HOME, 'Bonney Lake', 600000, 'Removed', 'Old', '', '', 'OLD-CODE0001', '2024-01-01', '']]), on([[HOME, 'Bonney Lake', 600000, 'Removed', 'Old', '', '', 'OLD-CODE0001', '2024-01-01', ''], [HOME, 'Bonney Lake', 600000, 'Removed', 'Old', '', '', '', '', '']]),
         on([['4242 Practice Ln', 'Bonney Lake', 600000, 'Removed', 'Old', '', '', '', '', '']]), on([[HOME, 'Bonney Lake (Tehaleh)', 650000, 'Removed', 'John Smith', '', '', 'NEW-CODE0001', '2026-11-01', '']]), on([[HOME, 'Bonney Lake (Tehaleh)', 650000, 'Removed', 'Smith, John & Mary', '', '', 'NEW-CODE0001', '2026-11-01', '']]), on([[HOME, 'Bonney Lake (Tehaleh)', 650000, 'Removed', 'Pat Other', '', '', 'NEW-CODE0001', '2026-11-01', '']])],
        [1, 0, 0, 0, 0, 0, 0]);   // round 10: any other row that could be the home, a copy included, holds an untied offer
      const TW = [F.data().Listings[0], [HOME, '', 650000, 'Active', 'A', '', '', 'TW-CODE0001', '2026-11-01', ''], [HOME, 'Bonney Lake', 650000, 'Active', 'B', '', '', 'TW-CODE0002', '2026-11-01', '']], r2 = [OFFER_HEAD.concat(['', 'Listing']), ['2026-11-05 09:00', HOME + ', Bonney Lake', 'Some Buyers', '', '', 640000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']];
      check('round 9/10: a city-less row beside one with a city (live or Removed) holds the untied offer for both', [Records.offersOn(r2, HOME + ', Bonney Lake', TW).at.length, Records.offersOn(r2, HOME + ', Bonney Lake', TW.concat([[HOME, '', 600000, 'Removed', 'Old', '', '', '', '', '']])).at.length], [0, 0]); }
    { // round 10: a record is this listing's only on positive evidence. An earlier row written as a full mailing address in A with B blank
      // (Removed, with or without a code), or a row on the same Listed date from another sale (sellers blank, or sharing only a word):
      // an undated untied offer, an undated Pending deal and an undated Closed deal change nothing clients see; held, Chris told once
      const facing = x => ['Listings', 'Sellers', 'Seller timeline', 'To do', 'Follower notices', 'Social', 'Marketing'].map(t0 => json(x.tab(t0) || [])).join();
      const run = (extra, live, flip) => { const x = fresh(d => { d.Listings[1][3] = 'Active'; d.Listings[1][8] = live.day || ''; if (live.who !== undefined) d.Listings[1][4] = live.who; if (live.nocode) d.Listings[1][7] = ''; d.Listings.push(extra);
          d.Offers.push(['', HOME + ', Bonney Lake', 'Earlier Buyers (Old)', '', '', 600000, '', '', '', flip ? 'Received' : 'Accepted', '', '', '', '', '', '', '', '', '']);
          d.Deals.push(['', HOME + ', Bonney Lake', 'List', flip ? 'Active' : 'Pending', 600000, '', '', '', '', ''], ['', HOME + ', Bonney Lake', 'List', 'Closed', 600000, '', '', '', '', '']); });
        const before = facing(x); x.E.call('ripple_');
        if (flip) { x.raw('Offers').forEach(r0 => { if (/Old/.test(r0[2])) r0[9] = 'Accepted'; }); x.raw('Deals').forEach(r0 => { if (r0[3] === 'Active') r0[3] = 'Pending'; }); }
        x.E.call('ripple_'); x.E.call('ripple_');
        const xr = x.load('Offers'), o = Records.offersOn(xr, HOME, x.tab('Listings')), old = xr.findIndex(r0 => /Old/.test(r0[2]));
        return [facing(x) === before, o.at.indexOf(old) >= 0, x.E.call('pageStatus_', '4242').label, told(x, /Under contract/)]; };
      const want = [true, false, 'For sale', 0], FULL = HOME + ', Bonney Lake, WA 98391';
      check('round 10: an earlier row with the whole address in A and no city in B (Removed, codeless or coded): its undated offer and deals move nothing',
        [run([FULL, '', 600000, 'Removed', 'Earlier Owners', '', '', '', '', ''], {}, false), run([FULL, '', 600000, 'Removed', 'Earlier Owners', '', '', '', '', ''], {}, true), run([FULL, '', 600000, 'Removed', '', '', '', 'OLD-CODE0001', '', ''], {}, true), run([HOME + ' Bonney Lake WA 98391', '', 600000, 'Removed', '', '', '', '', '', ''], {}, true)], [want, want, want, want]);
      check('round 10: a row on the same Listed date from another sale (sellers blank, or sharing only a word; codeless or not): never collapsed, its undated offer and deals move nothing',
        [run([HOME, 'Bonney Lake (Tehaleh)', 600000, 'Removed', '', '', '', '', '2026-11-01', ''], { day: '2026-11-01', who: 'John Smith' }, true), run([HOME, 'Bonney Lake (Tehaleh)', 600000, 'Removed', 'Mary Smith', '', '', '', '2026-11-01', ''], { day: '2026-11-01', who: 'John Smith' }, true),
         run([HOME, 'Bonney Lake (Tehaleh)', 600000, 'Removed', 'Mary Smith', '', '', '', '2026-11-01', ''], { day: '2026-11-01', who: 'John Smith', nocode: true }, true)], [want, want, want]);
      const L1 = [F.data().Listings[0], [HOME, 'Bonney Lake (Tehaleh)', 650000, 'Active', 'John Smith', '', '', 'NEW-CODE0001', '2026-11-01', '']];
      const rows = [OFFER_HEAD.concat(['', 'Listing']), ['', HOME + ', Bonney Lake', 'Some Buyers', '', '', 640000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']];
      check('round 10: alone on the tab (every spelling), the home binds an untied exact-city offer; any other row that could be it holds it', [Records.offersOn(rows, HOME, L1).at, Records.offersOn(rows, HOME, L1.concat([[FULL, '', 1, 'Removed', '', '', '', '', '', '']])).at, Records.offersOn(rows, HOME, L1.concat([['4242 Practice Ln E #2', 'Bonney Lake', 1, 'Removed', '', '', '', '', '', '']])).at.length, Records.offersOn(rows, HOME, L1.concat([['4242 Practice Ln W', 'Bonney Lake', 1, 'Removed', '', '', '', '', '', '']])).at, Records.offersOn(rows, HOME, L1.concat([[HOME + ', Tacoma, WA 98402', '', 1, 'Removed', '', '', '', '', '', '']])).at], [[1], [], 0, [1], []]); }   // (W: another direction, never this home; Tacoma in A: a city never rules a row out)
    { // round 10: an undated launch is taken as the same listing only when it's the home's one row; and an undated city-less timeline line never stands in for a new listing's
      const SR = F.data().Sellers.filter(r0 => r0[0] === F.CODE)[0], x = fresh(d => { d.Listings[1][7] = ''; d.Listings[1][8] = ''; d.Sellers = d.Sellers.filter(r0 => r0[0] !== F.CODE); d.Offers = d.Offers.slice(0, 1); d.Listings.push([HOME, 'Bonney Lake (Tehaleh)', 600000, 'Removed', 'Earlier Owners', '', '', 'OLD-CODE0001', '', '']); });
      x.E.call('ripple_'); x.E.call('ripple_'); x.raw('Listings')[1][7] = F.CODE; x.raw('Sellers').push(SR.slice()); x.raw('Listings')[1][3] = 'Active'; x.E.call('ripple_');
      const y = fresh(d => { d.Listings[1][3] = 'Active'; const cp = d.Listings[1].slice(); cp[3] = 'Removed'; d.Listings.push(cp); d['Seller timeline'].push(['', HOME, 'Mutual acceptance', '', 'Done']); });
      y.E.call('ripple_'); y.raw('Offers')[1][9] = 'Accepted'; y.E.call('ripple_');
      check('round 10: an undated launch beside another row of the home starts fresh; with a Removed copy on the tab, an undated city-less Mutual line isn’t taken for the new one', [told(x, /isn’t the listing I tracked/), y.tab('Listings')[1][3], y.tab('Seller timeline').slice(1).filter(r0 => /Mutual/.test(r0[2])).length], [1, 'Pending', 2]); }
    { // round 10 review: rows that could be the home in any spelling, anywhere on the tab
      const L1 = [F.data().Listings[0], [HOME, 'Bonney Lake (Tehaleh)', 650000, 'Active', 'John Smith', '', '', 'NEW-CODE0001', '2026-11-01', '']];
      const rows = [OFFER_HEAD.concat(['', 'Listing']), ['', HOME + ', Bonney Lake', 'Some Buyers', '', '', 640000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']];
      const M = [F.data().Listings[0], ['123 Main St E', 'Sumner', 1, 'Active', '', '', '', 'SU-0001', '2026-11-01', '']], mr = [OFFER_HEAD.concat(['', 'Listing']), ['', '123 Main St E, Sumner', 'Some Buyers', '', '', 1, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']];
      check('round 10 review: “Bonney Lk” in A, “Practice Lane”, or the direction moved (“123 E Main St”) is another row of the home: the untied offer is held',
        [Records.offersOn(rows, HOME, L1.concat([[HOME + ', Bonney Lk, WA 98391', '', 1, 'Removed', '', '', '', '', '', '']])).at, Records.offersOn(rows, HOME, L1.concat([['4242 Practice Lane E', 'Bonney Lake', 1, 'Removed', '', '', '', '', '', '']])).at, Records.offersOn(mr, '123 Main St E', M).at, Records.offersOn(mr, '123 Main St E', M.concat([['123 E Main St', 'Sumner', 1, 'Removed', '', '', '', '', '', '']])).at],
        [[], [], [1], []]);
      const U = [F.data().Listings[0], ['100 Main St Unit 2', 'Tacoma', 1, 'Active', '', '', '', 'U2-0001', '', ''], ['100 Main St #3', 'Tacoma', 1, 'Removed', '', '', '', '', '', '']], ur = [OFFER_HEAD.concat(['', 'Listing']), ['', '100 Main St #2, Tacoma', 'Some Buyers', '', '', 1, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']];
      check('round 10 review: another unit at the street is never this home: the unit’s exact offer still binds', Records.offersOn(ur, '100 Main St Unit 2', U).at, [1]);
      const x = fresh(d => { d.Listings[1][3] = 'Active'; d.Listings.push(['4242 Practice Lane E', 'Bonney Lake (Tehaleh)', 600000, 'Removed', 'Earlier Owners', '', '', '', '', '']); d.Offers.push(['', HOME + ', Bonney Lake', 'Earlier Buyers (Old)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']); });
      x.E.call('ripple_'); x.raw('Offers').forEach(r0 => { if (/Old/.test(r0[2])) r0[9] = 'Accepted'; }); x.E.call('ripple_');
      check('round 10 review (engine): a Removed “4242 Practice Lane E” under another short key still holds the untied accepted offer: nothing goes Pending', [x.tab('Listings')[1][3], told(x, /Under contract/), x.E.call('pageStatus_', '4242').label], ['Active', 0, 'For sale']);
      const Lc = [F.data().Listings[0], [HOME, 'Bonney Lake (Tehaleh)', 650000, 'Active', 'John Smith', '', '', '', '2026-11-01', ''], [HOME, 'Bonney Lake (Tehaleh)', 600000, 'Removed', 'Mary Smith', '', '', '', '2026-11-01', '']];
      const early = [OFFER_HEAD.concat(['', 'Listing']), ['2026-10-01 09:00', HOME + ', Bonney Lake', 'Some Buyers', '', '', 640000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']];
      check('round 10 review: a codeless Removed row on the same date with sellers sharing only a word is an earlier sale: an untied offer dated before is its history', [Records.offersOn(early, HOME, Lc).at, Records.offersOn(early, HOME, Lc).odd], [[], []]);
      const SR = F.data().Sellers.filter(r0 => r0[0] === F.CODE)[0], y = fresh(d => { d.Listings[1][7] = ''; d.Listings[1][8] = '2026-11-19'; d.Listings[1][4] = 'John Smith'; d.Sellers = d.Sellers.filter(r0 => r0[0] !== F.CODE); d.Offers = d.Offers.slice(0, 1); });
      y.E.call('ripple_'); y.E.call('ripple_'); y.raw('Listings')[1][4] = 'Mary Jones'; y.raw('Listings')[1][7] = F.CODE; y.raw('Sellers').push(SR.slice()); y.raw('Listings')[1][3] = 'Active'; y.E.call('ripple_');
      check('round 10 review: the row reused in place for another sale (sellers changed) as it gets its code: a fresh start, told once', told(y, /isn’t the listing I tracked/), 1); }
    { // a shoot row that isn't counted while the seller portal countdown already has a date: the notice asks Chris to check it; nothing is written to it
    { // merge with R7: a shoot row at this home's street and city that carries another listing's tag is never this listing's booking (R6's record identity)
      const run = tg => { const x = fresh(); x.E.call('ripple_'); const g = () => String(x.tab('Sellers').filter(r0 => r0[0] === F.CODE)[0][6]), g0 = g(), key = x.E.call('homeKey_', HOME), ps = x.E.call('tab_', 'Photo shoots', ['Key', 'Address', 'Status', 'Order', 'Package', 'Total', 'Ordered', 'Ready', 'Download page', 'Photos', 'Updated', 'Appointment', 'City']);
        ps.appendRow([key, HOME, 'Booked', tg, '', '', '', '', '', '', '', 'Saturday, December 19, 2026 @ 10:00 am', 'Bonney Lake']); x.E.call('ripple_'); x.E.call('ripple_');
        return [told(x, /Photos booked|Photo shoot moved/), g() !== g0]; };
      check('merge: a shoot row with another listing’s tag never books this listing or sets its countdown; without the tag it does', [run('order for L-zzzzzzzz'), run('')], [[0, false], [1, true]]); }
      const run = date => { const x = fresh(d => { d.Sellers.forEach(r0 => { if (r0[0] === F.CODE) r0[6] = date; }); }); x.E.call('ripple_'); const key = x.E.call('homeKey_', HOME), ps = x.E.call('tab_', 'Photo shoots', ['Key', 'Address', 'Status', 'Order', 'Package', 'Total', 'Ordered', 'Ready', 'Download page', 'Photos', 'Updated', 'Appointment', 'City']);
        ps.appendRow([key, HOME + ', Tacoma', 'Booked', '', '', '', '', '', '', '', '', 'Saturday, December 19, 2026 @ 10:00 am', 'Tacoma']); x.E.call('ripple_'); x.E.call('ripple_');
        const lines = x.tab('What happened').slice(1).map(r0 => String(r0[2]) + ' | ' + String(r0[3])), last = lines.filter(l => /isn’t counted for|doesn’t match one listing/.test(l));   // merge: R7's one item for the row
        return [last.length, last.some(l => /check the seller portal countdown, it still shows a date|A seller portal countdown under this street still shows a date: check it/.test(l)), String(x.tab('Sellers').filter(r0 => r0[0] === F.CODE)[0][6]), lines.some(l => /confirmed|Photos booked|Photo shoot moved/.test(l))]; };
      check('a shoot row in another city, not counted: with a countdown date, the notice asks Chris to check it (never set or confirmed); without one, it doesn’t', [run('2026-12-12'), run('')], [[1, true, '2026-12-12', false], [1, false, '', false]]); }
    { // round 11: a legacy row with no comma and no city in B, whose city has a direction word (North Bend, East Wenatchee, West Richland):
      // never ruled out by that "direction"; the live home then has another possible row, so untied offers and deals wait for Chris
      const cases = [['123 Main St E', 'North Bend', '123 Main St E North Bend WA 98045'], ['12 Valley Rd N', 'East Wenatchee', '12 Valley Rd N East Wenatchee WA 98802'], ['77 Oak Ave S', 'West Richland', '77 Oak Ave S West Richland WA 99353']];
      const on = (c, extra) => Records.offersOn([OFFER_HEAD.concat(['', 'Listing']), ['', c[0] + ', ' + c[1], 'Some Buyers', '', '', 1, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', '']], c[0], [F.data().Listings[0], [c[0], c[1], 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']].concat(extra));
      check('round 11: alone, each home binds its untied exact-city offer; beside a legacy no-comma row naming its city, the offer is held', cases.map(c => [on(c, []).at, on(c, [[c[2], '', 1, 'Removed', 'Earlier Owners', '', '', '', '', '']]).at, on(c, [[c[2], '', 1, 'Removed', 'Earlier Owners', '', '', 'OLD-CODE0001', '', '']]).at]), cases.map(() => [[1], [], []]));
      check('round 11: a clearly written neighbor across a direction (B names its city) still never holds the home', on(cases[0], [['123 Main St W', 'North Bend', 1, 'Removed', '', '', '', '', '', '']]).at, [1]);
      check('round 11: unsure splits fail closed: “123 Main St W” with B blank, or “123 Main St E North Bend” (with B, or “, WA 98045” after it), holds the offer', [on(cases[0], [['123 Main St W', '', 1, 'Removed', '', '', '', '', '', '']]).at, on(cases[0], [['123 Main St E North Bend', 'North Bend', 1, 'Removed', '', '', '', '', '', '']]).at, on(cases[0], [['123 Main St E North Bend, WA 98045', '', 1, 'Removed', '', '', '', '', '', '']]).at], [[], [], []]);
      const facing = x => ['Listings', 'Sellers', 'Seller timeline', 'To do', 'Follower notices', 'Social', 'Marketing'].map(t0 => json(x.tab(t0) || [])).join();
      const run = (c, flip) => { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(c[0]); })));
          d.Listings[1][1] = c[1]; d.Listings[1][3] = 'Active'; d.Listings[1][8] = ''; d.Listings.push([c[2], '', 600000, 'Removed', 'Earlier Owners', '', '', '', '', '']);
          d.Offers.push(['', c[0] + ', ' + c[1], 'Earlier Buyers (Old)', '', '', 600000, '', '', '', flip ? 'Received' : 'Accepted', '', '', '', '', '', '', '', '', '']);
          d.Deals.push(['', c[0] + ', ' + c[1], 'List', flip ? 'Active' : 'Pending', 600000, '', '', '', '', ''], ['', c[0] + ', ' + c[1], 'List', 'Closed', 600000, '', '', '', '', '']); });
        const before = facing(x); x.E.call('ripple_');
        if (flip) { x.raw('Offers').forEach(r0 => { if (/Old/.test(r0[2])) r0[9] = 'Accepted'; }); x.raw('Deals').forEach(r0 => { if (r0[3] === 'Active') r0[3] = 'Pending'; }); }
        x.E.call('ripple_'); x.E.call('ripple_');
        return [facing(x) === before, x.tab('Listings')[1][3], told(x, /Under contract/), told(x, /could be /)]; };
      check('round 11 (engine): beside the legacy row, the undated untied offer, Pending deal and Closed deal change nothing clients see; held, told once', cases.map(c => [run(c, false), run(c, true)]), cases.map(() => [[true, 'Active', 0, 1], [true, 'Active', 0, 1]])); }
    { // round 12: a unit written another way (5-A, 5 A, # or Apt, or only part of it) is never taken as another unit: the home holds; 1 and 5 stay apart
      const on3 = (a, addr, extra) => Records.offersOn([OFFER_HEAD.concat(['', 'Listing']), ['', addr, 'Some Buyers', '', '', 1, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', '']], a, [F.data().Listings[0], [a, 'Seattle', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']].concat(extra)).at;
      const L5 = '1200 Pine St Unit 5A', O5 = L5 + ', Seattle', rm = (a, b, code) => [[a, b, 1, 'Removed', 'Earlier Owners', '', '', code || '', '', '']];
      const loose = ['1200 Pine St Unit 5-A', '1200 Pine St Unit 5 A', '1200 Pine St #5-A', '1200 Pine St Apt 5 A', '1200 Pine St, Unit 5-A', '1200 Pine St #05A', '1200 Pine St #5A', '1200 Pine St Apt 5A', '1200 Pine St Suite 5a'];
      check('round 12: alone, unit 5A binds its untied offer', on3(L5, O5, []), [1]);
      check('round 12: beside an earlier row for 5-A, 5 A, #5-A, Apt 5 A, “, Unit 5-A”, #05A, #5A, Apt 5A or Suite 5a (B blank or Seattle, coded or not), unit 5A’s offer is held', loose.map(a => [on3(L5, O5, rm(a, '')), on3(L5, O5, rm(a, 'Seattle')), on3(L5, O5, rm(a, 'Seattle', 'OLD-CODE0001'))]), loose.map(() => [[], [], []]));
      const clean = ['1200 Pine St Unit 5B', '1200 Pine St Unit 6A', '1200 Pine St #1', '1200 Pine St Apt 1', '1200 Pine St Unit 12', '1200 Pine St Unit 5', '1200 Pine St Unit 1 Seattle'];
      check('round 12: a clearly different unit (5B, 6A, #1, Apt 1, 12, 5, or “Unit 1 Seattle” with its city after it) never holds unit 5A', clean.map(a => on3(L5, O5, rm(a, 'Seattle', 'OLD-CODE0001'))), clean.map(() => [1]));
      check('round 12: B1 and B10, A5 and 5A stay apart; 5 and 05 are a maybe', [on3('1200 Pine St Unit B1', '1200 Pine St Unit B1, Seattle', rm('1200 Pine St Unit B10', 'Seattle', 'OLD-CODE0001')), on3('1200 Pine St Unit A5', '1200 Pine St Unit A5, Seattle', rm('1200 Pine St Unit 5A', 'Seattle')), on3('1200 Pine St Unit B5', '1200 Pine St Unit B5, Seattle', rm('1200 Pine St Unit B05', 'Seattle'))], [[1], [1], []]);
      check('round 12: a unit followed by its own city in A (B names it) is that unit: “Unit 1 Tacoma” with B Tacoma never holds 5A in Seattle; A5 and B5 stay apart', [on3(L5, O5, rm('1200 Pine St Unit 1 Tacoma', 'Tacoma', 'OLD-CODE0001')), on3('1200 Pine St Unit A5', '1200 Pine St Unit A5, Seattle', rm('1200 Pine St Unit B5', 'Seattle'))], [[1], [1]]);
      check('round 12: other clean units: A and B, PH1 and PH2 stay apart; PH and PH1 stay apart too; 6-A beside 5A (written in parts) holds', [on3('1200 Pine St Unit A', '1200 Pine St Unit A, Seattle', rm('1200 Pine St Unit B', 'Seattle', 'OLD-CODE0001')), on3('1200 Pine St Unit PH1', '1200 Pine St Unit PH1, Seattle', rm('1200 Pine St #PH2', 'Seattle')), on3('1200 Pine St Unit PH1', '1200 Pine St Unit PH1, Seattle', rm('1200 Pine St Unit PH', 'Seattle')), on3(L5, O5, rm('1200 Pine St Unit 6-A', 'Seattle'))], [[1], [1], [1], []]);
      check('round 12: 1 and 5 stay apart, written as Unit, # or Apt', [on3('1200 Pine St Unit 1', '1200 Pine St Unit 1, Seattle', rm('1200 Pine St Unit 5', 'Seattle', 'OLD-CODE0001')), on3('1200 Pine St Unit 1', '1200 Pine St #1, Seattle', rm('1200 Pine St Apt 5', '')), on3('1200 Pine St #1', '1200 Pine St Apt 1, Seattle', rm('1200 Pine St #5', 'Seattle'))], [[1], [1], [1]]);
      check('round 12: an offer that writes the unit another way (5-A, 5 A) is never counted for 5A by itself; # and Apt for “unit” still are', [on3(L5, '1200 Pine St Unit 5-A, Seattle', []), on3(L5, '1200 Pine St Unit 5 A, Seattle', []), on3(L5, '1200 Pine St #5A, Seattle', []), on3(L5, '1200 Pine St Apt 5A, Seattle', [])], [[], [], [1], [1]]);
      const H = Records.offersOn([OFFER_HEAD.concat(['', 'Listing']), ['', '1200 Pine St Unit 5-A, Seattle', 'Some Buyers', '', '', 1, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', '']], L5, [F.data().Listings[0], [L5, 'Seattle', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']]);
      check('round 12: that offer is shown as one that could be unit 5A, never dropped', H.at.length === 0 && (H.odd || []).length === 1, true);
      const facing = x => ['Listings', 'Sellers', 'Seller timeline', 'To do', 'Follower notices', 'Social', 'Marketing'].map(t0 => json(x.tab(t0) || [])).join();
      const run = (old, addr, flip) => { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(L5); })));
          d.Listings[1][1] = 'Seattle'; d.Listings[1][3] = 'Active'; d.Listings[1][8] = ''; if (old) d.Listings.push([old, '', 600000, 'Removed', 'Earlier Owners', '', '', '', '', '']);
          d.Offers.push(['', addr, 'Earlier Buyers (Old)', '', '', 600000, '', '', '', flip ? 'Received' : 'Accepted', '', '', '', '', '', '', '', '', '']);
          if (flip !== 'offer') d.Deals.push(['', addr, 'List', flip ? 'Active' : 'Pending', 600000, '', '', '', '', ''], ['', addr, 'List', 'Closed', 600000, '', '', '', '', '']); });
        const before = facing(x); x.E.call('ripple_');
        if (flip) { x.raw('Offers').forEach(r0 => { if (/Old/.test(r0[2])) r0[9] = 'Accepted'; }); x.raw('Deals').forEach(r0 => { if (r0[3] === 'Active') r0[3] = 'Pending'; }); }
        x.E.call('ripple_'); x.E.call('ripple_');
        return [facing(x) === before, x.tab('Listings')[1][3], told(x, /Under contract/) > 0]; };
      check('round 12 (engine): beside an earlier 5-A, 5 A or Unit 5 row (blank dates), an untied accepted offer, Pending deal and Closed deal for 5A change nothing clients see', ['1200 Pine St Unit 5-A', '1200 Pine St Apt 5 A', '1200 Pine St #5'].map(o => [run(o, O5, false), run(o, O5, true)]), [0, 1, 2].map(() => [[true, 'Active', false], [true, 'Active', false]]));
      { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(L5); }))); d.Listings[1][1] = 'Seattle'; d.Offers.push(['', '1200 Pine St Unit 5-A, Seattle', 'Earlier Buyers (Old)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']); }); x.E.call('ripple_'); x.raw('Offers').forEach(r0 => { if (/Old/.test(r0[2])) r0[9] = 'Accepted'; }); x.E.call('ripple_');
        check('round 12 (engine): an offer for “Unit 5-A” accepted later is a maybe for 5A (told once it could be, with the tie offered), never counted', [x.tab('Listings')[1][3], told(x, /could be 1200 Pine St Unit 5A/), told(x, /isn’t counted/)], ['Ready for review', 1, 0]); }
      const deal = (addr, tg) => { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(L5); }))); d.Listings[1][1] = 'Seattle'; });
        x.E.call('ripple_'); x.raw('Deals').push(['', addr, 'List', 'Pending', 600000, '', '', '', '', tg]); x.E.call('ripple_');
        return [x.tab('Listings')[1][3], told(x, /could be 1200 Pine St Unit 5A/), told(x, /isn’t counted/)]; };
      check('round 12 (engine): a Pending deal for “Unit 5-A” with a tag no listing has is a maybe for 5A; one at another street spelling (N) with the same unit isn’t counted; neither moves it', [deal('1200 Pine St Unit 5-A, Seattle', 'L-zzzzzzzz'), deal('1200 Pine St N Unit 5A, Seattle', '')], [['Ready for review', 1, 0], ['Ready for review', 0, 1]]);
      const mem = (a0, onL) => { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(onL || L5); }))); d.Listings[1][1] = 'Seattle'; d.Listings[1][3] = 'Active'; d.Offers = d.Offers.slice(0, 1); d.Deals = (d.Deals || []).slice(0, 1); });
        x.E.props.ripple = JSON.stringify({ '1200 pine st': { a: a0, status: 'Pending', price: 650000, page: '1200', oh: [], accepted: 1, pending: true, closed: false } }); x.E.call('ripple_'); x.E.call('ripple_');
        return [x.tab('Listings')[1][3], told(x, /isn’t the one I tracked last time/)]; };
      check('round 12 (engine): memory kept before identities under “Unit 5” or “Unit 5-A” is never taken as 5A’s own past (a fresh start, told once); under 5A itself it is', [mem('1200 Pine St Unit 5'), mem('1200 Pine St Unit 5-A'), mem(L5)], [['Active', 1], ['Active', 1], ['Active', 0]]);
      { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(L5); }))); d.Listings[1][1] = 'Seattle'; d.Listings[1][3] = 'Active'; d.Listings.push(['1200 Pine St Unit 5', 'Seattle', 500000, 'Active', 'Other Owners', '', '', 'OTHER-CODE01', '', '']); d.Offers = d.Offers.slice(0, 1); });
        x.E.props.ripple = JSON.stringify({ '1200 pine st': { a: L5, status: 'Active', price: 650000, page: '1200', oh: [], pending: false, closed: false } }); x.E.call('ripple_');
        check('round 12 (engine): memory kept before identities under 5A’s own address is still 5A’s with a live Unit 5 beside it (never a false fresh start)', told(x, /isn’t the one I tracked last time.*1200 pine st unit 5a/), 0); }
      const tie = Records.offersOn([OFFER_HEAD.concat(['', 'Listing']), ['', '1200 Pine St Unit 5-A, Seattle', 'Some Buyers', '', '', 1, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', '']], L5, [F.data().Listings[0], [L5, 'Seattle', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']]);
      const tg5 = Records.tag([L5, 'Seattle', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']), tied = r1 => Records.offersOn([OFFER_HEAD.concat(['', 'Listing']), r1], L5, [F.data().Listings[0], [L5, 'Seattle', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']]).at;
      check('round 12: an offer that writes 5A as 5-A is never offered Tie and never counts, even with 5A’s tag in it; nor one in Tacoma, or written 5B with 5A’s tag', [tie.tie, tied(['', '1200 Pine St Unit 5-A, Seattle', 'Some Buyers', '', '', 1, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', tg5]), tied(['', '1200 Pine St Unit 5-A, Tacoma', 'Some Buyers', '', '', 1, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', '']), tied(['', '1200 Pine St Unit 5B, Seattle', 'Some Buyers', '', '', 1, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', tg5])], [[], [], [], []]);
      check('round 12 (engine): a Pending deal for “Unit 5-A” in Tacoma is never a maybe for 5A in Seattle; in Seattle with 5A’s tag in it, it still never moves 5A, and the note says to write the unit as 5A does', [deal('1200 Pine St Unit 5-A, Tacoma', '')[1], deal('1200 Pine St Unit 5-A, Seattle', Records.tag(['', '', '', '', '', '', '', F.CODE]))], [0, ['Ready for review', 1, 0]]);
      { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(L5); }))); d.Listings[1][1] = 'Seattle'; }); x.E.call('ripple_'); x.raw('Deals').push(['', '1200 Pine St Unit 5-A, Seattle', 'List', 'Pending', 600000, '', '', '', '', '']); x.E.call('ripple_');
        check('round 12 (engine): the note for a unit written another way says a tie or tag won’t settle it', told(x, /writes the unit another way, so a tie or tag won’t settle it\. If it’s this home’s, write the unit as 1200 Pine St Unit 5A does/), 1); }
      { const x = fresh(); x.E.call('ripple_'); x.raw('Offers')[2][1] = '4242 Practice Ln, Bonney Lake'; x.raw('Offers')[2][9] = 'Accepted'; x.E.call('ripple_');
        check('round 12 (engine): a note for a shorter address (no unit) never adds the unit sentence', [told(x, /could be 4242 Practice Ln E/), told(x, /writes the unit another way/)], [1, 0]); }
      check('round 12: 05 and 5 are a maybe (held); 05 and 6 stay apart; 5 and 5A both live stay apart (each binds its own untied offer)', [on3('1200 Pine St Unit 5', '1200 Pine St Unit 5, Seattle', rm('1200 Pine St Unit 05', 'Seattle')), on3('1200 Pine St Unit 6', '1200 Pine St Unit 6, Seattle', rm('1200 Pine St Unit 05', 'Seattle')), on3('1200 Pine St Unit 5', '1200 Pine St Unit 5, Seattle', [['1200 Pine St Unit 5A', 'Seattle', 1, 'Active', 'Other Owners', '', '', 'OTHER-CODE01', '', '']])], [[], [1], [1]]);
      const on4 = (a, c, addr, extra) => Records.offersOn([OFFER_HEAD.concat(['', 'Listing']), ['', addr, 'Some Buyers', '', '', 1, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', '']], a, [F.data().Listings[0], [a, c, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']].concat(extra || [])).at;
      check('round 12: for a unit home in a city that starts with a direction, a record binds by address only after a comma that ends the street: “#5-E Wenatchee” or “#5-E, Wenatchee” could be unit 5E (held), “Unit 5, East Wenatchee” binds; a home without a unit binds as before, comma or not', [on4('100 Main St Unit 5', 'East Wenatchee', '100 Main St #5-E Wenatchee'), on4('100 Main St Unit 5', 'East Wenatchee', '100 Main St #5-E, Wenatchee'), on4('100 Main St Unit 5', 'East Wenatchee', '100 Main St Unit 5, East Wenatchee'), on4('123 Main St', 'North Bend', '123 Main St North Bend'), on4('123 Main St', 'North Bend', '123 Main St, North Bend'), on4('4242 Practice Ln E', 'Bonney Lake', '4242 Practice Ln E Bonney Lake')], [[], [], [1], [1], [1], [1]]);
      check('round 12: the unit is read with only the row’s own city (B) set aside: “Unit 5 E Wenatchee” (B blank, or B Wenatchee) holds 5E in East Wenatchee; with B East Wenatchee it is unit 5, another unit', [on4('100 Main St Unit 5E', 'East Wenatchee', '100 Main St Unit 5E, East Wenatchee', [['100 Main St Unit 5 E Wenatchee', '', 1, 'Removed', '', '', '', 'OLD-CODE0001', '', '']]), on4('100 Main St Unit 5E', 'East Wenatchee', '100 Main St Unit 5E, East Wenatchee', [['100 Main St Unit 5 E Wenatchee', 'Wenatchee', 1, 'Removed', '', '', '', 'OLD-CODE0001', '', '']]), on4('100 Main St Unit 5E', 'East Wenatchee', '100 Main St Unit 5E, East Wenatchee', [['100 Main St Unit 5 E Wenatchee', 'East Wenatchee', 1, 'Removed', '', '', '', 'OLD-CODE0001', '', '']])], [[], [], [1]]);
      const eng = (home, addrs) => { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(home); }))); d.Listings[1][1] = 'Seattle'; });
        x.E.call('ripple_'); addrs.forEach(a0 => x.raw('Deals').push(['', [].concat(a0)[0], 'List', 'Pending', 600000, '', '', '', '', [].concat(a0)[1] || ''])); x.E.call('ripple_');
        return [x.tab('Listings')[1][3], told(x, /could be /), told(x, /isn’t counted/), told(x, / writes the unit another way, so a tie or tag won’t settle it\. If it’s/), told(x, / write the unit another way, so a tie or tag won’t settle them\. If they’re/), told(x, /Tie to this listing|write this listing’s tag/)]; };
      check('round 12 (engine): unit-spelling notes: one row gets the unit advice only (no Tie or tag advice), also when it carries 5A’s tag; two are named together; a row that is also short of a city keeps the Tie advice too; “Unit 5 A, Seattle” for Unit 5 is a maybe with the unit advice; “Unit 5A Tacoma” is not counted (told); none moves', [eng(L5, ['1200 Pine St Unit 5-A, Seattle']), eng(L5, [['1200 Pine St Unit 5-A, Seattle', Records.tag(['', '', '', '', '', '', '', F.CODE])]]), eng(L5, ['1200 Pine St Unit 5-A, Seattle', '1200 Pine St #5 A, Seattle']), eng(L5, ['1200 Pine St Unit 5-A, Seattle', '1200 Pine St Unit 5A']), eng('1200 Pine St Unit 5', ['1200 Pine St Unit 5 A, Seattle']), eng(L5, ['1200 Pine St Unit 5A Tacoma'])],
        [['Ready for review', 1, 0, 1, 0, 0], ['Ready for review', 1, 0, 1, 0, 0], ['Ready for review', 1, 0, 0, 1, 0], ['Ready for review', 1, 0, 1, 0, 1], ['Ready for review', 1, 0, 1, 0, 0], ['Ready for review', 0, 1, 0, 0, 0]]);
      const LZ = '1200 Pine St Unit 5A, Seattle, WA 98101';
      check('round 12 (engine): a home whose A still has its city, state and ZIP reads its own unit as 5A: a deal for Unit 7 is not counted (told), never a unit maybe; a deal on the other side of the street (N for S) with 5-A is not one either; one for 5A itself is never told it writes the unit another way', [eng(LZ, ['1200 Pine St Unit 7, Seattle']), eng('1200 Pine St S Unit 5A', ['1200 Pine St N Unit 5-A, Seattle']), eng(LZ, ['1200 Pine St Unit 5A, Seattle'])[3]], [['Ready for review', 0, 1, 0, 0, 0], ['Ready for review', 0, 1, 0, 0, 0], 0]);
      { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(L5); }))); d.Listings[1][1] = 'Seattle'; d.Listings[1][7] = ''; }); x.E.call('ripple_'); x.raw('Deals').push(['', '1200 Pine St Unit 5-A, Seattle', 'List', 'Pending', 600000, '', '', '', '', '']); x.E.call('ripple_'); check('round 12 (engine): a listing without its portal code keeps that advice before the unit sentence', [told(x, /Add its portal code in the Listings tab first.*writes the unit another way/), told(x, /writes the unit another way/)], [1, 1]); }
      { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(L5); }))); d.Listings[1][1] = 'Seattle'; }); x.E.call('ripple_'); x.raw('Deals').push(['', '1200 Pine St Unit 5-A, Seattle', 'List', 'Pending', 600000, '', '', '', '', '']); x.E.call('ripple_');
        check('round 12 (engine): a unit-only note never mentions an earlier home', [told(x, /could be 1200 Pine St Unit 5A, so I’m not moving/), told(x, /or a home listed here before/)], [1, 0]); }
      const BL = 'Bonney Lake (Tehaleh)', HB = '1200 Pine St Unit 5A Bonney Lake WA';
      check('round 12: a unit read past its own city however written: a bracketed City (Bonney Lake (Tehaleh)), a ZIP+4 or USA after it, or the home’s own A ending in its city and WA; another unit there stays apart, 5-A still holds', [on4('1200 Pine St Unit 5A', BL, '1200 Pine St Unit 5A, Bonney Lake', [['1200 Pine St Unit 7 Bonney Lake', BL, 1, 'Sold', '', '', '', 'OLD-CODE0001', '', '']]), on3(L5, O5, rm('1200 Pine St Unit 7 Seattle WA 98101-1234', 'Seattle', 'OLD-CODE0001')), on3(L5, O5, rm('1200 Pine St Unit 7 Seattle USA', 'Seattle', 'OLD-CODE0001')), on4(HB, BL, HB + ', Bonney Lake', []), on4(HB, BL, HB + ', Bonney Lake', [['1200 Pine St Unit 7', BL, 1, 'Removed', '', '', '', 'OLD-CODE0001', '', '']]), on4(HB, BL, HB + ', Bonney Lake', [['1200 Pine St Unit 5-A', BL, 1, 'Removed', '', '', '', 'OLD-CODE0001', '', '']])], [[1], [1], [1], [1], [1], []]);;
      { const mk = d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(L5); }))); d.Listings[1][1] = 'Seattle'; };
        const x = fresh(d => { mk(d); d.Listings[1][8] = '2026-11-01'; d.Listings.push([L5, 'Seattle', 500000, 'Removed', 'Earlier Owners', '', '', 'OLD-CODE0001', '2024-02-01', '']); }); x.E.call('ripple_'); x.raw('Deals').push(['', '1200 Pine St Unit 5-A, Seattle', 'List', 'Pending', 600000, '', '', '', '', '']); x.E.call('ripple_');
        check('round 12 (engine): a unit-only note for a home listed before still says it could be that earlier home', [told(x, /could be 1200 Pine St Unit 5A or a home listed here before.*writes the unit another way/), told(x, /Tie to this listing/)], [1, 0]);
        const y = fresh(d => { mk(d); d.Listings[1][7] = ''; }); y.E.call('ripple_'); y.raw('Deals').push(['', '1200 Pine St Unit 5-A, Seattle', 'List', 'Pending', 600000, '', '', '', '', '']); y.E.call('ripple_'); y.raw('Listings')[1][7] = F.CODE; y.E.call('ripple_'); y.E.call('ripple_');
        check('round 12 (engine): when a listing gets its portal code, the same unclear row is told again with the advice that now applies (once)', [told(y, /Add its portal code in the Listings tab first \(it’s made when you launch\)\. 1200 Pine St Unit 5-A, Seattle writes the unit another way/), told(y, /could be 1200 Pine St Unit 5A, so I’m not moving 1200 Pine St Unit 5A on my own\. 1200 Pine St Unit 5-A, Seattle writes the unit another way/)], [1, 1]); }
      { const mk = d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(L5); }))); d.Listings[1][1] = 'Seattle'; d.Listings[1][3] = 'Active'; };
        const x = fresh(d => { mk(d); d.Listings.push(['1200 Pine St Unit 5B Seattle', 'Seattle', 500000, 'Sold', 'Other Owners', '', '', 'OTHER-CODE01', '2025-01-01', '']); d.Offers.push(['', O5, 'Later Buyers (New)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']); });
        x.E.call('ripple_'); x.raw('Offers').forEach(r0 => { if (/New/.test(r0[2])) r0[9] = 'Accepted'; }); x.E.call('ripple_');
        check('round 12 (engine): a sold row for unit 5B with its city in A (“Unit 5B Seattle”) never holds live 5A: its accepted offer moves it to Pending, no could-be note', [x.tab('Listings')[1][3], told(x, /could be/)], ['Pending', 0]);
        const z = fresh(d => { mk(d); d.Listings[1][8] = '2026-11-01'; d.Listings.push([L5, 'Seattle', 500000, 'Removed', 'Earlier Owners', '', '', 'OLD-CODE0001', '2024-02-01', '']); });
        const rows = [OFFER_HEAD.concat(['', 'Listing']), ['2026-10-01 09:00', '1200 Pine St Unit 5-A, Seattle', 'Early Buyers', '', '', 1, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']];
        check('round 12: an untied offer that writes the unit another way, received before the current listing, is an earlier listing’s (as the engine reads it), never shown or counted', [Records.offersOn(rows, L5, z.tab('Listings')).odd, Records.offersOn(rows, L5, z.tab('Listings')).at], [[], []]);
        const un = L0 => { const L1 = L0.map(r0 => r0.slice()); L1[1][7] = ''; return L1; }, late = [OFFER_HEAD.concat(['', 'Listing']), ['2026-12-01 09:00', '1200 Pine St Unit 5-A, Seattle', 'Late Buyers', '', '', 1, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']];
        const E1 = r1 => Records.offersOn(late.concat(r1 || []), L5, un(z.tab('Listings'))).err, NC = ['2026-12-01 09:00', '1200 Pine St Unit 5A', 'No City', '', '', 1, '', '', '', 'Received', '', '', '', '', '', '', '', '', ''];
        check('round 12: for a listing without its portal code, an offer that writes the unit another way gets the portal code advice (no tie when every unclear offer is one of those, round 13), then the unit advice (as the engine says), with or without other unclear offers', [/^Add the portal code for 1200 Pine St Unit 5A in the Listings tab when you launch\. The offer from \S+ writes the unit another way, so a tie won’t settle it\. If it’s this listing’s, write the unit as 1200 Pine St Unit 5A does\.$/.test(E1()), /The Offers tab has City that I can’t tie to 1200 Pine St Unit 5A until it has its portal code \(it’s made when you launch\)\. Add the code in the Listings tab, then tie it\. The offer from \S+ writes the unit another way/.test(E1([NC])), /^Add the portal code for 1200 Pine St Unit 5A in the Listings tab when you launch\. The offer from \S+ writes the unit another way, so a tie won’t settle it\. If it’s this listing’s, write the unit as 1200 Pine St Unit 5A does and add the city after a comma\.$/.test(Records.offersOn([late[0], ['2026-12-01 09:00', '1200 Pine St Unit 5-A', 'Late Buyers', '', '', 1, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']], L5, un(z.tab('Listings'))).err)], [true, true, true]);
        const v = fresh(d => { mk(d); d.Listings.push(['1200 Pine St Unit 5', 'Seattle', 500000, 'Sold', 'Other Owners', '', '', 'OTHER-CODE01', '2025-01-01', '']); }); v.E.call('ripple_'); v.raw('Deals').push(['', '1200 Pine St Unit 5-A, Seattle', 'List', 'Pending', 600000, '', '', '', '', '']); v.E.call('ripple_');
        check('round 12 (engine): a unit-only note whose row could also be another unit (a sold Unit 5) keeps “or a home listed here before”', [told(v, /could be 1200 Pine St Unit 5A or a home listed here before.*writes the unit another way/), told(v, /could be 1200 Pine St Unit 5A, so/)], [1, 0]);
        const v2 = fresh(d => { mk(d); d.Listings.push(['1200 Pine St Unit 5', 'Seattle', 500000, 'Sold', 'Other Owners', '', '', 'OTHER-CODE01', '2025-01-01', '']); }); v2.E.call('ripple_'); v2.raw('Deals').push(['', '1200 Pine St Unit 5-A, Seattle', 'List', 'Pending', 600000, '', '', '', '', ''], ['', '1200 Pine St Unit 5-A, Seattle', 'List', 'Pending', 600000, '', '', '', '', Records.tag(['', '', '', '', '', '', '', F.CODE])]); v2.E.call('ripple_');
        const v3 = fresh(d => { mk(d); d.Listings.push(['1200 Pine St Unit 5', 'Seattle', 500000, 'Sold', 'Other Owners', '', '', 'OTHER-CODE01', '2025-01-01', '']); }); v3.E.call('ripple_'); v3.raw('Deals').push(['', '1200 Pine St Unit 5-A, Seattle', 'List', 'Pending', 600000, '', '', '', '', Records.tag(['', '', '', '', '', '', '', F.CODE])]); v3.E.call('ripple_');
        check('round 12 (engine): a lone row with 5A’s tag whose address could also be a sold Unit 5 keeps “or a home listed here before”', [told(v3, /could be 1200 Pine St Unit 5A or a home listed here before/), told(v3, /could be 1200 Pine St Unit 5A, so/)], [1, 0]);
        check('round 12 (engine): a tagged row with the same address never drops “or a home listed here before” from the untagged one’s note', [told(v2, /could be 1200 Pine St Unit 5A or a home listed here before/), told(v2, /could be 1200 Pine St Unit 5A, so/)], [1, 0]);
        const w = fresh(d => { mk(d); }); w.E.call('ripple_'); w.raw('Deals').push(['', '1200 Pine St Unit 5-A, Seattle', 'List', 'Pending', 600000, '', '', '', '', '']); w.E.call('ripple_');
        w.raw('Listings').push([L5, 'Seattle', 500000, 'Removed', 'Earlier Owners', '', '', 'OLD-CODE0001', '2024-02-01', '']); w.E.call('ripple_');
        check('round 12 (engine): the unit-only note is told again once the home turns out to have an earlier listing, now naming it', [told(w, /could be 1200 Pine St Unit 5A, so I’m not moving/), told(w, /could be 1200 Pine St Unit 5A or a home listed here before, so I’m not moving 1200 Pine St Unit 5A on my own\. 1200 Pine St Unit 5-A, Seattle writes/)], [1, 1]); }
      check('round 12 (engine): a deal for “Unit 5B Seattle, Seattle” (its city in the street too) is another unit, not counted and told, never a maybe for 5A', eng(L5, ['1200 Pine St Unit 5B Seattle, Seattle']), ['Ready for review', 0, 1, 0, 0, 0]);
      check('round 12 (engine): for a home whose A has its city, state and ZIP, a deal “Unit 5A Seattle, Seattle” is its own unit (never told it writes the unit another way)', eng(LZ, ['1200 Pine St Unit 5A Seattle, Seattle'])[3], 0);
      check('round 12 (engine): a unit written another way with no city gets the unit advice only, as the Office says (round 13: no Tie advice, a tie won’t settle it; add the city too)', eng(L5, ['1200 Pine St Unit 5-A']).slice(3), [1, 0, 0]);
      check('round 13: a unit written another way with no city is told to add the city after a comma too, by the Office and the engine alike', [Records.offersOn([OFFER_HEAD.concat(['', 'Listing']), ['', '1200 Pine St Unit 5-A', 'Some Buyers', '', '', 1, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', '']], L5, [F.data().Listings[0], [L5, 'Seattle', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']]).err, (() => { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(L5); }))); d.Listings[1][1] = 'Seattle'; }); x.E.call('ripple_'); x.raw('Deals').push(['', '1200 Pine St Unit 5-A', 'List', 'Pending', 600000, '', '', '', '', '']); x.E.call('ripple_'); return told(x, /If it’s this home’s, write the unit as 1200 Pine St Unit 5A does and add the city after a comma/); })()], ['The offer from Buyers writes the unit another way, so a tie won’t settle it. If it’s this listing’s, write the unit as 1200 Pine St Unit 5A does and add the city after a comma.', 1]);
      check('round 12 (engine): with no earlier row, an offer and deals that write the unit as 5-A change nothing clients see either', [run('', '1200 Pine St Unit 5-A, Seattle', false), run('', '1200 Pine St Unit 5 A, Seattle', true)], [[true, 'Active', false], [true, 'Active', false]]);
      check('round 12 (engine): beside a clearly different earlier unit (Unit 1), 5A’s offer accepted later still moves it to Pending (and alone, too); beside 5-A it waits', [run('1200 Pine St Unit 1', O5, 'offer').slice(0, 2), run('', O5, 'offer').slice(0, 2), run('1200 Pine St Unit 5-A', O5, 'offer').slice(0, 2)], [[false, 'Pending'], [false, 'Pending'], [true, 'Active']]); }
    { // round 13: a unit home in a city that starts with a direction binds only after a comma that ends the street, on every path: untagged, tagged and Tie
      const A = '100 Main St Unit 5', C = 'East Wenatchee', LR = [A, C, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', ''], TG = Records.tag(LR), OLDR = [A, C, 1, 'Removed', 'Earlier Owners', '', '', 'OLD-CODE0001', '2024-02-01', ''];
      const BAD = ['100 Main St #5-E Wenatchee', '100 Main St #5-E, Wenatchee'], GOOD = '100 Main St Unit 5, East Wenatchee';
      const rowsOf = (addr, tg) => [OFFER_HEAD.concat(['', 'Listing']), ['2026-12-02 09:00', addr, 'Some Buyers', '', '', 1, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', tg || '']];
      const L13 = extra => { const L = [F.data().Listings[0], LR.slice()].concat(extra || []); if (extra) L[1][8] = '2026-12-01'; return L; };
      const o13 = (addr, tg, extra) => Records.offersOn(rowsOf(addr, tg), A, L13(extra));
      check('round 13: “#5-E Wenatchee” and “#5-E, Wenatchee” carrying the listing’s own tag are never counted for Unit 5 in East Wenatchee (shown, no Tie); untagged they are held too', BAD.map(a => [o13(a, TG).at, o13(a, TG).odd, o13(a, TG).tie, o13(a, '').at, o13(a, '').tie]), BAD.map(() => [[], [1], [], [], []]));
      check('round 13: the same address written with a comma after the unit binds by its tag, and alone by its address', [o13(GOOD, TG).at, o13(GOOD, '').at], [[1], [1]]);
      check('round 13: at a home listed before (so an untied row needs a tie), Tie is offered for “Unit 5, East Wenatchee” and never for either “#5-E” spelling', [o13(GOOD, '', [OLDR]).tie].concat(BAD.map(a => o13(a, '', [OLDR]).tie)), [[1], [], []]);
      check('round 13: a tie on either “#5-E” spelling is refused (nothing written); on “Unit 5, East Wenatchee” it writes the tag', BAD.concat([GOOD]).map(a => { const r = rowsOf(a, ''); return Records.plan({ kind: 'bind', address: A, tag: TG, ref: Records.ref('Offers', r[1]) }, { Offers: r, Listings: L13([OLDR]) }, { who: 'Chris' }).ok; }), [false, false, true]);
      const RAN = /^The offer from Buyers doesn’t show whether the direction in it belongs to the street, the unit or the city, so a tie won’t settle it\. If it’s this listing’s, write the address as the Listings tab has it, with a comma before the city\.$/;
      check('round 13: the Office tells Chris to put a comma between the unit and the city (as the engine does), never to tie it or to match the Listings tab, tagged or not', BAD.map(a => [RAN.test(o13(a, TG).err || ''), RAN.test(o13(a, '', [OLDR]).err || '')]), BAD.map(() => [true, true]));
      check('round 13: before its portal code, the Office gives the portal code advice, then the same comma advice (no tie: a tie won’t settle it)', /^Add the portal code for 100 Main St Unit 5 in the Listings tab when you launch\. The offer from Buyers doesn’t show whether the direction in it belongs to the street, the unit or the city, so a tie won’t settle it\. If it’s this listing’s, write the address as the Listings tab has it, with a comma before the city\.$/.test(Records.offersOn(rowsOf(BAD[0], ''), A, [F.data().Listings[0], LR.slice(0, 7).concat(['', '', ''])]).err || ''), true);
      check('round 13: for a coded listing, an offer that writes the unit another way (5-A for 5A) gets the unit advice in the Office too (as the engine says), never “make it match”', Records.offersOn(rowsOf('1200 Pine St Unit 5-A, Seattle', ''), '1200 Pine St Unit 5A', [F.data().Listings[0], ['1200 Pine St Unit 5A', 'Seattle', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']]).err, 'The offer from Buyers writes the unit another way, so a tie won’t settle it. If it’s this listing’s, write the unit as 1200 Pine St Unit 5A does.');
      const own13x = (a, b, addr) => { const L = [a, b, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']; return Records.offersOn(rowsOf(addr, Records.tag(L)), a, [F.data().Listings[0], L]).at; };
      const own13 = (a, addr, tg) => { const L = [a, C, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']; return Records.offersOn(rowsOf(addr, tg ? Records.tag(L) : ''), a, [F.data().Listings[0], L]).at; };
      check('round 13: with no comma after the unit, a direction (written out or not) could be the unit’s: “Unit 5 East Wenatchee”, “Unit 5 E Wenatchee”, “Unit 5 East, Wenatchee”, “#5-East Wenatchee” and “Unit 5 East” (no city) are held for Unit 5, tagged or not', ['100 Main St Unit 5 East Wenatchee', '100 Main St Unit 5 E Wenatchee', '100 Main St Unit 5 East, Wenatchee', '100 Main St #5-East Wenatchee', '100 Main St Unit 5 East'].map(a => [own13(A, a, true), own13(A, a, false)]), [0, 1, 2, 3, 4].map(() => [[], []]));
      const W3 = (addr, tg) => { const L1 = [A, C, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', ''], L2 = ['100 Main St Unit 5E', 'Wenatchee', 1, 'Active', 'Other Owners', '', '', 'OTHER-CODE01', '', ''], r = rowsOf(addr, tg ? Records.tag(L1) : ''), L = [F.data().Listings[0], L1, L2];
        return [Records.offersOn(r, A, L).at, Records.offersOn(r, L2[0], L).odd]; };
      check('round 13: beside a listed 5E in Wenatchee, “Unit 5 East, Wenatchee” and “#5-East Wenatchee” never count for Unit 5 (tagged or not; untagged they stay shown on 5E, tagged they are shown on Unit 5 as before); “Unit 5, East Wenatchee” counts for Unit 5', [W3('100 Main St Unit 5 East, Wenatchee', false), W3('100 Main St Unit 5 East, Wenatchee', true), W3('100 Main St #5-East Wenatchee', false), W3('100 Main St #5-East Wenatchee', true), W3(GOOD, true)[0]], [[[], [1]], [[], []], [[], [1]], [[], []], [1]]);
      check('round 14: a listing whose own A runs into a city that starts with a direction (“Unit 5 E Wenatchee” or “Unit 5 East Wenatchee”, B East Wenatchee) disagrees with itself: nothing binds it, an offer written as its A or not, tagged or not, and no Tie', ['100 Main St Unit 5 E Wenatchee', '100 Main St Unit 5 East Wenatchee'].map(a => [own13(a, a, true), own13(a, a, false), own13(a, a + ', East Wenatchee', true), own13(a, a + ', East Wenatchee', false), own13(a, a + ', Wenatchee', true), own13(a, a + ', Seattle', true), Records.offersOn(rowsOf(a + ', Wenatchee', ''), a, [F.data().Listings[0], [a, C, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '2026-12-01', ''], OLDR]).tie]), [0, 1].map(() => [[], [], [], [], [], [], []]));
      check('round 13: a home with no unit in a city that starts with a direction never takes a record whose comma ends a longer street (“100 Main St E, Wenatchee” is Main St E), tagged or not; “100 Main St, East Wenatchee” and “100 Main St East Wenatchee” still bind', ['100 Main St E, Wenatchee', '100 Main St, East Wenatchee', '100 Main St East Wenatchee'].map(a => [own13('100 Main St', a, true), own13('100 Main St', a, false)]), [[[], []], [[1], [1]], [[1], [1]]]);
      check('round 13: a recorded tie (the row already has the tag) never settles “#5-E, Wenatchee” at a home listed before either', o13(BAD[1], TG, [OLDR]).at, []);
      const NB = ['123 Main St Unit 2', 'North Bend'], nb = (addr, tg) => Records.offersOn(rowsOf(addr, tg), NB[0], [F.data().Listings[0], [NB[0], NB[1], 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']]);
      const NT = Records.tag([NB[0], NB[1], 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']);
      check('round 13: North Bend too: “Unit 2 N Bend” with the tag is held; “Unit 2, North Bend” with it binds; a home without a unit binds by its tag as before', [nb('123 Main St Unit 2 N Bend', NT).at, nb('123 Main St Unit 2, North Bend', NT).at, Records.offersOn(rowsOf('123 Main St N Bend', Records.tag(['123 Main St', 'North Bend', 1, 'Active', '', '', '', 'NB-CODE0001', '', ''])), '123 Main St', [F.data().Listings[0], ['123 Main St', 'North Bend', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']]).at], [[], [1], [1]]);
      check('round 14: a listing whose A has its unit after a comma and then runs into its city (“100 Main St, Unit 5 E Wenatchee”) disagrees with itself: offers written as its A never bind, tagged or not', [own13('100 Main St, Unit 5 E Wenatchee', '100 Main St, Unit 5 E Wenatchee', true), own13('100 Main St, Unit 5 E Wenatchee', '100 Main St, Unit 5 E Wenatchee', false)], [[], []]);
      const W2 = (addr, tg) => { const L1 = ['100 Main St Unit 5 E Wenatchee', C, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', ''], L2 = ['100 Main St Unit 5E', 'Wenatchee', 1, 'Active', 'Other Owners', '', '', 'OTHER-CODE01', '', ''];
        return Records.offersOn(rowsOf(addr, tg ? Records.tag(L1) : ''), L1[0], [F.data().Listings[0], L1, L2]).at; };
      check('round 13: only the address written exactly as the Listings A reads as it: “#5-E Wenatchee” or “Unit 5-E Wenatchee” never binds “100 Main St Unit 5 E Wenatchee” in East Wenatchee (beside 5E in Wenatchee), untagged or with its tag; even its own A is held while 5E could be it, by its tag or alone', [W2('100 Main St #5-E Wenatchee', false), W2('100 Main St #5-E Wenatchee', true), W2('100 Main St Unit 5-E Wenatchee', true), W2('100 Main St Unit 5 E Wenatchee', true), W2('100 Main St Unit 5 E Wenatchee', false)], [[], [], [], [], []]);
      { const L5 = '1200 Pine St Unit 5A', x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(L5); }))); d.Listings[1][1] = 'Seattle'; }); x.E.call('ripple_'); x.raw('Deals').push(['', '1200 Pine St, Unit 5-A', 'List', 'Pending', 600000, '', '', '', '', '']); x.E.call('ripple_');
        check('round 13: “1200 Pine St, Unit 5-A” (a comma but no city) is told to add the city too, by the Office and the engine alike', [/write the unit as 1200 Pine St Unit 5A does and add the city after a comma\.$/.test(Records.offersOn(rowsOf('1200 Pine St, Unit 5-A', ''), L5, [F.data().Listings[0], [L5, 'Seattle', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']]).err || ''), told(x, /write the unit as 1200 Pine St Unit 5A does and add the city after a comma/)], [true, 1]); }
      { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(A); }))); d.Listings[1][1] = C; d.Listings[1][3] = 'Active'; d.Offers = d.Offers.slice(0, 1); d.Deals = (d.Deals || []).slice(0, 1); });
        x.E.props.ripple = JSON.stringify({ '100 main st': { a: '100 Main St Unit 5 East Wenatchee', status: 'Active', price: 650000, page: '100', oh: [], pending: false, closed: false } }); x.E.call('ripple_'); x.E.call('ripple_');
        check('round 13 (engine): memory kept before identities under “100 Main St Unit 5 East Wenatchee” is still Unit 5’s own past when no other home could be it (never a false fresh start)', told(x, /isn’t the one I tracked last time/), 0); }
      { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(A); }))); d.Listings[1][1] = C; d.Listings[1][3] = 'Active'; d.Listings.push(['100 Main St Unit 5E', 'Wenatchee', 500000, 'Sold', 'Other Owners', '', '', 'OTHER-CODE01', '2025-01-01', '']); d.Offers = d.Offers.slice(0, 1); d.Deals = (d.Deals || []).slice(0, 1); });
        x.E.props.ripple = JSON.stringify({ '100 main st': { a: '100 Main St #5-E Wenatchee', status: 'Pending', price: 650000, page: '100', oh: [], accepted: 1, pending: true, closed: false } }); x.E.call('ripple_'); x.E.call('ripple_');
        check('round 13 (engine): memory kept before identities under “#5-E Wenatchee”, which a sold 5E in Wenatchee could be, is never taken as Unit 5’s own past (a fresh start, told once)', [x.tab('Listings')[1][3], told(x, /isn’t the one I tracked last time/)], ['Active', 1]); }
      check('round 13: the city written again before the comma (“Unit 5 East Wenatchee, East Wenatchee”) is held too (“#5-E Wenatchee, East Wenatchee” could be 5E there), by its tag or not; so is another city after the comma (“Unit 5 E Wenatchee, Wenatchee”) and a lone direction between commas (“Unit 5, E, Wenatchee”)', [own13(A, '100 Main St Unit 5 East Wenatchee, East Wenatchee', true), own13(A, '100 Main St Unit 5 East Wenatchee, East Wenatchee', false), own13(A, '100 Main St #5-E Wenatchee, East Wenatchee', true), own13(A, '100 Main St Unit 5 E Wenatchee, Wenatchee', true), own13(A, '100 Main St Unit 5, E, Wenatchee', false), own13(A, '100 Main St Unit 5, E, Wenatchee', true)], [[], [], [], [], [], []]);
      check('round 14: a listing whose A is “100 Main St Unit 5 E, Wenatchee” and B “East Wenatchee, WA” (A’s city Wenatchee, B’s East Wenatchee) never binds its own row as the engine reads it (A, then B), or A with “, WA” after it, even by its tag', [own13x('100 Main St Unit 5 E, Wenatchee', 'East Wenatchee, WA', '100 Main St Unit 5 E, Wenatchee, East Wenatchee, WA'), own13x('100 Main St Unit 5 E, Wenatchee', 'East Wenatchee, WA', '100 Main St Unit 5 E, Wenatchee, WA')], [[], []]);
      check('round 14: a home with no unit whose A runs into a city that starts with a direction (“100 Main St East Wenatchee”: 100 Main St E?) disagrees with itself: none of its spellings bind, tagged or not', ['100 Main St East Wenatchee, East Wenatchee', '100 Main St East Wenatchee, WA 98802'].map(a => [own13('100 Main St East Wenatchee', a, true), own13('100 Main St East Wenatchee', a, false)]), [[[], []], [[], []]]);
      const nou = (a0, addr) => { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(a0); }))); d.Listings[1][1] = C; d.Listings[1][3] = 'Active'; d.Listings[1][8] = '';
          d.Offers.push(['', addr || a0, 'Later Buyers (New)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', Records.tag(d.Listings[1])]); });
        x.E.call('ripple_'); x.raw('Offers').forEach(r0 => { if (/New/.test(r0[2])) r0[9] = 'Accepted'; }); x.E.call('ripple_');
        return [x.tab('Listings')[1][3], told(x, /could be/), told(x, /doesn’t show whether the direction in it belongs to the street, the unit or the city, so a tie or tag won’t settle it\. If it’s this home’s, write the address as the Listings tab has it, with a comma before the city/), told(x, /Tie to this listing|write this listing’s tag/), told(x, /, and (they don’t agree|I can’t tell where its street ends and its city begins|I can’t be sure which city it’s in)\. Until it’s fixed, I’m not moving its status, seller portal, timeline or posts on my own, and no offer, deal or seller row counts for it\. Fix the address or city on the Listings tab/)]; };
      check('round 13 (engine): a no-unit listing whose A runs into its city (“100 Main St East Wenatchee”) never moves on its tagged offer (round 14: its row disagrees with itself; Chris is told once to fix the address or city); a tagged offer at “100 Main St E, Wenatchee” for “100 Main St” never moves it, and Chris is told the direction could be the street’s or the city’s, so a tag won’t settle it (no Tie advice)', [nou('100 Main St East Wenatchee'), nou('100 Main St', '100 Main St E, Wenatchee')], [['Active', 0, 0, 0, 1], ['Active', 1, 1, 0, 0]]);
      check('round 14 (engine): a listing whose own A is “100 Main St E, Wenatchee” (B East Wenatchee) disagrees with itself: its tagged offer written as its A never moves it, and Chris is told once to fix the address or city', nou('100 Main St E, Wenatchee'), ['Active', 0, 0, 0, 1]);
      check('round 14 (engine): a unit listing whose own A puts the direction before the comma (“Unit 5 E, Wenatchee” or “#5-E, Wenatchee”, B East Wenatchee) disagrees with itself: never moved by its own tagged offer, and Chris is told once to fix the address or city', [nou('100 Main St Unit 5 E, Wenatchee'), nou('100 Main St #5-E, Wenatchee')], [['Active', 0, 0, 0, 1], ['Active', 0, 0, 0, 1]]);
      check('round 14: that listing (“Unit 5 E, Wenatchee” in East Wenatchee) binds nothing, its A written without the comma or as written, by its tag too', [own13('100 Main St Unit 5 E, Wenatchee', '100 Main St Unit 5 E Wenatchee', true), own13('100 Main St Unit 5 E, Wenatchee', '100 Main St Unit 5 E, Wenatchee', true)], [[], []]);
      const un13 = (a0, addr, tg) => { const L = [a0, C, 1, 'Active', 'New Owners', '', '', '', '', '']; return Records.offersOn(rowsOf(addr, tg ? Records.tag(L) : ''), a0, [F.data().Listings[0], L]).err; };
      check('round 13: before its portal code, the Office names for a tie only the offers a tie will settle: “100 Main St E, Wenatchee” for “100 Main St” (tagged or not) gets the direction advice (no blank name)', [un13('100 Main St', '100 Main St E, Wenatchee', true), un13('100 Main St', '100 Main St E, Wenatchee', false), un13('100 Main St', '100 Main St', false)],
        ['Add the portal code for 100 Main St in the Listings tab when you launch. The offer from Buyers doesn’t show whether the direction in it belongs to the street, the unit or the city, so a tie won’t settle it. If it’s this listing’s, write the address as the Listings tab has it, with a comma before the city.',
         'Add the portal code for 100 Main St in the Listings tab when you launch. The offer from Buyers doesn’t show whether the direction in it belongs to the street, the unit or the city, so a tie won’t settle it. If it’s this listing’s, write the address as the Listings tab has it, with a comma before the city.',
         'The Offers tab has Buyers that I can’t tie to 100 Main St until it has its portal code (it’s made when you launch). Add the code in the Listings tab, then tie it.']);
      check('round 13: a unit after a comma written “# 5” (a space after #) is read as the unit: “100 Main St, # 5, East Wenatchee” binds Unit 5 by its tag and alone', [own13(A, '100 Main St, # 5, East Wenatchee', true), own13(A, '100 Main St, # 5, East Wenatchee', false)], [[1], [1]]);
      { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(A); }))); d.Listings[1][1] = C; d.Listings[1][7] = ''; }); x.E.call('ripple_');
        x.raw('Deals').push(['', '100 Main St Unit 5 East Wenatchee', 'List', 'Pending', 600000, '', '', '', '', ''], ['', '100 Main St Unit 5', 'List', 'Pending', 600000, '', '', '', '', '']); x.E.call('ripple_');
        check('round 13 (engine): before its portal code, a mix gives the portal code advice, the comma advice, then ties for its other offers only (or the direction, unit or city for a deal or seller row)', told(x, /Add its portal code in the Listings tab first \(it’s made when you launch\)\. 100 Main St Unit 5 East Wenatchee doesn’t show whether the direction in it belongs to the street, the unit or the city.*\. Then tie its other offers in the Office, or add the direction, unit or city to another deal or seller row/), 1); }
      { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(A); }))); d.Listings[1][1] = C; }); x.E.call('ripple_');
        x.raw('Deals').push(['', '100 Main St Unit 5 East Wenatchee', 'List', 'Pending', 600000, '', '', '', '', ''], ['', '100 Main St Unit 5', 'List', 'Pending', 600000, '', '', '', '', '']); x.E.call('ripple_');
        check('round 13 (engine): a mix of a row that runs the unit into the city and one short of its city: the comma advice for the first, then the Tie or tag advice for the other row only', told(x, /100 Main St Unit 5 East Wenatchee doesn’t show whether the direction in it belongs to the street, the unit or the city, so a tie or tag won’t settle it\. If it’s this home’s, write the address as the Listings tab has it, with a comma before the city\. For the other row, tap “Tie to this listing” on an offer in the Office/), 1); }
      const FA = '100 Main St Unit 5, East Wenatchee, WA 98802', fa = Records.offersOn(rowsOf(FA + ', East Wenatchee', Records.tag([FA, C, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', ''])), FA, [F.data().Listings[0], [FA, C, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']]);
      check('round 13: a listing whose A is the full address (“100 Main St Unit 5, East Wenatchee, WA 98802”) binds its own row as the engine reads it (A, then its city), by its tag', fa.at, [1]);
      { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(FA); }))); d.Listings[1][1] = C; d.Listings[1][3] = 'Active'; d.Listings[1][8] = '';
          d.Offers.push(['', FA, 'Later Buyers (New)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', Records.tag(d.Listings[1])]); });
        x.E.call('ripple_'); x.raw('Offers').forEach(r0 => { if (/New/.test(r0[2])) r0[9] = 'Accepted'; }); x.E.call('ripple_');
        check('round 13 (engine): that listing is never held by its own row: its tagged offer moves it to Pending, no note', [x.tab('Listings')[1][3], told(x, /could be|doesn’t show where/)], ['Pending', 0]); }
      { const OLDC = [A, C, 1, 'Sold', 'Earlier Owners', '', '', 'OLD-CODE0001', '2024-02-01', ''], x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(A); }))); d.Listings[1][1] = C; d.Listings[1][3] = 'Active'; d.Listings[1][8] = '2026-12-01'; d.Listings.push(OLDC); });
        x.E.call('ripple_'); x.raw('Deals').push(['', '100 Main St Unti 5, East Wenatchee', 'List', 'Pending', 600000, '', '', '', '', Records.tag(OLDC)]); x.E.call('ripple_');
        check('round 13 (engine): a row with an earlier listing’s tag is never told it carries this listing’s tag (the usual advice stays)', [told(x, /carries this listing’s tag/), told(x, /could be 100 Main St Unit 5/)], [0, 1]); }
      check('round 13: a direction on its own between commas, however written (“East”, “E.”, or with WA and a ZIP after it), is held for Unit 5 beside 5E in Wenatchee, by its tag or not', ['100 Main St Unit 5, East, Wenatchee', '100 Main St Unit 5, E., Wenatchee', '100 Main St Unit 5, E WA 98802'].map(a => [W3(a, false)[0], W3(a, true)[0]]), [0, 1, 2].map(() => [[], []]));
      check('round 13: a listing whose own A has a comma before a direction binds its own row as the engine reads it (A, then its city), by its tag: “4242 Practice Ln, E” in Bonney Lake; “1234 5th Ave, NE, Seattle” still binds 1234 5th Ave NE (round 14: “100 Main St Unit 5, E” in East Wenatchee, where the E could be the unit’s or the city’s, disagrees with itself and binds nothing)', [own13x('100 Main St Unit 5, E', C, '100 Main St Unit 5, E, East Wenatchee'), own13x('4242 Practice Ln, E', 'Bonney Lake', '4242 Practice Ln, E, Bonney Lake'), own13x('1234 5th Ave NE', 'Seattle', '1234 5th Ave, NE, Seattle')], [[], [1], [1]]);
      { const mk = deal => { const x = fresh(); x.E.call('ripple_'); const tg = Records.tag(x.raw('Listings')[1]); x.raw('Offers').push(['', '4242 Practice Ln E, Tacoma', 'Tag Buyers', '', '', 1, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', tg]); if (deal) x.raw('Deals').push(['', '4242 Practice Ln E, Tacoma', 'List', 'Pending', 1, '', '', '', '', '']); x.E.call('ripple_');
          return [told(x, /carries this listing’s tag, but its address isn’t this listing’s/), told(x, /Tie to this listing/)]; };
        { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join('100 Main St'); }))); d.Listings[1][1] = C; }); x.E.call('ripple_'); x.raw('Deals').push(['', '100 Main St E, Wenatchee', 'List', 'Pending', 1, '', '', '', '', 'L-zzzzzzzz']); x.E.call('ripple_');
        check('round 13 (engine): “100 Main St E, Wenatchee” with a tag no listing has is held for 100 Main St in East Wenatchee (could be it), never skipped', [told(x, /could be 100 Main St/), told(x, /isn’t counted/)], [1, 0]); }
      const pair = (L1, L2, addr, tagOf) => { const L = [F.data().Listings[0], L1, L2]; return Records.offersOn(rowsOf(addr, tagOf ? Records.tag(tagOf) : ''), tagOf ? tagOf[0] : L2[0], L).at; };
      const UA = ['100 Main St Unit 5 East Wenatchee', C, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', ''], U5A = ['100 Main St Unit 5-A', C, 1, 'Sold', 'Other Owners', '', '', 'OTHER-CODE01', '2025-01-01', ''];
      const UE = ['100 Main St Unit 5, E', C, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', ''], U5E = ['100 Main St Unit 5E', C, 1, 'Active', 'Other Owners', '', '', 'OTHER-CODE01', '', ''];
      check('round 13: a listing’s own row (A with its city, no comma) never binds by its tag beside a sold Unit 5-A (round 14: its row disagrees with itself); “Unit 5E, East Wenatchee” binds 5E alone beside “Unit 5, E”; “100 Main St, Unit 5 East Wenatchee” (a comma its Listings A doesn’t have) is held', [pair(UA, U5A, UA[0] + ', East Wenatchee', UA), pair(UE, U5E, '100 Main St Unit 5E, East Wenatchee', null), Records.offersOn(rowsOf('100 Main St, Unit 5 East Wenatchee', ''), UA[0], [F.data().Listings[0], UA]).at], [[], [1], []]);
      { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(A); }))); d.Listings[1][1] = C; d.Sellers.forEach(r0 => { if (r0[0] === F.CODE) r0[2] = '100 Main St Unit 5, Tacoma'; }); }); x.E.call('ripple_'); x.E.call('ripple_');
        check('round 13 (engine): a Sellers row with this listing’s portal code (no tag written) at another city is held but never told it carries this listing’s tag', [told(x, /could be 100 Main St Unit 5/), told(x, /carries this listing’s tag/)], [1, 0]); }
      check('round 13 (engine): a row with this listing’s tag at another city is told the tag won’t settle it (no Tie advice); an untagged deal there is another home’s, so the note stays the same', [mk(false), mk(true)], [[1, 0], [1, 0]]); }
      const facing = x => ['Listings', 'Sellers', 'Seller timeline', 'To do', 'Follower notices', 'Social', 'Marketing'].map(t0 => json(x.tab(t0) || [])).join();
      const run = (addr, flip) => { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(A); })));
          d.Listings[1][1] = C; d.Listings[1][3] = 'Active'; d.Listings[1][8] = ''; const tg = Records.tag(d.Listings[1]);
          d.Offers.push(['', addr, 'Later Buyers (New)', '', '', 600000, '', '', '', flip ? 'Received' : 'Accepted', '', '', '', '', '', '', '', '', tg]);
          if (flip !== 'offer') d.Deals.push(['', addr, 'List', flip ? 'Active' : 'Pending', 600000, '', '', '', '', tg], ['', addr, 'List', 'Closed', 600000, '', '', '', '', tg]); });
        const before = facing(x); x.E.call('ripple_');
        if (flip) { x.raw('Offers').forEach(r0 => { if (/New/.test(r0[2])) r0[9] = 'Accepted'; }); x.raw('Deals').forEach(r0 => { if (r0[3] === 'Active') r0[3] = 'Pending'; }); }
        x.E.call('ripple_'); x.E.call('ripple_');
        return [facing(x) === before, x.tab('Listings')[1][3], told(x, /Under contract/) > 0, told(x, /doesn’t show whether the direction in it belongs to the street, the unit or the city, so a tie or tag won’t settle it\. If it’s this home’s, write the address as the Listings tab has it, with a comma before the city/) > 0, told(x, /Tie to this listing|write this listing’s tag|writes the unit another way/)]; };
      check('round 13 (engine): with the listing’s own tag and blank dates, an accepted offer, Pending deal and Closed deal at “#5-E Wenatchee” or “#5-E, Wenatchee” change nothing clients see, and Chris is told to put a comma between the unit and the city (never to tie it or write its tag)', BAD.map(a => [run(a, false), run(a, true)]), BAD.map(() => [[true, 'Active', false, true, 0], [true, 'Active', false, true, 0]]));
      check('round 13 (engine): the same tagged offer at “Unit 5, East Wenatchee” accepted later moves the listing to Pending; at “Unit 5 East Wenatchee” (no comma) it waits', [run(GOOD, 'offer').slice(1, 2), run('100 Main St Unit 5 East Wenatchee', 'offer').slice(1, 2)], [['Pending'], ['Active']]);
      const self = a0 => { const x = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(a0); }))); d.Listings[1][1] = C; d.Listings[1][3] = 'Active'; d.Listings[1][8] = '';
          d.Offers.push(['', a0, 'Later Buyers (New)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', Records.tag(d.Listings[1])]); });
        x.E.call('ripple_'); x.raw('Offers').forEach(r0 => { if (/New/.test(r0[2])) r0[9] = 'Accepted'; }); x.E.call('ripple_'); return [x.tab('Listings')[1][3], told(x, /could be|runs the unit into the city|isn’t counted/)]; };
      check('round 14 (engine): a listing whose own A runs into its city (“Unit 5 E Wenatchee”) disagrees with itself: its tagged offer written as its A never moves it, and no row advice (only the one Listings item)', self('100 Main St Unit 5 E Wenatchee'), ['Active', 0]);
      const two = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(A); }))); d.Listings[1][1] = C; }); two.E.call('ripple_');
      two.raw('Deals').push(['', BAD[0], 'List', 'Pending', 600000, '', '', '', '', ''], ['', '1200 Pine St Unit 5-A, Seattle', 'List', 'Pending', 1, '', '', '', '', '']); two.E.call('ripple_');
      check('round 13 (engine): a no-comma row that runs the unit into the city gets only the comma advice (it has its city), never the Tie or tag advice', [told(two, /could be 100 Main St Unit 5, so I’m not moving 100 Main St Unit 5 on my own\. 100 Main St #5-E Wenatchee doesn’t show whether the direction in it belongs to the street, the unit or the city, so a tie or tag won’t settle it\. If it’s this home’s, write the address as the Listings tab has it, with a comma before the city/), told(two, /Tie to this listing/)], [1, 0]); }
    { // round 14: a Listings row whose own address and city disagree binds nothing, on any path (its address, a tag, Tie, memory), until Chris fixes it
      const C = 'East Wenatchee', LB = ['100 Main St #5-E, Wenatchee', C, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', ''], TB = Records.tag(LB), GOOD = '100 Main St Unit 5, East Wenatchee';
      const rowsOf = (addr, tg) => [OFFER_HEAD.concat(['', 'Listing']), ['2026-12-02 09:00', addr, 'Some Buyers', '', '', 1, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', tg || '']];
      const MSG = 'The Listings tab has 100 Main St #5-E, Wenatchee with the city East Wenatchee, and they don’t agree, so I can’t tie or count any offer for it. Fix the address or city on the Listings tab, then refresh.';
      const ob = (L, addr, tg) => Records.offersOn(rowsOf(addr, tg), L[0], [F.data().Listings[0], L]);
      check('round 14: the review’s row (A “100 Main St #5-E, Wenatchee”, B East Wenatchee) binds no offer: written as its A, as its A and B, or as Unit 5 with a comma, tagged or not; nothing to tie; the offer is shown (never counted) and the Office says to fix the address or city', [LB[0], LB[0] + ', East Wenatchee', GOOD, '100 Main St #5-E Wenatchee'].map(a => [ob(LB, a, TB).at, ob(LB, a, '').at, ob(LB, a, TB).tie, ob(LB, a, TB).cur || '', ob(LB, a, TB).err, ob(LB, a, TB).odd, ob(LB, a, '').odd]), [0, 1, 2, 3].map(() => [[], [], [], '', MSG, [1], [1]]));
      check('round 14: a Tie on that listing is refused with the same words (nothing written), and no row counts for it on the screens', [LB[0], GOOD].map(a => { const r = rowsOf(a, ''), pl = Records.plan({ kind: 'bind', address: LB[0], tag: TB, ref: Records.ref('Offers', r[1]) }, { Offers: r, Listings: [F.data().Listings[0], LB] }, { who: 'Chris' }); return [pl.ok, pl.reason || pl.message || '', Records.counts([F.data().Listings[0], LB], LB[0], a, TB, '')]; }), [[false, MSG, false], [false, MSG, false]]);
      check('round 14: the screens count no row for it untagged either (the public page and the Desk read the same rule)', [LB[0], GOOD, LB[0] + ', East Wenatchee'].map(a => Records.counts([F.data().Listings[0], LB], LB[0], a, '', '')), [false, false, false]);
      { const LR = ['100 Main St Unit 5', C, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '2026-12-01', ''], OLDB = ['100 Main St Unit 5 E, Wenatchee', C, 1, 'Removed', 'Earlier Owners', '', '', 'OLD-CODE0001', '2024-02-01', ''];
        check('round 14: only a row not Removed is checked: a Removed earlier row that disagrees with itself never stops the clean live listing binding its tagged offer', Records.offersOn(rowsOf(GOOD, Records.tag(LR)), LR[0], [F.data().Listings[0], LR, OLDB]).at, [1]); }
      const bad = [['100 Main St Unit 5 E, Wenatchee', C], ['100 Main St E, Wenatchee', C], ['100 Main St Unit 5, E', C], ['100 Main St Unit 5, E, Wenatchee', C], ['100 Main St Unit 5 East Wenatchee', C], ['100 Main St East Wenatchee', C], ['100 Main St Unit 5, Tacoma', C], ['4242 Practice Ln E, Tacoma', 'Bonney Lake (Tehaleh)'], ['100 Main St, 5-E Wenatchee', C], ['100 Main St, Unit 5 E Wenatchee', C], ['100 Main St, Seattle WA 98101', 'Tacoma'], ['100 Main St Unit 5, Wenatchee WA 98801', C], ['100 Main St, Wenatchee, East Wenatchee', C], ['100 Main St #5-E Wenatchee', 'East Wenatchee, Chelan County'], ['100 Main St, Tacoma', 'Seattle King County'], ['100 Main St, Kent', 'Tacoma Pierce County'], ['100 Main St, Tacoma King County', 'Seattle'], ['100 Main St, Tacoma, Seattle', 'Tacoma'], ['100 Main St, Bonney Lake, Tehaleh', 'Bonney Lake'], ['100 Main St Unit 5 E Wenatchee', 'East Wenatchee/Douglas County'], ['100 Main St, Seattle', 'Tacoma - Pierce County'], ['100 Main St, Tacoma', 'WA (Seattle)'], ['100 Main St', '(Pierce County)'], ['100 Main St, Seattle #5', 'Tacoma'], ['100 Main St, Seattle Unit 5', 'Tacoma'], ['100 Main St, Seattle 2nd Floor', 'Tacoma'], ['100 Main St, Tacoma', 'Tacoma – North End']];
      check('round 14: a city after A’s comma that isn’t B’s, a lone direction a unit or the city could take, or a city starting with a direction run into the street (also a city only in brackets in B, a unit after A’s city, and a neighborhood joined by a dash, which can’t be read as B’s part): each row binds nothing by its tag, and the Office names the row and asks to fix it', bad.map(([a, b]) => { const L = [a, b, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', ''], o = ob(L, a + ', ' + b, Records.tag(L)); return [o.at, /^The Listings tab has .+ with the city .+, and (they don’t agree|I can’t tell where its street ends and its city begins|I can’t be sure which city it’s in), so I can’t tie or count any offer for it\. Fix the address or city on the Listings tab, then refresh\.$/.test(o.err || '')]; }), bad.map(() => [[], true]));
      const good = [['100 Main St Unit 5', C, GOOD], ['100 Main St Unit 5, East Wenatchee', C, GOOD], ['100 Main St Unit 5, East Wenatchee, WA 98802', C, GOOD], ['100 Main St E', 'Wenatchee', '100 Main St E, Wenatchee'], ['100 Main St E, Wenatchee', 'Wenatchee', '100 Main St E, Wenatchee'], ['100 Main St Unit 5E', 'Wenatchee', '100 Main St Unit 5E, Wenatchee'], ['100 Main St #5-E', 'Wenatchee', '100 Main St #5-E, Wenatchee'], ['4242 Practice Ln, E', 'Bonney Lake', '4242 Practice Ln E, Bonney Lake'], ['4242 Practice Ln E, Bonney Lake (Tehaleh)', 'Bonney Lake (Tehaleh)', '4242 Practice Ln E, Bonney Lake'], ['123 Main St Bonney Lake', 'Bonney Lake', '123 Main St, Bonney Lake']];
      check('round 14: rows whose address and city agree still bind by their tag and alone (a whole address, a direction or unit that is plainly the street’s or the unit’s, a city in brackets, a city with no direction run into the street)', good.map(([a, b, addr]) => { const L = [a, b, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']; return [ob(L, addr, Records.tag(L)).at, ob(L, addr, '').at, ob(L, addr, Records.tag(L)).err || '']; }), good.map(() => [[1], [1], '']));
      const fine = [['100 Main St, Seattle #5', 'Seattle'], ['100 Main St, Tacoma', 'WA (Tacoma)'], ['4500 SW Alaska St, Seattle, WA 98116', 'Seattle - West Seattle'], ['100 Main St, Seattle', 'Seattle, West Seattle'], ['100 Main St, Tacoma', 'Tacoma/North Tacoma'], ['100 Main St, Wenatchee', 'East Wenatchee, Wenatchee'], ['123 Mobile Way, Space 12', 'Tacoma'], ['100 Main St, Lot 7, Tacoma', 'Tacoma'], ['100 Main St, Bldg 3', 'Tacoma'], ['100 Main St, 5B', 'Tacoma'], ['100 Main St, No. 5', 'Tacoma'], ['4242 Practice Ln E, Tehaleh', 'Bonney Lake (Tehaleh)'], ['100 Main St, Building A, Tacoma', 'Tacoma'], ['100 Main St, Unit 5, East Wenatchee, WA 98802', C], ['4242 Practice Ln E, Tehaleh, Bonney Lake', 'Bonney Lake (Tehaleh)'], ['4242 Practice Ln E, Bonney Lake, Tehaleh', 'Bonney Lake, Tehaleh'], ['100 Main St, Mt Vernon', 'Mount Vernon'], ['100 Main St, Seattle, Unit A', 'Seattle'], ['100 Main St, Rear', 'Seattle'], ['100 Main St, ADU', 'Seattle'], ['100 Main St, Seattle (Ballard)', 'Seattle'], ['100 Main Street, Saint John', 'St John'], ['4242 Practice Ln E, Tehaleh, Bonney Lake', 'Bonney Lake'], ['100 Main St, Seattle, NE', 'Seattle'], ['100 Main St, SeaTac', 'Sea-Tac'], ['100 Main St, Seattle, A', 'Seattle'], ['100 Main St, Seattle, 120B', 'Seattle'], ['100 Main St, Kent, WA 98032, United States', 'Kent'], ['100 Main St, Kent, Wash.', 'Kent'], ['123 Main St, Tacoma', 'Tacoma, WA State'], ['123 Main St, Tacoma, WA State', 'Tacoma'], ['123 Main St, Tacoma, Washington State', 'Tacoma'], ['123 Main St, Tacoma, U.S.A.', 'Tacoma'], ['123 Main St, Tacoma, WA, U.S.', 'Tacoma'], ['100 Main St, Pt Roberts', 'Point Roberts'], ['100 Main St, Lake Forest Park', 'Lake Forest Pk'], ['100 Main St, Bainbridge Island', 'Bainbridge Is'], ['100 Main St, Lk Stevens', 'Lake Stevens'], ['100 Main St, Tacoma, WA 98402 United States of America', 'Tacoma'], ['100 Main St, Tacoma, WA State USA', 'Tacoma'], ['100 Main St, Tacoma, Wash. USA', 'Tacoma'], ['100 Main St, Tacoma, WA 98402 United States', 'Tacoma'], ['100 Main St, Mill Creek', 'Mill Crk'], ['100 Main St, Federal Way', 'Fed Way'], ['100 Main St, Spokane Vly', 'Spokane Valley'], ['100 Main St, Puyallup', 'Puyallup - South Hill'], ['100 Main St, Bonney Lake', 'Bonney Lake, Tehaleh'], ['100 Main St, Port Orchard', 'Pt Orchard'], ['100 Main St, 120B', 'Tacoma'], ['100 Main St, WA State', 'Tacoma']], unsure = [['100 Main St, Tacoma, Pierce County', 'Tacoma'], ['100 Main St, Seattle, King County', 'Seattle'], ['100 Main St, Kent, King Co.', 'Kent'], ['123 Main St, Tacoma', 'Tacoma, Pierce County'], ['123 Main St, Gig Harbor', 'Gig Harbor, Pierce Co.'], ['123 Main St, Seattle', 'Seattle, King County, WA'], ['100 Main St, Tacoma', 'Tacoma - Pierce County'], ['100 Main St, Spanaway', 'Pierce County - Unincorporated'], ['100 Main St, Tacoma', 'City of Tacoma'], ['100 Main St, Tacoma', 'Pierce Cty'], ['100 Main St, Tacoma, Pierce Cty', 'Tacoma'], ['100 Main St, Seattle', 'Seattle King County'], ['100 Main St, Ocean Shores', 'Ocean Shores, Grays Harbor County'], ['100 Main St, Friday Harbor', 'Friday Harbor / San Juan Co.'], ['100 Main St, King Co.', 'Tacoma']];
      check('round 14: a lot, space, unit, building or other number after the comma, a part in brackets (in A or B), a neighborhood before the city or one of B’s parts after it, a direction after the city, or another way to write the city (Mt, Saint, SeaTac) is never read as a city that disagrees', fine.map(([a, b]) => { const L = [a, b, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']; const o = ob(L, a + ', ' + b, Records.tag(L)); return [o.at, o.err || '']; }), fine.map(() => [[1], '']));
      check('round 14: a county, “City of” or “Unincorporated” in either column can’t prove which city it is: the row binds nothing and the Office asks to fix it', unsure.map(([a, b]) => { const L = [a, b, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', ''], o = ob(L, a + ', ' + b, Records.tag(L)); return [o.at, /^The Listings tab has .+ with the city .+, and I can’t be sure which city it’s in, so I can’t tie or count any offer for it\. Fix the address or city on the Listings tab, then refresh\.$/.test(o.err || '')]; }), unsure.map(() => [[], true]));
      { const L1 = ['100 Main St Unit 10001', 'Tacoma', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', ''];
        check('round 14: a five-digit unit number is never read as a ZIP: Unit 10001 binds its own offer and never Unit 10002’s', [ob(L1, '100 Main St Unit 10001, Tacoma', '').at, ob(L1, '100 Main St Unit 10002, Tacoma', '').at], [[1], []]); }
      { const LS = ['100 Main St Unit 5', C, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '2026-12-01', ''], OLDS = ['100 Main St Unit 5 E, Wenatchee', C, 1, 'Sold', 'Earlier Owners', '', '', 'OLD-CODE0001', '2024-02-01', ''];
        check('round 14: an earlier Sold row that disagrees with itself never holds the clean listing on the market now: its tagged offer binds, as it does alone', [ob(LS, GOOD, Records.tag(LS)).at, Records.offersOn(rowsOf(GOOD, Records.tag(LS)), LS[0], [F.data().Listings[0], LS, OLDS]).at], [[1], [1]]);
        { const L0 = [F.data().Listings[0], ['100 Main St Unit 5', C, 1, 'Removed', 'Earlier Owners', '', '', 'OLD-CODE0001', '2024-02-01', ''], LB.slice(0, 8).concat(['2026-12-01', ''])], r = [OFFER_HEAD.concat(['', 'Listing']), ['2024-03-01 09:00', GOOD, 'Old Buyers', '', '', 1, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', ''], ['2026-12-02 09:00', GOOD, 'New Buyers', '', '', 1, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', '']];
          check('round 14: beside the fix message, an untied offer from before the listing’s Listed date (an earlier listing’s) is never shown as this one’s', Records.offersOn(r, LB[0], L0).odd, [2]);
          const L1 = [F.data().Listings[0], ['100 Main St Unit 5', C, 1, 'Sold', 'Earlier Owners', '', '', 'OLD-CODE0001', '2024-02-01', ''], LB.slice(0, 8).concat(['2026-12-01', ''])], r1 = [r[0], r[1].slice(0, 18).concat([Records.tag(L1[1])]), r[2]];
          check('round 14: nor is an offer tied to an earlier listing of the home', Records.offersOn(r1, LB[0], L1).odd, [2]);
          const L2 = [F.data().Listings[0], ['100 Main St', 'Tacoma', 1, 'Sold', 'Earlier Owners', '', '', 'OLD-CODE0001', '2024-02-01', ''], ['100 Main St, Seattle', 'Tacoma', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '2026-12-01', '']];
          check('round 14: the Desk’s street alone never names a row that disagrees when another clean listing on the market has that street too', /don’t agree/.test(Records.offersOn(rowsOf('100 Main St, Unit 6, East Wenatchee', ''), '100 Main St', [F.data().Listings[0], ['100 Main St Unit 5 E Wenatchee', C, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', ''], ['100 Main St, Unit 6', C, 1, 'Active', 'Other Owners', '', '', 'TWO-CODE0001', '', '']]).err || ''), false);
          { const L3 = [F.data().Listings[0], ['100 Main St', 'Tacoma', 1, 'Sold', 'Earlier Owners', '', '', 'OLD-CODE0001', '2024-02-01', ''], ['100 Main St Unit 5, Seattle', 'Tacoma', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '2026-12-01', '']], r3 = [OFFER_HEAD.concat(['', 'Listing']), ['2024-03-01 09:00', '100 Main St, Tacoma', 'Old Buyers', '', '', 1, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', Records.tag(L3[1])]];
            check('round 14: the Desk’s street alone never swaps a listing for another home whose row disagrees (another unit on that street)', [Records.offersOn(r3, '100 Main St', L3).at, /don’t agree/.test(Records.offersOn(r3, '100 Main St', L3).err || '')], [[1], false]); }
          { const L5 = [F.data().Listings[0], ['100 Main St, Seattle', 'Tacoma', 1, 'Sold', 'Earlier Owners', '', '', 'OLD-CODE0001', '2020-01-01', ''], ['100 Main St', 'Tacoma', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '2026-10-01', '']];
            check('round 14: an earlier Sold row that disagrees never blocks the clean listing on the market with the same street (Office and Desk alike)', Records.offersOn(rowsOf('100 Main St, Tacoma', Records.tag(L5[2])), '100 Main St', L5).at, [1]); }
          { const L6 = [F.data().Listings[0], ['100 Main St, Seattle', 'Tacoma', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', ''], ['100 Main St, Kent', 'Auburn', 1, 'Active', 'Kent Owners', '', '', 'KENT-CODE001', '', '']];
            check('round 14: two rows that disagree on the same street: the Desk’s street alone counts nothing and names a row to fix', [Records.offersOn(rowsOf('100 Main St, Tacoma', Records.tag(L6[1])), '100 Main St', L6).at, /don’t agree, so I can’t tell which listing 100 Main St is/.test(Records.offersOn(rowsOf('100 Main St, Tacoma', Records.tag(L6[1])), '100 Main St', L6).err || '')], [[], true]); }
          check('round 14: a direction that could be the street’s or the city’s is told as such (where the street ends can’t be told), a wrong city as a disagreement', [ob(['100 Main St East Wenatchee', C, 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', ''], '100 Main St East Wenatchee', '').err, ob(['100 Main St, Seattle', 'Tacoma', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', ''], '100 Main St, Seattle', '').err],
            ['The Listings tab has 100 Main St East Wenatchee with the city East Wenatchee, and I can’t tell where its street ends and its city begins, so I can’t tie or count any offer for it. Fix the address or city on the Listings tab, then refresh.', 'The Listings tab has 100 Main St, Seattle with the city Tacoma, and they don’t agree, so I can’t tie or count any offer for it. Fix the address or city on the Listings tab, then refresh.']);
          { const L9 = [F.data().Listings[0], ['100 Main St, Tacoma', 'Tacoma', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', ''], ['100 Main St, Seattle', 'Tacoma', 1, 'Active', 'Other Owners', '', '', 'TWO-CODE0001', '', '']], r9 = rowsOf('100 Main St, Tacoma', Records.tag(L9[1]));
            check('round 14: the Office (whole A) and the Desk (street alone) agree when a row that disagrees shares the street: both count nothing and name the row', ['100 Main St, Tacoma', '100 Main St'].map(a => [Records.offersOn(r9, a, L9).at, /100 Main St, Seattle with the city Tacoma, and they don’t agree/.test(Records.offersOn(r9, a, L9).err || ''), Records.counts(L9, a, '100 Main St, Tacoma', Records.tag(L9[1]), '')]), [[[], true, false], [[], true, false]]); }
          { const L8 = [F.data().Listings[0], ['100 Main St, Tacoma', 'Tacoma', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', ''], ['100 Main St, Unit 5, Seattle', 'Tacoma', 1, 'Active', 'Unit Owners', '', '', 'UNIT5-CODE01', '', '']];
            check('round 14: a row that disagrees for another unit on the street never holds the clean listing on the Desk’s street alone (the Office and Desk agree)', [Records.offersOn(rowsOf('100 Main St, Tacoma', Records.tag(L8[1])), '100 Main St', L8).at, Records.offersOn(rowsOf('100 Main St, Tacoma', Records.tag(L8[1])), '100 Main St, Tacoma', L8).at], [[1], [1]]); }
          { const L7 = [F.data().Listings[0], ['100 Main St, Seattle', 'Puyallup', 1, 'Sold', 'Earlier Owners', '', '', 'OLD-CODE0001', '2020-01-01', ''], ['100 Main St', 'Tacoma', 1, 'Sold', 'New Owners', '', '', 'NB-CODE0001', '2026-10-01', '']];
            check('round 14: with both off the market, an older row that disagrees never takes the clean sold listing’s place on the Desk', Records.offersOn(rowsOf('100 Main St, Tacoma', Records.tag(L7[2])), '100 Main St', L7).at, [1]); }
          { const L4 = [F.data().Listings[0], ['100 Main St', 'Kent', 1, 'Active', 'Kent Owners', '', '', 'KENT-CODE001', '', ''], ['100 Main St, Seattle', 'Tacoma', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']], r4 = rowsOf('100 Main St, Kent', Records.tag(L4[1])), o4 = Records.offersOn(r4, '100 Main St', L4);
            check('round 14: when the Desk’s street is both a clean listing’s and a disagreeing row’s, nothing is counted or tied for either (the status the screens draw too), and the fix message names the row', [Records.counts(L4, '100 Main St', '100 Main St, Kent', Records.tag(L4[1]), ''), o4.at, o4.cur || '', /^The Listings tab has 100 Main St, Seattle with the city Tacoma, and they don’t agree, so I can’t tell which listing 100 Main St is\. Fix the address or city on the Listings tab, then refresh\.$/.test(o4.err || '')], [false, [], '', true]); }
          check('round 14: the Desk’s street alone gives the fix message (never a tie to the sold home on that street) when the row on the market disagrees', [/don’t agree/.test(Records.offersOn(rowsOf('100 Main St, Seattle', ''), '100 Main St', L2).err || ''), Records.offersOn(rowsOf('100 Main St, Seattle', ''), '100 Main St', L2).cur || ''], [true, '']); }
        const LT = ['100 Main St Unit 5', C, 1, 'Active', 'Other Owners', '', '', 'TWO-CODE0001', '2026-11-01', ''];
        check('round 14: with two rows on the market, the older one disagreeing, the Office asks to mark the old one first', /are on the market/.test(Records.offersOn(rowsOf(GOOD, ''), LS[0], [F.data().Listings[0], LS, LB.slice(0, 7).concat(['OLD-CODE0002', '2024-01-01', ''])]).err || ''), true);
        check('round 14: with two clean rows on the market, an earlier Sold row that disagrees never takes over the advice (mark the old one Sold)', /are on the market/.test(Records.offersOn(rowsOf(GOOD, ''), LS[0], [F.data().Listings[0], LS, LT, OLDS]).err || ''), true); }
      check('round 14: the Desk’s street alone (before the first comma) still finds a row that disagrees and gives the same fix message, its offers shown', [Records.offersOn(rowsOf(LB[0], TB), '100 Main St #5-E', [F.data().Listings[0], LB]).err, Records.offersOn(rowsOf(LB[0], TB), '100 Main St #5-E', [F.data().Listings[0], LB]).odd, /^The Listings tab has 100 Main St, Seattle with the city Tacoma, and they don’t agree/.test(Records.offersOn(rowsOf('100 Main St, Seattle', ''), '100 Main St', [F.data().Listings[0], ['100 Main St, Seattle', 'Tacoma', 1, 'Active', 'New Owners', '', '', 'NB-CODE0001', '', '']]).err || '')], [MSG, [1], true]);
      const facing = x => ['Listings', 'Sellers', 'Seller timeline', 'To do', 'Follower notices', 'Social', 'Marketing'].map(t0 => json(x.tab(t0) || [])).join();
      const FIX = /^The Listings tab has (.+) with the city East Wenatchee, and (they don’t agree|I can’t tell where its street ends and its city begins|I can’t be sure which city it’s in)\. Until it’s fixed, I’m not moving its status, seller portal, timeline or posts on my own, and no offer, deal or seller row counts for it\. Fix the address or city on the Listings tab$/;
      const mk = (a0, mem) => fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(a0); }))); d.Listings[1][1] = C; d.Listings[1][3] = 'Active'; d.Listings[1][8] = ''; });
      const run = (a0, addr, flip) => { const x = mk(a0), tg = Records.tag(x.raw('Listings')[1]);
        x.raw('Offers').push(['', addr, 'Later Buyers (New)', '', '', 600000, '', '', '', flip ? 'Received' : 'Accepted', '', '', '', '', '', '', '', '', tg]);
        x.raw('Deals').push(['', addr, 'List', flip ? 'Active' : 'Pending', 600000, '', '', '', '', tg], ['', addr, 'List', 'Closed', 600000, '', '', '', '', tg]);
        const before = facing(x); x.E.call('ripple_');
        if (flip) { x.raw('Offers').forEach(r0 => { if (/New/.test(r0[2])) r0[9] = 'Accepted'; }); x.raw('Deals').forEach(r0 => { if (r0[3] === 'Active') r0[3] = 'Pending'; }); }
        x.E.call('ripple_'); x.E.call('ripple_');
        const items = (x.tab('What happened') || []).slice(1).filter(r0 => FIX.test(r0[2]));
        return [facing(x) === before, x.tab('Listings')[1][3], items.length, items.length ? FIX.exec(items[0][2])[1] : '', told(x, /could be|Tie to this listing|Under contract|isn’t counted/)]; };
      check('round 14 (engine): with the listing’s own tag and blank dates, an accepted offer, a Pending deal and a Closed deal at the review’s row (its A, or Unit 5 with a comma) change nothing clients see; Chris gets one item naming the row, after three passes', [LB[0], GOOD].map(addr => [run(LB[0], addr, false), run(LB[0], addr, true)]), [0, 1].map(() => [[true, 'Active', 1, LB[0], 0], [true, 'Active', 1, LB[0], 0]]));
      check('round 14 (engine): the same for “Unit 5 E, Wenatchee” and “Unit 5 East Wenatchee” in East Wenatchee', ['100 Main St Unit 5 E, Wenatchee', '100 Main St Unit 5 East Wenatchee'].map(a0 => run(a0, a0, false)), [[true, 'Active', 1, '100 Main St Unit 5 E, Wenatchee', 0], [true, 'Active', 1, '100 Main St Unit 5 East Wenatchee', 0]]);
      { const mkT = a0 => fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v, i) => { if (typeof v === 'string' && v.indexOf(HOME) >= 0) r0[i] = v.split(HOME).join(a0); }))); d.Listings[1][1] = 'Tacoma'; d.Listings[1][3] = 'Active'; d.Listings[1][8] = ''; });
        const W = /^The Listings tab has 100 Main St, Seattle with the city Tacoma, and they don’t agree/, P = /^The Listings row for 100 Main St agrees with its city now, so I picked it up again/;
        const a = mkT('100 Main St'), ta = Records.tag(a.raw('Listings')[1]); a.raw('Offers').push(['', '100 Main St, Tacoma', 'Later Buyers (New)', '', '', 600000, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', ta]); a.E.call('ripple_'); a.E.call('ripple_'); a.E.call('ripple_');
        a.raw('Listings')[1][0] = '100 Main St, Seattle'; a.raw('Listings')[1][3] = 'Sold'; a.E.call('ripple_'); a.E.call('ripple_');
        const b = mkT('100 Main St, Seattle'); b.E.call('ripple_'); b.E.call('ripple_'); b.raw('Listings')[1][0] = '100 Main St'; b.E.call('ripple_');
        const v = mkT('100 Main St'); v.raw('Listings')[1][7] = ''; v.raw('Offers').push(['', '100 Main St, Tacoma', 'Later Buyers (New)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']); v.E.call('ripple_'); v.E.call('ripple_');
        v.raw('Listings')[1][0] = '100 Main St, Seattle'; v.E.call('ripple_'); v.raw('Offers').forEach(r0 => { if (/New/.test(r0[2])) r0[9] = 'Accepted'; }); v.E.call('ripple_'); v.raw('Listings')[1][0] = '100 Main St'; v.E.call('ripple_'); const v1 = [v.tab('Listings')[1][3], told(v, P)]; v.E.call('ripple_');
        const s0 = mkT('100 Main St'); s0.raw('Listings')[1][7] = ''; s0.raw('Offers').push(['', '100 Main St, Tacoma', 'Later Buyers (New)', '', '', 600000, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', '']); s0.E.call('ripple_'); s0.E.call('ripple_'); s0.E.call('ripple_'); s0.raw('Listings')[1][0] = '100 Main St, Seattle'; s0.raw('Listings')[1][3] = 'Sold'; s0.E.call('ripple_'); s0.E.call('ripple_');
        const r6 = fresh(d => { Object.keys(d).forEach(t0 => (d[t0] || []).forEach(r0 => r0.forEach((v0, i) => { if (typeof v0 === 'string' && v0.indexOf(HOME) >= 0) r0[i] = v0.split(HOME).join('100 Main St Unit 5 E, Wenatchee'); }))); d.Listings[1][1] = C; d.Listings[1][3] = 'Active'; d.Listings[1][7] = ''; d.Listings[1][8] = ''; }); r6.E.call('ripple_'); r6.E.call('ripple_'); r6.raw('Listings')[1][0] = '100 Main St Unit 6'; r6.E.call('ripple_');
        check('round 14 (engine): a listing without its portal code yet behaves the same: tracked, its row disagrees, an offer accepted meanwhile; once fixed, “picked it up again” and nothing moves that pass, then Pending; told when it goes Sold while it disagrees; another home in its place is never “picked it up again”', [v1, v.tab('Listings')[1][3], told(s0, W), told(r6, /picked it up again/)], [['Active', 1], 'Pending', 1, 0]);
        const rl = mkT('100 Main St'); rl.raw('Listings').splice(2); rl.E.call('ripple_'); rl.E.call('ripple_'); rl.raw('Listings')[1][3] = 'Sold'; rl.raw('Listings')[1][8] = '2025-01-01'; rl.E.call('ripple_'); rl.raw('Listings').push(['100 Main St, Seattle', 'Tacoma', 1, 'Active', 'Next Owners', '', '', 'NEXT-CODE001', '2026-11-01', '']); rl.E.call('ripple_'); rl.E.call('ripple_'); rl.raw('Listings')[2][0] = '100 Main St'; rl.E.call('ripple_'); rl.E.call('ripple_');
        const bf = mkT('100 Main St, Seattle'); bf.raw('Listings')[1][1] = 'Seattle'; bf.raw('Listings')[1][7] = ''; bf.raw('Offers').push(['', '100 Main St, Seattle', 'Later Buyers (New)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']); bf.E.call('ripple_'); bf.E.call('ripple_');
        bf.raw('Listings')[1][1] = 'Tacoma'; bf.E.call('ripple_'); bf.raw('Offers').forEach(r0 => { if (/New/.test(r0[2])) r0[9] = 'Accepted'; }); bf.E.call('ripple_'); bf.raw('Listings')[1][1] = 'Seattle'; bf.E.call('ripple_'); const bf1 = [bf.tab('Listings')[1][3], told(bf, /picked it up again/)]; bf.E.call('ripple_');
        const lb = mkT('100 Main St, Seattle'); lb.raw('Listings').splice(1, 0, ['100 Main St', 'Kent', 1, 'Sold', 'Kent Owners', '', '', 'KENT-CODE001', '2020-01-01', '']); lb.E.call('ripple_'); lb.E.call('ripple_');
        check('round 14 (engine): a relisting whose row disagreed starts fresh once fixed (never “picked it up again” onto the sold listing’s past); a city fixed in B is picked up again too, then moves; the item is filed under the row that disagrees, never a neighbor', [told(rl, /picked it up again/), told(rl, /started fresh/), bf1, bf.tab('Listings')[1][3], lb.tab('What happened').slice(1).filter(r0 => /don’t agree/.test(r0[2])).map(r0 => r0[1])], [0, 1, ['Active', 1], 'Pending', ['100 Main St, Seattle']]);
        const ur = mkT('100 Main St'); ur.raw('Listings').splice(2); ur.raw('Listings')[1][7] = ''; ur.raw('Listings')[1][8] = '2025-01-01'; ur.E.call('ripple_'); ur.E.call('ripple_'); ur.raw('Listings')[1][3] = 'Sold'; ur.E.call('ripple_'); ur.E.call('ripple_');
        ur.raw('Listings')[1][3] = 'Active'; ur.raw('Listings')[1][8] = '2026-11-01'; ur.raw('Listings')[1][0] = '100 Main St, Seattle'; ur.E.call('ripple_'); ur.raw('Listings')[1][0] = '100 Main St'; ur.E.call('ripple_'); ur.E.call('ripple_');
        const nb = mkT('100 Main St, Seattle'); nb.raw('Listings')[1][7] = ''; nb.E.call('ripple_'); nb.E.call('ripple_'); nb.raw('Listings')[1][1] = 'Seattle'; nb.E.call('ripple_');
        const nc = mkT('100 Main St'); nc.raw('Listings')[1][7] = ''; nc.raw('Offers').push(['', '100 Main St, Tacoma', 'Later Buyers (New)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']); nc.E.call('ripple_'); nc.E.call('ripple_');
        nc.raw('Listings')[1][0] = '100 Main St, Seattle'; nc.E.call('ripple_'); nc.raw('Offers').forEach(r0 => { if (/New/.test(r0[2])) r0[9] = 'Accepted'; }); nc.E.call('ripple_'); nc.raw('Listings')[1][0] = '100 Main St'; nc.raw('Listings')[1][7] = 'NEW-CODE0001'; nc.E.call('ripple_');
        check('round 14 (engine): a relisting on the same row with no code (a new Listed date) whose row disagreed starts fresh once fixed, never “picked it up again”; a row that never agreed, fixed in B, is picked up again (no false “without its city”); fixed with its first portal code in the same edit, picked up again and nothing moves that pass', [told(ur, /picked it up again/), told(ur, /started fresh/), told(nb, /picked it up again/), told(nb, /without its city/), nc.tab('Listings')[1][3], told(nc, /picked it up again/)], [0, 1, 1, 0, 'Active', 1]);
        const zs = mkT('100 Main St, Seattle, WA 98101'); zs.raw('Listings').splice(2); zs.raw('Listings')[1][1] = 'Seattle'; zs.raw('Listings')[1][7] = ''; zs.E.call('ripple_'); zs.E.call('ripple_'); zs.raw('Listings')[1][1] = 'Tacoma'; zs.E.call('ripple_'); zs.E.call('ripple_'); zs.raw('Listings')[1][1] = 'Seattle'; zs.E.call('ripple_');
        const qs = mkT('100 Main St, Seattle'); qs.raw('Listings').splice(2); qs.raw('Listings')[1][1] = 'Seattle'; qs.raw('Listings')[1][7] = ''; qs.E.call('ripple_'); qs.E.call('ripple_'); qs.raw('Listings')[1][1] = 'Tacoma'; qs.raw('Listings')[1][3] = 'Sold'; qs.E.call('ripple_'); qs.E.call('ripple_');
        check('round 14 (engine): a full address ending in “, WA 98101” whose city was changed in B and then fixed is picked up again (never “started fresh”); a tracked home whose B changes to another city in the same edit as Sold is told once, never quiet', [told(zs, /picked it up again/), told(zs, /started fresh/), (qs.tab('What happened') || []).slice(1).filter(r0 => /don’t agree/.test(r0[2])).length], [1, 0, 1]);
        const kt = mkT('100 Main St'); kt.raw('Listings').splice(2); kt.raw('Listings')[1][1] = 'Kent'; kt.E.call('ripple_'); kt.E.call('ripple_'); kt.raw('Listings')[1][3] = 'Sold'; kt.E.call('ripple_'); kt.raw('Listings').push(['100 Main St, Seattle', 'Tacoma', 1, 'Active', 'Next Owners', '', '', 'NEXT-CODE001', '', '']); kt.E.call('ripple_'); kt.E.call('ripple_'); kt.raw('Listings')[2][3] = 'Removed'; kt.E.call('ripple_'); kt.E.call('ripple_');
        check('round 14 (engine): a row that disagreed, then Removed, never makes the sold home in another city on its street “picked up again”', told(kt, /picked it up again/), 0);
        const n7 = mkT('100 Main St, Unit 5, Seattle'); n7.raw('Listings')[1][3] = 'Sold'; n7.E.props.ripple = JSON.stringify({ '100 main st, tacoma': { a: '100 Main St', id: '100 main st, tacoma', tag: Records.tag(['100 Main St', 'Tacoma', 1, 'Active', '', '', '', 'NEIGHBOR01', '', '']), status: 'Pending', price: 1, page: '100', oh: [], pending: true, closed: false, day: '', who: [] } }); n7.E.call('ripple_'); n7.E.call('ripple_');
        check('round 14 (engine): a Sold unit row that disagrees is never matched to the no-unit neighbor I tracked under its short address (no item)', told(n7, /don’t agree/), 0);
        const u = mkT('100 Main St, Seattle'); u.raw('Listings')[1][7] = ''; u.E.call('ripple_'); u.E.call('ripple_'); u.raw('Listings')[1][0] = '100 Main St'; u.E.call('ripple_');
        const c = mkT('100 Main St'), tc = Records.tag(c.raw('Listings')[1]); c.raw('Offers').push(['', '100 Main St, Tacoma', 'Later Buyers (New)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', tc]); c.E.call('ripple_'); c.E.call('ripple_');
        c.raw('Listings')[1][0] = '100 Main St, Seattle'; c.E.call('ripple_'); c.raw('Offers').forEach(r0 => { if (/New/.test(r0[2])) r0[9] = 'Accepted'; }); c.E.call('ripple_'); c.raw('Listings')[1][0] = '100 Main St'; c.E.call('ripple_'); const c1 = [c.tab('Listings')[1][3], told(c, /Under contract/)]; c.E.call('ripple_');
        check('round 14 (engine): another city written in A (“100 Main St, Seattle” with Tacoma) is the same listing by its portal code: told when it goes Sold while I tracked it; once fixed, “picked it up again” (never a false fresh start, coded or not yet), and an offer accepted meanwhile moves nothing that pass, then moves it on the next', [told(a, W), told(b, P), told(b, /started fresh/), told(u, P), told(u, /started fresh/), c1, told(c, P), c.tab('Listings')[1][3], told(c, /Under contract/)], [1, 1, 0, 1, 0, ['Active', 0], 1, 'Pending', 1]); }
      const PICK = /^The Listings row for 100 Main St Unit 5 agrees with its city now, so I picked it up again without moving anything this time\. Check its status, seller portal and timeline once$/;
      { const x = mk('100 Main St Unit 5'), tg = Records.tag(x.raw('Listings')[1]); x.raw('Offers').push(['', GOOD, 'Later Buyers (New)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', tg]); x.E.call('ripple_'); x.E.call('ripple_');
        x.raw('Listings')[1][0] = '100 Main St Unit 5 E, Wenatchee'; x.E.call('ripple_'); x.raw('Offers').forEach(r0 => { if (/New/.test(r0[2])) r0[9] = 'Accepted'; }); x.E.call('ripple_'); const mid = x.tab('Listings')[1][3];
        x.raw('Listings')[1][0] = '100 Main St Unit 5'; x.E.call('ripple_');
        check('round 14 (engine): a home I was tracking whose row disagreed for a while: its offer accepted meanwhile moves nothing, and once fixed Chris gets one “picked it up again” item and nothing moves that pass', [mid, x.tab('Listings')[1][3], told(x, /Under contract/), told(x, FIX), told(x, PICK)], ['Active', 'Active', 0, 1, 1]); }
      { const x = mk(LB[0]); x.E.call('ripple_'); x.E.call('ripple_'); x.raw('Listings')[1][0] = '100 Main St Unit 6'; x.raw('Listings')[1][7] = 'UNIT6-CODE01'; x.E.call('ripple_');
        check('round 14 (engine): a row that disagreed replaced by another home’s row (its own portal code) is a fresh start for that home, never “picked it up again”', [told(x, /picked it up again/), told(x, /started fresh/)], [0, 1]); }
      { const x = mk('100 Main St Unit 5'); x.raw('Offers').push(['', '100 Main St Unit 5', 'Later Buyers (New)', '', '', 600000, '', '', '', 'Accepted', '', '', '', '', '', '', '', '', '']); x.E.call('ripple_'); x.E.call('ripple_');
        const n0 = told(x, /could be 100 Main St Unit 5/); x.raw('Listings')[1][0] = LB[0]; x.E.call('ripple_'); x.E.call('ripple_'); x.raw('Listings')[1][0] = '100 Main St Unit 5'; x.E.call('ripple_'); x.E.call('ripple_');
        check('round 14 (engine): an unclear row Chris was told about is not told again after the row disagreed for a while and was fixed', [n0, told(x, /could be 100 Main St Unit 5/), told(x, FIX)], [1, 1, 1]); }
      const sold = (mem, u) => { const x = mk(LB[0]); x.raw('Listings')[1][3] = 'Sold'; if (mem) x.E.props.ripple = JSON.stringify({ ['100 main st unit ' + (u || 5) + ', e wenatchee']: { a: '100 Main St Unit ' + (u || 5), id: '100 main st unit ' + (u || 5) + ', e wenatchee', tag: u ? Records.tag(['100 Main St Unit 7', C, 1, 'Active', '', '', '', 'NEIGHBOR01', '', '']) : Records.tag(x.raw('Listings')[1]), status: mem, price: 650000, page: '100', oh: [], pending: mem === 'Pending', closed: mem === 'Sold', day: '', who: [] } });
        const before = facing(x); x.E.call('ripple_'); x.E.call('ripple_'); x.E.call('ripple_'); return [facing(x) === before, told(x, FIX)]; };
      check('round 14 (engine): with the disagreeing row now Sold, nothing moves; Chris gets the one item when I was tracking it on the market (Pending), and none for a home already sold or withdrawn, never tracked, or only a neighbor under its short address tracked', [sold('Pending'), sold('Sold'), sold('Withdrawn'), sold(''), sold('Pending', 7)], [[true, 1], [true, 0], [true, 0], [true, 0], [true, 0]]);
      { const x = mk(LB[0]); x.raw('Listings').push(['100 Main St Unit 5', C, 1, 'Active', 'New Owners', '', '', 'TWO-CODE0001', '2026-12-01', '']); x.E.call('ripple_'); x.E.call('ripple_');
        check('round 14 (engine): with two rows of the home on the market and the old one disagreeing, Chris is told about the two rows first, never the address', [told(x, /are on the market/), told(x, FIX)], [1, 0]); }
      { const x = mk('100 Main St Unit 5, East Wenatchee, WA 98802'), tg = Records.tag(x.raw('Listings')[1]); x.E.props.ripple = JSON.stringify({ '100 main st unit 5 e wenatchee wa 98802, e wenatchee': { a: '100 Main St Unit 5, East Wenatchee, WA 98802', id: '100 main st unit 5 e wenatchee wa 98802, e wenatchee', tag: tg, status: 'Active', price: 650000, page: '100', oh: [], pending: false, closed: false, day: '', who: ['new', 'owners'] } });
        x.E.call('ripple_'); x.E.call('ripple_');
        check('round 14 (engine): memory saved for a whole address with its state and ZIP (before they were set aside) is still that home’s own past: no fresh start', told(x, /started fresh|isn’t the one I tracked/), 0); }
      { const x = mk(LB[0]); x.E.props.ripple = JSON.stringify({ '100 main st unit 5, e wenatchee': { a: '100 Main St Unit 5', id: '100 main st unit 5, e wenatchee', tag: Records.tag(x.raw('Listings')[1]), status: 'Pending', price: 650000, page: '100', oh: [], accepted: 1, pending: true, closed: false, day: '', who: [] } });
        const before = facing(x); x.E.call('ripple_'); x.E.call('ripple_');
        check('round 14 (engine): memory kept for Unit 5 in East Wenatchee is never taken by the disagreeing row (nothing moves, the memory stays as it was, no fresh start), one item', [facing(x) === before, (p0 => JSON.parse(+p0['ripple#n'] ? Array.from({ length: +p0['ripple#n'] }, (_, i) => p0['ripple#' + i]).join('') : p0.ripple)['100 main st unit 5, e wenatchee'].status)(x.E.props), told(x, /isn’t the one I tracked|started fresh/), told(x, FIX)], [true, 'Pending', 0, 1]); }
      { const x = mk(LB[0]), tg = Records.tag(x.raw('Listings')[1]); x.raw('Offers').push(['', GOOD, 'Later Buyers (New)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', tg]); x.E.call('ripple_'); x.raw('Offers').forEach(r0 => { if (/New/.test(r0[2])) r0[9] = 'Accepted'; }); x.E.call('ripple_');
        const st0 = x.tab('Listings')[1][3]; x.raw('Listings')[1][0] = '100 Main St Unit 5'; ['Sellers', 'Deals'].forEach(t0 => x.raw(t0).forEach(r0 => r0.forEach((v, i) => { if (v === LB[0]) r0[i] = GOOD; }))); x.E.call('ripple_'); x.raw('Offers').forEach(r0 => { if (/New/.test(r0[2])) r0[9] = 'Received'; }); x.E.call('ripple_'); x.raw('Offers').forEach(r0 => { if (/New/.test(r0[2])) r0[9] = 'Accepted'; }); x.E.call('ripple_'); x.E.call('ripple_');
        check('round 14 (engine): once Chris fixes the address (and the rows written the old way), the same tagged offer binds: accepted after that, it moves the listing to Pending (an offer accepted while the row disagreed moved nothing; one item, never repeated, and then one item saying it was picked up again, never a false fresh start)', [st0, x.tab('Listings')[1][3], told(x, FIX), told(x, /started fresh|isn’t the one I tracked/), told(x, /^The Listings row for 100 Main St Unit 5 agrees with its city now, so I picked it up again without moving anything this time\. Check its status, seller portal and timeline once$/)], ['Active', 'Pending', 1, 0, 1]); }
    }
    { // a "listing tag moved" line for another home never speaks for this one
      const x = fresh(); x.E.call('ripple_'); const nt = Records.tag(['', '', '', '', '', '', '', 'PX-HAND0001']);
      x.raw('Hub done').push(['2026-12-06 10:00', 'code:9999 Other St, Tacoma', 'listing tag moved', TAG + ' > ' + nt]); x.raw('Listings')[1][7] = 'PX-HAND0001'; x.raw('Sellers').forEach(r0 => { if (r0[0] === F.CODE) r0[0] = 'PX-HAND0001'; }); x.E.call('ripple_');
      check('a tag-moved line naming another home: this listing still starts fresh, told once', told(x, /isn’t the listing I tracked last time/), 1); }
    { // never taken for a launch: an earlier listing without a code that's still on the tab, or one that was listed (dated) and then deleted
      const mk = () => fresh(d => { d.Listings[1][7] = ''; d.Listings[1][3] = 'Sold'; d.Listings[1][8] = '2024-03-01'; d.Sellers = d.Sellers.filter(r0 => r0[0] !== F.CODE); d.Offers = d.Offers.slice(0, 1); });
      const NEWROW = [HOME, 'Bonney Lake (Tehaleh)', 700000, 'Active', 'New Owners', 'https://homes.ranchpnw.com/4242-new', '', 'NEW-CODE0001', '2026-12-01', ''];
      const kept = mk(); kept.raw('Listings')[1][8] = ''; kept.E.call('ripple_'); kept.raw('Listings').push(NEWROW.slice()); kept.E.call('ripple_');   // (no Listed date: only its tag still on the tab says it's another listing)
      const del = mk(); del.E.call('ripple_'); del.raw('Listings').splice(1, 1, NEWROW.slice()); del.E.call('ripple_');
      check('a new coded row after a codeless listing (kept on the tab, or dated and deleted): a fresh start, told once, never compared', [told(kept, /isn’t the listing I tracked/), told(del, /isn’t the listing I tracked/)], [1, 1]); }
    { // a Removed copy of the live row (the same code, or no code) is set aside: never a second listing, never "the same portal code"
      const L0 = F.data().Listings, cp = L0[1].slice(), nc = L0[1].slice(); cp[3] = 'Removed'; nc[3] = 'Removed'; nc[7] = '';
      const rows = [OFFER_HEAD.concat(['', 'Listing']), offer('Ana', 640000), offer('Cy', 630000).map((c, i) => i === 1 ? HOME + ', Bonney Lake' : i === 18 ? '' : c)];
      const a1 = Records.offersOn(rows, HOME, L0.concat([cp])), a2 = Records.offersOn(rows, HOME, L0.concat([nc]));
      const Ld = L0.map((r0, i) => i ? r0.map((c, j) => j === 8 ? '2026-12-01' : c) : r0), nu = nc.slice(); nu[8] = ''; const a3 = Records.offersOn(rows, HOME, Ld.concat([nu]));   // no Listed date on the Removed one: nothing says it's another listing
      const sp = cp.slice(); sp[1] = 'Bonney Lake'; const a4 = Records.offersOn(rows, HOME, L0.concat([sp]));   // the same code under the city spelled another way (Chris fixed the city on a new row)
      const Ls = L0.map((r0, i) => i ? r0.map((c, j) => j === 8 ? '2026-11-19' : c) : r0), ns = Ls[1].slice(); ns[3] = 'Removed'; ns[7] = ''; const nx = ns.slice(); nx[4] = 'Other Sellers';
      const a5 = Records.offersOn(rows, HOME, Ls.concat([ns])), a6 = Records.offersOn(rows, HOME, Ls.concat([nx]));
      check('a Removed copy (with its code in any spelling, or without one on the same Listed date and sellers): the tied offer counts; the untied exact-city one is held (round 10: another row that could be the home)', [a1.at, a1.odd, a4.at, a4.odd, a5.at, a5.odd], [[1], [2], [1], [2], [1], [2]]);
      check('a codeless Removed row with no Listed date (on either), none on it, or other sellers: never collapsed on blanks, it is history: only the tied offer counts', [a2.at, a2.odd, a3.at, a3.odd, a6.at, a6.odd], [[1], [2], [1], [2], [1], [2]]) }
    { // the same without any code: a live codeless row and a Removed codeless one, no Listed dates; and a Removed copy with the code but other sellers
      const Lc = [F.data().Listings[0], [HOME, 'Bonney Lake (Tehaleh)', 650000, 'Active', 'New Owners', '', '', '', '', ''], [HOME, 'Bonney Lake (Tehaleh)', 600000, 'Removed', '', '', '', '', '', '']];   // (no sellers named on the Removed one: only the blank dates)
      const cs = F.data().Listings[1].slice(); cs[3] = 'Removed'; cs[4] = 'Other Sellers';
      const rows = [OFFER_HEAD.concat(['', 'Listing']), offer('Ana', 640000), offer('Cy', 630000).map((c, i) => i === 1 ? HOME + ', Bonney Lake' : i === 18 ? '' : c)];
      const b1 = Records.offersOn(rows, HOME, Lc), b2 = Records.offersOn(rows, HOME, F.data().Listings.concat([cs]));
      check('codeless both, no dates: the exact-city offer is held (never bound on blanks); a Removed copy with the code but other sellers is history too', [b1.at, b1.odd.indexOf(2) >= 0, b2.at, b2.odd], [[], true, [1], [2]]); }
    { // both without a code: a Removed row on an earlier Listed date says the home was listed before; an untied exact-city offer is unclear
      const L1 = [F.data().Listings[0], [HOME, 'Bonney Lake (Tehaleh)', 650000, 'Active', '', '', '', '', '2026-11-01', ''], [HOME, 'Bonney Lake (Tehaleh)', 600000, 'Removed', '', '', '', '', '2026-03-01', '']];
      const o = Records.offersOn([OFFER_HEAD.concat(['', 'Listing']), ['2026-11-05 09:00', HOME + ', Bonney Lake', 'Some Buyers', '', '', 640000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']], HOME, L1);
      const L2 = F.data().Listings.map((r0, i) => i ? r0.map((c, j) => j === 8 ? '2026-11-01' : c) : r0).concat([[HOME, 'Bonney Lake', 600000, 'Removed', '', '', '', F.CODE, '2026-03-01', '']]);   // the same code kept, the city spelled another way
      const o2 = Records.offersOn([OFFER_HEAD.concat(['', 'Listing']), ['2026-11-05 09:00', HOME + ', Bonney Lake', 'Some Buyers', '', '', 640000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']], HOME, L2);
      check('codeless now and before, or the same code under another spelling (Removed, another Listed date): the untied exact-city offer is never bound by address', [o.at, o.odd, o2.at, o2.odd], [[], [1], [], [1]]); }
    { // an earlier listing (Removed, no code, another Listed date): its Mutual acceptance line never stands in for the new listing's
      const x = fresh(d => { d.Listings[1][3] = 'Active'; d.Listings[1][8] = '2026-12-01'; d.Listings.push([HOME, 'Bonney Lake (Tehaleh)', 600000, 'Removed', '', '', '', '', '2024-03-01', '']); d['Seller timeline'].push(['2024-04-01', HOME, 'Mutual acceptance', '', 'Done']); });
      x.E.call('ripple_'); x.raw('Offers')[1][9] = 'Accepted'; x.E.call('ripple_');
      check('earlier listing on the tab as a codeless Removed row: the new listing gets its own Mutual acceptance line', [x.tab('Listings')[1][3], x.tab('Seller timeline').slice(1).filter(r0 => /Mutual/.test(r0[2])).length], ['Pending', 2]); }
    { // launch by copying the row: the codeless row kept as Removed, a coded copy (same Listed date) goes Active: the same listing
      const SR = F.data().Sellers.filter(r0 => r0[0] === F.CODE)[0], x = fresh(d => { d.Listings[1][7] = ''; d.Listings[1][8] = '2026-11-19'; d.Sellers = d.Sellers.filter(r0 => r0[0] !== F.CODE); d.Offers = d.Offers.slice(0, 1); });
      x.E.call('ripple_'); x.E.call('ripple_'); const cp = x.raw('Listings')[1].slice(); x.raw('Listings')[1][3] = 'Removed'; cp[7] = F.CODE; cp[3] = 'Active'; x.raw('Listings').push(cp); x.raw('Sellers').push(SR.slice()); x.E.call('ripple_');
      check('launch on a copy of the row (the codeless one Removed, same Listed date): the same listing, “Live on the market” once', [told(x, /isn’t the listing I tracked/), told(x, /^Live on the market$/)], [0, 1])
      const variant = (day, removedWho) => { const y = fresh(d => { d.Listings[1][7] = ''; d.Listings[1][8] = day; d.Listings[1][4] = 'John Smith'; d.Sellers = d.Sellers.filter(r0 => r0[0] !== F.CODE); d.Offers = d.Offers.slice(0, 1); });
        y.E.call('ripple_'); y.E.call('ripple_'); const c2 = y.raw('Listings')[1].slice(); y.raw('Listings')[1][3] = 'Removed'; y.raw('Listings')[1][4] = removedWho; c2[7] = F.CODE; c2[3] = 'Active'; y.raw('Listings').push(c2); y.raw('Sellers').push(SR.slice()); y.E.call('ripple_'); return told(y, /isn’t the listing I tracked/); };
      check('round 10: a launch copy counts as the same listing only on the same Listed date and the same sellers; no dates, or sellers sharing only a word, start fresh', [variant('2026-11-19', 'Smith, John'), variant('', 'John Smith'), variant('2026-11-19', 'Mary Smith'), variant('2026-11-19', '')], [0, 1, 1, 1]); }
    { // a Sellers row with a portal code no listing has (a deleted listing's, or one not in Listings yet) never holds the listing
      const x = fresh(d => { d.Sellers.push(['ZZ-UNKNOWN01', 'Someone Else', HOME, '', '', 'Active', '', '', 'someone@example.invalid', '']); });
      x.E.call('ripple_'); x.raw('Offers')[2][9] = 'Accepted'; x.E.call('ripple_');
      check('a Sellers row with an unknown portal code: no hold, the listing moves (Pending)', [told(x, /could be 4242/), x.tab('Listings')[1][3]], [0, 'Pending']); }
    { // a portal code changed by hand in the Sheet (no Office move written): the ripple starts fresh and says so; the old ties wait for Chris
      const x = fresh(); x.E.call('ripple_'); x.raw('Listings')[1][7] = 'PX-HAND0001'; x.raw('Sellers').forEach(r0 => { if (r0[0] === F.CODE) r0[0] = 'PX-HAND0001'; }); x.raw('Offers')[2][9] = 'Accepted'; x.E.call('ripple_'); x.E.call('ripple_');
      const o = Records.offersOn(x.load('Offers'), HOME, x.tab('Listings'));
      check('code changed by hand: a fresh start told once, nothing goes Pending, and the old ties are unclear until tied', [told(x, /isn’t the listing I tracked last time/), x.tab('Listings')[1][3], told(x, /Under contract/), o.at.length, o.odd.length > 0], [1, 'Ready for review', 0, 0, true]); }
    { // no evidence of an earlier listing (listed once now): an untied offer with the exact city, dated before the Listed date, is unclear
      const x = fresh(d => { d.Listings[1][3] = 'Active'; d.Listings[1][8] = '2026-12-01'; d.Offers.push(['2024-03-10 09:00', HOME + ', Bonney Lake', 'Earlier Buyers (Old)', '', '', 600000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']); });
      x.E.call('ripple_'); x.raw('Offers').forEach(r0 => { if (/Old/.test(r0[2])) r0[9] = 'Accepted'; }); x.E.call('ripple_');
      const xr = x.load('Offers'), o = Records.offersOn(xr, HOME, x.tab('Listings')), old = xr.findIndex(r0 => /Old/.test(r0[2]));
      check('untied, exact city, dated before the Listed date: unclear (tie-able), never counted, nothing moves, the page stays For sale', [o.at.indexOf(old), o.tie.indexOf(old) >= 0, x.tab('Listings')[1][3], told(x, /Under contract/), told(x, /could be 4242/), x.E.call('pageStatus_', '4242').label], [-1, true, 'Active', 0, 1, 'For sale']); }
    { // the same address listed again after the memory tracked the earlier listing: a fresh start, never compared with its past
      const x = fresh(); x.E.call('ripple_'); const xr = x.load('Offers'); x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', xr, 2), seen: on(xr).map(i => x.ref('Offers', xr, i)), opId: id() }); x.E.call('ripple_');
      x.raw('Listings')[1][3] = 'Sold'; x.E.call('ripple_');
      x.raw('Listings').push([HOME, 'Bonney Lake (Tehaleh)', 700000, 'Active', 'New Owners', 'https://homes.ranchpnw.com/4242-new', '', 'NEW-CODE0001', '2026-12-06', '']);
      x.E.call('ripple_'); x.E.call('ripple_');
      check('relisted after tracking: the new listing starts fresh (told once that it was listed again), stays Active, and no “Back on the market” from the old one’s past', [told(x, /isn’t the listing I tracked last time \(a new Listings row, or a portal code changed outside the Office\), so I started fresh/), x.tab('Listings').slice(-1)[0][3], x.tab('Seller timeline').slice(1).filter(r0 => /Back on the market/.test(r0[2])).length], [1, 'Active', 0]); }
    { // Chris ties an unclear offer, one at a time; never over another tie, never a stale listing, never an offer that isn't shown as unclear
      const x = fresh(BL); const xr = x.load('Offers'), L0 = x.tab('Listings'), o = Records.offersOn(xr, HOME, L0);
      const tie = (i, tag, extra) => x.call(Object.assign({ kind: 'bind', address: HOME, ref: x.ref('Offers', xr, i), tag: tag, opId: id() }, extra || {}));
      const t1 = tie(2, o.cur), after = x.load('Offers'), o2 = Records.offersOn(after, HOME, x.tab('Listings'));
      check('tie: Ben’s offer gets the listing’s tag in its Listing cell (header added), and now counts; the others stay unclear', [t1.ok, x.tab('Offers')[0][18], Records.tagIn(x.tab('Offers')[2][18]), o2.at.map(i => after[i][2]).join(), o2.odd.length], [true, 'Listing', o.cur, 'Practice Buyers (Ben)', 2]);
      check('tie: a stale listing tag, an offer not shown as unclear here, and an offer already tied are refused, nothing written', [tie(1, 'L-00000000').ok, tie(4, o.cur).ok, x.call({ kind: 'bind', address: HOME, ref: x.ref('Offers', after, 2), tag: o.cur, opId: id() }).ok, x.tab('Offers')[1][18], x.tab('Offers')[4][18]], [false, false, false, '', '']);
      check('tie: the answer carries the Listing cell, so the screen redraws it', [typeof (t1.records || [])[0].bind, /Practice Ln E · L-/.test((t1.records || [])[0].bind)], ['string', true]); }
  }
  console.log(n - fails.length + '/' + n + ' record checks');
  if (fails.length) { fails.forEach(f => console.log('FAIL ' + f)); process.exit(1); }
})().catch(e => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
