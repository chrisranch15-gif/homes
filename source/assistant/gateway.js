/* ============================================================
   ONE ASSISTANT, ONE DOOR TO AI: every AI request from the Office, the Desk, the TC or a job goes through here.
   (Prototype, Dec 2, 2026. See source/design/assistant.md.)

   ask(key, req) -> { ok, route, text, sources, missing, proposals, usage }
     1. Who: the caller's key gives the principal (access.js). No key, no answer, and no provider is called.
     2. Scope: the deal named in the request must be one this caller may see; otherwise "no such deal".
     3. Records first: approved guidance and this caller's records are searched with ordinary code. When they answer it
        (a lookup, the hold-ups list), the answer comes back with its sources and no model runs.
     4. Not enough evidence: the answer says what's missing and which source would settle it. If the request allows a fresh
        pull (email, documents) the gateway asks for it once; it never guesses.
     5. A model only when wording or judgment is needed, with only the matched records (never the whole Sheet): the small
        model for routine work, the larger one for drafting, judgment, or when the small one says it can't.
     6. Providers by capability: reasoning -> Anthropic, images -> OpenAI. Keys are looked up by name on the server and never
        returned, logged or sent anywhere but that provider.
     7. Every request is logged: agent, workflow, provider, model, route, tokens, cost, deal. The agent and workflow come from
        the key, so the log can't be written in someone else's name. A daily ceiling per agent stops model calls (records answers go on).
   ============================================================ */
'use strict';
const T = require('./time');

const MODELS = { small: 'claude-haiku-5-5', large: 'claude-sonnet-5-5', image: 'gpt-image' };
const PRICES = { 'claude-haiku-5-5': [0.10, 0.50], 'claude-sonnet-5-5': [2, 10], 'gpt-image': [0, 0, 4] };   // USD per million in/out tokens; images per call (cents). Check before relying on them.
const JUDGMENT = /\b(draft|write|reply|email|text|compare|explain why|should i|recommend|negotiat|rewrite|soften|plan)\b/i;
const words = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !/^(the|and|for|what|when|how|does|this|that|with|from|are|was|has|have|our|you|your|its)$/.test(w));

