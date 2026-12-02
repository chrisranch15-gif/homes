// The assistant foundation, end to end, on practice data (no network, no live Sheet, made-up homes).
// node source/assistant/test_assistant.js
'use strict';
const crypto = require('crypto');
const { createAccess } = require('./access'), { holdups, apply, deskLink } = require('./holdups'), { check } = require('./scheduler'), { createGateway } = require('./gateway');

let pass = 0, fail = 0; const t = (ok, what) => { if (ok) pass++; else { fail++; console.log('FAIL: ' + what); } };
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const KEYS = { chris: 'k-chris-office-0000000001', pat: 'k-pat-office-00000000002', tc: 'k-chris-tc-4242-000000003', assist: 'k-chris-assistant-000004' };
const NOW = Date.parse('2026-12-03T18:00:00Z');   // 10 AM Pacific
const H = 36e5;
const iso = ms => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');

function world() {
  const records = [], rows = {};
  const add = (kind, tab, agent, deal, fields) => { rows[tab] = (rows[tab] || 1) + 1; const r = { id: tab + '#' + rows[tab], kind, tab, row: rows[tab], agent, deal, fields }; records.push(r); return r; };
  const TAB = { todo: 'To do', draft: 'TC shadow' };
  const store = { records, append: (kind, agent, deal, fields) => add(kind, TAB[kind] || kind, agent, deal, fields).row };
  // Chris: a listing getting ready, shoot done three days ago, photos not delivered; an approval and a seller question waiting
  add('listing', 'Listings', 'agent-chris', 'L-4242-practice', { Address: '4242 Practice Ln', Status: 'Preparing', Page: '', Desk: '', Photo: '', Listed: '' });
  add('shoot', 'Photo shoots', 'agent-chris', 'L-4242-practice', { Address: '4242 Practice Ln', Status: 'Scheduled', Appointment: iso(NOW - 3 * 24 * H), Ready: '', 'Download page': '' });
  add('approval', 'Marketing changes', 'agent-chris', 'L-4242-practice', { When: iso(NOW - 5 * H), Piece: 'Flyer', 'Change asked': 'Use the dusk photo', Status: 'Ready' });
  add('question', 'Seller questions', 'agent-chris', 'L-4242-practice', { 'When asked': iso(NOW - 26 * H), Question: 'When do the photos go up?', Status: 'For Chris', Answer: '' });
  add('guidance', 'Guidance', 'agent-chris', '', { Topic: 'Photos', Text: 'Photos go up on the page the day after the photographer delivers them.', Status: 'Approved' });
  add('guidance', 'Guidance', 'agent-chris', '', { Topic: 'Draft rule', Text: 'An unapproved draft about photos timing.', Status: 'Draft' });
  // Chris: a second listing, live, with its own Desk
  add('listing', 'Listings', 'agent-chris', 'L-9-other', { Address: '9 Other Way', Status: 'Active', Page: 'https://example.invalid/9', Desk: 'https://example.invalid/desk-9#desk', Photo: 'x' });
  // Pat: a second, independent agent
  add('listing', 'Listings', 'agent-pat', 'L-77-sample', { Address: '77 Sample Ct', Status: 'Preparing', Page: '', Desk: '', Photo: '' });
  add('guidance', 'Guidance', 'agent-pat', '', { Topic: 'Photos', Text: 'Pat: photos go up within the hour.', Status: 'Approved' });
  const access = createAccess({ hash: sha, keys: [
    { keyHash: sha(KEYS.chris), agent: 'agent-chris', workflow: 'agent' },
    { keyHash: sha(KEYS.assist), agent: 'agent-chris', workflow: 'assistant' },
    { keyHash: sha(KEYS.tc), agent: 'agent-chris', workflow: 'tc', deals: ['L-4242-practice'] },
    { keyHash: sha(KEYS.pat), agent: 'agent-pat', workflow: 'agent' }] });
  const calls = { anthropic: [], openai: [] }, logRows = [];
  const providers = {
    anthropic: { call: async (key, req) => { calls.anthropic.push({ key, req });
      if (req.model === 'claude-haiku-5-5' && /hard/i.test(req.q)) return { needsMore: true, usage: { input: 300, output: 20 } };
      return { text: 'Per your guidance, photos go up the day after delivery; they haven’t been delivered yet.', cited: [0], usage: { input: 400 + req.context.join('').length / 4, output: 60 } }; } },
    openai: { call: async (key, req) => { calls.openai.push({ key, req }); return { image: 'data:image/png;base64,AAAA' }; } } };
  const secrets = { ANTHROPIC_API_KEY: 'sk-ant-PRACTICE-not-real', OPENAI_API_KEY: 'sk-oa-PRACTICE-not-real' };
  const log = { append: r => logRows.push(r), rows: () => logRows };
  const gw = o => createGateway(Object.assign({ access, store, providers, secret: n => secrets[n], log, now: () => NOW, rules: 'Speak as the agent. Facts only from the context.' }, o || {}));
  return { store, access, calls, logRows, secrets, gw, add, P: k => access.principal(KEYS[k]) };
}

