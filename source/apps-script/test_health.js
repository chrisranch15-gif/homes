// Test: the engine's health check (Code.gs, the Health section), run as written with small stand-ins for the Sheet, properties and lock.
// Review rounds 1 and 2: incidents alert once each, marks only after the row reads back, ambiguous appends never duplicate, DST-correct times.
const fs = require('fs'), path = require('path'), src = fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8');
const grab = n => { const i = src.indexOf('function ' + n + '('); if (i < 0) throw new Error('missing ' + n); let d = 0; for (let k = src.indexOf('{', i); k < src.length; k++) { if (src[k] === '{') d++; if (src[k] === '}' && !--d) return src.slice(i, k + 1); } };
const names = ['ptOffsetH_', 'ptMs_', 'ptParts_', 'healthMs_', 'healthHash_', 'healthFindings_', 'healthText_', 'healthAlert_', 'health_'];
const load = env => new Function(...Object.keys(env), names.map(grab).join('\n') + '\nreturn {' + names.join(',') + '};')(...Object.values(env));
const E = load({ Utilities: null, PropertiesService: null, LockService: null, tab_: null });
let n = 0; const ok = (c, m) => { n++; if (!c) { console.error('FAIL:', m); process.exit(1); } };
const U = (y, mo, d, h, mi) => Date.UTC(y, mo - 1, d, h, mi || 0);

// --- Pacific times, both DST switches (2026: March 8 and November 1) ---
ok(E.ptMs_(2026, 12, 2, 14, 0) === U(2026, 12, 2, 22), 'December is UTC-8');
ok(E.ptMs_(2026, 7, 1, 14, 0) === U(2026, 7, 1, 21), 'July is UTC-7');
ok(E.ptMs_(2026, 3, 8, 1, 30) === U(2026, 3, 8, 9, 30), 'March 8, 1:30 AM is still PST');
ok(E.ptMs_(2026, 3, 8, 3, 30) === U(2026, 3, 8, 10, 30), 'March 8, 3:30 AM is PDT');
ok(E.ptMs_(2026, 3, 7, 23, 0) === U(2026, 3, 8, 7), 'the night before spring-forward is PST');
ok(E.ptMs_(2026, 11, 1, 0, 30) === U(2026, 11, 1, 7, 30), 'November 1, 12:30 AM is still PDT');
ok(E.ptMs_(2026, 11, 1, 2, 30) === U(2026, 11, 1, 10, 30), 'November 1, 2:30 AM is PST');
ok(E.ptMs_(2026, 11, 2, 9, 0) === U(2026, 11, 2, 17), 'the day after fall-back is PST');
ok(E.ptParts_(U(2026, 3, 8, 10)).h === 3 && E.ptParts_(U(2026, 3, 8, 9, 59)).h === 1, 'the clock jumps 1:59 to 3:00 at spring-forward');
ok(E.ptParts_(U(2026, 11, 1, 8, 59)).h === 1 && E.ptParts_(U(2026, 11, 1, 9)).h === 1, 'the clock repeats 1 AM at fall-back');
ok(E.ptParts_(U(2027, 3, 14, 10)).h === 3 && E.ptParts_(U(2027, 3, 14, 9, 59)).h === 1, '2027 spring-forward (March 14)');
for (const [y, mo, d, h, mi] of [[2026, 1, 15, 9, 5], [2026, 3, 8, 4, 0], [2026, 6, 30, 23, 59], [2026, 11, 1, 3, 0], [2026, 12, 31, 0, 0]]) {
  const p = E.ptParts_(E.ptMs_(y, mo, d, h, mi)); ok(p.y === y && p.mo === mo && p.d === d && p.h === h && p.mi === mi, 'round trip ' + [y, mo, d, h, mi].join('-')); }

