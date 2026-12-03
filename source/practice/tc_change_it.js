// Practice only. One TC run on one Change it note, exactly as source/playbooks/tc.md section 1 "Once only" says (Chris, Dec 3, 2026),
// written as single reads and writes so a scheduler can interleave runs and the engine's 15-minute check in every possible order.
// The rewrite is always a reviewable "Check-in ready" row in TC shadow (with "Reply-to: <message id>" when it answers an email). A run never
// calls create_draft, never reads Gmail and never sends: Chris sends the row from the Office or the Desk with one tap, in the same thread.
// A run sees the Sheet the way the TC does through the Sheets connector: display values, Sheet row numbers from 1. A read that fails
// comes back null.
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
// The op identity: one note = TC feedback row N with When W. Every revision for it carries this line at the end of E.
const MARK = (N, W) => '(replaces: Change it fb:' + N + ', ' + W + ')';
function revisions(shadow, N, W) {   // TC shadow rows carrying the note's replaces line, lowest row first
  const w = minute(W), out = [];
  shadow.forEach((r, i) => { if (!i) return; const m = /\(replaces: Change it fb:(\d+), (.*)\)\s*$/.exec(String(r[4] || '')); if (m && +m[1] === N && minute(m[2]) === w) out.push({ row: i + 1, r }); });
  return out;
}
function doneBy(todo, shadow, N, W) {   // "Done already?": a To do row says Done, or a TC shadow row carries the replaces line
  const d = noteRows(todo, N, W).find(x => /^done/i.test(String(x.r[5] || '').trim()));
  if (d) return { why: 'todo', h: String(d.r[7] || '') };
  const s = revisions(shadow, N, W)[0];
  return s ? { why: 'shadow', h: 'Revised per Chris (TC shadow ' + s.r[0] + ')' } : null;
}
// claim rows: D "Change it claim", F "Doing", H "Claim <run id> · Check-in row"; live when A is under 2 hours old.
// Stale: "Doing" over 2 hours, or blank (set back by some older rule): a run that died.
function claims(todo, N, W, now) {
  const live = [], stale = [];
  noteRows(todo, N, W).forEach(x => { const f = String(x.r[5] || '').trim(); if (String(x.r[3]) !== 'Change it claim' || (f !== 'Doing' && f)) return;
    const id = (/^Claim (\S+)/.exec(String(x.r[7] || '')) || [])[1] || '?', t = ChangeIt.when(x.r[0]);
    (f === 'Doing' && t != null && now - t < 2 * HOUR ? live : stale).push({ row: x.row, id, at: t }); });
  return { live, stale };
}

