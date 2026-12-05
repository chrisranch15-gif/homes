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
const offer = (who, price, st) => ['2026-12-01 09:00', HOME, 'Practice Buyers (' + who + ')', 'Agent ' + who, 'Practice Realty', price, 'Conventional', 10000, 0, st || 'Received', '', '', '', '2027-01-15', '10 days', '', ''];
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
  const load = name => { const t = Records.TABS[name], v = tab(name); return v.map(r => { r = r.slice(); while (r.length < t.id) r.push(''); return r; }); };
  const ref = (name, rows, i) => Records.ref(name, rows[i]);
  return { E, book, tab, call, load, ref, raw: name => book.getSheetByName(name).rows };
}
let op = 0; const id = () => 'op-test-' + String(++op).padStart(6, '0');
const insertAbove = (x, name, at, row) => x.book.getSheetByName(name).rows.splice(at, 0, row);
const json = x => JSON.stringify(x);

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

// 0b. The Desk and the improvement loop use the same op (rule 19), and nothing in them writes these records by row number any more
{
  const src = f => fs.readFileSync(path.join(__dirname, '..', 'app', f), 'utf8'), ex = src('src/extras.js'), imp = src('src/improve.js'), ad = src('build_office.py'), bd = src('build.py'), app = src('src/app.js');
  check('Desk: no Offers!J or Marketing changes D/E written by row number', [/Offers!J' \+/.test(ex), /'Marketing changes'!(?:D|E)" \+ row/.test(ex)], [false, false]);
  check('Desk: offers and both marketing change taps use Records.save', [/Records\.save\(\{ kind: 'offer'/.test(ex), (ex.match(/Records\.save\(\{ kind: 'mchange'/g) || []).length], [true, 2]);
  check('Desk: the web Desk reaches the engine’s record op; claude.ai uses the connector', [/window\.RANCH_RECORD = function/.test(ad), /engine: typeof window !== 'undefined' && typeof window\.RANCH_RECORD === 'function' \? window\.RANCH_RECORD : null, call: callTool/.test(ex)], [true, true]);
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
  const x = fresh(), rows = x.load('Offers'), seen = Records.offersOn(rows, HOME).map(i => x.ref('Offers', rows, i)), facing = () => ['Seller timeline', 'Listings', 'Sellers'].map(t0 => json(x.tab(t0))), before = facing();
  check('the home has its three offers (the other home’s offer is not one of them)', seen.length, 3);
  const r = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 2), seen, opId: id() });
  const now = x.tab('Offers');
  check('accept: ok', [r.ok, r.what], [true, 'offer accepted: Ana → Not accepted; Ben → Accepted; Cy → Not accepted']);
  check('accept: Ben accepted, Ana not accepted, Cy (countered) not accepted, the other home untouched', now.slice(1).map(r0 => r0[9]), ['Not accepted', 'Accepted', 'Not accepted', 'Received']);
  check('accept: the answer is the records as written, each with its new Record id', r.records.map(q => [q.row, q.values[9], /^rec-[a-z0-9]{16}$/.test(q.id)]), [[2, 'Not accepted', true], [3, 'Accepted', true], [4, 'Not accepted', true]]);
  check('accept: the Record id header is made once, in column R', now[0][17], 'Record id');
  check('accept: the other home’s offer gets no id (only records this save touched)', now[4][17] || '', '');
  check('accept: Hub done gets the same line the screens used to write', x.tab('Hub done').slice(1).map(r0 => r0.slice(1)), [['offer-status:4242 practice ln', 'offer accepted', 'Ana → Not accepted; Ben → Accepted; Cy → Not accepted']]);
  check('accept: one “Record saves” row, Saved', x.tab('Record saves').slice(1).map(r0 => [r0[1], r0[2], r0[8]]), [['offer', 'Offers', 'Saved']]);
  check('accept: nothing seller-facing is written by the op (no timeline, listing or seller status)', facing(), before);
  // ripple (rule 22): the engine's next pass carries it, exactly as before
  x.E.call('ripple_'); x.E.call('ripple_');
  check('ripple still sees the accepted offer and marks the listing Pending', x.tab('Listings')[1][3], 'Pending');
  // reopen from the records as written (the screen redraws from the answer)
  const rows2 = x.load('Offers'), seen2 = Records.offersOn(rows2, HOME).map(i => x.ref('Offers', rows2, i));
  check('the answer’s versions are the Sheet’s versions', r.records.map(q => q.ver), seen2.map(s => s.ver));
  const re = x.call({ kind: 'offer', address: HOME, accept: null, seen: seen2, opId: id() });
  check('reopen: back to comparing', [re.ok, x.tab('Offers').slice(1, 4).map(r0 => r0[9])], [true, ['Received', 'Received', 'Received']]);
  check('reopen: found by id now, so the ids stay put', re.records.map(q => q.id), r.records.map(q => q.id));
}
{ // a row inserted above between the load and the tap
  const x = fresh(), rows = x.load('Offers'), seen = Records.offersOn(rows, HOME).map(i => x.ref('Offers', rows, i)), ben = x.ref('Offers', rows, 2);
  insertAbove(x, 'Offers', 1, ['2026-11-20 08:00', '500 Elsewhere Ave', 'Someone (Eve)', '', '', 1, '', '', '', 'Received', '', '', '', '', '', '', '']);
  const r = x.call({ kind: 'offer', address: HOME, accept: ben, seen, opId: id() }), now = x.tab('Offers');
  check('inserted above: still Ben (now Sheet row 4) is accepted', [r.ok, now[3][2], now[3][9], r.records.find(q => q.values[9] === 'Accepted').row], [true, 'Practice Buyers (Ben)', 'Accepted', 4]);
  check('inserted above: the inserted row is untouched', now[1].slice(0, 17), ['2026-11-20 08:00', '500 Elsewhere Ave', 'Someone (Eve)', '', '', '1', '', '', '', 'Received', '', '', '', '', '', '', '']);
}
{ // the record changed between the load and the tap; and a new offer logged since the load
  const x = fresh(), rows = x.load('Offers'), seen = Records.offersOn(rows, HOME).map(i => x.ref('Offers', rows, i)), ben = x.ref('Offers', rows, 2);
  x.raw('Offers')[2][5] = 660000;   // Ben's price corrected in the Sheet
  const before = json(x.tab('Offers')), w0 = x.book.writes, r = x.call({ kind: 'offer', address: HOME, accept: ben, seen, opId: id() });
  check('changed: refused with the plain message, nothing written', [r.ok, r.changed, r.nowrite, r.reason, json(x.tab('Offers')) === before, x.book.writes === w0, x.tab('Record saves')], [false, true, true, CHANGED, true, true, null]);
  const y = fresh(), rows2 = y.load('Offers'), seen2 = Records.offersOn(rows2, HOME).map(i => y.ref('Offers', rows2, i));
  y.raw('Offers').push(offer('Dot', 700000));
  const r2 = y.call({ kind: 'offer', address: HOME, accept: y.ref('Offers', rows2, 1), seen: seen2, opId: id() });
  check('a new offer logged since the load: refused (the comparison he saw is out of date)', [r2.ok, r2.changed, y.tab('Offers').slice(1).map(r0 => r0[9]).join()], [false, true, 'Received,Received,Countered,Received,Received']);
  const z = fresh(), rows3 = z.load('Offers'), seen3 = Records.offersOn(rows3, HOME).map(i => z.ref('Offers', rows3, i));
  z.raw('Offers')[3][9] = 'Accepted';   // accepted on another device
  const r3 = z.call({ kind: 'offer', address: HOME, accept: z.ref('Offers', rows3, 1), seen: seen3, opId: id() });
  check('another device accepted one meanwhile: refused, never two accepted', [r3.ok, r3.changed, z.tab('Offers').slice(1).filter(r0 => r0[9] === 'Accepted').length], [false, true, 1]);
}
{ // a double tap or retry writes once
  const x = fresh(), rows = x.load('Offers'), seen = Records.offersOn(rows, HOME).map(i => x.ref('Offers', rows, i)), o = id();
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
  const x = fresh(), rows = x.load('Offers'), seen = Records.offersOn(rows, HOME).map(i => x.ref('Offers', rows, i));
  const lock = x.E.ctx.LockService.getScriptLock; x.E.ctx.LockService.getScriptLock = () => ({ tryLock: () => false, releaseLock() {}, hasLock: () => false });
  const busy = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 1), seen, opId: id() }); x.E.ctx.LockService.getScriptLock = lock;
  check('lock busy: not written, says so', [busy.ok, busy.busy, busy.nowrite, x.tab('Offers')[1][9]], [false, true, true, 'Received']);
  const rp = x.book.getSheetByName('Offers').getRange(1, 1).constructor.prototype, sv = rp.setValues;
  rp.setValues = function (v) { if (this.sheet.name === 'Offers' && this.col === 10) return this; return sv.call(this, v); };   // a write the Sheet silently drops
  const lost = x.call({ kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 1), seen, opId: id() }); rp.setValues = sv;
  check('a write the Sheet didn’t keep: unsure, never “saved”, logged as Check', [lost.ok, lost.unsure, /didn’t show this save back/.test(lost.reason), x.tab('Record saves').slice(-1)[0][8]], [false, true, true, 'Check']);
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
  const rows = y.load('Offers'), seen = Records.offersOn(rows, HOME).map(i => y.ref('Offers', rows, i));
  const r = y.call({ kind: 'offer', address: HOME, accept: y.ref('Offers', rows, 1), seen, opId: id() });
  check('two identical rows and no ids yet: refused with what to do, nothing written', [r.ok, r.code, /read exactly the same/.test(r.reason), y.tab('Offers').slice(1).map(r0 => r0[9]).join()], [false, 'same', true, 'Received,Received,Countered,Received,Received']);
  const msg = y.E.call('recordIds'); const ids = y.tab('Offers').slice(1).map(r0 => r0[17]);
  check('recordIds gives every row an id once', [/Offers: 5 new ids/.test(msg), new Set(ids).size, ids.every(v => /^rec-/.test(v))], [true, 5, true]);
  check('recordIds again: nothing new', /Offers: 0 new ids/.test(y.E.call('recordIds')), true);
  const rows2 = y.load('Offers'), seen2 = Records.offersOn(rows2, HOME).map(i => y.ref('Offers', rows2, i));
  const r2 = y.call({ kind: 'offer', address: HOME, accept: y.ref('Offers', rows2, 5), seen: seen2, opId: id() });
  check('with ids, the duplicate can be told apart: the one he tapped is accepted', [r2.ok, y.tab('Offers')[5][9], y.tab('Offers')[1][9]], [true, 'Accepted', 'Not accepted']);
  const z = fresh(); z.E.call('recordIds'); const zr = z.load('Offers'), ben = z.ref('Offers', zr, 2);
  z.raw('Offers').splice(2, 1);   // Ben's offer deleted from the Sheet
  check('a record that is gone: refused as changed', z.call({ kind: 'offer', address: HOME, accept: ben, seen: Records.offersOn(zr, HOME).map(i => z.ref('Offers', zr, i)), opId: id() }).changed, true);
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
    const x = fresh(), rows = x.load('Offers'), seen = Records.offersOn(rows, HOME).map(i => x.ref('Offers', rows, i)); let sent = 0;
    const engine = b => { sent++; const a = x.E.post(Object.assign({ type: 'office', key: KEY }, b)); if (sent === 1) return Promise.reject(new Error('Failed to fetch')); return Promise.resolve(a); };   // the first answer is lost on the way back
    const r = await Records.save({ kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 1), seen }, host(x, conn(x), engine));
    check('engine path: lost answer, sent again with the same save id: ok, “same”, one write', [r.ok, r.same, sent, x.tab('Record saves').length - 1, x.tab('Offers')[1][9]], [true, true, 2, 1, 'Accepted']);
    const dead = await Records.save({ kind: 'offer', address: HOME, accept: null, seen }, host(x, conn(x), () => Promise.reject(new Error('Failed to fetch'))));
    check('engine path: no answer at all: says nothing is confirmed (never “saved”)', [dead.ok, dead.reach, /nothing is confirmed/.test(dead.message)], [false, true, true]);
    let tries = 0; const slow = await Records.save({ kind: 'offer', address: HOME, accept: null, seen }, host(x, conn(x), () => ++tries === 1 ? Promise.reject(new Error('The operation was aborted')) : Promise.resolve({ ok: false, nowrite: true, busy: true, reason: 'Busy for a moment. Try again.' })));
    check('engine path: no answer, then “busy” on the retry (the first may still be writing): unsure, never “nothing written”', [slow.ok, slow.unsure, !!slow.nowrite, slow.message], [false, true, false, 'I couldn\u2019t confirm this saved. Refresh and check it before you tap again.']);
    const err = await Records.save({ kind: 'offer', address: HOME, accept: null, seen }, host(x, conn(x), () => Promise.resolve({ ok: false, reason: 'Exceeded maximum execution time' })));
    check('engine path: an engine error mid-save: unsure, with the honest message', [err.ok, err.unsure, err.message], [false, true, 'I couldn\u2019t confirm this saved. Refresh and check it before you tap again.']);
  }
  { // claude.ai path: a normal tap, a row inserted above, a change since the load, a double tap, a connector failure
    const x = fresh(), c = conn(x), rows = x.load('Offers'), seen = Records.offersOn(rows, HOME).map(i => x.ref('Offers', rows, i));
    insertAbove(x, 'Offers', 1, ['2026-11-20 08:00', '500 Elsewhere Ave', 'Someone (Eve)', '', '', 1, '', '', '', 'Received', '', '', '', '', '', '', '']);
    const r = await Records.save({ kind: 'offer', address: HOME, accept: x.ref('Offers', rows, 2), seen }, host(x, c));
    check('claude.ai: row inserted above: Ben accepted at his row now, the inserted row untouched', [r.ok, x.tab('Offers')[3][2], x.tab('Offers')[3][9], x.tab('Offers')[1][9]], [true, 'Practice Buyers (Ben)', 'Accepted', 'Received']);
    check('claude.ai: writes go to the rows as they are now (J3, J4, J5), never the loaded row numbers', c.calls.filter(k => k === 'update_values').length, 3);
    check('claude.ai: Hub done gets its line', x.tab('Hub done').slice(1).map(r0 => r0[1]), ['offer-status:4242 practice ln']);
    const y = fresh(), cy = conn(y), rows2 = y.load('Marketing changes'); y.raw('Marketing changes')[1][3] = 'Swap the hero photo, and the second one';
    const ch = await Records.save({ kind: 'mchange', ref: y.ref('Marketing changes', rows2, 1), status: 'Approved' }, host(y, cy));
    check('claude.ai: changed since load: refused, no write at all', [ch.ok, ch.message, cy.calls.filter(k => k === 'update_values' || k === 'append_values').length, y.tab('Marketing changes')[1][4]], [false, CHANGED, 0, 'Ready']);
    const z = fresh(), cz = conn(z), rows3 = z.load('Seller questions'), req = { kind: 'answer', ref: z.ref('Seller questions', rows3, 1), text: 'Tuesday at 10.' };
    const both = await Promise.all([Records.save(req, host(z, cz)), Records.save(req, host(z, cz))]);
    check('claude.ai: a double tap sends one save; the second tap is held (“busy”, nothing written)', [both[0].ok, both[1].ok, both[1].code, cz.calls.filter(k => k === 'update_values').length], [true, false, 'inflight', 1]);
    const again = await Records.save(req, host(z, cz));
    check('claude.ai: tapping again after it landed (a new save): refused as changed, never a second answer', [again.ok, again.changed, cz.calls.filter(k => k === 'update_values').length], [false, true, 1]);
    const w = fresh(), cw = conn(w), rows4 = w.load('Improvement review'); cw.fail = name => name === 'update_values';
    const down = await Records.save({ kind: 'review', ref: w.ref('Improvement review', rows4, 1), call: 'Approve' }, host(w, cw));
    check('claude.ai: the connector fails on the write: nothing confirmed, nothing written', [down.ok, down.reach, w.tab('Improvement review')[1][9]], [false, true, '']);
    cw.fail = name => name === 'get_values'; const off = await Records.save({ kind: 'review', ref: w.ref('Improvement review', rows4, 1), call: 'Approve' }, host(w, cw));
    check('claude.ai: the Sheet can’t be read: nothing written, says so', [off.ok, off.nowrite, /Couldn’t reach your Sheet/.test(off.message)], [false, true, true]);
  }
  console.log(n - fails.length + '/' + n + ' record checks');
  if (fails.length) { fails.forEach(f => console.log('FAIL ' + f)); process.exit(1); }
})().catch(e => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