// ===== 1. Office -> Desk: what's holding up a listing, from the source =====
{ const w = world(), P = w.P('chris'), hs = holdups(w.store, P, w.access, 'L-4242-practice', NOW), codes = hs.map(h => h.code);
  t(codes.indexOf('photos-late') >= 0 && codes.indexOf('approval') >= 0 && codes.indexOf('seller-question') >= 0, 'finds what is holding up the listing (' + codes.join(', ') + ')');
  t(hs[0].code === 'photos-late', 'oldest hold-up first: the late photos');
  const late = hs.find(h => h.code === 'photos-late'), s = late.sources[0];
  t(s.tab === 'Photo shoots' && late.what.indexOf(String(s.cells.Appointment).slice(0, 10)) >= 0 && late.what.indexOf(s.cells.Status) >= 0, 'the explanation quotes the exact cells it came from (' + late.what + ' <- ' + s.tab + ' row ' + s.row + ')');
  t(hs.every(h => h.sources.length && h.sources.every(x => x.tab && x.row)), 'every hold-up names its tab and row');
  const listing = w.store.records.find(r => r.deal === 'L-4242-practice' && r.kind === 'listing');
  t(deskLink(listing, 'https://office.example.invalid/desk/#desk') === 'https://office.example.invalid/desk/#desk/L-4242-practice', 'a listing with no Desk of its own opens the shared Desk on exactly that listing');
  t(deskLink(w.store.records.find(r => r.deal === 'L-9-other' && r.kind === 'listing'), 'https://office.example.invalid/desk/#desk') === 'https://example.invalid/desk-9#desk', 'a listing with its own Desk opens that Desk');
  // draft the next step: waits for Chris, never sent; a second tap adds nothing
  const r1 = apply(w.store, P, w.access, 'L-4242-practice', late, NOW), r2 = apply(w.store, P, w.access, 'L-4242-practice', late, NOW + 6e4);
  const drafts = w.store.records.filter(r => r.kind === 'draft');
  t(r1.drafted && r1.sent === false && drafts.length === 1 && drafts[0].fields.Status === 'Waiting for Chris' && /Photo shoots row/.test(drafts[0].fields.From), 'the next step is drafted once, waits for Chris, and records where it came from');
  t(r2.already && drafts.length === 1, 'tapping it again adds no second draft');
  t(!/\b(AI|system|automat|Claude|bot)\b/i.test(drafts[0].fields.Text), 'the draft speaks as the agent (no AI or system words)');
  // a seller question needs facts: the plain draft refuses to guess
  const q = apply(w.store, P, w.access, 'L-4242-practice', hs.find(h => h.code === 'seller-question'), NOW);
  t(!q.ok && /answer/.test(q.needs), 'a seller answer is never drafted without facts (' + q.needs + ')'); }

