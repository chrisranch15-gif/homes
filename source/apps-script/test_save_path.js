// The one save path (saveEndpoint_ / saveRun_ in Code.gs), run on the real engine against a practice Sheet (source/practice/gas_sim.js).
// Covers: keys checked on the server, server IDs and revisions, conflicts that write nothing, replays that never write twice, edits made
// outside the save path, multi-tab transitions stopped at EVERY write and then finished or undone, leases and generation fences (#10),
// exact committed-revision requirements (#9), the Desk's large state (#7), the mailbox, the ID migration, and agents kept apart.
// node source/apps-script/test_save_path.js        (fictional data only)
'use strict';
const { loadEngine, Book } = require('../practice/gas_sim'), F = require('../practice/fixture'), crypto = require('crypto');
let pass = 0, fail = 0; const t = (ok, what) => { if (ok) pass++; else { fail++; console.log('FAIL: ' + what); } };
let n = 0; const op = () => 'op' + (++n) + crypto.randomBytes(6).toString('hex');
const OFFICE = 'practice-office-key-0001', WORKER = 'practice-worker-key-0002', OTHER = 'practice-other-agent-key-3', WORKER2 = 'practice-worker-key-0004';
const P_OFFICE = { id: 'chris:office', actor: 'office', agent: 'chris', by: 'office key', owner: true };
const dig = k => crypto.createHash('sha256').update(k).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function world(data) {
  const b = new Book('P', data || F.data());
  const E = loadEngine({ books: { P: b }, props: { SHEET_ID: 'P', OFFICE_KEY: OFFICE, OWNER_AGENT: 'chris', SAVE_PATH: 'on',
    WRITER_KEYS: JSON.stringify({ [dig(WORKER)]: { actor: 'preview-worker', agent: 'chris', entities: ['job', 'listing'] }, [dig(WORKER2)]: { actor: 'preview-worker-2', agent: 'chris', entities: ['job', 'listing'] }, [dig(OTHER)]: { actor: 'office', agent: 'pat', entities: ['listing', 'seller', 'offer', 'buyerDeal', 'document', 'job', 'deskState'] } }) } });
  const api = (key, body) => E.call('saveEndpoint_', Object.assign({ type: 'save', key }, body));
  return { E, b, api, save: (body, key) => api(key || OFFICE, Object.assign({ action: 'save' }, body)), read: (entity, id, key) => api(key || OFFICE, { action: 'read', entity, id }),
    rows: tab => (b.getSheetByName(tab) || { rows: [] }).rows, journal: () => (b.getSheetByName('Saves') || { rows: [[]] }).rows.slice(1) };
}
const one = (w, e, id, key) => (w.read(e, id, key).records || [])[0];
const crashAfter = (w, k) => { let left = k; w.b.onWrite = () => { if (--left < 0) { w.b.onWrite = null; throw new Error('stopped on purpose'); } }; };
const snapshot = w => JSON.stringify(w.b.toJSON());

// ---------- 1. who may save: checked on the server ----------
{ const w = world();
  t(w.api('', { action: 'read', entity: 'listing' }).reason === 'locked', 'no key: locked');
  t(w.api('wrong-key-wrong-key', { action: 'save', op: op(), steps: [{ entity: 'listing', changes: { address: 'x' } }] }).reason === 'locked', 'a wrong key saves nothing');
  const who = w.api(OFFICE, { action: 'whoami' }); t(who.ok && who.principal === 'chris:office' && who.agent === 'chris', 'the office key is the owner (agent from the key, never from the request)');
  const sw = w.api(WORKER, { action: 'whoami' }); t(sw.principal === 'chris:preview-worker', 'a writer key names its own actor');
  t(/not allowed/.test(w.save({ op: op(), steps: [{ entity: 'offer', changes: { status: 'Accepted' } }] }, WORKER).reason), 'a worker key can only save the record types it was given');
  t(/not allowed to read/.test(w.read('seller', null, WORKER).reason) && /not allowed to read/.test(w.read('offer', null, WORKER).reason), 'a worker key can\u2019t read sellers or offers (portal codes, emails, buyers)');
  const r = w.save({ op: op(), agent: 'pat', steps: [{ entity: 'listing', changes: { address: '9 Spoof Rd' } }] });
  t(r.ok && r.receipt.agent === 'chris', 'an "agent" in the request is ignored'); }

// ---------- 2. create, update, conflict, replay ----------
{ const w = world(), o1 = op();
  const c = w.save({ op: o1, steps: [{ entity: 'listing', changes: { address: '5 New Listing Rd', price: 500000, status: 'Preparing' } }] });
  t(c.ok && /^L-[a-z0-9]{20}$/.test(c.receipt.records[0].id) && c.receipt.records[0].revision === 1, 'a new record gets a server ID and revision 1');
  t(c.receipt.op === o1 && c.receipt.actor === 'office' && c.receipt.verifiedBy === 'office key' && c.receipt.at, 'the receipt names the operation, record, revision, actor and time');
  const id = c.receipt.records[0].id, before = w.b.writes;
  const again = w.save({ op: o1, steps: [{ entity: 'listing', changes: { address: '5 New Listing Rd', price: 500000, status: 'Preparing' } }] });
  t(again.repeat && JSON.stringify(again.receipt) === JSON.stringify(c.receipt) && w.b.writes === before, 'the same operation again returns the same receipt and writes nothing');
  t(w.journal().filter(r => r[0] === o1).length === 1, 'one journal row per operation');
  t(/different change/.test(w.save({ op: o1, steps: [{ entity: 'listing', changes: { address: 'something else' } }] }).reason), 'an operation ID reused for a different change is refused');
  const u = w.save({ op: op(), steps: [{ entity: 'listing', id, base: 1, changes: { price: 489000 } }] });
  t(u.ok && u.records[0].revision === 2 && u.records[0].fields.price === 489000 && u.records[0].fields.status === 'Preparing', 'an update from the current revision saves only its field (revision 2)');
  const w0 = w.b.writes, stale = w.save({ op: op(), steps: [{ entity: 'listing', id, base: 1, changes: { status: 'Active' } }] });
  t(!stale.ok && stale.conflict && stale.current[0].revision === 2 && stale.current[0].fields.price === 489000, 'a stale save is refused and the current record comes back');
  t(w.b.writes === w0 && one(w, 'listing', id).fields.status === 'Preparing', 'a conflict writes nothing');
  t(!w.save({ op: op(), steps: [{ entity: 'listing', id, changes: { status: 'Active' } }] }).ok, 'an update with no base revision is refused (the client never decides "newer")'); }

// ---------- 3. IDs, not row numbers; never reused; duplicates fail closed ----------
{ const w = world();
  const a = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'A Home' } }] }).receipt.records[0].id;
  const b = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'B Home', status: 'Countered' } }] }).receipt.records[0].id;
  const sh = w.b.getSheetByName('Listings'); sh.rows.splice(1, 0, ['Typed in by hand', '', '', 'Hand'], []); sh.rows.reverse(); sh.rows.unshift(sh.rows.pop());   // rows inserted, then the tab re-sorted
  t(w.save({ op: op(), steps: [{ entity: 'listing', id: a, base: 1, changes: { status: 'Approved' } }] }).ok, 'a save finds its record after rows moved');
  t(one(w, 'listing', a).fields.status === 'Approved' && one(w, 'listing', b).fields.status === 'Countered' && sh.rows.some(r => r[3] === 'Hand'), 'no other row was touched');
  const head = sh.rows[0], idc = head.indexOf('Record ID'); sh.rows.push(sh.rows.find(r => r[idc] === b).slice());   // someone copies a row, ID and all
  const w0 = w.b.writes, dup = w.save({ op: op(), steps: [{ entity: 'listing', id: b, base: 1, changes: { status: 'x' } }] });
  t(!dup.ok && /duplicated/.test(dup.reason) && w.b.writes === w0, 'a duplicated ID is refused, never guessed, and nothing is written');
  // an ID once used is never handed out again, even after its row is gone
  sh.rows = sh.rows.filter(r => r[idc] !== a);
  const real = w.E.ctx.Utilities.getUuid; let k = 0; const forced = a.slice(2);
  w.E.ctx.Utilities.getUuid = () => (k++ < 2 ? forced + '00000000000000' : real());
  const c = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'C Home' } }] }); w.E.ctx.Utilities.getUuid = real;
  t(c.ok && c.receipt.records[0].id !== a, 'a deleted record’s ID is never reused'); }

