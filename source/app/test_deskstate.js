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
  const b = new Book('P', F.data()), E = loadEngine({ books: { P: b }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY, OWNER_AGENT: 'chris', SAVE_PATH: 'on', SAVE_SECRET: 'practice-only-secret-not-for-live-use-0001' } });
  let n = 0; const op = () => 'op' + (++n).toString(36) + Math.random().toString(36).slice(2, 10);
  const post = body => E.post(Object.assign({ type: 'save', key: KEY }, body));
  const listing = post({ action: 'save', op: op(), steps: [{ entity: 'listing', changes: { address: '4242 Practice Ln E', status: 'Active', desk: DESK + '#desk' } }] }).receipt.records[0].id;
  const other = post({ action: 'save', op: op(), steps: [{ entity: 'listing', changes: { address: '77 Other Home Rd', status: 'Active', desk: 'https://claude.ai/artifact/another-desk' } }] }).receipt.records[0].id;
  const records = () => post({ action: 'read', entity: 'deskState' }).records;
  // the Sheets connector the claude.ai copy uses: it reaches the Sheet itself, not through the engine
  const tool = async (server, name, input) => {
    if (name === 'get_values') { const v = b.getRange(input.range).getDisplayValues(); while (v.length && !v[v.length - 1].some(x => x !== '')) v.pop(); return { range: input.range, values: v }; }
    if (name === 'append_values') { const sh = b.getSheetByName(String(input.range).split('!')[0].replace(/^'|'$/g, '')); input.values.forEach(r => sh.appendRow(r)); return { updates: { updatedRows: input.values.length } }; }
    throw new Error('not in this practice connector: ' + name); };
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
  const engine = async body => { if (dev.down || (dev.saveDown && body.action === 'save')) throw new Error('offline'); const r = w.post(body); if (dev.loseAnswer && body.action === 'save') { dev.loseAnswer = false; throw new Error('timeout after the server answered'); } return r; };
  const raw = async (s, name, input) => { if (dev.down) throw new Error('offline'); return w.tool(s, name, input); };
  D.start(raw, () => {}, () => true, () => !dev.down, 'desk');
  const mb = opts.mailbox ? DS.mailbox(raw, 'P', 'desk') : null;
  await D.signIn(opts.mailbox ? { principal: 'claude.ai', mailbox: mb } : { principal: 'chris:office', secret: KEY, engine });
  const t = { dev, D, notes, text: opts.text !== undefined ? opts.text : dev.store.getItem('lc.state') };
  const fresh = opts.fresh !== undefined ? opts.fresh : t.text == null; if (t.text == null) t.text = state('seed');
  const read = opts.mailbox ? DS.sheetReader(raw, 'P', 'chris') : DS.engineReader(engine);
  let hide = 0;
  t.ds = DS.create({ read: async (e, l) => { if (dev.down) throw new Error('offline'); if (e === 'deskState' && hide > 0) { hide--; return []; }
      const r = await read(e, l); if (e === 'deskState' && t.duringRead) { const f = t.duringRead; t.duringRead = null; await f(); } return r; },
    save: req => D.save(req), status: op => (opts.mailbox ? mb : engine)({ action: 'status', op }), waiting: () => D.waiting(), forget: id => D.forget(id), deskUrl: opts.deskUrl || DESK, fresh, first: opts.first, cleanStart: opts.cleanStart, opened: opts.opened, body: () => t.text,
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
    ok((await DS.hasMailbox(raw2, 'P')) && !(await DS.hasMailbox(raw2, 'P', Date.now() + 3 * 3600000)), 'once the engine drains it the mailbox is used, and a drain stamp hours old is not trusted');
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
  // ================= the starter copy stays a starter copy across reloads; edits made before the sync starts are never "saved" =================
  { const w = world(), N = await desk(w); await N.sync();
    ok(N.ds.status().state === 'local' && !N.notes.some(x => x.kind === 'firstsave') && w.records().length === 0, 'a new Desk with nothing on it: nothing saved, and it isn’t called synced');
    N.dev.store.setItem('lc.state', N.text);   // the artifact's empty storage made the device keep the starter copy (snapshot handler)
    const N2 = await desk(w, { device: N.dev }); await N2.sync();
    ok(w.records().length === 0 && N2.ds.status().state === 'local', 'after a reload it is still the starter copy: no record is created on its own');
    await N2.edit(state('real-work')); await N2.sync();
    ok(w.records().length === 0 && N2.notes.some(x => x.kind === 'firstsave'), 'work on it after the reload: Chris is asked, nothing is created on its own');
    await N2.ds.createNow(); use(N2.dev);
    ok(w.records().length === 1 && N2.dev.store.getItem('lc.desk.fresh') === null, '“Save this as the Desk” makes the record, and the starter mark is cleared');
  }
  { const w = world(), A = await desk(w, { text: state('A-saved') }); await A.sync();
    const B = await desk(w, { text: state('B-typed-while-loading'), fresh: true, first: state('seed') }); await B.sync();   // a new device: typed before the sync started
    const n = B.notes.find(x => x.kind === 'restore');
    ok(n && B.dev.store.getItem(n.key) === state('B-typed-while-loading') && B.text === state('A-saved'), 'edits made before the sync started are backed up and offered back, never dropped as if saved');
    const C = await desk(w, { text: state('artifact-copy'), cleanStart: true }); await C.sync();   // opened from the artifact's storage (a saved copy)
    ok(C.text === state('A-saved') && !C.notes.some(x => x.kind === 'restore'), 'a copy loaded from the artifact’s storage is not unsaved work: the Sheet’s newer state just opens');
    const U = await desk(w, { text: state('U'), deskUrl: '__ARTIFACT_URL__' }); await U.sync();
    ok(U.ds.status().state === 'unlinked' && U.notes.some(x => x.kind === 'unlinked' && /without its own address/.test(x.why)), 'a Desk built without its own address says so (never looks synced)');
  }
  // ================= a change saved on the device before the sync started keeps the revision it came from =================
  { const w = world(), A = await desk(w, { text: state('A1') }); await A.sync(); await A.edit(state('A2')); await A.sync();   // synced at revision 2
    const opened = A.dev.store.getItem('lc.state'); A.dev.store.setItem('lc.state', state('A-before-sync'));   // save() ran before the sync existed
    const A2 = await desk(w, { device: A.dev, opened }); await A2.sync();
    ok(bodyOf(w.records()[0]) === state('A-before-sync') && w.records()[0].revision === 3 && !A2.notes.some(x => x.kind === 'restore'), 'it is sent on the revision it came from (3 on 2): no false “changed somewhere else”');
  }
  // ================= a connector error is a failed read, never an empty tab =================
  { const w = world(), raw = async (s2, n2, i2) => (/Desk state/.test(i2.range) ? { isError: true, content: [{ type: 'text', text: 'rate limited' }] } : w.tool(s2, n2, i2));
    let msg = ''; try { await DS.sheetReader(raw, 'P', 'chris')('deskState', { listing: w.listing }); } catch (e) { msg = e.message; }
    ok(/couldn’t be read/.test(msg), 'a Sheets connector error while reading the Desk state throws (the Desk keeps its copy and tries again), never reads as “removed”');
    const mb = DS.mailbox(async (s2, n2, i2) => (n2 === 'get_values' ? 'Error: rate limited' : w.tool(s2, n2, i2)), 'P', 'desk');
    let m2 = ''; try { await mb({ action: 'save', op: 'opx1', steps: [] }); } catch (e) { m2 = e.message; }
    ok(/couldn’t be read/.test(m2), 'and the mailbox never takes a failed look for “not sent yet” (it would send the same change twice)');
  }
  // ================= too big is judged the way the engine splits it (on code points) =================
  { const w = world(); let pad = '', pos = 27, len = 27;   // '{"v":3,"note":"big","pad":"' is 27 long; an emoji wherever a cell has one unit left
    while (pos + 2 + 2 <= 4 * 44999 - 1) { if (len === 44998) { pad += '😀'; pos += 2; len = 2; } else { pad += 'x'; pos++; len++; } }
    const text = state('big', { pad }); ok(text.length <= 4 * 44999, 'the test Desk fits by length (' + text.length + ')');
    const A = await desk(w, { text }); await A.sync();
    ok(A.notes.some(x => x.kind === 'toobig') && !A.notes.some(x => x.kind === 'refused') && w.records().length === 0, 'a Desk that only fits by its length but not by the engine’s split is “too big” on the device, never a refusal');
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
  // a stopped save left holding the Desk state, written as the engine writes it (signed, on its open list); Chris closes it with an outcome
  const holdRow = (w, K, rev) => { const o = 'op-stopped-' + rev + Math.random().toString(36).slice(2, 8);
    w.E.call('saveJournal_', w.E.call('saveLog_'), o, { agent: 'chris', actor: 'office', by: 'office key' }, 'adopt', 'needs a look', { op: o, records: [{ entity: 'deskState', id: K, revision: rev }] }, '', [{ t: 'adopt', e: 'deskState', id: K, base: rev - 1, rev, hash: 'x' }]); return { o, K }; };
  const release = (w, h) => { const v = w.post({ action: 'read', entity: 'deskState', id: h.K, inspect: true }).records[0];
    const r = w.post({ action: 'resolve', op: h.o, outcome: 'reconcile', records: [{ entity: 'deskState', id: h.K, revision: v.revision, hash: v.contentHash }] }); if (!r.ok) throw new Error('resolve: ' + r.reason); };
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

  }
  { const w = world({ mailbox: true }); w.E.call('saveDrain_'); const raw = async (s2, n2, i2) => w.tool(s2, n2, i2);
    const A = await desk(w, { text: state('A1') }); await A.sync();
    ok(await DS.mailboxAgent(raw, 'P')() === null, 'before any mailbox row is answered, the agent is unknown (not guessed)');
    const C = await desk(w, { mailbox: true }); await C.sync(); await C.edit(state('C2')); await C.sync(); w.E.call('saveDrain_'); await C.flush(); await C.sync();
    ok(bodyOf(w.records()[0]) === state('C2') && await DS.mailboxAgent(raw, 'P')() === 'chris', 'the agent comes from the engine’s answer in the Save requests row');
  }
  // ================= a direct connector read never shows a partial save (Codex, homes#2 6164007764) =================
  // The connector reads without the engine's lock. Every write of a real save is captured as a snapshot of the Sheet, and the reader's
  // calls (journal, header, records, journal) are served from every possible point in time, in order: each answer is a committed state
  // as a whole (its body with its own revision), held, or nothing yet; never a half-landed one.
  { const big = n => state(n, { pad: 'ü'.repeat(50000) });   // two cells, so a part can land without the other
    for (const kind of ['update', 'create']) {
      const w = world(), b1 = big('one'), b2 = big('two'); let K = null;
      if (kind === 'update') K = w.post({ action: 'save', op: w.op(), steps: [{ entity: 'deskState', changes: { listing: w.listing, body: b1 }, links: { listing: w.listing } }] }).receipt.records[0].id;
      const snaps = [JSON.stringify(w.b)]; w.b.onWrite = () => snaps.push(JSON.stringify(w.b));
      const r2 = w.post({ action: 'save', op: w.op(), steps: [kind === 'update' ? { entity: 'deskState', id: K, base: 1, changes: { body: b2 } } : { entity: 'deskState', changes: { listing: w.listing, body: b2 }, links: { listing: w.listing } }] });
      w.b.onWrite = null; const N = snaps.length - 1, rev2 = kind === 'update' ? 2 : 1, books = snaps.map(j => new Book('S', JSON.parse(j)));
      const lastState = bk => { const sv = bk.getSheetByName('Saves'); return String(sv.rows[sv.getLastRow() - 1][6]); };
      let served = -1;   // the moment the records themselves were read (the last read of the Desk state tab's full width)
      const rawAt = (sched) => { let i = 0; return async (s2, n2, inp) => { const at = i < sched.length ? sched[i] : N, bk = books[at]; i++;
        if (/^'Desk state'!A1:(?!ZZZ1)/.test(inp.range)) served = at;
        const v = bk.getRange(inp.range).getDisplayValues(); while (v.length && !v[v.length - 1].some(x => x !== '')) v.pop(); return { values: v }; }; };
      // half-landed: the new body is in the row while the save's journal row still says intent (it could yet be undone)
      const partialRows = books.filter(bk => { const t = bk.getSheetByName('Desk state'), row = t && t.rows.slice(1).find(x => String(x[3]).indexOf('"two"') > 0); return row && lastState(bk) === 'intent'; }).length;
      let tried = 0, bad = [], retried = 0;
      for (let a = 0; a <= N; a++) for (let b = a; b <= N; b++) for (let c = b; c <= N; c++) for (let d = c; d <= N; d++) {
        const sched = [a, b, c, d], calls = []; tried++;
        const raw = rawAt(sched), spy = async (s2, n2, inp) => { calls.push(inp.range); return raw(s2, n2, inp); };
        let out; try { out = await DS.sheetReader(spy, 'P', 'chris')('deskState', { listing: w.listing }); } catch (e) { bad.push(sched + ' threw ' + e.message); continue; }
        if (calls.length > 4) retried++;
        const okOut = out.length === 0 ? (kind === 'create') : out.length === 1 && !out[0].corrupt && (out[0].held || (kind === 'update' && out[0].revision === 1 && out[0].fields.body === b1) || (out[0].revision === rev2 && out[0].fields.body === b2 && lastState(books[served]) === 'committed'));
        if (!okOut) bad.push(sched + ' -> ' + JSON.stringify(out.map(x => ({ rev: x.revision, held: x.held, corrupt: x.corrupt, body: String(x.fields && x.fields.body || '').slice(0, 20) }))));
      }
      ok(r2.ok && N >= 3, kind + ': the save took ' + N + ' separate writes');
      ok(partialRows >= 1, kind + ': a half-landed Desk state really exists part way through (' + partialRows + ' of the ' + (N + 1) + ' moments)');
      console.log('  ' + kind + ': ' + N + ' writes, ' + partialRows + ' half-landed moments, ' + tried + ' orderings, ' + retried + ' re-read'); ok(bad.length === 0, kind + ': in all ' + tried + ' orderings of a connector read against that save, never a partial save (' + retried + ' read again)' + (bad.length ? ': ' + bad.slice(0, 3).join(' | ') : ''));
      bad = [];
      // a save that stopped at any write: the direct read is held, the state before it, or exactly what the engine reads under its lock
      for (let k = 0; k < N; k++) {
        const y = world(); let KK = null;
        if (kind === 'update') KK = y.post({ action: 'save', op: y.op(), steps: [{ entity: 'deskState', changes: { listing: y.listing, body: b1 }, links: { listing: y.listing } }] }).receipt.records[0].id;
        let left = k; y.b.onWrite = () => { if (--left < 0) { y.b.onWrite = null; throw new Error('stopped on purpose'); } };
        try { y.post({ action: 'save', op: y.op(), steps: [kind === 'update' ? { entity: 'deskState', id: KK, base: 1, changes: { body: b2 } } : { entity: 'deskState', changes: { listing: y.listing, body: b2 }, links: { listing: y.listing } }] }); } catch (e) { }
        y.b.onWrite = null;
        const out = await DS.sheetReader(async (s2, n2, i2) => y.tool(s2, n2, i2), 'P', 'chris')('deskState', { listing: y.listing });
        const eng = y.records().filter(x => x.links && x.links.listing === y.listing);   // the engine's own read, under its lock: the truth
        const before = kind === 'create' ? out.length === 0 : out.length === 1 && !out[0].held && !out[0].corrupt && out[0].revision === 1 && out[0].fields.body === b1;   // the last committed state, whole
        const fine = before || out.length === eng.length && out.every((x, i) => !x.corrupt && (x.held || (!eng[i].held && x.revision === eng[i].revision && x.fields.body === eng[i].fields.body)));
        if (!fine) bad.push('stopped after ' + k + ' writes -> ' + JSON.stringify(out.map(x => ({ rev: x.revision, held: x.held, corrupt: x.corrupt }))));
      }
      ok(bad.length === 0, kind + ': a save stopped after any of its writes reads as held, as the state before it (whole), or exactly as the engine reads it once recovery finished it' + (bad.length ? ': ' + bad.slice(0, 3).join(' | ') : ''));
    }
    // a save landing on every read: the Desk gives up for this pass (treated like a dropped connection), never shows what it read
    const w = world(); let n = 0; const raw = async (s2, n2, i2) => { if (/^'Saves'!A1/.test(i2.range)) w.b.getSheetByName('Saves').appendRow(['op-busy-' + (n++), new Date(), 'chris', 'office', 'office key', 'save', 'committed', JSON.stringify({ op: 'x', records: [{ entity: 'deskState', id: 'K-' + 'a'.repeat(20), revision: n }] })]); return w.tool(s2, n2, i2); };   // another save lands on every look
    let msg = ''; try { await DS.sheetReader(raw, 'P', 'chris')('deskState', { listing: w.listing }); } catch (e) { msg = e.message; }
    ok(/landing/.test(msg), 'saves landing on every read: the read is given up for this pass and tried again on the next, never shown');
  }
  // ================= the mailbox turns a Desk save down: said plainly, kept on the device, not retried on its own =================
  { const w = world({ mailbox: true }); w.E.call('saveDrain_'); const A = await desk(w, { text: state('A1') }); await A.sync();
    const C = await desk(w, { mailbox: true }); await C.sync(); await C.edit(state('C-turned-down')); await C.sync();
    const sh = w.b.getSheetByName('Save requests'), last = sh.getLastRow();
    sh.rows[last - 1][4] = JSON.stringify({ ok: false, agent: 'chris', conflict: false, reason: 'the Sheet mailbox can’t change Desk state (that needs a verified key)' });   // as the drain answers under a stricter setting
    await C.flush(); await C.sync();
    const n = C.notes.find(x => x.kind === 'refused');
    ok(n && /mailbox can’t change Desk state/.test(n.why) && C.ds.status().state === 'paused' && C.dev.store.getItem('lc.state') === state('C-turned-down') && bodyOf(w.records()[0]) === state('A1'),
      'a mailbox refusal is shown with its reason; the change stays on the device and nothing is overwritten');
    const rows = sh.getLastRow(); await C.sync(); await C.sync();
    ok(sh.getLastRow() === rows && !C.notes.some(x => x.kind === 'stuck'), 'and it isn’t sent again on its own, nor called “retrying”');
  }
  // ================= the Desk link moves (relink or duplicate): never saved to the old listing (Codex, homes#7 7369159584) =================
  const lrec = (w, id) => w.post({ action: 'read', entity: 'listing', id }).records[0];
  const setDesk = (w, id, url) => { const r = lrec(w, id); const x = w.post({ action: 'save', op: w.op(), steps: [{ entity: 'listing', id, base: r.revision, changes: { desk: url } }] }); if (!x.ok) throw new Error('relink: ' + x.reason); };
  const relink = (w, from, to) => { setDesk(w, from, ''); setDesk(w, to, DESK); };
  const onL = (w, L) => w.records().filter(r => r.links.listing === L);
  { // a warm tab: the link moves to a listing with no Desk state yet
    const w = world(), A = await desk(w, { text: state('A1') }); await A.sync(); const K = w.records()[0];
    relink(w, w.listing, w.other);
    await A.edit(state('A-after-relink')); await A.sync();
    ok(onL(w, w.listing).length === 1 && bodyOf(onL(w, w.listing)[0]) === state('A1') && onL(w, w.listing)[0].revision === K.revision, 'warm tab: nothing is written to the old listing after the link moved');
    const n = A.notes.find(x => x.kind === 'relinked');
    ok(n && n.from === w.listing && n.to === w.other && A.dev.store.getItem(n.key) === state('A-after-relink'), 'its state is backed up (read back) and Chris is told the link moved');
    ok(onL(w, w.other).length === 0 && A.ds.status().state === 'local' && A.notes.some(x => x.kind === 'firstsave'), 'nothing is moved to the new listing on its own: Chris is asked');
    await A.ds.createNow(); use(A.dev);
    ok(onL(w, w.other).length === 1 && bodyOf(onL(w, w.other)[0]) === state('A-after-relink'), '“Save this as the Desk” saves it to the new listing, by his choice');
  }
  { // a Desk whose first save Chris chose (“Save this as the Desk”): that choice was for the old listing, not the new one
    const w = world(), N = await desk(w); await N.edit(state('chosen')); await N.sync(); await N.ds.createNow(); use(N.dev);
    ok(onL(w, w.listing).length === 1, 'saved as the Desk by Chris’s choice');
    relink(w, w.listing, w.other); await N.edit(state('after')); await N.sync();
    ok(onL(w, w.other).length === 0 && N.notes.filter(x => x.kind === 'firstsave').length >= 2, 'after the link moves, he is asked again for the new listing (an earlier choice never carries over)');
  }
  const backups = dev => Object.keys(dev.store.m).filter(k => k.indexOf('lc.desk.backup.') === 0).map(k => dev.store.m[k]);
  { // edits made while unlinked (link doubled), then the link is fixed: never replaced without a backup
    const w = world(), A = await desk(w, { text: state('A1') }); await A.sync();
    setDesk(w, w.other, DESK); await A.edit(state('during-1')); await A.sync(); await A.edit(state('during-2-newest')); await A.sync();
    setDesk(w, w.other, 'https://claude.ai/artifact/another-desk'); await A.sync();
    ok(backups(A.dev).includes(state('during-2-newest')) && A.notes.some(x => x.kind === 'relinked' && x.opened && x.key), 'link fixed: the newest edits made while unlinked are backed up before the saved Desk opens, and Chris is told');
  }
  { // after the move Chris chooses "Save this as the Desk", but another device made that listing's Desk first
    const w = world(), A = await desk(w, { text: state('A1') }); await A.sync();
    relink(w, w.listing, w.other); await A.sync(); await A.edit(state('chosen-for-new'));
    w.post({ action: 'save', op: w.op(), steps: [{ entity: 'deskState', changes: { listing: w.other, body: state('other-device') }, links: { listing: w.other } }] });
    await A.ds.createNow(); use(A.dev); await A.sync();
    ok(backups(A.dev).includes(state('chosen-for-new')) && A.text === state('other-device'), 'his chosen content is backed up (a conflict, not a silent drop) before the other device’s Desk opens');
  }
  { // after the move, the engine turns the chosen save down: said once, never re-sent on its own
    const w = world(), A = await desk(w, { text: state('A1') }); await A.sync();
    relink(w, w.listing, w.other); await A.sync();
    const orig = w.post; let n = 0; w.post = b => (b.action === 'save' && b.steps && b.steps[0].entity === 'deskState' ? (n++, { ok: false, reason: 'turned down' }) : orig(b));
    await A.ds.createNow(); use(A.dev); for (let i = 0; i < 4; i++) await A.sync(); w.post = orig;
    ok(n === 1 && A.notes.some(x => x.kind === 'refused') && A.ds.status().state === 'paused', 'a refused save after the move is sent once, shown as refused, and not retried on its own');
  }
  { // a reload with stored metadata; the new listing already has its Desk state
    const w = world(), A = await desk(w, { text: state('A1') }); await A.sync();
    const B = w.post({ action: 'save', op: w.op(), steps: [{ entity: 'deskState', changes: { listing: w.other, body: state('other-desk') }, links: { listing: w.other } }] }); ok(B.ok, 'the other listing has its own Desk state');
    await A.edit(state('A-unsaved')); A.dev.saveDown = true; await A.sync(); A.dev.saveDown = false;   // A's change is queued, not yet sent
    relink(w, w.listing, w.other);
    const A2 = await desk(w, { device: A.dev }); await A2.flush(); await A2.sync();   // reload: the stored note still names the old listing
    ok(bodyOf(onL(w, w.listing)[0]) === state('A1') && onL(w, w.listing)[0].revision === 1, 'reload + queued save: the queued save is refused at the engine and nothing reaches the old listing');
    const n = A2.notes.find(x => x.kind === 'relinked');
    ok(n && A2.dev.store.getItem(n.key) === state('A-unsaved') && A2.text === state('other-desk') && A2.ds.status().listing === w.other, 'the reloaded Desk backs up its work and opens the new listing’s Desk state');
    ok(A2.kept().length === 0 && bodyOf(onL(w, w.other)[0]) === state('other-desk'), 'the refused save is cleared (its content is in the backup); the new listing’s state is untouched');
  }
  { // the claude.ai copy: a request waiting in the mailbox when the link doubles
    const w = world({ mailbox: true }); w.E.call('saveDrain_'); const A = await desk(w, { text: state('A1') }); await A.sync();
    const C = await desk(w, { mailbox: true }); await C.sync(); await C.edit(state('C-waiting')); await C.sync();
    setDesk(w, w.other, DESK);   // now two listings point to this Desk
    w.E.call('saveDrain_');
    const sh = w.b.getSheetByName('Save requests'), res = JSON.parse(sh.rows[sh.getLastRow() - 1][4] || 'null');
    ok(res && res.ok === false && /two listings point/.test(res.reason) && bodyOf(onL(w, w.listing)[0]) === state('A1'), 'the engine refuses the waiting request at the moment it runs (two listings point to this Desk); nothing is written');
    await C.flush(); await C.sync();
    ok(C.ds.status().state === 'unlinked' && C.notes.some(x => x.kind === 'relinked' && !x.to) && C.dev.store.getItem('lc.state') === state('C-waiting'), 'the Desk stops, keeps its work (and a backup), and says no single listing points to it');
    const all = sh.rows.slice(1).map(r => String(r[3]));
    ok(all.length && all.every(x => x.indexOf('"desk":"' + DESK + '"') > 0), 'every Desk request carries the Desk’s own address, for the engine to check');
  }
  { const w = world(), A = await desk(w, { text: state('A1') }); await A.sync(); const K = w.records()[0];
    relink(w, w.listing, w.other);
    const r = w.post({ action: 'save', op: w.op(), steps: [{ entity: 'deskState', id: K.id, base: K.revision, changes: { body: state('stale tab') }, desk: DESK }] });
    ok(!r.ok && r.relinked && /another listing/.test(r.reason) && w.records()[0].revision === K.revision, 'engine: a save on the current revision is still refused once the Desk link points elsewhere');
    const c = w.post({ action: 'save', op: w.op(), steps: [{ entity: 'deskState', changes: { listing: w.listing, body: '{}' }, links: { listing: w.listing }, desk: DESK }] });
    ok(!c.ok && c.relinked, 'engine: and so is a new Desk state for the old listing');
    const o = 'op-stopped-listing' + Math.random().toString(36).slice(2, 8);   // a stopped save holds the other listing (whose link it may have changed)
    w.E.call('saveJournal_', w.E.call('saveLog_'), o, { agent: 'chris', actor: 'office', by: 'office key' }, 'adopt', 'needs a look', { op: o, records: [{ entity: 'listing', id: w.listing, revision: 9 }] }, '', [{ t: 'adopt', e: 'listing', id: w.listing, base: 8, rev: 9, hash: 'x' }]);
    const K2 = w.records().find(r => r.links.listing === w.other) || null;
    const hd = w.post({ action: 'save', op: w.op(), steps: [K2 ? { entity: 'deskState', id: K2.id, base: K2.revision, changes: { body: '{}' }, desk: DESK } : { entity: 'deskState', changes: { listing: w.other, body: '{}' }, links: { listing: w.other }, desk: DESK }] });
    ok(!hd.ok && hd.held, 'engine: while any of the agent’s listings is held, which listing the link names isn’t settled: the save is kept (held), not written');
  }
  // ================= #2 round 5: the connector gate, and the engine's own operation IDs =================
  { const w = world({ mailbox: true }); w.E.call('saveDrain_'); const A = await desk(w, { text: state('A1') }); await A.sync();
    const C = await desk(w, { mailbox: true }); use(C.dev);
    ok(C.D.route() === 'mailbox', 'the claude.ai Desk signs in as claude.ai (a connector copy) with the mailbox');
    let msg = ''; try { await C.D.call('Google Sheets', 'update_values', { spreadsheetId: 'P', range: "'Listings'!A2:B2", values: [['x', 'y']] }); } catch (e) { msg = e.message; }
    const rowsBefore = w.b.getSheetByName('Save requests').getLastRow();
    ok(/only reads/.test(msg) && w.b.getSheetByName('Listings').rows[1][0] !== 'x', 'once the Saves journal exists, a direct Sheet write from the claude.ai copy is refused on the device');
    await C.sync(); await C.edit(state('C2')); await C.sync();
    ok(w.b.getSheetByName('Save requests').getLastRow() === rowsBefore + 1, 'while its Desk saves still go, through the mailbox only');
    w.E.call('saveDrain_'); await C.flush(); await C.sync();
    ok(bodyOf(w.records()[0]) === state('C2'), 'and land');
    const ops = w.b.getSheetByName('Saves').rows.slice(1).map(r => String(r[0])).concat(w.b.getSheetByName('Save requests').rows.slice(1).map(r => String(r[1])));
    ok(ops.every(o => !/^ok-/.test(o) && !/^\d+$/.test(o)), 'no Desk operation ID starts with ok- (the engine’s own) or is digits only');
    const mb = DS.mailbox(async (s2, n2, i2) => w.tool(s2, n2, i2), 'P', 'desk'), n0 = w.b.getSheetByName('Save requests').getLastRow();
    const r1 = await mb({ action: 'save', op: 'ok-' + 'a'.repeat(40), steps: [] }), r2 = await mb({ action: 'save', op: '12345678', steps: [] });
    ok(!r1.ok && !r2.ok && w.b.getSheetByName('Save requests').getLastRow() === n0, 'the mailbox never sends an ok- or digits-only operation ID');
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
    msg = ''; try { await C.D.save({ steps: [{ entity: 'listing', id: w.listing, base: 1, changes: { price: 1 } }] }); } catch (e) { msg = e.message; }
    ok(/isn’t available/.test(msg) && w.b.getSheetByName('Save requests').getLastRow() === 1, 'nor a listing: the Desk sends only its Desk state that way (the engine’s mailbox allowlist, deskState by default)');
    const a = w.post({ action: 'save', op: w.op(), steps: [{ entity: 'deskState', changes: { listing: w.other, body: '{}' }, links: { listing: w.listing } }] });
    ok(!a.ok && /same listing/.test(a.reason), 'a new Desk state names one listing in its field and its link');
  }
  console.log(pass + '/' + (pass + failN) + ' Desk state checks passed');
  if (failN) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
