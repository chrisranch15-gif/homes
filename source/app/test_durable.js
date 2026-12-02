// Tests for src/durable.js (Dec 2, 2026): a Sheet write counts only when confirmed; a write that really landed is never
// written twice; a write that can't be confirmed is kept and retried, never dropped. Run: node source/app/test_durable.js
const store = {}; global.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
global.setInterval = () => 0;
const real = global.setTimeout; global.setTimeout = (f) => real(f, 0);
const D = require('./src/durable.js');
let sheet = [], mode = 'ok', calls = [];
const raw = async (server, name, input) => {
  calls.push(name);
  if (name === 'get_values') { if (mode === 'readfail') throw new Error('x'); return { values: sheet }; }
  if (name === 'append_values') {
    if (mode === 'down') throw new Error('network');
    if (mode === 'lands-then-errors') { sheet.push(...input.values.map(r => r.map(String))); throw new Error('timeout after write'); }
    if (mode === 'silent') return {};
    sheet.push(...input.values.map(r => r.map(String))); return { updates: { updatedRows: input.values.length } };
  }
  if (name === 'search_threads') return { threads: [] };
};
const fail = m => { console.error('FAIL:', m); process.exit(1); };
(async () => {
  D.start(raw, () => {}, () => true);
  const w = (row) => D.call('Google Sheets', 'append_values', { spreadsheetId: 'S', range: "'TC feedback'!A1", values: [row] });

  mode = 'ok'; sheet = []; await w(['2026-12-02 9:00', 'Home', 'k1', 'Sent', 'body one']);
  if (sheet.length !== 1 || D.count()) fail('a confirmed write saves once and queues nothing');

  mode = 'lands-then-errors'; sheet = []; calls = []; await w(['2026-12-02 9:01', 'Home', 'k2', 'Sent', 'body two']);
  if (sheet.length !== 1) fail('a write that landed but errored must not be written twice (got ' + sheet.length + ')');
  if (D.count()) fail('a verified write must not be queued');

  mode = 'down'; sheet = []; let threw = false;
  try { await w(['2026-12-02 9:02', 'Home', 'k3', 'Skipped', 'body three']); } catch (e) { threw = !!e.queued; }
  if (!threw) fail('a write that can not be confirmed must reject with queued');
  if (D.count() !== 1) fail('the unsaved write must be kept (count ' + D.count() + ')');
  if (!JSON.parse(store['ranch.outbox'])[0].input.values[0].includes('body three')) fail('the kept write holds the real row');

  mode = 'ok'; const left = await D.flush();
  if (left !== 0 || sheet.length !== 1 || sheet[0][4] !== 'body three') fail('the kept write saves on retry, exactly once');

  mode = 'silent'; sheet = []; threw = false;
  try { await w(['2026-12-02 9:03', 'Home', 'k4', 'Sent', 'body four']); } catch (e) { threw = !!e.queued; }
  if (!threw || D.count() !== 1) fail('an unconfirmed answer is not treated as saved');
  mode = 'ok'; await D.flush();

  calls = []; await D.call('Gmail', 'search_threads', { query: 'x' });
  if (calls.join() !== 'search_threads') fail('non-Sheet calls pass straight through');

  D.start(raw, () => {}, () => false); mode = 'down'; threw = false;
  try { await w(['2026-12-02 9:04', 'Home', 'k5', 'Sent', 'five']); } catch (e) { threw = !e.queued; }
  if (!threw || D.count() !== 0) fail('when not connected, the caller sees the error and nothing is queued');

  console.log('PASS: durable saves (confirmed once, no double writes, kept and retried, honest when offline)');
})();
