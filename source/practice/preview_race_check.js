// Behavioural check: "Photos are in Drive" under the things that go wrong in real life (Codex review, Dec 3, 2026). The real engine
// (Code.gs) on a practice Sheet, a pretend Drive, and the job's worker (preview_worker.js) with the real builder, publisher and
// private-pages check. Nothing reaches Google, Drive, GitHub or claude.ai, and nothing is written into this repository.
//   Identity    two units of one building (same short key) and two homes with the same house number: disjoint photos, facts,
//               Sellers rows and links; a folder linked to another listing is refused; an address two rows share is refused
//   Fencing     Retry or relink while a worker builds, Retry after approval, two workers at once, a moved row, a lost
//               acknowledgement, a push that fails: an older worker never links or publishes, and the gallery that was live stays live
//   Pinning     a photo replaced under the same name, a changed file with the same count and newest time, a held photo renamed
//               (pinned by its bytes: still held; not pinned: the build stops)
//   Privacy     the review copy and its photos must be denied signed out before anything is Ready
//   node source/practice/preview_race_check.js [--keep]
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { spawn, spawnSync } = require('child_process');
const REPO = path.resolve(__dirname, '../..'), KEEP = process.argv.includes('--keep');
const PK = require('../app/src/preview.js'), FX = require('./fixture'), { makeWorker } = require('./preview_worker.js');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-race-')), ROOT = path.join(TMP, 'site'), KEY = 'practice-office-key-456', WKEY = 'practice-preview-worker-key-456', PORT = 8900 + Math.floor(Math.random() * 90);
const BASE = 'http://localhost:' + PORT, ENGINE = BASE + '/engine', DRIVE = path.join(TMP, 'drive.json'), IMAGES = path.join(TMP, 'images'), STATE = path.join(TMP, 'sheet.json');
let fails = 0; const ok = (cond, what, more) => { console.log((cond ? 'ok    ' : 'FAIL  ') + what + (more && !cond ? ' :: ' + more : '')); if (!cond) fails++; return cond; };
const repoStatus = () => spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: REPO, encoding: 'utf8' }).stdout, REPO_BEFORE = repoStatus();

