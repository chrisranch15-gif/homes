// Change it rehearsal (practice only): one note from Chris, acted on by the immediate wake, the hourly run, and both close together,
// against the REAL engine (source/apps-script/Code.gs watch_, its 15-minute check) on a pretend Sheet. The TC runs follow
// source/playbooks/tc.md section 1 "Once only" step by step (practice/tc_change_it.js). Every order of their single reads and
// writes is tried. Each must end with exactly ONE revised row, no To do row left waiting or "Doing", and the card the Office and the
// Desk build from the Sheet (source/app/src/changeit.js) on "Ready".
// Run: node source/practice/rehearse_changeit.js [--json out.json]   (out.json: one final Sheet, for rehearse_changeit.py)
'use strict';
const fs = require('fs');
const { loadEngine, Book } = require('./gas_sim');
const F = require('./fixture');
const ChangeIt = require('../app/src/changeit.js');
const { tcRun, dispatch } = require('./tc_change_it');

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
  d.Listings.push([HOME, 'Bonney Lake (Tehaleh)', 0, 'Pending', 'Practice sellers', '', '', '', '', '']);   // a live deal, so the TC works it
  return d;
}
const book = new Book('P', base());
const E = loadEngine({ books: { P: book }, props: { SHEET_ID: 'P' } });
const snap = () => { const o = {}; book.order.forEach(n => { if (book.sheets[n]) o[n] = structuredClone(book.sheets[n].rows); }); return o; };
const restore = s => { Object.keys(book.sheets).forEach(n => { if (!(n in s)) { delete book.sheets[n]; book.order = book.order.filter(x => x !== n); } });
  Object.keys(s).forEach(n => { if (!book.sheets[n]) book.insertSheet(n); book.sheets[n].rows = structuredClone(s[n]); }); };
