/* ---------- Photos are in Drive: the sellers' private photo preview, one status everywhere (source/app/src/preview.js) ----------
   Shared by the Office and the Desk (CLAUDE.md rule 19: the Office gets it injected by inject_sites.py, the Desk by build.py), so both
   always say the same thing. It reads only the Sheet: the listing's Listings row ("Photos folder", "Floor plan required", "Preview"),
   that home's one "Preview jobs" row (key preview|<home key>|<folder id>) and the engine's "Photo folders" row. Columns are read by
   header. The job row is the one home for the state; nothing here keeps its own copy, and nothing here sends anything.
   Engine side: source/apps-script/Code.gs (photosIn_, previewTick_). Builder: source/playbooks/listing-launch.md. */
var PreviewKit = (function () {
  'use strict';
  // Same order as PREVIEW_HEADERS in Code.gs (source/checks/test_preview_status.js holds them equal)
  var HEADERS = ['Key', 'Home', 'Folder', 'State', 'Reason', 'Queued', 'Updated', 'Tries', 'Photos', 'Floor plans', 'Other', 'Newest change', 'Manifest', 'Preview', 'Note', 'Floor plan required', 'Folder name'];
  function hk(s) { var m = String(s || '').toLowerCase().replace(/street/g, 'st').replace(/[^a-z0-9 ]/g, ' ').match(/^\s*(\d+)\s+(\S+)(?:\s+(\S+))?/); return m ? m.slice(1).filter(Boolean).join(' ') : ''; }   // = homeKey_ in Code.gs
  function folderId(s) { var t = String(s == null ? '' : s).trim(), m = /\/folders\/([A-Za-z0-9_-]{10,})/.exec(t) || /[?&]id=([A-Za-z0-9_-]{10,})/.exec(t) || /^([A-Za-z0-9_-]{10,})$/.exec(t); return m ? m[1] : ''; }   // = folderId_
  function yes(v) { return /^(yes|y|true|required)$/i.test(String(v == null ? '' : v).trim()); }
  function table(rows) {   // a tab read WITH its header row -> one object per row, by header
    if (!rows || !rows.length) return [];
    var h = rows[0].map(function (x) { return String(x == null ? '' : x).trim(); });
    return rows.slice(1).map(function (r, i) { var o = { _row: i + 2 }; h.forEach(function (k, j) { if (k) o[k] = r[j] == null ? '' : String(r[j]); }); return o; });
  }
  function listing(listRows, address) {   // the last live row for the home, as the Office's listings() reads it
    var k = hk(address); if (!k) return null;
    return table(listRows).filter(function (r) { return r.Address && hk(r.Address) === k && !/^removed$/i.test(String(r.Status || '').trim()); }).pop() || null;
  }
  function keyOf(address, fid) { return 'preview|' + hk(address) + '|' + (fid || 'none'); }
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
  // Everything a screen needs for one listing. state: none | linked | queued | building | ready | blocked
  function status(listRows, jobRows, folderRows, address, now) {
    var L = listing(listRows, address); if (!L) return null;
    now = now || Date.now();
    var fid = folderId(L['Photos folder']), required = yes(L['Floor plan required']), key = keyOf(L.Address, fid);
    var job = table(jobRows).filter(function (j) { return j.Key === key; }).pop() || null;
    var f = fid ? table(folderRows).filter(function (r) { return hk(r.Home) === hk(L.Address) && r.Folder === fid; }).pop() || null : null;
    var st = job ? String(job.State || '').toLowerCase() : '';
    var o = { key: key, address: L.Address, folder: fid, folderRaw: String(L['Photos folder'] || ''), required: required, job: job,
      folderName: (job && job['Folder name']) || (f && f.Name) || '', url: (job && job.Preview) || L.Preview || '', canTap: true, canRetry: false, suggest: '' };
    if (st === 'queued') {
      o.state = 'queued'; o.text = 'Queued · next check ' + nextCheck(now);
      o.detail = String(job.Manifest || '').trim() ? counts(job.Photos, job['Floor plans'], required) : 'Counting the photos in the folder';
    } else if (st === 'building') { o.state = 'building'; o.text = 'Building'; o.detail = counts(job.Photos, job['Floor plans'], required); }
    else if (st === 'ready' && o.url) { o.state = 'ready'; o.text = 'Ready for review'; o.detail = [counts(job.Photos, job['Floor plans'], required), job.Note].filter(Boolean).join(' · '); }
    else if (st === 'blocked' || (st === 'ready' && !o.url)) { o.state = 'blocked'; o.reason = String(job.Reason || '') || 'The preview link is missing'; o.text = 'Blocked: ' + o.reason; o.canRetry = true; o.detail = job.Photos !== '' && job.Photos != null ? counts(job.Photos, job['Floor plans'], required) : ''; }
    else if (fid) { o.state = 'linked'; o.text = 'Folder linked'; o.detail = f ? (f.Name ? f.Name + ' · ' : '') + counts(f.Photos, f['Floor plans'], required) : 'Tap Photos are in Drive when the upload is done'; }
    else { o.state = 'none'; o.text = 'No Drive folder linked'; o.detail = 'Paste the photos folder link, then tap Photos are in Drive'; }
    // Drive has no "upload finished" event: the engine marks a folder that held still for two looks 15+ minutes apart. A suggestion only.
    if (f && yes(f['Looks finished']) && o.state !== 'queued' && o.state !== 'building'
      && (!job || (o.state === 'blocked' && /changed since|no photos|not found/i.test(o.reason)) || (o.state !== 'blocked' && (Number(job.Photos) !== Number(f.Photos) || Number(job['Floor plans']) !== Number(f['Floor plans']))))) {
      var since = Number(f['Unchanged since (ms)']) || 0, mins = since ? Math.max(15, Math.round((now - since) / 60000)) : 15;
      o.suggest = 'Looks finished: ' + plural(f.Photos, 'photo') + ', no change in ' + mins + ' min. Tap ' + (o.state === 'blocked' ? 'Retry' : 'Photos are in Drive');
    }
    return o;
  }
  // Where the engine can't be reached (claude.ai), the page queues the request on the same row the engine would: same key, Tries + 1,
  // no manifest yet. The engine counts the folder on its next pass (every 15 minutes) and only then is it built.
  function request(listRows, jobRows, address, stamp) {
    var L = listing(listRows, address); if (!L) return null;
    var fid = folderId(L['Photos folder']), key = keyOf(L.Address, fid), j = table(jobRows).filter(function (r) { return r.Key === key; }).pop();
    var vals = [key, L.Address, fid, 'Queued', '', stamp, stamp, (Number(j && j.Tries) || 0) + 1, '', '', '', '', '', (j && j.Preview) || '', '', yes(L['Floor plan required']) ? 'Yes' : 'No', (j && j['Folder name']) || ''];
    return { key: key, row: j ? j._row : 0, values: vals };
  }
  return { HEADERS: HEADERS, hk: hk, folderId: folderId, table: table, listing: listing, keyOf: keyOf, nextCheck: nextCheck, status: status, request: request };
})();
if (typeof module !== 'undefined') module.exports = PreviewKit;
