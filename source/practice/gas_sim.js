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
  getFormulas() { const out = []; for (let r = 0; r < this.nr; r++) { const row = []; for (let c = 0; c < this.nc; c++) { const v = this.sheet._raw(this.row + r, this.col + c); row.push(typeof v === 'string' && v.startsWith('=') ? v : ''); } out.push(row); } return out; }
  getValue() { return this.sheet._get(this.row, this.col); }
  getDisplayValue() { return display(this.getValue()); }
  setValue(v) { this.sheet._set(this.row, this.col, coerce(v)); this.sheet.book._touch(this.sheet.name, this.row); return this; }
  setValues(vals) {
    if (vals.length !== this.nr || vals.some(r => r.length !== this.nc)) throw new Error('The number of rows or columns in the data does not match the range');
    vals.forEach((r, i) => r.forEach((v, j) => this.sheet._set(this.row + i, this.col + j, coerce(v)))); this.sheet.book._touch(this.sheet.name, this.row); return this; }   // one call = one write, as in Sheets
  clearContent() { for (let r = 0; r < this.nr; r++) for (let c = 0; c < this.nc; c++) this.sheet._set(this.row + r, this.col + c, ''); this.sheet.book._touch(this.sheet.name, this.row); return this; }
  setFontWeight() { return this; } setNumberFormat() { return this; } setBackground() { return this; } setWrap() { return this; }
  getRow() { return this.row; } getColumn() { return this.col; } getNumRows() { return this.nr; } getNumColumns() { return this.nc; }
  offset(r, c, nr, nc) { return new Range(this.sheet, this.row + r, this.col + c, nr || this.nr, nc || this.nc); }
}
class Sheet {
  constructor(book, name, rows) { this.book = book; this.name = name; this.rows = rows || []; }
  _raw(r, c) { const row = this.rows[r - 1]; const v = row ? row[c - 1] : ''; return v === undefined || v === null ? '' : v; }
  _get(r, c) { const v = this._raw(r, c), k = r + ',' + c; return this.fx && typeof v === 'string' && v.startsWith('=') && k in this.fx ? this.fx[k] : v; }   // a formula reads as its value (tests set it with _formula)
  _formula(r, c, f, value) { this._set(r, c, f); (this.fx = this.fx || {})[r + ',' + c] = value; }
  _set(r, c, v) { this.book._may(this.name); if (this.book.down) throw new Error('Service Spreadsheets failed while accessing document'); if (this.maxRows != null && r > this.maxRows) throw new Error('Those rows are out of bounds.'); if (this.fx && this._raw(r, c) !== v) delete this.fx[r + ',' + c]; while (this.rows.length < r) this.rows.push([]); const row = this.rows[r - 1]; while (row.length < c) row.push(''); row[c - 1] = v; }   // callers record the write (one per setValue / setValues / appendRow call)
  getProtections(type) { const p = this.book.protections[this.name]; if (!p || type !== 'SHEET') return [];   // sheet protections only (range ones aren't modelled)
    return [{ isWarningOnly: () => !!p.warningOnly, canDomainEdit: () => !!p.domain, getUnprotectedRanges: () => (p.unprotected || []).map(a => ({ getA1Notation: () => a })), getEditors: () => p.editors.map(e => ({ getEmail: () => e })) }]; }
  getName() { return this.name; } setName(n) { this.book._may(this.name); delete this.book.sheets[this.name]; this.name = n; this.book.sheets[n] = this; return this; }
  getLastRow() { for (let i = this.rows.length; i > 0; i--) if ((this.rows[i - 1] || []).some(v => v !== '' && v !== null && v !== undefined)) return i; return 0; }
  getLastColumn() { return this.rows.reduce((m, r) => Math.max(m, r.length), 0); }
  getMaxRows() { return this.maxRows != null ? this.maxRows : Math.max(1000, this.rows.length); }   // a test sets maxRows to model a tab with no empty rows left
  insertRowsAfter(r, n) { this.book._may(this.name); this.rows.splice(r, 0, ...Array.from({ length: n }, () => [])); if (this.maxRows != null) this.maxRows += n; this.book._touch(this.name, r); return this; }
  getRange(a, b, c, d) {
    if (typeof a === 'string') { const m = /^([A-Z]+)(\d+)?(?::([A-Z]+)(\d+)?)?$/.exec(a); if (!m) throw new Error('A1 range not supported in practice: ' + a);
      const col = s => s.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0), r1 = Number(m[2] || 1);
      const r2 = m[3] ? (m[4] ? Number(m[4]) : Math.max(this.getLastRow(), r1)) : r1;   // "A1:E" runs to the last row, as in Sheets
      return new Range(this, r1, col(m[1]), r2 - r1 + 1, m[3] ? col(m[3]) - col(m[1]) + 1 : 1); }
    if (this.maxRows != null && a + (c || 1) - 1 > this.maxRows) throw new Error('Those rows are out of bounds.');   // as Sheets: getRange never reaches past the last row
    return new Range(this, a, b, c, d); }
  getDataRange() { const lr = this.getLastRow(), lc = this.getLastColumn(); return new Range(this, 1, 1, Math.max(lr, 1), Math.max(lc, 1)); }
  appendRow(vals) { const r = this.getLastRow() + 1; if (this.maxRows != null && r > this.maxRows) this.maxRows = r; vals.forEach((v, i) => this._set(r, i + 1, coerce(v))); this.book._touch(this.name, r); return this; }
  deleteRow(r) { this.book._may(this.name); this.rows.splice(r - 1, 1); this.book._touch(this.name, r); return this; }
  insertRowAfter(r) { this.book._may(this.name); this.rows.splice(r, 0, []); if (this.maxRows != null) this.maxRows++; return this; }
  setFrozenRows() { return this; } hideSheet() { return this; } activate() { return this; }
  sort() { return this; }
  getSheetId() { return this.name; }
}
class Book {
  constructor(id, data) { this.id = id; this.sheets = {}; this.order = []; this.writes = 0; this.onWrite = null; this.acl = null; this.protections = {}; this.actor = null; this.session = null;
    Object.keys(data || {}).forEach(n => { this.sheets[n] = new Sheet(this, n, data[n].map(r => r.map(v => (typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v)) ? new Date(v) : v))); this.order.push(n); }); }
  _touch(name, row) { this.writes++; if (this.onWrite) this.onWrite(name, row); }
  // Sharing, as Google Sheets enforces it (practice): acl { owner, editors:[...], viewers:[...] }; protections { tab: { editors, warningOnly } }.
  // The owner can always edit, protected or not. An editor can't edit a protected tab unless it names them (a warning-only one doesn't stop
  // anyone). A viewer can't edit anything. actor: who is writing now (null: the account the script runs as, session.user).
  _may(name) {
    const a = this.acl; if (!a) return; const u = this.actor || (this.session && this.session.user) || a.owner;
    if (u === a.owner) return;
    if ((a.editors || []).indexOf(u) < 0) throw new Error('You do not have permission to edit this spreadsheet.');
    const p = this.protections[name]; if (p && !p.warningOnly && !p.domain && (p.editors || []).indexOf(u) < 0) throw new Error('You are trying to edit a protected cell or object. Please contact the spreadsheet owner to remove protection if you need to edit.');
  }
  as(user, fn) { const was = this.actor; this.actor = user; try { return fn(); } finally { this.actor = was; } }   // a write made by another account (a connector, a hand edit)
  getOwner() { return this.acl ? { getEmail: () => this.acl.owner } : null; }
  getId() { return this.id; } getUrl() { return 'practice://sheet/' + this.id; } getName() { return 'Practice Sheet'; }
  getSheetByName(n) { return this.sheets[n] || null; }
  getRange(ref) {   // "'Tab name'!A1:J400" or "Tab!A1:E", as the Office asks for them
    const m = /^(?:'((?:[^']|'')+)'|([^!]+))!(.+)$/.exec(String(ref)); if (!m) throw new Error('Practice: range needs a tab name: ' + ref);
    const sh = this.getSheetByName((m[1] || m[2]).replace(/''/g, "'")); if (!sh) throw new Error('Unable to parse range: ' + ref); return sh.getRange(m[3]); }
  getSheets() { return this.order.map(n => this.sheets[n]).filter(Boolean); }
  insertSheet(n) { this._may(null); const s = new Sheet(this, n, []); this.sheets[n] = s; this.order.push(n); this._touch(n, 0); return s; }
  toJSON() { const o = {}; this.order.forEach(n => { if (this.sheets[n]) o[n] = this.sheets[n].rows; }); return o; }
}

