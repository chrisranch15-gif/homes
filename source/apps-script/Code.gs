/**
 * RANCH LEADS \u2014 the email engine behind homes.ranchpnw.com
 * Same setup as the Adopt a Senior site: runs on Chris's Google account,
 * sends from his address, and logs every request to a Google Sheet.
 *
 * Deploy: Deploy \u2192 New deployment \u2192 Web app \u2192 Execute as: Me \u00b7 Who has access: Anyone.
 * First time: run setup() once from the editor to create the Sheet and send a test email.
 */
const AGENT_EMAIL = Session.getEffectiveUser().getEmail();   // the Google account that runs this script \u2014 yours
const AGENT_NAME = 'Chris Ranch';
const BRAND = 'The Ranch Real Estate Group';
const AFFILIATION = 'Keller Williams Puget Sound';
const SITE_URL = 'https://homes.ranchpnw.com';
const ALSO_NOTIFY = [];            // add teammates' emails here to copy them on every new lead
const SHEET_NAME = 'Ranch Leads \u00b7 homes.ranchpnw.com';

const TYPES = {
  'tour':                { label: 'Tour request',               needs: ['name', 'phone', 'email', 'agent', 'financing'] },
  'valuation':           { label: 'Home value request',         needs: ['name', 'phone', 'email', 'address'] },
  'follow':              { label: 'Following the home',         needs: ['name', 'phone', 'email'] },
  'question':            { label: 'Question about the home',    needs: ['name', 'phone', 'email', 'question'] },
  'alerts':              { label: 'Wants new Tehaleh listings', needs: ['name', 'phone', 'email'] },
  'updates':             { label: 'Wants Retreat clubhouse news', needs: ['name', 'phone', 'email'] },
  'community-tour':      { label: 'Tehaleh community tour',     needs: ['name', 'phone', 'email'] },
  'open-house-reminder': { label: 'Open house reminder',        needs: ['name', 'phone', 'email'] },
  'home-edit':           { label: 'Home Edit introduction',     needs: ['name', 'phone', 'email', 'category'] },
  'seller-message':      { label: 'Message from your sellers',  needs: ['name', 'question'] },
  'open-house':          { label: 'Open house sign-in',         needs: ['name', 'phone', 'email', 'agent'] },
  'off-market':          { label: 'Unlisted consult request',      needs: ['name', 'phone', 'email'] }
};
const OFFMARKET_HEADERS = ['Requested', 'Name', 'Phone', 'Email', 'Meeting', 'Best times', 'Wants', 'Areas', 'Came from', 'Home', 'Status'];
const LEAD_HEADERS = ['Received', 'Type', 'Name', 'Phone', 'Email', 'Details', 'Home', 'Page', 'Came from', 'Status'];
const ACTIVITY_HEADERS = ['When', 'What', 'Page', 'Came from', 'Visitor', 'Sign'];
const FOLLOWER_HEADERS = ['Since', 'Name', 'Phone', 'Email', 'Home', 'Unsubscribed'];
const NOTICE_HEADERS = ['When', 'Home', 'Title', 'Message', 'Followers', 'Status', 'Sent', 'Key'];   // follower notices: Ready -> Chris taps Send (Approved) -> sent 8 AM-8 PM
const SELLER_HEADERS = ['Code', 'Sellers', 'Home', 'Page', 'Listed', 'Status', 'Photo day', 'Closed on', 'Emails', 'Settlement statement'];   // I: sellers' emails (private, for Chris's drafts) - J: Drive link to the final settlement statement, shared with the sellers
const UPDATE_HEADERS = ['When', 'Home', 'Title', 'Message', 'From'];
const TIMELINE_HEADERS = ['Date', 'Home', 'Milestone', 'Note', 'Status'];
// the improvement loop (source/playbooks/): sellers' "Ask Chris" questions, their check-ins, and approved "get ahead" notes
const QUESTION_HEADERS = ['When asked', 'Seller code', 'Home', 'Stage', 'Question', 'Kind', 'Answer', 'Answered by', 'Status', 'Answered at', 'Source of the answer'];
const CHECKIN_HEADERS = ['When', 'Seller code', 'Home', 'Stage', 'How are we doing? (1-5)', 'Their words'];
const NOTE_HEADERS = ['Stage (listed / pending / closed)', 'From day', 'Title', 'Text', 'Active'];   // seller-safe deal dates, published from the Office; never buyer-agent details
const MARKETING_HEADERS = ['When', 'Home', 'What', 'Reach', 'Notes'];
const SHOWING_HEADERS = ['When', 'Home', 'Interest', 'Feedback'];
const MARKET_HEADERS = ['Month', 'Home', 'Area', 'Median sold price', 'Homes sold', 'Active listings', 'Median days on market', 'Months of inventory', 'Sale-to-list %', 'Source'];
const PORTAL_HEADERS = ['When', 'Home', 'Site', 'Views', 'Saves', 'Notes'];
const OPENHOUSE_HEADERS = ['Id', 'Page', 'Date', 'Start', 'End', 'Status', 'Added'];
const SOCIAL_HEADERS = ['Checked', 'Home', 'Network', 'Posted', 'Post link', 'Image', 'Reach', 'Views', 'Interactions', 'Link clicks', 'Boost spend', 'Paid reach'];

/* ---------------- web endpoints ---------------- */


/** Run once: adds the hub's tabs (listings, deals, website checks, documents). Safe to run again. */
function setupHub() {
  const L = tab_('Listings', ['Address', 'City', 'Price', 'Status', 'Sellers', 'Page', 'Desk', 'Portal code', 'Listed', 'Photo', 'Launch plan']);
  if (L.getLastRow() < 2) {
    L.appendRow(['19917 145th St E', 'Bonney Lake (Tehaleh)', 775000, 'Active', 'Aaron and Holly', 'https://homes.ranchpnw.com/19917', 'https://claude.ai/artifact/E6iKnuAbJ77ML5sArMqhEq#desk', '', '2026-11-19', 'https://homes.ranchpnw.com/photos/front-dusk-800.webp']);
    L.appendRow(['11532 SE 173rd St #53', 'Renton', 275000, 'Active', '', '', '', '', '', '']);
  }
  const D = tab_('Deals', ['Updated', 'Address', 'Side', 'Status', 'Price', 'Commission %', 'GCI', 'Contract date', 'Closing date', 'Notes']);
  if (D.getLastRow() < 2) {
    D.appendRow([new Date(), '19917 145th St E', 'Listing', 'Active', 775000, '', '', '', '', 'Listed Nov 19']);
    D.appendRow([new Date(), '11532 SE 173rd St #53', 'Listing', 'Active', 275000, '', '', '', '', 'Price improved from $299,900']);
  }
  tab_('Checks', ['When', 'Site', 'URL', 'Result', 'Detail']);
  tab_('Market', MARKET_HEADERS);
  tab_('Documents', ['Saved', 'Address', 'File', 'From', 'Email date', 'Drive link']);
  return 'Hub tabs ready';
}

/** Run once: adds the seller-portal tabs. Safe to run again. */
function setupPortal() {
  tab_('Sellers', SELLER_HEADERS); tab_('Seller updates', UPDATE_HEADERS); tab_('Marketing', MARKETING_HEADERS); tab_('Showings', SHOWING_HEADERS);
  tab_('Portals', PORTAL_HEADERS); tab_('Social', SOCIAL_HEADERS);
  // seller rows (and their private codes) are added in the Sheet or the Office, never written into source
  return 'Portal ready: ' + book_().getUrl();
}

