// Tests for src/durable.js v2 (Dec 2, 2026; scenarios from ChatGPT's review of homes#2). Run: node source/app/test_durable.js
const fail = m => { console.error('FAIL:', m); process.exit(1); };
global.setInterval = () => 0; const realTimeout = global.setTimeout; global.setTimeout = f => realTimeout(f, 0);
let store = {}, storageBroken = false;
global.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { if (storageBroken) throw new Error('QuotaExceededError'); store[k] = String(v); } };
const fresh = () => { delete require.cache[require.resolve('./src/durable.js')]; return require('./src/durable.js'); };

// A tiny Sheet: tabs of rows. The Sheet shows dates and numbers its own way, like the real one.
function sheet() {
  const tabs = {}, show = v => { const s = String(v == null ? '' : v); let m = s.match(/^'?(\d{4})-(\d{2})-(\d{2}) (\d{1,2}):(\d{2})$/); if (m) return (+m[2]) + '/' + (+m[3]) + '/' + m[1] + ' ' + (+m[4]) + ':' + m[5] + ':00'; if (/^\$?\d[\d,]*(\.\d+)?$/.test(s)) return String(Number(s.replace(/[$,]/g, ''))); return s.replace(/^'/, ''); };
  const T = n => (tabs[n] = tabs[n] || []);
  const name = r => String(r).split('!')[0].replace(/^'|'$/g, '').replace(/''/g, "'");
  const S = { tabs, mode: {}, calls: [],
    raw: async (server, tool, input) => {
      S.calls.push(tool);
      const m = S.mode;
      if (tool === 'get_values') { if (m.readDown) throw new Error('read outage'); const t = T(name(input.range)), a = String(input.range).split('!')[1];
        if (a === 'A:A') return { values: t.map(r => [r[0] || '']) };
        const mm = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(a); const c0 = mm[1].charCodeAt(0) - 65, r0 = +mm[2] - 1, c1 = mm[3].length > 1 ? 51 : mm[3].charCodeAt(0) - 65, r1 = +mm[4] - 1;
        return { values: t.slice(r0, r1 + 1).map(r => r.slice(c0, c1 + 1).map(show)) }; }
      if (tool === 'append_values') { if (m.writeDown) throw new Error('network'); T(name(input.range)).push(...input.values.map(r => r.slice()));
        if (m.lose) throw new Error('timeout after the write landed'); return { updates: { updatedRows: input.values.length } }; }
      if (tool === 'update_values') { if (m.writeDown) throw new Error('network'); const t = T(name(input.range)), a = String(input.range).split('!')[1], mm = /^([A-Z]+)(\d+)/.exec(a), c0 = mm[1].charCodeAt(0) - 65, r0 = +mm[2] - 1;
        input.values.forEach((row, i) => { t[r0 + i] = t[r0 + i] || []; row.forEach((v, j) => { t[r0 + i][c0 + j] = v; }); });
        if (m.lose) throw new Error('timeout after the write landed'); return { updatedCells: 1 }; }
      return {};
    } };
  return S;
}
const ap = (D, tab, row) => D.call('Google Sheets', 'append_values', { spreadsheetId: 'S', range: "'" + tab + "'!A1", values: [row] });
const up = (D, range, rows) => D.call('Google Sheets', 'update_values', { spreadsheetId: 'S', range, values: rows });
const settled = async p => { try { return { ok: await p }; } catch (e) { return { err: e }; } };

