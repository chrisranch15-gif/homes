/* ============================================================
   WHAT'S HOLDING UP A LISTING: ordinary software, no AI.
   (Prototype, Dec 2, 2026. Reads the same tabs the Office reads; see source/design/assistant.md.)

   holdups(store, principal, access, listingId, now) -> [{ code, what, since, sources, next }]
     what     one plain sentence, built only from the cells quoted in `sources` (nothing guessed)
     sources  [{ tab, row, cells }] : the exact rows and values the sentence came from
     next     the next step: { kind: 'queue', job, ref, why } | { kind: 'draft', to, subject, text } | { kind: 'ask', text } | { kind: 'open', where }
   apply(store, principal, access, listingId, holdup, now) -> receipt
     queue: adds one To do row for that ref, only if no open row has it (a second tap, a retry or another device adds nothing)
     draft: saves a draft "Waiting for Chris". It is never sent from here; Chris sends it himself.
   deskLink(listing, base) -> the Desk for exactly that listing.
   ============================================================ */
'use strict';

const HOUR = 36e5, DAY = 864e5;
const listingKey = a => { const m = String(a || '').toLowerCase().replace(/[.,#]/g, ' ').trim().split(/\s+/); return 'L-' + (m[0] || '') + (m[1] ? '-' + m[1] : ''); };
const t = v => { if (v instanceof Date) return v.getTime(); const n = Date.parse(String(v || '').replace(' ', 'T')); return isNaN(n) ? null : n; };
const day = ms => new Date(ms).toISOString().slice(0, 10);
const src = (r, cols) => { const cells = {}; cols.forEach(c => { cells[c] = r.fields[c]; }); return { tab: r.tab, row: r.row, cells }; };
const LIVE = /active|coming soon|for sale|live/i, BEFORE_LIVE = /preparing|ready for review|coming soon/i;

function holdups(store, p, access, id, now) {
  const mine = kind => access.filter(p, store.records.filter(r => r.kind === kind && r.deal === id));
  const listing = mine('listing')[0];
  if (!listing) return null;                                   // not this agent's listing, or none: the same answer
  const L = listing.fields, out = [], key = listingKey(L.Address);
  const shoot = mine('shoot')[0], photos = mine('shoot_photo');
  const status = String(L.Status || '');

  if (/ready for review/i.test(status))
    out.push({ code: 'review', what: 'The page is ready and waiting for your review (Listings says "' + status + '").', since: t(L.Listed), sources: [src(listing, ['Address', 'Status', 'Page'])],
      next: { kind: 'open', where: 'desk' } });
  if (LIVE.test(status) && !String(L.Page || '').trim())
    out.push({ code: 'no-page', what: 'Listings says "' + status + '" but has no public page link.', since: null, sources: [src(listing, ['Address', 'Status', 'Page'])],
      next: { kind: 'queue', job: 'launch', ref: 'launch|page:' + key, why: 'Public page missing' } });
  if (!shoot && BEFORE_LIVE.test(status) && !String(L.Photo || '').trim())
    out.push({ code: 'no-shoot', what: 'No photo shoot is booked and the listing has no photos yet.', since: null, sources: [src(listing, ['Address', 'Status', 'Photo'])],
      next: { kind: 'ask', text: 'Book the photo shoot? A shoot costs money, so it waits for your OK.' } });
  if (shoot) {
    const S = shoot.fields, appt = t(S.Appointment), ready = t(S.Ready);
    if (!ready && appt && now - appt > DAY && !/ready|delivered|done/i.test(S.Status || ''))
      out.push({ code: 'photos-late', what: 'The shoot was ' + day(appt) + ' and the photos haven’t been delivered (Photo shoots says "' + (S.Status || 'blank') + '").', since: appt,
        sources: [src(shoot, ['Address', 'Status', 'Appointment', 'Ready'])],
        next: { kind: 'draft', to: 'photographer', subject: 'Photos for ' + L.Address,
          text: 'Hi! Checking in on the photos for ' + L.Address + ' from the shoot on ' + day(appt) + '. When do you expect them? Thank you!' } });
    if (ready && !photos.length)
      out.push({ code: 'photos-not-in', what: 'The photos were delivered ' + day(ready) + ' but none are in the listing yet (no Shoot photos rows).', since: ready,
        sources: [src(shoot, ['Address', 'Status', 'Ready', 'Download page'])],
        next: { kind: 'queue', job: 'launch', ref: 'launch|photos:' + key, why: 'Photos are in' } });
  }
  mine('approval').filter(r => /^ready$/i.test(r.fields.Status || '')).forEach(r =>
    out.push({ code: 'approval', what: 'Waiting on your OK: ' + r.fields.Piece + ' (' + r.fields['Change asked'] + ').', since: t(r.fields.When), sources: [src(r, ['When', 'Piece', 'Change asked', 'Status'])],
      next: { kind: 'open', where: 'approvals' } }));
  mine('question').filter(r => /for chris/i.test(r.fields.Status || '') && !String(r.fields.Answer || '').trim()).forEach(r =>
    out.push({ code: 'seller-question', what: 'The sellers asked "' + r.fields.Question + '" on ' + day(t(r.fields['When asked'])) + ' and it hasn’t been answered.', since: t(r.fields['When asked']),
      sources: [src(r, ['When asked', 'Question', 'Status'])],
      next: { kind: 'draft', to: 'sellers', subject: 'Your question', text: null, needs: 'an answer from the records or from you' } }));   // the wording needs facts: the gateway drafts it, or says what's missing
  mine('todo').forEach(r => {
    const s = String(r.fields.Status || ''), when = t(r.fields.When);
    if (!s && when && now - when > 2 * HOUR) out.push({ code: 'job-waiting', what: 'The ' + r.fields.Job + ' job for "' + r.fields.Why + '" has been waiting since ' + r.fields.When + '.', since: when,
      sources: [src(r, ['When', 'Job', 'Why', 'Status'])], next: { kind: 'open', where: 'health' } });
    if (/^doing$/i.test(s) && when && now - when > 2 * HOUR) out.push({ code: 'job-stalled', what: 'The ' + r.fields.Job + ' job for "' + r.fields.Why + '" started ' + r.fields.When + ' and hasn’t finished.', since: when,
      sources: [src(r, ['When', 'Job', 'Why', 'Status'])], next: { kind: 'open', where: 'health' } });
  });
  return out.sort((a, b) => (a.since || now) - (b.since || now));   // the oldest hold-up first
}

function apply(store, p, access, id, h, now) {
  const listing = access.filter(p, store.records.filter(r => r.kind === 'listing' && r.deal === id))[0];
  if (!listing) return { ok: false, reason: 'no such listing' };
  const n = h.next;
  if (n.kind === 'queue') {
    if (!access.allowed(p, 'queue_job', listing)) return { ok: false, reason: 'not allowed' };
    const open = store.records.find(r => r.kind === 'todo' && r.agent === p.agent && r.fields.Ref === n.ref && !/^(done|skipped)/i.test(r.fields.Status || ''));
    if (open) return { ok: true, already: true, ref: n.ref, row: open.row };
    const row = store.append('todo', p.agent, id, { When: new Date(now).toISOString().slice(0, 16).replace('T', ' '), Job: n.job, Address: listing.fields.Address, Why: n.why, Ref: n.ref, Status: '' });
    return { ok: true, queued: true, ref: n.ref, row };
  }
  if (n.kind === 'draft') {
    if (!access.allowed(p, 'draft_message', listing)) return { ok: false, reason: 'not allowed' };
    if (!n.text) return { ok: false, needs: n.needs };
    const dk = 'draft|' + h.code + ':' + listingKey(listing.fields.Address);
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

module.exports = { holdups, apply, deskLink, listingKey };
