// Tests for src/deskstate.js: the Desk's state reaches every device through the Sheet, and a newer save is never overwritten.
const DS = require('./src/deskstate.js');
const fail = m => { console.error('FAIL:', m); process.exit(1); };
function fakeSheet() { let grid = []; return {
  grid: () => grid,
  call: async (s, t, i) => { if (t === 'get_values') return { values: grid.map(r => r.slice()) }; if (t === 'update_values') { grid = i.values.map(r => r.map(String)); while (grid.length && !grid[grid.length - 1].some(x => x)) grid.pop(); return { updatedCells: 1 }; } throw new Error(t); } }; }
const mem = () => { const m = {}; return { setItem: (k, v) => { m[k] = v; }, getItem: k => m[k] || null, keys: () => Object.keys(m) }; };
(async () => {
  const sh = fakeSheet(), a = DS.create({ call: sh.call, sheet: 'S', key: 'L-1', store: mem() }), b = DS.create({ call: sh.call, sheet: 'S', key: 'L-1', store: mem() });
  if ((await a.load()).json !== null) fail('empty Sheet loads nothing');
  if (!(await a.save('{"v":3,"n":1}', 100)).ok) fail('first save works');
  const got = await b.load(); if (got.json !== '{"v":3,"n":1}' || got.rev !== 100) fail('the other device loads it');
  const big = '{"v":3,"x":"' + 'y'.repeat(120000) + '"}';
  if (!(await b.save(big, 200)).ok) fail('a large state saves in pieces');
  if ((await DS.create({ call: sh.call, sheet: 'S', key: 'L-1' }).load()).json !== big) fail('pieces join back exactly');
  const store = mem(), stale = DS.create({ call: sh.call, sheet: 'S', key: 'L-1', store });
  // stale device: loaded at rev 100 view? simulate it knowing rev 100 by loading before b saved again
  const s2 = DS.create({ call: sh.call, sheet: 'S', key: 'L-1', store }); await s2.load();   // knows 200
  await b.save('{"v":3,"n":3}', 300);                                                     // b saves newer
  const r = await s2.save('{"v":3,"n":"mine"}', 250);
  if (!r.conflict || r.remote.json !== '{"v":3,"n":3}') fail('a stale device gets the newer state instead of overwriting it');
  if (!store.keys().some(k => /^lc\.state\.backup\./.test(k))) fail("the stale device's own state is kept as a backup");
  if ((await b.load()).json !== '{"v":3,"n":3}') fail('the newer save is untouched');
  if (!(await s2.save('{"v":3,"n":4}', 400)).ok) fail('after loading the newer state, the device saves normally');
  if (sh.grid().filter(x => x[0] === 'L-1').length !== 1) fail('old pieces are cleared when the state shrinks');
  // A device that already holds the newest state by another route (the claude.ai copies sync each other) is not a conflict.
  const c = DS.create({ call: sh.call, sheet: 'S', key: 'L-1', store: mem() });   // knows nothing from the Sheet
  if (!(await c.save('{"v":3,"n":5}', 500, 400)).ok) fail('holding revision 400 already means saving 500 is not a conflict');
  // A formula-looking piece is stored safely.
  const f = DS.create({ call: sh.call, sheet: 'S', key: 'L-1', store: mem() }); await f.load();
  if (!(await f.save('=1+1', 600)).ok || (await f.load()).json !== '=1+1') fail('text starting with = round-trips as text');
  console.log('PASS: Desk state syncs through the Sheet in pieces, verified, and never overwrites a newer save');
})();