// photos delivered but not in: queued once, and the quiet check starts exactly one session for it
{ const w = world(), P = w.P('chris'); const shoot = w.store.records.find(r => r.kind === 'shoot'); shoot.fields.Ready = iso(NOW - 5 * H); shoot.fields.Status = 'Ready';
  const h = holdups(w.store, P, w.access, 'L-4242-practice', NOW).find(x => x.code === 'photos-not-in');
  t(h && h.next.kind === 'queue' && h.next.ref === 'launch|photos:L-4242-practice', 'delivered photos that aren’t in the listing become a launch job');
  const a = apply(w.store, P, w.access, 'L-4242-practice', h, NOW), b = apply(w.store, P, w.access, 'L-4242-practice', h, NOW + 6e4);
  const todos = () => w.store.records.filter(r => r.kind === 'todo').map(r => r.fields);
  t(a.queued && b.already && todos().length === 1, 'queued once, however many times it is tapped');
  const starts = []; let st = {};
  for (let i = 0; i < 4; i++) st = check({ todos: todos(), heartbeat: { at: NOW + i * 9e5 }, state: st, now: NOW + i * 9e5, start: (job, refs) => starts.push({ job, refs }), notify: () => {} }).state;
  t(starts.length === 1 && starts[0].job === 'launch', 'the quiet check hands it to one AI session, once, over four passes'); }

// ===== 2. The quiet check =====
// empty: a whole day of checks starts nothing and says nothing
{ let st = {}; const starts = [], notes = []; const todos = [{ When: iso(NOW - 30 * H), Job: 'tc', Why: 'Done long ago', Ref: 'tc|x', Status: 'Done' }];
  const before = JSON.stringify(st);
  for (let i = 0; i < 14; i++) { const r = check({ todos, heartbeat: { at: NOW + i * H - 6e5 }, state: st, now: NOW + i * H, start: (j, r) => starts.push(j), notify: n => notes.push(n) }); st = r.state; }
  t(starts.length === 0 && notes.length === 0, 'an empty hourly check, 14 times in a day: 0 AI sessions, 0 notifications');
  const { lastCheck, ...rest } = st; t(JSON.stringify(rest) === JSON.stringify({ started: {}, incidents: {}, held: [] }) && before === '{}', 'and it remembers nothing but the time of the last check'); }
// an actionable event is handled once
{ let st = {}; const starts = [], notes = []; const todos = [{ When: iso(NOW), Job: 'inbox', Why: 'New email on 4242', Ref: 'inbox|msg-1', Status: '' }];
  for (let i = 0; i < 5; i++) st = check({ todos, heartbeat: { at: NOW + i * 9e5 }, state: st, now: NOW + i * 9e5, start: (j, r) => starts.push({ j, r }), notify: n => notes.push(n) }).state;
  const st2 = check({ todos, heartbeat: { at: NOW }, state: st, now: NOW + 9e5, start: (j, r) => starts.push({ j, r }), notify: n => notes.push(n) });   // a retry of the same pass
  t(starts.length === 1 && starts[0].r[0] === 'inbox|msg-1' && notes.length === 0, 'an actionable event starts one session, once, with no notification (passes: 6, sessions: ' + starts.length + ')');
  todos[0].Status = 'Done';
  const after = check({ todos, heartbeat: { at: NOW + 2 * H }, state: st2.state, now: NOW + 2 * H, start: (j, r) => starts.push({ j, r }), notify: n => notes.push(n) });
  t(starts.length === 1 && notes.length === 0 && !Object.keys(after.state.started).length, 'when it is done it leaves the ledger quietly');
  const two = check({ todos: [{ When: iso(NOW), Job: 'tc', Ref: 'tc|a', Status: '' }, { When: iso(NOW), Job: 'tc', Ref: 'tc|b', Status: '' }, { When: iso(NOW), Job: 'social', Ref: 'social|c', Status: '' }], heartbeat: { at: NOW }, state: {}, now: NOW, start: () => {}, notify: () => {} });
  t(two.started.length === 2 && two.started.find(s => s.job === 'tc').refs.length === 2, 'two rows for the same job share one session'); }
