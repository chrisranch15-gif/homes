// Practice stand-in for the job in listing-launch.md ("Photos are in Drive"): the same steps, in the same order, against the practice
// engine. Where the real run uses Claude's connectors and git, this uses their practice twins:
//   the engine's worker ops (previewClaim, previewBeat, previewReady, previewPushing, previewLive, previewFail) -> the same ops, with the job's own worker key
//                              (WRITER_KEYS, entity "preview-job"), never the office key: the engine refuses that key for these steps
//   Google Drive connector  -> the pretend Drive file (gas_sim.js driveApp) and a folder of images named by file id
//   private claude.ai artifact (Chris's review copy) -> <root>/artifacts/<id>/g<generation>/, which server.js serves only to the signed-in owner
//   commit and push to main -> gallery_publish.py into <root> (a practice git repo served by server.js), a commit, private_paths.py, then
//                              the "push" (recorded in <root>/artifacts/pushes.log)
// Every write that matters goes through the engine's fence: a worker whose job was tapped again, relinked or re-approved meanwhile is told
// "stale" and throws its work away. Nothing is linked, published or pushed for an old generation.
//   node source/practice/preview_worker.js --engine URL --key WORKER_KEY --drive drive.json --images DIR --root DIR [--listings DIR] [--origin URL] [--phase build|publish|all]
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { spawnSync } = require('child_process');
const BUILDER = path.join(__dirname, '../public-site/drive_preview.py'), PUBLISHER = path.join(__dirname, '../public-site/gallery_publish.py'), GUARD = path.join(__dirname, '../checks/private_paths.py');
const PK = require('../app/src/preview.js');

