// Test for fbRef_ in Code.gs (the Change it Ref pinned to Pacific time, Dec 3, 2026).
// Rows queued before the pin keep their Ref and are never queued twice; old and new Refs both find their To do row on the
// Office and the Desk (source/app/src/changeit.js) and show the same Pacific time, whatever zone this runs in.
// Includes the spring-forward and fall-back days and notes either side of midnight.
// Run: node source/apps-script/test_fb_ref.js   (the Checks workflow runs it; also try TZ=UTC, America/Chicago, Asia/Tokyo)
const fs = require('fs'), path = require('path'), src = fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8');
const ChangeIt = require('../app/src/changeit.js');
const grab = n => { const i = src.indexOf('function ' + n + '('); let d = 0, j = src.indexOf('{', i); for (let k = j; k < src.length; k++) { if (src[k] == '{') d++; if (src[k] == '}') { d--; if (!d) return src.slice(i, k + 1); } } };
// Utilities.formatDate as Apps Script does it (Java patterns), for the few patterns fbRef_ uses
function formatDate(d, tz, pat) {
  const o = {}; new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' }).formatToParts(d).forEach(p => { o[p.type] = p.value; });
  if (o.hour === '24') o.hour = '00';
  const mon = new Intl.DateTimeFormat('en-US', { timeZone: tz, month: 'short' }).format(d);
  const wall = Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour, +o.minute, +o.second), off = Math.round((wall - Math.floor(d.getTime() / 1000) * 1000) / 60000);
  const Z = (off < 0 ? '-' : '+') + String(Math.floor(Math.abs(off) / 60)).padStart(2, '0') + String(Math.abs(off) % 60).padStart(2, '0');
  return pat.replace(/'([^']*)'|yyyy|EEE|MMM|MM|dd|HH|mm|ss|Z/g, (t, lit) => lit !== undefined ? lit : { yyyy: o.year, EEE: o.weekday, MMM: mon, MM: o.month, dd: o.day, HH: o.hour, mm: o.minute, ss: o.second, Z }[t]);
}
global.Utilities = { formatDate };
eval(grab('fbRef_') + ';global.fbRef_=fbRef_;');
const fails = []; let n = 0;
const ok = (c, what) => { n++; if (!c) fails.push(what); };
// a Pacific wall time -> the real moment
const pac = s => ChangeIt.when(s);
// what V8 writes for a Date in a given zone (the old Ref: the date's own text in the script's zone)
function toStringIn(t, tz) { const d = new Date(t), Z = formatDate(d, tz, 'Z'), name = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'long' }).formatToParts(d).find(p => p.type === 'timeZoneName').value;
  return formatDate(d, tz, "EEE MMM dd yyyy HH:mm:ss 'GMT'") + Z + ' (' + name + ')'; }
