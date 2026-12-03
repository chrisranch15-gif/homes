// Change it rehearsal (practice only): one note from Chris, acted on by the immediate wake, the hourly run, and both close together,
// against the REAL engine (source/apps-script/Code.gs watch_, its 15-minute check) on a pretend Sheet. The TC runs follow
// source/playbooks/tc.md section 1 "Once only" step by step (practice/tc_change_it.js). Every order of their single reads and
// writes is tried. Each must end with exactly ONE revised row, no To do row left waiting or "Doing", and the card the Office and the
// Desk build from the Sheet (source/app/src/changeit.js) on "Ready".
// Run: [CODE_GS=engine.gs] node source/practice/rehearse_changeit.js [--json out.json]   (out.json: one final Sheet, for rehearse_changeit.py)
'use strict';
const fs = require('fs');
const { loadEngine, Book } = require('./gas_sim');
const F = require('./fixture');
const ChangeIt = require('../app/src/changeit.js');
const { tcRun, dispatch, step0 } = require('./tc_change_it');

const HOME = '19917 145th St E';   // the Desk's own listing (the Desk shows TC items for its home only); everything else here is made up
const N = 3, NOW = Date.now(), W = new Date(NOW - 20 * 60000);   // Chris tapped Change it 20 minutes ago; the Sheet keeps When as a date
const LOGGED = ChangeIt.stamp(NOW - 3 * 3600e3);
const ORIG_C = 'Check-in ready: lender · appraisal ordered?';
const KEY = [LOGGED, HOME, ORIG_C.slice(0, 60)].join(' · ');   // "Logged · Address · first 60 characters of C"
function base() {
  const d = F.data();
  d['TC shadow'] = [['Logged', 'Address', 'What came in / what\'s due', 'Due by', 'What the TC would do', 'Draft it would send', 'To / CC', 'Message type', 'What actually happened', 'Match?', 'Lesson proposed', "Chris's call"],
    [LOGGED, HOME, ORIG_C, LOGGED.slice(0, 10), 'Inspection is done; the lender said he would order.', 'Subject: Appraisal\n\nHi [lender], just checking in: has the appraisal been ordered? Thank you!\nChris', 'To: lender@example.invalid', 'partner check-in', '', '', '', '']];
  d['TC feedback'] = [['When', 'Address', 'Shadow row', "Chris's call", 'Note', 'Wake'],
    [ChangeIt.stamp(NOW - 864e5), HOME, 'another item', 'Sent', 'as written', ''],
    [W, HOME, KEY, 'Change it', 'Ask for the visit date too', 'Woke your TC ' + ChangeIt.stamp(W.getTime())]];
  // the pretend Gmail (tc_change_it.js): the lender's email the revision replies to; nothing else yet
  d._gmail = [['Id', 'Kind', 'Thread', 'To', 'CC', 'Subject', 'Body', 'At', 'By'], ['m-1', 'received', 't-lender', '', '', 'Re: Appraisal', 'Inspection is done; I will order the appraisal.', LOGGED, 'lender']];
  d.Listings.push([HOME, 'Bonney Lake (Tehaleh)', 0, 'Pending', 'Practice sellers', '', '', '', '', '']);   // a live deal, so the TC works it
  return d;
}
const book = new Book('P', base());
const CODE = process.env.CODE_GS || require.resolve('../apps-script/Code.gs');   // CODE_GS=<path>: rehearse another engine version (e.g. the one before the time-zone pin)
const E = loadEngine({ books: { P: book }, props: { SHEET_ID: 'P' }, codePath: CODE });
const snap = () => { const o = {}; book.order.forEach(n => { if (book.sheets[n]) o[n] = structuredClone(book.sheets[n].rows); }); return o; };
const restore = s => { Object.keys(book.sheets).forEach(n => { if (!(n in s)) { delete book.sheets[n]; book.order = book.order.filter(x => x !== n); } });
  Object.keys(s).forEach(n => { if (!book.sheets[n]) book.insertSheet(n); book.sheets[n].rows = structuredClone(s[n]); }); };