function doPost(e) {
  try { return doPost_(e); } catch (err) { console.log('doPost: ' + err); return out_({ ok: false, maint: true, reason: 'Down for a few minutes of maintenance.' }); }
}
function doPost_(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, reason: 'Bad request' }); }
  const type = String(d.type || '');
  if (type === 'office') return out_(officePost_(d));
  if (type === 'visit' || type === 'scan') {
    { const c = CacheService.getScriptCache(), m = 'act:' + Math.floor(Date.now() / 60000), n = Number(c.get(m) || 0); if (n > 120) return out_({ ok: true }); c.put(m, String(n + 1), 120); }   // a flood can't inflate the sellers' numbers
    tab_('Activity', ACTIVITY_HEADERS).appendRow([new Date(), type === 'scan' ? 'Sign scan' : 'Visit \u00b7 ' + clean_(d.view, 20), clean_(d.page, 30), clean_(d.source, 40), clean_(d.visitor, 20), clean_(d.sign, 20)]);
    return out_({ ok: true });
  }
  if (type === 'check') {                                  // nightly website check from GitHub Actions
    const ok = /^https:\/\/(homes\.ranchpnw\.com|gotehaleh\.com|live\.ranchpnw\.com|script\.google\.com)\//;
    const rows = (Array.isArray(d.rows) ? d.rows : []).slice(0, 60).filter(r => Array.isArray(r) && ok.test(String(r[1])))
      .map(r => [Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd HH:mm'), clean_(r[0], 60), clean_(r[1], 200), /^ok$/i.test(r[2]) ? 'OK' : 'Problem', clean_(r[3], 200)]);
    { const c = CacheService.getScriptCache(), n = Number(c.get('checkRows') || 0); if (n > 300) return out_({ ok: true, saved: 0 }); c.put('checkRows', String(n + rows.length), 3600); }   // a flood can't fill the Checks tab
    if (rows.length) { const sh = tab_('Checks', ['When', 'Site', 'URL', 'Result', 'Detail']); sh.getRange(sh.getLastRow() + 1, 1, rows.length, 5).setValues(rows); }
    return out_({ ok: true, saved: rows.length });
  }
  if (d.website) return out_({ ok: true });               // hidden field: bots only
  if (/^buyer-(answer|home|take|pass)$/.test(type)) return out_(buyerPost_(type, d));
  if (type === 'seller-prep') return out_(sellerPrep_(d));
  if (type === 'seller-facts') return out_(sellerFacts_(d));
  if (type === 'seller-checkin') {                         // "How are we doing?" from the portal: private to Chris, feeds the weekly review
    const sel = sellerAuth_(d.code); if (!sel) return out_({ ok: false, reason: 'Please sign in again.' });
    const score = Math.max(1, Math.min(5, Number(d.score) || 0)) || '';
    tab_('Seller check-ins', CHECKIN_HEADERS).appendRow([new Date(), sel.code, sel.home, clean_(d.stage, 40), score, clean_(d.words, 1000)]);
    if ((score && score <= 3) || clean_(d.words, 1000)) try { GmailApp.sendEmail(AGENT_EMAIL, 'Your sellers checked in \u00b7 ' + sel.home + (score ? ' \u00b7 ' + score + ' of 5' : ''), (score ? 'Score: ' + score + ' of 5\n' : '') + (clean_(d.words, 1000) || ''), { name: 'Ranch seller portal' }); } catch (e) { }   // a worried seller can't wait for the weekly review
    return out_({ ok: true });
  }
  if (type === 'open-house-notes' || type === 'open-house-feedback') {   // guest feedback: private to Chris; he decides what the sellers see
    const home = clean_(d.listing, 80), fb = clean_(d.feedback, 1200);
    if (!home || !fb) return out_({ ok: false, reason: 'Nothing to save' });
    const key = 'fb:' + clean_(d.email, 120).toLowerCase() + ':' + home, cache = CacheService.getScriptCache();
    const sh = tab_('Open house feedback', ['When', 'Home', 'Name', 'Email', 'Is this the one', 'Feedback', 'Shared with sellers']);
    const vals = [[new Date(), home, clean_(d.name, 80), clean_(d.email, 120), clean_(d.interest, 20), fb]];
    const em = clean_(d.email, 120).toLowerCase(), row = em ? Number(cache.get(key) || 0) : 0;   // the same guest changing answers updates one row (only when we know who they are)
    const same = row && row <= sh.getLastRow() && String(sh.getRange(row, 4).getValue()).toLowerCase() === em && String(sh.getRange(row, 2).getValue()) === home;   // and only if that row is still theirs
    if (same) sh.getRange(row, 1, 1, 6).setValues(vals);
    else { sh.appendRow(vals[0].concat(['No'])); cache.put(key, String(sh.getLastRow()), 21600); }
    return out_({ ok: true });
  }
  const t = TYPES[type];
  if (!t) return out_({ ok: false, reason: 'Unknown request' });
  const v = {
    name: clean_(d.name, 80), phone: clean_(d.phone, 30), email: clean_(d.email, 120).toLowerCase(),
    agent: clean_(d.agent, 80), financing: clean_(d.financing, 20), when: clean_(d.when, 120),
    address: clean_(d.address, 160), question: clean_(d.question, 600), category: clean_(d.category, 40),
    listing: clean_(d.listing, 80), page: clean_(d.page, 30), source: clean_(d.source, 40),
    wants: clean_(d.wants, 300), areas: clean_(d.areas, 200), meeting: clean_(d.meeting, 40), offmarket: !!d.offmarket, value: !!d.value
  };
  for (const k of t.needs) if (!v[k]) return out_({ ok: false, reason: 'Please fill in every field.' });
  if (type === 'seller-message') {
    const sel = sellerAuth_(d.code); if (!sel) return out_({ ok: false, reason: 'Please sign in again.' });
    tab_('Leads', LEAD_HEADERS).appendRow([new Date(), t.label, sel.names, '', '', v.question, sel.home, sel.page, 'seller portal', 'New']);
    tab_('Seller questions', QUESTION_HEADERS).appendRow([new Date(), sel.code, sel.home, '', v.question, '', '', '', 'New', '', '']);   // answered by Chris or, for contract facts, per seller-answers.md
    try { GmailApp.sendEmail(AGENT_EMAIL, 'Message from ' + sel.names + ' \u00b7 ' + sel.home, v.question, { htmlBody: shell_('<p style="margin:0 0 6px;font:12px Arial;letter-spacing:.18em;color:#8C6A43;text-transform:uppercase">From your seller portal</p><h1 style="font:400 28px/1.2 Georgia,serif;margin:0 0 14px">' + esc_(sel.names) + '</h1><p style="font:16px/1.65 Arial">' + esc_(v.question) + '</p>'), name: 'Ranch Leads' }); } catch (err) { console.error(err); }
    return out_({ ok: true });
  }
  if (v.phone.replace(/\D/g, '').length < 10) return out_({ ok: false, reason: 'Please add a phone number with area code.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email)) return out_({ ok: false, reason: 'Please add a valid email.' });

  // a guest who already signed in and changes anything (details, Unlisted, value report): fix their row, don't add a new one
  if (type === 'open-house' && d.update) { const u = openHouseUpdate_(v, d); if (u) return out_(u); }

  // the same person pressing twice within two minutes counts once
  const cache = CacheService.getScriptCache(), key = 'dup:' + type + ':' + v.email;
  if (cache.get(key) && !d.update) return out_({ ok: true, duplicate: true });   // a guest correcting their details always goes through
  cache.put(key, '1', 120);

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return out_({ ok: false, reason: 'Busy for a moment \u2014 please try again.' });
  try {
    const details = details_(type, v);
    tab_('Leads', LEAD_HEADERS).appendRow([new Date(), t.label, v.name, v.phone, v.email, details, v.listing, v.page, v.source, 'New']);
    if (type === 'follow') tab_('Followers', FOLLOWER_HEADERS).appendRow([new Date(), v.name, v.phone, v.email, v.listing, '']);
    if (type === 'off-market') tab_('Unlisted buyers', OFFMARKET_HEADERS).appendRow([new Date(), v.name, v.phone, v.email, v.meeting || '\u2014', v.when || '\u2014', v.wants, v.areas, v.source, v.listing, 'Consult to schedule']);
    if (type === 'open-house' && v.value && v.address) tab_('Leads', LEAD_HEADERS).appendRow([new Date(), 'Home value request', v.name, v.phone, v.email, 'Home: ' + v.address + ' (from open house sign-in)', v.listing, v.page, v.source, 'New']);
  } finally { lock.releaseLock(); }

  try { notifyAgent_(type, t.label, v); } catch (err) { console.error('agent email', err); }
  try { if (type === 'open-house') queueConfirm_(type, v); else confirm_(type, v); } catch (err) { console.error('confirmation', err); }
  return out_({ ok: true });
}

function doGet(e) {   // a broken moment shows "maintenance" on the portals, never "wrong code"
  try { return doGet_(e); } catch (err) { console.log('doGet: ' + err);
    if (e && e.parameter && e.parameter.api === 'unsub') return HtmlService.createHtmlOutput('<div style="font:17px/1.6 Georgia,serif;max-width:480px;margin:80px auto;padding:0 24px;color:#1E2327"><p>We\u2019re doing a little maintenance. Please try the link again in a few minutes.</p></div>');
    return out_({ ok: false, maint: true, reason: 'Down for a few minutes of maintenance.' }); }
}
function doGet_(e) {
  const p = (e && e.parameter) || {};
  if (p.api === 'ping') return out_({ ok: true, at: new Date().toISOString() });
  if (p.api === 'seller') { if (sellerAuth_(p.code)) freshen_(); return out_(sellerView_(p.code)); }   // only a real portal code can wake the engine
  if (p.api === 'buyer') { if (buyerAuth_(p.code)) freshen_(); return out_(buyerView_(p.code)); }
  if (p.api === 'openhouses') return out_(openHouses_(p.page));
  if (p.api === 'status') return out_(pageStatus_(p.page));
  if (p.api === 'layout') return out_(photoLayout_(p.page));
  if (p.api === 'unsub' && p.e && p.t === token_(p.e)) {
    const sh = tab_('Followers', FOLLOWER_HEADERS), rows = sh.getDataRange().getValues();
    let hit = 0; for (let i = 1; i < rows.length; i++) if (String(rows[i][3]).toLowerCase() === String(p.e).toLowerCase()) { hit = 1; if (!rows[i][5]) sh.getRange(i + 1, 6).setValue(new Date()); }
    if (!hit || p.l) sh.appendRow([new Date(), '', '', String(p.e).toLowerCase(), '(all)', new Date()]);   // from a list email (reminders, new listings, clubhouse news): off every list   // on a list but not following a home (reminders, new listings): off every list
    return HtmlService.createHtmlOutput('<div style="font:17px/1.6 Georgia,serif;max-width:480px;margin:80px auto;padding:0 24px;color:#1E2327"><p style="letter-spacing:.2em;font:12px Arial;color:#8C6A43">' + BRAND.toUpperCase() + '</p><h1 style="font-weight:400">You\u2019re unsubscribed.</h1><p>' + (p.l ? 'You won\u2019t get these emails anymore. Thank you.' : 'You won\u2019t get any more updates about this home. Thank you for following it.') + '</p></div>');
  }
  return out_({ ok: true });
}

/* ---------------- open houses (added from the Desk, shown on the listing page) ---------------- */
const LAYOUT_HEADERS = ['Saved', 'Page', 'Order', 'Hidden', 'Featured', 'By'];
function photoLayout_(page) { // the agent's photo order, hidden photos and featured grid for a listing page; last saved row wins
  page = String(page || '').trim(); const cache = CacheService.getScriptCache(), key = 'lay:' + page, hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const rows = tab_('Photo layout', LAYOUT_HEADERS).getDataRange().getDisplayValues().slice(1).filter(r => String(r[1]) === page);
  const r = rows[rows.length - 1], j = v => { try { return JSON.parse(v || '[]'); } catch (e) { return []; } };
  const res = r ? { ok: true, order: j(r[2]), hidden: j(r[3]), featured: j(r[4]), saved: r[0] } : { ok: true, order: [], hidden: [], featured: [] };
  cache.put(key, JSON.stringify(res), 60); return res;
}
// One status per home, for the public pages: they show "Under contract" or "Sold" the moment it's true, without waiting for a rebuild
function pageStatus_(page) {
  page = String(page || '').trim().toLowerCase(); if (!page) return { ok: false };
  const cache = CacheService.getScriptCache(), hit = cache.get('st:' + page); if (hit) return JSON.parse(hit);
  const ss = book_(), vals = n => { const sh = ss.getSheetByName(n); return sh ? sh.getDataRange().getValues().slice(1) : []; };
  const row = vals('Listings').filter(r => !/removed/i.test(String(r[3] || '')) && String(r[5] || '').replace(/\/+$/, '').split('/').pop().replace(/\.html$/i, '').toLowerCase() === page).pop();
  let stage = 'live', label = '';
  if (row) { const k = homeKey_(row[0]), st = String(row[3] || '');
    const acc = vals('Offers').some(r => homeKey_(r[1]) === k && /accept|mutual|pending|under contract/i.test(String(r[9] || '')) && !/not accepted|unaccepted/i.test(String(r[9] || '')));
    const d = vals('Deals').filter(r => homeKey_(r[1]) === k).pop(), ds = d ? String(d[3] || '') : '';
    if (/sold|closed/i.test(st) || /closed|sold/i.test(ds)) { stage = 'closed'; label = 'Sold'; }
    else if (acc || /pending|contract/i.test(st) || /pending|contract|mutual/i.test(ds)) { stage = 'contract'; label = 'Under contract'; }
    else if (/coming soon/i.test(st)) { stage = 'soon'; label = 'Coming soon'; }
    else if (/active|live|for sale/i.test(st)) { stage = 'live'; label = 'For sale'; }
    else { stage = 'ready'; label = ''; } }
  const res = { ok: true, stage, label }; cache.put('st:' + page, JSON.stringify(res), 60); return res;
}
function openHouses_(page) {
  page = String(page || '').trim(); const cache = CacheService.getScriptCache(), key = 'oh:' + page, hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const rows = tab_('Open houses', OPENHOUSE_HEADERS).getDataRange().getDisplayValues().slice(1).filter(r => r[0] && String(r[1]) === page);
  const res = { ok: true, rows: rows.map(r => ({ id: r[0], date: r[2], start: r[3], end: r[4], status: r[5] })) };
  cache.put(key, JSON.stringify(res), 60); return res;
}

/* ---------------- showings, read from ShowingTime emails ----------------
   Runs every 15 minutes (setupShowings installs the timer once).
   "Showing schedule" is seller-safe: time, status, type. No agent names.
   "Showing agents" is private to Chris and the Desk: buyer's agent contact. Never sent to sellers. */
const SCHEDULE_HEADERS = ['When', 'Home', 'Status', 'Type', 'Key', 'Updated'];
const SHOWING_AGENT_HEADERS = ['Key', 'Home', 'When', 'Agent', 'Brokerage', 'Phone', 'Email', 'Status', 'Type', 'Updated'];
function setupShowings() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'syncShowings').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncShowings').timeBased().everyMinutes(15).create();
  syncShowings();
}
function homeKey_(s) { const m = String(s || '').toLowerCase().replace(/street/g, 'st').replace(/[^a-z0-9 ]/g, ' ').match(/^\s*(\d+)\s+(\S+)(?:\s+(\S+))?/); return m ? m.slice(1).filter(Boolean).join(' ') : ''; }
function parseShowing_(subject, body) {
  const head = /^\s*(AGENT PREVIEW|SHOWING)\s+(REQUESTED|CONFIRMED|CANCELL?ED|DECLINED|RESCHEDULED)\s*\|\s*([^,]+),\s*([^,]+)?/i.exec(String(subject).replace(/\s+/g, ' '));
  if (!head) return null;
  const text = String(body).replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, '\n').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&#x27;|&rsquo;|\u2019/gi, "'");
  const L = text.split(/\n/).map(x => x.trim()).filter(Boolean);
  const di = L.findIndex(x => /^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day, [A-Z][a-z]+ \d{1,2}, \d{4}$/.test(x));
  if (di < 0) return null;
  const tm = /^(\d{1,2}:\d{2} [AP]M)\s*-\s*(\d{1,2}:\d{2} [AP]M)$/.exec(L[di + 1] || '');
  const ds = L[di].replace(/^\w+, /, '') + ' ' + (tm ? tm[1] : '12:00 PM');
  const when = (typeof Utilities !== 'undefined') ? Utilities.parseDate(ds, 'America/Los_Angeles', 'MMMM d, yyyy h:mm a') : new Date(ds + ' PST');
  const ai = L.findIndex(x => /^Buyer'?s Agent Details$/i.test(x)), A = ai >= 0 ? L.slice(ai + 1, ai + 7) : [];
  const phone = A.find(x => /^\(?\d{3}\)?[ -]?\d{3}-\d{4}$/.test(x)) || '', email = A.find(x => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(x)) || '';
  let status = head[2].toUpperCase(); status = /CANCEL/.test(status) ? 'Cancelled' : status === 'CONFIRMED' ? 'Confirmed' : status === 'DECLINED' ? 'Declined' : status === 'RESCHEDULED' ? 'Rescheduled' : 'Requested';
  return { type: /PREVIEW/i.test(head[1]) ? 'Agent preview' : 'Showing', status, address: head[3].trim() + (head[4] ? ', ' + head[4].trim() : ''), home: homeKey_(head[3]), when,
    end: tm ? tm[2] : '', agent: A[0] && !/\d/.test(A[0]) ? A[0] : '', brokerage: A[1] && !/\d{3}/.test(A[1]) ? A[1] : '', phone, email };
}
function syncShowings() {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return;
  try {
    const rank = { Requested: 1, Rescheduled: 1, Confirmed: 2, Declined: 3, Cancelled: 3 };
    const sched = tab_('Showing schedule', SCHEDULE_HEADERS), agents = tab_('Showing agents', SHOWING_AGENT_HEADERS);
    const sv = sched.getDataRange().getValues(), av = agents.getDataRange().getValues();
    const seen = {}; sv.slice(1).forEach((r, i) => { seen[r[4]] = i + 2; });
    const threads = GmailApp.search('from:callcenter@showingtime.com newer_than:4d', 0, 100);
    const msgs = []; threads.forEach(t => t.getMessages().forEach(m => msgs.push(m)));
    msgs.sort((a, b) => a.getDate() - b.getDate());
    const stamp = Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd HH:mm');
    msgs.forEach(m => {
      const s = parseShowing_(m.getSubject(), m.getBody()); if (!s || isNaN(s.when)) return;
      const key = s.home + ' ' + Utilities.formatDate(s.when, 'America/Los_Angeles', 'yyyy-MM-dd HH:mm');
      const row = seen[key];
      if (row) {
        const cur = String(sched.getRange(row, 3).getValue());
        if ((rank[s.status] || 0) < (rank[cur] || 0) && s.status !== 'Rescheduled') return;
        sched.getRange(row, 3).setValue(s.status); sched.getRange(row, 6).setValue(stamp);
      } else {
        sched.appendRow([s.when, s.address, s.status, s.type, key, stamp]); seen[key] = sched.getLastRow();
      }
      const ar = av.findIndex(r => r[0] === key);
      const arow = [key, s.address, s.when, s.agent, s.brokerage, s.phone, s.email, s.status, s.type, stamp];
      if (ar > 0) agents.getRange(ar + 1, 1, 1, arow.length).setValues([arow]); else { agents.appendRow(arow); av.push(arow); }
    });
  } finally { lock.releaseLock(); }
  try { syncPhotos(); } catch (e) { console.log('syncPhotos: ' + e); }
  try { watch_(); } catch (e) { console.log('watch: ' + e); }
  try { titleWatch_(); } catch (e) { console.log('title: ' + e); }
  try { sendFollowerNotices_(); } catch (e) { console.log('notices: ' + e); }
  try { ohReminders_(); } catch (e) { console.log('oh reminders: ' + e); }
  try { dealContactsWatch_(); } catch (e) { console.log('contacts: ' + e); }
  try { draftLinks_(); } catch (e) { console.log('draft links: ' + e); }
  { const l = LockService.getScriptLock(); if (l.tryLock(20000)) { try { ripple_(); } catch (e) { console.log('ripple: ' + e); } finally { l.releaseLock(); } } }   // never two at once (freshen_ takes the same lock)
  try { neighborsTick_(); } catch (e) { console.log('neighbors: ' + e); }
}

/* ---------- Rainier Real Estate Photography (HD Photo Hub): orders and finished photos, from email ---------- */
const SHOOT_HEADERS = ['Key', 'Address', 'Status', 'Order', 'Package', 'Total', 'Ordered', 'Ready', 'Download page', 'Photos', 'Updated', 'Appointment'];
const SHOOT_PHOTO_HEADERS = ['Key', 'Address', 'N', 'Title', 'Original'];
const RAINIER = 'https://view.rainierrephoto.com';
function parseDownloadPage_(html) { // owner-preview page (/h/<id>) embeds every file as JSON; photos are media type 1
  const out = [], re = /"nMediaTypeID":(\d+),"sMediaName":"([^"]*)","sOrigMediaKey":"([^"]+)"[^{}]*?"sExtension":"([a-z0-9]+)"/gi; let m;
  while ((m = re.exec(html))) if (m[1] === '1') out.push({ title: m[2], url: 'https://media.hd.pics/' + m[3] + '.' + m[4] });
  return out;
}
/* ---------------- the watcher: free checks every 15 minutes; Claude only runs when the "To do" tab has work ----------------
   (Chris, Nov 26, 2026: "Is there a better way to do this where we don't eat up usage?") The hourly Claude task reads this tab
   first and stops at once when nothing is waiting. Jobs: launch | tc | social | marketing | seller-question. Ref keeps each event to one row. */
const TODO_HEADERS = ['When', 'Job', 'Address', 'Why', 'Ref', 'Status', 'Done at', 'Note'];
function todo_(job, address, why, ref, seen) {
  const key = job + '|' + ref; if (seen[key]) return; seen[key] = 1;
  tab_('To do', TODO_HEADERS).appendRow([Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd HH:mm'), job, address || '', clean_(why, 200), key, seen._seed ? 'Before the switch' : '', '', '']);
}
/* The people on each live deal: Deal contacts (the newest row per home and address wins; Role "Remove" drops it), the sellers
   (Sellers tab "Emails"), and the buyer's agent on the accepted offer. Returns one to-do per new thread from the last day that has
   any of them in From, To or Cc. A shared address (one title desk on two deals) goes to the deal whose street number the thread names;
   if none is named, every deal it could be. Chris's own addresses never count as a party. Exact header addresses only. */
// How many messages in a thread came from someone else (not Chris, not a draft). A thread only wakes the TC when this number grows,
// so Chris's own replies and drafts never queue a run (Chris, Dec 1, 2026: "count only mail from other people").
function ownAddrs_() { if (ownAddrs_.v) return ownAddrs_.v; const o = {}, extra = String(PropertiesService.getScriptProperties().getProperty('OWN_EMAILS') || '').split(/[,\s]+/);   // OWN_EMAILS: any other address the agent sends from
  [AGENT_EMAIL].concat(GmailApp.getAliases(), extra).forEach(x => { if (x) o[String(x).toLowerCase().replace(/\+[^@]*@/, '@')] = 1; }); return (ownAddrs_.v = o); }
function othersCount_(msgs) { const own = ownAddrs_();
  return msgs.filter(m => !m.isDraft() && !m.isInTrash() && !(String(m.getFrom()).toLowerCase().match(/[\w.+'-]+@[\w.-]+\.[a-z]{2,}/g) || []).some(e => own[e.replace(/\+[^@]*@/, '@')])).length; }
function partyMail_(get, live, acceptedOffers, seen) {
  const RXE = /[\w.+'-]+@[\w.-]+\.[a-z]{2,}/gi, em = v => (String(v || '').match(RXE) || []).map(e => e.toLowerCase());
  const bare = e => e.replace(/\+[^@]*@/, '@'), own = {};
  [AGENT_EMAIL].concat(GmailApp.getAliases()).forEach(x => { if (x) own[bare(String(x).toLowerCase())] = 1; });
  const who = {}, tie = (e, k) => { if (!k || !live[k] || own[bare(e)]) return; who[e] = who[e] || []; if (who[e].indexOf(k) < 0) who[e].push(k); };
  const dc = {}; get('Deal contacts').slice(1).forEach(r => em(r[3]).forEach(e => { dc[homeKey_(r[0]) + '|' + e] = String(r[1] || ''); }));
  Object.keys(dc).forEach(x => { const i = x.lastIndexOf('|'); if (!/^\s*remove\s*$/i.test(dc[x])) tie(x.slice(i + 1), x.slice(0, i)); });
  const sel = get('Sellers'), hd = (sel[0] || []).map(h => String(h).toLowerCase().trim()), ec = hd.indexOf('emails'), hc = hd.indexOf('home');
  if (ec >= 0 && hc >= 0) sel.slice(1).forEach(r => em(r[ec]).forEach(e => tie(e, homeKey_(r[hc]))));
  acceptedOffers.forEach(r => em(r[12]).forEach(e => tie(e, homeKey_(r[1]))));
  const addrs = Object.keys(who), out = [], done = {}, cache = CacheService.getScriptCache(), threads = [];
  for (let i = 0; i < addrs.length; i += 5) {   // short queries, and every page read, so a busy title desk can't crowd out the others
    const q = 'newer_than:1d -from:me (' + addrs.slice(i, i + 5).map(e => 'from:' + e + ' OR to:' + e + ' OR cc:' + e).join(' OR ') + ')';
    for (let start = 0; start < 500; start += 100) { const page = GmailApp.search(q, start, 100); page.forEach(t => threads.push(t)); if (page.length < 100) break; }
  }
  threads.forEach(t => {
      const quick = 'pmq|' + t.getId() + ':' + t.getMessageCount(); if (cache.get(quick)) return; cache.put(quick, '1', 21600);   // nothing new in the thread at all: no need to read its messages (Gmail quota)
      const all = t.getMessages(), ref = 'mailx:' + t.getId() + ':' + othersCount_(all); if (done[ref] || seen['tc|' + ref] || cache.get('pm|' + ref)) return; done[ref] = 1;   // mailx: counts only other people's mail (mail: counted everything)
      const skip = () => cache.put('pm|' + ref, '1', 21600);   // not deal mail: don't read it again for 6 hours (Gmail quota)
      const msgs = all.filter(m => !m.isDraft() && !m.isInTrash()); if (!msgs.length) return skip();
      if (msgs.every(m => m.getHeader('List-Unsubscribe'))) return skip();   // newsletters from a party aren't deal mail
      const homes = [], only = [], put = (a, k) => { if (a.indexOf(k) < 0) a.push(k); };
      msgs.forEach(m => em(m.getFrom() + ' ' + m.getTo() + ' ' + m.getCc()).forEach(e => { const ks = who[e] || []; ks.forEach(k => put(homes, k)); if (ks.length === 1) put(only, ks[0]); }));
      if (!homes.length) return skip();
      const text = t.getFirstMessageSubject() + ' ' + msgs.map(m => m.getPlainBody().slice(0, 3000)).join(' ');
      const named = homes.filter(k => new RegExp('\\b' + k.split(' ')[0] + '\\b').test(text)), pick = named.length ? named : only.length ? only : homes;   // the street number, then someone on only one deal, then every deal it could be
      out.push({ a: pick.map(k => live[k]).join(' / '), many: pick.length > 1, subj: t.getFirstMessageSubject() || '(no subject)', ref: ref }); });
  return out;
}
function watch_() {
  const ss = book_(), get = n => { const sh = ss.getSheetByName(n); return sh ? sh.getDataRange().getValues() : []; };
  const seen = { _seed: !ss.getSheetByName('To do') }; get('To do').slice(1).forEach(r => { seen[r[4]] = 1; });   // the first run only records what's already there (all handled by the old tasks)
  const tz = 'America/Los_Angeles', day = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), hour = Number(Utilities.formatDate(new Date(), tz, 'H'));
  const listings = get('Listings').slice(1).filter(r => r[0] && !/removed/i.test(r[3]));
  const offers = get('Offers').slice(1).filter(r => r[1]);
  const accepted = r => /accept|mutual|pending|under contract/i.test(String(r[9] || '')) && !/not accepted|unaccepted/i.test(String(r[9] || ''));
  // 1. photos are in -> the sellers' sneak peek and the launch
  get('Photo shoots').slice(1).forEach(r => { if (r[1] && /ready|deliver/i.test(r[2])) todo_('launch', r[1], 'Photos are in', 'photos:' + r[0], seen); });
  // 2. under contract and sold -> TC first 30 minutes, the posts, the pending package
  const live = {};
  offers.filter(accepted).forEach(r => { const a = String(r[1]); live[homeKey_(a)] = a;
    todo_('tc', a, 'Mutual acceptance', 'mutual:' + homeKey_(a), seen); todo_('social', a, 'Under contract', 'pending:' + homeKey_(a), seen); todo_('marketing', a, 'Pending package', 'pending:' + homeKey_(a), seen); });
  listings.forEach(r => { const a = String(r[0]), k = homeKey_(a), st = String(r[3]);
    if (/pending|contract/i.test(st)) { live[k] = a; todo_('social', a, 'Under contract', 'pending:' + k, seen); todo_('marketing', a, 'Pending package', 'pending:' + k, seen); }
    if (/sold|closed/i.test(st)) todo_('social', a, 'Sold', 'sold:' + k, seen); });
  offers.filter(r => /received|countered/i.test(String(r[9] || ''))).forEach(r => { live[homeKey_(r[1])] = String(r[1]); });
  get('Deals').slice(1).forEach(r => { if (r[1] && !/closed|cancel|terminat/i.test(r.join(' '))) live[homeKey_(r[1])] = String(r[1]); });   // column B is the address (A is the date)
  // 3. new email on a live deal or offer -> the TC drafts what to send (matched by street number; HOA board mail never matches)
  const nums = Object.keys(live).map(k => k.split(' ')[0]).filter(n => /^\d{3,6}$/.test(n));
  if (nums.length) GmailApp.search('newer_than:1d -from:me {' + nums.join(' ') + '}', 0, 40).forEach(t => {
    const text = t.getFirstMessageSubject() + ' ' + t.getMessages().slice(-1)[0].getPlainBody().slice(0, 3000), n = nums.filter(x => new RegExp('\\b' + x + '\\b').test(text))[0]; if (!n) return;
    const k = Object.keys(live).filter(x => x.indexOf(n + ' ') === 0)[0];
    todo_('tc', live[k], 'New email: ' + t.getFirstMessageSubject(), 'mailx:' + t.getId() + ':' + othersCount_(t.getMessages()), seen); });
  // 3a. mail from or to anyone on a live deal, even when it never names the address (Chris, Dec 1, 2026: "once we go pending on a deal,
  // all emails from all parties that are involved in that deal must be part of the watch without fail"). A signed 35R and a closing-date
  // question came in with the address only inside the PDF, so the street-number search above never saw them.
  try { partyMail_(get, live, offers.filter(accepted), seen).forEach(x => todo_('tc', x.a, (x.many ? 'Which deal? ' : '') + 'New email: ' + x.subj, x.ref, seen)); }
  catch (e) { console.error('partyMail_: ' + e); }   // a Gmail hiccup must never stop the deadline checks below; the next run tries again
  // 3b. appraisal timing is judgment, not a timer: the TC run handles it (tc.md section 4, Appraisal), never the engine (Chris, Nov 30, 2026)
  // 4. deadlines: a TC deadline check three times a weekday while a deal is live (8 AM, noon, 4 PM); once at noon on weekends
  const wk = /Sat|Sun/.test(Utilities.formatDate(new Date(), tz, 'EEE'));
  if (Object.keys(live).length && (wk ? [12] : [8, 12, 16]).indexOf(hour) >= 0) todo_('tc', 'All live deals', 'Deadline check', 'deadlines:' + day + ':' + hour, seen);
  if (Utilities.formatDate(new Date(), tz, 'u') === '2' && hour >= 13) todo_('research', 'All', 'Weekly marketing research scan (researcher.md, Research cadence)', 'research:' + day, seen);   // Chris, Dec 1, 2026: monthly is too slow
  // 5. Chris's notes on TC drafts, sellers' questions, marketing changes, sellers' upgrades, settlement statements
  get('TC feedback').slice(1).forEach((r, i) => { if (r[0] && /change it/i.test(r[3])) todo_('tc', r[1], 'Your note: ' + r[3], 'fb:' + (i + 2) + ':' + r[0], seen); });
  get('Seller questions').slice(1).forEach((r, i) => { if (r[4] && /^(new|held)?$/i.test(String(r[8] || '').split(' ')[0])) todo_('seller-question', r[2], r[4], 'q:' + (i + 2), seen); });
  get('Marketing changes').slice(1).forEach((r, i) => { if (r[3] && /^(requested|new)?$/i.test(String(r[4] || ''))) todo_('marketing', r[1], r[2] + ': ' + r[3], 'mc:' + (i + 2), seen); });
  get('Marketing changes').slice(1).forEach((r, i) => { if (r[3] && /^approved$/i.test(String(r[4] || '').trim())) todo_('marketing', r[1], 'Approved: ' + r[2] + ': ' + r[3], 'mca:' + (i + 2), seen); });   // Chris's OK starts the job right away
  get('Marketing changes').slice(1).forEach((r, i) => { if (r[3] && /^redo$/i.test(String(r[4] || '').trim())) todo_('marketing', r[1], 'Redo: ' + r[2] + ': ' + r[3], 'mcr:' + (i + 2) + ':' + String(r[3]).length, seen); });   // "Not quite" / a declined set: redo it now (Chris, Dec 1, 2026: no means not yet); a new note is a new to-do
  get('Improvement review').slice(1).forEach((r, i) => { const v = String(r[9] || '').trim(); if (r[2] && /^(not quite|none of these|i don't understand)$/i.test(v)) todo_('review', 'All', v + ' on improvement row ' + (i + 2) + ': ' + String(r[10] || ''), 'imp:' + (i + 2) + ':' + v + ':' + String(r[10] || '').length, seen); });   // reworked the same day, not next week
  const lstat = {}; get('Listings').slice(1).forEach(r => { if (r[0]) lstat[homeKey_(r[0])] = String(r[3] || ''); });
  get('Home facts').slice(1).forEach(r => { if (r[0] && String(r[3] || '').trim()) todo_('marketing', r[1], 'Sellers saved upgrades', 'facts:' + homeKey_(r[1]) + ':' + String(r[3]).length, seen); });   // a new to-do only when the upgrades list itself changes
  get('Home facts').slice(1).forEach(r => { const ans = [r[7], r[8], r[9]].map(x => String(x || '').trim()).filter(Boolean), n = ans.length, st = ans.join(' '); if (r[0] && st && !/sold|closed/i.test(lstat[homeKey_(r[1])] || '')) todo_('marketing', r[1], 'Sellers shared their story: rewrite the page words with it', 'story:' + homeKey_(r[1]) + (n > 1 ? ':' + n : ''), seen); });   // again when another of the three answers is added (one answer keeps the old ref, so no burst)   // love, a day here, the neighborhood
  get('Sellers').slice(1).forEach(r => { if (r[0] && /closed/i.test(r[5]) && !r[9]) todo_('marketing', r[2], 'Find the settlement statement', 'settle:' + r[0], seen); });
}
// The Marketing tab is Chris's working log. Sellers see only these milestones, in seller words, once each, with no
// notes, links or sourcing (Chris, Nov 30, 2026: "very back end... not something a seller should see"). Anything
// not listed here stays on Chris's side.
const SELLER_STEPS = [
  [/^launch requested/i, 'Launch plan started for your home'],
  [/launch (ready|built)/i, 'Your home\u2019s page and marketing pieces in the works'],
  [/listing paperwork/i, 'Listing paperwork in process'],
  [/(form 17|seller disclosure).*(signed|complete)/i, 'Seller disclosure (Form 17) completed'],
  [/(form 22k|utilities (form|addendum)).*(signed|complete)/i, 'Utilities form (22K) completed'],
  [/^title opened/i, 'Title requested'],
  [/title (reviewed|report reviewed|commitment reviewed)/i, 'Title reviewed'],
  [/^photos? (ordered|booked|scheduled)/i, 'Professional photos ordered'],
  [/^photo preview ready/i, 'Professional photos reviewed'],
  [/^photo preview sent/i, 'Professional photos delivered'],
  [/agent network email/i, 'Introduced to agents across our 10 offices'],
  [/^(social|instagram|facebook) posts? (posted|live|published)/i, 'Launch posts live on social media'],
  [/^open house (held|hosted)/i, 'Open house hosted']
];
// Later steps prove the earlier ones, even when things happen out of order (Chris, Nov 30, 2026): photos delivered means
// they were ordered and reviewed; title reviewed means it was requested.
const SELLER_IMPLIES = { 'Professional photos delivered': ['Professional photos reviewed', 'Professional photos ordered'], 'Professional photos reviewed': ['Professional photos ordered'], 'Title reviewed': ['Title requested'] };
function sellerSteps_(rows) {
  const seen = {}, out = [];
  rows.filter(r => isFinite(r.at) && !/draft|needs your|waiting/i.test(r.what)).sort((a, b) => a.at - b.at).forEach(r => { const m = SELLER_STEPS.filter(x => x[0].test(r.what))[0]; if (!m || seen[m[1]]) return; seen[m[1]] = 1;
    out.push({ at: r.at, what: m[1], reach: /^[~+]?[\d,]+\+?( [a-z ]+)?$/i.test(r.reach) ? r.reach : '' }); });
  out.slice().forEach(x => (SELLER_IMPLIES[x.what] || []).forEach(w => { if (!seen[w]) { seen[w] = 1; out.push({ at: x.at - 1, what: w, reach: '' }); } }));
  return out.sort((a, b) => b.at - a.at);
}
// Title opened by any route counts: the Office button, Chris's own email to the title company (To or Cc), or the title
// company's "opened title" / title commitment email. Each listing's checklist reads "Title opened" from the Marketing tab.
// Only SELLER_STEPS reach sellers (sellerSteps_), but keep What and Notes plain anyway.
function titleWatch_() {
  const p = PropertiesService.getScriptProperties(), last = Number(p.getProperty('titleLast') || 0);
  if (Date.now() - last < 3600 * 1000) return; p.setProperty('titleLast', String(Date.now()));   // hourly is plenty
  const dom = String(p.getProperty('TITLE_DOMAIN') || 'tapugetsound.com').replace(/[^\w.-]/g, ''), co = String(p.getProperty('TITLE_NAME') || 'Title Alliance Puget Sound');
  if (!dom) return;
  const ss = book_(), ls = ss.getSheetByName('Listings'); if (!ls) return;
  const mk = tab_('Marketing', MARKETING_HEADERS), doneNow = () => { const o = {}; mk.getDataRange().getValues().slice(1).forEach(r => { if (/title opened/i.test(r[2])) o[homeKey_(r[1])] = 1; }); return o; };
  let done = doneNow();
  const want = ls.getDataRange().getValues().slice(1).filter(r => r[0] && !/removed|closed|sold/i.test(String(r[3])) && !done[homeKey_(r[0])]).map(r => {
    const m = /^(\d{1,6})\s+(?:[NSEW]{1,2}\s+)?([A-Za-z0-9]+)/.exec(String(r[0]).trim()); if (!m) return null;
    const u = (/(?:#\s*|\bunit\s+|\bapt\.?\s*|\bste\.?\s*)([A-Za-z0-9][A-Za-z0-9-]*)/i.exec(String(r[0])) || [])[1];   // a condo unit must match too (13157 #P2 is not #N2)
    const src = '\\b' + m[1] + '\\s+(?:[NSEW]{1,2}\\s+)?' + m[2] + '\\b', base = new RegExp(src, 'i');
    const unit = u ? new RegExp(src + '[\\w .,]{0,25}?(?:#\\s*|\\bunit\\s*|\\bapt\\.?\\s*|\\bste\\.?\\s*|\\s)' + u.replace(/-/g, '\\-') + '\\b', 'i') : null;   // the unit right after the street, never anywhere in the text
    return { a: String(r[0]), num: m[1], re: { test: t => unit ? unit.test(t) : base.test(t) } }; }).filter(Boolean).slice(0, 15);
  if (!want.length) return;
  const mine = [Session.getEffectiveUser().getEmail()].concat(GmailApp.getAliases()).map(x => String(x).toLowerCase()).filter(Boolean);
  const addr = x => (String(x).match(/[\w.+-]+@[\w.-]+/g) || []).map(y => y.toLowerCase()), atDom = x => addr(x).some(y => y.endsWith('@' + dom) || y.endsWith('.' + dom));
  const opened = /has opened title|title (has been )?opened|open(ed)? title|title commitment|pre.?listing title|title order/i, add = [];
  want.forEach(w => {
    GmailApp.search('(from:' + dom + ' OR to:' + dom + ' OR cc:' + dom + ') "' + w.num + '" newer_than:90d', 0, 10).forEach(t => t.getMessages().forEach(m => {
      if (done[homeKey_(w.a)] || m.isDraft() || m.isInTrash()) return;
      const subj = m.getSubject(); if (/^\s*(re:\s*|fwd?:\s*)*mutual acceptance/i.test(subj)) return;
      const fromMe = addr(m.getFrom()).some(y => mine.indexOf(y) >= 0), fromCo = atDom(m.getFrom());
      const asked = fromMe && (atDom(m.getTo()) || atDom(m.getCc())) && (w.re.test(subj) || w.re.test(m.getPlainBody().slice(0, 3000)));
      const conf = fromCo && opened.test(subj) && w.re.test(subj);
      if (!asked && !conf) return;
            done[homeKey_(w.a)] = 1;
      add.push([Utilities.formatDate(m.getDate(), 'America/Los_Angeles', 'yyyy-MM-dd HH:mm'), w.a, 'Title opened with ' + co, '', '']);   // Notes stay empty: sellers see this row
    }));
  });
  if (!add.length) return;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) { p.deleteProperty('titleLast'); return; }
  try { done = doneNow(); const rows = add.filter(r => !done[homeKey_(r[1])]); if (rows.length) mk.getRange(mk.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows); } finally { lock.releaseLock(); }
}
const DEAL_CONTACT_HEADERS = ['Home', 'Role', 'Name', 'Email', 'Phone', 'Company', 'Source', 'Updated'];   // Chris only: never in a seller view
/* A TC draft logged without its own Gmail link can't be sent from the Office (Dec 1, 2026: the Tanisha signing email).
   Hourly, for recent unhandled "Gmail draft created" rows whose link has no draft id, find the one draft that has the exact
   subject, exactly the recipients in column G, was made no earlier than the row, and isn't linked on any other row, then fill
   in its link. Only a cell missing the id is ever touched; two possible drafts = leave it alone. */
function draftLinks_() {
  const props = PropertiesService.getScriptProperties(), last = +props.getProperty('dlLast') || 0;
  if (Date.now() - last < 55 * 60e3) return; props.setProperty('dlLast', String(Date.now()));
  const sh = book_().getSheetByName('TC shadow'); if (!sh) return;
  const n = sh.getLastRow(); if (n < 2) return;
  const all = sh.getRange(2, 1, n - 1, 9).getValues(), linked = {};
  all.forEach(r => { const m = /msg-a:(r-?\d+)/.exec(String(r[5] || '')); if (m) linked[m[1]] = 1; });
  const when = v => v instanceof Date ? v.getTime() : (Date.parse(String(v || '').replace(' ', 'T')) || 0);
  const emails = t => (String(t || '').match(/[A-Z0-9._%+'-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || []).map(x => x.toLowerCase()).sort().join(',');
  const want = [];
  all.forEach((r, i) => { const t = when(r[0]);
    if (/^gmail draft created/i.test(String(r[2] || '')) && !/msg-a:r-?\d+/.test(String(r[5] || '')) && !r[8] && t && Date.now() - t < 3 * 864e5) want.push(i); });
  if (!want.length) return;
  const subjOf = r => { const m = /^\s*(?:original draft[^\n]*\n\s*)?subject:[ \t]*(.+)$/im.exec(String(r[4] || '')); return m ? m[1].trim().toLowerCase() : ''; };
  const subs = {}; want.forEach(i => { const sj = subjOf(all[i]); if (sj) subs[sj] = 1; });
  const cand = []; GmailApp.getDrafts().forEach(d => { if (linked[d.getId()]) return; const m = d.getMessage(), sj = String(m.getSubject() || '').trim().toLowerCase();
    if (subs[sj]) cand.push({ id: d.getId(), subject: sj, who: emails(m.getTo() + ',' + m.getCc()), at: m.getDate().getTime(), thread: m.getThread().getId() }); });
  want.forEach(i => { const r = all[i], sj = subjOf(r), who = emails(r[6]); if (!sj || !who) return;
    const hit = cand.filter(d => d.subject === sj && d.who === who && d.at >= when(r[0]) - 15 * 60e3 && !linked[d.id]);
    if (hit.length !== 1) return;
    const cell = sh.getRange(i + 2, 6); if (/msg-a:r-?\d+/.test(String(cell.getValue() || ''))) return;   // filled meanwhile
    cell.setValue('https://mail.google.com/mail/#all?compose=thread-f:' + BigInt('0x' + hit[0].thread).toString() + '%2Bmsg-a:' + hit[0].id); linked[hit[0].id] = 1; });
}
function dealContactsWatch_() {   // at mutual acceptance: the people on the deal's emails, exact addresses from message headers only (never search previews)
  const p = PropertiesService.getScriptProperties(), last = Number(p.getProperty('dcLast') || 0);
  if (Date.now() - last < 3600 * 1000) return; p.setProperty('dcLast', String(Date.now()));
  const ss = book_(), get = n => { const sh = ss.getSheetByName(n); return sh ? sh.getDataRange().getValues() : []; };
  const tz = 'America/Los_Angeles', dom = String(p.getProperty('TITLE_DOMAIN') || 'tapugetsound.com').toLowerCase(), co = String(p.getProperty('TITLE_NAME') || 'Title Alliance Puget Sound');
  const RX = /[\w.+'-]+@[\w.-]+\.[a-z]{2,}/gi, emails = v => (String(v || '').match(RX) || []).map(e => e.toLowerCase());
  const toDate = v => { if (v instanceof Date && !isNaN(v)) return v; const d = v ? new Date(String(v).replace(/^'/, '')) : null; return d && !isNaN(d) ? d : null; };
  const acc = s => /accept|mutual|pending|under contract/i.test(String(s || '')) && !/not accepted|unaccepted/i.test(String(s || ''));
  const deals = {}, otherOffer = {};   // homeKey -> {a, since, agent, broker, agentEmail}; otherOffer: agents on offers that weren't accepted
  get('Offers').slice(1).forEach(r => { if (!r[1]) return; const k = homeKey_(r[1]);
    if (acc(r[9])) deals[k] = { a: String(r[1]), since: null, agent: String(r[3] || ''), broker: String(r[4] || ''), agentEmail: emails(r[12])[0] || '' };
    else emails(r[12]).forEach(e => { otherOffer[k + '|' + e] = 1; }); });
  get('Deals').slice(1).forEach(r => { const a = String(r[1] || ''), k = homeKey_(a); if (!a) return;
    if (/closed|sold|cancel|terminat|fail/i.test(String(r[3]))) { delete deals[k]; return; }
    if (/pending|contract|mutual/i.test(String(r[3]))) { deals[k] = deals[k] || { a: a, agent: '', broker: '', agentEmail: '' }; if (toDate(r[7])) deals[k].since = toDate(r[7]); } });
  get('Listings').slice(1).forEach(r => { if (r[0] && /sold|closed|removed/i.test(String(r[3]))) delete deals[homeKey_(r[0])]; });
  const want = Object.keys(deals).map(k => deals[k]).filter(d => { const m = /^(\d{1,6}\s+(?:[NSEW]{1,2}\s+)?[A-Za-z0-9]+)/.exec(d.a.trim()); if (!m) return false; d.q = '"' + m[1].replace(/\s+/g, ' ') + '"'; return true; }).slice(0, 10);
  if (!want.length) return;
  const bare = e => String(e).toLowerCase().replace(/\+[^@]*@/, '@');   // chrisranch+stats@ is still Chris
  const mine = {}; [AGENT_EMAIL, p.getProperty('KW_EMAIL') || ''].concat(String(p.getProperty('OWN_EMAILS') || '').split(','), GmailApp.getAliases()).forEach(x => { if (String(x).trim()) mine[bare(String(x).trim())] = 1; });
  const skip = {};   // sellers, leads, followers, buyers, past clients: never deal contacts (the engine's own receipts and price notes mention the address)
  ['Sellers', 'Leads', 'Followers', 'Buyers', 'Past clients', 'Unlisted buyers'].forEach(n => get(n).forEach(r => r.forEach(c => emails(c).forEach(e => { skip[e] = 1; }))));
  const junk = /no-?reply|donotreply|do-not-reply|notification|mailer-daemon|postmaster|bounce|docusign|dotloop|skyslope|authentisign|zipform|zillow|redfin|nwmls|calendar|google\.com|facebookmail|showingtime|instanet|transactiondesk|lwolf|kwcommand/i;
  const parse = h => { const out = []; String(h || '').split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).forEach(part => {
      const ang = /<([^>]+)>/.exec(part), e = ((ang ? ang[1] : part).match(/[\w.+'-]+@[\w.-]+\.[a-z]{2,}/i) || [])[0]; if (!e) return;
      let n = (ang ? part.slice(0, ang.index) : '').replace(/^\s*"|"\s*$/g, '').replace(/\\"/g, '').trim();
      if (/@/.test(n)) n = ''; const lf = /^([^,]+),\s*(.+)$/.exec(n); if (lf) n = lf[2] + ' ' + lf[1];   // "Smith, John" -> John Smith
      out.push({ e: e.toLowerCase(), n: n }); }); return out; };
  const free = /^(gmail|googlemail|yahoo|hotmail|outlook|icloud|me|aol|msn|live|comcast)\.(com|net)$/;
  const tab = tab_('Deal contacts', DEAL_CONTACT_HEADERS), stamp = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const keyOf = r => homeKey_(r[0]) + '|' + String(r[3] || '').toLowerCase().trim(), have = {};
  tab.getDataRange().getValues().slice(1).forEach(r => { if (r[3]) have[keyOf(r)] = 1; });
  const add = [], lastRun = Number(p.getProperty('dcRun') || 0);
  want.forEach(d => {
    const k = homeKey_(d.a), start = d.since ? new Date(d.since.getTime() - 864e5) : new Date(Date.now() - 45 * 864e5);
    const from = lastRun ? new Date(Math.max(start.getTime(), lastRun - 3 * 864e5)) : start;   // after the first pass, only new mail
    const agentWords = d.agent.toLowerCase().split(/\s+/).filter(w => w.length > 2);
    const msgs = []; GmailApp.search(d.q + ' after:' + Utilities.formatDate(from, tz, 'yyyy/MM/dd'), 0, 30).forEach(t => t.getMessages().forEach(m => {
      if (m.isDraft() || m.isInTrash() || m.getDate() < start || m.getHeader('List-Unsubscribe')) return;
      const people = parse(m.getFrom()).concat(parse(m.getTo()), parse(m.getCc())); if (people.length > 10) return;   // mass mail isn't the deal team
      msgs.push({ mineFrom: parse(m.getFrom()).some(x => mine[bare(x.e)]), people: people }); }));
    const isParty = e => have[k + '|' + e] || e === d.agentEmail || e.split('@')[1] === dom;
    const take = x => { const key = k + '|' + x.e, dm = x.e.split('@')[1], local = x.e.split('@')[0];
      if (have[key] || mine[bare(x.e)] || skip[x.e] || otherOffer[key] || junk.test(x.e)) return;
      if (AGENT_NAME && x.n && x.n.toLowerCase() === String(AGENT_NAME).toLowerCase()) return;   // the agent's own other addresses
      if (/\boffice\b|\bteam inbox\b/i.test(x.n)) return;   // a brokerage's shared office inbox isn't a person on the deal
      if (/^(kwfw|broker|office|admin|info|frontdesk|reception)/i.test(local)) return;   // shared office inboxes aren't people on the deal
      let role = '', comp = free.test(dm) ? '' : dm;
      if (dm === dom || dm.endsWith('.' + dom)) { role = 'Escrow / title'; comp = co; }
      else if (x.e === d.agentEmail || (!d.agentEmail && agentWords.length && agentWords.every(w => (x.n + ' ' + local).toLowerCase().indexOf(w) >= 0))) { role = 'Buyer\u2019s agent'; comp = d.broker || comp; }
      else if (/mortgage|lending|loan|homeloan|movement|guild|fairway|cmg|rocket/i.test(dm)) role = 'Lender';
      else if (/(^|[^a-z])tc([^a-z]|$)|tc$|coordinator|transaction/i.test(local)) role = 'TC';
      have[key] = 1; add.push([d.a, role, x.n, x.e, '', comp, 'Email headers', stamp]); };
    msgs.filter(m => !m.mineFrom).forEach(m => m.people.forEach(take));   // first, mail others sent about the deal
    msgs.filter(m => m.mineFrom && m.people.some(x => isParty(x.e))).forEach(m => m.people.forEach(take));   // then Chris's own mail, only when it went to the deal team
  });
  p.setProperty('dcRun', String(Date.now()));
  if (!add.length) return;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) { p.deleteProperty('dcLast'); p.deleteProperty('dcRun'); return; }
  try { const now = {}; tab.getDataRange().getValues().slice(1).forEach(r => { if (r[3]) now[keyOf(r)] = 1; });
    const rows = add.filter(r => !now[keyOf(r)]).map(r => r.map(v => /^[=+\-@]/.test(String(v)) ? "'" + v : v));
    if (rows.length) tab.getRange(tab.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows); } finally { lock.releaseLock(); }
}
function syncPhotos() {
  const shoots = tab_('Photo shoots', SHOOT_HEADERS), pics = tab_('Shoot photos', SHOOT_PHOTO_HEADERS);
  const sv = shoots.getDataRange().getValues(), row = {}; sv.slice(1).forEach((r, i) => { row[r[0]] = i + 2; });
  const stamp = Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd HH:mm');
  const put = (key, vals) => { // vals: {col index: value}; creates the row if needed
    let r = row[key]; if (!r) { shoots.appendRow([key].concat(Array(SHOOT_HEADERS.length - 1).fill(''))); r = row[key] = shoots.getLastRow(); }
    Object.keys(vals).forEach(c => { if (vals[c] !== '' && vals[c] != null) shoots.getRange(r, Number(c) + 1).setValue(vals[c]); });
    shoots.getRange(r, 11).setValue(stamp); return r;
  };
  const msgs = []; GmailApp.search('from:rainierrephoto.com newer_than:45d', 0, 60).forEach(t => t.getMessages().forEach(m => msgs.push(m)));
  msgs.sort((a, b) => a.getDate() - b.getDate());
  msgs.forEach(m => {
    const subj = m.getSubject().replace(/\s+/g, ' '), body = m.getPlainBody(), when = Utilities.formatDate(m.getDate(), 'America/Los_Angeles', 'yyyy-MM-dd');
    const id = (/\/(?:m|d|h)\/([A-F0-9]{32})/i.exec(m.getBody()) || [])[1] || '';
    let o = /Order #\s*(\d+)/i.exec(subj);
    if (/thank you for your order/i.test(subj) && o) {
      const flat = body.replace(/\s+/g, ' ');
      const after = flat.slice(flat.indexOf('PROJECT DETAILS'));
      const am = /(\d+ [^,|]*?\b(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ct|Court|Pl|Place|Ln|Lane|Way|Blvd|Loop|Cir|Circle|Ter|Hwy|Pkwy)\b\.?(?: [NSEW]{1,2}\b)?(?:,? #\S+|,? (?:Unit|Apt) ?\S+)?),? ([A-Za-z .]+), WA (\d{5})/i.exec(after.replace(/^PROJECT DETAILS\s+[^@]*@\S+\s+/, ''));
      const addr = am ? am[1].trim() : '';
      console.log('order ' + o[1] + ' address: ' + (addr || 'NOT FOUND'));
      if (!addr) return;
      const pkg = ((/Packages\s+(.+?)\s+\$[\d,]+\.\d\d/.exec(flat) || [])[1] || '').replace(/\s*\*\s*/g, ' \u00b7 ').replace(/^\u00b7\s*/, '').trim();
      const total = (/(?<!SUB-)TOTAL\s*\|?\s*(\$[\d,]+\.\d\d)/.exec(flat) || [])[1] || '';
      const key = homeKey_(addr); const r = row[key];
      put(key, { 1: addr, 2: r && shoots.getRange(r, 3).getValue() === 'Ready' ? '' : 'Ordered', 3: o[1], 4: pkg.slice(0, 200), 5: total, 6: when, 8: id ? RAINIER + '/d/' + id : '' });
      return;
    }
    const appt = /^Appointment Confirmation for (.+)$/i.exec(subj);   // Rainier's booking email: the shoot day and time
    if (appt) {
      const at = /Appointment Date\s*(?:&|&amp;|and)\s*Time\s*([A-Za-z]+,\s+[A-Za-z]+\s+\d{1,2},\s+\d{4}\s*@\s*\d{1,2}:\d{2}\s*[ap]m)/i.exec(body.replace(/\s+/g, ' '));
      if (!at) return;
      const addr = appt[1].trim(), key = homeKey_(addr), r = row[key], st = r ? String(shoots.getRange(r, 3).getValue()) : '';
      if (shoots.getRange(1, 12).getValue() !== 'Appointment') shoots.getRange(1, 12).setValue('Appointment');
      put(key, { 1: r ? '' : addr, 2: /ready/i.test(st) ? '' : 'Scheduled', 11: at[1].replace(/\s+/g, ' ') });
      return;
    }
    const ready = /^(.*?)\s+is ready!?$/i.exec(subj);
    if (ready && id) {
      const addr = ready[1].trim(), key = homeKey_(addr), r = put(key, { 1: addr, 2: 'Ready', 7: when, 8: RAINIER + '/d/' + id });
      if (String(shoots.getRange(r, 10).getValue()) !== '') return; // already listed, or Rainier asked for a browser
      try {
        const html = UrlFetchApp.fetch(RAINIER + '/h/' + id, { followRedirects: true, muteHttpExceptions: true }).getContentText();
        if (/Just a moment/i.test(html)) { shoots.getRange(r, 10).setValue('Open download page'); return; }
        const list = parseDownloadPage_(html); console.log('photos page ' + addr + ': ' + html.length + ' chars, ' + list.length + ' photos | ' + html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 400)); if (!list.length) return;
        pics.getRange(pics.getLastRow() + 1, 1, list.length, 5).setValues(list.map((p, i) => [key, addr, i + 1, p.title, p.url]));
        shoots.getRange(r, 10).setValue(list.length);
      } catch (e) { console.log('photos ' + addr + ': ' + e); }
    }
  });
}
function schedule_(home) {
  const k = homeKey_(home), now = Date.now();
  return tab_('Showing schedule', SCHEDULE_HEADERS).getDataRange().getValues().slice(1)
    .filter(r => homeKey_(r[1]) === k && r[0] instanceof Date)
    .map(r => ({ at: r[0].getTime(), status: String(r[2]), type: String(r[3]) }))
    .sort((a, b) => b.at - a.at).slice(0, 40);
}

/* ================= Concierge gateway =================
   Lean by design:
   1. Lookups answer from the Sheet with no AI at all.
   2. Otherwise the smallest model that fits: Haiku for short answers, Sonnet for drafting and actions.
   3. The rules and business context are sent first and unchanged, so the provider caches them
      (tools -> system -> messages; nothing that changes sits in the cached part).
   4. Every request is logged (agent, question, route, tokens, cache, cost) in "Concierge log".
   5. A daily cost ceiling per agent; past it, only lookups.
   The key lives in Script Properties (ANTHROPIC_API_KEY), pasted by Chris. Never in code or chat.
   Swap providers with the AI_PROVIDER property; each provider is one adapter function. */
const AI_MODELS = { quick: 'claude-haiku-5-5', standard: 'claude-sonnet-5-5' };
// USD per million tokens: input, output, cache read, cache write (5 min). Update here if prices change.
const AI_PRICES = { 'claude-haiku-5-5': [0.10, 0.50, 0.01, 0.125], 'claude-sonnet-5-5': [2, 10, 0.10, 2.5] };
const ASK_LOG_HEADERS = ['When', 'Agent', 'Question', 'Route', 'Model', 'Input tokens', 'Output tokens', 'Cache read', 'Cache write', 'Cost (cents)', 'Answer'];
const CONCIERGE_RULES = [
  'You are the Concierge for ' + AGENT_NAME + ', ' + BRAND + ' (' + AFFILIATION + '). You help the agent run their real estate business.',
  'Rules, always:',
  '- Nothing goes out without the agent. Emails, texts and posts are drafts the agent sends. You never contact a client.',
  '- When the agent asks to launch, list or set up a new listing, never say you cannot: propose launch_listing with whatever details they gave. The launch form opens for them to check, and missing details can be added later.',
  '- Sellers never see buyer\'s-agent names or details, and buyer\'s agents never see seller information.',
  '- Every fact comes from the data you are given or a tool. If you do not have it, say so in one line. Never guess prices, dates or features.',
  '- Client-facing drafts speak as the agent ("I"), warm, direct, specific and human. Never mention AI, a system or automation in them.',
  'How you talk (to the agent): like a sharp, friendly assistant who knows the business. Plain words, warm, never robotic or salesy.',
  '- Lead with the answer in the first sentence. Then only what helps: a reason, a number, a name.',
  '- Short paragraphs. A list only for 3 or more parallel items. No headings, no filler ("Great question", "I hope this helps").',
  '- If you need something, ask one clear question. If something is not possible, say so and offer the closest thing you can do.',
  '- End with the next step when there is one ("Want me to draft it?").',
  '- For a draft, call the propose tool with the finished text instead of pasting it in your answer.',
  '- If the same kind of question would be better as a saved answer, a button or a scheduled task, say so in one line at the end.',
  'When a question starts with [TC question about the deal at ...], you are the transaction coordinator for that file:',
  '- Answer from the Deals row, the TC shadow dates and the email threads for that address (title and escrow, the buyer\'s lender, the buyer\'s agent, inspectors, appraisers). Search email for the street number plus the topic, e.g. "19917 appraisal".',
  '- Say what happened, who said it and when. If nothing in email confirms it, say so plainly ("Nothing in your email shows the appraisal ordered yet.").',
  '- Appraisal timing: never ask a lender at mutual acceptance. If the lender said it is ordered, ask only for the appraiser visit date. The check-in is due the same day the inspection contingency is satisfied or removed, sooner on a short escrow; cash has no appraisal.',
  '- When something should have happened by now and is not confirmed, propose a short check-in email_draft to the right people (lender and buyer\'s agent for appraisal and loan; title or escrow for title items), copying the TC on the file when one is in the thread. Keep it short: one warm line, the ask, a warm close.'
].join('\n');

function ask_(d) {
  const q = clean_(d.q, 1500), agent = clean_(d.agent, 60) || AGENT_NAME;
  if (!q) return { ok: false, reason: 'Ask me something.' };
  const quick = quickAnswer_(q);                                  // 1. no AI
  if (quick) { askLog_(agent, q, 'lookup', '', {}, 0, quick); return { ok: true, route: 'lookup', text: quick }; }
  const props = PropertiesService.getScriptProperties();
  const cap = Number(props.getProperty('AI_DAILY_CAP_CENTS') || 100);
  const spent = askSpentToday_(agent);
  if (spent >= cap) {                                            // tell the agent plainly, and tell Chris once a day
    const c = CacheService.getScriptCache(), k = 'capmail:' + agent + ':' + Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyyMMdd');
    if (!c.get(k)) { c.put(k, '1', 21600); try { GmailApp.sendEmail(AGENT_EMAIL, 'Concierge daily budget reached: ' + agent, agent + ' reached the Concierge daily budget ($' + (cap / 100).toFixed(2) + '). Written answers pause until midnight; lookups keep working. Change AI_DAILY_CAP_CENTS in Script Properties to adjust.', { name: 'Ranch Concierge' }); } catch (e) {} }
    return { ok: true, route: 'capped', spentCents: Math.round(spent * 100) / 100, capCents: cap,
      text: 'You have used today\'s Concierge budget ($' + (spent / 100).toFixed(2) + ' of $' + (cap / 100).toFixed(2) + '). Written answers and drafts pause until midnight. Quick lookups (codes, photo days, leads, sign-ins) still work.' };
  }
  const tier = /\b(draft|write|email|text|message|reply|post|caption|publish|plan|compare|summari[sz]e|explain why|rewrite|soften|letter|script|remarks|description)\b/i.test(q) || q.length > 280 ? 'standard' : 'quick';
  const provider = props.getProperty('AI_PROVIDER') || 'anthropic';
  const adapter = { anthropic: anthropicChat_ }[provider];
  if (!adapter) return { ok: false, reason: 'The Concierge provider "' + provider + '" is not set up.' };
  const history = (Array.isArray(d.history) ? d.history : []).slice(-6)
    .map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content == null ? '' : m.content).slice(0, 2000).trim() })).filter(m => m.content);
  try {
    const r = adapter(tier, history.concat([{ role: 'user', content: q }]), d);
    const model = AI_MODELS[tier], cents = askCost_(model, r.usage);
    askLog_(agent, q, tier === 'quick' ? 'quick' : 'standard', model, r.usage, cents, r.text);
    return { ok: true, route: tier, text: r.text, proposals: r.proposals || [], cents: Math.round(cents * 100) / 100 };
  } catch (err) {
    askLog_(agent, q, 'error', AI_MODELS[tier], {}, 0, String(err && err.message || err));
    return { ok: false, reason: /key/i.test(String(err)) ? 'The Concierge is not connected yet (no API key).' : 'The Concierge could not answer just now. Try again in a minute.' };
  }
}

// Answers that need no AI: read straight from the Sheet.
function quickAnswer_(q) {
  const t = q.toLowerCase();
  const sellers = tab_('Sellers', SELLER_HEADERS).getDataRange().getValues().slice(1).filter(r => r[0]);
  const which = sellers.filter(r => { const names = String(r[1]).toLowerCase().split(/ and | & |,\s*/); const num = String(r[2]).split(' ')[0];
    return names.some(n => n && t.indexOf(n.trim()) > -1) || (num && t.indexOf(num) > -1); });
  const one = which.length === 1 ? which[0] : null;
  if (one && /portal code|their code|login code/.test(t)) return one[1] + '\u2019s portal code is ' + one[0] + '.';
  if (one && /photo ?day|photo shoot|photos (on|when)|when are (the )?photos/.test(t))
    return one[6] ? one[1] + '\u2019s photo day is ' + Utilities.formatDate(new Date(one[6]), 'America/Los_Angeles', 'EEEE, MMM d') + '.' : 'No photo day is set for ' + one[1] + ' yet. Set it in The Office under their listing.';
  if (/how many (new )?leads|new leads (today|this week)|leads today/.test(t)) {
    const since = Date.now() - (/week/.test(t) ? 7 : 1) * 864e5;
    const rows = tab_('Leads', LEAD_HEADERS).getDataRange().getValues().slice(1).filter(r => new Date(r[0]).getTime() >= since && String(r[4]).toLowerCase() !== AGENT_EMAIL);
    return rows.length ? rows.length + ' new lead' + (rows.length === 1 ? '' : 's') + (/week/.test(t) ? ' this week' : ' in the last day') + ': ' + rows.slice(-5).map(r => r[2] + ' (' + r[1] + ')').join(', ') + '.' : 'No new leads ' + (/week/.test(t) ? 'this week' : 'in the last day') + '.';
  }
  if (/who signed in|sign.?ins/.test(t)) {
    const rows = tab_('Leads', LEAD_HEADERS).getDataRange().getValues().slice(1).filter(r => r[1] === 'Open house sign-in' && Date.now() - new Date(r[0]).getTime() < 3 * 864e5 && String(r[4]).toLowerCase() !== AGENT_EMAIL);
    return rows.length ? 'Open house sign-ins in the last 3 days: ' + rows.map(r => r[2] + ' (' + r[6] + ')').join(', ') + '.' : 'No open house sign-ins in the last 3 days.';
  }
  return '';
}

// Anthropic adapter. Order is tools -> system -> messages; the two system blocks never change between calls, so they cache.
function anthropicChat_(tier, messages, d) {
  const key = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
  if (!key) throw new Error('No API key');
  const tools = conciergeTools_();
  const system = [
    { type: 'text', text: CONCIERGE_RULES },
    { type: 'text', text: conciergeContext_(), cache_control: { type: 'ephemeral' } }
  ];
  const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  let msgs = messages.slice(), proposals = [];
  for (let step = 0; step < 4; step++) {
    const res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      payload: JSON.stringify({ model: AI_MODELS[tier], max_tokens: tier === 'quick' ? 600 : 1500, tools: tools, system: system, messages: msgs })
    });
    const j = JSON.parse(res.getContentText() || '{}');
    if (res.getResponseCode() !== 200) throw new Error((j.error && j.error.message) || ('HTTP ' + res.getResponseCode()));
    Object.keys(usage).forEach(k => usage[k] += (j.usage && j.usage[k]) || 0);
    const calls = (j.content || []).filter(b => b.type === 'tool_use');
    if (j.stop_reason !== 'tool_use' || !calls.length)
      return { text: (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim(), usage: usage, proposals: proposals };
    msgs.push({ role: 'assistant', content: j.content });
    msgs.push({ role: 'user', content: calls.map(c => { const out = runConciergeTool_(c.name, c.input || {}, proposals);
      return { type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(out).slice(0, 12000) }; }) });
  }
  return { text: 'That took more steps than I allow for one question. Could you narrow it down?', usage: usage, proposals: proposals };
}

// The business context: stable for hours, so it caches. Changing data comes from tools instead.
function conciergeContext_() {
  const listings = tab_('Listings', ['Address']).getDataRange().getDisplayValues();
  const sellers = tab_('Sellers', SELLER_HEADERS).getDataRange().getDisplayValues().slice(1).map(r => [r[1], r[2], r[5], r[6] ? 'photo day ' + r[6] : ''].filter(Boolean).join(' | '));
  return 'Listings (address, city, price, status, sellers, page):\n' + listings.slice(1).filter(r => r[0]).map(r => [r[0], r[1], r[2], r[3], r[4], r[5]].filter(Boolean).join(' | ')).join('\n')
    + '\n\nSellers with portals:\n' + sellers.join('\n')
    + '\n\nOffers (received | address | buyers | agent | brokerage | price | financing | earnest | credit asked | status | response due | notes | email | closing | inspection | SOC offered 17a | SOC asked 17b):\n' + (function () { const o = book_().getSheetByName('Offers'); return o ? o.getDataRange().getDisplayValues().slice(1).filter(r => r[0]).map(r => r.slice(0, 17).join(' | ')).join('\n') : 'none'; })()
    + '\n\nYou can search and read his Gmail with search_email (read-only).'
    + '\n\nSheet tabs you can read with read_tab: Offers, Deals, TC shadow, Leads, Listings, Sellers, Showings, Showing schedule, Open house feedback, Seller prep, Home facts, Unlisted buyers, Unlisted stories, Photo shoots, Seller updates.';
}

function conciergeTools_() {
  return [
    { name: 'read_tab', description: 'Read recent rows of one tab of the business Sheet. Use for leads, showings, feedback, checklists, Unlisted buyers and stories.',
      input_schema: { type: 'object', properties: { tab: { type: 'string' }, rows: { type: 'integer', description: 'How many of the newest rows (max 40)' } }, required: ['tab'] } },
    { name: 'search_email', description: 'Search the agent\'s Gmail (read-only) and read the matching threads: offers, agents, lenders, escrow, clients. Use Gmail search syntax, e.g. "Elise Hughes newer_than:14d" or "19917 offer". Use it whenever he mentions an email, an offer, a person or a deal. Never claim you cannot see his email; search instead.',
      input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
    { name: 'propose', description: 'Propose an action for the agent to approve with one tap: a drafted email or text, a seller update, a checklist item, publishing feedback, or launching a new listing. For launch_listing put the address in listing and a JSON object in body with any of address, city, price, sellers, photos, notes that the agent gave (leave out what they did not say). Nothing happens until they approve.',
      input_schema: { type: 'object', properties: { kind: { type: 'string', enum: ['email_draft', 'text_draft', 'seller_update', 'checklist_item', 'publish_feedback', 'launch_listing', 'log_offer', 'other'] },
        to: { type: 'string' }, subject: { type: 'string' }, body: { type: 'string' }, listing: { type: 'string' } }, required: ['kind', 'body'] } }
  ];
}
const CONCIERGE_TABS = ['Offers', 'Deals', 'TC shadow', 'Leads', 'Listings', 'Sellers', 'Showings', 'Showing schedule', 'Open house feedback', 'Seller prep', 'Home facts', 'Unlisted buyers', 'Unlisted stories', 'Photo shoots', 'Seller updates', 'Deal contacts', 'TC chats'];
function runConciergeTool_(name, input, proposals) {
  if (name === 'read_tab') {
    const tabName = String(input.tab || ''), n = Math.min(40, Math.max(1, Number(input.rows) || 15));
    if (CONCIERGE_TABS.indexOf(tabName) < 0) return { error: 'Not a tab I can read. Choose one of: ' + CONCIERGE_TABS.join(', ') };
    const sh = book_().getSheetByName(tabName); if (!sh) return { rows: [] };
    const v = sh.getDataRange().getDisplayValues(); return { header: v[0], rows: v.slice(1).slice(-n) };
  }
  if (name === 'search_email') {                         // read-only; nothing is sent, labeled or changed
    const ts = GmailApp.search(String(input.query || '').slice(0, 200) || 'newer_than:7d', 0, 5);
    return { threads: ts.map(t => ({ subject: t.getFirstMessageSubject(), messages: t.getMessages().slice(-4).map(m => ({ from: m.getFrom(), date: Utilities.formatDate(m.getDate(), 'America/Los_Angeles', 'EEE MMM d h:mm a'),
      body: m.getPlainBody().replace(/\n>.*$/gm, '').replace(/\n\s*On .{10,120}wrote:[\s\S]*$/, '').slice(0, 1800), attachments: m.getAttachments({ includeInlineImages: false }).map(a => a.getName()) })) })) };
  }
  if (name === 'propose') { proposals.push({ kind: clean_(input.kind, 30), to: clean_(input.to, 200), subject: clean_(input.subject, 200), body: String(input.body || '').slice(0, 4000), listing: clean_(input.listing, 120) });
    return { ok: true, note: 'Shown to the agent for approval.' }; }
  return { error: 'Unknown tool' };
}

function askCost_(model, u) {
  const p = AI_PRICES[model]; if (!p || !u) return 0;
  return ((u.input_tokens || 0) * p[0] + (u.output_tokens || 0) * p[1] + (u.cache_read_input_tokens || 0) * p[2] + (u.cache_creation_input_tokens || 0) * p[3]) / 1e6 * 100;
}
function askLog_(agent, q, route, model, u, cents, answer) {
  try { tab_('Concierge log', ASK_LOG_HEADERS).appendRow([new Date(), agent, q, route, model, (u && u.input_tokens) || 0, (u && u.output_tokens) || 0,
    (u && u.cache_read_input_tokens) || 0, (u && u.cache_creation_input_tokens) || 0, Math.round(cents * 1000) / 1000, String(answer || '').slice(0, 300)]); } catch (err) { console.error(err); }
}
function askSpentToday_(agent) {
  const day = Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd');
  return tab_('Concierge log', ASK_LOG_HEADERS).getDataRange().getValues().slice(1)
    .filter(r => r[1] === agent && r[0] && Utilities.formatDate(new Date(r[0]), 'America/Los_Angeles', 'yyyy-MM-dd') === day)
    .reduce((a, r) => a + (Number(r[9]) || 0), 0);
}
// Questions that keep coming back: candidates for a saved answer, a button or a scheduled task.
function askReport_() {
  const rows = tab_('Concierge log', ASK_LOG_HEADERS).getDataRange().getValues().slice(1).filter(r => Date.now() - new Date(r[0]).getTime() < 30 * 864e5);
  const norm = q => String(q).toLowerCase().replace(/[0-9]+/g, '#').replace(/[^a-z# ]/g, ' ').split(/\s+/).filter(w => w.length > 3).sort().slice(0, 6).join(' ');
  const groups = {};
  rows.forEach(r => { const k = norm(r[2]); if (!k) return; (groups[k] = groups[k] || { example: r[2], count: 0, cents: 0, routes: {} }); groups[k].count++; groups[k].cents += Number(r[9]) || 0; groups[k].routes[r[3]] = 1; });
  const repeats = Object.keys(groups).map(k => groups[k]).filter(g => g.count >= 3).sort((a, b) => b.count - a.count).slice(0, 10)
    .map(g => ({ example: g.example, count: g.count, cents: Math.round(g.cents * 100) / 100, alreadyFree: !!g.routes.lookup && Object.keys(g.routes).length === 1 }));
  return { ok: true, month: { questions: rows.length, cents: Math.round(rows.reduce((a, r) => a + (Number(r[9]) || 0), 0) * 100) / 100,
    free: rows.filter(r => r[3] === 'lookup').length }, repeats: repeats };
}

/* ---------------- seller checklist and home facts ----------------
   The shared list lives in the site (content/prep.json); this tab keeps each seller's ticks,
   Chris's own items for that home (From = Chris) and items the sellers add (From = Seller). */
const PREP_HEADERS = ['Code', 'Home', 'Key', 'Item', 'From', 'Done', 'Updated'];
const FACT_FIELDS = [['updates', 'Updates and the year'], ['systems', 'Roof, furnace and water heater ages'], ['utilities', 'Utility providers and average monthly bills'],
  ['hoa', 'HOA name, dues and contact'], ['love', 'Favorite thing about the home that buyers will only discover living here'],
  ['life', 'A day here: mornings, evenings, weekends'], ['community', 'Neighborhood and community: what only locals know'], ['know', 'Anything a buyer should know']];
const FACT_HEADERS = ['Code', 'Home', 'Updated'].concat(FACT_FIELDS.map(f => f[1]));
function prepView_(code) {
  return tab_('Seller prep', PREP_HEADERS).getDataRange().getValues().slice(1)
    .filter(r => String(r[0]).toUpperCase() === code && String(r[4]) !== 'Removed')
    .map(r => ({ key: String(r[2]), text: String(r[3] || ''), from: String(r[4] || 'List'), done: r[5] === true || /^yes$/i.test(String(r[5])), at: r[6] ? new Date(r[6]).getTime() : null }));
}
// one row per seller + item; only the fields in patch change. onlyFrom: refuse unless the row came from that person
function prepSet_(code, home, key, patch, onlyFrom) {
  if (!/^[\w-]{1,40}$/.test(key)) return false;
  const lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) return false;
  try {
    const sh = tab_('Seller prep', PREP_HEADERS), rows = sh.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) if (String(rows[i][0]).toUpperCase() === code && String(rows[i][2]) === key) {
      if (onlyFrom && String(rows[i][4]) !== onlyFrom) return false;
      if ('item' in patch) sh.getRange(i + 1, 4).setValue(patch.item);
      if ('from' in patch) sh.getRange(i + 1, 5).setValue(patch.from);
      if ('done' in patch) sh.getRange(i + 1, 6).setValue(patch.done ? 'Yes' : '');
      sh.getRange(i + 1, 7).setValue(new Date()); return true;
    }
    if (onlyFrom) return false;
    sh.appendRow([code, home, key, patch.item || '', patch.from || 'List', patch.done ? 'Yes' : '', new Date()]); return true;
  } finally { lock.releaseLock(); }
}
function sellerPrep_(d) {
  const sel = sellerAuth_(d.code); if (!sel) return { ok: false, reason: 'Please sign in again.' };
  const key = clean_(d.key, 40);
  if (d.action === 'tick') { if (!prepSet_(sel.code, sel.home, key, { done: !!d.done })) return { ok: false, reason: 'Not saved' }; }
  else if (d.action === 'add') {
    const text = clean_(d.text, 160); if (!text) return { ok: false, reason: 'Type something to add.' };
    if (prepView_(sel.code).filter(x => x.from === 'Seller').length >= 40) return { ok: false, reason: 'Your list is full.' };
    prepSet_(sel.code, sel.home, 's-' + Date.now().toString(36), { item: text, from: 'Seller' });
  }
  else if (d.action === 'remove') { if (!prepSet_(sel.code, sel.home, key, { from: 'Removed' }, 'Seller')) return { ok: false, reason: 'Only your own items can be removed.' }; }
  else return { ok: false, reason: 'Bad request' };
  return { ok: true, prep: prepView_(sel.code) };
}
// Two sellers can share one code. Every answer is also kept in "Home facts history" with who wrote it, so nothing one
// of them writes is ever lost, and Chris can see both people's answers side by side in the Desk (Chris, Nov 30, 2026).
const FACT_HISTORY_HEADERS = ['When', 'Code', 'Home', 'By', 'Question', 'Answer'];
function factsView_(code, withWho) {
  const r = tab_('Home facts', FACT_HEADERS).getDataRange().getValues().slice(1).filter(x => String(x[0]).toUpperCase() === code)[0];
  if (!r) return null;
  const o = { at: r[2] ? new Date(r[2]).getTime() : null }; FACT_FIELDS.forEach((f, i) => o[f[0]] = String(r[3 + i] || ''));
  if (withWho) { const who = {}; tab_('Home facts history', FACT_HISTORY_HEADERS).getDataRange().getValues().slice(1).filter(x => String(x[1]).toUpperCase() === code && x[3])
    .forEach(x => { const k = String(x[4]); (who[k] = who[k] || {})[String(x[3])] = String(x[5] || ''); }); o.who = who; }   // latest answer per person per question
  return o;
}
function sellerFacts_(d) {
  const sel = sellerAuth_(d.code); if (!sel) return { ok: false, reason: 'Please sign in again.' };
  const norm = v => clean_(String(v || '').replace(/\r?\n/g, ' / '), 1000), f = d.facts || {}, vals = FACT_FIELDS.map(x => norm(f[x[0]]));
  const orig = d.orig && typeof d.orig === 'object' ? FACT_FIELDS.map(x => norm(d.orig[x[0]])) : null;   // what this person's page showed when they started
  const names = String(sel.names || '').split(/\s*(?:,|&|\band\b)\s*/i).map(x => x.trim()).filter(Boolean), by = names.filter(n => n.toLowerCase() === String(d.by || '').trim().toLowerCase())[0] || '';
  const lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) return { ok: false, reason: 'Busy for a moment \u2014 please try again.' };
  const changed = [];
  try {
    const sh = tab_('Home facts', FACT_HEADERS), rows = sh.getDataRange().getDisplayValues();   // display text: no lost ' guards, no dates turned into long strings
    let at = 0; for (let i = 1; i < rows.length; i++) if (String(rows[i][0]).toUpperCase() === sel.code) at = i + 1;
    const cur = at ? rows[at - 1].slice(3, 3 + FACT_FIELDS.length).map(v => norm(v)) : FACT_FIELDS.map(() => '');
    // Only the questions this person actually changed are saved, so an older open page never wipes out the other person's answers.
    const next = cur.map((v, i) => (orig ? vals[i] !== orig[i] : vals[i] !== v) && vals[i] !== v ? (changed.push(i), vals[i]) : v);
    const row = [sel.code, sel.home, new Date()].concat(next);
    if (changed.length) { if (at) sh.getRange(at, 1, 1, row.length).setValues([row]); else sh.appendRow(row); }   // nothing changed: nothing written
    if (changed.length) { const h = tab_('Home facts history', FACT_HISTORY_HEADERS), now = new Date();
      const add = changed.map(i => [now, sel.code, sel.home, by, FACT_FIELDS[i][0], vals[i]]); h.getRange(h.getLastRow() + 1, 1, add.length, add[0].length).setValues(add); }
  } finally { lock.releaseLock(); }
  const cache = CacheService.getScriptCache();               // one email an hour at most, however often they save
  const shown = FACT_FIELDS.map((x, i) => changed.indexOf(i) >= 0 ? vals[i] : '');   // the email lists only what this person changed
  if (changed.length && !cache.get('facts:' + sel.code)) {
    cache.put('facts:' + sel.code, '1', 3600);
    const body = FACT_FIELDS.map((x, i) => shown[i] ? '<tr><td style="padding:8px 12px 8px 0;font:13px Arial;color:#8C6A43;vertical-align:top;white-space:nowrap">' + esc_(x[1]) + '</td><td style="padding:8px 0;font:15px/1.5 Arial">' + esc_(shown[i]) + '</td></tr>' : '').join('');
    try { GmailApp.sendEmail(AGENT_EMAIL, 'Home facts from ' + (by || sel.names) + ' \u00b7 ' + sel.home, FACT_FIELDS.map((x, i) => shown[i] ? x[1] + ': ' + shown[i] : '').filter(Boolean).join('\n'), { htmlBody: shell_('<p style="margin:0 0 6px;font:12px Arial;letter-spacing:.18em;color:#8C6A43;text-transform:uppercase">From your seller portal</p><h1 style="font:400 28px/1.2 Georgia,serif;margin:0 0 14px">' + esc_(sel.names) + ' filled in their home facts</h1><table style="border-collapse:collapse">' + body + '</table>'), name: 'Ranch Leads' }); } catch (err) { console.error(err); }
  }
  return { ok: true, facts: factsView_(sel.code) };
}

/* ---------------- seller portal ---------------- */
// Wrong-code limits: counted per code prefix (the initials), in a fixed 10-minute window, so a stranger can't lock everyone out
// and guessing one family's code stays impossibly slow. Every place a code is checked goes through here.
function codeOk_(kind, code, find) {
  code = String(code || '').trim().toUpperCase(); const c = CacheService.getScriptCache(), k = 'try:' + kind + ':' + code.split('-')[0].slice(0, 4), n = Number(c.get(k) || 0);
  if (n >= 30) return { limited: true };
  const hit = find(code); if (!hit) { if (!n) c.put(k + ':t', String(Date.now()), 600); c.put(k, String(n + 1), Math.max(1, 600 - Math.floor((Date.now() - Number(c.get(k + ':t') || Date.now())) / 1000))); }
  return { hit }; }
function sellerAuth_(code) { return codeOk_('s', code, sellerOpen_).hit || null; }   // the portal's own requests: only a portal Chris has opened
function sellerOpen_(code) { const s = seller_(code); return s && s.access ? s : null; }
function buyerAuth_(code) { return codeOk_('b', code, buyer_).hit || null; }
function seller_(code) {
  code = String(code || '').trim().toUpperCase(); if (code.length < 6) return null;
  const sh = tab_('Sellers', SELLER_HEADERS), c = sellerCols_(sh, false), all = sh.getDataRange().getValues(), rows = all.slice(1), g = (r, i) => i ? r[i - 1] : '';   // by header
  const r = rows.filter(x => String(g(x, c.code) || '').trim().toUpperCase() === code)[0];
  // access: the Sellers "Access" column (Chris's Enable seller access). Before that column exists every portal stays as it was (open).
  const pd = r && g(r, c.photoDay), li = r && g(r, c.listed);
  return r ? { code: code, names: g(r, c.names), home: g(r, c.home), page: String(g(r, c.page)), listed: li ? new Date(li).getTime() : null, status: g(r, c.status) || 'Active', photoDay: pd instanceof Date ? pd.getTime() : (pd ? new Date(pd).getTime() || null : null),
    closedOn: g(r, c.closedOn), statement: String(g(r, c.statement) || ''), listingId: String(g(r, c.listing) || ''), access: !c.access || /^on$/i.test(String(g(r, c.access) == null ? '' : g(r, c.access)).trim()) } : null;
}
function sellerView_(code) {
  const chk = codeOk_('s', code, seller_); if (chk.limited) return { ok: false, reason: 'Too many attempts. Try again in a few minutes.' };
  const sel = chk.hit; if (!sel) return { ok: false, reason: 'That code didn\u2019t match.' };
  if (!sel.access) return { ok: false, reason: 'Your portal isn\u2019t open yet. I\u2019ll let you know as soon as it is.' };   // Access isn't On: no seller data at all
  const now = Date.now(), week = 7 * 864e5;
  const act = tab_('Activity', ACTIVITY_HEADERS).getDataRange().getValues().slice(1).filter(r => String(r[2]) === sel.page);
  const visits = act.filter(r => /^Visit/.test(r[1])), seen = {}, seen7 = {};
  let shared = 0, scans = 0;
  visits.forEach(r => { const k = r[4] || Math.random(); seen[k] = 1; if (now - new Date(r[0]).getTime() < week) seen7[k] = 1; if (r[3] === 'seller-share') shared++; });
  act.forEach(r => { if (/^Sign scan/.test(r[1])) scans++; });
  const leads = tab_('Leads', LEAD_HEADERS).getDataRange().getValues().slice(1).filter(r => String(r[6]) === sel.home && r[8] !== 'test');
  const count = label => leads.filter(r => r[1] === label).length;
  const pick = (name, headers, map) => tab_(name, headers).getDataRange().getValues().slice(1).filter(r => String(r[1]) === sel.home).map(map).sort((a, b) => b.at - a.at).slice(0, 25);
  const closedOn = sel.closedOn, stmt = /^https:\/\/(drive|docs)\.google\.com\//.test(sel.statement) ? sel.statement : '';   // only a Google Drive link, only after closing
  return { ok: true, sellers: sel.names, home: sel.home, page: sel.page, listed: sel.listed, status: sel.status, closed: closedOn ? new Date(closedOn).getTime() : null, statement: closedOn ? stmt : '',
    photoDay: sel.photoDay, prep: prepView_(sel.code), facts: factsView_(sel.code), gallery: galleryFor_(sel.listingId, sel.home),
    metrics: { visitors: Object.keys(seen).length, visitors7: Object.keys(seen7).length, shared, scans, tours: count('Tour request'), following: count('Following the home'), questions: count('Question about the home') },
    updates: pick('Seller updates', UPDATE_HEADERS, r => ({ at: new Date(r[0]).getTime(), title: String(r[2]), text: String(r[3]), from: String(r[4]) })),
    marketing: sellerSteps_(tab_('Marketing', MARKETING_HEADERS).getDataRange().getValues().slice(1).filter(r => String(r[1]) === sel.home).map(r => ({ at: new Date(r[0]).getTime(), what: String(r[2]), reach: String(r[3]) }))
      .concat(tab_('Photo shoots', SHOOT_HEADERS).getDataRange().getValues().slice(1).filter(r => (r[3] || r[11]) && homeKey_(sel.home) && homeKey_(r[1]) === homeKey_(sel.home)).map(r => ({ at: new Date(r[6] || r[10]).getTime(), what: 'Photos ordered', reach: '' })))).slice(0, 25),   // only a confirmed order (Rainier's order number or appointment), never a request or draft   // filter first, then keep 25, so early milestones never drop off
    schedule: schedule_(sel.home),
    timeline: tab_('Seller timeline', TIMELINE_HEADERS).getDataRange().getValues().slice(1).filter(r => String(r[1]) === sel.home && r[2]).map(r => ({ at: r[0] ? new Date(r[0]).getTime() : null, what: String(r[2]), note: String(r[3] || ''), done: /done|complete/i.test(String(r[4] || '')) })),
    showings: pick('Showings', SHOWING_HEADERS, r => ({ at: new Date(r[0]).getTime(), interest: String(r[2]), feedback: String(r[3]) })),
    portals: latest_(tab_('Portals', PORTAL_HEADERS).getDataRange().getValues().slice(1).filter(r => String(r[1]) === sel.home), 2, r => ({ at: new Date(r[0]).getTime(), site: String(r[2]), views: num_(r[3]), saves: num_(r[4]), notes: String(r[5] || '') })),
    market: tab_('Market', MARKET_HEADERS).getDataRange().getValues().slice(1).filter(r => String(r[1]) === sel.home || String(r[1]) === '*').map(r => ({ month: r[0] instanceof Date ? Utilities.formatDate(r[0], 'America/Los_Angeles', 'yyyy-MM') : String(r[0]).slice(0, 7), area: String(r[2]), median: num_(r[3]), sold: num_(r[4]), active: num_(r[5]), dom: num_(r[6]), moi: num_(r[7]), stl: num_(r[8]), source: String(r[9] || '') })).sort((a, b) => a.month < b.month ? -1 : 1),
    questions: sellerQuestions_(sel.code), notes: portalNotes_(), checkins: tab_('Seller check-ins', CHECKIN_HEADERS).getDataRange().getValues().slice(1).filter(r => String(r[1]).toUpperCase() === sel.code).map(r => String(r[3] || '')),
    social: latest_(tab_('Social', SOCIAL_HEADERS).getDataRange().getValues().slice(1).filter(r => String(r[1]) === sel.home), 4, r => ({ at: new Date(r[0]).getTime(), network: String(r[2]), posted: r[3] ? new Date(r[3]).getTime() : null, url: String(r[4]), image: String(r[5] || ''), reach: num_(r[6]), views: num_(r[7]), interactions: num_(r[8]), clicks: num_(r[9]), spend: num_(r[10]), paidReach: num_(r[11]) })),
    at: now };
}

// a seller's own questions and the answers they may see. Quiet hours: an answer written 8 PM to 8 AM Pacific shows from 8 AM.
function sellerQuestions_(code) {
  const now = new Date();
  const visible = at => { if (!at) return false; const t = new Date(at), h = Number(Utilities.formatDate(t, 'America/Los_Angeles', 'H'));
    if (h >= 8 && h < 20) return true; const next = new Date(t.getTime() + (h >= 20 ? 24 * 36e5 : 0)), day = Utilities.formatDate(next, 'America/Los_Angeles', 'yyyy-MM-dd');
    return Utilities.formatDate(now, 'America/Los_Angeles', 'yyyy-MM-dd HH') >= day + ' 08'; };
  return tab_('Seller questions', QUESTION_HEADERS).getDataRange().getValues().slice(1).filter(r => String(r[1]).toUpperCase() === code)
    .map(r => { const ok = /^(answered|fixed)/i.test(String(r[8])) && visible(r[9]); return { at: new Date(r[0]).getTime(), q: String(r[4]), a: ok ? String(r[6]) : '', pending: !ok }; })
    .sort((a, b) => b.at - a.at).slice(0, 20);
}
// "get ahead" notes Chris approved in the weekly review: shown to every seller at that stage
function portalNotes_() {
  return tab_('Portal notes', NOTE_HEADERS).getDataRange().getValues().slice(1).filter(r => r[2] && r[3] && !/^no/i.test(String(r[4] || 'yes')))
    .map(r => ({ stage: String(r[0]).toLowerCase(), from: Number(r[1]) || 0, title: String(r[2]), text: String(r[3]) }));
}

function num_(v) { const n = Number(String(v == null ? '' : v).replace(/[^\d.]/g, '')); return String(v) === '' || isNaN(n) ? null : n; }
// newest row per key column (a site, or a post link)
function latest_(rows, keyCol, map) {
  const out = {}; rows.forEach(r => { const k = String(r[keyCol]); if (!k) return; const t = new Date(r[0]).getTime(); if (!out[k] || t >= out[k].t) out[k] = { t, r }; });
  return Object.keys(out).map(k => map(out[k].r));
}

/* ---------------- emails ---------------- */
function notifyAgent_(type, label, v) {
  const first = v.name.split(' ')[0];
  const rows = [['Phone', '<a href="tel:' + v.phone.replace(/[^\d+]/g, '') + '">' + esc_(v.phone) + '</a> &nbsp;\u00b7&nbsp; <a href="sms:' + v.phone.replace(/[^\d+]/g, '') + '">Text</a>'],
    ['Email', '<a href="mailto:' + esc_(v.email) + '">' + esc_(v.email) + '</a>']];
  if (type === 'tour') rows.push(['Working with an agent', esc_(v.agent)], ['Buying', esc_(v.financing)]);
  if (type === 'open-house') { rows.push(['Working with an agent', esc_(v.agent)]); if (v.offmarket || /Updated/.test(label)) rows.push(['Unlisted', v.offmarket ? 'Interested in a consult' : 'Not interested now']); if (v.value) rows.push(['Value report', 'Yes' + (v.address ? '' : ' (no address yet)')]); }
  if (type === 'off-market') { rows.push(['Meet', esc_(v.meeting || 'In person')]); rows.push(['Likely fit', /Under \$750K/.test(v.wants) ? 'Inside Track (under $750K)' : /\$/.test(v.wants) ? 'By Invitation candidate ($750K+, owner outreach)' : 'Price not given yet']); if (v.wants) rows.push(['Looking for', esc_(v.wants)]); if (v.areas) rows.push(['Areas', esc_(v.areas)]); }
  if (v.when) rows.push(['Preferred time', esc_(v.when)]);
  if (v.address) rows.push(['Their home', esc_(v.address)]);
  if (v.question && type !== 'open-house' && type !== 'off-market') rows.push(['Question', esc_(v.question)]);
  if (v.category) rows.push(['Help with', esc_(v.category)]);
  rows.push(['Home', esc_(v.listing || '\u2014')], ['Came from', esc_(v.source || 'direct') + ' \u00b7 ' + esc_(v.page || '')]);
  const html = shell_('<p style="margin:0 0 6px;font:12px Arial;letter-spacing:.18em;color:#8C6A43;text-transform:uppercase">' + esc_(label) + '</p>' +
    '<h1 style="font:400 30px/1.15 Georgia,serif;margin:0 0 18px">' + esc_(v.name) + '</h1>' +
    '<table style="border-collapse:collapse;width:100%;font:15px/1.5 Arial">' + rows.map(r => '<tr><td style="padding:9px 12px 9px 0;color:#5E584E;vertical-align:top;white-space:nowrap">' + r[0] + '</td><td style="padding:9px 0;border-bottom:1px solid #EFEBE4">' + r[1] + '</td></tr>').join('') + '</table>' +
    '<p style="font:14px/1.6 Arial;color:#5E584E;margin:22px 0 0">Reply to this email to reach ' + esc_(first) + ' directly. It\u2019s also logged in your \u201c' + SHEET_NAME + '\u201d Google Sheet.</p>');
  const subject = label + ' \u2014 ' + v.name + (v.listing ? ' \u00b7 ' + v.listing : '');
  const opts = { htmlBody: html, replyTo: v.email, name: 'Ranch Leads' };
  if (ALSO_NOTIFY.length) opts.cc = ALSO_NOTIFY.join(',');
  GmailApp.sendEmail(AGENT_EMAIL, subject, label + ': ' + v.name + ' \u00b7 ' + v.phone + ' \u00b7 ' + v.email, opts);
}

function safeFirst_(name) {   // a first name only when it looks like one; otherwise no name at all
  const f = String(name || '').trim().split(/\s+/)[0] || '';
  return /^[A-Za-z][A-Za-z'\u2019-]{0,19}$/.test(f) ? f : '';
}
function knownHome_(listing) {   // the home's own address from the Listings tab when it's one of ours; otherwise "the home" (never the typed text)
  const k = homeKey_(String(listing || '').trim()); if (!k) return 'the home';
  const sh = book_().getSheetByName('Listings'), row = sh ? sh.getDataRange().getValues().slice(1).filter(r => r[0] && homeKey_(r[0]) === k)[0] : null;
  return row ? String(row[0]).split(',')[0].replace(/[^\w .#'-]/g, '').slice(0, 60) : 'the home';
}
function mailBudget_(email, kind) {   // one shared limit for every automatic email to the public: 25 an hour, one per person per kind a day
  const lk = LockService.getScriptLock(), held = lk.hasLock(); if (!held && !lk.tryLock(5000)) return false;   // already inside the queue's lock: don't take or release it again
  try { const c = CacheService.getScriptCache(), h = 'confh:' + Math.floor(Date.now() / 3600000), n = Number(c.get(h) || 0), once = 'conf1:' + kind + ':' + String(email || '').toLowerCase();
    if (n >= 25 || c.get(once)) return false; c.put(h, String(n + 1), 3700); c.put(once, '1', 86400); return true; } finally { if (!held) lk.releaseLock(); }
}
function confirm_(type, v) {
  if (!mailBudget_(v.email, type)) return false;   // the form can't be used to spam from Chris's Gmail
  const first = safeFirst_(v.name), home = knownHome_(v.listing);   // our own words only: never what a stranger typed (a name that isn't a name, a made-up home, a time, an address)
  const copy = {
    'tour': ['Your tour of ' + home, 'Thank you for asking to see ' + home + '. I\u2019ll confirm a time with you personally. If anything changes, just reply to this email.'],
    'valuation': ['Your home value request', 'Thank you for asking. I prepare every valuation personally \u2014 real recent sales, your home\u2019s upgrades and today\u2019s buyers, never an automated estimate. I\u2019ll be in touch shortly about your home.'],
    'follow': ['You\u2019re following ' + home, 'I\u2019ll personally let you know when the price changes, an open house is set, or the status changes. Nothing else.'],
    'question': ['Your question about ' + home, 'Thanks for your question. I\u2019ll reply personally, usually the same day.'],   // never repeats what a stranger typed
    'alerts': ['New Tehaleh listings', 'You\u2019re on my list for new homes in Tehaleh. When one of ours comes on the market, I\u2019ll send it to you first.'],
    'updates': ['The Retreat at Glacier Pointe', 'I\u2019ll write when there\u2019s real news on the clubhouse opening \u2014 and only then.'],
    'community-tour': ['Your Tehaleh tour', 'I\u2019d love to show you around \u2014 trails, parks and neighborhoods. I\u2019ll reach out to plan a time.'],
    'open-house-reminder': ['Open house reminder', 'You\u2019re set. I\u2019ll send one reminder before the open house.'],
    'open-house': ['Thanks for visiting ' + home, 'It was great having you at the open house today.' + (v.offmarket ? ' I\u2019ll also reach out about a consult for Unlisted, our off-market buyer program. Most agents wait for the right home to come on the market; we go hunting for it.' : '') + (v.value && v.address ? ' I\u2019ll prepare your updated home value report personally.' : '') + ' If a question comes up about the home, just reply here.'],
    'off-market': ['Your Unlisted consult', 'Thank you for reaching out. Most agents wait for the right home to come on the market. We don\u2019t. We go hunting, investing our own time and funds, and every year we help clients secure their dream homes before anyone else knows they\u2019re available. It starts with an in-person consult (or video if that\u2019s easier) to get very clear on what you want, where, and how you\u2019re buying. I\u2019ll reach out personally to set a time.'],
    'home-edit': ['Your introduction', 'I\u2019ll introduce you to one trusted professional for what you need. Referral relationships and any fees are always disclosed before you engage anyone.']
  }[type];
  const unsub = type === 'follow' ? '<p style="font:12px Arial;color:#8A8378;margin:18px 0 0"><a style="color:#8A8378" href="' + ScriptApp.getService().getUrl() + '?api=unsub&e=' + encodeURIComponent(v.email) + '&t=' + token_(v.email) + '">Stop following this home</a></p>' : '';
  const html = shell_('<h1 style="font:400 28px/1.2 Georgia,serif;margin:0 0 16px">Thank you' + (first ? ', ' + esc_(first) : '') + '.</h1><p style="font:16px/1.65 Arial;margin:0 0 16px">' + esc_(copy[1]) + '</p>' +
    '<p style="font:16px/1.65 Arial;margin:0">\u2014 ' + AGENT_NAME + '</p>' + unsub);
  GmailApp.sendEmail(v.email, copy[0], copy[1] + '\n\n\u2014 ' + AGENT_NAME + '\n' + BRAND + ' \u00b7 ' + AFFILIATION, { htmlBody: html, replyTo: AGENT_EMAIL, name: AGENT_NAME + ' \u00b7 ' + BRAND });
  return true;
}

/* ---------------- open house sign-in: changes after signing in ----------------
   The guest's thank-you waits two minutes, so if they change their mind (say, untick Unlisted)
   the one email they get matches what they finally chose. A change after it went out gets one short note. */
function queueConfirm_(type, v) {
  const p = PropertiesService.getScriptProperties();
  p.setProperty('pend:' + v.email, JSON.stringify({ type: type, v: v, at: Date.now() }));
  try {
    if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'flushConfirms_')) ScriptApp.newTrigger('flushConfirms_').timeBased().after(2 * 60 * 1000).create();
  } catch (err) { console.error('timer', err); flushConfirms_(true); }   // no timer allowed: send now rather than never
}
function flushConfirms_(all) {
  const lk = LockService.getScriptLock();
  if (!lk.tryLock(10000)) { try { ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'flushConfirms_').forEach(t => ScriptApp.deleteTrigger(t)); ScriptApp.newTrigger('flushConfirms_').timeBased().after(60 * 1000).create(); } catch (e) { } return; }   // busy: try again in a minute
  try { flushConfirmsLocked_(all); } finally { lk.releaseLock(); } }
function flushConfirmsLocked_(all) {
  const p = PropertiesService.getScriptProperties(), props = p.getProperties(), now = Date.now(); let left = 0;
  try { ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'flushConfirms_').forEach(t => ScriptApp.deleteTrigger(t)); } catch (e) {}
  Object.keys(props).filter(k => k.indexOf('pend:') === 0).forEach(k => {
    let x; try { x = JSON.parse(props[k]); } catch (e) { p.deleteProperty(k); return; }
    if (all !== true && now - x.at < 100000) { left++; return; }
    p.deleteProperty(k);
    try { if (confirm_(x.type, x.v)) CacheService.getScriptCache().put('sent:' + x.v.email, JSON.stringify({ offmarket: !!x.v.offmarket, value: !!x.v.value }), 21600); } catch (err) { console.error('confirmation', err); }
  });
  if (left) try { ScriptApp.newTrigger('flushConfirms_').timeBased().after(60 * 1000).create(); } catch (e) { flushConfirmsLocked_(true); }
}
function openHouseUpdate_(v, d) {
  const prev = clean_(d.prevEmail, 120).toLowerCase() || v.email, emails = [prev, v.email], day = 864e5, now = Date.now();
  const lock = LockService.getScriptLock(); if (!lock.tryLock(15000)) return { ok: false, reason: 'Busy for a moment \u2014 please try again.' };
  let before = null;
  try {
    const sh = tab_('Leads', LEAD_HEADERS), rows = sh.getDataRange().getValues();
    const find = label => { for (let i = rows.length - 1; i > 0; i--) if (rows[i][1] === label && emails.indexOf(String(rows[i][4]).toLowerCase()) > -1 && String(rows[i][6]) === v.listing && now - new Date(rows[i][0]).getTime() < day) return i + 1; return 0; };
    const at = find('Open house sign-in'); if (!at) return null;              // nothing to fix: treat it as a new sign-in
    const old = String(rows[at - 1][5]);
    before = { offmarket: /Unlisted/.test(old), value: !!find('Home value request') && !/Withdrawn/.test(String(rows[find('Home value request') - 1][9])) };
    sh.getRange(at, 3, 1, 4).setValues([[v.name, v.phone, v.email, details_('open-house', v)]]);
    const va = find('Home value request');
    if (v.value && v.address) { if (va) sh.getRange(va, 3, 1, 4).setValues([[v.name, v.phone, v.email, 'Home: ' + v.address + ' (from open house sign-in)']]), sh.getRange(va, 10).setValue('New');
      else sh.appendRow([new Date(), 'Home value request', v.name, v.phone, v.email, 'Home: ' + v.address + ' (from open house sign-in)', v.listing, v.page, v.source, 'New']); }
    else if (va) sh.getRange(va, 10).setValue('Withdrawn');
  } finally { lock.releaseLock(); }
  const p = PropertiesService.getScriptProperties(), pend = p.getProperty('pend:' + prev);
  if (pend) {                                                          // thank-you not sent yet: it goes out with what they chose now
    p.deleteProperty('pend:' + prev); queueConfirm_('open-house', v);
  } else {
    const sent = JSON.parse(CacheService.getScriptCache().get('sent:' + prev) || 'null') || before;
    if (sent && (sent.offmarket !== !!v.offmarket || sent.value !== !!(v.value && v.address))) { try { changeNote_(v, sent, prev); } catch (err) { console.error(err); } }
    CacheService.getScriptCache().put('sent:' + v.email, JSON.stringify({ offmarket: !!v.offmarket, value: !!(v.value && v.address) }), 21600);   // what their emails now say
  }
  try { notifyAgent_('open-house', 'Updated open house sign-in', v); } catch (err) { console.error(err); }
  return { ok: true, updated: true };
}
function changeNote_(v, was, prev) {
  if (String(v.email).toLowerCase() !== String(prev || '').toLowerCase() || !CacheService.getScriptCache().get('sent:' + v.email) || !mailBudget_(v.email, 'change')) return;   // never to a newly typed address; capped like every receipt
  const first = safeFirst_(v.name), lines = [];
  if (was.offmarket && !v.offmarket) lines.push('No problem \u2014 I won\u2019t reach out about Unlisted. If you ever want to talk about it, just reply.');
  if (!was.offmarket && v.offmarket) lines.push('I\u2019ll reach out about a consult for Unlisted, our off-market buyer program.');
  if (was.value && !(v.value && v.address)) lines.push('I\u2019ve taken you off the list for a home value report.');
  if (!was.value && v.value && v.address) lines.push('I\u2019ll put together an updated home value report for you.');
  if (!lines.length) return;
  const text = 'Thanks for updating your details. ' + lines.join(' ');
  GmailApp.sendEmail(v.email, 'Your details are updated', text + '\n\n\u2014 ' + AGENT_NAME + '\n' + BRAND + ' \u00b7 ' + AFFILIATION,
    { htmlBody: shell_('<h1 style="font:400 28px/1.2 Georgia,serif;margin:0 0 16px">Got it' + (first ? ', ' + esc_(first) : '') + '.</h1><p style="font:16px/1.65 Arial;margin:0 0 16px">' + esc_(text) + '</p><p style="font:16px/1.65 Arial;margin:0">\u2014 ' + AGENT_NAME + '</p>'), replyTo: AGENT_EMAIL, name: AGENT_NAME + ' \u00b7 ' + BRAND });
}

/* ---------------- follower notices: the "follow this home" promise, kept ----------------
   A change people follow (new price, open house, under contract, sold, back on the market) puts one notice in the Office,
   in our own words, with how many followers it reaches. Nothing goes until Chris taps Send (Status "Approved"); then the
   next pass sends it, between 8 AM and 8 PM Pacific. */
function audience_(home, key) {   // who a notice goes to: a home's followers, or the people who asked for that list
  const off = {}, fol = tab_('Followers', FOLLOWER_HEADERS).getDataRange().getValues().slice(1), k = homeKey_(home), out = {}, list = /^(ohr|alerts|updates):/.test(key);
  fol.forEach(r => { if (r[3] && r[5] && ((list && String(r[4]) === '(all)') || homeKey_(r[4]) === k)) off[String(r[3]).toLowerCase()] = 1; });   // "(all)": off the lists, still free to follow a home later
  const add = e => { e = String(e || '').toLowerCase().trim(); if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && !off[e]) out[e] = 1; };
  const leads = label => tab_('Leads', LEAD_HEADERS).getDataRange().getValues().slice(1).filter(r => r[1] === label && String(r[8]) !== 'test');
  if (/^ohr:/.test(key)) leads('Open house reminder').filter(r => homeKey_(r[6]) === k).forEach(r => add(r[4]));
  else if (/^alerts:/.test(key)) leads('Wants new Tehaleh listings').forEach(r => add(r[4]));
  else if (/^updates:/.test(key)) leads('Wants Retreat clubhouse news').forEach(r => add(r[4]));
  else fol.forEach(r => { if (r[3] && !r[5] && String(r[4]) !== '(all)' && homeKey_(r[4]) === k) add(r[3]); });
  return Object.keys(out); }
function pageOf_(home) {   // the home's own public page, from the Listings tab
  const sh = book_().getSheetByName('Listings'), k = homeKey_(home), r = sh ? sh.getDataRange().getValues().slice(1).filter(x => x[0] && homeKey_(x[0]) === k)[0] : null;
  return r && /^https:\/\//.test(String(r[5])) ? String(r[5]) : SITE_URL; }
function ohDay_(id) { const m = /^OH-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})-(\d{2})(\d{2})/.exec(String(id)); if (!m) return null;   // the date lives in the open house id
  const t = (h, mi) => { const H = Number(h), x = H % 12 || 12; return x + (mi !== '00' ? ':' + mi : '') + (H < 12 ? ' AM' : ' PM'); };
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  return { ymd: m[1] + '-' + m[2] + '-' + m[3], label: Utilities.formatDate(d, 'America/Los_Angeles', 'EEEE, MMMM d') + ', ' + t(m[4], m[5]) + '\u2013' + t(m[6], m[7]) }; }
function ohLive_() {   // latest status per open house id: a later "Canceled" row cancels it
  const last = {}; tab_('Open houses', OPENHOUSE_HEADERS).getDataRange().getDisplayValues().slice(1).forEach(r => { if (r[0]) last[r[0]] = r; });
  return last; }
function retireNotices_(home, keep) {   // waiting notices for a home that no longer fit (status changed, open house canceled)
  const sh = tab_('Follower notices', NOTICE_HEADERS), v = sh.getDataRange().getValues(), k = homeKey_(home);
  for (let i = 1; i < v.length; i++) if (homeKey_(v[i][1]) === k && /^ready$/i.test(String(v[i][5])) && !keep(String(v[i][7]))) sh.getRange(i + 1, 6).setValue('Replaced'); }
function followerNotice_(home, key, title, message) {
  try {
    const sh = tab_('Follower notices', NOTICE_HEADERS), rows = sh.getDataRange().getValues().slice(1);
    if (rows.some(r => String(r[7]) === key)) return false;   // already made: no extra reads
    const n = audience_(home, key).length; if (!n) return false;
    const kind = key.split(':')[0];
    if (/^(pending|sold|back)$/.test(kind)) retireNotices_(home, x => /^(alerts):/.test(x));   // a status change makes older price, open house and status notices wrong
    if (kind === 'price') retireNotices_(home, x => !/^price:/.test(x));                    // a newer price replaces an older one
    sh.appendRow([Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd HH:mm'), home, title, message, n, 'Ready', '', key]);
    return true;
  } catch (e) { console.log('notice: ' + e); return false; } }
function sendFollowerNotices_() {
  const tz = 'America/Los_Angeles', hour = Number(Utilities.formatDate(new Date(), tz, 'H')); if (hour < 8 || hour >= 20) return;   // quiet hours: it waits for 8 AM
  const lk = LockService.getScriptLock(), held = lk.hasLock(); if (!held && !lk.tryLock(20000)) return;   // one pass at a time: never twice
  try {
    const sh = tab_('Follower notices', NOTICE_HEADERS), v = sh.getDataRange().getValues(), today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), live = ohLive_();
    for (let i = 1; i < v.length; i++) {
      const st = String(sh.getRange(i + 1, 6).getValue()).trim(), key = String(v[i][7] || '');   // read again right before acting
      if (/^(ohr|oh):/.test(key) && /^ready$/i.test(st)) { const id = key.split(':')[1], d = ohDay_(id); if ((d && d.ymd < today) || (live[id] && /cancel/i.test(live[id][5]))) { sh.getRange(i + 1, 6).setValue('Expired'); continue; } }
      if (!/^approved$/i.test(st)) continue;
      if (/^(ohr|oh):/.test(key)) { const id = key.split(':')[1], d = ohDay_(id); if ((d && d.ymd < today) || (live[id] && /cancel/i.test(live[id][5]))) { sh.getRange(i + 1, 6, 1, 2).setValues([['Expired', 'The open house passed or was canceled before it went out']]); continue; } }
      const done = JSON.parse(PropertiesService.getScriptProperties().getProperty('fnsent:' + key) || '{}');
      const left = audience_(String(v[i][1]), key).filter(e => !done[e]);
      if (MailApp.getRemainingDailyQuota() < left.length + 5) { sh.getRange(i + 1, 7).setValue('Waiting: Gmail\u2019s daily sending limit; it goes out tomorrow'); continue; }
      sh.getRange(i + 1, 6).setValue('Sending'); SpreadsheetApp.flush();
      try { const n = notifyFollowers(String(v[i][1]), String(v[i][2]), String(v[i][3]), key, done);
        sh.getRange(i + 1, 6, 1, 2).setValues([['Sent', Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm') + ' \u00b7 ' + n]]); }
      catch (e) { sh.getRange(i + 1, 6, 1, 2).setValues([['Approved', 'Paused: ' + String(e.message || e).slice(0, 150) + ' (the rest go out next pass; nobody gets it twice)']]); }
    }
  } finally { if (!held) lk.releaseLock(); }
}
function ohReminders_() {   // "I'll send one reminder before the open house": the day before, a notice waits for Chris's Send
  const tz = 'America/Los_Angeles', tom = Utilities.formatDate(new Date(Date.now() + 864e5), tz, 'yyyy-MM-dd');
  const pageHome = {}, ls = book_().getSheetByName('Listings'); (ls ? ls.getDataRange().getValues().slice(1) : []).forEach(r => { const pg = String(r[5] || '').replace(/\/+$/, '').split('/').pop().replace(/\.html$/i, ''); if (r[0] && pg) pageHome[pg] = String(r[0]); });
  const live = ohLive_();
  Object.keys(live).forEach(id => { const r = live[id], d = ohDay_(id); if (!d || d.ymd !== tom || /cancel/i.test(r[5]) || !pageHome[r[1]]) return;
    const a = pageHome[r[1]]; followerNotice_(a, 'ohr:' + id, 'Open house reminder', 'A quick reminder: there\u2019s an open house at ' + a.split(',')[0] + ' on ' + d.label + '. We look forward to seeing you there.'); }); }
/* Run from the editor when something changes, e.g. notifyFollowers('19917 145th St E', 'New price', '19917 145th St E is now $760,000.') */
function notifyFollowers(listing, title, message, key, done) {   // run by hand for one home: only that home's followers hear about it
  if (!listing || !title || !message) return 'Name the home, a title and a message.';
  const seen = {}, props = PropertiesService.getScriptProperties(), page = pageOf_(listing); done = done || {};
  audience_(listing, key || '').forEach(email => { if (done[email]) return; seen[email] = 1;
    const link = ScriptApp.getService().getUrl() + '?api=unsub&e=' + encodeURIComponent(email) + '&t=' + token_(email) + (/^(ohr|alerts|updates):/.test(key || '') ? '&l=1' : '');
    const html = shell_('<p style="margin:0 0 6px;font:12px Arial;letter-spacing:.18em;color:#8C6A43;text-transform:uppercase">' + esc_(listing) + '</p><h1 style="font:400 28px/1.2 Georgia,serif;margin:0 0 14px">' + esc_(title) + '</h1><p style="font:16px/1.65 Arial;margin:0 0 16px">' + esc_(message) + '</p><p style="font:16px/1.65 Arial;margin:0"><a href="' + page + '">' + (/^updates:/.test(key || '') ? 'Learn more' : 'See the home') + ' \u2192</a></p><p style="font:12px Arial;color:#8A8378;margin:18px 0 0"><a style="color:#8A8378" href="' + link + '">Stop these emails</a></p>');
    GmailApp.sendEmail(email, title + ' \u00b7 ' + listing, message + '\n\nStop these emails: ' + link, { htmlBody: html, replyTo: AGENT_EMAIL, name: AGENT_NAME + ' \u00b7 ' + BRAND });
    done[email] = 1; if (key) props.setProperty('fnsent:' + key, JSON.stringify(done));   // who already has it: a retry never sends twice
  });
  return Object.keys(done).length + ' told';
}

/* Run once from the editor: creates the Sheet, then sends you a test email. */
function setup() {
  tab_('Leads', LEAD_HEADERS); tab_('Followers', FOLLOWER_HEADERS); tab_('Activity', ACTIVITY_HEADERS);
  tab_('Sellers', SELLER_HEADERS); tab_('Seller updates', UPDATE_HEADERS); tab_('Marketing', MARKETING_HEADERS); tab_('Showings', SHOWING_HEADERS);
  notifyAgent_('tour', 'TEST \u2014 Tour request', { name: 'Test Buyer', phone: '(253) 555-0100', email: AGENT_EMAIL, agent: 'No', financing: 'Pre-approved', when: 'Saturday morning', listing: '19917 145th St E', page: 'setup', source: 'test' });
  return 'Sheet ready: ' + book_().getUrl();
}

/* ---------------- helpers ---------------- */
function details_(type, v) {
  if (type === 'tour') return 'Agent: ' + v.agent + ' \u00b7 Buying: ' + v.financing + (v.when ? ' \u00b7 When: ' + v.when : '');
  if (type === 'valuation') return 'Home: ' + v.address;
  if (type === 'question') return v.question;
  if (type === 'home-edit') return 'Help with: ' + v.category;
  if (type === 'open-house') return 'Agent: ' + v.agent + (v.offmarket ? ' \u00b7 Wants Unlisted consult' : '') + (v.value ? ' \u00b7 Value report' + (v.address ? ': ' + v.address : '') : '');
  if (type === 'off-market') return 'Unlisted consult \u00b7 ' + (v.meeting || 'In person') + (v.when ? ' \u00b7 ' + v.when : '') + ' \u00b7 Wants: ' + (v.wants || '\u2014') + ' \u00b7 Areas: ' + (v.areas || '\u2014');
  return '';
}
function book_() {   // the engine's one Sheet. Never makes a new one when an ID is set: a passing Google error used to swap in an empty Sheet (Dec 1, 2026)
  if (book_.ss) return book_.ss;
  const props = PropertiesService.getScriptProperties(), id = props.getProperty('SHEET_ID'), good = props.getProperty('SHEET_ID_OK');
  const open = x => { let err = null; for (let i = 0; i < 3; i++) { try { return SpreadsheetApp.openById(x); } catch (e) { err = e; if (i < 2) Utilities.sleep(1500 * (i + 1)); } } throw new Error('The engine could not open its Sheet (' + err + '). Nothing was written.'); };
  const rows = (ss, n) => { const t = ss.getSheetByName(n); return t ? t.getLastRow() : 0; };
  if (id) { const ss = open(id);
    if (rows(ss, 'Sellers') > 1) { if (good !== id) props.setProperty('SHEET_ID_OK', id); return (book_.ss = ss); }
    // Self-heal (Dec 1, 2026): SHEET_ID points at a Sheet with no data at all, and the last Sheet that had sellers still opens: go back to it.
    // A deliberate move to a new Sheet must also delete SHEET_ID_OK (DEPLOY.md), or the engine switches back.
    const cache = CacheService.getScriptCache(), empty = rows(ss, 'Sellers') <= 1 && rows(ss, 'Listings') <= 1 && rows(ss, 'Leads') <= 1;
    if (empty && good && good !== id && !cache.get('heal-tried')) {
      let back = null; try { back = SpreadsheetApp.openById(good); } catch (e) { back = null; }
      if (back && rows(back, 'Sellers') > 1) { props.setProperty('SHEET_ID', good); book_.ss = back;
        try { back.getSheetByName('Checks') && back.getSheetByName('Checks').appendRow([new Date(), 'Engine', '', 'Fixed itself', 'The engine was pointed at an empty Sheet and switched back to your real one. Nothing for you to do.']); } catch (e) { }   // Chris sees it in Needs you
        return back; }
      cache.put('heal-tried', '1', 3600); }   // couldn't heal: don't pay for it again for an hour
    return (book_.ss = ss); }
  const ss = SpreadsheetApp.create(SHEET_NAME); props.setProperty('SHEET_ID', ss.getId()); return (book_.ss = ss);
}
function tab_(name, headers) {
  const ss = book_();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.getSheets().length === 1 && ss.getSheets()[0].getLastRow() === 0 && ss.getSheets()[0].getName() !== 'Leads' && name === 'Leads' ? ss.getSheets()[0].setName(name) : ss.insertSheet(name);
    sh.appendRow(headers); sh.setFrozenRows(1); sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sh;
}
function token_(email) {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('SECRET');
  if (!secret) { secret = Utilities.getUuid(); props.setProperty('SECRET', secret); }
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(String(email).toLowerCase(), secret)).slice(0, 16);
}
function shell_(inner) {
  return '<div style="background:#F7F5F1;padding:28px 12px"><div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #D9D2C6;padding:30px 28px;color:#1E2327">' + inner +
    '<div style="border-top:1px solid #EFEBE4;margin-top:26px;padding-top:14px;font:11px Arial;letter-spacing:.16em;color:#8C6A43">' + BRAND.toUpperCase() + ' &nbsp;|&nbsp; <span style="letter-spacing:0;color:#5E584E">' + AFFILIATION + '</span></div></div></div>';
}
function clean_(s, n) { const t = String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n); return /^([=+@]|-\S)/.test(t) ? "'" + t : t; }   // a typed value can never become a Sheet formula (the ' is hidden in the cell)
function esc_(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

/* ---------- office.ranchpnw.com: the Hub outside Claude. Runs as Chris; every call needs his private office key. ---------- */
function setupOffice() { // run once from the editor; copy the key from the log into office.ranchpnw.com the first time you open it
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('OFFICE_KEY');
  if (!key) { key = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8); props.setProperty('OFFICE_KEY', key); }
  console.log('Your office password is in Project Settings \u2192 Script properties \u2192 OFFICE_KEY. Change it there to any password you like (10+ characters).');
  console.log(props.getProperty('ANTHROPIC_API_KEY') ? 'AI key: set' : 'AI key: not set yet. Project Settings, Script properties, add ANTHROPIC_API_KEY.');
  CalendarApp.getDefaultCalendar(); GmailApp.getAliases();
}
function officeOk_(k) { // Chris's office password (Script property OFFICE_KEY); 8 wrong tries locks the office for an hour
  const key = PropertiesService.getScriptProperties().getProperty('OFFICE_KEY'), cache = CacheService.getScriptCache();
  if (!key) return false; const ok = typeof k === 'string' && k.length === key.length && k === key; if (ok) return true;   // the right key always works: strangers can't lock Chris out
  const fails = Number(cache.get('officeFails') || 0); cache.put('officeFails', String(fails + 1), 3600); if (fails >= 8) Utilities.sleep(3000);   // wrong guesses just get slow
  return false;
}
// Every address on a draft or send is checked against the agent's real mail first (Chris, Nov 30, 2026: a lender's address
// copied without its dot bounced. "That cannot happen again, ever."). Same address with different dots or a +tag in his mail
// -> refused, the real one named. Gmail addresses are exempt (Gmail ignores dots). Never seen anywhere -> a new contact, allowed.
function checkRecipients_(list) {   // same check as the Office and the Desk: a wrong-dots business address is refused; one a letter or two off asks first
  const RX = /[\w.+'-]+@[\w.-]+\.[a-z]{2,}/gi, want = list.map(x => (String(x).match(RX) || [''])[0].toLowerCase()).filter(Boolean); if (!want.length) return;
  const norm = e => { const p = e.split('@'); return p[0].replace(/\+.*$/, '').replace(/\./g, '') + '@' + p[1]; };
  const gm = d => /^(gmail|googlemail)\.com$/.test(d), apple = d => /^(me|mac|icloud)\.com$/.test(d);
  const dist = (a, b) => { if (Math.abs(a.length - b.length) > 2) return 9; let p = []; for (let j = 0; j <= b.length; j++) p[j] = j; for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; };
  const near = (e, k) => { const x = norm(e).split('@'), y = norm(k).split('@');
    if (k === e || (norm(k) === norm(e) && gm(x[1]))) return false;
    if (x[1] === y[1] && x[0] === y[0]) return 'hard';
    if (x[1] === y[1]) { if (x[0].replace(/\d/g, '') === y[0].replace(/\d/g, '')) return false; return dist(x[0], y[0]) <= (x[0].length < 10 ? 1 : 2) ? 'soft' : false; }
    return x[0] === y[0] && !(apple(x[1]) && apple(y[1])) && dist(x[1], y[1]) <= 2 ? 'soft' : false; };
  const heads = (q, n) => { const out = {}; GmailApp.search(q, 0, n).forEach(t => t.getMessages().forEach(m => ([m.getFrom(), m.getTo(), m.getCc()].join(',').match(RX) || []).forEach(e => { out[e.toLowerCase()] = 1; }))); return out; };
  let known = null; const people = () => { if (known) return known; known = {}; const ss = book_();
    ['Sellers', 'Deal contacts', 'Buyers', 'Past clients'].forEach(n => { const sh = ss.getSheetByName(n); if (sh) sh.getDataRange().getValues().forEach(r => (r.join(' ').match(RX) || []).forEach(e => { known[e.toLowerCase()] = 1; })); }); return known; };
  const cache = CacheService.getScriptCache();
  want.forEach(e => { const d = e.split('@')[1], l = e.split('@')[0];
    if (heads('from:' + e + ' OR to:' + e + ' OR cc:' + e, 5)[e]) return;
    const pool = Object.assign({}, people()); if (pool[e]) return;
    if (!gm(d)) Object.assign(pool, heads('from:' + d + ' OR to:' + d + ' OR cc:' + d, 50));
    if (l.length > 4) Object.assign(pool, heads('from:' + l + ' OR to:' + l + ' OR cc:' + l, 10));
    let hard = null, soft = null; Object.keys(pool).forEach(k => { const n = near(e, k); if (n === 'hard') hard = hard || k; else if (n === 'soft') soft = soft || k; });
    if (hard) throw new Error('Wrong address: ' + e + ' isn\u2019t in your email, but ' + hard + ' is. Use ' + hard + '.');
    if (soft && !cache.get('addrok:' + e)) { cache.put('addrok:' + e, '1', 600); throw new Error('Check the address: did you mean ' + soft + '? If ' + e + ' is right, tap again and it goes.'); } });
}
function threadOut_(t) {
  const ms = t.getMessages(), last = ms[ms.length - 1], first = ms[0], url = 'https://mail.google.com/mail/u/0/#all/' + t.getId();
  const mOut = m => ({ id: m.getId(), sender: m.getFrom(), subject: m.getSubject(), snippet: m.getPlainBody().replace(/\s+/g, ' ').slice(0, 400), date: m.getDate().toISOString(), viewUrl: url });
  return { id: t.getId(), viewUrl: url, messageCount: ms.length, messages: [mOut(last)], first: mOut(first) };
}
function calOut_(c, ev) {
  const me = Session.getEffectiveUser().getEmail(), guests = ev.getGuestList(true).map(g => ({ email: g.getEmail(), responseStatus: ({ YES: 'accepted', NO: 'declined', MAYBE: 'tentative', INVITED: 'needsAction', OWNER: 'accepted' })[String(g.getGuestStatus())] || 'needsAction', self: g.getEmail() === me }));
  const all = ev.isAllDayEvent(), st = all ? Utilities.formatDate(ev.getAllDayStartDate(), 'America/Los_Angeles', 'yyyy-MM-dd') : ev.getStartTime().toISOString();
  return { id: ev.getId(), summary: ev.getTitle(), start: all ? { date: st } : { dateTime: st }, location: ev.getLocation(), htmlLink: 'https://calendar.google.com/calendar/r/day/' + Utilities.formatDate(ev.getStartTime(), 'America/Los_Angeles', 'yyyy/M/d'),
    organizer: { email: ev.getCreators()[0] || '', self: ev.isOwnedByMe() }, attendees: guests, status: 'confirmed', myStatus: String(ev.getMyStatus()) };
}
// the Office sends HTML with the branded signature; its headshot arrives as inline attachment 0 (cid:att0)
function mailOpts_(a) {
  const o = {}, list = x => (Array.isArray(x) ? x : [x]).filter(y => /@/.test(String(y || ''))).join(',');
  if (list(a.cc)) o.cc = list(a.cc); if (list(a.bcc)) o.bcc = list(a.bcc);   // CC and BCC go out as typed
  const files = (a.attachments || []).filter(x => x && x.content && !x.inline).map(x => Utilities.newBlob(Utilities.base64Decode(String(x.content).replace(/-/g, '+').replace(/_/g, '/')), x.mimeType || 'application/octet-stream', x.filename || 'file'));
  if (files.length) o.attachments = files;   // a changed or re-made draft keeps its files (the TC's mutual packet PDF, for one)
  if (!a.htmlBody) return o;
  o.htmlBody = String(a.htmlBody); const att = (a.attachments || [])[0];
  if (att && att.inline && att.content) o.inlineImages = { att0: Utilities.newBlob(Utilities.base64Decode(att.content), att.mimeType || 'image/jpeg', att.filename || 'photo.jpg') };
  return o;
}
function replyGoesTo_(m, to) {   // Gmail's own reply goes to the Reply-To (or the sender): use it only when that is exactly who he named
  const at = v => (String(v || '').match(/[\w.+'-]+@[\w.-]+\.[a-z]{2,}/gi) || []).map(x => x.toLowerCase());
  const who = at(m.getReplyTo() || m.getFrom()), want = to.map(x => String(x).toLowerCase());
  return who.length === want.length && who.every(x => want.indexOf(x) >= 0);
}
function replyAllGoesTo_(m, to, cc) {   // Gmail's reply-all: the sender (or Reply-To) plus everyone on To and CC, minus the agent's own addresses
  const at = v => (String(v || '').match(/[\w.+'-]+@[\w.-]+\.[a-z]{2,}/gi) || []).map(x => x.toLowerCase()), bare = e => e.replace(/\+[^@]*@/, '@');
  const mine = {}; [Session.getEffectiveUser().getEmail()].concat(GmailApp.getAliases()).forEach(x => { mine[bare(String(x).toLowerCase())] = 1; });
  const uniq = l => l.filter((x, i) => l.indexOf(x) === i && !mine[bare(x)]);
  const all = uniq(at(m.getReplyTo() || m.getFrom()).concat(at(m.getTo()), at(m.getCc()))), want = uniq(at([].concat(to || [], cc || []).join(',')));
  return all.length > 0 && all.length === want.length && all.every(x => want.indexOf(x) >= 0);
}
function officeCall_(server, name, a) {
  a = a || {};
  if (server === 'Google Sheets') {
    const ss = book_();
    if (name === 'get_values') { const v = ss.getRange(a.range).getDisplayValues(); while (v.length && !v[v.length - 1].some(x => x !== '')) v.pop(); return { values: v }; }   // blank rows in the middle stay, like the Sheets API, so row numbers line up
    if (name === 'update_values') { const v = a.values || [[]], r = ss.getRange(a.range); r.offset(0, 0, v.length, Math.max.apply(null, v.map(x => x.length))).setValues(v.map(x => x.concat(Array(Math.max.apply(null, v.map(y => y.length)) - x.length).fill('')))); return { ok: true }; }
    if (name === 'append_values') { const sh = ss.getSheetByName(String(a.range).split('!')[0].replace(/'/g, '')); (a.values || []).forEach(r => sh.appendRow(r)); return { ok: true }; }
  }
  if (server === 'Gmail') {
    if (name === 'create_draft' || name === 'send_message') {   // never a misspelled address (Chris, Nov 30, 2026), drafts made elsewhere included
      let list = [].concat(a.to || [], a.cc || [], a.bcc || []);
      if (a.draftId) { const m = GmailApp.getDraft(String(a.draftId)).getMessage(); list = [m.getTo(), m.getCc(), m.getBcc()].join(',').split(','); }
      checkRecipients_(list);
    }
    if (name === 'send_message') {                        // only ever called by the agent's own Send tap in the Office
      if (a.replyToMessageId) { const m = GmailApp.getMessageById(String(a.replyToMessageId)), to = (a.to || []).filter(x => /@/.test(x));
        if (!to.length) throw new Error('No recipient');
        if (replyGoesTo_(m, to)) { m.reply(String(a.body || ''), mailOpts_(a)); return { ok: true, viewUrl: 'https://mail.google.com/mail/u/0/#sent' }; }   // same person Gmail would answer: a true reply in the thread
        if (replyAllGoesTo_(m, to, a.cc)) { const o = mailOpts_(a); delete o.cc; m.replyAll(String(a.body || ''), o); return { ok: true, viewUrl: 'https://mail.google.com/mail/u/0/#sent' }; }   // everyone on it, exactly as shown: a true reply-all in the thread
        GmailApp.sendEmail(to.join(','), String(a.subject || ('Re: ' + m.getSubject())), String(a.body || ''), mailOpts_(a)); return { ok: true, viewUrl: 'https://mail.google.com/mail/u/0/#sent' }; }   // anyone else: sent to exactly who he saw
      if (a.draftId) { GmailApp.getDraft(String(a.draftId)).send(); return { ok: true, viewUrl: 'https://mail.google.com/mail/u/0/#sent' }; }   // his tap on a draft he saw sends that draft
      const to = (a.to || []).filter(x => /@/.test(x)).join(','); if (!to) throw new Error('No recipient');
      GmailApp.sendEmail(to, String(a.subject || ''), String(a.body || ''), mailOpts_(a));
      return { ok: true, viewUrl: 'https://mail.google.com/mail/u/0/#sent' };
    }
    if (name === 'get_thread') {                          // read-only: the whole back-and-forth, for reply detection and reading deal emails
      const t = GmailApp.getThreadById(String(a.threadId || '')); if (!t) throw new Error('Thread not found');
      const full = a.messageFormat === 'PLAIN_TEXT';
      return { id: t.getId(), messages: t.getMessages().map(m => { const b = m.getPlainBody(); const o = { id: m.getId(), sender: m.getFrom(), subject: m.getSubject(), date: m.getDate().toISOString(), snippet: b.replace(/\s+/g, ' ').slice(0, 200) };
        if (full) { o.plaintextBody = b.slice(0, 8000); o.attachments = m.getAttachments({ includeInlineImages: false }).map(x => ({ filename: x.getName() })); } return o; }) };
    }
    if (name === 'search_threads') return { threads: GmailApp.search(String(a.query || 'in:inbox'), 0, Math.min(50, a.pageSize || 20)).map(threadOut_) };
    if (name === 'create_draft') {
      const body = String(a.body || ''); let d;
      if (a.replyToMessageId) { const m = GmailApp.getMessageById(a.replyToMessageId), to = (a.to || []).filter(x => /@/.test(x));
        d = !to.length || replyGoesTo_(m, to) ? m.createDraftReply(body, mailOpts_(a)) : GmailApp.createDraft(to.join(','), String(a.subject || ('Re: ' + m.getSubject())), body, mailOpts_(a)); }   // named recipients always win over Gmail's guess
      else d = GmailApp.createDraft((a.to || []).join(','), String(a.subject || ''), body, mailOpts_(a));
      return { id: d.getId(), viewUrl: 'https://mail.google.com/mail/u/0/#drafts' };
    }
    // Drafts in the Office on office.ranchpnw.com, like on claude.ai (Chris, Dec 1, 2026): read one, change it, or remove one he replaced
    const split = v => String(v || '').split(',').map(x => x.trim()).filter(x => /@/.test(x));
    if (name === 'get_draft') { const d = GmailApp.getDraft(String(a.draftId || '')); if (!d) throw new Error('Draft not found'); const m = d.getMessage();
      if (a.messageFormat === 'RAW') return { id: d.getId(), raw: Utilities.base64EncodeWebSafe(m.getRawContent()) };
      return { id: d.getId(), threadId: m.getThread().getId(), subject: m.getSubject(), sender: m.getFrom(), toRecipients: split(m.getTo()), ccRecipients: split(m.getCc()), bccRecipients: split(m.getBcc()), plaintextBody: m.getPlainBody(), htmlBody: m.getBody(), viewUrl: 'https://mail.google.com/mail/u/0/#drafts?compose=' + d.getId() }; }
    if (name === 'update_draft') { const d = GmailApp.getDraft(String(a.draftId || '')); if (!d) throw new Error('Draft not found'); const m = d.getMessage(), o = mailOpts_(a);
      if (!o.cc && m.getCc()) o.cc = m.getCc(); if (!o.bcc && m.getBcc()) o.bcc = m.getBcc();
      d.update(m.getTo(), String(a.subject != null ? a.subject : m.getSubject()), String(a.body || ''), o); return { id: d.getId() }; }
    if (name === 'delete_draft') { const d = GmailApp.getDraft(String(a.draftId || '')); if (d) d.deleteDraft(); return { ok: true }; }
  }
  if (server === 'Google Calendar') {
    const cal = id => CalendarApp.getCalendarById(id) || CalendarApp.getDefaultCalendar();
    if (name === 'list_events') { const c = cal(a.calendarId); return { events: c.getEvents(new Date(a.startTime), new Date(a.endTime || Date.now() + 2 * 864e5)).slice(0, a.pageSize || 25).map(ev => calOut_(c, ev)) }; }
    if (name === 'create_event') { const ev = cal(a.calendarId).createEvent(String(a.summary || 'Event'), new Date(a.startTime), new Date(a.endTime), { location: a.location || '' }); return { id: ev.getId() }; }
    if (name === 'respond_to_event') { const ev = cal(a.calendarId).getEventById(a.eventId); ev.setMyStatus(a.responseStatus === 'accepted' ? CalendarApp.GuestStatus.YES : CalendarApp.GuestStatus.NO); return { ok: true }; }
  }
  throw new Error(server + ' isn\u2019t connected in the office yet.');
}
function officeAi_(prompt, opts) {
  const key = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
  if (!key) throw new Error('AI key not set yet.');
  const r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({ model: (opts && opts.model) || 'claude-haiku-5-5', max_tokens: 4000, messages: [{ role: 'user', content: String(prompt) + '\n\nReply with JSON only.' }] }) });
  const j = JSON.parse(r.getContentText()); if (r.getResponseCode() !== 200) throw new Error((j.error && j.error.message) || 'AI error');
  const t = (j.content || []).map(c => c.text || '').join('').trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  return JSON.parse(t);
}
// The gallery job's own credential (Codex review, Dec 3, 2026): the job never holds the office key. Shaped like the save path's writer
// keys (source/design/save-path.md on claude/durable-saves): Script property WRITER_KEYS = JSON { <SHA-256 of the key, base64 web-safe,
// no padding>: { actor, agent, entities } }. A key whose entities include "preview-job" may call the six worker steps below and nothing
// else. The office key is refused for them on purpose: a job that still runs with Chris's key fails loudly instead of keeping owner power.
const PREVIEW_WORKER_OPS = { previewClaim: d => previewClaim_(d), previewBeat: d => previewBeat_(d), previewReady: d => previewReady_(d),
  previewPushing: d => previewPushing_(d), previewLive: d => previewLive_(d), previewFail: d => previewFail_(d) };
function keyDigest_(s) { return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)).replace(/=+$/, ''); }   // = saveDigest_
function writerKey_(key) {   // the named worker a key stands for, or null. The stored value is the key's hash, never the key.
  if (typeof key !== 'string' || key.length < 20) return null;
  if (key === PropertiesService.getScriptProperties().getProperty('OFFICE_KEY')) return null;   // the office key is the owner's, even if it was added here by mistake
  let keys = {}; try { keys = JSON.parse(PropertiesService.getScriptProperties().getProperty('WRITER_KEYS') || '{}'); } catch (e) { return null; }
  const w = keys && Object.prototype.hasOwnProperty.call(keys, keyDigest_(key)) ? keys[keyDigest_(key)] : null;
  if (!w || !/^[a-z0-9-]{2,40}$/.test(String(w.actor || ''))) return null;
  return { actor: String(w.actor), agent: String(w.agent || 'owner'), entities: Array.isArray(w.entities) ? w.entities.map(String) : [] };
}
function workerPost_(d, W) {
  if (W.entities.indexOf('preview-job') < 0 || !Object.prototype.hasOwnProperty.call(PREVIEW_WORKER_OPS, d.op)) return { ok: false, reason: 'This key can’t do that.' };
  if (d.op === 'previewClaim') freshen_();   // as the office's calls do: relinks and counts are brought up to date before a job is handed out
  try { return PREVIEW_WORKER_OPS[d.op](d); } catch (err) { return { ok: false, reason: String(err && err.message || err).slice(0, 300) }; }
}
function officePost_(d) {
  const W = writerKey_(d.key); if (W) return workerPost_(d, W);   // checked first: a worker key never counts as a wrong office password
  if (!officeOk_(d.key)) return { ok: false, reason: 'locked' };
  if (Object.prototype.hasOwnProperty.call(PREVIEW_WORKER_OPS, d.op)) return { ok: false, reason: 'The gallery job’s steps take the job’s own key (WRITER_KEYS), not the office key.' };
  if (d && d.op && d.op !== 'ping') freshen_();
  try {
    if (d.op === 'ping') { const me = Session.getEffectiveUser().getEmail(); let al = []; try { al = GmailApp.getAliases(); } catch (e) { } return { ok: true, me: me, emails: [me].concat(al).map(x => String(x).toLowerCase()), ai: !!PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY') }; }
    if (d.op === 'tool') return { ok: true, result: officeCall_(d.server, d.name, d.input) };
    if (d.op === 'listingStatus') {                       // remove (or restore) a listing: the row stays, only Status changes
      const sh = tab_('Listings', ['Address']), v = sh.getRange(1, 1, sh.getLastRow(), 1).getDisplayValues(), want = String(d.address || '').trim();
      let row = -1; v.forEach((r, i) => { if (i && String(r[0]).trim() === want) row = i + 1; });
      if (row < 2) return { ok: false, reason: 'Listing not found' };
      sh.getRange(row, 4).setValue(clean_(d.status, 20) || 'Removed'); return { ok: true, row: row };
    }
    if (d.op === 'photosFolder') return photosFolder_(d);   // link (or just check) a listing's Drive folder
    if (d.op === 'planRequired') return planRequired_(d);
    if (d.op === 'photosIn') return photosIn_({ id: d.id, address: d.address }, d.retry ? 'Chris tapped Retry' : '');   // "Photos are in Drive": one job per listing and folder
    if (d.op === 'galleryApprove') return galleryApprove_(d);   // Chris's "Publish gallery": recorded with who and when; the next job run publishes it
    if (d.op === 'portalSellers') return portalSellers_(d);     // the sellers' names and emails, from Chris
    if (d.op === 'portalAccess') return portalAccess_(d);       // Chris's "Enable seller access"
    if (d.op === 'ask') return ask_(d);                       // the Concierge: lookup first, cheapest model that fits, every call logged
    if (d.op === 'askReport') return askReport_();            // repeated questions worth turning into an answer, a button or a workflow
    if (d.op === 'ai') return { ok: true, result: officeAi_(d.prompt, d.opts) };
    if (d.op === 'story') {                                  // Unlisted hunt stories from past off-market deals
      const f = d.story || {}, c = k => clean_(f[k], 600);
      tab_('Unlisted stories', ['Added', 'Neighborhood', 'Year', 'Address (private)', 'They wanted', 'How we found it', 'Consult to keys', 'Why it never listed', 'Client quote', 'Can share', 'Photo', 'Level', 'Status'])
        .appendRow([new Date(), c('area'), c('year'), c('address'), c('wanted'), c('found'), c('timeline'), c('why'), c('quote'), c('share'), c('photo'), c('level'), 'Draft']);
      return { ok: true };
    }
    if (d.op === 'stories') {
      const rows = tab_('Unlisted stories', ['Added']).getDataRange().getValues().slice(1);
      return { ok: true, stories: rows.map(r => ({ at: new Date(r[0]).getTime(), area: String(r[1]), year: String(r[2]), level: String(r[11] || ''), status: String(r[12] || '') })).reverse() };
    }
    if (d.op === 'prep') {                                   // every seller's checklist progress, their own items and home facts
      const rows = tab_('Sellers', SELLER_HEADERS).getDataRange().getValues().slice(1).filter(r => r[0]);
      return { ok: true, sellers: rows.map(r => { const sel = seller_(r[0]); return { code: sel.code, names: sel.names, home: sel.home, status: sel.status, photoDay: sel.photoDay, prep: prepView_(sel.code), facts: factsView_(sel.code, true) }; }) };
    }
    if (d.op === 'prepItem') {                               // Chris's own items for one seller: add, edit, remove
      const sel = seller_(d.code); if (!sel) return { ok: false, reason: 'No seller with that code' };   // Chris's own office: works before the portal is open too
      const text = clean_(d.text, 200);
      if (d.action === 'add') { if (!text) return { ok: false, reason: 'Empty item' }; prepSet_(sel.code, sel.home, 'c-' + Date.now().toString(36), { item: text, from: 'Chris' }); }
      else if (d.action === 'edit') { if (!text) return { ok: false, reason: 'Empty item' }; prepSet_(sel.code, sel.home, clean_(d.key, 40), { item: text }, 'Chris'); }
      else if (d.action === 'remove') prepSet_(sel.code, sel.home, clean_(d.key, 40), { from: 'Removed' }, 'Chris');
      return { ok: true, prep: prepView_(sel.code) };
    }
    if (d.op === 'photoDay') {                               // the date the countdown in the seller portal points at
      const sh = tab_('Sellers', SELLER_HEADERS), rows = sh.getDataRange().getValues(), code = String(d.code || '').toUpperCase();
      if (sh.getRange(1, 7).getValue() !== 'Photo day') sh.getRange(1, 7).setValue('Photo day').setFontWeight('bold');
      for (let i = 1; i < rows.length; i++) if (String(rows[i][0]).toUpperCase() === code) { sh.getRange(i + 1, 7).setValue(d.date ? new Date(d.date + 'T12:00:00') : ''); return { ok: true }; }
      return { ok: false, reason: 'No seller with that code' };
    }
    return { ok: false, reason: 'unknown' };
  } catch (err) { return { ok: false, reason: String(err && err.message || err).slice(0, 300) }; }
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ---------------- buyer portal (buyers.html) ----------------
   One row per buyer in "Buyers". The code is their sign-in; the agent column picks whose name and phone they see.
   Questions come one at a time: the standard set below, plus any row in "Buyer asks" (Code = a buyer's code, or * for everyone).
   Answers land in "Buyer answers". Photos, screenshots and files are emailed to the agent who runs this script (never to anyone else)
   so they stay in Chris's own Gmail; the row records that they came. Homes (suggested, loved, or loved-but-sold) live in "Buyer homes". */
const BUYER_HEADERS = ['Code', 'Buyers', 'Agent', 'Started', 'Stage', 'Areas', 'Price', 'Top 3', 'Unlisted', 'Phone', 'Email', 'Came from', 'Notes'];
const BUYER_ASK_HEADERS = ['When', 'Code', 'Key', 'Question', 'Why we ask', 'Kind', 'Options', 'Status'];
const BUYER_ANSWER_HEADERS = ['When', 'Code', 'Key', 'Question', 'Answer', 'Files', 'Seen'];
const BUYER_HOME_HEADERS = ['When', 'Code', 'Address', 'Link', 'Note', 'Their take', 'Added by', 'Status'];
const BUYER_UPDATE_HEADERS = ['When', 'Code', 'Title', 'Message', 'From'];
const AGENT_HEADERS = ['Key', 'Name', 'Phone', 'Team'];
const BUYER_STAGES = ['Getting started', 'Consult', 'Pre-approved', 'Searching', 'Touring', 'Offer', 'Under contract', 'Keys'];
const BUYER_ASKS = [   // the standard first questions; kind: pick (one), many (up to max), text, photo
  { key: 'top3', q: 'If you could only have three things, what would they be?', why: 'Your top three decide which homes I show you, so we see four great ones instead of forty.', kind: 'many', max: 3,
    options: ['Location', 'Yard', 'Single level', 'Garage or shop', 'A view', 'Schools', 'Short commute', 'New construction', 'Room to grow', 'Move-in ready', 'Character', 'Under budget'] },
  { key: 'where', q: 'Where do you picture yourself?', why: 'I watch these areas every morning, on and off the market.', kind: 'many', max: 6,
    options: ['Gig Harbor', 'Fox Island', 'Tacoma', 'Bonney Lake / Tehaleh', 'Lake Tapps', 'Puyallup', 'Federal Way', 'Enumclaw', 'Open to ideas'] },
  { key: 'when', q: 'When would you love to be moved in?', why: 'Timing changes the strategy, and sometimes the best home is one that isn\u2019t listed yet.', kind: 'pick',
    options: ['As soon as possible', '1 to 3 months', '3 to 6 months', '6 to 12 months', 'Just exploring'] },
  { key: 'lender', q: 'Have you talked with a lender yet?', why: 'A strong pre-approval is what makes a seller say yes. If you haven\u2019t, I\u2019ll connect you with someone great.', kind: 'pick',
    options: ['Yes, I\u2019m pre-approved', 'Talked, not approved yet', 'Not yet', 'Paying cash'] },
  { key: 'price', q: 'What price range feels right?', why: 'Just a starting point. We\u2019ll fine-tune it together.', kind: 'text', placeholder: 'e.g. $650K to $750K' },
  { key: 'sell', q: 'Do you have a home to sell first?', why: 'If you do, we plan both moves together so you only move once.', kind: 'pick', options: ['Yes', 'No', 'I rent'] },
  { key: 'inspo', q: 'Show me a home you love.', why: 'A screenshot from any app, a listing link or a photo tells me more than a checklist ever could.', kind: 'photo' },
  { key: 'last', q: 'If you\u2019ve bought before, how did it go?', why: 'Tell me what you loved and what you\u2019d change, and I\u2019ll do it your way.', kind: 'text', placeholder: 'Optional', optional: true }
];
function agents_() {
  const sh = tab_('Agents', AGENT_HEADERS);
  if (sh.getLastRow() < 2) { sh.appendRow(['Chris', 'Chris Ranch', '(253) 335-5630', BRAND]); sh.appendRow(['Hannah', 'Hannah Ranch', '(253) 709-9633', BRAND]); }
  const out = {}; sh.getDataRange().getValues().slice(1).forEach(r => { if (r[0]) out[String(r[0])] = { name: String(r[1]), phone: String(r[2]), tel: '+1' + String(r[2]).replace(/\D/g, '').slice(-10), team: String(r[3] || BRAND) }; });
  return out;
}
function buyer_(code) {
  code = String(code || '').trim().toUpperCase(); if (code.length < 6) return null;
  const sh = tab_('Buyers', BUYER_HEADERS), rows = sh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) if (String(rows[i][0]).toUpperCase() === code) { const r = rows[i];
    return { row: i + 1, code, names: String(r[1]), agent: String(r[2] || 'Chris'), stage: String(r[4] || 'Getting started'), areas: String(r[5] || ''), price: String(r[6] || ''), top3: String(r[7] || ''), unlisted: String(r[8] || ''), email: String(r[10] || '') }; }
  return null;
}
function newBuyerCode_(names) {
  const ini = (String(names).match(/\b[A-Za-z]/g) || ['B']).slice(0, 2).join('').toUpperCase().padEnd(2, 'X');
  return ini + '-' + Utilities.getUuid().replace(/[^A-Z0-9]/gi, '').toUpperCase().replace(/[O0I1]/g, '').slice(0, 6);
}
function buyerAsks_(b) {
  const done = {}; tab_('Buyer answers', BUYER_ANSWER_HEADERS).getDataRange().getValues().slice(1).forEach(r => { if (String(r[1]).toUpperCase() === b.code) done[String(r[2])] = 1; });
  const extra = tab_('Buyer asks', BUYER_ASK_HEADERS).getDataRange().getValues().slice(1)
    .filter(r => (String(r[1]).toUpperCase() === b.code || String(r[1]) === '*') && !/off|done/i.test(String(r[7] || '')) && r[3])
    .map(r => ({ key: String(r[2] || 'ask-' + new Date(r[0]).getTime()), q: String(r[3]), why: String(r[4] || ''), kind: /photo|file|upload/i.test(r[5]) ? 'photo' : /many/i.test(r[5]) ? 'many' : /pick|choice/i.test(r[5]) ? 'pick' : 'text', options: String(r[6] || '').split('|').map(s => s.trim()).filter(Boolean), from: 'agent' }));
  const all = extra.concat(BUYER_ASKS);   // the agent's own questions come first
  return { open: all.filter(a => !done[a.key]), total: all.length, answered: all.filter(a => done[a.key]).length };
}
function buyerView_(code) {
  const chk = codeOk_('b', code, buyer_); if (chk.limited) return { ok: false, reason: 'Too many attempts. Try again in a few minutes.' };
  const b = chk.hit; if (!b) return { ok: false, reason: 'That code didn\u2019t match.' };
  const ag = agents_(), agent = ag[b.agent] || ag.Chris, mine = (name, H) => tab_(name, H).getDataRange().getValues().slice(1).filter(r => String(r[1]).toUpperCase() === b.code);
  return { ok: true, code: b.code, names: b.names, agent, stage: b.stage, stages: BUYER_STAGES, top3: b.top3, areas: b.areas, price: b.price, unlisted: b.unlisted,
    asks: buyerAsks_(b),
    homes: mine('Buyer homes', BUYER_HOME_HEADERS).filter(r => !/removed/i.test(r[7])).map(r => ({ at: new Date(r[0]).getTime(), address: String(r[2]), link: /^https?:\/\//.test(r[3]) ? String(r[3]) : '', note: String(r[4] || ''), take: String(r[5] || ''), by: String(r[6] || ''), status: String(r[7] || '') })).sort((x, y) => y.at - x.at).slice(0, 40),
    updates: mine('Buyer updates', BUYER_UPDATE_HEADERS).map(r => ({ at: new Date(r[0]).getTime(), title: String(r[2]), text: String(r[3]), from: String(r[4] || agent.name) })).sort((x, y) => y.at - x.at).slice(0, 20),
    at: Date.now() };
}
// files from the buyer: emailed to the agent's own inbox; returns a short note for the sheet
function buyerFiles_(b, what, files) {
  const list = (Array.isArray(files) ? files : []).slice(0, 4), blobs = [];
  let total = 0;
  if (!list.length) return '';
  const c = CacheService.getScriptCache(), dk = 'files:' + b.code + ':' + new Date().toDateString(), today = Number(c.get(dk) || 0); if (today >= 20) return 'Files not sent: daily limit reached';   // no one can flood the inbox
  list.forEach((f, i) => { const data = String(f && f.data || ''); total += data.length; if (!data || total > 24e6) return;
    const m = /^(image\/(jpeg|png|webp|heic|heif|gif)|application\/pdf)$/.exec(String(f.type)); if (!m) return;   // photos and PDFs only
    const ext = m[0] === 'application/pdf' ? 'pdf' : m[2].replace('jpeg', 'jpg'), base = clean_(f.name, 60).replace(/^'/, '').replace(/\.[^.]*$/, '').replace(/[^\w .-]/g, '') || ('file-' + (i + 1));
    try { blobs.push(Utilities.newBlob(Utilities.base64Decode(data), m[0], base + '.' + ext)); } catch (e) {} });
  c.put(dk, String(today + blobs.length), 21600);
  if (!blobs.length) return '';
  const subject = 'Buyer portal \u00b7 ' + b.names + ' \u00b7 ' + clean_(what, 80) + ' \u00b7 ' + b.code;
  try { GmailApp.sendEmail(AGENT_EMAIL, subject, b.names + ' sent ' + blobs.length + ' file(s) from their buyer portal: ' + what, { attachments: blobs, name: 'Ranch buyer portal' }); }
  catch (e) { console.error('buyer files', e); return 'Files didn\u2019t save'; }
  return blobs.length + ' file(s) in your Gmail: "' + subject + '"';
}
function buyerPost_(type, d) {
  if (type === 'buyer-pass') return buyerPass_(d);
  const b = buyerAuth_(d.code); if (!b) return { ok: false, reason: 'Please sign in again.' };
  const lock = LockService.getScriptLock(); if (!lock.tryLock(15000)) return { ok: false, reason: 'Busy for a moment \u2014 please try again.' };
  try {
    if (type === 'buyer-answer') {
      const key = clean_(d.key, 60), ans = clean_(d.answer, 1500), q = clean_(d.question, 300);
      const files = buyerFiles_(b, q || key, d.files);
      if (!ans && !files && !d.skip) return { ok: false, reason: 'Nothing to save yet.' };
      tab_('Buyer answers', BUYER_ANSWER_HEADERS).appendRow([new Date(), b.code, key, q, d.skip ? '(skipped)' : ans, files, '']);
      const sh = tab_('Buyers', BUYER_HEADERS), col = { top3: 8, where: 6, price: 7 }[key];
      if (col && ans) sh.getRange(b.row, col).setValue(ans);
      return { ok: true, asks: buyerAsks_(b) };
    }
    if (type === 'buyer-home') {   // a home they love, or one that sold before they could see it
      const link = clean_(d.link, 400), note = clean_(d.note, 800), gone = !!d.gotaway;
      const files = buyerFiles_(b, (gone ? 'A home that got away' : 'A home they love') + (link ? ': ' + link : ''), d.files);
      if (!link && !note && !files) return { ok: false, reason: 'Add a link, a screenshot or a note.' };
      tab_('Buyer homes', BUYER_HOME_HEADERS).appendRow([new Date(), b.code, clean_(d.address, 160) || (link ? 'Shared link' : 'Shared screenshot'), /^https?:\/\//.test(link) ? link : '', note + (files ? (note ? ' \u00b7 ' : '') + files : ''), gone ? 'Loved it' : '', 'Buyer', gone ? 'Got away' : 'They love']);
      try { GmailApp.sendEmail(AGENT_EMAIL, (gone ? 'A home got away \u00b7 ' : 'Your buyers sent a home \u00b7 ') + b.names, [clean_(d.address, 160), link, note].filter(Boolean).join('\n') + (files ? '\n(Files attached in their buyer portal)' : ''), { name: 'Ranch buyer portal' }); } catch (e) { }   // time-sensitive: he hears now, not when he next opens the Office
      return { ok: true };
    }
    if (type === 'buyer-take') {
      const sh = tab_('Buyer homes', BUYER_HOME_HEADERS), rows = sh.getDataRange().getValues(), at = Number(d.at) || 0, take = clean_(d.take, 40);
      for (let i = rows.length - 1; i > 0; i--) if (String(rows[i][1]).toUpperCase() === b.code && new Date(rows[i][0]).getTime() === at && String(rows[i][2]) === clean_(d.address, 160)) { sh.getRange(i + 1, 6).setValue(take); return { ok: true }; }
      return { ok: false, reason: 'That home moved. Pull to refresh.' };
    }
  } finally { lock.releaseLock(); }
  return { ok: false, reason: 'Unknown request' };
}
// the open house Buyer Pass: a guest with no agent starts their portal in one tap; the same email gets the same pass
function buyerPass_(d) {
  const name = clean_(d.name, 80), email = clean_(d.email, 120).toLowerCase(), phone = clean_(d.phone, 30);
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, reason: 'Please sign in first.' };
  if (/^yes/i.test(String(d.agent || ''))) return { ok: false, reason: 'Your Buyer Pass is for buyers not already working with an agent.' };
  const lock = LockService.getScriptLock(); if (!lock.tryLock(15000)) return { ok: false, reason: 'Busy for a moment \u2014 please try again.' };
  try {
    const sh = tab_('Buyers', BUYER_HEADERS), rows = sh.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) if (String(rows[i][10]).toLowerCase() === email) {   // never hand an existing code to whoever types that email: Chris sends it himself
      tab_('Leads', LEAD_HEADERS).appendRow([new Date(), 'Buyer Pass asked again', name, phone, email, 'Already has a Buyer Pass (code ' + String(rows[i][0]).toUpperCase() + '). Send them their link.', clean_(d.listing, 160), clean_(d.page, 30), clean_(d.source, 40), 'New']);
      return { ok: true, again: true }; }
    const code = newBuyerCode_(name), home = clean_(d.listing, 160);
    sh.appendRow([code, name, 'Chris', new Date(), 'Getting started', '', '', '', d.offmarket ? 'Consult requested' : '', phone, email, 'Open house \u00b7 ' + home, clean_(d.verdict, 200)]);
    if (home) tab_('Buyer homes', BUYER_HOME_HEADERS).appendRow([new Date(), code, home, '', 'Toured at the open house', clean_(d.verdict, 40), 'Open house', 'Toured']);
    tab_('Leads', LEAD_HEADERS).appendRow([new Date(), 'Buyer Pass started', name, phone, email, 'Started a Buyer Pass at the open house (code ' + code + ')', home, clean_(d.page, 30), clean_(d.source, 40), 'New']);
    return { ok: true, code };
  } finally { lock.releaseLock(); }
}
/** Run once (optional): adds the buyer tabs and the Agents tab. Safe to run again. */
function setupBuyers() { tab_('Buyers', BUYER_HEADERS); tab_('Buyer asks', BUYER_ASK_HEADERS); tab_('Buyer answers', BUYER_ANSWER_HEADERS); tab_('Buyer homes', BUYER_HOME_HEADERS); tab_('Buyer updates', BUYER_UPDATE_HEADERS); agents_(); return 'Buyer tabs ready'; }

/* ---------------- one action, everywhere (rule 22) ----------------
   Runs with the watcher every 15 minutes. It compares each home's facts now (status, price, accepted offer,
   photo booking, closing) with what it saw last time, and when one changes it updates every place that shows it
   in the same pass, then writes one line to "What happened" so the Office and the Desk can show it.
   It changes facts and statuses only; anything a client reads as a message still waits for Chris (rule 1).
   The first run only remembers what is already true, so old history never floods the feed. */
const WHAT_HEADERS = ['When', 'Home', 'What happened', 'Updated', 'Started by'];
/* One system (Chris, Nov 28, 2026): don't wait for the 15-minute timer. Whenever a portal opens or the Office talks to the engine,
   catch up first (at most once a minute), so whoever is looking sees every change already carried everywhere. */
// A property holds ~9 KB; the ripple memory grows with every listing, so it's kept in numbered pieces
function bigGet_(props, name) { const n = Number(props.getProperty(name + '#n') || 0); if (!n) return props.getProperty(name); let t = ''; for (let i = 0; i < n; i++) t += props.getProperty(name + '#' + i) || ''; return t; }
function bigPut_(props, name, text) { const size = 8000, n = Math.ceil(text.length / size) || 1, o = {}; for (let i = 0; i < n; i++) o[name + '#' + i] = text.slice(i * size, (i + 1) * size); o[name + '#n'] = String(n);
  props.setProperties(o); props.deleteProperty(name); }
function freshen_() {
  const c = CacheService.getScriptCache(); if (c.get('freshened')) return; c.put('freshened', '1', 60);
  const lock = LockService.getScriptLock(); if (!lock.tryLock(3000)) return;
  try { ripple_(); } catch (e) { console.log('freshen: ' + e); } finally { lock.releaseLock(); }
}
function ripple_() {
  try { previewTick_(); } catch (e) { console.log('preview tick: ' + e); }
  const ss = book_(), get = n => { const sh = ss.getSheetByName(n); return sh ? sh.getDataRange().getValues() : []; };
  const props = PropertiesService.getScriptProperties(), saved = bigGet_(props, 'ripple'), first = !saved;
  let prev = {}; try { prev = JSON.parse(saved || '{}'); } catch (e) { }
  const tz = 'America/Los_Angeles', today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), seen = {};
  tab_('To do', TODO_HEADERS).getDataRange().getValues().slice(1).forEach(r => { seen[r[4]] = 1; });
  const now = {}, put = (k, a) => (now[k] = now[k] || { a: a });
  get('Listings').slice(1).forEach(r => { if (!r[0] || /removed/i.test(r[3])) return; const k = homeKey_(r[0]), o = put(k, String(r[0]));
    o.status = String(r[3] || ''); o.price = Number(String(r[2] || '').replace(/[^\d.]/g, '')) || 0; o.page = String(r[5] || '').replace(/\/+$/, '').split('/').pop().replace(/\.html$/i, ''); });
  const ohBy = {}, ohLast = {}; get('Open houses').slice(1).forEach(r => { if (r[0]) ohLast[r[0]] = r; });   // latest row per open house: a later "Canceled" row cancels it
  Object.keys(ohLast).forEach(id => { const r = ohLast[id]; if (!/cancel/i.test(String(r[5] || ''))) (ohBy[String(r[1])] = ohBy[String(r[1])] || []).push(String(r[0]) + '|' + r[2] + ' ' + r[3]); });
  Object.values(now).forEach(o => { o.oh = (ohBy[o.page] || []).sort(); });
  get('Offers').slice(1).forEach(r => { if (!r[1]) return; const k = homeKey_(r[1]); if (!now[k]) return;
    if (/accept|mutual|pending|under contract/i.test(String(r[9] || '')) && !/not accepted|unaccepted/i.test(String(r[9] || ''))) now[k].accepted = 1; });
  get('Deals').slice(1).forEach(r => { const k = homeKey_(r[1] || r[0]); if (!now[k]) return; const st = String(r[3] || ''); if (/closed|sold/i.test(st)) now[k].closed = 1; else if (/pending|contract|mutual/i.test(st)) now[k].accepted = 1; });   // one status per home: a deal marked pending counts too
  get('Photo shoots').slice(1).forEach(r => { const k = String(r[0] || ''); if (!now[k]) return; if (r[11]) now[k].appt = String(r[11]); if (/ready|deliver/i.test(r[2])) now[k].photos = 1; });
  Object.values(now).forEach(o => { o.pending = !!(o.accepted || /pending|contract/i.test(o.status)) ; o.closed = !!(o.closed || /sold|closed/i.test(o.status)); });
  if (first) { bigPut_(props, 'ripple', JSON.stringify(now)); return; }
  const log = (a, what, where) => tab_('What happened', WHAT_HEADERS).appendRow(["'" + Utilities.formatDate(new Date(), tz, "yyyy-MM-dd'T'HH:mm"), a, what, where.filter(Boolean).join(' \u00b7 '), 'Ripple']);
  const sellers = tab_('Sellers', SELLER_HEADERS), sv = sellers.getDataRange().getValues(), sRow = k => { for (let i = 1; i < sv.length; i++) if (sv[i][2] && homeKey_(sv[i][2]) === k) return i + 1; return 0; };
  const listingsSh = ss.getSheetByName('Listings'), lv = listingsSh ? listingsSh.getDataRange().getValues() : [], lRow = k => { for (let i = 1; i < lv.length; i++) if (lv[i][0] && homeKey_(lv[i][0]) === k && !/removed/i.test(lv[i][3])) return i + 1; return 0; };
  const tl = tab_('Seller timeline', TIMELINE_HEADERS), tlv = tl.getDataRange().getValues(), hasTl = (a, m) => tlv.some(r => homeKey_(r[1]) === homeKey_(a) && new RegExp(m, 'i').test(String(r[2])));
  Object.keys(now).forEach(k => { const o = now[k], p = prev[k] || {}, a = o.a, sr = sRow(k), lr = lRow(k);
    if (o.pending && !p.pending && !o.closed) {                                   // offer accepted, or marked pending anywhere
      const where = ['Office and Desk'];
      if (lr && !/pending|contract|sold|closed/i.test(listingsSh.getRange(lr, 4).getValue())) { listingsSh.getRange(lr, 4).setValue('Pending'); where.push('Listings: Pending'); }
      if (sr && !/pending|closed/i.test(sellers.getRange(sr, 6).getValue())) { sellers.getRange(sr, 6).setValue('Pending'); where.push('seller portal: Under contract'); }
      if (!hasTl(a, 'mutual')) { tl.appendRow([new Date(), a, 'Mutual acceptance', '', 'Done']); where.push('seller timeline'); }
      todo_('marketing', a, 'Public page: mark it under contract', 'page-pending:' + k, seen); where.push('public page queued');
      if (followerNotice_(a, 'pending:' + k, 'Under contract', a.split(',')[0] + ' is now under contract. Thank you for following it. If you\u2019d like to hear about homes like it, just reply.')) where.push('follower notice ready for your OK');
      where.push('contract tracking, under-contract posts and postcard queued');
      log(a, 'Under contract', where);
    }
    if (p.accepted && !o.accepted && !o.closed && lr && /^pending$/i.test(String(listingsSh.getRange(lr, 4).getValue()))) {   // acceptance undone ("Not accepted after all"): back on the market everywhere
      const where = ['Office and Desk', 'Listings: Active', 'public page'];
      listingsSh.getRange(lr, 4).setValue('Active'); o.status = 'Active'; o.pending = false;
      if (sr && /pending/i.test(sellers.getRange(sr, 6).getValue())) { sellers.getRange(sr, 6).setValue('Active'); where.push('seller portal: Active'); }
      tl.appendRow([new Date(), a, 'Back on the market', '', 'Done']); where.push('seller timeline');
      if (followerNotice_(a, 'back:' + k + ':' + today, 'Back on the market', a.split(',')[0] + ' is back on the market. If you\u2019d like to see it, just reply and I\u2019ll set up a time.')) where.push('follower notice ready for your OK');
      log(a, 'Back on the market', where);
    }
    if (o.appt && o.appt !== p.appt) {                                            // Rainier booked or moved the shoot
      const where = ['Office: Tell the sellers'], m = /([A-Za-z]+\s+\d{1,2},\s+\d{4})/.exec(o.appt), d = m ? new Date(m[1] + ' 12:00') : null;
      if (sr && d && !isNaN(d)) { sellers.getRange(sr, 7).setValue(d); where.push('seller portal countdown'); }
      log(a, (p.appt ? 'Photo shoot moved to ' : 'Photos booked for ') + o.appt, where);
    }
    if (o.photos && !p.photos) log(a, 'Photos are in', ['Office: launch started; tap Photos are in Drive for the sellers\u2019 preview', 'Order photos removed']);
    const isLive = st => /^(active|live|for sale)/i.test(st || '');
    if (isLive(o.status) && p.status !== undefined && !isLive(p.status) && !o.pending && !o.closed) {   // went live on the market
      const where = ['Office and Desk'];
      if (sr) { if (!/^active/i.test(sellers.getRange(sr, 6).getValue())) sellers.getRange(sr, 6).setValue('Active'); if (!sellers.getRange(sr, 5).getValue()) sellers.getRange(sr, 5).setValue(new Date()); where.push('seller portal: Live, day count started'); }
      if (!hasTl(a, 'live|listed|on the market')) { tl.appendRow([new Date(), a, 'Live on the market', '', 'Done']); where.push('seller timeline'); }
      todo_('social', a, 'Just listed', 'listed:' + k, seen); where.push('just-listed posts queued');
      if (/tehaleh/i.test(String((get('Listings').slice(1).filter(r => homeKey_(r[0]) === k)[0] || [])[1]) + ' ' + a) && followerNotice_(a, 'alerts:' + k, 'New in Tehaleh', 'A new Tehaleh home just came on the market: ' + a.split(',')[0] + (o.price ? ', offered at $' + o.price.toLocaleString('en-US') : '') + '. If you\u2019d like to see it, just reply and I\u2019ll set up a time.')) where.push('new-listing alert ready for your OK');
      log(a, 'Live on the market', where);
    }
    (p.oh ? (o.oh || []).filter(x => p.oh.indexOf(x) < 0) : []).forEach(x => {   // (the first pass after this change only records them)         // a new open house: pages and portal already read it live
      const when = x.split('|')[1];
      todo_('social', a, 'Open house invite: ' + when, 'oh:' + x.split('|')[0], seen);
      { const d = ohDay_(x.split('|')[0]); followerNotice_(a, 'oh:' + x.split('|')[0], 'Open house', 'There\u2019s an open house at ' + a.split(',')[0] + ' on ' + (d ? d.label : when) + '. Come see it in person.'); }
      log(a, 'Open house added: ' + when, ['public page', 'seller portal', 'open house invite posts queued']);
    });
    if (o.price && p.price && o.price !== p.price) {                              // price changed in the Sheet, the Office or the Desk
      todo_('marketing', a, 'New price $' + o.price.toLocaleString('en-US') + ': update the public page, the Desk and the portal; draft new-price posts', 'price:' + k + ':' + o.price, seen);
      followerNotice_(a, 'price:' + k + ':' + o.price, 'New price', a.split(',')[0] + ' is now offered at $' + o.price.toLocaleString('en-US') + '. If you\u2019d like to see it, just reply and I\u2019ll set up a time.');
      log(a, 'New price $' + o.price.toLocaleString('en-US') + ' (was $' + p.price.toLocaleString('en-US') + ')', ['Office and Desk', 'public page, portal and new-price posts queued']);
    }
    if (o.closed && !p.closed) {                                                  // closed
      const where = ['Office and Desk'];
      if (lr && !/sold|closed/i.test(listingsSh.getRange(lr, 4).getValue())) { listingsSh.getRange(lr, 4).setValue('Sold'); where.push('Listings: Sold'); }
      if (sr) { if (!/closed/i.test(sellers.getRange(sr, 6).getValue())) sellers.getRange(sr, 6).setValue('Closed'); if (!sellers.getRange(sr, 8).getValue()) sellers.getRange(sr, 8).setValue(new Date()); where.push('seller portal: Closed'); }
      if (!hasTl(a, 'closing|closed')) { tl.appendRow([new Date(), a, 'Closing day', '', 'Done']); where.push('seller timeline'); }
      todo_('marketing', a, 'Public page: mark it sold', 'page-sold:' + k, seen);
      followerNotice_(a, 'sold:' + k, 'Sold', a.split(',')[0] + ' has sold. Thank you for following it. If you\u2019d like to hear about homes like it, just reply.'); where.push('public page and just-sold posts queued');
      log(a, 'Closed', where);
    }
  });
  bigPut_(props, 'ripple', JSON.stringify(now));
  try { buyerRipple_(ss, log); } catch (e) { console.log('buyer ripple: ' + e); }
}
// A buyer's deal moves their portal: under contract -> "Under contract", closed -> "Keys". Status only; any message to them still waits for Chris.
// The deal is theirs when a "Buyer homes" row for that address is marked "Our deal", or when only one buyer has that home on their list.
function buyerRipple_(ss, log) {
  tab_('Buyer deals', ['When', 'Code', 'Address', 'Status']);
  const sh = ss.getSheetByName('Buyers'), hs = ss.getSheetByName('Buyer homes'), ds = ss.getSheetByName('Deals'); if (!sh || !hs || !ds) return;
  const bv = sh.getDataRange().getValues(), homes = hs.getDataRange().getValues().slice(1), deals = {};
  ds.getDataRange().getValues().slice(1).forEach(r => { if (r[1] && !/list|sell/i.test(String(r[2] || ''))) deals[homeKey_(r[1])] = r; });
  Object.keys(deals).forEach(k => {
    const d = deals[k], st = String(d[3] || ''), to = /closed|sold/i.test(st) ? 'Keys' : /pending|contract|mutual/i.test(st) ? 'Under contract' : ''; if (!to) return;
    const rows = homes.filter(r => r[1] && homeKey_(r[2]) === k && !/removed/i.test(String(r[7] || '')));
    const bd = ss.getSheetByName('Buyer deals'), linked = bd ? bd.getDataRange().getValues().slice(1).filter(r => r[1] && homeKey_(r[2]) === k) : [];
    const ours = linked.length ? linked.map(r => [0, r[1]]) : rows.filter(r => /our deal/i.test(String(r[7] || ''))); if (!ours.length) return;   // only a home Chris marked as their deal; never a guess
    const codes = [...new Set(ours.map(r => String(r[1])))]; if (codes.length !== 1) return;
    for (let i = 1; i < bv.length; i++) if (String(bv[i][0]) === codes[0]) {
      if (BUYER_STAGES.indexOf(String(bv[i][4])) >= BUYER_STAGES.indexOf(to)) return;
      sh.getRange(i + 1, 5).setValue(to); log(String(d[1]), 'Buyer ' + (bv[i][1] || codes[0]) + ': ' + to, ['Buyers tab', 'buyer portal path']); return; }
  });
}

/* ---------- Neighbor notes: "just listed near you" and "sold near you" for past clients ----------
 * Chris sets up two MLS saved searches that email him each day: new listings, and solds, for his counties.
 * Every few hours this reads those alert emails, pulls each address, and finds past clients who live close.
 * It writes matches to "Neighbor matches" (a short list, capped each week). Nothing is sent: the Office shows
 * each note with Email and Text buttons that open on his phone, filled in, and he taps Send himself.
 * Past clients come from his KW Command export, pasted into the "Past clients" tab.
 * Chris's taps (opened, skipped, skip this person) are kept in "Neighbor log", one row per tap, never edited.
 * Off until a real alert email has been checked against the parser: Script property NB_ON = yes turns it on. */
const PAST_CLIENT_HEADERS = ['Name', 'Email', 'Phone', 'Address', 'City', 'Lat', 'Lng', 'Notes'];
const NEIGHBOR_MATCH_HEADERS = ['Found', 'Kind', 'Home', 'Price', 'Client', 'Client email', 'Client phone', 'Miles', 'Key', 'Subject', 'Note', 'Client address', 'Client id'];
const NEIGHBOR_LOG_HEADERS = ['When', 'Key', 'Action', 'Client id', 'Client name'];
const NB = { on: '', miles: 0.5, weekCap: 10, coolDays: 42, clientGeo: 150, homeGeo: 60, query: 'newer_than:3d -in:sent -in:chats (from:matrix OR from:flexmls OR from:nwmls OR from:paragon) (subject:("new listing" OR "new listings" OR "just listed" OR "sold" OR "closed"))' };
function setupNeighbors() { tab_('Past clients', PAST_CLIENT_HEADERS); tab_('Neighbor matches', NEIGHBOR_MATCH_HEADERS); tab_('Neighbor log', NEIGHBOR_LOG_HEADERS); return 'Neighbor tabs ready'; }
function nbOpt_(k) { const v = PropertiesService.getScriptProperties().getProperty('NB_' + k.toUpperCase()); return v == null || v === '' ? NB[k] : (typeof NB[k] === 'number' ? Number(v) : v); }   // Chris can change the radius, cap or search without code
function neighborsTick_() {   // called from the 15-minute trigger; does the work at most every 3 hours, never holding up lead forms
  if (!/^y/i.test(String(nbOpt_('on')))) return;
  const p = PropertiesService.getScriptProperties(), c = CacheService.getScriptCache();
  if (Date.now() - Number(p.getProperty('nbLast') || 0) < 3 * 3600 * 1000 || c.get('nbRunning')) return;
  c.put('nbRunning', '1', 600);
  try { neighbors_(); p.setProperty('nbLast', String(Date.now())); } finally { c.remove('nbRunning'); }
}
const NB_SKIP = /price (change|reduc|drop|improve)|back on (the )?market|\bpending\b|contingent|expired|withdrawn|cancell?ed|extended/i;
const NB_FOOT = /unsubscribe|copyright|\(c\)|all rights reserved|privacy|office address|our office|brokerage|this email|manage (your )?(alerts|search)/i;
// Pull "street, city, WA" addresses (and the price and listed/sold status next to each) out of an alert email.
function nbParse_(subject, body) {
  const text = String(body).replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>|<\/(p|div|tr|td|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;/g, "'").replace(/&copy;/g, '(c)').replace(/[ \t]+/g, ' ');
  const re = /\b(\d{1,6}[A-Z]?\s+(?:[NSEW]{1,2}\s+)?(?:\d{1,3}(?:st|nd|rd|th)\s+|[A-Za-z.'-]+\s+){1,4}(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Ct|Court|Pl|Place|Way|Blvd|Boulevard|Cir|Circle|Ter|Terrace|Loop|Pkwy|Hwy|Trl|Trail|Ridge|Point|Pt)\.?(?:\s+[NSEW]{1,2})?(?:\s*(?:#|Unit|Apt)\s*[\w-]+)?)\s*,?\s*\n?\s*([A-Za-z][A-Za-z .'-]{1,28}?)\s*,\s*(?:WA|Washington)\b(?:\s+(\d{5}))?/gi;
  const hits = []; let m;
  while ((m = re.exec(text)) && hits.length < 200) hits.push({ at: m.index, end: re.lastIndex, street: m[1].replace(/\s+/g, ' ').trim(), city: m[2].trim(), zip: m[3] || '' });
  if (NB_SKIP.test(subject)) return [];
  const sold = /\b(sold|closed)\b/i.test(subject) && !/\bnew listing|just listed/i.test(subject);
  return hits.map((h, i) => {
    const win = text.slice(h.end, i + 1 < hits.length ? hits[i + 1].at : h.end + 600).slice(0, 600);
    const pm = /\$\s?(\d{1,3}(?:,\d{3}){1,2})(?!\d)/.exec(win); if (!pm) return null;   // a listing always has its price next to it; a bare address is not a listing
    const own = win.slice(0, pm.index + pm[0].length), before = text.slice(i ? Math.max(hits[i - 1].end, h.at - 160) : Math.max(0, h.at - 160), h.at);
    if (NB_FOOT.test(before + own) || NB_SKIP.test(own)) return null;   // office/footer addresses, price changes, pendings: not a new home
    return { street: h.street, city: h.city, zip: h.zip, price: '$' + pm[1], kind: sold || /\b(sold|closed)\b/i.test(win.slice(0, 200)) ? 'Sold' : 'Just listed' };
  }).filter(Boolean);
}
// {lat,lng} | null (no such street address) | 'error' (the lookup service failed or the daily limit was hit: stop and try later)
function nbGeo_(addr) {
  const c = CacheService.getScriptCache(), k = 'geo:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, addr.toLowerCase())), hit = c.get(k);
  if (hit) return hit === 'x' ? null : JSON.parse(hit);
  let r; try { r = Maps.newGeocoder().setRegion('us').geocode(addr); } catch (e) { console.log('geocode: ' + e); return 'error'; }
  if (!r || (r.status !== 'OK' && r.status !== 'ZERO_RESULTS')) return 'error';
  const g = r.status === 'OK' && r.results[0];
  const out = g && !g.partial_match && /street_address|premise|subpremise/.test((g.types || []).join(' ')) ? { lat: g.geometry.location.lat, lng: g.geometry.location.lng } : null;
  c.put(k, out ? JSON.stringify(out) : 'x', 21600); return out;
}
function nbMiles_(a, b) { const R = 3958.8, t = x => x * Math.PI / 180, dl = t(b.lat - a.lat), dn = t(b.lng - a.lng);
  const h = Math.sin(dl / 2) * Math.sin(dl / 2) + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dn / 2) * Math.sin(dn / 2); return 2 * R * Math.asin(Math.sqrt(h)); }
function nbFirst_(name) { let n = String(name || '').trim(); if (/^[^,&]+,\s*[^,&]+$/.test(n) && !/\band\b/i.test(n)) n = n.split(',')[1].trim();   // "Lee, Pat" -> Pat
  const f = n.split(/\s*(?:&|\band\b|,)\s*/i).map(x => x.split(/\s+/)[0]).filter(Boolean); return f.length > 1 ? f.slice(0, 2).join(' and ') : (f[0] || 'there'); }
function nbNote_(kind, first, street, price) {
  const st = street.replace(/^\d+[A-Z]?\s+/, '').replace(/\s*(?:#|Unit|Apt)\s*[\w-]+$/i, ''), me = AGENT_NAME.split(' ')[0];
  if (kind === 'Sold') return { subject: 'A home near you just sold', note: 'Hi ' + first + ',\n\nA home near you on ' + st + ' just sold' + (price ? ' for ' + price : '') + '. If you\'ve ever wondered what yours would bring today, I\'m happy to pull the numbers for you. No pressure at all.\n\n' + me };
  return { subject: 'A home just listed near you', note: 'Hi ' + first + ',\n\nA home just came on the market near you on ' + st + (price ? ', listed at ' + price : '') + '. Did you see it? If you know anyone who\'d make a great neighbor, I\'d love to hear.\n\n' + me };
}
function nbId_(email, address) { const e = String(email || '').trim().toLowerCase(); return /^[^\s@?&]+@[^\s@?&\/]+\.[a-z]{2,}$/.test(e) ? e : 'home:' + homeKey_(address); }
function neighbors_() {
  setupNeighbors();
  const ss = book_(), pc = ss.getSheetByName('Past clients'), mt = ss.getSheetByName('Neighbor matches'), lg = ss.getSheetByName('Neighbor log');
  const pv = pc.getDataRange().getValues(); if (pv.length < 2) return 'No past clients yet';
  const p = PropertiesService.getScriptProperties(), seen = JSON.parse(bigGet_(p, 'nbSeen') || '{}'), now = Date.now();
  Object.keys(seen).forEach(k => { if (now - seen[k] > 7 * 86400000) delete seen[k]; });   // alerts older than 4 days are ignored anyway
  // 1. where each past client lives (looked up once, kept in the tab). Homes wait until every client is placed,
  //    so nobody misses a home just because their address hadn't been looked up yet.
  let geo = 0, waiting = 0, broke = false; const clients = [], put = [];
  for (let i = 1; i < pv.length; i++) {
    const r = pv[i]; if (!r[3] || String(r[5]) === 'not found') continue;   // clear 'not found' after fixing the address to look it up again
    let lat = Number(r[5]), lng = Number(r[6]);
    if (!(lat && lng)) {
      if (broke || geo >= nbOpt_('clientGeo')) { waiting++; continue; }
      geo++; const g = nbGeo_(String(r[3]) + (r[4] ? ', ' + r[4] : '') + ', WA');
      if (g === 'error') { broke = true; waiting++; continue; }
      if (g) { lat = g.lat; lng = g.lng; put.push([i + 1, lat, lng]); } else { put.push([i + 1, 'not found', '']); continue; }
    }
    clients.push({ name: String(r[0] || ''), email: String(r[1] || '').trim(), phone: String(r[2] || ''), address: String(r[3]), lat, lng, id: nbId_(r[1], r[3]) });
  }
  if (put.length) { const lock = LockService.getScriptLock(); if (lock.tryLock(10000)) { try { put.forEach(x => pc.getRange(x[0], 6, 1, 2).setValues([[x[1], x[2]]])); } finally { lock.releaseLock(); } } }
  if (waiting) return waiting + ' past clients still to look up';
  // 2. the homes in the alerts we haven't looked at yet
  const homes = [];
  GmailApp.search(nbOpt_('query'), 0, 30).forEach(t => t.getMessages().forEach(msg => {
    if (now - msg.getDate().getTime() > 4 * 86400000) return;
    nbParse_(msg.getSubject(), msg.getBody()).forEach(h => { const key = h.kind + '|' + homeKey_(h.street) + '|' + h.city.toLowerCase(); if (!homeKey_(h.street) || seen[key] || homes.some(x => x.key === key)) return; h.key = key; homes.push(h); });
  }));
  // 3. who is resting: skipped for good, or offered or sent a note in the last six weeks
  const cool = nbOpt_('coolDays') * 86400000, skipped = {}, rested = {};
  lg.getDataRange().getValues().slice(1).forEach(r => { const id = String(r[3] || '').toLowerCase(); if (!id) return; if (/skip this person/i.test(r[2])) skipped[id] = 1; if (/sent|opened/i.test(r[2]) && now - new Date(r[0]).getTime() < cool) rested[id] = 1; });
  const have = {}; let week = 0;
  mt.getDataRange().getValues().slice(1).forEach(r => { have[r[8]] = 1; const t = new Date(r[0]).getTime(); if (now - t < 7 * 86400000) week++; if (now - t < cool && r[12]) rested[String(r[12]).toLowerCase()] = 1; });
  // 4. match: each home's closest past clients, best (closest) first, capped per week
  const radius = nbOpt_('miles'), cap = nbOpt_('weekCap'), found = []; let hg = 0;
  for (const h of homes) {
    if (hg >= nbOpt_('homeGeo')) break;   // the rest wait for the next run (daily lookup limits)
    hg++; const g = nbGeo_(h.street + ', ' + h.city + ', WA' + (h.zip ? ' ' + h.zip : ''));
    if (g === 'error') break;              // service trouble: leave this home and the rest for the next run
    if (g) clients.forEach(c => { const d = nbMiles_(g, c); if (d <= radius && homeKey_(c.address) !== homeKey_(h.street)) found.push({ h, c, d }); });
    seen[h.key] = now;
  }
  found.sort((a, b) => a.d - b.d);
  const out = [], once = {};
  found.forEach(f => {
    const id = f.c.id; if (!id || skipped[id] || rested[id] || once[id] || week + out.length >= cap) return;
    const key = f.h.key + '|' + id; if (have[key]) return;
    once[id] = 1; const n = nbNote_(f.h.kind, nbFirst_(f.c.name), f.h.street, f.h.price);
    out.push([new Date(), f.h.kind, clean_(f.h.street + ', ' + f.h.city, 120), clean_(f.h.price, 20), clean_(f.c.name, 80), /^home:/.test(id) ? '' : clean_(f.c.email, 120), clean_(f.c.phone, 30), Math.round(f.d * 100) / 100, clean_(key, 200), n.subject, clean_(n.note, 1000), clean_(f.c.address, 120), clean_(id, 120)]);
  });
  const lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) return 'Busy; will try again';   // a short hold, only for the writes
  try { if (out.length) mt.getRange(mt.getLastRow() + 1, 1, out.length, out[0].length).setValues(out); bigPut_(p, 'nbSeen', JSON.stringify(seen)); } finally { lock.releaseLock(); }
  return out.length + ' neighbor notes ready';
}

/* ---------------- Photos are in Drive -> the sellers' gallery and their portal (Chris, Dec 3, 2026) ----------------
   Found on 239 S 301st St (Dec 2-3): the Office started the preview by itself when a Photo shoots row said ready, its "Start it again"
   queued a second job, and nothing tied a Drive folder to a listing. Now one tap prepares two outputs, each with its own state:
   1. the GALLERY: a shareable, unlisted page (homes.ranchpnw.com/preview/<key>-<token>.html, no sign-in). The builder (listing-launch.md,
      "Photos are in Drive") moves the job Queued -> Building -> Ready (a private review copy for Chris) -> Publishing (only after Chris
      taps Publish gallery: galleryApprove_ records who and when) -> Live (the builder pushed it). Blocked carries a reason and Retry.
   2. the PORTAL: the private seller portal (sellers.html). portalPrepare_ keeps ONE Sellers row per home with a strong code and
      Access "Off"; the engine refuses portal data until Access is "On", which only Chris's Enable seller access tap sets (portalAccess_).
   - one home per fact: the listing's folder is the Listings "Photos folder" cell; "Floor plan required" (Yes/No) and "Gallery" (the live
     link, written only once it is Live) sit beside it. Columns are found by header, never by position, and added at the end when missing.
   - one listing, one id: the Listings "Listing ID" (made by the engine, never typed). Folder, job, facts, gallery link, Sellers row and
     the sellers' email all follow it; an address that matches two listings, or a Sellers row that only looks like the home, is refused.
   - one job per listing and folder: a "Preview jobs" row keyed preview|<Listing ID>|<folder id>, with a Generation the engine moves on
     every tap, Retry, count and relink, and a Lease for the one worker allowed to act on it (previewClaim_ and the fenced writes below). Chris's tap (or Retry) counts the folder,
     saves the manifest on that row and re-queues THE SAME row and its one To do row; it never adds another.
   - Nothing here sends anything, drafts anything or changes Drive. Sending a link to the sellers is always Chris's own step.
   - Drive has no "upload finished" event: every 15 minutes the engine looks at each linked folder and, once nothing has changed for two
     passes at least 15 minutes apart (and the count reaches the photographer's delivery count when known), the Office suggests the tap. */
const PREVIEW_HEADERS = ['Key', 'Home', 'Folder', 'State', 'Reason', 'Queued', 'Updated', 'Tries', 'Photos', 'Floor plans', 'Other', 'Newest change', 'Manifest', 'Review', 'Note', 'Floor plan required', 'Folder name', 'Gallery', 'Included', 'Approved', 'Portal', 'Portal reason', 'Access approved', 'Listing ID', 'Generation', 'Lease', 'Lease until', 'Held', 'Private check', 'Approved gen', 'Commit', 'Published gen'];
// Review: Chris's private review copy (this generation's). Gallery: the link it will have (and has, once Live). Included / Held: exactly
// what will be shared and what is held back, each pinned to its Drive file id and the sha256 of its bytes. Approved / Access approved:
// who tapped and when. Portal: Queued, Ready or Blocked (Access itself lives on the Sellers row).
// Listing ID: the listing's stable id (Listings "Listing ID"); the job, its folder, facts, gallery link, Sellers row and email all follow it.
// Generation: bumped by the engine on every tap, Retry, count and relink. Lease / Lease until: the one worker allowed to act on this
// generation. A worker's review, approval and publication only land when its generation and lease are still the current ones.
const PHOTO_FOLDER_HEADERS = ['Home', 'Folder', 'Name', 'Photos', 'Floor plans', 'Other', 'Newest change', 'Steady since', 'Checked', 'Delivered', 'Looks finished', 'Unchanged since (ms)', 'Listing ID', 'Signature'];
const LISTING_PREVIEW_COLS = ['Photos folder', 'Floor plan required', 'Gallery', 'Listing ID'];
const PJ = {}; PREVIEW_HEADERS.forEach((h, i) => { PJ[h] = i; });
const FLOOR_RX = /floor[\s_-]*plans?|(^|[^a-z0-9])(plans?|fp)([^a-z0-9]|$)/i;   // 'Floor plan 1.pdf', 'floorplans', 'Plans', '239_FP.jpg'; never 'hardwood-floor.jpg' or a 'Main Floor' folder
const LEASE_MIN = 20;
function stamp_(d) { return Utilities.formatDate(d || new Date(), 'America/Los_Angeles', 'yyyy-MM-dd HH:mm'); }
const txt_ = s => s ? "'" + s : '';   // kept as text in the Sheet, so a later pass compares it exactly (Sheets would turn it into a date)
function folderId_(s) {   // a Drive folder link or a bare id; anything else is not a folder
  const t = String(s == null ? '' : s).trim(), m = /\/folders\/([A-Za-z0-9_-]{10,})/.exec(t) || /[?&]id=([A-Za-z0-9_-]{10,})/.exec(t) || /^([A-Za-z0-9_-]{10,})$/.exec(t);
  return m ? m[1] : '';
}
// A home's full street identity: the part before the first comma, with the unit, in one spelling ("239 South 301st Street" = "239 S 301st
// St"; "1200 Main St Unit 4" != "1200 Main St #5" != "1200 Main St, Apt 6"). Never the short homeKey_ (number and two words), which two units or two streets share.
function streetKey_(s) {
  const W = { street: 'st', avenue: 'ave', road: 'rd', drive: 'dr', lane: 'ln', place: 'pl', court: 'ct', boulevard: 'blvd', north: 'n', south: 's', east: 'e', west: 'w',
    northeast: 'ne', northwest: 'nw', southeast: 'se', southwest: 'sw', apartment: 'unit', apt: 'unit', suite: 'unit', ste: 'unit', no: 'unit' };
  const p = String(s || '').split(','), u = p[1] && /^\s*(#|unit\b|apt\b|apartment\b|suite\b|ste\b)/i.test(p[1]) ? ' ' + p[1] : '';   // "1200 Main St, Unit 4": the unit stays
  const t = (p[0] + u).toLowerCase().replace(/#\s*/g, ' unit ').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(w => W[w] || w);
  for (let i = 0; i < t.length - 1; i++) if (t[i] === 'unit' && t[i + 1] === 'unit') t.splice(i, 1);
  return /^\d/.test(t[0] || '') ? t.join(' ') : '';
}
function newId_(prefix, taken) { const ch = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  for (let n = 0; n < 20; n++) { const hex = (Utilities.getUuid() + Utilities.getUuid()).replace(/[^0-9a-f]/gi, ''); let t = '';
    for (let i = 0; i < 10; i++) t += ch[parseInt(hex.substr(i * 2, 2), 16) % ch.length];
    if (!(taken || {})[prefix + t]) return prefix + t; }
  throw new Error('Could not make an id'); }
function listingCols_(sh, add) {   // the preview columns on the Listings tab, by header; add=true writes a missing header at the end
  const lc = Math.max(sh.getLastColumn(), 1), head = sh.getRange(1, 1, 1, lc).getValues()[0].map(h => String(h).trim()), out = {};
  LISTING_PREVIEW_COLS.forEach(n => { let i = head.indexOf(n); if (i < 0 && add) { head.push(n); i = head.length - 1; sh.getRange(1, i + 1).setValue(n).setFontWeight('bold'); } out[n] = i < 0 ? 0 : i + 1; });
  out['Page'] = head.indexOf('Page') + 1 || 6; out['Portal code'] = head.indexOf('Portal code') + 1;
  return out;
}
const removed_ = r => /^removed$/i.test(String(r[3] || '').trim());
function idsOn_(sh, col) { const o = {}; if (col) sh.getDataRange().getValues().forEach((r, i) => { if (i && r[col - 1]) o[String(r[col - 1])] = 1; }); return o; }
// The one listing a request is about, or a refusal (fail closed): by its Listing ID when the screen sent one (and then the address must
// still be that listing's), else by the full street address, and only when exactly one live row has it. Gives the row an id if it has none,
// so callers that write must hold the script lock. ro=true (the sellers' portal, which holds no lock) reads only: no column, no id written.
function listingFind_(ref, ro) {
  const ls = tab_('Listings', ['Address']), cols = listingCols_(ls, !ro), v = ls.getDataRange().getValues(), idc = cols['Listing ID'];
  if (ro && !idc) return { ok: false, reason: 'Listing not found' };
  const id = String((ref && ref.id) || '').trim(), sk = streetKey_(ref && ref.address);
  let rows = [];
  if (id) { for (let i = 1; i < v.length; i++) if (String(v[i][idc - 1] || '') === id && !removed_(v[i])) rows.push(i + 1);
    if (rows.length === 1 && sk && streetKey_(v[rows[0] - 1][0]) !== sk) return { ok: false, reason: 'That listing changed since this screen loaded. Refresh and try again.' }; }
  else { if (!sk) return { ok: false, reason: 'Listing not found' };
    for (let i = 1; i < v.length; i++) if (v[i][0] && streetKey_(v[i][0]) === sk && !removed_(v[i])) rows.push(i + 1); }
  if (!rows.length) return { ok: false, reason: 'Listing not found' };
  if (rows.length > 1) return { ok: false, ambiguous: true, reason: 'Two listings match ' + (id ? 'this listing id' : 'this address') + '. Mark the old one Removed, then try again.' };
  const row = rows[0], vals = v[row - 1]; let lid = String(vals[idc - 1] || '');
  if (!lid && ro) return { ok: false, reason: 'Listing not found' };
  if (!lid) { lid = newId_('L-', idsOn_(ls, idc)); ls.getRange(row, idc).setValue(lid); vals[idc - 1] = lid; }
  return { ok: true, ls, cols, row, vals, id: lid, home: String(vals[0]), page: String(vals[cols['Page'] - 1] || '').replace(/\/+$/, '').split('/').pop().replace(/\.html$/, '') };
}
const yes_ = v => /^(yes|y|true|required)$/i.test(String(v == null ? '' : v).trim());
function scanFolder_(id) {   // every file in the folder and its subfolders, sorted: property photos, floor plans (by name or a "Floor plans" folder), others
  const root = DriveApp.getFolderById(id), files = [], been = {};
  const walk = (f, path, depth) => {
    if (depth > 4 || been[f.getId()]) return; been[f.getId()] = 1;
    const it = f.getFiles();
    while (it.hasNext()) { const x = it.next(); if (x.isTrashed && x.isTrashed()) continue;
      const name = String(x.getName()), mime = String(x.getMimeType() || ''), img = /^image\//i.test(mime), plan = FLOOR_RX.test(name) || path.some(p => FLOOR_RX.test(p));
      files.push({ id: String(x.getId()), name: name, kind: plan && (img || /pdf/i.test(mime)) ? 'plan' : img ? 'photo' : 'other', size: Number(x.getSize()) || 0, modified: new Date(x.getLastUpdated()).getTime() || 0, path: path.join('/') }); }
    const sub = f.getFolders(); while (sub.hasNext()) { const s = sub.next(); if (s.isTrashed && s.isTrashed()) continue; walk(s, path.concat(String(s.getName())), depth + 1); }
  };
  walk(root, [], 0);
  files.sort((a, b) => (a.path + '/' + a.name).localeCompare(b.path + '/' + b.name) || a.id.localeCompare(b.id));
  const n = k => files.filter(f => f.kind === k).length;
  return { name: String(root.getName()), files: files, photos: n('photo'), plans: n('plan'), other: n('other'), newest: files.reduce((m, f) => Math.max(m, f.modified || 0), 0) };
}
// Every file, one by one (id, name, folder, size, modified to the millisecond): two folders are the same only when this is the same.
// Never the count and the newest time: a file replaced under the same name, or changed without changing the count, shows here.
function canon_(files) { return (files || []).map(f => [f.id, f.name, f.path || '', f.kind, Number(f.size) || 0, Number(f.modified) || 0].join('\u0001')).sort().join('\u0002'); }
function sig_(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return String(h) + ':' + s.length; }
// A listing's jobs for any other folder stop (Replaced) and their generation moves on, so a worker still building one can't land it.
// A Pushing one is left alone (its commit is being confirmed) and a Live one stays as the record of what was published.
function replaceOthers_(js, lid, key, tapped) {   // tapped: Photos are in Drive for this folder, which also retires a published-but-unlinked gallery of another folder
  const rx = tapped ? /^(queued|blocked|building|ready|publishing|unlinked)$/i : /^(queued|blocked|building|ready|publishing)$/i;   // a relink alone keeps an Unlinked one, so linking its folder again still links it
  js.getDataRange().getValues().forEach((r, i) => { if (i && String(r[0]) !== key && String(r[PJ['Listing ID']] || '') === lid && rx.test(String(r[PJ.State]))) {
    jobWrite_(js, { row: i + 1, vals: r }, { State: 'Replaced', Reason: 'Another folder was linked', Generation: (Number(r[PJ.Generation]) || 0) + 1, Lease: '', 'Lease until': '' });   // one write
    previewTodo_(String(r[0]), String(r[1]), 'Replaced by another folder', 'replaced by another folder'); } });
}
function previewKey_(lid, fid) { return 'preview|' + lid + '|' + (fid || 'none'); }
function jobRow_(sh, key) { const v = sh.getDataRange().getValues(); for (let i = 1; i < v.length; i++) if (String(v[i][0]) === key) return { row: i + 1, vals: v[i] }; return { row: 0, vals: null }; }
// The Preview jobs tab with its header up to date: a tab made before a column was added gets the new names at the end (the engine writes
// by position and the screens read by name, so a missing header would hide Generation or the privacy check from every screen).
function previewJobs_() {
  const js = tab_('Preview jobs', PREVIEW_HEADERS), h = js.getRange(1, 1, 1, Math.max(js.getLastColumn(), 1)).getValues()[0].map(x => String(x).trim());
  if (h.length <= PREVIEW_HEADERS.length && h.every((x, i) => !x || x === PREVIEW_HEADERS[i]) && PREVIEW_HEADERS.some((x, i) => h[i] !== x))
    js.getRange(1, 1, 1, PREVIEW_HEADERS.length).setValues([PREVIEW_HEADERS]);
  return js;
}
// A job row made before listings had ids (key preview|<short home key>|<folder>): re-keyed to its listing's id once, under the lock.
// What it had reviewed or approved wasn't pinned to file ids and bytes, so a Building, Ready or Publishing row needs a fresh review
// (Blocked with Retry); a Live row stays Live, its link untouched. A row whose home matches no single listing is left Blocked, never guessed.
function previewLegacy_(js) {
  const v = js.getDataRange().getValues(), keys = {}; v.forEach((r, i) => { if (i) keys[String(r[0])] = 1; });
  for (let i = 1; i < v.length; i++) { const r = v[i], old = String(r[0] || ''); if (!old || /^preview\|L-/.test(old) || String(r[PJ['Listing ID']] || '')) continue;
    if (/^(replaced)$/i.test(String(r[PJ.State]))) continue;
    const L = listingFind_({ address: String(r[PJ.Home] || '') });
    if (!L.ok) { js.getRange(i + 1, PJ.State + 1, 1, 2).setValues([['Blocked', 'Made before listings had ids, and ' + (L.ambiguous ? 'two listings match its home' : 'no listing matches its home') + '. Tap Photos are in Drive again']]); continue; }
    const key = previewKey_(L.id, String(r[PJ.Folder] || '')), gen = Math.max(1, Number(r[PJ.Generation]) || 0), live = /^live$/i.test(String(r[PJ.State]));
    if (keys[key]) { js.getRange(i + 1, PJ.State + 1, 1, 2).setValues([['Replaced', 'Made before listings had ids']]); continue; }
    js.getRange(i + 1, 1).setValue(key); keys[key] = 1;
    js.getRange(i + 1, PJ['Listing ID'] + 1, 1, 2).setValues([[L.id, gen]]);
    if (live) js.getRange(i + 1, PJ['Approved gen'] + 1, 1, 3).setValues([[gen, '', gen]]);
    else if (/^(building|ready|publishing|pushing)$/i.test(String(r[PJ.State]))) js.getRange(i + 1, PJ.State + 1, 1, 2).setValues([['Blocked', 'Built before the photos were pinned to their Drive files. Tap Retry for a new review copy']]);
    const td = book_().getSheetByName('To do'); if (td) td.getDataRange().getValues().forEach((t, k) => { if (k && String(t[4]) === old) td.getRange(k + 1, 5).setValue(key); });
  }
}
function previewTodo_(key, home, why, waiting, add) {   // the job's ONE To do row (E = the job key): re-opened on every tap, never a second row
  // add: a waiting row is added even when there is none yet (a gallery that is published but not linked always shows)
  const sh = tab_('To do', TODO_HEADERS), v = sh.getDataRange().getValues(); let row = 0;
  for (let i = 1; i < v.length; i++) if (String(v[i][4]) === key) row = i + 1;
  const st = waiting ? 'Waiting: ' + clean_(waiting, 160) : '';
  if (row) { if (!waiting || String(v[row - 1][5] || '') !== st) sh.getRange(row, 1, 1, 8).setValues([[stamp_(), 'preview', home, clean_(why, 200), key, st, '', '']]); return row; }
  if (waiting && !add) return 0;   // nothing for the builder to do, and no row yet: none is added
  sh.appendRow([stamp_(), 'preview', home, clean_(why, 200), key, st, '', '']); return sh.getLastRow();
}
function previewDone_(key, note) { const sh = tab_('To do', TODO_HEADERS), v = sh.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) if (String(v[i][4]) === key) sh.getRange(i + 1, 6, 1, 3).setValues([['Done', stamp_(), clean_(note, 300)]]); }
// Chris tapped "Photos are in Drive" (or Retry): count the folder, save the manifest, re-queue the one job for this listing and folder.
// ref: { id: Listing ID, address }.
// A commit that may still be out there (Blocked or Publishing with a commit that was never confirmed or retired) is kept through a tap as
// "<sha>@<its generation>": the next publish settles it (in main, or main's door shut on it) before anything new is pushed. It is never
// confirmed as the new generation's publication: previewLive compares the whole cell. A Live or Unlinked row's commit is settled.
function oldCommit_(prev) { const c = String(prev[PJ.Commit] || ''); if (!c || /^(live|unlinked)$/i.test(String(prev[PJ.State] || ''))) return ''; return c.indexOf('@') >= 0 ? c : c + '@' + (Number(prev[PJ.Generation]) || 0); }
function photosIn_(ref, why) { return locked_(() => photosInLocked_(ref, why || 'Chris tapped Photos are in Drive')); }
function photosInLocked_(ref, why, keepTries) {
  const L = listingFind_(ref); if (!L.ok) return L;
  const home = L.home, cols = L.cols, raw = L.vals[cols['Photos folder'] - 1], fid = folderId_(raw);
  const need = yes_(L.vals[cols['Floor plan required'] - 1]), key = previewKey_(L.id, fid);
  const js = previewJobs_(), j = jobRow_(js, key), prev = j.vals || [];
  if (/^pushing$/i.test(String(prev[PJ.State] || ''))) {   // a publication whose outcome isn't known yet: never re-queue or republish under it
    // (its publisher may only be paused, holding a commit that could still land). The job's next run settles it: Live if it's on the site,
    // otherwise main's door is shut on it first and only then is it published again. Until then a tap changes nothing.
    if (Number(prev[PJ['Lease until']]) > Date.now()) return { ok: false, reason: 'Publishing right now. Tap again in a minute.' };
    return { ok: false, reason: 'Checking whether the last publication went through. Tap again after the next gallery run.' };
  }
  let state = 'Queued', reason = '', scan = null, manifest = '';
  if (!fid) { state = 'Blocked'; reason = String(raw || '').trim() ? 'That link isn’t a Drive folder. Paste the folder’s link again' : 'No Drive folder linked'; }
  else {
    try { scan = scanFolder_(fid); } catch (e) { state = 'Blocked'; reason = 'Folder not found, or I don’t have access to it'; }
    if (scan) { manifest = JSON.stringify(scan.files.map(f => ({ id: f.id, name: f.name, kind: f.kind, size: f.size, modified: f.modified, path: f.path })));
      if (!scan.photos) { state = 'Blocked'; reason = 'No photos in the folder yet'; }
      else if (manifest.length > 45000) { state = 'Blocked'; reason = 'Too many files to list (' + scan.files.length + '). Keep only the delivered photos and floor plans in the folder'; manifest = ''; }
      else if (need && !scan.plans) { state = 'Blocked'; reason = 'A floor plan is required for this listing, and none is in the folder'; } }
  }
  const now = stamp_(), tries = keepTries ? (Number(prev[PJ.Tries]) || 1) : (Number(prev[PJ.Tries]) || 0) + 1, gen = (Number(prev[PJ.Generation]) || 0) + 1;
  const portal = portalPrepare_(L);   // the sellers' portal is prepared on the same tap: one Sellers row, Access Off
  // A new generation always needs a new review and a new approval: Included, Held, Approved, the privacy check and the lease are
  // cleared, so nothing an older worker or an older approval did can land. The gallery link (its token never changes) and the record of
  // what is already live (Published gen) stay.
  const o = { Key: key, Home: home, Folder: fid, State: state, Reason: reason, Queued: txt_(now), Updated: txt_(now), Tries: tries, Photos: scan ? scan.photos : '', 'Floor plans': scan ? scan.plans : '',
    Other: scan ? scan.other : '', 'Newest change': scan && scan.newest ? txt_(stamp_(new Date(scan.newest))) : '', Manifest: manifest, Review: '', Note: state === 'Queued' ? '' : String(prev[PJ.Note] || ''),
    'Floor plan required': need ? 'Yes' : 'No', 'Folder name': scan ? clean_(scan.name, 120) : String(prev[PJ['Folder name']] || ''), Gallery: String(prev[PJ.Gallery] || ''), Included: '', Approved: '',
    Portal: portal.state === 'On' ? 'Ready' : portal.state, 'Portal reason': portal.reason, 'Access approved': String(prev[PJ['Access approved']] || ''), 'Listing ID': L.id, Generation: gen, Lease: '', 'Lease until': '',
    Held: '', 'Private check': '', 'Approved gen': '', Commit: oldCommit_(prev), 'Published gen': String(prev[PJ['Published gen']] || '') };
  const vals = PREVIEW_HEADERS.map(h => o[h] == null ? '' : o[h]);
  if (j.row) js.getRange(j.row, 1, 1, vals.length).setValues([vals]); else js.appendRow(vals);
  replaceOthers_(js, L.id, key, true);
  if (state === 'Queued') previewTodo_(key, home, why + ': ' + scan.photos + ' photo' + (scan.photos === 1 ? '' : 's') + (scan.plans ? ', ' + scan.plans + ' floor plan' + (scan.plans === 1 ? '' : 's') : ', no floor plan'), '');
  else previewTodo_(key, home, why, reason);
  return { ok: true, key: key, id: L.id, gen: gen, state: state, reason: reason, photos: scan ? scan.photos : 0, plans: scan ? scan.plans : 0, other: scan ? scan.other : 0, folder: fid, name: scan ? scan.name : '', tries: tries,
    gallery: o.Gallery, portal: portal.state, portalReason: portal.reason, code: portal.code || '' };
}
// Link (or check) a listing's Drive folder. save=false only checks it and names it, so Chris confirms the right folder before it's saved.
function photosFolder_(d) {
  const fid = folderId_(d.folder); if (!fid) return { ok: false, reason: 'That isn’t a Drive folder link. Open the folder in Drive and copy its link.' };
  let scan; try { scan = scanFolder_(fid); } catch (e) { return { ok: false, reason: 'I can’t open that folder. Check the link, or share it with the account that runs your engine.' }; }
  if (!d.save) return locked_(() => { const L = listingFind_({ id: d.id, address: d.address }); if (!L.ok) return L; return { ok: true, folder: fid, name: scan.name, photos: scan.photos, plans: scan.plans, other: scan.other, saved: false, id: L.id }; });
  return locked_(() => {
    const L = listingFind_({ id: d.id, address: d.address }); if (!L.ok) return L;
    const v = L.ls.getDataRange().getValues(), fc = L.cols['Photos folder'], ic = L.cols['Listing ID'];   // one folder, one listing: never two
    for (let i = 1; i < v.length; i++) if (i + 1 !== L.row && !removed_(v[i]) && folderId_(v[i][fc - 1]) === fid)
      return { ok: false, reason: 'That folder is already linked to ' + String(v[i][0]) + '. Each listing needs its own folder.' };
    L.ls.getRange(L.row, fc).setValue(fid); if (d.required != null) L.ls.getRange(L.row, L.cols['Floor plan required']).setValue(yes_(d.required) ? 'Yes' : 'No');
    const js = book_().getSheetByName('Preview jobs'); if (js) replaceOthers_(js, L.id, previewKey_(L.id, fid));
    return { ok: true, folder: fid, name: scan.name, photos: scan.photos, plans: scan.plans, other: scan.other, saved: true, id: String(v[L.row - 1][ic - 1] || L.id) };
  });
}
function planRequired_(d) {
  return locked_(() => { const L = listingFind_({ id: d.id, address: d.address }); if (!L.ok) return L;
    L.ls.getRange(L.row, L.cols['Floor plan required']).setValue(yes_(d.value) ? 'Yes' : 'No'); return { ok: true, required: yes_(d.value) }; });
}
// Every 15 minutes (ripple_), and when a portal or the Office opens (freshen_), at most every 14 minutes:
// 0. every live listing row gets its stable Listing ID;
// 1. a request saved where the engine can't be reached (claude.ai: the page writes the job row with no manifest) is counted now;
// 2. one job row per key, even if two devices tapped at the same moment;
// 3. each linked folder is looked at; "looks finished" is written for the Office (a suggestion only: the tap stays the trigger);
// 4. a queued job whose folder changed since the tap, file by file, is held ("the upload may still be going"), never built from half a folder;
// 5. a Live job's gallery link is copied to its listing's Gallery cell (by Listing ID), and only a Live, approved one.
function previewTick_(force) {
  const ss = book_(), js = ss.getSheetByName('Preview jobs'), ls = ss.getSheetByName('Listings'); if (!ls) return;
  const props = PropertiesService.getScriptProperties(), last = Number(props.getProperty('previewTick') || 0);
  if (!force && Date.now() - last < 14 * 60000) return; props.setProperty('previewTick', String(Date.now()));
  const cols = listingCols_(ls, !!js), idc = cols['Listing ID'];
  if (idc) { const taken = idsOn_(ls, idc); ls.getDataRange().getValues().forEach((r, i) => { if (i && r[0] && !removed_(r) && !r[idc - 1]) { const id = newId_('L-', taken); taken[id] = 1; ls.getRange(i + 1, idc).setValue(id); } }); }   // 0
  if (js) { previewJobs_(); previewLegacy_(js); }   // 0b: the job tab's header, and rows from before listing ids
  { const sh = ss.getSheetByName('Sellers'), sc = sh && sellerCols_(sh, false);   // 0c: a Sellers row from before ids gets its listing's id, only when exactly one fits
    if (sc && sc.listing && idc) ls.getDataRange().getValues().forEach((r, i) => { if (i && r[0] && !removed_(r) && r[idc - 1]) sellerRowOf_(sh, sc, { home: String(r[0]), id: String(r[idc - 1]) }); }); }
  if (js) {   // 1 + 2
    const v = js.getDataRange().getValues(), seenKey = {};
    const drop = [];
    for (let i = 1; i < v.length; i++) { const k = String(v[i][0] || ''); if (!k) continue;   // the first row per key stays; later duplicates go
      if (seenKey[k]) { drop.push(i + 1); ['Review', 'Gallery'].forEach(h => { if (!v[seenKey[k] - 1][PJ[h]] && v[i][PJ[h]]) { v[seenKey[k] - 1][PJ[h]] = v[i][PJ[h]]; js.getRange(seenKey[k], PJ[h] + 1).setValue(String(v[i][PJ[h]])); } });
        const g = Math.max(Number(v[seenKey[k] - 1][PJ.Generation]) || 0, Number(v[i][PJ.Generation]) || 0) + 1; js.getRange(seenKey[k], PJ.Generation + 1).setValue(g); }   // a merged row is a new generation
      else seenKey[k] = i + 1; }
    drop.reverse().forEach(r => js.deleteRow(r));
    js.getDataRange().getValues().forEach((r, i) => { if (i && /^queued$/i.test(String(r[PJ.State])) && !String(r[PJ.Manifest] || '').trim()) try {
      const lid = String(r[PJ['Listing ID']] || ''); if (!lid) { js.getRange(i + 1, PJ.State + 1, 1, 2).setValues([['Blocked', 'This request has no listing id. Tap Photos are in Drive again']]); return; }
      photosInLocked_({ id: lid }, 'Photos are in Drive (from claude.ai)', true); } catch (e) { console.log('preview count: ' + e); } });
  }
  if (!cols['Photos folder']) return;
  const lv = ls.getDataRange().getValues();
  const shoots = {}; (ss.getSheetByName('Photo shoots') ? ss.getSheetByName('Photo shoots').getDataRange().getValues().slice(1) : []).forEach(r => { if (r[0]) shoots[String(r[0])] = Number(String(r[9] || '').replace(/[^\d]/g, '')) || 0; });
  const fs = tab_('Photo folders', PHOTO_FOLDER_HEADERS), now = Date.now(); let fv = fs.getDataRange().getValues();
  const fh = fv[0].map(h => String(h).trim()); PHOTO_FOLDER_HEADERS.forEach((h, i) => { if (fh[i] !== h) fs.getRange(1, i + 1).setValue(h); }); fv = fs.getDataRange().getValues();
  const live = {}; lv.forEach((r, i) => { if (i && r[0] && !removed_(r) && r[idc - 1]) live[String(r[idc - 1])] = i; });
  if (js) Object.keys(live).forEach(id => { replaceOthers_(js, id, previewKey_(id, folderId_(lv[live[id]][cols['Photos folder'] - 1]))); });   // a folder changed from claude.ai
  const jobsNow = js ? js.getDataRange().getValues() : [];
  Object.keys(live).forEach(id => { const r = lv[live[id]], fid = folderId_(r[cols['Photos folder'] - 1]); if (!fid || /sold|closed/i.test(String(r[3] || ''))) return;
    let scan = null; try { scan = scanFolder_(fid); } catch (e) { scan = null; }
    let row = 0; for (let i = 1; i < fv.length; i++) if (String(fv[i][12] || '') === id) row = i + 1;
    const sg = scan ? sig_(canon_(scan.files)) : '', old = row ? fv[row - 1] : [], same = row && String(old[1]) === fid && scan && String(old[13]) === sg;
    const since = same ? String(old[7]) : stamp_(new Date(now)), sinceT = same && Number(old[11]) ? Number(old[11]) : now;
    const delivered = shoots[homeKey_(r[0])] || 0;   // Photo shoots "Photos": how many the photographer delivered, when known
    const steady = scan && scan.photos > 0 && same && now - sinceT >= 15 * 60000 && (!delivered || scan.photos + scan.plans >= delivered);
    const vals = [String(r[0]), fid, scan ? clean_(scan.name, 120) : 'Can’t open this folder', scan ? scan.photos : '', scan ? scan.plans : '', scan ? scan.other : '', scan && scan.newest ? txt_(stamp_(new Date(scan.newest))) : '', txt_(since), txt_(stamp_(new Date(now))), delivered || '', steady ? 'Yes' : 'No', sinceT, id, sg];
    if (row) fs.getRange(row, 1, 1, vals.length).setValues([vals]); else fs.appendRow(vals);
    jobsNow.forEach((jr, i) => { if (!i || String(jr[PJ.Folder]) !== fid || String(jr[PJ['Listing ID']] || '') !== id || !/^queued$/i.test(String(jr[PJ.State])) || !String(jr[PJ.Manifest] || '').trim() || !scan) return;   // 4
      let then = []; try { then = JSON.parse(String(jr[PJ.Manifest])); } catch (e) { }
      if (canon_(then) !== canon_(scan.files)) {
        const why = 'The folder changed since your tap (' + jr[PJ.Photos] + ' photos then, ' + scan.photos + ' now' + (Number(jr[PJ.Photos]) === scan.photos ? ', some replaced or changed' : '') + '). The upload may still be going';
        js.getRange(i + 1, PJ.State + 1, 1, 2).setValues([['Blocked', why]]); js.getRange(i + 1, PJ.Updated + 1).setValue(txt_(stamp_())); js.getRange(i + 1, PJ.Generation + 1).setValue((Number(jr[PJ.Generation]) || 0) + 1);
        previewTodo_(String(jr[0]), String(jr[1]), 'Folder changed', why); } });
  });
  const td = ss.getSheetByName('To do'), openTodo = {}; (td ? td.getDataRange().getValues() : []).forEach((t, k) => { if (k && !/^done$/i.test(String(t[5]))) openTodo[String(t[4])] = 1; });
  if (js && cols['Gallery']) js.getDataRange().getValues().forEach((jr, i) => {   // 5: a published gallery's link, verified on its own listing; an Unlinked one is linked once the listing is put right
    const st = String(jr[PJ.State]), unl = /^unlinked$/i.test(st), pg = Number(jr[PJ['Published gen']]) || Number(jr[PJ.Generation]);
    if (!i || !(unl || /^live$/i.test(st)) || !jr[PJ.Gallery] || !String(jr[PJ.Approved] || '').trim()) return;
    if (unl && pg !== Number(jr[PJ.Generation])) return;   // an Unlinked row is always its own latest publication
    const li = live[String(jr[PJ['Listing ID']] || '')];
    if (!unl && (li == null || folderId_(lv[li][cols['Photos folder'] - 1]) !== String(jr[PJ.Folder]))) return;   // a Live one whose folder was relinked stays as it is
    if (!unl && String(lv[li][cols['Gallery'] - 1] || '') === String(jr[PJ.Gallery]) && !openTodo[String(jr[0])]) return;   // nothing to put right: no reads, no writes
    try { previewLink_(js, { row: i + 1, vals: jr }, pg); } catch (e) { console.log('preview link: ' + e); } });   // one row's trouble never stops the pass
  if (js) js.getDataRange().getValues().forEach((jr, i) => {   // 6: a Ready row whose To do row didn't close (the worker never heard back) closes it
    if (i && openTodo[String(jr[0])] && readyOk_(jr, jr[PJ.Generation])) previewDone_(String(jr[0]), 'Gallery ready for your review'); });
}

/* ---------------- the gallery job's worker: claim, review, publish, each fenced by generation and lease ----------------
   The job runner (listing-launch.md, "Photos are in Drive") calls these with its own worker key ("key", see writerKey_; never the office
   key), naming its job row by "job"; it never writes a job row itself.
   - previewClaim: the engine hands ONE worker ONE job with a lease (20 minutes) for its current generation. A second worker gets nothing.
   - previewBeat: before each outside write (the review copy, the push) the worker checks it still holds the current lease.
   - previewReady / previewPushing / previewLive / previewFail land only for the current generation and lease. A worker whose job was
     re-tapped, relinked or re-approved meanwhile is told "stale" and must discard its work: nothing it built is linked or published.
   - A lost acknowledgement, or a publisher that stopped: a row left "Pushing" keeps its commit and a tap can't move it. Once the lease
     runs out the next worker checks the site for that commit and confirms it (previewLive is idempotent), or first shuts main's door on
     it (an empty commit on main's tip; every gallery push is a compare-and-swap on the main it was built from, so the old commit can never
     land) and only then reports it with previewFail phase reconcile, which clears the commit and publishes again. The approved gallery
     is never replaced by anything older, and on any failure the gallery that was live stays live. */
function leaseOk_(r, d) { return String(r[PJ.Lease] || '') === String(d.lease || '-') && Number(r[PJ.Generation]) === Number(d.gen) && Number(r[PJ['Lease until']]) > Date.now(); }
function jobOut_(r, lid) {
  const L = listingFind_({ id: lid }); const json = (s, d) => { try { return JSON.parse(String(s || '')); } catch (e) { return d; } };
  return { key: String(r[0]), home: String(r[PJ.Home]), folder: String(r[PJ.Folder]), gen: Number(r[PJ.Generation]), lease: String(r[PJ.Lease]), id: lid,
    page: L.ok ? L.page : '', listingOk: L.ok, listingReason: L.ok ? '' : L.reason, address: L.ok ? L.home : '', manifest: json(r[PJ.Manifest], []), gallery: String(r[PJ.Gallery] || ''),
    review: String(r[PJ.Review] || ''), included: json(r[PJ.Included], []), held: json(r[PJ.Held], []), approved: String(r[PJ.Approved] || ''), commit: String(r[PJ.Commit] || ''), state: String(r[PJ.State]) };
}
function previewClaim_(d) {
  return locked_(() => {
    const js = book_().getSheetByName('Preview jobs'); if (!js) return { ok: true, job: null };
    const v = js.getDataRange().getValues(), now = Date.now(), free = r => !String(r[PJ.Lease] || '') || Number(r[PJ['Lease until']]) <= now;
    for (let i = 1; i < v.length; i++) { const r = v[i], st = String(r[PJ.State]), lid = String(r[PJ['Listing ID']] || ''); if (!lid || !free(r)) continue;
      let phase = '';
      if (d.phase !== 'publish' && /^(queued|building)$/i.test(st) && String(r[PJ.Manifest] || '').trim()) phase = 'build';   // a Building row whose lease ran out (its worker stopped or never heard back) is built again, same generation
      else if (d.phase !== 'build' && /^publishing$/i.test(st) && String(r[PJ.Approved] || '').trim() && Number(r[PJ['Approved gen']]) === Number(r[PJ.Generation])) phase = 'publish';
      else if (d.phase !== 'build' && /^pushing$/i.test(st)) phase = 'reconcile';
      if (!phase) continue;
      // The lease carries the build count for this generation ("W-…~2"): a Building row whose lease ran out was built before and never
      // finished. At most 3 builds, then Blocked with the reason, so it never sits at "Building" for ever. (Ready, Blocked and a tap clear the lease.)
      const builds = phase === 'build' ? (/^building$/i.test(st) ? (Number((/~(\d+)$/.exec(String(r[PJ.Lease] || '')) || [])[1]) || 1) : 0) + 1 : 0;
      // The same for publishing: "W-…~a4" is this generation's 4th publish or reconcile run. The count lives on through Pushing -> Publishing
      // (previewFail reconcile keeps it), so a site that refuses the gallery every time can't loop for ever: after 6 runs, Blocked with the
      // reason. Its Commit stays on the row, so the next publish settles it before anything new is pushed.
      const tries = phase === 'build' ? 0 : (Number((/~a(\d+)$/.exec(String(r[PJ.Lease] || '')) || [])[1]) || 0) + 1;
      const stuck = builds > 3 ? 'Build error: the build stopped 3 times without finishing. Tap Retry'
        : tries > 6 ? 'Publish error: after 6 runs the gallery still isn’t confirmed on the site (the site may be refusing it). Check the site’s latest commit, then tap Retry' : '';
      if (stuck) { jobWrite_(js, { row: i + 1, vals: r }, { State: 'Blocked', Reason: stuck, Updated: stamp_(), Lease: '', 'Lease until': '' }); previewDone_(String(r[0]), 'Blocked: ' + stuck); continue; }
      const lease = newId_('W-', {}) + (builds ? '~' + builds : tries ? '~a' + tries : ''), until = now + LEASE_MIN * 60000;
      const back = jobWrite_(js, { row: i + 1, vals: r }, phase === 'build' ? { Lease: lease, 'Lease until': until, State: 'Building', Updated: stamp_() } : { Lease: lease, 'Lease until': until });   // one write
      return { ok: true, phase: phase, job: jobOut_(back, lid) };
    }
    return { ok: true, job: null };
  });
}
function previewFenced_(d, states, fn) { return locked_(() => fencedIn_(d, states, fn)); }   // the one gate every worker write goes through
function fencedIn_(d, states, fn) {   // the same gate, for a caller that already holds the lock
  const js = book_().getSheetByName('Preview jobs'), j = js ? jobRow_(js, String(d.job || '')) : { row: 0 };   // found by its key, wherever the row is now
  if (!j.row) return { ok: false, stale: true, reason: 'This job is gone' };
  if (!states.test(String(j.vals[PJ.State])) || !leaseOk_(j.vals, d)) return { ok: false, stale: true, reason: 'Stale: this job was tapped again, relinked or taken over. Discard this work.' };
  return fn(js, j);
}
function previewBeat_(d) { return previewFenced_(d, /^(building|publishing|pushing)$/i, (js, j) => { js.getRange(j.row, PJ['Lease until'] + 1).setValue(Date.now() + LEASE_MIN * 60000); return { ok: true }; }); }
// One guarded update per transition (Codex review, Dec 3, 2026): the whole job row is written in ONE call, so no reader ever sees a
// state without the facts it stands for (Ready without its pins and privacy check, Pushing without its commit). Text goes back as text.
// After the write the row is read again and every prerequisite checked before the state is reported; the To do row comes after, and a
// repeat of the same step (same generation, same payload) finishes it without writing the row again.
function jobWrite_(js, j, o) {
  const cur = js.getRange(j.row, 1, 1, PREVIEW_HEADERS.length).getValues()[0];   // the row as it is now, not as some caller read it earlier
  const row = PREVIEW_HEADERS.map((h, i) => Object.prototype.hasOwnProperty.call(o, h) ? o[h] : (cur[i] == null ? '' : cur[i]));
  js.getRange(j.row, 1, 1, row.length).setValues([row.map(v => typeof v === 'string' && v !== '' ? "'" + v : v)]);   // Sheets keeps the text after one apostrophe, even text that starts with one
  const back = js.getRange(j.row, 1, 1, row.length).getValues()[0]; j.vals = back; return back;
}
const todoOpen_ = key => { const td = book_().getSheetByName('To do'); return !!td && td.getDataRange().getValues().some((t, k) => k && String(t[4]) === key && !/^done$/i.test(String(t[5]))); };
// Ready means all of this, for this generation: the review copy, the gallery link, every photo and held photo pinned, the privacy check passed, no lease.
function readyOk_(r, gen) {
  const pins = s => { try { const a = JSON.parse(String(s || '')); return Array.isArray(a) ? a : null; } catch (e) { return null; } };
  const pin = x => x && /^[A-Za-z0-9_-]{6,}$/.test(String(x.id || '')) && /^[a-f0-9]{64}$/.test(String(x.sha256 || ''));
  const inc = pins(r[PJ.Included]), held = pins(r[PJ.Held]);
  return /^ready$/i.test(String(r[PJ.State])) && Number(r[PJ.Generation]) === Number(gen) && !!String(r[PJ.Review] || '') && !!String(r[PJ.Gallery] || '')
    && !!inc && inc.length > 0 && inc.every(pin) && !!held && held.every(pin) && new RegExp('^Passed · .* · gen ' + Number(gen) + '$').test(String(r[PJ['Private check']] || ''))
    && !String(r[PJ.Lease] || '') && !!String(r[PJ.Manifest] || '').trim();
}
function previewReady_(d) {
  const inc = Array.isArray(d.included) ? d.included : [], held = Array.isArray(d.held) ? d.held : [];
  const same = r => readyOk_(r, d.gen) && String(r[PJ.Review]) === String(d.review || '') && String(r[PJ.Gallery]) === String(d.gallery || '') && String(r[PJ.Included]) === JSON.stringify(inc) && String(r[PJ.Held]) === JSON.stringify(held);
  return locked_(() => {   // a repeat of a Ready that landed (its answer was lost): finish the To do row, write nothing else
    const js = book_().getSheetByName('Preview jobs'), j = js ? jobRow_(js, String(d.job || '')) : { row: 0 };
    if (j.row && same(j.vals)) { if (todoOpen_(String(j.vals[0]))) previewDone_(String(j.vals[0]), 'Gallery ready for your review: ' + clean_(d.summary || '', 200)); return { ok: true, state: 'Ready', already: true }; }
    return fencedIn_(d, /^building$/i, (js2, j2) => {
      const pc = d.privateCheck || {}, pin = x => x && /^[A-Za-z0-9_-]{6,}$/.test(String(x.id || '')) && /^[a-f0-9]{64}$/.test(String(x.sha256 || ''));
      let why = '', hold = false;   // only "denied" for both passes; "open" fails; anything else ("unknown": a bot challenge, no answer) holds it
      if (pc.page === 'open' || pc.asset === 'open') why = 'Privacy check failed: the review copy or its photos opened without signing in. Nothing was shared';
      else if (pc.page !== 'denied' || pc.asset !== 'denied') { hold = true; why = 'Privacy check couldn’t decide (' + (clean_(pc.why, 120) || 'no clear answer') + '). Nothing was shared. Tap Retry to build a new review copy and check again'; }
      else if (!inc.length || !inc.every(pin) || !held.every(pin)) why = 'Build error: the photos aren’t pinned to their Drive files';
      else if (!/^https:\/\/|^http:\/\/localhost[:\/]/.test(String(d.review || '')) || !/\/preview\/[A-Za-z0-9]+-[a-f0-9]{8,32}\.html$/.test(String(d.gallery || ''))) why = 'Build error: the review copy or the gallery link is missing';
      const when = stamp_();
      if (why) { jobWrite_(js2, j2, { State: 'Blocked', Reason: why, Updated: when, 'Private check': hold ? 'Unknown · ' + when + ' · gen ' + Number(d.gen) : '', Lease: '', 'Lease until': '' }); previewDone_(String(j2.vals[0]), 'Blocked: ' + why); return { ok: false, blocked: true, held: hold, reason: why }; }
      const back = jobWrite_(js2, j2, { State: 'Ready', Reason: '', Updated: when, Review: String(d.review), Gallery: String(d.gallery), Included: JSON.stringify(inc), Held: JSON.stringify(held),
        Note: held.length ? held.length + ' held back for your OK' : '', 'Private check': 'Passed · ' + when + ' · gen ' + Number(d.gen), Lease: '', 'Lease until': '' });
      if (!same(back)) {   // never leave a Ready the engine didn't report: the row says what happened instead
        const why2 = 'Build error: the Ready row didn’t save whole. Tap Retry';
        jobWrite_(js2, j2, { State: 'Blocked', Reason: why2, 'Private check': '', Lease: '', 'Lease until': '' }); previewDone_(String(back[0]), 'Blocked: ' + why2); return { ok: false, blocked: true, reason: why2 }; }
      previewDone_(String(back[0]), 'Gallery ready for your review: ' + clean_(d.summary || '', 200));
      return { ok: true, state: 'Ready' };
    });
  });
}
// Pushing: the commit this generation will push, recorded with the state in the same write. Only then may the worker push. A repeat with
// the same generation and commit (its answer was lost) is answered ok without a write; another commit for the same generation is refused.
function previewPushing_(d) {
  const commit = String(d.commit || '');
  const same = r => /^pushing$/i.test(String(r[PJ.State])) && Number(r[PJ.Generation]) === Number(d.gen) && Number(r[PJ['Approved gen']]) === Number(d.gen) && String(r[PJ.Commit] || '') === commit && !!String(r[PJ.Approved] || '').trim();
  if (!/^[a-f0-9]{7,40}$/.test(commit)) return { ok: false, reason: 'No commit' };
  return locked_(() => {
    const js = book_().getSheetByName('Preview jobs'), j = js ? jobRow_(js, String(d.job || '')) : { row: 0 };
    if (j.row && same(j.vals) && leaseOk_(j.vals, d)) return { ok: true, already: true };   // only while this worker's lease still runs: after it, the row is someone else's to reconcile
    return fencedIn_(d, /^publishing$/i, (js2, j2) => {
      if (Number(j2.vals[PJ['Approved gen']]) !== Number(d.gen) || !String(j2.vals[PJ.Approved] || '').trim()) return { ok: false, stale: true, reason: 'Not approved for this generation' };
      const back = jobWrite_(js2, j2, { State: 'Pushing', Reason: '', Commit: commit, 'Lease until': Date.now() + LEASE_MIN * 60000 });
      if (!same(back)) { jobWrite_(js2, j2, { State: 'Publishing', Commit: '', Reason: '' }); return { ok: false, reason: 'The Pushing row didn’t save whole. Nothing was pushed' }; }   // never a Pushing without its commit
      return { ok: true };
    });
  });
}
// Live: the commit recorded at Pushing is on the site. Accepted from the worker that pushed it, or later from any worker that checked
// the site (a lost acknowledgement), but only for the same generation and the same commit.
// Live means the listing shows the link. The listing's Gallery cell (only its own listing, only while this folder is linked) and the To do
// row are written first, then the job row in one write. A gallery that is on the site but can't be linked (the listing is gone, two rows
// carry its id, or another folder is linked now) is its own outcome, "Unlinked": never Live, its To do row stays open with the reason, the
// screens say so, and the engine's 15-minute pass links it (and only then makes it Live) once the listing is put right. Nothing is pushed again.
function previewLink_(js, j, gen) {
  const r = j.vals, url = String(r[PJ.Gallery] || ''), key = String(r[0]), L = listingFind_({ id: String(r[PJ['Listing ID']] || '') });
  const mine = L.ok && L.cols['Gallery'] && folderId_(L.vals[L.cols['Photos folder'] - 1]) === String(r[PJ.Folder]);
  let fixed = false;
  if (mine && String(L.vals[L.cols['Gallery'] - 1] || '') !== url) { L.ls.getRange(L.row, L.cols['Gallery']).setValue(url); fixed = true; }
  const linked = mine && String(L.ls.getRange(L.row, L.cols['Gallery']).getValue() || '') === url;   // verified, not assumed
  const cause = linked ? '' : (L.ok ? (mine ? 'the Gallery cell didn’t take it' : 'another folder is linked now') : String(L.reason || 'Listing not found').replace(/[.\s]+$/, '').split('. ')[0]);
  const why = linked ? '' : cause + '. Fix the listing; it links within 15 minutes';   // the job row keeps the cause; the screens put "Published, not linked" in front
  const state = linked ? 'Live' : 'Unlinked', open = todoOpen_(key);
  if (linked && open) previewDone_(key, 'Gallery live: ' + url);
  if (!linked) previewTodo_(key, String(r[PJ.Home]), 'Published, not linked', 'Published, but the link isn’t on the listing: ' + cause, true);
  const gap = String(r[PJ.State]) !== state || String(r[PJ.Reason] || '') !== why || Number(r[PJ['Published gen']]) !== Number(gen) || String(r[PJ.Lease] || '') !== '' || String(r[PJ['Lease until']] || '') !== '';
  if (gap) jobWrite_(js, j, { State: state, Reason: why, 'Published gen': Number(gen), Updated: stamp_(), Lease: '', 'Lease until': '' });
  // Verified before it is reported: the row, the listing's link and the To do row, read back now, all say what was meant. Anything else is
  // an error (the caller asks again; every step above is safe to repeat), never a success.
  const back = js.getRange(j.row, 1, 1, PREVIEW_HEADERS.length).getValues()[0], td = book_().getSheetByName('To do');
  const tdRow = td ? td.getDataRange().getValues().filter((t, k) => k && String(t[4]) === key) : [], own = tdRow[tdRow.length - 1];   // previewTodo_ keeps the last one
  const whole = String(back[0]) === key && String(back[PJ.State]) === state && String(back[PJ.Reason] || '') === why && Number(back[PJ['Published gen']]) === Number(gen) && !String(back[PJ.Lease] || '')
    && (!linked || String(L.ls.getRange(L.row, L.cols['Gallery']).getValue() || '') === url)
    && (linked ? tdRow.every(t => /^done$/i.test(String(t[5]))) : !!own && /^waiting: /i.test(String(own[5])));
  if (!whole) throw new Error('The ' + state + ' row didn’t read back whole');
  return { ok: true, state: state, url: url, linked: linked, repaired: fixed || (linked && open) || gap, reason: why };
}
function previewLive_(d) {
  return locked_(() => {
    const js = book_().getSheetByName('Preview jobs'), j = js ? jobRow_(js, String(d.job || '')) : { row: 0 }; if (!j.row) return { ok: false, stale: true, reason: 'This job is gone' };
    const r = j.vals, st = String(r[PJ.State]);
    if (Number(r[PJ.Generation]) !== Number(d.gen) || String(r[PJ.Commit] || '') !== String(d.commit || '') || Number(r[PJ['Approved gen']]) !== Number(d.gen)) return { ok: false, stale: true, reason: 'Stale: not this generation’s publication' };
    const done = /^(live|unlinked)$/i.test(st);
    if (!done && !/^pushing$/i.test(st) && !(/^publishing$/i.test(st) && d.reconciled)) return { ok: false, stale: true, reason: 'Not publishing' };
    const out = previewLink_(js, j, d.gen); if (done) out.already = true; return out;
  });
}
function previewFail_(d) {
  return previewFenced_(d, /^(building|publishing|pushing)$/i, (js, j) => {
    const why = clean_(d.reason, 200) || 'Something went wrong';
    // not on the site, and it never can be (the worker shut main's door on it, or its own push was refused): publish it again. Its commit is
    // cleared, so nothing can confirm it later.
    if (d.phase === 'reconcile') {   // and it is written down where Chris sees it: the To do row says why it is being published again
      const n = (/~a(\d+)$/.exec(String(j.vals[PJ.Lease] || '')) || [])[1];   // this generation's publish count goes on (see previewClaim_)
      jobWrite_(js, j, { State: 'Publishing', Reason: '', Commit: '', Updated: stamp_(), Lease: n ? '~a' + n : '', 'Lease until': '' });
      previewTodo_(String(j.vals[0]), String(j.vals[PJ.Home]), 'Publishing again: ' + (clean_(d.reason, 160) || 'the last push never reached the site'), ''); return { ok: true, state: 'Publishing' }; }
    jobWrite_(js, j, Object.assign({ State: 'Blocked', Reason: why, Lease: '', 'Lease until': '', Updated: stamp_() }, d.notPushed ? { Commit: '' } : {}));   // a commit refused before it left: settled
    previewDone_(String(j.vals[0]), 'Blocked: ' + why); return { ok: true, state: 'Blocked' };
  });
}

/* ---------------- the two approvals, and the sellers' portal row ----------------
   Publishing the gallery and opening the portal are each Chris's own tap, recorded on the job row with who and when. Sending either link
   to the sellers is never done here: no email, no draft. */
function locked_(fn) { const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return { ok: false, reason: 'Busy for a moment. Tap again.' }; try { return fn(); } finally { lock.releaseLock(); } }
function currentJob_(ref) {   // the listing and its one job row for the folder linked now
  const L = listingFind_(ref); if (!L.ok) return { L };
  const fid = folderId_(L.vals[L.cols['Photos folder'] - 1]), key = previewKey_(L.id, fid);
  const js = book_().getSheetByName('Preview jobs'), j = js ? jobRow_(js, key) : { row: 0, vals: null };
  return { L, key, js, j };
}
// "Publish gallery": only the generation Chris is looking at, Ready for review, privately checked, with its review copy and future link
function galleryApprove_(d) {
  return locked_(() => {
    const c = currentJob_({ id: d.id, address: d.address }); if (!c.L.ok) return c.L;
    if (!c.j.row) return { ok: false, reason: 'No gallery for this listing yet. Tap Photos are in Drive first.' };
    const v = c.j.vals; if (!/^ready$/i.test(String(v[PJ.State])) || !String(v[PJ.Review] || '').trim() || !String(v[PJ.Gallery] || '').trim())
      return { ok: false, reason: 'The gallery isn’t ready for review, so there’s nothing to publish yet.' };
    if (Number(d.gen) !== Number(v[PJ.Generation])) return { ok: false, reason: 'The gallery changed since this screen loaded. Look at the new review copy, then publish.' };
    if (!/^passed/i.test(String(v[PJ['Private check']] || ''))) return { ok: false, reason: 'The review copy hasn’t passed its privacy check.' };
    const who = clean_(d.by, 40) || 'Office', when = stamp_(), rec = who + ' · ' + when;
    c.js.getRange(c.j.row, PJ.State + 1, 1, 2).setValues([['Publishing', '']]); c.js.getRange(c.j.row, PJ.Updated + 1).setValue(txt_(when)); c.js.getRange(c.j.row, PJ.Approved + 1).setValue(rec);
    c.js.getRange(c.j.row, PJ['Approved gen'] + 1).setValue(Number(v[PJ.Generation]));
    previewTodo_(c.key, c.L.home, who + ' approved publishing the gallery', '');   // the next job run publishes it
    return { ok: true, state: 'Publishing', approved: rec, gallery: String(v[PJ.Gallery]), gen: Number(v[PJ.Generation]) };
  });
}
const PORTAL_NEEDS = 'Needs the sellers’ names and emails';
const EMAIL_RX = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/;
function sellerCols_(sh, add) {   // the Sellers columns by header. add=true writes "Access" and "Listing ID" at the end when missing, and
  // keeps every portal that already exists open ("On"): those sellers already have their link. Every row added after that starts "Off".
  // Columns are found by their header, so one Chris adds (a "Phone" after the known ones) moves nothing. A row with no code yet is
  // not a portal: the backfill leaves it blank, and portalPrepare_ gives it a code with Access "Off".
  const lc = Math.max(sh.getLastColumn(), 1), head = sh.getRange(1, 1, 1, lc).getValues()[0].map(h => String(h).trim()), at = n => head.indexOf(n) + 1;
  const code = at('Code') || 1; let acc = at('Access'), lid = at('Listing ID');
  if (!acc && add) { acc = head.length + 1; head.push('Access'); sh.getRange(1, acc).setValue('Access').setFontWeight('bold');
    const n = sh.getLastRow(); if (n > 1) sh.getRange(2, acc, n - 1, 1).setValues(sh.getRange(2, code, n - 1, 1).getValues().map(r => [String(r[0] || '').trim() ? 'On' : ''])); }
  if (!lid && add) { lid = head.length + 1; head.push('Listing ID'); sh.getRange(1, lid).setValue('Listing ID').setFontWeight('bold'); }
  return { code: code, names: at('Sellers') || 2, home: at('Home') || 3, page: at('Page') || 4, listed: at('Listed') || 5, status: at('Status') || 6, photoDay: at('Photo day') || 7,
    closedOn: at('Closed on') || 8, emails: at('Emails') || 9, statement: at('Settlement statement') || 10, phone: at('Phone'), access: acc, listing: lid };
}
// A listing's ONE Sellers row: the row carrying its Listing ID; else the one row with no Listing ID whose Home is exactly this street
// address (with its unit), which then gets the id. Two candidates, or a row that only looks like this home, is a refusal: never a guess.
function sellerRowOf_(sh, c, L) {
  const v = sh.getDataRange().getValues(), sk = streetKey_(L.home), hk = homeKey_(L.home), g = (r, i) => i ? r[i - 1] : '';
  const mine = [], exact = [], near = [];
  for (let i = 1; i < v.length; i++) { const r = v[i], id = String(g(r, c.listing) || '');
    if (id) { if (id === L.id) mine.push(i + 1); continue; }
    if (!g(r, c.home)) continue;
    if (streetKey_(g(r, c.home)) === sk) exact.push(i + 1); else if (homeKey_(g(r, c.home)) === hk) near.push(i + 1); }
  if (mine.length > 1) return { row: 0, all: v, reason: 'Two Sellers rows carry this listing’s id. Keep one' };
  if (mine.length === 1) return { row: mine[0], vals: v[mine[0] - 1], all: v };
  if (exact.length > 1) return { row: 0, all: v, reason: 'Two Sellers rows match this home. Keep one' };
  if (exact.length === 1) { if (c.listing) sh.getRange(exact[0], c.listing).setValue(L.id); return { row: exact[0], vals: v[exact[0] - 1], all: v }; }
  if (near.length) return { row: 0, all: v, reason: 'A Sellers row looks like this home but its address doesn’t match exactly (unit or street). Fix its Home' };
  return { row: 0, vals: null, all: v };
}
function newCode_(names, all, col) {   // a strong random portal code: the sellers' initials, then 10 characters (about 50 bits), never one in use
  const ini = ((String(names || '').match(/\b[A-Z]/g) || ['S']).slice(0, 2).join('')), taken = {};
  (all || []).forEach(r => { taken[String(r[col - 1] || '').toUpperCase()] = 1; });
  return newId_(ini + '-', taken);
}
// One Sellers row per listing, never a second: a strong code if it has none, Access "Off" unless Chris already turned it on.
// The sellers' names and emails come only from Chris (the Office); without them the portal waits, Blocked with that reason.
function portalPrepare_(L) {
  const sh = tab_('Sellers', SELLER_HEADERS), c = sellerCols_(sh, true), s = sellerRowOf_(sh, c, L);
  if (s.reason) return { state: 'Blocked', reason: s.reason, code: '' };
  if (!s.row) return { state: 'Blocked', reason: PORTAL_NEEDS, code: '' };
  const names = String(s.vals[c.names - 1] || '').trim(), emails = String(s.vals[c.emails - 1] || '').split(/[,;\s]+/).filter(Boolean);
  if (!names || !emails.length || !emails.every(e => EMAIL_RX.test(e))) return { state: 'Blocked', reason: PORTAL_NEEDS, code: String(s.vals[c.code - 1] || '') };
  let code = String(s.vals[c.code - 1] || '').trim().toUpperCase();
  if (!code) { code = newCode_(names, s.all, c.code); sh.getRange(s.row, c.code).setValue(code); }
  let acc = String(s.vals[c.access - 1] || '').trim(); if (!/^(on|off)$/i.test(acc)) { acc = 'Off'; sh.getRange(s.row, c.access).setValue('Off'); }
  const pc = L.cols['Portal code']; if (pc && String(L.vals[pc - 1] || '').trim().toUpperCase() !== code) L.ls.getRange(L.row, pc).setValue(code);   // the Office's portal link reads it there
  return { state: /^on$/i.test(acc) ? 'On' : 'Ready', reason: '', code: code };
}
function setPortalOnJob_(c, p) { if (c.j && c.j.row) c.js.getRange(c.j.row, PJ.Portal + 1, 1, 2).setValues([[p.state === 'On' ? 'Ready' : p.state, p.reason || '']]); }
// Chris adds the sellers' names and emails in the Office (never from the repository): the one Sellers row is made or updated, Access Off.
function portalSellers_(d) {
  return locked_(() => {
    const names = clean_(d.names, 120), emails = String(d.emails || '').split(/[,;\s]+/).map(e => e.trim().toLowerCase()).filter(Boolean);
    if (!names) return { ok: false, reason: 'Add the sellers’ names.' };
    if (!emails.length || !emails.every(e => EMAIL_RX.test(e))) return { ok: false, reason: 'Check the email addresses (one or more, separated by commas).' };
    const c = currentJob_({ id: d.id, address: d.address }); if (!c.L.ok) return c.L;
    const L = c.L, sh = tab_('Sellers', SELLER_HEADERS), sc = sellerCols_(sh, true), s = sellerRowOf_(sh, sc, L);
    if (s.reason) return { ok: false, reason: s.reason + '.' };
    if (s.row) { sh.getRange(s.row, sc.names).setValue(names); sh.getRange(s.row, sc.emails).setValue(clean_(emails.join(', '), 300)); }
    else { const row = [], put = (col, v) => { while (row.length < col) row.push(''); row[col - 1] = v; };
      put(sc.code, ''); put(sc.names, names); put(sc.home, L.home); put(sc.page, L.page || (L.home.match(/^\d+/) || [''])[0]); put(sc.status, 'Preparing'); put(sc.emails, clean_(emails.join(', '), 300)); put(sc.access, 'Off'); put(sc.listing, L.id);
      sh.appendRow(row); }
    const p = portalPrepare_(L); setPortalOnJob_(c, p);
    if (!String(L.vals[4] || '').trim()) L.ls.getRange(L.row, 5).setValue(names);   // Listings "Sellers", when it was blank
    return { ok: true, state: p.state, code: p.code };
  });
}
// "Enable seller access": only a portal that is ready (a code, the sellers' names and emails), and only Chris's tap
function portalAccess_(d) {
  return locked_(() => {
    const c = currentJob_({ id: d.id, address: d.address }); if (!c.L.ok) return c.L;
    const sh = tab_('Sellers', SELLER_HEADERS), sc = sellerCols_(sh, true), p = portalPrepare_(c.L);
    if (p.state === 'Blocked') return { ok: false, reason: 'The portal isn’t ready yet: ' + (p.reason === PORTAL_NEEDS ? 'it needs the sellers’ names and emails.' : p.reason + '.') };
    const s = sellerRowOf_(sh, sc, c.L), who = clean_(d.by, 40) || 'Office', when = stamp_();
    if (p.state !== 'On') sh.getRange(s.row, sc.access).setValue('On');
    if (c.j && c.j.row) { setPortalOnJob_(c, { state: 'Ready' }); c.js.getRange(c.j.row, PJ['Access approved'] + 1).setValue(who + ' · ' + when); }
    return { ok: true, state: 'On', code: p.code, already: p.state === 'On' };
  });
}
// The live gallery link the sellers' Your photos card shows: their listing's Gallery cell (found by the Sellers row's Listing ID),
// written only once the gallery is Live. A Sellers row not yet tied to a listing (made before ids) is matched the way sellerRowOf_ would:
// exactly one live listing with its exact street address, no Sellers row already carrying that listing's id, and no other unlinked row
// for the same address. Anything less shows no card. Read only: the portal holds no lock, so nothing is written here.
function galleryFor_(lid, home) {
  if (!lid) { const L = listingFind_({ address: home }, true), sh = book_().getSheetByName('Sellers'); if (!L.ok || !sh) return '';
    const c = sellerCols_(sh, false), sk = streetKey_(home); let same = 0, taken = false;
    sh.getDataRange().getValues().forEach((r, i) => { if (!i) return; const id = c.listing ? String(r[c.listing - 1] || '') : ''; if (id === L.id) taken = true; else if (!id && streetKey_(r[c.home - 1]) === sk) same++; });
    if (taken || same !== 1) return ''; lid = L.id; }
  const L = listingFind_({ id: lid }, true); if (!L.ok || !L.cols['Gallery']) return '';
  const u = String(L.vals[L.cols['Gallery'] - 1] || '').trim();
  return /^(https:\/\/|http:\/\/localhost[:\/])[^\s"'<>]+\/preview\/[A-Za-z0-9-]+\.html$/.test(u) ? u : '';
}
