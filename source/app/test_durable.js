// Tests for src/durable.js v3 (Dec 2, 2026; scenarios from ChatGPT's reviews of homes#2, rounds 1 and 2). Run: node source/app/test_durable.js
const fail = m => { console.error('FAIL:', m); process.exit(1); };
global.setInterval = () => 0; const realTimeout = global.setTimeout; global.setTimeout = f => realTimeout(f, 0);
let store = {}, storageBroken = false, breakAfter = Infinity;
global.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { if (storageBroken || breakAfter-- <= 0) throw new Error('QuotaExceededError'); store[k] = String(v); } };
const fresh = () => { delete require.cache[require.resolve('./src/durable.js')]; return require('./src/durable.js'); };

// A tiny Sheet: tabs of rows. The Sheet shows dates and numbers its own way, like the real one.
function sheet() {
  const tabs = {}, show = v => { const s = String(v == null ? '' : v); let m = s.match(/^'?(\d{4})-(\d{2})-(\d{2}) (\d{1,2}):(\d{2})$/); if (m) return (+m[2]) + '/' + (+m[3]) + '/' + m[1] + ' ' + (+m[4]) + ':' + m[5] + ':00'; if (/^'/.test(s)) return s.slice(1); if (/^\$?\d[\d,]*(\.\d+)?$/.test(s)) return String(Number(s.replace(/[$,]/g, ''))); return s; };
  const T = n => (tabs[n] = tabs[n] || []);
  const name = r => String(r).split('!')[0].replace(/^'|'$/g, '').replace(/''/g, "'");
  const S = { tabs, mode: {}, calls: [], sends: 0, later: [],
    raw: async (server, tool, input) => {
      S.calls.push(tool);
      const m = S.mode;
      if (tool === 'get_values') { if (m.readDown) throw new Error('read outage'); if (m.readError) return { error: { code: 503, message: 'backend' } };
        const t = T(name(input.range)), a = String(input.range).split('!')[1];
        if (a === 'A:A') { let n = t.length; while (n && !String(t[n - 1][0] || '')) n--; return { range: input.range, values: t.slice(0, n).map(r => [show(r[0])]) }; }
        const mm = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(a); const c0 = mm[1].charCodeAt(0) - 65, r0 = +mm[2] - 1, c1 = mm[3].charCodeAt(0) - 65, r1 = +mm[4] - 1;
        return { range: input.range, values: t.slice(r0, r1 + 1).map(r => r.slice(c0, c1 + 1).map(show)) }; }
      if (tool === 'append_values') { S.sends++; if (m.writeDown) throw new Error('network');
        const land = () => T(name(input.range)).push(...input.values.map(r => r.slice()));
        if (m.delay) { S.later.push(land); throw new Error('timeout; the write is still in flight'); }
        land(); if (m.lose) throw new Error('timeout after the write landed'); if (m.oddAnswer) return { something: 'else' };
        return { spreadsheetId: 'S', updates: { updatedRows: input.values.length, updatedColumns: input.values[0].length, updatedCells: input.values.length * input.values[0].length } }; }
      if (tool === 'update_values') { S.sends++; if (m.writeDown) throw new Error('network');
        const t = T(name(input.range)), a = String(input.range).split('!')[1], mm = /^([A-Z]+)(\d+)/.exec(a), c0 = mm[1].charCodeAt(0) - 65, r0 = +mm[2] - 1;
        const land = () => input.values.forEach((row, i) => { t[r0 + i] = t[r0 + i] || []; row.forEach((v, j) => { t[r0 + i][c0 + j] = v; }); });
        if (m.delay) { S.later.push(land); throw new Error('timeout; the write is still in flight'); }
        land(); if (m.lose) throw new Error('timeout after the write landed');
        return { spreadsheetId: 'S', updatedRange: input.range, updatedRows: input.values.length, updatedColumns: input.values[0].length, updatedCells: 1 }; }
      return {};
    } };
  return S;
}
const ap = (D, tab, row) => D.call('Google Sheets', 'append_values', { spreadsheetId: 'S', range: "'" + tab + "'!A1", values: [row] });
const up = (D, range, rows) => D.call('Google Sheets', 'update_values', { spreadsheetId: 'S', range, values: rows });
const settled = async p => { try { return { ok: await p }; } catch (e) { return { err: e }; } };
const states = D => D.waiting().map(x => x.state).join(',');
let n = 0; const ok = (c, m) => { if (!c) fail(m); n++; };