const CASES = [
  ['an afternoon', '2026-12-03 15:33'],
  ['just before midnight (the next day in UTC)', '2026-12-03 23:59'],
  ['just after midnight', '2026-12-04 00:05'],
  ['the night before spring forward', '2026-03-08 01:59'],
  ['just after spring forward', '2026-03-08 03:30'],
  ['fall back, the first 1:30', '2026-11-01 01:30'],
  ['fall back, after', '2026-11-01 02:15'],
  ['summer (daylight time)', '2026-07-04 12:00'],
];
const zones = ['America/Los_Angeles', 'UTC', 'America/Chicago', 'Asia/Tokyo'];
for (const [label, wall] of CASES) {
  const at = pac(wall), when = new Date(at), row = 7;
  const fresh = fbRef_(row, when, {});
  ok(/^fb:7:\w{3} \w{3} \d{2} \d{4} \d{2}:\d{2}:00 GMT[+-]\d{4}$/.test(fresh) && ChangeIt.stamp(ChangeIt.when(fresh.slice(5))) === wall, label + ': the new Ref is Pacific with its offset (' + fresh + ')');
  ok(fbRef_(row, when, {}) === fbRef_(row, new Date(at), {}), label + ': the new Ref is the same every run');
  // old rows: the Ref the engine wrote before, with the script in each zone, plus a TC run's claim and the text forms
  const olds = zones.map(z => 'tc|fb:7:' + toStringIn(at, z)).concat(['tc|fb:7:' + String(when), 'tc|fb:7:' + (+wall.slice(5, 7)) + '/' + (+wall.slice(8, 10)) + '/' + wall.slice(0, 4) + ' ' + wall.slice(11) + ':00', 'tc|fb:7:' + wall]);
  for (const old of olds) {
    const seen = { [old]: 1, ['tc|fb:70:' + toStringIn(at, 'America/Los_Angeles')]: 1, 'tc|fb:8:x': 1 };
    ok(fbRef_(row, when, seen) === old.slice(3), label + ': an existing To do row ' + old + ' is the same note (no second row)');
    // the Office and the Desk find that row, and show the same Pacific time, whatever zone they run in
    const todo = [['', 'tc', 'a', 'w', old, 'Done', '', '']];
    ok(!!ChangeIt.job(todo, row, at), label + ': the cards find ' + old);
    ok(ChangeIt.clock(ChangeIt.when(old.slice(8)) || 0, at).replace(/^\w{3} \d+, /, '') === ChangeIt.clock(at, at), label + ': ' + old + ' shows as ' + ChangeIt.clock(at, at));
  }
  const newTodo = [['', 'tc', 'a', 'w', 'tc|' + fresh, 'Done', '', '']];
  ok(!!ChangeIt.job(newTodo, row, at), label + ': the cards find the new Ref');
  // a different note (another minute, another row) is never taken for it
  // (the one hour that happens twice, 1-2 AM on the fall-back night, reads as one minute: two notes on one row number that hour can't
  // happen, since a row number is only reused after a row is deleted, so this is accepted and checked as such)
  const twice = ChangeIt.stamp(at) === ChangeIt.stamp(at + 3600e3);
  ok((fbRef_(row, when, { ['tc|fb:7:' + toStringIn(at + 3600e3, 'America/Los_Angeles')]: 1 }) === fresh) !== twice, label + (twice ? ': the repeated hour reads as the same minute (accepted)' : ': a To do row an hour off is another note'));
  ok(fbRef_(row, when, { ['tc|fb:17:' + toStringIn(at, 'America/Los_Angeles')]: 1 }) === fresh, label + ': row 17 is not row 7');
}
// 12-hour display: a TC claim written as the Sheet shows it with AM/PM is the same note
{ const at = pac('2026-12-03 15:33'), w = new Date(at);
  ok(fbRef_(7, w, { 'tc|fb:7:12/3/2026 3:33:00 PM': 1 }) === 'fb:7:12/3/2026 3:33:00 PM', 'a 12-hour claim (3:33 PM) is the same note');
  ok(fbRef_(7, w, { 'tc|fb:7:12/3/2026 3:33:00 AM': 1 }) !== 'fb:7:12/3/2026 3:33:00 AM', '3:33 AM is another note');
  ok(fbRef_(7, pac('2026-12-03 00:10') && new Date(pac('2026-12-03 00:10')), { 'tc|fb:7:12/3/2026 12:10:00 AM': 1 }) === 'fb:7:12/3/2026 12:10:00 AM', '12:10 AM is ten past midnight'); }
// a Sheet set to another zone (another agent's, rule 18): the Ref is written on the Sheet's clock, so the cards, which read the Sheet's
// clock times, still find it, and a claim written from the Sheet's display is the same note
for (const sz of ['America/New_York', 'America/Chicago', 'Asia/Tokyo']) {
  const at = pac('2026-12-03 15:33'), w = new Date(at), shown = formatDate(w, sz, 'MM/dd/yyyy HH:mm:ss').replace(/^0/, '').replace(/\/0/, '/');
  const fresh = fbRef_(7, w, {}, sz), sheetAt = ChangeIt.when(shown);   // the Office and the Desk read the When cell as shown
  ok(!!ChangeIt.job([['', 'tc', 'a', 'w', 'tc|' + fresh, 'Done', '', '']], 7, sheetAt), 'a Sheet in ' + sz + ': the cards find ' + fresh);
  ok(fbRef_(7, w, { ['tc|fb:7:' + shown]: 1 }, sz) === 'fb:7:' + shown, 'a Sheet in ' + sz + ': a claim written as shown (' + shown + ') is the same note');
  ok(fbRef_(7, w, { ['tc|fb:7:' + toStringIn(at, sz)]: 1 }, sz) === 'fb:7:' + toStringIn(at, sz), 'a Sheet and script in ' + sz + ': the old Ref is the same note');
}
// a When the Sheet kept as text stays exactly as before
ok(fbRef_(4, '2026-12-03 15:33', {}) === 'fb:4:2026-12-03 15:33', 'a text When keeps its old Ref');
ok(fbRef_(4, '2026-12-03 15:33', { 'tc|fb:4:12/3/2026 15:33:00': 1 }) === 'fb:4:12/3/2026 15:33:00', 'a text When finds a claim written in the Sheet\'s display form');
const tz = process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone;
if (fails.length) { console.error('FAIL (' + tz + ')\n  ' + fails.join('\n  ')); process.exit(1); }
console.log('PASS (' + tz + '): ' + n + ' checks · the Change it Ref is on the Sheet clock (Pacific); old rows (script in LA, UTC, Chicago or Tokyo, claims, 12-hour and text forms) are never queued twice and show the same time; Sheets in other zones match too');
