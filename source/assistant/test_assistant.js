// The assistant foundation, end to end, on practice data (no network, no live Sheet, made-up homes).
// node source/assistant/test_assistant.js
'use strict';
const crypto = require('crypto');
const T = require('./time'), { createAccess } = require('./access'), { holdups, apply, deskLink } = require('./holdups'), { check } = require('./scheduler'), { createGateway } = require('./gateway');

let pass = 0, fail = 0; const t = (ok, what) => { if (ok) pass++; else { fail++; console.log('FAIL: ' + what); } };
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const KEYS = { chris: 'k-chris-office-0000000001', pat: 'k-pat-office-00000000002', tc: 'k-chris-tc-4242-000000003', assist: 'k-chris-assistant-000004' };
const NOW = Date.parse('2026-12-03T18:00:00Z');   // 10 AM Pacific
const H = 36e5;
const iso = ms => T.stamp(ms);   // the Sheet's own form: Pacific wall-clock time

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

// ===== 0. Sheet times are Pacific wall-clock times, whatever the server's clock =====
t(T.parse('2026-12-03 09:30') === Date.parse('2026-12-03T17:30:00Z') && T.parse('2026-07-04 09:30') === Date.parse('2026-07-04T16:30:00Z'), 'a Sheet time is read as Pacific, winter and summer');
t(T.day(T.parse('2026-12-03 23:30')) === '2026-12-03' && T.stamp(T.parse('2026-12-03 23:30')) === '2026-12-03 23:30', 'a late-evening time keeps its own date');
t(T.parse('') === null && T.parse('soon') === null && T.parse('2026-12-03T17:30:00Z') === Date.parse('2026-12-03T17:30:00Z'), 'blank or unreadable times are null; times with a zone keep it');
{ const w = world(), P = w.P('chris'); w.store.records.find(r => r.kind === 'shoot').fields.Appointment = '2026-11-29 22:45';
  const late = holdups(w.store, P, w.access, 'L-4242-practice', NOW).find(h => h.code === 'photos-late');
  t(late && /2026-11-29/.test(late.what), 'a shoot at 10:45 PM is reported on its own date (' + (late && late.what) + ')'); }
// ===== 1. Office -> Desk: what's holding up a listing, from the source =====
{ const w = world(), P = w.P('chris'), hs = holdups(w.store, P, w.access, 'L-4242-practice', NOW), codes = hs.map(h => h.code);
  t(codes.indexOf('photos-late') >= 0 && codes.some(c => /^approval/.test(c)) && codes.some(c => /^seller-question/.test(c)), 'finds what is holding up the listing (' + codes.join(', ') + ')');
  t(hs[0].code === 'photos-late', 'oldest hold-up first: the late photos');
  const late = hs.find(h => h.code === 'photos-late'), s = late.sources[0];
  t(s.tab === 'Photo shoots' && late.what.indexOf(String(s.cells.Appointment).slice(0, 10)) >= 0 && T.day(T.parse(s.cells.Appointment)) === String(s.cells.Appointment).slice(0, 10) && late.what.indexOf(s.cells.Status) >= 0, 'the explanation quotes the exact cells it came from (' + late.what + ' <- ' + s.tab + ' row ' + s.row + ')');
  t(hs.every(h => h.sources.length && h.sources.every(x => x.tab && x.row)), 'every hold-up names its tab and row');
  const listing = w.store.records.find(r => r.deal === 'L-4242-practice' && r.kind === 'listing');
  t(deskLink(listing, 'https://office.example.invalid/desk/#desk') === 'https://office.example.invalid/desk/#desk/L-4242-practice', 'a listing with no Desk of its own opens the shared Desk on exactly that listing');
  t(deskLink(w.store.records.find(r => r.deal === 'L-9-other' && r.kind === 'listing'), 'https://office.example.invalid/desk/#desk') === 'https://example.invalid/desk-9#desk', 'a listing with its own Desk opens that Desk');
  // draft the next step: waits for Chris, never sent; a second tap adds nothing
  const r1 = apply(w.store, P, w.access, 'L-4242-practice', late.code, NOW), r2 = apply(w.store, P, w.access, 'L-4242-practice', late.code, NOW + 6e4);
  const drafts = w.store.records.filter(r => r.kind === 'draft');
  t(r1.drafted && r1.sent === false && drafts.length === 1 && drafts[0].fields.Status === 'Waiting for Chris' && /Photo shoots row/.test(drafts[0].fields.From), 'the next step is drafted once, waits for Chris, and records where it came from');
  t(r2.already && drafts.length === 1, 'tapping it again adds no second draft');
  t(!/\b(AI|system|automat|Claude|bot)\b/i.test(drafts[0].fields.Text), 'the draft speaks as the agent (no AI or system words)');
  // a seller question needs facts: the plain draft refuses to guess
  const q = apply(w.store, P, w.access, 'L-4242-practice', hs.find(h => /^seller-question/.test(h.code)).code, NOW);
  t(!q.ok && /answer/.test(q.needs), 'a seller answer is never drafted without facts (' + q.needs + ')'); }