let engineCalls = 0;
function exec(op) {
  if (op.op === 'engine') { engineCalls++; E.cache.clear(); E.call('watch_'); return null; }
  const sh = book.getSheetByName(op.op === 'draft' ? '_gmail' : op.tab);
  if (op.op === 'read') return sh.getDataRange().getDisplayValues();
  if (op.op === 'append') { sh.appendRow(op.values); return sh.getLastRow(); }
  if (op.op === 'draft') { const id = 'draft-' + sh.getLastRow(); sh.appendRow([id].concat(op.values.slice(1))); return id; }   // create_draft: Gmail gives the id
  if (op.op === 'set') { sh.getRange(op.row, op.col, 1, op.values.length).setValues([op.values]); return null; }
  throw new Error('unknown op ' + op.op);
}
// a process: its generator is rebuilt and replayed from the answers it got, so a state can be copied at any point
function proc(name, make) { return { name, make, got: [], done: false, out: null }; }
function resume(p) { const g = p.make(); let r = g.next(); for (const v of p.got) r = g.next(v); return { g, r }; }
function step(state, i) {   // one op of process i, on a copy of the state
  const procs = state.procs.map(p => Object.assign({}, p, { got: p.got.slice() })), p = procs[i];
  restore(state.sheet); const { r } = resume(p); const v = exec(r.value); p.got.push(v);
  const g2 = resume(p).r; if (g2.done) { p.done = true; p.out = g2.value; }
  return { sheet: snap(), procs, trace: state.trace.concat(p.name + ':' + (r.value.op === 'read' ? 'read ' + r.value.tab : r.value.op === 'engine' ? 'engine check' : r.value.op + ' ' + r.value.tab + (r.value.values ? ' ' + JSON.stringify(r.value.values[0]).slice(0, 40) : ''))) };
}
function sequential(procs) { let s = { sheet: snap0, procs: procs.map(p => Object.assign({}, p, { got: [] })), trace: [] }; for (let i = 0; i < s.procs.length; i++) while (!s.procs[i].done) s = step(s, i); return s; }

const engine = () => proc('engine', function* () { yield { op: 'engine' }; return 'checked'; });
const clockOf = off => { let n = 0; return () => NOW + off + (n++) * 20000; };
const wake = (id, o) => proc('wake', () => dispatch(id, N, clockOf(0), true, o));
const hourly = (id, o) => proc('hourly', () => dispatch(id, N, clockOf(60000), false, o));
// the Gmail kind: the revision is a reply in the lender's thread (create_draft with replyToMessageId), not a Check-in row
const GM = { kind: 'gmail', thread: 't-lender', reply: 'm-1', to: 'lender@example.invalid', cc: '', subject: 'Re: Appraisal',
  body: 'Hi there, just checking in: has the appraisal been ordered, and is there a visit date yet?\nThank you!\nChris' };
const GMdie = Object.assign({}, GM, { die: 'afterDraft' });
const snap0 = snap();

// what the Sheet ends with
function verdict(s) {
  restore(s.sheet);
  const shadow = book.getSheetByName('TC shadow').getDataRange().getDisplayValues().slice(1), todo = book.getSheetByName('To do').getDataRange().getDisplayValues().slice(1);
  const fb = book.getSheetByName('TC feedback').getRange('A1:F').getDisplayValues().slice(1);
  const revised = shadow.filter(r => /\(revised per Chris\)$/.test(r[2]));
  const gm = book.getSheetByName('_gmail').getDataRange().getDisplayValues().slice(1), drafts = gm.filter(r => r[1] === 'draft' && r[8] !== 'Chris').length;
  const decisions = shadow.filter(r => /^Decision for Chris/.test(r[2])).length;
  const mine = todo.filter(r => /^tc\|fb:3:/.test(r[4]));
  const open = mine.filter(r => !/^(done|backed off)/i.test(String(r[5]).trim()));
  // each screen's own read, as it loads it: the Office 'TC feedback'!A1:F and 'To do'!A1:H without the header (loadSheet), the Desk A2:F and A2:H (liveLoad)
  const rng = (r, a) => { const v = book.getRange(r).getDisplayValues(); while (v.length && !v[v.length - 1].some(x => x !== '')) v.pop(); return a ? v.slice(1) : v; };
  const office = ChangeIt.state(rng("'TC feedback'!A1:F", 1), rng("'To do'!A1:H", 1).filter(r => /^tc\|fb:/.test(r[4] || '')), KEY, NOW + 3600e3);
  const desk = ChangeIt.state(rng("'TC feedback'!A2:F"), rng("'To do'!A2:H").filter(x => /^tc\|fb:/.test(x[4] || '')), KEY, NOW + 3600e3);
  return { revised: revised.length, drafts, decisions, rows: mine.length, open: open.length, office: office && office.key, desk: desk && desk.key, outs: s.procs.map(p => p.name + '=' + p.out).join(' '), todo: mine };
}
const results = []; let failed = 0;
function check(ok, what) { console.log((ok ? 'ok   ' : 'FAIL ') + what); results.push(ok); if (!ok) failed++; }
const good = v => v.revised === 1 && v.open === 0 && v.office === 'ready' && v.desk === 'ready';
const goodG = v => good(v) && v.drafts === 1;
const line = v => 'revised rows ' + v.revised + ', TC drafts ' + v.drafts + ', To do rows for the note ' + v.rows + ' (open ' + v.open + '), Office ' + v.office + ', Desk ' + v.desk + ' · ' + v.outs;

