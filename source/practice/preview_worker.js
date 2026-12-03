// Practice stand-in for the builder in listing-launch.md ("Photo preview from Drive"): the same steps, in the same order, against the
// practice engine. Where the real run uses Claude's connectors, this uses their practice twins:
//   Google Sheets connector -> the engine's office "tool" op (the same officeCall_ code the Office uses)
//   Google Drive connector  -> the pretend Drive file (gas_sim.js driveApp) and a folder of images named by file id
//   private claude.ai artifact -> a folder under <root>/artifacts/<id>/, served by server.js; the link is kept on the job row
//   node source/practice/preview_worker.js --engine URL --key KEY --drive drive.json --images DIR --root DIR --listings DIR[,DIR] [--phase start|finish|all]
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { spawnSync } = require('child_process');
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const ENGINE = arg('--engine'), KEY = arg('--key'), DRIVE = arg('--drive'), IMAGES = arg('--images'), ROOT = arg('--root'), PHASE = arg('--phase', 'all');
const LISTINGS = arg('--listings', path.join(__dirname, '../listings')).split(','), BUILDER = path.join(__dirname, '../public-site/drive_preview.py');
const H = require('../app/src/preview.js').HEADERS, C = {}; H.forEach((h, i) => { C[h] = i; });
const col = i => { let t = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) t = String.fromCharCode(65 + (i - 1) % 26) + t; return t; };   // 0 -> A, 26 -> AA