// ---------- 4. changed outside the save path ----------
{ const w = world(), id = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'D Home', price: 600000 } }] }).receipt.records[0].id;
  const sh = w.b.getSheetByName('Listings'), row = sh.rows.find(r => r.includes(id)); row[2] = 615000;   // Chris edits the price in the Sheet
  t(one(w, 'listing', id).drift === true, 'a read shows the record was changed outside the save path (and reading writes nothing)');
  const s = w.save({ op: op(), steps: [{ entity: 'listing', id, base: 1, changes: { status: 'Active' } }] });
  t(!s.ok && s.conflict && s.current[0].revision === 2 && s.current[0].fields.price === 615000, 'the outside edit becomes its own revision, and the stale save is refused');
  t(w.journal().some(r => r[5] === 'adopt' && r[3] === 'outside the save path' && r[6] === 'committed'), 'the journal records who: "outside the save path"');
  t(w.save({ op: op(), steps: [{ entity: 'listing', id, base: 2, changes: { status: 'Active' } }] }).ok && one(w, 'listing', id).fields.price === 615000, 'saving from the new revision keeps the outside edit'); }

// ---------- 5. a three-tab transition stopped at EVERY write, then finished by recovery or by the client's retry ----------
function dealWorld(fresh) {
  const w = world(), L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '4242 Practice Ln E', status: 'Active' } }] }).receipt.records[0].id;
  const S = w.save({ op: op(), steps: [{ entity: 'seller', changes: { code: 'PX-0', home: '4242 Practice Ln E', status: 'Active' }, links: { listing: L } }] }).receipt.records[0].id;
  const O = w.save({ op: op(), steps: [{ entity: 'offer', changes: { address: '4242 Practice Ln E', price: 640000, status: 'Received' }, links: { listing: L } }] }).receipt.records[0].id;
  if (!fresh) w.E.call('saveCtxTab_', { tabs: {} }, 'buyerDeal', true);   // the Buyer deals tab already exists (so the stops below land where they say)
  return { w, L, S, O };
}
const accept = (x, o) => ({ op: o, steps: [{ entity: 'offer', id: x.O, base: 1, changes: { status: 'Accepted' } }, { entity: 'listing', id: x.L, base: 1, changes: { status: 'Pending' } },
  { entity: 'seller', id: x.S, base: 1, changes: { status: 'Pending' } }, { entity: 'buyerDeal', changes: { address: '4242 Practice Ln E', status: 'Under contract' }, links: { listing: x.L, offer: x.O + '@2' } }] });
const rawOne = (w, e, id) => (w.E.call('saveReadIn_', { agent: 'chris', actor: 'office' }, { entity: e, id }, { ids: {}, tabs: {} }).records || [])[0];   // the Sheet as it stands, without the read path's recovery
const allStateRaw = x => [rawOne(x.w, 'offer', x.O).fields.status, rawOne(x.w, 'listing', x.L).fields.status, rawOne(x.w, 'seller', x.S).fields.status, (x.w.E.call('saveReadIn_', { agent: 'chris', actor: 'office' }, { entity: 'buyerDeal' }, { ids: {}, tabs: {} }).records || []).length].join('/');
const allState = x => [one(x.w, 'offer', x.O).fields.status, one(x.w, 'listing', x.L).fields.status, one(x.w, 'seller', x.S).fields.status, (x.w.read('buyerDeal').records || []).length].join('/');
{ const x = dealWorld(true), w0 = x.w.b.writes, r = x.w.save(accept(x, op()));
  t(r.ok && r.receipt.kind === 'transition' && r.receipt.records.length === 4, 'a transition saves four records across four tabs with one receipt');
  t(allState(x) === 'Accepted/Pending/Pending/1', 'every surface moved together');
  const writes = x.w.b.writes - w0;   // count the writes of one full transition, then stop it after each of them
  let ok = true;
  for (let k = 0; k < writes; k++) {
    const y = dealWorld(true), o = op(); crashAfter(y.w, k);   // including the first-time creation of the Buyer deals tab
    let threw = false; try { y.w.E.call('saveRun_', { id: 'chris:office', actor: 'office', agent: 'chris', by: 'office key', owner: true }, accept(y, o)); } catch (e) { threw = true; }
    y.w.b.onWrite = null;
    const mid = allStateRaw(y);
    if (!threw) { ok = false; console.log("  stop after " + k + ": did not stop"); }
    // the client retries the same operation: recovery runs first, then the replay returns the committed receipt
    const re = y.w.save(accept(y, o));
    const fin = allState(y), jr = y.w.journal().filter(r => r[0] === o);
    if (!(re.ok && fin === 'Accepted/Pending/Pending/1' && jr.length <= 1 && one(y.w, 'offer', y.O).revision === 2 && one(y.w, 'listing', y.L).revision === 2)) { ok = false; console.log('  stop after ' + k + ' writes: mid ' + mid + ' -> ' + fin + ' rev ' + one(y.w, 'offer', y.O).revision + ' ' + JSON.stringify(re).slice(0, 160)); }
    if (one(y.w, 'offer', y.O).drift || one(y.w, 'listing', y.L).drift || one(y.w, 'seller', y.S).drift) { ok = false; console.log('  stop after ' + k + ': a hash was left stale'); }
  }
  t(ok, 'stopped after each of its ' + writes + ' writes, the transition ends applied exactly once (no double revision, one journal row, one buyer deal)'); }
{ const x = dealWorld(), o = op(); crashAfter(x.w, 2);   // intent + offer record + offer hash land (3 writes), the rest doesn't
  try { x.w.E.call('saveRun_', { id: 'chris:office', actor: 'office', agent: 'chris', by: 'office key', owner: true }, accept(x, o)); } catch (e) { }
  x.w.b.onWrite = null;
  t(allStateRaw(x) === 'Accepted/Active/Active/0', 'setup: stopped half way (offer moved, the other surfaces not yet)');
  t(x.w.E.call('saveRecover_') === 1 && allStateRaw(x) === 'Accepted/Pending/Pending/1', 'recovery on its own (no client) finishes the transition');
  const w0 = x.w.b.writes; t(x.w.E.call('saveRecover_') === 0 && x.w.b.writes === w0, 'recovery run again changes nothing'); }
// rolled back: someone changed a record the transition hadn't reached yet
{ const x = dealWorld(), o = op(); crashAfter(x.w, 2);
  try { x.w.E.call('saveRun_', { id: 'chris:office', actor: 'office', agent: 'chris', by: 'office key', owner: true }, accept(x, o)); } catch (e) { }
  x.w.b.onWrite = null;
  const sh = x.w.b.getSheetByName('Sellers'), row = sh.rows.find(r => r.includes(x.S)); row[5] = 'Withdrawn';   // edited by hand before recovery ran
  x.w.E.call('saveRecover_');
  t(one(x.w, 'offer', x.O).fields.status === 'Received' && one(x.w, 'offer', x.O).revision === 3, 'a part that landed is undone as a NEW revision holding its old content (revision 3, not back to 1)');
  t(one(x.w, 'seller', x.S).fields.status === 'Withdrawn' && allState(x) === 'Received/Active/Withdrawn/0', 'the other change is kept and nothing else moved');
  t(x.w.journal().find(r => r[0] === o)[6] === 'rolled back · needs a look', 'the journal says "rolled back, needs a look" (shown to Chris)');
  const re = x.w.save(accept(x, o)); t(!re.ok && re.repeat && /rolled back/.test(re.state), 'replaying that operation never re-applies it'); }
// stopped while undoing: the next recovery finishes the undo, once
{ const x = dealWorld(), o = op(); crashAfter(x.w, 4);   // intent, offer (+hash), listing (+hash) landed: 5 writes
  try { x.w.E.call('saveRun_', { id: 'chris:office', actor: 'office', agent: 'chris', by: 'office key', owner: true }, accept(x, o)); } catch (e) { }
  x.w.b.onWrite = null; const sh = x.w.b.getSheetByName('Sellers'); sh.rows.find(r => r.includes(x.S))[5] = 'Withdrawn';
  crashAfter(x.w, 2); try { x.w.E.call('saveRecover_'); } catch (e) { } x.w.b.onWrite = null;   // stops after "undoing" + the offer's undo (row and hash)
  t(x.w.journal().find(r => r[0] === o)[6] === 'undoing', 'setup: recovery itself stopped part way through the undo');
  x.w.E.call('saveRecover_');
  t(allState(x) === 'Received/Active/Withdrawn/0' && one(x.w, 'offer', x.O).revision === 3 && one(x.w, 'listing', x.L).revision === 3, 'the next recovery finishes the undo, each part undone exactly once'); }

