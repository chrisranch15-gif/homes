// Test: the engine's health check (Code.gs healthFindings_), with times read as Pacific by the caller. Review round 1 cases included.
const fs = require('fs'), path = require('path'), src = fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8');
const grab = n => { const i = src.indexOf('function ' + n + '('); let d = 0; for (let k = src.indexOf('{', i); k < src.length; k++) { if (src[k] === '{') d++; if (src[k] === '}' && !--d) return src.slice(i, k + 1); } };
const H = new Function(grab('healthFindings_') + 'return healthFindings_;')();
const fail = m => { console.error('FAIL:', m); process.exit(1); };
// Pacific in December is UTC-8: "2026-12-02 14:00" Pacific = 22:00 UTC.
const toMs = v => { const m = /^'?(\d{4})-(\d{2})-(\d{2}) (\d{1,2}):(\d{2})$/.exec(String(v || '').trim()); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 8, +m[5]) : null; };
const at = s => toMs(s), head = ['When', 'Job', 'Address', 'Why', 'Ref', 'Status', 'Done at', 'Note'];
const run = (rows, now) => H([head].concat(rows), toMs, at(now), +now.slice(11, 13), at(now.slice(0, 10) + ' 08:00'));
const has = (f, k) => f.some(x => x.key === k);
if (!has(run([['2026-12-02 10:30', 'tc', 'x', 'New email', 'r1', '']], '2026-12-02 14:00'), 'queue')) fail('work waiting 3.5 h in work hours is flagged');
if (run([['2026-12-02 13:00', 'tc', 'x', 'New email', 'r1', '']], '2026-12-02 14:00').length) fail('1 h wait is normal');
if (has(run([['2026-12-02 17:30', 'tc', 'x', 'New email', 'r1', '']], '2026-12-02 21:00'), 'queue')) fail('after hours the queue may wait');
if (has(run([['2026-12-01 22:00', 'seller-question', 'x', 'q', 'r1', '']], '2026-12-02 09:30'), 'queue')) fail('an overnight seller question is not late at 9:30 (its clock starts at 8)');
if (!has(run([['2026-12-01 22:00', 'seller-question', 'x', 'q', 'r1', '']], '2026-12-02 11:00'), 'queue')) fail('a seller question still waiting at 11 is flagged');
if (!has(run([['2026-12-02 06:00', 'paperwork', 'x', 'Signed', 'r1', 'Doing', '2026-12-02 10:00']], '2026-12-02 14:00'), 'stuck')) fail('claimed 4 h ago and still Doing is flagged');
if (has(run([['2026-12-01 06:00', 'paperwork', 'x', 'Signed', 'r1', 'Doing', '2026-12-02 13:30']], '2026-12-02 14:00'), 'stuck')) fail('old work just claimed is not flagged (age is from the claim)');
if (!has(run([['soon', 'tc', 'x', 'New email', 'r1', '']], '2026-12-02 14:00'), 'time')) fail('an unreadable time is flagged, not counted as zero');
if (!has(run([['2026-12-02 06:00', 'tc', 'x', 'y', 'r1', 'Doing', '']], '2026-12-02 14:00'), 'time')) fail('Doing with no claim time is flagged');
if (run([['2026-12-02 09:00', 'tc', 'x', 'Deadline check', 'r1', 'Done', '2026-12-02 09:20']], '2026-12-02 14:00').length) fail('finished work is fine');
if (run([[], ['', '', '', '', '', '']], '2026-12-02 14:00').length) fail('blank rows are ignored');
// Alerts are marked sent only after the row is written (health_ source order).
const h = src.slice(src.indexOf('function health_('), src.indexOf('function health_(') + 3000);
if (h.indexOf('sh.appendRow(') > h.indexOf("props.setProperty(once")) fail('the once-a-day mark is set only after the alert row is written');
if (h.indexOf("hb.getRange(row, 5)") < h.indexOf('healthFindings_(')) fail('health ok is stamped only after the check');
console.log('PASS: health check (Pacific times, claim age, seller-question window, bad times, alert written before marked)');
