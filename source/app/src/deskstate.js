/* ============================================================
   ONE DESK, EVERY DEVICE, v2 (Dec 3, 2026). Chris: "a Desk that opens the right deal without duplicate branches".
   The Desk's working state is ONE record in the Sheet, saved only through the one save path (source/design/save-path.md,
   src/durable.js, saveRun_ in Code.gs). This file never writes the Sheet itself and never decides what is "newer".

   - The right deal: the Desk finds its listing by its own address (the Listings row whose Desk link is this Desk), never by a street
     name. Exactly one match, or the Desk keeps working on this device and says why. Its state is the one Desk state record (K-…) linked
     to that listing; the engine refuses a second one (a device that creates it second gets the first back as the newer version).
   - No branches: each open Desk remembers the server revision its state came from (base) and the content it last knew was saved (ack).
     A save states that base, so a stale tab or another device's older copy can never overwrite a newer save: the engine answers with a
     conflict and writes nothing. Revisions come only from the server.
   - On a conflict: what this Desk had is backed up on this device and read back to confirm it was stored; only then is the newer version
     loaded, and Chris is offered "Restore mine". If the backup can't be stored, nothing is replaced.
   - Offline: changes stay on the device (lc.state). A save that didn't get an answer stays in Durable's queue and is resent with the same
     operation ID; no second save is queued behind it, so one device never holds more than one Desk save.
   - Routes: the engine (office.ranchpnw.com/desk, verified office key) when the save path is on; otherwise the "Save requests" mailbox
     (the claude.ai copy; the engine drains it under the same lock and journal) once that tab exists; otherwise none, and the Desk stays
     as it was before (this device, plus the artifact's own storage in claude.ai).
   ============================================================ */
