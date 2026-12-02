/* ============================================================
   WHAT'S HOLDING UP A LISTING: ordinary software, no AI.
   (Prototype, Dec 2, 2026. Reads the same tabs the Office reads; see source/design/assistant.md.)

   holdups(store, principal, access, listingId, now) -> [{ code, what, since, sources, next }] | null (no such listing for this caller)
     what     one plain sentence, built only from the cells quoted in `sources` (nothing guessed; a blank cell is left out, never invented)
     sources  [{ tab, row, cells }] : the exact rows and values the sentence came from
     next     { kind: 'queue', job, ref, why } | { kind: 'draft', to, subject, text } | { kind: 'ask', text } | { kind: 'open', where }
   apply(store, principal, access, listingId, code, now) -> receipt
     The server works the hold-up out again from the records and acts on that, never on a step a screen sends.
     queue: one To do row for that ref, only if no open row of this agent has it (a second tap, a retry or another device adds nothing)
     draft: a draft "Waiting for Chris". It is never sent from here; the agent sends it.
   deskLink(listing, base) -> the Desk for exactly that listing.
   Times in the Sheet are Pacific wall-clock times (time.js), whatever the server's own time zone.
   ============================================================ */
'use strict';
const T = require('./time');

const HOUR = 36e5, DAY = 864e5;
const src = (r, cols) => { const cells = {}; cols.forEach(c => { cells[c] = r.fields[c]; }); return { tab: r.tab, row: r.row, cells }; };
const LIVE = /active|coming soon|for sale|live/i, BEFORE_LIVE = /preparing|ready for review|coming soon/i;

function holdups(store, p, access, id, now) {
  const mine = kind => access.filter(p, store.records.filter(r => r.kind === kind && r.deal === id));
  const listing = mine('listing')[0];
  if (!listing) return null;                                   // not this caller's listing, or none: the same answer
  const L = listing.fields, out = [];
  const shoot = mine('shoot')[0], photos = mine('shoot_photo');
  const status = String(L.Status || '');

  if (/ready for review/i.test(status))
    out.push({ code: 'review', what: 'The page is waiting for your review (Listings says "' + status + '").', since: T.parse(L.Listed), sources: [src(listing, ['Address', 'Status', 'Page'])],
      next: { kind: 'open', where: 'desk' } });
  if (LIVE.test(status) && !String(L.Page || '').trim())
    out.push({ code: 'no-page', what: 'Listings says "' + status + '" but has no public page link.', since: null, sources: [src(listing, ['Address', 'Status', 'Page'])],
      next: { kind: 'queue', job: 'launch', ref: 'launch|page:' + id, why: 'Public page missing' } });
  if (!shoot && BEFORE_LIVE.test(status) && !String(L.Photo || '').trim())
    out.push({ code: 'no-shoot', what: 'No photo shoot is booked and the listing has no photos yet.', since: null, sources: [src(listing, ['Address', 'Status', 'Photo'])],
      next: { kind: 'ask', text: 'Book the photo shoot? A shoot costs money, so it waits for your OK.' } });
  if (shoot) {
    const S = shoot.fields, appt = T.parse(S.Appointment), ready = T.parse(S.Ready);
    if (!ready && appt && now - appt > DAY && !/ready|delivered|done/i.test(S.Status || ''))
      out.push({ code: 'photos-late', what: 'The shoot was ' + T.day(appt) + ' and the photos haven’t been delivered' + (S.Status ? ' (Photo shoots says "' + S.Status + '")' : '') + '.', since: appt,
        sources: [src(shoot, ['Address', 'Status', 'Appointment', 'Ready'])],
        next: { kind: 'draft', to: 'photographer', subject: 'Photos for ' + L.Address,
          text: 'Hi! Checking in on the photos for ' + L.Address + ' from the shoot on ' + T.day(appt) + '. When do you expect them? Thank you!' } });
    if (ready && !photos.length)
      out.push({ code: 'photos-not-in', what: 'The photos were delivered ' + T.day(ready) + ' but none are in the listing yet (no Shoot photos rows).', since: ready,
        sources: [src(shoot, ['Address', 'Status', 'Ready', 'Download page'])],
        next: { kind: 'queue', job: 'launch', ref: 'launch|photos:' + id, why: 'Photos are in' } });
  }
  mine('approval').filter(r => /^ready$/i.test(r.fields.Status || '')).forEach(r =>
    out.push({ code: 'approval:' + r.row, what: 'Waiting on your OK: ' + r.fields.Piece + (r.fields['Change asked'] ? ' (' + r.fields['Change asked'] + ')' : '') + '.', since: T.parse(r.fields.When),
      sources: [src(r, ['When', 'Piece', 'Change asked', 'Status'])], next: { kind: 'open', where: 'approvals' } }));
  mine('question').filter(r => /for chris/i.test(r.fields.Status || '') && !String(r.fields.Answer || '').trim()).forEach(r => {
    const asked = T.parse(r.fields['When asked']);
    out.push({ code: 'seller-question:' + r.row, what: 'The sellers asked "' + r.fields.Question + '"' + (asked ? ' on ' + T.day(asked) : '') + ' and it hasn’t been answered.', since: asked,
      sources: [src(r, ['When asked', 'Question', 'Status'])],
      next: { kind: 'draft', to: 'sellers', subject: 'Your question', text: null, needs: 'an answer from the records or from you' } });   // wording needs facts: the gateway drafts it, or says what's missing
  });
  mine('todo').forEach(r => {
    const s = String(r.fields.Status || ''), when = T.parse(r.fields.When);
    if (!s && when && now - when > 2 * HOUR) out.push({ code: 'job-waiting:' + r.row, what: 'The ' + r.fields.Job + ' job for "' + r.fields.Why + '" has been waiting since ' + r.fields.When + '.', since: when,
      sources: [src(r, ['When', 'Job', 'Why', 'Status'])], next: { kind: 'open', where: 'health' } });
    if (/^doing$/i.test(s) && when && now - when > 2 * HOUR) out.push({ code: 'job-stalled:' + r.row, what: 'The ' + r.fields.Job + ' job for "' + r.fields.Why + '" started ' + r.fields.When + ' and hasn’t finished.', since: when,
      sources: [src(r, ['When', 'Job', 'Why', 'Status'])], next: { kind: 'open', where: 'health' } });
  });
  return out.sort((a, b) => (a.since || now) - (b.since || now));   // the oldest hold-up first
}

