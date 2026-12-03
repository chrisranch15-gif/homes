// Practice stand-in for the job in listing-launch.md ("Photos are in Drive"): the same steps, in the same order, against the practice
// engine. Where the real run uses Claude's connectors and git, this uses their practice twins:
//   the engine's worker ops (previewClaim, previewBeat, previewReady, previewPushing, previewLive, previewFail) -> the same ops, with the job's own worker key
//                              (WRITER_KEYS, entity "preview-job"), never the office key: the engine refuses that key for these steps
//   Google Drive connector  -> the pretend Drive file (gas_sim.js driveApp) and a folder of images named by file id
//   private claude.ai artifact (Chris's review copy) -> <root>/artifacts/<id>/g<generation>/, which server.js serves only to the signed-in owner
//   commit and push to main -> gallery_publish.py into a fresh clone of <root> (a practice git repo served by server.js), a commit,
//                              private_paths.py, then a compare-and-swap push to <root> (recorded in <root>/artifacts/pushes.log)
// Every write that matters goes through the engine's fence: a worker whose job was tapped again, relinked or re-approved meanwhile is told
// "stale" and throws its work away. Nothing is linked, published or pushed for an old generation.
//   node source/practice/preview_worker.js --engine URL --key WORKER_KEY --drive drive.json --images DIR --root DIR [--listings DIR inside root] [--origin URL] [--sign-in-shell signature.json] [--phase build|publish|all]
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { spawnSync } = require('child_process');
const BUILDER = path.join(__dirname, '../public-site/drive_preview.py'), PUBLISHER = path.join(__dirname, '../public-site/gallery_publish.py'), GUARD = path.join(__dirname, '../checks/private_paths.py');
const PK = require('../app/src/preview.js');