// ---------- 6. the lock ----------
{ const w = world(), w0 = w.b.writes; w.E.lock.busy = true;
  const r = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'x' } }] }); w.E.lock.busy = false;
  t(!r.ok && r.busy && w.b.writes === w0, 'while another save holds the lock: "busy", nothing written');
  crashAfter(w, 1); try { w.E.call('saveRun_', { agent: 'chris', actor: 'office', owner: true }, { op: op(), steps: [{ entity: 'listing', changes: { address: 'y' } }] }); } catch (e) { } w.b.onWrite = null;
  t(w.E.lock.held === 0, 'the lock is released even when a save stops part way');
  const o = op(), body = { op: o, steps: [{ entity: 'listing', changes: { address: 'Stopped Rd' } }] }; crashAfter(w, 1);   // the intent row and the record land, then Google errors
  const u = w.save(body); w.b.onWrite = null;
  t(!u.ok && u.unknown && /never applied twice/.test(u.reason), 'an error after the intent row says "not sure yet", never "not saved"');
  const re = w.save(body); t(re.ok && re.repeat && w.read('listing').records.filter(r => r.fields.address === 'Stopped Rd').length === 1, 'sending the same operation again gets the finished save, once'); }

// ---------- 7. the Office's cell-range writes go through the same gate ----------
{ const w = world(), sh = w.b.getSheetByName('To do'); sh.appendRow(['12/1/2026', 'Call lender', F.HOME, '', 'r1', 'Open', '', '']);
  const exp = [['Open', '']], o = op();
  const r = w.save({ op: o, steps: [{ range: "'To do'!F2:G2", values: [['Done', '12/3/2026']], expect: exp }] });
  t(r.ok && sh.rows[1][5] === 'Done', 'a cell-range update whose cells still hold what Chris saw is saved, with a receipt');
  const w0 = w.b.writes, again = w.save({ op: o, steps: [{ range: "'To do'!F2:G2", values: [['Done', '12/3/2026']], expect: exp }] });
  t(again.repeat && w.b.writes === w0, 'sent twice, saved once');
  sh.rows[1][5] = 'Snoozed';
  const c = w.save({ op: op(), steps: [{ range: "'To do'!F2:G2", values: [['Done', '12/4/2026']], expect: [['Open', '']] }] });
  t(!c.ok && c.conflict && c.current[0].values[0][0] === 'Snoozed' && sh.rows[1][5] === 'Snoozed', 'a stale cell-range update is refused and the newer value kept');
  t(/needs what the cells held/.test(w.save({ op: op(), steps: [{ range: "'To do'!F2", values: [['x']] }] }).reason), 'a cell-range update without what Chris saw is refused');
  const oa = op(), rows0 = sh.getLastRow();
  w.save({ op: oa, steps: [{ append: 'To do', values: [['12/3/2026', 'Order sign', F.HOME, '', 'r2', 'Open', '', '']] }] });
  w.save({ op: oa, steps: [{ append: 'To do', values: [['12/3/2026', 'Order sign', F.HOME, '', 'r2', 'Open', '', '']] }] });
  t(sh.getLastRow() === rows0 + 1, 'an append sent twice lands once (operation ID, not a guess from the rows)');
  w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'Z Home' } }] });
  t(/record columns/.test(w.save({ op: op(), steps: [{ range: "'Listings'!K2:Q2", values: [['a', 'b', 'c', 'd', 'e', 'f', 'g']], expect: [['', '', '', '', '', '', '']] }] }).reason || ''), 'a cell-range write can’t touch the record columns');
  t(/journal/.test(w.save({ op: op(), steps: [{ append: 'Saves', values: [['x']] }] }).reason || ''), 'nobody writes the journal by cell range');
  t(/only the owner/.test(w.save({ op: op(), steps: [{ append: 'To do', values: [['x']] }] }, WORKER).reason), 'only the owner may save by cell range');
  // a row added above after the screen loaded: the guard (the row as shown) refuses, instead of writing another record's row
  const off = w.b.getSheetByName('Offers'), shown = off.getRange(2, 1, 1, 10).getDisplayValues();
  off.rows.splice(1, 0, ['11/29/2026', '77 Other Home Rd', 'Other buyers', 'Other agent', 'Other Realty', 400000, '', '', '', 'Received']);
  const g = w.save({ op: op(), steps: [{ range: 'Offers!J2', values: [['Accepted']], expect: [['Received']], guard: { range: 'Offers!A2:J2', values: shown } }] });
  t(!g.ok && g.conflict && off.rows[1][9] === 'Received' && off.rows[2][9] === 'Received', 'a cell write whose row moved is refused by its guard (both offers untouched), even when the cell itself still matches');
  t(w.save({ op: op(), steps: [{ range: 'Offers!J3', values: [['Accepted']], expect: [['Received']], guard: { range: 'Offers!A3:J3', values: shown } }] }).ok && off.rows[2][9] === 'Accepted', 'aimed at the row that really holds it, it saves');
  // stopped after each write of a cell-range update + append, then retried
  let ok = true;
  for (let k = 0; k < 4; k++) { const y = world(), s2 = y.b.getSheetByName('To do'); s2.appendRow(['12/1/2026', 'Call lender', F.HOME, '', 'r1', 'Open', '', '']);
    const body = { op: op(), steps: [{ range: "'To do'!F2:G2", values: [['Done', 'today']], expect: [['Open', '']] }, { append: 'To do', values: [['12/3/2026', 'Next', F.HOME, '', 'r3', 'Open', '', '']] }] };
    crashAfter(y, k); try { y.E.call('saveRun_', { agent: 'chris', actor: 'office', owner: true }, body); } catch (e) { } y.b.onWrite = null;
    const re = y.save(body); if (!(re.ok && s2.rows[1][5] === 'Done' && s2.getLastRow() === 3)) { ok = false; console.log('  range stop ' + k + ': ' + JSON.stringify(re).slice(0, 200)); } }
  t(ok, 'cell-range saves stopped after any write end applied exactly once'); }

// ---------- 8. exact committed revisions (#9): a decision bound to the offer revision it was made on ----------
{ const x = dealWorld();
  x.w.save({ op: op(), steps: [{ entity: 'offer', id: x.O, base: 1, changes: { price: 645000 } }] });   // the offer is countered: revision 2
  const w0 = x.w.b.writes, r = x.w.save({ op: op(), requires: [{ entity: 'offer', id: x.O, revision: 1 }], steps: [{ entity: 'listing', id: x.L, base: 1, changes: { status: 'Pending' } }] });
  t(!r.ok && r.conflict && r.current[0].revId === x.O + '@2' && x.w.b.writes === w0, 'a change that requires offer revision 1 is refused once the offer is at revision 2, and writes nothing');
  t(/not allowed to read/.test(x.w.save({ op: op(), requires: [{ entity: 'offer', id: x.O, revision: 1 }], steps: [{ entity: 'listing', id: x.L, base: 1, changes: { status: 'Pending' } }] }, WORKER).reason), 'a key that can\u2019t read offers can\u2019t learn one through a requirement');
  t(x.w.save({ op: op(), requires: [{ entity: 'offer', id: x.O, revision: 2 }], steps: [{ entity: 'listing', id: x.L, base: 1, changes: { status: 'Pending' } }] }).ok, 'with the current revision it saves');
  t(/does not exist/.test(x.w.save({ op: op(), steps: [{ entity: 'buyerDeal', changes: { status: 'x' }, links: { offer: x.O + '@9' } }] }).reason), 'a link to an offer revision that never existed is refused');
  t(/never change/.test(x.w.save({ op: op(), steps: [{ entity: 'document', id: 'D-0000000000', base: 1, changes: { file: 'y' } }] }).reason), 'executed documents never change once saved');
  const d = x.w.save({ op: op(), steps: [{ entity: 'document', changes: { file: 'Purchase and sale (practice).pdf' }, links: { offer: x.O + '@2', listing: x.L } }] });
  t(d.ok && /^D-/.test(d.receipt.records[0].id) && d.records[0].links.offer === x.O + '@2', 'an executed document is its own record, linked to the exact offer revision'); }