function makeServices(opts) {
  const log = opts.log || { mail: [], drafts: [], triggers: [], fetches: [], console: [] };
  const props = Object.assign({}, opts.props || {}), cache = new Map(), books = opts.books, session = opts.session || { user: 'agent@practice.invalid' };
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
  // One script lock, as in Apps Script. A test can hold it from "another execution" (lock.busy = true) to see what a save does then.
  const lock = opts.lock || { busy: false, held: 0, taken: 0 };
  const Lock = () => ({ tryLock: () => { if (lock.busy) return false; lock.held++; lock.taken++; return true; }, waitLock: () => { if (lock.busy) throw new Error('Lock timeout'); lock.held++; lock.taken++; },
    releaseLock: () => { if (lock.held > 0) lock.held--; }, hasLock: () => lock.held > 0 });
  const services = {
    console: { log: (...a) => log.console.push(a.join(' ')), error: (...a) => log.console.push('ERROR ' + a.join(' ')), warn: (...a) => log.console.push(a.join(' ')) },
    Logger: { log: (...a) => log.console.push(a.join(' ')) },
    Session: { getEffectiveUser: () => ({ getEmail: () => session.user }), getActiveUser: () => ({ getEmail: () => session.user }), getScriptTimeZone: () => TZ },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); }, setProperties: o => { Object.assign(props, o); }, deleteProperty: k => { delete props[k]; }, getProperties: () => Object.assign({}, props) }) },
    CacheService: { getScriptCache: () => ({ get: k => { const e = cache.get(k); return e && e.exp > Date.now() ? e.v : null; }, put: (k, v, s) => cache.set(k, { v: String(v), exp: Date.now() + (s || 600) * 1000 }), remove: k => cache.delete(k), removeAll: ks => ks.forEach(k => cache.delete(k)) }) },
    LockService: { getScriptLock: Lock, getDocumentLock: Lock, getUserLock: Lock },
    SpreadsheetApp: { ProtectionType: { SHEET: 'SHEET', RANGE: 'RANGE' }, openById: id => { if (!books[id]) throw new Error('Practice: no Sheet ' + id); return books[id]; }, create: () => { const id = 'practice-new-' + Object.keys(books).length; books[id] = new Book(id, {}); return books[id]; }, flush: () => { } },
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
    DriveApp: { getFileById: () => { throw new Error('Practice: no Drive'); } },
    Utilities
  };
  return { services, props, cache, log, lock, session };
}