// a stalled job raises one alert, escalates once, and closes quietly
{ let st = {}; const starts = [], notes = []; const todos = [{ When: iso(NOW), Job: 'paperwork', Why: 'Signed: Form 21', Ref: 'paperwork|signed:m2', Status: '' }];
  const pass = at => { const r = check({ todos, heartbeat: { at: at - 6e5 }, state: st, now: at, start: (j, r) => starts.push(j), notify: n => notes.push(n) }); st = r.state; return r; };
  pass(NOW); todos[0].Status = 'Doing';
  for (let m = 15; m <= 120; m += 15) pass(NOW + m * 6e4);
  t(notes.length === 0, 'no alert while the job is within its 2 hours');
  for (let m = 135; m <= 225; m += 15) pass(NOW + m * 6e4);
  t(notes.length === 1 && notes[0].level === 'new' && /paperwork/.test(notes[0].what), 'a stalled job raises one alert (' + notes.length + ')');
  for (let m = 240; m <= 300; m += 15) pass(NOW + m * 6e4);
  t(notes.length === 2 && notes[1].level === 'worse', 'it says so once more only when it is twice as old');
  for (let m = 315; m <= 600; m += 15) pass(NOW + m * 6e4);
  t(notes.length === 2, 'and never again while it stays stalled');
  todos[0].Status = 'Done'; const end = pass(NOW + 615 * 6e4);
  t(notes.length === 2 && end.incidents.length === 0 && starts.length === 1, 'it closes quietly when the job finishes'); }
// the engine going quiet is caught; overnight a non-urgent alert waits for 8 AM
{ const notes = []; let st = {}; const night = Date.parse('2026-12-03T10:00:00Z');   // 2 AM Pacific
  const r = check({ todos: [], heartbeat: { at: night - 50 * 6e4 }, state: st, now: night, start: () => {}, notify: n => notes.push(n) });
  t(notes.length === 1 && r.incidents[0] === 'engine', 'an engine that missed its passes is reported at once, even at night');
  const todos = [{ When: iso(night - 3 * H), Job: 'tc', Why: 'Reply needed', Ref: 'tc|r', Status: 'Doing' }], n2 = [];
  st = check({ todos, heartbeat: { at: night }, state: {}, now: night, start: () => {}, notify: n => n2.push(n) }).state;
  t(n2.length === 0, 'a stalled job at 2 AM makes no notification');
  for (let h = 1; h <= 6; h++) st = check({ todos, heartbeat: { at: night + h * H }, state: st, now: night + h * H, start: () => {}, notify: n => n2.push(n) }).state;
  t(n2.length === 1 && n2[0].level === 'morning', 'it is told once at 8 AM (' + n2.map(n => n.level).join(',') + ')'); }