const DeskState = (function () {
  const CELL = 44999, CELLS = 4;   // the engine keeps a Desk state in at most 4 cells of 44,999 characters, split on code points (saveBigSplit_)
  function partsOf(text) { let n = 1, len = 0; for (const ch of String(text)) { if (len + ch.length > CELL) { n++; len = 0; } len += ch.length; } return n; }
  // One connector read. A tool error comes back as a payload, not a throw (rawCallTool): it is a failed read, never an empty tab.
  // null: the tab doesn't exist. Otherwise the rows (maybe none).
  async function getValues(raw, sheet, range) {
    let r; try { r = await raw('Google Sheets', 'get_values', { spreadsheetId: sheet, range }); }
    catch (e) { if (/unable to parse range/i.test(String(e && e.message || e))) return null; throw e; }
    if (!r || typeof r !== 'object' || Array.isArray(r) || r.error || r.isError) { if (/unable to parse range/i.test(JSON.stringify(r || '').slice(0, 400))) return null; throw new Error('the Sheet couldn’t be read'); }
    if (r.values === undefined) return []; if (!Array.isArray(r.values) || !r.values.every(Array.isArray)) throw new Error('the Sheet couldn’t be read'); return r.values;
  }
  const META = 'lc.desk.sync', FRESH = 'lc.desk.fresh', BACK = 'lc.desk.backup.', LABEL = 'Desk state', PART = 44000;
  function h(str) {   // cyrb53: a quick content fingerprint (change detection only, never security)
    let a = 0xdeadbeef, b = 0x41c6ce57; str = String(str);
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }
  const colName = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const normUrl = u => String(u || '').trim().split('#')[0].split('?')[0].replace(/\/+$/, '').toLowerCase();

  // ---- reading records ----
  function engineReader(post) {   // through the engine: the office key is checked there, and only this agent's records come back
    return async (entity, links) => { const r = await post({ action: 'read', entity, links }); if (!r || r.ok !== true) throw new Error((r && r.reason) || 'read failed'); return r.records || []; };
  }
  async function sha22(s) {   // the engine's checksum: SHA-256, web-safe base64, first 22 characters
    const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); let b = ''; d.forEach(x => { b += String.fromCharCode(x); });
    return btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, 22);
  }
  async function bigBody(f) {   // the same checks the engine makes (saveBigGet_): every part present, none extra, checksum matches
    const n = Number(f.parts); if (!(n >= 1 && n <= 4)) return { ok: false, reason: 'part count missing' };
    const ps = []; for (let i = 1; i <= 4; i++) { const p = String(f['p' + i] == null ? '' : f['p' + i]); if (i <= n) { if (p.charAt(0) !== '~') return { ok: false, reason: 'part ' + i + ' missing' }; ps.push(p.slice(1)); } else if (p) return { ok: false, reason: 'extra part ' + i }; }
    const body = ps.join(''); if ((await sha22(body)) !== String(f.checksum)) return { ok: false, reason: 'checksum does not match' };
    return { ok: true, body };
  }
  const SHEET_TABS = { listing: { tab: 'Listings', fields: ['address', 'city', 'price', 'status', 'sellers', 'page', 'desk'] },
    deskState: { tab: 'Desk state', fields: ['listing', 'parts', 'checksum', 'p1', 'p2', 'p3', 'p4'] } };
  // What a stopped save still has open, and what landed while the records were read: #2's shared helper (Durable.sheetHeld), the same
  // one the Office's connector reads use.
  const sheetHeld = (raw, sheet, since) => (typeof Durable !== 'undefined' ? Durable : require('./durable.js')).sheetHeld(raw, sheet, since);
  // agent: the agent's name, or an async function answering it (null while no mailbox row has been answered yet). Once known, only that
  // agent's records are read, as the engine reads them. Before that, the listing is still found only by an exact, single Desk link,
  // and the Desk state only by that listing's ID (IDs are never shared between agents).
  // Never a partial save: a connector read doesn't hold the engine's lock, so the journal is read before AND after the records. Every
  // save writes its journal row (intent) before any record part, so a save that landed while the records were being read shows as a
  // new row after the first count (sheetHeld's since); if it touched this tab (or the journal can't be compared), the read is thrown
  // away and done again (up to 3 times, then the Desk treats it like a dropped connection and tries again on its next pass). A save
  // open at either read holds its records.
  function sheetReader(raw, sheet, agent) {   // the claude.ai copy (Sheets connector): the record columns read the way the engine reads them
    const once = readOnce(raw, sheet, agent);
    return async (entity, links) => {
      const tab = SHEET_TABS[entity].tab;
      for (let i = 0; i < 3; i++) {
        const held = await sheetHeld(raw, sheet), recs = await once(entity, links, held), after = await sheetHeld(raw, sheet, held.rows);
        if (after.since['*'] || after.since[tab]) continue;   // a save landed in between: what was read may be half of it
        return recs.map(r => { const hw = !r.held && (after.all || after.ids[r.id] || after.tabs[tab]); return hw ? { entity, id: r.id, held: true, reason: hw } : r; });   // open at the second read: held too
      }
      throw new Error('A save was landing while the Desk read the Sheet; it reads again on its next pass.');
    };
  }
  function readOnce(raw, sheet, agent) {
    return async (entity, links, held) => {
      const who = typeof agent === 'function' ? await agent() : agent;
      const spec = SHEET_TABS[entity], q = "'" + spec.tab + "'!";
      const top = await getValues(raw, sheet, q + 'A1:ZZZ1'); if (top === null) return [];   // no such tab yet: no records
      const width = (top[0] || []).length; if (!width) return [];   // as wide as the tab is: the record columns sit at its right edge
      const v = await getValues(raw, sheet, q + 'A1:' + colName(width)); if (!v || !v.length) return [];
      const head = v[0].map(String), c = { id: head.indexOf('Record ID'), rev: head.indexOf('Revision'), agent: head.indexOf('Agent'), links: head.indexOf('Links') };
      if (head.filter(x => x === 'Record ID').length !== 1 || c.rev !== c.id + 1 || c.links !== c.id + 4) return [];
      const out = [];
      for (const row of v.slice(1)) {
        const id = String(row[c.id] || ''); if (!id || (who && String(row[c.agent] || '') !== who)) continue;
        const o = { entity, id, revision: Number(row[c.rev]) || 0, fields: {}, links: {} };
        spec.fields.forEach((f, i) => { o.fields[f] = row[i] == null ? '' : row[i]; });
        try { o.links = row[c.links] ? JSON.parse(String(row[c.links])) : {}; } catch (e) { o.links = {}; o.badLinks = true; }
        if (links && Object.keys(links).some(k => String(o.links[k] || '') !== String(links[k]))) continue;
        const hw = held.all || held.ids[id] || held.tabs[spec.tab]; if (hw) { out.push({ entity, id, held: true, reason: hw }); continue; }   // never shown: it may not be committed
        if (entity === 'deskState') { const b = await bigBody(o.fields); ['p1', 'p2', 'p3', 'p4'].forEach(k => delete o.fields[k]); if (b.ok) o.fields.body = b.body; else o.corrupt = b.reason; }
        out.push(o);
      }
      return out;
    };
  }
  // ---- the mailbox: the claude.ai copy's way into the save path until it can reach the engine (saveDrain_ in Code.gs) ----
  const MB = "'Save requests'";
  // Used only while the engine is really draining it: after a clean pass saveDrain_ stamps "Drained <time> agent=<agent>" in F1,
  // refreshed when it is over 30 minutes old (Rule 2: nothing looks connected when it isn't). Without a stamp from the last 2 hours,
  // the Desk keeps changes on the device and says so. The agent is read from the answered rows' Result, not from the stamp. {} or null.
  async function hasMailbox(raw, sheet, now) {
    try { const v = ((await getValues(raw, sheet, MB + '!A1:F1')) || [])[0] || [];
      const m = /^Drained (\S+)(?: agent=\S+)?$/.exec(String(v[5] || '')), at = m ? Date.parse(m[1]) : NaN;
      return v.slice(0, 5).join('|') === 'When|Op|From|Request|Result' && at > (now || Date.now()) - 2 * 3600000 ? {} : null; } catch (e) { return null; }
  }
  // The agent the mailbox saves as: written by the engine into each answered row's Result ({ok, agent, …}). Null until one is answered.
  function mailboxAgent(raw, sheet) {
    let known = null;
    return async () => {
      if (known) return known;
      const v = (await getValues(raw, sheet, MB + '!E2:E')) || [];
      for (let i = v.length - 1; i >= 0; i--) { let j = null; try { j = JSON.parse(String((v[i] || [])[0] || '')); } catch (e) { j = null; }
        if (j && typeof j.agent === 'string' && /^[A-Za-z0-9_.-]{1,60}$/.test(j.agent)) return (known = j.agent); }
      return null;
    };
  }
  function mailbox(raw, sheet, from) {   // an engine-shaped function for Durable.signIn({ mailbox }): same operation IDs, same answers
    const find = async (op, status) => { const v = await getValues(raw, sheet, MB + '!B1:B'); if (v === null) { if (status) return 0; throw new Error('the Save requests tab is gone'); }   // a failed read is never "not sent yet" (that would send it twice)
      for (let i = v.length - 1; i >= 1; i--) if (String((v[i] || [])[0]) === op) return i + 1; return 0; };
    const result = async row => { const v = await getValues(raw, sheet, MB + '!E' + row + ':E' + row), c = v && v[0] && v[0][0];
      if (!c) return null; try { return JSON.parse(String(c)); } catch (e) { return null; } };
    const waiting = { ok: false, busy: true, reason: 'Waiting for the engine to pick it up.' };
    return async function (body) {
      const op = String(body.op || ''); if (!op || /^ok-/.test(op) || /^\d+$/.test(op)) return { ok: false, reason: 'not an operation id this Desk may send (ok- ids are the engine’s own)' };
      const row = await find(op, body.action === 'status');   // a network failure throws: Durable keeps the change and sends the same operation again
      if (body.action === 'status') { if (!row) return { ok: true, known: false }; const res = await result(row); return res && res.ok ? { ok: true, known: true, receipt: res.receipt } : { ok: false, known: true }; }
      if (body.action !== 'save') return { ok: false, reason: 'only saves go through the Sheet' };
      if (!row) {   // sent once per operation; a repeat (two tabs at once) is answered with the same receipt by the engine
        const req = '~' + JSON.stringify({ steps: body.steps, requires: body.requires || [], fence: body.fence || null }), cells = [];
        for (let i = 0; i < req.length; i += PART) cells.push((i ? '~' : '') + req.slice(i, i + PART));
        await raw('Google Sheets', 'append_values', { spreadsheetId: sheet, range: MB + '!A1', values: [[new Date().toISOString(), op, from, cells[0], ''].concat(cells.slice(1))] });
        return waiting;
      }
      const res = await result(row); if (!res) return waiting;
      if (res.ok && res.receipt) return { ok: true, receipt: res.receipt };
      if (res.conflict) return { ok: false, conflict: true, current: [], reason: res.reason };
      return { ok: false, reason: res.reason || 'Not saved.' };
    };
  }

  /** create(o): o = { read(entity, links) -> records, save(req) -> Durable.save, status(op) -> the engine's (or mailbox's) answer for an op,
        waiting() -> Durable.waiting(), forget(id),
        deskUrl, body() -> this Desk's state as text, adopt(text) -> load it into this Desk, store, notify({kind, ...}) } */
  function create(o) {
    const st = o.store || (typeof localStorage !== 'undefined' ? localStorage : null);
    const get = k => { try { return st ? st.getItem(k) : null; } catch (e) { return null; } };
    let meta = null; try { meta = JSON.parse(get(META) || 'null'); } catch (e) { meta = null; }
    const local = get('lc.state'), first = o.first != null ? o.first : o.body();   // first: the Desk as it opened (edits made before the sync started are not "saved")
    // What this open Desk's state descends from. Saved meta counts only when it describes the lc.state this Desk opened from.
    const opened = o.opened !== undefined ? o.opened : local;   // the lc.state this Desk opened from (a save before the sync started rewrites lc.state)
    const valid = meta && opened != null && meta.hash === h(opened);
    const me = { listing: valid ? meta.listing : null, id: valid ? meta.id : null, base: valid ? meta.base : 0,
      ack: valid ? (meta.ack === meta.hash ? (local === opened ? h(first) : meta.ack) : meta.ack) : (o.fresh || o.cleanStart ? h(first) : null), sent: valid ? meta.sent || null : null, op: valid ? meta.op || null : null,
      moved: valid ? !!meta.moved : false };   // moved: the Desk link moved since this Desk's state was saved; nothing is created until Chris chooses
    // A Desk that started from nothing (no copy on this device or in the artifact's storage) never creates the record: the starter data
    // must never become everyone's Desk. It opens the record when there is one.
    // Remembered across reloads (lc.desk.fresh = the starter copy's fingerprint) until the Desk has a record, so a reload never turns
    // the starter data, or work Chris hasn't chosen to save as the Desk, into a silent create. cleanStart: what opened is a copy saved
    // elsewhere (the artifact's storage), not unsaved work.
    if (o.fresh) { try { st && st.setItem(FRESH, h(first)); } catch (e) {} }
    const seed = o.fresh ? h(first) : get(FRESH), fresh = !!seed && !(valid && meta.id);
    let state = 'starting', why = '', running = null, again = false, bad = 0, allowCreate = false;
    function persist(text) {   // only while lc.state holds exactly this Desk's content, so a tab never pairs its base with another tab's state
      try { if (me.id) { me.moved = false; if (st) st.removeItem(FRESH); } if (st && st.getItem('lc.state') === text) st.setItem(META, JSON.stringify({ listing: me.listing, id: me.id, base: me.base, ack: me.ack, sent: me.sent, op: me.op, moved: me.moved, hash: h(text) })); } catch (e) {}
    }
    const mineIn = () => (o.waiting() || []).filter(x => x.label === LABEL);
    // The listing is checked on every pass, never trusted from an earlier one or a reload (Codex 7369159584): the Listings row whose Desk
    // link is this Desk, exactly one. The engine checks the same at the moment of each save (the step carries this Desk's address), so a
    // save queued before a relink is refused, never written to the old listing. If the link moved, what this Desk has is backed up (read
    // back) before anything else; the Desk then opens the new listing's saved state, or, if it has none, asks before saving anything there.
    async function listingId(q) {
      const want = normUrl(o.deskUrl); if (!want || want.indexOf('http') !== 0) { state = 'unlinked'; why = 'this Desk was built without its own address'; o.notify({ kind: 'unlinked', why }); return null; }
      const all = await o.read('listing'), hits = all.filter(r => !r.held && normUrl(r.fields.desk) === want);
      if (all.some(r => r.held)) { state = 'held'; why = 'a listing is held by a save that stopped part way'; o.notify({ kind: 'held' }); return null; }
      const now = hits.length === 1 ? hits[0].id : null;
      if (me.listing && now !== me.listing) {   // relinked, or the link is gone or doubled
        const k = backup(o.body()); if (!k) { state = 'paused'; why = 'the Desk link moved, and I couldn’t keep a backup of this Desk on this device'; o.notify({ kind: 'nobackup' }); return null; }
        const from = me.listing; Object.assign(me, { listing: null, id: null, base: 0, ack: null, sent: null, op: null, moved: Date.now() }); allowCreate = false; persist(o.body());   // an earlier "Save this as the Desk" was for the old listing
        o.notify({ kind: 'relinked', key: k, from, to: now });
      }
      // saves queued for the old listing, now settled (refused by the engine): their content is in the backup. Never one made since.
      if (me.moved) for (const c of (q || []).filter(x => x.state !== 'pending' && x.state !== 'claimed' && x.state !== 'sending' && Number(x.at) < Number(me.moved))) await o.forget(c.id);
      if (!now) { state = 'unlinked'; why = hits.length ? 'two listings point to this Desk' : 'no listing points to this Desk now'; o.notify({ kind: 'unlinked', why }); return null; }
      return (me.listing = now);
    }
    const backup = text => keepBackup(st, text);
    function adoptRemote(rec) { o.adopt(rec.fields.body); me.id = rec.id; me.base = rec.revision; me.ack = h(o.body()); me.sent = null; persist(o.body()); }
    async function conflictWith(rec, text) {   // back up, confirm, then load the newer one and offer mine back
      const k = backup(text);
      if (!k) { state = 'paused'; why = 'couldn’t keep a backup on this device, so the newer version wasn’t loaded'; o.notify({ kind: 'nobackup' }); return false; }
      adoptRemote(rec); o.notify({ kind: 'restore', key: k }); return true;
    }
    async function pass() {
      // 1. a Desk save still on its way: never a second one behind it
      const q = mineIn(), live = q.filter(x => x.state === 'pending' || x.state === 'claimed' || x.state === 'sending');
      if (live.length) {   // waiting on its answer; if the record is held by a stopped save, say so (the change stays here and goes later)
        state = 'sending';
        if (me.listing && me.id) { const r0 = (await o.read('deskState', { listing: me.listing }))[0]; if (r0 && r0.held) { state = 'held'; why = r0.reason || ''; o.notify({ kind: 'held' }); } }
        return;
      }
      if (me.op && o.status) {   // our save left the queue: its own receipt says which revision it made (never today's view of the record)
        const st0 = await o.status(me.op).catch(() => null), k0 = st0 && st0.ok && st0.receipt && (st0.receipt.records || []).find(x => x.entity === 'deskState');
        // Never step back: a receipt for an older revision than the one this Desk already shows changes nothing here (Codex, homes#2
        // 7367570653). What the Desk shows, and any change not sent yet, stay as they are; the next read decides what is newer.
        if (k0 && me.sent && !(me.id === k0.id && Number(k0.revision) < Number(me.base))) { me.id = k0.id; me.base = k0.revision; me.ack = me.sent; me.sent = null; }
        if (st0 && (st0.known === false || st0.ok || st0.receipt || (st0.known && !q.some(x => x.op === me.op)))) { me.op = null; persist(o.body()); }
      }
      const lid = await listingId(q); if (!lid) return;
      const q2 = mineIn(), stuck = q2.filter(x => x.state !== 'conflict');
      if (stuck.length) { state = 'paused'; why = 'a Desk save needs a look';   // refused or sealed under another sign-in: Durable's bar shows it to Chris
        const rf = stuck.find(x => x.state === 'refused'); if (rf) o.notify({ kind: 'refused', why: rf.reason || 'turned down' }); return; }   // and the Desk says why, plainly
      const recs = await o.read('deskState', { listing: lid });
      if (recs.length > 1) { state = 'paused'; why = 'two Desk states for this listing'; o.notify({ kind: 'duplicate' }); return; }
      const rec = recs[0] || null, text = o.body();
      if (rec && rec.held) { state = 'held'; why = rec.reason || ''; o.notify({ kind: 'held' }); return; }   // kept here; nothing is sent over it until it's finished or closed
      if (rec && rec.corrupt) { state = 'paused'; why = 'the saved Desk state is damaged (' + rec.corrupt + ')'; o.notify({ kind: 'corrupt' }); return; }
      if (rec && me.sent && h(rec.fields.body) === me.sent) { me.id = rec.id; me.base = rec.revision; me.ack = me.sent; me.sent = null; persist(text); }   // our own save landed while we weren't looking
      const clean = me.ack != null && h(text) === me.ack;
      for (const c of q2) {   // a Desk save the engine turned down because the Sheet had moved on (answered now, or in the background)
        if (rec && rec.fields.body !== text && !clean) { if (!(await conflictWith(rec, text))) return; await o.forget(c.id); state = 'synced'; return; }
        await o.forget(c.id);   // nothing of ours would be lost: the same content, or nothing unsaved here
      }
      if (rec && me.moved && !me.id) {   // the new listing's Desk: opened, and what this Desk has now is backed up first (edits since the move too)
        const k = rec.fields.body === text ? 'same' : backup(text); if (!k) { state = 'paused'; why = 'couldn’t keep a backup on this device, so the new listing’s Desk wasn’t loaded'; o.notify({ kind: 'nobackup' }); return; }
        adoptRemote(rec); o.notify({ kind: 'relinked', key: k === 'same' ? null : k, to: lid, opened: true }); state = 'synced'; return; }
      if (!rec && me.moved && !allowCreate) { state = 'local'; why = 'the Desk link moved to a listing with no saved Desk yet'; o.notify({ kind: 'firstsave' }); return; }   // never moved over on its own
      if (!rec && fresh && !me.id && !allowCreate) {   // nothing saved anywhere yet: starter data never goes out on its own
        if (h(text) === seed) { state = 'local'; why = 'nothing saved yet: this Desk is still the starter copy'; return; }   // never "synced": nothing is saved anywhere
        state = 'local'; why = 'this Desk has no saved copy yet'; o.notify({ kind: 'firstsave' }); return;   // Chris chooses: "Save this as the Desk"
      }
      if (!rec) { if (me.id) { state = 'paused'; why = 'the saved Desk state is missing'; o.notify({ kind: 'missing' }); return; } return send({ entity: 'deskState', changes: { listing: lid, body: text }, links: { listing: lid }, desk: o.deskUrl }, text); }
      if (rec.fields.body === text) { me.id = rec.id; me.base = rec.revision; me.ack = h(text); me.sent = null; persist(text); state = 'synced'; return; }
      if (me.id === rec.id && rec.revision === me.base) { if (clean) { state = 'synced'; return; } return send({ entity: 'deskState', id: rec.id, base: rec.revision, changes: { body: text }, desk: o.deskUrl }, text); }
      if (clean) { adoptRemote(rec); o.notify({ kind: 'loaded' }); state = 'synced'; return; }   // nothing of ours unsaved: just open the newer one
      await conflictWith(rec, text); state = state === 'paused' ? state : 'synced';
    }
    async function send(step, text) {
      if (partsOf(text) > CELLS) { state = 'paused'; why = 'the Desk is too big to save to the Sheet (it needs ' + partsOf(text) + ' of the ' + CELLS + ' cells a Desk state may use)'; o.notify({ kind: 'toobig' }); return; }
      me.sent = h(text); persist(text); state = 'sending';
      try {
        const r = await o.save({ steps: [step], label: LABEL });
        const k = (r.records || []).find(x => x.entity === 'deskState') || (r.receipt && (r.receipt.records || []).find(x => x.entity === 'deskState'));
        const older = k && me.id === k.id && Number(k.revision) < Number(me.base);   // a replay of an older commit never steps this Desk back
        if (k && !older) { me.id = k.id; me.base = k.revision; me.ack = me.sent; me.sent = null; }   // a replay answers asCommitted: the revision this save made
        me.op = null; persist(o.body());
        state = 'synced';
      } catch (e) {
        if (e && e.conflict) { me.sent = null; persist(o.body()); again = true; return; }   // not saved: handled on the next pass (backup first, then the newer version)
        state = e && e.queued ? 'sending' : 'paused'; why = (e && e.message) || 'not saved';   // kept: Durable sends the same operation again
        if (state === 'paused' && !(e && e.held)) { me.sent = null; allowCreate = false; persist(o.body()); o.notify({ kind: 'refused', why }); }   // turned down (e.g. what the mailbox may change): said plainly, never retried on its own
        if (e && e.queued && e.op) { me.op = e.op; persist(o.body()); }   // this Desk's own operation (never another tab's): its receipt can be asked for later, even after a reload
      }
    }
    function sync() {   // one pass at a time; a change made during a pass is picked up by the pass right after it (never dropped)
      if (running) { again = true; return running; }
      running = (async () => { do { again = false; try { await pass(); } catch (e) { state = 'offline'; why = (e && e.message) || ''; } } while (again && state !== 'paused' && state !== 'held');
        // say so when the Desk hasn't reached the Sheet for two passes running (once per stretch), so it never looks saved everywhere when it
        // isn't; only where something really retries (Rule 2): paused and local say their own words (refused, toobig, firstsave, ...)
        if (state === 'offline' || state === 'held' || state === 'sending') { if (++bad === 2) o.notify({ kind: 'stuck', why }); } else bad = 0; })()
        .finally(() => { running = null; });
      return running;
    }
    function restore(key) {   // Chris chose "Restore mine": his backed-up state goes on top of the newer version (saved with its revision)
      const text = get(key); if (!text) return false; o.adopt(text); persist(o.body()); sync(); return true;
    }
    function createNow() { allowCreate = true; return sync(); }   // Chris chose to save this Desk as the listing's first Desk state
    return { sync, persist, restore, createNow, status: () => ({ state, why, listing: me.listing, id: me.id, base: me.base }), _me: me };
  }
  // A backup of a Desk state about to be replaced: kept on this device and read back (null unless it is really there). The newest
  // KEEP backups stay; an older one goes only once three newer ones are safely stored, so the device never fills up and stops saving.
  const KEEP = 3; let bseq = 0;
  function keepBackup(st, text) {   // keys sort by time: lc.desk.backup.<ms, 15 digits>.<sequence>
    if (!st) return null; const k = BACK + String(Date.now()).padStart(15, '0') + '.' + String(++bseq).padStart(6, '0');
    try { st.setItem(k, text); if (st.getItem(k) !== text) return null; } catch (e) { return null; }
    try { const all = []; for (let i = 0; i < st.length; i++) { const x = st.key(i); if (x && x.indexOf(BACK) === 0) all.push(x); }
      all.sort().slice(0, Math.max(0, all.length - KEEP)).forEach(x => st.removeItem(x)); } catch (e) {}
    return k;
  }
  return { create, engineReader, sheetReader, mailbox, hasMailbox, mailboxAgent, keepBackup, hash: h, LABEL, _bigBody: bigBody };
})();
if (typeof module !== 'undefined') module.exports = DeskState;
