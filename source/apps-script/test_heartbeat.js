// Engine heartbeat, checked (A5): node source/apps-script/test_heartbeat.js
// Runs the real Code.gs in the practice simulator, on the fictional listing. Nothing here touches Google.
'use strict';
const { loadEngine, Book } = require('../practice/gas_sim'), F = require('../practice/fixture');
let n = 0; const fails = [];
const check = (what, got, want) => { n++; const a = JSON.stringify(got), b = JSON.stringify(want); if (a !== b) fails.push(what + ': got ' + a + ', want ' + b); };
function fresh() {
  const book = new Book('P', F.data());
  const E = loadEngine({ books: { P: book }, props: { SHEET_ID: 'P' }, me: 'agent@practice.invalid' });
  const rows = () => { const sh = book.getSheetByName('Heartbeats'); return sh ? sh.getDataRange().getValues() : []; };
  const run = () => { let err = null; try { E.call('syncShowings'); } catch (e) { err = String(e); } return err; };
  const checkPost = () => E.post({ type: 'check', rows: [['Homes', 'https://homes.ranchpnw.com/', 'OK', 'Loads']] });
  const engineRows = () => { const sh = book.getSheetByName('Checks'); return sh ? sh.getDataRange().getValues().slice(1).filter(r => r[1] === 'Engine') : []; };
  const age = min => book.getSheetByName('Heartbeats').getRange(2, 4).setValue(new Date(Date.now() - min * 60000));   // Last ok
  return { E, book, rows, run, checkPost, engineRows, age };
}
{ const { rows, run } = fresh();
  check('no Heartbeats tab before the first run', rows().length, 0);
  check('the 15-minute run finishes', run(), null);
  const r = rows();
  check('the first run makes the tab with its headers', r[0], ['Name', 'Last run', 'Note', 'Last ok']);
  check('one row for the watch, note ok', [r.length, r[1][0], r[1][2]], [2, 'Engine (watch)', 'ok']);
  check('last run is a real timestamp from just now', r[1][1] instanceof Date && Date.now() - r[1][1].getTime() < 60000, true);
  check('an ok run also sets Last ok', r[1][3] === r[1][1], true);
  run(); run();
  check('three runs: still one row (upserted, never appended)', rows().length, 2); }
{ const { E, rows, run } = fresh();
  run();
  const after = []; E.ctx.watch_ = () => { throw new Error('Gmail hiccup'); }; E.ctx.titleWatch_ = () => after.push('title');
  check('a failing watch never stops the run', run(), null);
  check('the steps after the watch still ran', after, ['title']);
  check('the row says error, still one row', [rows().length, String(rows()[1][2]).slice(0, 26)], [2, 'error: Error: Gmail hiccup']); }
{ const { E, book, run } = fresh();
  run();
  const seen = []; E.ctx.watch_ = () => seen.push('watch'); E.ctx.titleWatch_ = () => seen.push('title');
  book.getSheetByName('Heartbeats').getRange = () => { throw new Error('Sheets is busy'); };
  check('a failing heartbeat write never breaks the run', run(), null);
  check('the watch and the steps after it ran', seen, ['watch', 'title']); }
{ const { E, book, run } = fresh();   // a Name that isn't ours is left alone
  run(); book.getSheetByName('Heartbeats').appendRow(['Something else', 'x', 'y']); run();
  const r = book.getSheetByName('Heartbeats').getDataRange().getValues();
  check('other rows are kept, ours still updated in place', [r.length, r[1][0], r[2][0], r[2][1]], [3, 'Engine (watch)', 'Something else', 'x']); }
