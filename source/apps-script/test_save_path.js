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
  const E = loadEngine({ books: { P: b }, props: { SHEET_ID: 'P', OFFICE_KEY: OFFICE, OWNER_AGENT: 'chris', SAVE_PATH: 'on', SAVE_SECRET: 'practice-only-secret-not-for-live-use-0001',
    WRITER_KEYS: JSON.stringify({ [dig(WORKER)]: { actor: 'preview-worker', agent: 'chris', entities: ['job', 'listing'] }, [dig(WORKER2)]: { actor: 'preview-worker-2', agent: 'chris', entities: ['job', 'listing'] }, [dig(OTHER)]: { actor: 'office', agent: 'pat', entities: ['listing', 'seller', 'offer', 'buyerDeal', 'document', 'job', 'deskState'] } }) } });
  const api = (key, body) => E.call('saveEndpoint_', Object.assign({ type: 'save', key }, body));
  return { E, b, api, save: (body, key) => api(key || OFFICE, Object.assign({ action: 'save' }, body)), read: (entity, id, key) => api(key || OFFICE, { action: 'read', entity, id }),
    rows: tab => (b.getSheetByName(tab) || { rows: [] }).rows, journal: () => (b.getSheetByName('Saves') || { rows: [[]] }).rows.slice(1) };
}
const one = (w, e, id, key) => (w.read(e, id, key).records || [])[0];
const crashAfter = (w, k) => { let left = k; w.b.onWrite = () => { if (--left < 0) { w.b.onWrite = null; throw new Error('stopped on purpose'); } }; };
const snapshot = w => JSON.stringify(w.b.toJSON());
const jrow = (w, o, kind, state, receipt, plan, agent) => w.E.call('saveJournal_', w.E.call('saveLog_'), o, { agent: agent || 'chris', actor: 'office', by: 'office key' }, kind, state, receipt, '', plan);   // a row as the engine writes it (signed, on its open list)
const inspect = (w, e, id) => (w.api(OFFICE, { action: 'read', entity: e, id, inspect: true }).records || [])[0];
const named = (w, e, id) => { const v = inspect(w, e, id); return { entity: e, id, revision: v.revision, hash: v.contentHash }; };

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
  t(rawOne(x.w, 'offer', x.O).fields.status === 'Received' && rawOne(x.w, 'offer', x.O).revision === 3, 'a part that landed is undone as a NEW revision holding its old content (revision 3, not back to 1)');
  t(allStateRaw(x) === 'Received/Active/Withdrawn/0', 'the other change is kept and nothing else moved');
  t(x.w.journal().find(r => r[0] === o)[6] === 'needs a look' && one(x.w, 'offer', x.O).held && one(x.w, 'seller', x.S).held, 'a part changed meanwhile, so it can\u2019t be checked as rolled back: it stays held for Chris ("needs a look"), never readable as a mix');
  const re = x.w.save(accept(x, o)); t(!re.ok && re.repeat && re.held, 'replaying that operation never re-applies it (held: keep the change)'); }
// stopped while undoing: the next recovery finishes the undo, once
{ const x = dealWorld(), o = op(); crashAfter(x.w, 4);   // intent, offer (+hash), listing (+hash) landed: 5 writes
  try { x.w.E.call('saveRun_', { id: 'chris:office', actor: 'office', agent: 'chris', by: 'office key', owner: true }, accept(x, o)); } catch (e) { }
  x.w.b.onWrite = null; const sh = x.w.b.getSheetByName('Sellers'); sh.rows.find(r => r.includes(x.S))[5] = 'Withdrawn';
  crashAfter(x.w, 2); try { x.w.E.call('saveRecover_'); } catch (e) { } x.w.b.onWrite = null;   // stops after "undoing" + the offer's undo (row and hash)
  t(x.w.journal().find(r => r[0] === o)[6] === 'undoing', 'setup: recovery itself stopped part way through the undo');
  x.w.E.call('saveRecover_');
  t(allStateRaw(x) === 'Received/Active/Withdrawn/0' && rawOne(x.w, 'offer', x.O).revision === 3 && rawOne(x.w, 'listing', x.L).revision === 3 && x.w.journal().find(r => r[0] === o)[6] === 'needs a look', 'the next recovery finishes the undo, each part undone exactly once (and it stays held: the seller changed meanwhile)'); }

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
  const L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '8 Mailbox Way' } }] }).receipt.records[0].id;
  const o = op(), body = JSON.stringify({ steps: [{ entity: 'deskState', changes: { listing: L, body: 'mailbox desk' }, links: { listing: L } }] });
  req.appendRow(['12/3/2026', o, 'desk', body, '']); req.appendRow(['12/3/2026', o, 'desk', body, '']);   // appended twice (a retry)
  t(w.E.call('saveDrain_') === 2 && w.read('deskState').records.filter(r => r.fields.body === 'mailbox desk').length === 1, 'a request appended twice is applied once');
  const res = req.rows.slice(1).map(r => JSON.parse(r[4])); t(res[0].ok && res[1].ok && res[0].receipt.records[0].id === res[1].receipt.records[0].id, 'both rows get the same receipt');
  t(/sheet-desk/.test(res[0].receipt.actor) && /unverified/.test(res[0].receipt.verifiedBy), 'the receipt says plainly who: Sheet edit access, sender unverified');
  req.appendRow(['12/3/2026', op(), 'desk', JSON.stringify({ steps: [{ entity: 'offer', changes: { status: 'Accepted' } }] }), '']);
  w.E.call('saveDrain_'); t(!JSON.parse(req.rows[3][4]).ok && !w.read('offer').records.length, 'an offer can’t be saved through the mailbox (needs a verified key)');
  const w0 = w.b.writes; t(w.E.call('saveDrain_') === 0 && w.b.writes === w0 && /^Drained \S+ agent=chris$/.test(req.rows[0][5]), 'a second pass writes nothing (its stamp in F1, "Drained <time> agent=chris", is still fresh)');
  req.rows[0][5] = 'Drained 2026-12-01T00:00:00.000Z agent=chris'; w.E.call('saveDrain_'); t(req.rows[0][5] !== 'Drained 2026-12-01T00:00:00.000Z agent=chris', 'an old stamp is renewed by the next pass that finishes');
  req.rows[0][5] = 'Drained 2026-12-01T00:00:00.000Z agent=chris'; req.appendRow(['12/3/2026', op(), 'desk', JSON.stringify({ steps: [{ entity: 'deskState', changes: { listing: 'x', body: 'y' } }] }), '']);
  w.E.lock.busy = true; w.E.call('saveDrain_'); w.E.lock.busy = false; t(req.rows[0][5] === 'Drained 2026-12-01T00:00:00.000Z agent=chris', 'a pass that couldn’t get through (busy) doesn’t renew the stamp'); }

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
  jrow(w, 'op-bad-row', 'save', 'intent', {}, [{ t: 'rec', e: 'nosuch', id: 'X-1' }]);   // a (genuine) journal row recovery can't handle
  const tries = []; for (let k = 0; k < 3; k++) { const r = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'After bad row ' + k } }] }); tries.push(r.ok); }
  const row = w.journal().find(j => j[0] === 'op-bad-row');
  t(tries.every(Boolean), 'a journal row recovery can’t finish never blocks later saves');
  t(row[6] === 'needs a look' && /after 3 tries/.test(row[9]), 'it is tried 3 times, then waits for Chris ("needs a look"), nothing more changed'); }
{ const w = world(), body = '=' + 'x'.repeat(50000) + "'tail";
  const L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'Plan Cells Rd' } }] }).receipt.records[0].id;
  const r = w.save({ op: op(), steps: [{ entity: 'deskState', changes: { listing: L, body } }] }), j = w.journal().slice(-1)[0];
  t(r.ok && j.slice(11).filter(v => v !== '' && v != null).every(v => String(v)[0] === '~'), 'every journal plan cell starts with "~" (a slice starting with = or \' is never a formula)');
  const jr = w.E.call('saveLogRead_', w.b.getSheetByName('Saves'), w.journal().length + 1);
  t(jr.signed && jr.plan[0].id === r.receipt.records[0].id && !jr.plan[0].after && jr.plan.some(p => p.t === 'digest') && j.slice(11).join('').length < 2000, 'once committed, the plan reads back compacted: IDs and revisions, a digest, no 50 KB images'); }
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
{ const w = world(); let wrote = null;
  w.b.onWrite = name => { const lg = w.b.getSheetByName('Saves'); if (name === 'Saves' && !wrote && lg.getLastRow() > 1) { const jr = w.E.call('saveLogRead_', lg, lg.getLastRow()); if (jr.plan && jr.plan[0] && jr.plan[0].after) wrote = jr.plan[0].after[0]; } };   // the intent row, as written
  const r = w.save({ op: op(), steps: [{ append: 'To do', values: [['12/3/2026', '-5', '+1 253 555 0100', '=1+1', 'r7', 'Open', '', '']] }] }), sh = w.b.getSheetByName('To do'), row = sh.rows[sh.getLastRow() - 1]; w.b.onWrite = null;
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
  t(!x.w.api(OFFICE, { action: 'resolve', op: o }).ok && x.w.journal().find(r => r[0] === o)[6] === 'needs a look', 'a resolve without an outcome is refused: no flag releases it');
  const rb = x.w.api(OFFICE, { action: 'resolve', op: o, outcome: 'rollback' });
  t(rb.ok && x.w.journal().find(r => r[0] === o)[6] === 'rolled back by the owner' && allStateRaw(x) === 'Received/Active/Active/0', 'Chris rolls it back: carried out, then every part checked to be as it was');
  const lv = one(x.w, 'listing', x.L); t(!lv.held && x.w.save({ op: op(), steps: [{ entity: 'listing', id: x.L, base: lv.revision, changes: { status: 'Withdrawn' } }] }).ok, 'then the record reads and saves again (from its current revision)'); }
{ const w = world(), L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '3 Lost Row Rd' } }] }).receipt.records[0].id, log = w.b.getSheetByName('Saves');
  log.appendRow(['op-unreadable-1', new Date(), 'chris', 'office', 'office key', 'save', 'needs a look', 'not json', '', '', '', '~{broken']);   // typed into the journal: nobody can tell what it touched
  const r = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '4 New Rd' } }] }), v = one(w, 'listing', L);
  t(r.held && v.held && w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'other agent' } }] }, OTHER).held, 'a journal row that claims an open save the engine never opened closes saving and reading for every agent (its agent can\u2019t be trusted) until Chris looks');
  t(!w.api(OFFICE, { action: 'resolve', op: 'op-unreadable-1', outcome: 'rollback' }).ok && w.api(OFFICE, { action: 'resolve', op: 'op-unreadable-1', outcome: 'setaside' }).ok && w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '4 New Rd' } }] }).ok, 'he sets it aside (never applied) and saving opens again');
  t(one(w, 'listing', L, OTHER) === undefined && w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'other agent' } }] }, OTHER).ok, 'another agent never sees my records'); }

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
  t(/migration/.test(w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'x' } }] }).reason || '') && /migration/.test(w.api(OFFICE, { action: 'resolve', op: parent[0], outcome: 'forward' }).reason) && /migration/.test(w.api(OFFICE, { action: 'resolve', op: parent[0], outcome: 'reconcile', records: [] }).reason), 'saving stays closed, and it can’t be waved through: only a run that checks out opens it');
  const sh = w.b.getSheetByName('Sellers'); sh.rows[1][sh.rows[0].indexOf('Agent')] = 'chris';   // fixed
  const r2 = w.E.call('saveMigrate_');
  t(r2.ok && r2.verified && /finished by/.test(w.journal().find(j => j[0] === parent[0])[6]) && w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'x' } }] }).ok, 'once fixed, running it again checks everything, closes the earlier run and opens saving'); }
{ const w = world(); crashAfter(w, 4); try { w.E.call('saveMigrate_'); } catch (e) { } w.b.onWrite = null;   // journal tab, parent, chunk row and header landed; the chunk's IDs didn't
  const chunk = w.journal().find(j => j[5] === 'migrate-tab' && j[6] === 'intent'); const sh = w.b.getSheetByName('Saves'), at = sh.rows.findIndex(r => r === chunk);
  const L = w.b.getSheetByName('Listings'), idc = L.rows[0].indexOf('Record ID');
  if (chunk && idc >= 0) { const plan = JSON.parse(String(chunk[11]).slice(1)); const [row, cells] = plan[0].rows[0]; while (L.rows[row - 1].length < idc) L.rows[row - 1].push(''); L.rows[row - 1].splice(idc, 5, ...cells); }   // one row of a chunk landed by itself (a hand edit)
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
  const L0 = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '9 Mailbox Rd' } }] }).receipt.records[0].id, log = w.b.getSheetByName('Saves');
  const L = w.save({ op: op(), steps: [{ entity: 'deskState', changes: { listing: L0, body: 'v1' }, links: { listing: L0 } }] }).receipt.records[0].id;
  jrow(w, 'op-held-row-1', 'save', 'needs a look', { records: [{ entity: 'deskState', id: L, revision: 2 }] }, []);
  const o = op(), body = JSON.stringify({ steps: [{ entity: 'deskState', id: L, base: 1, changes: { body: 'v2' } }] }); req.appendRow(['12/3/2026', o, 'desk', body, '']);
  w.E.call('saveDrain_'); t(req.rows[1][4] === '', 'a mailbox request that waits on a held record is left for the next pass (not answered as refused)');
  t(w.api(OFFICE, { action: 'resolve', op: 'op-held-row-1', outcome: 'reconcile', records: [named(w, 'deskState', L)] }).ok, 'Chris reconciles the held save (names the record as he checked it)'); w.E.call('saveDrain_'); t(JSON.parse(req.rows[1][4]).ok && one(w, 'deskState', L).fields.body === 'v2', 'once Chris closes the held save, the next pass applies it');
  req.appendRow(['12/3/2026', o, 'Desk app', body, '']); w.E.call('saveDrain_');
  t(JSON.parse(req.rows[2][4]).ok && JSON.parse(req.rows[2][4]).receipt.op === o, 'the same op appended again with a different "From" gets the same receipt (From is not an identity)'); }
{ const w = world(), o = op(), body = { op: o, steps: [{ entity: 'listing', changes: { address: '10 Text Rd', launchPlan: '=SUM(x)' } }] };
  const a = w.save(body), b = w.save(body);
  t(a.records[0].fields.launchPlan === '=SUM(x)' && b.repeat && b.records[0].fields.launchPlan === '=SUM(x)', 'a replay shows text as the Sheet does (no stray apostrophe), the same as the first answer'); }