console.log('Change it rehearsal · engine ' + require('path').relative(process.cwd(), CODE) + ' · TZ ' + (process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone));
console.log('\n1. The wake first (before the engine has queued anything), then the 15-minute check, then the hourly run');
let v = verdict(sequential([wake('run-wake'), engine(), hourly('run-hourly')])); check(good(v), line(v));
console.log('   To do rows: ' + v.todo.map(r => '[' + r[3] + ' | ' + r[5] + ' | ' + r[7] + ']').join(' '));
console.log('\n2. No wake (the Office outside Claude): the 15-minute check, the hourly run, then a late wake anyway');
v = verdict(sequential([engine(), hourly('run-hourly'), wake('run-late')])); check(good(v), line(v));
const startAt = (sheet, procs) => ({ sheet, procs: procs.map(p => Object.assign({}, p, { got: [] })), trace: [] });
// a leaf with a To do row still waiting (the hourly run ended "Quiet" before the engine queued it): the next hourly run must only mark it
function settle(s, o, off) { let x = verdict(s); if (!x.open) return { x, next: false };
  let t = { sheet: s.sheet, procs: s.procs.concat([Object.assign(proc('hourly', () => dispatch('run-next', N, clockOf(off || 60000), false, o)), { got: [] })]), trace: s.trace }; const i = t.procs.length - 1;
  while (!t.procs[i].done) t = step(t, i); return { x: verdict(t), next: true }; }
// Every order of the processes' steps. Orders that reach the same Sheet with the same knowledge in each run are the same from there
// on, so each such state is worked out once and its count of orders added up (the totals are exact, not a sample).
const crypto = require('crypto'), hash = x => crypto.createHash('sha1').update(JSON.stringify(x)).digest('hex');
function every(st, ok, finish) { ok = ok || good; finish = finish || settle; const memo = new Map(); let states = 0;
  const go = s => { const key = hash([s.sheet, s.procs.map(p => [p.got, p.done])]); if (memo.has(key)) return memo.get(key); states++;
    const live = s.procs.map((p, i) => p.done ? -1 : i).filter(i => i >= 0); let res;
    if (!live.length) { const r = finish(s), okk = ok(r.x); res = { n: 1, bad: okk ? 0 : 1, next: r.next ? 1 : 0, tally: { [r.x.outs]: 1 }, eg: okk ? null : { x: r.x, trace: s.trace } }; }
    else { res = { n: 0, bad: 0, next: 0, tally: {}, eg: null };
      live.forEach(i => { const c = go(step(s, i)); res.n += c.n; res.bad += c.bad; res.next += c.next; res.eg = res.eg || c.eg; Object.keys(c.tally).forEach(k => { res.tally[k] = (res.tally[k] || 0) + c.tally[k]; }); }); }
    memo.set(key, res); return res; };
  const r = go(st);
  check(!r.bad, r.n + ' orders tried (' + states + ' distinct states): ' + (r.n - r.bad) + ' end with exactly one revised row' + (ok === goodG ? ' and exactly one TC draft in Gmail' : '') + ', no To do row open, Office and Desk both Ready' +
    (r.next ? ' (' + r.next + ' of them once the next hourly run marks the engine\'s late row "Already done", with no rewrite)' : '') +
    (r.eg ? '\n      first bad: ' + line(r.eg.x) + '\n      ' + r.eg.trace.join('\n      ') : ''));
  Object.keys(r.tally).sort((p, q) => r.tally[q] - r.tally[p]).forEach(k => console.log('   ' + r.tally[k] + ' × ' + k));
  return r; }