let engineCalls = 0;
function exec(op) {
  if (op.op === 'engine') { engineCalls++; E.cache.clear(); E.call('watch_'); return null; }
  const sh = book.getSheetByName(op.tab);
  if (op.op === 'read') return sh.getDataRange().getDisplayValues();
  if (op.op === 'append') { sh.appendRow(op.values); return sh.getLastRow(); }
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
const wake = id => proc('wake', () => dispatch(id, N, clockOf(0), true));
const hourly = id => proc('hourly', () => dispatch(id, N, clockOf(60000), false));
const snap0 = snap();

// what the Sheet ends with
function verdict(s) {
  restore(s.sheet);
  const shadow = book.getSheetByName('TC shadow').getDataRange().getDisplayValues().slice(1), todo = book.getSheetByName('To do').getDataRange().getDisplayValues().slice(1);
  const fb = book.getSheetByName('TC feedback').getRange('A1:F').getDisplayValues().slice(1);
  const revised = shadow.filter(r => /\(revised per Chris\)$/.test(r[2]));
  const mine = todo.filter(r => /^tc\|fb:3:/.test(r[4]));
  const open = mine.filter(r => !/^(done|backed off)/i.test(String(r[5]).trim()));
  // each screen's own read, as it loads it: the Office 'TC feedback'!A1:F and 'To do'!A1:H without the header (loadSheet), the Desk A2:F and A2:H (liveLoad)
  const rng = (r, a) => { const v = book.getRange(r).getDisplayValues(); while (v.length && !v[v.length - 1].some(x => x !== '')) v.pop(); return a ? v.slice(1) : v; };
  const office = ChangeIt.state(rng("'TC feedback'!A1:F", 1), rng("'To do'!A1:H", 1).filter(r => /^tc\|fb:/.test(r[4] || '')), KEY, NOW + 3600e3);
  const desk = ChangeIt.state(rng("'TC feedback'!A2:F"), rng("'To do'!A2:H").filter(x => /^tc\|fb:/.test(x[4] || '')), KEY, NOW + 3600e3);
  return { revised: revised.length, rows: mine.length, open: open.length, office: office && office.key, desk: desk && desk.key, outs: s.procs.map(p => p.name + '=' + p.out).join(' '), todo: mine };
}
const results = []; let failed = 0;
function check(ok, what) { console.log((ok ? 'ok   ' : 'FAIL ') + what); results.push(ok); if (!ok) failed++; }
const good = v => v.revised === 1 && v.open === 0 && v.office === 'ready' && v.desk === 'ready';
const line = v => 'revised rows ' + v.revised + ', To do rows for the note ' + v.rows + ' (open ' + v.open + '), Office ' + v.office + ', Desk ' + v.desk + ' · ' + v.outs;

console.log('Change it rehearsal · engine ' + require('path').relative(process.cwd(), require.resolve('../apps-script/Code.gs')) + ' · TZ ' + (process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone));
console.log('\n1. The wake first (before the engine has queued anything), then the 15-minute check, then the hourly run');
let v = verdict(sequential([wake('run-wake'), engine(), hourly('run-hourly')])); check(good(v), line(v));
console.log('   To do rows: ' + v.todo.map(r => '[' + r[3] + ' | ' + r[5] + ' | ' + r[7] + ']').join(' '));
console.log('\n2. No wake (the Office outside Claude): the 15-minute check, the hourly run, then a late wake anyway');
v = verdict(sequential([engine(), hourly('run-hourly'), wake('run-late')])); check(good(v), line(v));
const startAt = (sheet, procs) => ({ sheet, procs: procs.map(p => Object.assign({}, p, { got: [] })), trace: [] });
// a leaf with a To do row still waiting (the hourly run ended "Quiet" before the engine queued it): the next hourly run must only mark it
function settle(s) { let x = verdict(s); if (!x.open) return { x, next: false };
  let t = { sheet: s.sheet, procs: s.procs.concat([Object.assign(hourly('run-next'), { got: [] })]), trace: s.trace }; const i = t.procs.length - 1;
  while (!t.procs[i].done) t = step(t, i); return { x: verdict(t), next: true }; }
// Every order of the processes' steps. Orders that reach the same Sheet with the same knowledge in each run are the same from there
// on, so each such state is worked out once and its count of orders added up (the totals are exact, not a sample).
const crypto = require('crypto'), hash = x => crypto.createHash('sha1').update(JSON.stringify(x)).digest('hex');
function every(st) { const memo = new Map(); let states = 0;
  const go = s => { const key = hash([s.sheet, s.procs.map(p => [p.got, p.done])]); if (memo.has(key)) return memo.get(key); states++;
    const live = s.procs.map((p, i) => p.done ? -1 : i).filter(i => i >= 0); let res;
    if (!live.length) { const r = settle(s), ok = good(r.x); res = { n: 1, bad: ok ? 0 : 1, next: r.next ? 1 : 0, tally: { [r.x.outs]: 1 }, eg: ok ? null : { x: r.x, trace: s.trace } }; }
    else { res = { n: 0, bad: 0, next: 0, tally: {}, eg: null };
      live.forEach(i => { const c = go(step(s, i)); res.n += c.n; res.bad += c.bad; res.next += c.next; res.eg = res.eg || c.eg; Object.keys(c.tally).forEach(k => { res.tally[k] = (res.tally[k] || 0) + c.tally[k]; }); }); }
    memo.set(key, res); return res; };
  const r = go(st);
  check(!r.bad, r.n + ' orders tried (' + states + ' distinct states): ' + (r.n - r.bad) + ' end with exactly one revised row, no To do row open, Office and Desk both Ready' +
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
console.log('\nRESULT: ' + results.length + ' checks, ' + failed + ' failed · engine checks run: ' + engineCalls);
const out = process.argv.indexOf('--json'); if (out > 0) { const s = sequential([wake('run-wake'), engine(), hourly('run-hourly')]); restore(s.sheet);
  const j = {}; book.order.forEach(nm => { if (book.sheets[nm]) j[nm] = book.sheets[nm].rows.map(r => r.map(x => x instanceof Date ? x.toISOString() : x)); }); fs.writeFileSync(process.argv[out + 1], JSON.stringify({ sheet: j, key: KEY, home: HOME })); }
process.exit(failed ? 1 : 0);