// photos delivered but not in: queued once, and the quiet check starts exactly one session for it
{ const w = world(), P = w.P('chris'); const shoot = w.store.records.find(r => r.kind === 'shoot'); shoot.fields.Ready = iso(NOW - 5 * H); shoot.fields.Status = 'Ready';
  const h = holdups(w.store, P, w.access, 'L-4242-practice', NOW).find(x => x.code === 'photos-not-in');
  t(h && h.next.kind === 'queue' && h.next.ref === 'launch|photos:L-4242-practice', 'delivered photos that aren’t in the listing become a launch job');
  const a = apply(w.store, P, w.access, 'L-4242-practice', h.code, NOW), b = apply(w.store, P, w.access, 'L-4242-practice', h.code, NOW + 6e4);
  const todos = () => w.store.records.filter(r => r.kind === 'todo').map(r => r.fields);
  t(a.queued && b.already && todos().length === 1, 'queued once, however many times it is tapped');
  const starts = []; let st = {};
  for (let i = 0; i < 4; i++) st = check({ todos: todos(), heartbeat: { at: NOW + i * 9e5 }, state: st, now: NOW + i * 9e5, start: (job, refs) => starts.push({ job, refs }), notify: () => {} }).state;
  t(starts.length === 1 && starts[0].job === 'launch', 'the quiet check hands it to one AI session, once, over four passes'); }

// ===== 2. The quiet check =====
const levels = notes => notes.map(n => n.items.map(i => i.level).join('+')).join(',');
// empty: a whole day of checks starts nothing and says nothing
{ let st = {}; const starts = [], notes = []; const todos = [{ When: iso(NOW - 30 * H), Job: 'tc', Why: 'Done long ago', Ref: 'tc|x', Status: 'Done', Agent: 'agent-chris' }];
  for (let i = 0; i < 14; i++) { const r = check({ todos, heartbeat: { at: NOW + i * H - 6e5 }, state: st, now: NOW + i * H, start: (j, r) => starts.push(j), notify: n => notes.push(n) }); st = r.state; }
  t(starts.length === 0 && notes.length === 0, 'an empty hourly check, 14 times in a day: 0 AI sessions, 0 notifications');
  const { lastCheck, badReads, ...rest } = st; t(JSON.stringify(rest) === JSON.stringify({ started: {}, incidents: {}, closed: {}, closedTold: {}, startFails: {} }) && badReads === 0, 'and it remembers nothing but the time of the last check');
  let st2 = {}; const n2 = [], s2 = [];
  for (let i = 0; i < 14; i++) st2 = check({ todos: [], heartbeat: { at: NOW + i * H - 6e5 }, state: st2, now: NOW + i * H, start: j => s2.push(j), notify: n => n2.push(n) }).state;
  t(s2.length === 0 && n2.length === 0, 'an empty To do list all day: 0 sessions, 0 notifications'); }
