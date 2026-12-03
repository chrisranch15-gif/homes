// Release check: "Photos are in Drive" -> the sellers' private photo preview, end to end, on practice data (Chris, Dec 3, 2026).
// The real engine (Code.gs) on the practice Sheet and a pretend Drive, the built Office and Desk in a real browser at phone size,
// and the builder's steps (preview_worker.js, listing-launch.md) with the real gallery builder (drive_preview.py). Two listings,
// two folders: 239 S 301st St (29 photos, no floor plan, 03 and 11 held back) and 4242 Practice Ln E (12 photos + 2 floor plans
// in a "Floor plans" subfolder). Nothing here reaches Google, Drive, Gmail or claude.ai.
//   node source/practice/preview_check.js [--keep] [--shots DIR]
// Prints ok / FAIL per line; exits 1 on any FAIL. ship.sh runs it before every ship (rule 24/25).
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { spawn, spawnSync } = require('child_process');
const REPO = path.resolve(__dirname, '../..'), args = process.argv.slice(2), KEEP = args.includes('--keep'), SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : '';
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { try { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); } catch (e2) { console.log('FAIL  Playwright (Node) is not installed here: the release check cannot run'); process.exit(1); } }
const PK = require('../app/src/preview.js');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-check-')), ROOT = path.join(TMP, 'site'), KEY = 'practice-office-key-123', PORT = 8790 + Math.floor(Math.random() * 100);
const BASE = 'http://localhost:' + PORT, ENGINE = BASE + '/engine';
let fails = 0, r; const ok = (cond, what, more) => { console.log((cond ? 'ok    ' : 'FAIL  ') + what + (more && !cond ? ' :: ' + more : '')); if (!cond) fails++; return cond; };

// ---------- fixtures: two folders, two homes ----------
const F239 = 'FIX239drive00folder', F4242 = 'FIX4242drive0folder', F4242P = 'FIX4242plans0folder', F19917 = 'FIX19917drive0fold';
const T0 = Date.UTC(2026, 11, 2, 20, 0);
const f239 = Array.from({ length: 29 }, (_, i) => { const n = String(i + 1).padStart(2, '0'); return { id: 'd239f' + n + 'xxxxxxxx', name: `${n}-239 S 301st St 0${n}.jpg`, mime: 'image/jpeg', size: 400000 + i, modified: T0 + i * 1000 }; });
const f4242 = Array.from({ length: 12 }, (_, i) => { const n = String(i + 1).padStart(2, '0'); return { id: 'd4242f' + n + 'xxxxxxx', name: `4242 Practice Ln E ${n}.jpg`, mime: 'image/jpeg', size: 300000 + i, modified: T0 + i * 1000 }; });
const plans4242 = [{ id: 'd4242plan01xxxxx', name: 'Level 1.jpg', mime: 'image/jpeg', size: 90000, modified: T0 }, { id: 'd4242plan02xxxxx', name: 'Level 2.jpg', mime: 'image/jpeg', size: 91000, modified: T0 }];
const other4242 = { id: 'd4242otherxxxxxx', name: 'Order receipt.pdf', mime: 'application/pdf', size: 2000, modified: T0 };
const f19917 = Array.from({ length: 5 }, (_, i) => ({ id: 'd19917f' + i + 'xxxxxxx', name: `19917 ${i + 1}.jpg`, mime: 'image/jpeg', size: 1000, modified: T0 }));
const DRIVE = path.join(TMP, 'drive.json'), IMAGES = path.join(TMP, 'images');
function drive(o) { fs.writeFileSync(DRIVE, JSON.stringify({ folders: {
  [F239]: { name: '239 S 301st St · Rainier delivery', files: f239 },
  [F4242]: { name: '4242 Practice Ln E photos', files: f4242.slice(0, o.photos4242 == null ? 12 : o.photos4242).concat([other4242]), folders: [F4242P] },
  [F4242P]: { name: 'Floor plans', files: plans4242 },
  [F19917]: { name: '19917 photos', files: f19917 } } })); }