console.log('\n3. The 15-minute check, then the wake and the hourly run at the same moment: every order of their steps');
const queued = (() => { restore(snap0); exec({ op: 'engine' }); return snap(); })();
every(startAt(queued, [wake('run-wake'), hourly('run-hourly')]));
console.log('\n4. The wake, the hourly run and the 15-minute check all at once: every order of all three');
every(startAt(snap0, [wake('run-wake'), hourly('run-hourly'), engine()]));
// a run that dies: it does its first k steps and never comes back
function dies(s, i, untilOp) { for (;;) { const { r } = resume(s.procs[i]); if (r.done) return s; const hit = untilOp(r.value); s = step(s, i); if (hit) { s.procs[i].done = true; s.procs[i].out = 'died'; return s; } } }
console.log('\n5. The run dies right after making the revised row (before it marks To do); the next hourly run that retakes its rows (dispatch.md: 2 hours)');
let s5 = { sheet: queued, procs: [wake('run-wake')].map(p => Object.assign({}, p, { got: [] })), trace: [] };
s5 = dies(s5, 0, op => op.op === 'append' && op.tab === 'TC shadow');
s5.procs.push(Object.assign(proc('later', () => dispatch('run-later', N, clockOf(3 * 3600e3), false)), { got: [] })); while (!s5.procs[1].done) s5 = step(s5, 1);
v = verdict(s5); check(good(v), line(v) + ' (the "(replaces: ...)" line tells it the rewrite is made)');
for (const [label, from, eng] of [['before the 15-minute check queued anything', snap0, 1], ['after the engine queued its row', queued, 1], ['and the 15-minute check is off', snap0, 0]]) {
console.log('\n6. The run dies right after its claim, ' + label + '; the claim goes stale; a run three hours later');
let s6 = { sheet: from, procs: [wake('run-wake')].map(p => Object.assign({}, p, { got: [] })), trace: [] };
s6 = dies(s6, 0, op => op.op === 'append' && op.tab === 'To do');
s6.procs.push(Object.assign(eng ? engine() : proc('engine', function* () { yield { op: 'read', tab: 'To do' }; return 'off'; }), { got: [] })); while (!s6.procs[1].done) s6 = step(s6, 1);
s6.procs.push(Object.assign(proc('later', () => dispatch('run-later', N, clockOf(3 * 3600e3), false)), { got: [] })); while (!s6.procs[2].done) s6 = step(s6, 2);
v = verdict(s6); check(good(v) && v.todo.some(r => /^Backed off: stale/.test(r[5])), line(v) + ' · the dead claim: ' + (v.todo.find(r => /^Backed off/.test(r[5])) || [])[5]);
}
console.log('\n7. Without the claim (the old playbook: rewrite, no To do marks), the same wake then hourly run');
const oldRun = (id, off) => proc(id, function* () { const clock = clockOf(off); const fb = yield { op: 'read', tab: 'TC feedback' }; const todo = yield { op: 'read', tab: 'To do' };
  const waiting = todo.some((r, i) => i && /^tc\|fb:3:/.test(r[4]) && !String(r[5]).trim()); if (id === 'hourly-old' && !waiting) return 'quiet';
  yield { op: 'append', tab: 'TC shadow', values: [ChangeIt.stamp(clock()), HOME, 'Check-in ready: lender · appraisal ordered? (revised per Chris)', '', '', '', '', '', '', '', '', ''] }; return 'rewrote'; });
v = verdict(sequential([oldRun('wake-old', 0), engine(), oldRun('hourly-old', 60000)]));
check(v.revised === 2, 'the old way makes ' + v.revised + ' revised rows (the gap this closes)');