// Load the real engine. extra: code appended after Code.gs (tests use it to reach internal functions).
function loadEngine(opts) {
  opts = opts || {};
  const codePath = opts.codePath || path.join(__dirname, '../apps-script/Code.gs');
  const books = opts.books || {};
  const { services, props, cache, log, lock, session } = makeServices({ books, props: opts.props, lock: opts.lock, session: opts.session });
  Object.keys(books).forEach(k => { if (books[k] && !books[k].session) books[k].session = session; });   // the engine writes as the account it runs as
  const ctx = vm.createContext(Object.assign({ Date, Math, JSON, Intl, Number, String, Object, Array, RegExp, Set, Map, Error, isNaN, parseFloat, parseInt, encodeURIComponent, decodeURIComponent, escape, unescape }, services));
  const src = fs.readFileSync(codePath, 'utf8') + '\n;this.__engine = { doGet: typeof doGet === "function" ? doGet : null, doPost: typeof doPost === "function" ? doPost : null, fn: (n) => eval(n) };';
  vm.runInContext(src, ctx, { filename: 'Code.gs' });
  const E = ctx.__engine;
  const call = (n, ...a) => E.fn(n)(...a);
  return {
    ctx, props, cache, log, books, call, lock, session,
    get: (params) => { const r = E.doGet({ parameter: params || {} }); return r && r._text !== undefined ? JSON.parse(r._text) : r && r._html; },
    post: (body) => { const r = E.doPost({ postData: { contents: JSON.stringify(body) } }); return JSON.parse(r._text); },
    resetEngineMemo: () => { try { E.fn('book_').ss = null; } catch (e) { } }
  };
}

module.exports = { loadEngine, Book, fmtDate, display };
