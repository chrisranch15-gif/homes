// The privacy gate decides on content, not status, and "denied" only on a refusal it positively recognises (PR #10 privacy test and
// Codex's review, Dec 3, 2026). A local practice host answers each way a real host might; nothing here reaches the internet.
//   node source/practice/privacy_gate_check.js
'use strict';
const http = require('http'), crypto = require('crypto'), { privacyGate } = require('./preview_worker.js');
const MARKER = 'ranch-review-' + crypto.randomBytes(12).toString('hex'), PHOTO = crypto.randomBytes(4096), SHA = crypto.createHash('sha256').update(PHOTO).digest('hex');
const SHELL = '<!doctype html><title>App</title><div id="root"></div><script src="/app.js"></script>';   // a generic app shell: 200, no content, not the sign-in page
const SIGNIN = '<!doctype html><title>Sign in</title><main data-practice-signin="v1"><h1>Sign in to view this review copy</h1></main>';   // the host's known sign-in page
const SIG = [['data-practice-signin="v1"', 'Sign in to view this review copy']];
const SIGNIN_UTF8 = '<!doctype html><meta charset="utf-8"><main data-practice-signin="v2"><h1>You’ll need to sign in · first</h1></main>';   // its stable, specific content (the proof records the real host's)
const CHALLENGE = '<!doctype html><title>Just a moment...</title><script src="/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1"></script>';
const routes = {
  '/signin': (q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(SIGNIN); },
  '/photo-signin': (q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(SIGNIN); },
  '/transformed': (q, s) => { s.writeHead(200, { 'content-type': 'application/octet-stream' }); s.end(Buffer.concat([PHOTO.slice(0, 2048), Buffer.from('re-encoded')])); },
  '/forbidden-image': (q, s) => { s.writeHead(403, { 'content-type': 'image/webp' }); s.end(crypto.randomBytes(512)); },
  '/teapot': (q, s) => { s.writeHead(418, { 'content-type': 'text/plain' }); s.end('no'); },
  '/bad': (q, s) => { s.writeHead(400, { 'content-type': 'text/html' }); s.end('<html>bad request</html>'); },
  '/gone': (q, s) => { s.writeHead(410, { 'content-type': 'text/html' }); s.end('<html>gone</html>'); },
  '/signin-utf8': (q, s) => { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(SIGNIN_UTF8); },
  '/signin-404': (q, s) => { s.writeHead(404, { 'content-type': 'text/html' }); s.end(SIGNIN); },
  '/forbidden-bytes': (q, s) => { s.writeHead(403, { 'content-type': 'application/octet-stream' }); s.end(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(512)])); },
  '/forbidden-untyped-webp': (q, s) => { s.writeHead(403); s.end(Buffer.concat([Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'latin1'), crypto.randomBytes(256)])); },
  '/cf-block': (q, s) => { s.writeHead(403, { 'content-type': 'text/html' }); s.end('<html><title>Access denied | x used Cloudflare to restrict access</title><span class="cf-error-details">error code: 1020</span></html>'); },
  '/cf-plain': (q, s) => { s.writeHead(403, { 'content-type': 'text/plain' }); s.end('error code: 1020'); },
  '/bad-location': (q, s) => { s.writeHead(302, { location: 'http://[bad' }); s.end(); },
  '/shell': (q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(SHELL); },
  '/page': (q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end('<html><head><meta name="ranch-review" content="' + MARKER + '"></head><body>review</body></html>'); },
  '/photo': (q, s) => { s.writeHead(200, { 'content-type': 'image/webp' }); s.end(PHOTO); },
  '/other-photo': (q, s) => { s.writeHead(200, { 'content-type': 'image/webp' }); s.end(crypto.randomBytes(4096)); },
  '/challenge-header': (q, s) => { s.writeHead(403, { 'content-type': 'text/html', 'cf-mitigated': 'challenge' }); s.end('<html>blocked</html>'); },
  '/challenge-page': (q, s) => { s.writeHead(403, { 'content-type': 'text/html' }); s.end(CHALLENGE); },
  '/challenge-200': (q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(CHALLENGE); },
  '/to-signin': (q, s) => { s.writeHead(302, { location: 'https://claude.ai/login?returnTo=%2Fartifact%2Fx' }); s.end(); },
  '/to-page': (q, s) => { s.writeHead(302, { location: '/page' }); s.end(); },
  '/to-photo': (q, s) => { s.writeHead(302, { location: '/photo' }); s.end(); },
  '/loop': (q, s) => { s.writeHead(302, { location: '/loop' }); s.end(); },
  '/forbidden': (q, s) => { s.writeHead(403, { 'content-type': 'text/plain' }); s.end('Forbidden'); },
  '/missing': (q, s) => { s.writeHead(404, { 'content-type': 'text/plain' }); s.end('Not found'); },
  '/error': (q, s) => { s.writeHead(503, { 'content-type': 'text/html' }); s.end('<html>upstream error</html>'); },
  '/error-with-page': (q, s) => { s.writeHead(503, { 'content-type': 'text/html' }); s.end('<html>' + MARKER + ' the review copy, served with an error status</html>'); },
  '/to-authuser': (q, s) => { s.writeHead(302, { location: '/photo?authuser=0' }); s.end(); },
  '/photo-shell': (q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(SHELL); },
  '/busy': (q, s) => { s.writeHead(429); s.end(); },
  '/hang': () => { },   // never answers
};
let fails = 0; const ok = (c, what, more) => { console.log((c ? 'ok    ' : 'FAIL  ') + what + (more && !c ? ' :: ' + more : '')); if (!c) fails++; };
let inFlight = 0, peak = 0;
const server = http.createServer((q, s) => { inFlight++; peak = Math.max(peak, inFlight); s.on('close', () => inFlight--);
  const n = /^\/many\/(\w+)\/\d+$/.exec(q.url.split('?')[0]); if (n) return setTimeout(() => routes['/' + n[1]](q, s), 5);   // many files, each a little slow
  (routes[q.url.split('?')[0]] || routes['/missing'])(q, s); });
