// Practice environment: runs the real engine (source/apps-script/Code.gs) in Node against an in-memory Google Sheet.
// Nothing here talks to Google, Gmail or the live Sheet. Mail, drafts and triggers are recorded, never sent.
// Used by source/practice/server.js (a local copy of the engine's web app) and by the rehearsal and stage tests.
'use strict';
const fs = require('fs'), vm = require('vm'), crypto = require('crypto'), path = require('path');

const TZ = 'America/Los_Angeles';
function fmtDate(d, tz, pat) {
  d = d instanceof Date ? d : new Date(d);
  const parts = {}; new Intl.DateTimeFormat('en-US', { timeZone: tz || TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short', month2: undefined, hourCycle: 'h23' })
    .formatToParts(d).forEach(p => { parts[p.type] = p.value; });
  const mon = new Intl.DateTimeFormat('en-US', { timeZone: tz || TZ, month: 'short' }).format(d), monL = new Intl.DateTimeFormat('en-US', { timeZone: tz || TZ, month: 'long' }).format(d);
  const dayL = new Intl.DateTimeFormat('en-US', { timeZone: tz || TZ, weekday: 'long' }).format(d);
  const H = Number(parts.hour), h12 = ((H + 11) % 12) + 1;
  const map = { yyyy: parts.year, yy: parts.year.slice(2), MMMM: monL, MMM: mon, MM: parts.month, M: String(Number(parts.month)), dd: parts.day, d: String(Number(parts.day)),
    EEEE: dayL, EEE: parts.weekday, HH: parts.hour, H: String(H), hh: String(h12).padStart(2, '0'), h: String(h12), mm: parts.minute, ss: parts.second, a: H < 12 ? 'AM' : 'PM', Z: '-0800', XXX: '-08:00' };
  let out = '', i = 0;
  while (i < pat.length) {
    if (pat[i] === "'") { const j = pat.indexOf("'", i + 1); out += pat.slice(i + 1, j < 0 ? undefined : j); i = j < 0 ? pat.length : j + 1; continue; }
    const tok = ['yyyy', 'MMMM', 'EEEE', 'MMM', 'EEE', 'XXX', 'yy', 'MM', 'dd', 'HH', 'hh', 'mm', 'ss', 'M', 'd', 'H', 'h', 'a', 'Z'].find(t => pat.startsWith(t, i));
    if (tok) { out += map[tok]; i += tok.length; } else { out += pat[i]; i++; }
  }
  return out;
}
function display(v) {
  if (v instanceof Date) return fmtDate(v, TZ, 'M/d/yyyy H:mm:ss');
  if (v === null || v === undefined) return '';
  return String(v);
}
// Sheets turns typed text that looks like a date or number into one; the engine relies on that for a few columns.
function coerce(v) {
  if (typeof v !== 'string') return v;
  if (v.startsWith("'")) return v.slice(1);
  if (/^-?\d+(\.\d+)?$/.test(v) && v.length < 16) return Number(v);
  return v;
}

class Range {
  constructor(sheet, row, col, nr, nc) { Object.assign(this, { sheet, row, col, nr: nr || 1, nc: nc || 1 }); }
  getValues() { const out = []; for (let r = 0; r < this.nr; r++) { const row = []; for (let c = 0; c < this.nc; c++) row.push(this.sheet._get(this.row + r, this.col + c)); out.push(row); } return out; }
  getDisplayValues() { return this.getValues().map(r => r.map(display)); }
  getValue() { return this.sheet._get(this.row, this.col); }
  getDisplayValue() { return display(this.getValue()); }
  setValue(v) { this.sheet.book._fault(this.sheet.name); this.sheet._set(this.row, this.col, coerce(v)); this.sheet.book._touch(this.sheet.name, this.row); this.sheet.book._fault(this.sheet.name, true); return this; }
  setValues(vals) {
    this.sheet.book._fault(this.sheet.name);
    if (vals.length !== this.nr || vals.some(r => r.length !== this.nc)) throw new Error('The number of rows or columns in the data does not match the range');
    vals.forEach((r, i) => r.forEach((v, j) => this.sheet._set(this.row + i, this.col + j, coerce(v)))); this.sheet.book._touch(this.sheet.name, this.row); this.sheet.book._fault(this.sheet.name, true); return this; }   // one call = one write, as in Sheets
  clearContent() { for (let r = 0; r < this.nr; r++) for (let c = 0; c < this.nc; c++) this.sheet._set(this.row + r, this.col + c, ''); this.sheet.book._touch(this.sheet.name, this.row); return this; }
  setFontWeight() { return this; } setNumberFormat() { return this; } setBackground() { return this; } setWrap() { return this; }
  getRow() { return this.row; } getColumn() { return this.col; } getNumRows() { return this.nr; } getNumColumns() { return this.nc; }
  offset(r, c, nr, nc) { return new Range(this.sheet, this.row + r, this.col + c, nr || this.nr, nc || this.nc); }
}
class Sheet {
  constructor(book, name, rows) { this.book = book; this.name = name; this.rows = rows || []; }
  _get(r, c) { const row = this.rows[r - 1]; const v = row ? row[c - 1] : ''; return v === undefined || v === null ? '' : v; }
  _set(r, c, v) { while (this.rows.length < r) this.rows.push([]); const row = this.rows[r - 1]; while (row.length < c) row.push(''); row[c - 1] = v; }   // callers record the write (one per setValue / setValues / appendRow call)
  getName() { return this.name; } setName(n) { delete this.book.sheets[this.name]; this.name = n; this.book.sheets[n] = this; return this; }
  getLastRow() { for (let i = this.rows.length; i > 0; i--) if ((this.rows[i - 1] || []).some(v => v !== '' && v !== null && v !== undefined)) return i; return 0; }
  getLastColumn() { return this.rows.reduce((m, r) => Math.max(m, r.length), 0); }
  getMaxRows() { return Math.max(1000, this.rows.length); }
  getRange(a, b, c, d) {
    if (typeof a === 'string') { const m = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(a); if (!m) throw new Error('A1 range not supported in practice: ' + a);
      const col = s => s.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
      return new Range(this, Number(m[2]), col(m[1]), m[3] ? Number(m[4]) - Number(m[2]) + 1 : 1, m[3] ? col(m[3]) - col(m[1]) + 1 : 1); }
    return new Range(this, a, b, c, d); }
  getDataRange() { const lr = this.getLastRow(), lc = this.getLastColumn(); return new Range(this, 1, 1, Math.max(lr, 1), Math.max(lc, 1)); }
  appendRow(vals) { this.book._fault(this.name); const r = this.getLastRow() + 1; vals.forEach((v, i) => this._set(r, i + 1, coerce(v))); this.book._touch(this.name, r); this.book._fault(this.name, true); return this; }
  deleteRow(r) { this.rows.splice(r - 1, 1); this.book._touch(this.name, r); return this; }
  insertRowAfter(r) { this.rows.splice(r, 0, []); return this; }
  setFrozenRows() { return this; } hideSheet() { return this; } activate() { return this; }
  sort() { return this; }
  getSheetId() { return this.name; }
}
class Book {
  constructor(id, data) { this.id = id; this.sheets = {}; this.order = []; this.writes = 0; this.onWrite = null;
    Object.keys(data || {}).forEach(n => { this.sheets[n] = new Sheet(this, n, data[n].map(r => r.map(v => (typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v)) ? new Date(v) : v))); this.order.push(n); }); }
  // A write that fails, to rehearse a run that stops half way. faults[tab] = n: the next n writes to that tab fail before they land.
  // faults[tab] = { n, after: true }: they land, then the call throws (the answer is lost after the Sheet changed). { skip: k } lets k writes through first.
  _fault(name, after) {
    const f = (this.faults || {})[name]; if (!f) return;
    const o = typeof f === 'object' ? f : { n: Number(f) }; if (!(o.n > 0) || !!o.after !== !!after) return;
    if (o.skip > 0) { this.faults[name] = Object.assign({}, o, { skip: o.skip - 1 }); return; }
    this.faults[name] = typeof f === 'object' ? Object.assign({}, o, { n: o.n - 1 }) : o.n - 1;
    throw new Error('Practice: injected failure writing ' + name + (after ? ' (after the write landed)' : ''));
  }
  _touch(name, row) { this.writes++; if (this.onWrite) this.onWrite(name, row); }
  getId() { return this.id; } getUrl() { return 'practice://sheet/' + this.id; } getName() { return 'Practice Sheet'; }
  getSheetByName(n) { return this.sheets[n] || null; }
  getSheets() { return this.order.map(n => this.sheets[n]).filter(Boolean); }
  getRange(a1) {   // "'Tab name'!A1:Z60", "Tab!A1:E" (open-ended rows), as the Sheets connector takes them
    const m = /^(?:'([^']+)'|([^!]+))!([A-Z]+)(\d*)(?::([A-Z]+)(\d*))?$/.exec(String(a1)); if (!m) throw new Error('Practice: range not supported: ' + a1);
    const sh = this.sheets[m[1] || m[2]]; if (!sh) throw new Error('Unable to parse range: ' + a1);
    const col = s => s.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0), r1 = Number(m[4] || 1), c1 = col(m[3]);
    const r2 = m[6] ? Number(m[6]) : Math.max(sh.getLastRow(), r1), c2 = m[5] ? col(m[5]) : c1;
    return new Range(sh, r1, c1, r2 - r1 + 1, c2 - c1 + 1); }
  insertSheet(n) { const s = new Sheet(this, n, []); this.sheets[n] = s; this.order.push(n); this._touch(n, 0); return s; }
  toJSON() { const o = {}; this.order.forEach(n => { if (this.sheets[n]) o[n] = this.sheets[n].rows; }); return o; }
}

