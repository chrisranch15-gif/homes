// Tests for src/deskstate.js v2 (Dec 3, 2026): one Desk state record per listing, saved only through the one save path
// (src/durable.js -> saveRun_ in the REAL Code.gs on a practice Sheet). Each "device" has its own storage and its own Durable;
// two "tabs" share one device's storage. Named for the homes#7 findings (verdict 7341812388 @ 8512589). Run: node source/app/test_deskstate.js
'use strict';
const { loadEngine, Book } = require('../practice/gas_sim'), F = require('../practice/fixture');
let pass = 0, failN = 0; const ok = (c, m) => { if (c) pass++; else { failN++; console.error('FAIL:', m); } };
global.setInterval = () => 0; global.setTimeout = () => 0;   // no stray timers: every pass is driven by the test, one device at a time

const KEY = 'practice-office-key-0001', DESK = 'https://claude.ai/artifact/practice-desk-0001';
function memStore(failBackups) {
  const m = {}; return { m, get length() { return Object.keys(m).length; }, key: i => Object.keys(m)[i] || null, getItem: k => (k in m ? m[k] : null),
    setItem: (k, v) => { if (failBackups && k.indexOf('lc.desk.backup.') === 0) throw new Error('QuotaExceededError'); m[k] = String(v); }, removeItem: k => { delete m[k]; } };
}
function locks() { let q = Promise.resolve(); return { request: (n, fn) => { const r = q.then(() => fn()); q = r.catch(() => {}); return r; } }; }
let current = null;
function use(dev) { current = dev; global.localStorage = dev.store; Object.defineProperty(global, 'navigator', { value: { locks: dev.locks, clipboard: { writeText() {} } }, configurable: true, writable: true }); }
const freshModule = p => { delete require.cache[require.resolve(p)]; return require(p); };

function world(opts) {
  opts = opts || {};
  const b = new Book('P', F.data()), E = loadEngine({ books: { P: b }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY, OWNER_AGENT: 'chris', SAVE_PATH: 'on' } });
  let n = 0; const op = () => 'op' + (++n).toString(36) + Math.random().toString(36).slice(2, 10);
  const post = body => E.post(Object.assign({ type: 'save', key: KEY }, body));
  const listing = post({ action: 'save', op: op(), steps: [{ entity: 'listing', changes: { address: '4242 Practice Ln E', status: 'Active', desk: DESK + '#desk' } }] }).receipt.records[0].id;
  const other = post({ action: 'save', op: op(), steps: [{ entity: 'listing', changes: { address: '77 Other Home Rd', status: 'Active', desk: 'https://claude.ai/artifact/another-desk' } }] }).receipt.records[0].id;
  const records = () => post({ action: 'read', entity: 'deskState' }).records;
  const tool = async (server, name, input) => { const r = E.post({ type: 'office', key: KEY, op: 'tool', server, name, input }); if (!r.ok) throw new Error(r.reason); return r.result; };
  if (opts.mailbox) { const t = b.insertSheet('Save requests'); t.appendRow(['When', 'Op', 'From', 'Request', 'Result']); }
  return { b, E, op, post, listing, other, records, tool };
}
const DS = require('./src/deskstate.js');
const state = (n, extra) => JSON.stringify(Object.assign({ v: 3, note: n }, extra || {}));
// one Desk, open in one tab of one device. text = its state as the Desk holds it in memory.
async function desk(w, opts) {
  opts = opts || {};
  const dev = opts.device || { store: memStore(opts.failBackups), locks: locks(), down: false, loseAnswer: false };
  use(dev);
  const D = freshModule('./src/durable.js'), notes = [];
  const engine = async body => { if (dev.down) throw new Error('offline'); const r = w.post(body); if (dev.loseAnswer && body.action === 'save') { dev.loseAnswer = false; throw new Error('timeout after the server answered'); } return r; };
  const raw = async (s, name, input) => { if (dev.down) throw new Error('offline'); return w.tool(s, name, input); };
  D.start(raw, () => {}, () => true, () => !dev.down, 'desk');
  const mb = opts.mailbox ? DS.mailbox(raw, 'P', 'desk') : null;
  await D.signIn(opts.mailbox ? { principal: 'claude.ai', mailbox: mb } : { principal: 'chris:office', secret: KEY, engine });
  const t = { dev, D, notes, text: opts.text !== undefined ? opts.text : dev.store.getItem('lc.state') };
  const fresh = t.text == null; if (fresh) t.text = state('seed');
  const read = opts.mailbox ? DS.sheetReader(raw, 'P', 'chris') : DS.engineReader(engine);
  let hide = 0;
  t.ds = DS.create({ read: async (e, l) => { if (dev.down) throw new Error('offline'); if (e === 'deskState' && hide > 0) { hide--; return []; }
      const r = await read(e, l); if (e === 'deskState' && t.duringRead) { const f = t.duringRead; t.duringRead = null; await f(); } return r; },
    save: req => D.save(req), status: op => (opts.mailbox ? mb : engine)({ action: 'status', op }), waiting: () => D.waiting(), forget: id => D.forget(id), deskUrl: opts.deskUrl || DESK, fresh, body: () => t.text,
    adopt: s => { t.text = s; dev.store.setItem('lc.state', s); }, notify: x => notes.push(x), store: dev.store });
  t.hideOnce = () => { hide = 1; };
  t.edit = async s => { use(dev); t.text = s; dev.store.setItem('lc.state', s); t.ds.persist(s); };   // what the Desk's save() does
  t.sync = async () => { use(dev); await t.ds.sync(); };
  t.flush = async () => { use(dev); await D.flush(true); };
  t.kept = () => { use(dev); return D.waiting().filter(x => x.label === 'Desk state'); };
  return t;
}
const bodyOf = r => r && r.fields.body;