(async () => {
  let S = sheet(), D = fresh(); store = {}; D.start(S.raw, () => {}, () => true, () => true);
  // 1. A confirmed write saves exactly once.
  await ap(D, 'TC feedback', ['2026-12-02 9:00', 'Home', 'k1', 'Sent', 'one']);
  ok(S.tabs['TC feedback'].length === 1 && !D.waiting().length, 'confirmed write saves once, nothing kept');
  // 2. Landed but the answer was lost: a strict read-back (tab grew by exactly our row; dates compared by value) proves it. Sent once.
  S.mode = { lose: true }; S.sends = 0; await ap(D, 'TC feedback', ['2026-12-02 9:05', 'Home', 'k2', 'Edited', 'two']); S.mode = {};
  ok(S.tabs['TC feedback'].length === 2 && !D.waiting().length && S.sends === 1, 'a lost answer is proven by strict read-back, never sent twice');
  // 3. An answer we don't recognize is not a receipt (no searching JSON for any positive count).
  S.mode = { oddAnswer: true }; await ap(D, 'Edits', ['odd', 'answer']); S.mode = {};
  ok(!D.waiting().length && S.tabs['Edits'].length === 1, 'an unrecognized answer falls back to strict read-back');
  // 4. An older identical row before this write does not count as this write; a write never sent retries automatically.
  S.tabs['Hub done'] = [['2026-12-01 8:00', 'fb:1', 'Handled', 'x']];
  S.mode = { readDown: true }; let r = await settled(ap(D, 'Hub done', ['2026-12-01 8:00', 'fb:1', 'Handled', 'x'])); S.mode = {};
  ok(r.err && r.err.queued && !r.err.uncertain && S.tabs['Hub done'].length === 1 && states(D) === 'pending', 'read failed before sending: kept, never sent');
  await D.flush(); ok(S.tabs['Hub done'].length === 2 && !D.waiting().length, 'never-sent write saves on retry, exactly once');
  // 5. Two identical, separate appends both land.
  await ap(D, 'Edits', ['same', 'row']); await ap(D, 'Edits', ['same', 'row']);
  ok(S.tabs['Edits'].filter(x => x[0] === 'same').length === 2, 'two identical, separate appends both land');
  // 6. Send failed with no receipt (network): uncertain, NEVER re-sent automatically, even across flushes and reloads.
  S.mode = { writeDown: true }; S.sends = 0; r = await settled(ap(D, 'To do', ['2026-12-02 10:00', 'tc', 'Home', 'Deadline check', 'ref1', ''])); S.mode = {};
  ok(r.err && r.err.uncertain && r.err.queued && states(D) === 'uncertain', 'an attempted send without receipt is uncertain');
  await D.flush(); D = fresh(); D.start(S.raw, () => {}, () => true, () => true); await D.flush();
  ok(S.sends === 1 && states(D) === 'uncertain', 'uncertain writes are never re-sent on their own');
  // 7. Delayed commit: the write lands AFTER our read-back. Nothing is re-sent, so no duplicate.
  S.tabs['Log'] = []; S.mode = { delay: true }; S.sends = 0; r = await settled(ap(D, 'Log', ['late', 'one'])); S.mode = {};
  S.later.splice(0).forEach(f => f()); await D.flush();
  ok(S.tabs['Log'].length === 1 && S.sends === 1, 'a delayed commit is never duplicated by a retry');
  // 8. Chris's explicit choice: "It's in the Sheet" clears it; "Send it again" sends once more.
  const u = D.waiting().filter(x => x.tab === 'Log')[0]; D.forget(u.id);
  ok(!D.waiting().some(x => x.tab === 'Log'), '"It’s in the Sheet" clears it');
  const td = D.waiting().filter(x => x.tab === 'To do')[0]; ok(D.again(td.id), 'send again accepted'); await D.flush(); await new Promise(r => realTimeout(r, 5));
  ok(S.tabs['To do'].length === 1 && !D.waiting().length, '"Send it again" sends it once more and saves');
  // 9. A page that closed mid-send comes back uncertain, not re-sent.
  store['ranch.outbox.v3'] = JSON.stringify([{ id: 'x1', at: 1, scope: '', server: 'Google Sheets', name: 'append_values', input: { spreadsheetId: 'S', range: "'Edits'!A1", values: [['mid', 'send']] }, tab: 'Edits', sheet: 'S', base: 3, before: null, state: 'sending' }]);
  S.sends = 0; D = fresh(); D.start(S.raw, () => {}, () => true, () => true); await D.flush();
  ok(states(D) === 'uncertain' && S.sends === 0, 'closed mid-send: uncertain on reopen, never re-sent blindly'); D.forget('x1');
  // 10. An error-shaped read is not an empty success.
  S.mode = { readError: true }; S.sends = 0; r = await settled(ap(D, 'Edits', ['after', 'error'])); S.mode = {};
  ok(r.err && r.err.queued && S.sends === 0 && states(D) === 'pending', 'an error answer to a read is a failed read, so nothing is sent');
  await D.flush(); ok(!D.waiting().length, 'and it saves once reads work');
  // 11. Storage fails after the first keep: "sending" can't be recorded, so nothing is sent.
  breakAfter = 1; S.sends = 0; r = await settled(ap(D, 'Edits', ['storage', 'breaks'])); breakAfter = Infinity;
  ok(r.err && S.sends === 0, 'if the device can’t record the send first, it does not send');
  ok(r.err.queued === false, 'and it reports the current storage result, not the first one');
  D = fresh(); store = {}; D.start(S.raw, () => {}, () => true, () => true);
  // 12. Updates: numbers-only change and clearing a cell are verified by value.
  S.tabs['Listings'] = [['Address', 'Price', 'Status', 'Note', 'Id'], ['19 Test St', '775000', 'Active', 'old note', '001']];
  S.mode = { lose: true }; await up(D, "'Listings'!B2", [['$765,000']]); S.mode = {};
  ok(S.tabs['Listings'][1][1] === '$765,000' && !D.waiting().length, 'a price-only update is verified by value');
  S.mode = { lose: true }; await up(D, "'Listings'!D2", [['']]); S.mode = {};
  ok(S.tabs['Listings'][1][3] === '' && !D.waiting().length, 'clearing a cell is verified');
  // 13. A newer edit lands first: conflict, never overwritten.
  S.mode = { readDown: true }; r = await settled(up(D, "'Listings'!C2", [['Pending']])); S.mode = {};
  ok(r.err && r.err.queued && states(D) === 'pending', 'an update that could not read its before is kept, unsent');
  S.mode = { delay: true }; await D.flush(); S.mode = {};
  S.tabs['Listings'][1][2] = 'Sold'; S.later.splice(0);   // our delayed write never lands; someone else's edit does
  await D.flush();
  ok(S.tabs['Listings'][1][2] === 'Sold' && states(D) === 'uncertain', 'unconfirmed update: uncertain, not re-sent over the newer edit');
  D.forget(D.waiting()[0].id);
  S.mode = { writeDown: true }; r = await settled(up(D, "'Listings'!C2", [['Pending']])); S.mode = {};
  S.tabs['Listings'][1][2] = 'Withdrawn'; D.again(D.waiting()[0].id); await D.flush(); await new Promise(r => realTimeout(r, 5));
  ok(S.tabs['Listings'][1][2] === 'Pending', 'Chris can choose to send it again');
  // 14. Strict comparison: identifiers with leading zeros, seconds, formulas.
  ok(D._norm('001') !== D._norm('1') && D._norm("'001") !== D._norm('1'), '001 is not 1');
  ok(D._norm('12/2/2026 9:05:00') === D._norm('2026-12-02 9:05') && D._norm('12/2/2026 9:05:30') !== D._norm('2026-12-02 9:05'), 'dates keep their seconds');
  ok(D._norm('65 0000') !== D._norm('650000') && D._norm('1,2,3') !== D._norm('123'), 'malformed numbers stay text');
  S.mode = { lose: true }; r = await settled(ap(D, 'Edits', ['=NOW()', 'f'])); S.mode = {};
  ok(r.err && r.err.uncertain, 'a formula row without a receipt is uncertain (its result can’t be predicted)'); D.forget(D.waiting()[0].id);
  // 15. flush and call at the same time: the new write is sent once, never twice.
  S.sends = 0; S.mode = { readDown: true }; await settled(ap(D, 'Queue', ['first'])); S.mode = {};
  const p1 = D.flush(), p2 = settled(ap(D, 'Queue', ['second'])); await p1; await p2; await D.flush();
  ok(S.tabs['Queue'].length === 2 && S.sends === 2 && !D.waiting().length, 'flush and call together: each write sent once');
  ok(S.tabs['Queue'][0][0] === 'first', 'an earlier write to a tab is never overtaken by a later one');
  // 16. A later write to a tab waits behind an unsettled earlier one; other tabs keep moving.
  S.mode = { writeDown: true }; await settled(ap(D, 'Blocked', ['one'])); S.mode = {};
  r = await settled(ap(D, 'Blocked', ['two'])); await ap(D, 'Free', ['ok']);
  ok(r.err && r.err.queued && !(S.tabs['Blocked'] || []).length && S.tabs['Free'].length === 1, 'later writes to a tab wait behind an uncertain one; other tabs save');
  // 17. Scope: another copy (the Office vs the Desk) never works or shows this copy's list.
  const E = fresh(); E.start(S.raw, () => {}, () => true, () => true, 'office');
  ok(E.waiting().length === 0 && D.waiting().length === 2, 'each copy only sees its own kept writes');
  store = {};
  // 18. Not connected yet: kept untried, then saved once connected.
  let conn = false; D = fresh(); D.start(S.raw, () => {}, () => true, () => conn);
  r = await settled(ap(D, 'Edits', ['offline', 'edit'])); ok(r.err && r.err.queued && D.count() === 1, 'offline edits are kept');
  conn = true; await D.flush(); ok(S.tabs['Edits'].some(x => x[0] === 'offline') && !D.waiting().length, 'kept offline edits save once connected');
  // 19. Storage full from the start: says plainly no copy was kept, and nothing is sent.
  storageBroken = true; S.sends = 0; r = await settled(ap(D, 'Edits', ['x'])); storageBroken = false;
  ok(r.err && r.err.queued === false && /couldn.t keep a copy/.test(r.err.message) && S.sends === 0, 'when the device can not keep a copy, it says so and sends nothing');
  // 20. Someone who isn't Chris (a seller viewing the Desk): straight through, nothing kept.
  D = fresh(); store = {}; D.start(S.raw, () => {}, () => false, () => true);
  S.mode = { writeDown: true }; r = await settled(ap(D, 'Portals', ['x'])); S.mode = {};
  ok(r.err && !r.err.queued && !D.waiting().length, 'viewers who are not Chris never get a kept queue');
  // 21. Reads pass through untouched.
  S.calls = []; await D.call('Gmail', 'search_threads', { q: 1 }); ok(S.calls.join() === 'search_threads', 'non-Sheet calls pass through');
  console.log('PASS: durable saves v3 (' + n + ' checks: sent at most once automatically, uncertain goes to Chris, strict receipts and reads, ordered, scoped)');
})();