// ---------- 17. Codex verdict (Dec 3, @687a445) ----------
const stopDeal = (k, edit) => { const x = dealWorld(), o = op(); crashAfter(x.w, k); try { x.w.E.call('saveRun_', P_OFFICE, accept(x, o)); } catch (e) { } x.w.b.onWrite = null; if (edit) edit(x); return Object.assign(x, { o }); };
const jstate = (w, o) => (w.journal().find(r => r[0] === o) || [])[6];
const heldNow = (w, id) => !!w.E.call('saveHeld_', w.b.getSheetByName('Saves'), 'chris').ids[id];   // without running recovery
const handEdit = (x, tab, id, col, v) => { x.w.b.getSheetByName(tab).rows.find(r => r.includes(id))[col] = v; };
// P0 #1: a held save is released only by an outcome that is carried out and checked
{ const x = stopDeal(2, y => handEdit(y, 'Sellers', y.S, 5, 'Withdrawn')); x.w.E.call('saveRecover_');   // the offer landed; then the seller changed by hand
  t(jstate(x.w, x.o) === 'needs a look' && allStateRaw(x) === 'Received/Active/Withdrawn/0', 'setup: a failed multi-record transition: the offer put back, the seller changed meanwhile, the save held');
  t(/Say how/.test(x.w.api(OFFICE, { action: 'resolve', op: x.o }).reason) && jstate(x.w, x.o) === 'needs a look', 'a resolve that names no outcome is refused; nothing is released');
  t(/changed since/.test(x.w.api(OFFICE, { action: 'resolve', op: x.o, outcome: 'rollback' }).reason) && /changed since|already undone/.test(x.w.api(OFFICE, { action: 'resolve', op: x.o, outcome: 'forward' }).reason), 'rollback and forward are refused when a part changed since (they couldn\u2019t be checked)');
  t(one(x.w, 'offer', x.O).held && one(x.w, 'seller', x.S).held && x.w.save(accept(x, x.o)).held, 'still held: reads show no fields, a replay keeps the change');
  const set = [named(x.w, 'offer', x.O), named(x.w, 'listing', x.L), named(x.w, 'seller', x.S)];
  t(/isn\u2019t named/.test(x.w.api(OFFICE, { action: 'resolve', op: x.o, outcome: 'reconcile', records: set.slice(0, 2) }).reason) && jstate(x.w, x.o) === 'needs a look', 'a reconciliation that leaves out a record the save touched is refused');
  const stale = set.map(r => Object.assign({}, r, r.id === x.O ? { revision: 2 } : {})), sr = x.w.api(OFFICE, { action: 'resolve', op: x.o, outcome: 'reconcile', records: stale });
  t(!sr.ok && sr.stale && jstate(x.w, x.o) === 'needs a look', 'a reconciliation naming a revision that isn\u2019t the current one is refused (stale)');
  t(!x.w.api(OFFICE, { action: 'resolve', op: x.o, outcome: 'reconcile', records: set.map(r => Object.assign({}, r, { hash: 'x' + r.hash.slice(1) })) }).ok, 'a reconciliation naming content that isn\u2019t there is refused');
  t(/only the owner/.test(x.w.api(WORKER, { action: 'resolve', op: x.o, outcome: 'reconcile', records: set }).reason), 'only the owner reconciles');
  const rc = x.w.api(OFFICE, { action: 'resolve', op: x.o, outcome: 'reconcile', records: set });
  t(rc.ok && jstate(x.w, x.o) === 'reconciled by the owner' && jstate(x.w, rc.reconcile) === 'committed', 'a complete, current reconciliation is journaled (its own row, the revision set) and then closes the save');
  const sv = one(x.w, 'seller', x.S); t(!sv.held && sv.fields.status === 'Withdrawn' && sv.revision === set[2].revision + 1 && !sv.drift, 'the records read again; the hand edit is kept as its own revision');
  const re = x.w.save(accept(x, x.o)); t(!re.ok && re.repeat && !re.held && re.reconciled && re.reconciled.records.length === 3, 'a replay after a reconciliation: not applied, with the reconciled set');
  t(/not open/.test(x.w.api(OFFICE, { action: 'resolve', op: x.o, outcome: 'reconcile', records: set }).reason), 'a closed save can\u2019t be resolved again'); }
{ const x = stopDeal(2), off = x.w.b.getSheetByName('Offers'), rc = off.rows[0].indexOf('Revision'); off.rows[0][rc] = 'Rev';   // recovery fails (1 of 3 tries)
  x.w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'n' } }] });
  const pre = x.w.api(OFFICE, { action: 'resolve', op: x.o, outcome: 'rollback' });
  t(!pre.ok && pre.premature && jstate(x.w, x.o) === 'intent', 'a resolve while recovery hasn\u2019t finished with the save is refused as premature');
  for (let k = 0; k < 3; k++) x.w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'n' + k } }] }); off.rows[0][rc] = 'Revision';
  const fw = x.w.api(OFFICE, { action: 'resolve', op: x.o, outcome: 'forward' });
  t(fw.ok && jstate(x.w, x.o) === 'committed \u00b7 finished by the owner' && allState(x) === 'Accepted/Pending/Pending/1', 'forward: the parts not yet landed are applied, then every part is checked; only then committed');
  const re = x.w.save(accept(x, x.o)); t(re.ok && re.repeat && re.records.length === 4 && re.latest.every(l => l.revision === 2 || l.revision === 1), 'a replay after it was finished: applied, as committed, with the latest revisions'); }
{ const x = stopDeal(2), off = x.w.b.getSheetByName('Offers'), rc = off.rows[0].indexOf('Revision'); off.rows[0][rc] = 'Rev';
  for (let k = 0; k < 3; k++) x.w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'n' + k } }] }); off.rows[0][rc] = 'Revision';
  crashAfter(x.w, 2); let threw = false; try { x.w.api(OFFICE, { action: 'resolve', op: x.o, outcome: 'rollback' }); } catch (e) { threw = true; } x.w.b.onWrite = null;   // the rollback itself stops part way
  t(jstate(x.w, x.o) === 'undoing' && heldNow(x.w, x.O), 'setup: an owner rollback stopped part way: still held');
  x.w.E.call('saveRecover_');
  t(jstate(x.w, x.o) === 'rolled back' && allState(x) === 'Received/Active/Active/0' && one(x.w, 'offer', x.O).revision === 3, 'recovery finishes the rollback and checks it before releasing anything');
  const re = x.w.save(accept(x, x.o)); t(!re.ok && re.repeat && !re.held, 'a replay after a rollback: not applied (and not held)'); }