// an actionable event is handled once
{ let st = {}; const starts = [], notes = []; const todos = [{ When: iso(NOW), Job: 'inbox', Why: 'New email on 4242', Ref: 'inbox|msg-1', Status: '', Agent: 'agent-chris' }];
  for (let i = 0; i < 5; i++) st = check({ todos, heartbeat: { at: NOW + i * 9e5 }, state: st, now: NOW + i * 9e5, start: (j, r, a) => starts.push({ j, r, a }), notify: n => notes.push(n) }).state;
  const st2 = check({ todos, heartbeat: { at: NOW }, state: st, now: NOW + 9e5, start: (j, r, a) => starts.push({ j, r, a }), notify: n => notes.push(n) });   // a retry of the same pass
  t(starts.length === 1 && starts[0].r[0] === 'inbox|msg-1' && starts[0].a === 'agent-chris' && notes.length === 0, 'an actionable event starts one session, once, for its agent, with no notification (passes: 6, sessions: ' + starts.length + ')');
  const gone = check({ todos: null, heartbeat: { at: NOW + 18e5 }, state: st2.state, now: NOW + 18e5, start: (j, r) => starts.push({ j, r }), notify: n => notes.push(n) });
  const back = check({ todos, heartbeat: { at: NOW + 27e5 }, state: check({ todos: [], heartbeat: { at: NOW + 2e6 }, state: gone.state, now: NOW + 2e6, start: () => starts.push(1), notify: () => {} }).state, now: NOW + 27e5, start: (j, r) => starts.push({ j, r }), notify: n => notes.push(n) });
  t(starts.length === 1, 'a failed read, then an empty one, restart nothing');
  todos[0].Status = 'Done';
  const after = check({ todos, heartbeat: { at: NOW + 2 * H }, state: back.state, now: NOW + 2 * H, start: (j, r) => starts.push({ j, r }), notify: n => notes.push(n) });
  t(starts.length === 1 && notes.length === 0 && !Object.keys(after.state.started).length, 'when it is done it leaves the ledger quietly');
  const two = check({ todos: [{ When: iso(NOW), Job: 'tc', Ref: 'tc|a', Status: '', Agent: 'agent-chris' }, { When: iso(NOW), Job: 'tc', Ref: 'tc|b', Status: '', Agent: 'agent-chris' }, { When: iso(NOW), Job: 'social', Ref: 'social|c', Status: '', Agent: 'agent-chris' }], heartbeat: { at: NOW }, state: {}, now: NOW, start: () => {}, notify: () => {} });
  t(two.started.length === 2 && two.started.find(s => s.job === 'tc').refs.length === 2, 'two rows for the same job share one session');
  const ab = []; check({ todos: [{ When: iso(NOW), Job: 'tc', Ref: 'tc|same', Status: '', Agent: 'agent-chris' }, { When: iso(NOW), Job: 'tc', Ref: 'tc|same', Status: '', Agent: 'agent-pat' }], heartbeat: { at: NOW }, state: {}, now: NOW, start: (j, r, a) => ab.push(a + ':' + r.join()), notify: () => {} });
  t(ab.sort().join() === 'agent-chris:tc|same,agent-pat:tc|same', 'two agents with the same ref get separate sessions (' + ab.join(' / ') + ')');
  let st3 = {}; const s3 = []; const rows3 = [{ When: iso(NOW), Job: 'a', Ref: 'a|1', Status: '' }, { When: iso(NOW), Job: 'b', Ref: 'b|1', Status: '' }];
  st3 = check({ todos: rows3, heartbeat: { at: NOW }, state: st3, now: NOW, start: j => { if (j === 'b') throw new Error('start failed'); s3.push(j); }, notify: () => {} }).state;
  st3 = check({ todos: rows3, heartbeat: { at: NOW + 9e5 }, state: st3, now: NOW + 9e5, start: j => s3.push(j), notify: () => {} }).state;
  t(s3.join() === 'a,b', 'a start that fails is tried again next pass; the one that worked is not started twice (' + s3.join() + ')'); }
