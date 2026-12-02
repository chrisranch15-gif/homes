/* ============================================================
   THE QUIET CHECK: ordinary software decides whether any AI work is needed. No AI runs to find out.
   (Prototype, Dec 2, 2026. Meant to run inside the engine's existing 15-minute pass, under its script lock, so two checks never
   run at once; see source/design/assistant.md.)

   check(input) -> { started, notified, incidents, state, failed }
     input: { todos, heartbeat, state, now, start(job, refs, agent), notify(message) }
     todos: the To do rows ({ When, Job, Why, Ref, Status, Agent }); null or not a list means the read failed.
     - Empty (nothing waiting, nothing stalled, the engine alive): no AI session, no notification, only the time of the check changes.
     - Each waiting row is handed to an AI session exactly once. The ledger is keyed by agent + Ref, so two agents never share a
       session or block each other. A start that fails is not recorded, so it is tried again next pass; starts that worked are kept.
     - A failed or empty read changes nothing in the ledger (nothing restarts); three failed reads in a row are an incident.
     - Stalled work (2 hours after it was handed over, or "Doing" for 2 hours) and an engine that stopped (no pass for 45 minutes)
       are incidents. Each opens once; everything new in one pass goes out as ONE notification. It is mentioned again once, when
       it is twice as old as when first reported and at least an hour later. A problem that clears and comes back within 2 hours
       (a flapping engine) is not announced again.
     - Between 8 PM and 8 AM Pacific nothing is sent except the engine being down; the rest goes out once at 8 AM.
   ============================================================ */
'use strict';
const T = require('./time');

const MIN = 6e4, HOUR = 36e5;
const STALL = 2 * HOUR, ENGINE_STALE = 45 * MIN, COOLDOWN = 2 * HOUR, KEEP = 24 * HOUR;
const isQuiet = now => { const h = T.hour(now); return h >= 20 || h < 8; };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

function check(input) {
  const now = input.now, quiet = input.quiet || isQuiet;
  const state = JSON.parse(JSON.stringify(input.state || {}));
  ['started', 'incidents', 'closed', 'closedTold', 'startFails'].forEach(k => { state[k] = state[k] || {}; });
  const started = [], failed = [], news = [];
  const okRead = Array.isArray(input.todos);
  state.badReads = okRead ? 0 : (state.badReads || 0) + 1;
  const rows = okRead ? input.todos.filter(r => r && r.Ref) : [];
  const lk = r => (r.Agent || '') + '|' + r.Ref;

  // 1. hand each new waiting row to one session (one per agent and job)
  const fresh = {};
  rows.filter(r => !String(r.Status || '').trim() && !(r.Job === 'seller-question' && quiet(now))).forEach(r => {
    if (!state.started[lk(r)]) { const g = (r.Agent || '') + '\u0000' + r.Job; (fresh[g] = fresh[g] || { agent: r.Agent || '', job: r.Job, refs: [] }).refs.push(r.Ref); } });
  Object.keys(fresh).sort().forEach(g => {
    const f = fresh[g];
    const fk = f.agent + '|' + f.job;
    try { input.start(f.job, f.refs, f.agent); } catch (e) { failed.push({ job: f.job, agent: f.agent, error: String(e && e.message || e) }); state.startFails[fk] = state.startFails[fk] || now; return; }
    delete state.startFails[fk];
    f.refs.forEach(ref => { state.started[f.agent + '|' + ref] = now; });
    started.push(f);
  });

  // 2. what is wrong right now
  const problems = {};
  rows.forEach(r => {
    const s = String(r.Status || '').trim(), handed = state.started[lk(r)];
    const since = /^doing$/i.test(s) ? (handed || T.parse(r.When)) : !s ? handed : null;
    if (since && now - since > STALL) problems['stalled:' + lk(r)] = { what: 'the ' + r.Job + ' job for "' + (r.Why || r.Ref) + '" hasn’t finished', since };
  });
  Object.keys(state.startFails).forEach(fk => { if (!Object.keys(fresh).some(g => g.replace('\u0000', '|') === fk)) delete state.startFails[fk];   // nothing left to start
    else if (now - state.startFails[fk] > STALL) problems['start:' + fk] = { what: 'the ' + fk.split('|').pop() + ' job couldn’t be started since ' + T.stamp(state.startFails[fk]), since: state.startFails[fk] }; });
  const beat = input.heartbeat ? T.parse(input.heartbeat.at) : null;
  if (beat) delete state.noBeatSince; else state.noBeatSince = state.noBeatSince || now;
  if (!beat || now - beat > ENGINE_STALE) problems.engine = { what: 'the engine hasn’t finished a pass' + (beat ? ' since ' + T.stamp(beat) : ''), since: beat || state.noBeatSince, urgent: true };
  if (state.badReads >= 3) problems.reads = { what: 'the To do list couldn’t be read ' + state.badReads + ' times in a row', since: now };

  // 3. incidents: open once, say it once, again once if it doubles, quiet at night, quiet on a flap
  Object.keys(problems).forEach(k => {
    const p = problems[k]; let inc = state.incidents[k];
    if (!inc) {
      const flap = state.closed[k] && now - state.closed[k] < COOLDOWN && state.closedTold[k];
      inc = state.incidents[k] = { key: k, what: p.what, since: p.since, opened: now, told: flap ? state.closedTold[k] : 0, toldAge: flap ? now - p.since : 0, again: 0, urgent: !!p.urgent };
      if (flap) return;                                          // back soon after clearing: already known, not announced again
    }
    inc.what = p.what;
    const canTell = !quiet(now) || inc.urgent, age = now - p.since;
    if (!inc.told) { if (canTell) { news.push({ level: 'new', what: inc.what, key: k }); inc.told = now; inc.toldAge = age; } }
    else if (!inc.again && canTell && age >= 2 * Math.max(inc.toldAge, 15 * MIN) && now - inc.told >= HOUR) { news.push({ level: 'worse', what: inc.what, key: k }); inc.again = now; }
  });
  Object.keys(state.incidents).forEach(k => { if (!problems[k]) { state.closed[k] = now; state.closedTold[k] = state.incidents[k].told; delete state.incidents[k]; } });   // cleared: closed without a notification
  Object.keys(state.closed).forEach(k => { if (now - state.closed[k] > COOLDOWN) { delete state.closed[k]; delete state.closedTold[k]; } });
  if (news.length) try { input.notify({ count: news.length, items: news, text: news.length === 1 ? cap(news[0].what) + '.' : news.length + ' things need a look: ' + news.map(n => n.what).join('; ') + '.' }); }
  catch (e) {   // not delivered: those notices are tried again next pass; the jobs started above stay recorded, so nothing starts twice
    news.forEach(n => { const inc = state.incidents[n.key]; if (!inc) return; if (n.level === 'new') { inc.told = 0; inc.toldAge = 0; } else inc.again = 0; });
    news.length = 0; state.notifyFailed = now; }

  // 4. the ledger forgets a row when it is done, or when it has been gone from the list for a day (a failed read forgets nothing)
  if (okRead) Object.keys(state.started).forEach(k => {
    const r = rows.find(x => lk(x) === k);
    if (r ? /^(done|skipped)/i.test(String(r.Status || '')) : now - state.started[k] > KEEP) delete state.started[k]; });

  state.lastCheck = now;
  return { started, failed, notified: news.map(n => n.key), incidents: Object.keys(state.incidents), state };
}

module.exports = { check, STALL, ENGINE_STALE };