// a reconciliation that is itself interrupted
{ const mk = () => { const x = stopDeal(2, y => handEdit(y, 'Sellers', y.S, 5, 'Withdrawn')); x.w.E.call('saveRecover_'); x.set = [named(x.w, 'offer', x.O), named(x.w, 'listing', x.L), named(x.w, 'seller', x.S)]; return x; };
  const x = mk(); crashAfter(x.w, 1); try { x.w.api(OFFICE, { action: 'resolve', op: x.o, outcome: 'reconcile', records: x.set }); } catch (e) { } x.w.b.onWrite = null;
  const rrow = x.w.journal().find(r => r[5] === 'reconcile');
  t(rrow && rrow[6] === 'intent' && jstate(x.w, x.o) === 'needs a look' && heldNow(x.w, x.O), 'setup: stopped after the reconciliation was journaled: the save is still held');
  x.w.E.call('saveRecover_');
  t(jstate(x.w, rrow[0]) === 'committed' && jstate(x.w, x.o) === 'reconciled by the owner' && !one(x.w, 'offer', x.O).held && x.w.save(accept(x, x.o)).reconciled, 'recovery checks the set again and finishes it: closed, readable, the replay answers "reconciled"');
  const y = mk(); crashAfter(y.w, 1); try { y.w.api(OFFICE, { action: 'resolve', op: y.o, outcome: 'reconcile', records: y.set }); } catch (e) { } y.w.b.onWrite = null;
  handEdit(y, 'Offers', y.O, 9, 'Countered');   // something changed before recovery could finish it
  y.w.E.call('saveRecover_'); const yr = y.w.journal().find(r => r[5] === 'reconcile');
  t(/^failed/.test(yr[6]) && jstate(y.w, y.o) === 'needs a look' && one(y.w, 'offer', y.O).held && y.w.save(accept(y, y.o)).held, 'if the set no longer holds, the reconciliation fails and the save stays held (read and replay too)'); }

// S1/S2: journal rows and record hashes are checked; a forged row or hash is never acted on
{ const w = world(), L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '1 Forge Rd', status: 'Active' } }] }).receipt.records[0].id, log = w.b.getSheetByName('Saves');
  const lr = w.b.getSheetByName('Listings').rows.find(r => r.includes(L)), snap = JSON.stringify(lr);
  const forged = [{ t: 'rec', e: 'listing', id: L, created: false, base: 1, rev: 2, beforeHash: 'x', before: [], after: ['1 Forge Rd', '', '', 'Sold'].concat(Array(8).fill('')) }];
  log.appendRow(['op-forged-1', new Date(), 'chris', 'office', 'office key', 'save', 'intent', JSON.stringify({ records: [{ entity: 'listing', id: L, revision: 2 }] }), '', '', 'v1.' + 'A'.repeat(43), '~' + JSON.stringify(forged)]);
  w.E.call('saveRecover_');
  t(JSON.stringify(lr) === snap, 'a forged journal row (made-up signature) is never applied by recovery');
  t(w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'x' } }] }).held && one(w, 'listing', L).held, 'and it closes saving and reading until the owner looks (fail closed)');
  t(w.api(OFFICE, { action: 'status', op: 'op-forged-1' }).held && w.save({ op: 'op-forged-1', steps: [{ entity: 'listing', changes: {} }] }).held, 'status and replay refuse it too');
  t(w.api(OFFICE, { action: 'resolve', op: 'op-forged-1', outcome: 'setaside' }).ok && jstate(w, 'op-forged-1') === 'set aside \u00b7 never applied' && JSON.stringify(lr) === snap && w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'y' } }] }).ok, 'the owner sets it aside (never applied) and saving opens'); }
{ const w = world(), L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '2 Forge Rd', status: 'Active' } }] }).receipt.records[0].id;
  const o = op(); w.save({ op: o, steps: [{ entity: 'listing', id: L, base: 1, changes: { status: 'Pending' } }] });
  const jr = w.journal().find(r => r[0] === o); jr[7] = jr[7].replace('"revision":2', '"revision":9');   // a committed row's receipt edited by hand
  const re = w.save({ op: o, steps: [{ entity: 'listing', id: L, base: 1, changes: { status: 'Pending' } }] });
  t(!re.ok && re.held && w.api(OFFICE, { action: 'status', op: o }).held, 'an edited journal row doesn\u2019t check out: replay and status refuse it (no made-up receipt)'); }
{ const x = stopDeal(2), rows = x.w.journal(), jr = rows.find(r => r[0] === x.o), copy = jr.slice();   // a stale copy of a genuine row
  x.w.E.call('saveRecover_'); t(jstate(x.w, x.o) === 'committed', 'setup: recovery finished the save');
  const now = jr.slice(); jr.splice(0, jr.length, ...copy); x.w.E.call('saveRecover_');   // its old "intent" row pasted back over it
  t(allStateRaw(x) === 'Accepted/Pending/Pending/1' && x.w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'z' } }] }).held, 'an old genuine row pasted back is not on the engine\u2019s open list: never acted on (nothing undone), saving closed until the owner looks');
  jr.splice(0, jr.length, ...now); t(x.w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'z' } }] }).ok, 'put back as it was, it checks out again'); }
{ const x = stopDeal(2), jr = x.w.journal().find(r => r[0] === x.o); jr[3] = 'someone';   // an open save's row edited: what it touched can't be trusted
  x.w.E.call('saveRecover_');
  t(jstate(x.w, x.o) === 'intent' && x.w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'z' } }] }).held, 'an open save whose row doesn\u2019t check out is never recovered from it; everything stays held');
  t(x.w.api(OFFICE, { action: 'resolve', op: x.o, outcome: 'setaside' }).ok === false && /all: true/.test(x.w.api(OFFICE, { action: 'resolve', op: x.o, outcome: 'rollback' }).reason), 'only a reconciliation of every record can close it');
  const all = x.w.api(OFFICE, { action: 'resolve', op: x.o, outcome: 'reconcile', all: true });
  t(all.ok && all.count >= 3 && jstate(x.w, x.o) === 'reconciled by the owner' && x.w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'z' } }] }).ok, 'reconciling every record (each with a matching saved hash) closes it'); }
{ const w = world(), L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '3 Forge Rd', status: 'Active' } }] }).receipt.records[0].id;
  const sh = w.b.getSheetByName('Listings'), h = sh.rows[0], row = sh.rows.find(r => r.includes(L)); row[3] = 'Sold';
  row[h.indexOf('Saved hash')] = dig(JSON.stringify(row.slice(0, 11).concat([row[h.indexOf('Links')]]).map(v => typeof v + ':' + String(v)))).slice(0, 22);   // a hash recomputed without the server's secret
  t(one(w, 'listing', L).drift, 'a forged record hash doesn\u2019t match: the record reads as changed outside the save path');
  const s2 = w.save({ op: op(), steps: [{ entity: 'listing', id: L, base: 1, changes: { price: 1 } }] });
  t(!s2.ok && s2.conflict && s2.current[0].revision === 2, 'so it is adopted as its own revision, and a save made on the old one is refused');
  const x = stopDeal(2); const off = x.w.b.getSheetByName('Offers'), oh = off.rows[0], orow = off.rows.find(r => r.includes(x.O));
  orow[oh.indexOf('Saved hash')] = 'forged-hash-forged-has'; x.w.E.call('saveRecover_');
  t(jstate(x.w, x.o) === 'needs a look' && one(x.w, 'offer', x.O).held, 'recovery never counts a part with a forged hash as landed'); }
{ const w = world(); w.E.props.SAVE_SECRET = '';
  t(w.api(OFFICE, { action: 'whoami' }).maint && w.E.post({ type: 'office', key: OFFICE, op: 'ping' }).principal === undefined, 'no secret: the save path is closed (and the Office isn\u2019t switched over)');
  w.E.props.SAVE_SECRET = 'practice-only-secret-not-for-live-use-0001'; w.E.props.SAVE_PATH = 'On';
  t(w.api(OFFICE, { action: 'whoami' }).maint && /save path/.test(w.E.post({ type: 'office', key: OFFICE, op: 'tool', server: 'Google Sheets', name: 'update_values', input: { range: "'To do'!A2", values: [['x']] } }).reason) && w.E.get({ api: 'seller', code: F.CODE }).maint, 'a SAVE_PATH value that isn\u2019t on/off closes both paths');
  w.E.props.SAVE_PATH = 'off'; t(w.api(OFFICE, { action: 'whoami' }).off && w.E.get({ api: 'seller', code: F.CODE }).ok, '"off": the old paths, as before'); }

// P1: replay never overwrites (or shows over) a newer revision
{ const w = world(), L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '4 Replay Rd', status: 'Active' } }] }).receipt.records[0].id;
  const o = op(), body = { op: o, steps: [{ entity: 'listing', id: L, base: 1, changes: { status: 'Pending' } }] }; w.save(body);
  w.save({ op: op(), steps: [{ entity: 'listing', id: L, base: 2, changes: { status: 'Sold' } }] }, WORKER);   // another device or caller, newer
  const re = w.save(body), w0 = w.b.writes;
  t(re.ok && re.repeat && re.records[0].revision === 2 && re.records[0].fields.status === 'Pending' && re.latest[0].revision === 3, 'a replay answers as committed then (revision 2), with the latest revision (3)');
  const again = w.save(body); t(w.b.writes === w0 && one(w, 'listing', L).fields.status === 'Sold', 'replaying never writes: the newer revision stands');
  const next = w.save({ op: op(), steps: [{ entity: 'listing', id: L, base: re.records[0].revision, changes: { status: 'Pending' } }] });
  t(!next.ok && next.conflict && next.current[0].revision === 3, 'a change built on the replayed revision conflicts with the newer one (never overwrites it)');
  t(w.save(body, WORKER).reason === 'no such operation', 'and a replay is answered only to the principal that made it'); }
