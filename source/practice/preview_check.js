// Release check: "Photos are in Drive" -> the sellers' gallery (shareable, unlisted) and their portal (private), end to end, on
// practice data (Chris, Dec 3, 2026). The real engine (Code.gs) on the practice Sheet and a pretend Drive, the built Office, Desk and
// seller portal in a real browser at phone size, and the job's steps (preview_worker.js, listing-launch.md) with the real gallery builder
// (drive_preview.py), publisher (gallery_publish.py) and private-pages check (private_paths.py). Two listings, two folders:
// 239 S 301st St (29 photos, no floor plan, 03 and 11 held back: 27 in the gallery) and 4242 Practice Ln E (12 photos + 2 floor plans
// in a "Floor plans" subfolder). Nothing here reaches Google, Drive, Gmail, GitHub or claude.ai, and nothing is written into this repo.
//   node source/practice/preview_check.js [--keep] [--shots DIR]
// Prints ok / FAIL per line; exits 1 on any FAIL. ship.sh runs it before every ship (rule 24/25).
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { spawn, spawnSync } = require('child_process');
const REPO = path.resolve(__dirname, '../..'), args = process.argv.slice(2), KEEP = args.includes('--keep'), SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : '';
let chromium; try { ({ chromium } = require('playwright')); } catch (e) { try { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); } catch (e2) { console.log('FAIL  Playwright (Node) is not installed here: the release check cannot run'); process.exit(1); } }
const PK = require('../app/src/preview.js');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-check-')), ROOT = path.join(TMP, 'site'), KEY = 'practice-office-key-123', WKEY = 'practice-preview-worker-key-123', PORT = 8790 + Math.floor(Math.random() * 100);
const BASE = 'http://localhost:' + PORT, ENGINE = BASE + '/engine';
let fails = 0, r; const ok = (cond, what, more) => { console.log((cond ? 'ok    ' : 'FAIL  ') + what + (more && !cond ? ' :: ' + more : '')); if (!cond) fails++; return cond; };
const repoStatus = () => spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: REPO, encoding: 'utf8' }).stdout;
const REPO_BEFORE = repoStatus();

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
function writeJson(p, o) { fs.writeFileSync(p, JSON.stringify(o)); return p; }
const py = spawnSync('python3', ['-c', `
import json, sys
from PIL import Image, ImageDraw
for fid, label, color in json.load(open(sys.argv[1])):
    im = Image.new('RGB', (1200, 800), color); d = ImageDraw.Draw(im)
    d.rectangle([40, 40, 1160, 760], outline='#111111', width=6); d.text((80, 360), label, fill='#111111' if color == '#ffffff' else '#ffffff')
    im.save(sys.argv[2] + '/' + fid + '.jpg', quality=70)
`, writeJson(path.join(TMP, 'imgs.json'), imgs), IMAGES], { encoding: 'utf8' });
if (py.status !== 0) { console.log('FAIL  could not make the practice photos: ' + py.stderr); process.exit(1); }
for (const f of f239.concat(f4242, plans4242)) f.size = fs.statSync(path.join(IMAGES, f.id + '.jpg')).size;   // Drive reports each file's real size
drive({ photos4242: 10 });

// the practice Sheet: the rehearsal's fictional data plus 239 (as on Dec 3) and a 19917 row for the Desk. The Sellers tab is shaped like
// Chris's: a "Phone" column he added after the known ones and no "Access" column yet (the engine adds it after Phone); 239's row
// already exists with the sellers' made-up names, a practice email and a 555 phone but no code; 4242 has no row (Chris adds the names).
const FX = require('./fixture'), data = FX.data();
data.Listings.push(['239 S 301st St', 'Federal Way', '', 'Preparing', 'Practice Sellers', 'https://homes.ranchpnw.com/239', '', '', '', ''], ['19917 145th St E', 'Bonney Lake', 775000, 'Preparing', 'Practice Sellers', '', '', '', '', '']);
data.Listings[1][7] = '';   // 4242 has no portal code yet
if (data.Sellers[0].length !== 10) { console.log('FAIL  the fixture\'s Sellers header changed'); process.exit(1); }
const PHONE239 = '(253) 555-0142';
data.Sellers = [data.Sellers[0].concat(['Phone']), data.Sellers[2].concat(['']), ['', 'Pat and Lee Practice', '239 S 301st St, Federal Way, WA 98003', '239', '', 'Preparing', '', '', 'sellers239@example.invalid', '', PHONE239]];
data['Photo shoots'] = [['Key', 'Address', 'Status', 'Order', 'Package', 'Total', 'Ordered', 'Ready', 'Download page', 'Photos', 'Updated', 'Appointment'],
  ['239 s 301st', '239 S 301st St', 'Ready', '3258441', 'Essentials', '', '2026-11-28', new Date(Date.now() - 864e5).toISOString().slice(0, 10), '', 29, '', ''],
  ['4242 practice ln', FX.HOME, 'Ready', 'P1', 'Essentials', '', '2026-11-28', new Date(Date.now() - 864e5).toISOString().slice(0, 10), '', 14, '', '']];
data['Hub done'] = [['When', 'Id', 'How', 'Subject']];
const STATE = writeJson(path.join(TMP, 'sheet.json'), data);
const sheet = () => JSON.parse(fs.readFileSync(STATE, 'utf8'));
const tabRows = n => (sheet()[n] || []).map(r => r.map(v => v == null ? '' : String(v)));
const sellersFor = home => PK.table(tabRows('Sellers')).filter(s => PK.sk(s.Home) === PK.sk(home));
const idOf = home => PK.listing(tabRows('Listings'), home)['Listing ID'];

