// Practice web app: serves this repo's built pages and a local copy of the engine at /engine, backed by a Sheet saved
// to a JSON file after every single cell write (like Google Sheets: each write lands on its own, so a run that dies
// half way leaves half its writes). Never contacts Google.
//   node source/practice/server.js --state /tmp/practice.json [--port 8765] [--crash-after-writes N]
// Pages get their engine address rewritten to this server, so the real portal and listing pages talk to practice data.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), url = require('url');
const { loadEngine, Book } = require('./gas_sim'), F = require('./fixture');
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const ROOT = path.resolve(arg('--root', path.join(__dirname, '../..'))), STATE = arg('--state', '/tmp/practice-sheet.json'), PORT = Number(arg('--port', 8765));
const CRASH_AFTER = Number(arg('--crash-after-writes', 0)), LIVE_API = /https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/g;

const book = new Book('P', fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : F.data());
const save = () => { const tmp = STATE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(book)); fs.renameSync(tmp, STATE); };
let writes = 0;
book.onWrite = () => { save(); writes++; if (CRASH_AFTER && writes >= CRASH_AFTER) { console.log('practice: crashing on purpose after ' + writes + ' writes'); process.exit(75); } };
if (!fs.existsSync(STATE)) save();
const PROPS = STATE + '.props';   // the engine's Script properties survive a restart too (ripple memory, keys)
let CLOCK = 0; { const real = Date.now; Date.now = () => real() + CLOCK; }   // practice only: "15 minutes later" without waiting 15 minutes
const DRIVE = arg('--drive', '');   // a pretend Drive (gas_sim.js driveApp), re-read on every call so a test can keep "uploading"
const E = loadEngine({ books: { P: book }, props: fs.existsSync(PROPS) ? JSON.parse(fs.readFileSync(PROPS, 'utf8')) : Object.assign({ SHEET_ID: 'P' }, arg('--office-key', '') ? { OFFICE_KEY: arg('--office-key', '') } : {},
  // --worker-key: the gallery job's own key, stored the way Chris would store it (only its SHA-256, in WRITER_KEYS), limited to the job's steps
  arg('--worker-key', '') ? { WRITER_KEYS: JSON.stringify({ [require('crypto').createHash('sha256').update(arg('--worker-key', '')).digest('base64url')]: { actor: 'preview-job', agent: 'owner', entities: ['preview-job'] } }) } : {}),
  drive: () => (DRIVE && fs.existsSync(DRIVE) ? JSON.parse(fs.readFileSync(DRIVE, 'utf8')) : { folders: {} }) });
const OWNER = encodeURIComponent(arg('--office-key', 'practice-owner'));
const saveProps = () => fs.writeFileSync(PROPS, JSON.stringify(E.props));

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
http.createServer((req, res) => {
  const u = url.parse(req.url, true), cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (u.pathname === '/engine') {
    const reply = o => { res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors)); res.end(typeof o === 'string' ? o : JSON.stringify(o)); };
    if (req.method === 'GET') { const o = E.get(u.query); saveProps(); return reply(o); }
    let body = ''; req.on('data', c => body += c); req.on('end', () => { const o = E.post(JSON.parse(body || '{}')); saveProps(); reply(o); });
    return;
  }
  if (u.pathname === '/__practice/ripple') {   // the engine's 15-minute timer, on demand; clock=N moves the engine's clock N minutes ahead first
    if (u.query.clock) CLOCK += Number(u.query.clock) * 60000;
    E.cache.clear(); if (u.query.preview) E.props.previewTick = '0'; E.call('ripple_'); saveProps(); res.writeHead(200); return res.end('ok'); }   // the engine's 15-minute timer, on demand
  if (u.pathname === '/__practice/fault' && !u.query.tab) { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(book.faults || {})); }   // what is still armed
  if (u.pathname === '/__practice/fault') {   // the next n writes to that tab fail (after=1: they land first, then fail; skip=k: let k writes through first)
    const n = Number(u.query.n || 1), f = u.query.after || u.query.skip ? { n, after: u.query.after === '1', skip: Number(u.query.skip || 0) } : n;
    book.faults = Object.assign(book.faults || {}, { [String(u.query.tab)]: f }); res.writeHead(200); return res.end('ok'); }
  if (u.pathname === '/__practice/log') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ mail: E.log.mail, drafts: E.log.drafts, fetches: E.log.fetches, writes })); }
  // Chris's private review copies (the practice twin of a private claude.ai artifact): only for the signed-in owner, page and photos alike
  if (/^\/artifacts(\/|$)/.test(u.pathname) && !new RegExp('(^|;\\s*)practice_owner=' + OWNER + '(;|$)').test(req.headers.cookie || '')) { res.writeHead(403); return res.end('sign in'); }
  let p = path.join(ROOT, decodeURIComponent(u.pathname)); if (!p.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!fs.existsSync(p) && fs.existsSync(p + '.html')) p += '.html';
  if (!fs.existsSync(p)) { res.writeHead(404); return res.end('not found'); }
  const ext = path.extname(p); let data = fs.readFileSync(p);
  if (ext === '.html' || ext === '.js') data = data.toString().replace(LIVE_API, 'http://localhost:' + PORT + '/engine');
  res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' }); res.end(data);
}).listen(PORT, () => console.log('practice: http://localhost:' + PORT + '  state ' + STATE));