// One TC run on note N. id = run id. clock() = the run's "now". opts: { reply: <message id the original answered>, partialShadow: k }
// (partialShadow: the last-look read of TC shadow comes back missing its last k rows, as a cut-off range would).
// Returns 'rewrote', 'skipped' (done already), 'backed off', 'waits on Chris', 'superseded (duplicate)' or 'stopped: …'.
function* tcRun(id, N, clock, opts) {
  opts = opts || {};
  const fb = yield { op: 'read', tab: 'TC feedback' }; if (!fb) return 'stopped: read failed';
  const note = fb[N - 1], W = String(note[0]), addr = String(note[1]);
  let todo = yield { op: 'read', tab: 'To do' }, shadow = yield { op: 'read', tab: 'TC shadow' };
  if (!todo || !shadow) return 'stopped: read failed';
  let mine = 0;
  const dedup = function* () {   // more than one revision for the note: every one but the lowest gets I "Superseded" (the screens hide it)
    const rs = revisions(shadow, N, W);
    for (const x of rs.slice(1)) if (!String(x.r[8] || '').trim()) yield { op: 'set', tab: 'TC shadow', row: x.row, col: 9, values: ['Superseded: duplicate of the ' + rs[0].r[0] + ' revision. Not sent.'] };
  };
  const alreadyDone = function* (d) {   // every row that isn't Done or Backed off -> Done, "Already done: ..."
    yield* dedup();
    for (const x of noteRows(todo, N, W)) { const f = String(x.r[5] || '').trim(); if (/^done/i.test(f) || /^backed off/i.test(f)) continue;
      yield { op: 'set', tab: 'To do', row: x.row, col: 6, values: ['Done', stamp(clock()), 'Already done: ' + d.h] }; }
  };
  const waits = function* () {   // a row of the note waits on Chris (H ends "Decision row in TC shadow"): no rewrite until his answer
    const w = noteRows(todo, N, W).find(x => /^waiting/i.test(String(x.r[5] || '').trim()) && /Decision row in TC shadow$/.test(String(x.r[7] || ''))); if (!w) return false;
    for (const x of noteRows(todo, N, W)) { const f = String(x.r[5] || '').trim(); if (/^(done|backed off|waiting)/i.test(f) && x.row !== mine) continue;
      yield { op: 'set', tab: 'To do', row: x.row, col: 6, values: [String(w.r[5]).trim(), stamp(clock()), String(w.r[7] || '')] }; }
    return true; };
  let d = doneBy(todo, shadow, N, W);
  if (d) { yield* alreadyDone(d); return 'skipped'; }
  if (yield* waits()) return 'waits on Chris';
  mine = yield { op: 'append', tab: 'To do', values: [stamp(clock()), 'tc', addr, 'Change it claim', 'tc|fb:' + N + ':' + W, 'Doing', '', 'Claim ' + id + ' · Check-in row'] };
  todo = yield { op: 'read', tab: 'To do' }; if (!todo) return 'stopped: read failed';
  let c = claims(todo, N, W, clock());
  for (const s of c.stale) yield { op: 'set', tab: 'To do', row: s.row, col: 6, values: ['Backed off: stale'] };
  const lose = function* (w) { yield { op: 'set', tab: 'To do', row: mine, col: 6, values: ['Backed off: ' + w + ' has it'] }; return 'backed off'; };
  if (!c.live.length || c.live[0].id !== id) return yield* lose(c.live.length ? c.live[0].id : 'another run');
  const mark = function* (h) { todo = yield { op: 'read', tab: 'To do' }; if (!todo) return;
    for (const x of noteRows(todo, N, W)) { if (/^(backed off|done)/i.test(String(x.r[5] || '').trim())) continue;
      yield { op: 'set', tab: 'To do', row: x.row, col: 6, values: ['Done', stamp(clock()), h] }; } };
  // last look
  todo = yield { op: 'read', tab: 'To do' }; shadow = yield { op: 'read', tab: 'TC shadow' };
  if (!todo || !shadow) return 'stopped: read failed';   // incomplete evidence: make nothing; the claim goes stale and the next run takes it over
  if (opts.partialShadow) shadow = shadow.slice(0, Math.max(1, shadow.length - opts.partialShadow));
  d = doneBy(todo, shadow, N, W);
  if (d) { yield* alreadyDone(d); return 'skipped'; }
  if (yield* waits()) return 'waits on Chris';
  c = claims(todo, N, W, clock());
  if (!c.live.length || c.live[0].id !== id) return yield* lose(c.live.length ? c.live[0].id : 'another run');
  // still mine, and fresh? Other runs take a claim over at 2 hours; a run whose claim is 90 minutes old makes nothing and leaves it "Doing"
  todo = yield { op: 'read', tab: 'To do', why: 'self' }; if (!todo) return 'stopped: read failed';
  const me = todo[mine - 1] || [];
  if (String(me[5] || '').trim() !== 'Doing') return 'stopped: no longer mine';
  if (clock() - ChangeIt.when(me[0]) >= SLOW) return 'stopped: too slow';
  const made = 'check-in to the lender now also asks for the visit date';
  const row = yield { op: 'append', tab: 'TC shadow', why: 'make', kind: 'revision', by: id, values: [stamp(clock()), addr, 'Check-in ready: lender · appraisal ordered? (revised per Chris)', stamp(clock()).slice(0, 10),
    'Chris asked for the visit date too. Run ' + id + '.\n\n' + MARK(N, W),
    'Subject: Re: Appraisal\n\nHi there, just checking in: has the appraisal been ordered, and is there a visit date yet? Thank you!\nChris',
    'To: lender@example.invalid' + (opts.reply ? ' | Reply-to: ' + opts.reply : ''), 'partner check-in', '', '', '', ''] };
  // one revision only: if a lower row already carries the note's line (a run that was slow, or read a cut-off tab), this one steps aside
  shadow = yield { op: 'read', tab: 'TC shadow' };
  if (shadow) { const rs = revisions(shadow, N, W); if (rs.length > 1 && rs[0].row !== row) {
    yield { op: 'set', tab: 'TC shadow', row, col: 9, values: ['Superseded: duplicate of the ' + rs[0].r[0] + ' revision. Not sent.'] };
    yield* mark('Already done: Revised per Chris (TC shadow ' + rs[0].r[0] + ')'); return 'superseded (duplicate)'; } }
  yield* mark('Revised per Chris: ' + made);
  return 'rewrote';
}
// The hourly check's first step, word for word as the live scheduled task says it (Dec 3, 2026): "A row is waiting when its Status
// (column F) is blank, except seller-question rows between 8 PM and 8 AM Pacific. If no row is waiting, no row has Status "Doing"
// with a When more than 2 hours old, and this message has no extra line ... naming a job, reply with the single line "Quiet." and stop."
// It reads 'To do'!A1:H600: pass it exactly that range.
function step0(todo, now, named) {
  const rows = todo.slice(1, 600), h = +ChangeIt.stamp(now).slice(11, 13), night = h >= 20 || h < 8;
  const waiting = rows.some(r => !String(r[5] || '').trim() && !(r[1] === 'seller-question' && night) && r.some(x => String(x || '').trim()));
  const stuck = rows.some(r => String(r[5] || '').trim() === 'Doing' && ChangeIt.when(r[0]) != null && now - ChangeIt.when(r[0]) > 2 * HOUR);
  return !waiting && !stuck && !named ? 'Quiet.' : 'go';
}
// dispatch.md steps 1-2 for the tc job, on the WHOLE To do tab: waiting tc rows (blank, or a plain "Doing" over 2 hours: taken again)
// get "Doing"; a claim row is tc.md's own and never touched here, but one still "Doing" over 2 hours old (or blank) makes this a tc
// shift. The engine's beacon row (E "engine|beacon") is never a job. Then tc.md on the note.
function* dispatch(id, N, clock, named, opts) {
  const todo = yield { op: 'read', tab: 'To do' }, now = clock(); if (!todo) return 'stopped: read failed';
  if (step0(todo.slice(0, 600), now, named) === 'Quiet.') return 'quiet';
  const waiting = []; let staleClaim = false; todo.forEach((r, i) => { if (!i || r[1] !== 'tc' || !/^tc\|fb:/.test(String(r[4] || ''))) return;
    const f = String(r[5] || '').trim(), at = ChangeIt.when(r[0]), old = at != null && now - at > 2 * HOUR;
    if (r[3] === 'Change it claim') { if ((f === 'Doing' && old) || !f) staleClaim = true; return; }
    if (!f || (f === 'Doing' && old)) waiting.push(i + 1); });
  if (!waiting.length && !staleClaim && !named) return 'nothing for tc';
  for (const row of waiting) yield { op: 'set', tab: 'To do', row, col: 6, values: ['Doing'] };
  return yield* tcRun(id, N, clock, opts);
}
module.exports = { tcRun, dispatch, step0, noteRows, doneBy, revisions, claims, MARK };