function apply(store, p, access, id, code, now) {
  const hs = holdups(store, p, access, id, now);
  if (!hs) return { ok: false, reason: 'no such listing' };
  const h = hs.find(x => x.code === code);
  if (!h) return { ok: false, reason: 'that is no longer holding it up' };
  const listing = access.filter(p, store.records.filter(r => r.kind === 'listing' && r.deal === id))[0], n = h.next;
  if (n.kind === 'queue') {
    if (!access.allowed(p, 'queue_job', listing)) return { ok: false, reason: 'not allowed' };
    const open = store.records.find(r => r.kind === 'todo' && r.agent === p.agent && r.fields.Ref === n.ref && !/^(done|skipped)/i.test(r.fields.Status || ''));
    if (open) return { ok: true, already: true, ref: n.ref, row: open.row };
    const row = store.append('todo', p.agent, id, { When: T.stamp(now), Job: n.job, Address: listing.fields.Address, Why: n.why, Ref: n.ref, Status: '', Agent: p.agent });
    return { ok: true, queued: true, ref: n.ref, row };
  }
  if (n.kind === 'draft') {
    if (!access.allowed(p, 'draft_message', listing)) return { ok: false, reason: 'not allowed' };
    if (!n.text) return { ok: false, needs: n.needs };
    const dk = 'draft|' + h.code + ':' + id;
    const have = store.records.find(r => r.kind === 'draft' && r.agent === p.agent && r.fields.Key === dk && /waiting/i.test(r.fields.Status));
    if (have) return { ok: true, already: true, key: dk };
    store.append('draft', p.agent, id, { Key: dk, To: n.to, Subject: n.subject, Text: n.text, Status: 'Waiting for Chris', From: h.sources.map(s => s.tab + ' row ' + s.row).join(', ') });
    return { ok: true, drafted: true, key: dk, sent: false };
  }
  return { ok: true, nothing: true };
}

function deskLink(listing, base) {                             // the listing's own Desk; a blank Desk cell gets the shared Desk opened on this listing
  const own = String(listing.fields.Desk || '').trim();
  return /^https:\/\//.test(own) ? own : base.replace(/#.*$/, '') + '#desk/' + encodeURIComponent(listing.deal);
}

module.exports = { holdups, apply, deskLink };