// ---------- 9. leases and generation fences (#10) ----------
{ const w = world(), L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '4242 Practice Ln E' } }] }).receipt.records[0].id;
  const lo = op(), a = w.api(WORKER, { action: 'lease', op: lo, listing: L, kind: 'preview', holder: 'run-a' });
  t(a.ok && a.generation === 1 && /^J-/.test(a.job), 'a worker leases the preview job: generation 1');
  t(w.api(WORKER, { action: 'lease', op: lo, listing: L, kind: 'preview', holder: 'run-a' }).generation === 1, 'the same lease sent twice is the same generation');
  const b = w.api(WORKER, { action: 'lease', op: op(), listing: L, kind: 'preview', holder: 'run-b' });   // Chris taps Retry / relinks the folder
  t(b.ok && b.job === a.job && b.generation === 2, 'a new run of the same job gets generation 2 (decided by the server)');
  const lr = one(w, 'listing', L).revision, w0 = w.b.writes;
  const late = w.save({ op: op(), fence: { job: a.job, generation: 1 }, steps: [{ entity: 'listing', id: L, base: lr, changes: { photo: 'old-run-link' } }, { entity: 'job', id: a.job, base: 2, changes: { state: 'done', output: 'old-run-link' } }] }, WORKER);
  t(!late.ok && late.stale && w.b.writes === w0 && one(w, 'listing', L).fields.photo === '', 'the older run’s late result is fenced out: nothing written');
  const jr = one(w, 'job', a.job).revision, good = w.save({ op: op(), fence: { job: b.job, generation: 2 }, steps: [{ entity: 'listing', id: L, base: lr, changes: { photo: 'new-run-link' } }, { entity: 'job', id: b.job, base: jr, changes: { state: 'done', output: 'new-run-link' } }] }, WORKER);
  t(good.ok && one(w, 'listing', L).fields.photo === 'new-run-link' && one(w, 'job', b.job).fields.state === 'done', 'the current run’s result and the job’s "done" land together');
  t(w.save({ op: op(), fence: { job: b.job, generation: 2 }, steps: [{ entity: 'listing', id: L, base: lr + 1, changes: { photo: 'again' } }] }, WORKER).stale, 'after the job is done, the same generation can’t write again');
  t(/server-only/.test(w.save({ op: op(), steps: [{ entity: 'job', id: b.job, base: jr + 1, changes: { generation: 99 } }] }, WORKER).reason), 'nobody sets a generation by hand');
  t(/_server|server-only|base/.test(JSON.stringify(w.save({ op: op(), steps: [{ entity: 'job', id: b.job, _server: true, changes: { generation: 99 } }] }, WORKER))) && one(w, 'job', b.job).fields.generation === 2, 'the server-only switch can’t be sent from outside'); }

// ---------- 10. the Desk's state (#7): one record per listing, one row write, checked on read ----------
{ const w = world(), L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '4242 Practice Ln E' } }] }).receipt.records[0].id;
  const body = JSON.stringify({ notes: 'x'.repeat(44998) + '🏡' + 'y'.repeat(60000) + ' é 👍' });   // an emoji right at a part boundary
  const s = w.save({ op: op(), steps: [{ entity: 'deskState', changes: { listing: L, body }, links: { listing: L } }] });
  t(s.ok, 'the Desk state saves (' + body.length + ' characters)');
  const K = s.receipt.records[0].id, back = one(w, 'deskState', K);
  t(back.fields.body === body && !back.corrupt, 'it reads back exactly, emoji intact across the part boundary');
  t(/too big/.test(w.save({ op: op(), steps: [{ entity: 'deskState', id: K, base: 1, changes: { body: 'z'.repeat(45000 * 4 + 10) } }] }).reason), 'a state bigger than four parts is refused, not cut');
  const stale = w.save({ op: op(), steps: [{ entity: 'deskState', id: K, base: 0, changes: { body: '{}' } }] });
  t(!stale.ok && stale.conflict && stale.current[0].fields.body === body, 'a device saving from an older revision gets the newer state back, nothing overwritten');
  const row = w.b.getSheetByName('Desk state').rows.find(r => r.includes(K)); row[4] = '';   // a part lost
  const bad = one(w, 'deskState', K); t(bad.corrupt && bad.fields.body === undefined, 'a missing part is reported as damaged, never returned as a shorter state'); }

// ---------- 11. the mailbox: writers that only reach the Sheet ----------
{ const w = world(), req = w.b.insertSheet('Save requests'); req.appendRow(['When', 'Op', 'From', 'Request', 'Result']);
  const o = op(), body = JSON.stringify({ steps: [{ entity: 'listing', changes: { address: '8 Mailbox Way' } }] });
  req.appendRow(['12/3/2026', o, 'desk', body, '']); req.appendRow(['12/3/2026', o, 'desk', body, '']);   // appended twice (a retry)
  t(w.E.call('saveDrain_') === 2 && w.read('listing').records.filter(r => r.fields.address === '8 Mailbox Way').length === 1, 'a request appended twice is applied once');
  const res = req.rows.slice(1).map(r => JSON.parse(r[4])); t(res[0].ok && res[1].ok && res[0].receipt.records[0].id === res[1].receipt.records[0].id, 'both rows get the same receipt');
  t(/sheet-desk/.test(res[0].receipt.actor) && /unverified/.test(res[0].receipt.verifiedBy), 'the receipt says plainly who: Sheet edit access, sender unverified');
  req.appendRow(['12/3/2026', op(), 'desk', JSON.stringify({ steps: [{ entity: 'offer', changes: { status: 'Accepted' } }] }), '']);
  w.E.call('saveDrain_'); t(!JSON.parse(req.rows[3][4]).ok && !w.read('offer').records.length, 'an offer can’t be saved through the mailbox (needs a verified key)');
  const w0 = w.b.writes; t(w.E.call('saveDrain_') === 0 && w.b.writes === w0, 'a second pass writes nothing'); }

// ---------- 12. agents are separate ----------
{ const w = world(), mine = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: F.HOME } }] }).receipt.records[0].id;
  t(!w.read('listing', null, OTHER).records.some(r => r.id === mine), 'another agent never reads my records');
  const x = w.save({ op: op(), steps: [{ entity: 'listing', id: mine, base: 1, changes: { status: 'Gone' } }] }, OTHER);
  t(!x.ok && x.reason === 'no such record' && one(w, 'listing', mine).fields.status === '', "another agent can't change my record (or tell it exists)");
  const o = op(); w.save({ op: o, steps: [{ entity: 'listing', changes: { address: 'mine 2' } }] });
  t(/no such operation/.test(w.save({ op: o, steps: [{ entity: 'listing', changes: { address: 'mine 2' } }] }, OTHER).reason) && w.api(OTHER, { action: 'status', op: o }).known === false, "another agent can't replay or look up my operation");
  t(/not found/.test(w.save({ op: op(), steps: [{ entity: 'seller', changes: { code: 'P' }, links: { listing: mine } }] }, OTHER).reason), "another agent can't link to my records"); }

