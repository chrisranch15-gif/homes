// Test for beacon_ in Code.gs: the hourly task's first step reads only 'To do'!A1:H600 (rows 2-600), so work further down must still
// wake a run. Runs the real engine (practice/gas_sim.js) on a pretend To do tab longer than 600 rows and applies the first step word for
// word (practice/tc_change_it.js step0) to exactly the range it reads.
// Run: node source/apps-script/test_todo_beacon.js   (also try TZ=UTC, America/Chicago, Asia/Tokyo)
'use strict';
const { loadEngine, Book } = require('../practice/gas_sim');
const { step0 } = require('../practice/tc_change_it');
const ChangeIt = require('../app/src/changeit.js');
const fails = []; let n = 0;
const ok = (c, what) => { n++; console.log((c ? 'ok   ' : 'FAIL ') + what); if (!c) fails.push(what); };
const DAY = new Date(ChangeIt.when('2026-12-03 09:00')), NIGHT = new Date(ChangeIt.when('2026-12-03 21:00'));
const at = (t, minAgo) => ChangeIt.stamp(t.getTime() - minAgo * 60000);
const HDR = ['When', 'Job', 'Address', 'Why', 'Ref', 'Status', 'Done at', 'Note'];
// a long queue: rows 2..total, all handled ("Done"), one-hour-old
// beaconAt: the beacon row Chris writes in by hand once (proposals/queue-window.md), E "engine|beacon"
function queue(total, now, beaconAt) {
  const rows = [HDR]; for (let r = 2; r <= total; r++) rows.push(r === beaconAt ? [at(now, 60), 'engine', 'All', 'Work past row 600 (the engine keeps this row)', 'engine|beacon', 'Clear', '', ''] : [at(now, 600), 'marketing', 'Example home', 'job ' + r, 'marketing|x:' + r, 'Done', at(now, 500), 'done']);
  return rows;
}
function engineOn(rows) { const book = new Book('P', { 'To do': rows }); const E = loadEngine({ books: { P: book }, props: { SHEET_ID: 'P' } }); return { book, E, ss: E.call('book_') }; }
const firstStep = (book, now) => step0(book.getRange("'To do'!A1:H600").getDisplayValues(), now.getTime(), false);
const cell = (book, r, c) => book.getSheetByName('To do').getRange(r, c).getDisplayValue();
const set = (book, r, c, v) => book.getSheetByName('To do').getRange(r, c).setValue(v);

console.log('Queue past row 600 · TZ ' + (process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone));
// 1. Under 600 rows: the beacon is appended inside the window, "Clear"
{ const { book, E, ss } = engineOn(queue(120, DAY)); const b = E.call('beacon_', ss, DAY);
  ok(b.placed === 121 && cell(book, 121, 5) === 'engine|beacon' && cell(book, 121, 6) === 'Clear' && firstStep(book, DAY) === 'Quiet.', 'a 120-row queue: beacon appended at row ' + b.placed + ', "Clear"; the first step: ' + firstStep(book, DAY)); }
// 2. Already 700 rows and no beacon: it can't be placed without moving rows, so it isn't; Chris sees it in Checks, once a day
{ const { book, E, ss } = engineOn(queue(700, DAY)); book.insertSheet('Checks'); book.sheets.Checks.rows = [['When', 'Site', 'URL', 'Result', 'Detail']];
  const before = JSON.stringify(book.sheets['To do'].rows); E.call('beacon_', ss, DAY); const b = E.call('beacon_', ss, new Date(DAY.getTime() + 15 * 60000));
  const checks = book.sheets.Checks.rows.slice(1);
  ok(b.placed === 0 && JSON.stringify(book.sheets['To do'].rows) === before && checks.length === 1 && /Needs you/.test(checks[0][3]) && /700 rows/.test(checks[0][4]),
    '700 rows, no beacon: not placed, nothing moved, one "Needs you" line in Checks for the Office (not one per check)'); }
// 3-9. 700 rows with the one empty row the proposal inserts at row 2 (queue idle)
const { book, E, ss } = engineOn(queue(700, DAY, 2));
let b = E.call('beacon_', ss, DAY);
ok(b.row === 2 && cell(book, 2, 6) === 'Clear' && firstStep(book, DAY) === 'Quiet.', '700 rows, all handled, the beacon written in at row 2: "Clear"; the first step: ' + firstStep(book, DAY));
const write = () => JSON.stringify(book.sheets['To do'].rows[1]);
let w0 = write(); E.call('beacon_', ss, new Date(DAY.getTime() + 15 * 60000));
ok(write() === w0, 'the next check, nothing new: the beacon row is not rewritten');
// work past 600: a waiting row at 650
book.getSheetByName('To do').appendRow([at(DAY, 5), 'marketing', 'Example home', 'new job', 'marketing|new', '', '', '']); const r701 = 701;
set(book, 650, 6, ''); set(book, 650, 7, ''); set(book, 650, 8, '');
b = E.call('beacon_', ss, DAY);
ok(cell(book, 2, 6) === '' && /waiting rows 650, 701/.test(cell(book, 2, 8)) && firstStep(book, DAY) === 'go', 'waiting rows at 650 and 701: beacon blank, H "' + cell(book, 2, 8) + '"; the first step: ' + firstStep(book, DAY));
// the run (dispatch.md reads the whole tab) finds them; the beacon itself is never a job
{ const all = book.getSheetByName('To do').getDataRange().getDisplayValues(), found = []; all.forEach((r, i) => { if (i && r[4] !== 'engine|beacon' && !String(r[5]).trim() && r.some(x => x)) found.push(i + 1); });
  ok(JSON.stringify(found) === '[650,701]', 'a run reading the whole tab finds rows ' + found.join(', ') + ' (the beacon skipped)'); }
