// Practice only. One TC run on one Change it note, exactly as source/playbooks/tc.md section 1 "Once only" says (Chris, Dec 3, 2026),
// written as single reads and writes so a scheduler can interleave runs and the engine's 15-minute check in every possible order.
// The rewrite is either a revised "Check-in ready" row in TC shadow, or a Gmail draft (create_draft) followed by its TC shadow row.
// Gmail is a pretend tab "_gmail" (Id | Kind draft/sent | Thread | To | CC | Subject | Body | At | By) so it is part of every saved state.
// By is for the rehearsal's count only: a run never reads it (Gmail doesn't say which run, or Chris, made a draft).
// A run sees the Sheet the way the TC does through the Sheets connector: display values, Sheet row numbers from 1.
'use strict';
const ChangeIt = require('../app/src/changeit.js');
const HOUR = 36e5, SLOW = 90 * 60000;
const stamp = t => ChangeIt.stamp(t);   // "yyyy-MM-dd HH:mm", Pacific
const minute = v => { const t = ChangeIt.when(v); return t == null ? null : stamp(t); };

// tc.md: the note's To do rows are E "tc|fb:N:" + the same minute as W (any form, compared on the Sheet's clock, Pacific)
function noteRows(todo, N, W) {
  const out = [], w = minute(W);
  todo.forEach((r, i) => { if (!i) return; const m = /^tc\|fb:(\d+):(.*)$/.exec(String(r[4] || '')); if (m && +m[1] === N && minute(m[2]) === w) out.push({ row: i + 1, r }); });
  return out;
}
const MARK = (N, W) => '(replaces: Change it fb:' + N + ', ' + W + ')';
function doneBy(todo, shadow, N, W) {   // "Done already?": a To do row says Done, or a TC shadow row ends with the replaces line
  const d = noteRows(todo, N, W).find(x => /^done/i.test(String(x.r[5] || '').trim()));
  if (d) return { why: 'todo', h: String(d.r[7] || '') };
  const w = minute(W), s = shadow.find((r, i) => { if (!i) return false; const m = /\(replaces: Change it fb:(\d+), ([^)]*)\)\s*$/.exec(String(r[4] || '')); return m && +m[1] === N && minute(m[2]) === w; });
  return s ? { why: 'shadow', h: 'Revised per Chris (TC shadow ' + s[0] + ')' } : null;
}
// claim rows: D "Change it claim", F "Doing", H "Claim <run id>[ · draft in thread ...]"; live when A is under 2 hours old.
// Stale: "Doing" over 2 hours, or blank (set back by some older rule): a run that died.
function claims(todo, N, W, now) {
  const live = [], stale = [];
  noteRows(todo, N, W).forEach(x => { const f = String(x.r[5] || '').trim(); if (String(x.r[3]) !== 'Change it claim' || (f !== 'Doing' && f)) return;
    const id = (/^Claim (\S+)/.exec(String(x.r[7] || '')) || [])[1] || '?', t = ChangeIt.when(x.r[0]);
    (f === 'Doing' && t != null && now - t < 2 * HOUR ? live : stale).push({ row: x.row, id, at: t, h: String(x.r[7] || '') }); });
  return { live, stale };
}
// the draft a claim meant to make, from its H: a reply (" · draft in thread T, reply to M, ...") or a new email (" · new draft, ...")
function intent(h) { const m = /· (?:draft in thread (\S+), reply to (\S+)|new draft), To (.*?) \| CC (.*?), subject (.*), opens "(.*)"$/.exec(String(h || ''));
  return m ? { thread: m[1] || '', reply: m[2] || '', to: m[3], cc: m[4], subject: m[5], opens: m[6] } : null; }