server.listen(0, '127.0.0.1', async () => {
  const B = 'http://127.0.0.1:' + server.address().port, want = { marker: MARKER }, o = { timeoutMs: 400 };
  const o2 = { timeoutMs: 400, signInShell: SIG };
  const gate = (page, ...assets) => privacyGate(B + page, assets.map(a => ({ url: B + a, sha256: SHA })), want, o2);
  const many = (n, at, kind) => Array.from({ length: n }, (_, i) => ({ url: B + '/many/' + (i === at ? kind : 'forbidden') + '/' + i, sha256: SHA }));
  try {
    // denied: only a refusal the gate positively recognises
    let r = await gate('/signin', '/forbidden'); ok(r.page === 'denied' && r.asset === 'denied', 'the known sign-in page (a 200, recognised by its own content) and a 403 photo: denied', JSON.stringify(r));
    r = await gate('/to-signin', '/to-signin'); ok(r.page === 'denied' && r.asset === 'denied', 'a redirect to sign-in: denied', JSON.stringify(r));
    r = await gate('/forbidden', '/photo-signin'); ok(r.page === 'denied' && r.asset === 'denied', 'a plain 403 page, and the known sign-in page where the photo should be: denied', JSON.stringify(r));
    // open: the real content, whatever the status
    r = await gate('/page', '/photo'); ok(r.page === 'open' && r.asset === 'open', 'a 200 page with this build\'s marker, and the published bytes: open', JSON.stringify(r));
    r = await gate('/to-page', '/to-photo'); ok(r.page === 'open' && r.asset === 'open', 'a redirect elsewhere is judged by where it leads (the real content: open)', JSON.stringify(r));
    r = await gate('/error-with-page', '/forbidden'); ok(r.page === 'open', 'a 503 that carries the review copy: open (the content decides, not the status)', JSON.stringify(r));
    r = await gate('/signin-404', '/forbidden'); ok(r.page === 'denied', 'the known sign-in page answered with a 404: denied (recognised by its content)', JSON.stringify(r));
    r = await privacyGate(B + '/signin-utf8', [{ url: B + '/forbidden', sha256: SHA }], want, { timeoutMs: 400, signInShell: [['data-practice-signin="v2"', 'You’ll need to sign in · first']] }); ok(r.page === 'denied', 'a recorded signature with curly quotes and a middle dot matches (read as UTF-8)', JSON.stringify(r));
    r = await gate('/signin', '/to-authuser'); ok(r.asset === 'open', 'a redirect whose address merely mentions "auth" is followed, not taken for sign-in', JSON.stringify(r));
    // unknown: everything the gate doesn't positively recognise
    r = await gate('/shell', '/photo-shell'); ok(r.page === 'unknown' && r.asset === 'unknown', 'a generic 200 app shell that is not the sign-in page (page and photo): unknown, never denied', JSON.stringify(r));
    r = await privacyGate(B + '/signin', [{ url: B + '/forbidden', sha256: SHA }], want, o); ok(r.page === 'unknown' && r.asset === 'denied', 'with no sign-in signature recorded, even the sign-in page is unknown (holds the gallery)', JSON.stringify(r));
    r = await privacyGate(B + '/signin', [{ url: B + '/forbidden', sha256: SHA }], want, { timeoutMs: 400, signInShell: [['Sign', 'in']] }); ok(r.page === 'unknown', 'a signature too vague to be specific (short strings) is ignored: unknown', JSON.stringify(r));
    r = await privacyGate(B + '/shell', [{ url: B + '/forbidden', sha256: SHA }], want, { timeoutMs: 400, signInShell: [['<div id="root"></div>']] }); ok(r.page === 'unknown', 'a one-string signature (an app shell\'s markup) is ignored: unknown', JSON.stringify(r));
    r = await gate('/signin', '/transformed'); ok(r.asset === 'unknown', 'a transformed image with a generic content-type (application/octet-stream): unknown, never denied', JSON.stringify(r));
    r = await gate('/signin', '/other-photo'); ok(r.asset === 'unknown', 'a 200 image that isn\'t the published bytes (maybe re-encoded): unknown, never denied', JSON.stringify(r));
    r = await gate('/signin', '/forbidden-image'); ok(r.asset === 'unknown', 'a 403 that still carries image bytes: unknown, not a clean refusal', JSON.stringify(r));
    r = await gate('/signin', '/forbidden-bytes'); ok(r.asset === 'unknown', 'a 403 carrying image bytes labelled application/octet-stream: unknown', JSON.stringify(r));
    r = await gate('/signin', '/forbidden-untyped-webp'); ok(r.asset === 'unknown', 'a 403 carrying WebP bytes with no content-type: unknown', JSON.stringify(r));
    r = await gate('/cf-block', '/cf-plain'); ok(r.page === 'unknown' && r.asset === 'unknown', 'a firewall block (Cloudflare 1020, page or plain text): unknown, never denied', JSON.stringify(r));
    r = await gate('/bad-location', '/bad-location'); ok(r.page === 'unknown' && r.asset === 'unknown' && /broke/.test(r.why), 'a malformed redirect on the page or a file: unknown, and the gate still answers', JSON.stringify(r));
    r = await gate('/teapot', '/bad'); ok(r.page === 'unknown' && r.asset === 'unknown', 'an unrecognised 4xx (418, 400): unknown', JSON.stringify(r));
    r = await gate('/missing', '/gone'); ok(r.page === 'unknown' && r.asset === 'unknown', 'a 404 or 410 right after publishing (most likely the wrong address): unknown', JSON.stringify(r));
    r = await gate('/challenge-header', '/challenge-page'); ok(r.page === 'unknown' && r.asset === 'unknown', 'a 403 bot challenge (cf-mitigated, or a challenge page): unknown, never denied', JSON.stringify(r));
    r = await gate('/challenge-200', '/photo'); ok(r.page === 'unknown' && r.asset === 'open', 'a 200 challenge page: unknown; the real photo bytes: open', JSON.stringify(r));
    r = await gate('/error', '/busy'); ok(r.page === 'unknown' && r.asset === 'unknown', 'a 503 without the content and a 429: unknown', JSON.stringify(r));
    r = await gate('/hang', '/loop'); ok(r.page === 'unknown' && r.asset === 'unknown' && /timed out/.test(r.why), 'a timeout and a redirect loop: unknown', JSON.stringify(r));
    r = await privacyGate('http://127.0.0.1:1/x', [{ url: 'http://127.0.0.1:1/y', sha256: SHA }], want, o2); ok(r.page === 'unknown' && r.asset === 'unknown' && /network error/.test(r.why), 'no answer at all (network error): unknown', JSON.stringify(r));
    r = await privacyGate(B + '/page', [{ url: B + '/photo', sha256: '' }], { marker: '' }, o2); ok(r.page === 'unknown' && r.asset === 'unknown', 'with no marker or file hash to compare: unknown, never denied by default', JSON.stringify(r));
    // every file, however many
    r = await gate('/signin', '/forbidden', '/missing', '/photo'); ok(r.asset === 'open' && /files \(3\)/.test(r.why), 'every file is checked: one that opens makes it open', JSON.stringify(r));
    r = await gate('/signin', '/forbidden', '/challenge-header'); ok(r.asset === 'unknown', 'one file behind a challenge holds it (unknown)', JSON.stringify(r));
    peak = 0; r = await privacyGate(B + '/signin', many(120, 95, 'photo'), want, o2); ok(r.asset === 'open' && /files \(120\): #96 /.test(r.why), 'an open file at #96 of 120 (past the old 80 cap): open', JSON.stringify(r));
    ok(peak > 1 && peak <= 7, 'at most 6 files are fetched at once (plus the page)', 'peak ' + peak);
    r = await privacyGate(B + '/signin', many(120, 110, 'shell'), want, o2); ok(r.asset === 'unknown' && /#111 /.test(r.why), 'an unknown file at #111 of 120: unknown', JSON.stringify(r));
    r = await privacyGate(B + '/signin', many(120, -1), want, o2); ok(r.page === 'denied' && r.asset === 'denied' && /files \(120\)/.test(r.why), '120 files, every one refused: denied', JSON.stringify(r));
    r = await privacyGate(B + '/signin', many(40, 39, 'hang'), want, { timeoutMs: 5000, totalMs: 300, signInShell: SIG }); ok(r.asset === 'unknown' && /timed out|in time/.test(r.why), 'the overall time limit runs out before every file is decided: unknown', JSON.stringify(r));
    r = await privacyGate(B + '/signin', [{ url: B + '/forbidden', sha256: SHA }, { url: B + '/x', sha256: SHA }], want, { signInShell: SIG, fetch: async u => /\/x$/.test(u) ? { status: 403, headers: { get() { throw new Error('broken'); } }, arrayBuffer: async () => new ArrayBuffer(0) } : fetch(u, { redirect: 'manual' }) });
    ok(r.asset === 'unknown' && /broke/.test(r.why) && /^files \(2\): #2 /.test(r.why) && r.why.length <= 160, 'a check that breaks part way: that file is unknown, never left out', JSON.stringify(r));
  } catch (e) { ok(false, 'the check ran to the end', e && e.stack); }
  server.close(); console.log(fails ? `Privacy gate: ${fails} failed` : 'Privacy gate: all passed'); process.exit(fails ? 1 : 0);
});