// ---------- 13. the one-time migration: IDs on existing practice rows, nothing else changed ----------
{ const data = F.data(); data.Listings.push(['4242 Practice Ln E', 'Bonney Lake', 1, 'Withdrawn (old row)', '', '', '', '', '', '']);   // two listings, same address: ambiguous
  data.Offers.push([new Date(), '77 Other Home Rd', 'Other buyers', 'Other agent', 'X', 410000, 'Cash', 1000, 0, 'Received', '', '', '', '', '', 'yes', 'no']);   // data past the header
  const w = world(data), before = JSON.parse(JSON.stringify(w.b.toJSON()));
  const dry = w.E.call('saveMigrate_', { dry: true }); t(dry.ok && dry.wouldAdd === 7 && JSON.stringify(w.b.toJSON()) === JSON.stringify(before), 'a dry run reports and writes nothing');
  const m = w.E.call('saveMigrate_'); t(m.ok && m.added === 7, 'every existing record row gets an ID (7 rows)');
  const after = w.b.toJSON(), afterS = JSON.stringify(after); let same = true;
  Object.keys(before).forEach(tab => before[tab].forEach((r, i) => r.forEach((v, j) => { if (JSON.stringify(after[tab][i][j]) !== JSON.stringify(v)) same = false; })));
  t(same, 'no existing cell changed: only new columns at the right');
  const ids = w.read('listing').records; t(ids.length === 3 && ids.every(r => r.revision === 1 && !r.drift), 'migrated records read back at revision 1 with matching hashes');
  const s = w.read('seller').records; t(s.find(r => r.fields.code === F.OTHER).links.listing === ids.find(r => r.fields.address === '77 Other Home Rd').id, 'a seller is linked to its listing when exactly one listing has that address');
  t(!s.find(r => r.fields.code === F.CODE).links.listing && m.unlinked.some(x => /2 listings match/.test(x)), 'two listings with the same address: left unlinked and reported, never guessed');
  const w0 = w.b.writes, again = w.E.call('saveMigrate_'); t(again.ok && again.added === 0 && again.verified && JSON.stringify(w.b.toJSON()) === afterS, 'running it again changes nothing (and checks every ID again)');
  const portal = w.E.get({ api: 'seller', code: F.OTHER }); t(portal.ok && portal.home === '77 Other Home Rd', 'the seller portal still reads the Sheet the same way');
  t(w.E.get({ api: 'status', page: F.PAGE }).ok, 'the public status still reads the Sheet');
  let rip = true; try { w.E.call('ripple_'); } catch (e) { rip = false; } t(rip, 'the engine’s 15-minute pass runs on the new layout'); }
{ const w = world(); w.E.call('saveMigrate_'); const sh = w.b.getSheetByName('Sellers'), idc = sh.rows[0].indexOf('Record ID');
  sh.rows[2][idc] = sh.rows[1][idc]; sh.appendRow(['NEW-1', 'New sellers', '1 New Rd']);   // an ID copied onto another row, and a new row waiting for its ID
  const snap = snapshot(w), r = w.E.call('saveMigrate_');
  t(!r.ok && r.problems.some(p => /ID also on/.test(p)) && snapshot(w) === snap, 'a duplicated ID stops the whole migration before anything is written (the new row isn’t given an ID either)'); }
{ const data = F.data(); data.Listings[1][12] = 'stray note'; const w = world(data), r = w.E.call('saveMigrate_'), sh = w.b.getSheetByName('Listings');
  t(r.ok && sh.rows[1][12] === 'stray note' && sh.rows[0].indexOf('Record ID') === 13, 'a stray note past the last header is kept: the record columns go after it');
  sh.rows[0][13] = 'Notes'; const snap = snapshot(w), r2 = w.E.call('saveMigrate_');   // someone renamed the Record ID header
  t(!r2.ok && snapshot(w) === snap, 'record columns renamed or moved: stops, nothing written');
  const sv = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'q' } }] });
  t(!sv.ok && !sv.unknown && /no Record ID column.*Nothing was saved/.test(sv.reason) && snapshot(w) === snap, 'and a save refuses too, rather than starting a second set of IDs'); }
{ const w = world(); crashAfter(w, 3); try { w.E.call('saveMigrate_'); } catch (e) { } w.b.onWrite = null;   // journal + Listings landed, the other tabs didn't
  const r = w.E.call('saveMigrate_'); t(r.ok && w.read('seller').records.length === 2 && w.read('offer').records.length === 1 && w.read('listing').records.length === 2, 'a migration stopped half way is finished by running it again');
  t(new Set(w.read('listing').records.map(x => x.id)).size === 2, 'and no row got a second ID'); }

// ---------- 15. code review (Dec 3): full tabs, formulas, a bad journal row, plan cells, the off switch ----------
{ const w = world(), sh = w.b.getSheetByName('To do'); sh.maxRows = sh.rows.length;   // a tab with no empty rows left (getRange can't reach past it)
  const r = w.save({ op: op(), steps: [{ append: 'To do', values: [['12/3/2026', 'Order sign', F.HOME, '', 'r9', 'Open', '', '']] }] });
  t(r.ok && sh.rows[sh.getLastRow() - 1][1] === 'Order sign', 'an append to a tab with no empty rows left adds the row first, then saves');
  const L = w.b.getSheetByName('Listings'); w.E.call('saveMigrate_'); L.maxRows = L.rows.length;
  const c = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'Full Tab Rd' } }] });
  t(c.ok && one(w, 'listing', c.receipt.records[0].id).fields.address === 'Full Tab Rd', 'a new record on a full tab is saved too');
  const o = op(), y = world(), ty = y.b.getSheetByName('To do'); ty.maxRows = ty.rows.length; y.E.call("saveLog_"); crashAfter(y, 1);   // stopped right after the intent, before the rows were added
  try { y.E.call('saveRun_', { id: 'chris:office', actor: 'office', agent: 'chris', by: 'office key', owner: true }, { op: o, steps: [{ append: 'To do', values: [['12/3/2026', 'Stake sign', F.HOME, '', 'r8', 'Open', '', '']] }] }); } catch (e) { }
  y.b.onWrite = null; y.E.call('saveRecover_');
  t(y.journal().find(j => j[0] === o)[6] === 'committed' && ty.rows.filter(x => x[1] === 'Stake sign').length === 1, 'recovery of an append whose rows were never added finishes it once'); }
{ const w = world(); w.E.call('saveMigrate_'); const sh = w.b.getSheetByName('Listings'), ad = sh.rows.findIndex((r, i) => i > 0 && r[0]) + 1;
  sh._formula(ad, 6, '=HYPERLINK("https://example.test/p")', sh.rows[ad - 1][5]); sh._formula(ad, 11, '=C' + ad + '*2', '');   // a formula in a field the save doesn't change, and one in a column past the fields
  const id = w.read('listing').records.find(r => r.row === ad || r.fields.address === sh.rows[ad - 1][0]).id, rec = one(w, 'listing', id);
  const r = w.save({ op: op(), steps: [{ entity: 'listing', id, base: rec.revision, changes: { status: 'Pending' } }] });
  t(r.ok && sh.rows[ad - 1][5] === '=HYPERLINK("https://example.test/p")' && sh.rows[ad - 1][10] === '=C' + ad + '*2' && sh.rows[ad - 1][3] === 'Pending', 'a save writes only the cells it changes: formulas elsewhere in the row stay formulas'); }
{ const w = world(); w.E.call('saveRecover_'); const log = w.b.getSheetByName('Saves') || (w.E.call('saveLog_'), w.b.getSheetByName('Saves'));
  log.appendRow(['op-bad-row', new Date(), 'chris', 'office', 'office key', 'save', 'intent', '{}', '', '', '~' + JSON.stringify([{ t: 'rec', e: 'nosuch', id: 'X-1' }])]);   // a journal row recovery can't handle
  const tries = []; for (let k = 0; k < 3; k++) { const r = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'After bad row ' + k } }] }); tries.push(r.ok); }
  const row = w.journal().find(j => j[0] === 'op-bad-row');
  t(tries.every(Boolean), 'a journal row recovery can’t finish never blocks later saves');
  t(row[6] === 'needs a look' && /after 3 tries/.test(row[9]), 'it is tried 3 times, then waits for Chris ("needs a look"), nothing more changed'); }
{ const w = world(), body = '=' + 'x'.repeat(50000) + "'tail";
  const L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'Plan Cells Rd' } }] }).receipt.records[0].id;
  const r = w.save({ op: op(), steps: [{ entity: 'deskState', changes: { listing: L, body }, links: { listing: L } }] }), j = w.journal().slice(-1)[0];
  t(r.ok && j.slice(10).filter(v => v !== '' && v != null).every(v => String(v)[0] === '~'), 'every journal plan cell starts with "~" (a slice starting with = or \' is never a formula)');
  t(w.E.call('saveLogRead_', w.b.getSheetByName('Saves'), w.journal().length + 1).plan[0].after.length > 0, 'and the plan reads back whole'); }
{ const b = new Book('P', F.data()), E = loadEngine({ books: { P: b }, props: { SHEET_ID: 'P', OFFICE_KEY: OFFICE, OWNER_AGENT: 'chris' } }), w0 = b.writes;
  const r = E.post({ type: 'save', key: OFFICE, action: 'save', op: op(), steps: [{ entity: 'listing', changes: { address: 'Off Rd' } }] });
  t(!r.ok && r.off && b.writes === w0 && !b.getSheetByName('Saves'), 'until SAVE_PATH is "on", the endpoint refuses and writes nothing');
  t(E.post({ type: 'office', key: OFFICE, op: 'ping' }).principal === undefined, 'and the Office’s ping returns no principal, so the screens keep their old writes'); }
{ const w = world(); w.E.call('saveMigrate_'); const sh = w.b.getSheetByName('To do'); sh.appendRow(['12/1/2026', 'Call lender', F.HOME, '', 'r1', 'Open', '', '']);
  const n = sh.getLastRow(); sh._formula(n, 8, '=F' + n, 'Open'); const L = w.read('listing').records[0];
  const o = op(); crashAfter(w, 1);   // intent, then the range landed, then stopped before the listing part
  try { w.E.call('saveRun_', { id: 'chris:office', actor: 'office', agent: 'chris', by: 'office key', owner: true }, { op: o, steps: [{ range: "'To do'!F" + n + ':H' + n, values: [['Done', '12/3/2026', 'x']], expect: [['Open', '', 'Open']] }, { entity: 'listing', id: L.id, base: L.revision, changes: { status: 'Pending' } }] }); } catch (e) { }
  w.b.onWrite = null; const lr = w.b.getSheetByName('Listings').rows.find(r => r.includes(L.id)); lr[1] = 'Edited by hand';   // the listing changed meanwhile: recovery undoes the range part
  const before = sh.rows[n - 1][5]; w.E.call('saveRecover_');
  t(before === 'Done' && sh.rows[n - 1][5] === 'Open' && sh.rows[n - 1][7] === '=F' + n && lr[1] === 'Edited by hand', 'a cell-range part undone by recovery puts a formula back as a formula'); }
{ const w = world(), r = w.save({ op: op(), steps: [{ append: 'To do', values: [['12/3/2026', '-5', '+1 253 555 0100', '=1+1', 'r7', 'Open', '', '']] }] }), sh = w.b.getSheetByName('To do'), row = sh.rows[sh.getLastRow() - 1];
  const wrote = w.E.call('saveLogRead_', w.b.getSheetByName('Saves'), w.journal().length + 1).plan[0].after[0];
  t(r.ok && row[1] === -5 && wrote[2] === "'+1 253 555 0100" && wrote[3] === "'=1+1", 'old-style cell writes: a number stays a number; a phone number or "=" is kept as text, never run'); }