// ---------- the practice site: a git repo like this one, with the listing files (239 without its approval record) ----------
fs.mkdirSync(path.join(ROOT, 'office'), { recursive: true }); fs.mkdirSync(path.join(ROOT, 'source/listings'), { recursive: true }); fs.mkdirSync(path.join(ROOT, 'artifacts'));
const L239 = JSON.parse(fs.readFileSync(path.join(REPO, 'source/listings/239.json'), 'utf8')); delete L239.gallery_approved;
fs.writeFileSync(path.join(ROOT, 'source/listings/239.json'), JSON.stringify(L239, null, 1) + '\n');
fs.copyFileSync(path.join(__dirname, 'listings/4242.json'), path.join(ROOT, 'source/listings/4242.json'));
fs.cpSync(path.join(REPO, 'brand'), path.join(ROOT, 'brand'), { recursive: true });
const git = (...a) => spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' });
git('init', '-q'); git('add', 'source', 'brand'); git('-c', 'user.name=Practice', '-c', 'user.email=practice@example.invalid', 'commit', '-q', '-m', 'practice site');
let b = spawnSync('python3', [path.join(REPO, 'source/office/inject_sites.py'), path.join(REPO, 'source/office/index.html'), path.join(REPO, 'source/office/sites.json'), path.join(ROOT, 'office/index.html')], { encoding: 'utf8' });
if (!ok(b.status === 0, 'the Office builds', b.stderr)) process.exit(1);
fs.writeFileSync(path.join(ROOT, 'office/index.html'), fs.readFileSync(path.join(ROOT, 'office/index.html'), 'utf8').replace('__MY_EMAILS__', '[]'));
ok(!/__PREVIEW_KIT__/.test(fs.readFileSync(path.join(ROOT, 'office/index.html'), 'utf8')) && /var PreviewKit/.test(fs.readFileSync(path.join(ROOT, 'office/index.html'), 'utf8')), 'the Office carries the shared status (preview.js)');
const APP = path.join(TMP, 'app'); fs.cpSync(path.join(REPO, 'source/app'), APP, { recursive: true });
b = spawnSync('python3', ['build.py', 'https://claude.ai/artifact/practice-desk'], { cwd: APP, encoding: 'utf8' });
ok(b.status === 0, 'the Desk builds', b.stderr);
fs.mkdirSync(path.join(APP, 'photos'), { recursive: true }); fs.mkdirSync(path.join(APP, 'thumbs'), { recursive: true });
b = spawnSync('python3', ['build_office.py', ROOT], { cwd: APP, encoding: 'utf8' });
ok(b.status === 0 && fs.existsSync(path.join(ROOT, 'desk/index.html')), 'the office.ranchpnw.com Desk builds', b.stderr);
ok(/var PreviewKit/.test(fs.readFileSync(path.join(ROOT, 'desk/index.html'), 'utf8')), 'the Desk carries the same status (preview.js)');
b = spawnSync('python3', [path.join(REPO, 'source/public-site/build_sellers.py'), '--out', ROOT], { encoding: 'utf8' });
ok(b.status === 0 && /id="yourphotos"|yourphotos/.test(fs.readFileSync(path.join(ROOT, 'sellers.html'), 'utf8')), 'the seller portal builds, with its Your photos card', b.stderr);

// ---------- the practice engine ----------
const server = spawn('node', [path.join(__dirname, 'server.js'), '--root', ROOT, '--state', STATE, '--drive', DRIVE, '--office-key', KEY, '--worker-key', WKEY, '--port', String(PORT)], { stdio: ['ignore', 'pipe', 'pipe'] });
let serverLog = ''; server.stdout.on('data', d => serverLog += d); server.stderr.on('data', d => serverLog += d);
const eng = async body => (await (await fetch(ENGINE, { method: 'POST', body: JSON.stringify(Object.assign({ type: 'office', key: KEY }, body)) })).json());
const tick = async (min) => { await fetch(BASE + '/__practice/ripple?preview=1' + (min ? '&clock=' + min : '')); };
// the job (listing-launch.md, "Photos are in Drive"), as preview_worker.js runs it: claims through the engine's fence, phase build or publish
const worker = (phase, hooks) => require('./preview_worker.js').makeWorker({ engine: ENGINE, key: WKEY, drive: DRIVE, images: IMAGES, root: ROOT,
  listings: path.join(ROOT, 'source/listings'), origin: BASE, hooks: hooks || {} }).run(phase);
