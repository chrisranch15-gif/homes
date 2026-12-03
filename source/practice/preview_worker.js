// Practice stand-in for the job in listing-launch.md ("Photos are in Drive"): the same steps, in the same order, against the practice
// engine. Where the real run uses Claude's connectors and git, this uses their practice twins:
//   Google Sheets connector -> the engine's office "tool" op (the same officeCall_ code the Office uses)
//   Google Drive connector  -> the pretend Drive file (gas_sim.js driveApp) and a folder of images named by file id
//   private claude.ai artifact (Chris's review copy) -> a folder under <root>/artifacts/<id>/, served by server.js; its link stays on the job row
//   commit and push to main -> gallery_publish.py into <root> (a practice git repo served by server.js), a commit, then private_paths.py
//   node source/practice/preview_worker.js --engine URL --key KEY --drive drive.json --images DIR --root DIR --listings DIR [--origin URL] [--phase start|finish|publish|all]
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { spawnSync } = require('child_process');
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const ENGINE = arg('--engine'), KEY = arg('--key'), DRIVE = arg('--drive'), IMAGES = arg('--images'), ROOT = arg('--root'), PHASE = arg('--phase', 'all');
const LISTINGS = arg('--listings', path.join(ROOT || '.', 'source/listings')), ORIGIN = arg('--origin', ENGINE ? ENGINE.replace(/\/engine$/, '') : '');
const BUILDER = path.join(__dirname, '../public-site/drive_preview.py'), PUBLISHER = path.join(__dirname, '../public-site/gallery_publish.py'), GUARD = path.join(__dirname, '../checks/private_paths.py');
const PK = require('../app/src/preview.js'), H = PK.HEADERS, C = {}; H.forEach((h, i) => { C[h] = i; });
const col = PK.col, LAST = col(H.length - 1);