// --- Reading a cell's time ---
const NOW = E.ptMs_(2026, 12, 2, 14, 0);
ok(E.healthMs_('2026-12-02 10:00', NOW) === E.ptMs_(2026, 12, 2, 10, 0), 'older Pacific text still reads');
ok(E.healthMs_("'2026-12-02 10:00", NOW) === E.ptMs_(2026, 12, 2, 10, 0), 'a leading apostrophe is ignored');
ok(E.healthMs_(String(NOW - 36e5), NOW) === NOW - 36e5 && E.healthMs_(NOW - 36e5, NOW) === NOW - 36e5, 'epoch ms as text or number');
ok(E.healthMs_('2026-12-02T21:00:00Z', NOW) === U(2026, 12, 2, 21), 'ISO with Z');
ok(E.healthMs_(new Date(NOW - 6e4), NOW) === NOW - 6e4, 'a Sheets date');
ok(E.healthMs_(String(NOW + 2 * 36e5), NOW) === null, 'two hours in the future is unknown');
ok(E.healthMs_(String(NOW + 2 * 60e3), NOW) === NOW + 2 * 60e3, 'a couple of minutes of clock skew is fine');
ok(E.healthMs_('2026-02-30 10:00', NOW) === null && E.healthMs_('2026-12-02 25:00', NOW) === null && E.healthMs_('2026-13-02 10:00', NOW) === null, 'impossible dates are unknown');
ok(E.healthMs_('soon', NOW) === null && E.healthMs_('', NOW) === null && E.healthMs_(null, NOW) === null && E.healthMs_(new Date('x'), NOW) === null, 'unreadable is unknown');

// --- Findings ---
const head = ['When', 'Job', 'Address', 'Why', 'Ref', 'Status', 'Done at', 'Note'];
const pt = s => { const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(s); return E.ptMs_(+m[1], +m[2], +m[3], +m[4], +m[5]); };
const run = (rows, now) => E.healthFindings_([head].concat(rows), pt(now));
const has = (f, k) => f.some(x => x.key === k);
ok(has(run([['2026-12-02 10:30', 'tc', 'x', 'Your note', 'r1', '']], '2026-12-02 14:00'), 'queue'), 'ordinary work waiting 3.5 h in work hours is flagged');
ok(!run([['2026-12-02 12:00', 'tc', 'x', 'Your note', 'r1', '']], '2026-12-02 14:00').length, 'ordinary work waiting 2 h is normal');
ok(!has(run([['2026-12-02 17:30', 'tc', 'x', 'Your note', 'r1', '']], '2026-12-02 21:00'), 'queue'), 'after 8 PM ordinary work may wait');
ok(has(run([['2026-12-02 12:00', 'tc', 'x', 'New email from title', 'r1', '']], '2026-12-02 14:00'), 'urgent'), 'deal mail waiting 2 h is late (urgent threshold)');
ok(!has(run([['2026-12-02 12:00', 'tc', 'x', 'New email from title', 'r1', '']], '2026-12-02 14:00'), 'queue'), 'deal mail is not also counted as ordinary');
ok(has(run([['2026-12-02 19:00', 'inbox', 'x', 'Mutual acceptance', 'r1', '']], '2026-12-02 21:00'), 'urgent'), 'deal mail is watched until 10 PM');
ok(!run([['2026-12-02 13:00', 'inbox', 'x', 'y', 'r1', '']], '2026-12-02 14:00').length, 'deal mail waiting 1 h is normal');
ok(!has(run([['2026-12-01 22:00', 'seller-question', 'x', 'q', 'r1', '']], '2026-12-02 09:30'), 'queue'), 'an overnight seller question is not late at 9:30 (its clock starts at 8)');
ok(has(run([['2026-12-01 22:00', 'seller-question', 'x', 'q', 'r1', '']], '2026-12-02 11:00'), 'queue'), 'a seller question still waiting at 11 is flagged');
ok(has(run([['2026-12-02 06:00', 'paperwork', 'x', 'Signed', 'r1', 'Doing', String(pt('2026-12-02 10:00'))]], '2026-12-02 14:00'), 'stuck'), 'claimed 4 h ago (epoch ms) and still Doing is flagged');
ok(has(run([['2026-12-02 06:00', 'paperwork', 'x', 'Signed', 'r1', 'Doing', '2026-12-02 10:00']], '2026-12-02 14:00'), 'stuck'), 'older Pacific claim text still works');
ok(!has(run([['2026-12-01 06:00', 'paperwork', 'x', 'Signed', 'r1', 'Doing', '2026-12-02 13:30']], '2026-12-02 14:00'), 'stuck'), 'old work just claimed is not flagged (age is from the claim)');
ok(has(run([['2026-11-01 00:00', 'paperwork', 'x', 'S', 'r1', 'Doing', '2026-11-01 00:30']], '2026-11-01 03:00'), 'stuck'), 'fall-back: 12:30 PDT to 3:00 PST is 3.5 real hours');
ok(!has(run([['2026-03-08 00:00', 'paperwork', 'x', 'S', 'r1', 'Doing', '2026-03-08 00:30']], '2026-03-08 03:45'), 'stuck'), 'spring-forward: 12:30 PST to 3:45 PDT is only 2.25 real hours');
ok(has(run([['2026-03-08 06:30', 'tc', 'x', 'Your note', 'r1', '']], '2026-03-08 09:45'), 'queue'), 'queue age after spring-forward');
ok(has(run([['soon', 'tc', 'x', 'Your note', 'r1', '']], '2026-12-02 14:00'), 'time'), 'an unreadable time is flagged, not counted as zero');
ok(has(run([['2026-12-02 06:00', 'tc', 'x', 'y', 'r1', 'Doing', '']], '2026-12-02 14:00'), 'time'), 'Doing with no claim time is flagged');
ok(has(run([['2026-12-02 06:00', 'tc', 'x', 'y', 'r1', 'Doing', String(pt('2026-12-02 18:00'))]], '2026-12-02 14:00'), 'time'), 'a claim time in the future is flagged');
ok(!run([['2026-12-02 09:00', 'tc', 'x', 'Deadline check', 'r1', 'Done', '2026-12-02 09:20']], '2026-12-02 14:00').length, 'finished work is fine');
ok(!run([[], ['', '', '', '', '', '']], '2026-12-02 14:00').length, 'blank rows are ignored');
const a = run([['2026-12-02 06:00', 'tc', 'x', 'y', 'tc|a', 'Doing', '2026-12-02 09:00'], ['2026-12-02 06:00', 'tc', 'x', 'y', 'tc|b', 'Doing', '2026-12-02 09:00']], '2026-12-02 14:00');
ok(a.length === 2 && a[0].id !== a[1].id, 'two stuck jobs are two incidents');
ok(run([['2026-12-02 06:00', 'tc', 'x', 'y', 'tc|a', 'Doing', '2026-12-02 09:00']], '2026-12-02 15:00')[0].id === a[0].id, 'the same stuck job keeps its id');
ok(run([['2026-12-02 06:00', 'tc', 'x', 'y', 'tc|a', 'Doing', '2026-12-02 10:00']], '2026-12-02 15:00')[0].id !== a[0].id, 'claimed again later = a new incident');