// A pretend Google Drive: { folders: { <id>: { name, folders: [<id>...], files: [{ id, name, mime, size, modified }] } } }.
// `drive` may be a function, so a test can change the folder (an upload still going) between passes. Read only, like the engine's use.
function driveApp(drive) {
  const data = () => (typeof drive === 'function' ? drive() : drive) || { folders: {} };
  const iter = list => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };
  const file = f => ({ getId: () => f.id, getName: () => f.name, getMimeType: () => f.mime || 'image/jpeg', getSize: () => f.size || 0, getLastUpdated: () => new Date(f.modified || 0), isTrashed: () => !!f.trashed });
  const folder = id => { const f = data().folders[id]; if (!f) throw new Error('No item with the given ID could be found, or you do not have permission to access it.');
    return { getId: () => id, getName: () => f.name, isTrashed: () => !!f.trashed, getFiles: () => iter((f.files || []).map(file)), getFolders: () => iter((f.folders || []).map(folder)) }; };
  return { getFolderById: id => folder(String(id)), getFileById: () => { throw new Error('Practice: files are read through their folder'); } };
}
function makeServices(opts) {
  const log = opts.log || { mail: [], drafts: [], triggers: [], fetches: [], console: [] };
  const props = Object.assign({}, opts.props || {}), cache = new Map(), books = opts.books;
  let uuid = 0;
  const Utilities = {
    formatDate: fmtDate, getUuid: () => crypto.randomUUID ? crypto.randomUUID() : 'uuid-' + (++uuid),
    sleep: () => { }, base64Encode: s => Buffer.from(typeof s === 'string' ? s : Buffer.from(s)).toString('base64'),
    base64EncodeWebSafe: s => Buffer.from(typeof s === 'string' ? s : Buffer.from(s)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
    base64Decode: s => [...Buffer.from(s, 'base64')], base64DecodeWebSafe: s => [...Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')],
    computeHmacSha256Signature: (v, k) => [...crypto.createHmac('sha256', k).update(v).digest()],
    computeDigest: (alg, v) => [...crypto.createHash('sha256').update(v).digest()], DigestAlgorithm: { SHA_256: 'sha256', MD5: 'md5' }, Charset: { UTF_8: 'utf8' },
    newBlob: (data, type, name) => ({ getDataAsString: () => String(data), getBytes: () => [...Buffer.from(String(data))], setName() { return this; }, getName: () => name, getContentType: () => type }),
    parseDate: (s) => new Date(s)
  };
  const Lock = () => ({ tryLock: () => true, waitLock: () => { }, releaseLock: () => { }, hasLock: () => true });
  const services = {
    console: { log: (...a) => log.console.push(a.join(' ')), error: (...a) => log.console.push('ERROR ' + a.join(' ')), warn: (...a) => log.console.push(a.join(' ')) },
    Logger: { log: (...a) => log.console.push(a.join(' ')) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'agent@practice.invalid' }), getActiveUser: () => ({ getEmail: () => 'agent@practice.invalid' }), getScriptTimeZone: () => TZ },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); }, setProperties: o => { Object.assign(props, o); }, deleteProperty: k => { delete props[k]; }, getProperties: () => Object.assign({}, props) }) },
    CacheService: { getScriptCache: () => ({ get: k => { const e = cache.get(k); return e && e.exp > Date.now() ? e.v : null; }, put: (k, v, s) => cache.set(k, { v: String(v), exp: Date.now() + (s || 600) * 1000 }), remove: k => cache.delete(k), removeAll: ks => ks.forEach(k => cache.delete(k)) }) },
    LockService: { getScriptLock: Lock, getDocumentLock: Lock, getUserLock: Lock },
    SpreadsheetApp: { openById: id => { if (!books[id]) throw new Error('Practice: no Sheet ' + id); return books[id]; }, create: () => { const id = 'practice-new-' + Object.keys(books).length; books[id] = new Book(id, {}); return books[id]; }, flush: () => { } },
    ContentService: { createTextOutput: t => ({ _text: t, setMimeType() { return this; }, getContent() { return this._text; } }), MimeType: { JSON: 'json', TEXT: 'text' } },
    HtmlService: { createHtmlOutput: h => ({ _html: h, getContent() { return this._html; }, setTitle() { return this; } }) },
    GmailApp: {
      sendEmail: (to, subject, body, o) => log.mail.push({ to, subject, body, opts: o || {} }),
      createDraft: (to, subject, body, o) => { log.drafts.push({ to, subject, body, opts: o || {} }); return { getId: () => 'draft-' + log.drafts.length, getMessage: () => ({ getId: () => 'msg-' + log.drafts.length }) }; },
      search: () => [], getAliases: () => [], getDraft: () => null, getDrafts: () => [], getMessageById: () => null, getThreadById: () => null },
    MailApp: { getRemainingDailyQuota: () => 100, sendEmail: (...a) => log.mail.push({ to: a[0], subject: a[1] }) },
    ScriptApp: { newTrigger: n => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => log.triggers.push(n) }), everyHours: () => ({ create: () => log.triggers.push(n) }), after: () => ({ create: () => log.triggers.push(n) }), atHour: () => ({ everyDays: () => ({ create: () => log.triggers.push(n) }) }) }) }),
      getProjectTriggers: () => [], deleteTrigger: () => { }, getService: () => ({ getUrl: () => 'http://localhost/practice' }) },
    UrlFetchApp: { fetch: (u) => { log.fetches.push(u); throw new Error('Practice: no outside calls'); } },
    CalendarApp: { getDefaultCalendar: () => ({ getEvents: () => [] }), getCalendarById: () => null, GuestStatus: {} },
    DriveApp: driveApp(opts.drive),
    Utilities
  };
  return { services, props, cache, log };
}