// The privacy gate (PR #10 privacy test, Dec 3, 2026; decided positively after Codex's review the same day): signed-out fetches of the
// review copy and of EVERY file it serves, each one sorted into one of three answers. Nothing is "denied" by default.
//   open:    the page's body carries this build's marker (whatever the status, even a 5xx), or a file's bytes hash-match the published file.
//   denied:  only a positively recognised refusal, and only without the content:
//            - an explicit 401 or 403 that is not a bot challenge or a firewall block (no cf-mitigated header, no challenge or block
//              page) and carries no image or other binary body;
//            - a 3xx whose Location is a sign-in page (by its path or host, not any address that merely mentions "auth");
//            - the host's known sign-in page, answered with a 2xx or a 404, recognised by its stable, specific content
//              (opts.signInShell: a list of signatures, each two or more strings of 8+ characters that must ALL appear in the body).
//              Until the real host's page is recorded by the proof (source/design/preview-privacy-proof.md, step 8), the list is
//              empty and such a page is "unknown", which holds the gallery.
//   unknown: everything else. An unrecognised 200 body or a generic app shell, a 2xx file that isn't the published bytes (re-encoded,
//            transformed, any content-type), an unrecognised 404 or any other 4xx, a 429 or 5xx without the content, a bot challenge
//            or firewall block, a redirect loop or one that leads nowhere decidable, a network error, a timeout, a check that breaks,
//            and any file not checked before the overall time limit. Unknown is never "denied": it holds the gallery.
// A bare 404 is unknown, not denied: right after publishing, the file exists, so a 404 most likely means the gate is looking at the
// wrong address, which is exactly how a public copy could pass unseen.
// Every file is checked, with at most opts.concurrency (default 6) fetches at once and an overall limit of opts.totalMs (default 120 s).
// The page URL must be the one that serves the review copy's own HTML (the proof's step 8 checks the owner reads it as "open").
const CHALLENGE = /cf[-_]chl|challenge-platform|cf-challenge|Just a moment\.\.\.|Attention Required! \| Cloudflare|used Cloudflare to restrict access|Sorry, you have been blocked|error code:? ?10\d\d|cf-error-details|Request blocked|Access Denied<\/title>[\s\S]*Reference ?#/i;
const BINARY = b => b.length > 0 && (/^(\xff\xd8\xff|\x89PNG|GIF8|RIFF....WEBP|....ftyp)/.test(b.slice(0, 16).toString('latin1')) || b.slice(0, 512).includes(0));   // image magic bytes, or any NUL: not a text refusal
const signIn = loc => { try { const u = new URL(loc, 'http://x'); return /^\/(login|log-in|signin|sign-in|sign_in|auth\/(login|signin)|oauth\/authorize)(\/|$)/i.test(u.pathname) || /^(login|signin|accounts|auth)\./i.test(u.hostname); } catch (e) { return false; } };
const shellsOf = list => (Array.isArray(list) ? list : []).filter(s => Array.isArray(s) && s.length >= 2 && s.every(x => typeof x === 'string' && x.trim().length >= 8));
async function privacyGate(page, assets, want, opts) {
  opts = opts || {};
  const ms = opts.timeoutMs || 15000, fetchFn = opts.fetch || fetch, deadline = Date.now() + (opts.totalMs || 120000), width = Math.max(1, Math.min(16, opts.concurrency || 6));
  const shells = shellsOf(opts.signInShell), isShell = text => shells.some(s => s.every(x => text.includes(x)));
  const failed = e => /abort|timeout/i.test(String(e && (e.name + e.message))) ? 'timed out' : null;
  const look = async (u, decide, hops) => {
    const left = deadline - Date.now(); if (left <= 0) return { v: 'unknown', why: 'not checked in time' };
    let r; try { r = await fetchFn(u, { redirect: 'manual', signal: AbortSignal.timeout(Math.min(ms, left)) }); } catch (e) { return { v: 'unknown', why: failed(e) || 'no answer (network error)' }; }
    let body; try { body = Buffer.from(await r.arrayBuffer()); } catch (e) { return { v: 'unknown', why: failed(e) || 'the answer broke off' }; }   // always read: no socket left open
    if (decide(body)) return { v: 'open', why: r.status + ' with the real content' };   // the content decides first: present is open, whatever the status
    const text = body.slice(0, 200000).toString('utf8'), type = r.headers.get('content-type') || '';
    if (r.headers.get('cf-mitigated') || CHALLENGE.test(text)) return { v: 'unknown', why: r.status + ' bot challenge or firewall block' };
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get('location') || '';
      if (loc && signIn(loc)) return { v: 'denied', why: r.status + ' to sign-in' };
      if ((hops || 0) >= 5 || !loc) return { v: 'unknown', why: r.status + ' redirect leads nowhere decidable' };
      return look(new URL(loc, u).href, decide, (hops || 0) + 1);   // a redirect elsewhere: judged by where it leads
    }
    if ((r.status === 401 || r.status === 403) && !/^image\//i.test(type) && !BINARY(body)) return { v: 'denied', why: r.status + ' refused' };
    if (((r.status >= 200 && r.status < 300) || r.status === 404) && isShell(text)) return { v: 'denied', why: r.status + ' known sign-in page' };
    return { v: 'unknown', why: r.status + ' unrecognised' };
  };
  const guarded = async (u, decide) => { try { return await look(u, decide); } catch (e) { return { v: 'unknown', why: 'the check broke (' + String(e && e.message).slice(0, 40) + ')' }; } };
  const list = Array.isArray(assets) ? assets : [];
  if (!/^ranch-review-[a-f0-9]{16,}$/.test(String((want || {}).marker || '')) || !list.length || !list.every(a => a && a.url && /^[a-f0-9]{64}$/.test(String(a.sha256 || ''))))
    return { page: 'unknown', asset: 'unknown', why: 'nothing to compare against (no marker or file hashes)' };   // never "denied" by default
  const p = await guarded(page, b => b.toString('utf8').includes(want.marker));
  const rs = list.map(() => ({ v: 'unknown', why: 'not checked' })); let next = 0;   // a file no lane reached stays unknown
  const lane = async () => { while (next < list.length) { const i = next++, a = list[i]; rs[i] = await guarded(a.url, b => crypto.createHash('sha256').update(b).digest('hex') === a.sha256); } };
  await Promise.all(Array.from({ length: Math.min(width, list.length) }, lane));
  const oi = rs.findIndex(x => x.v === 'open'), ui = rs.findIndex(x => x.v === 'unknown'), wi = oi >= 0 ? oi : ui >= 0 ? ui : 0;   // one open file is open; one unknown holds it
  // files first, short: the engine keeps the first 120 characters of this in the row's Reason
  return { page: p.v, asset: rs[wi].v, why: 'files (' + rs.length + '): ' + (rs.length > 1 ? '#' + (wi + 1) + ' ' : '') + rs[wi].why + '; page: ' + p.why };
}