(async () => {
  let S = sheet(), D = fresh(); store = {}; D.start(S.raw, () => {}, () => true, () => true);
  // 1. A confirmed write saves exactly once.
  await ap(D, 'TC feedback', ['2026-12-02 9:00', 'Home', 'k1', 'Sent', 'one']);
  if (S.tabs['TC feedback'].length !== 1 || D.count()) fail('confirmed write saves once, nothing kept');
  // 2. The Sheet shows the date differently: still recognized (typed comparison), so a lost answer doesn't double it.
  S.mode = { lose: true }; await ap(D, 'TC feedback', ['2026-12-02 9:05', 'Home', 'k2', 'Edited', 'two']); S.mode = {};
  if (S.tabs['TC feedback'].length !== 2 || D.count()) fail('a write that landed but lost its answer is found (dates compared by value) and not written twice');
  // 3. An older identical row before this write must not count as this write.
  S.tabs['Hub done'] = [['2026-12-01 8:00', 'fb:1', 'Handled', 'x']];
  S.mode = { writeDown: true }; let r = await settled(ap(D, 'Hub done', ['2026-12-01 8:00', 'fb:1', 'Handled', 'x'])); S.mode = {};
  if (!r.err || !r.err.queued || S.tabs['Hub done'].length !== 1) fail('an identical older row is not mistaken for this write; it stays kept');
  await D.flush(); if (S.tabs['Hub done'].length !== 2 || D.count()) fail('kept write saves on retry, exactly once');
  // 4. Repeated identical appends are both written.
  await ap(D, 'Edits', ['same', 'row']); await ap(D, 'Edits', ['same', 'row']);
  if (S.tabs['Edits'].length !== 2) fail('two identical, separate appends both land');
  // 5. Read outage after an unclear write = unknown: never written again until a read can tell.
  S.mode = { lose: true, readDownAfter: true }; const before = S.tabs['To do'] ? S.tabs['To do'].length : 0;
  const realRaw = S.raw; let reads = 0; S.raw2 = async (a, b, c) => { if (b === 'get_values' && reads++ > 0) throw new Error('read outage'); return realRaw(a, b, c); };
  D = fresh(); D.start(S.raw2, () => {}, () => true, () => true);
  r = await settled(ap(D, 'To do', ['2026-12-02 10:00', 'tc', 'Home', 'Deadline check', 'ref1', '']));
  S.mode = {};
  if (!r.err || (S.tabs['To do'].length - before) !== 1) fail('after a lost answer and a read outage, the write is not repeated');
  // 6. Crash and reload: the kept write survives, and the new page checks before writing again.
  D = fresh(); D.start(S.raw, () => {}, () => true, () => true);
  await D.flush();
  if ((S.tabs['To do'].length - before) !== 1 || D.count()) fail('after reload the kept write is found in the Sheet, not written again');
  // 7. Updates: numbers-only change and clearing a cell are verified by value.
  S.tabs['Listings'] = [['Address', 'Price', 'Status', 'Note'], ['19 Test St', '775000', 'Active', 'old note']];
  S.mode = { lose: true }; await up(D, "'Listings'!B2", [['$765,000']]); S.mode = {};
  if (S.tabs['Listings'][1][1] !== '$765,000' || D.count()) fail('a price-only update is verified by value');
  S.mode = { lose: true }; await up(D, "'Listings'!D2", [['']]); S.mode = {};
  if (S.tabs['Listings'][1][3] !== '' || D.count()) fail('clearing a cell is verified');
  // 8. A newer edit lands before an old retry: conflict, never overwritten.
  S.mode = { writeDown: true }; r = await settled(up(D, "'Listings'!C2", [['Pending']])); S.mode = {};
  if (!r.err || !r.err.queued) fail('an update that can not be sent is kept');
  S.tabs['Listings'][1][2] = 'Sold';                     // someone else changed it since
  await D.flush();
  if (S.tabs['Listings'][1][2] !== 'Sold') fail('the newer edit is never overwritten by an old retry');
  if (!D.waiting().some(x => x.state === 'conflict')) fail('the old change is kept as needing a look');
  D.forget(D.waiting()[0].id);
  // 9. Storage full: the error says plainly that no copy was kept.
  storageBroken = true; S.mode = { writeDown: true }; r = await settled(ap(D, 'Edits', ['x'])); S.mode = {}; storageBroken = false;
  if (!r.err || r.err.queued || !/couldn.t keep a copy/.test(r.err.message)) fail('when the device can not keep a copy, it says so');
  // 10. Not connected yet: kept untried, then saved once connected.
  let conn = false; D = fresh(); store = {}; D.start(S.raw, () => {}, () => true, () => conn);
  r = await settled(ap(D, 'Edits', ['offline', 'edit'])); if (!r.err || !r.err.queued || D.count() !== 1) fail('offline edits are kept');
  conn = true; await D.flush(); if (!S.tabs['Edits'].some(x => x[0] === 'offline') || D.count()) fail('kept offline edits save once connected');
  // 11. Someone who isn't Chris (a seller viewing the Desk): straight through, nothing kept.
  D = fresh(); store = {}; D.start(S.raw, () => {}, () => false, () => true);
  S.mode = { writeDown: true }; r = await settled(ap(D, 'Portals', ['x'])); S.mode = {};
  if (!r.err || r.err.queued || D.count()) fail('viewers who are not Chris never get a kept queue');
  // 12. Reads pass through untouched.
  S.calls = []; await D.call('Gmail', 'search_threads', { q: 1 }); if (S.calls.join() !== 'search_threads') fail('non-Sheet calls pass through');
  console.log('PASS: durable saves v2 (typed matching, no double writes, unknown is not absent, conflicts kept, storage failure honest, offline kept)');
})();