// the journal stays small: a Desk save keeps only a check of what it replaced, and every committed plan is compacted
{ const w = world(), L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '5 Desk Rd' } }] }).receipt.records[0].id, big = 'x'.repeat(170000);
  const k = w.save({ op: op(), steps: [{ entity: 'deskState', changes: { listing: L, body: big } }] }).receipt.records[0].id;
  let intent = null; w.b.onWrite = name => { const lg = w.b.getSheetByName('Saves'); if (name === 'Saves' && !intent) { const jr = w.E.call('saveLogRead_', lg, lg.getLastRow()); if (jr.state === 'intent') intent = jr; } };
  const o = op(), body = { op: o, steps: [{ entity: 'deskState', id: k, base: 1, changes: { body: big + 'y' } }] }, r = w.save(body); w.b.onWrite = null;
  const size = w.journal().slice(-1)[0].slice(11).join('').length;
  t(r.ok && intent && !intent.plan[0].before && intent.plan[0].beforeHash && intent.planS.length < 190000, 'a one-part Desk save journals the new body and only a check of the old one (about half the size)');
  t(size < 2000, 'once committed its plan is compacted to IDs, revisions and a digest (' + size + ' characters)');
  const re = w.save(body); t(re.ok && re.repeat && re.records[0].omitted && re.records[0].revision === 2 && re.latest[0].revision === 2, 'a replay still answers with the ID and revision (the body is the one the caller sent)');
  const x = stopDeal(2); x.w.E.call('saveRecover_'); const fin = x.w.journal().find(r => r[0] === x.o);
  t(fin[6] === 'committed' && fin.slice(11).join('').length < 3000, 'a save finished by recovery is compacted too'); }

// P0 #2: every old reader and writer obeys the save path (two agents; legacy ops; partial writes)
{ const w = world(); w.E.call('saveMigrate_'); const pat = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '1 Pat Rd', status: 'Active' } }] }, OTHER).receipt.records[0].id;
  const mine = w.read('listing').records[0], patRow = JSON.stringify(w.b.getSheetByName('Listings').rows.find(r => r.includes(pat)));
  // the save path: OTHER's key never reaches chris's records, and the office key never reaches pat's
  t(!w.read('listing', null, OTHER).records.some(r => r.id === mine.id) && !w.read('listing').records.some(r => r.id === pat), 'read: each agent sees only its own records');
  t(w.save({ op: op(), steps: [{ entity: 'listing', id: mine.id, base: mine.revision, changes: { status: 'x' } }] }, OTHER).reason === 'no such record' && w.save({ op: op(), steps: [{ entity: 'listing', id: pat, base: 1, changes: { status: 'x' } }] }).reason === 'no such record', 'save: another agent\u2019s record is "no such record", both ways');
  const myOp = op(); w.save({ op: myOp, steps: [{ entity: 'listing', changes: { address: 'mine' } }] });
  t(w.api(OTHER, { action: 'status', op: myOp }).known === false && w.save({ op: myOp, steps: [{ entity: 'listing', changes: { address: 'mine' } }] }, OTHER).reason === 'no such operation', 'status and replay: another agent\u2019s operation is unknown');
  t(!w.api(OTHER, { action: 'lease', op: op(), listing: mine.id, kind: 'preview' }).ok || w.read('job').records.length === 0, 'lease: no job on another agent\u2019s listing reaches it');
  t(/only the owner/.test(w.api(OTHER, { action: 'resolve', op: myOp, outcome: 'reconcile' }).reason), 'resolve: owner only');
  t(!w.save({ op: op(), steps: [{ range: "'Listings'!D2", values: [['x']], expect: [['']] }] }, OTHER).ok, 'range: only the owner, never another agent');
  // the old paths: a Sheet with another agent's records keeps them closed (they don't know about agents)
  const office = (o, extra) => w.E.post(Object.assign({ type: 'office', key: OFFICE, op: o }, extra || {}));
  const gv = office('tool', { server: 'Google Sheets', name: 'get_values', input: { range: "'Listings'!A1:Q20" } });
  t(!gv.ok && /another agent/.test(gv.reason), 'Office get_values on a tab with another agent\u2019s records: refused');
  t(office('tool', { server: 'Google Sheets', name: 'get_values', input: { range: "'To do'!A1:H5" } }).ok, 'a tab with no records still reads');
  t(/save path/.test(office('tool', { server: 'Google Sheets', name: 'update_values', input: { range: "'To do'!A2", values: [['x']] } }).reason) && /save path/.test(office('tool', { server: 'Google Sheets', name: 'append_values', input: { range: "'To do'!A1", values: [['x']] } }).reason), 'Office update_values and append_values: refused (they go through the save path)');
  t(!office('listingStatus', { address: '1 Pat Rd', status: 'Removed' }).ok && !office('photoDay', { code: F.CODE, date: '2026-12-20' }).ok && !office('prep').ok, 'listingStatus, photoDay, prep: closed');
  t(w.E.get({ api: 'seller', code: F.CODE }).maint && w.E.get({ api: 'buyer', code: 'NOPE' }).maint && w.E.get({ api: 'status', page: 'nopage' }).maint && w.E.get({ api: 'openhouses', page: F.PAGE }).maint, 'portals and public status: "maintenance", never another agent\u2019s data');
  t(w.E.post({ type: 'seller-checkin', code: F.CODE, score: 5 }).maint, 'seller portal posts: maintenance');
  w.E.cache.clear(); w.E.call('syncShowings'); t(w.E.log.console.some(l => /watchers skipped/.test(l)) && JSON.stringify(w.b.getSheetByName('Listings').rows.find(r => r.includes(pat))) === patRow, 'the 15-minute jobs and ripple_ skip; another agent\u2019s row is untouched');
  t(office('ping').ok, 'ping still answers'); }
{ const w = world(); w.E.call('saveMigrate_');   // one agent: the old screens work, through the lock, and the two old record writes become saves
  const office = (o, extra) => w.E.post(Object.assign({ type: 'office', key: OFFICE, op: o }, extra || {}));
  const L = w.read('listing').records.find(r => r.fields.address === F.HOME && r.fields.portalCode === F.CODE) || w.read('listing').records[0], j0 = w.journal().length;
  const ls = office('listingStatus', { address: String(L.fields.address), status: 'Removed' });
  t((ls.ok && one(w, 'listing', L.id).fields.status === 'Removed' && one(w, 'listing', L.id).revision === L.revision + 1 && w.journal().length > j0) || /Two rows match/.test(ls.reason), 'listingStatus is a save: a new revision with a journal row and receipt');
  const S = w.read('seller').records.find(r => r.fields.code === F.CODE), pd = office('photoDay', { code: F.CODE, date: '2026-12-20' });
  t(pd.ok && one(w, 'seller', S.id).revision === S.revision + 1 && pd.receipt.records[0].id === S.id, 'photoDay is a save too');
  t(office('tool', { server: 'Google Sheets', name: 'get_values', input: { range: "'Listings'!A1:Q20" } }).ok && w.E.get({ api: 'seller', code: F.CODE }).ok && w.E.get({ api: 'status', page: F.PAGE }).ok, 'reads and portals work while nothing is held');
  t(w.E.lock.held === 0, 'and every one of them let the lock go'); }
// legacy readers at every write of a stopped transition: never a mix (all before, all after, or "wait")
{ const z = dealWorld(true), w0 = z.w.b.writes; z.w.save(accept(z, op())); const n = z.w.b.writes - w0; let ok = true, waits = 0;
  const legacy = y => { const r = y.w.E.post({ type: 'office', key: OFFICE, op: 'tool', server: 'Google Sheets', name: 'get_values', input: { range: "'Offers'!A1:Z20" } });
    if (!r.ok) return 'wait'; const off = y.w.b.getSheetByName('Offers'), idc = off.rows[0].indexOf('Record ID'), row = r.result.values.find(v => v[idc] === y.O);
    const l = y.w.E.post({ type: 'office', key: OFFICE, op: 'tool', server: 'Google Sheets', name: 'get_values', input: { range: "'Listings'!A1:Z20" } }); if (!l.ok) return 'wait';
    const lidc = y.w.b.getSheetByName('Listings').rows[0].indexOf('Record ID'), lrow = l.result.values.find(v => v[lidc] === y.L);
    return row[9] + '/' + lrow[3]; };
  for (let k = 0; k <= n; k++) {
    const y = dealWorld(true), o = op(); crashAfter(y.w, k); try { y.w.E.call('saveRun_', P_OFFICE, accept(y, o)); } catch (e) { } y.w.b.onWrite = null;
    y.w.E.lock.busy = true; const busy = legacy(y); y.w.E.lock.busy = false;
    y.w.b.down = true; const during = legacy(y); y.w.b.down = false; if (during === 'wait') waits++;
    const after = legacy(y), portal = y.w.E.get({ api: 'seller', code: F.CODE });
    if (busy !== 'wait' || ['wait', 'Received/Active', 'Accepted/Pending'].indexOf(during) < 0 || ['Received/Active', 'Accepted/Pending'].indexOf(after) < 0 || !(portal.ok || portal.maint)) { ok = false; console.log('  legacy read at stop ' + k + ': ' + [busy, during, after, JSON.stringify(portal).slice(0, 80)].join(' | ')); }
  }
  t(ok && waits > 0, 'the Office\u2019s old reads at every stop of a transition: "wait" while a save holds the lock or can\u2019t be recovered, else all-before or all-after, never a mix (' + waits + ' of ' + (n + 1) + ' waited)'); }
// a verified restore: fingerprint before the cutover, copy back, check
{ const w = world(); w.E.props.SAVE_PATH = 'off'; const fp = w.E.call('saveFingerprint_'), copy = JSON.parse(JSON.stringify(w.b.toJSON())), tabs = Object.keys(copy);
  w.E.props.SAVE_PATH = 'on'; w.E.call('saveMigrate_'); w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'After cutover Rd' } }] });
  crashAfter(w, 1); try { w.E.call('saveRun_', P_OFFICE, { op: op(), steps: [{ entity: 'listing', changes: { address: 'Stopped Rd' } }] }); } catch (e) { } w.b.onWrite = null;   // left open at the moment of going back
  const restore = () => { Object.keys(w.b.sheets).forEach(n => { if (tabs.indexOf(n) < 0) { delete w.b.sheets[n]; w.b.order = w.b.order.filter(x => x !== n); } });
    tabs.forEach(n => { w.b.sheets[n].rows = JSON.parse(JSON.stringify(copy[n])).map(r => r.map(v => (typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v)) ? new Date(v) : v)); }); };
  restore(); w.E.props.SAVE_PATH = 'off';
  const v1 = w.E.call('saveVerify_', fp); t(!v1.ok && v1.problems.some(p => /open saves/.test(p)), 'after copying back: the check names what is left (the open-saves list to clear)');
  delete w.E.props.SAVE_OPEN_OPS; const v2 = w.E.call('saveVerify_', fp);
  t(v2.ok && !w.b.getSheetByName('Saves'), 'cleared: every tab is exactly as copied, nothing open; the restore checks out');
  w.b.getSheetByName('Offers').rows[1][9] = 'Accepted'; const v3 = w.E.call('saveVerify_', fp);
  t(!v3.ok && v3.problems.some(p => /tab Offers is not as it was copied/.test(p)), 'a restore that isn\u2019t exactly the copy fails the check, naming the tab'); }
{ const w = world(), req = w.b.insertSheet('Save requests'); req.appendRow(['When', 'Op', 'From', 'Request', 'Result']);
  req.appendRow(['12/3/2026', op(), 'desk', JSON.stringify({ steps: [{ entity: 'deskState', changes: { listing: 'L-nosuchnosuchnosuch12', body: 'x' } }] }), '']);
  const L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'Mailbox Rd' } }] }).receipt.records[0].id;
  req.appendRow(['12/3/2026', op(), 'desk', JSON.stringify({ steps: [{ entity: 'deskState', changes: { listing: L, body: 'b' }, links: { listing: L } }] }), '']); w.E.call('saveDrain_');
  t(JSON.parse(req.rows[1][4]).agent === 'chris' && JSON.parse(req.rows[2][4]).agent === 'chris' && JSON.parse(req.rows[2][4]).ok, 'the mailbox answer names the agent it saved as (refused or saved)'); }