// 8. The rewrite as a Gmail draft (create_draft, replying in the lender's thread). The draft is outside the Sheet, so the boundary that
// matters is: the draft is made, then the run dies before any Sheet write. The claim row (its H names the thread, the message it
// replies to, To, CC, subject and the opening line) is the only receipt; nothing marks the email itself.
const todoOf = sh => { restore(sh); return book.getRange("'To do'!A1:H600").getDisplayValues(); };
const later = (o, off) => Object.assign(proc('later', () => dispatch('run-later', N, clockOf(off || 3 * 3600e3), false, o)), { got: [] });
const runTo = (s, p) => { s = Object.assign({}, s, { procs: s.procs.concat([p]) }); const i = s.procs.length - 1; while (!s.procs[i].done) s = step(s, i); return s; };
const gmEnd = s => settle(runTo(s, later(GM)), GM, 3 * 3600e3 + 600000);   // every leaf: a run three hours later (the dead claim is stale), then the next hourly
console.log('\n8a. Gmail kind: the wake, the 15-minute check, the hourly run, one after another');
v = verdict(sequential([wake('run-wake', GM), engine(), hourly('run-hourly', GM)])); check(goodG(v), line(v));
console.log('\n8b. Gmail kind: the wake, the hourly run and the 15-minute check all at once: every order');
every(startAt(snap0, [wake('run-wake', GM), hourly('run-hourly', GM), engine()]), goodG);
console.log('\n8c. Gmail kind: the wake makes its draft, then dies before any Sheet write; with the hourly run and the 15-minute check in every order, then a run three hours later');
const r8 = every(startAt(snap0, [wake('run-wake', GMdie), hourly('run-hourly', GM), engine()]), goodG, gmEnd);
check(Object.keys(r8.tally).filter(k => /wake=died/.test(k)).every(k => /later=adopted/.test(k)) && Object.keys(r8.tally).some(k => /wake=died/.test(k)), 'in the orders where the wake died after drafting, the later run adopted its draft (no second draft)');
// the same death, then something else lands in the thread before the later run: it can't tell, so it asks Chris and makes nothing
const died = (() => { let x = startAt(snap0, [wake('run-wake', GMdie)]); while (!x.procs[0].done) x = step(x, 0); return x; })();
const gmailRow = vals => { restore(died.sheet); book.getSheetByName('_gmail').appendRow(vals); return Object.assign({}, died, { sheet: snap() }); };
const at = ChangeIt.stamp(NOW + 30 * 60000);   // half an hour after the claim
for (const [label, s0] of [
  ['Chris writes his own reply draft in the thread (same To and subject, his own words)', gmailRow(['draft-c', 'draft', 't-lender', 'lender@example.invalid', '', 'Re: Appraisal', 'Quick one: any update on the appraisal?', at, 'Chris'])],
  ['Chris sends a message in the thread himself', gmailRow(['sent-c', 'sent', 't-lender', 'lender@example.invalid', '', 'Re: Appraisal', 'Any news on the appraisal?', at, 'Chris'])]]) {
  console.log('\n8d. Gmail kind: the wake drafts and dies; then ' + label + '; a run three hours later, then a late wake');
  let x = runTo(s0, later(GM)); const a = verdict(x);
  restore(x.sheet); const q = step0(book.getRange("'To do'!A1:H600").getDisplayValues(), NOW + 3 * 3600e3 + 600000, false);
  x = runTo(x, Object.assign(proc('wake', () => dispatch('run-wake2', N, clockOf(3 * 3600e3 + 900000), true, GM)), { got: [] })); const b = verdict(x);
  check(a.drafts === 1 && a.decisions === 1 && a.revised === 0 && a.todo.every(r => /^(Backed off|Waiting: check the thread)/.test(r[5])) && q === 'Quiet.' && b.drafts === 1 && b.decisions === 1 && a.office === 'failed' && a.desk === 'failed',
    'TC drafts ' + b.drafts + ', Decision rows for Chris ' + a.decisions + ', Office and Desk ' + a.office + '/' + a.desk + ' ("Stopped": ' + ChangeIt.state(book.getRange("'TC feedback'!A2:F").getDisplayValues().filter(r => r.join('')), book.getRange("'To do'!A2:H").getDisplayValues().filter(r => /^tc\|fb:/.test(r[4])), KEY, NOW + 4 * 3600e3).text + ')' + ', revised rows ' + a.revised + ' · ' + a.outs + ' · the next hourly check: ' + q + ' · a late wake: ' + x.procs[x.procs.length - 1].out + ' · To do: ' + a.todo.map(r => r[5]).join(' | '));
}
console.log('\n8e. Gmail kind: the wake dies right after its claim (before create_draft); a run three hours later finds no draft and makes one');
const claimed = dies({ sheet: snap0, procs: [wake('run-wake', GM)].map(p => Object.assign({}, p, { got: [] })), trace: [] }, 0, op => op.op === 'append' && op.tab === 'To do');
{ const x = runTo(claimed, later(GM)); v = verdict(x); check(goodG(v), line(v)); }
console.log('\n8f. Gmail kind: the wake dies after its claim, before create_draft; Chris then writes his own reply in the thread with the same greeting; a run three hours later');
{ restore(claimed.sheet); book.getSheetByName('_gmail').appendRow(['draft-c', 'draft', 't-lender', 'lender@example.invalid', '', 'Re: Appraisal', 'Hi there, any update?', at, 'Chris']);
  const x = runTo(Object.assign({}, claimed, { sheet: snap() }), later(GM)), w = verdict(x);
  check(w.drafts === 0 && w.decisions === 1 && w.revised === 0 && x.procs[1].out === 'asked Chris', 'his draft is not adopted as the rewrite (it does not open with the claim\'s 100 characters): TC drafts ' + w.drafts + ', Decision rows ' + w.decisions + ', revised rows ' + w.revised + ' · ' + w.outs); }