// a stalled job raises one alert, mentions it once more, and closes quietly
{ let st = {}; const starts = [], notes = []; const todos = [{ When: iso(NOW), Job: 'paperwork', Why: 'Signed: Form 21', Ref: 'paperwork|signed:m2', Status: '', Agent: 'agent-chris' }];
  const pass = at => { const r = check({ todos, heartbeat: { at: at - 6e5 }, state: st, now: at, start: (j, r) => starts.push(j), notify: n => notes.push(n) }); st = r.state; return r; };
  pass(NOW); todos[0].Status = 'Doing';
  for (let m = 15; m <= 120; m += 15) pass(NOW + m * 6e4);
  t(notes.length === 0, 'no alert while the job is within its 2 hours');
  for (let m = 135; m <= 225; m += 15) pass(NOW + m * 6e4);
  t(notes.length === 1 && levels(notes) === 'new' && /paperwork/.test(notes[0].text), 'a stalled job raises one alert (' + notes.length + ': ' + (notes[0] || {}).text + ')');
  for (let m = 240; m <= 300; m += 15) pass(NOW + m * 6e4);
  t(levels(notes) === 'new,worse', 'it says so once more only when it is twice as old');
  for (let m = 315; m <= 600; m += 15) pass(NOW + m * 6e4);
  t(notes.length === 2, 'and never again while it stays stalled');
  todos[0].Status = 'Done'; const end = pass(NOW + 615 * 6e4);
  t(notes.length === 2 && end.incidents.length === 0 && starts.length === 1, 'it closes quietly when the job finishes'); }
// many stalled jobs at once: one notification, not one each
{ const notes = []; const todos = []; for (let i = 0; i < 40; i++) todos.push({ When: iso(NOW - 3 * H), Job: 'tc', Why: 'Reply ' + i, Ref: 'tc|' + i, Status: 'Doing', Agent: 'agent-chris' });
  check({ todos, heartbeat: { at: NOW }, state: {}, now: NOW, start: () => {}, notify: n => notes.push(n) });
  t(notes.length === 1 && notes[0].count === 40, '40 stalled jobs in one pass: one notification listing them (' + notes.length + ')'); }