// ---------- three homes: two units of one building and a third home with the same house number ----------
const U4 = '1200 Main St Unit 4', U5 = '1200 Main St Unit 5', MP = '1200 Maple St';
const HOMES = { [U4]: { page: '1200u4', folder: 'FIXu4drive00folder', color: '#7a4b2b' }, [U5]: { page: '1200u5', folder: 'FIXu5drive00folder', color: '#2b5a7a' }, [MP]: { page: '1200mp', folder: 'FIXmpdrive00folder', color: '#3d6b3a' } };
const T0 = Date.UTC(2026, 11, 2, 20, 0);
const files = {}; Object.entries(HOMES).forEach(([a, h]) => { files[h.folder] = Array.from({ length: 6 }, (_, i) => ({ id: h.page + 'f' + i + 'xxxxxxxx', name: `${a} ${String(i + 1).padStart(2, '0')}.jpg`, mime: 'image/jpeg', modified: T0 + i * 1000 })); });
files.FIXu4second0folder = files[HOMES[U4].folder].map(f => Object.assign({}, f, { id: f.id.replace('f', 'g') }));   // a second delivery for unit 4, for the relink
const writeDrive = () => fs.writeFileSync(DRIVE, JSON.stringify({ folders: Object.fromEntries(Object.entries(files).map(([id, fs_]) => [id, { name: id, files: fs_ }])) }));
fs.mkdirSync(IMAGES);
const imgs = Object.values(files).flat().map(f => [f.id, f.name, Object.values(HOMES).find(h => f.id.startsWith(h.page)).color]);
fs.writeFileSync(path.join(TMP, 'imgs.json'), JSON.stringify(imgs));
const py = spawnSync('python3', ['-c', `
import json, sys
from PIL import Image, ImageDraw
for fid, label, color in json.load(open(sys.argv[1])):
    im = Image.new('RGB', (480, 320), color); ImageDraw.Draw(im).text((20, 150), label + ' ' + fid, fill='#ffffff'); im.save(sys.argv[2] + '/' + fid + '.jpg', quality=70)
`, path.join(TMP, 'imgs.json'), IMAGES], { encoding: 'utf8' });
if (py.status !== 0) { console.log('FAIL  could not make the practice photos: ' + py.stderr); process.exit(1); }
const sizeOf = id => fs.statSync(path.join(IMAGES, id + '.jpg')).size;
Object.values(files).flat().forEach(f => { f.size = sizeOf(f.id); });
writeDrive();
const slugOf = n => n.replace(/\.[a-z]+$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');

// the practice site: each home's facts file, by its own page key. Unit 4 holds back its 2nd photo; Maple holds back its 3rd.
fs.mkdirSync(path.join(ROOT, 'source/listings'), { recursive: true }); fs.mkdirSync(path.join(ROOT, 'artifacts'));
const facts = (a, h, held) => ({ key: h.page, address: a, city: 'Tacoma', state: 'WA', credit: 'Practice Studio (fictional)', source: 'Practice listing for preview_race_check.js; every fact here is invented', preview: { held } });
fs.writeFileSync(path.join(ROOT, 'source/listings/1200u4.json'), JSON.stringify(facts(U4, HOMES[U4], [{ photo: slugOf(files[HOMES[U4].folder][1].name), why: 'practice: held back' }]), null, 1) + '\n');
fs.writeFileSync(path.join(ROOT, 'source/listings/1200u5.json'), JSON.stringify(facts(U5, HOMES[U5], []), null, 1) + '\n');
fs.writeFileSync(path.join(ROOT, 'source/listings/1200mp.json'), JSON.stringify(facts(MP, HOMES[MP], [{ photo: slugOf(files[HOMES[MP].folder][2].name), why: 'practice: held back' }]), null, 1) + '\n');
fs.cpSync(path.join(REPO, 'brand'), path.join(ROOT, 'brand'), { recursive: true });
const git = (...a) => spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' });
git('init', '-q'); git('add', 'source', 'brand'); git('-c', 'user.name=Practice', '-c', 'user.email=practice@example.invalid', 'commit', '-q', '-m', 'practice site');

// the practice Sheet: the rehearsal data plus the three homes. Unit 4's sellers already have a row (no code, no listing id yet)
const data = FX.data();
data.Listings[0].push('Photos folder'); data.Listings.slice(1).forEach(r => r.push(''));   // Maple's folder was linked before listings had ids
Object.entries(HOMES).forEach(([a, h]) => data.Listings.push([a, 'Tacoma', '', 'Preparing', '', 'https://homes.ranchpnw.com/' + h.page, '', '', '', '', a === MP ? h.folder : '']));
data.Sellers.push(['', 'Rae and Kit Practice', U4 + ', Tacoma, WA 98402', '1200u4', '', 'Preparing', '', '', 'rae@example.invalid, kit@example.invalid', '']);
// a Preview jobs tab from before listing ids: the old 23 columns, and a Maple row keyed by the short home key, Ready, with a To do row
const OLDH = PK.HEADERS.slice(0, PK.HEADERS.indexOf('Listing ID')), OLDKEY = 'preview|1200 maple st|' + HOMES[MP].folder;
data['Preview jobs'] = [OLDH, OLDH.map(h => ({ Key: OLDKEY, Home: MP, Folder: HOMES[MP].folder, State: 'Ready', Review: 'https://claude.ai/artifact/old', Gallery: 'https://homes.ranchpnw.com/preview/1200mp-0123456789.html', Included: '["x"]' })[h] || '')];
data['To do'] = [['When', 'Job', 'Address', 'Why', 'Ref', 'Status', 'Done at', 'Note'], ['2026-12-01 10:00', 'preview', MP, 'Photos are in Drive', OLDKEY, '', '', '']];
fs.writeFileSync(STATE, JSON.stringify(data));
const tab = n => PK.table((JSON.parse(fs.readFileSync(STATE, 'utf8'))[n] || []).map(r => r.map(v => v == null ? '' : String(v))));
const idOf = a => (PK.listing(JSON.parse(fs.readFileSync(STATE, 'utf8')).Listings.map(r => r.map(v => v == null ? '' : String(v))), a) || {})['Listing ID'];
const jobOf = a => tab('Preview jobs').filter(j => j['Listing ID'] === idOf(a) && !/^replaced$/i.test(j.State)).pop() || {};
const listingOf = a => PK.table(JSON.parse(fs.readFileSync(STATE, 'utf8')).Listings.map(r => r.map(v => v == null ? '' : String(v)))).find(r => r['Listing ID'] === idOf(a)) || {};

const server = spawn('node', [path.join(__dirname, 'server.js'), '--root', ROOT, '--state', STATE, '--drive', DRIVE, '--office-key', KEY, '--worker-key', WKEY, '--port', String(PORT)], { stdio: ['ignore', 'pipe', 'pipe'] });
let serverLog = ''; server.stdout.on('data', d => serverLog += d); server.stderr.on('data', d => serverLog += d);
const call = k => async body => (await (await fetch(ENGINE, { method: 'POST', body: JSON.stringify(Object.assign({ type: 'office', key: k }, body)) })).json());
const eng = call(KEY), wop = call(WKEY);   // Chris's office key; the gallery job's own key
const later = min => fetch(BASE + '/__practice/ripple?preview=1&clock=' + min);   // the engine's clock moves on (a lease runs out)
const W = (name, hooks) => makeWorker({ engine: ENGINE, key: WKEY, drive: DRIVE, images: IMAGES, root: ROOT, origin: BASE, name, hooks: hooks || {} });
const run = (phase, hooks, name) => W(name || 'worker', hooks).run(phase);
const tap = a => eng({ op: 'photosIn', address: a, id: idOf(a) });
const approve = a => eng({ op: 'galleryApprove', address: a, id: idOf(a), gen: Number(jobOf(a).Generation), by: 'Chris' });
const head = () => git('rev-parse', 'HEAD').stdout.trim();
const pageOf = a => { const g = jobOf(a).Gallery || ''; const p = path.join(ROOT, 'preview', g.split('/').pop()); return g && fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''; };
const pushes = () => fs.existsSync(path.join(ROOT, 'artifacts/pushes.log')) ? fs.readFileSync(path.join(ROOT, 'artifacts/pushes.log'), 'utf8') : '';
const fault = (tab, n) => fetch(BASE + '/__practice/fault?tab=' + encodeURIComponent(tab) + '&n=' + n);   // the next n writes to that tab fail
const cell = async (tab, rowMatch, col, v) => { const all = JSON.parse(fs.readFileSync(STATE, 'utf8'))[tab], h = all[0], ri = all.findIndex((x, i) => i && rowMatch(x, h));
  return eng({ op: 'tool', server: 'Google Sheets', name: 'update_values', input: { range: "'" + tab + "'!" + PK.col(h.indexOf(col)) + (ri + 1), values: [[v]] } }); };
const todoOf = key => tab('To do').filter(t => t.Ref === key).pop() || {};
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const ids = j => { try { return JSON.parse(j.Included || '[]').map(x => x.id); } catch (e) { return []; } };

(async () => {
  for (let i = 0; i < 50 && !/practice:/.test(serverLog); i++) await new Promise(r => setTimeout(r, 100));
  if (!ok(/practice:/.test(serverLog), 'the practice engine starts', serverLog)) return finish();

  // ---------- 1. Identity ----------
  ok(PK.hk(U4) === PK.hk(U5) && PK.hk(U4).split(' ')[0] === PK.hk(MP).split(' ')[0], 'the test homes really collide on the old short key and the house number');
  await later(0);   // the engine's pass: the old job tab gets its new columns and the old row its listing's id
  { const oj = tab('Preview jobs')[0], hd = JSON.parse(fs.readFileSync(STATE, 'utf8'))['Preview jobs'][0];
    ok(JSON.stringify(hd.slice(0, PK.HEADERS.length)) === JSON.stringify(PK.HEADERS), 'an old Preview jobs tab gets the new column names (the screens read by name)', JSON.stringify(hd.slice(20)));
    ok(oj.Key === PK.keyOf(idOf(MP), HOMES[MP].folder) && oj['Listing ID'] === idOf(MP) && oj.State === 'Blocked' && /Tap Retry/.test(oj.Reason) && Number(oj.Generation) === 1,
      'an old job row is re-keyed to its listing\'s id; what it had reviewed (not pinned) needs a new review', JSON.stringify(oj));
    ok(tab('To do').filter(t => t.Ref === oj.Key).length === 1 && !tab('To do').some(t => t.Ref === OLDKEY), 'its To do row follows it to the new key'); }
  for (const a of [U4, U5, MP]) { const r = await eng({ op: 'photosFolder', address: a, id: idOf(a), folder: HOMES[a].folder, save: true }); ok(r.ok && r.saved, a + ': its folder is linked', JSON.stringify(r)); }
  const lids = [U4, U5, MP].map(idOf);
  ok(lids.every(x => /^L-[A-Z0-9]{10}$/.test(x)) && new Set(lids).size === 3, 'each home has its own stable Listing ID (two units and a same-number home)', JSON.stringify(lids));
  let r = await eng({ op: 'photosFolder', address: U5, id: idOf(U5), folder: HOMES[U4].folder, save: true });
  ok(!r.ok && /already linked to 1200 Main St Unit 4/.test(r.reason), 'unit 4\'s folder can\'t be linked to unit 5 as well', JSON.stringify(r));
  r = await eng({ op: 'photosIn', address: '1200 Main St Unit 6' }); ok(!r.ok && /not found/i.test(r.reason), 'a unit with no listing row is refused, never the nearest one', JSON.stringify(r));
  r = await eng({ op: 'photosIn', address: '1200 Main St' }); ok(!r.ok, 'the building\'s street address alone matches no unit', JSON.stringify(r));
  for (const a of [U4, U5, MP]) { r = await tap(a); ok(r.ok && r.state === 'Queued' && r.id === idOf(a), a + ': Photos are in Drive queues its own job', JSON.stringify(r)); }
  const s4 = tab('Sellers').filter(s => s['Listing ID'] === idOf(U4)), s5 = tab('Sellers').filter(s => s['Listing ID'] === idOf(U5));
  ok(s4.length === 1 && s4[0].Sellers === 'Rae and Kit Practice' && /^[A-Z]{1,2}-/.test(s4[0].Code) && !s5.length && /names and emails/.test(jobOf(U5)['Portal reason']),
    'unit 4\'s existing Sellers row is linked to unit 4 only; unit 5 does not get it (it waits for its own names)', JSON.stringify([s4, s5, jobOf(U5)['Portal reason']]));
  r = await eng({ op: 'portalSellers', address: U5, id: idOf(U5), names: 'Max Practice', emails: 'max@example.invalid' });
  const s5b = tab('Sellers').filter(s => s['Listing ID'] === idOf(U5));
  ok(r.ok && s5b.length === 1 && s5b[0].Sellers === 'Max Practice' && s5b[0].Code !== s4[0].Code && tab('Sellers').filter(s => s['Listing ID'] === idOf(U4)).length === 1, 'unit 5\'s sellers get their own row and code; unit 4\'s row is untouched', JSON.stringify(r));
  let done = await run('build');
  ok(done.length === 3 && done.every(x => x[1] === 'ready'), 'all three build and wait for review', JSON.stringify(done.map(x => x.slice(0, 2))));
  for (const a of [U4, U5, MP]) {
    const j = jobOf(a), mine = new Set(files[HOMES[a].folder].map(f => f.id)), rep = (done.find(x => x[0] === j.Key) || [])[3] || {};
    ok(ids(j).length && ids(j).every(id => mine.has(id)) && rep.key === HOMES[a].page && /\/preview\/1200(u4|u5|mp)-/.test(j.Gallery) && j.Gallery.includes('/preview/' + HOMES[a].page + '-'),
      a + ': only its own folder\'s photos, its own facts file and its own link', JSON.stringify([ids(j).slice(0, 2), rep.key, j.Gallery]));
  }
  ok(new Set([U4, U5, MP].map(a => jobOf(a).Gallery)).size === 3, 'three listings, three different gallery links');
  ok(!ids(jobOf(U4)).includes(files[HOMES[U4].folder][1].id) && JSON.parse(jobOf(U4).Held).length === 1 && JSON.parse(jobOf(U4).Held)[0].id === files[HOMES[U4].folder][1].id, 'unit 4: its held photo is pinned by Drive id and bytes, not in the gallery');

  // ---------- 4. Privacy gate (before anything is Ready) ----------
  const rv = jobOf(U5).Review;
  const rdir = path.join(ROOT, rv.split(BASE + '/')[1]), photo = fs.readdirSync(rdir, { recursive: true }).find(n => /\.webp$/.test(n));
  ok((await fetch(rv)).status === 403 && photo && (await fetch(rv + photo)).status === 403, 'signed out, the review copy and a direct photo are refused (403)', photo);
  ok((await fetch(rv, { headers: { cookie: 'practice_owner=' + encodeURIComponent(KEY) } })).status === 200, 'signed in as the owner, the review copy opens');
  ok(/^Passed · .* · gen \d+$/.test(jobOf(U5)['Private check']), 'the row records the privacy check that passed, for this generation', jobOf(U5)['Private check']);
  let seen = null; await tap(MP); done = await run('build', { gate: async (u, a) => { seen = { u, a }; return { page: 'denied', asset: 'open' }; } });
  ok(!!seen && Array.isArray(seen.a), 'the gate was called, with the review copy\'s files');
  if (seen) { const d = path.join(ROOT, seen.u.split(BASE + '/')[1]), html = fs.readFileSync(path.join(d, 'index.html'), 'utf8'), urls = new Set(seen.a.map(x => x.url));
    const refs = [...html.matchAll(/(?:src|href)="((?:photos|brand)\/[^"#?]+)"/g)].map(m => seen.u + m[1]), onDisk = fs.readdirSync(d, { recursive: true }).map(String).filter(n => n !== 'index.html' && fs.statSync(path.join(d, n)).isFile());
    ok(refs.length > 2 && refs.every(u => urls.has(u)) && seen.a.length === onDisk.length && seen.a.some(x => /\/brand\//.test(x.url)) && seen.a.every(x => /^[a-f0-9]{64}$/.test(x.sha256)),
      'the gate is given every file the review copy serves (every photo and the signature its page loads, each with its hash); no cap', JSON.stringify([seen.a.length, onDisk.length, refs.filter(u => !urls.has(u))])); }
  ok(done.length === 1 && done[0][1] === 'blocked' && /^Blocked$/i.test(jobOf(MP).State) && /Privacy check failed/.test(jobOf(MP).Reason), 'a review photo that opens signed out: Blocked, never Ready', JSON.stringify([done, jobOf(MP).State, jobOf(MP).Reason]));
  r = await approve(MP); ok(!r.ok, 'and it can\'t be approved', JSON.stringify(r));
  // a check that can't decide (a bot challenge, no answer): held, never read as "denied"; not Ready, nothing to approve, Retry checks again
  await tap(MP); done = await run('build', { gate: async () => ({ page: 'unknown', asset: 'denied', why: 'page: a bot challenge answered (cf-mitigated), not the host; photo: 403 without the content' }) });
  ok(done.length === 1 && done[0][1] === 'held' && /^Blocked$/i.test(jobOf(MP).State) && /couldn’t decide \(page: a bot challenge/.test(jobOf(MP).Reason) && !/Privacy check failed/.test(jobOf(MP).Reason) && /^Unknown · .* · gen \d+$/.test(jobOf(MP)['Private check']),
    'a privacy check that can\'t decide: held (Blocked with its reason), never Ready', JSON.stringify([done, jobOf(MP).State, jobOf(MP).Reason, jobOf(MP)['Private check']]));
  r = await approve(MP); ok(!r.ok, 'and it can\'t be approved either', JSON.stringify(r));

  // ---------- 2. Fencing ----------
  // Retry while a worker builds: the old worker is told "stale" before it writes anything outside, and nothing it built is linked
  await tap(U4); const g4 = Number(jobOf(U4).Generation); let reviewsBefore = fs.readFileSync(path.join(ROOT, 'artifacts/publishes.log'), 'utf8');
  let once = 0; done = await run('build', { built: async () => { if (!once++) await tap(U4); } });
  ok(done.length === 2 && done[0][1] === 'stale' && done[1][1] === 'ready' && jobOf(U4).State === 'Ready' && Number(jobOf(U4).Generation) === g4 + 1 && /\/g\d+\/$/.test(jobOf(U4).Review) && jobOf(U4).Review.endsWith('/g' + (g4 + 1) + '/') && fs.readFileSync(path.join(ROOT, 'artifacts/publishes.log'), 'utf8').slice(reviewsBefore.length).trim().split('\n').length === 1,
    'Retry while building: the old worker stops (stale) and writes no review copy; the new generation is built instead', JSON.stringify([done, jobOf(U4).State, jobOf(U4).Generation]));
  // Relink while a worker builds: the old job is Replaced, the old worker writes nothing
  await tap(U4); const k4 = jobOf(U4).Key;
  done = await run('build', { built: async () => { await eng({ op: 'photosFolder', address: U4, id: idOf(U4), folder: 'FIXu4second0folder', save: true }); } });
  const old4 = tab('Preview jobs').find(j => j.Key === k4);
  ok(done[0] && done[0][1] === 'stale' && old4.State === 'Replaced' && !old4.Review && !listingOf(U4).Gallery, 'relink while building: the old job is Replaced and its worker writes nothing', JSON.stringify([done, old4.State]));
  await eng({ op: 'photosFolder', address: U4, id: idOf(U4), folder: HOMES[U4].folder, save: true }); await tap(U4);
  // Two workers at once: the second gets nothing while the first holds the lease
  let second = null; done = await run('build', { built: async () => { second = await run('all', {}, 'worker-2'); } });
  ok(done.length === 1 && done[0][1] === 'ready' && Array.isArray(second) && second.length === 0, 'two workers at once: one job, one worker; the second gets nothing', JSON.stringify([done.map(x => x.slice(0, 2)), second]));
  // A moved row: Chris sorts the tab while a worker builds; the worker's writes still land on its own row (found by key, not position)
  await tap(U5); const k5 = jobOf(U5).Key;
  done = await run('build', { built: async () => {
    const raw = JSON.parse(fs.readFileSync(STATE, 'utf8'))['Preview jobs'], rows = raw.slice(1).reverse();
    await eng({ op: 'tool', server: 'Google Sheets', name: 'update_values', input: { range: "'Preview jobs'!A2", values: rows.map(x => x.map(v => v == null ? '' : v)) } }); } });
  ok(done[0] && done[0][1] === 'ready' && tab('Preview jobs').find(j => j.Key === k5).State === 'Ready' && tab('Preview jobs').filter(j => j.Key === k5).length === 1 && tab('Preview jobs').find(j => j.Key === jobOf(U4).Key).State === 'Ready',
    'a moved row: the worker finds its own row by key; the other rows are untouched', JSON.stringify(tab('Preview jobs').map(j => [j.Key.slice(-12), j.State])));
  // Retry after approval: the approval belonged to the old generation, so nothing is published for it
  r = await approve(U5); ok(r.ok, 'unit 5 approved', JSON.stringify(r));
  await tap(U5); done = await run('publish');
  ok(!done.length && !jobOf(U5).Approved && !jobOf(U5)['Approved gen'] && !fs.existsSync(path.join(ROOT, 'preview')), 'Retry after approval: the approval is cleared and nothing publishes', JSON.stringify([done, jobOf(U5).State]));
  r = await eng({ op: 'galleryApprove', address: U5, id: idOf(U5), gen: Number(jobOf(U5).Generation) - 1, by: 'Chris' });
  ok(!r.ok, 'approving a screen that showed the older generation is refused', JSON.stringify(r));
  done = await run('build'); r = await approve(U5);
  // Re-tapped while the publisher is about to push: its commit never leaves this computer
  const h0 = head();
  done = await run('publish', { beforePushing: async () => { await tap(U5); } });
  ok(done[0] && done[0][1] === 'stale' && head() === h0 && !fs.existsSync(path.join(ROOT, 'preview')) && !listingOf(U5).Gallery, 'tapped again during publishing: stale, the commit is undone, nothing is live', JSON.stringify([done, head() === h0]));
  done = await run('build'); r = await approve(U5); done = await run('publish');
  const live5 = pageOf(U5);
  ok(done[0] && done[0][1] === 'live' && live5 && listingOf(U5).Gallery === jobOf(U5).Gallery && jobOf(U5)['Published gen'] === jobOf(U5).Generation, 'unit 5 publishes once approved for its current generation', JSON.stringify(done.map(x => x.slice(0, 2))));
  // Live is written last: a confirmation that stops half way leaves the row Pushing, and confirming it again finishes it. A row already
  // Live whose listing link or To do row didn't land (the old order wrote Live first) is put right by the same confirmation: no rebuild, no push.
  { const k5 = jobOf(U5), h5 = head(), p5 = pushes();
    await cell('Listings', (x, h) => x[h.indexOf('Listing ID')] === idOf(U5), 'Gallery', ''); await cell('To do', (x, h) => x[h.indexOf('Ref')] === k5.Key, 'Status', '');
    ok(!listingOf(U5).Gallery && todoOf(k5.Key).Status === '' && jobOf(U5).State === 'Live', 'set up: unit 5 Live, but its listing link and To do row missing (a run stopped right after the Live write)');
    r = await wop({ op: 'previewLive', job: k5.Key, gen: Number(k5.Generation), commit: k5.Commit });
    ok(r.ok && r.already && r.repaired && listingOf(U5).Gallery === k5.Gallery && /^done$/i.test(todoOf(k5.Key).Status) && head() === h5 && pushes() === p5,
      'confirming it again restores its own listing\'s link and completes its To do row, with no new commit or push', JSON.stringify([r, listingOf(U5).Gallery, todoOf(k5.Key).Status]));
    r = await wop({ op: 'previewLive', job: k5.Key, gen: Number(k5.Generation), commit: k5.Commit }); ok(r.ok && r.already && !r.repaired, 'and again: nothing left to repair, nothing written');
    ok(listingOf(U4).Gallery !== k5.Gallery && listingOf(MP).Gallery !== k5.Gallery, 'the repair wrote only unit 5\'s own listing'); }
  // A Sellers row from before ids: the portal still finds its gallery, but only when exactly one row fits
  { const sv = JSON.parse(fs.readFileSync(STATE, 'utf8')).Sellers, h = sv[0], ri = sv.findIndex(x => x[h.indexOf('Listing ID')] === idOf(U5)), code = sv[ri][h.indexOf('Code')];
    const put = async (col, v) => eng({ op: 'tool', server: 'Google Sheets', name: 'update_values', input: { range: "'Sellers'!" + PK.col(h.indexOf(col)) + (ri + 1), values: [[v]] } });
    await put('Listing ID', ''); await put('Access', 'On');
    const api = async () => (await (await fetch(ENGINE + '?api=seller&code=' + encodeURIComponent(code))).json());
    let a1 = await api(); ok(a1.ok && a1.gallery === jobOf(U5).Gallery, 'a Sellers row with no listing id yet: its portal still shows its own gallery (one exact match)', JSON.stringify([a1.ok, a1.gallery, a1.reason]));
    await eng({ op: 'tool', server: 'Google Sheets', name: 'append_values', input: { range: 'Sellers!A1', values: [['', 'Someone Else', U5, '', '', '', '', '', 'x@example.invalid', '']] } });
    a1 = await api(); ok(a1.ok && !a1.gallery, 'two unlinked rows for that address: no gallery card rather than a guess', JSON.stringify([a1.ok, a1.gallery]));
    await put('Listing ID', idOf(U5)); await put('Access', 'Off'); }
  // A lost acknowledgement: the push went through, the engine never heard. The next run checks the site and confirms it; nothing is republished.
  r = await approve(U4); const h1 = head();
  done = await run('publish', { loseAck: true });
  const commit4 = jobOf(U4).Commit;
  ok(done[0] && done[0][1] === 'ack-lost' && jobOf(U4).State === 'Pushing' && commit4 && head() !== h1 && !listingOf(U4).Gallery, 'lost acknowledgement: the row stays Pushing with its commit', JSON.stringify([done, jobOf(U4).State]));
  done = await run('all'); ok(!done.length, 'while the lease runs, no one else touches it');
  r = await tap(U4); ok(!r.ok && /Publishing right now/.test(r.reason), 'a tap while it is being confirmed is refused', JSON.stringify(r));
  await later(21); const h2 = head(), page4 = pageOf(U4);
  done = await run('all');
  ok(done[0] && done[0][1] === 'live' && jobOf(U4).State === 'Live' && listingOf(U4).Gallery === jobOf(U4).Gallery && head() === h2 && pageOf(U4) === page4, 'after the lease: confirmed Live from the site, nothing rebuilt or re-pushed', JSON.stringify([done, jobOf(U4).State]));
  r = await wop({ op: 'previewLive', job: jobOf(U4).Key, gen: Number(jobOf(U4).Generation), commit: commit4 }); ok(r.ok && r.already, 'confirming it again changes nothing', JSON.stringify(r));
  r = await wop({ op: 'previewLive', job: jobOf(U4).Key, gen: Number(jobOf(U4).Generation) - 1, commit: commit4 }); ok(!r.ok && r.stale, 'an older generation can\'t claim it', JSON.stringify(r));
  // The listing write fails while confirming Live: once, then the worker's repeat finishes it; every time, then the row stays Pushing
  // and the next run (after the lease) confirms it from the site. Neither rebuilds or pushes again.
  { await cell('Listings', (x, h) => x[h.indexOf('Listing ID')] === idOf(U4), 'Gallery', ''); await tap(U4); await run('build'); await approve(U4);
    const p0 = pushes(); await fault('Listings', 1); done = await run('publish');
    ok(done[0] && done[0][1] === 'live' && jobOf(U4).State === 'Live' && listingOf(U4).Gallery === jobOf(U4).Gallery && pushes().split('\n').length === p0.split('\n').length + 1,
      'a listing write that fails once while confirming: the repeat confirms it, one push, the link written', JSON.stringify([done.map(x => x.slice(0, 2)), jobOf(U4).State]));
    await cell('Listings', (x, h) => x[h.indexOf('Listing ID')] === idOf(U4), 'Gallery', ''); await tap(U4); await run('build'); await approve(U4);
    await fault('Listings', 50); done = await run('publish'); const h4 = head(), p4 = pushes();
    ok(done[0] && done[0][1] === 'ack-lost' && jobOf(U4).State === 'Pushing' && !listingOf(U4).Gallery, 'the listing write fails every time: not marked Live, the row stays Pushing', JSON.stringify([done, jobOf(U4).State]));
    await fault('Listings', 0); await later(21); done = await run('all');
    ok(done[0] && done[0][1] === 'live' && jobOf(U4).State === 'Live' && listingOf(U4).Gallery === jobOf(U4).Gallery && head() === h4 && pushes() === p4, 'the next run confirms it from the site: Live, the link written, no new commit or push', JSON.stringify([done, jobOf(U4).State])); }
  // A push that fails: the gallery that was live stays exactly as it was
  const before4 = sha(pageOf(U4)), link4 = listingOf(U4).Gallery, h3 = head();
  await tap(U4); await run('build'); await approve(U4);
  done = await run('publish', { failPush: true });
  ok(done[0] && done[0][1] === 'blocked' && sha(pageOf(U4)) === before4 && head() === h3 && listingOf(U4).Gallery === link4 && /Push error/.test(jobOf(U4).Reason), 'a failed push: Blocked, and the live gallery, the commit and the link are unchanged', JSON.stringify([done, jobOf(U4).Reason]));

  // ---------- 2b. One guarded write per step (Codex, Dec 3, 2026): a failure right before or right after EACH write of Ready and
  // Pushing. No reader ever sees a Ready without its facts, retries keep the generation, the pins and the publication, and nothing is
  // pushed twice. "after" = the write lands, then the answer is lost.
  { const k4 = () => jobOf(U4).Key, f4ids = new Set(files[HOMES[U4].folder].map(f => f.id)), heldId = files[HOMES[U4].folder][1].id;
    const armed = async () => (await (await fetch(BASE + '/__practice/fault')).json());
    const arm = (tab, n, after) => fetch(BASE + '/__practice/fault?tab=' + encodeURIComponent(tab) + '&n=' + n + (after ? '&after=1' : ''));
    const left = async tab => { const f = (await armed())[tab]; return typeof f === 'object' && f ? f.n : Number(f || 0); };
    // Ready is whole or not Ready at all: this generation's review copy, the gallery link, every photo and held photo pinned, the privacy check for this generation, no lease
    const whole = j => j.State !== 'Ready' || (String(j.Review).endsWith('/g' + j.Generation + '/') && /\/preview\/1200u4-[a-f0-9]+\.html$/.test(j.Gallery) && ids(j).length === 5 && ids(j).every(x => f4ids.has(x)) && !ids(j).includes(heldId)
      && JSON.parse(j.Included).every(x => /^[a-f0-9]{64}$/.test(x.sha256)) && JSON.parse(j.Held).length === 1 && JSON.parse(j.Held)[0].id === heldId && /^[a-f0-9]{64}$/.test(JSON.parse(j.Held)[0].sha256)
      && new RegExp('^Passed · .* · gen ' + j.Generation + '$').test(j['Private check']) && !j.Lease && !!String(j.Manifest || '').trim());
    for (const [tab, after] of [['Preview jobs', false], ['Preview jobs', true], ['To do', false], ['To do', true]]) {
      const what = 'Ready, ' + tab + ' write ' + (after ? 'lands, then its answer is lost' : 'fails before it lands');
      await tap(U4); const g = Number(jobOf(U4).Generation), pubs = fs.readFileSync(path.join(ROOT, 'artifacts/publishes.log'), 'utf8');
      let seen = null; done = await run('build', { beforeReady: async () => { await arm(tab, 1, after); } , dropAnswer: async (x) => { if (x.op === 'previewReady' && !seen) seen = jobOf(U4); return false; } });
      const j = jobOf(U4);
      ok(done[0] && done[0][1] === 'ready' && j.State === 'Ready' && whole(j) && Number(j.Generation) === g && /^done$/i.test(todoOf(k4()).Status) && (await left(tab)) === 0
        && fs.readFileSync(path.join(ROOT, 'artifacts/publishes.log'), 'utf8').slice(pubs.length).trim().split('\n').length === 1,
        what + ': the repeat finishes it, same generation, its own pins, one review copy, the To do row closed', JSON.stringify([done.map(x => x.slice(0, 2)), j.State, j.Generation, g, todoOf(k4()).Status, await left(tab)]));
      ok(seen && whole(seen), what + ': the first answer\'s row was never a partial Ready', JSON.stringify(seen && [seen.State, seen['Private check']]));
    }
    // failing every time: the row write never lands -> still Building, never Ready; the next run (after the lease) builds it again, same generation
    await tap(U4); let g = Number(jobOf(U4).Generation);
    done = await run('build', { beforeReady: async () => { await arm('Preview jobs', 3, false); } });
    ok(done[0] && done[0][1] === 'retry-later' && jobOf(U4).State === 'Building' && whole(jobOf(U4)) && !/^done$/i.test(todoOf(k4()).Status) && (await left('Preview jobs')) === 0,
      'Ready\'s row write fails every time: the job stays Building (never a partial Ready), its To do row open', JSON.stringify([done, jobOf(U4).State, todoOf(k4()).Status]));
    await later(21); done = await run('build');
    ok(done[0] && done[0][1] === 'ready' && whole(jobOf(U4)) && Number(jobOf(U4).Generation) === g && /^done$/i.test(todoOf(k4()).Status), 'after the lease: built again, Ready for the same generation', JSON.stringify([done.map(x => x.slice(0, 2)), jobOf(U4).Generation, g]));
    // the To do write fails every time: the row is a whole Ready (written in one go); the engine's pass closes the To do row, nothing is rebuilt
    await tap(U4); g = Number(jobOf(U4).Generation); let pubs = fs.readFileSync(path.join(ROOT, 'artifacts/publishes.log'), 'utf8');
    done = await run('build', { beforeReady: async () => { await arm('To do', 3, false); } });
    ok(done[0] && done[0][1] === 'retry-later' && jobOf(U4).State === 'Ready' && whole(jobOf(U4)) && !/^done$/i.test(todoOf(k4()).Status), 'the To do write fails every time: the row is a whole Ready, the To do row still open', JSON.stringify([done, jobOf(U4).State, todoOf(k4()).Status]));
    await later(15); done = await run('build');
    ok(!done.length && /^done$/i.test(todoOf(k4()).Status) && whole(jobOf(U4)) && Number(jobOf(U4).Generation) === g && fs.readFileSync(path.join(ROOT, 'artifacts/publishes.log'), 'utf8').slice(pubs.length).trim().split('\n').length === 1,
      'the engine\'s pass closes it; nothing is built again', JSON.stringify([done, todoOf(k4()).Status]));
    // a build that never finishes: built at most 3 times for one generation, then Blocked with the reason (never "Building" for ever)
    await tap(U4); g = Number(jobOf(U4).Generation); const failReady = { beforeReady: async () => { await arm('Preview jobs', 3, false); } };
    const runs = []; runs.push(await run('build', failReady)); for (let n = 0; n < 3; n++) { await later(21); runs.push(await run('build', failReady)); }
    ok(runs.slice(0, 3).every(x => x[0] && x[0][1] === 'retry-later') && !runs[3].length && jobOf(U4).State === 'Blocked' && /stopped 3 times/.test(jobOf(U4).Reason) && /^done$/i.test(todoOf(k4()).Status) && /Blocked/.test(todoOf(k4()).Note) && Number(jobOf(U4).Generation) === g,
      'a build that never finishes: 3 tries, then Blocked with the reason', JSON.stringify([runs.map(x => x.map(y => y[1])), jobOf(U4).State, jobOf(U4).Reason, todoOf(k4())]));
    // Pushing: before or after its one write, once (the repeat lands it, one push) and every time (nothing is pushed; the next run publishes once)
    const pushCount = () => pushes().trim().split('\n').filter(Boolean).length;
    const ready = async () => { await tap(U4); await run('build'); r = await approve(U4); return Number(jobOf(U4).Generation); };
    for (const after of [false, true]) {
      g = await ready(); const p0 = pushCount();
      done = await run('publish', { beforePushing: async () => { await arm('Preview jobs', 1, after); } });
      const j = jobOf(U4);
      ok(done[0] && done[0][1] === 'live' && j.State === 'Live' && Number(j.Generation) === g && Number(j['Published gen']) === g && j.Commit === head() && pushCount() === p0 + 1 && pushes().includes(j.Commit) && listingOf(U4).Gallery === j.Gallery && (await left('Preview jobs')) === 0,
        'Pushing, its write ' + (after ? 'lands, then its answer is lost' : 'fails before it lands') + ' once: the repeat lands it, one push, the commit and generation kept', JSON.stringify([done.map(x => x.slice(0, 2)), j.State, pushCount() - p0]));
    }
    g = await ready(); let p0 = pushCount(), h0 = head();
    done = await run('publish', { beforePushing: async () => { await arm('Preview jobs', 3, false); } });
    ok(done[0] && done[0][1] === 'retry-later' && jobOf(U4).State === 'Publishing' && pushCount() === p0 && head() === h0,
      'Pushing\'s write fails every time: nothing pushed, the commit undone, the row still Publishing', JSON.stringify([done, jobOf(U4).State, pushCount() - p0]));
    await later(21); done = await run('publish');
    ok(done[0] && done[0][1] === 'live' && Number(jobOf(U4)['Published gen']) === g && pushCount() === p0 + 1 && jobOf(U4).Commit === head(), 'the next run publishes it once', JSON.stringify([done.map(x => x.slice(0, 2)), pushCount() - p0]));
    // Pushing lands, every answer lost: the worker never pushes; the commit on the row is checked against the site, isn't there, and is published once
    g = await ready(); p0 = pushCount(); h0 = head();
    done = await run('publish', { dropAnswer: async x => x.op === 'previewPushing' });
    const lost = jobOf(U4).Commit;
    ok(done[0] && done[0][1] === 'retry-later' && jobOf(U4).State === 'Pushing' && lost && pushCount() === p0 && head() === h0 && !pushes().includes(lost),
      'Pushing landed but every answer was lost: the worker doesn\'t push, the commit stays on this computer', JSON.stringify([done, jobOf(U4).State, pushCount() - p0]));
    await later(21);
    r = await wop({ op: 'previewPushing', job: jobOf(U4).Key, gen: g, lease: jobOf(U4).Lease, commit: lost });
    ok(!r.ok && r.stale, 'its lease ran out: a late repeat of Pushing is refused, so it can\'t push under the next worker', JSON.stringify(r));
    done = await run('all');
    ok(done.length === 2 && done[0][1] === 'republish' && done[1][1] === 'live' && pushCount() === p0 + 1 && pushes().split('\n').filter(l => l.split(' ')[0] === jobOf(U4).Commit).length === 1 && jobOf(U4).Commit === head() && Number(jobOf(U4)['Published gen']) === g && Number(jobOf(U4).Generation) === g,
      'after the lease: not on the site, so published again once, same generation', JSON.stringify([done.map(x => x.slice(0, 2)), pushCount() - p0]));
    // Published but not linked: its own outcome. The listing was relinked to another folder while the push's answer was lost.
    g = await ready(); p0 = pushCount();
    done = await run('publish', { loseAck: true }); const k = jobOf(U4).Key, gal = jobOf(U4).Gallery, commitU = jobOf(U4).Commit, hU = head();
    r = await eng({ op: 'photosFolder', address: U4, id: idOf(U4), folder: 'FIXu4second0folder', save: true });
    const cellBefore = listingOf(U4).Gallery;
    await later(21); done = await run('all'); const ju = tab('Preview jobs').find(j => j.Key === k);
    ok(done[0] && done[0][1] === 'unlinked' && ju.State === 'Unlinked' && /another folder is linked/.test(ju.Reason) && listingOf(U4).Gallery === cellBefore && pushCount() === p0 + 1 && head() === hU,
      'published while the listing was relinked: Unlinked, never Live; the listing is not written; no second push', JSON.stringify([done, ju.State, ju.Reason]));
    ok(/^Waiting: Published, but the link isn’t on the listing/.test(todoOf(k).Status), 'its To do row stays open with the reason', todoOf(k).Status);
    r = await wop({ op: 'previewLive', job: k, gen: g, commit: commitU }); ok(r.ok && r.state === 'Unlinked' && !r.linked && r.already, 'confirming it again: still Unlinked, never reported Live', JSON.stringify(r));
    { const S = JSON.parse(fs.readFileSync(STATE, 'utf8')), rows = n => (S[n] || []).map(x => x.map(v => v == null ? '' : String(v)));
      const st = PK.status(rows('Listings'), rows('Preview jobs'), rows('Photo folders'), U4, Date.now(), rows('Sellers'), { id: idOf(U4) });
      ok(st && /published but isn’t linked/.test(st.detail), 'the Office and Desk show it on the listing', JSON.stringify(st && [st.state, st.detail])); }
    await later(15); ok(tab('Preview jobs').find(j => j.Key === k).State === 'Unlinked' && /^Waiting: /.test(todoOf(k).Status), 'the engine\'s pass keeps it Unlinked and in sight (a relink alone never retires it)', tab('Preview jobs').find(j => j.Key === k).State);
    await eng({ op: 'photosFolder', address: U4, id: idOf(U4), folder: HOMES[U4].folder, save: true }); await later(15);
    const jl = tab('Preview jobs').find(j => j.Key === k);
    ok(jl.State === 'Live' && !jl.Reason && listingOf(U4).Gallery === gal && /^done$/i.test(todoOf(k).Status) && pushCount() === p0 + 1 && head() === hU && Number(jl['Published gen']) === g,
      'the listing put right: the engine\'s pass links it, verifies it and only then makes it Live; the To do row closes; no new push', JSON.stringify([jl.State, jl.Reason, listingOf(U4).Gallery === gal, todoOf(k).Status]));
    // ---------- 2c. A publisher paused after its Pushing answer (Codex, Dec 3, 2026): the lease runs out, the next run reconciles and
    // publishes, then the first one wakes up and pushes. Its push is a compare-and-swap on the main it started from, and the reconcile
    // shut that door first, so it can never land: only the approved generation is published, nothing older lands on top, the screens are right.
    const onRoot = c => !!c && git('merge-base', '--is-ancestor', c, 'HEAD').status === 0;
    const fences = () => fs.existsSync(path.join(ROOT, 'artifacts/fences.log')) ? fs.readFileSync(path.join(ROOT, 'artifacts/fences.log'), 'utf8').trim().split('\n').filter(Boolean).length : 0;
    const screen = () => { const S = JSON.parse(fs.readFileSync(STATE, 'utf8')), rows = n => (S[n] || []).map(x => x.map(v => v == null ? '' : String(v)));
      return PK.status(rows('Listings'), rows('Preview jobs'), rows('Photo folders'), U4, Date.now(), rows('Sellers'), { id: idOf(U4) }); };
    const approvedGen = () => (JSON.parse(fs.readFileSync(path.join(ROOT, 'source/listings/1200u4.json'), 'utf8')).gallery_approved || {}).gen;
    { g = await ready(); const p0 = pushCount(), f0 = fences(); let A = '', B = null;
      done = await run('publish', { afterPushingAck: async (job, commit) => { A = commit; await later(21); B = await run('all', {}, 'worker-B'); } }, 'worker-A');
      const j = jobOf(U4), st = screen();
      ok(B && B.length === 2 && B[0][1] === 'republish' && B[1][1] === 'live' && fences() === f0 + 1, 'paused publisher: the next run finds its commit not on the site, shuts the door on it, then publishes', JSON.stringify(B && B.map(x => x.slice(0, 2))));
      ok(done[0] && done[0][1] === 'stale' && A && !onRoot(A) && pushCount() === p0 + 1, 'the paused publisher wakes and pushes: refused (main moved on), its commit never lands, one publication in all', JSON.stringify([done.map(x => x.slice(0, 2)), onRoot(A), pushCount() - p0]));
      ok(j.State === 'Live' && Number(j['Published gen']) === g && j.Commit === head() && onRoot(j.Commit) && approvedGen() === g && listingOf(U4).Gallery === j.Gallery && st.state === 'live' && st.live === j.Gallery,
        'the approved generation is what is live, and the row, the listing and the screen all say so', JSON.stringify([j.State, j['Published gen'], g, approvedGen(), st.state]));
      ok(/^Publishing again: the last push never reached the site/.test(todoOf(j.Key).Why) && /^done$/i.test(todoOf(j.Key).Status), 'the To do row records that it was published again', JSON.stringify(todoOf(j.Key))); }
    { g = await ready(); const p0 = pushCount(); let A = '';
      done = await run('publish', { afterPushingAck: async (job, commit) => { A = commit; await later(21);
        await makeWorker({ engine: ENGINE, key: WKEY, drive: DRIVE, images: IMAGES, root: ROOT, origin: BASE, name: 'worker-B', once: true }).run('publish');   // reconcile only
        await tap(U4); await run('build'); await approve(U4); await run('publish'); } }, 'worker-A');
      const j = jobOf(U4);
      ok(done[0] && done[0][1] === 'stale' && A && !onRoot(A) && Number(j.Generation) === g + 1 && Number(j['Published gen']) === g + 1 && approvedGen() === g + 1 && j.State === 'Live' && pushCount() === p0 + 1 && screen().state === 'live',
        'paused, then Chris tapped again and approved the newer generation: the old commit never lands over it', JSON.stringify([done.map(x => x.slice(0, 2)), onRoot(A), j.Generation, j['Published gen'], approvedGen(), pushCount() - p0])); }
    // a push refused because main moved (another listing published first) while this worker still holds its lease: back to Publishing, published again on the new main
    { g = await ready(); const p0 = pushCount();
      let moved = 0; done = await run('all', { afterPushingAck: async () => { if (moved++) return; const w = fs.mkdtempSync(path.join(TMP, 'other-')); spawnSync('git', ['clone', '-q', ROOT, w]);
        spawnSync('git', ['-c', 'user.name=Practice', '-c', 'user.email=practice@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'another listing'], { cwd: w }); spawnSync('git', ['push', '-q', 'origin', 'HEAD:' + git('rev-parse', '--abbrev-ref', 'HEAD').stdout.trim()], { cwd: w }); } });
      ok(done.length === 2 && done[0][1] === 'republish' && done[1][1] === 'live' && pushCount() === p0 + 1 && Number(jobOf(U4)['Published gen']) === g && jobOf(U4).Commit === head(),
        'main moved under a publisher that still holds its lease: refused, never rebased; published again on the new main, once', JSON.stringify([done.map(x => x.slice(0, 2)), pushCount() - p0])); }
    // the site refuses every push (practice twin of branch protection or a lost credential): never reported done, never looping for ever.
    // The row stays Pushing (its outcome isn't certain), 3 runs try to settle it, then Blocked with the reason.
    { g = await ready(); const hookP = path.join(ROOT, '.git/hooks/pre-receive'); fs.writeFileSync(hookP, '#!/bin/sh\necho practice: refused >&2\nexit 1\n', { mode: 0o755 }); const p0 = pushCount();
      done = await run('publish'); const out = [done.map(x => x[1])];
      ok(done[0] && done[0][1] === 'push-error' && jobOf(U4).State === 'Pushing' && pushCount() === p0, 'a push the site refuses with main unchanged: the row stays Pushing, nothing published again', JSON.stringify([done, jobOf(U4).State]));
      for (let n = 0; n < 6; n++) { await later(21); out.push((await run('all')).map(x => x[1])); }
      const stuckCommit = jobOf(U4).Commit;
      ok(JSON.stringify(out.slice(1)) === JSON.stringify([['ack-lost'], ['ack-lost'], ['ack-lost'], ['ack-lost'], ['ack-lost'], []]) && jobOf(U4).State === 'Blocked' && /Publish error: after 6 runs/.test(jobOf(U4).Reason) && /^done$/i.test(todoOf(jobOf(U4).Key).Status) && pushCount() === p0 && /^[a-f0-9]{40}$/.test(stuckCommit),
        'runs that can\'t settle it: Blocked with the reason (so Chris hears about it), its commit still on the row', JSON.stringify([out, jobOf(U4).State, jobOf(U4).Reason]));
      fs.rmSync(hookP);
      // Chris taps Retry: the unsettled commit goes with the row (marked with its generation) and is settled before the new one is pushed
      const f0 = fences(); g = await ready();
      ok(jobOf(U4).Commit === stuckCommit + '@' + (g - 1), 'Retry keeps the unsettled commit, marked as the older generation\'s', jobOf(U4).Commit);
      done = await run('publish');
      ok(done[0] && done[0][1] === 'live' && fences() === f0 + 1 && !onRoot(stuckCommit) && Number(jobOf(U4)['Published gen']) === g && jobOf(U4).Commit === head() && pushCount() === p0 + 1,
        'the next publish shuts main\'s door on it first, then publishes the new generation once', JSON.stringify([done.map(x => x.slice(0, 2)), fences() - f0, jobOf(U4).Commit])); }
    // the site refuses the gallery every time but takes the empty "retired" commit: a bounded number of runs, then Blocked (no endless empty commits)
    { g = await ready(); const hookP = path.join(ROOT, '.git/hooks/pre-receive'), f0 = fences(), p0 = pushCount();
      fs.writeFileSync(hookP, '#!/bin/sh\nwhile read old new ref; do if ! git diff --quiet "$old" "$new"; then echo practice: refused >&2; exit 1; fi; done\n', { mode: 0o755 });
      const out = [(await run('publish')).map(x => x[1])]; for (let n = 0; n < 6 && jobOf(U4).State !== 'Blocked'; n++) { await later(21); out.push((await run('all')).map(x => x[1])); }
      ok(jobOf(U4).State === 'Blocked' && /Publish error: after 6 runs/.test(jobOf(U4).Reason) && fences() - f0 <= 3 && pushCount() === p0 && out.length <= 5,
        'a site that refuses only the gallery: Blocked after 6 runs, at most 3 empty commits, nothing published', JSON.stringify([out, fences() - f0, jobOf(U4).State]));
      fs.rmSync(hookP); g = await ready(); done = await run('publish');
      ok(done[0] && done[0][1] === 'live' && Number(jobOf(U4)['Published gen']) === g, 'and once the site takes it, Retry publishes it', JSON.stringify(done.map(x => x.slice(0, 2)))); }
    // an extra To do row for the same job (an old one, Done) doesn't stop an Unlinked publication from being verified
    { g = await ready(); const k = jobOf(U4).Key;
      await eng({ op: 'tool', server: 'Google Sheets', name: 'append_values', input: { range: "'To do'!A1", values: [['2026-12-01 09:00', 'preview', U4, 'An older row for this job', k, 'Done', '2026-12-01 09:05', '']] } });
      done = await run('publish', { loseAck: true }); await eng({ op: 'photosFolder', address: U4, id: idOf(U4), folder: 'FIXu4second0folder', save: true }); await later(21);
      done = await run('all'); ok(done[0] && done[0][1] === 'unlinked' && tab('Preview jobs').find(y => y.Key === k).State === 'Unlinked', 'two To do rows for the job: Unlinked is still verified on the one the job keeps', JSON.stringify([done, tab('To do').filter(t => t.Ref === k).map(t => t.Status)]));
      await eng({ op: 'photosFolder', address: U4, id: idOf(U4), folder: HOMES[U4].folder, save: true }); await later(15);
      ok(tab('Preview jobs').find(y => y.Key === k).State === 'Live', 'and Live once the listing is put right'); }
    // a tap on a Pushing row whose lease ran out changes nothing: the next run settles the outcome first
    { g = await ready(); done = await run('publish', { loseAck: true }); await later(21); const before = jobOf(U4);
      r = await tap(U4); ok(!r.ok && /Checking whether the last publication went through/.test(r.reason) && jobOf(U4).State === 'Pushing' && jobOf(U4).Commit === before.Commit && Number(jobOf(U4).Generation) === g, 'a tap while the last publication\'s outcome is unknown: refused, the row keeps its commit', JSON.stringify(r));
      done = await run('all'); ok(done[0] && done[0][1] === 'live' && jobOf(U4).State === 'Live', 'the next run confirms it from the site', JSON.stringify(done.map(x => x.slice(0, 2)))); }

    // ---------- 2d. Verified completion (Codex, Dec 3, 2026): a failure right before or right after the final job-row write and the To do
    // write, on the Live path and on the Unlinked path. Success is reported only when the row, the link and the To do row read back right.
    for (const [tb, after] of [['Preview jobs', false], ['Preview jobs', true], ['To do', false], ['To do', true]]) {
      const what = tb + ' write ' + (after ? 'lands, then its answer is lost' : 'fails before it lands');
      g = await ready(); let p0 = pushCount(), seen = null;
      const peek = async x => { if (x.op === 'previewLive' && !seen) seen = [jobOf(U4).State, listingOf(U4).Gallery === jobOf(U4).Gallery, todoOf(jobOf(U4).Key).Status]; return false; };
      done = await run('publish', { beforeLive: async () => { await arm(tb, 1, after); }, dropAnswer: peek });
      const j = jobOf(U4);
      ok(done[0] && done[0][1] === 'live' && j.State === 'Live' && Number(j['Published gen']) === g && !j.Lease && listingOf(U4).Gallery === j.Gallery && /^done$/i.test(todoOf(j.Key).Status) && pushCount() === p0 + 1 && (await left(tb)) === 0,
        'Live, ' + what + ': the repeat finishes it; reported only once the row, the link and the To do row read back right', JSON.stringify([done.map(x => x.slice(0, 2)), j.State, todoOf(j.Key).Status, await left(tb)]));
      ok(seen && (seen[0] === 'Pushing' || (seen[0] === 'Live' && seen[1] && /^done$/i.test(seen[2]))), 'Live, ' + what + ': in between, never a Live without its link and closed To do row', JSON.stringify(seen));
      // the Unlinked path: published while the listing was relinked to another folder
      g = await ready(); p0 = pushCount(); seen = null;
      done = await run('publish', { loseAck: true }); const k = jobOf(U4).Key;
      await eng({ op: 'photosFolder', address: U4, id: idOf(U4), folder: 'FIXu4second0folder', save: true }); const cellBefore = listingOf(U4).Gallery; await later(21);
      done = await run('all', { beforeLive: async () => { await arm(tb, 1, after); }, dropAnswer: async x => { if (x.op === 'previewLive' && !seen) { const jj = tab('Preview jobs').find(y => y.Key === k); seen = [jj.State, todoOf(k).Status]; } return false; } });
      const ju = tab('Preview jobs').find(y => y.Key === k);
      ok(done[0] && done[0][1] === 'unlinked' && ju.State === 'Unlinked' && Number(ju['Published gen']) === g && !ju.Lease && /^Waiting: Published, but the link/.test(todoOf(k).Status) && listingOf(U4).Gallery === cellBefore && pushCount() === p0 + 1 && (await left(tb)) === 0,
        'Unlinked, ' + what + ': the repeat finishes it, the To do row waiting, nothing linked or pushed again', JSON.stringify([done.map(x => x.slice(0, 2)), ju.State, todoOf(k).Status, await left(tb)]));
      ok(seen && (seen[0] === 'Pushing' || (seen[0] === 'Unlinked' && /^Waiting: /.test(seen[1]))), 'Unlinked, ' + what + ': in between, never reported Live, the To do row never closed', JSON.stringify(seen));
      await eng({ op: 'photosFolder', address: U4, id: idOf(U4), folder: HOMES[U4].folder, save: true }); await later(15);
      ok(tab('Preview jobs').find(y => y.Key === k).State === 'Live' && /^done$/i.test(todoOf(k).Status), 'and linked once the listing is put right');
    }
    // the final write fails every time: never reported Live; the row stays Pushing and the next run confirms it from the site, no new push
    { g = await ready(); const p0 = pushCount(); done = await run('publish', { beforeLive: async () => { await arm('Preview jobs', 3, false); } });
      ok(done[0] && done[0][1] === 'ack-lost' && jobOf(U4).State === 'Pushing' && pushCount() === p0 + 1, 'the final row write fails every time: not reported Live, the row stays Pushing', JSON.stringify([done, jobOf(U4).State]));
      await later(21); done = await run('all');
      ok(done[0] && done[0][1] === 'live' && jobOf(U4).State === 'Live' && Number(jobOf(U4)['Published gen']) === g && pushCount() === p0 + 1 && /^done$/i.test(todoOf(jobOf(U4).Key).Status), 'the next run confirms it: Live, verified, no new push', JSON.stringify(done.map(x => x.slice(0, 2)))); }
  }

  // ---------- 5. The job's own key: only the six job steps; the office key can't run them ----------
  { const sellersBefore = JSON.stringify(JSON.parse(fs.readFileSync(STATE, 'utf8')).Sellers), listingsBefore = JSON.stringify(JSON.parse(fs.readFileSync(STATE, 'utf8')).Listings);
    const owner = [['galleryApprove', { address: U5, id: idOf(U5), gen: Number(jobOf(U5).Generation), by: 'Chris' }], ['photosFolder', { address: U5, id: idOf(U5), folder: 'FIXu4second0folder', save: true }],
      ['photosIn', { address: U5, id: idOf(U5) }], ['portalAccess', { address: U5, id: idOf(U5), by: 'x' }], ['portalSellers', { address: U5, id: idOf(U5), names: 'X', emails: 'x@example.invalid' }],
      ['planRequired', { address: U5, id: idOf(U5), value: 'Yes' }], ['listingStatus', { address: U5, status: 'Removed' }], ['ping', {}],
      ['tool', { server: 'Google Sheets', name: 'update_values', input: { range: "'Sellers'!A2", values: [['HACKED']] } }], ['photoDay', { code: 'XX', date: '2026-12-09' }], ['prepItem', { code: 'XX', action: 'add', text: 'x' }]];
    const res = []; for (const [op, body] of owner) res.push([op, await wop(Object.assign({ op }, body))]);
    ok(res.every(([, x]) => !x.ok && /can’t do that/.test(x.reason)), 'the job\'s key is refused for approve, relink, retry, seller access, seller names, Sheet tools and every other owner step', JSON.stringify(res.filter(([, x]) => x.ok || !/can’t do that/.test(x.reason))));
    ok(JSON.stringify(JSON.parse(fs.readFileSync(STATE, 'utf8')).Sellers) === sellersBefore && JSON.stringify(JSON.parse(fs.readFileSync(STATE, 'utf8')).Listings) === listingsBefore, 'nothing it asked for was written (Sellers codes and Access, Listings)');
    const ownerRuns = []; for (const op of ['previewClaim', 'previewBeat', 'previewReady', 'previewPushing', 'previewLive', 'previewFail']) ownerRuns.push(await eng({ op, phase: 'all', job: jobOf(U5).Key, gen: 1 }));
    ok(ownerRuns.every(x => !x.ok && /job’s own key/.test(x.reason)), 'the office key is refused for the job\'s steps (a job still holding it fails loudly)', JSON.stringify(ownerRuns));
    r = await call('not-the-office-or-worker-key-000')({ op: 'previewClaim' }); ok(!r.ok && r.reason === 'locked', 'any other key: locked');
    r = await wop({ op: 'previewClaim', phase: 'all' }); ok(r.ok, 'the job\'s key claims (nothing waiting here)', JSON.stringify(r));
    r = await eng({ op: 'ping' }); ok(r.ok, 'the office key still opens the Office');
    let thrown = ''; try { await makeWorker({ engine: ENGINE, key: KEY, drive: DRIVE, images: IMAGES, root: ROOT, origin: BASE }).run('all'); } catch (e) { thrown = e.message; }
    ok(/refused this job/.test(thrown), 'a job still set up with the office key stops with the engine\'s reason (never "nothing to do")', thrown);
    // the office key added to WRITER_KEYS by mistake: it stays the owner's key, and the Office keeps working
    const { loadEngine, Book } = require('./gas_sim'), K2 = 'practice-office-key-mistake-0001', h2 = crypto.createHash('sha256').update(K2).digest('base64url');
    const E2 = loadEngine({ books: { P: new Book('P', FX.data()) }, props: { SHEET_ID: 'P', OFFICE_KEY: K2, WRITER_KEYS: JSON.stringify({ [h2]: { actor: 'preview-job', entities: ['preview-job'] } }) }, drive: () => ({ folders: {} }) });
    const p2 = E2.post({ type: 'office', key: K2, op: 'ping' }), c2 = E2.post({ type: 'office', key: K2, op: 'previewClaim' });
    ok(p2.ok && !c2.ok && /job’s own key/.test(c2.reason), 'the office key listed as a worker key by mistake: still the owner (the Office works), still refused for the job', JSON.stringify([p2.ok, c2])); }

  // ---------- 3. Pinning: what Chris reviewed is exactly what is published ----------
  const live5sha = sha(pageOf(U5)), f5 = files[HOMES[U5].folder];
  // a photo replaced under the same name (a new Drive file, same name, size and time)
  await tap(U5); await run('build'); await approve(U5);
  const orig = Object.assign({}, f5[3]); f5[3] = Object.assign({}, orig, { id: 'u5replacedxxxxxx' }); fs.copyFileSync(path.join(IMAGES, files[HOMES[U4].folder][3].id + '.jpg'), path.join(IMAGES, 'u5replacedxxxxxx.jpg')); f5[3].size = sizeOf('u5replacedxxxxxx'); writeDrive();
  done = await run('publish');
  ok(done[0] && done[0][1] === 'blocked' && /changed since your tap/.test(jobOf(U5).Reason) && sha(pageOf(U5)) === live5sha, 'a photo replaced under the same name after review: not published, the live gallery unchanged', JSON.stringify([done, jobOf(U5).Reason]));
  f5[3] = orig; writeDrive();
  // a file whose bytes changed with the same count, size and newest time (Drive's metadata looks the same)
  await tap(U5); await run('build'); await approve(U5);
  const p = path.join(IMAGES, f5[4].id + '.jpg'), keep = fs.readFileSync(p), bent = Buffer.from(keep); bent[Math.floor(bent.length / 2)] ^= 0xff; fs.writeFileSync(p, bent);
  done = await run('publish');
  ok(done[0] && done[0][1] === 'blocked' && /not what Chris reviewed/.test(jobOf(U5).Reason) && sha(pageOf(U5)) === live5sha, 'changed bytes, same count and newest time: refused against the pinned sha256', JSON.stringify([done, jobOf(U5).Reason]));
  fs.writeFileSync(p, keep);
  // an older file's time changed, the count and the newest time didn't
  await tap(U5); await run('build'); await approve(U5);
  f5[1].modified += 500; writeDrive();
  done = await run('publish');
  ok(done[0] && done[0][1] === 'blocked' && /changed since your tap/.test(jobOf(U5).Reason), 'one file changed, same count and newest time: caught file by file', JSON.stringify([done, jobOf(U5).Reason]));
  f5[1].modified -= 500; writeDrive();
  // a held photo renamed in a new delivery: unit 4's is pinned by its bytes (published once), so it stays held
  const L4 = JSON.parse(fs.readFileSync(path.join(ROOT, 'source/listings/1200u4.json'), 'utf8'));
  ok(/^[a-f0-9]{64}$/.test((L4.preview.held[0] || {}).sha256 || ''), 'publishing pinned unit 4\'s held photo to its bytes in the listing file', JSON.stringify(L4.preview.held));
  const f4 = files[HOMES[U4].folder]; f4[1].name = 'Renamed delivery 99.jpg'; writeDrive();
  await tap(U4); done = await run('build');
  ok(done[0] && done[0][1] === 'ready' && !ids(jobOf(U4)).includes(f4[1].id) && JSON.parse(jobOf(U4).Held)[0].id === f4[1].id, 'a pinned held photo, renamed: still held back', JSON.stringify([done.map(x => x.slice(0, 2)), jobOf(U4).Reason]));
  // Maple's held photo was never published (no pin): renamed, the build stops rather than guess
  const fm = files[HOMES[MP].folder]; fm[2].name = 'Something else.jpg'; writeDrive();
  await tap(MP); done = await run('build');
  ok(done[0] && done[0][1] === 'blocked' && /held-back photo/.test(jobOf(MP).Reason), 'an unpinned held photo, renamed: the build stops', JSON.stringify([done, jobOf(MP).Reason]));
  // the publisher alone refuses a build that isn't the approved list
  { const t = fs.mkdtempSync(path.join(TMP, 'pub-')), b = path.join(t, 'site'), tok = JSON.parse(fs.readFileSync(path.join(ROOT, 'source/listings/1200u5.json'), 'utf8')).preview_token; fs.mkdirSync(b, { recursive: true });
    fs.writeFileSync(path.join(b, 'build.json'), JSON.stringify({ key: '1200u5', token: tok, set: 's0123456789ab', page: 'preview/1200u5-' + tok + '.html', included: [{ slug: 'a', id: 'idaaaaaa', sha256: 'a'.repeat(64) }], held_pins: [] }));
    const pub = (approved) => spawnSync('python3', [path.join(REPO, 'source/public-site/gallery_publish.py'), '--build', b, '--listing', path.join(ROOT, 'source/listings/1200u5.json'), '--by', 'Chris', '--on', '2026-12-03', '--approved', approved, '--repo', t], { encoding: 'utf8' });
    let x = pub('[]'); ok(x.status !== 0 && /nothing was approved/.test(x.stdout), 'publisher: no approved list, nothing published');
    x = pub('["a"]'); ok(x.status !== 0 && /pin every photo/.test(x.stdout), 'publisher: names alone are not pins');
    x = pub(JSON.stringify([{ slug: 'a', id: 'idaaaaaa', sha256: 'b'.repeat(64) }])); ok(x.status !== 0 && /not what Chris reviewed/.test(x.stdout), 'publisher: other bytes than reviewed, refused'); }

  // ---------- 1b. An address two live rows share is refused, never the last one ----------
  await eng({ op: 'tool', server: 'Google Sheets', name: 'append_values', input: { range: 'Listings!A1', values: [['1200 Maple Street', 'Tacoma', '', 'Preparing', '', 'https://homes.ranchpnw.com/1200u4', '', '', '', '']] } });
  r = await eng({ op: 'photosIn', address: MP }); ok(!r.ok && r.ambiguous, 'two live rows for one address: refused by address', JSON.stringify(r));
  await later(0);
  r = await eng({ op: 'photosIn', address: '1200 Maple Street', id: idOf(U4) }); ok(!r.ok, 'an id that doesn\'t match the address shown is refused', JSON.stringify(r));

  const log = await (await fetch(BASE + '/__practice/log')).json();
  ok(!log.mail.length && !log.drafts.length, 'nothing was emailed or drafted');
  ok(repoStatus() === REPO_BEFORE, 'nothing in this repository changed');
  finish();
})().catch(e => { ok(false, 'the check ran to the end', e && e.stack); finish(); });
function finish() { try { server.kill(); } catch (e) { } if (!KEEP) fs.rmSync(TMP, { recursive: true, force: true }); else console.log('kept: ' + TMP);
  console.log(fails ? `Race check: ${fails} failed` : 'Photos-are-in-Drive race check: all passed'); process.exit(fails ? 1 : 0); }