async function sheets(name, input) {   // the Google Sheets connector's twin
  const r = await fetch(ENGINE, { method: 'POST', body: JSON.stringify({ type: 'office', key: KEY, op: 'tool', server: 'Google Sheets', name, input: Object.assign({ spreadsheetId: 'P' }, input) }) });
  const j = await r.json(); if (!j.ok) throw new Error('sheets ' + name + ': ' + j.reason); return j.result;
}
const read = async range => (await sheets('get_values', { range })).values || [];
const write = (range, values) => sheets('update_values', { range, values });
const setCells = (row, o) => Promise.all(Object.keys(o).map(h => write("'Preview jobs'!" + col(C[h]) + row, [[o[h]]])));
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `'${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };

function driveList(folderId) {   // the Drive connector's twin: what's in the folder right now (search_files with the folder as parent, recursively)
  const D = JSON.parse(fs.readFileSync(DRIVE, 'utf8')), out = [];
  const walk = (id, depth) => { const f = D.folders[id]; if (!f || depth > 4) return; (f.files || []).filter(x => !x.trashed).forEach(x => out.push(x)); (f.folders || []).forEach(s => walk(s, depth + 1)); };
  if (!D.folders[folderId]) throw new Error('Folder not found, or I don’t have access to it'); walk(folderId, 0); return out;
}
function listingFile(home) { const n = (String(home).match(/^\d+/) || [''])[0];
  for (const d of LISTINGS) { const p = path.join(d, n + '.json'); if (n && fs.existsSync(p)) return p; } return null; }

async function jobs() { const v = await read("'Preview jobs'!A1:Q400"); return v.slice(1).map((r, i) => ({ row: i + 2, r })); }
async function todoDone(key, note) {   // the job's one To do row: Done, with the time and one plain line
  const v = await read("'To do'!A1:H2000"); for (let i = 1; i < v.length; i++) if (v[i][4] === key) await write("'To do'!F" + (i + 1) + ':H' + (i + 1), [['Done', stamp().slice(1), note]]);
}
async function block(j, why) { await setCells(j.row, { State: 'Blocked', Reason: why, Updated: stamp() }); await todoDone(j.r[C.Key], 'Blocked: ' + why); return 'blocked'; }

async function start() {   // step 1: take every queued job that has its manifest (the engine counted the folder)
  const taken = [];
  for (const j of await jobs()) if (/^queued$/i.test(j.r[C.State]) && String(j.r[C.Manifest] || '').trim()) { await setCells(j.row, { State: 'Building', Updated: stamp() }); taken.push(j.r[C.Key]); }
  return taken;
}
async function finish() {   // steps 2-6 for every job that is Building
  const done = [];
  for (const j of await jobs()) {
    if (!/^building$/i.test(j.r[C.State])) continue;
    const key = j.r[C.Key], tries = String(j.r[C.Tries]), man = JSON.parse(j.r[C.Manifest]), fid = j.r[C.Folder];
    let now; try { now = driveList(fid); } catch (e) { done.push([key, await block(j, e.message)]); continue; }
    const newest = man.reduce((m, f) => Math.max(m, f.modified || 0), 0), nowNewest = now.reduce((m, f) => Math.max(m, f.modified || 0), 0);
    if (now.length !== man.length || newest !== nowNewest) { done.push([key, await block(j, `The folder changed since your tap (${man.length} files then, ${now.length} now). The upload may still be going`)]); continue; }
    const lf = listingFile(j.r[C.Home]); if (!lf) { done.push([key, await block(j, 'Build error: no listing facts file for ' + j.r[C.Home])]); continue; }
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-')), files = path.join(tmp, 'drive'), site = path.join(tmp, 'site'); fs.mkdirSync(files);
    man.filter(f => f.kind !== 'other').forEach(f => fs.copyFileSync(path.join(IMAGES, f.id + '.jpg'), path.join(files, f.id + '.jpg')));   // exactly the manifest's files, nothing else
    fs.writeFileSync(path.join(tmp, 'manifest.json'), JSON.stringify(man));
    const b = spawnSync('python3', [BUILDER, '--listing', lf, '--manifest', path.join(tmp, 'manifest.json'), '--files', files, '--out', site], { encoding: 'utf8' });
    if (b.status !== 0) { done.push([key, await block(j, 'Build error: ' + (b.stdout + b.stderr).trim().split('\n').pop().slice(0, 160))]); continue; }
    const rep = JSON.parse(fs.readFileSync(path.join(site, 'build.json'), 'utf8'));
    let url = String(j.r[C.Preview] || ''), id = (/\/artifacts\/([a-z0-9-]+)\//.exec(url) || [])[1];   // the link on the row: a retry updates the same page
    if (!id) { id = 'p-' + crypto.randomBytes(5).toString('hex'); url = ENGINE.replace(/\/engine$/, '') + '/artifacts/' + id + '/'; }
    const dest = path.join(ROOT, 'artifacts', id); fs.rmSync(dest, { recursive: true, force: true }); fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.cpSync(site, dest, { recursive: true });
    fs.appendFileSync(path.join(ROOT, 'artifacts', 'publishes.log'), id + ' ' + key + '\n');
    const again = (await jobs()).find(x => x.r[C.Key] === key);   // re-tapped while building: leave it Queued, the next run builds the new folder
    if (!again || String(again.r[C.Tries]) !== tries || !/^building$/i.test(again.r[C.State])) { await setCells(j.row, { Preview: url }); done.push([key, 'requeued']); continue; }
    const note = rep.held.length ? rep.held.length + ' held back for your OK' : '';   // "No floor plan for this listing" comes from the counts
    await setCells(j.row, { State: 'Ready', Reason: '', Preview: url, Note: note, Updated: stamp() });
    const lv = await read('Listings!A1:Z60'), head = lv[0].map(String), pc = head.indexOf('Preview'), want = PreviewKitHk(j.r[C.Home]);
    if (pc >= 0) for (let i = lv.length - 1; i >= 1; i--) if (PreviewKitHk(lv[i][0]) === want && !/^removed$/i.test(lv[i][3] || '')) { await write('Listings!' + col(pc) + (i + 1), [[url]]); break; }
    await todoDone(key, `Preview ready for Chris: ${rep.photos} photos${rep.plans ? ', ' + rep.plans + ' floor plans' : ', no floor plan'}${rep.held.length ? ', ' + rep.held.length + ' held back' : ''}`);
    done.push([key, 'ready', url, rep]);
  }
  return done;
}
const PreviewKitHk = require('../app/src/preview.js').hk;
module.exports = { start, finish };
if (require.main === module) (async () => {
  const out = {}; if (PHASE !== 'finish') out.started = await start(); if (PHASE !== 'start') out.finished = await finish();
  console.log(JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(1); });
