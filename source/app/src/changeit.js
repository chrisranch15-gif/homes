/* ============================================================
   CHANGE IT — where Chris's correction on a TC item really stands (Chris, Dec 3, 2026).
   One home for the fact (CLAUDE.md rule 23): the "To do" row the engine queues for that TC feedback row
   (Code.gs watch_: Ref "tc|fb:<feedback row>:<when>", Status blank → Doing → Done, Note = what changed).
   The Office (injected by source/office/inject_sites.py) and the Desk (bundled by source/app/build.py) both
   read it through this file, so they always say the same thing. Pure: no Sheet calls and no clock of its own.
     saved      the TC feedback row is on the Sheet (read back after the append), not in line yet
     notsaved   the append failed: nothing reached the Sheet or the TC
     unconfirmed the append answered but the row didn't read back
     queued     a To do row with a blank Status
     doing      Status "Doing"
     ready      Status "Done": the To do Note says what changed
     failed     Status Waiting/Blocked/Failed, or nothing moved for too long
   The wake (fire_trigger) is a best-effort nudge. Its result is written in the feedback row's column F
   ("Wake") so the card can say what really happened, after a reload too. It never decides the state.
   ============================================================ */
var ChangeIt = (function () {
  'use strict';
  var MIN = 60000, CHECK_MIN = 15, LOST_MIN = 45, STUCK_WORK_MIN = 120, DOING_WORK_MIN = 180;
  var SHOW_MS = 3 * 864e5, READY_SHOW_MS = 864e5;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // a Sheet time as the page shows it: "2026-12-03 15:33", "12/3/2026 15:33:00", "12/3/2026 3:33 PM" (local time)
  function when(v) {
    if (v == null || v === '') return null; if (typeof v === 'number') return v; if (v instanceof Date) return v.getTime();
    var s = String(v).trim(), y, mo, d, h = 0, mi = 0, se = 0, ap = '', m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]m)?)?/i.exec(s);
    if (m) { y = +m[3]; mo = +m[1]; d = +m[2]; }
    else { m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]m)?)?/i.exec(s); if (!m) return null; y = +m[1]; mo = +m[2]; d = +m[3]; }
    if (m[4] != null) { h = +m[4]; mi = +m[5]; se = +(m[6] || 0); ap = m[7] || ''; }
    if (/pm/i.test(ap) && h < 12) h += 12; if (/am/i.test(ap) && h === 12) h = 0;
    var t = new Date(y, mo - 1, d, h, mi, se).getTime(); return isNaN(t) ? null : t;
  }
  function stamp(t) { var d = new Date(t), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  // "3:33 PM" today, "Dec 2, 3:33 PM" any other day
  function clock(t, now) { var d = new Date(t), h = d.getHours(), mi = d.getMinutes(), s = (h % 12 || 12) + ':' + (mi < 10 ? '0' : '') + mi + ' ' + (h < 12 ? 'AM' : 'PM');
    return d.toDateString() === new Date(now).toDateString() ? s : MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + s; }
  // minutes between two times that fall inside working hours (8 AM to 8 PM), so a note left at night isn't "stuck" by morning
  function workMinutes(from, to) { if (!from || !to || to <= from) return 0; var total = 0, t = from;
    for (var guard = 0; t < to && guard < 400; guard++) { var d = new Date(t), s = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 8).getTime(), e = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 20).getTime();
      var a = Math.max(t, s), b = Math.min(to, e); if (b > a) total += b - a; t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); }
    return total / MIN; }
  var norm = function (v) { return String(v == null ? '' : v).replace(/^'/, '').replace(/\s+/g, ' ').trim(); };

  // Chris's latest call on one TC item, when it is a Change it. fb = TC feedback data rows (fb[0] is Sheet row 2):
  // When | Address | Shadow row | Call | Note | Wake. "Edited" rows aren't calls (same as tcCalls in the Office).
  function latest(fb, k) {
    for (var i = (fb || []).length - 1; i >= 0; i--) { var r = fb[i] || []; if (r[2] !== k || /^edited$/i.test(String(r[3] || '').trim())) continue;
      if (!/^change it$/i.test(String(r[3] || '').trim())) return null;
      return { row: i + 2, at: when(r[0]), note: norm(r[4]), wake: String(r[5] || '').trim() }; }
    return null; }
  // the engine's To do row for that feedback row; a row from before the note (a reused row number) doesn't count
  function job(todo, row, at) { var hit = null;
    (todo || []).forEach(function (r) { var m = /^tc\|fb:(\d+):/.exec(String((r || [])[4] || '')); if (!m || +m[1] !== row) return; var t = when(r[0]); if (at && t && t < at - 10 * MIN) return; hit = r; });
    return hit ? { at: when(hit[0]), status: String(hit[5] || '').trim(), doneAt: when(hit[6]), note: String(hit[7] || '').trim() } : null; }
  function wakeKind(w) { return /^woke/i.test(w) ? 'sent' : /^no wake/i.test(w) ? 'office' : /^wake failed/i.test(w) ? 'failed' : ''; }
  // what goes in the Wake cell: the honest result of the nudge
  function wakeCell(res, now) { res = res || {};
    return res.ok ? 'Woke your TC ' + stamp(now) : res.why === 'office' ? 'No wake from office.ranchpnw.com ' + stamp(now) + '; the 15-minute check picks it up'
      : 'Wake failed ' + stamp(now) + ': ' + String(res.why || 'no answer').slice(0, 140); }

  // The card's state. local = what this screen knows that the Sheet can't: { since, failed } after an append that didn't save,
  // { since, unconfirmed } when it didn't read back, { since, row, wake } until the Wake cell is on the Sheet.
  function state(fb, todo, k, now, local) {
    local = local || {};
    if (local.failed) return { key: 'notsaved', tone: 'bad', at: local.since, title: 'Not saved. Try again.', text: 'Your note didn’t reach the Sheet (' + local.failed + '), so your TC doesn’t have it.' };
    var f = latest(fb, k);
    if (local.unconfirmed && !(f && f.at && f.at >= (local.since || 0) - 2 * MIN))
      return { key: 'unconfirmed', tone: 'wait', at: local.since, title: 'Sent, not confirmed', text: 'The Sheet answered but your note didn’t read back. Tap Check again; if it still isn’t there, tap Change it again.' };
    if (!f) return null;
    var at = f.at || local.since || now, j = job(todo, f.row, f.at), base = { row: f.row, at: at, note: f.note };
    var out = function (key, tone, title, text, more) { var o = { key: key, tone: tone, title: title, text: text }; for (var x in base) o[x] = base[x]; for (var y in (more || {})) o[y] = more[y]; return o; };
    if (!j) {
      if (now - at > LOST_MIN * MIN) return out('failed', 'bad', 'Not picked up', 'Saved at ' + clock(at, now) + ', but the 15-minute check never put it in line. The engine’s check may be off; it needs a look.');
      var w = wakeKind(f.wake || (local.row === f.row ? local.wake || '' : '')), by = at + CHECK_MIN * MIN;
      var next = now < by ? 'The next 15-minute check puts it in line (by about ' + clock(by, now) + '), then the hourly run picks it up.' : 'Waiting on the 15-minute check to put it in line; the hourly run picks it up from there.';
      return out('saved', 'wait', 'Saved ' + clock(at, now),
        w === 'sent' ? 'Your TC was asked to start on it now. It shows as in line here once the 15-minute check logs it.'
          : w === 'failed' ? 'Couldn’t reach your TC right away. ' + next
            : 'Not started yet. ' + next, { wake: w });
    }
    var st = j.status, more = { queuedAt: j.at, doneAt: j.doneAt, changed: j.note };
    if (/^done/i.test(st)) return out('ready', 'ok', 'Ready' + (j.doneAt ? ' ' + clock(j.doneAt, now) : ''), j.note || 'Done. Your TC didn’t leave a note on what changed.', more);
    if (/^(waiting|blocked|failed)/i.test(st)) return out('failed', 'bad', 'Stopped', 'Your TC marked it ' + st + (j.note ? '. ' + j.note : '.'), more);
    if (/^doing/i.test(st)) {
      if (workMinutes(j.at || at, now) > DOING_WORK_MIN) return out('failed', 'bad', 'Started, not finished', 'Your TC started this but hasn’t finished it in 3 working hours. It needs a look.', more);
      return out('doing', 'wait', 'Your TC is on it', 'Rewriting it now. The new version comes back here when it’s done.', more); }
    if (st && !/^before the switch/i.test(st)) return out('doing', 'wait', 'Marked “' + st + '”', j.note || 'Your TC has it.', more);
    if (st) return null;   // the engine's first-run seed rows: long handled
    if (workMinutes(j.at || at, now) > STUCK_WORK_MIN) return out('failed', 'bad', 'Stuck in line', 'In line since ' + clock(j.at || at, now) + ' and not started. The hourly run may have stopped; it needs a look.', more);
    return out('queued', 'wait', 'In line since ' + clock(j.at || at, now), 'Not started yet. The hourly run picks it up next, usually within the hour.', more);
  }
  // a card keeps its status for 3 days; a finished one for a day after it's ready
  function visible(st, now) { if (!st) return false; if (st.key === 'notsaved' || st.key === 'unconfirmed') return true;
    if (st.key === 'ready' && st.doneAt) return now - st.doneAt < READY_SHOW_MS; return now - (st.at || now) < SHOW_MS; }

  // The whole tap, the same on the Office and the Desk. row = [When, Address, Shadow row, 'Change it', Note].
  // io: append(row), fire() → { ok, why }, read() → TC feedback data rows (fresh), write(sheetRow, text) for the Wake cell.
  // Resolves to the local facts for state(), plus fb (the rows read back, with the Wake cell filled in when it saved).
  function save(io, row, now) {
    var local = { since: now }, k = row[2];
    return Promise.resolve().then(function () { return io.append(row); }).then(function () {
      var woke = Promise.resolve().then(io.fire).then(function (r) { return r || { ok: false, why: 'no answer' }; }, function (e) { return { ok: false, why: (e && e.message) || 'no answer' }; });
      return Promise.resolve().then(io.read).then(null, function () { return null; }).then(function (fb) {
        var f = fb ? latest(fb, k) : null, mine = f && f.note === norm(row[4]) && !(f.at && f.at < now - 5 * MIN);
        return woke.then(function (w) { local.wake = wakeCell(w, now); local.fb = fb;
          if (!mine) { local.unconfirmed = true; return local; }
          local.row = f.row;
          return Promise.resolve().then(function () { return io.write(f.row, local.wake); })
            .then(function () { var r = fb[f.row - 2]; while (r.length < 6) r.push(''); r[5] = local.wake; }, function () { })
            .then(function () { return local; }); });
      });
    }, function (e) { local.failed = (e && e.message) || 'the Sheet didn’t answer'; return local; });
  }
  return { when: when, clock: clock, stamp: stamp, workMinutes: workMinutes, latest: latest, job: job, wakeCell: wakeCell, state: state, visible: visible, save: save };
})();
if (typeof module !== 'undefined') module.exports = ChangeIt;
