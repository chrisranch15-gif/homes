// The one save path (store_): IDs not row numbers, version checks, retries applied once, recovery from a save that died half way,
// and each agent sees only its own records. Runs the real engine (Code.gs) on a practice Sheet and stops it mid-save on purpose.
// node source/apps-script/test_store.js
'use strict';
const { loadEngine, Book } = require('../practice/gas_sim'), F = require('../practice/fixture');
let pass = 0, fail = 0; const t = (ok, what) => { if (ok) pass++; else { fail++; console.log('FAIL: ' + what); } };
let n = 0; const op = () => 'op-' + (++n) + '-' + Math.random().toString(36).slice(2, 10);
function world() { const b = new Book('P', F.data()); b.insertSheet('Marketing changes').appendRow(['When', 'Listing', 'Piece', 'Change asked', 'Status', 'Result link', 'Note']);
  const E = loadEngine({ books: { P: b }, props: { SHEET_ID: 'P' } }); return { E, b, store: (agent, o) => E.call('store_', agent, o), read: (agent, e) => E.call('storeRead_', agent, e) }; }
const crashAfter = (w, k) =>   // k writes land, then the run stops (the write that trips it has already landed: k+1 total)
  { let left = k; w.b.onWrite = () => { if (--left < 0) { w.b.onWrite = null; throw new Error('stopped on purpose'); } }; };
const saves = w => w.b.getSheetByName('Saves').getDataRange().getValues().slice(1);

// 1. create, update, conflict, retry
{ const w = world(), A = 'agent-chris';
  const c = w.store(A, { entity: 'approval', changes: { listing: F.HOME, piece: 'Flyer', change: 'Use the dusk photo', status: 'Ready' }, opId: op(), by: 'Office' });
  t(c.ok && c.record.version === 1 && c.record.id, 'a new record is saved with an ID and version 1');
  const id = c.record.id, o1 = op();
  const u = w.store(A, { entity: 'approval', id, base: 1, changes: { status: 'Approved' }, opId: o1, by: 'Office' });
  t(u.ok && u.record.version === 2 && u.record.fields.status === 'Approved', 'an update from the current version saves (version 2)');
  const stale = w.store(A, { entity: 'approval', id, base: 1, changes: { status: 'Redo' }, opId: op(), by: 'phone' });
  t(!stale.ok && stale.conflict && stale.record.fields.status === 'Approved', 'an update made from an older version is refused and the newer record comes back');
  t(w.read(A, 'approval').records[0].fields.status === 'Approved', 'the older edit did not overwrite the newer one');
  const again = w.store(A, { entity: 'approval', id, base: 1, changes: { status: 'Approved' }, opId: o1, by: 'Office' });
  t(again.repeat && again.record.version === 2, 'the same save sent twice (a retry) is applied once');
  t(saves(w).filter(r => r[0] === o1).length === 1, 'one receipt per save, however often it is retried'); }
// 2. the save stops after its receipt, before the record: the next save finishes it
{ const w = world(), A = 'agent-chris'; const id = w.store(A, { entity: 'approval', changes: { change: 'x', status: 'Ready' }, opId: op() }).record.id;
  crashAfter(w, 0); let threw = false; const o = op();   // the receipt lands, then the run stops
  try { w.store(A, { entity: 'approval', id, base: 1, changes: { status: 'Approved' }, opId: o }); } catch (e) { threw = true; }
  t(threw && saves(w).filter(r => r[0] === o)[0][10] === 'pending', 'setup: stopped with a pending receipt and the record untouched');
  t(w.read(A, 'approval').records[0].fields.status === 'Ready', 'setup: the record was not changed yet');
  w.store(A, { entity: 'approval', changes: { change: 'another', status: 'Ready' }, opId: op() });
  t(w.read(A, 'approval').records.filter(r => r.id === id)[0].fields.status === 'Approved', 'the next save finishes the stopped one from its receipt');
  t(/^done/.test(saves(w).filter(r => r[0] === o)[0][10]), 'its receipt is marked done');
  const r = w.store(A, { entity: 'approval', id, base: 1, changes: { status: 'Approved' }, opId: o });
  t(r.repeat && r.record.version === 2, 'the screen\'s own retry of the stopped save gets the finished record, not a second change'); }
// 3. the save stops after the record, before the done mark: no double apply
{ const w = world(), A = 'agent-chris'; const id = w.store(A, { entity: 'approval', changes: { change: 'x', status: 'Ready' }, opId: op() }).record.id;
  crashAfter(w, 1); const o = op(); /* the receipt and the record land, then the run stops */ try { w.store(A, { entity: 'approval', id, base: 1, changes: { status: 'Approved' }, opId: o }); } catch (e) { }
  t(w.read(A, 'approval').records[0].version === 2, 'setup: the record landed (version 2) but the receipt still says pending');
  w.E.call('storeRecover_', A);
  t(w.read(A, 'approval').records[0].version === 2 && /^done/.test(saves(w).filter(r => r[0] === o)[0][10]), 'recovery marks it done without applying it again'); }
