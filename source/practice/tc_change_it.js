// Practice only. The Sheet steps of one TC run on one Change it note, exactly as source/playbooks/tc.md section 1 "Once only" says
// (Chris, Dec 3, 2026), written as a list of single reads and writes so a scheduler can interleave two runs and the engine's
// 15-minute check in every possible order. The drafting itself is one write: the revised "Check-in ready" row in TC shadow.
// A run sees the Sheet the way the TC does through the Sheets connector: display values, Sheet row numbers from 1.
'use strict';
const ChangeIt = require('../app/src/changeit.js');
const HOUR = 36e5;
const stamp = t => ChangeIt.stamp(t);   // "yyyy-MM-dd HH:mm", Pacific
const minute = v => { const t = ChangeIt.when(v); return t == null ? null : stamp(t); };

// tc.md: the note's To do rows are E "tc|fb:N:" + the same minute as W (any form, compared in Pacific time)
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
// the claim rows of this note that count: D "Change it claim", F "Doing <id> <time>" under 2 hours old; the lowest Sheet row wins
function claims(todo, N, W, now) {
  const live = [], stale = [];
  noteRows(todo, N, W).forEach(x => { if (String(x.r[3]) !== 'Change it claim') return; const m = /^Doing (\S+) (.+)$/.exec(String(x.r[5] || '').trim()); if (!m) return;
    const t = ChangeIt.when(m[2]); (t != null && now - t < 2 * HOUR ? live : stale).push({ row: x.row, id: m[1] }); });
  return { live, stale };
}

// One TC run on note N (TC feedback row N). id = run id. clock() = the run's "now". Yields ops; the scheduler answers reads with
// display rows and appends with the new row number. Returns 'rewrote', 'skipped' (done already) or 'backed off'.
function* tcRun(id, N, clock, what) {
  const fb = yield { op: 'read', tab: 'TC feedback' }, note = fb[N - 1], W = String(note[0]), addr = String(note[1]);
  let todo = yield { op: 'read', tab: 'To do' }, shadow = yield { op: 'read', tab: 'TC shadow' };
  const alreadyDone = function* (d, except) {   // set every row that isn't Done or Backed off to Done, "Already done: ..."
    for (const x of noteRows(todo, N, W)) { const f = String(x.r[5] || '').trim(); if (/^done/i.test(f) || /^backed off/i.test(f) || x.row === except) continue;
      yield { op: 'set', tab: 'To do', row: x.row, col: 6, values: ['Done', stamp(clock()), 'Already done: ' + d.h] }; }
  };
  let d = doneBy(todo, shadow, N, W);
  if (d) { yield* alreadyDone(d); return 'skipped'; }
  // claim it: one appended row, never a write over another row's Status
  const mine = yield { op: 'append', tab: 'To do', values: [stamp(clock()), 'tc', addr, 'Change it claim', 'tc|fb:' + N + ':' + W, 'Doing ' + id + ' ' + stamp(clock()), '', ''] };
  todo = yield { op: 'read', tab: 'To do' };
  let c = claims(todo, N, W, clock());
  for (const s of c.stale) yield { op: 'set', tab: 'To do', row: s.row, col: 6, values: ['Backed off: stale'] };
  const lose = function* (w) { yield { op: 'set', tab: 'To do', row: mine, col: 6, values: ['Backed off: ' + w + ' has it'] }; return 'backed off'; };
  if (!c.live.length || c.live[0].id !== id) return yield* lose(c.live.length ? c.live[0].id : 'another run');
  // (the draft is written here, from the note: no Sheet op) then the last look
  todo = yield { op: 'read', tab: 'To do' }; shadow = yield { op: 'read', tab: 'TC shadow' };
  d = doneBy(todo, shadow, N, W);
  if (d) { yield* alreadyDone(d); return 'skipped'; }
  c = claims(todo, N, W, clock());
  if (!c.live.length || c.live[0].id !== id) return yield* lose(c.live.length ? c.live[0].id : 'another run');
  // make it: the revised Check-in row, then mark every row of the note at once
  const made = what || 'check-in to the lender now also asks for the visit date';
  yield { op: 'append', tab: 'TC shadow', values: [stamp(clock()), addr, 'Check-in ready: lender · appraisal ordered? (revised per Chris)', stamp(clock()).slice(0, 10),
    'Chris asked for the visit date too.\n\n' + MARK(N, W), 'Subject: Appraisal\n\nHi [lender], just checking in: has the appraisal been ordered, and is there a visit date yet? Thank you!\nChris',
    'To: lender@example.invalid', 'partner check-in', '', '', '', ''], kind: 'revision', by: id };
  todo = yield { op: 'read', tab: 'To do' };
  for (const x of noteRows(todo, N, W)) { if (/^backed off/i.test(String(x.r[5] || '').trim())) continue;
    yield { op: 'set', tab: 'To do', row: x.row, col: 6, values: ['Done', stamp(clock()), 'Revised per Chris: ' + made] }; }
  return 'rewrote';
}
// The hourly check (dispatch.md): the cheap check ends "Quiet" when nothing waits, unless the message named the job (the wake);
// step 2 sets "Doing" on the waiting tc rows; a "Doing" row older than 2 hours is a shift that died: taken again. Claim rows
// (D "Change it claim") are tc.md's own: never set "Doing" here, but one stuck over 2 hours makes the shift run. Then the TC job (tc.md) on the note.
function* dispatch(id, N, clock, named) {
  const todo = yield { op: 'read', tab: 'To do' }, now = clock();
  const waiting = []; let staleClaim = false; todo.forEach((r, i) => { if (!i || r[1] !== 'tc' || !/^tc\|fb:/.test(String(r[4] || ''))) return;
    const f = String(r[5] || '').trim(), at = ChangeIt.when(r[0]);
    if (r[3] === 'Change it claim') { const m = /^Doing \S+ (.+)$/.exec(f), t = m && ChangeIt.when(m[1]); if (t != null && now - t > 2 * HOUR) staleClaim = true; return; }   // tc.md's own: never set Doing here
    if (!f || (/^doing$/i.test(f) && at != null && now - at > 2 * HOUR)) waiting.push(i + 1); });
  if (!waiting.length && !staleClaim && !named) return 'quiet';
  for (const row of waiting) yield { op: 'set', tab: 'To do', row, col: 6, values: ['Doing'] };
  return yield* tcRun(id, N, clock);
}
module.exports = { tcRun, dispatch, noteRows, doneBy, claims, MARK };
