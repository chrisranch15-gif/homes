// Practice web app: serves this repo's built pages and a local copy of the engine at /engine, backed by a Sheet saved
// to a JSON file after every single cell write (like Google Sheets: each write lands on its own, so a run that dies
// half way leaves half its writes). Never contacts Google.
//   node source/practice/server.js --state /tmp/practice.json [--port 8765] [--crash-after-writes N]
// Pages get their engine address rewritten to this server, so the real portal and listing pages talk to practice data.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), url = require('url');
const { loadEngine, Book } = require('./gas_sim'), F = require('./fixture'), { makeMailbox } = require('./mailbox');
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const ROOT = path.resolve(arg('--root', path.join(__dirname, '../..'))), STATE = arg('--state', '/tmp/practice-sheet.json'), PORT = Number(arg('--port', 8765));
const CRASH_AFTER = Number(arg('--crash-after-writes', 0)), LIVE_API = /https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/g;

const book = new Book('P', fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : F.data());
const save = () => { const tmp = STATE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(book)); fs.renameSync(tmp, STATE); };
let writes = 0;
book.onWrite = () => { save(); writes++; if (CRASH_AFTER && writes >= CRASH_AFTER) { console.log('practice: crashing on purpose after ' + writes + ' writes'); process.exit(75); } };
if (!fs.existsSync(STATE)) save();
const PROPS = STATE + '.props';   // the engine's Script properties survive a restart too (ripple memory, keys)
// --mail seed.json: a pretend Gmail (practice/mailbox.js). Model calls go to a pretend AI that answers "[]" and is counted.
const MAIL = arg('--mail', ''), ME = arg('--me', 'agent@practice.invalid');
const box = MAIL ? makeMailbox({ me: ME, threads: JSON.parse(fs.readFileSync(MAIL, 'utf8')) }) : null;
const ai = [], ops = {};
// The pretend model: counts every call and answers the two on-request features with a fixed reply, so the screens can be rehearsed
// without a key or spend. Usage numbers are a typical Draft TC reply's size (about 2,000 tokens in, 180 out), not measured.
const fakeAi = (u, o) => { const pay = String((o && o.payload) || ''), p = (() => { try { return JSON.parse(pay); } catch (e) { return {}; } })(), text = ((p.messages || [])[0] || {}).content || '';
  ai.push({ url: u, at: Date.now(), model: p.model, body: pay.slice(0, 400), prompt: text });
  const out = /You draft one email reply/.test(text) ? { body: 'Hi Pat,\n\nThanks for the update. Closing is still on track for the date in our agreement. Could you send the preliminary title report when it’s ready?\n\nThanks,\nChris', missing: ['Appraisal date'], decision: '' }
    : /An agent edited a draft/.test(text) ? { preference: 'With escrow and title, skip the small talk and lead with the ask.', audience: 'professional', deal: false } : [];
  return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(out) }], usage: /You draft/.test(text) ? { input_tokens: 2000, output_tokens: 180 } : { input_tokens: 400, output_tokens: 40 } }) }; };
const E = loadEngine({ gmail: box ? box.GmailApp : undefined, me: ME, fetch: fakeAi, books: { P: book }, props: fs.existsSync(PROPS) ? JSON.parse(fs.readFileSync(PROPS, 'utf8')) : { SHEET_ID: 'P' } });
const saveProps = () => fs.writeFileSync(PROPS, JSON.stringify(E.props));

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
http.createServer((req, res) => {
  const u = url.parse(req.url, true), cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (u.pathname === '/engine') {
    const reply = o => { res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors)); res.end(typeof o === 'string' ? o : JSON.stringify(o)); };
    if (req.method === 'GET') { const o = E.get(u.query); saveProps(); return reply(o); }
    let body = ''; req.on('data', c => body += c); req.on('end', () => { const b = JSON.parse(body || '{}'), k = (b.op || b.type || '?') + (b.op === 'tool' ? ':' + b.name : ''); ops[k] = (ops[k] || 0) + 1; const o = E.post(b); saveProps(); reply(o); });
    return;
  }
  if (u.pathname === '/__practice/ripple') { E.cache.clear(); E.call('ripple_'); saveProps(); res.writeHead(200); return res.end('ok'); }   // the engine's 15-minute timer, on demand
  if (u.pathname === '/__practice/pass') { E.cache.clear(); E.call('syncShowings'); saveProps(); res.writeHead(200); return res.end('ok'); }   // one 15-minute pass, on demand
  if (u.pathname === '/__practice/log') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ mail: E.log.mail, drafts: E.log.drafts, fetches: E.log.fetches, writes, ai, ops, box: box ? box.log : null, openDrafts: box ? Object.keys(box.drafts) : [] })); }
  let p = path.join(ROOT, decodeURIComponent(u.pathname)); if (!p.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!fs.existsSync(p) && fs.existsSync(p + '.html')) p += '.html';
  if (!fs.existsSync(p)) { res.writeHead(404); return res.end('not found'); }
  const ext = path.extname(p); let data = fs.readFileSync(p);
  if (ext === '.html' || ext === '.js') data = data.toString().replace(LIVE_API, 'http://localhost:' + PORT + '/engine');
  res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' }); res.end(data);
}).listen(PORT, () => console.log('practice: http://localhost:' + PORT + '  state ' + STATE));
