/* ---------- Photos are in Drive: the sellers' gallery and their portal, one status everywhere (source/app/src/preview.js) ----------
   Shared by the Office and the Desk (CLAUDE.md rule 19: the Office gets it injected by inject_sites.py, the Desk by build.py), so both
   always say the same thing. It reads only the Sheet: the listing's Listings row ("Photos folder", "Floor plan required", "Gallery"),
   that listing's one "Preview jobs" row (key preview|<Listing ID>|<folder id>), the engine's "Photo folders" row, and the listing's Sellers
   row (slimmed: code, home, page, access, listing id, and whether the names and emails are there; never the names, phone or emails: the
   sellers' names and phone come from the engine on each open, in opts.contacts, and are never stored). A listing is found by its stable
   Listing ID, or by its full street address only when exactly one live row has it: two matches are refused, never guessed. Columns are read by
   header. Each fact has one home: the gallery's state is the job row; its live link is the listing's Gallery cell (written only once
   Live); the portal's access is the Sellers row. Nothing here keeps its own copy, and nothing here sends anything.
   Engine side: source/apps-script/Code.gs (photosIn_, galleryApprove_, portalSellers_, portalAccess_, previewTick_).
   Builder: source/playbooks/listing-launch.md ("Photos are in Drive"). */
var PreviewKit = (function () {
  'use strict';
  // Same order as PREVIEW_HEADERS in Code.gs (source/checks/test_preview_status.js holds them equal)
  var HEADERS = ['Key', 'Home', 'Folder', 'State', 'Reason', 'Queued', 'Updated', 'Tries', 'Photos', 'Floor plans', 'Other', 'Newest change', 'Manifest', 'Review', 'Note', 'Floor plan required', 'Folder name', 'Gallery', 'Included', 'Approved', 'Portal', 'Portal reason', 'Access approved', 'Listing ID', 'Generation', 'Lease', 'Lease until', 'Held', 'Private check', 'Approved gen', 'Commit', 'Published gen'];
  var FORWARD = 'Anyone who receives this link can open and forward it. No sign-in.';
  var EMAIL_SUBJECT = 'Your home photos are in';
  var PORTAL_NEEDS = 'Needs the sellers’ names and emails';   // = PORTAL_NEEDS in Code.gs
  var PORTAL = 'https://homes.ranchpnw.com/sellers';
  var EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/;
  function hk(s) { var m = String(s || '').toLowerCase().replace(/street/g, 'st').replace(/[^a-z0-9 ]/g, ' ').match(/^\s*(\d+)\s+(\S+)(?:\s+(\S+))?/); return m ? m.slice(1).filter(Boolean).join(' ') : ''; }   // = homeKey_ in Code.gs
  function folderId(s) { var t = String(s == null ? '' : s).trim(), m = /\/folders\/([A-Za-z0-9_-]{10,})/.exec(t) || /[?&]id=([A-Za-z0-9_-]{10,})/.exec(t) || /^([A-Za-z0-9_-]{10,})$/.exec(t); return m ? m[1] : ''; }   // = folderId_
  function yes(v) { return /^(yes|y|true|required)$/i.test(String(v == null ? '' : v).trim()); }
  function table(rows) {   // a tab read WITH its header row -> one object per row, by header
    if (!rows || !rows.length) return [];
    var h = rows[0].map(function (x) { return String(x == null ? '' : x).trim(); });
    return rows.slice(1).map(function (r, i) { var o = { _row: i + 2 }; h.forEach(function (k, j) { if (k) o[k] = r[j] == null ? '' : String(r[j]); }); return o; });
  }
  var W = { street: 'st', avenue: 'ave', road: 'rd', drive: 'dr', lane: 'ln', place: 'pl', court: 'ct', boulevard: 'blvd', north: 'n', south: 's', east: 'e', west: 'w',
    northeast: 'ne', northwest: 'nw', southeast: 'se', southwest: 'sw', apartment: 'unit', apt: 'unit', suite: 'unit', ste: 'unit', no: 'unit' };
  function sk(s) {   // = streetKey_ in Code.gs: the full street address with its unit, in one spelling
    var p = String(s || '').split(','), u = p[1] && /^\s*(#|unit\b|apt\b|apartment\b|suite\b|ste\b)/i.test(p[1]) ? ' ' + p[1] : '';
    var t = (p[0] + u).toLowerCase().replace(/#\s*/g, ' unit ').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(function (w) { return W[w] || w; });
    for (var i = 0; i < t.length - 1; i++) if (t[i] === 'unit' && t[i + 1] === 'unit') t.splice(i, 1);
    return /^\d/.test(t[0] || '') ? t.join(' ') : '';
  }
  // The listing a screen is showing: by its Listing ID when the screen has it, else the one live row with this full street address.
  // Two live rows with the same address (or the same id) give { ambiguous: true }: the screens say so and offer nothing to tap.
  function listing(listRows, address, id) {
    var rows = table(listRows).filter(function (r) { return r.Address && !/^removed$/i.test(String(r.Status || '').trim()); });
    var m = id ? rows.filter(function (r) { return r['Listing ID'] === id; }) : sk(address) ? rows.filter(function (r) { return sk(r.Address) === sk(address); }) : [];
    if (m.length > 1) return { ambiguous: true, Address: String(address || '') };
    return m[0] || null;
  }
  function keyOf(listingId, fid) { return 'preview|' + (listingId || 'none') + '|' + (fid || 'none'); }
  function nextCheck(now) {   // the hourly check runs at :19 past the hour
    var d = new Date(now); if (d.getMinutes() >= 19) d.setHours(d.getHours() + 1); d.setMinutes(19, 0, 0);
    return (d.getHours() % 12 || 12) + ':19';
  }
  function plural(n, w) { n = Number(n) || 0; return n + ' ' + w + (n === 1 ? '' : 's'); }
  function counts(photos, plans, required) {
    var p = [plural(photos, 'photo')];
    if (Number(plans)) p.push(plural(plans, 'floor plan')); else if (!required) p.push('No floor plan for this listing');
    return p.join(' · ');
  }
  // The Sellers tab, slimmed for the screens and their storage: the same rows in the same places, with Code, Home, Page, Access, Ready
  // (the names and valid emails are there) and Listing ID. Every column is found by its header, so one added later (Chris's "Phone")
  // moves nothing. No names, phone or emails: those never reach the browser's storage. No "Access" column yet = every portal open.
  function sellerSlim(rows) {
    var SLIM = ['Code', 'Home', 'Page', 'Access', 'Ready', 'Listing ID'];
    if (!rows || !rows.length) return [SLIM];
    var h = rows[0].map(function (x) { return String(x == null ? '' : x).trim(); });
    if (h.join('|') === SLIM.join('|')) return rows;
    var at = function (n, d) { var i = h.indexOf(n); return i < 0 ? d : i; }, c = at('Code', 0), n = at('Sellers', 1), ho = at('Home', 2), pg = at('Page', 3), em = at('Emails', 8), ac = h.indexOf('Access'), li = h.indexOf('Listing ID');
    return [SLIM].concat(rows.slice(1).map(function (r) {
      var mails = String(r[em] == null ? '' : r[em]).split(/[,;\s]+/).filter(Boolean);
      return [String(r[c] || ''), String(r[ho] || ''), String(r[pg] || ''), ac < 0 ? 'On' : String(r[ac] || ''), String(r[n] || '').trim() && mails.length && mails.every(function (e) { return EMAIL.test(e); }) ? 'Yes' : '',
        li < 0 ? '' : String(r[li] == null ? '' : r[li]).trim()];
    }));
  }
  // The listing's one Sellers row, as the engine finds it (sellerRowOf_): its Listing ID, else the one unlinked row with exactly this
  // street address. Two candidates, or none: no row (the portal state then comes from the job row, where the engine wrote the reason).
  function sellerOf(sellerRows, L) {
    var rows = table(sellerSlim(sellerRows)), mine = rows.filter(function (r) { return L['Listing ID'] && r['Listing ID'] === L['Listing ID']; });
    if (mine.length) return mine.length === 1 ? mine[0] : null;
    var exact = rows.filter(function (r) { return !r['Listing ID'] && r.Home && sk(r.Home) === sk(L.Address); });
    return exact.length === 1 ? exact[0] : null;
  }
  function contactOf(contacts, L, seller) {   // the names and phone from the engine (opts.contacts), for the same row the engine would use
    var c = (contacts || []).filter(function (x) { return L['Listing ID'] && x.id === L['Listing ID']; });
    if (!c.length && seller) c = (contacts || []).filter(function (x) { return !x.id && sk(x.home) === sk(L.Address); });
    return c.length === 1 ? c[0] : null;
  }
  // The sellers' names and phone, read from the raw Sellers tab when the screen opens (with Chris's key) and kept only in the page's memory:
  // the Office and the Desk both use this, and neither ever writes it to the browser's storage.
  function contacts(raw) {
    var h = (raw && raw[0] || []).map(function (x) { return String(x == null ? '' : x).trim(); }), at = function (n, d) { var i = h.indexOf(n); return i < 0 ? d : i; };
    var n = at('Sellers', 1), ho = at('Home', 2), ph = h.indexOf('Phone'), li = h.indexOf('Listing ID');
    return (raw || []).slice(1).map(function (r) { return { id: li < 0 ? '' : String(r[li] == null ? '' : r[li]).trim(), home: String(r[ho] || ''), names: String(r[n] || '').trim(), phone: ph < 0 ? '' : String(r[ph] == null ? '' : r[ph]).trim() }; })
      .filter(function (c) { return c.names || c.phone; });
  }
  function included(job) { try { var a = JSON.parse(String(job && job.Included || '[]')); return Array.isArray(a) ? a.map(function (x) { return x && typeof x === 'object' ? x.slug : x; }).filter(Boolean) : []; } catch (e) { return []; } }
  function shortName(s) { var m = /^(\d{1,3})-/.exec(s); return m ? m[1] : String(s).replace(/-/g, ' '); }

  // The portal: Queued · Ready for review (code shown to Chris) · Access on · Blocked (reason + Retry)
  function portal(job, seller, opts, who) {
    var base = (opts && opts.portal) || PORTAL, p = { canAccess: false, canRetry: false, code: '', link: '', names: who ? who.names || '' : '', phone: who ? who.phone || '' : '',
      tel: who ? String(who.phone || '').replace(/[^\d+]/g, '').replace(/^1?(\d{10})$/, '+1$1') : '' };   // Chris's eyes only, never stored
    if (seller && seller.Code && seller.Ready === 'Yes') {
      p.code = seller.Code;
      if (/^on$/i.test(seller.Access)) { p.state = 'on'; p.text = 'Access on'; p.link = base + '#code=' + encodeURIComponent(seller.Code); p.detail = job && job['Access approved'] ? 'Turned on by ' + job['Access approved'] : ''; }
      else { p.state = 'ready'; p.text = 'Ready for review · code ' + seller.Code; p.detail = 'Closed to the sellers until you turn access on.'; p.canAccess = true; }
      return p;
    }
    if (!job) { p.state = 'none'; p.text = 'Not prepared yet'; p.detail = 'Photos are in Drive prepares it with the gallery.'; return p; }
    if (/^queued$/i.test(job.Portal) || (!job.Portal && /^queued$/i.test(job.State))) { p.state = 'queued'; p.text = 'Queued'; p.detail = 'Your engine prepares it within 15 minutes.'; return p; }
    p.state = 'blocked'; p.reason = job['Portal reason'] || PORTAL_NEEDS; p.text = 'Blocked: ' + p.reason; p.canRetry = true; p.needsPeople = p.reason === PORTAL_NEEDS; return p;
  }

  // Everything a screen needs for one listing. Gallery state: none | linked | queued | building | ready | publishing | live | blocked
  // (blocked with unlinked: true is a published gallery the listing doesn't link yet: "Published, not linked", nothing to tap)
  function status(listRows, jobRows, folderRows, address, now, sellerRows, opts) {
    var L = listing(listRows, address, opts && opts.id); if (!L) return null;
    if (L.ambiguous) return { state: 'blocked', ambiguous: true, address: L.Address, text: 'Blocked: two listings match this address', reason: 'Two listings match this address. Mark the old one Removed', detail: '', canTap: false, canRetry: false, canPublish: false,
      portal: { state: 'blocked', text: 'Blocked: two listings match this address', canAccess: false, canRetry: false, code: '', link: '' }, email: null };
    now = now || Date.now();
    var lid = L['Listing ID'] || '', fid = folderId(L['Photos folder']), required = yes(L['Floor plan required']), key = keyOf(lid, fid);
    var job = lid ? table(jobRows).filter(function (j) { return j.Key === key; }).pop() || null : null;
    var f = fid && lid ? table(folderRows).filter(function (r) { return r['Listing ID'] === lid && r.Folder === fid; }).pop() || null : null;
    var st = job ? String(job.State || '').toLowerCase() : '';
    var o = { key: key, id: lid, gen: job ? Number(job.Generation) || 0 : 0, address: L.Address, folder: fid, folderRaw: String(L['Photos folder'] || ''), required: required, job: job,
      folderName: (job && job['Folder name']) || (f && f.Name) || '', url: (job && job.Review) || '', review: (job && job.Review) || '',
      galleryUrl: (job && job.Gallery) || L.Gallery || '', live: String(L.Gallery || ''), canTap: true, canRetry: false, canPublish: false, suggest: '' };
    var c = job ? counts(job.Photos, job['Floor plans'], required) : '';
    if (st === 'queued') {
      o.state = 'queued'; o.text = 'Queued · next check ' + nextCheck(now);
      o.detail = String(job.Manifest || '').trim() ? c : 'Counting the photos in the folder';
    } else if (st === 'building') { o.state = 'building'; o.text = 'Building'; o.detail = c; }
    else if (st === 'ready' && o.review && o.galleryUrl) { o.state = 'ready'; o.text = 'Ready for review'; o.detail = [c, job.Note].filter(Boolean).join(' · '); o.canPublish = /^passed/i.test(job['Private check'] || '');
      if (!o.canPublish) o.detail = [o.detail, 'Waiting on the review copy’s privacy check'].filter(Boolean).join(' · '); }
    else if (st === 'publishing' || st === 'pushing') { o.state = 'publishing'; o.text = 'Approved, publishing'; o.detail = [c, job.Approved ? 'Approved by ' + job.Approved : ''].filter(Boolean).join(' · '); }
    else if (st === 'live' && o.live) { o.state = 'live'; o.text = 'Live'; o.detail = [c, job.Approved ? 'Approved by ' + job.Approved : ''].filter(Boolean).join(' · '); }
    else if (st === 'unlinked') {   // published, but the listing doesn't carry the link: its own exception, never "Live". Fixing the listing links it; Retry would only rebuild
      o.state = 'blocked'; o.unlinked = true; o.reason = String(job.Reason || '') || 'The link isn’t on the listing'; o.text = 'Published, not linked: ' + o.reason; o.canRetry = false;
      o.detail = [c, job.Approved ? 'Approved by ' + job.Approved : ''].filter(Boolean).join(' · '); }
    else if (st === 'blocked' || st === 'ready' || st === 'live') { o.state = 'blocked'; o.reason = String(job.Reason || '') || (st === 'live' ? 'The live link isn’t on the listing yet' : 'The review copy is missing'); o.text = 'Blocked: ' + o.reason; o.canRetry = true; o.detail = job.Photos !== '' && job.Photos != null ? c : ''; }
    else if (fid) { o.state = 'linked'; o.text = 'Folder linked'; o.detail = f ? (f.Name ? f.Name + ' · ' : '') + counts(f.Photos, f['Floor plans'], required) : 'Tap Photos are in Drive when the upload is done'; }
    else { o.state = 'none'; o.text = 'No Drive folder linked'; o.detail = 'Paste the photos folder link, then tap Photos are in Drive'; }
    // Another folder's gallery for this listing that was published but never linked (the listing was relinked meanwhile) stays in sight
    var stray = lid ? table(jobRows).filter(function (j) { return j['Listing ID'] === lid && j.Key !== key && /^unlinked$/i.test(String(j.State || '')); }) : [];
    if (stray.length) o.detail = [o.detail, 'A gallery for another folder was published but isn’t linked: link that folder again, or tap Photos are in Drive for this one'].filter(Boolean).join(' · ');
    // What will be shared: shown with Ready for review (and kept while it publishes and once it's live)
    var inc = included(job);
    if (job && inc.length && /^(ready|publishing|live)$/.test(o.state)) {
      var hj = []; try { hj = JSON.parse(job.Held || '[]'); } catch (e) { hj = []; }
      var held = (Array.isArray(hj) && hj.length) || (String(job.Note || '').match(/^(\d+) held back/) || [])[1];
      var pl = inc.filter(function (x) { return /floor-?plans?/.test(x); }).length;   // the gallery's own count: held-back and skipped photos aren't in it
      o.share = { photos: inc.length - pl, plans: pl, list: inc, names: inc.map(shortName),
        held: held ? plural(held, 'photo') + ' held back for your OK (not in the gallery)' : 'Nothing held back', warning: FORWARD, url: o.galleryUrl };
    }
    // Drive has no "upload finished" event: the engine marks a folder that held still for two looks 15+ minutes apart. A suggestion only.
    if (f && yes(f['Looks finished']) && !o.unlinked && o.state !== 'queued' && o.state !== 'building' && o.state !== 'publishing'
      && (!job || (o.state === 'blocked' && /changed since|no photos|not found/i.test(o.reason)) || (o.state !== 'blocked' && (Number(job.Photos) !== Number(f.Photos) || Number(job['Floor plans']) !== Number(f['Floor plans']))))) {
      var since = Number(f['Unchanged since (ms)']) || 0, mins = since ? Math.max(15, Math.round((now - since) / 60000)) : 15;
      o.suggest = 'Looks finished: ' + plural(f.Photos, 'photo') + ', no change in ' + mins + ' min. Tap ' + (o.state === 'blocked' ? 'Retry' : 'Photos are in Drive');
    }
    var seller = sellerOf(sellerRows, L);
    o.portal = portal(job, seller, opts, contactOf(opts && opts.contacts, L, seller));
    o.email = email(o, opts && opts.agent);
    return o;
  }
  // The sellers' "photo preview" email (Chris, Dec 3, 2026): prepared with the gallery and the portal for Chris to review. It is never
  // sent or saved as a draft by the system: Chris reads it (and may add a paragraph for this listing before the sign-off), and only once
  // the gallery is live does the screen offer to open it in his own email, where he picks the recipients and sends it himself (rule 1).
  // One per listing, worked out from the listing's own state, so a second tap or a Retry can never make a second one.
  function firstNames(names) {
    var parts = String(names || '').trim().split(/\s*(?:,|&|\band\b)\s*/i).filter(Boolean);
    var firsts = parts.map(function (p) { return p.split(/\s+/)[0]; }).filter(Boolean);
    return firsts.length > 1 ? firsts.slice(0, -1).join(', ') + ' and ' + firsts[firsts.length - 1] : (firsts[0] || '');
  }
  function email(o, agent) {
    var first = firstNames(o.portal && o.portal.names), url = o.galleryUrl, me = String(agent || '').trim().split(/\s+/)[0];
    if (!first || !url || !me || !/^(ready|publishing|live)$/.test(o.state)) return null;
    var link = url + '#for=' + encodeURIComponent(first);
    var body = ['Hi ' + first + ',', 'The photos are in, and they look great! I put together a preview so you can take a first look.',
      'View your photo preview\n' + link, 'I’ll send you the full listing page when it’s ready to share.', me].join('\n\n');
    return { subject: EMAIL_SUBJECT, first: first, link: link, body: body, canOpen: o.state === 'live',
      note: o.state === 'live' ? 'Add a line for this listing before your name if you like. It opens in your email; you choose who it goes to and send it.' : 'Ready to send once the gallery is live.' };
  }
  // Where the engine can't be reached (claude.ai), the page queues the request on the same row the engine would: same key, Tries + 1,
  // no manifest yet. The engine counts the folder and prepares the portal on its next pass (every 15 minutes); only then is it built.
  // Like the engine, the request moves the generation on and clears the lease, the review and any approval, so nothing older can land.
  function request(listRows, jobRows, address, stamp, id) {
    var L = listing(listRows, address, id); if (!L || L.ambiguous) return null;
    if (!L['Listing ID']) return { error: 'This listing has no id yet. Open the Office once on office.ranchpnw.com (or wait 15 minutes), then tap again.' };
    var fid = folderId(L['Photos folder']), key = keyOf(L['Listing ID'], fid), j = table(jobRows).filter(function (r) { return r.Key === key; }).pop() || {};
    if (/^pushing$/i.test(j.State || '')) return { error: Number(j['Lease until']) > Date.now() ? 'Publishing right now. Tap again in a minute.' : 'Checking whether the last publication went through. Tap again after the next gallery run.' };   // the engine's words
    var o = { Key: key, Home: L.Address, Folder: fid, State: 'Queued', Queued: stamp, Updated: stamp, Tries: (Number(j.Tries) || 0) + 1,
      'Floor plan required': yes(L['Floor plan required']) ? 'Yes' : 'No', 'Folder name': j['Folder name'] || '', Gallery: j.Gallery || '', Portal: 'Queued', 'Access approved': j['Access approved'] || '',
      'Listing ID': L['Listing ID'], Generation: (Number(j.Generation) || 0) + 1, 'Published gen': j['Published gen'] || '' };
    return { key: key, row: j._row || 0, values: HEADERS.map(function (h) { return o[h] == null ? '' : o[h]; }) };
  }
  // Chris's "Publish gallery" where the engine can't be reached: the same cells the engine writes (galleryApprove_), on the same row
  // It approves only the generation Chris was shown (gen); the engine's worker publishes only when Approved gen is still the current one.
  function approve(listRows, jobRows, address, by, stamp, gen, id) {
    var s = status(listRows, jobRows, [], address, Date.now(), [], { id: id }); if (!s || s.ambiguous) return { error: 'Listing not found' };
    if (!s.job || !s.canPublish) return { error: 'The gallery isn’t ready for review, so there’s nothing to publish yet.' };
    if (Number(gen) !== s.gen) return { error: 'The gallery changed since this screen loaded. Look at the new review copy, then publish.' };
    return { row: s.job._row, cells: { State: 'Publishing', Reason: '', Updated: stamp, Approved: (by || 'Office') + ' · ' + stamp, 'Approved gen': s.gen } };
  }
  // Chris's "Enable seller access" where the engine can't be reached: the Sellers row's Access cell (raw rows, with their header)
  function access(sellerRawRows, listRows, address, id) {
    var L = listing(listRows, address, id); if (!L || L.ambiguous) return { error: 'Listing not found' };
    var raw = sellerRawRows || [], h = (raw[0] || []).map(function (x) { return String(x == null ? '' : x).trim(); }), s = sellerOf(raw, L);
    if (!s || !s.Code || s.Ready !== 'Yes') return { error: 'The portal isn’t ready yet: it needs the sellers’ names and emails.' };
    var col = h.indexOf('Access'); return { row: s._row, col: col < 0 ? h.length : col, header: col < 0, value: 'On' };
  }
  function col(i) { var t = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) t = String.fromCharCode(65 + (i - 1) % 26) + t; return t; }   // 0 -> A, 26 -> AA
  return { HEADERS: HEADERS, FORWARD: FORWARD, PORTAL_NEEDS: PORTAL_NEEDS, hk: hk, sk: sk, folderId: folderId, table: table, listing: listing, keyOf: keyOf, nextCheck: nextCheck,
    status: status, request: request, email: email, firstNames: firstNames, EMAIL_SUBJECT: EMAIL_SUBJECT, approve: approve, access: access, sellerSlim: sellerSlim, contacts: contacts, col: col };
})();
if (typeof module !== 'undefined') module.exports = PreviewKit;
