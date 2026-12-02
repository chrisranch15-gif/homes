// Test: the engine's health check finds work nobody picked up and shifts that stopped partway (Code.gs healthFindings_).
const fs = require('fs'), path = require('path'), src = fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8');
const grab = n => { const i = src.indexOf('function ' + n + '('); let d = 0; for (let k = src.indexOf('{', i); k < src.length; k++) { if (src[k] === '{') d++; if (src[k] === '}' && !--d) return src.slice(i, k + 1); } };
const H = new Function(grab('healthFindings_') + 'return healthFindings_;')();
const head = ['When', 'Job', 'Address', 'Why', 'Ref', 'Status', 'Done at', 'Note'], now = Date.parse('2026-12-02T14:00:00');
const fail = m => { console.error('FAIL:', m); process.exit(1); };
let f = H([head, ['2026-12-02 10:30', 'tc', 'x', 'New email', 'r1', '']], now, 14);
if (!f.some(x => x.key === 'queue')) fail('work waiting 3.5 hours in work hours is flagged');
f = H([head, ['2026-12-02 13:00', 'tc', 'x', 'New email', 'r1', '']], now, 14);
if (f.length) fail('work waiting 1 hour is normal');
f = H([head, ['2026-12-02 10:30', 'tc', 'x', 'New email', 'r1', '']], now, 22);
if (f.some(x => x.key === 'queue')) fail('after hours the queue may wait');
f = H([head, ['2026-12-02 10:30', 'seller-question', 'x', 'q', 'r1', '']], now, 14);
if (f.length) fail('seller questions held for quiet hours are not stuck work');
f = H([head, ['2026-12-02 09:00', 'paperwork', 'x', 'Signed: Form 21', 'r1', 'Doing']], now, 14);
if (!f.some(x => x.key === 'stuck')) fail('a job in progress for 5 hours is flagged');
f = H([head, ['2026-12-02 09:00', 'tc', 'x', 'Deadline check', 'r1', 'Done']], now, 14);
if (f.length) fail('finished work is fine');
console.log('PASS: health check flags stalled queues and stopped shifts, nothing else');