// the engine going quiet is caught at once, even at night; a flapping engine is announced once
{ const notes = []; let st = {}; const night = Date.parse('2026-12-03T10:00:00Z');   // 2 AM Pacific
  const r = check({ todos: [], heartbeat: { at: night - 50 * 6e4 }, state: st, now: night, start: () => {}, notify: n => notes.push(n) });
  t(notes.length === 1 && r.incidents[0] === 'engine', 'an engine that missed its passes is reported at once, even at night');
  const fl = []; let sf = {};
  for (let i = 0; i < 8; i++) { const at = NOW + i * 9e5; sf = check({ todos: [], heartbeat: { at: i % 2 ? at : at - 50 * 6e4 }, state: sf, now: at, start: () => {}, notify: n => fl.push(n) }).state; }
  t(fl.length === 1, 'an engine that fails every other pass is announced once, not every time (' + fl.length + ')');
  // overnight, a stalled job waits for 8 AM and is not followed by a second notice minutes later
  const todos = [{ When: iso(night - 3 * H), Job: 'tc', Why: 'Reply needed', Ref: 'tc|r', Status: 'Doing', Agent: 'agent-chris' }], n2 = [];
  st = check({ todos, heartbeat: { at: night }, state: {}, now: night, start: () => {}, notify: n => n2.push(n) }).state;
  t(n2.length === 0, 'a stalled job at 2 AM makes no notification');
  for (let m = 15; m <= 7 * 60; m += 15) st = check({ todos, heartbeat: { at: night + m * 6e4 }, state: st, now: night + m * 6e4, start: () => {}, notify: n => n2.push(n) }).state;
  t(n2.length === 1 && T.hour(night + 6 * H) === 8, 'it is told once at 8 AM, and not again at 8:15 (' + levels(n2) + ')');
  const eve = Date.parse('2026-12-04T03:00:00Z'), n3 = []; let s4 = {};   // 7 PM Pacific: told; the doubling falls after 8 PM: held
  const rows4 = [{ When: iso(eve - 2.5 * H), Job: 'tc', Why: 'Reply', Ref: 'tc|e', Status: 'Doing', Agent: 'agent-chris' }];
  for (let m = 0; m <= 4 * 60; m += 15) s4 = check({ todos: rows4, heartbeat: { at: eve + m * 6e4 }, state: s4, now: eve + m * 6e4, start: () => {}, notify: n => n3.push(n) }).state;
  t(levels(n3) === 'new', 'a second notice never goes out after 8 PM (' + levels(n3) + ')');
  // 8 PM in summer time too (the switch to standard time doesn't move quiet hours)
  t(T.hour(Date.parse('2026-07-04T03:00:00Z')) === 20 && T.hour(Date.parse('2026-12-04T04:00:00Z')) === 20, 'quiet hours follow Pacific time in summer and winter'); }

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
    t(!apply(w.store, pat, w.access, 'L-4242-practice', hc.code, NOW).ok && w.store.records.filter(r => r.kind === 'todo' || r.kind === 'draft').length === qd, 'agent B cannot queue or draft on agent A’s listing'); }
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
  // the review's findings, each held by a check
  { const w = world(), g = w.gw();
    await g.ask(KEYS.assist, { q: 'photos timing draft rule' });   // no deal named
    t(w.calls.anthropic.length === 1 && w.calls.anthropic[0].req.context.every(c => !/unapproved draft/.test(c)), 'with no deal named, unapproved guidance still never reaches the model');
    w.add('guidance', 'Guidance', 'agent-chris', 'L-9-other', { Topic: 'Photos', Text: 'Other deal photo note', Status: 'Approved' });
    t(!w.access.filter(w.P('tc'), w.store.records).some(r => /Other deal/.test(r.fields.Text || '')), 'the TC never sees guidance tied to another deal');
    const before = w.store.records.length;
    const f = await g.ask(KEYS.assist, { q: 'What is the septic inspection date?', deal: 'L-4242-practice', fresh: async () => [
      { id: 'x1', kind: 'document', tab: 'Documents', row: 3, agent: 'agent-pat', deal: 'L-4242-practice', fields: { Text: 'septic inspection date 1/5' } },
      { id: 'x2', kind: 'document', tab: 'Documents', row: 4, agent: 'agent-chris', deal: 'L-9-other', fields: { Text: 'septic inspection date 2/9' } }] });
    t(f.route === 'missing' && w.store.records.length === before, 'a fresh pull from another agent or another deal is ignored, and nothing pulled is saved into the store');
    const g2 = w.gw({ providers: { anthropic: { call: async () => { throw new Error('HTTP 529 overloaded'); } } } });
    const er = await g2.ask(KEYS.assist, { q: 'When do photos go up for 4242?', deal: 'L-4242-practice' });
    t(!er.ok && /couldn’t answer/.test(er.reason) && w.logRows.slice(-1)[0].route === 'error' && !/529/.test(er.reason), 'a provider failure is logged and answered plainly, never thrown at the screen');
    const w3 = world(), g3 = w3.gw({ dailyCapCents: 0.0035 });   // a fresh day: room for one small call (0.004¢), not the escalation
    const c = await g3.ask(KEYS.assist, { q: 'A hard photos question', deal: 'L-4242-practice' });
    t(w3.calls.anthropic.length === 1 && c.route === 'capped', 'the ceiling is checked again before escalating (' + w3.calls.anthropic.length + ' call)'); }
  { const w = world(), P = w.P('chris');
    w.add('listing', 'Listings', 'agent-chris', 'L-123-main-st', { Address: '123 Main St', Status: 'Active', Page: '', Desk: '', Photo: 'x' });
    w.add('listing', 'Listings', 'agent-chris', 'L-123-main-ave', { Address: '123 Main Ave', Status: 'Active', Page: '', Desk: '', Photo: 'x' });
    const a = apply(w.store, P, w.access, 'L-123-main-st', 'no-page', NOW), b = apply(w.store, P, w.access, 'L-123-main-ave', 'no-page', NOW);
    t(a.queued && b.queued && a.ref !== b.ref, 'two homes with similar addresses get their own jobs (' + a.ref + ' / ' + b.ref + ')');
    t(!apply(w.store, P, w.access, 'L-4242-practice', 'made-up-step', NOW).ok, 'a step the records don’t support is refused (the server works it out again; a screen can’t hand it one)');
    w.store.records.find(r => r.kind === 'question').fields['When asked'] = '';
    const sq = holdups(w.store, P, w.access, 'L-4242-practice', NOW).find(h => /^seller-question/.test(h.code));
    t(sq && !/1970|undefined|NaN/.test(sq.what), 'a blank date is left out, never made up (' + sq.what + ')');
    w.add('listing', 'Listings', undefined, 'L-orphan', { Address: '1 Orphan Rd', Status: 'Active' });
    const nobody = createAccess({ hash: sha, keys: [{ keyHash: sha('k-no-agent-00000000000001'), workflow: 'agent' }] });
    t(!nobody.principal('k-no-agent-00000000000001') && !w.access.filter(P, w.store.records).some(r => r.deal === 'L-orphan'), 'a key with no agent is no key, and a record with no agent is seen by nobody'); }
  // the second review's findings
  { let st = {}; const starts = []; const rows = [{ When: iso(NOW), Job: 'inbox', Ref: 'inbox|q', Status: '', Agent: 'agent-chris' }, { When: iso(NOW - 3 * H), Job: 'tc', Ref: 'tc|old', Status: 'Doing', Agent: 'agent-chris' }];
    const r1 = check({ todos: rows, heartbeat: { at: NOW }, state: st, now: NOW, start: j => starts.push(j), notify: () => { throw new Error('mail quota'); } });
    const got = []; const r2 = check({ todos: rows, heartbeat: { at: NOW + 9e5 }, state: r1.state, now: NOW + 9e5, start: j => starts.push(j), notify: n => got.push(n) });
    t(starts.length === 1 && got.length === 1 && /tc job/.test(got[0].text), 'a notification that fails to send never starts a job twice, and is sent on the next pass'); }
  { let st = {}; const notes = []; const rows = [{ When: iso(NOW), Job: 'social', Ref: 'social|z', Status: '', Agent: 'agent-chris' }];
    for (let m = 0; m <= 180; m += 15) st = check({ todos: rows, heartbeat: { at: NOW + m * 6e4 }, state: st, now: NOW + m * 6e4, start: () => { throw new Error('no token'); }, notify: n => notes.push(n) }).state;
    t(notes.length === 1 && /couldn’t be started/.test(notes[0].text), 'a job that can’t be started for 2 hours raises one alert (' + notes.length + ')'); }
  { let st = {}; const notes = [];
    for (let m = 0; m <= 120; m += 15) st = check({ todos: [], heartbeat: null, state: st, now: NOW + m * 6e4, start: () => {}, notify: n => notes.push(n) }).state;
    t(levels(notes) === 'new,worse', 'no heartbeat at all is reported, then once more as it goes on (' + levels(notes) + ')');
    let s2 = { started: { 'agent-chris|old': Date.parse('2026-11-01T18:00:00Z') } };
    s2 = check({ todos: [], heartbeat: { at: NOW }, state: s2, now: NOW, start: () => {}, notify: () => {} }).state;
    t(!Object.keys(s2.started).length, 'an empty list still lets month-old ledger entries go'); }
  { const w = world(), g = w.gw();
    const r = await g.ask(KEYS.assist, { q: 'What is the septic inspection date?', deal: 'L-4242-practice', fresh: async () => { throw new Error('gmail down'); } });
    const r2 = await g.ask(KEYS.chris, { q: 'photos go up?', deal: 'L-4242-practice', answerFromRecords: () => { throw new Error('bug'); } });
    t(r.ok && r.route === 'missing' && /couldn’t be reached/.test(r.missing.join()) && r2.ok, 'a failing fresh pull or lookup is answered plainly, never thrown at the screen');
    const w3 = world(), g3 = w3.gw({ dailyCapCents: 0.0035 }); await g3.ask(KEYS.assist, { q: 'A hard photos question', deal: 'L-4242-practice' });
    t(w3.logRows.map(x => x.route).join() === 'small,capped', 'an escalation stopped by the ceiling is logged as capped');
    const w4 = world(), g4 = w4.gw({ providers: { anthropic: { call: async () => null } } }); await g4.ask(KEYS.assist, { q: 'When do photos go up for 4242?', deal: 'L-4242-practice' });
    t(w4.logRows.slice(-1)[0].route === 'small', 'a call that went through with an empty answer is logged as made, not as an error'); }
  t(T.stamp(T.parse('2026-03-08 02:30')) === '2026-03-08 03:30' && T.stamp(T.parse('2026-11-01 01:30')) === '2026-11-01 01:30' && T.parse('2026-02-30') === null && T.parse('2026-12-03 24:00') === null,
    'clock changes and impossible dates: a skipped 2:30 AM moves to 3:30, Feb 30 and 24:00 are not times');
  t(T.parse('2026-12-03T09:30:00.000') === T.parse('2026-12-03 09:30') && T.parse('2026-12-03 9:30 PM') === T.parse('2026-12-03 21:30'), 'seconds with fractions and AM/PM are read');
  { const w = world(), P = w.P('chris'); w.add('todo', 'To do', 'agent-chris', 'L-4242-practice', { When: new Date(NOW - 3 * H), Job: 'tc', Why: 'Reply', Ref: 'tc|d', Status: 'Doing' });
    const j = holdups(w.store, P, w.access, 'L-4242-practice', NOW).find(h => /^job-stalled/.test(h.code));
    t(j && j.what.indexOf(T.stamp(NOW - 3 * H)) >= 0 && !/GMT|Standard Time/.test(j.what), 'a To do time the Sheet turned into a date prints as Pacific time (' + (j && j.what) + ')'); }
  console.log((fail ? 'FAIL' : 'PASS') + ': assistant foundation (' + pass + ' checks' + (fail ? ', ' + fail + ' failed' : '') + ')');
  if (!process.env.ASSIST_TZ_CHILD) for (const tz of ['UTC', 'America/Los_Angeles', 'Asia/Tokyo']) {
    const r = require('child_process').spawnSync(process.execPath, [__filename], { env: Object.assign({}, process.env, { TZ: tz, ASSIST_TZ_CHILD: '1' }), encoding: 'utf8' });
    t(r.status === 0, 'the same checks pass with the server clock in ' + tz + (r.status ? ': ' + r.stdout.split('\n').filter(l => /^FAIL/.test(l)).slice(0, 2).join(' | ') : ''));
    if (!process.env.ASSIST_TZ_CHILD && tz === 'Asia/Tokyo') console.log((fail ? 'FAIL' : 'PASS') + ': assistant foundation in 3 server time zones (' + pass + ' checks' + (fail ? ', ' + fail + ' failed' : '') + ')');
  }
  process.exit(fail ? 1 : 0);
})();
