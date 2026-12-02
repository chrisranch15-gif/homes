/* ============================================================
   THE QUIET CHECK: ordinary software decides whether any AI work is needed. No AI runs to find out.
   (Prototype, Dec 2, 2026. Meant to run inside the engine's existing 15-minute pass; see source/design/assistant.md.)

   check(input) -> { started, notified, incidents, state }
     input: { todos, heartbeat, state, now, start(job, refs), notify(incident), quiet?(now) }
     - An empty check (nothing waiting, nothing stalled, the engine alive) starts no AI session, sends no notification,
       and changes nothing except the time of the last check.
     - Each waiting To do row is handed to an AI session exactly once (the ledger remembers its Ref). A row seen again on the
       next pass, by a second checker, or after a retry is not started again.
     - A job that doesn't finish (a row still waiting or "Doing" 2 hours after it was started) opens ONE incident and ONE
       notification. Later passes only note "still happening". It notifies again once if it doubles in age, and closes quietly
       when the row is done.
     - The engine itself going quiet (heartbeat older than 45 minutes) is an incident the same way.
     - Between 8 PM and 8 AM an incident is recorded but its notification waits for 8 AM, unless it is marked urgent.
   ============================================================ */
'use strict';

const MIN = 6e4, HOUR = 36e5;
const STALL = 2 * HOUR, ENGINE_STALE = 45 * MIN;
const pacificHour = now => Number(new Date(now).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hour12: false })) % 24;
const defaultQuiet = now => { const h = pacificHour(now); return h >= 20 || h < 8; };
const parse = v => { if (v instanceof Date) return v.getTime(); if (typeof v === 'number') return isFinite(v) ? v : null; const n = Date.parse(String(v || '').replace(' ', 'T')); return isNaN(n) ? null : n; };

function check(input) {
  const now = input.now, quiet = input.quiet || defaultQuiet;
  const state = JSON.parse(JSON.stringify(input.state || {}));
  state.started = state.started || {}; state.incidents = state.incidents || {}; state.held = state.held || [];
  const started = [], notified = [];

  // 1. what is waiting, and was it already handed to a session?
  const rows = (input.todos || []).filter(r => r.Ref);
  const waiting = rows.filter(r => !String(r.Status || '').trim() && !(r.Job === 'seller-question' && quiet(now)));
  const fresh = {};
  waiting.forEach(r => { if (!state.started[r.Ref]) (fresh[r.Job] = fresh[r.Job] || []).push(r.Ref); });
  Object.keys(fresh).sort().forEach(job => {                     // one session per job, holding every new ref for it
    input.start(job, fresh[job]);
    fresh[job].forEach(ref => { state.started[ref] = now; });
    started.push({ job, refs: fresh[job] });
  });

  // 2. stalled work: handed over (or marked Doing) more than 2 hours ago and still not done
  const problems = {};
  rows.forEach(r => {
    const s = String(r.Status || '').trim(), since = /^doing$/i.test(s) ? (state.started[r.Ref] || parse(r.When)) : !s ? state.started[r.Ref] : null;
    if (since && now - since > STALL) problems['stalled:' + r.Ref] = { what: 'The ' + r.Job + ' job for "' + (r.Why || r.Ref) + '" hasn’t finished', since, urgent: !!r.Urgent };
  });
  // 3. the engine itself
  const beat = input.heartbeat && parse(input.heartbeat.at);
  if (!beat || now - beat > ENGINE_STALE) problems['engine'] = { what: 'The engine hasn’t finished a pass', since: beat || now, urgent: true };

  // 4. incidents: open once, notify once, escalate once, close quietly
  Object.keys(problems).forEach(k => {
    const p = problems[k], inc = state.incidents[k];
    if (!inc) {
      const n = { key: k, what: p.what, since: p.since, opened: now, notified: 0, escalated: 0 };
      state.incidents[k] = n;
      if (quiet(now) && !p.urgent) state.held.push(k); else { input.notify(Object.assign({ level: 'new' }, n)); n.notified = now; notified.push(k); }
    } else {
      inc.seen = now;
      if (!inc.notified && !quiet(now) && state.held.indexOf(k) >= 0) { input.notify(Object.assign({ level: 'morning' }, inc)); inc.notified = now; notified.push(k); state.held = state.held.filter(x => x !== k); }
      else if (inc.notified && !inc.escalated && now - p.since >= 2 * Math.max(inc.opened - p.since, 15 * MIN)) /* twice as old as when first reported */ { input.notify(Object.assign({ level: 'worse' }, inc)); inc.escalated = now; notified.push(k); }
    }
  });
  Object.keys(state.incidents).forEach(k => { if (!problems[k]) { delete state.incidents[k]; state.held = state.held.filter(x => x !== k); } });   // cleared: closed without a notification
  Object.keys(state.started).forEach(ref => { if (!rows.some(r => r.Ref === ref && !/^(done|skipped)/i.test(String(r.Status || '')))) delete state.started[ref]; });   // done rows leave the ledger

  state.lastCheck = now;
  return { started, notified, incidents: Object.keys(state.incidents), state };
}

module.exports = { check, STALL, ENGINE_STALE };