// code review of round 3 (Dec 3)
{ const w = world(); const held = w.E.call('saveLegacy_', () => { const l = w.E.call('scriptLock_'); l.tryLock(1000); l.releaseLock(); return w.E.lock.held; }, () => -1, null);
  t(held === 1 && w.E.lock.held === 0, 'inside the gate a nested take/release of the script lock neither waits nor lets it go early; the gate releases it once at the end'); }
{ const w = world(); w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'first' } }] }); w.b.down = true;   // Sheets refuses the journal row itself
  const r = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'Journal Down Rd' } }] }); w.b.down = false;
  t(!r.ok && JSON.parse(w.E.props.SAVE_OPEN_OPS || '[]').length === 0 && w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'next' } }] }).ok, 'a journal row that never lands leaves nothing open: the next save goes'); }
{ const w = world(); t(/at least one letter/.test(w.save({ op: '0000000000000123', steps: [{ entity: 'listing', changes: { address: 'x' } }] }).reason) && /at least one letter/.test(w.api(WORKER, { action: 'lease', op: '00001234', listing: 'L-00000000', kind: 'p' }).reason || ''), 'an operation ID of digits only (the Sheet would turn it into a number) is refused'); }
{ const w = world(), L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '6 Adopt Rd' } }] }).receipt.records[0].id, sh = w.b.getSheetByName('Listings'), row = sh.rows.find(r => r.includes(L));
  row[3] = 'Hand'; const o = 'adopt-test-0001', rev = 2;
  jrow(w, o, 'adopt', 'needs a look', { records: [{ entity: 'listing', id: L, revision: rev }] }, [{ t: 'adopt', e: 'listing', id: L, base: 1, rev, hash: 'x' }]);
  t(/isn’t named/.test(w.api(OFFICE, { action: 'resolve', op: o, outcome: 'reconcile', records: [] }).reason) && jstate(w, o) === 'needs a look', 'a held adoption can’t be reconciled without naming its record');
  t(w.api(OFFICE, { action: 'resolve', op: o, outcome: 'reconcile', records: [named(w, 'listing', L)] }).ok, 'named and checked, it closes'); }
{ const w = world(); w.E.call('saveMigrate_'); const L = w.read('listing').records[0].id;
  const k = w.save({ op: op(), steps: [{ entity: 'deskState', changes: { listing: L, body: 'x' } }] }).receipt.records[0].id; crashAfter(w, 1);
  try { w.E.call('saveRun_', P_OFFICE, { op: op(), steps: [{ entity: 'deskState', id: k, base: 1, changes: { body: 'y' } }] }); } catch (e) { } w.b.onWrite = null;
  w.b.getSheetByName('Desk state').rows[0][w.b.getSheetByName('Desk state').rows[0].indexOf('Revision')] = 'Rev'; for (let i = 0; i < 3; i++) w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: 'n' + i } }] });
  t(heldNow(w, k) && w.E.get({ api: 'seller', code: F.CODE }).ok && w.E.post({ type: 'office', key: OFFICE, op: 'prep' }).ok, 'a held Desk save doesn’t put the portals or the Office’s seller views into maintenance (they don’t read that tab)'); }
{ const w = world(), L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '7 Drift Rd' } }] }).receipt.records[0].id, o = op(), body = { op: o, steps: [{ entity: 'listing', id: L, base: 1, changes: { status: 'Pending' } }] };
  w.save(body); w.b.getSheetByName('Listings').rows.find(r => r.includes(L))[2] = 999;   // ripple_ or a hand edit, revision unchanged
  const re = w.save(body); t(re.repeat && re.latest[0].revision === 3 && re.latest[0].drift, 'a replay’s "latest" counts a change made outside the path as a newer revision (so the client reads it again)'); }

