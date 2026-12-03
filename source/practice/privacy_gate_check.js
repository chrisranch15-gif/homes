// The privacy gate decides on content, not status (PR #10 privacy test, Dec 3, 2026). A local practice host answers each way a real
// host might; nothing here reaches the internet.
//   node source/practice/privacy_gate_check.js
'use strict';
const http = require('http'), crypto = require('crypto'), { privacyGate } = require('./preview_worker.js');
const MARKER = 'ranch-review-' + crypto.randomBytes(12).toString('hex'), PHOTO = crypto.randomBytes(4096), SHA = crypto.createHash('sha256').update(PHOTO).digest('hex');
const SHELL = '<!doctype html><title>Claude</title><div id="root"></div><script src="/app.js"></script>';   // a sign-in shell: 200, no content
const CHALLENGE = '<!doctype html><title>Just a moment...</title><script src="/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1"></script>';
const routes = {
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
const server = http.createServer((q, s) => (routes[q.url.split('?')[0]] || routes['/missing'])(q, s));
server.listen(0, '127.0.0.1', async () => {
  const B = 'http://127.0.0.1:' + server.address().port, want = { marker: MARKER }, o = { timeoutMs: 400 };
  const gate = (page, ...assets) => privacyGate(B + page, assets.map(a => ({ url: B + a, sha256: SHA })), want, o);
  try {
    let r = await gate('/shell', '/forbidden'); ok(r.page === 'denied' && r.asset === 'denied', 'a 200 sign-in shell (no marker) and a 403 photo: denied', JSON.stringify(r));
    r = await gate('/challenge-header', '/challenge-page'); ok(r.page === 'unknown' && r.asset === 'unknown', 'a 403 bot challenge (cf-mitigated, or a challenge page): unknown, never denied', JSON.stringify(r));
    r = await gate('/challenge-200', '/photo'); ok(r.page === 'unknown' && r.asset === 'open', 'a 200 challenge page: unknown; the real photo bytes: open', JSON.stringify(r));
    r = await gate('/to-signin', '/to-signin'); ok(r.page === 'denied' && r.asset === 'denied', 'a redirect to sign-in: denied', JSON.stringify(r));
    r = await gate('/page', '/photo'); ok(r.page === 'open' && r.asset === 'open', 'a 200 page with this build\'s marker, and the published bytes: open', JSON.stringify(r));
    r = await gate('/to-page', '/to-photo'); ok(r.page === 'open' && r.asset === 'open', 'a redirect elsewhere is judged by where it leads (the real content: open)', JSON.stringify(r));
    r = await gate('/missing', '/photo-shell'); ok(r.page === 'denied' && r.asset === 'denied', 'a 404, and a 200 sign-in shell where the photo should be: denied', JSON.stringify(r));
    r = await gate('/shell', '/other-photo'); ok(r.asset === 'unknown', 'a 200 image that isn\'t the published bytes (maybe re-encoded): unknown, never denied', JSON.stringify(r));
    r = await gate('/error', '/busy'); ok(r.page === 'unknown' && r.asset === 'unknown', 'a 503 without the content and a 429: unknown', JSON.stringify(r));
    r = await gate('/error-with-page', '/forbidden'); ok(r.page === 'open', 'a 503 that carries the review copy: open (the content decides, not the status)', JSON.stringify(r));
    r = await gate('/shell', '/to-authuser'); ok(r.asset === 'open', 'a redirect whose address merely mentions "auth" is followed, not taken for sign-in', JSON.stringify(r));
    r = await gate('/shell', '/forbidden', '/missing', '/photo'); ok(r.asset === 'open' && /photos \(3\)/.test(r.why), 'every photo is checked: one that opens makes it open', JSON.stringify(r));
    r = await gate('/shell', '/forbidden', '/challenge-header'); ok(r.asset === 'unknown', 'one photo behind a challenge holds it (unknown)', JSON.stringify(r));
    r = await gate('/hang', '/loop'); ok(r.page === 'unknown' && r.asset === 'unknown' && /timed out/.test(r.why), 'a timeout and a redirect loop: unknown', JSON.stringify(r));
    r = await privacyGate('http://127.0.0.1:1/x', [{ url: 'http://127.0.0.1:1/y', sha256: SHA }], want, o); ok(r.page === 'unknown' && r.asset === 'unknown' && /network error/.test(r.why), 'no answer at all (network error): unknown', JSON.stringify(r));
    r = await privacyGate(B + '/page', [{ url: B + '/photo', sha256: '' }], { marker: '' }, o); ok(r.page === 'unknown' && r.asset === 'unknown', 'with no marker or photo hash to compare: unknown, never denied by default', JSON.stringify(r));
  } catch (e) { ok(false, 'the check ran to the end', e && e.stack); }
  server.close(); console.log(fails ? `Privacy gate: ${fails} failed` : 'Privacy gate: all passed'); process.exit(fails ? 1 : 0);
});
