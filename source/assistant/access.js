/* ============================================================
   ACCESS: who is asking, and what they may touch. Enforced on the server, never in a screen.
   (Prototype, Dec 2, 2026. Not wired into the engine yet; see source/design/assistant.md.)

   - A caller is known only by their key. The server keeps a hash of each key, never the key, and maps it to a principal:
       { agent, workflow, deals }   deals = '*' (every deal of that agent) or a list of deal ids (the TC on one file).
     Nothing in a request body can name or change the agent, the workflow or the deals.
   - Every record carries its agent and its deal (listing) id. A record of another agent, or outside the workflow's deals,
     is "no such record": the same answer as a record that doesn't exist, so nobody can probe for other agents' data.
   - Every read goes through filter(); every write through allowed(). AI requests use the same principal (gateway.js).
   ============================================================ */
'use strict';

const WORKFLOWS = {                      // what each kind of caller may do; anything not listed is refused
  agent:     { read: ['*'], draft: true,  queue: true,  actions: ['queue_job', 'draft_message', 'open_desk', 'mark_done'] },
  assistant: { read: ['*'], draft: true,  queue: true,  actions: ['queue_job', 'draft_message', 'open_desk'] },
  tc:        { read: ['listing', 'deal', 'offer', 'timeline', 'todo', 'document', 'contact', 'guidance'], draft: true, queue: true, actions: ['queue_job', 'draft_message'] },
  monitor:   { read: ['todo', 'heartbeat'], draft: false, queue: false, actions: [] }
};

function createAccess(opts) {
  const hash = opts.hash;                                        // (key) -> hex digest; Apps Script: Utilities.computeDigest(SHA_256)
  const byHash = {};                                             // keyHash -> principal (stored server-side, e.g. a private Script property)
  (opts.keys || []).forEach(k => { if (k.agent && k.keyHash) byHash[k.keyHash] = Object.freeze({ agent: k.agent, workflow: k.workflow, deals: k.deals || '*', label: k.label || k.workflow }); });

  function principal(key) {                                      // the only way a caller gets an identity
    if (!key || typeof key !== 'string' || key.length < 16) return null;
    const p = byHash[hash(key)];
    return p && WORKFLOWS[p.workflow] ? p : null;
  }
  function sees(p, rec) {
    if (!p || !rec || !p.agent || !rec.agent || rec.agent !== p.agent) return false;   // a record with no agent belongs to nobody, so nobody sees it
    const wf = WORKFLOWS[p.workflow];
    if (wf.read[0] !== '*' && wf.read.indexOf(rec.kind) < 0) return false;
    if (rec.kind === 'guidance' && !rec.deal) return true;       // the agent's general guidance; guidance tied to one deal follows that deal's access
    return p.deals === '*' || (!!rec.deal && p.deals.indexOf(rec.deal) >= 0);
  }
  function filter(p, recs) { return (recs || []).filter(r => sees(p, r)); }
  function get(p, recs, id) { const r = (recs || []).find(x => x.id === id); return r && sees(p, r) ? r : null; }   // another agent's record: null, like a missing one
  function allowed(p, action, rec) {
    if (!p) return false;
    const wf = WORKFLOWS[p.workflow];
    if (wf.actions.indexOf(action) < 0) return false;
    return !rec || sees(p, rec);
  }
  return { principal, sees, filter, get, allowed };
}

module.exports = { createAccess, WORKFLOWS };