// ---------- 18. round 4 (Codex 6164007764): what the mailbox may change, one setting for Chris's choice ----------
const mbox = w => { const req = w.b.getSheetByName('Save requests') || w.b.insertSheet('Save requests'); if (!req.rows.length) req.appendRow(['When', 'Op', 'From', 'Request', 'Result']); return req; };
const ask = (w, steps, from, extra) => { const o = op(), req = mbox(w); req.appendRow(['12/3/2026', o, from || 'desk', JSON.stringify(Object.assign({ steps }, extra || {})), '']); w.E.call('saveDrain_'); const c = req.rows[req.rows.length - 1][4]; return { o, res: c ? JSON.parse(c) : null, row: req.rows.length - 1 }; };
const answer = (w, a) => { const c = mbox(w).rows[a.row][4]; return c ? JSON.parse(c) : null; };
const mworld = () => { const w = world(), L = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '12 Choice Ct', price: 600000, status: 'Active', page: 'https://example.test/12', desk: '' } }] }).receipt.records[0].id; return { w, L }; };
const CLIENT = { address: 'x', city: 'x', price: 1, status: 'Sold', sellers: 'x', page: 'https://evil.test', portalCode: 'ABC123', listed: '2026-12-01', photo: 'https://evil.test/p.jpg', launchPlan: 'https://evil.test/plan' };
{ const { w, L } = mworld();   // (b) the default: deskState only
  t(w.E.call('saveMailboxOption_') === 'desk-only', '(b) is the default until Chris chooses');
  w.E.props.SAVE_MAILBOX = 'yes please'; t(w.E.call('saveMailboxOption_') === 'desk-only', 'a setting that isn’t one of the three means (b)'); delete w.E.props.SAVE_MAILBOX;
  const n0 = w.read('listing').records.length, cr = ask(w, [{ entity: 'listing', changes: { address: 'Mailbox Made Rd' } }]);
  t(!cr.res.ok && /verified key/.test(cr.res.reason) && w.read('listing').records.length === n0, '(b) the mailbox can’t add a listing');
  t(Object.keys(CLIENT).concat(['desk']).every(k => { const a = ask(w, [{ entity: 'listing', id: L, base: 1, changes: { [k]: CLIENT[k] || 'https://claude.ai/artifact/abcdef123' } }]); return !a.res.ok; }) && one(w, 'listing', L).revision === 1, '(b) no listing field changes by mailbox, the Desk link included');
  const d = ask(w, [{ entity: 'deskState', changes: { listing: L, body: 'desk only' }, links: { listing: L } }]); t(d.res.ok && d.res.receipt.records[0].entity === 'deskState', '(b) the Desk’s own state still saves by mailbox');
  t(!ask(w, [{ entity: 'deskState', id: d.res.receipt.records[0].id, base: 1, changes: { checksum: 'x' } }]).res.ok, '(b) only the Desk state’s listing and body, never its parts or checksum');
  t(!ask(w, [{ entity: 'deskState', changes: { listing: L, body: 'x' } }, { entity: 'listing', id: L, base: 1, changes: { desk: 'https://claude.ai/artifact/abcdef123' } }]).res.ok && w.read('deskState').records.length === 1, '(b) one listing part refuses the whole request (nothing of it saved)');
  t(!ask(w, [{ entity: 'deskState', changes: { listing: L, body: 'x' } }], 'desk', { requires: [{ entity: 'listing', id: L, revision: 1 }] }).res.ok, '(b) the mailbox can’t even depend on a listing (it can’t read listings)');
  t(w.save({ op: op(), steps: [{ entity: 'listing', id: L, base: 1, changes: { price: 610000 } }] }).ok, '(b) the verified Office key still changes the price'); }
{ const { w, L } = mworld(); w.E.props.SAVE_MAILBOX = 'hidden-fields';   // (a) only fields no client sees
  t(Object.keys(CLIENT).every(k => !ask(w, [{ entity: 'listing', id: L, base: 1, changes: { [k]: CLIENT[k] } }]).res.ok) && one(w, 'listing', L).revision === 1, '(a) status, price, page, photo, portal code, launch plan and every client-seen field are refused');
  const ok = ask(w, [{ entity: 'listing', id: L, base: 1, changes: { desk: 'https://claude.ai/artifact/Abc_def-123#desk' } }]);
  t(ok.res.ok && one(w, 'listing', L).fields.desk === 'https://claude.ai/artifact/Abc_def-123#desk' && one(w, 'listing', L).fields.status === 'Active', '(a) the Desk link (no client sees it) changes, and nothing else does');
  t(['javascript:alert(1)', 'https://evil.test/claude.ai/artifact/x', 'https://claude.ai.evil.test/artifact/abcdefg', '=HYPERLINK("x")'].every(v => !ask(w, [{ entity: 'listing', id: L, base: 2, changes: { desk: v } }]).res.ok) && one(w, 'listing', L).revision === 2, '(a) the Desk link must be a claude.ai artifact link');
  t(!ask(w, [{ entity: 'listing', changes: { desk: 'https://claude.ai/artifact/abcdef123' } }]).res.ok, '(a) the mailbox still can’t add a listing');
  t(!ask(w, [{ entity: 'listing', id: L, base: 2, changes: { desk: '' }, links: { listing: L } }]).res.ok, '(a) no links on a listing');
  t(!ask(w, [{ entity: 'listing', id: L, base: 2, changes: { desk: 'https://claude.ai/artifact/abcdef123', status: 'Sold' } }]).res.ok && one(w, 'listing', L).fields.status === 'Active', '(a) a hidden field with a client-seen one is refused whole');
  t(!ask(w, [{ entity: 'offer', changes: { status: 'Accepted' } }]).res.ok && !ask(w, [{ entity: 'seller', changes: { code: 'X' } }]).res.ok, '(a) offers and sellers still need a verified key'); }
{ const { w, L } = mworld(); w.E.props.SAVE_MAILBOX = 'proposals';   // (c) proposals the owner approves in the Office
  const before = w.b.writes, p = ask(w, [{ entity: 'listing', id: L, base: 1, changes: { price: 625000, status: 'Pending' } }], 'helper', { label: 'price change' });
  t(p.res === null && one(w, 'listing', L).revision === 1 && one(w, 'listing', L).fields.price === 600000, '(c) a listing change is kept as a proposal: nothing applied, the mailbox row waits');
  t(w.journal().some(r => r[0] === p.o && r[5] === 'proposal' && r[6] === 'proposed'), '(c) the proposal is a signed journal row');
  const list = w.api(OFFICE, { action: 'proposals' });
  t(list.ok && list.proposals.length === 1 && list.proposals[0].steps[0].changes.price === 625000 && list.proposals[0].steps[0].now.fields.price === 600000 && list.proposals[0].from === 'helper', '(c) the owner sees exactly what would change, from what, and the unverified sender');
  t(!w.api(WORKER, { action: 'proposals' }).ok && !w.api(WORKER, { action: 'decide', op: p.o, decision: 'approve' }).ok, '(c) only the owner lists or decides proposals');
  w.E.call('saveDrain_'); t(answer(w, p) === null, '(c) still waiting on the next pass');
  const ap = w.api(OFFICE, { action: 'decide', op: p.o, decision: 'approve' });
  t(ap.ok && one(w, 'listing', L).revision === 2 && one(w, 'listing', L).fields.price === 625000 && one(w, 'listing', L).fields.status === 'Pending' && ap.receipt.verifiedBy === 'office key', '(c) approved: applied once, as the owner');
  const w1 = w.b.writes, ap2 = w.api(OFFICE, { action: 'decide', op: p.o, decision: 'approve' }); t(ap2.ok && ap2.repeat && w.b.writes === w1 && one(w, 'listing', L).revision === 2, '(c) approving again changes nothing');
  w.E.call('saveDrain_'); const fin = answer(w, p); t(fin && fin.ok && fin.receipt.records[0].revision === 2, '(c) the mailbox row then gets the receipt of what was applied');
  const dc = ask(w, [{ entity: 'listing', id: L, base: 2, changes: { photo: 'https://example.test/x.jpg' } }]);
  t(w.api(OFFICE, { action: 'decide', op: dc.o, decision: 'decline' }).ok && one(w, 'listing', L).revision === 2, '(c) declined: nothing applied');
  w.E.call('saveDrain_'); t(answer(w, dc) && !answer(w, dc).ok && /didn’t approve/.test(answer(w, dc).reason), '(c) the mailbox row says it wasn’t approved');
  t(!w.api(OFFICE, { action: 'decide', op: dc.o, decision: 'approve' }).ok && one(w, 'listing', L).revision === 2, '(c) a declined change can’t be approved later');
  const st = ask(w, [{ entity: 'listing', id: L, base: 2, changes: { price: 1 } }]); w.save({ op: op(), steps: [{ entity: 'listing', id: L, base: 2, changes: { price: 630000 } }] });
  const cf = w.api(OFFICE, { action: 'decide', op: st.o, decision: 'approve' }); t(!cf.ok && cf.conflict && one(w, 'listing', L).fields.price === 630000 && w.api(OFFICE, { action: 'proposals' }).proposals.some(x => x.op === st.o), '(c) a proposal made on an older revision is a conflict when approved: nothing applied, it still waits');
  t(w.api(OFFICE, { action: 'decide', op: st.o, decision: 'decline' }).ok, '(c) then it can be declined');
  t(!ask(w, [{ entity: 'listing', changes: { address: 'Proposed New Rd' } }]).res.ok, '(c) adding a listing isn’t proposable (only changes to one)');
  const mx = ask(w, [{ entity: 'deskState', changes: { listing: L, body: 'with a proposal' }, links: { listing: L } }, { entity: 'listing', id: L, base: 3, changes: { status: 'Sold' } }]);
  t(mx.res === null && !w.read('deskState').records.some(r => r.fields.body === 'with a proposal'), '(c) a request with a listing part waits whole (its Desk part too)');
  t(w.api(OFFICE, { action: 'decide', op: mx.o, decision: 'approve' }).ok && w.read('deskState').records.some(r => r.fields.body === 'with a proposal') && one(w, 'listing', L).fields.status === 'Sold', '(c) approved whole');
  const dsk = ask(w, [{ entity: 'deskState', changes: { listing: L, body: 'direct' }, links: { listing: L } }]); t(dsk.res && dsk.res.ok, '(c) a Desk-state-only request still applies directly');
  t(!ask(w, [{ entity: 'listing', id: L, base: 4, changes: { price: 2 } }], 'desk', { fence: { job: 'J-00000000000000000000', generation: 1 } }).res.ok, '(c) a proposal can’t carry a job fence'); }
{ const { w, L } = mworld(); w.E.props.SAVE_MAILBOX = 'proposals';
  const ps = []; for (let i = 0; i < 20; i++) ps.push(ask(w, [{ entity: 'listing', id: L, base: 1, changes: { price: 700000 + i } }]));
  const over = ask(w, [{ entity: 'listing', id: L, base: 1, changes: { price: 1 } }]);
  t(ps.every(x => x.res === null) && over.res && !over.res.ok && /Too many/.test(over.res.reason), '(c) at most 20 wait at once; more are refused, so the Sheet can’t flood the Office');
  const log = w.b.getSheetByName('Saves'), r = log.rows.find(x => x[0] === ps[0].o); r[11] = String(r[11]).replace('700000', '1');   // someone edits a waiting proposal in the Sheet
  const l2 = w.api(OFFICE, { action: 'proposals' }).proposals.find(x => x.op === ps[0].o);
  t(l2.bad && !l2.steps && !w.api(OFFICE, { action: 'decide', op: ps[0].o, decision: 'approve' }).ok && one(w, 'listing', L).revision === 1, '(c) a proposal edited in the Sheet is shown as not checking out and can’t be approved');
  t(w.api(OFFICE, { action: 'decide', op: ps[0].o, decision: 'decline' }).ok && w.journal().find(x => x[0] === ps[0].o)[6] === 'declined', '(c) it can be declined'); }
{ const { w, L } = mworld(); w.E.props.SAVE_MAILBOX = 'proposals';   // code review of round 4
  const p = ask(w, [{ entity: 'listing', id: L, base: 1, changes: { price: 640000 } }]); w.E.props.SAVE_MAILBOX = 'desk-only'; w.E.call('saveDrain_');
  t(answer(w, p) === null && w.api(OFFICE, { action: 'proposals' }).proposals.length === 1, 'a proposal already waiting keeps waiting when the setting changes (never told "nothing was saved")');
  w.api(OFFICE, { action: 'decide', op: p.o, decision: 'approve' }); w.E.call('saveDrain_'); t(answer(w, p).ok && one(w, 'listing', L).fields.price === 640000, 'and once approved its row gets the receipt');
  const o2 = 'op-open-not-proposal'; jrow(w, o2, 'save', 'needs a look', { records: [{ entity: 'listing', id: L, revision: 3 }] }, []);
  const r2 = w.b.getSheetByName('Saves').rows.find(x => x[0] === o2); r2[5] = 'proposal'; r2[6] = 'proposed';   // someone dresses an open save up as a proposal
  const dn = w.api(OFFICE, { action: 'decide', op: o2, decision: 'decline' });
  t(!w.api(OFFICE, { action: 'proposals' }).proposals.some(x => x.op === o2) && !dn.ok && JSON.parse(w.E.props.SAVE_OPEN_OPS).indexOf(o2) >= 0, 'it isn’t listed as a proposal, and declining a row that is really an open save is refused: it stays open (only resolve closes it)'); }
{ const { w, L } = mworld(); w.E.props.SAVE_MAILBOX = 'proposals';
  const p = ask(w, [{ entity: 'listing', id: L, base: 1, changes: { status: 'Pending' } }]), k0 = 'ok-' + w.E.call('saveDigest_', 'proposal|' + p.o).slice(0, 40);
  jrow(w, k0, 'save', 'rolled back', { records: [{ entity: 'listing', id: L, revision: 2 }] }, []);   // an earlier approval that stopped and was undone by recovery
  const again = w.api(OFFICE, { action: 'decide', op: p.o, decision: 'approve' });
  t(again.ok && again.receipt.op !== k0 && one(w, 'listing', L).fields.status === 'Pending' && jstate(w, k0) === 'rolled back', 'an approval that stopped and was undone can be approved again (a fresh attempt; the undone one is left as it was)'); }