// --- Alerts: stand-ins for TC shadow and script properties ---
const fakeSheet = () => { const s = { rows: [['Logged', 'Address', 'C', 'D', 'E', 'F', 'G', 'H', 'I']], fail: null, appends: 0,
  appendRow(r) { s.appends++; if (s.fail === 'before') throw new Error('Service unavailable'); s.rows.push(r.slice()); if (s.fail === 'after') throw new Error('Timed out'); },
  getLastRow() { return s.rows.length; },
  getRange(r, c, nr, nc) { return { getValues: () => s.rows.slice(r - 1, r - 1 + nr).map(x => x.slice(c - 1, c - 1 + (nc || 1))) }; } }; return s; };
const fakeProps = () => { const m = {}; return { m, getProperty: k => (k in m ? m[k] : null), setProperty: (k, v) => { m[k] = String(v); }, deleteProperty: k => { delete m[k]; }, getKeys: () => Object.keys(m) }; };
const alerts = s => s.rows.slice(1).filter(r => /^URGENT: System:/.test(r[2]));
const stuck = (ref, claim) => ['2026-12-02 06:00', 'paperwork', 'x', 'Signed', ref, 'Doing', claim];
const pass = (sh, pr, rows, now) => { const t = pt(now); try { return E.healthAlert_(E.healthFindings_([head].concat(rows), t), sh, pr, t, now); } catch (e) { return { err: e.message }; } };
{ const sh = fakeSheet(), pr = fakeProps();
  pass(sh, pr, [stuck('paperwork|a', '2026-12-02 09:00')], '2026-12-02 13:00');
  pass(sh, pr, [stuck('paperwork|a', '2026-12-02 09:00')], '2026-12-02 13:15');
  pass(sh, pr, [stuck('paperwork|a', '2026-12-02 09:00')], '2026-12-02 16:00');
  ok(alerts(sh).length === 1, 'the same incident alerts once, however many passes see it');
  pass(sh, pr, [stuck('paperwork|a', '2026-12-02 09:00'), stuck('paperwork|b', '2026-12-02 12:00')], '2026-12-02 16:15');
  ok(alerts(sh).length === 2, 'a second, different stuck job the same day alerts too');
  ok(/1 job has/.test(alerts(sh)[1][2]), 'the second alert names only the new job');
  pass(sh, pr, [], '2026-12-02 16:30');
  ok(JSON.parse(pr.m.healthOpen).constructor === Object && !Object.keys(JSON.parse(pr.m.healthOpen)).length, 'cleared incidents are recorded as resolved');
  pass(sh, pr, [stuck('paperwork|a', '2026-12-02 09:00')], '2026-12-02 16:45');
  ok(alerts(sh).length === 3, 'an incident that cleared and came back alerts again');
  pass(sh, pr, [stuck('paperwork|a', '2026-12-02 09:00')], '2026-12-02 17:00');
  ok(alerts(sh).length === 3, 'and then once only'); }
{ const sh = fakeSheet(), pr = fakeProps(), rows = [stuck('paperwork|a', '2026-12-02 09:00'), stuck('paperwork|b', '2026-12-02 09:30')];
  pass(sh, pr, rows, '2026-12-02 13:00');
  ok(alerts(sh).length === 1 && /2 jobs have/.test(alerts(sh)[0][2]), 'two new incidents of one kind in one pass share one row'); }
{ const sh = fakeSheet(), pr = fakeProps(), rows = [stuck('paperwork|a', '2026-12-02 09:00')];
  sh.fail = 'before'; const r = pass(sh, pr, rows, '2026-12-02 13:00');
  ok(r.err && /Service unavailable/.test(r.err), 'a failed append is reported, not hidden');
  ok(!/sent/.test(pr.m.healthOpen || ''), 'a failed append leaves no sent mark');
  sh.fail = null; pass(sh, pr, rows, '2026-12-02 13:15');
  ok(alerts(sh).length === 1 && /sent/.test(pr.m.healthOpen), 'the next pass writes the alert');
  pass(sh, pr, rows, '2026-12-02 13:30'); ok(alerts(sh).length === 1, 'then not again'); }
{ const sh = fakeSheet(), pr = fakeProps(), rows = [stuck('paperwork|a', '2026-12-02 09:00')];
  sh.fail = 'after'; const r = pass(sh, pr, rows, '2026-12-02 13:00');
  ok(!r.err || !/sent/.test(JSON.stringify(r)), 'an append that wrote but errored');
  ok(alerts(sh).length === 1, 'its row is there');
  sh.fail = null; const before = sh.appends; pass(sh, pr, rows, '2026-12-02 13:15');
  ok(alerts(sh).length === 1 && sh.appends === before, 'the next pass finds that row and does not append again');
  ok(/sent/.test(pr.m.healthOpen), 'and marks it sent'); }
{ const sh = fakeSheet(), pr = fakeProps(), rows = [stuck('paperwork|a', '2026-12-02 09:00')], lagged = [];
  const real = sh.appendRow; sh.appendRow = r => { sh.appends++; lagged.push(r.slice()); throw new Error('Timed out'); };   // written, but not readable this pass
  const r = pass(sh, pr, rows, '2026-12-02 13:00');
  ok(r.err && !/sent/.test(pr.m.healthOpen) && /pending/.test(pr.m.healthOpen), 'an ambiguous append is not marked sent, only pending');
  sh.appendRow = real; lagged.forEach(x => sh.rows.push(x)); const before = sh.appends;
  pass(sh, pr, rows, '2026-12-02 13:15');
  ok(alerts(sh).length === 1 && sh.appends === before && /sent/.test(pr.m.healthOpen), 'the retry finds the row that did land and does not append again'); }
{ const sh = fakeSheet(), pr = fakeProps(); pr.setProperty('healthOpen', JSON.stringify({ 'stuck:zz': { pending: 'old' } }));
  pass(sh, pr, [], '2026-12-02 13:00'); ok(pr.m.healthOpen === '{}', 'a pending incident that cleared is dropped'); }
{ const pr = fakeProps(), r = E.healthAlert_([], null, pr, NOW, '2026-12-02 14:00'); ok(r.sent === 0, 'no problems and no TC shadow tab is fine'); }
{ const pr = fakeProps(); let thrown = ''; try { E.healthAlert_(run([stuck('p|a', '2026-12-02 09:00')], '2026-12-02 13:00'), null, pr, NOW, 's'); } catch (e) { thrown = e.message; }
  ok(/TC shadow tab missing/.test(thrown), 'a problem with nowhere to write it is an error'); }