function createGateway(o) {
  const { access, store, providers, secret, log, now } = o;    // secret(name) -> value, server-side only
  const cap = o.dailyCapCents || 100;
  const spent = (agent, t) => log.rows().filter(r => r.agent === agent && T.day(Date.parse(r.when)) === T.day(t)).reduce((a, r) => a + r.cents, 0);   // the agent's Pacific day
  const cents = (model, u) => { const p = PRICES[model] || [0, 0, 0]; return ((u.input || 0) * p[0] + (u.output || 0) * p[1]) / 1e4 + (u.images || 0) * (p[2] || 0); };

  function record(p, req, route, provider, model, u, extra) {
    const row = Object.assign({ when: new Date(now()).toISOString(), agent: p.agent, workflow: p.workflow, provider: provider || 'none', model: model || '', route,
      input: u.input || 0, output: u.output || 0, cents: model ? cents(model, u) : 0, deal: req.deal || '' }, extra || {});
    log.append(row); return row;
  }
  function search(p, req, extra) {                             // ordinary search over what this caller may see: approved guidance + the deal's records
    const pool = store.records.concat(extra || []);
    const q = words(req.q), recs = access.filter(p, pool.filter(r => r.kind === 'guidance' ? /^approved$/i.test(r.fields.Status || '') : (req.deal ? r.deal === req.deal : true)));
    return recs.map(r => { const text = Object.values(r.fields).join(' ').toLowerCase(); return { r, score: q.filter(w => text.indexOf(w) >= 0).length }; })
      .filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 6).map(x => x.r);
  }
  const cite = r => ({ tab: r.tab, row: r.row, kind: r.kind });

  async function ask(key, req) { try { return await ask0(key, req); } catch (e) { return { ok: false, reason: e && e.handled ? e.message : 'The assistant couldn\u2019t answer just now.' }; } }   // nothing is ever thrown at a screen
  async function ask0(key, req) {
    const p = access.principal(key);
    if (!p) return { ok: false, reason: 'Not signed in.' };                                          // no provider call, nothing logged under anyone's name
    if (req.deal && !access.filter(p, store.records.filter(r => r.kind === 'listing' || r.kind === 'deal')).some(r => r.deal === req.deal))
      return { ok: false, reason: 'No such deal.' };
    // 3. records first
    if (req.answerFromRecords) { let a = null; try { a = req.answerFromRecords(p); } catch (e) { a = null; }   // a lookup that fails falls through to the search
      if (a) { record(p, req, 'records', '', '', {}); return Object.assign({ ok: true, route: 'records', usage: { provider: 'none', cents: 0 } }, a); } }
    if (req.capability === 'image') return image(p, req);
    let hits = search(p, req);
    if (!hits.length && req.fresh) {                                                                    // 4. pull fresh information once; it is used for this answer only and never saved here
      let got = []; try { got = await req.fresh(p) || []; } catch (e) { got = []; req = Object.assign({}, req, { missingHint: (req.missingHint || []).concat(['a fresh look (it couldn\u2019t be reached just now)']) }); }
      const pulled = got.filter(r => r && r.kind !== 'guidance' && r.agent === p.agent && (!req.deal || r.deal === req.deal) && access.sees(p, r));
      hits = search(p, req, pulled);
    }
    if (!hits.length) {
      record(p, req, 'missing', '', '', {});
      return { ok: true, route: 'missing', text: 'I don’t have anything on file that answers this.', sources: [], missing: req.missingHint || ['a record or document that covers it'] };
    }
    if (spent(p.agent, now()) >= cap) { record(p, req, 'capped', '', '', {}); return { ok: true, route: 'capped', text: 'Today’s AI budget is used up; here is what the records say.', sources: hits.map(cite) }; }
    // 5. smallest model that fits, only the matched records
    const ai = providers.anthropic, k = secret('ANTHROPIC_API_KEY');
    if (!ai || !k) { record(p, req, 'not-connected', 'anthropic', '', {}); return { ok: false, reason: 'Reasoning provider not connected.', sources: hits.map(cite) }; }
    const context = hits.map(r => '[' + r.tab + ' row ' + r.row + '] ' + JSON.stringify(r.fields));
    let tier = JUDGMENT.test(req.q) || req.judgment ? 'large' : 'small';
    let res = await call(p, req, ai, k, tier, { model: MODELS[tier], system: o.rules, context, q: req.q });
    if (tier === 'small' && res.needsMore) {                                                             // escalate once, if the ceiling allows
      if (spent(p.agent, now()) >= cap) { record(p, req, 'capped', '', '', {}); return { ok: true, route: 'capped', text: 'This needs a closer look, and today\u2019s AI budget is used up; here is what the records say.', sources: hits.map(cite) }; }
      tier = 'large'; res = await call(p, req, ai, k, 'escalated', { model: MODELS.large, system: o.rules, context, q: req.q });
    }
    const used = (res.cited || []).map(i => hits[i]).filter(Boolean);
    return { ok: true, route: tier, text: res.text, sources: (used.length ? used : hits).map(cite), missing: res.missing || [], proposals: res.proposals || [],
      usage: { provider: 'anthropic', model: MODELS[tier] } };
  }
  async function call(p, req, ai, k, route, body) {                // one provider call, always logged; a failure is logged and reported, never thrown at the screen
    let res; try { res = await ai.call(k, body); } catch (e) { record(p, req, 'error', 'anthropic', body.model, {}); const err = new Error('The assistant couldn\u2019t answer just now.'); err.handled = true; throw err; }
    res = res || {}; record(p, req, route, 'anthropic', body.model, res.usage || {}); return res;   // a call that went through is logged as made, even if its answer is empty
  }
  async function image(p, req) {
    const im = providers.openai, k = secret('OPENAI_API_KEY');
    if (!im || !k) { record(p, req, 'not-connected', 'openai', '', {}); return { ok: false, reason: 'Image provider not connected.' }; }
    if (spent(p.agent, now()) >= cap) { record(p, req, 'capped', '', '', {}); return { ok: false, reason: 'Today’s AI budget is used up.' }; }
    let res; try { res = await im.call(k, { model: MODELS.image, prompt: req.q }); } catch (e) { record(p, req, 'error', 'openai', MODELS.image, {}); return { ok: false, reason: 'The image couldn\u2019t be made just now.' }; }
    record(p, req, 'image', 'openai', MODELS.image, { images: 1 });
    return { ok: true, route: 'image', image: res.image, usage: { provider: 'openai', model: MODELS.image } };
  }
  return { ask };
}

module.exports = { createGateway, MODELS };
