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
const E = loadEngine({ books: { P: book }, props: fs.existsSync(PROPS) ? JSON.parse(fs.readFileSync(PROPS, 'utf8')) : { SHEET_ID: 'P' } });
const saveProps = () => fs.writeFileSync(PROPS, JSON.stringify(E.props));

let sheetFail = '', reads = 0, landing = [];
// hold: a save that stopped part way (the home's status changed on the Sheet, its journal row open). release: Chris puts the status
// back (q.status, when given) and reconciles it. Also a landing step ({ at, practice:'hold'|'release', home, status, op }), mid-read.
function holdOrRelease(kind, q) {
  const key = E.props.OFFICE_KEY, owner = E.props.OWNER_AGENT || 'owner';
  const sh = book.getSheetByName('Listings'); if (sh.rows[0].indexOf('Record ID') < 0) E.call('saveMigrate_');
  const ci = sh.rows[0].indexOf('Record ID'), row = sh.rows.find((r, i) => i && r[0] === String(q.home || '')); if (!row) return { ok: false, reason: 'no such home' };
  const id = row[ci], rev = Number(row[ci + 1]) || 1, op = String(q.op || 'practice-held-1');
  if (kind === 'release') { if (q.status) row[3] = String(q.status); const v = E.post({ type: 'save', key, action: 'read', entity: 'listing', id, inspect: true }).records[0];
    return E.post({ type: 'save', key, action: 'resolve', op, outcome: 'reconcile', records: [{ entity: 'listing', id, revision: v.revision, hash: v.contentHash }] }); }
  E.call('saveJournal_', E.call('saveLog_'), op, { agent: owner, actor: 'office', by: 'office key' }, 'save', 'needs a look', { op, records: [{ entity: 'listing', id, revision: rev + 1 }] }, '', []);
  row[3] = String(q.status || 'Pending'); return { ok: true, id, revision: rev };
}
const land = range => { if (/^'Saves'!A1:G$/.test(String(range))) reads++; landing.filter(x => !x.done && reads >= x.at).forEach(x => { x.done = true; x.result = x.practice ? holdOrRelease(x.practice, x) : E.post(x.body); x.reads = reads; saveProps(); }); };
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
http.createServer((req, res) => {
  const u = url.parse(req.url, true), cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (u.pathname === '/engine') {
    const reply = o => { res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors)); res.end(typeof o === 'string' ? o : JSON.stringify(o)); };
    if (req.method === 'GET') { const o = E.get(u.query); saveProps(); return reply(o); }
    let body = ''; req.on('data', c => body += c); req.on('end', () => { const d = JSON.parse(body || '{}'), o = E.post(d); saveProps(); reply(o);
      if (d.op === 'tool' && d.name === 'get_values') land(d.input && d.input.range); });   // a read through the engine counts too
    return;
  }
  if (u.pathname === '/__practice/ripple') { E.cache.clear(); E.call('ripple_'); saveProps(); res.writeHead(200); return res.end('ok'); }   // the engine's 15-minute timer, on demand
  // The claude.ai copy's Sheets connector, for rehearsals: reads straight from the Sheet, outside the engine and its lock (as the real
  // connector does). sheetFail: a tab whose reads fail; landing: engine calls made once the journal ('Saves'!A1:G) has been
  // read that many times, on either route (a save, or a hold being closed, landing mid-read: each view reads it before and after).
  if (u.pathname === '/__practice/sheet') {
    const m = /^(?:'((?:[^']|'')+)'|([^!]+))!([A-Z]+)(\d+)(?::([A-Z]+)(\d*))?$/.exec(String(u.query.range || '')), reply = o => { res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors)); res.end(JSON.stringify(o)); };
    if (!m) return reply({ error: 'Unable to parse range: ' + u.query.range });
    const tab = (m[1] || m[2]).replace(/''/g, "'"), sh = book.getSheetByName(tab);
    if (sheetFail && tab === sheetFail) return reply({ error: 'The service is currently unavailable.' });
    if (!sh) return reply({ error: 'Unable to parse range: ' + u.query.range });
    const col = c => c.split('').reduce((x, ch) => x * 26 + ch.charCodeAt(0) - 64, 0), c1 = col(m[3]) - 1, c2 = m[5] ? col(m[5]) - 1 : c1, r1 = Number(m[4]) - 1, r2 = m[6] ? Number(m[6]) - 1 : (m[5] ? Infinity : r1);
    const values = sh.rows.slice(r1, r2 + 1).map(r => r.slice(c1, c2 + 1).map(v => v instanceof Date ? v.toISOString() : String(v == null ? '' : v)));
    reply({ range: u.query.range, values });
    land(u.query.range);
    return;
  }
  // A save that stopped part way and waits for a look: one listing's status changed on the Sheet, its journal row open. release: Chris
  // reconciles it (names the record as he checked it), so it reads again.
  if (u.pathname === '/__practice/hold' || u.pathname === '/__practice/release') {
    const o = holdOrRelease(u.pathname === '/__practice/hold' ? 'hold' : 'release', u.query); save(); saveProps(); res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(o));
  }
  if (u.pathname === '/__practice/drain') { const n = E.call('saveDrain_'); save(); saveProps(); res.writeHead(200); return res.end(String(n)); }   // the mailbox's timer, on demand
  if (u.pathname === '/__practice/mailbox') { E.props.SAVE_MAILBOX = String(u.query.option || ''); saveProps(); res.writeHead(200); return res.end('ok'); }   // Chris's choice (a Script property)
  if (u.pathname === '/__practice/sheet-fail') { sheetFail = String(u.query.tab || ''); res.writeHead(200); return res.end('ok'); }
  if (u.pathname === '/__practice/land-after') { reads = 0; landing = JSON.parse(String(u.query.plan || '[]')); res.writeHead(200); return res.end('ok'); }   // plan: [{ at: journal reads, body: engine call }]
  if (u.pathname === '/__practice/log') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ mail: E.log.mail, drafts: E.log.drafts, fetches: E.log.fetches, writes, reads, landing })); }
  if (u.pathname.indexOf('/__practice/desk/') === 0) return deskPractice(u.pathname.slice(17), req, res);   // #7's rehearsal (rehearse_desk.py)
  let p = path.join(ROOT, decodeURIComponent(u.pathname)); if (!p.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!fs.existsSync(p) && fs.existsSync(p + '.html')) p += '.html';
  if (!fs.existsSync(p)) { res.writeHead(404); return res.end('not found'); }
  const ext = path.extname(p); let data = fs.readFileSync(p);
  if (ext === '.html' || ext === '.js') data = data.toString().replace(LIVE_API, 'http://localhost:' + PORT + '/engine');
  res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' }); res.end(data);
}).listen(PORT, () => console.log('practice: http://localhost:' + PORT + '  state ' + STATE));