drive({ photos4242: 10 });   // 4242's upload is still going when Chris first taps
fs.mkdirSync(IMAGES);
const imgs = f239.map(f => [f.id, '239 · ' + f.name.slice(0, 2), '#8a6d4b']).concat(f4242.map(f => [f.id, '4242 · ' + f.name.slice(-6, -4), '#3d5a6c']), plans4242.map(f => [f.id, '4242 · ' + f.name, '#ffffff']));
const py = spawnSync('python3', ['-c', `
import json, sys
from PIL import Image, ImageDraw
for fid, label, color in json.load(open(sys.argv[1])):
    im = Image.new('RGB', (1200, 800), color); d = ImageDraw.Draw(im)
    d.rectangle([40, 40, 1160, 760], outline='#111111', width=6); d.text((80, 360), label, fill='#111111' if color == '#ffffff' else '#ffffff')
    im.save(sys.argv[2] + '/' + fid + '.jpg', quality=70)
`, writeJson(path.join(TMP, 'imgs.json'), imgs), IMAGES], { encoding: 'utf8' });
function writeJson(p, o) { fs.writeFileSync(p, JSON.stringify(o)); return p; }
if (py.status !== 0) { console.log('FAIL  could not make the practice photos: ' + py.stderr); process.exit(1); }

// the practice Sheet: the rehearsal's fictional data plus 239 (as on Dec 2) and a 19917 row for the Desk
const FX = require('./fixture'), data = FX.data();
data.Listings.push(['239 S 301st St', 'Federal Way', '', 'Preparing', 'Practice Sellers', '', '', '', '', ''], ['19917 145th St E', 'Bonney Lake', 775000, 'Preparing', 'Practice Sellers', '', '', '', '', '']);
data['Photo shoots'] = [['Key', 'Address', 'Status', 'Order', 'Package', 'Total', 'Ordered', 'Ready', 'Download page', 'Photos', 'Updated', 'Appointment'],
  ['239 s 301st', '239 S 301st St', 'Ready', '3258441', 'Essentials', '', '2026-11-28', new Date(Date.now() - 864e5).toISOString().slice(0, 10), '', 29, '', ''],
  ['4242 practice ln', FX.HOME, 'Ready', 'P1', 'Essentials', '', '2026-11-28', new Date(Date.now() - 864e5).toISOString().slice(0, 10), '', 14, '', '']];
data['Hub done'] = [['When', 'Id', 'How', 'Subject']];
const STATE = writeJson(path.join(TMP, 'sheet.json'), data);
const sheet = () => JSON.parse(fs.readFileSync(STATE, 'utf8'));
const tabRows = n => (sheet()[n] || []);

// ---------- build the Office and both Desks as ship.sh does ----------
fs.mkdirSync(path.join(ROOT, 'office'), { recursive: true });
let b = spawnSync('python3', [path.join(REPO, 'source/office/inject_sites.py'), path.join(REPO, 'source/office/index.html'), path.join(REPO, 'source/office/sites.json'), path.join(ROOT, 'office/index.html')], { encoding: 'utf8' });
if (!ok(b.status === 0, 'the Office builds', b.stderr)) process.exit(1);
fs.writeFileSync(path.join(ROOT, 'office/index.html'), fs.readFileSync(path.join(ROOT, 'office/index.html'), 'utf8').replace('__MY_EMAILS__', '[]'));
ok(!/__PREVIEW_KIT__/.test(fs.readFileSync(path.join(ROOT, 'office/index.html'), 'utf8')) && /var PreviewKit/.test(fs.readFileSync(path.join(ROOT, 'office/index.html'), 'utf8')), 'the Office carries the shared preview status (preview.js)');
const APP = path.join(TMP, 'app'); fs.cpSync(path.join(REPO, 'source/app'), APP, { recursive: true, filter: s => !/vendor\/node_modules\/(?!qrcode)/.test(s) || true });
b = spawnSync('python3', ['build.py', 'https://claude.ai/artifact/practice-desk'], { cwd: APP, encoding: 'utf8' });
ok(b.status === 0, 'the Desk builds', b.stderr);
fs.mkdirSync(path.join(APP, 'photos'), { recursive: true }); fs.mkdirSync(path.join(APP, 'thumbs'), { recursive: true });
b = spawnSync('python3', ['build_office.py', ROOT], { cwd: APP, encoding: 'utf8' });
ok(b.status === 0 && fs.existsSync(path.join(ROOT, 'desk/index.html')), 'the office.ranchpnw.com Desk builds', b.stderr);
ok(/var PreviewKit/.test(fs.readFileSync(path.join(ROOT, 'desk/index.html'), 'utf8')), 'the Desk carries the same preview status (preview.js)');