// ---------- 16. Codex verdict (Dec 3): one part per record; committed-only reads; the lease contract; a resumable migration ----------
// one part per record: contradictory or disjoint changes to one record in one operation are refused; put in one part they land once
{ const w = world(), L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '1 Target Rd', status: 'Active', price: 500000 } }] }).receipt.records[0].id, w0 = w.b.writes, j0 = w.journal().length;
  const contra = { op: op(), steps: [{ entity: 'listing', id: L, base: 1, changes: { status: 'Pending' } }, { entity: 'listing', id: L, base: 1, changes: { status: 'Sold' } }] };
  const r1 = w.save(contra);
  t(!r1.ok && /twice/.test(r1.reason) && w.b.writes === w0 && w.journal().length === j0, 'contradictory changes to one record in two parts: refused, nothing written, no journal row');
  t(/twice/.test(w.save(contra).reason) && w.b.writes === w0, 'sent again: the same refusal, still nothing written');
  t(/twice/.test(w.save({ op: op(), steps: [{ entity: 'listing', id: L, base: 1, changes: { status: 'Pending' } }, { entity: 'listing', id: L, base: 1, changes: { price: 495000 } }] }).reason) && one(w, 'listing', L).revision === 1, 'disjoint changes in two parts are refused the same way (one part per record)');
  t(/both as records and by cell range/.test(w.save({ op: op(), steps: [{ entity: 'listing', id: L, base: 1, changes: { status: 'x' } }, { range: "'Listings'!D2", values: [['y']], expect: [['']] }] }).reason || ''), 'one save can’t change a tab both as records and by cell range');
  const sh = w.b.getSheetByName('To do'); sh.appendRow(['12/1/2026', 'Call lender', F.HOME, '', 'r1', 'Open', '', '']);
  t(/same cells/.test(w.save({ op: op(), steps: [{ range: "'To do'!F2:G2", values: [['Done', 'x']], expect: [['Open', '']] }, { range: "'To do'!G2", values: [['y']], expect: [['']] }] }).reason || '') && sh.rows[1][5] === 'Open', 'two parts that change the same cells are refused, nothing written'); }
{ const merged = (L, o) => ({ op: o, steps: [{ entity: 'listing', id: L, base: 1, changes: { status: 'Pending', price: 495000 } }, { entity: 'seller', changes: { code: 'PX-T', home: '1 Target Rd', status: 'Pending' }, links: { listing: L } }] });
  const mk = () => { const w = world(); w.E.call('saveCtxTab_', { tabs: {} }, 'seller', true); return { w, L: w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '1 Target Rd', status: 'Active', price: 500000 } }] }).receipt.records[0].id }; };
  const z = mk(), w0 = z.w.b.writes; z.w.save(merged(z.L, op())); const n = z.w.b.writes - w0; let ok = true, firstRevs = null;
  for (let k = 0; k <= n; k++) {
    const y = mk(), o = op(); crashAfter(y.w, k); try { y.w.E.call('saveRun_', P_OFFICE, merged(y.L, o)); } catch (e) { } y.w.b.onWrite = null;
    const r = y.w.save(merged(y.L, o)), v = one(y.w, 'listing', y.L), sellers = y.w.read('seller').records.filter(x => x.fields.code === 'PX-T');
    const revIds = (r.receipt && r.receipt.records || []).map(x => x.revId);
    if (!(r.ok && v.revision === 2 && v.fields.status === 'Pending' && v.fields.price === 495000 && sellers.length === 1 && sellers[0].revision === 1 && new Set(revIds).size === 2 && revIds.includes(y.L + '@2'))) { ok = false; console.log('  one-part stop ' + k + ': ' + JSON.stringify(r).slice(0, 200)); }
    y.w.save({ op: op(), steps: [{ entity: 'listing', id: y.L, base: 2, changes: { status: 'Sold' } }] });
    const rp = y.w.save(merged(y.L, o)), rv = (rp.records || []).find(x => x.id === y.L);
    if (!(rp.repeat && rv && rv.revision === 2 && rv.fields.status === 'Pending' && rv.fields.price === 495000 && rv.asCommitted)) { ok = false; console.log('  replay ' + k + ': ' + JSON.stringify(rp).slice(0, 200)); }
  }
  t(ok, 'both changes in one part, stopped after each of its ' + n + ' writes and retried: one new revision with exactly those values, one seller, unique revision IDs; a later replay answers with what was committed then, not today’s record'); }

// committed-only reads: at every write of a transition, even when recovery itself can't write, a read never shows a half-applied state
{ const x0 = dealWorld(), w0 = x0.w.b.writes; x0.w.save(accept(x0, op())); const n = x0.w.b.writes - w0; let ok = true, sawHeld = 0;
  const states = y => [['offer', y.O], ['listing', y.L], ['seller', y.S]].map(([e, id]) => { const v = one(y.w, e, id); return v.held ? 'H' : v.fields.status; }).join('/');
  for (let k = 0; k <= n; k++) {
    const y = dealWorld(), o = op(); crashAfter(y.w, k); try { y.w.E.call('saveRun_', P_OFFICE, accept(y, o)); } catch (e) { }
    y.w.b.onWrite = null; y.w.b.down = true;   // Sheets refuses every write now: recovery can't finish or undo anything
    const during = states(y); if (during === 'H/H/H') sawHeld++;
    if (['H/H/H', 'Received/Active/Active', 'Accepted/Pending/Pending'].indexOf(during) < 0) { ok = false; console.log('  read during stop ' + k + ': ' + during); }
    y.w.b.down = false;
    const after = states(y), deals = y.w.read('buyerDeal').records.length;
    if (!((after === 'Received/Active/Active' && deals === 0) || (after === 'Accepted/Pending/Pending' && deals === 1))) { ok = false; console.log('  read after stop ' + k + ': ' + after + ' deals ' + deals); }
  }
  t(ok && sawHeld > 0, 'a read at any point of a stopped transition shows all-before, all-after, or "held" (never a mix), and once recovery can run, all-before or all-after (' + sawHeld + ' of ' + (n + 1) + ' stops read as held)'); }