// stale work past 600: a "Doing" row 3 hours old at 680; a "Doing" row 30 minutes old at 681 (a live shift) does not count
set(book, 680, 6, 'Doing'); set(book, 680, 1, at(DAY, 180)); set(book, 681, 6, 'Doing'); set(book, 681, 1, at(DAY, 30));
E.call('beacon_', ss, DAY);
ok(/stuck on "Doing" over 2 hours: rows 680\./.test(cell(book, 2, 8)) && !/681/.test(cell(book, 2, 8)), 'a stuck row at 680 (3 hours): an actionable alert "' + cell(book, 2, 8) + '"; the live one at 681 is left alone');
// the run handles them: 650 and 701 Done, 680 retaken and Done, 681 finishes
[650, 701, 680, 681].forEach(r => { set(book, r, 6, 'Done'); });
E.call('beacon_', ss, new Date(DAY.getTime() + 15 * 60000));
ok(cell(book, 2, 6) === 'Clear' && firstStep(book, new Date(DAY.getTime() + 3600e3)) === 'Quiet.', 'after the run: "Clear" again; the next hour: ' + firstStep(book, new Date(DAY.getTime() + 3600e3)));
// already answered: "Waiting: ..." past 600 is not work for a run, so no alert and no repeat
set(book, 690, 6, 'Waiting: lender has not confirmed'); w0 = write();
E.call('beacon_', ss, new Date(DAY.getTime() + 30 * 60000)); E.call('beacon_', ss, new Date(DAY.getTime() + 45 * 60000));
ok(cell(book, 2, 6) === 'Clear' && write() === w0 && firstStep(book, new Date(DAY.getTime() + 2 * 3600e3)) === 'Quiet.', 'a row past 600 already answered ("Waiting: ..."): stays "Clear", no rewrite, the first step stays Quiet');
// quiet hours: a seller question past 600 at 9 PM waits for morning, then wakes it
book.getSheetByName('To do').appendRow([at(NIGHT, 5), 'seller-question', 'Example home', 'When is the open house?', 'seller-question|q:9', '', '', '']);
E.call('beacon_', ss, NIGHT);
ok(cell(book, 2, 6) === 'Clear' && firstStep(book, NIGHT) === 'Quiet.', 'a seller question past 600 at 9 PM: "Clear", Quiet (quiet hours, as the first step itself)');
// the edges: written up to 15 minutes before the hourly step reads it, so quiet hours are judged 15 minutes ahead
const EVE = new Date(ChangeIt.when('2026-12-03 19:50')); E.call('beacon_', ss, EVE);
ok(cell(book, 2, 6) === 'Clear' && firstStep(book, new Date(ChangeIt.when('2026-12-03 20:05'))) === 'Quiet.', '7:50 PM (read at 8:05 PM, quiet hours): "Clear", Quiet');
const EARLY = new Date(ChangeIt.when('2026-12-04 07:50')); E.call('beacon_', ss, EARLY);
ok(cell(book, 2, 6) === '' && firstStep(book, new Date(ChangeIt.when('2026-12-04 08:05'))) === 'go', '7:50 AM (read at 8:05 AM): blank, so the 8:05 run takes the question');
const MORNING = new Date(ChangeIt.when('2026-12-04 08:05')); E.call('beacon_', ss, MORNING);
ok(cell(book, 2, 6) === '' && /waiting rows 702/.test(cell(book, 2, 8)) && firstStep(book, MORNING) === 'go', 'at 8:05 AM: beacon blank, "' + cell(book, 2, 8) + '", the first step: ' + firstStep(book, MORNING));
// rows never move: the beacon only writes its own row
{ const rows = book.sheets['To do'].rows; ok(rows.length === 702 && rows[649][4] === 'marketing|x:650' && rows[700][4] === 'marketing|new', 'no row moved (702 rows, each where it was)'); }
// 10. The 15-minute check runs it on its own, after watch_, even when watch_ throws
{ const x = engineOn(queue(700, new Date(), 2)); x.book.getSheetByName('To do').appendRow([at(new Date(), 5), 'tc', 'Example home', 'job', 'tc|new', '', '', '']);
  const src = require('fs').readFileSync(require('path').join(__dirname, 'Code.gs'), 'utf8'), m = /try \{ watch_\(\); \}[^\n]*\n\s*try \{ beacon_\(book_\(\), new Date\(\)\); \}/.test(src);
  x.E.call('beacon_', x.E.call('book_'), new Date());
  ok(m && cell(x.book, 2, 6) === '' && /waiting rows 701/.test(cell(x.book, 2, 8)), 'its own try after watch_ in the 15-minute check (Code.gs), so a failing watch_ still leaves the beacon current: ' + cell(x.book, 2, 8)); }
console.log((fails.length ? 'FAIL' : 'PASS') + ': ' + n + ' checks' + (fails.length ? ', ' + fails.length + ' failed' : ' · work past row 600 wakes the hourly run; a quiet queue stays quiet; nothing repeats once answered'));
process.exit(fails.length ? 1 : 0);
