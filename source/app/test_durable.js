// Tests for src/durable.js v4 (Dec 3, 2026), each named for the homes#2 finding it answers (verdict of Dec 2 @ 9ee5a9f).
// The save-path cases run the client against the REAL engine (source/apps-script/Code.gs) on a practice Sheet; the connector cases use a
// small fake Sheet. Run: node source/app/test_durable.js
'use strict';
const path = require('path');
const { loadEngine, Book } = require('../practice/gas_sim'), F = require('../practice/fixture');
let pass = 0, failN = 0; const ok = (c, m) => { if (c) pass++; else { failN++; console.error('FAIL:', m); } };
global.setInterval = () => 0; const realTimeout = global.setTimeout; global.setTimeout = (f, ms) => realTimeout(f, Math.min(ms || 0, 5));
// localStorage shared by every "tab" in this process (like one browser profile); can be made to fail
let store = {}, storageBroken = false, breakAfter = Infinity;
global.localStorage = { get length() { return Object.keys(store).length; }, key: i => Object.keys(store)[i] || null, getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { if (storageBroken || breakAfter-- <= 0) throw new Error('QuotaExceededError'); store[k] = String(v); }, removeItem: k => { delete store[k]; } };
// Web Locks, shared across "tabs"; can be switched off (browsers without them)
function webLocks() { let q = Promise.resolve(); return { request: (n, fn) => { const r = q.then(() => fn()); q = r.catch(() => {}); return r; } }; }
const withLocks = on => { Object.defineProperty(global, 'navigator', { value: on ? { locks: webLocks(), clipboard: { writeText() {} } } : { clipboard: { writeText() {} } }, configurable: true, writable: true }); };
const tab = () => { delete require.cache[require.resolve('./src/durable.js')]; return require('./src/durable.js'); };   // a fresh browser tab
const settled = async p => { try { return { ok: await p }; } catch (e) { return { err: e }; } };
const tick = () => new Promise(r => realTimeout(r, 30));

// ---- the real engine on a practice Sheet ----
const KEY = 'practice-office-key-0001';
function engineWorld() {
  const b = new Book('P', F.data()), E = loadEngine({ books: { P: b }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY, OWNER_AGENT: 'chris', SAVE_PATH: 'on', SAVE_SECRET: 'practice-only-secret-not-for-live-use-0001' } });
  const net = { down: false, loseAnswer: false, sent: 0, busy: false };
  const send = async body => { if (net.down) throw new Error('offline'); if (net.busy) return { ok: false, busy: true, reason: 'Busy for a moment.' }; net.sent++; const r = E.post(Object.assign({ type: 'save', key: KEY }, body)); if (net.loseAnswer) { net.loseAnswer = false; throw new Error('timeout after the server answered'); } return r; };
  const tool = async (server, name, input) => { if (net.down) throw new Error('offline'); const r = E.post({ type: 'office', key: KEY, op: 'tool', server, name, input }); if (!r.ok) throw new Error(r.reason); return r.result; };
  const listing = E.post({ type: 'save', key: KEY, action: 'save', op: 'seed' + Math.random().toString(36).slice(2, 12), steps: [{ entity: 'listing', changes: { address: '4242 Practice Ln E', status: 'Active', price: 650000 } }] }).receipt.records[0].id;
  const rec = () => E.post({ type: 'save', key: KEY, action: 'read', entity: 'listing', id: listing }).records[0];
  return { b, E, net, send, tool, listing, rec };
}
// ---- a fake Sheet behind the Sheets connector (the claude.ai copies) ----
function sheet() {
  const tabs = {}, T = n => (tabs[n] = tabs[n] || []), name = r => String(r).split('!')[0].replace(/^'|'$/g, '').replace(/''/g, "'");
  const S = { tabs, mode: {}, sends: 0, later: [],
    raw: async (server, tool, input) => {
      const m = S.mode;
      if (tool === 'get_values') { if (name(input.range) === 'Saves' && !tabs.Saves) throw new Error('Unable to parse range: ' + input.range);   // no save path on this Sheet yet
        if (m.readDown) throw new Error('read outage');
        const t = T(name(input.range)), a = String(input.range).split('!')[1], mm = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(a);
        const c0 = mm[1].charCodeAt(0) - 65, r0 = +mm[2] - 1, c1 = mm[3].charCodeAt(0) - 65, r1 = +mm[4] - 1;
        return { range: input.range, values: t.slice(r0, r1 + 1).map(r => (r || []).slice(c0, c1 + 1).map(v => String(v == null ? '' : v))) }; }
      if (tool === 'append_values') { S.sends++; if (m.writeDown) throw new Error('network');
        const land = () => T(name(input.range)).push(...input.values.map(r => r.slice()));
        if (m.delay) { S.later.push(land); throw new Error('timeout; still in flight'); }
        land(); if (m.lose) throw new Error('timeout after the write landed');
        return { updates: { updatedRows: input.values.length } }; }
      if (tool === 'update_values') { S.sends++; if (m.writeDown) throw new Error('network');
        const t = T(name(input.range)), mm = /^([A-Z]+)(\d+)/.exec(String(input.range).split('!')[1]), c0 = mm[1].charCodeAt(0) - 65, r0 = +mm[2] - 1;
        const land = () => input.values.forEach((row, i) => { t[r0 + i] = t[r0 + i] || []; row.forEach((v, j) => { t[r0 + i][c0 + j] = v; }); });
        if (m.delay) { S.later.push(land); throw new Error('timeout; still in flight'); }
        land(); if (m.lose) throw new Error('timeout after the write landed'); return { updatedRows: input.values.length }; }
      return {};
    } };
  return S;
}
const ap = (D, t, row) => D.call('Google Sheets', 'append_values', { spreadsheetId: 'S', range: "'" + t + "'!A1", values: [row] });
const up = (D, range, rows) => D.call('Google Sheets', 'update_values', { spreadsheetId: 'S', range, values: rows });
const states = D => D.waiting().map(x => x.state).join(',');