// ---- #7 (rehearse_desk.py): the claude.ai Desk's Sheets connector, reading and appending to this practice Sheet directly (no engine,
// no lock, as the real connector does); a save made to land in the middle of one of its reads; a stopped save left holding a record. ----
let mid = null;   // { steps } armed: the next full read of the Desk state tab is served from the moment a save is half landed
function deskPractice(what, req, res) {
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    const d = JSON.parse(body || '{}'), reply = o => { saveProps(); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    const view = (bk, range) => { const v = bk.getRange(range).getDisplayValues(); while (v.length && !v[v.length - 1].some(x => x !== '')) v.pop(); return { range, values: v }; };
    try {
      if (what === 'sheets' && d.tool === 'get_values') {
        if (mid && !mid.fired && /^'Desk state'!A1:(?!ZZZ1)/.test(d.input.range)) {
          const snaps = [], keep = book.onWrite; book.onWrite = (n, r) => { keep(n, r); snaps.push(JSON.stringify(book)); };
          try { mid.result = E.post({ type: 'save', key: E.props.OFFICE_KEY, action: 'save', op: 'oppracticemidsave' + Date.now().toString(36), steps: mid.steps }); } finally { book.onWrite = keep; }
          const half = snaps.map(j => new Book('S', JSON.parse(j))).find(bk => { const sv = bk.getSheetByName('Saves'); return String(sv.rows[sv.getLastRow() - 1][6]) === 'intent' && JSON.stringify(bk.getSheetByName('Desk state').rows).indexOf(mid.mark) >= 0; });
          mid.fired = true; mid.half = !!half; mid.savesReadsAfter = 0;
          if (half) return reply(view(half, d.input.range));   // what a read that runs while the save is landing sees
        }
        if (mid && mid.fired && /^'Saves'!/.test(d.input.range)) mid.savesReadsAfter++;
        return reply(view(book, d.input.range));
      }
      if (what === 'sheets' && d.tool === 'append_values') { const sh = book.getSheetByName(String(d.input.range).split('!')[0].replace(/^'|'$/g, '')); d.input.values.forEach(r => sh.appendRow(r)); return reply({ updates: { updatedRows: d.input.values.length } }); }
      if (what === 'midsave') { mid = d.steps ? { steps: d.steps, mark: d.mark } : mid; return reply(mid ? { armed: !!mid.steps, fired: !!mid.fired, half: !!mid.half, savesReadsAfter: mid.savesReadsAfter || 0, ok: !!(mid.result && mid.result.ok) } : {}); }
      if (what === 'drain') return reply({ n: E.call('saveDrain_') });   // the engine's timer, on demand
      if (what === 'hold') { const op = 'op-practice-stopped-' + Date.now().toString(36);   // written as the engine writes a stopped save: signed, on its open list
        E.call('saveJournal_', E.call('saveLog_'), op, { agent: E.props.OWNER_AGENT || 'owner', actor: 'office', by: 'office key' }, 'adopt', 'needs a look', { op, records: [{ entity: 'deskState', id: d.id, revision: d.revision }] }, '', [{ t: 'adopt', e: 'deskState', id: d.id, base: d.revision - 1, rev: d.revision, hash: 'x' }]);
        return reply({ op }); }
      reply({ error: 'unknown practice call ' + what });
    } catch (e) { reply({ error: String(e && e.message || e) }); }
  });
}