// --- health_: the heartbeat row, Health ok only when finished, errors recorded with a time ---
const fakeTab = () => { const t = { rows: [['Job', 'Watch ran', 'Result', 'Expected every', 'Health ok', 'Last error']],
  cell(r, c) { while (t.rows.length < r) t.rows.push([]); return t.rows[r - 1][c - 1]; },
  getRange(r, c, nr, nc) { return { getValue: () => t.cell(r, c), setValue: v => { t.cell(r, c); t.rows[r - 1][c - 1] = v; }, setValues: vs => vs.forEach((row, i) => row.forEach((v, j) => { t.cell(r + i, c + j); t.rows[r - 1 + i][c - 1 + j] = v; })) }; },
  getDataRange() { return { getValues: () => t.rows.map(r => r.slice()) }; }, appendRow(r) { t.rows.push(r.slice()); }, getLastRow() { return t.rows.length; } }; return t; };
const env = (tab, pr, opts) => load({ tab_: () => tab, Utilities: { formatDate: (d) => { const p = E.ptParts_(d.getTime()), z = x => String(x).padStart(2, '0'); return p.y + '-' + z(p.mo) + '-' + z(p.d) + ' ' + z(p.h) + ':' + z(p.mi); } },
  PropertiesService: { getScriptProperties: () => pr }, LockService: { getScriptLock: () => ({ hasLock: () => false, tryLock: () => !opts.busy, releaseLock: () => { } }) } });