(async () => {
  // ================= F3: who. Nothing is sent or shown before a verified sign-in; changes are bound to that principal and sealed =================
  { store = {}; withLocks(true); const S = sheet(), D = tab(); D.start(S.raw, () => {}, () => true, () => true, 'office');
    const r = await settled(ap(D, 'Hub done', ['x'])); ok(r.err && r.err.queued === false && S.sends === 0 && !Object.keys(store).length, 'F3: before sign-in nothing is sent or kept (no retries can start before sign-in)');
    await D.signIn({ principal: 'chris:office', secret: KEY });
    S.mode = { writeDown: true }; await settled(ap(D, 'Hub done', ['2026-12-03', 'fb:7', 'Handled', 'Inspection response for 4242'])); S.mode = {};
    ok(states(D) === 'uncertain', 'setup: a change kept for a look');
    ok(!JSON.stringify(store).includes('Inspection response'), 'F3: what was kept is sealed on the device (the words are not readable in storage)');
    D.signOut(); ok(D.waiting().length === 0 && D.count() === 0, 'F3: after sign-out nothing is shown');
    const P2 = tab(); P2.start(S.raw, () => {}, () => true, () => true, 'office'); await P2.signIn({ principal: 'pat:office', secret: 'someone-elses-password' });
    ok(P2.waiting().length === 0 && (await P2.flush(true)) === 0 && S.sends === 1, 'F3: another person signed in on the same device never sees or sends it (no cross-account replay)');
    const W = tab(); W.start(S.raw, () => {}, () => true, () => true, 'office'); const wr = await W.signIn({ principal: 'chris:office', secret: 'a-changed-password' });
    ok(wr.unreadable === 1 && (await W._open(W.waiting()[0])) === null, 'F3: with a different password the kept change stays sealed, and the bar says so');
    const B = tab(); B.start(S.raw, () => {}, () => true, () => true, 'office'); await B.signIn({ principal: 'chris:office', secret: KEY });
    const back = await B._open(B.waiting()[0]); ok(back && back.input.values[0][3] === 'Inspection response for 4242', 'F3: the same person signing back in recovers it (recoverable across sign-out)');
    const N = tab(); N.start(S.raw, () => {}, () => false, () => true, 'desk'); await N.signIn({ principal: 'claude.ai' }); const n0 = S.sends;
    await N.call('Google Sheets', 'append_values', { spreadsheetId: 'S', range: "'Seller notes'!A1", values: [['a seller typed this']] });
    ok(S.sends === n0 + 1 && !N.waiting().length, 'a seller or visitor viewing the Desk passes straight through (never kept on their device)'); }

  // ================= F1: one server gate. The baseline is what Chris saw; the server compares; the client never decides "newer" =================
  { store = {}; withLocks(true); const W = engineWorld(), D = tab(); let online = true;
    D.start(W.tool, () => {}, () => true, () => online, 'office'); await D.signIn({ principal: 'chris:office', secret: KEY, engine: W.send });
    const s1 = await D.save({ steps: [{ entity: 'listing', id: W.listing, base: 1, changes: { price: 640000 } }] });
    ok(s1.ok && s1.receipt.records[0].revision === 2 && W.rec().fields.price === 640000, 'a save through the engine comes back with the server’s receipt (revision 2)');
    // edited offline on revision 2; meanwhile another device saves revision 3
    online = false; const r = await settled(D.save({ steps: [{ entity: 'listing', id: W.listing, base: 2, changes: { status: 'Pending' } }] }));
    ok(r.err && r.err.queued && states(D) === 'pending', 'setup: an offline change is kept with the revision Chris saw (2)');
    W.E.post({ type: 'save', key: KEY, action: 'save', op: 'otherdevice01', steps: [{ entity: 'listing', id: W.listing, base: 2, changes: { status: 'Withdrawn' } }] });
    online = true; await D.flush();
    ok(W.rec().fields.status === 'Withdrawn' && states(D) === 'conflict', 'F1: a stale queued edit can’t overwrite the newer change: the server refuses it and it waits for Chris');
    const c = D.waiting()[0]; ok((await D._open(c)).current[0].revision === 3, 'F1: the newer version (from the server) is kept with it to show Chris');
    await D.useMine(c.id); await D.flush();
    ok(W.rec().fields.status === 'Pending' && W.rec().revision === 4 && !D.waiting().length, '"Use mine on the newer version" is Chris’s explicit choice, saved on revision 3');
    // a lost answer: the server committed, the reply never arrived; the same operation goes again and the server answers with the same receipt
    W.net.loseAnswer = true; const before = W.rec().revision;
    const r2 = await settled(D.save({ steps: [{ entity: 'listing', id: W.listing, base: before, changes: { photo: 'front.jpg' } }] }));
    ok(r2.err && r2.err.queued && !r2.err.uncertain, 'setup: the answer was lost, the change is kept (not "uncertain": resending is safe here)');
    await D.flush(); ok(W.rec().revision === before + 1 && W.rec().fields.photo === 'front.jpg' && !D.waiting().length, 'F1: resent with the same operation ID, applied once (revision moved by exactly one)');
    // two offline edits to the same record: the second moves onto the first only once the server's receipt proves it was ours
    online = false; const b0 = W.rec().revision;
    await settled(D.save({ steps: [{ entity: 'listing', id: W.listing, base: b0, changes: { city: 'Bonney Lake' } }] }));
    await settled(D.save({ steps: [{ entity: 'listing', id: W.listing, base: b0, changes: { page: '4242' } }] }));
    online = true; await D.flush();
    ok(W.rec().fields.city === 'Bonney Lake' && String(W.rec().fields.page) === '4242' && W.rec().revision === b0 + 2 && !D.waiting().length, 'two changes made offline to one record both land, in order, without a false conflict'); }

  { store = {}; withLocks(true); const W = engineWorld(), D = tab(), sh = W.b.getSheetByName('To do'); let online = true;
    sh.appendRow(['12/1/2026', 'Call lender', F.HOME, '', 'r1', 'Open', '', '']);
    D.start(W.tool, () => {}, () => true, () => online, 'office'); await D.signIn({ principal: 'chris:office', secret: KEY, engine: W.send });
    await up(D, "'To do'!F2:G2", [['Done', '12/3/2026']]);
    ok(sh.rows[1][5] === 'Done' && W.b.getSheetByName('Saves').rows.some(r => r[5] === 'save' && /To do/.test(r[7])), 'F1: the Office’s old cell writes go through the engine’s gate too (journal receipt)');
    // the engine is busy when he taps; meanwhile the cell is changed elsewhere; the kept change carries what he saw, so it can't overwrite
    W.net.busy = true; const r = await settled(up(D, "'To do'!F2:G2", [['Snoozed', '']])); W.net.busy = false;
    ok(r.err && r.err.queued && states(D) === 'pending', 'setup: busy, kept with the cells as Chris saw them');
    sh.rows[1][5] = 'Reopened';
    await D.flush(); ok(sh.rows[1][5] === 'Reopened' && states(D) === 'conflict', 'F1: when it goes later, the server compares with what Chris saw and refuses (nothing overwritten)');
    await D.forget(D.waiting()[0].id);
    online = false; const r3 = await settled(up(D, "'To do'!F2:G2", [['Done', '']])); online = true;
    ok(r3.err && r3.err.unbased && states(D) === 'unbased', 'F1: made while the Sheet couldn’t be read: kept, but never sent on its own (there is no baseline)');
    await D.flush(); ok(sh.rows[1][5] === 'Reopened', 'F1: a flush leaves it alone');
    await D.again(D.waiting()[0].id); await D.flush(true); ok(sh.rows[1][5] === 'Done' && !D.waiting().length, '"Check and send" (Chris’s choice) reads the cells then and sends it'); }

  { store = {}; withLocks(true); const S = sheet(), D = tab(); D.start(S.raw, () => {}, () => true, () => true, 'office'); await D.signIn({ principal: 'claude.ai' });
    S.tabs['To do'] = [['When', 'Job'], ['12/1/2026', 'Call lender', '', '', '', 'Open']];
    // connector path: an earlier uncertain write to the tab holds later ones; the later one's baseline is what Chris saw at the time
    S.mode = { writeDown: true }; await settled(ap(D, 'To do', ['12/3/2026', 'Order sign'])); S.mode = {};
    const r = await settled(up(D, "'To do'!F2", [['Done']])); ok(r.err && r.err.queued && states(D) === 'uncertain,pending', 'setup: an update waits behind an earlier uncertain write');
    S.tabs['To do'][1][5] = 'Snoozed';   // changed elsewhere before it goes
    await D.forget(D.waiting()[0].id); await D.flush();
    ok(S.tabs['To do'][1][5] === 'Snoozed' && states(D) === 'conflict', 'F1: a queued connector update compares with what Chris saw when he made it, not with a fresh read: no overwrite');
    await D.forget(D.waiting()[0].id);
    // "Send it again" keeps the original baseline
    S.mode = { lose: true, delay: true }; const r2 = await settled(up(D, "'To do'!F2", [['Done']])); S.mode = {};
    ok(r2.err && r2.err.uncertain, 'setup: an update whose answer was lost and which did not land is uncertain');
    S.tabs['To do'][1][5] = 'Reopened'; await D.again(D.waiting()[0].id); await D.flush(true);
    ok(S.tabs['To do'][1][5] === 'Reopened' && states(D) === 'conflict', 'F1: "Send it again" keeps the original baseline: the newer value is not overwritten');
    await D.forget(D.waiting()[0].id); S.later = [];
    // an append whose answer was lost is never "proved" by another writer's identical row
    S.tabs['Hub done'] = [['When', 'Id']]; S.mode = { delay: true }; const r3 = await settled(ap(D, 'Hub done', ['12/3/2026', 'fb:9'])); S.mode = {};
    S.tabs['Hub done'].push(['12/3/2026', 'fb:9']);   // another writer appends the identical row; ours never landed
    ok(r3.err && r3.err.uncertain && states(D) === 'uncertain' && S.sends >= 1, 'F1: another writer’s identical append is not taken as ours: it stays uncertain for Chris'); }

  // ================= F2: storage and the lock =================
  { store = {}; withLocks(true); const W = engineWorld(), A = tab(), B = tab();
    [A, B].forEach(D => D.start(W.tool, () => {}, () => true, () => true, 'office'));
    await A.signIn({ principal: 'chris:office', secret: KEY, engine: W.send }); await B.signIn({ principal: 'chris:office', secret: KEY, engine: W.send });
    W.net.down = true;
    await Promise.all([settled(A.save({ steps: [{ entity: 'listing', changes: { address: '1 Tab A Rd' } }] })), settled(B.save({ steps: [{ entity: 'listing', changes: { address: '2 Tab B Rd' } }] }))]);
    ok(A.waiting().length === 2, 'F2: two tabs keeping changes at the same moment: both kept (each change is its own key; no shared list to overwrite)');
    W.net.down = false; await Promise.all([A.flush(), B.flush()]);
    const adds = W.E.post({ type: 'save', key: KEY, action: 'read', entity: 'listing' }).records.map(r => r.fields.address);
    ok(adds.filter(a => a === '1 Tab A Rd').length === 1 && adds.filter(a => a === '2 Tab B Rd').length === 1 && !A.waiting().length, 'F2: both tabs flushing at once: each change applied exactly once'); }

  { store = {}; withLocks(false); const W = engineWorld(), A = tab(), B = tab();
    [A, B].forEach(D => D.start(W.tool, () => {}, () => true, () => true, 'office'));
    await A.signIn({ principal: 'chris:office', secret: KEY, engine: W.send }); await B.signIn({ principal: 'chris:office', secret: KEY, engine: W.send });
    W.net.down = true; await settled(A.save({ steps: [{ entity: 'listing', changes: { address: '3 No Locks Ln' } }] })); W.net.down = false;
    await Promise.all([A.flush(), B.flush(), A.flush(), B.flush()]);
    ok(W.E.post({ type: 'save', key: KEY, action: 'read', entity: 'listing' }).records.filter(r => r.fields.address === '3 No Locks Ln').length === 1, 'F2: without Web Locks, two tabs retrying a save-path change still apply it once (the server dedupes the operation)');
    const S = sheet(), C = tab(); C.start(S.raw, () => {}, () => true, () => true, 'desk'); await C.signIn({ principal: 'claude.ai' });
    S.mode = { readDown: true }; await settled(up(C, "'Edits'!A2", [['x']])); S.mode = {};
    ok(states(C) === 'unbased', 'setup: a connector update kept without a baseline');
    S.mode = { writeDown: true }; await settled(ap(C, 'Edits', ['y'])); S.mode = {}; const sends = S.sends;
    const D2 = tab(); D2.start(S.raw, () => {}, () => true, () => true, 'desk'); await D2.signIn({ principal: 'claude.ai' }); await D2.flush(); await tick();
    ok(S.sends === sends, 'F2: without Web Locks, connector writes are never retried automatically from another tab (they wait for Chris’s tap)'); }

  { store = {}; withLocks(true); const W = engineWorld(), A = tab(); A.start(W.tool, () => {}, () => true, () => true, 'office');
    await A.signIn({ principal: 'chris:office', secret: KEY, engine: W.send });
    let release; const gate = new Promise(r => { release = r; }); const slow = async body => { await gate; return W.send(body); };
    const A2 = tab(); A2.start(W.tool, () => {}, () => true, () => true, 'office'); await A2.signIn({ principal: 'chris:office', secret: KEY, engine: slow });
    const p = settled(A2.save({ steps: [{ entity: 'listing', changes: { address: '5 Slow Send St' } }] })); await tick();
    ok(A2.waiting()[0].state === 'claimed', 'setup: tab 1 is in the middle of sending');
    withLocks(false);   // the second tab starts up on a browser path without the shared lock
    const C = tab(); C.start(W.tool, () => {}, () => true, () => true, 'office'); await C.signIn({ principal: 'chris:office', secret: KEY, engine: W.send }); await C.flush(); await tick();
    ok(C.waiting()[0].state === 'claimed' && W.net.sent === 0, 'F2: a tab starting up during an active send leaves it alone (its lease is live): not re-marked, not re-sent');
    release(); await p; withLocks(true);
    ok(W.E.post({ type: 'save', key: KEY, action: 'read', entity: 'listing' }).records.filter(r => r.fields.address === '5 Slow Send St').length === 1 && !A.waiting().length, 'F2: the first tab finishes it, once'); }

  { store = {}; withLocks(true); const S = sheet(), D = tab(); D.start(S.raw, () => {}, () => true, () => true, 'office'); await D.signIn({ principal: 'claude.ai' });
    storageBroken = true; const r = await settled(ap(D, 'Hub done', ['x'])); storageBroken = false;
    ok(r.err && r.err.queued === false && S.sends === 0 && /couldn’t keep a copy/.test(r.err.message), 'F2: storage full: nothing is sent, and the error says plainly it wasn’t kept');
    breakAfter = 1; const r2 = await settled(ap(D, 'Hub done', ['y'])); breakAfter = Infinity;   // the first keep works; recording "sending" fails
    ok(r2.err && S.sends === 0 && states(D) === 'pending', 'F2: storage failing after the first keep: never sent without its "sending" mark, still kept');
    await D.flush(); ok(S.sends === 1 && !D.waiting().length, 'F2: recovered when storage works again, sent once');
    // a page that died mid-send, lease run out: the connector change goes to Chris, never re-sent blindly
    S.mode = { delay: true }; const p = settled(ap(D, 'Hub done', ['z'])); await p; S.mode = {};
    const it = D.waiting()[0]; it.state = 'sending'; it.until = Date.now() - 1; store['ranch.outbox.v4.' + it.id] = JSON.stringify(it);
    const D3 = tab(); D3.start(S.raw, () => {}, () => true, () => true, 'office'); await D3.signIn({ principal: 'claude.ai' });
    ok(states(D3) === 'uncertain', 'a connector change left "sending" by a page that closed comes back as uncertain, never re-sent'); }

  { store = {}; withLocks(true); const W = engineWorld(), D = tab(); D.start(W.tool, () => {}, () => true, () => true, 'office'); await D.signIn({ principal: 'chris:office', secret: KEY, engine: W.send });
    // flush and a new change at the same moment: each sent once, in order
    W.net.down = true; await settled(D.save({ steps: [{ entity: 'listing', id: W.listing, base: 1, changes: { status: 'Coming soon' } }] })); W.net.down = false;
    const [, b] = await Promise.all([D.flush(), settled(D.save({ steps: [{ entity: 'listing', id: W.listing, base: 1, changes: { city: 'Tehaleh' } }] }))]);
    ok(W.rec().fields.status === 'Coming soon' && W.rec().fields.city === 'Tehaleh' && W.rec().revision === 3 && b.ok, 'flush and a new change at the same moment: both once, in order (the second moved onto the first by its receipt)'); }

  { store = {}; withLocks(true); const S = sheet(), D = tab(); D.start(S.raw, () => {}, () => true, () => true, 'office'); await D.signIn({ principal: 'claude.ai' });
    await ap(D, 'TC feedback', ['2026-12-02 9:00', 'Home', 'k1', 'Sent']); ok(S.tabs['TC feedback'].length === 1 && !D.waiting().length, 'a confirmed connector write saves once, nothing kept');
    S.tabs.T = [['a'], ['001']]; await up(D, "'T'!A2", [['001']]); ok(S.sends === 1, 'already holding the new value: saved without sending ("001" stays text)');
    const reads = []; const D4 = tab(); D4.start(async (s, n, i) => { reads.push(n); return S.raw(s, n, i); }, () => {}, () => true, () => true, 'office'); await D4.signIn({ principal: 'claude.ai' });
    await D4.call('Google Sheets', 'get_values', { spreadsheetId: 'S', range: "'T'!A1:A2" }); ok(reads.length === 1 && !D4.waiting().length, 'reads pass straight through'); }

  { store = {}; withLocks(true); const S = sheet(), D = tab(); D.start(S.raw, () => {}, () => true, () => true, 'office');
    const p = D.signIn({ principal: 'chris:office', secret: KEY });   // still deriving its key when the first change is made
    await ap(D, 'Hub done', ['made during sign-in']); await p;
    ok(S.tabs['Hub done'].length === 1, 'a change made while sign-in is finishing waits for it instead of being refused');
    store = { 'ranch.outbox.v3': JSON.stringify([{ id: 'a1', at: 1, scope: 'office', server: 'Google Sheets', name: 'update_values', input: { spreadsheetId: 'S', range: "'To do'!F2", values: [['Done']] }, tab: 'To do', sheet: 'S', state: 'pending' },
      { id: 'a2', at: 2, scope: 'office', server: 'Google Sheets', name: 'append_values', input: { spreadsheetId: 'S', range: "'Edits'!A1", values: [['kept by v3']] }, tab: 'Edits', sheet: 'S', state: 'uncertain' },
      { id: 'a3', at: 3, scope: 'desk', server: 'Google Sheets', name: 'append_values', input: { spreadsheetId: 'S', range: "'Edits'!A1", values: [['desk']] }, tab: 'Edits', sheet: 'S', state: 'pending' }]) };
    const V = tab(); V.start(S.raw, () => {}, () => true, () => true, 'office'); await V.signIn({ principal: 'chris:office', secret: KEY });
    ok(states(V) === 'unbased,uncertain' && JSON.parse(store['ranch.outbox.v3']).length === 1 && S.sends === 1, 'changes kept by v3 move to v4 on the first verified sign-in, in their state (an old unsent update waits for a look; the Desk’s stays for the Desk)'); }

  { store = {}; withLocks(true); const W = engineWorld(), D = tab(), off = W.b.getSheetByName('Offers');
    D.start(W.tool, () => {}, () => true, () => true, 'office'); await D.signIn({ principal: 'chris:office', secret: KEY, engine: W.send });
    const shown = off.getRange(2, 1, 1, 10).getDisplayValues()[0];   // what the Office loaded
    off.rows.splice(1, 0, ['11/29/2026', '77 Other Home Rd', 'Other buyers', 'Other agent', 'Other Realty', 400000, '', '', '', 'Received']);   // a row added above afterwards
    const r = await settled(D.call('Google Sheets', 'update_values', { spreadsheetId: 'P', range: 'Offers!J2', values: [['Accepted']], guard: { range: 'Offers!A2:J2', values: [shown] } }));
    ok(r.err && r.err.conflict && off.rows[1][9] === 'Received' && off.rows[2][9] === 'Received', 'a tap from a page loaded before a row was added above is refused by its guard: neither offer changes');
    const S = sheet(), C = tab(); C.start(S.raw, () => {}, () => true, () => true, 'desk'); await C.signIn({ principal: 'claude.ai' });
    S.tabs.Offers = [['h'], ['x', 'Other home', 'Received'], ['y', 'My home', 'Received']];
    const r2 = await settled(C.call('Google Sheets', 'update_values', { spreadsheetId: 'S', range: 'Offers!C2', values: [['Accepted']], guard: { range: 'Offers!A2:C2', values: [['y', 'My home', 'Received']] } }));
    ok(r2.err && r2.err.conflict && S.tabs.Offers[1][2] === 'Received' && S.sends === 0, 'the connector path checks the guard too (best effort, before its one send)'); }

  { store = {}; withLocks(true); const W = engineWorld(), D = tab(); D.start(W.tool, () => {}, () => true, () => true, 'office'); await D.signIn({ principal: 'chris:office', secret: KEY, engine: W.send });
    const r = await settled(D.call('Google Sheets', 'append_values', { spreadsheetId: 'P', range: 'No such tab!A1', values: [['x']] }));
    ok(r.err && r.err.refused && states(D) === 'refused', 'a refused change (nothing written) waits for a look');
    W.b.insertSheet('No such tab'); await D.call('Google Sheets', 'append_values', { spreadsheetId: 'P', range: 'No such tab!A1', values: [['y']] });
    ok(W.b.getSheetByName('No such tab').rows.length === 1, 'but it doesn’t hold up later changes to the same tab (only unknown outcomes do)'); }

  // ================= code review (Dec 3) =================
  { store = {}; withLocks(true); const W = engineWorld(), D = tab(); D.start(W.tool, () => {}, () => true, () => true, 'office');
    let release; const gate = new Promise(r => { release = r; }); let slowOnce = true; const send = async body => { if (slowOnce) { slowOnce = false; await gate; } return W.send(body); };
    await D.signIn({ principal: 'chris:office', secret: KEY, engine: send });
    const p1 = settled(D.save({ steps: [{ entity: 'listing', changes: { address: '1 Slow Network Rd' } }] })); await tick();
    let kept2 = false; const p2 = D.save({ steps: [{ entity: 'listing', changes: { address: '2 Made Meanwhile Rd' } }] }).then(r => r, e => ({ err: e })); await tick();
    kept2 = D.waiting().length === 2 && D.waiting().some(x => x.state === 'pending');
    ok(kept2, 'a change made while another is on the network is kept on the device at once (the lock isn’t held across the send)');
    release(); const [a, b] = [await p1, await p2];
    ok(a.ok && b && !b.err && !D.waiting().length && W.E.post({ type: 'save', key: KEY, action: 'read', entity: 'listing' }).records.filter(r => /Slow Network|Made Meanwhile/.test(r.fields.address)).length === 2, 'and both are saved, once each'); }

  { store = {}; withLocks(true); const W = engineWorld(), D = tab(); D.start(W.tool, () => {}, () => true, () => true, 'office'); await D.signIn({ principal: 'chris:office', secret: KEY, engine: W.send });
    W.net.down = true; await settled(D.save({ steps: [{ entity: 'listing', id: W.listing, base: 1, changes: { address: '4242 Practice Ln E' } }] })); W.net.down = false;
    const it = D.waiting()[0]; it.state = 'claimed'; it.owner = 'a-tab-that-closed'; it.until = Date.now() - 1; store['ranch.outbox.v4.' + it.id] = JSON.stringify(it);
    await D.flush(); ok(!D.waiting().length && W.rec().revision === 2, 'a claim left by a tab that closed is taken back on the next pass once its lease runs out (not only at sign-in)'); }

  { store = {}; withLocks(true); const W = engineWorld(), D = tab(); D.start(W.tool, () => {}, () => true, () => true, 'office'); await D.signIn({ principal: 'chris:office', secret: KEY, engine: W.send });
    W.net.down = true;
    for (const ch of [{ status: 'Coming soon' }, { city: 'Tehaleh' }, { price: 640000 }]) await settled(D.save({ steps: [{ entity: 'listing', id: W.listing, base: 1, changes: ch }] }));
    W.net.down = false; await D.flush();
    const r = W.rec(); ok(!D.waiting().length && r.revision === 4 && r.fields.status === 'Coming soon' && r.fields.city === 'Tehaleh' && r.fields.price === 640000, 'three changes to one record made offline land in order (each moved onto the one before by its receipt, a chain of rebases)'); }

  { store = {}; withLocks(true); const W = engineWorld(), A = tab(); A.start(W.tool, () => {}, () => true, () => true, 'office'); await A.signIn({ principal: 'chris:office', secret: 'first-password-1', engine: W.send });
    W.net.down = true; await settled(A.save({ steps: [{ entity: 'listing', id: W.listing, base: 1, changes: { status: 'Pending' } }] })); W.net.down = false; A.signOut();
    const B = tab(); B.start(W.tool, () => {}, () => true, () => true, 'office'); await B.signIn({ principal: 'chris:office', secret: 'another-password-2', engine: W.send }); await B.flush();
    ok(states(B) === 'unreadable' && W.net.sent === 0 && W.rec().revision === 1, 'a change sealed under another password isn’t retried forever: it waits under "needs a look" (with Discard)');
    const C = tab(); C.start(W.tool, () => {}, () => true, () => true, 'office'); await C.signIn({ principal: 'chris:office', secret: 'first-password-1', engine: W.send }); await C.flush();
    ok(!C.waiting().length && W.rec().fields.status === 'Pending' && W.rec().revision === 2, 'signed in again with the password it was kept under, it is sent, once');
    W.net.down = true; await settled(C.save({ steps: [{ entity: 'listing', id: W.listing, base: 2, changes: { status: 'Sold' } }] })); W.net.down = false; C.signOut();
    const E2 = tab(); E2.start(W.tool, () => {}, () => true, () => true, 'office'); await E2.signIn({ principal: 'chris:office', secret: 'another-password-2', engine: W.send }); await E2.flush();
    await E2.forget(E2.waiting()[0].id); ok(!E2.waiting().length && W.rec().fields.status === 'Pending', 'Discard removes it; nothing was sent'); }

  { store = {}; withLocks(true); const W = engineWorld(), D = tab(); D.start(W.tool, () => {}, () => true, () => true, 'office');
    let answer; const ping = new Promise(r => { answer = r; }); D.signIn(ping.then(p => ({ principal: p.principal, secret: KEY, engine: W.send })));
    const early = settled(D.save({ steps: [{ entity: 'listing', changes: { address: '3 Before The Ping Rd' } }] })); await tick();
    answer({ principal: 'chris:office' }); const r = await early;
    ok(r.ok && r.ok.receipt && r.ok.receipt.actor === 'office' && D.principal() === 'chris:office', 'a change made while the ping is on its way waits for the sign-in, then saves (the Desk at office.ranchpnw.com/desk)');
    const D2 = tab(); D2.start(W.tool, () => {}, () => true, () => true, 'office');
    D2.signIn(Promise.reject(new Error('ping failed')).then(null, () => ({ principal: 'owner:office', secret: KEY, engine: null })));
    const r2 = await settled(D2.call('Google Sheets', 'append_values', { spreadsheetId: 'P', range: "'To do'!A1", values: [['12/3/2026', 'Ping failed check', 'x', '', 'r5', 'Open', '', '']] }));
    const toDo = W.b.getSheetByName('To do').rows;
    ok(!r2.ok && D2.principal() === 'owner:office' && !toDo.some(x => x[1] === 'Ping failed check') && D2.waiting().length === 1 && states(D2) === 'refused', 'if the ping fails, the Desk still signs in; while the save path is on, the old connector write is refused by the engine (nothing written): a definite "not saved" kept for Chris, never "uncertain"');
    const r3 = await settled(D2.call('Google Sheets', 'append_values', { spreadsheetId: 'P', range: "'To do'!A1", values: [['12/3/2026', 'Second', 'x', '', 'r6', 'Open', '', '']] }));
    ok(!r3.ok && D2.waiting().length === 2 && states(D2) === 'refused,refused', 'and it doesn\u2019t hold up the next change (each gets its own answer)'); }

  { store = {}; withLocks(true); const W = engineWorld(), D = tab(); D.start(W.tool, () => {}, () => true, () => true, 'office'); await D.signIn({ principal: 'chris:office', secret: KEY, engine: W.send });
    W.E.call('saveJournal_', W.E.call('saveLog_'), 'op-held-durable-1', { agent: 'chris', actor: 'office', by: 'office key' }, 'save', 'needs a look', { records: [{ entity: 'listing', id: W.listing, revision: 2 }] }, '', []);   // a save that stopped, as the engine journals it
    const r = await settled(D.save({ steps: [{ entity: 'listing', id: W.listing, base: 1, changes: { status: 'Pending' } }] }));
    ok(r.err && r.err.queued && states(D) === 'pending', 'a save to a record a stopped save still holds is kept on the device (not refused for good)');
    const seen = W.E.post({ type: 'save', key: KEY, action: 'read', entity: 'listing', id: W.listing, inspect: true }).records[0];
    W.E.post({ type: 'save', key: KEY, action: 'resolve', op: 'op-held-durable-1', outcome: 'reconcile', records: [{ entity: 'listing', id: W.listing, revision: seen.revision, hash: seen.contentHash }] }); await D.flush();
    ok(!D.waiting().length && W.rec().fields.status === 'Pending', 'once it is closed, the kept change goes, once'); }

  // Codex (Dec 3, #3): a replay after another device committed a newer edit never shows (or overwrites) over it, and unsent changes stay
  { store = {}; withLocks(true); const W = engineWorld(), D = tab(); let online = true, replies = [];
    const send = async b => { const r = await W.send(b); replies.push(r); return r; };
    D.start(W.tool, () => {}, () => true, () => online, 'office'); await D.signIn({ principal: 'chris:office', secret: KEY, engine: send });
    const b0 = W.rec().revision; W.net.loseAnswer = true;
    const r1 = await settled(D.save({ steps: [{ entity: 'listing', id: W.listing, base: b0, changes: { status: 'Pending' } }] }));   // committed; the answer is lost
    online = false; await settled(D.save({ steps: [{ entity: 'listing', id: W.listing, base: b0, changes: { city: 'Buckley' } }] }));   // made before the answer came: not sent yet
    const other = W.E.post({ type: 'save', key: KEY, action: 'save', op: 'otherdevice' + Math.random().toString(36).slice(2, 10), steps: [{ entity: 'listing', id: W.listing, base: b0 + 1, changes: { price: 700000 } }] });   // another device, newer
    online = true; await D.flush();
    const rep = replies.find(r => r && r.repeat);
    ok(r1.err && r1.err.queued && other.ok && rep && rep.records[0].revision === b0 + 1 && rep.latest[0].revision === b0 + 2, 'setup: the resent operation is answered as committed then (revision ' + (b0 + 1) + ') with the latest revision (' + (b0 + 2) + ')');
    ok(W.rec().revision === b0 + 2 && W.rec().fields.price === 700000 && W.rec().fields.status === 'Pending' && W.rec().fields.city !== 'Buckley', 'the replay overwrote nothing: the newer edit from the other device stands');
    ok(D.waiting().length === 1 && states(D) === 'conflict', 'the change not yet sent is kept (waiting for Chris as a conflict with the newer version), never dropped or forced'); }

  // ---- Codex 7369158698 (P0): the cutover gate. The claude.ai copy writes straight to the Sheet, where the engine can't check it, so once
  // the save path is set up on the Sheet (a Saves journal exists) it only reads ----
  { store = {}; withLocks(true); const S = sheet(), D = tab(); D.start(S.raw, () => {}, () => true, () => true, 'office'); await D.signIn({ principal: 'claude.ai' });
    S.tabs['To do'] = [['When', 'Job']];
    ok((await settled(ap(D, 'To do', ['12/3/2026', 'before cutover']))).ok && S.tabs['To do'].length === 2, 'gate: no save path on this Sheet yet: the claude.ai copy writes as today');
    S.mode = { writeDown: true }; await settled(ap(D, 'To do', ['12/3/2026', 'kept from before'])); S.mode = {}; const kept = D.waiting().length;
    S.tabs.Saves = [['Op', 'When', 'Agent', 'Actor', 'Verified by', 'Kind', 'State']]; const n0 = S.sends;
    S.tabs.Leads = [['When']]; const r = await settled(ap(D, 'Leads', ['12/3/2026', 'after cutover']));
    ok(r.err && /only reads your Sheet/.test(r.err.message) && S.sends === n0 && S.tabs.Leads.length === 1, 'gate: once the Sheet has a Saves journal, a new change from the claude.ai copy is refused before anything is sent');
    ok(D.waiting().some(x => x.state === 'refused'), 'gate: the refused change stays on the device for Chris (nothing lost quietly)');
    ok(kept === 1, 'setup: a change kept from before the cutover'); const old = D.waiting().find(x => x.state === 'uncertain'); await D.again(old.id); await D.flush(true);
    ok(S.sends === n0 && S.tabs['To do'].length === 2 && D.waiting().find(x => x.id === old.id).state === 'refused', 'gate: a change kept from before the cutover is refused too when it is sent again (never sent)');
    S.tabs.Deals = [['A', 'B'], ['x', 'before cutover']]; const g = await settled(up(D, "'Deals'!B2", [['edited']])); ok(g.err && S.tabs.Deals[1][1] === 'before cutover' && S.sends === n0, 'gate: updates too');
    const E2 = tab(); E2.start(async (sv, n, i) => { if (n === 'get_values' && /Saves/.test(i.range)) throw new Error('quota exceeded'); return S.raw(sv, n, i); }, () => {}, () => true, () => true, 'office');
    await E2.signIn({ principal: 'claude.ai' }); const n1 = S.sends, r3 = await settled(E2.call('Google Sheets', 'append_values', { spreadsheetId: 'S', range: 'To do!A1', values: [['x', 'unknown gate']] }));
    ok(r3.err && S.sends === n1, 'gate: when it can\u2019t tell whether the save path is set up, nothing is written (kept, tried later)');
    S.tabs['Save requests'] = [['When', 'Op', 'From', 'Request', 'Result']]; const n2 = S.sends;
    const mb = await settled(D.call('Google Sheets', 'append_values', { spreadsheetId: 'S', range: "'Save requests'!A1", values: [['12/3/2026', 'opmailbox1', 'desk', '{"steps":[]}', '']] }));
    ok(mb.ok && S.sends === n2 + 1 && S.tabs['Save requests'].length === 2, 'gate: a request to the mailbox ("Save requests") still goes, after the cutover too (the engine checks it before anything is saved)');
    const E3 = tab(); E3.start(async (sv, n, i) => { if (n === 'get_values' && /Saves/.test(i.range)) throw new Error('Range not found'); return S.raw(sv, n, i); }, () => {}, () => true, () => true, 'office');
    await E3.signIn({ principal: 'claude.ai' }); const n3 = S.sends; ok((await settled(E3.call('Google Sheets', 'append_values', { spreadsheetId: 'S', range: 'To do!A1', values: [['x', 'no tab, older wording']] }))).ok && S.sends === n3 + 1, 'gate: "Range not found" (an older engine\u2019s words) also means no Saves tab yet: written as today');
    const O = tab(); O.start(S.raw, () => {}, () => true, () => true, 'office'); await O.signIn({ principal: 'owner:office' });
    ok((await settled(O.call('Google Sheets', 'append_values', { spreadsheetId: 'S', range: 'To do!A1', values: [['x', 'office old route']] }))).ok, 'gate: the office copy\u2019s old route (through the engine, which has its own gate) is not affected'); }

  // ---- round 4 (Codex 6164007764): sheetHeld, the connector's own check for a save half done (shared by the Office and the Desk) ----
  { const direct = (b, fail) => async (server, name, input) => {   // the Sheets connector: reads straight from the Sheet, as text
      const m = /^(?:'((?:[^']|'')+)'|([^!]+))!([A-Z]+)(\d+)(?::([A-Z]+)(\d*))?$/.exec(input.range), tabN = (m[1] || m[2]).replace(/''/g, "'"), sh = b.getSheetByName(tabN);
      if (fail && fail(tabN)) throw new Error('The service is currently unavailable.'); if (!sh) throw new Error('Unable to parse range: ' + input.range);
      const col = c => c.split('').reduce((x, ch) => x * 26 + ch.charCodeAt(0) - 64, 0), c1 = col(m[3]) - 1, c2 = m[5] ? col(m[5]) - 1 : c1, r1 = Number(m[4]) - 1, r2 = m[6] ? Number(m[6]) - 1 : Infinity;
      return { range: input.range, values: sh.rows.slice(r1, r2 + 1).map(r => r.slice(c1, c2 + 1).map(v => v instanceof Date ? v.toISOString() : String(v == null ? '' : v))) }; };
    const D = tab(), W = engineWorld(), P = { agent: 'chris', actor: 'office', by: 'office key' };
    const row = (o, kind, state, receipt) => W.E.call('saveJournal_', W.E.call('saveLog_'), o, P, kind, state, receipt, '', []);
    const none = await D.sheetHeld(direct(new Book('Q', { Listings: [['Address']] })), 'Q');
    ok(!none.all && !Object.keys(none.ids).length && none.rows === 0, 'sheetHeld: no journal yet (the save path never ran): nothing is held');
    const h0 = await D.sheetHeld(direct(W.b), 'P');
    ok(!h0.all && !Object.keys(h0.ids).length && h0.rows >= 2, 'sheetHeld: only committed saves: nothing is held');
    row('opheldaaaa1', 'save', 'needs a look', { records: [{ entity: 'listing', id: W.listing, revision: 2 }], ranges: ["'Hub done'!A5:D5"] });
    const h1 = await D.sheetHeld(direct(W.b), 'P', h0.rows);
    ok(h1.ids[W.listing] && h1.recordTabs.Listings && h1.tabs['Hub done'] && !h1.tabs.Listings && !h1.all, 'sheetHeld: an open save holds its records (ids, and their tabs in recordTabs) and the whole tab of each cell range');
    ok(h1.since.Listings && h1.since['Hub done'], 'sheetHeld: since: the tabs a row added after the last check touched');
    W.E.post({ type: 'save', key: KEY, action: 'save', op: 'opsince00001', steps: [{ append: 'To do', values: [['x']] }] });
    const h2 = await D.sheetHeld(direct(W.b), 'P', h1.rows); ok(h2.since['To do'] && !h2.since.Listings && h2.rows === h1.rows + 1, 'sheetHeld: a committed save that landed in between is in since (whatever its state)');
    row('opheldbbbb2', 'save', 'intent', { records: [{ entity: 'mystery', id: 'X-1' }] }); ok((await D.sheetHeld(direct(W.b), 'P')).all, 'sheetHeld: an open save naming a record type it doesn’t know holds everything');
    const W2 = engineWorld(); W2.E.call('saveJournal_', W2.E.call('saveLog_'), 'opheldcccc3', P, 'save', 'intent', { records: [] }, '', []);
    ok((await D.sheetHeld(direct(W2.b), 'P')).all, 'sheetHeld: an open save that names nothing holds everything');
    const W3 = engineWorld(); W3.E.call('saveJournal_', W3.E.call('saveLog_'), 'opheldddddd4', P, 'save', 'intent', { records: [{ entity: 'listing', id: W3.listing }] }, '', []);
    const lg = W3.b.getSheetByName('Saves'); lg.rows[lg.rows.length - 1][7] = '{broken'; ok((await D.sheetHeld(direct(W3.b), 'P')).all, 'sheetHeld: an open save whose receipt can’t be read holds everything');
    const W4 = engineWorld(); W4.E.call('saveJournal_', W4.E.call('saveLog_'), 'migrate.x1', P, 'migrate', 'intent', { records: [] }, '', []);
    ok(/migration/.test((await D.sheetHeld(direct(W4.b), 'P')).all), 'sheetHeld: an open migration holds everything');
    ok(await D.sheetHeld(direct(W.b, t => t === 'Saves'), 'P').then(() => false, () => true), 'sheetHeld: a journal that can’t be read throws (the caller shows nothing new)');
    const W5 = engineWorld(); W5.b.getSheetByName('Saves').rows[0][6] = 'Status'; ok(await D.sheetHeld(direct(W5.b), 'P').then(() => false, () => true), 'sheetHeld: a journal whose columns moved throws');
    ok(await D.sheetHeld(async () => ({ isError: true, content: [{ text: 'quota' }] }), 'P').then(() => false, () => true), 'sheetHeld: an error answer (not thrown) also throws');
    ok(await D.sheetHeld(async () => { throw new Error('Requested entity was not found.'); }, 'P').then(() => false, () => true), 'sheetHeld: only "no such tab" means no journal; any other "not found" throws');
    const W7 = engineWorld(), b7 = new Book('Q', { Listings: [['Address']] }), e7 = await D.sheetHeld(direct(b7), 'Q');   // then the first save lands
    const s7 = await D.sheetHeld(direct({ getSheetByName: n => n === 'Saves' ? W7.b.getSheetByName('Saves') : b7.getSheetByName(n) }), 'Q', e7.rows);
    ok(e7.rows === 0 && s7.since.Listings, 'sheetHeld: since 0 (no journal yet) is a count: the first save, landing mid-read, is in since');
    // sheetSnapshot (Codex 7369158698, P1): one coherent multi-tab view, or the whole earlier one
    const S1 = engineWorld(), rd = direct(S1.b), saveBoth = (st, todo) => S1.E.post({ type: 'save', key: KEY, action: 'save', op: 'opsnap' + Math.random().toString(36).slice(2, 10),
      steps: [{ entity: 'listing', id: S1.listing, base: S1.rec().revision, changes: { status: st } }, { append: 'To do', values: [[todo]] }] });
    let reads = 0, during = [];
    const readAll = async () => { reads++; const l = (await rd('Google Sheets', 'get_values', { range: 'Listings!A1:D' })).values; const hook = during.shift(); if (hook) hook();   // a save lands between the two tabs
      const td = (await rd('Google Sheets', 'get_values', { range: "'To do'!A1:A" })).values; return { values: { status: (l.filter(r => r[0] === '4242 Practice Ln E').pop() || [])[3], todo: td.map(r => r[0]) } }; };
    const coherent = v => (v.status === 'Active' && !v.todo.some(x => /^gen/.test(x))) || (/^gen\d$/.test(v.status) && v.todo.includes(v.status) && !v.todo.some(x => /^gen\d$/.test(x) && x > v.status));
    let sn = await D.sheetSnapshot(rd, 'P', readAll); ok(sn.ok && reads === 1 && sn.values.status === 'Active', 'sheetSnapshot: nothing landing: one read, taken as it is');
    reads = 0; during = [() => saveBoth('gen1', 'gen1')]; sn = await D.sheetSnapshot(rd, 'P', readAll);
    ok(sn.ok && reads === 2 && sn.values.status === 'gen1' && sn.values.todo.includes('gen1') && coherent(sn.values), 'sheetSnapshot: a save landing between two tabs (Listings old, To do new): thrown away and read again from the top, so both tabs show it');
    reads = 0; during = [() => saveBoth('gen2', 'gen2'), () => saveBoth('gen3', 'gen3')]; sn = await D.sheetSnapshot(rd, 'P', readAll);
    ok(sn.ok && reads === 3 && sn.values.status === 'gen3' && sn.values.todo.includes('gen3') && coherent(sn.values), 'sheetSnapshot: two successive saves across both tabs: only a read no save overlapped is taken (both from the second)');
    reads = 0; during = [() => saveBoth('gen4', 'gen4'), () => saveBoth('gen5', 'gen5'), () => saveBoth('gen6', 'gen6')]; sn = await D.sheetSnapshot(rd, 'P', readAll);
    ok(!sn.ok && /landing/.test(sn.held) && reads === 3, 'sheetSnapshot: saves still landing after three tries: no view (the caller keeps the whole earlier one)');
    const hrow = S1.E.call('saveJournal_', S1.E.call('saveLog_'), 'opsnapheld1', P, 'save', 'needs a look', { records: [{ entity: 'listing', id: S1.listing, revision: 9 }] }, '', []);
    let waits = 0; reads = 0; sn = await D.sheetSnapshot(rd, 'P', readAll, 3, async () => { waits++; }); ok(!sn.ok && /stopped part way/.test(sn.held) && reads === 0 && waits === 2, 'sheetSnapshot: a save that stays open: no tab is read or shown (never some old and some new), after waiting twice for it');
    const hash = () => { const v = S1.E.post({ type: 'save', key: KEY, action: 'read', entity: 'listing', id: S1.listing, inspect: true }).records[0]; return { entity: 'listing', id: S1.listing, revision: v.revision, hash: v.contentHash }; };
    ok(S1.E.post({ type: 'save', key: KEY, action: 'resolve', op: 'opsnapheld1', outcome: 'reconcile', records: [hash()] }).ok && hrow > 0, 'setup: the stopped save is reconciled');
    reads = 0; during = [() => { S1.E.call('saveJournal_', S1.E.call('saveLog_'), 'opsnapheld2', P, 'save', 'needs a look', { records: [{ entity: 'listing', id: S1.listing, revision: 9 }] }, '', []);
      S1.E.post({ type: 'save', key: KEY, action: 'resolve', op: 'opsnapheld2', outcome: 'reconcile', records: [hash()] }); }];
    sn = await D.sheetSnapshot(rd, 'P', readAll); ok(sn.ok && reads === 2 && coherent(sn.values), 'sheetSnapshot: a hold that opens and clears during the read: that read is thrown away; the next one is taken');
    ok((await D.sheetSnapshot(rd, 'P', async () => ({ values: {}, held: 'the engine says Listings is held' }))).held === 'the engine says Listings is held', 'sheetSnapshot: a tab the engine refuses as held: no view');
    ok(!(await D.sheetSnapshot(direct(S1.b, t => t === 'Saves'), 'P', readAll)).ok, 'sheetSnapshot: a journal that can\u2019t be read: no view (fail closed)');
    { const S2 = engineWorld(), r2 = direct(S2.b); S2.E.call('saveJournal_', S2.E.call('saveLog_'), 'opsnapflight', P, 'save', 'intent', { records: [{ entity: 'listing', id: S2.listing, revision: 2 }] }, '', []);
      let n2 = 0; const ra2 = async () => { n2++; return { values: { ok: 1 } }; };
      const f = await D.sheetSnapshot(r2, 'P', ra2, 3, async () => { S2.b.getSheetByName('Saves').rows.find(x => x[0] === 'opsnapflight')[6] = 'committed'; });   // the save in flight lands while it waits
      ok(f.ok && n2 === 1, 'sheetSnapshot: a save in flight at the first check: it waits and tries again, and takes the view once the save has landed (not held for a normal save)'); }
    { const S3 = engineWorld(), r3 = direct(S3.b); S3.E.props.SAVE_OUTSIDE = 'hold';   // round 6: a business field changed by hand, outside any journal row
      const L3 = S3.b.getSheetByName('Listings'), i3 = L3.rows.map(r => r[0]).lastIndexOf('4242 Practice Ln E'); L3.rows[i3][2] = 1;
      const ra3 = async () => ({ values: { price: L3.rows[i3][2] } });
      const before = await D.sheetSnapshot(r3, 'P', ra3, 3, async () => {}); const n = S3.E.call('saveSweep_'), after = await D.sheetSnapshot(r3, 'P', ra3, 3, async () => {});
      ok(before.ok && !Object.keys(before.outside).length && n === 1 && after.ok && Object.keys(after.outside).length === 1 && /outside-/.test(Object.values(after.outside)[0]), 'sheetSnapshot: a business field changed by hand has no journal row, so a view can\u2019t tell until the engine\u2019s sweep (hold mode) journals it; from then on the view flags that record as changed by hand (not current), without freezing the rest (the gap is the sweep interval)'); }
    const W6 = engineWorld(), g6 = await D.sheetHeld(direct(W6.b), 'P'); W6.b.getSheetByName('Saves').rows.pop();
    ok((await D.sheetHeld(direct(W6.b), 'P', g6.rows)).since['*'], 'sheetHeld: a journal that got shorter since: unknown (\'*\'), so the caller reads again'); }

  console.log((failN ? 'FAIL' : 'PASS') + ': durable saves v4 (' + pass + ' checks' + (failN ? ', ' + failN + ' failed' : '') + ': one server gate, baselines fixed when Chris makes the change, verified principal, sealed and locked storage)');
  process.exit(failN ? 1 : 0);
})().catch(e => { console.error('FAIL: crashed', e); process.exit(1); });