(async () => {
  // ================= the right deal: the Desk finds its listing by its own address, and there is one Desk state per listing =================
  { const w = world(), A = await desk(w, { text: state('A1') });
    await A.sync();
    const r = w.records();
    ok(r.length === 1 && bodyOf(r[0]) === state('A1') && r[0].links.listing === w.listing && r[0].revision === 1, 'the first save makes ONE Desk state record, linked to the listing whose Desk link is this Desk');
    ok(/^K-[0-9a-f]{20}$/.test(r[0].id) && A.ds.status().listing === w.listing && A.ds.status().id === r[0].id, 'it carries a server-made K- ID; the Desk remembers its listing and record');
    ok(!r.some(x => x.links.listing === w.other), 'nothing is written for the other listing');
    const s = w.E.post({ type: 'save', key: KEY, action: 'read', entity: 'deskState', links: { listing: w.other } });
    ok(s.ok && s.records.length === 0, 'a read can ask for one listing’s Desk state only');
    const U = await desk(w, { text: state('U'), deskUrl: 'https://claude.ai/artifact/not-linked' }); await U.sync();
    ok(U.ds.status().state === 'unlinked' && U.notes.some(n => n.kind === 'unlinked') && w.records().length === 1, 'a Desk no listing points to stays on its device and says so; nothing is saved');
    w.post({ action: 'save', op: w.op(), steps: [{ entity: 'listing', changes: { address: '4242 Practice Ln E Unit B', desk: DESK } }] });
    const U2 = await desk(w, { text: state('U2') }); await U2.sync();
    ok(U2.ds.status().state === 'unlinked' && /two listings/.test(U2.ds.status().why) && w.records().length === 1, 'two listings pointing to one Desk: neither is guessed, nothing is saved');
  }
  // ================= the engine keeps one Desk state per listing, whoever asks =================
  { const w = world(), mk = (body, l) => w.post({ action: 'save', op: w.op(), steps: [{ entity: 'deskState', changes: { listing: w.listing, body }, links: l === undefined ? { listing: w.listing } : l }] });
    const a = mk(state('first')), b = mk(state('second'));
    ok(a.ok && b.ok === false && b.conflict && b.current[0].id === a.receipt.records[0].id && bodyOf(b.current[0]) === state('first'), 'a second create for the same listing is a conflict that returns the first record; nothing is written');
    ok(w.records().length === 1, 'still one Desk state record');
    ok(/needs its listing link/.test(mk(state('x'), {}).reason), 'a Desk state with no listing link is refused');
    const K = a.receipt.records[0].id;
    ok(/keeps the listing/.test(w.post({ action: 'save', op: w.op(), steps: [{ entity: 'deskState', id: K, base: 1, changes: { body: state('y') }, links: { listing: w.other } }] }).reason), 'a Desk state can’t be moved to another listing');
    const two = w.post({ action: 'save', op: w.op(), steps: [{ entity: 'deskState', changes: { listing: w.other, body: '1' }, links: { listing: w.other } }, { entity: 'deskState', changes: { listing: w.other, body: '2' }, links: { listing: w.other } }] });
    ok(/two new records/.test(two.reason) && w.records().length === 1, 'two creates for one listing in one save are refused');
  }
  // ================= two devices: one opens the other's state; each change lands on the revision it came from =================
  { const w = world(), A = await desk(w, { text: state('A1') }); await A.sync();
    const B = await desk(w);   // a new device: nothing of its own yet
    await B.sync();
    ok(B.text === state('A1') && w.records().length === 1 && w.records()[0].revision === 1, 'a new device opens the saved Desk (no second record, no new revision)');
    ok(!B.notes.some(n => n.kind === 'restore') && !Object.keys(B.dev.store.m).some(k => k.indexOf('lc.desk.backup.') === 0), 'nothing to back up on a new device');
    await B.edit(state('B2')); await B.sync();
    ok(w.records()[0].revision === 2 && bodyOf(w.records()[0]) === state('B2'), 'B’s change saves as revision 2');
    await A.sync();
    ok(A.text === state('B2') && A.notes.some(n => n.kind === 'loaded'), 'A (nothing unsaved) opens B’s newer Desk on its next look');
    await A.edit(state('A3')); await A.sync();
    ok(w.records()[0].revision === 3 && bodyOf(w.records()[0]) === state('A3'), 'and A’s next change goes on top as revision 3');
    const j = w.b.getSheetByName('Saves').rows.slice(1).filter(r => /deskState/.test(String(r[7])));
    ok(j.length === 3 && j.every(r => r[6] === 'committed'), 'three saves, three committed receipts in the journal');
  }
  // ================= two devices, both changed: the later one never overwrites; backed up, confirmed, then offered back =================
  { const w = world(), A = await desk(w, { text: state('A1') }); await A.sync();
    const B = await desk(w); await B.sync();
    await A.edit(state('A2')); await A.sync();
    await B.edit(state('B-offline-work')); await B.sync();
    ok(bodyOf(w.records()[0]) === state('A2') && w.records()[0].revision === 2, 'B’s change made on revision 1 does not overwrite A’s revision 2');
    const n = B.notes.find(x => x.kind === 'restore');
    ok(n && B.dev.store.getItem(n.key) === state('B-offline-work'), 'B’s own state is backed up on B and read back before anything is replaced');
    ok(B.text === state('A2'), 'then B opens the newer version');
    ok(B.kept().length === 0, 'the turned-down save is cleared from B’s queue once its content is safe in the backup (no second “needs a look”)');
    ok(B.ds.restore(n.key) && B.text === state('B-offline-work'), 'Restore mine puts B’s state back on the Desk');
    await B.sync();
    ok(bodyOf(w.records()[0]) === state('B-offline-work') && w.records()[0].revision === 3, 'and saves it on top of the newer version (revision 3), by Chris’s choice');
    await A.sync();
    ok(A.text === state('B-offline-work'), 'A then opens it');
  }
  // ================= a conflict when the backup can't be stored: nothing is replaced =================
  { const w = world(), A = await desk(w, { text: state('A1') }); await A.sync();
    const B = await desk(w, { failBackups: true }); await B.sync();
    await A.edit(state('A2')); await A.sync();
    await B.edit(state('B-precious')); await B.sync();
    ok(B.text === state('B-precious') && B.notes.some(x => x.kind === 'nobackup') && B.ds.status().state === 'paused', 'B can’t store a backup: its state stays open, the newer one is not loaded, and Chris is told');
    ok(bodyOf(w.records()[0]) === state('A2'), 'and nothing is overwritten on the server');
  }
  // ================= a stale tab: two tabs of one device; the older one never overwrites the newer =================
  { const w = world(), T1 = await desk(w, { text: state('v1') }); await T1.sync();
    const T2 = await desk(w, { device: T1.dev });   // opened from this device's copy at revision 1
    await T1.edit(state('T1-new')); await T1.sync();
    ok(w.records()[0].revision === 2, 'tab 1 saves revision 2');
    await T2.edit(state('T2-stale-edit')); await T2.sync();   // tab 2 still holds revision 1's content in memory
    ok(bodyOf(w.records()[0]) === state('T1-new') && w.records()[0].revision === 2, 'tab 2’s edit, made on revision 1, does not overwrite tab 1’s revision 2');
    const n = T2.notes.find(x => x.kind === 'restore');
    ok(n && T1.dev.store.getItem(n.key) === state('T2-stale-edit') && T2.text === state('T1-new'), 'tab 2 backs up its edit, opens revision 2 and offers its edit back');
    const T3 = await desk(w, { device: T1.dev }); await T3.sync();   // a tab opened now: from what this device last wrote
    ok(T3.text === state('T1-new') && w.records().length === 1, 'a tab opened later opens the newest; still one record');
  }
  // ================= offline, then online =================
  { const w = world(), A = await desk(w, { text: state('A1') }); await A.sync();
    A.dev.down = true;
    await A.edit(state('A-offline-1')); await A.sync(); await A.edit(state('A-offline-2')); await A.sync();
    ok(A.ds.status().state === 'offline' && A.kept().length === 0 && A.dev.store.getItem('lc.state') === state('A-offline-2'), 'offline: changes stay on the device; nothing piles up in the queue');
    A.dev.down = false; await A.sync();
    ok(bodyOf(w.records()[0]) === state('A-offline-2') && w.records()[0].revision === 2, 'online: the latest state saves once, as revision 2');
    // the answer is lost after the server saved it: the same operation goes again, never a second save
    A.dev.loseAnswer = true; await A.edit(state('A-lost-answer')); await A.sync();
    ok(A.kept().length === 1 && A.ds.status().state === 'sending', 'a save whose answer was lost is kept, and the Desk waits for it');
    await A.edit(state('A-while-waiting')); await A.sync();
    ok(A.kept().length === 1, 'a change made meanwhile does not queue a second Desk save');
    await A.flush(); await A.sync();
    const r = w.records()[0];
    ok(r.revision === 4 && bodyOf(r) === state('A-while-waiting'), 'once the first is confirmed (same operation, applied once), the newer state saves on top: revision 4');
    const j = w.b.getSheetByName('Saves').rows.slice(1).filter(x => /deskState/.test(String(x[7])));
    ok(j.length === 4, 'four saves in the journal, none applied twice');
    ok(A.notes.every(x => x.kind !== 'restore'), 'no false conflict with its own save');
    // reload after an unconfirmed save: the device remembers what it sent
    A.dev.loseAnswer = true; await A.edit(state('A-before-reload')); await A.sync();
    const A2 = await desk(w, { device: A.dev }); await A2.flush(); await A2.sync();
    ok(bodyOf(w.records()[0]) === state('A-before-reload') && A2.ds.status().base === w.records()[0].revision && A2.notes.every(x => x.kind !== 'restore'), 'after a reload the landed save is recognised as its own (no conflict, no backup)');
  }
  // ================= two devices create at once: one record, the second device's state backed up and offered =================
  { const w = world(), A = await desk(w, { text: state('A-first') }), B = await desk(w, { text: state('B-first') });
    B.hideOnce();   // B looked before A's record existed
    await A.sync(); await B.sync();
    const r = w.records();
    ok(r.length === 1 && bodyOf(r[0]) === state('A-first'), 'two devices creating at once still leave ONE Desk state record');
    const n = B.notes.find(x => x.kind === 'restore');
    ok(n && B.dev.store.getItem(n.key) === state('B-first') && B.text === state('A-first'), 'the second device backs up its state, opens the first, and offers its own back');
  }
  // ================= a damaged record is never opened =================
  { const w = world(), A = await desk(w, { text: state('A1') }); await A.sync();
    const t = w.b.getSheetByName('Desk state'); t.rows[1][3] = '~{"v":3,"note":"tampered"}';
    const B = await desk(w, { text: state('B-own') }); await B.sync();
    ok(B.text === state('B-own') && B.notes.some(x => x.kind === 'corrupt') && B.ds.status().state === 'paused', 'a Desk state whose checksum doesn’t match is not opened; the device keeps its own and says so');
  }
  // ================= the claude.ai copy: the Sheet, read with the same checks, saved through the mailbox =================
  { const w = world();
    const raw = async (s, n, i) => w.tool(s, n, i);
    ok(!(await DS.hasMailbox(raw, 'P')), 'no "Save requests" tab yet (before cutover step 7): no mailbox, so nothing is sent that way');
    const w2 = world({ mailbox: true }), raw2 = async (s, n, i) => w2.tool(s, n, i);
    ok(!(await DS.hasMailbox(raw2, 'P')), 'the tab alone isn’t enough: until the engine has drained it, changes stay on the device (nothing looks connected that isn’t)');
    w2.E.call('saveDrain_');
    ok((await DS.hasMailbox(raw2, 'P')).agent === 'chris' && !(await DS.hasMailbox(raw2, 'P', Date.now() + 3 * 3600000)), 'once the engine drains it the mailbox is used, and a drain stamp hours old is not trusted');
    const big = state('C1', { pad: 'é😀'.repeat(30000) + '=SUM(A1)' });   // > one cell; emoji on the boundaries; a formula-looking slice
    const C = await desk(w2, { text: big, mailbox: true }); await C.sync();
    ok(C.kept().length === 1 && w2.records().length === 0, 'the save waits in the mailbox until the engine drains it (kept, shown as not saved yet)');
    const reqRow = w2.b.getSheetByName('Save requests').rows[1];
    ok(reqRow.length > 5 && reqRow.slice(5).every(c => String(c).charAt(0) === '~'), 'a long request continues in the next cells, each starting with "~" (never read as a formula)');
    w2.E.call('saveDrain_'); await C.flush(); await C.sync();
    const r = w2.records();
    ok(r.length === 1 && bodyOf(r[0]) === big && C.kept().length === 0 && C.ds.status().id === r[0].id, 'drained once: one record with the whole state; the Desk is confirmed');
    const fromSheet = await DS.sheetReader(raw2, 'P', 'chris')('deskState', { listing: w2.listing });
    ok(fromSheet.length === 1 && fromSheet[0].fields.body === big && fromSheet[0].revision === 1, 'the claude.ai read gets the same state, checksum checked');
    const A = await desk(w2); await A.sync(); await A.edit(state('A-engine')); await A.sync();
    await C.edit(state('C-stale')); await C.sync(); w2.E.call('saveDrain_'); await C.flush(); await C.sync();
    ok(bodyOf(w2.records()[0]) === state('A-engine'), 'a stale mailbox save is turned down by the engine; nothing is overwritten');
    const n = C.notes.find(x => x.kind === 'restore');
    ok(n && C.dev.store.getItem(n.key) === state('C-stale') && C.text === state('A-engine'), 'the claude.ai copy backs up its state, opens the newer one and offers its own back');
    w2.b.getSheetByName('Desk state').rows[1][1] = 3;   // a part count that says more than is there
    const bad = await DS.sheetReader(raw2, 'P', 'chris')('deskState');
    ok(bad[0].corrupt && bad[0].fields.body === undefined, 'a damaged row read through the Sheet is reported, never returned as a shorter state');
  }
  // ================= a device that started from nothing never makes its starter data everyone's Desk =================
  { const w = world(), F0 = await desk(w); await F0.sync();
    ok(w.records().length === 0 && F0.kept().length === 0, 'a brand-new device with nothing saved anywhere creates no Desk state record');
    const A = await desk(w, { text: state('A-real') }); await A.sync();
    await F0.sync();
    ok(F0.text === state('A-real') && bodyOf(w.records()[0]) === state('A-real'), 'when a real Desk is saved, the new device opens it');
    const w2 = world(), N = await desk(w2); await N.edit(state('new-work')); await N.sync();
    ok(w2.records().length === 0 && N.ds.status().state === 'local' && N.notes.some(x => x.kind === 'firstsave'), 'a new Desk with work on it, and no saved copy anywhere: it says so and asks, instead of saving starter data on its own or looking synced');
    await N.ds.createNow(); use(N.dev);
    ok(w2.records().length === 1 && bodyOf(w2.records()[0]) === state('new-work'), '“Save this as the Desk” makes the record');
  }
  // ================= a change made while a pass waits on the network never loses its pairing with lc.state =================
  { const w = world(), A = await desk(w, { text: state('A1') }); await A.sync();
    A.duringRead = () => A.edit(state('A2-during-read'));
    await A.edit(state('A1b')); await A.sync();
    const meta = JSON.parse(A.dev.store.getItem('lc.desk.sync'));
    ok(meta.hash === DS.hash(A.dev.store.getItem('lc.state')), 'the saved sync note still describes what lc.state holds (a pass never writes an older one over it)');
    await A.sync();
    const A2 = await desk(w, { device: A.dev }); await A2.sync();
    ok(bodyOf(w.records()[0]) === state('A2-during-read') && !A2.notes.some(x => x.kind === 'restore'), 'after a reload: the latest change is saved, with no false conflict');
  }
  // ================= backups never fill the device =================
  { const st = memStore(); for (let i = 0; i < 6; i++) ok(DS.keepBackup(st, 'b' + i), 'backup ' + i + ' stored and read back');
    const keys = Object.keys(st.m).filter(k => k.indexOf('lc.desk.backup.') === 0);
    ok(keys.length === 3 && keys.map(k => st.m[k]).sort().join() === 'b3,b4,b5', 'only the three newest backups stay');
  }
  // ================= a malformed step is refused, not retried forever =================
  { const w = world(); const r = w.post({ action: 'save', op: w.op(), steps: [{ entity: 'deskState', changes: { listing: w.listing, body: '{}' }, links: 5 }] });
    ok(r.ok === false && !r.unknown && /links must be an object/.test(r.reason), 'links that aren’t an object are refused with a reason'); }
  // ================= #2's rules (687a445): held records, replays as committed, one part per record =================
  const holdRow = (w, K, rev) => { const t = w.b.getSheetByName('Saves'); t.appendRow(['op-stopped-' + rev, new Date(), 'chris', 'office', 'office key', 'save', 'needs a look', JSON.stringify({ op: 'op-stopped-' + rev, records: [{ entity: 'deskState', id: K, revision: rev }] }), 'x', '', '~[]']); return t.getLastRow(); };
  const release = (w, row) => { w.b.getSheetByName('Saves').rows[row - 1][6] = 'resolved by the owner'; };
  { const w = world(), A = await desk(w, { text: state('A1') }); await A.sync();
    const K = w.records()[0].id, row = holdRow(w, K, 2);
    ok(w.records()[0].held === true && w.records()[0].fields === undefined, 'the engine reads a held Desk state as held, with no state in it');
    await A.edit(state('A-while-held')); await A.sync();
    ok(A.ds.status().state === 'held' && A.notes.some(x => x.kind === 'held') && A.kept().length === 0, 'the Desk keeps its change on the device, sends nothing over it, and says so');
    ok(A.dev.store.getItem('lc.state') === state('A-while-held'), 'the change is on the device');
    release(w, row); await A.sync();
    ok(bodyOf(w.records()[0]) === state('A-while-held') && w.records()[0].revision === 2, 'once the stopped save is closed, the change saves on the revision it came from');
    // held while a save is on its way: the engine refuses it as held, Durable keeps it, and it lands once cleared
    A.dev.loseAnswer = true; await A.edit(state('A-in-flight')); await A.sync();   // sent, answer lost (it landed: revision 3)
    A.dev.down = true; await A.edit(state('A-next')); A.dev.down = false;
    const row2 = holdRow(w, K, 99); await A.sync();
    ok(A.ds.status().state === 'held' && w.records()[0].held, 'a save still waiting while the record is held: the Desk says so and waits');
    release(w, row2); await A.flush(); await A.sync();
    ok(bodyOf(w.records()[0]) === state('A-next') && w.records()[0].revision === 4 && !A.notes.some(x => x.kind === 'restore'), 'cleared: the waiting save is confirmed, the next change lands on top (revision 4), no false conflict');
    const two = w.post({ action: 'save', op: w.op(), steps: [{ entity: 'deskState', id: K, base: 4, changes: { body: '1' } }, { entity: 'deskState', id: K, base: 4, changes: { body: '2' } }] });
    ok(!two.ok && /twice/.test(two.reason) && w.records()[0].revision === 4, 'one part per record per save (the Desk sends one part; two are refused)');
  }
  { const w = world(), A = await desk(w, { text: state('A1') }); await A.sync();
    const B = await desk(w); await B.sync();
    A.dev.loseAnswer = true; await A.edit(state('A2')); await A.sync();   // landed as revision 2; A didn't hear back
    await B.sync(); await B.edit(state('B3')); await B.sync();            // B opens A2 and saves revision 3
    await A.flush(); await A.sync();
    ok(A.text === state('B3') && !A.notes.some(x => x.kind === 'restore') && !Object.keys(A.dev.store.m).some(k => k.indexOf('lc.desk.backup.') === 0),
      'a replay answers with the revision A’s own save made (as committed), so A sees B’s newer save as newer and opens it: no false conflict, no backup');
  }
  { const w = world({ mailbox: true }); w.E.call('saveDrain_'); const A = await desk(w, { text: state('A1') }); await A.sync();
    const C = await desk(w, { mailbox: true }); await C.sync();
    ok(C.text === state('A1'), 'the claude.ai copy opens the saved state');
    const row = holdRow(w, w.records()[0].id, 2); await C.edit(state('C-held')); await C.sync();
    ok(C.ds.status().state === 'held' && C.kept().length === 0 && C.notes.some(x => x.kind === 'held'), 'read through the Sheet, a held record is held too: nothing is sent and Chris is told');
    release(w, row); await C.sync(); w.E.call('saveDrain_'); await C.flush(); await C.sync();
    ok(bodyOf(w.records()[0]) === state('C-held') && C.kept().length === 0, 'once cleared it goes through the mailbox and lands');
  }
  // ================= a replay of an older commit never steps the Desk back (Codex, homes#2 7367570653) =================
  { const w = world(), A = await desk(w, { text: state('A1') }); await A.sync();
    const B = await desk(w); await B.sync();
    A.dev.loseAnswer = true; await A.edit(state('A2')); await A.sync();   // lands as revision 2; A never heard back
    const staleOp = A.kept()[0].op;
    await A.edit(state('A2-plus-unsent'));                                 // more work on A, not sent yet
    await B.sync(); await B.edit(state('B3-newer')); await B.sync();      // a newer committed edit on another device: revision 3
    await A.flush(); await A.sync();                                       // A's old op is replayed: answered as committed (revision 2)
    ok(bodyOf(w.records()[0]) === state('B3-newer') && w.records()[0].revision === 3, 'the replay of A’s older commit overwrites nothing: B’s revision 3 stands');
    const n = A.notes.find(x => x.kind === 'restore');
    ok(n && A.dev.store.getItem(n.key) === state('A2-plus-unsent') && A.text === state('B3-newer'), 'A’s unsent work is kept (backed up, read back) and offered back; A shows the newest');
    ok(A.ds.status().base === 3, 'A’s Desk is on revision 3, not the replayed 2');
    // the same old receipt arriving again later (a stale tab's note, a reload) changes nothing, and new unsent work goes on top
    A.ds._me.op = staleOp; A.ds._me.sent = DS.hash(state('A2')); await A.edit(state('A4-unsent')); await A.sync();
    ok(bodyOf(w.records()[0]) === state('A4-unsent') && w.records()[0].revision === 4 && A.notes.filter(x => x.kind === 'restore').length === 1, 'a late answer for revision 2 never takes the Desk back from 3: the unsent work saves on top as 4, no false conflict');
  }
  // ================= the claude.ai read: only this agent's records, and a stopped cell write holds its tab =================
  { const w = world({ mailbox: true }); w.E.call('saveDrain_'); const A = await desk(w, { text: state('A1') }); await A.sync();
    const raw = async (s2, n2, i2) => w.tool(s2, n2, i2), t = w.b.getSheetByName('Desk state'), row = t.rows[1].slice();
    row[row.length - 5] = 'K-' + 'f'.repeat(20); row[row.length - 3] = 'pat'; t.appendRow(row);   // another agent's Desk state for the same listing
    ok((await DS.sheetReader(raw, 'P', 'chris')('deskState', { listing: w.listing })).length === 1, 'another agent’s record in the same Sheet is never read as ours');
    const sv = w.b.getSheetByName('Saves'); sv.appendRow(['op-cells', new Date(), 'chris', 'office', 'office key', 'save', 'needs a look', JSON.stringify({ op: 'op-cells', records: [], ranges: ["'Desk state'!A9:B9"] }), 'x', '', '~[]']);
    const r = await DS.sheetReader(raw, 'P', 'chris')('deskState', { listing: w.listing });
    ok(r.length === 1 && r[0].held, 'a stopped cell write to the tab holds every record in it, as the engine reads it');
    let threw = false; try { await DS.sheetReader(raw, 'P', '')('listing'); } catch (e) { threw = true; } ok(threw, 'without knowing its agent the claude.ai read refuses to guess');
  }
  // ================= too big: said plainly, and the mailbox answers instead of retrying forever =================
  { const w = world({ mailbox: true }); w.E.call('saveDrain_');
    const A = await desk(w, { text: state('A', { pad: 'x'.repeat(4 * 45000) }) }); await A.sync();
    ok(A.ds.status().state === 'paused' && A.notes.some(x => x.kind === 'toobig') && A.kept().length === 0, 'a Desk too big for the Sheet is kept on the device and said so; nothing is sent');
    const sh = w.b.getSheetByName('Save requests'), big = '~' + JSON.stringify({ steps: [{ entity: 'deskState', changes: { listing: w.listing, body: 'y'.repeat(4 * 45000) }, links: { listing: w.listing } }] });
    const cells = []; for (let i = 0; i < big.length; i += 44000) cells.push((i ? '~' : '') + big.slice(i, i + 44000));
    sh.appendRow([new Date().toISOString(), 'opbigrequest01', 'desk', cells[0], ''].concat(cells.slice(1)));
    w.E.call('saveDrain_'); const res = JSON.parse(sh.rows[sh.getLastRow() - 1][4] || 'null');
    ok(res && res.ok === false && /too big/.test(res.reason), 'the drain answers a too-big request (refused, nothing saved) instead of leaving it for ever');
  }
  // ================= the mailbox takes only mailbox record types =================
  { const w = world({ mailbox: true }); w.E.call('saveDrain_'); const C = await desk(w, { mailbox: true, text: state('C') }); use(C.dev);
    let msg = ''; try { await C.D.save({ steps: [{ entity: 'offer', changes: { price: 1 } }] }); } catch (e) { msg = e.message; }
    ok(/isn’t available/.test(msg) && !w.b.getSheetByName('Save requests').rows.slice(1).some(r => /offer/.test(String(r[3]))), 'an offer is never sent through the mailbox (it waits for the engine)');
    const a = w.post({ action: 'save', op: w.op(), steps: [{ entity: 'deskState', changes: { listing: w.other, body: '{}' }, links: { listing: w.listing } }] });
    ok(!a.ok && /same listing/.test(a.reason), 'a new Desk state names one listing in its field and its link');
  }
  console.log(pass + '/' + (pass + failN) + ' Desk state checks passed');
  if (failN) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
