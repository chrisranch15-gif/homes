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
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-race-')), ROOT = path.join(TMP, 'site'), KEY = 'practice-office-key-456', PORT = 8900 + Math.floor(Math.random() * 90);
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
data['To do'] = [['When', 'Type', 'Home', 'What', 'Key', 'Waiting', 'Done', 'Note'], ['2026-12-01 10:00', 'preview', MP, 'Photos are in Drive', OLDKEY, '', '', '']];
fs.writeFileSync(STATE, JSON.stringify(data));
const tab = n => PK.table((JSON.parse(fs.readFileSync(STATE, 'utf8'))[n] || []).map(r => r.map(v => v == null ? '' : String(v))));
const idOf = a => (PK.listing(JSON.parse(fs.readFileSync(STATE, 'utf8')).Listings.map(r => r.map(v => v == null ? '' : String(v))), a) || {})['Listing ID'];
const jobOf = a => tab('Preview jobs').filter(j => j['Listing ID'] === idOf(a) && !/^replaced$/i.test(j.State)).pop() || {};
const listingOf = a => PK.table(JSON.parse(fs.readFileSync(STATE, 'utf8')).Listings.map(r => r.map(v => v == null ? '' : String(v)))).find(r => r['Listing ID'] === idOf(a)) || {};

const server = spawn('node', [path.join(__dirname, 'server.js'), '--root', ROOT, '--state', STATE, '--drive', DRIVE, '--office-key', KEY, '--port', String(PORT)], { stdio: ['ignore', 'pipe', 'pipe'] });
let serverLog = ''; server.stdout.on('data', d => serverLog += d); server.stderr.on('data', d => serverLog += d);
const eng = async body => (await (await fetch(ENGINE, { method: 'POST', body: JSON.stringify(Object.assign({ type: 'office', key: KEY }, body)) })).json());
const later = min => fetch(BASE + '/__practice/ripple?preview=1&clock=' + min);   // the engine's clock moves on (a lease runs out)
const W = (name, hooks) => makeWorker({ engine: ENGINE, key: KEY, drive: DRIVE, images: IMAGES, root: ROOT, origin: BASE, name, hooks: hooks || {} });
const run = (phase, hooks, name) => W(name || 'worker', hooks).run(phase);
const tap = a => eng({ op: 'photosIn', address: a, id: idOf(a) });
const approve = a => eng({ op: 'galleryApprove', address: a, id: idOf(a), gen: Number(jobOf(a).Generation), by: 'Chris' });
const head = () => git('rev-parse', 'HEAD').stdout.trim();
const pageOf = a => { const g = jobOf(a).Gallery || ''; const p = path.join(ROOT, 'preview', g.split('/').pop()); return g && fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''; };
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
    ok(tab('To do').filter(t => t.Key === oj.Key).length === 1 && !tab('To do').some(t => t.Key === OLDKEY), 'its To do row follows it to the new key'); }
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
  await tap(MP); done = await run('build', { gate: async () => ({ page: 'denied', asset: 'open' }) });
  ok(done.length === 1 && done[0][1] === 'blocked' && /^Blocked$/i.test(jobOf(MP).State) && /Privacy check failed/.test(jobOf(MP).Reason), 'a review photo that opens signed out: Blocked, never Ready', JSON.stringify([done, jobOf(MP).State, jobOf(MP).Reason]));
  r = await approve(MP); ok(!r.ok, 'and it can\'t be approved', JSON.stringify(r));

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
  r = await eng({ op: 'previewLive', job: jobOf(U4).Key, gen: Number(jobOf(U4).Generation), commit: commit4 }); ok(r.ok && r.already, 'confirming it again changes nothing', JSON.stringify(r));
  r = await eng({ op: 'previewLive', job: jobOf(U4).Key, gen: Number(jobOf(U4).Generation) - 1, commit: commit4 }); ok(!r.ok && r.stale, 'an older generation can\'t claim it', JSON.stringify(r));
  // A push that fails: the gallery that was live stays exactly as it was
  const before4 = sha(pageOf(U4)), link4 = listingOf(U4).Gallery, h3 = head();
  await tap(U4); await run('build'); await approve(U4);
  done = await run('publish', { failPush: true });
  ok(done[0] && done[0][1] === 'blocked' && sha(pageOf(U4)) === before4 && head() === h3 && listingOf(U4).Gallery === link4 && /Push error/.test(jobOf(U4).Reason), 'a failed push: Blocked, and the live gallery, the commit and the link are unchanged', JSON.stringify([done, jobOf(U4).Reason]));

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