// Gmail shows the same thing in more than one form: compare address sets and plain text, not raw strings
const addrs = s => (String(s || '').toLowerCase().match(/[^\s<>,;"]+@[^\s<>,;"]+/g) || []).sort().join(',');
const text = s => String(s || '').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();
const OPENS = 100;   // the claim keeps the draft's first 100 characters (spaces collapsed): long enough that Chris's own words never match by chance
// claims of this note that may have made a draft and died: they named a draft, never finished (Done), never lost (Backed off: X has it),
// and aren't waiting on Chris. "Doing" over 2 hours old, "Backed off: stale" (another run saw it die), or blank (an old rule set it back).
function deadDrafts(todo, N, W, now, mine) {
  return noteRows(todo, N, W).filter(x => { if (x.row === mine || String(x.r[3]) !== 'Change it claim' || !intent(x.r[7])) return false;
    const f = String(x.r[5] || '').trim(), t = ChangeIt.when(x.r[0]);
    return f === 'Backed off: stale' || !f || (f === 'Doing' && t != null && now - t >= 2 * HOUR); })
    .map(x => ({ row: x.row, at: ChangeIt.when(x.r[0]), it: intent(x.r[7]) }));
}

// One TC run on note N. id = run id. clock() = the run's "now". opts: { kind: 'checkin' | 'gmail', thread, reply, to, cc, subject, body, die: 'afterDraft' }.
// The body's first line is the draft's opening; the claim records it so a later run can tell this draft from one Chris wrote.
// Returns 'rewrote', 'adopted', 'skipped' (done already), 'backed off', 'asked Chris', 'waits on Chris' or 'died'.
function* tcRun(id, N, clock, opts) {
  opts = opts || {}; const gmail = opts.kind === 'gmail';
  const fb = yield { op: 'read', tab: 'TC feedback' }, note = fb[N - 1], W = String(note[0]), addr = String(note[1]);
  let todo = yield { op: 'read', tab: 'To do' }, shadow = yield { op: 'read', tab: 'TC shadow' };
  const alreadyDone = function* (d) {   // every row that isn't Done or Backed off -> Done, "Already done: ..."
    for (const x of noteRows(todo, N, W)) { const f = String(x.r[5] || '').trim(); if (/^done/i.test(f) || /^backed off/i.test(f)) continue;
      yield { op: 'set', tab: 'To do', row: x.row, col: 6, values: ['Done', stamp(clock()), 'Already done: ' + d.h] }; }
  };
  const waits = function* () {   // a row of the note waits on Chris: no rewrite until his answer (a new note); every open row waits too
    const w = noteRows(todo, N, W).find(x => /^waiting/i.test(String(x.r[5] || '').trim()) && /Decision row in TC shadow$/.test(String(x.r[7] || ''))); if (!w) return false;
    for (const x of noteRows(todo, N, W)) { const f = String(x.r[5] || '').trim(); if (/^(done|backed off|waiting)/i.test(f) && x.row !== mine) continue;
      yield { op: 'set', tab: 'To do', row: x.row, col: 6, values: [String(w.r[5]).trim(), stamp(clock()), String(w.r[7] || '')] }; }
    return true; };
  let mine = 0, d = doneBy(todo, shadow, N, W);
  if (d) { yield* alreadyDone(d); return 'skipped'; }
  if (yield* waits()) return 'waits on Chris';
  const opening = gmail ? text(opts.body).slice(0, OPENS) : '';
  const plan = gmail ? (opts.thread ? ' · draft in thread ' + opts.thread + ', reply to ' + opts.reply : ' · new draft') + ', To ' + opts.to + ' | CC ' + (opts.cc || '') + ', subject ' + opts.subject + ', opens "' + opening + '"' : ' · Check-in row';
  mine = yield { op: 'append', tab: 'To do', values: [stamp(clock()), 'tc', addr, 'Change it claim', 'tc|fb:' + N + ':' + W, 'Doing', '', 'Claim ' + id + plan] };
  todo = yield { op: 'read', tab: 'To do' };
  let c = claims(todo, N, W, clock());
  for (const s of c.stale) yield { op: 'set', tab: 'To do', row: s.row, col: 6, values: ['Backed off: stale'] };
  const lose = function* (w) { yield { op: 'set', tab: 'To do', row: mine, col: 6, values: ['Backed off: ' + w + ' has it'] }; return 'backed off'; };
  if (!c.live.length || c.live[0].id !== id) return yield* lose(c.live.length ? c.live[0].id : 'another run');
  const mark = function* (h) { todo = yield { op: 'read', tab: 'To do' };
    for (const x of noteRows(todo, N, W)) { if (/^backed off/i.test(String(x.r[5] || '').trim())) continue;
      yield { op: 'set', tab: 'To do', row: x.row, col: 6, values: ['Done', stamp(clock()), h] }; } };
  const shadowRow = link => [stamp(clock()), addr, (link ? 'Gmail draft created: lender · appraisal ordered?' : 'Check-in ready: lender · appraisal ordered?') + ' (revised per Chris)', stamp(clock()).slice(0, 10),
    'Chris asked for the visit date too.\n\n' + MARK(N, W), link ? link : 'Subject: Appraisal\n\nHi [lender], just checking in: has the appraisal been ordered, and is there a visit date yet? Thank you!\nChris',
    'To: ' + (opts.to || 'lender@example.invalid'), 'partner check-in', '', '', '', ''];
  // last look
  todo = yield { op: 'read', tab: 'To do' }; shadow = yield { op: 'read', tab: 'TC shadow' };
  d = doneBy(todo, shadow, N, W);
  if (d) { yield* alreadyDone(d); return 'skipped'; }
  if (yield* waits()) return 'waits on Chris';
  c = claims(todo, N, W, clock());
  if (!c.live.length || c.live[0].id !== id) return yield* lose(c.live.length ? c.live[0].id : 'another run');
  // a dead claim that meant to draft: look where it would have drafted before drafting (read-only), adopt, draft, or ask Chris
  const dead = deadDrafts(todo, N, W, clock(), mine);
  if (dead.length) {
    const since = Math.min.apply(null, dead.map(x => x.at)), g = yield { op: 'read', tab: '_gmail' };
    const where = r => dead.some(x => x.it.thread ? r[2] === x.it.thread : addrs(r[3]) === addrs(x.it.to) && text(r[5]) === text(x.it.subject));   // its thread, or (a new email) its To and subject
    const seen = g.filter((r, i) => i && where(r) && ChangeIt.when(r[7]) >= since), drafts = seen.filter(r => r[1] === 'draft'), sent = seen.filter(r => r[1] === 'sent');
    const fits = r => dead.some(x => addrs(r[3]) === addrs(x.it.to) && addrs(r[4]) === addrs(x.it.cc) && text(r[5]) === text(x.it.subject) && x.it.opens.length >= 40 && text(r[6]).startsWith(x.it.opens));
    if (drafts.length === 1 && !sent.length && fits(drafts[0])) {
      yield { op: 'append', tab: 'TC shadow', values: shadowRow('https://mail.google.com/mail/#drafts?compose=' + drafts[0][0]), kind: 'revision', by: id };
      yield* mark('Adopted the ' + drafts[0][7] + ' draft (revised per Chris)'); return 'adopted'; }
    if (drafts.length || sent.length) {
      yield { op: 'append', tab: 'TC shadow', values: [stamp(clock()), addr, 'Decision for Chris: I may already have redrafted this; please check the thread', '', 'A run died after drafting. Drafts there since ' + stamp(since) + ': ' + drafts.map(r => r[0]).join(', ') + (sent.length ? '; you sent ' + sent.length + ' since' : ''), '', '', 'internal note for Chris', '', '', '', ''] };
      todo = yield { op: 'read', tab: 'To do' };
      for (const x of noteRows(todo, N, W)) { if (/^(done|backed off)/i.test(String(x.r[5] || '').trim())) continue;
        yield { op: 'set', tab: 'To do', row: x.row, col: 6, values: ['Waiting: check the thread', stamp(clock()), 'A run may already have redrafted this; Decision row in TC shadow'] }; }
      return 'asked Chris'; }
  }
  const made = 'check-in to the lender now also asks for the visit date';
  // still mine, and fresh? Other runs take a claim over at 2 hours, so a run whose claim is 90 minutes old makes nothing: it stops and
  // leaves the claim on "Doing" for the next run (which checks Gmail first). The 30 minutes between are the margin for one tool call.
  todo = yield { op: 'read', tab: 'To do', why: 'self' };
  const me = todo[mine - 1] || [];
  if (String(me[5] || '').trim() !== 'Doing') return 'stopped: no longer mine';
  if (clock() - ChangeIt.when(me[0]) >= SLOW) return 'stopped: too slow';
  if (gmail) {
    const draftId = yield { op: 'draft', values: ['', 'draft', opts.thread, opts.to, opts.cc || '', opts.subject, opts.body, stamp(clock()), id] };
    if (opts.die === 'afterDraft') return 'died';
    yield { op: 'append', tab: 'TC shadow', values: shadowRow('https://mail.google.com/mail/#drafts?compose=' + draftId), kind: 'revision', by: id };
  } else yield { op: 'append', tab: 'TC shadow', values: shadowRow(), kind: 'revision', by: id };
  yield* mark('Revised per Chris: ' + made);
  return 'rewrote';
}
// The hourly check's first step, word for word as the live scheduled task says it (Dec 3, 2026): "A row is waiting when its Status
// (column F) is blank, except seller-question rows between 8 PM and 8 AM Pacific. If no row is waiting, no row has Status "Doing"
// with a When more than 2 hours old, and this message has no extra line ... naming a job, reply with the single line "Quiet." and stop."
// It reads 'To do'!A1:H600.
function step0(todo, now, named) {
  const rows = todo.slice(1, 600), h = +ChangeIt.stamp(now).slice(11, 13), night = h >= 20 || h < 8;
  const waiting = rows.some(r => !String(r[5] || '').trim() && !(r[1] === 'seller-question' && night) && r.some(x => String(x || '').trim()));
  const stuck = rows.some(r => String(r[5] || '').trim() === 'Doing' && ChangeIt.when(r[0]) != null && now - ChangeIt.when(r[0]) > 2 * HOUR);
  return !waiting && !stuck && !named ? 'Quiet.' : 'go';
}
// dispatch.md steps 1-2 for the tc job: waiting tc rows (blank, or a plain "Doing" over 2 hours: taken again) get "Doing"; a claim row
// is tc.md's own and never touched here, but one still "Doing" with When over 2 hours old makes this a tc shift. Then tc.md on the note.
function* dispatch(id, N, clock, named, opts) {
  const todo = yield { op: 'read', tab: 'To do' }, now = clock();
  if (step0(todo, now, named) === 'Quiet.') return 'quiet';
  const waiting = []; let staleClaim = false; todo.forEach((r, i) => { if (!i || r[1] !== 'tc' || !/^tc\|fb:/.test(String(r[4] || ''))) return;
    const f = String(r[5] || '').trim(), at = ChangeIt.when(r[0]), old = at != null && now - at > 2 * HOUR;
    if (r[3] === 'Change it claim') { if ((f === 'Doing' && old) || !f) staleClaim = true; return; }
    if (!f || (f === 'Doing' && old)) waiting.push(i + 1); });
  if (!waiting.length && !staleClaim && !named) return 'nothing for tc';
  for (const row of waiting) yield { op: 'set', tab: 'To do', row, col: 6, values: ['Doing'] };
  return yield* tcRun(id, N, clock, opts);
}
module.exports = { tcRun, dispatch, step0, noteRows, doneBy, claims, intent, deadDrafts, addrs, text, MARK };