// Codex 7369158698 (P1): approving is two journal writes. Stopped at every write of a mixed approval (Desk state + listing), then
// decided again from a fresh session: never declined over an applied change, never applied twice, always the final receipt.
{ const mixed = () => { const x = mworld(); x.w.E.props.SAVE_MAILBOX = 'proposals';
    x.p = ask(x.w, [{ entity: 'deskState', changes: { listing: x.L, body: 'mixed approval' }, links: { listing: x.L } }, { entity: 'listing', id: x.L, base: 1, changes: { price: 611000, status: 'Pending' } }]); return x; };
  const applied = x => { const d = x.w.read('deskState').records.filter(r => r.fields.body === 'mixed approval').length, l = one(x.w, 'listing', x.L);
    return { d, l: l.fields.price === 611000 && l.fields.status === 'Pending', none: d === 0 && l.fields.price === 600000 && l.fields.status === 'Active' }; };
  const m0 = mixed(), wr0 = m0.w.b.writes; m0.w.api(OFFICE, { action: 'decide', op: m0.p.o, decision: 'approve' }); const total = m0.w.b.writes - wr0;
  let declineOk = true, approveOk = true, listOk = true, partial = false;
  for (let k = 0; k <= total; k++) {
    for (const second of ['decline', 'approve']) {
      const x = mixed(); crashAfter(x.w, k); let r1 = null; try { r1 = x.w.api(OFFICE, { action: 'decide', op: x.p.o, decision: 'approve' }); } catch (e) { } x.w.b.onWrite = null;
      const list = x.w.api(OFFICE, { action: 'proposals' }), mid = applied(x);   // a fresh session: recovery runs first
      if (!mid.none && !(mid.d === 1 && mid.l)) partial = true;
      if (mid.d === 1 && list.proposals.some(q => q.op === x.p.o && !q.finishing)) listOk = false;   // applied, yet still offered to approve or decline
      const r2 = x.w.api(OFFICE, { action: 'decide', op: x.p.o, decision: second }), st = jstate(x.w, x.p.o), end = applied(x);
      if (second === 'decline') { if (mid.d === 1 ? (r2.ok || st !== 'approved' || !end.l) : (!r2.ok || st !== 'declined' || !end.none)) declineOk = false; }
      else if (!(r2.ok && st === 'approved' && end.d === 1 && end.l && r2.receipt && r2.receipt.records.length === 2 && r2.receipt.proposal === x.p.o)) approveOk = false;
      x.w.E.call('saveDrain_'); const a = answer(x.w, x.p);
      if (st === 'approved' && !(a && a.ok && a.receipt.records.length === 2)) approveOk = false;
    }
  }
  t(total >= 5 && !partial, 'a mixed approval stopped at any of its ' + total + ' writes is never left half applied');
  t(listOk, 'an approval that committed before the stop is never listed as waiting again (it settles as approved)');
  t(declineOk, 'decline from a fresh session after a stop at any write: refused when the change applied (it is approved), declined only when nothing applied');
  t(approveOk, 'approve again from a fresh session after a stop at any write: applied exactly once, answered with the final receipt (both records), and the mailbox gets it'); }
{ const { w, L } = mworld(); w.E.props.SAVE_MAILBOX = 'proposals';   // an approval that stops and stays open: it waits, never declined
  const p = ask(w, [{ entity: 'listing', id: L, base: 1, changes: { price: 612000 } }]), k0 = w.E.call('saveProposalOps_', p.o)[0];
  jrow(w, k0, 'save', 'needs a look', { records: [{ entity: 'listing', id: L, revision: 2 }] }, []);
  const ls = w.api(OFFICE, { action: 'proposals' }).proposals.find(q => q.op === p.o), dn = w.api(OFFICE, { action: 'decide', op: p.o, decision: 'decline' });
  t(ls && ls.finishing && !dn.ok && jstate(w, p.o) === 'proposed', 'while its approval is open (needs a look) a proposal shows as finishing and can\u2019t be declined'); }
{ const { w, L } = mworld(); w.E.props.SAVE_MAILBOX = 'proposals';   // code review of round 5: an approval's name can't be taken from outside
  const p = ask(w, [{ entity: 'listing', id: L, base: 1, changes: { price: 613000 } }]), k0 = w.E.call('saveProposalOps_', p.o)[0];
  const sq = mbox(w); sq.appendRow(['12/3/2026', k0, 'desk', JSON.stringify({ steps: [{ entity: 'deskState', changes: { listing: L, body: 'squat' }, links: { listing: L } }] }), '']); w.E.call('saveDrain_');
  const viaSave = w.api(OFFICE, { action: 'save', op: w.E.call('saveProposalOps_', p.o)[1], steps: [{ entity: 'deskState', changes: { listing: L, body: 'squat2' }, links: { listing: L } }] });
  t(!JSON.parse(sq.rows[sq.rows.length - 1][4]).ok && !viaSave.ok && !jstate(w, k0) && jstate(w, p.o) === 'proposed', 'an op named like an approval (ok-…) is refused from the mailbox and from save: the proposal still waits, never marked approved by someone else\u2019s save');
  const ok1 = w.api(OFFICE, { action: 'decide', op: p.o, decision: 'approve' });
  t(ok1.ok && ok1.state === 'approved' && one(w, 'listing', L).fields.price === 613000, 'and the owner can still approve it'); }
{ let found = null;   // the approval committed, then the proposal row was edited before it said approved
  for (let k = 0; k < 12 && !found; k++) { const x = mworld(); x.w.E.props.SAVE_MAILBOX = 'proposals'; x.p = ask(x.w, [{ entity: 'listing', id: x.L, base: 1, changes: { price: 614000 } }]);
    crashAfter(x.w, k); try { x.w.api(OFFICE, { action: 'decide', op: x.p.o, decision: 'approve' }); } catch (e) { } x.w.b.onWrite = null;
    if (one(x.w, 'listing', x.L).fields.price === 614000 && jstate(x.w, x.p.o) === 'proposed') found = x; }   // the stop between the two writes
  const { w, p } = found || mworld(), pr = found && w.b.getSheetByName('Saves').rows.find(x => x[0] === p.o); if (pr) pr[11] = String(pr[11]).replace('614000', '1');   // the row no longer checks out
  const ls = found && w.api(OFFICE, { action: 'proposals' }).proposals.some(q => q.op === p.o), st = found && jstate(w, p.o);
  t(found && !ls && st === 'approved' && !w.api(OFFICE, { action: 'decide', op: p.o, decision: 'decline' }).ok, 'an approval that committed settles its proposal even when the proposal row was edited since: approved, not listed, can\u2019t be declined (never stuck as finishing)'); }
{ const { w, L } = mworld(); w.E.props.SAVE_MAILBOX = 'proposals';   // another agent's proposal: refused before anything is written
  const p = ask(w, [{ entity: 'listing', id: L, base: 1, changes: { price: 615000 } }]), k0 = w.E.call('saveProposalOps_', p.o)[0];
  const r0 = w.b.getSheetByName('Saves').rows.find(x => x[0] === p.o); r0[2] = 'someone-else';
  const wr0 = w.b.writes, dn = w.api(OFFICE, { action: 'decide', op: p.o, decision: 'decline' });
  t(!dn.ok && /no such change/.test(dn.reason) && w.b.writes === wr0, 'a decision on another agent\u2019s row is refused before anything is written'); }
{ const { w, L } = mworld();   // the Desk's long-request format (#7): "~" + JSON split over Request and the cells after Result
  const req = mbox(w), o = op(), j = '~' + JSON.stringify({ steps: [{ entity: 'deskState', changes: { listing: L, body: 'split over cells' }, links: { listing: L } }] });
  req.appendRow(['12/3/2026', o, 'desk', j.slice(0, 40), '', '~' + j.slice(40, 90), '~' + j.slice(90)]); w.E.call('saveDrain_');
  t(JSON.parse(req.rows[1][4]).ok && w.read('deskState').records.some(r => r.fields.body === 'split over cells'), 'a request split over cells ("~" parts) is read whole');
  req.appendRow(['12/3/2026', op(), 'desk', j.slice(0, 40), '', j.slice(40)]); w.E.call('saveDrain_');
  t(!JSON.parse(req.rows[2][4]).ok && /not understood/.test(JSON.parse(req.rows[2][4]).reason), 'a part without its "~" makes the request unreadable (refused, nothing saved)'); }