function makeWorker(o) {
  const ENGINE = o.engine, KEY = o.key, ROOT = o.root, LISTINGS = o.listings || path.join(ROOT, 'source/listings'), ORIGIN = o.origin || ENGINE.replace(/\/engine$/, '');
  const hooks = o.hooks || {}, name = o.name || 'worker';
  const op = async (x) => { const r = await fetch(ENGINE, { method: 'POST', body: JSON.stringify(Object.assign({ type: 'office', key: KEY }, x)) }), a = await r.json();
    if (hooks.dropAnswer && await hooks.dropAnswer(x, a)) throw new Error('Practice: the engine’s answer was lost');   // the engine did it; the worker never heard
    return a; };
  const git = (...a) => spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' });
  const hook = async (k, ...a) => { if (hooks[k]) return hooks[k](...a); };

  function driveList(folderId) {   // the Drive connector's twin: what's in the folder right now, with each file's metadata
    const D = JSON.parse(fs.readFileSync(o.drive, 'utf8')), out = [];
    const walk = (id, depth, p) => { const f = D.folders[id]; if (!f || depth > 4) return; (f.files || []).filter(x => !x.trashed).forEach(x => out.push(Object.assign({ path: p.join('/') }, x)));
      (f.folders || []).forEach(s => walk(s, depth + 1, p.concat(D.folders[s] ? D.folders[s].name : s))); };
    if (!D.folders[folderId]) throw new Error('Folder not found, or I don’t have access to it'); walk(folderId, 0, []); return out;
  }
  // Every file, one by one, exactly as counted at the tap: same id, name, folder, size and modified time. Not the count and newest time.
  const canon = fs_ => fs_.map(f => [f.id, f.name, f.path || '', Number(f.size) || 0, Number(f.modified) || 0].join('|')).sort().join('\n');
  function factsFile(job) {   // the listing's own facts file, and only if it really is this home (its full street address, with any unit)
    if (!job.listingOk) return { error: job.listingReason || 'Listing not found' };
    const page = job.page || (/^\d+/.exec(job.address || '') || [''])[0];   // no Page yet: the house-number file, still checked against the full address below
    if (!/^[A-Za-z0-9-]+$/.test(page)) return { error: 'Build error: the listing has no page key, so I can’t tell which facts file is its own' };
    const p = path.join(LISTINGS, page + '.json'); if (!fs.existsSync(p)) return { error: 'Build error: no listing facts file for ' + job.address };
    const L = JSON.parse(fs.readFileSync(p, 'utf8')); if (PK.sk(L.address) !== PK.sk(job.address)) return { error: 'Build error: ' + page + '.json is for ' + L.address + ', not ' + job.address };
    return { path: p };
  }
  async function build(job, hold) {   // steps 2-4: the folder is exactly as counted, pull exactly those files, build outside the repository
    const lf = factsFile(job); if (lf.error) return lf;
    let now; try { now = driveList(job.folder); } catch (e) { return { error: e.message }; }
    if (canon(now) !== canon(job.manifest)) return { error: `The folder changed since your tap (${job.manifest.length} files then, ${now.length} now${now.length === job.manifest.length ? ', some replaced or changed' : ''}). The upload may still be going` };
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-')), files = path.join(tmp, 'drive'), site = path.join(tmp, 'site'); fs.mkdirSync(files);
    job.manifest.filter(f => f.kind !== 'other').forEach(f => fs.copyFileSync(path.join(o.images, f.id + '.jpg'), path.join(files, f.id + '.jpg')));   // by file id, nothing else
    await hook('downloaded', job, files);
    fs.writeFileSync(path.join(tmp, 'manifest.json'), JSON.stringify(job.manifest));
    const token = (/\/preview\/[A-Za-z0-9]+-([a-f0-9]{8,32})\.html$/.exec(job.gallery || '') || [])[1] || '';   // the link on the row: a retry keeps it
    const b = spawnSync('python3', [BUILDER, '--listing', lf.path, '--manifest', path.join(tmp, 'manifest.json'), '--files', files, '--out', site, '--origin', ORIGIN, '--hold', JSON.stringify(hold || [])].concat(token ? ['--token', token] : []), { encoding: 'utf8' });
    if (b.status !== 0) return { error: 'Build error: ' + (b.stdout + b.stderr).trim().split('\n').pop().replace(/^BUILD STOPPED: /, '').slice(0, 160) };
    return { site, lf: lf.path, rep: JSON.parse(fs.readFileSync(path.join(site, 'build.json'), 'utf8')) };
  }
  async function privacyGate(url, asset) {   // signed out, the review copy and its photos must not open
    // denied = 401, 403 or 404, or a redirect to a sign-in page; anything else (200, a redirect elsewhere, no answer) counts as open
    const deny = async u => { try { const r = await fetch(u, { redirect: 'manual' }), loc = r.headers.get('location') || '';
      return [401, 403, 404].includes(r.status) || (r.status >= 300 && r.status < 400 && /log-?in|sign-?in|auth/i.test(loc)) ? 'denied' : 'open'; } catch (e) { return 'open'; } };
    return { page: await deny(url), asset: await deny(asset) };
  }
  // A step whose answer may be lost (the engine changed the row, then the reply never came): asked again, up to 3 times. The engine answers
  // a repeat of a step that already landed with ok and writes nothing, so a retry never doubles anything. Stops on ok, stale or blocked.
  const step = async x => { let r = {}; for (let n = 0; n < 3; n++) { try { r = await op(x); } catch (e) { r = { ok: false, reason: e.message }; } if (r.ok || r.stale || r.blocked) break; } return r; };
  const liveRes = (lv, url, rep) => lv.ok ? [lv.linked ? 'live' : 'unlinked', url].concat(rep ? [rep] : []) : lv.stale ? 'stale' : 'ack-lost';   // published but not linked is its own outcome
  const fail = (job, reason, phase) => op({ op: 'previewFail', job: job.key, gen: job.gen, lease: job.lease, reason, phase });

  async function doBuild(job) {
    const b = await build(job, []); if (b.error) { await fail(job, b.error); return 'blocked'; }
    await hook('built', job);
    if (!(await op({ op: 'previewBeat', job: job.key, gen: job.gen, lease: job.lease })).ok) return 'stale';   // before writing anything outside
    const id = 'p-' + crypto.createHash('sha256').update(job.key).digest('hex').slice(0, 10), dest = path.join(ROOT, 'artifacts', id, 'g' + job.gen);   // this generation's own copy
    fs.rmSync(dest, { recursive: true, force: true }); fs.mkdirSync(dest, { recursive: true });
    fs.copyFileSync(path.join(b.site, 'review.html'), path.join(dest, 'index.html')); fs.cpSync(path.join(b.site, 'photos'), path.join(dest, 'photos'), { recursive: true });
    if (fs.existsSync(path.join(b.site, 'brand'))) fs.cpSync(path.join(b.site, 'brand'), path.join(dest, 'brand'), { recursive: true });
    fs.appendFileSync(path.join(ROOT, 'artifacts', 'publishes.log'), id + '/g' + job.gen + ' ' + job.key + '\n');
    const url = ORIGIN + '/artifacts/' + id + '/g' + job.gen + '/', first = b.rep.included[0].slug;
    const gate = hooks.gate ? await hooks.gate(url) : await privacyGate(url, url + 'photos/' + b.rep.key + '/' + b.rep.set + '/' + first + '.webp');
    await hook('beforeReady', job);
    const r = await step({ op: 'previewReady', job: job.key, gen: job.gen, lease: job.lease, review: url, gallery: b.rep.live_url, included: b.rep.included, held: b.rep.held_pins, privateCheck: gate,
      summary: `${b.rep.photos} photos${b.rep.plans ? ', ' + b.rep.plans + ' floor plans' : ', no floor plan'}${b.rep.held.length ? ', ' + b.rep.held.length + ' held back' : ''}` });
    return r.ok ? ['ready', url, b.rep] : r.stale ? 'stale' : r.blocked ? 'blocked' : 'retry-later';   // no answer: the lease runs out and the job is built again
  }
  const onSite = commit => !!commit && fs.existsSync(path.join(ROOT, 'artifacts', 'pushes.log')) && fs.readFileSync(path.join(ROOT, 'artifacts', 'pushes.log'), 'utf8').split('\n').some(l => l.split(' ')[0] === commit)
    && git('merge-base', '--is-ancestor', commit, 'HEAD').status === 0;
  async function doPublish(job) {
    if (onSite(job.commit)) {   // this generation was already pushed (its acknowledgement was lost): confirm it, never publish over it
      return liveRes(await step({ op: 'previewLive', job: job.key, gen: job.gen, commit: job.commit, reconciled: true }), job.gallery); }
    const m = /^(.+?) · (\d{4}-\d\d-\d\d)/.exec(job.approved || ''); if (!m) { await fail(job, 'No approval on the row. Tap Publish gallery again'); return 'blocked'; }
    const b = await build(job, job.held); if (b.error) { await fail(job, b.error); return 'blocked'; }
    const head = git('rev-parse', 'HEAD').stdout.trim(), undo = () => { git('reset', '-q', '--hard', head); git('clean', '-qfd', 'preview', 'photos'); };   // the gallery that was live stays live
    const p = spawnSync('python3', [PUBLISHER, '--build', b.site, '--listing', b.lf, '--by', m[1], '--on', m[2], '--repo', ROOT, '--approved', JSON.stringify(job.included), '--held', JSON.stringify(job.held), '--job', job.key, '--gen', String(job.gen)], { encoding: 'utf8' });
    if (p.status !== 0) { undo(); await fail(job, (p.stdout + p.stderr).trim().split('\n').pop().replace(/^NOT PUBLISHED: /, 'Not published: ').slice(0, 180)); return 'blocked'; }
    git('add', 'preview', 'photos', path.relative(ROOT, b.lf)); git('-c', 'user.name=Practice', '-c', 'user.email=practice@example.invalid', 'commit', '-q', '-m', 'Gallery for ' + job.home + ' (approved by ' + m[1] + ', gen ' + job.gen + ')');
    const g = spawnSync('python3', [GUARD, ROOT], { cwd: ROOT, encoding: 'utf8' });
    if (g.status !== 0) { undo(); await fail(job, 'The private-pages check refused it: ' + g.stdout.trim().split('\n')[0].slice(0, 140)); return 'blocked'; }
    const commit = git('rev-parse', 'HEAD').stdout.trim();
    await hook('beforePushing', job);
    const pu = await step({ op: 'previewPushing', job: job.key, gen: job.gen, lease: job.lease, commit });
    if (!pu.ok) { undo(); return pu.stale ? 'stale' : 'retry-later'; }   // re-tapped, taken over or no answer: this commit never leaves this computer
    if (hooks.failPush) { undo(); await fail(job, 'Push error: the site didn’t take it. The gallery that was live is unchanged'); return 'blocked'; }
    fs.appendFileSync(path.join(ROOT, 'artifacts', 'pushes.log'), commit + ' ' + job.key + ' ' + b.rep.page + '\n');   // the push
    if (hooks.loseAck) return 'ack-lost';   // the push went through; the engine never heard
    return liveRes(await step({ op: 'previewLive', job: job.key, gen: job.gen, commit }), b.rep.live_url, b.rep);   // idempotent; not confirmed: the row stays Pushing and the next run confirms it
  }
  async function doReconcile(job) {   // a row left Pushing: is its commit on the site? Then it's Live. If not, publish it again.
    if (onSite(job.commit)) {
      return liveRes(await step({ op: 'previewLive', job: job.key, gen: job.gen, commit: job.commit }), job.gallery); }
    await fail(job, 'Not on the site yet', 'reconcile'); return 'republish';
  }
  async function run(phase) {
    const done = [];
    for (let n = 0; n < 20; n++) {
      const c = await op({ op: 'previewClaim', phase: phase || 'all', worker: name });
      if (!c.ok) throw new Error('The engine refused this job: ' + (c.reason || 'no reason'));   // a wrong or office key fails loudly, never "nothing to do"
      if (!c.job) break;
      const j = c.job, res = c.phase === 'build' ? await doBuild(j) : c.phase === 'publish' ? await doPublish(j) : await doReconcile(j);
      done.push([j.key, Array.isArray(res) ? res[0] : res].concat(Array.isArray(res) ? res.slice(1) : []));
      if (o.once) break;
    }
    return done;
  }
  return { run, op, driveList };
}
module.exports = { makeWorker };
if (require.main === module) (async () => {
  const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  const w = makeWorker({ engine: arg('--engine'), key: arg('--key'), drive: arg('--drive'), images: arg('--images'), root: arg('--root'), listings: arg('--listings'), origin: arg('--origin') });
  const phase = arg('--phase', 'all'); console.log(JSON.stringify({ done: await w.run(phase === 'start' || phase === 'finish' ? 'build' : phase) }));
})().catch(e => { console.error(e); process.exit(1); });