// ===== 3. One door to AI: access, records first, smallest model, usage by agent/workflow/provider =====
(async () => {
  { const w = world(), g = w.gw();
    const none = await g.ask('', { q: 'anything' }), bad = await g.ask('k-guess-0000000000000000', { q: 'anything' });
    t(!none.ok && !bad.ok && w.calls.anthropic.length === 0 && w.logRows.length === 0, 'no key or a wrong key: no answer, no provider call, nothing logged in anyone’s name');
    const rec = await g.ask(KEYS.chris, { q: 'what is holding up 4242?', deal: 'L-4242-practice',
      answerFromRecords: p => { const hs = holdups(w.store, p, w.access, 'L-4242-practice', NOW); return { text: hs.map(h => h.what).join(' '), sources: hs.flatMap(h => h.sources) }; } });
    t(rec.route === 'records' && w.calls.anthropic.length === 0 && rec.sources.length >= 3, 'answered from the records: sources shown, no model run');
    const a = await g.ask(KEYS.assist, { q: 'When do the photos go up for 4242?', deal: 'L-4242-practice', agent: 'agent-pat' });
    const sent = w.calls.anthropic[0].req;
    t(a.route === 'small' && sent.model === 'claude-haiku-5-5', 'a routine question uses the smaller model (' + sent.model + ')');
    t(sent.context.length <= 6 && sent.context.every(c => !/77 Sample|Pat:/.test(c)) && sent.context.every(c => !/9 Other Way/.test(c)) && sent.context.some(c => /day after/.test(c)) && sent.context.every(c => !/unapproved draft/.test(c)),
      'only relevant, approved, own-agent records reach the model (' + sent.context.length + ' items)');
    t(a.sources.length && a.sources[0].tab, 'the answer shows its sources');
    const last = w.logRows[w.logRows.length - 1];
    t(last.agent === 'agent-chris' && last.workflow === 'assistant' && last.provider === 'anthropic' && last.model === 'claude-haiku-5-5' && last.cents > 0, 'usage is logged by agent, workflow and provider (agent from the key, not the request)');
    const d = await g.ask(KEYS.assist, { q: 'Draft a reply to the sellers about photos', deal: 'L-4242-practice' });
    t(w.calls.anthropic[w.calls.anthropic.length - 1].req.model === 'claude-sonnet-5-5' && d.route === 'large', 'drafting uses the larger model');
    const n = w.calls.anthropic.length, e = await g.ask(KEYS.assist, { q: 'A hard photos question', deal: 'L-4242-practice' });
    t(w.calls.anthropic.length === n + 2 && e.route === 'large' && w.logRows.slice(-2).map(r => r.route).join() === 'small,escalated', 'the small model can hand off once to the larger one, and both calls are logged');
    const m = w.calls.anthropic.length, miss = await g.ask(KEYS.assist, { q: 'What is the HOA transfer fee?', deal: 'L-4242-practice', missingHint: ['the HOA resale certificate'] });
    t(miss.route === 'missing' && w.calls.anthropic.length === m && /don’t have/.test(miss.text) && miss.missing[0] === 'the HOA resale certificate', 'no evidence: says what is missing, no model call, no guess');
    const f = await g.ask(KEYS.assist, { q: 'What is the HOA transfer fee?', deal: 'L-4242-practice', fresh: async p => [{ id: 'doc1', kind: 'document', tab: 'Documents', row: 9, agent: p.agent, deal: 'L-4242-practice', fields: { Name: 'Resale certificate', Text: 'HOA transfer fee $350' } }] });
    t(f.route === 'small' && f.sources.some(s => s.tab === 'Documents'), 'when the task allows it, fresh information is pulled once and cited');
    const img = await g.ask(KEYS.chris, { q: 'Twilight version of the front photo', capability: 'image', deal: 'L-4242-practice' });
    t(img.route === 'image' && w.calls.openai.length === 1 && w.logRows[w.logRows.length - 1].provider === 'openai', 'image work goes to OpenAI and is logged as OpenAI');
    const all = JSON.stringify([w.logRows, rec, a, d, e, miss, f, img]);
    t(all.indexOf(w.secrets.ANTHROPIC_API_KEY) < 0 && all.indexOf(w.secrets.OPENAI_API_KEY) < 0 && all.indexOf(KEYS.assist) < 0, 'no provider key or caller key appears in any answer or log row');
    t(w.calls.anthropic.every(c => c.key === w.secrets.ANTHROPIC_API_KEY) && w.calls.openai.every(c => c.key === w.secrets.OPENAI_API_KEY), 'each key goes only to its own provider'); }
  { const w = world(), g = w.gw({ secret: n => n === 'ANTHROPIC_API_KEY' ? 'sk-ant-PRACTICE-not-real' : '' });
    const img = await g.ask(KEYS.chris, { q: 'Twilight photo', capability: 'image', deal: 'L-4242-practice' });
    t(!img.ok && /not connected/.test(img.reason) && w.calls.openai.length === 0, 'an unconfigured provider says "not connected" and is never called'); }
  // a second, independent agent
  { const w = world(), g = w.gw(), pat = w.P('pat');
    t(holdups(w.store, pat, w.access, 'L-4242-practice', NOW) === null, 'agent B gets no hold-ups for agent A’s listing (same answer as a missing one)');
    const x = await g.ask(KEYS.pat, { q: 'photos for 4242?', deal: 'L-4242-practice' });
    t(!x.ok && x.reason === 'No such deal.' && w.calls.anthropic.length === 0, 'agent B asking about agent A’s deal: refused before any model call');
    const y = await g.ask(KEYS.pat, { q: 'When do photos go up?', deal: 'L-77-sample' });
    t(y.ok && w.calls.anthropic[0].req.context.every(c => !/4242|day after/.test(c)) && w.logRows.slice(-1)[0].agent === 'agent-pat', 'agent B’s answer uses only B’s guidance, and B’s usage is B’s');
    const qd = w.store.records.filter(r => r.kind === 'todo').length, hc = holdups(w.store, w.P('chris'), w.access, 'L-4242-practice', NOW).find(h => h.code === 'photos-late');
    t(!apply(w.store, pat, w.access, 'L-4242-practice', hc, NOW).ok && w.store.records.filter(r => r.kind === 'todo' || r.kind === 'draft').length === qd, 'agent B cannot queue or draft on agent A’s listing'); }
  // the TC: its own approved rules, one deal only
  { const w = world(), g = w.gw(), tc = w.P('tc');
    t(tc.workflow === 'tc' && w.access.filter(tc, w.store.records).every(r => r.deal === 'L-4242-practice' || r.kind === 'guidance'), 'the TC sees only its deal (and approved guidance)');
    const o = await g.ask(KEYS.tc, { q: 'status of 9 Other Way?', deal: 'L-9-other' });
    t(!o.ok && o.reason === 'No such deal.' && w.calls.anthropic.length === 0, 'the TC cannot ask about another deal of the same agent');
    t(!w.access.allowed(tc, 'mark_done') && !w.access.allowed(tc, 'open_desk') && w.access.allowed(tc, 'draft_message', w.store.records.find(r => r.deal === 'L-4242-practice')), 'the TC may draft and queue on its deal, nothing else');
    await g.ask(KEYS.tc, { q: 'When do photos go up for 4242?', deal: 'L-4242-practice' });
    t(w.logRows.slice(-1)[0].workflow === 'tc', 'TC usage is logged as the TC workflow'); }
  // a daily ceiling per agent stops model calls; record answers go on
  { const w = world(), g = w.gw({ dailyCapCents: 0.001 });
    await g.ask(KEYS.assist, { q: 'When do the photos go up for 4242?', deal: 'L-4242-practice' }); const n = w.calls.anthropic.length;
    const c = await g.ask(KEYS.assist, { q: 'When do the photos go up for 4242?', deal: 'L-4242-practice' });
    const r = await g.ask(KEYS.chris, { q: 'hold-ups?', deal: 'L-4242-practice', answerFromRecords: () => ({ text: 'x', sources: [] }) });
    t(c.route === 'capped' && w.calls.anthropic.length === n && c.sources.length && r.route === 'records', 'past the ceiling: no model calls, sources still shown, record answers still work'); }
  console.log((fail ? 'FAIL' : 'PASS') + ': assistant foundation (' + pass + ' checks' + (fail ? ', ' + fail + ' failed' : '') + ')');
  process.exit(fail ? 1 : 0);
})();