// ---------- the practice engine ----------
const server = spawn('node', [path.join(__dirname, 'server.js'), '--root', ROOT, '--state', STATE, '--drive', DRIVE, '--office-key', KEY, '--port', String(PORT)], { stdio: ['ignore', 'pipe', 'pipe'] });
let serverLog = ''; server.stdout.on('data', d => serverLog += d); server.stderr.on('data', d => serverLog += d);
const eng = async body => (await (await fetch(ENGINE, { method: 'POST', body: JSON.stringify(Object.assign({ type: 'office', key: KEY }, body)) })).json());
const tick = async (min) => { await fetch(BASE + '/__practice/ripple?preview=1' + (min ? '&clock=' + min : '')); };
const worker = phase => { const r = spawnSync('node', [path.join(__dirname, 'preview_worker.js'), '--engine', ENGINE, '--key', KEY, '--drive', DRIVE, '--images', IMAGES, '--root', ROOT,
  '--listings', path.join(REPO, 'source/listings') + ',' + path.join(__dirname, 'listings'), '--phase', phase], { encoding: 'utf8' }); if (r.status !== 0) console.log(r.stderr); return JSON.parse(r.stdout || '{}'); };
const jobsFor = home => PK.table(tabRows('Preview jobs')).filter(j => PK.hk(j.Home) === PK.hk(home));
const todosFor = key => tabRows('To do').filter(r => r[4] === key);
const publishes = () => { const p = path.join(ROOT, 'artifacts/publishes.log'); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').trim().split('\n') : []; };

(async () => {
  for (let i = 0; i < 50 && !/practice:/.test(serverLog); i++) await new Promise(r => setTimeout(r, 100));
  if (!ok(/practice:/.test(serverLog), 'the practice engine starts', serverLog)) return finish();
  await tick();   // the engine's first pass only records what's there
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(k => { try { localStorage.setItem('ranch.officeKey', k); } catch (e) { } }, KEY);
  const page = await ctx.newPage(), errs = []; page.on('pageerror', e => errs.push(String(e)));
  const office = async () => { await page.goto(BASE + '/office/'); await page.waitForSelector('#listings .lrow', { timeout: 20000 }); };
  const openListing = async a => { await page.click(`#listings .lrow[data-a="${a}"]`); await page.waitForSelector('#sheet .card h3'); };
  const state = async () => page.$eval('#pvstate', el => ({ state: el.dataset.state, text: el.innerText })).catch(() => null);
  const pv = async (a) => { await page.waitForTimeout(150); return state(); };
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: false }); } };
  const H239 = '239 S 301st St', H42 = FX.HOME;

  // 1. Link 239's folder: the engine opens it and names it before anything is saved
  await office(); await openListing(H239);
  let s = await pv(); ok(s && s.state === 'none' && /No Drive folder linked/.test(s.text), '239: no folder yet says so', JSON.stringify(s));
  await page.fill('#pvfi-239-s-301st', 'https://drive.google.com/drive/folders/' + F239 + '?usp=sharing');
  await page.click('[data-act="pvfolder"]'); await page.waitForSelector('[data-act="pvfolder"][data-save]');
  ok(/Found 239 S 301st St · Rainier delivery: 29 photos, no floor plan/.test(await page.innerText('#sheet')), '239: the engine names the folder and counts it before saving');
  ok(!PK.listing(tabRows('Listings'), H239)['Photos folder'], '239: nothing saved until Chris confirms');
  await page.click('[data-act="pvfolder"][data-save]'); await page.waitForFunction(() => document.querySelector('#pvstate') && document.querySelector('#pvstate').dataset.state === 'linked', null, { timeout: 10000 });
  ok(PK.listing(tabRows('Listings'), H239)['Photos folder'] === F239, '239: the folder id is on the listing (Listings "Photos folder")');
  await shot('01-239-linked');

  // 2. Drive has no "upload finished" event: two quiet looks 15+ minutes apart make a suggestion, never a start
  await tick(); await tick(16);
  let fr = PK.table(tabRows('Photo folders')).find(r => PK.hk(r.Home) === PK.hk(H239));
  ok(fr && fr['Looks finished'] === 'Yes' && Number(fr.Delivered) === 29, '239: steady for 15+ minutes and at the delivered count: looks finished', JSON.stringify(fr));
  ok(jobsFor(H239).length === 0, '239: looking finished starts nothing by itself');
  await office(); await openListing(H239);
  ok(/Looks finished: 29 photos, no change in \d+ min\. Tap Photos are in Drive/.test(await page.innerText('#pvstate')), '239: the Office suggests the tap');

  // 3. Floor plan required and none in the folder: Blocked with a reason and Retry. Then not required: Retry re-queues the same row
  await page.check('[data-act="pvplan"]'); await page.waitForTimeout(400); await openListing(H239).catch(() => { });
  await office(); await openListing(H239);
  await page.click('#pvstate [data-act="pvin"]'); await page.waitForFunction(() => document.querySelector('#pvstate') && document.querySelector('#pvstate').dataset.state === 'blocked', null, { timeout: 10000 });
  s = await pv(); ok(/Blocked: A floor plan is required/.test(s.text) && /Retry/.test(s.text), '239: required floor plan missing -> Blocked: reason · Retry', s.text);
  await shot('02-239-blocked');
  await page.uncheck('[data-act="pvplan"]'); await page.waitForTimeout(400);
  await office(); await openListing(H239);
  await page.dblclick('#pvstate [data-act="pvin"]');   // Retry, tapped twice in a hurry
  await page.waitForFunction(() => document.querySelector('#pvstate') && document.querySelector('#pvstate').dataset.state === 'queued', null, { timeout: 10000 });
  s = await pv(); ok(/^Queued · next check \d{1,2}:19/.test(s.text) && /29 photos · No floor plan for this listing/.test(s.text), '239: Retry -> Queued · next check H:19, with the counts', s.text);
  await shot('03-239-queued');
  let j239 = jobsFor(H239); const K239 = PK.keyOf(H239, F239);
  ok(j239.length === 1 && j239[0].Key === K239, '239: one job row, keyed preview|<home>|<folder>', JSON.stringify(j239.map(j => j.Key)));
  ok(todosFor(K239).length === 1 && todosFor(K239)[0][5] === '' && todosFor(K239)[0][1] === 'preview', '239: one To do row, waiting for the builder');
  ok(JSON.parse(j239[0].Manifest).length === 29 && JSON.parse(j239[0].Manifest).every(f => f.id && f.name && f.size && f.modified), '239: manifest saved (file id, name, size, modified time) for all 29');

  // 4. 4242: tapped before a folder is linked -> Blocked: no folder; linked while its upload is still going; the count changes after the tap
  await office(); await openListing(H42);
  r = await eng({ op: 'photosIn', address: H42 }); ok(r.ok && r.state === 'Blocked' && /No Drive folder linked/.test(r.reason), '4242: no folder linked -> Blocked with that reason', JSON.stringify(r));
  await office(); await openListing(H42);
  s = await pv(); ok(s.state === 'blocked' && /Blocked: No Drive folder linked/.test(s.text), '4242: the Office shows it', s && s.text);
  await page.fill('#pvfi-4242-practice-ln', F4242); await page.click('[data-act="pvfolder"]'); await page.waitForSelector('[data-act="pvfolder"][data-save]');
  ok(/10 photos, 2 floor plans/.test(await page.innerText('#sheet')), '4242: floor plans in a "Floor plans" subfolder count as floor plans');
  await page.click('[data-act="pvfolder"][data-save]'); await page.waitForFunction(() => document.querySelector('#pvstate') && document.querySelector('#pvstate').dataset.state === 'linked', null, { timeout: 10000 });
  ok(jobsFor(H42).find(j => /\|none$/.test(j.Key)).State === 'Replaced', '4242: the no-folder job is replaced once a folder is linked');
  await page.click('#pvstate [data-act="pvin"]'); await page.waitForFunction(() => document.querySelector('#pvstate').dataset.state === 'queued', null, { timeout: 10000 });
  const K42 = PK.keyOf(H42, F4242);
  drive({ photos4242: 12 });   // two more photos land after the tap
  await tick(16);
  let j42 = jobsFor(H42).find(j => j.Key === K42);
  ok(j42.State === 'Blocked' && /changed since your tap \(10 photos then, 12 now\)/.test(j42.Reason), '4242: folder changed since the tap -> Blocked (upload still going), never built from half a folder', JSON.stringify(j42 && j42.Reason));
  ok(todosFor(K42).length === 1 && /^Waiting:/.test(todosFor(K42)[0][5]), '4242: its To do row waits (the builder skips it)');
  await office(); await openListing(H42);
  s = await pv(); ok(/Blocked: The folder changed since your tap/.test(s.text) && /Retry/.test(s.text), '4242: the Office shows the reason and Retry', s.text);
  await page.click('#pvstate [data-act="pvin"]'); await page.waitForFunction(() => document.querySelector('#pvstate').dataset.state === 'queued', null, { timeout: 10000 });
  j42 = jobsFor(H42).find(j => j.Key === K42);
  ok(jobsFor(H42).filter(j => j.Key === K42).length === 1 && Number(j42.Photos) === 12 && Number(j42['Floor plans']) === 2 && Number(j42.Other) === 1 && Number(j42.Tries) === 2, '4242: Retry re-queued the same row with the new count (12 photos, 2 floor plans, 1 other)', JSON.stringify(j42 && [j42.Photos, j42['Floor plans'], j42.Tries]));
  ok(todosFor(K42).length === 1 && todosFor(K42)[0][5] === '', '4242: the same To do row is waiting again');

  // 5. Builder: queued -> building -> ready, each from its own folder only
  worker('start');
  await office(); await openListing(H239); s = await pv(); ok(s.state === 'building' && /^Building/.test(s.text), '239: Building shows while the builder works', s.text);
  await shot('04-239-building');
  const fin = worker('finish').finished || [];
  ok(fin.length === 2 && fin.every(x => x[1] === 'ready'), 'both previews built', JSON.stringify(fin.map(x => x.slice(0, 2))));
  const built = {}; fin.forEach(x => { built[x[0]] = x; });
  const site = key => { const url = built[key][2], id = /\/artifacts\/([a-z0-9-]+)\//.exec(url)[1]; return { url, id, dir: path.join(ROOT, 'artifacts', id) }; };
  for (const [home, key, folderFiles, other] of [[H239, K239, f239, f4242.concat(plans4242)], [H42, K42, f4242.concat(plans4242), f239]]) {
    const st = site(key), html = fs.readFileSync(path.join(st.dir, 'index.html'), 'utf8'), rep = JSON.parse(fs.readFileSync(path.join(st.dir, 'build.json'), 'utf8'));
    const mine = new Set(folderFiles.map(f => f.id)), files = fs.readdirSync(path.join(st.dir, 'photos'));
    ok(rep.files.length && rep.files.every(id => mine.has(id)), home + ': the gallery uses only its own folder\'s files');
    ok(!other.some(f => html.includes(require('path').basename(f.name, '.jpg').toLowerCase().replace(/[^a-z0-9]+/g, '-'))), home + ': nothing from the other listing\'s folder is on the page');
    ok(!/homes\.ranchpnw\.com\/photos|og:image/.test(html) && /noindex/.test(html), home + ': private page: no public photo links, noindex');
    ok(files.length === rep.files.length * 2, home + ': only the shown photos are published beside it (' + files.length + ' images)');
  }
  const h239 = fs.readFileSync(path.join(site(K239).dir, 'index.html'), 'utf8'), r239 = JSON.parse(fs.readFileSync(path.join(site(K239).dir, 'build.json'), 'utf8'));
  ok(!/03-239-s-301st-st-003|11-239-s-301st-st-011/.test(h239) && r239.held.length === 2 && r239.photos === 27, '239: 03 and 11 are held back (27 of 29 shown)', JSON.stringify(r239.held));
  ok(/04-239-s-301st-st-004/.test(h239), '239: 04 is no longer skipped');
  ok(!/Floor plans<\/h2>/.test(h239) && r239.no_floor_plan, '239: no floor plan -> no floor-plan section');
  const h42 = fs.readFileSync(path.join(site(K42).dir, 'index.html'), 'utf8'), r42 = JSON.parse(fs.readFileSync(path.join(site(K42).dir, 'build.json'), 'utf8'));
  ok(/Floor plans<\/h2>/.test(h42) && r42.plans === 2 && r42.photos === 12, '4242: 12 photos and a floor-plan section with 2 plans');
  ok(!/Order receipt/i.test(h42), '4242: other files (a receipt) are not in the gallery');
  ok(PK.listing(tabRows('Listings'), H239).Preview === site(K239).url && PK.listing(tabRows('Listings'), H42).Preview === site(K42).url, 'each listing\'s Preview field holds its own private link');
  ok(todosFor(K239)[0][5] === 'Done' && todosFor(K42)[0][5] === 'Done', 'both To do rows are Done');
  if (SHOTS) for (const [n, key] of [['g239', K239], ['g4242', K42]]) { const g = await ctx.newPage(); await g.goto(site(key).url); await g.waitForTimeout(600);
    await g.evaluate(() => document.querySelectorAll('.reveal').forEach(e => e.classList.add('in'))); await g.screenshot({ path: path.join(SHOTS, n + '-top.png') });
    await g.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.55)); await g.waitForTimeout(300); await g.screenshot({ path: path.join(SHOTS, n + '-mid.png') }); await g.close(); }

  // 6. Tapping again after Ready re-queues the same row and rebuilds the SAME preview (one URL)
  await office(); await openListing(H239);
  s = await pv(); ok(s.state === 'ready' && /Ready for review · open/.test(s.text) && /29 photos · No floor plan for this listing · 2 held back for your OK/.test(s.text), '239: Ready for review · open, with the review notes', s.text);
  ok(await page.getAttribute('#pvstate a[href]', 'href') === site(K239).url, '239: open goes to its own preview');
  await shot('05-239-ready');
  await page.click('#pvstate [data-act="pvin"]'); await page.waitForFunction(() => document.querySelector('#pvstate').dataset.state === 'queued', null, { timeout: 10000 });
  worker('all');
  ok(jobsFor(H239).filter(j => j.Key === K239).length === 1 && jobsFor(H239).find(j => j.Key === K239).Preview === site(K239).url && jobsFor(H239).find(j => j.Key === K239).State === 'Ready', '239: second tap -> same row, same preview link, Ready again');
  const pubs = publishes(); ok(new Set(pubs.map(l => l.split(' ')[0])).size === 2 && pubs.length === 3, 'two previews in all (three publishes: the rebuild updated 239\'s own)', pubs.join(' | '));
  ok(tabRows('Preview jobs').length - 1 === 3, 'Preview jobs holds 3 rows: 239, 4242 and 4242\'s replaced no-folder row');

  // 7. A direct second request (two devices at once) still leaves one row
  await eng({ op: 'photosIn', address: H239 }); await eng({ op: 'photosIn', address: H239 });
  ok(jobsFor(H239).length === 1 && todosFor(K239).length === 1, '239: two more taps through the engine: still one job row and one To do row');
  worker('all');

  // 8. After a reload at phone width, each listing shows its own link and status
  await page.reload(); await page.waitForSelector('#listings .lrow');
  const line239 = await page.innerText(`#listings .lrow[data-a="${H239}"]`), line42 = await page.innerText(`#listings .lrow[data-a="${H42}"]`);
  ok(/Preview ready for review/.test(line239) && /Preview ready for review/.test(line42), 'listing rows say "Preview ready for review" after a reload', line239 + ' / ' + line42);
  for (const [home, key] of [[H239, K239], [H42, K42]]) { await openListing(home); ok(await page.getAttribute('#pvstate a[href]', 'href') === site(key).url, home + ': after reload, its own preview link'); await page.click('[data-act="close"]'); }
  await openListing(H42); s = await pv(); ok(/12 photos · 2 floor plans/.test(s.text) && !/No floor plan/.test(s.text), '4242: review shows its floor plans', s.text); await shot('06-4242-ready');
  ok(!(await page.innerText('body')).includes('Start it again'), 'no "Start it again" button anywhere (it queued duplicates)');
  ok(!tabRows('To do').some(r => r[1] === 'launch' && /photo preview/i.test(r[3] || '')), 'the Office queued no launch job for the preview on its own');
  ok(!errs.length, 'the Office threw no errors', errs.join(' | '));

  // 9. claude.ai: the page can't reach the engine, so it queues the same row with no manifest; the engine counts it on its next pass
  const before = jobsFor(H42).find(j => j.Key === K42);
  const all = { values: [] }; all.values = sheet().Listings;
  const q = PK.request(sheet().Listings.map(r => r.map(v => v == null ? '' : String(v))), sheet()['Preview jobs'].map(r => r.map(v => String(v))), H42, '2026-12-03 15:00');
  ok(q.row === before._row && q.values[0] === K42 && Number(q.values[7]) === Number(before.Tries) + 1, 'claude.ai tap: same key, same row, Tries + 1');
  await eng({ op: 'tool', server: 'Google Sheets', name: 'update_values', input: { range: "'Preview jobs'!A" + q.row + ':Q' + q.row, values: [q.values] } });
  await tick(16);
  const after = jobsFor(H42).find(j => j.Key === K42);
  ok(after.State === 'Queued' && JSON.parse(after.Manifest).length === 15 && after.Preview === site(K42).url && jobsFor(H42).filter(j => j.Key === K42).length === 1, 'the engine counted it on its next pass and kept the preview link', JSON.stringify([after.State, after.Preview]));

  // 10. The Desk (office.ranchpnw.com/desk) shows the same states from the same rows
  await eng({ op: 'photosFolder', address: '19917 145th St E', folder: F19917, save: true });
  const desk = await ctx.newPage(), derrs = []; desk.on('pageerror', e => derrs.push(String(e)));
  await desk.goto(BASE + '/desk/#desk'); await desk.waitForSelector('#preview', { timeout: 20000 }).catch(() => { });
  let dt = await desk.$eval('#preview', el => ({ state: el.dataset.state, text: el.innerText })).catch(() => null);
  ok(dt && dt.state === 'linked' && /Photos are in Drive/.test(dt.text), 'Desk: folder linked, with the same Photos are in Drive button', JSON.stringify(dt));
  if (dt) { await desk.click('#preview [data-act="preview-in"]'); await desk.waitForFunction(() => document.querySelector('#preview') && document.querySelector('#preview').dataset.state === 'queued', null, { timeout: 10000 }).catch(() => { });
    dt = await desk.$eval('#preview', el => ({ state: el.dataset.state, text: el.innerText })).catch(() => null);
    ok(dt && /Queued · next check \d{1,2}:19/.test(dt.text) && /5 photos · No floor plan for this listing/.test(dt.text), 'Desk: tap -> Queued · next check H:19 (same words as the Office)', JSON.stringify(dt)); }
  await page.bringToFront(); await page.reload(); await page.waitForSelector('#listings .lrow'); await openListing('19917 145th St E');
  ok((await pv()).text.split('\n')[0] === (dt && dt.text.split('\n')[1]), 'Office and Desk say the same thing for 19917', (await pv()).text + ' / ' + (dt && dt.text));
  ok(!derrs.length, 'the Desk threw no errors', derrs.join(' | '));

  // 11. Nothing went out, and no photo entered the repository
  const log = await (await fetch(BASE + '/__practice/log')).json();
  ok(!log.mail.length && !log.drafts.length, 'nothing was emailed or drafted (seller sharing stays Chris\'s step)');
  const tracked = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: REPO, encoding: 'utf8' }).stdout;
  ok(!/\.(webp|jpe?g|png)$/m.test(tracked.split('\n').filter(l => /preview|artifacts/.test(l)).join('\n')), 'no preview photos were written into the repository');
  await browser.close(); finish();
})().catch(e => { ok(false, 'the check ran to the end', e && e.stack); finish(); });
function finish() { try { server.kill(); } catch (e) { } if (!KEEP) fs.rmSync(TMP, { recursive: true, force: true }); else console.log('kept: ' + TMP);
  console.log(fails ? `Preview release check: ${fails} failed` : 'Preview release check: all passed'); process.exit(fails ? 1 : 0); }