// ---------- 19. round 6 (Codex 7370399017): the writer boundary, modelled on the practice Sheet's sharing (Google's own rules) ----------
// ENGINE: the dedicated account the engine runs as and that owns the Sheet. CHRIS: the owner's own account, which every claude.ai
// connector, artifact and background job acts as. All accounts and records are fictional.
{ const ENGINE = 'engine@practice.invalid', CHRIS = 'chris@practice.invalid';
  const bworld = (o) => { o = o || {}; const x = mworld(), w = x.w;
    w.E.call('(() => Object.keys(SAVE_TYPES).forEach(e => saveCols_(saveTab_(SAVE_TYPES[e], true), SAVE_TYPES[e], true)))'); w.E.call('saveLog_'); mbox(w);   // every record tab, the journal and the mailbox exist (cutover step)
    w.E.session.user = o.runsAs || ENGINE;
    w.b.acl = { owner: o.owner || ENGINE, editors: o.editors || [CHRIS], viewers: o.viewers || [] };
    w.E.call('(() => SAVE_GUARDED())').forEach(tab => { w.b.protections[tab] = { editors: [o.owner || ENGINE] }; });
    w.E.props.SAVE_BOUNDARY = 'owner'; if (o.hold !== false) w.E.props.SAVE_OUTSIDE = 'hold';
    x.row = () => w.rows('Listings').findIndex(r => r[0] === '12 Choice Ct') + 1; x.price = () => w.rows('Listings')[x.row() - 1][2];
    x.direct = (who, tab, r, c, v) => { try { w.b.as(who, () => w.b.getSheetByName(tab).getRange(r, c).setValue(v)); return 'written'; } catch (e) { return String(e.message); } };
    return x; };
  { const x = bworld(), w = x.w, L = x.L, j0 = w.journal().length;
    const s1 = w.save({ op: op(), steps: [{ entity: 'listing', id: L, base: 1, changes: { price: 601000 } }] });
    t(s1.ok && x.price() === 601000, 'boundary set up (the engine’s account owns the Sheet; record tabs and journal protected for it alone): the engine saves');
    const d1 = x.direct(CHRIS, 'Listings', x.row(), 3, 1), d2 = x.direct(CHRIS, 'Saves', 2, 7, 'committed'), d3 = x.direct(CHRIS, 'Desk state', 2, 1, 'x');
    t(/protected/.test(d1) && /protected/.test(d2) && /protected/.test(d3) && x.price() === 601000 && w.journal().length === j0 + 1,
      'a direct write as the owner’s own account (any claude.ai connector, artifact or job) to a business field, the journal or Desk state is refused by the Sheet itself; nothing changes');
    const req = mbox(w), o1 = op(), o2 = op();
    const a1 = w.b.as(CHRIS, () => { try { req.appendRow(['12/3/2026', o1, 'desk', JSON.stringify({ steps: [{ entity: 'deskState', changes: { listing: L, body: 'via the mailbox' }, links: { listing: L } }] }), '']);
      req.appendRow(['12/3/2026', o2, 'desk', JSON.stringify({ steps: [{ entity: 'listing', id: L, base: 2, changes: { price: 1 } }] }), '']); return true; } catch (e) { return false; } });
    w.E.call('saveDrain_'); const r1 = JSON.parse(req.rows[req.rows.length - 2][4]), r2 = JSON.parse(req.rows[req.rows.length - 1][4]);
    t(a1 && r1.ok && w.read('deskState').records.some(r => r.fields.body === 'via the mailbox') && !r2.ok && x.price() === 601000,
      'the mailbox is the one way in: the owner’s account can append a request, the engine drains it under its allowlist (Desk state saved, a price change refused)');
    const stale = w.save({ op: op(), steps: [{ entity: 'listing', id: L, base: 1, changes: { price: 1 } }] });
    t(stale.ok === false && stale.current && x.price() === 601000 && /protected/.test(x.direct(CHRIS, 'Listings', x.row(), 3, 1)),
      'a stale client is refused on its revision through the engine, and can’t go around it by writing the Sheet directly'); }
  { const x = bworld(), w = x.w, L = x.L;   // a hand edit by the one account that can still write: the engine's own, signed in by a person
    t(x.direct(ENGINE, 'Listings', x.row(), 3, 777000) === 'written', 'setup: someone signs in as the engine’s account and changes a price by hand');
    const rd = one(w, 'listing', L), sv = w.save({ op: op(), steps: [{ entity: 'listing', id: L, base: 1, changes: { status: 'Pending' } }] });
    t(rd.held && sv.held && x.price() === 777000 && w.rows('Listings')[x.row() - 1][3] === 'Active', 'it is detected by the record’s hash and held: reads show it held, and a save on it is refused (nothing written)');
    const op1 = (w.journal().find(r => /^outside-/.test(r[0]) && r[6] === 'needs a look') || [])[0];
    t(!!op1 && w.E.call('saveSweep_') === 0, 'it is journaled once as waiting for a look (so a connector’s snapshot holds the view too); sweeping again adds nothing');
    const rs = w.api(OFFICE, { action: 'resolve', op: op1, outcome: 'reconcile', records: [named(w, 'listing', L)] });
    const after = one(w, 'listing', L), sv2 = w.save({ op: op(), steps: [{ entity: 'listing', id: L, base: after.revision, changes: { status: 'Pending' } }] });
    t(rs.ok && after.revision === 2 && after.fields.price === 777000 && sv2.ok, 'the owner looks and reconciles it: kept as its own revision, then saves go on from there'); }
  { const x = bworld(), w = x.w, L = x.L;   // the sweep (on a schedule at cutover) holds a hand edit before any save meets it
    x.direct(ENGINE, 'Listings', x.row(), 3, 778000); const n = w.E.call('saveSweep_');
    const h = w.E.call('saveHeld_', w.b.getSheetByName('Saves'), 'chris');
    t(n === 1 && h.ids[L] && w.journal().some(r => /^outside-/.test(r[0]) && r[6] === 'needs a look'), 'the sweep holds a hand edit on its own: an open journal row names the record (what the connector’s snapshot reads)'); }
  { const x = bworld(), w = x.w, L = x.L;   // the engine's own older job (ripple_) writes a status cell directly: its own revision, never held
    const sh = w.b.getSheetByName('Listings'), r0 = x.row();
    w.E.call('(f => saveEngineWrites_(f))', () => sh.getRange(r0, 4).setValue('Coming soon'));
    const v = one(w, 'listing', L);
    t(!v.held && v.revision === 2 && v.fields.status === 'Coming soon' && w.journal().some(r => r[3] === 'the engine (an older job)'), 'an older engine job’s direct write is recorded as the engine’s own revision, not held as a hand edit'); }
  { const x = bworld(), w = x.w, L = x.L;   // code review: a hand edit holds only its record; the rest of the tab and the portals go on
    const L2 = w.save({ op: op(), steps: [{ entity: 'listing', changes: { address: '14 Choice Ct', price: 500000, status: 'Active' } }] }).receipt.records[0].id;
    x.direct(ENGINE, 'Listings', x.row(), 3, 779000); w.E.call('saveSweep_');
    const s2 = w.save({ op: op(), steps: [{ entity: 'listing', id: L2, base: 1, changes: { price: 501000 } }] });
    t(s2.ok && one(w, 'listing', L).held && w.E.call('saveLegacyWhy_', ['Listings', 'Sellers']) === '', 'a hand edit holds only that record: another listing on the same tab saves, and the portals and old jobs keep running'); }
  { const x = bworld(), w = x.w, L = x.L, sh = w.b.getSheetByName('Listings'), r0 = x.row();   // a hand edit while the older job runs is never taken for the job's
    w.E.call('(f => saveEngineWrites_(f))', () => { sh.getRange(r0, 4).setValue('Coming soon'); w.b.as(ENGINE, () => sh.getRange(r0, 3).setValue(1)); });
    const v = one(w, 'listing', L);
    t(v.held && !w.journal().some(r => r[3] === 'the engine (an older job)') && w.journal().some(r => /^outside-/.test(r[0]) && r[6] === 'needs a look'), 'a change beyond what the older job writes (a price, made by hand while it ran) is held, not recorded as the engine’s'); }
  { const x = bworld({ hold: false }), w = x.w, o = op();   // a save that committed still answers so after the boundary breaks
    const a = w.save({ op: o, steps: [{ entity: 'listing', id: x.L, base: 1, changes: { price: 602000 } }] }); w.b.protections.Jobs.warningOnly = true; w.E.ctx.saveBoundaryMemo_ = null;
    const b = w.save({ op: o, steps: [{ entity: 'listing', id: x.L, base: 1, changes: { price: 602000 } }] });
    t(a.ok && b.ok && b.repeat, 'sending a committed save again after the boundary breaks still answers that it saved (never "nothing was saved")'); }
  { const x = bworld(), w = x.w, sh = w.b.getSheetByName('Listings'), r0 = x.row();   // hold mode hashes values: a formula that recalculates must go first
    sh._formula(r0, 6, '=HYPERLINK("https://example.test/p")', 'https://example.test/p'); const ok1 = !w.E.call('saveVerify_').problems.some(p => /formula/.test(p));
    w.b.as(ENGINE, () => sh._formula(r0, 3, '=B' + r0 + '*2', 1)); const p2 = w.E.call('saveVerify_').problems;
    t(ok1 && p2.some(p => /price holds a formula that can recalculate/.test(p)), 'saveVerify_ (hold mode) names a record field holding a formula that can recalculate (a fixed link is fine), so it is made a value before hold mode'); }
  { const cases = [['the owner’s account owns the Sheet', { owner: CHRIS }], ['a protection that only warns', { tweak: w => { w.b.protections.Offers.warningOnly = true; } }],
      ['the owner’s account listed on the journal’s protection', { tweak: w => { w.b.protections.Saves.editors.push(CHRIS); } }], ['a record tab left unprotected', { tweak: w => { delete w.b.protections['Desk state']; } }],
      ['a protection open to the whole domain', { tweak: w => { w.b.protections.Listings.domain = true; } }], ['a protection with an unprotected range', { tweak: w => { w.b.protections.Sellers.unprotected = ['A2:A9']; } }]];
    let allOk = true;
    cases.forEach(([name, o]) => { const x = bworld(o), w = x.w; if (o.owner) w.b.protections = Object.fromEntries(Object.keys(w.b.protections).map(k => [k, { editors: [ENGINE] }])); if (o.tweak) o.tweak(w);
      const req = mbox(w), o1 = op(); w.b.as(CHRIS, () => req.appendRow(['12/3/2026', o1, 'desk', JSON.stringify({ steps: [{ entity: 'deskState', changes: { listing: x.L, body: 'while closed' }, links: { listing: x.L } }] }), '']));
      const recTabs = () => JSON.stringify(Object.fromEntries(w.E.call('(() => SAVE_GUARDED())').map(k => [k, w.rows(k)])));
      const before = recTabs(); let r, dn; try { r = w.save({ op: op(), steps: [{ entity: 'listing', id: x.L, base: 1, changes: { price: 1 } }] }); dn = w.E.call('saveDrain_'); } catch (e) { r = { ok: false, reason: 'threw: ' + e.message }; dn = -1; }
      const pending = req.rows.find(q => q[1] === o1), stamp = String(req.rows[0][5] || '');
      if (r.ok || !/Saving is closed/.test(r.reason) || dn !== 0 || recTabs() !== before || String(pending[4] || '') || (!/^Not drained/.test(stamp) && !o.owner)) { allOk = false; console.log('  boundary case not refused: ' + name, JSON.stringify(r)); } });
    t(allOk, 'the engine refuses to save (and to drain) unless the boundary is really there: owned by the owner’s account, warning-only, the owner’s account on a protection, an unprotected tab, domain editing, an unprotected range; no record or journal cell is written, the waiting request stays unanswered, and the mailbox says it wasn’t drained'); }
  { const x = bworld({ hold: false }), w = x.w; w.b.protections.Offers.warningOnly = true;   // the reason is the owner's only
    const o = w.save({ op: op(), steps: [{ entity: 'listing', id: x.L, base: 1, changes: { price: 2 } }] }), k = w.save({ op: op(), steps: [{ entity: 'job', changes: { kind: 'preview', listing: x.L } }] }, WORKER);
    t(/Offers/.test(o.reason) && k.maint && !/Offers|account/.test(k.reason) && w.E.call('saveVerify_').problems.some(p => /writer boundary/.test(p)), 'a broken boundary: the owner is told why, a worker only sees maintenance, and saveVerify_ names it'); }
  { const x = bworld({ owner: CHRIS, runsAs: CHRIS }), w = x.w;   // why protection alone isn't a boundary: the owner can always edit
    w.b.protections = Object.fromEntries(Object.keys(w.b.protections).map(k => [k, { editors: [CHRIS] }]));
    t(x.direct(CHRIS, 'Listings', x.row(), 3, 1) === 'written', 'protection alone, with the owner’s account owning the Sheet: its own direct write goes straight through (Google lets the owner edit any protected tab)'); }
  { const x = bworld({ editors: [], viewers: [CHRIS] }), w = x.w;   // the stricter variant: the owner's account only views
    t(/permission/.test(x.direct(CHRIS, 'Listings', x.row(), 3, 1)) && /permission/.test(x.direct(CHRIS, 'Save requests', 2, 1, 'x')) && /permission/.test(x.direct(CHRIS, 'To do', 1, 1, 'x')),
      'view-only variant: the owner’s account can write nothing in the Sheet, not even the mailbox (so that variant needs its mailbox in a separate file)'); }
}

// ---------- 14. through the web app itself ----------
{ const w = world(), r = w.E.post({ type: 'save', key: OFFICE, action: 'save', op: op(), steps: [{ entity: 'listing', changes: { address: 'Via doPost Rd' } }] });
  t(r.ok && r.receipt.records[0].revision === 1, 'doPost routes type "save" to the save path');
  t(w.E.post({ type: 'office', key: OFFICE, op: 'ping' }).principal === 'chris:office', 'the Office’s ping returns its verified principal'); }

console.log((fail ? 'FAIL' : 'PASS') + ': one save path (' + pass + ' checks' + (fail ? ', ' + fail + ' failed' : '') + ')'); process.exit(fail ? 1 : 0);