// a recovery that keeps failing: its records stay held through every later save, other records save, and Chris closes it
{ const x = dealWorld(), o = op(); crashAfter(x.w, 2); try { x.w.E.call('saveRun_', P_OFFICE, accept(x, o)); } catch (e) { } x.w.b.onWrite = null;
  const off = x.w.b.getSheetByName('Offers'), rc = off.rows[0].indexOf('Revision'); off.rows[0][rc] = 'Rev';   // someone renamed a record column: recovery can't touch Offers
  const tries = [];
  for (let k = 0; k < 3; k++) { const before = x.w.b.writes, h = x.w.save({ op: op(), steps: [{ entity: 'listing', id: x.L, base: 1, changes: { status: 'Withdrawn' } }] }); tries.push(h.held && /stopped part way/.test(h.reason)); }
  const L2 = x.w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '2 Unrelated Rd' } }] });
  const jl = x.w.journal().find(r => r[0] === o);
  t(tries.every(Boolean) && jl[6] === 'needs a look' && /after 3 tries/.test(jl[9]), 'a save to a record the stopped transition touched is refused as "held" on every try; after 3 failed recoveries it waits for Chris');
  t(L2.ok && one(x.w, 'listing', x.L).held && one(x.w, 'seller', x.S).held, 'records it didn’t touch still save; the ones it touched read as held (no fields)');
  off.rows[0][rc] = 'Revision';
  t(x.w.save({ op: op(), steps: [{ entity: 'listing', id: x.L, base: 1, changes: { status: 'Withdrawn' } }] }).held, 'even with the column fixed, they stay held until Chris closes it');
  t(/only the owner/.test(x.w.api(WORKER, { action: 'resolve', op: o }).reason), 'only the owner can close it');
  t(x.w.api(OFFICE, { action: 'resolve', op: o }).ok && x.w.journal().find(r => r[0] === o)[6] === 'resolved by the owner', 'Chris closes it');
  const lv = one(x.w, 'listing', x.L); t(!lv.held && x.w.save({ op: op(), steps: [{ entity: 'listing', id: x.L, base: lv.revision, changes: { status: 'Withdrawn' } }] }).ok, 'then the record reads and saves again (from its current revision)'); }
{ const w = world(), L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '3 Lost Row Rd' } }] }).receipt.records[0].id, log = w.b.getSheetByName('Saves');
  log.appendRow(['op-unreadable-1', new Date(), 'chris', 'office', 'office key', 'save', 'needs a look', 'not json', '', '', '~{broken']);   // nobody can tell what it touched
  const r = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '4 New Rd' } }] }), v = one(w, 'listing', L);
  t(r.held && v.held, 'a stopped save whose journal row can’t be read closes saving and reading for its agent (fail closed) until Chris closes it');
  t(w.api(OFFICE, { action: 'resolve', op: 'op-unreadable-1' }).ok && w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '4 New Rd' } }] }).ok, 'and opens again when he does');
  t(one(w, 'listing', L, OTHER) === undefined && w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'other agent' } }] }, OTHER).ok, 'another agent is never held by my journal rows'); }

// the lease contract: the holder is the verified caller; replay answers with the generation granted then; fences bind the claim and its listing
{ const w = world(), L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '5 Lease Rd' } }] }).receipt.records[0].id, L2 = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '6 Other Lease Rd' } }] }).receipt.records[0].id;
  const ao = op(), a = w.api(WORKER, { action: 'lease', op: ao, listing: L, kind: 'preview', holder: 'pretend-to-be-someone' });
  t(a.ok && a.generation === 1 && a.holder === 'chris:preview-worker', 'the job’s holder is the verified principal from the key, never a name in the request');
  const c = w.api(WORKER2, { action: 'lease', op: op(), listing: L, kind: 'preview' });
  t(!c.ok && c.taken && one(w, 'job', a.job).fields.generation === 1, 'a concurrent claim by another worker while the lease is live is refused; the generation doesn’t move');
  const lr = () => one(w, 'listing', L).revision;
  t(w.save({ op: op(), fence: { job: a.job, generation: 1 }, steps: [{ entity: 'listing', id: L, base: lr(), changes: { photo: 'x' } }] }, WORKER2).stale, 'another worker can’t write under this run’s fence, even with the right generation');
  const wrong = w.save({ op: op(), fence: { job: a.job, generation: 1 }, steps: [{ entity: 'listing', id: L2, base: 1, changes: { photo: 'x' } }] }, WORKER);
  t(!wrong.ok && /outside this job/.test(wrong.reason) && one(w, 'listing', L2).fields.photo === '', 'a result for another listing is refused under this job’s fence (wrong-job result)');
  t(!w.save({ op: op(), fence: { job: a.job, generation: 1 }, steps: [{ entity: 'job', changes: { kind: 'other', state: 'running' } }] }, WORKER).ok, 'a run can’t make other job records under its fence');
  t(/fence|owner/.test(w.save({ op: op(), steps: [{ entity: 'job', id: a.job, base: one(w, 'job', a.job).revision, changes: { state: 'done' } }] }, WORKER).reason || ''), 'a worker can’t change a job record without its fence');
  const jrow = w.b.getSheetByName('Jobs').rows.find(r => r.includes(a.job)); jrow[4] = new Date(Date.now() - 60000);   // the lease runs out
  const exp = w.save({ op: op(), fence: { job: a.job, generation: 1 }, steps: [{ entity: 'listing', id: L, base: lr(), changes: { photo: 'x' } }] }, WORKER);
  t(exp.stale && /ran out/.test(exp.reason) && one(w, 'listing', L).fields.photo === '', 'after its lease runs out, a run’s writes are fenced out');
  const b = w.api(WORKER2, { action: 'lease', op: op(), listing: L, kind: 'preview' });
  t(b.ok && b.job === a.job && b.generation === 2 && b.holder === 'chris:preview-worker-2', 'after expiry another worker takes over: generation 2, held by it');
  const re = w.api(WORKER, { action: 'lease', op: ao, listing: L, kind: 'preview', holder: 'pretend-to-be-someone' });
  t(re.ok && re.repeat && re.generation === 1 && re.holder === 'chris:preview-worker' && one(w, 'job', a.job).fields.generation === 2, 'replaying the old claim answers with the generation it was granted (1), not the job’s current one, and changes nothing');
  t(w.save({ op: op(), fence: { job: a.job, generation: re.generation }, steps: [{ entity: 'listing', id: L, base: lr(), changes: { photo: 'old' } }] }, WORKER).stale, 'and that replayed claim can’t write');
  t(/no such operation/.test(w.api(WORKER2, { action: 'lease', op: ao, listing: L, kind: 'preview' }).reason || ''), 'another worker can’t replay (or learn) someone else’s claim');
  const good = w.save({ op: op(), fence: { job: b.job, generation: 2 }, steps: [{ entity: 'listing', id: L, base: lr(), changes: { photo: 'new' } }, { entity: 'job', id: b.job, base: one(w, 'job', b.job).revision, changes: { state: 'done', output: 'new' } }] }, WORKER2);
  t(good.ok && one(w, 'listing', L).fields.photo === 'new' && good.receipt.lease === undefined, 'the current claim writes its listing and finishes its job, together');
  const ow = w.api(OFFICE, { action: 'lease', op: op(), listing: L, kind: 'preview' }); t(ow.ok && ow.generation === 3, 'the owner can always start a new run (generation 3)'); }