// Load the real engine. extra: code appended after Code.gs (tests use it to reach internal functions).
function loadEngine(opts) {
  opts = opts || {};
  const codePath = opts.codePath || path.join(__dirname, '../apps-script/Code.gs');
  const books = opts.books || {};
  const { services, props, cache, log } = makeServices({ books, props: opts.props, drive: opts.drive });
  const ctx = vm.createContext(Object.assign({ Date, Math, JSON, Intl, Number, String, Object, Array, RegExp, Set, Map, Error, isNaN, parseFloat, parseInt, encodeURIComponent, decodeURIComponent, escape, unescape }, services));
  const src = fs.readFileSync(codePath, 'utf8') + '\n;this.__engine = { doGet: typeof doGet === "function" ? doGet : null, doPost: typeof doPost === "function" ? doPost : null, fn: (n) => eval(n) };';
  vm.runInContext(src, ctx, { filename: 'Code.gs' });
  const E = ctx.__engine;
  const call = (n, ...a) => E.fn(n)(...a);
  return {
    ctx, props, cache, log, books, call,
    get: (params) => { const r = E.doGet({ parameter: params || {} }); return r && r._text !== undefined ? JSON.parse(r._text) : r && r._html; },
    post: (body) => { const r = E.doPost({ postData: { contents: JSON.stringify(body) } }); return JSON.parse(r._text); },
    resetEngineMemo: () => { try { E.fn('book_').ss = null; } catch (e) { } }
  };
}

module.exports = { loadEngine, Book, fmtDate, display };