console.log('\n8g. Two runs three hours after the wake drafted and died, in every order (one of them backs the dead claim off before the other looks)');
every(startAt(died.sheet, [later(GM), Object.assign(proc('later2', () => dispatch('run-later2', N, clockOf(3 * 3600e3 + 30000), false, GM)), { got: [] })]), goodG);
console.log('\n8h. The wake drafts and dies; a later run backs the dead claim off, then dies too before it looks in Gmail; a third run three hours after that');
{ let x = Object.assign({}, died, { procs: died.procs.concat([later(GM)]) }); x = dies(x, 1, op => op.op === 'set' && /stale/.test(op.values[0]));
  x = runTo(x, Object.assign(proc('third', () => dispatch('run-third', N, clockOf(6 * 3600e3), false, GM)), { got: [] })); v = verdict(x); check(goodG(v) && /third=adopted/.test(v.outs), line(v)); }
console.log('\n8i. A new email, not a reply (no thread yet): the wake drafts and dies, with the hourly run and the 15-minute check in every order, then a run three hours later');
{ const NEW = Object.assign({}, GM, { thread: '', reply: '', subject: 'Appraisal and visit date' }), NEWdie = Object.assign({}, NEW, { die: 'afterDraft' });
  const r = every(startAt(snap0, [wake('run-wake', NEWdie), hourly('run-hourly', NEW), engine()]), goodG, s => settle(runTo(s, later(NEW)), NEW, 3 * 3600e3 + 600000));
  check(Object.keys(r.tally).filter(k => /wake=died/.test(k)).every(k => /later=adopted/.test(k)), 'where the wake died after drafting, the later run found the draft by its recipients and adopted it'); }

console.log('\n8j. The wake (Gmail kind) drafts and dies; the later run is the Check-in kind: it adopts the draft as a Gmail draft row');
{ const x = runTo(died, later()), w = verdict(x); restore(x.sheet);
  const row = book.getSheetByName('TC shadow').getDataRange().getDisplayValues().find(r => /\(revised per Chris\)$/.test(r[2])) || [];
  check(goodG(w) && /^Gmail draft created/.test(row[2]) && /compose=draft-/.test(row[5]), line(w) + ' · C "' + row[2] + '", F ' + row[5]); }
console.log('\n8k. A live run that stalls just before create_draft (a permission prompt, say) and wakes 2 hours 15 minutes after its claim; another run comes at 2 hours 10 minutes; every order from the stall');
{ // the slow run's clock jumps by 2h15m once it has reached its last check (its k-th clock call)
  let k = 0; { const cnt = { n: 0 }; const g = dispatch('run-slow', N, () => { cnt.n++; return NOW + cnt.n * 20000; }, true, GM); let r = g.next(); restore(snap0);
    while (!(r.value && r.value.why === 'self')) r = g.next(exec(r.value)); k = cnt.n; }
  const slowClock = () => { let n = 0; return () => { n++; return NOW + n * 20000 + (n > k ? 2.25 * 3600e3 : 0); }; };
  const slow = proc('slow', () => dispatch('run-slow', N, slowClock(), true, GM));
  let x = { sheet: snap0, procs: [Object.assign({}, slow, { got: [] })], trace: [] };
  for (;;) { const { r } = resume(x.procs[0]); if (r.value && r.value.why === 'self') break; x = step(x, 0); }   // paused at its own last check
  const over = () => Object.assign(proc('over', () => dispatch('run-over', N, clockOf(2 * 3600e3 + 600000), false, GM)), { got: [] });
  const from = () => ({ sheet: x.sheet, procs: [Object.assign({}, x.procs[0], { got: x.procs[0].got.slice() }), over()], trace: [] });
  every(from(), goodG);
  console.log('   and with no other run before it: the slow run stops on its own, its claim stays "Doing", and the next hourly run takes it over');
  let y = { sheet: x.sheet, procs: [Object.assign({}, x.procs[0], { got: x.procs[0].got.slice() })], trace: [] }; while (!y.procs[0].done) y = step(y, 0);
  const q = step0(todoOf(y.sheet), NOW + 2 * 3600e3 + 900000, false); y = runTo(y, over()); const w = verdict(y);
  check(goodG(w) && y.procs[0].out === 'stopped: too slow' && q === 'go', 'the slow run: ' + y.procs[0].out + ' · the hourly check after 2 hours: ' + q + ' · ' + line(w)); }