// the migration: stopped after any write, it is settled and finished by running it again, and saving stays closed until it checks out
{ const ref = world(), w0 = ref.b.writes; ref.E.call('saveMigrate_'); const n = ref.b.writes - w0; let ok = true, closed = 0;
  for (let k = 0; k < n; k++) {
    const y = world(); crashAfter(y, k); try { y.E.call('saveMigrate_'); } catch (e) { } y.b.onWrite = null;
    const open = y.journal().some(r => /^migrate/.test(r[5]) && r[6] === 'intent');
    if (open) { const s = y.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'during' } }] }); if (s.held && /migration/.test(s.reason)) closed++; else { ok = false; console.log('  migration stop ' + k + ': a save went through ' + JSON.stringify(s).slice(0, 120)); } }
    const r = y.E.call('saveMigrate_');
    const left = y.journal().filter(j => /^migrate/.test(j[5]) && /^(intent|undoing|needs a look)$/.test(j[6])).length;
    const bad = y.E.call('saveMigrateVerify_', y.b, {});
    if (!(r.ok && r.verified && left === 0 && bad.length === 0 && y.read('listing').records.length === 2 && y.read('seller').records.length === 2 && y.read('offer').records.length === 1)) { ok = false; console.log('  migration stop ' + k + ': ' + JSON.stringify(r).slice(0, 200) + ' open ' + left + ' ' + bad.join(';')); }
    if (!y.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'after' } }] }).ok) { ok = false; console.log('  migration stop ' + k + ': still closed'); }
  }
  t(ok && closed > 0, 'a migration stopped after each of its ' + n + ' writes: saving stays closed meanwhile (' + closed + ' stops), then running it again finishes it, checks every ID and link, and opens saving'); }
{ const w = world(); let tampered = false;
  w.b.onWrite = (name, row) => { const sh = w.b.getSheetByName('Sellers'); if (name === 'Sellers' && row > 1 && !tampered && sh.rows[0].indexOf('Agent') >= 0) { tampered = true; sh.rows[1][sh.rows[0].indexOf('Agent')] = ''; } };   // a cell changed as it landed
  const r = w.E.call('saveMigrate_'); w.b.onWrite = null; const parent = w.journal().find(j => j[5] === 'migrate');
  t(!r.ok && r.verified === false && r.problems.some(p => /Sellers row 2/.test(p)) && parent[6] === 'needs a look', 'a migration whose IDs don’t check out after writing is never reported done: it says what is wrong');
  t(/migration/.test(w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'x' } }] }).reason || '') && /migration/.test(w.api(OFFICE, { action: 'resolve', op: parent[0] }).reason), 'saving stays closed, and it can’t be waved through: only a run that checks out opens it');
  const sh = w.b.getSheetByName('Sellers'); sh.rows[1][sh.rows[0].indexOf('Agent')] = 'chris';   // fixed
  const r2 = w.E.call('saveMigrate_');
  t(r2.ok && r2.verified && /finished by/.test(w.journal().find(j => j[0] === parent[0])[6]) && w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'x' } }] }).ok, 'once fixed, running it again checks everything, closes the earlier run and opens saving'); }
{ const w = world(); crashAfter(w, 4); try { w.E.call('saveMigrate_'); } catch (e) { } w.b.onWrite = null;   // journal tab, parent, chunk row and header landed; the chunk's IDs didn't
  const chunk = w.journal().find(j => j[5] === 'migrate-tab' && j[6] === 'intent'); const sh = w.b.getSheetByName('Saves'), at = sh.rows.findIndex(r => r === chunk);
  const L = w.b.getSheetByName('Listings'), idc = L.rows[0].indexOf('Record ID');
  if (chunk && idc >= 0) { const plan = JSON.parse(String(chunk[10]).slice(1)); const [row, cells] = plan[0].rows[0]; while (L.rows[row - 1].length < idc) L.rows[row - 1].push(''); L.rows[row - 1].splice(idc, 5, ...cells); }   // one row of a chunk landed by itself (a hand edit)
  const r = w.E.call('saveMigrate_');
  t(chunk && !r.ok && r.problems.some(p => /landed on 1 of/.test(p)) && w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'x' } }] }).held, 'a chunk that only partly landed stops the migration for a look (nothing more written)'); }

// code review of the above (Dec 3)
{ const x = dealWorld(), o = op(); crashAfter(x.w, 2); try { x.w.E.call('saveRun_', P_OFFICE, accept(x, o)); } catch (e) { } x.w.b.onWrite = null;
  const off = x.w.b.getSheetByName('Offers'), rc = off.rows[0].indexOf('Revision'); off.rows[0][rc] = 'Rev'; for (let k = 0; k < 3; k++) x.w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'n' + k } }] }); off.rows[0][rc] = 'Revision';
  const lst = x.w.b.getSheetByName('Listings'), row = lst.rows.findIndex(r => r.includes(x.L)) + 1, before = lst.rows[row - 1][3];
  const r = x.w.save({ op: op(), steps: [{ range: "'Listings'!D" + row, values: [['Sold']], expect: [[before]] }] });
  t(r.held && lst.rows[row - 1][3] === before, 'a cell write can’t reach a record a stopped save still holds (refused, cell unchanged)'); }
{ const w = world(), L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '7 Scope Rd' } }] }).receipt.records[0].id, L2 = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '8 Elsewhere Rd' } }] }).receipt.records[0].id;
  const a = w.api(WORKER, { action: 'lease', op: op(), listing: L, kind: 'preview' }), jr = one(w, 'job', a.job).revision;
  const hop = w.save({ op: op(), fence: { job: a.job, generation: 1 }, steps: [{ entity: 'job', id: a.job, base: jr, changes: { listing: L2 }, links: { listing: L2 } }] }, WORKER);
  const after = w.save({ op: op(), fence: { job: a.job, generation: 1 }, steps: [{ entity: 'listing', id: L2, base: 1, changes: { photo: 'hijack' } }] }, WORKER);
  t(!hop.ok && !after.ok && one(w, 'listing', L2).fields.photo === '' && one(w, 'job', a.job).links.listing === L, 'a run can’t point its job at another listing (only state and output change), so it can’t reach that listing'); }
{ const w = world(); t(w.E.call('saveMigrate_').ok, 'setup: migrated');
  const sh = w.b.getSheetByName('Sellers'), lc = sh.rows[0].indexOf('Links'), r = sh.rows.findIndex((x, i) => i > 0 && x[lc]); sh.rows[r][lc] = JSON.stringify({ listing: 'L-00000000000000000000' });
  const m = w.E.call('saveMigrate_');
  t(!m.ok && !/were written/.test(m.reason) && /link listing/.test(m.problems.join(' ')) && w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'x' } }] }).held, 'a run with nothing to add that doesn’t check out says so (nothing written) and closes saving too');
  sh.rows[r][lc] = ''; const m2 = w.E.call('saveMigrate_'); t(m2.ok && w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'x' } }] }).ok, 'fixed and run again: open'); }
{ const w = world(), req = w.b.insertSheet('Save requests'); req.appendRow(['When', 'Op', 'From', 'Request', 'Result']);
  const L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '9 Mailbox Rd' } }] }).receipt.records[0].id, log = w.b.getSheetByName('Saves');
  log.appendRow(['op-held-row-1', new Date(), 'chris', 'office', 'office key', 'save', 'needs a look', JSON.stringify({ records: [{ entity: 'listing', id: L, revision: 2 }] }), '', '', '~[]']);
  const o = op(), body = JSON.stringify({ steps: [{ entity: 'listing', id: L, base: 1, changes: { status: 'Active' } }] }); req.appendRow(['12/3/2026', o, 'desk', body, '']);
  w.E.call('saveDrain_'); t(req.rows[1][4] === '', 'a mailbox request that waits on a held record is left for the next pass (not answered as refused)');
  w.api(OFFICE, { action: 'resolve', op: 'op-held-row-1' }); w.E.call('saveDrain_'); t(JSON.parse(req.rows[1][4]).ok && one(w, 'listing', L).fields.status === 'Active', 'once Chris closes the held save, the next pass applies it');
  req.appendRow(['12/3/2026', o, 'Desk app', body, '']); w.E.call('saveDrain_');
  t(JSON.parse(req.rows[2][4]).ok && JSON.parse(req.rows[2][4]).receipt.op === o, 'the same op appended again with a different "From" gets the same receipt (From is not an identity)'); }
{ const w = world(), o = op(), body = { op: o, steps: [{ entity: 'listing', changes: { address: '10 Text Rd', launchPlan: '=SUM(x)' } }] };
  const a = w.save(body), b = w.save(body);
  t(a.records[0].fields.launchPlan === '=SUM(x)' && b.repeat && b.records[0].fields.launchPlan === '=SUM(x)', 'a replay shows text as the Sheet does (no stray apostrophe), the same as the first answer'); }

// ---------- 14. through the web app itself ----------
{ const w = world(), r = w.E.post({ type: 'save', key: OFFICE, action: 'save', op: op(), steps: [{ entity: 'listing', changes: { address: 'Via doPost Rd' } }] });
  t(r.ok && r.receipt.records[0].revision === 1, 'doPost routes type "save" to the save path');
  t(w.E.post({ type: 'office', key: OFFICE, op: 'ping' }).principal === 'chris:office', 'the Office’s ping returns its verified principal'); }

console.log((fail ? 'FAIL' : 'PASS') + ': one save path (' + pass + ' checks' + (fail ? ', ' + fail + ' failed' : '') + ')'); process.exit(fail ? 1 : 0);