const realNow = Date.now;
{ const tab = fakeTab(), pr = fakeProps(), sh = fakeSheet(); pr.setProperty('health|stuck|2026-12-01', '1');
  Date.now = () => pt('2026-12-02 13:00');
  env(tab, pr, {}).health_({ getSheetByName: () => sh }, () => [head, stuck('paperwork|a', '2026-12-02 09:00')]);
  const r = tab.rows[1];
  ok(tab.rows[0][6] === 'Watch ran (ms)' && tab.rows[0][8] === 'Last error (ms)', 'an older Heartbeats tab gets the ms columns');
  ok(r[0] === 'Engine (watch)' && r[6] === "'" + pt('2026-12-02 13:00') && r[7] === "'" + pt('2026-12-02 13:00'), 'Watch ran and Health ok are stamped in UTC ms');
  ok(r[1] === "'2026-12-02 13:00" && r[4] === "'2026-12-02 13:00", 'with a readable Pacific copy');
  ok(/1 open problem/.test(r[2]) && alerts(sh).length === 1, 'result and alert');
  ok(!('health|stuck|2026-12-01' in pr.m), 'first-version marks are cleared');
  sh.fail = 'before'; Date.now = () => pt('2026-12-02 13:15');
  env(tab, pr, {}).health_({ getSheetByName: () => sh }, () => [head, stuck('paperwork|a', '2026-12-02 09:00'), stuck('paperwork|b', '2026-12-02 09:30')]);
  ok(tab.rows[1][7] === "'" + pt('2026-12-02 13:00') && tab.rows[1][6] === "'" + pt('2026-12-02 13:15'), 'a failed check leaves Health ok behind Watch ran');
  ok(tab.rows[1][8] === "'" + pt('2026-12-02 13:15') && /Service unavailable/.test(tab.rows[1][5]) && /^'2026-12-02 13:15 /.test(tab.rows[1][5]), 'and records Last error with its time');
  sh.fail = null; Date.now = () => pt('2026-12-02 13:30');
  env(tab, pr, { busy: true }).health_({ getSheetByName: () => sh }, () => [head]);
  ok(/busy/.test(tab.rows[1][5]) && tab.rows[1][7] === "'" + pt('2026-12-02 13:00'), 'a lock it could not get is an error too, not a pass');
  Date.now = () => pt('2026-12-02 13:45');
  env(tab, pr, {}).health_({ getSheetByName: () => sh }, () => [head]);
  ok(tab.rows[1][7] === "'" + pt('2026-12-02 13:45') && /cleared/.test(tab.rows[1][2]), 'a finished check stamps Health ok again and counts what cleared'); }
{ const tab = fakeTab(), pr = fakeProps(); Date.now = () => pt('2026-12-02 13:00');
  env(tab, pr, {}).health_({ getSheetByName: () => null }, () => { throw new Error('read failed'); });
  ok(/read failed/.test(tab.rows[1][5]) && !tab.rows[1][7], 'a failure before any finished check leaves Health ok blank'); }
Date.now = realNow;
console.log('PASS: health check, ' + n + ' checks (Pacific/DST times, UTC ms stamps, urgent vs ordinary queue, incidents once each, read-back marks, ambiguous appends, Health ok and Last error)');