// The nightly site check reads it through the engine (no new key): stale -> one Problem row in Checks and engine: 'stale'
{ const { checkPost, engineRows } = fresh();
  const r = checkPost();
  check('never written: the check says stale', [r.ok, r.engine], [true, 'stale']);
  check('never written: one Engine Problem row', engineRows().map(x => [x[3], x[4]]), [['Problem', 'The 15-minute engine watch has never written its heartbeat']]); }
{ const { run, checkPost, engineRows } = fresh();
  run();
  check('fresh heartbeat: ok, no Engine row', [checkPost().engine, engineRows().length], ['ok', 0]); }
{ const { run, checkPost, engineRows, age } = fresh();
  run(); age(59);
  check('59 minutes old: ok', checkPost().engine, 'ok');
  age(61);
  check('61 minutes old: stale', checkPost().engine, 'stale');
  check('names how long ago', String(engineRows()[0][4]), 'The 15-minute engine watch last ran ok 61 minutes ago');
  checkPost(); checkPost();
  check('called again: still stale but only one Checks row (no flood)', [checkPost().engine, engineRows().length], ['stale', 1]);
  check('the site rows are still saved', checkPost().saved, 1); }
{ const { E, book, run, checkPost, engineRows, age } = fresh();
  run(); const okAt = book.getSheetByName('Heartbeats').getDataRange().getValues()[1][3];
  E.ctx.watch_ = () => { throw new Error('boom'); }; run();
  const r = book.getSheetByName('Heartbeats').getDataRange().getValues()[1];
  check('an error run keeps the Last ok time', [String(r[2]).slice(0, 5), r[3] === okAt], ['error', true]);
  check('one error run with an ok run within the hour: not red', [checkPost().engine, engineRows().length], ['ok', 0]);
  age(90);
  check('errors and no ok run for 90 minutes: stale, with the error', [checkPost().engine, String(engineRows()[0][4])], ['stale', 'The 15-minute engine watch last ran ok 90 minutes ago (last run: error: Error: boom)']); }
{ const { E, book, checkPost, engineRows } = fresh();   // only errors ever: a row with no Last ok
  E.ctx.watch_ = () => { throw new Error('boom'); }; E.call('syncShowings');
  check('errors only, never an ok run: stale', [checkPost().engine, /no ok run on record/.test(engineRows()[0][4]), book.getSheetByName('Heartbeats').getDataRange().getValues()[1].length], ['stale', true, 4]); }
{ const { E, book } = fresh();   // anonymous empty or junk posts never open the Sheet for the engine check
  let asked = 0; E.ctx.engineProblem_ = () => { asked++; return 'x'; };
  const a = E.post({ type: 'check', rows: [] }), b = E.post({ type: 'check', rows: [['x', 'https://evil.example/', 'OK', '']] });
  check('empty and invalid posts: no engine check, no engine field, nothing written', [asked, a.engine, b.engine, a.saved, b.saved, !!book.getSheetByName('Checks') && book.getSheetByName('Checks').getLastRow() > 1], [0, undefined, undefined, 0, 0, false]); }
{ const { E, book, run, engineRows, age } = fresh();   // an adversarial flood of valid rows: once the guard trips, no Sheet read at all
  run(); age(120);
  const sixty = Array.from({ length: 60 }, (_, i) => ['Homes', 'https://homes.ranchpnw.com/' + i, 'OK', 'Loads']);
  let asked = 0, reads = 0; const realProblem = E.ctx.engineProblem_; E.ctx.engineProblem_ = () => { asked++; return realProblem(); };
  const replies = []; for (let i = 0; i < 6; i++) replies.push(E.post({ type: 'check', rows: sixty }));
  check('flood: posts until the guard trips are saved and say stale', replies.map(r => [r.saved, r.engine]),
    [[61, 'stale'], [60, 'stale'], [60, 'stale'], [60, 'stale'], [60, 'stale'], [60, 'stale']]);
  const before = asked; book.getSheetByName = n => { reads++; return null; };
  const t = E.post({ type: 'check', rows: sixty }), t2 = E.post({ type: 'check', rows: sixty });
  check('flood: once the guard trips, no engine check and no Sheet read', [asked - before, reads], [0, 0]);
  check('flood: a tripped guard says throttled, with no engine field', [t, t2], [{ ok: true, saved: 0, throttled: true }, { ok: true, saved: 0, throttled: true }]);
  delete book.getSheetByName;   // back to the simulator's own
  check('flood: still only one Engine row in Checks', engineRows().length, 1); }
{ const { E, run } = fresh();   // the reply is one coarse word, never the error text
  run(); E.ctx.engineProblem_ = () => { throw new Error('secret detail 4242 Practice Ln'); };
  const r = E.post({ type: 'check', rows: [['Homes', 'https://homes.ranchpnw.com/', 'OK', 'Loads']] });
  check('an unreadable heartbeat: the reply is just ok/saved/engine:unknown', r, { ok: true, saved: 1, engine: 'unknown' }); }
{ const { E, run, checkPost } = fresh();
  run(); E.ctx.engineProblem_ = () => { throw new Error('Sheets is busy'); };
  const r = checkPost();
  check('a heartbeat read failure never breaks the site check', [r.ok, r.saved, r.engine], [true, 1, 'unknown']); }

if (fails.length) { console.error('FAIL ' + fails.length + '/' + n + '\n' + fails.join('\n')); process.exit(1); }
console.log('PASS ' + n + '/' + n + ': heartbeat is one row, upserted; a failure never breaks the watch run; the nightly check flags a stale engine');