function makeWorker(o) {
  const ENGINE = o.engine, KEY = o.key, ROOT = o.root, LISTINGS = o.listings || path.join(ROOT, 'source/listings'), ORIGIN = o.origin || ENGINE.replace(/\/engine$/, '');
  const hooks = o.hooks || {}, name = o.name || 'worker';
  if (path.relative(ROOT, LISTINGS).startsWith('..')) throw new Error('--listings must be inside --root: the listing facts file is published with the gallery');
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
    const marker = 'ranch-review-' + crypto.randomBytes(12).toString('hex'), html = fs.readFileSync(path.join(b.site, 'review.html'), 'utf8');   // this build's marker: only the real page carries it
    fs.writeFileSync(path.join(dest, 'index.html'), /<head(\s[^>]*)?>/i.test(html) ? html.replace(/<head(\s[^>]*)?>/i, m => m + '<meta name="ranch-review" content="' + marker + '">') : '<!-- ' + marker + ' -->' + html); fs.cpSync(path.join(b.site, 'photos'), path.join(dest, 'photos'), { recursive: true });
    if (fs.existsSync(path.join(b.site, 'brand'))) fs.cpSync(path.join(b.site, 'brand'), path.join(dest, 'brand'), { recursive: true });
    fs.appendFileSync(path.join(ROOT, 'artifacts', 'publishes.log'), id + '/g' + job.gen + ' ' + job.key + '\n');
    const url = ORIGIN + '/artifacts/' + id + '/g' + job.gen + '/';
    // every file the review copy serves besides its page: photos (held ones too), the signature, any stylesheet or script. All of them, no cap.
    const files = fs.readdirSync(dest, { recursive: true }).map(String).filter(n => n !== 'index.html' && fs.statSync(path.join(dest, n)).isFile()).sort();
    const assets = files.map(n => ({ url: url + n.split(path.sep).join('/'), sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(dest, n))).digest('hex') }));
    const gate = hooks.gate ? await hooks.gate(url, assets) : await privacyGate(url, assets, { marker }, { signInShell: o.signInShell });
    await hook('beforeReady', job);
    const r = await step({ op: 'previewReady', job: job.key, gen: job.gen, lease: job.lease, review: url, gallery: b.rep.live_url, included: b.rep.included, held: b.rep.held_pins, privateCheck: gate,
      summary: `${b.rep.photos} photos${b.rep.plans ? ', ' + b.rep.plans + ' floor plans' : ', no floor plan'}${b.rep.held.length ? ', ' + b.rep.held.length + ' held back' : ''}` });
    return r.ok ? ['ready', url, b.rep] : r.stale ? 'stale' : r.held ? 'held' : r.blocked ? 'blocked' : 'retry-later';   // no answer: the lease runs out and the job is built again
  }
  // The site is <root>, a git repository standing in for main on GitHub. Each publish works in its OWN clone, and a push is a compare-and-swap:
  // it lands only if main is still exactly the commit this build started from (--force-with-lease=<branch>:<parent>, never a rebase, never
  // a retry on a newer main). So a publisher paused after its Pushing answer can never land later on top of anything newer.
  git('config', 'receive.denyCurrentBranch', 'updateInstead');   // practice only: the served copy updates when a push lands
  const BR = git('rev-parse', '--abbrev-ref', 'HEAD').stdout.trim(), gw = (w, ...a) => spawnSync('git', a, { cwd: w, encoding: 'utf8' });
  const ID = ['-c', 'user.name=Practice', '-c', 'user.email=practice@example.invalid'];
  const clone = () => { const w = fs.mkdtempSync(path.join(os.tmpdir(), 'publish-')); if (spawnSync('git', ['clone', '-q', ROOT, w], { encoding: 'utf8' }).status === 0) return w; drop(w); return null; };
  const drop = w => { if (w) fs.rmSync(w, { recursive: true, force: true }); };
  const push = (w, parent) => gw(w, 'push', '-q', '--force-with-lease=' + BR + ':' + parent, 'origin', 'HEAD:' + BR).status === 0;   // lands only on its own parent
  const answer = (f, yes) => f.ok ? yes : f.stale ? 'stale' : 'ack-lost';   // no answer is never read as "stale" or as done
  // Where does this commit stand? Decided on ONE snapshot of main (a fresh clone): it is in main ("landed"), or main's door is shut on it
  // by an empty "retired" commit pushed on that same tip with the compare-and-swap ("shut": it can never land now), or main kept moving
  // and neither could be done ("unsettled": try again on the next run; nothing is published meanwhile).
  function settle(job, commit) {
    for (let n = 0; n < 3; n++) {
      const w = clone(); if (!w) continue;
      try {
        const tip = gw(w, 'rev-parse', 'HEAD').stdout.trim();
        if (/^[a-f0-9]{7,40}$/.test(commit || '') && gw(w, 'merge-base', '--is-ancestor', commit, tip).status === 0) return 'landed';
        if (gw(w, ...ID, 'commit', '-q', '--allow-empty', '-m', 'Gallery job ' + job.key + ' gen ' + job.gen + ': commit ' + String(commit || 'none').slice(0, 12) + ' is retired (it never reached the site)').status !== 0) continue;
        if (push(w, tip)) { fs.mkdirSync(path.join(ROOT, 'artifacts'), { recursive: true }); fs.appendFileSync(path.join(ROOT, 'artifacts', 'fences.log'), job.key + ' ' + job.gen + ' ' + (commit || '-') + '\n'); return 'shut'; }
      } finally { drop(w); }
    }
    return 'unsettled';
  }
  const confirm = async (job, commit, reconciled, url, rep) => { await hook('beforeLive', job); return liveRes(await step(Object.assign({ op: 'previewLive', job: job.key, gen: job.gen, commit }, reconciled ? { reconciled: true } : {})), url, rep); };
  const again = async (job, why) => answer(await step({ op: 'previewFail', job: job.key, gen: job.gen, lease: job.lease, reason: why, phase: 'reconcile' }), 'republish');
  async function doPublish(job) {
    if (job.commit) {   // a row that still carries a commit nobody confirmed or retired: settle it before building anything new
      const [c, older] = job.commit.split('@'), st = settle(job, c);   // "<sha>@<gen>": an older generation's, kept through Chris's tap
      if (st === 'landed' && !older) return confirm(job, c, true, job.gallery);   // this generation's, already pushed (its acknowledgement lost): confirm it, never publish over it
      if (st === 'unsettled') return 'ack-lost';   // (counted by the engine: 6 runs, then Blocked)
    }   // retired, or an older generation's that landed: this generation is published over it, on the main that has it
    const m = /^(.+?) · (\d{4}-\d\d-\d\d)/.exec(job.approved || ''); if (!m) { await fail(job, 'No approval on the row. Tap Publish gallery again'); return 'blocked'; }
    const b = await build(job, job.held); if (b.error) { await fail(job, b.error); return 'blocked'; }
    const lrel = path.relative(ROOT, b.lf);
    const w = clone(); if (!w) { await fail(job, 'Push error: I couldn’t read the site. The gallery that was live is unchanged'); return 'blocked'; }
    try {   // the gallery that is live stays live: nothing here touches the site until the push
      const parent = gw(w, 'rev-parse', 'HEAD').stdout.trim();
      const p = spawnSync('python3', [PUBLISHER, '--build', b.site, '--listing', path.join(w, lrel), '--by', m[1], '--on', m[2], '--repo', w, '--approved', JSON.stringify(job.included), '--held', JSON.stringify(job.held), '--job', job.key, '--gen', String(job.gen)], { encoding: 'utf8' });
      if (p.status !== 0) { await fail(job, (p.stdout + p.stderr).trim().split('\n').pop().replace(/^NOT PUBLISHED: /, 'Not published: ').slice(0, 180)); return 'blocked'; }
      gw(w, 'add', 'preview', 'photos', lrel); const c = gw(w, ...ID, 'commit', '-q', '-m', 'Gallery for ' + job.home + ' (approved by ' + m[1] + ', gen ' + job.gen + ')');
      const commit = gw(w, 'rev-parse', 'HEAD').stdout.trim();
      if (c.status !== 0 || !commit || commit === parent) { await fail(job, 'Not published: nothing new to commit for this gallery'); return 'blocked'; }   // never record a commit that is already on main as this one
      const g = spawnSync('python3', [GUARD, w], { cwd: w, encoding: 'utf8' });
      if (g.status !== 0) { await fail(job, 'The private-pages check refused it: ' + g.stdout.trim().split('\n')[0].slice(0, 140)); return 'blocked'; }
      await hook('beforePushing', job);
      const pu = await step({ op: 'previewPushing', job: job.key, gen: job.gen, lease: job.lease, commit });
      if (!pu.ok) return pu.stale ? 'stale' : 'retry-later';   // re-tapped, taken over or no answer: this commit never leaves this computer
      await hook('afterPushingAck', job, commit);   // (practice: a publisher that stalls here, holding a positive answer)
      if (hooks.failPush) { await op({ op: 'previewFail', job: job.key, gen: job.gen, lease: job.lease, reason: 'Push error: the site didn’t take it. The gallery that was live is unchanged', notPushed: true }); return 'blocked'; }   // refused before it reached the site
      if (!push(w, parent)) {   // refused, or no clear answer. Look at main itself, never rebase
        const v = clone(); let tip = ''; try { tip = v ? gw(v, 'rev-parse', 'HEAD').stdout.trim() : ''; if (v && gw(v, 'merge-base', '--is-ancestor', commit, tip).status === 0) tip = 'landed'; } finally { drop(v); }
        if (tip === 'landed') { fs.appendFileSync(path.join(ROOT, 'artifacts', 'pushes.log'), commit + ' ' + job.key + ' ' + b.rep.page + '\n'); return confirm(job, commit, false, b.rep.live_url, b.rep); }   // it landed after all
        if (!tip || tip === parent) return 'push-error';   // main didn't move: the outcome isn't certain. The row stays Pushing; the next run settles it
        return again(job, 'main moved before the push, so it is built again on the new main');   // main moved on without it: it can never land. Still ours: published again; taken over: stale
      }
      fs.appendFileSync(path.join(ROOT, 'artifacts', 'pushes.log'), commit + ' ' + job.key + ' ' + b.rep.page + '\n');   // the push (practice record)
      if (hooks.loseAck) return 'ack-lost';   // the push went through; the engine never heard
      return confirm(job, commit, false, b.rep.live_url, b.rep);   // idempotent; not confirmed: the row stays Pushing and the next run confirms it
    } finally { drop(w); }
  }
  // A row left Pushing: its commit is on the site (confirm it), or its outcome is unknown: the publisher may only be paused, holding a
  // commit that could still land. Before anything is published again, main's door is shut on it (settle). Only then back to Publishing.
  async function doReconcile(job) {
    const st = settle(job, job.commit);
    if (st === 'landed') return confirm(job, job.commit, false, job.gallery);
    if (st === 'shut') return again(job, 'the last push never reached the site');
    return 'ack-lost';   // main kept moving: the next run tries again (3 runs, then the engine says Blocked)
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
module.exports = { makeWorker, privacyGate };
if (require.main === module) (async () => {
  const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  // the host's recorded sign-in page signature (the proof, step 8): checked here, loudly, so a mistyped file never silently holds every gallery
  const sig = arg('--sign-in-shell') ? JSON.parse(fs.readFileSync(arg('--sign-in-shell'), 'utf8')) : undefined;
  if (sig !== undefined && (!Array.isArray(sig) || !sig.length || shellsOf(sig).length !== sig.length)) { console.error('--sign-in-shell: expected [["specific string", "another specific string", ...], ...], each list 2+ strings of 8+ characters'); process.exit(2); }
  const w = makeWorker({ engine: arg('--engine'), key: arg('--key'), drive: arg('--drive'), images: arg('--images'), root: arg('--root'), listings: arg('--listings'), origin: arg('--origin'),
    signInShell: sig });
  const phase = arg('--phase', 'all'); console.log(JSON.stringify({ done: await w.run(phase === 'start' || phase === 'finish' ? 'build' : phase) }));
})().catch(e => { console.error(e); process.exit(1); });