async function sheets(name, input) {   // the Google Sheets connector's twin
  const r = await fetch(ENGINE, { method: 'POST', body: JSON.stringify({ type: 'office', key: KEY, op: 'tool', server: 'Google Sheets', name, input: Object.assign({ spreadsheetId: 'P' }, input) }) });
  const j = await r.json(); if (!j.ok) throw new Error('sheets ' + name + ': ' + j.reason); return j.result;
}
const read = async range => (await sheets('get_values', { range })).values || [];
const write = (range, values) => sheets('update_values', { range, values });
const setCells = async (row, o) => { for (const h of Object.keys(o)) await write("'Preview jobs'!" + col(C[h]) + row, [[o[h]]]); };
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `'${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };

function driveList(folderId) {   // the Drive connector's twin: what's in the folder right now (search_files with the folder as parent, recursively)
  const D = JSON.parse(fs.readFileSync(DRIVE, 'utf8')), out = [];
  const walk = (id, depth) => { const f = D.folders[id]; if (!f || depth > 4) return; (f.files || []).filter(x => !x.trashed).forEach(x => out.push(x)); (f.folders || []).forEach(s => walk(s, depth + 1)); };
  if (!D.folders[folderId]) throw new Error('Folder not found, or I don’t have access to it'); walk(folderId, 0); return out;
}
function listingFile(home) { const n = (String(home).match(/^\d+/) || [''])[0], p = path.join(LISTINGS, n + '.json'); return n && fs.existsSync(p) ? p : null; }

async function jobs() { const v = await read("'Preview jobs'!A1:" + LAST + '400'); return v.slice(1).map((r, i) => ({ row: i + 2, r })); }
async function todoDone(key, note) {   // the job's one To do row: Done, with the time and one plain line
  const v = await read("'To do'!A1:H2000"); for (let i = 1; i < v.length; i++) if (v[i][4] === key) await write("'To do'!F" + (i + 1) + ':H' + (i + 1), [['Done', stamp().slice(1), note]]);
}
async function block(j, why) { await setCells(j.row, { State: 'Blocked', Reason: why, Updated: stamp() }); await todoDone(j.r[C.Key], 'Blocked: ' + why); return 'blocked'; }
async function listingCell(home, header, value) {
  const lv = await read('Listings!A1:Z60'), head = lv[0].map(String), c = head.indexOf(header); if (c < 0) return;
  for (let i = lv.length - 1; i >= 1; i--) if (PK.hk(lv[i][0]) === PK.hk(home) && !/^removed$/i.test(lv[i][3] || '')) { await write('Listings!' + col(c) + (i + 1), [[value]]); return; }
}

// Steps 2-4 of the playbook: check the folder didn't change, pull exactly the manifest's files, build outside the repository
async function build(j) {
  const man = JSON.parse(j.r[C.Manifest]), fid = j.r[C.Folder];
  let now; try { now = driveList(fid); } catch (e) { return { error: e.message } }
  const newest = man.reduce((m, f) => Math.max(m, f.modified || 0), 0), nowNewest = now.reduce((m, f) => Math.max(m, f.modified || 0), 0);
  if (now.length !== man.length || newest !== nowNewest) return { error: `The folder changed since your tap (${man.length} files then, ${now.length} now). The upload may still be going` };
  const lf = listingFile(j.r[C.Home]); if (!lf) return { error: 'Build error: no listing facts file for ' + j.r[C.Home] };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-')), files = path.join(tmp, 'drive'), site = path.join(tmp, 'site'); fs.mkdirSync(files);
  man.filter(f => f.kind !== 'other').forEach(f => fs.copyFileSync(path.join(IMAGES, f.id + '.jpg'), path.join(files, f.id + '.jpg')));   // exactly the manifest's files, nothing else
  fs.writeFileSync(path.join(tmp, 'manifest.json'), JSON.stringify(man));
  const token = (/\/preview\/[A-Za-z0-9]+-([a-f0-9]{8,32})\.html$/.exec(String(j.r[C.Gallery] || '')) || [])[1] || '';   // the token on the row: a retry keeps the same link
  const b = spawnSync('python3', [BUILDER, '--listing', lf, '--manifest', path.join(tmp, 'manifest.json'), '--files', files, '--out', site, '--origin', ORIGIN].concat(token ? ['--token', token] : []), { encoding: 'utf8' });
  if (b.status !== 0) return { error: 'Build error: ' + (b.stdout + b.stderr).trim().split('\n').pop().slice(0, 160) };
  return { site, lf, rep: JSON.parse(fs.readFileSync(path.join(site, 'build.json'), 'utf8')) };
}

async function start() {   // step 1: take every queued job that has its manifest (the engine counted the folder)
  const taken = [];
  for (const j of await jobs()) if (/^queued$/i.test(j.r[C.State]) && String(j.r[C.Manifest] || '').trim()) { await setCells(j.row, { State: 'Building', Updated: stamp() }); taken.push(j.r[C.Key]); }
  return taken;
}
async function finish() {   // steps 2-6 for every job that is Building: build, publish the PRIVATE review copy, Ready for review
  const done = [];
  for (const j of await jobs()) {
    if (!/^building$/i.test(j.r[C.State])) continue;
    const key = j.r[C.Key], tries = String(j.r[C.Tries]), b = await build(j);
    if (b.error) { done.push([key, await block(j, b.error)]); continue; }
    let url = String(j.r[C.Review] || ''), id = (/\/artifacts\/([a-z0-9-]+)\//.exec(url) || [])[1];   // the review link on the row: a retry updates the same copy
    if (!id) { id = 'p-' + crypto.randomBytes(5).toString('hex'); url = ORIGIN + '/artifacts/' + id + '/'; }
    const dest = path.join(ROOT, 'artifacts', id); fs.rmSync(dest, { recursive: true, force: true }); fs.mkdirSync(dest, { recursive: true });
    fs.copyFileSync(path.join(b.site, 'review.html'), path.join(dest, 'index.html')); fs.cpSync(path.join(b.site, 'photos'), path.join(dest, 'photos'), { recursive: true });
    if (fs.existsSync(path.join(b.site, 'brand'))) fs.cpSync(path.join(b.site, 'brand'), path.join(dest, 'brand'), { recursive: true });
    fs.appendFileSync(path.join(ROOT, 'artifacts', 'publishes.log'), id + ' ' + key + '\n');
    const again = (await jobs()).find(x => x.r[C.Key] === key);   // re-tapped while building: leave it Queued, the next run builds the new folder
    if (!again || String(again.r[C.Tries]) !== tries || !/^building$/i.test(again.r[C.State])) { await setCells(j.row, { Review: url, Gallery: b.rep.live_url }); done.push([key, 'requeued']); continue; }
    const note = b.rep.held.length ? b.rep.held.length + ' held back for your OK' : '';
    await setCells(j.row, { State: 'Ready', Reason: '', Review: url, Gallery: b.rep.live_url, Included: JSON.stringify(b.rep.included), Note: note, Updated: stamp() });
    await todoDone(key, `Gallery ready for Chris's review: ${b.rep.photos} photos${b.rep.plans ? ', ' + b.rep.plans + ' floor plans' : ', no floor plan'}${b.rep.held.length ? ', ' + b.rep.held.length + ' held back' : ''}`);
    done.push([key, 'ready', url, b.rep]);
  }
  return done;
}
async function publish() {   // step 7: only a job Chris approved (State Publishing, Approved filled): rebuild, check it's what he reviewed, push, Live
  const done = [];
  for (const j of await jobs()) {
    if (!/^publishing$/i.test(j.r[C.State])) continue;
    const key = j.r[C.Key], m = /^(.+?) · (\d{4}-\d\d-\d\d)/.exec(String(j.r[C.Approved] || ''));
    if (!m) { done.push([key, await block(j, 'No approval on the row. Tap Publish gallery again')]); continue; }
    const b = await build(j); if (b.error) { done.push([key, await block(j, b.error)]); continue; }
    const p = spawnSync('python3', [PUBLISHER, '--build', b.site, '--listing', b.lf, '--by', m[1], '--on', m[2], '--repo', ROOT, '--reviewed', String(j.r[C.Included] || '[]')], { encoding: 'utf8' });
    if (p.status !== 0) { done.push([key, await block(j, (p.stdout + p.stderr).trim().split('\n').pop().replace(/^NOT PUBLISHED: /, 'Not published: ').slice(0, 180))]); continue; }
    const git = (...a) => spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' });
    git('add', 'preview', 'photos', path.relative(ROOT, b.lf)); git('-c', 'user.name=Practice', '-c', 'user.email=practice@example.invalid', 'commit', '-q', '-m', 'Gallery for ' + j.r[C.Home] + ' (approved by ' + m[1] + ')');
    const g = spawnSync('python3', [GUARD, ROOT], { cwd: ROOT, encoding: 'utf8' });
    if (g.status !== 0) { git('reset', '-q', '--hard', 'HEAD~1'); done.push([key, await block(j, 'The private-pages check refused it: ' + g.stdout.trim().split('\n')[0].slice(0, 140))]); continue; }   // never pushed
    fs.appendFileSync(path.join(ROOT, 'artifacts', 'pushes.log'), key + ' ' + b.rep.page + '\n');
    await setCells(j.row, { State: 'Live', Reason: '', Updated: stamp() });
    await listingCell(j.r[C.Home], 'Gallery', b.rep.live_url);   // only now: the Office, the Desk and the sellers' Your photos card read it here
    await todoDone(key, 'Gallery live: ' + b.rep.live_url);
    done.push([key, 'live', b.rep.live_url, b.rep]);
  }
  return done;
}
module.exports = { start, finish, publish };
if (require.main === module) (async () => {
  const out = {}; if (PHASE === 'start' || PHASE === 'all') out.started = await start(); if (PHASE === 'finish' || PHASE === 'all') out.finished = await finish();
  if (PHASE === 'publish' || PHASE === 'all') out.published = await publish();
  console.log(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(1); });