const jobsFor = home => PK.table(tabRows('Preview jobs')).filter(j => PK.sk(j.Home) === PK.sk(home));
const todosFor = key => tabRows('To do').filter(x => x[4] === key);
const galleries = () => fs.existsSync(path.join(ROOT, 'preview')) ? fs.readdirSync(path.join(ROOT, 'preview')) : [];
const slugsIn = html => [...new Set([...html.matchAll(/data-s="([^"]+)"/g)].map(m => m[1]))];
const CONTACT = /Pat and Lee|Sam and Alex|555-0142|2535550142|sellers239@example|sam@example|alex@example/, leak = t => { const m = CONTACT.exec(t); return m ? '…' + t.slice(Math.max(0, m.index - 160), m.index + 40) : ''; };
const STORED = () => { const o = {}; for (const st of [localStorage, sessionStorage]) for (let i = 0; i < st.length; i++) o[st.key(i)] = st.getItem(st.key(i)); return JSON.stringify(o); };
const portalApi = async code => (await (await fetch(ENGINE + '?api=seller&code=' + encodeURIComponent(code))).json());

(async () => {
  for (let i = 0; i < 50 && !/practice:/.test(serverLog); i++) await new Promise(res => setTimeout(res, 100));
  if (!ok(/practice:/.test(serverLog), 'the practice engine starts', serverLog)) return finish();
  await tick();   // the engine's first pass only records what's there
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(k => { try { localStorage.setItem('ranch.officeKey', k); } catch (e) { } }, KEY);
  const page = await ctx.newPage(), errs = []; page.on('pageerror', e => errs.push(String(e)));
  const office = async () => { await page.goto(BASE + '/office/'); await page.waitForSelector('#listings .lrow', { timeout: 20000 }).catch(e => { throw new Error(e.message + ' :: page errors: ' + errs.join(' | ')); }); };
  const openListing = async a => { await page.click(`#listings .lrow[data-a="${a}"]`); await page.waitForSelector('#sheet .card h3'); };
  const state = async () => page.$eval('#pvstate', el => ({ state: el.dataset.state, text: el.innerText })).catch(() => null);
  const portalState = async () => page.$eval('#pvportal', el => ({ state: el.dataset.state, text: el.innerText })).catch(() => null);
  const pv = async () => { await page.waitForTimeout(150); return state(); };
  const waitState = (sel, st) => page.waitForFunction(([s, w]) => document.querySelector(s) && document.querySelector(s).dataset.state === w, [sel, st], { timeout: 10000 });
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: false }); } };
  const H239 = '239 S 301st St', H42 = FX.HOME;

  // 1. Link 239's folder: the engine opens it and names it before anything is saved
  await office(); await openListing(H239);
  let s = await pv(); ok(s && s.state === 'none' && /No Drive folder linked/.test(s.text), '239: no folder yet says so', JSON.stringify(s));
  await page.fill('#pvfi-239-s-301st', 'https://drive.google.com/drive/folders/' + F239 + '?usp=sharing');
  await page.click('[data-act="pvfolder"]'); await page.waitForSelector('[data-act="pvfolder"][data-save]');
  ok(/Found 239 S 301st St · Rainier delivery: 29 photos, no floor plan/.test(await page.innerText('#sheet')), '239: the engine names the folder and counts it before saving');
  ok(!PK.listing(tabRows('Listings'), H239)['Photos folder'], '239: nothing saved until Chris confirms');
  await page.click('[data-act="pvfolder"][data-save]'); await waitState('#pvstate', 'linked');
  ok(PK.listing(tabRows('Listings'), H239)['Photos folder'] === F239, '239: the folder id is on the listing (Listings "Photos folder")');

  // 2. Drive has no "upload finished" event: two quiet looks 15+ minutes apart make a suggestion, never a start
  await tick(); await tick(16);
  const fr = PK.table(tabRows('Photo folders')).find(x => x['Listing ID'] === idOf(H239));
  ok(fr && fr['Looks finished'] === 'Yes' && Number(fr.Delivered) === 29, '239: steady for 15+ minutes and at the delivered count: looks finished', JSON.stringify(fr));
  ok(jobsFor(H239).length === 0, '239: looking finished starts nothing by itself');
  await office(); await openListing(H239);
  ok(/Looks finished: 29 photos, no change in \d+ min\. Tap Photos are in Drive/.test(await page.innerText('#pvstate')), '239: the Office suggests the tap');

  // 3. Floor plan required and none in the folder: Blocked with a reason and Retry. Then not required: Retry re-queues the same row
  await page.check('[data-act="pvplan"]'); await page.waitForTimeout(400);
  await office(); await openListing(H239);
  await page.click('#pvstate [data-act="pvin"]'); await waitState('#pvstate', 'blocked');
  s = await pv(); ok(/Blocked: A floor plan is required/.test(s.text) && /Retry/.test(s.text), '239: required floor plan missing -> Blocked: reason · Retry', s.text);
  await page.uncheck('[data-act="pvplan"]'); await page.waitForTimeout(400);
  await office(); await openListing(H239);
  await page.dblclick('#pvstate [data-act="pvin"]');   // Retry, tapped twice in a hurry
  await waitState('#pvstate', 'queued');
  s = await pv(); ok(/Queued · next check \d{1,2}:19/.test(s.text) && /29 photos · No floor plan for this listing/.test(s.text), '239: Retry -> Queued · next check H:19, with the counts', s.text);
  const j239 = jobsFor(H239), K239 = PK.keyOf(idOf(H239), F239);
  ok(/^L-[A-Z0-9]{10}$/.test(idOf(H239)) && idOf(H239) !== idOf(H42) && j239.length === 1 && j239[0].Key === K239 && j239[0]['Listing ID'] === idOf(H239), '239: one job row, keyed preview|<listing id>|<folder>', JSON.stringify(j239.map(j => j.Key)));
  ok(todosFor(K239).length === 1 && todosFor(K239)[0][5] === '' && todosFor(K239)[0][1] === 'preview', '239: one To do row, waiting for the job');
  ok(JSON.parse(j239[0].Manifest).length === 29, '239: manifest saved for all 29');
  // the portal was prepared on the same tap: one Sellers row, a strong code, Access Off
  let s239 = sellersFor(H239);
  ok(s239.length === 1 && /^[A-Z]{1,2}-[A-HJ-NP-Z2-9]{10}$/.test(s239[0].Code) && s239[0].Access === 'Off', '239: one Sellers row with a strong code and Access Off', JSON.stringify(s239.map(x => [x.Code, x.Access])));
  ok(PK.listing(tabRows('Listings'), H239)['Portal code'] === s239[0].Code, '239: the listing\'s Portal code is the same code');
  let p = await portalState(); ok(p && p.state === 'ready' && p.text.includes('Ready for review · code ' + s239[0].Code), '239: portal Ready for review, code shown to Chris', p && p.text);
  ok(sellersFor('77 Other Home Rd')[0].Access === 'On', 'another home\'s portal stays as it was (Access On)');
  { const hd = tabRows('Sellers')[0]; ok(hd.indexOf('Phone') === 10 && hd.indexOf('Access') === 11 && s239[0].Phone === PHONE239 && s239[0].Sellers === 'Pat and Lee Practice' && s239[0].Status === 'Preparing',
      '239: the row that already existed (no code, a Phone column after the known ones) got its code; Access went after Phone; nothing shifted', JSON.stringify([hd, s239[0]])); }
  ok(await page.innerText('#pvportal #pvcontact').catch(() => '') === 'Pat and Lee Practice · ' + PHONE239 && await page.getAttribute('#pvportal a.pv-tel', 'href').catch(() => '') === 'tel:+12535550142', '239: the Office shows the sellers\' names and phone (Chris only)');

  // 4. 4242: tapped before a folder is linked -> Blocked: no folder; linked while its upload is still going; the count changes after the tap
  r = await eng({ op: 'photosIn', address: H42 }); ok(r.ok && r.state === 'Blocked' && /No Drive folder linked/.test(r.reason), '4242: no folder linked -> Blocked with that reason', JSON.stringify(r));
  ok(r.portal === 'Blocked' && /names and emails/.test(r.portalReason), '4242: no sellers\' names or emails -> portal Blocked with that reason', JSON.stringify(r));
  await office(); await openListing(H42);
  s = await pv(); ok(s.state === 'blocked' && /Blocked: No Drive folder linked/.test(s.text), '4242: the Office shows it', s && s.text);
  p = await portalState(); ok(p.state === 'blocked' && /Blocked: Needs the sellers’ names and emails/.test(p.text), '4242: the Office shows the portal\'s reason', p && p.text);
  await page.fill('#pvfi-4242-practice-ln', F4242); await page.click('[data-act="pvfolder"]'); await page.waitForSelector('[data-act="pvfolder"][data-save]');
  ok(/10 photos, 2 floor plans/.test(await page.innerText('#sheet')), '4242: floor plans in a "Floor plans" subfolder count as floor plans');
  await page.click('[data-act="pvfolder"][data-save]'); await waitState('#pvstate', 'linked');
  ok(jobsFor(H42).find(j => /\|none$/.test(j.Key)).State === 'Replaced', '4242: the no-folder job is replaced once a folder is linked');
  await page.click('#pvstate [data-act="pvin"]'); await waitState('#pvstate', 'queued');
  const K42 = PK.keyOf(idOf(H42), F4242);
  drive({ photos4242: 12 });   // two more photos land after the tap
  await tick(16);
  let j42 = jobsFor(H42).find(j => j.Key === K42);
  ok(j42.State === 'Blocked' && /changed since your tap \(10 photos then, 12 now\)/.test(j42.Reason), '4242: folder changed since the tap -> Blocked, never built from half a folder', JSON.stringify(j42 && j42.Reason));
  await office(); await openListing(H42);
  s = await pv(); ok(/Blocked: The folder changed since your tap/.test(s.text) && /Retry/.test(s.text), '4242: the Office shows the reason and Retry', s.text);
  await page.click('#pvstate [data-act="pvin"]'); await waitState('#pvstate', 'queued');
  j42 = jobsFor(H42).find(j => j.Key === K42);
  ok(jobsFor(H42).filter(j => j.Key === K42).length === 1 && Number(j42.Photos) === 12 && Number(j42['Floor plans']) === 2 && Number(j42.Tries) === 2, '4242: Retry re-queued the same row with the new count', JSON.stringify(j42 && [j42.Photos, j42['Floor plans'], j42.Tries]));
  // Chris adds the sellers' names and emails in the Office: one Sellers row, Ready for review, Access Off
  await page.fill('#pvpn-4242-practice-ln', 'Sam and Alex Practice'); await page.fill('#pvpe-4242-practice-ln', 'sam@example.invalid, alex@example.invalid');
  await page.click('[data-act="pvpeople"]'); await waitState('#pvportal', 'ready');
  let s42 = sellersFor(H42);
  ok(s42.length === 1 && /^SA-[A-HJ-NP-Z2-9]{10}$/.test(s42[0].Code) && s42[0].Access === 'Off', '4242: the names make one Sellers row, a strong code, Access Off', JSON.stringify(s42.map(x => [x.Code, x.Access])));
  ok(!(await page.innerText('#sheet')).includes('alex@example.invalid') && !/sam@example|alex@example|sellers239@example/.test(await page.evaluate(() => JSON.stringify(Object.assign({}, localStorage)))), 'the sellers\' emails never show on screen or stay on the device');
  await eng({ op: 'photosIn', address: H42, retry: true }); await eng({ op: 'photosIn', address: H239 });   // more taps, Retry included
  ok(sellersFor(H42).length === 1 && sellersFor(H239).length === 1 && sellersFor(H42)[0].Code === s42[0].Code && sellersFor(H239)[0].Code === s239[0].Code, 'more taps: still one Sellers row per listing, the same codes');
  ok(jobsFor(H239).length === 1 && todosFor(K239).length === 1 && jobsFor(H42).filter(j => j.Key === K42).length === 1, 'more taps: still one job row and one To do row per listing');

  // 5. The job builds both: Ready for review. Nothing is live, and both portals stay closed, until Chris approves
  let during = null;
  const fin = await worker('build', { built: async job => { if (!during && job.key === K239) { await office(); await openListing(H239); during = await pv(); } } });
  ok(during && during.state === 'building' && /Building/.test(during.text), '239: Building shows while the job works', JSON.stringify(during));
  ok(fin.length === 2 && fin.every(x => x[1] === 'ready'), 'both galleries built and ready for review', JSON.stringify(fin.map(x => x.slice(0, 2))) + ' ' + JSON.stringify(PK.table(tabRows('Preview jobs')).map(j => [j.State, j.Reason])));
  const built = {}; fin.forEach(x => { built[x[0]] = x; });
  const rev = key => { const url = built[key][2], m = /\/artifacts\/([a-z0-9-]+)\/(g\d+)\//.exec(url); return { url, id: m[1], dir: path.join(ROOT, 'artifacts', m[1], m[2]), rep: built[key][3] }; };
  const setDir = (base, rep) => path.join(base, 'photos', rep.key, rep.set);
  for (const [home, key, mine, other] of [[H239, K239, f239, f4242.concat(plans4242)], [H42, K42, f4242.concat(plans4242), f239]]) {
    const rv = rev(key), html = fs.readFileSync(path.join(rv.dir, 'index.html'), 'utf8'), ids = new Set(mine.map(f => f.id));
    ok(rv.rep.files.length && rv.rep.files.every(id => ids.has(id)), home + ': the gallery uses only its own folder\'s files');
    const otherSlugs = other.map(f => f.name.replace(/\.[a-z]+$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '-'));
    ok(!otherSlugs.some(sl => html.includes(sl)), home + ': nothing from the other listing\'s folder is in it');
    ok(/noindex/.test(html), home + ': noindex');
  }
  const r239 = rev(K239).rep, h239 = fs.readFileSync(path.join(rev(K239).dir, 'index.html'), 'utf8');
  ok(r239.photos === 27 && r239.included.length === 27 && !r239.included.some(x => /^(03|11)-/.test(x.slug)) && r239.included.every(x => x.id && /^[a-f0-9]{64}$/.test(x.sha256)) && !/03-239-s-301st-st-003|11-239-s-301st-st-011/.test(h239), '239: 27 photos in the gallery, no 03 and no 11', JSON.stringify(r239.held));
  ok(fs.readdirSync(setDir(rev(K239).dir, r239)).filter(n => /^(03|11)-/.test(n)).length === 0, '239: 03 and 11 were never sized');
  ok(!/Floor plans<\/h2>|Floor plans<\/span>/.test(h239) && r239.no_floor_plan, '239: no floor plans -> no floor-plan section or stat');
  ok(r239.token === '24df63c16d' && r239.live_url === BASE + '/preview/239-24df63c16d.html', '239: the gallery keeps its token (the link on main)');
  const r42 = rev(K42).rep, h42 = fs.readFileSync(path.join(rev(K42).dir, 'index.html'), 'utf8');
  ok(/Floor plans<\/h2>/.test(h42) && r42.plans === 2 && r42.photos === 12, '4242: 12 photos and a floor-plan section with 2 plans');
  ok(!/Order receipt/i.test(h42), '4242: other files (a receipt) are not in it');
  ok(!galleries().length && !fs.existsSync(path.join(ROOT, 'photos')), 'nothing is live before Chris approves: no gallery page or photo in the site', galleries().join(','));
  ok(!PK.listing(tabRows('Listings'), H239).Gallery && !PK.listing(tabRows('Listings'), H42).Gallery, 'no Gallery link on either listing yet');
  ok((await fetch(r239.live_url)).status === 404, '239: its future link opens nothing yet');
  ok(sellersFor(H239)[0].Access === 'Off' && sellersFor(H42)[0].Access === 'Off', 'both portals: Access Off');

  // 6. "What will be shared", in the Office
  await office(); await openListing(H239);
  s = await pv(); ok(s.state === 'ready' && /Ready for review/.test(s.text), '239: Gallery · Ready for review', s.text);
  const share = await page.innerText('#pvshare');
  ok(/What will be shared/.test(share) && /27 photos, no floor plan: 29, 28, 27/.test(share) && (share.split('\n')[1].split(':')[1].match(/\b\d\d\b/g) || []).length === 27 && !/\b03\b|\b11\b/.test(share.split('\n')[1] || ''), '239: What will be shared: 27 photos and the list, opening on 29', share);
  { const em = await page.$$eval('#pvemail', els => els.map(e => [e.dataset.open, !!e.querySelector('[data-act="pvmail"]'), (e.querySelector('textarea') || {}).value || '']));
    ok(em.length === 1 && em[0][0] === '0' && !em[0][1] && /^Hi Pat and Lee,/.test(em[0][2]), '239: the sellers\' email is prepared for review with the gallery; it can\'t be opened to send until the gallery is live', JSON.stringify(em)); }
  ok(/2 photos held back for your OK/.test(share), '239: says what is held back, without details', share);
  ok(await page.innerText('#pvforward') === 'Anyone who receives this link can open and forward it. No sign-in.', '239: the forward warning, word for word');
  ok(await page.innerText('#pvurl') === r239.live_url, '239: the exact link it will have');
  ok(await page.getAttribute('#pvstate a.pv-review', 'href') === rev(K239).url, '239: the private review copy opens from here');
  await shot('01-239-review');

  // 7. A second tap after Ready: the same row, the same review copy, the same gallery link (token); Ready again
  const gen1 = Number(jobsFor(H239)[0].Generation);
  await page.click('#pvstate [data-act="pvin"]'); await waitState('#pvstate', 'queued');
  const rebuilt1 = await worker('all');
  const again = jobsFor(H239).find(j => j.Key === K239);
  ok(rebuilt1.length === 1 && jobsFor(H239).length === 1 && again.State === 'Ready' && Number(again.Generation) === gen1 + 1 && again.Review !== rev(K239).url && /\/g\d+\/$/.test(again.Review) && again.Gallery === r239.live_url && !again.Approved,
    '239: second tap -> one row, a new generation with its own review copy, the same gallery link, Ready again (still not approved)', JSON.stringify([gen1, again.Generation, again.Review]));
  built[K239] = rebuilt1[0];

  // 8. The approvals, as Chris taps them in the Office (each takes a second tap), then the next job run publishes
  for (const [home, key] of [[H239, K239], [H42, K42]]) {
    await office(); await openListing(home);
    await page.click('#pvstate [data-act="pvpub"]'); await page.waitForSelector('#pvstate [data-act="pvpub"]');
    ok(/Tap again to publish/.test(await page.innerText('#pvstate')) && jobsFor(home).find(j => j.Key === key).State === 'Ready', home + ': one tap only asks again');
    await page.click('#pvstate [data-act="pvpub"]'); await waitState('#pvstate', 'publishing');
    const jj = jobsFor(home).find(j => j.Key === key);
    ok(/^Chris · \d{4}-\d\d-\d\d \d\d:\d\d$/.test(jj.Approved) && /Approved, publishing/.test((await pv()).text), home + ': Publish gallery records who and when', jj.Approved);
    ok(sellersFor(home)[0].Access === 'Off', home + ': publishing the gallery leaves the portal closed');
    await page.click('#pvportal [data-act="pvaccess"]'); await page.waitForSelector('#pvportal [data-act="pvaccess"]'); await page.click('#pvportal [data-act="pvaccess"]'); await waitState('#pvportal', 'on');
    ok(sellersFor(home)[0].Access === 'On' && /^Chris · /.test(jobsFor(home).find(j => j.Key === key)['Access approved']), home + ': Enable seller access turns it On and records who and when');
  }
  const pub = await worker('publish');
  ok(pub.length === 2 && pub.every(x => x[1] === 'live'), 'both galleries published after approval', JSON.stringify(pub.map(x => x.slice(0, 2))));
  ok(galleries().sort().join(',') === ['239-24df63c16d.html', '4242-' + r42.token + '.html'].sort().join(','), 'one gallery page per listing, each with its one token', galleries().join(','));
  const live239 = fs.readFileSync(path.join(ROOT, 'preview/239-24df63c16d.html'), 'utf8'), main239 = fs.readFileSync(path.join(REPO, 'preview/239-24df63c16d.html'), 'utf8');
  ok(JSON.stringify(slugsIn(live239).sort()) === JSON.stringify(slugsIn(main239).sort()) && slugsIn(live239).length === 27, '239: the published gallery has the same 27 photos as the one on main');
  const setOf = rep => '/photos/' + rep.key + '/' + rep.set + '/';
  const rebuilt = spawnSync('python3', [path.join(REPO, 'source/public-site/photo_preview.py'), '239', '--out', path.join(TMP, 'rebuilt')], { encoding: 'utf8' });
  ok(rebuilt.status === 0 && live239.split(BASE).join('https://homes.ranchpnw.com').split(setOf(r239)).join('/photos/239/') === fs.readFileSync(path.join(TMP, 'rebuilt/preview/239-24df63c16d.html'), 'utf8'), '239: from Drive, the same page photo_preview.py builds from the site\'s photos');
  ok(/<header class="hero" data-open="29-239-s-301st-st-029"/.test(live239) && /order=\['29-239-s-301st-st-029'\]/.test(live239), '239: opens on the front exterior (29): the hero and viewer photo 1');
  // The standard seller-gallery template (Chris, Dec 3, 2026; the 239 gallery): the front exterior opens it and is viewer photo 1, his
  // signature image sits under the note, and a listing with no floor plans has no floor-plan section or stat (one with plans has both)
  const live42 = fs.readFileSync(path.join(ROOT, 'preview', '4242-' + r42.token + '.html'), 'utf8'), sigTag = '<img src="/brand/chris-ranch-signature-v2.png" alt="Chris" width="190" height="63">';
  const noteThenSig = h => { const b = h.indexOf('<div class="body">'), g = h.indexOf('<div class="sig">' + sigTag); return b >= 0 && g > b && h.slice(b, g).includes('<p>'); };
  ok(noteThenSig(live239) && noteThenSig(live42) && fs.existsSync(path.join(ROOT, 'brand/chris-ranch-signature-v2.png')), 'template: Chris\'s signature image under the note, on both galleries');
  ok(!/id="plans"|Floor plans<\/span>/.test(live239) && /id="plans"/.test(live42) && /<span>Floor plans<\/span>/.test(live42), 'template: no floor-plan section or stat without plans (239); both with plans (4242)');
  { const first = (/<header class="hero" data-open="([^"]+)"/.exec(live42) || [])[1], ord = (/order=\['([^']+)'\]/.exec(live42) || [])[1];
    ok(first && first === ord, 'template: 4242 (no front group) opens on its first photo and it is viewer photo 1 too', first + ' / ' + ord); }
  const L239now = JSON.parse(fs.readFileSync(path.join(ROOT, 'source/listings/239.json'), 'utf8')), L42now = JSON.parse(fs.readFileSync(path.join(ROOT, 'source/listings/4242.json'), 'utf8'));
  ok(L239now.preview_token === '24df63c16d' && L239now.gallery_approved && L239now.gallery_approved.by === 'Chris' && L42now.preview_token === r42.token && L42now.gallery_approved, 'each listing file holds its token and Chris\'s approval record');
  const guard = spawnSync('python3', [path.join(REPO, 'source/checks/private_paths.py'), ROOT], { encoding: 'utf8' });
  ok(guard.status === 0, 'the private-pages check passes both approved galleries', guard.stdout);
  ok(fs.readdirSync(path.join(ROOT, 'photos/239')).every(n => /^s[a-f0-9]{12}$/.test(n)) && !fs.readdirSync(setDir(ROOT, r239)).some(n => /^(03|11)-/.test(n)), '239: 03 and 11 never reached the site (its photos are in the folder of the exact set Chris reviewed)');
  ok(PK.listing(tabRows('Listings'), H239).Gallery === r239.live_url && PK.listing(tabRows('Listings'), H42).Gallery === r42.live_url, 'each listing\'s Gallery link is its own, written once Live');
  // the private-pages check refuses an unapproved gallery and anything under plan/
  fs.mkdirSync(path.join(ROOT, 'plan'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'plan/239-cma.html'), 'x'); fs.writeFileSync(path.join(ROOT, 'preview/19917-0123456789.html'), 'x');
  git('add', 'plan', 'preview');
  const g2 = spawnSync('python3', [path.join(REPO, 'source/checks/private_paths.py'), ROOT], { encoding: 'utf8' });
  ok(g2.status === 1 && /plan\/239-cma\.html/.test(g2.stdout) && /preview\/19917-0123456789\.html/.test(g2.stdout) && !/239-24df63c16d/.test(g2.stdout), 'the private-pages check refuses plan/ and an unapproved gallery, and passes the approved ones', g2.stdout);
  git('rm', '-q', '--cached', 'plan/239-cma.html', 'preview/19917-0123456789.html'); fs.rmSync(path.join(ROOT, 'plan'), { recursive: true }); fs.rmSync(path.join(ROOT, 'preview/19917-0123456789.html'));

  // 9. Both links on the right listing, in the Office and the Desk, after a refresh at phone size
  await page.reload(); await page.waitForSelector('#listings .lrow');
  for (const [home, rep] of [[H239, r239], [H42, r42]]) {
    { await page.waitForFunction(h => { const el = document.querySelector(`#listings .lrow[data-a="${h}"]`); return el && /gallery live · portal on/.test(el.innerText); }, home, { timeout: 20000 }).catch(() => { });   // the fresh read, after the cached one
    const rt = await page.innerText(`#listings .lrow[data-a="${home}"]`); ok(/gallery live · portal on/.test(rt), home + ': the listing row says gallery live · portal on', rt + ' | job ' + JSON.stringify(jobsFor(home)) + ' | listing ' + JSON.stringify(PK.listing(tabRows('Listings'), home))); }
    await openListing(home);
    ok(await page.getAttribute('#pvstate a.pv-live', 'href') === rep.live_url, home + ': Office, after a refresh: its own gallery link');
    ok(await page.getAttribute('#pvportal a.pv-portal', 'href') === 'https://homes.ranchpnw.com/sellers#code=' + sellersFor(home)[0].Code, home + ': Office, after a refresh: its own portal link with its code');
    { const first = home === H239 ? 'Pat and Lee' : 'Sam and Alex', em = await page.$$eval('#pvemail', els => els.map(e => [e.dataset.open, (e.querySelector('textarea') || {}).value || '', !!e.querySelector('[data-act="pvmail"]')]));
      ok(em.length === 1 && em[0][0] === '1' && em[0][2] && em[0][1].startsWith('Hi ' + first + ',\n\n') && em[0][1].includes(rep.live_url + '#for=' + encodeURIComponent(first)) && em[0][1].endsWith('\n\nChris'),
        home + ': one photo-preview email for Chris to review: its sellers\' first names, its own gallery link, signed from the profile', JSON.stringify(em)); }
    await page.click('[data-act="close"]');
  }
  await shot('02-office-live');
  ok(!(await page.innerText('body')).includes('Start it again'), 'no "Start it again" button anywhere (it queued duplicates)');
  ok(!errs.length, 'the Office threw no errors', errs.join(' | '));
  const derrs = [], LCs = require(path.join(APP, 'src/engine.js'));
  for (const [home, rep] of [[H239, r239], [H42, r42]]) {   // the Desk is one listing's room: open it as this listing's (its address fact)
    const db = LCs.seed(); let n = 0; const walk = x => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (x.key === 'address' && typeof x.value === 'string') { x.value = home + ', WA'; n++; } Object.values(x).forEach(walk); } }; walk(db);
    const dc = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await dc.addInitScript(([k, st]) => { try { localStorage.setItem('ranch.officeKey', k); if (!localStorage.getItem('lc.state')) localStorage.setItem('lc.state', st); } catch (e) { } }, [KEY, JSON.stringify(db)]);
    const desk = await dc.newPage(); desk.on('pageerror', e => derrs.push(String(e)));
    const links = async () => { await desk.waitForSelector('#preview a.pv-live', { timeout: 20000 }).catch(() => { }); return [await desk.getAttribute('#preview a.pv-live', 'href').catch(() => null), await desk.getAttribute('#preview a.pv-portal', 'href').catch(() => null)]; };
    await desk.goto(BASE + '/desk/#desk'); let [live, portal] = await links();
    const want = [rep.live_url, 'https://homes.ranchpnw.com/sellers#code=' + sellersFor(home)[0].Code];
    ok(n > 0 && live === want[0] && portal === want[1], home + ': Desk: its own gallery and portal links', live + ' / ' + portal + ' | n=' + n + ' | ' + (await desk.$eval('#preview', el => el.outerHTML.slice(0, 600)).catch(() => 'no #preview: ' + desk.url())) + ' | ' + derrs.join(' | '));
    { const first = home === H239 ? 'Pat and Lee' : 'Sam and Alex', body = await desk.$eval('#pvebody', t => t.value).catch(() => '');
      ok(body.startsWith('Hi ' + first + ',') && body.includes(rep.live_url + '#for=' + encodeURIComponent(first)) && await desk.$$eval('#pvemail', x => x.length) === 1, home + ': Desk: the same sellers\' email for review, its own names and link', body.slice(0, 80)); }
    await desk.reload(); [live, portal] = await links();
    ok(live === want[0] && portal === want[1], home + ': Desk, after a refresh at phone size: still there', live + ' / ' + portal);
    if (SHOTS) await desk.screenshot({ path: path.join(SHOTS, '04-desk-' + home.slice(0, 4).trim() + '.png') });
    ok(!CONTACT.test(await desk.evaluate(STORED)), home + ': Desk: no seller names or phone kept in this browser\'s storage');
    await dc.close();
  }
  ok(!derrs.length, 'the Desk threw no errors', derrs.join(' | '));

  // 10. Signed out: a fresh browser with nothing stored opens the gallery; the portal needs the sellers' code, and refuses it until access is on
  const anon = await browser.newContext({ viewport: { width: 390, height: 844 } }), g = await anon.newPage();
  const resp = await g.goto(r239.live_url); await g.waitForSelector('figure[data-s]');
  ok(resp.status() === 200 && (await g.$$eval('.grid figure[data-s]', fs_ => fs_.length)) === 27 && !(await g.content()).includes('Sign in'), 'signed out: the 239 gallery opens, 27 photos, no sign-in');
  await g.click('header.hero'); await g.waitForSelector('#lb.on');
  ok(await g.innerText('#lb .c') === 'PHOTO 1 OF 27' || /Photo 1 of 27/i.test(await g.innerText('#lb .c')), 'signed out: tapping the opening photo shows photo 1 of 27');
  const g2p = await anon.newPage(); const r2 = await g2p.goto(r42.live_url); ok(r2.status() === 200 && (await g2p.$$eval('.pgrid figure', x => x.length)) === 2, 'signed out: the 4242 gallery opens with its 2 floor plans');
  const sp = await anon.newPage(), seen = [];
  sp.on('response', async res => { if (/api=seller/.test(res.url())) seen.push(await res.text().catch(() => '')); });
  await sp.goto(BASE + '/sellers.html'); await sp.waitForSelector('#lf');
  ok(!/Pat and Lee|Sam and Alex/.test(await sp.innerText('body')), 'portal without a code: the sign-in only, no seller data');
  await sp.fill('#code', 'ZZ-WRONGCODE9'); await sp.click('#lf button'); await sp.waitForTimeout(800);
  ok(/didn’t match/.test(await sp.innerText('body')) && !/Pat and Lee|Sam and Alex/.test(await sp.innerText('body')), 'portal with a wrong code: refused, no seller data');
  // before access: close one back (practice only, by the engine's own Sellers cell) and show it refuses even with the right code
  const sh = sheet(), hi = sh.Sellers[0].indexOf('Access'), ri = sh.Sellers.findIndex(x => PK.sk(x[2]) === PK.sk(H42));
  await eng({ op: 'tool', server: 'Google Sheets', name: 'update_values', input: { range: "'Sellers'!" + PK.col(hi) + (ri + 1), values: [['Off']] } });
  let api = await portalApi(s42[0].Code); ok(!api.ok && /isn’t open yet/.test(api.reason) && !JSON.stringify(api).includes('Sam and Alex'), 'portal with the right code before Access is On: refused, no seller data', JSON.stringify(api));
  await sp.goto(BASE + '/sellers.html#code=' + s42[0].Code); await sp.waitForSelector('#lf'); await sp.fill('#code', s42[0].Code); await sp.click('#lf button'); await sp.waitForTimeout(800);   // the same page: only the hash changed
  ok(/isn’t open yet/.test(await sp.innerText('body')) && !/Sam and Alex/.test(await sp.innerText('body')), 'the portal page says it isn\'t open yet, and shows nothing else', (await sp.innerText('body')).slice(0, 300));
  r = await (await fetch(ENGINE, { method: 'POST', body: JSON.stringify({ type: 'seller-message', code: s42[0].Code, name: 'x', question: 'hello', page: '4242', listing: H42 }) })).json();
  ok(!r.ok, 'a closed portal\'s code can\'t send a message either', JSON.stringify(r));
  await eng({ op: 'tool', server: 'Google Sheets', name: 'update_values', input: { range: "'Sellers'!" + PK.col(hi) + (ri + 1), values: [['On']] } });
  for (const [home, rep, code, names] of [[H42, r42, s42[0].Code, 'Sam and Alex Practice'], [H239, r239, s239[0].Code, 'Pat and Lee Practice']]) {
    const c2 = await browser.newContext({ viewport: { width: 390, height: 844 } }), pp = await c2.newPage();
    await pp.goto(BASE + '/sellers.html#code=' + code); await pp.waitForSelector('#lf'); await pp.click('#lf button'); await pp.waitForSelector('#yourphotos', { timeout: 15000 }).catch(() => { });
    ok((await pp.innerText('body')).includes(names) && await pp.getAttribute('#yourphotos', 'href') === rep.live_url, home + ': with access on, the portal opens and Your photos links to its own gallery', await pp.getAttribute('#yourphotos', 'href').catch(() => 'no card'));
    ok(!(await pp.content()).includes('555-0142'), home + ': the sellers\' own portal never shows the phone Chris keeps');
    if (home === H42) await (async () => { if (SHOTS) await pp.screenshot({ path: path.join(SHOTS, '03-portal-your-photos.png'), fullPage: true }); })();
    await c2.close();
  }
  ok(seen.every(t => !/Pat and Lee|Sam and Alex|example\.invalid/.test(t)), 'nothing the engine sent to a refused portal held seller data');
  await anon.close();

  // 10b. The sellers' names and phone are shown to Chris from the engine, held in the page's memory, and never kept in browser storage:
  // not after a load, not after a reload, not after signing out (Codex review, Dec 3: a shared or lost device keeps nothing)
  { const c3 = await browser.newContext({ viewport: { width: 390, height: 844 } }), op3 = await c3.newPage();
    await op3.goto(BASE + '/office/'); await op3.evaluate(k => localStorage.setItem('ranch.officeKey', k), KEY);
    const open239 = async () => { await op3.goto(BASE + '/office/'); await op3.waitForSelector(`#listings .lrow[data-a="${H239}"]`, { timeout: 20000 }); await op3.click(`#listings .lrow[data-a="${H239}"]`); await op3.waitForSelector('#pvportal #pvcontact', { timeout: 10000 }).catch(() => { }); return op3.innerText('#pvportal #pvcontact').catch(() => ''); };
    ok(await open239() === 'Pat and Lee Practice · ' + PHONE239, 'Office: the sellers\' names and phone show for Chris (fetched from the engine)');
    { const t = await op3.evaluate(STORED); ok(!CONTACT.test(t), 'Office: after a load, no seller names or phone in this browser\'s storage', leak(t)); }
    ok(await open239() === 'Pat and Lee Practice · ' + PHONE239 && !CONTACT.test(await op3.evaluate(STORED)), 'Office: after a reload, shown again from the engine and still nothing stored');
    await op3.evaluate(() => localStorage.removeItem('ranch.officeKey')); await op3.reload(); await op3.waitForTimeout(800);
    ok(!CONTACT.test(await op3.evaluate(STORED)) && !CONTACT.test(await op3.innerText('body')), 'Office: signed out, no seller names or phone on the screen or in storage');
    await c3.close(); }

  // 11. Nothing went out, and nothing was written into this repository
  const log = await (await fetch(BASE + '/__practice/log')).json();
  ok(!log.mail.length && !log.drafts.length, 'nothing was emailed or drafted (sending links stays Chris\'s step)');
  ok(repoStatus() === REPO_BEFORE, 'nothing in this repository changed (galleries went only to the practice site)');
  await browser.close(); finish();
})().catch(e => { ok(false, 'the check ran to the end', e && e.stack); finish(); });
function finish() { try { server.kill(); } catch (e) { } if (!KEEP) fs.rmSync(TMP, { recursive: true, force: true }); else console.log('kept: ' + TMP);
  console.log(fails ? `Release check: ${fails} failed` : 'Photos-are-in-Drive release check: all passed'); process.exit(fails ? 1 : 0); }