// 4. a stop at every point of a save leaves the record either before or after, never in between, and never lost
for (let k = 0; k < 6; k++) { const w = world(), A = 'agent-chris'; const id = w.store(A, { entity: 'approval', changes: { change: 'x', status: 'Ready', note: 'a' }, opId: op() }).record.id;
  crashAfter(w, k); const o = op(); try { w.store(A, { entity: 'approval', id, base: 1, changes: { status: 'Approved', note: 'b' }, opId: o }); } catch (e) { } w.b.onWrite = null;
  const r1 = w.read(A, 'approval').records[0].fields; t((r1.status === 'Ready' && r1.note === 'a') || (r1.status === 'Approved' && r1.note === 'b'), 'stop after ' + k + ' writes: the record is all-before or all-after (' + r1.status + '/' + r1.note + ')');
  const r = w.store(A, { entity: 'approval', id, base: 1, changes: { status: 'Approved', note: 'b' }, opId: o });   // the screen retries
  const f = w.read(A, 'approval').records[0]; t(f.fields.status === 'Approved' && f.fields.note === 'b' && f.version === 2, 'stop after ' + k + ' writes: the retry ends with the save done exactly once (v' + f.version + ')'); }
// 5. IDs, not row numbers: rows inserted or sorted above don't move a save onto another record
{ const w = world(), A = 'agent-chris'; const a = w.store(A, { entity: 'approval', changes: { listing: 'A home', status: 'Ready' }, opId: op() }).record, b = w.store(A, { entity: 'approval', changes: { listing: 'B home', status: 'Countered' }, opId: op() }).record;
  const sh = w.b.getSheetByName('Marketing changes'); sh.rows.splice(1, 0, ['inserted by hand', 'C home', '', '', 'Hand'], []);   // a row typed in above, plus a blank one
  w.store(A, { entity: 'approval', id: a.id, base: 1, changes: { status: 'Approved' }, opId: op() });
  const rs = w.read(A, 'approval').records; t(rs.filter(r => r.id === a.id)[0].fields.status === 'Approved', 'the save found its record after rows moved');
  t(rs.filter(r => r.id === b.id)[0].fields.status === 'Countered' && sh.rows[1][4] === 'Hand', 'no other record was touched');
  sh.rows.push(sh.rows.filter(r => r[sh.rows[0].indexOf('ID')] === b.id)[0].slice());   // someone copies a row, ID and all
  const dup = w.store(A, { entity: 'approval', id: b.id, base: 1, changes: { status: 'Approved' }, opId: op() }); t(!dup.ok && /duplicated/.test(dup.reason), 'a duplicated ID is refused, never guessed'); }
// 6. agents are separate
{ const w = world(); const mine = w.store('agent-chris', { entity: 'approval', changes: { listing: F.HOME, status: 'Ready' }, opId: op() }).record;
  w.store('agent-pat', { entity: 'approval', changes: { listing: '9 Other Ln', status: 'Ready' }, opId: op() });
  t(w.read('agent-pat', 'approval').records.every(r => r.fields.listing !== F.HOME), 'another agent never sees my records');
  const x = w.store('agent-pat', { entity: 'approval', id: mine.id, base: 1, changes: { status: 'Approved' }, opId: op() }); t(!x.ok && x.reason === 'no such record', "another agent can't change my record (and can't tell it exists)");
  t(w.read('agent-chris', 'approval').records[0].fields.status === 'Ready', 'my record is unchanged');
  const o = op(); w.store('agent-chris', { entity: 'approval', id: mine.id, base: 1, changes: { status: 'Approved' }, opId: o });
  const y = w.store('agent-pat', { entity: 'approval', id: mine.id, base: 2, changes: {}, opId: o }); t(!y.ok, "another agent can't replay my operation ID");
  t(!w.store('', { entity: 'approval', changes: {}, opId: op() }).ok, 'a save with no agent is refused'); }
// 7. existing readers keep working: the new columns go to the right of the Listings tab
{ const w = world(), A = 'agent-chris'; const before = w.E.get({ api: 'seller', code: F.CODE });
  w.store(A, { entity: 'listing', changes: { address: '5 New Listing Rd', price: 500000, status: 'Preparing' }, opId: op() });
  const head = w.b.getSheetByName('Listings').rows[0]; t(head[0] === 'Address' && head[3] === 'Status' && head[7] === 'Portal code' && head[10] === 'ID', 'the Listings columns stay where they were; ID and the rest are added after them');
  const after = w.E.get({ api: 'seller', code: F.CODE }); t(after.ok && after.home === before.home, 'the seller portal still reads the Sheet the same way');
  t(w.E.get({ api: 'status', page: F.PAGE }).ok, 'the public page status still reads the Sheet'); w.E.call('ripple_'); t(true, 'the engine\'s 15-minute pass runs on the new layout'); }
console.log((fail ? 'FAIL' : 'PASS') + ': one save path (' + pass + ' checks' + (fail ? ', ' + fail + ' failed' : '') + ')'); process.exit(fail ? 1 : 0);
