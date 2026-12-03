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
     sent       Chris has sent the revision (a "Sent" call whose note ends "Change it: (replaces: ...)"), whatever the To do row says
     failed     Status Waiting/Blocked/Failed, or nothing moved for too long
   The wake (fire_trigger) is a best-effort nudge. Its result is written in the feedback row's column F
   ("Wake") so the card can say what really happened, after a reload too. It never decides the state.
   ============================================================ */
var ChangeIt = (function () {
  'use strict';
  var MIN = 60000, CHECK_MIN = 15, LOST_MIN = 45, STUCK_WORK_MIN = 120, DOING_WORK_MIN = 180;
  var SHOW_MS = 3 * 864e5, READY_SHOW_MS = 864e5;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Every time in this flow is read, written and shown in the zone the engine writes the To do tab in (Code.gs todo_),
  // whatever zone the phone or laptop is in, so a note and its To do row always line up (a viewer in Chicago once saw "Not picked up").
  var ZONE = 'America/Los_Angeles', FMT = null;
  function parts(t) { if (!FMT) FMT = new Intl.DateTimeFormat('en-US', { timeZone: ZONE, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    var o = {}; FMT.formatToParts(new Date(t)).forEach(function (x) { o[x.type] = +x.value; }); if (o.hour === 24) o.hour = 0; return o; }
  function wall(y, mo, d, h, mi, se) { var g = Date.UTC(y, mo - 1, d, h, mi, se || 0), off = function (t) { var p = parts(t); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - t; };
    var t = g - off(g); return g - off(t); }   // the zone's wall clock → the real moment (twice, so a daylight-saving edge lands right)
  // a Sheet time as the page shows it: "2026-12-03 15:33", "12/3/2026 15:33:00", "12/3/2026 3:33 PM",
  // or the engine's Ref form "Thu Dec 03 2026 15:33:00 GMT-0800 (Pacific Standard Time)"
  function when(v) {
    if (v == null || v === '') return null; if (typeof v === 'number') return v; if (v instanceof Date) return v.getTime();
    var s = String(v).trim(), y, mo, d, h = 0, mi = 0, se = 0, ap = '', m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]m)?)?/i.exec(s);
    if (m) { y = +m[3]; mo = +m[1]; d = +m[2]; }
    else if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]m)?)?/i.exec(s))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = /^\w{3} (\w{3}) (\d{1,2}) (\d{4}) (\d{1,2}):(\d{2}):(\d{2})(?: GMT([+-])(\d{2})(\d{2}))?/.exec(s)) && MONTHS.indexOf(m[1]) >= 0) {   // it names its own offset
      var u = Date.UTC(+m[3], MONTHS.indexOf(m[1]), +m[2], +m[4], +m[5], +m[6]); return m[7] ? u - (m[7] === '-' ? -1 : 1) * (+m[8] * 60 + +m[9]) * MIN : wall(+m[3], MONTHS.indexOf(m[1]) + 1, +m[2], +m[4], +m[5], +m[6]); }
    else return null;
    if (m[4] != null) { h = +m[4]; mi = +m[5]; se = +(m[6] || 0); ap = m[7] || ''; }
    if (/pm/i.test(ap) && h < 12) h += 12; if (/am/i.test(ap) && h === 12) h = 0;
    var t = wall(y, mo, d, h, mi, se); return isNaN(t) ? null : t;
  }
  var two = function (n) { return (n < 10 ? '0' : '') + n; };
  function stamp(t) { var p = parts(t); return p.year + '-' + two(p.month) + '-' + two(p.day) + ' ' + two(p.hour) + ':' + two(p.minute); }
  // "3:33 PM" today, "Dec 2, 3:33 PM" any other day
  function clock(t, now) { var p = parts(t), n = parts(now), s = (p.hour % 12 || 12) + ':' + two(p.minute) + ' ' + (p.hour < 12 ? 'AM' : 'PM');
    return p.year === n.year && p.month === n.month && p.day === n.day ? s : MONTHS[p.month - 1] + ' ' + p.day + ', ' + s; }
  function working(t) { var h = parts(t).hour; return h >= 8 && h < 20; }
  // minutes between two times that fall inside working hours (8 AM to 8 PM), so a note left at night isn't "stuck" by morning
  function workMinutes(from, to) { if (!from || !to || to <= from) return 0; var total = 0, t = from;
    for (var guard = 0; t < to && guard < 40; guard++) { var p = parts(t);
      if (p.hour < 8) { t = wall(p.year, p.month, p.day, 8, 0, 0); continue; }
      if (p.hour >= 20) { t = wall(p.year, p.month, p.day + 1, 8, 0, 0); continue; }
      var end = Math.min(to, wall(p.year, p.month, p.day, 20, 0, 0)); total += end - t; t = end; }
    return total / MIN; }
  var norm = function (v) { return String(v == null ? '' : v).replace(/^'/, '').replace(/\s+/g, ' ').trim(); };

  // Chris's latest call on one TC item, when it is a Change it. fb = TC feedback data rows (fb[0] is Sheet row 2):
  // When | Address | Shadow row | Call | Note | Wake. "Edited" rows aren't calls (same as tcCalls in the Office).
  function latest(fb, k) {
    for (var i = (fb || []).length - 1; i >= 0; i--) { var r = fb[i] || []; if (r[2] !== k || /^edited$/i.test(String(r[3] || '').trim())) continue;
      if (!/^change it$/i.test(String(r[3] || '').trim())) return null;
      return { row: i + 2, at: when(r[0]), note: norm(r[4]), wake: String(r[5] || '').trim() }; }
    return null; }
  // the To do rows for that feedback row. Each Ref carries the note's own time (tc|fb:<row>:<When>), so a To do row
  // left from an older note on a reused row number doesn't count. One note can have several rows: the engine's, and the claim a
  // woken TC run appends before it rewrites (tc.md, "Once only", Dec 3, 2026). They read as one: Done wins, then Doing, then
  // a stop, then waiting in line. A claim that backed off ("Backed off: ...") says nothing about the note.
  function job(todo, row, at) { var hits = [];
    (todo || []).forEach(function (r) { var m = /^tc\|fb:(\d+):(.*)$/.exec(String((r || [])[4] || '')); if (!m || +m[1] !== row) return; var t = when(m[2]), tw = when(String(m[2]).replace(/ GMT[+-]\d{4}.*$/, ''));
      if (at && t && Math.abs(t - at) > 2 * MIN && !(tw && Math.abs(tw - at) <= 2 * MIN)) return;   // the same moment, or the same clock time if the Sheet and the engine disagree on the zone
      if (!/^backed off/i.test(String(r[5] || '').trim())) hits.push(r); });
    var rank = function (r) { var s = String(r[5] || '').trim(); return /^done/i.test(s) ? 5 : /^doing/i.test(s) ? 4 : /^(waiting|blocked|failed)/i.test(s) ? 3 : s && !/^before the switch/i.test(s) ? 2 : !s ? 1 : 0; };
    var hit = null; hits.forEach(function (r) { var k = rank(r), h = hit ? rank(hit) : -1; if (k > h || (k === h && (k === 4 || k === 3))) hit = r; });   // the first Done, the newest Doing or stop, the first in line
    return hit ? { at: when(hit[0]), status: String(hit[5] || '').trim(), doneAt: when(hit[6]), note: String(hit[7] || '').trim() } : null; }
  function wakeKind(w) { return /^woke/i.test(w) ? 'sent' : /^no wake/i.test(w) ? 'office' : /^wake failed/i.test(w) ? 'failed' : ''; }
  // what goes in the Wake cell: the honest result of the nudge
  function wakeCell(res, now) { res = res || {};
    return res.ok ? 'Woke your TC ' + stamp(now) : res.why === 'office' ? 'No wake from the Office outside Claude ' + stamp(now) + '; the 15-minute check picks it up'
      : 'Wake failed ' + stamp(now) + ': ' + String(res.why || 'no answer').slice(0, 140); }

  // The card's state. local = what this screen knows that the Sheet can't: { since, failed } after an append that didn't save,
  // { since, unconfirmed } when it didn't read back, { since, row, wake } until the Wake cell is on the Sheet.
  function state(fb, todo, k, now, local, sends) {
    local = local || {};
    if (local.saving) return { key: 'saving', tone: 'wait', at: local.since, title: 'Saving…', text: 'Writing your note to the Sheet.' };
    if (local.failed) return { key: 'notsaved', tone: 'bad', at: local.since, title: 'Not saved. Try again.', text: 'Your note didn’t reach the Sheet (' + local.failed + '), so your TC doesn’t have it.' };
    var f = latest(fb, k);
    if (local.unconfirmed && !(f && f.at && f.at >= (local.since || 0) - 2 * MIN))
      return { key: 'unconfirmed', tone: 'wait', at: local.since, title: 'Sent, not confirmed', text: 'The Sheet answered but your note didn’t read back. Tap Check again; if it still isn’t there, tap Change it again.' };
    if (!f) return null;
    var at = f.at || local.since || now, j = job(todo, f.row, f.at), base = { row: f.row, at: at, note: f.note };
    var out = function (key, tone, title, text, more) { var o = { key: key, tone: tone, title: title, text: text }; for (var x in base) o[x] = base[x]; for (var y in (more || {})) o[y] = more[y]; return o; };
    var w = wakeKind(f.wake || (local.row === f.row ? local.wake || '' : ''));
    var sent = sentFor(fb, f.row, f.at, (j && j.doneAt) || now, sends);   // his Sent call ends it, whatever the To do row says (a run can stop before marking Done)
    if (sent) { var jd = j && /^done/i.test(j.status) ? j.note : ''; return out('sent', 'ok', 'Sent ' + clock(sent, now), 'You sent the revised version' + (jd ? ': ' + jd.replace(/^revised per chris:\s*/i, '') : '.'), { queuedAt: j && j.at, doneAt: sent, changed: jd }); }
    if (!j) {
      if (now - at > LOST_MIN * MIN) return out('failed', 'bad', 'Not picked up', 'Saved at ' + clock(at, now) + ', but the 15-minute check never put it in line. The engine’s check may be off; it needs a look.');
      var by = at + CHECK_MIN * MIN;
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
    return out('queued', 'wait', 'In line since ' + clock(j.at || at, now), w === 'sent'   // a woken TC may have done it already; the hourly run then marks the line
      ? 'Your TC was also woken for it at ' + clock(at, now) + ', so the new version may already be on this deal. The hourly run marks this line done.'
      : 'Not started yet. The hourly run picks it up next, usually within the hour.', more);
  }
  // A Change it revision that repeats an earlier one (the same "(replaces: Change it fb:N, W)" line at the end of E, the same minute) is
  // hidden on both screens: Chris sees ONE revision to send whatever the runs did (tc.md "Once only"). rows: TC shadow in Sheet order.
  function revId(x) { var m = /\(replaces: Change it fb:(\d+), (.*)\)\s*$/.exec(String((x && x[4]) || '')); if (!m) return null; var t = when(m[2]); return m[1] + '|' + (t == null ? m[2] : Math.floor(t / 60000)); }
  // the note's line on a revision row's E ("" when it isn't a Change it revision): the screens copy it into their "Sent" call
  function markOf(e) { var m = /\(replaces: Change it fb:\d+, .*\)\s*$/.exec(String(e || '')); return m ? m[0].trim() : ''; }
  // The engine's send claims (the Sends tab, Code.gs sendCheckin_: When, Key, Identity, Actor, Status, To, CC, Subject, Body, Thread, How):
  // the one home for "did this check-in go". Identity = the row's key plus its replaces line, so two corrections answering one email differ.
  function sendId(k, e) { var m = markOf(e); return (String(k || '') + (m ? ' | ' + m : '')).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 500); }   // as the engine stores it (clean_)
  // the latest claim for a row: sent; unsure (Sending or Unknown: it may have gone, Chris decides); open (it didn't go); null (never tried).
  // base: the Sheet row of sends[0] (1 when the header is included), so a decision names the claim the engine wrote.
  function sendState(sends, k, e, base) { var id = sendId(k, e), last = null;
    (sends || []).forEach(function (r, i) { if (String((r || [])[2] || '').trim() === id) last = { claim: i + (base || 1), at: when(r[0]), status: String(r[4] || '') }; });
    if (last) last.key = /^sent/i.test(last.status) ? 'sent' : /^(not sent|preparing)/i.test(last.status) ? 'open' : 'unsure'; return last; }   // Preparing: it never reached Gmail's send
  // The row as Chris saw it (its check-in text with the Change it line, its draft, who it goes to): the engine sends only while the Sheet
  // still holds exactly this, so an approval never goes out for a row that changed or was replaced. Same as Code.gs sendVer_.
  function rowVer(r) { r = r || []; var s = [r[4], r[5], r[6]].map(function (v) { return String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim(); }).join('\u0001'), a = 0x811c9dc5, b = 0x9e3779b9;
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ c, 0x5bd1e995) >>> 0; b = (b ^ (b >>> 15)) >>> 0; }
    return 'v' + ('0000000' + a.toString(16)).slice(-8) + ('0000000' + b.toString(16)).slice(-8) + '.' + s.length; }
  function sentFor(fb, n, at, fallback, sends) {
    for (var s = 0; s < (sends || []).length; s++) { var c = sends[s] || [], cm = /\(replaces: Change it fb:(\d+), (.*)\)\s*$/.exec(String(c[2] || '')), ct = cm ? when(cm[2]) : null;
      if (cm && /^sent/i.test(String(c[4] || '')) && +cm[1] === n && ct != null && at != null && Math.floor(ct / MIN) === Math.floor(at / MIN)) return when(c[0]) || fallback; }
    for (var i = 0; i < (fb || []).length; i++) { var r = fb[i]; if (!/^sent$/i.test(String(r[3] || '').trim())) continue;
      var m = /\(replaces: Change it fb:(\d+), (.*)\)\s*$/.exec(String(r[4] || '')), t = m ? when(m[2]) : null;
      if (m && +m[1] === n && t != null && at != null && Math.floor(t / MIN) === Math.floor(at / MIN)) return when(r[0]) || fallback; } return null; }
  function repeat(rows, r) { var k = revId(r); if (!k) return false;
    for (var i = 0; i < rows.length; i++) { if (rows[i] === r) return false; if (revId(rows[i]) === k) return true; } return false; }
  // a card keeps its status for 3 days; a finished one for a day after it's ready
  function visible(st, now) { if (!st) return false; if (st.key === 'saving' || st.key === 'notsaved' || st.key === 'unconfirmed') return true;
    if ((st.key === 'ready' || st.key === 'sent') && st.doneAt) return now - st.doneAt < READY_SHOW_MS; return now - (st.at || now) < SHOW_MS; }

  // The whole tap, the same on the Office and the Desk. row = [When, Address, Shadow row, 'Change it', Note].
  // io: append(row), fire() → { ok, why }, read() → TC feedback data rows (fresh), write(sheetRow, text) for the Wake cell.
  // Resolves to the local facts for state(), plus fb (the rows read back, with the Wake cell filled in when it saved).
  function within(p, ms, why) { return Promise.race([p, new Promise(function (ok, no) { setTimeout(function () { no(new Error(why)); }, ms); })]); }
  var letters = function (v) { return norm(v).replace(/^[=+\-@]/, '').replace(/[^a-z]/gi, '').toLowerCase(); };
  function save(io, row, now) {
    var local = { since: now }, k = row[2];
    return Promise.resolve().then(function () { return io.append(row); }).then(function () {
      var woke = within(Promise.resolve().then(io.fire), 10000, 'no answer in 10 seconds').then(function (r) { return r || { ok: false, why: 'no answer' }; }, function (e) { return { ok: false, why: (e && e.message) || 'no answer' }; });
      return within(Promise.resolve().then(io.read), 20000, 'slow').then(null, function () { return null; }).then(function (fb) {
        // this item's newest Change it, from just now, with the same words (the Sheet may reformat numbers, so letters only)
        var f = fb ? latest(fb, k) : null, mine = f && !(f.at && f.at < now - 5 * MIN) && (!letters(row[4]) || letters(f.note) === letters(row[4]));
        return woke.then(function (w) { local.wake = wakeCell(w, now); local.fb = fb;
          if (!mine) { local.unconfirmed = true; return local; }
          local.row = f.row;
          return Promise.resolve().then(function () { return io.write(f.row, local.wake); })
            .then(function () { var r = fb[f.row - 2]; while (r.length < 6) r.push(''); r[5] = local.wake; }, function () { })
            .then(function () { return local; }); });
      });
    }, function (e) { local.failed = (e && e.message) || 'the Sheet didn’t answer'; return local; });
  }
  return { ZONE: ZONE, when: when, clock: clock, stamp: stamp, working: working, workMinutes: workMinutes, latest: latest, job: job, wakeCell: wakeCell, state: state, visible: visible, save: save, repeat: repeat, markOf: markOf, sendId: sendId, sendState: sendState, rowVer: rowVer };
})();
if (typeof module !== 'undefined') module.exports = ChangeIt;