// 9. The live hourly check's first step, word for word (tc_change_it.js step0), on 'To do'!A1:H600 of Sheets these runs leave behind
console.log('\n9. The hourly check\'s first step ("Quiet." or go) on a live claim, a claim stalled over 2 hours, and a closed claim');
const claimOnly = dies({ sheet: snap0, procs: [wake('run-wake')].map(p => Object.assign({}, p, { got: [] })), trace: [] }, 0, op => op.op === 'append' && op.tab === 'To do');   // a claim, nothing else
check(step0(todoOf(claimOnly.sheet), NOW + 30 * 60000, false) === 'Quiet.', 'a live claim (30 minutes old), no other row: "Quiet." (the run that holds it is still working)');
check(step0(todoOf(claimOnly.sheet), NOW + 2 * 3600e3 + 120000, false) === 'go', 'the same claim stalled 2 hours 2 minutes: it wakes (Status "Doing", When over 2 hours old)');
{ let x = runTo(claimOnly, Object.assign(proc('hourly', () => dispatch('run-2h', N, clockOf(2 * 3600e3 + 120000), false)), { got: [] })); const w = verdict(x);
  check(good(w) && w.todo.some(r => /^Backed off: stale/.test(r[5])) && x.procs[1].out === 'rewrote', 'that hourly run: dispatch picks the tc job, tc.md backs the stale claim off and makes the one rewrite · ' + line(w) + ' · To do: ' + w.todo.map(r => r[5] + ' (' + r[3] + ')').join(' | '));
  check(step0(todoOf(x.sheet), NOW + 4 * 3600e3, false) === 'Quiet.', 'after it, two hours on: "Quiet." (every row of the note Done or Backed off)'); }
{ const x = sequential([wake('run-wake'), engine(), hourly('run-hourly')]);
  // the engine also queued the pending listing's social and marketing jobs (blank: waiting for their own shifts); this is about the note's rows
  const t = todoOf(x.sheet), others = t.filter((r, i) => i && r.join('') && !/^tc\|fb:/.test(r[4])).map(r => r[1]), mineOnly = t.filter((r, i) => !i || /^tc\|fb:/.test(r[4]));
  check(step0(mineOnly, NOW + 3 * 3600e3, false) === 'Quiet.', 'a closed claim (scenario 1\'s end, three hours on): "Quiet." for the note (its rows: ' + mineOnly.slice(1).map(r => r[3] + ' ' + r[5]).join(', ') +
    '; the whole tab still says go, for the engine\'s other waiting jobs: ' + others.join(', ') + ' -> ' + step0(t, NOW + 3 * 3600e3, false) + ')'); }
console.log('\nRESULT: ' + results.length + ' checks, ' + failed + ' failed · engine checks run: ' + engineCalls);
const out = process.argv.indexOf('--json'); if (out > 0) { const s = sequential([wake('run-wake'), engine(), hourly('run-hourly')]); restore(s.sheet);
  const j = {}; book.order.forEach(nm => { if (book.sheets[nm]) j[nm] = book.sheets[nm].rows.map(r => r.map(x => x instanceof Date ? x.toISOString() : x)); }); fs.writeFileSync(process.argv[out + 1], JSON.stringify({ sheet: j, key: KEY, home: HOME })); }
process.exit(failed ? 1 : 0);
