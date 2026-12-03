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
  if (type === 'save') return out_(saveEndpoint_(d));          // the one save path (practice only; see source/design/save-path.md)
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
  if (/^(buyer-(answer|home|take|pass)|seller-(prep|facts|checkin|message))$/.test(type) && saveMode_() !== 'off' && !saveInGate_)   // the portals read records: never mid-save
    return saveLegacy_(() => doPost_(e), () => out_(SAVE_MAINT()), SAVE_RECORD_READ);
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

  const lock = scriptLock_();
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
  if (/^(seller|buyer|openhouses|status)$/.test(String(p.api)) && saveMode_() !== 'off' && !saveInGate_) {   // while the save path is on: under its lock, after recovery, never mid-save
    const ck = p.api === 'status' ? 'st:' + String(p.page || '').trim().toLowerCase() : p.api === 'openhouses' ? 'oh:' + String(p.page || '').trim() : '', c = ck ? CacheService.getScriptCache().get(ck) : null;
    if (c && saveMode_() === 'on') return out_(JSON.parse(c));   // a cached answer was read under the lock
    return saveLegacy_(() => doGet_(e), () => out_(SAVE_MAINT()), SAVE_RECORD_READ);
  }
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
  const lock = scriptLock_(); if (!lock.tryLock(20000)) return;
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
  watchers_();
}
// They read the record tabs: while the save path is on each runs on its own under the gate (never mid-save, never while a save it reads is
// held), so the lock is held for one job at a time, not the whole pass.
function watchers_() {
  const on = saveMode_() !== 'off' && !saveInGate_, tabs = SAVE_RECORD_READ.concat(['To do', 'Marketing', 'What happened']);
  const run = (name, fn) => { if (!on) { try { fn(); } catch (e) { console.log(name + ': ' + e); } return; }
    saveLegacy_(() => { try { fn(); } catch (e) { console.log(name + ': ' + e); } }, why => console.log('watchers skipped (' + name + '): ' + why), tabs); };
  run('watch', watch_); run('title', titleWatch_); run('notices', sendFollowerNotices_); run('oh reminders', ohReminders_); run('contacts', dealContactsWatch_); run('draft links', draftLinks_);
  if (on) run('ripple', saveRipple_); else { const l = scriptLock_(); if (l.tryLock(20000)) { try { ripple_(); } catch (e) { console.log('ripple: ' + e); } finally { l.releaseLock(); } } }   // never two at once (freshen_ takes the same lock)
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
  const lock = scriptLock_(); if (!lock.tryLock(10000)) { p.deleteProperty('titleLast'); return; }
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
  const lock = scriptLock_(); if (!lock.tryLock(10000)) { p.deleteProperty('dcLast'); p.deleteProperty('dcRun'); return; }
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
  const lock = scriptLock_(); if (!lock.tryLock(10000)) return false;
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
  const lock = scriptLock_(); if (!lock.tryLock(10000)) return { ok: false, reason: 'Busy for a moment \u2014 please try again.' };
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
function sellerAuth_(code) { return codeOk_('s', code, seller_).hit || null; }
function buyerAuth_(code) { return codeOk_('b', code, buyer_).hit || null; }
function seller_(code) {
  code = String(code || '').trim().toUpperCase(); if (code.length < 6) return null;
  const rows = tab_('Sellers', SELLER_HEADERS).getDataRange().getValues().slice(1);
  const r = rows.filter(x => String(x[0]).toUpperCase() === code)[0];
  return r ? { code: String(r[0]).toUpperCase(), names: r[1], home: r[2], page: String(r[3]), listed: r[4] ? new Date(r[4]).getTime() : null, status: r[5] || 'Active', photoDay: r[6] instanceof Date ? r[6].getTime() : (r[6] ? new Date(r[6]).getTime() || null : null) } : null;
}
function sellerView_(code) {
  const chk = codeOk_('s', code, seller_); if (chk.limited) return { ok: false, reason: 'Too many attempts. Try again in a few minutes.' };
  const sel = chk.hit; if (!sel) return { ok: false, reason: 'That code didn\u2019t match.' };
  const now = Date.now(), week = 7 * 864e5;
  const act = tab_('Activity', ACTIVITY_HEADERS).getDataRange().getValues().slice(1).filter(r => String(r[2]) === sel.page);
  const visits = act.filter(r => /^Visit/.test(r[1])), seen = {}, seen7 = {};
  let shared = 0, scans = 0;
  visits.forEach(r => { const k = r[4] || Math.random(); seen[k] = 1; if (now - new Date(r[0]).getTime() < week) seen7[k] = 1; if (r[3] === 'seller-share') shared++; });
  act.forEach(r => { if (/^Sign scan/.test(r[1])) scans++; });
  const leads = tab_('Leads', LEAD_HEADERS).getDataRange().getValues().slice(1).filter(r => String(r[6]) === sel.home && r[8] !== 'test');
  const count = label => leads.filter(r => r[1] === label).length;
  const pick = (name, headers, map) => tab_(name, headers).getDataRange().getValues().slice(1).filter(r => String(r[1]) === sel.home).map(map).sort((a, b) => b.at - a.at).slice(0, 25);
  const srow = tab_('Sellers', SELLER_HEADERS).getDataRange().getValues().slice(1).filter(x => String(x[0]).toUpperCase() === sel.code)[0] || [], closedOn = srow[7];
  const stmt = /^https:\/\/(drive|docs)\.google\.com\//.test(String(srow[9] || '')) ? String(srow[9]) : '';   // only a Google Drive link, only after closing
  return { ok: true, sellers: sel.names, home: sel.home, page: sel.page, listed: sel.listed, status: sel.status, closed: closedOn ? new Date(closedOn).getTime() : null, statement: closedOn ? stmt : '',
    photoDay: sel.photoDay, prep: prepView_(sel.code), facts: factsView_(sel.code),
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
  const lk = scriptLock_(), held = lk.hasLock(); if (!held && !lk.tryLock(5000)) return false;   // already inside the queue's lock: don't take or release it again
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
  const lk = scriptLock_();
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
  const lock = scriptLock_(); if (!lock.tryLock(15000)) return { ok: false, reason: 'Busy for a moment \u2014 please try again.' };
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
  const lk = scriptLock_(), held = lk.hasLock(); if (!held && !lk.tryLock(20000)) return;   // one pass at a time: never twice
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
  if (saveMode_() !== 'off' && !saveInGate_) return saveLegacy_(() => notifyFollowers(listing, title, message, key, done), why => 'Not now (' + why + '). Try again in a few minutes.');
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
    if (name === 'get_values' && !ss.getSheetByName(saveRangeTab_(a.range))) throw new Error('Unable to parse range: ' + a.range);   // as the Sheets API says it (Apps Script says "Range not found"), so a missing tab reads the same on both routes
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
function officePost_(d) {
  if (!officeOk_(d.key)) return { ok: false, reason: 'locked' };
  const mode = saveMode_(), sheetTool = d && d.op === 'tool' && d.server === 'Google Sheets';
  if (mode !== 'off' && !saveInGate_ && d && d.op && d.op !== 'ping') {   // the save path is on (or its setting is wrong): the old record paths are confined
    if (d.op === 'ai' || (d.op === 'tool' && !sheetTool)) return officePostIn_(d);   // mail, calendar and AI never touch the record tabs
    if (sheetTool && d.name !== 'get_values') return { ok: false, reason: 'Sheet changes go through the save path now. Nothing was saved. Reload to sign in again.' };
    let tabs = SAVE_RECORD_READ; if (sheetTool) { const t = saveRangeTab_(d.input && d.input.range); tabs = t ? [t] : null; }
    if (d.op === 'ask' || d.op === 'askReport') {   // the Concierge reads records then waits on a model: checked under the lock, then run without holding it (read-only)
      const why = saveLegacy_(() => '', w => w, tabs); if (why) return { ok: false, held: true, reason: why === 'busy' ? 'Busy for a moment. Try again.' : 'Waiting: ' + why + '. Nothing was changed.' };
      return officePostIn_(d);
    }
    return saveLegacy_(() => { freshen_(); return officePostIn_(d); }, why => ({ ok: false, held: true, reason: why === 'busy' ? 'Busy for a moment. Try again.' : 'Waiting: ' + why + '. Nothing was changed.' }), tabs);
  }
  if (d && d.op && d.op !== 'ping') freshen_();
  return officePostIn_(d);
}
function officePostIn_(d) {
  try {
    if (d.op === 'ping') { const me = Session.getEffectiveUser().getEmail(); let al = []; try { al = GmailApp.getAliases(); } catch (e) { } return { ok: true, me: me, emails: [me].concat(al).map(x => String(x).toLowerCase()), ai: !!PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY'), principal: saveOn_() ? (PropertiesService.getScriptProperties().getProperty('OWNER_AGENT') || 'owner') + ':office' : undefined }; }   // a principal only when the save path is on: that is what switches the screens over
    if (d.op === 'tool') return { ok: true, result: officeCall_(d.server, d.name, d.input) };
    if (d.op === 'listingStatus' && saveInGate_) {         // the save path is on: the same change, as a save (revision, journal, receipt)
      const want = String(d.address || '').trim(); return saveLegacyRecord_('listing', x => String(x.fields[0]).trim() === want, { status: clean_(d.status, 20) || 'Removed' }, 'listing status') || { ok: false, reason: 'Listing not found' };
    }
    if (d.op === 'photoDay' && saveInGate_) {
      const code = String(d.code || '').toUpperCase(); return saveLegacyRecord_('seller', x => String(x.fields[0]).toUpperCase() === code, { photoDay: d.date ? new Date(d.date + 'T12:00:00') : '' }, 'photo day') || { ok: false, reason: 'No seller with that code' };
    }
    if (d.op === 'listingStatus') {                       // remove (or restore) a listing: the row stays, only Status changes
      const sh = tab_('Listings', ['Address']), v = sh.getRange(1, 1, sh.getLastRow(), 1).getDisplayValues(), want = String(d.address || '').trim();
      let row = -1; v.forEach((r, i) => { if (i && String(r[0]).trim() === want) row = i + 1; });
      if (row < 2) return { ok: false, reason: 'Listing not found' };
      sh.getRange(row, 4).setValue(clean_(d.status, 20) || 'Removed'); return { ok: true, row: row };
    }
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
      const sel = sellerAuth_(d.code); if (!sel) return { ok: false, reason: 'No seller with that code' };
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
  const lock = scriptLock_(); if (!lock.tryLock(15000)) return { ok: false, reason: 'Busy for a moment \u2014 please try again.' };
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
  const lock = scriptLock_(); if (!lock.tryLock(15000)) return { ok: false, reason: 'Busy for a moment \u2014 please try again.' };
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
  if (saveMode_() !== 'off') { if (saveInGate_) try { saveRipple_(); } catch (e) { console.log('freshen: ' + e); } return; }   // on: only inside saveLegacy_ (lock held, recovered)
  const lock = scriptLock_(); if (!lock.tryLock(3000)) return;
  try { ripple_(); } catch (e) { console.log('freshen: ' + e); } finally { lock.releaseLock(); }
}
function ripple_() {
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
    if (o.photos && !p.photos) log(a, 'Photos are in', ['Office: photo preview and launch started', 'Order photos removed']);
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
  if (put.length) { const lock = scriptLock_(); if (lock.tryLock(10000)) { try { put.forEach(x => pc.getRange(x[0], 6, 1, 2).setValues([[x[1], x[2]]])); } finally { lock.releaseLock(); } } }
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
  const lock = scriptLock_(); if (!lock.tryLock(10000)) return 'Busy; will try again';   // a short hold, only for the writes
  try { if (out.length) mt.getRange(mt.getLastRow() + 1, 1, out.length, out[0].length).setValues(out); bigPut_(p, 'nbSeen', JSON.stringify(seen)); } finally { lock.releaseLock(); }
  return out.length + ' neighbor notes ready';
}

/* ======================= ONE SAVE PATH (branch claude/durable-saves; practice only, not deployed) =======================
   OFF until the Script property SAVE_PATH is "on" (cutover step 4 in source/design/save-path.md, Chris's call): while it is off the endpoint
   refuses every call and the Office's ping returns no principal, so a deploy of this file for any other reason changes nothing for the
   Office or the Desk. When it is on, they send every Sheet write through here.
   Every writer (the Office, the Desk, the engine's own jobs, AI worker jobs) saves through saveEndpoint_. Design, the ID scheme and the
   exact calls #7, #9 and #10 make: source/design/save-path.md. Tests: source/apps-script/test_save_path.js (practice Sheet, failure injection).
   - Who: the caller's key is checked here, on the server. The office key = the owner; WRITER_KEYS (Script property, SHA-256 of each key ->
     { actor, agent, entities }) = a named worker; a row in "Save requests" = someone with edit access to the Sheet (weakest; only for
     fields and actions on its own list, SAVE_MAILBOX_OPTIONS). The agent (tenant) always comes from the key, never from the request.
   - One at a time: everything runs under LockService. The server assigns IDs and revisions; the client never decides what is "newer".
   - Each operation has an ID. The journal ("Saves") holds one row per operation: intent (with before and after images) -> each record ->
     committed. A replay of the same operation returns the same receipt and never writes twice. A half-finished operation is finished, or
     undone, from its journal row the next time anything saves (saveRecover_), idempotently.
   - Records carry Record ID, Revision, Agent, Saved hash and Links in columns added at the RIGHT of their tab, so every existing reader
     keeps reading the same columns. A record edited outside this path (by hand, or an old writer) is noticed by its hash and recorded as
     its own revision ("outside the save path") before anything else, so a stale save can never overwrite it.
   - One part per record in an operation (and a tab changed as records or by cells, never both), so each record gets exactly one new
     revision. Reads run under the same lock, after recovery: anything a stopped save still has open reads and saves as "held".
   - Leases: the holder is the verified caller; a fence holds only for that caller's current, unexpired claim, and only on its job and
     the job's listing. A replay answers with what was committed (or granted) then, plus each record's latest revision.
   - Journal rows and record hashes carry a server-side check (SAVE_SECRET). Only the engine decides which saves are open; a journal row
     or record that doesn't check out is never acted on, and the records it could touch stay held until the owner closes it.
   - A save that stopped and couldn't be finished or undone stays held until the owner closes it (saveResolve_) with an outcome that
     is carried out and checked: rolled back, finished, or reconciled against a set of record revisions he names. Never by a flag alone.
   - The old readers and writers (portals, Office ops, the 15-minute jobs) run, while the path is on, only under the same lock, after
     recovery, never while a record they read is held (saveLegacy_). Any SAVE_PATH value other than on/off closes both paths. */
const SAVE_COLS = ['Record ID', 'Revision', 'Agent', 'Saved hash', 'Links'];
const SAVES_HEADERS = ['Op', 'When', 'Agent', 'Actor', 'Verified by', 'Kind', 'State', 'Receipt', 'Request hash', 'Note', 'Signature', 'Plan'];   // a long plan continues in the columns after Plan
const SAVE_PLAN_AT = 11;   // 0-based column of the first plan cell
const SAVE_REQUEST_HEADERS = ['When', 'Op', 'From', 'Request', 'Result'];
const SAVE_PART = 45000, SAVE_PLAN_CELLS = 12, SAVE_DESK_PARTS = 4;
const SAVE_TYPES = {
  listing: { tab: 'Listings', prefix: 'L', head: ['Address', 'City', 'Price', 'Status', 'Sellers', 'Page', 'Desk', 'Portal code', 'Listed', 'Photo', 'Launch plan'],
    fields: ['address', 'city', 'price', 'status', 'sellers', 'page', 'desk', 'portalCode', 'listed', 'photo', 'launchPlan'] },
  seller: { tab: 'Sellers', prefix: 'S', head: SELLER_HEADERS, fields: ['code', 'sellers', 'home', 'page', 'listed', 'status', 'photoDay', 'closedOn', 'emails', 'settlement'], links: { listing: 'listing' } },
  offer: { tab: 'Offers', prefix: 'O', head: ['Received', 'Address', 'Buyers', "Buyer's agent", 'Brokerage', 'Price', 'Financing', 'Earnest money', 'Seller credit asked', 'Status', 'Response due', 'Notes', 'Email', 'Closing', 'Inspection', 'SOC offered 17a', 'SOC asked 17b'],
    fields: ['received', 'address', 'buyers', 'agent', 'brokerage', 'price', 'financing', 'earnest', 'credit', 'status', 'responseDue', 'notes', 'email', 'closing', 'inspection', 'soc17a', 'soc17b'], links: { listing: 'listing' } },
  buyerDeal: { tab: 'Buyer deals', prefix: 'B', head: ['When', 'Code', 'Address', 'Status'], fields: ['when', 'code', 'address', 'status'], links: { listing: 'listing', offer: 'offer' } },
  document: { tab: 'Documents', prefix: 'D', head: ['Saved', 'Address', 'File', 'From', 'Email date', 'Drive link'], fields: ['saved', 'address', 'file', 'from', 'emailDate', 'driveLink'], immutable: true,
    links: { listing: 'listing', offer: 'offer', buyerDeal: 'buyerDeal' } },
  job: { tab: 'Jobs', prefix: 'J', head: ['Kind', 'Listing', 'Generation', 'Holder', 'Lease until', 'State', 'Output'], fields: ['kind', 'listing', 'generation', 'holder', 'leaseUntil', 'state', 'output'],
    serverOnly: ['generation', 'holder', 'leaseUntil'], links: { listing: 'listing' } },
  deskState: { tab: 'Desk state', prefix: 'K', head: ['Listing', 'Parts', 'Checksum', 'Part 1', 'Part 2', 'Part 3', 'Part 4'], fields: ['listing', 'parts', 'checksum', 'p1', 'p2', 'p3', 'p4'],
    big: true, links: { listing: 'listing' } }
};
/* ---- what the mailbox may change (Chris's choice; source/design/save-path.md, "What the mailbox may change") ----
   The mailbox's sender is unverified, so it gets an explicit list per record type: the actions (add a record, change one), the fields
   and the links it may use, and whether a change is applied or only proposed for the owner's OK. Anything not listed is refused.
   One setting picks the option: the Script property SAVE_MAILBOX.
     'desk-only'     (b) no listing changes at all; only the Desk's own state. The default, and what any other value means.
     'hidden-fields' (a) also a listing's Desk link, the one listing field no client sees (checked to be a claude.ai artifact link).
     'proposals'     (c) listing changes are kept as proposals; nothing applies until the owner approves it in the Office.
   A field clients see or that opens anything (SAVE_VERIFIED_ONLY) is never applied from the mailbox in any option. */
const SAVE_VERIFIED_ONLY = { listing: ['address', 'city', 'price', 'status', 'sellers', 'page', 'portalCode', 'listed', 'photo', 'launchPlan'] };
const SAVE_MAILBOX_DESK = { deskState: { create: true, update: true, fields: ['listing', 'body'], links: ['listing'] } };
const SAVE_MAILBOX_OPTIONS = {
  'desk-only': SAVE_MAILBOX_DESK,
  'hidden-fields': Object.assign({ listing: { update: true, fields: ['desk'], links: [],
    check: { desk: v => v === '' || /^https:\/\/claude\.ai\/(code\/)?artifact\/[A-Za-z0-9_-]{6,80}(#[a-z-]{1,20})?$/.test(String(v)) } } }, SAVE_MAILBOX_DESK),
  'proposals': Object.assign({ listing: { update: true, propose: true, fields: SAVE_TYPES.listing.fields.slice(), links: [] } }, SAVE_MAILBOX_DESK)
};
const SAVE_PROPOSALS_MAX = 20;   // waiting for the owner at once, per agent: more are refused, so the Sheet can't flood the Office
function saveMailboxOption_() { const v = String(PropertiesService.getScriptProperties().getProperty('SAVE_MAILBOX') || ''); return Object.prototype.hasOwnProperty.call(SAVE_MAILBOX_OPTIONS, v) ? v : 'desk-only'; }
function saveMailboxRule_(entity) { const r = SAVE_MAILBOX_OPTIONS[saveMailboxOption_()]; return Object.prototype.hasOwnProperty.call(r, entity) ? r[entity] : null; }
// '' when the mailbox may make this part as it stands (and rule.propose says whether it waits for the owner); otherwise why not.
function saveMailboxWhy_(s) {
  const rule = saveMailboxRule_(s.entity), name = SAVE_TYPES[s.entity] ? SAVE_TYPES[s.entity].tab : String(s.entity);
  if (!rule) return 'the Sheet mailbox can\u2019t change ' + name + ' (that needs a verified key)';
  if (!s.id && !rule.create) return 'the Sheet mailbox can\u2019t add to ' + name;
  if (s.id && !rule.update) return 'the Sheet mailbox can\u2019t change ' + name;
  const ch = Object.keys(s.changes || {}), no = ch.filter(k => rule.fields.indexOf(k) < 0 || (!rule.propose && (SAVE_VERIFIED_ONLY[s.entity] || []).indexOf(k) >= 0));
  if (no.length) return 'the Sheet mailbox can\u2019t change ' + no.join(', ') + ' (that needs a verified key)';
  const nl = Object.keys(s.links || {}).filter(k => (rule.links || []).indexOf(k) < 0); if (nl.length) return 'the Sheet mailbox can\u2019t change the link ' + nl.join(', ');
  const bad = ch.filter(k => rule.check && rule.check[k] && !rule.check[k](s.changes[k])); if (bad.length) return 'the Sheet mailbox can\u2019t set ' + bad.join(', ') + ' to that';
  return '';
}

function saveDigest_(s) { return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)).replace(/=+$/, ''); }
function saveImg_(v) { return v instanceof Date ? { $d: v.getTime() } : v; }                       // a Date survives the journal as a Date
function saveUnimg_(v) { return v && typeof v === 'object' && '$d' in v ? new Date(v.$d) : v; }
function saveSecret_() {   // fails closed: nothing is checked, signed or saved without it
  const s = String(PropertiesService.getScriptProperties().getProperty('SAVE_SECRET') || '');
  if (s.length < 32) { const e = new Error('the save path is not set up yet'); e.saveStarted = false; throw e; }
  return s;
}
function saveMac_(s) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(String(s), saveSecret_())).replace(/=+$/, ''); }
function saveHash_(vals) { return saveMac_('rec|' + JSON.stringify(vals.map(v => v instanceof Date ? 'D' + v.getTime() : typeof v + ':' + String(v)))).slice(0, 22); }
function saveSig_(op, agent, actor, by, kind, state, receiptS, reqHash, planS) { return 'v1.' + saveMac_('row|' + JSON.stringify([op, agent, actor, by, kind, state, receiptS, reqHash, planS])); }
function saveText_(v, n) {   // like clean_, but keeps line breaks; never a formula
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') { if (!isFinite(v)) throw new Error('not a number'); return v; }
  if (typeof v === 'boolean') return v;
  if (v instanceof Date) { if (isNaN(v.getTime())) throw new Error('not a date'); return v; }   // an engine-made date (the Office's photo day) stays a date
  const t = String(v).replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').replace(/\s+$/, '').slice(0, n || 5000);
  return /^([=+@]|-\S)/.test(t) ? "'" + t : t;
}
function saveCell_(v) {   // an old-style cell write: numbers typed as text stay numbers (as the connector stored them); a formula or "+1 253..." never runs
  if (typeof v !== 'string') return saveText_(v, 49000);
  if (/^[+-]?\$?[\d,]*\.?\d+%?$/.test(v.trim())) return v;
  return saveText_(v, 49000);
}
function saveNewId_(spec, taken) {   // never reused: random, and checked against the tab and every ID the journal has ever recorded
  for (let i = 0; i < 20; i++) { const id = spec.prefix + '-' + Utilities.getUuid().replace(/-/g, '').slice(0, 20).toLowerCase(); if (!taken(id)) return id; }
  throw new Error('could not make a new record ID');
}
function savePrincipal_(key) {
  const props = PropertiesService.getScriptProperties(), owner = props.getProperty('OWNER_AGENT') || 'owner';
  if (typeof key !== 'string' || key.length < 10) return null;
  let keys = {}; try { keys = JSON.parse(props.getProperty('WRITER_KEYS') || '{}'); } catch (e) { keys = {}; }
  const w = keys[saveDigest_(key)];
  if (w && w.actor && /^[a-z0-9-]{2,40}$/.test(String(w.actor))) return { id: (w.agent || owner) + ':' + w.actor, actor: String(w.actor), agent: String(w.agent || owner), by: 'writer key', entities: Array.isArray(w.entities) ? w.entities : [] };
  if (officeOk_(key)) return { id: owner + ':office', actor: 'office', agent: owner, by: 'office key', owner: true };
  return null;
}
function saveMayWrite_(P, entity) { return P.owner || (P.mailbox ? !!saveMailboxRule_(entity) : P.entities.indexOf(entity) >= 0); }

/* ---- a tab's record columns ---- */
function saveCols_(sh, spec, create) {
  const width = Math.max(sh.getLastColumn(), 1), head = sh.getRange(1, 1, 1, width).getValues()[0].map(String), at = [];
  head.forEach((h, i) => { if (h === 'Record ID') at.push(i + 1); });
  if (at.length > 1) throw new Error(sh.getName() + ' has two Record ID columns; nothing was saved');
  let c0 = at[0];
  if (!c0) {
    if (!create) return null;
    if (saveOrphanIds_(sh, spec)) throw new Error(sh.getName() + ' has record IDs but no Record ID column (renamed?); nothing was saved');
    c0 = Math.max(width, spec.head.length) + 1;
    if (sh.getLastRow() > 1 && sh.getRange(2, c0, sh.getLastRow() - 1, SAVE_COLS.length).getValues().some(r => r.some(v => v !== ''))) throw new Error(sh.getName() + ' has data where the record columns would go; nothing was saved');
    sh.getRange(1, c0, 1, SAVE_COLS.length).setValues([SAVE_COLS]);
  } else if (sh.getRange(1, c0, 1, SAVE_COLS.length).getValues()[0].join('|') !== SAVE_COLS.join('|')) throw new Error(sh.getName() + ': the record columns were moved; nothing was saved');
  const c = { width: c0 + SAVE_COLS.length - 1 }; SAVE_COLS.forEach((n, i) => { c[n] = c0 + i; }); return c;
}
function saveOrphanIds_(sh, spec) { const rx = new RegExp('^' + spec.prefix + '-[a-z0-9]{20}$'); return sh.getDataRange().getValues().some(r => r.some(v => rx.test(String(v)))); }
function saveTab_(spec, create) { const ss = book_(); return ss.getSheetByName(spec.tab) || (create ? tab_(spec.tab, spec.head) : null); }
function saveFind_(sh, c, id) { const n = sh.getLastRow(); if (n < 2) return []; const v = sh.getRange(2, c['Record ID'], n - 1, 1).getValues(), hits = []; v.forEach((r, i) => { if (String(r[0]) === id) hits.push(i + 2); }); return hits; }
function saveKeepFx_(rg) { const v = rg.getValues(), f = rg.getFormulas(); return v.map((r, i) => r.map((x, j) => (f[i] && f[i][j]) ? f[i][j] : x)); }   // a cell holding a formula is written back as that formula
function saveRow_(sh, c, row, spec) {   // { id, revision, agent, hash, fields:[...], links:'', ok }
  const v = sh.getRange(row, 1, 1, c.width).getValues()[0], n = spec.fields.length;
  return { row, id: String(v[c['Record ID'] - 1]), revision: Number(v[c.Revision - 1]) || 0, agent: String(v[c.Agent - 1]), hash: String(v[c['Saved hash'] - 1]),
    fields: v.slice(0, n), links: String(v[c.Links - 1] || ''), cells: v };
}
const saveImage_ = r => r.fields.concat([r.links]);
function saveView_(entity, r) {
  const spec = SAVE_TYPES[entity], o = { entity, id: r.id, revision: r.revision, revId: r.id + '@' + r.revision, fields: {}, links: {} };
  spec.fields.forEach((f, i) => { o.fields[f] = r.fields[i] instanceof Date ? r.fields[i].toISOString() : r.fields[i]; });
  try { o.links = r.links ? JSON.parse(r.links) : {}; } catch (e) { o.links = {}; o.badLinks = true; }
  o.drift = !!r.hash && r.hash !== saveHash_(saveImage_(r));
  if (spec.big) { const b = saveBigGet_(o.fields); delete o.fields.p1; delete o.fields.p2; delete o.fields.p3; delete o.fields.p4; if (b.ok) o.fields.body = b.body; else o.corrupt = b.reason; }
  return o;
}
/* ---- a large body (the Desk's state) in up to SAVE_DESK_PARTS cells of one row: split on code points, never a surrogate half ---- */
function saveBigSplit_(body) {
  const cps = Array.from(String(body)), parts = []; let cur = '', len = 0;
  cps.forEach(ch => { if (len + ch.length > SAVE_PART - 1) { parts.push(cur); cur = ''; len = 0; } cur += ch; len += ch.length; });
  if (cur || !parts.length) parts.push(cur);
  if (parts.length > SAVE_DESK_PARTS) throw new Error('too big to save (' + parts.length + ' parts; at most ' + SAVE_DESK_PARTS + ')');
  return parts;
}
function saveBigGet_(f) {
  const n = Number(f.parts); if (!(n >= 1 && n <= SAVE_DESK_PARTS)) return { ok: false, reason: 'part count missing' };
  const ps = []; for (let i = 1; i <= SAVE_DESK_PARTS; i++) { const p = String(f['p' + i] == null ? '' : f['p' + i]); if (i <= n) { if (p.charAt(0) !== '~') return { ok: false, reason: 'part ' + i + ' missing' }; ps.push(p.slice(1)); } else if (p) return { ok: false, reason: 'extra part ' + i }; }
  const body = ps.join(''); if (saveDigest_(body).slice(0, 22) !== String(f.checksum)) return { ok: false, reason: 'checksum does not match' };
  return { ok: true, body };
}

/* ---- the journal ---- */
function saveLog_() { return tab_('Saves', SAVES_HEADERS); }
function saveLogFind_(log, op) { const n = log.getLastRow(); if (n < 2) return 0; const v = log.getRange(2, 1, n - 1, 1).getValues(); for (let i = 0; i < v.length; i++) if (String(v[i][0]) === op) return i + 2; return 0; }
function saveLogRead_(log, row) {   // j.signed: the row is exactly as the engine wrote it
  const v = log.getRange(row, 1, 1, Math.max(log.getLastColumn(), SAVES_HEADERS.length)).getValues()[0], s = x => String(x == null ? '' : x);
  const planS = v.slice(SAVE_PLAN_AT).map(x => s(x).replace(/^~/, '')).join(''), receiptS = s(v[7]);
  let plan = null; try { plan = JSON.parse(planS); } catch (e) { plan = null; }
  let receipt = null; try { receipt = JSON.parse(receiptS || 'null'); } catch (e) { receipt = null; }
  const j = { row, op: s(v[0]), agent: s(v[2]), actor: s(v[3]), by: s(v[4]), kind: s(v[5]), state: s(v[6]), receipt, receiptS, reqHash: s(v[8]), note: s(v[9]), plan, planS };
  j.signed = s(v[10]) === saveSig_(j.op, j.agent, j.actor, j.by, j.kind, j.state, receiptS, j.reqHash, planS);
  return j;
}
function saveCells_(planS) {   // "~" first: a slice that starts with = or ' is never read as a formula
  const cells = []; for (let i = 0; i < planS.length; i += SAVE_PART - 1) cells.push('~' + planS.slice(i, i + SAVE_PART - 1));
  if (cells.length > SAVE_PLAN_CELLS) throw new Error('this change is too big for one save');
  return cells.length ? cells : [''];
}
function saveLogState_(log, row, state, receipt, note, plan) {   // one write: state, receipt, note and the row's check together (and the plan, when it is compacted)
  const j = saveLogRead_(log, row); if (!j.signed) throw new Error('journal row ' + row + ' does not check out; nothing was changed');
  saveLogWrite_(log, j, state, receipt ? JSON.stringify(receipt) : j.receiptS, note == null ? j.note : note, plan ? JSON.stringify(plan) : j.planS);
}
// The owner closing a row that doesn't check out (or is missing its save): its own words and a fresh check; what it says is never applied.
function saveLogForce_(log, j, state, receipt, note) { saveLogWrite_(log, j, state, JSON.stringify(receipt), note, j.planS); }
function saveLogWrite_(log, j, state, receiptS, note, planS) {
  let vals = [state, receiptS, j.reqHash, note, saveSig_(j.op, j.agent, j.actor, j.by, j.kind, state, receiptS, j.reqHash, planS)];
  if (planS !== j.planS) { const cells = saveCells_(planS), w = Math.max(log.getLastColumn() - SAVE_PLAN_AT, cells.length); vals = vals.concat(cells, Array(w - cells.length).fill('')); }
  if (SAVE_OPEN[state]) saveOpenSet_(j.op, true);    // opened on the server before the row says so
  log.getRange(j.row, 7, 1, vals.length).setValues([vals]);
  if (!SAVE_OPEN[state]) saveOpenSet_(j.op, false);  // closed on the server only after the row says so
}
// Which saves are open is kept by the engine (a Script property no Sheet edit reaches), not read off the journal: a row that claims to be
// open but isn't on this list, or an open save whose row doesn't check out, closes saving until the owner looks.
const SAVE_OPEN_PROP = 'SAVE_OPEN_OPS';
function saveOpenGet_() { try { const a = JSON.parse(PropertiesService.getScriptProperties().getProperty(SAVE_OPEN_PROP) || '[]'); return Array.isArray(a) ? a.map(String) : null; } catch (e) { return null; } }
function saveOpenSet_(op, open) {
  const a = saveOpenGet_(); if (!a) throw new Error('the list of open saves can’t be read; nothing was changed');
  const i = a.indexOf(op); if (open === (i >= 0)) return;
  if (open) a.push(op); else a.splice(i, 1);
  PropertiesService.getScriptProperties().setProperty(SAVE_OPEN_PROP, JSON.stringify(a));
}
function saveIdsEverUsed_(log) { const seen = {}; const n = log.getLastRow(); if (n < 2) return seen; log.getRange(2, 8, n - 1, 1).getValues().forEach(r => { try { (JSON.parse(String(r[0] || '{}')).records || []).forEach(x => { seen[x.id] = 1; }); } catch (e) { } }); return seen; }

/* ---- the endpoint ---- */
/** { type:'save', key, action:'save'|'read'|'status'|'lease', ... } -> see source/design/save-path.md */
// 'off' (unset or "off"): today's paths. 'on': every record write goes through here. Anything else ("On", "yes", on without its secret)
// is 'bad': both paths stay closed until it is fixed, so a typo never half-opens either one.
function saveMode_() {
  const p = PropertiesService.getScriptProperties(), v = p.getProperty('SAVE_PATH');
  if (v === null || v === undefined || v === '' || v === 'off') return 'off';
  return v === 'on' && String(p.getProperty('SAVE_SECRET') || '').length >= 32 ? 'on' : 'bad';
}
function saveOn_() { return saveMode_() === 'on'; }
function saveEndpoint_(d) {
  const mode = saveMode_();
  if (mode === 'bad') return { ok: false, maint: true, reason: 'Saving is closed until its setting is fixed. Nothing was saved.' };
  if (mode !== 'on') return { ok: false, off: true, reason: 'the save path is off' };
  const P = savePrincipal_(d.key); if (!P) return { ok: false, reason: 'locked' };
  const action = String(d.action || 'save');
  try {
    if (action === 'whoami') return { ok: true, principal: P.id, agent: P.agent, actor: P.actor };
    if (action === 'read') return saveRead_(P, d);
    if (action === 'status') return saveStatus_(P, d.op);
    if (action === 'proposals') return saveProposals_(P);
    if (action === 'lease' || action === 'resolve' || action === 'decide') { const bw = saveBoundaryWhy_(); if (bw) return saveClosed_(P, bw, 'Nothing was changed.'); }
    if (action === 'lease') return saveLease_(P, d);
    if (action === 'save') return saveRun_(P, d);
    if (action === 'resolve') return saveResolve_(P, d);
    if (action === 'decide') return saveDecide_(P, d);
    return { ok: false, reason: 'unknown action' };
  } catch (err) {
    const msg = String(err && err.message || err).slice(0, 200);
    if (err && err.saveStarted === false) return { ok: false, reason: msg.replace(/; nothing was saved$/, '') + '. Nothing was saved.' };
    return { ok: false, unknown: true, reason: 'Not sure this saved yet (' + msg + '). Send the same operation again: it is finished or undone, never applied twice.' };
  }
}
// An operation is answered only to the principal that made it. The mailbox's "From" is unverified (anyone with edit access types it),
// so it is not an identity: any mailbox row of the same agent gets the same answer for the same op (and request).
const saveMine_ = (P, j) => j.agent === P.agent && (P.mailbox ? /^sheet-/.test(j.actor) && /unverified/.test(j.by) : j.actor === P.actor);
function saveStatus_(P, op) {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) return { ok: false, busy: true, reason: 'Busy for a moment. Try again.' };
  try {
    saveRecover_();
    const log = saveLog_(), row = saveLogFind_(log, String(op || '')); if (!row) return { ok: true, known: false };
    const j = saveLogRead_(log, row);
    if (!j.signed) return { ok: false, known: true, held: true, reason: 'That operation’s journal row doesn’t check out, so it waits for the owner. Keep the change.' };
    if (!saveMine_(P, j)) return { ok: true, known: false };
    if (j.kind === 'proposal') return Object.assign(saveProposalAnswer_(P, j, log), { known: true });
    const out = { ok: /^committed/.test(j.state), known: true, state: j.state, receipt: j.receipt, note: j.note, latest: saveLatest_(P, j.receipt) };
    if (SAVE_OPEN[j.state]) out.held = true;
    if (j.receipt && j.receipt.reconciledBy) out.reconciled = j.receipt.set;
    return out;
  } finally { lock.releaseLock(); }
}
// Each record's revision now, so a replayed answer is never shown over a newer revision.
function saveLatest_(P, receipt) {
  const ctx = { tabs: {} };
  return ((receipt && receipt.records) || []).filter(x => SAVE_TYPES[x.entity]).map(x => { const t = saveCtxTab_(ctx, x.entity, false), hit = t ? saveFind_(t.sh, t.c, String(x.id)) : [];
    const r = hit.length === 1 ? saveRow_(t.sh, t.c, hit[0], SAVE_TYPES[x.entity]) : null;
    if (!r || r.agent !== P.agent) return { entity: x.entity, id: x.id, revision: null };
    return r.hash === saveHash_(saveImage_(r)) ? { entity: x.entity, id: x.id, revision: r.revision } : { entity: x.entity, id: x.id, revision: r.revision + 1, drift: true }; });   // changed outside the path: its next revision
}
// A read runs under the same lock as every save, after recovery, so it only ever sees committed records. A record that a stopped save
// still has open (recovery couldn't finish or undo it) is reported as held, with no fields: never a half-applied state.
function saveRead_(P, d) {
  const spec = SAVE_TYPES[d.entity]; if (!spec) return { ok: false, reason: 'unknown record type' };
  if (!saveMayWrite_(P, d.entity)) return { ok: false, reason: 'not allowed to read ' + d.entity + ' records' };   // a worker key reads only what it may save (no seller codes or emails)
  const lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) return { ok: false, busy: true, reason: 'Busy for a moment. Try again.' };
  try { saveRecover_(); return saveReadIn_(P, d, saveHeld_(book_().getSheetByName('Saves'), P.agent)); }
  finally { lock.releaseLock(); }
}
function saveReadIn_(P, d, held) {   // the caller holds the lock
  const spec = SAVE_TYPES[d.entity], sh = saveTab_(spec, false); if (!sh) return { ok: true, records: [] };
  const c = saveCols_(sh, spec, false); if (!c) return { ok: true, records: [] };   // reading never writes
  const out = [], n = sh.getLastRow(), hold = saveOutsideHold_();
  for (let r = 2; r <= n; r++) { const rec = saveRow_(sh, c, r, spec); if (!rec.id || rec.agent !== P.agent) continue; if (d.id && rec.id !== d.id) continue;
    const h = saveHeldWhy_(held, d.entity, rec.id) || (rec.hash && hold && saveHash_(saveImage_(rec)) !== rec.hash ? SAVE_OUTSIDE_WHY : '');
    if (h && P.owner && d.inspect) { const v = saveView_(d.entity, rec); v.held = true; v.reason = h; v.contentHash = saveHash_(saveImage_(rec)); out.push(v); continue; }   // the owner looks before he closes it
    out.push(h ? { entity: d.entity, id: rec.id, held: true, reason: h } : saveView_(d.entity, rec)); }
  if (d.id && out.length > 1) return { ok: false, reason: 'that record is duplicated; fix it before saving' };
  return { ok: true, records: out };
}

/** The one write. d: { op, steps:[{ entity, id?, base?, changes:{}, links:{} } | { range, values, expect } | { append, values }], requires:[{entity,id,revision}], fence:{job,generation}, label }
    -> { ok:true, receipt, records } | { ok:false, conflict:true, current } | { ok:false, stale:true } | { ok:false, busy:true } | { ok:false, reason } */
function saveRun_(P, d, internal) {   // internal: called by the engine itself, already holding the lock (saveLease_)
  const op = String(d.op || ''); if (!/^(?=.*[A-Za-z])[A-Za-z0-9_-]{8,80}$/.test(op)) return { ok: false, reason: 'each save needs its own operation id (8 to 80 letters, digits, - or _, with at least one letter)' };
  if (!internal && /^ok-/.test(op)) return { ok: false, reason: 'operation ids starting with ok- are the engine\u2019s own (an approval); use another id. Nothing was saved.' };
  let steps = Array.isArray(d.steps) ? d.steps : []; if (!steps.length || steps.length > 12) return { ok: false, reason: 'a save has 1 to 12 parts' };
  if (!internal) steps = steps.map(s => { const o = {}; Object.keys(s || {}).forEach(k => { if (k.charAt(0) !== '_') o[k] = s[k]; }); return o; });   // the server-only switches can't come from outside
  // One part per target: a record is named by at most one part of an operation, and a tab is changed either as records or by cells,
  // never both, so every part is planned against the committed state and each record gets exactly one new revision.
  const ids = {}, recTabs = {}, cellTabs = {}; let propose = false, mbWhy = '';   // propose: the mailbox's change waits for the owner's OK (option c); mbWhy: why the mailbox may not (answered after a replay is looked up)
  for (const s of steps) {
    if (s.range || s.append) { if (!P.owner) return { ok: false, reason: 'only the owner may save by cell range' };
      const tab = s.append ? String(s.append) : saveRangeTab_(s.range); if (!tab) return { ok: false, reason: 'range not understood' };
      (cellTabs[tab] = cellTabs[tab] || { range: 0, append: 0 })[s.append ? 'append' : 'range']++; continue; }
    const spec = SAVE_TYPES[s.entity]; if (!spec) return { ok: false, reason: 'unknown record type' };
    if (P.mailbox) { const why = saveMailboxWhy_(s); if (why) mbWhy = mbWhy || why; else if (saveMailboxRule_(s.entity).propose) propose = true; }
    else if (!saveMayWrite_(P, s.entity)) return { ok: false, reason: 'not allowed to save ' + s.entity + ' records' };
    if (s.id && spec.immutable) return { ok: false, reason: spec.tab + ' records never change once saved; save a new one that links to it' };
    const bad = Object.keys(s.changes || {}).filter(k => (spec.big ? ['listing', 'body'] : spec.fields).indexOf(k) < 0 || (spec.serverOnly || []).indexOf(k) >= 0);
    if (bad.length && !s._server) return { ok: false, reason: 'unknown or server-only field: ' + bad.join(', ') };
    const badL = Object.keys(s.links || {}).filter(k => !(spec.links || {})[k]); if (badL.length) return { ok: false, reason: 'unknown link: ' + badL.join(', ') };
    if (s.id) { if (ids[s.id]) return { ok: false, reason: 'one save names ' + s.id + ' twice; put all of its changes in one part. Nothing was saved.' }; ids[s.id] = 1; }
    recTabs[spec.tab] = 1;
  }
  for (const tab of Object.keys(cellTabs)) {
    if (recTabs[tab]) return { ok: false, reason: 'one save can\u2019t change ' + tab + ' both as records and by cell range. Nothing was saved.' };
  }
  const reqHash = saveDigest_(internal && d.reqKey ? d.reqKey : JSON.stringify({ steps, requires: d.requires || [], fence: d.fence || null })).slice(0, 22);
  const lock = LockService.getScriptLock(); if (!internal && !lock.tryLock(20000)) return { ok: false, busy: true, reason: 'Busy for a moment. Nothing was saved; send it again.' };
  let started = false;   // false until the journal row is being written: an error before that means nothing was saved
  try {
    if (!internal) saveRecover_();
    const log = saveLog_(), prior = saveLogFind_(log, op);
    if (prior) {   // the same operation again: never applied twice
      const j = saveLogRead_(log, prior);
      if (!j.signed) return { ok: false, held: true, reason: 'That operation\u2019s journal row doesn\u2019t check out, so it waits for the owner. Keep the change; nothing was saved again.' };
      if (!saveMine_(P, j)) return { ok: false, reason: 'no such operation' };
      if (j.reqHash !== reqHash) return { ok: false, reason: 'that operation id was already used for a different change; nothing was saved' };
      if (j.kind === 'proposal') return saveProposalAnswer_(P, j, log);
      const ok = /^committed/.test(j.state);   // the answer is what was committed then (from the journal), never today's view
      const out = { ok, repeat: true, state: j.state, receipt: j.receipt, records: ok ? saveJournalViews_(j) : [], latest: saveLatest_(P, j.receipt) };   // latest: never show records over a newer revision
      if (SAVE_OPEN[j.state]) out.held = true;   // still waiting for recovery or the owner: keep the change
      if (j.receipt && j.receipt.reconciledBy) out.reconciled = j.receipt.set;
      return out;
    }
    // A new mailbox operation is checked against the list as it is now; one already journaled (a proposal waiting, or committed) keeps
    // answering from its journal row above, whatever the setting has become since.
    { const bw = saveBoundaryWhy_(); if (bw) return saveClosed_(P, bw, 'Nothing was saved.'); }   // after the replay lookup: an operation that committed still answers so
    if (mbWhy) return { ok: false, reason: mbWhy + '. Nothing was saved.' };
    if (propose && d.fence) return { ok: false, reason: 'a change that waits for the owner\u2019s OK can\u2019t be part of a job\u2019s run. Nothing was saved.' };
    const held = saveHeld_(log, P.agent);
    if (held.all) return { ok: false, held: true, reason: held.all + '. Nothing was saved.' };
    for (const s of steps) { const h = s.range || s.append ? saveHeldWhy_(held, null, null, s.append ? String(s.append) : saveRangeTab_(s.range)) : s.id ? saveHeldWhy_(held, s.entity, String(s.id)) : saveHeldWhy_(held, s.entity, null);
      if (h) return { ok: false, held: true, reason: h + '. Nothing was saved.' }; }
    for (const s of (d.requires || [])) { const h = SAVE_TYPES[s.entity] && saveHeldWhy_(held, s.entity, String(s.id)); if (h) return { ok: false, held: true, reason: h + '. Nothing was saved.' }; }
    let scope = null;
    if (d.fence) { const f = saveFence_(P, d.fence, held); if (f.ok === false) return f; scope = f.scope;
      if (steps.some(s => s.range || s.append)) return { ok: false, reason: 'a job\u2019s run saves records only. Nothing was saved.' }; }
    const plan = [], current = [], ctx = { tabs: {}, used: null, appends: {}, held };
    for (const s of (d.requires || [])) {   // exact committed revisions this change depends on (read, not written)
      const spec = SAVE_TYPES[s.entity]; if (!spec) return { ok: false, reason: 'unknown record type' };
      if (!saveMayWrite_(P, s.entity)) return { ok: false, reason: 'not allowed to read ' + s.entity + ' records' };
      const t = saveCtxTab_(ctx, s.entity, false), hit = t ? saveFind_(t.sh, t.c, String(s.id)) : [];
      const rec = hit.length === 1 ? saveRow_(t.sh, t.c, hit[0], spec) : null;
      if (!rec || rec.agent !== P.agent) return { ok: false, reason: 'a record this depends on is missing or duplicated; nothing was saved' };
      const adopted = saveAdopt_(P, log, s.entity, t, rec); if (adopted.outside) return { ok: false, held: true, reason: SAVE_OUTSIDE_WHY + '. Nothing was saved.' };
      if (adopted.revision !== Number(s.revision)) return { ok: false, conflict: true, current: [saveView_(s.entity, adopted)], reason: 'Something this depends on changed since you looked. Nothing was saved.' };
    }
    for (const s of steps) {
      if (s.range || s.append) { const p = savePlanRange_(s, ctx); if (p.conflict) current.push(p.current); else if (p.error) return { ok: false, reason: p.error }; else plan.push(p); continue; }
      const spec = SAVE_TYPES[s.entity], t = saveCtxTab_(ctx, s.entity, true);
      let rec = null, created = !s.id, id = String(s.id || '');
      if (!created) {
        const hit = saveFind_(t.sh, t.c, id);
        if (hit.length > 1) return { ok: false, reason: 'that record is duplicated; nothing was saved' };
        if (!hit.length) return { ok: false, reason: 'no such record' };
        rec = saveRow_(t.sh, t.c, hit[0], spec); if (rec.agent !== P.agent) return { ok: false, reason: 'no such record' };   // another agent's record is invisible
        rec = saveAdopt_(P, log, s.entity, t, rec); if (rec.outside) return { ok: false, held: true, reason: SAVE_OUTSIDE_WHY + '. Nothing was saved.' };
        if (!s._server && Number(s.base) !== rec.revision) { current.push(saveView_(s.entity, rec)); continue; }
      } else {
        if (!ctx.used) ctx.used = saveIdsEverUsed_(log);
        id = saveNewId_(spec, x => ctx.used[x] || saveFind_(t.sh, t.c, x).length > 0); ctx.used[id] = 1;
      }
      const before = rec ? saveImage_(rec) : spec.fields.map(() => '').concat(['']), after = before.slice(), ch = s.changes || {};
      if (spec.big) {
        if ('listing' in ch) after[0] = saveText_(ch.listing, 200);
        if ('body' in ch) { const parts = saveBigSplit_(ch.body); after[1] = parts.length; after[2] = saveDigest_(String(ch.body)).slice(0, 22); for (let i = 0; i < SAVE_DESK_PARTS; i++) after[3 + i] = i < parts.length ? '~' + parts[i] : ''; }
      } else Object.keys(ch).forEach(k => { after[spec.fields.indexOf(k)] = saveText_(ch[k], 49000); });
      if (s._lease) after[2] = (Number(before[2]) || 0) + 1;   // the generation only ever goes up, decided here under the lock
      if (s.links) {
        let L = {}; try { L = rec && rec.links ? JSON.parse(rec.links) : {}; } catch (e) { return { ok: false, reason: 'that record\u2019s links are unreadable; nothing was saved' }; }
        for (const k of Object.keys(s.links)) { const v = String(s.links[k] || ''); if (!v) { delete L[k]; continue; }
          const chk = saveLinkOk_(P, ctx, spec.links[k], v); if (chk) return { ok: false, reason: chk }; L[k] = v; }
        after[after.length - 1] = Object.keys(L).length ? JSON.stringify(L) : '';
      }
      if (s.entity === 'job' && !s._server && !scope && !P.owner) return { ok: false, reason: 'a job record changes only inside its run (with its fence) or by the owner. Nothing was saved.' };
      if (scope && s.entity === 'job' && (s.links || Object.keys(ch).some(k => k !== 'state' && k !== 'output'))) return { ok: false, reason: 'a run changes only its job\u2019s state and output; nothing was saved' };
      if (scope) {   // a fenced save writes only its own job, the job's listing, and records that stay linked to that listing
        let fl = {}; try { fl = JSON.parse(String(after[after.length - 1] || '{}')); } catch (e) { fl = {}; }
        const inScope = s.entity === 'job' ? id === scope.job : !!scope.listing && (s.entity === 'listing' ? id === scope.listing : fl.listing === scope.listing);
        if (!inScope) return { ok: false, reason: 'that is outside this job\u2019s listing; nothing was saved' };
      }
      const base = rec ? rec.revision : 0;
      (ctx.planned = ctx.planned || {})[id] = base + 1;
      // A one-part save of a large body (the Desk's state) lands in one write, so it keeps only a check of what it replaced: recovery
      // finishes it or leaves it untouched, and only rolling it back (refused for it) would need the old body.
      const slim = spec.big && rec && steps.length === 1;
      plan.push({ t: 'rec', e: s.entity, id, created, row: rec ? rec.row : 0, base, rev: base + 1, beforeHash: rec ? saveHash_(before) : '', before: slim ? undefined : before.map(saveImg_), after: after.map(saveImg_), lease: !!s._lease });
    }
    if (current.length) return { ok: false, conflict: true, current, reason: 'Changed since you opened it. Here is the newer version; nothing was overwritten.' };
    const box = p => ({ tab: p.tab, r1: p.t === 'append' ? p.at : p.r1, c1: p.t === 'append' ? 1 : p.c1, h: p.after.length, w: Math.max.apply(null, p.after.map(r => r.length)), name: p.a1 || p.tab + ' (new rows)' });
    const cells = plan.filter(p => p.t !== 'rec').map(box);   // no two parts of one save change the same cells (a range never reaches into rows the same save adds)
    for (let a = 0; a < cells.length; a++) for (let b = a + 1; b < cells.length; b++) { const x = cells[a], y = cells[b];
      if (x.tab === y.tab && x.r1 <= y.r1 + y.h - 1 && y.r1 <= x.r1 + x.h - 1 && x.c1 <= y.c1 + y.w - 1 && y.c1 <= x.c1 + x.w - 1)
        return { ok: false, reason: 'two parts of one save change the same cells (' + x.name + ', ' + y.name + '). Nothing was saved.' }; }
    const receipt = { op, kind: steps.length > 1 ? 'transition' : 'save', state: 'committed', records: plan.filter(p => p.t === 'rec').map(p => ({ entity: p.e, id: p.id, revision: p.rev, revId: p.id + '@' + p.rev })),
      ranges: plan.filter(p => p.t !== 'rec').map(p => p.t === 'append' ? p.tab + '!' + p.at + ':' + (p.at + p.after.length - 1) : p.a1), actor: P.actor, agent: P.agent, verifiedBy: P.by, at: new Date().toISOString(), label: saveText_(d.label || '', 80) };
    if (propose) return saveProposalKeep_(P, log, op, reqHash, steps, d, receipt);   // option (c): kept for the owner, nothing applied
    const lp = plan.find(p => p.lease);   // a lease's grant is part of its receipt, so a replay answers with the generation granted then
    if (lp) { const a = lp.after.map(saveUnimg_); receipt.lease = { job: lp.id, generation: Number(a[2]), holder: String(a[3]), until: a[4] instanceof Date ? a[4].toISOString() : String(a[4]), revision: lp.rev }; }
    started = true;
    const jrow = saveJournal_(log, op, P, receipt.kind, 'intent', receipt, reqHash, plan);   // 1. intent, with everything needed to finish or undo it
    plan.forEach(p => saveApply_(P, p));                                                    // 2. each record / range
    saveLogState_(log, jrow, 'committed', receipt, '', saveCompact_(plan));                 // 3. committed, and the images it no longer needs dropped
    return { ok: true, receipt, records: saveViews_(P, receipt) };   // read back under the same lock: exactly what was just committed
  } catch (e) { if (e && typeof e === 'object' && e.saveStarted === undefined) e.saveStarted = started; throw e; }
  finally { if (!internal) lock.releaseLock(); }
}
function saveCtxTab_(ctx, entity, create) {
  if (ctx.tabs[entity] !== undefined && (ctx.tabs[entity] || !create)) return ctx.tabs[entity];
  const spec = SAVE_TYPES[entity], sh = saveTab_(spec, create); if (!sh) return (ctx.tabs[entity] = null);
  const c = saveCols_(sh, spec, create); return (ctx.tabs[entity] = c ? { sh, c } : null);
}
function saveLinkOk_(P, ctx, entity, v) {   // a link names an existing record (and, with @n, a committed revision) of the caller's own agent
  const m = /^([A-Z]-[a-z0-9]{8,40})(?:@(\d+))?$/.exec(v); if (!m || m[1].charAt(0) !== SAVE_TYPES[entity].prefix) return 'a link must be a ' + entity + ' record ID';
  if (ctx.held) { const h = saveHeldWhy_(ctx.held, entity, m[1]); if (h) return h + '; nothing was saved'; }
  const planned = ctx.planned && ctx.planned[m[1]];   // a revision made earlier in this same transition
  if (planned) return m[2] && Number(m[2]) > planned ? 'linked revision ' + v + ' does not exist yet' : '';
  const t = saveCtxTab_(ctx, entity, false), hit = t ? saveFind_(t.sh, t.c, m[1]) : [];
  if (hit.length !== 1) return 'linked ' + entity + ' record not found (or duplicated); nothing was saved';
  const r = saveRow_(t.sh, t.c, hit[0], SAVE_TYPES[entity]); if (r.agent !== P.agent) return 'linked ' + entity + ' record not found (or duplicated); nothing was saved';
  if (m[2] && Number(m[2]) > r.revision) return 'linked revision ' + v + ' does not exist yet';
  return '';
}
function saveViews_(P, receipt) {
  if (!receipt || !receipt.records) return [];
  return receipt.records.map(x => { const r = saveReadIn_(P, { entity: x.entity, id: x.id }, { ids: {}, tabs: {} }); return r.ok && r.records[0] ? r.records[0] : null; }).filter(Boolean);
}
// Once committed, a save keeps what a replay answers with (each record's ID, revision and, for small records, its fields as committed)
// and a digest of the full plan; the before and after images (up to a few hundred KB for the Desk) are no longer needed by anything.
function saveCompact_(plan) {
  const keep = plan.map(p => p.t === 'rec' ? { t: 'rec', e: p.e, id: p.id, rev: p.rev, created: p.created, lease: p.lease || undefined, after: SAVE_TYPES[p.e].big ? undefined : p.after }
    : { t: p.t, tab: p.tab, a1: p.a1, at: p.at, rows: (p.after || []).length });
  if (JSON.stringify(keep).length > SAVE_PART - 200) keep.forEach(p => { delete p.after; });   // one cell at most
  keep.push({ t: 'digest', of: saveDigest_(JSON.stringify(plan)).slice(0, 22) });
  return keep;
}
function saveJournalViews_(j) {   // the records exactly as an operation committed them (its journal after-images)
  return (j.plan || []).filter(p => p.t === 'rec').map(p => { const spec = SAVE_TYPES[p.e], n = spec.fields.length;
    if (!p.after) return { entity: p.e, id: p.id, revision: p.rev, revId: p.id + '@' + p.rev, asCommitted: true, omitted: true };   // a large body: the caller sent it (the request hash matched)
    const a = p.after.map(saveUnimg_);
    const f = a.slice(0, n).map(x => typeof x === 'string' && x.charAt(0) === "'" ? x.slice(1) : x);   // the Sheet drops the apostrophe that keeps text as text
    const v = saveView_(p.e, { id: p.id, revision: p.rev, hash: '', fields: f, links: String(a[n] || '') }); v.asCommitted = true; return v; });
}
function saveRangeTab_(range) { const m = /^(?:'((?:[^']|'')+)'|([^!]+))!/.exec(String(range || '')); return m ? (m[1] || m[2]).replace(/''/g, "'") : ''; }
/* ---- held: what a stopped save still has open. Nobody reads or saves those records until the save is finished, undone or resolved ---- */
const SAVE_OPEN = { intent: 1, undoing: 1, 'needs a look': 1 };
function saveHeld_(log, agent) {
  const held = { all: '', ids: {}, tabs: {}, cellTabs: {} };   // cellTabs: tabs holding a held record (no cell write may reach it)
  const open = saveOpenGet_(); if (!open) { held.all = 'Saving is closed: the list of open saves can’t be read; it waits for the owner'; return held; }
  const n = log ? log.getLastRow() : 0, v = n >= 2 ? log.getRange(2, 1, n - 1, 7).getValues() : [], rowOf = {};
  v.forEach((r, i) => { const op = String(r[0]); if (!op) return;
    if (rowOf[op]) held.all = held.all || 'Saving is closed: two journal rows name the same save (' + op + '); it waits for the owner';
    rowOf[op] = i + 2;
    if (SAVE_OPEN[String(r[6])] && open.indexOf(op) < 0) held.all = held.all || 'Saving is closed: a journal row (' + op + ') shows an open save the engine never opened; it waits for the owner'; });
  open.forEach(op => {
    const row = rowOf[op];
    if (!row) { held.all = held.all || 'Saving is closed: an open save (' + op + ') has no journal row; it waits for the owner'; return; }
    const j = saveLogRead_(log, row);
    if (!j.signed) { held.all = held.all || 'Saving is closed: the journal row of an open save (' + op + ') doesn’t check out; it waits for the owner'; return; }
    if (!SAVE_OPEN[j.state]) return;   // closed in the journal; recovery takes it off the list
    if (/^migrate/.test(j.kind)) { held.all = held.all || 'Saving is closed until the one-time ID migration finishes and checks out (' + op.split('.')[0] + ')'; return; }
    if (j.agent !== agent) return;
    if (j.kind === 'outside') { ((j.receipt && j.receipt.records) || []).forEach(x => { held.ids[x.id] = SAVE_OUTSIDE_WHY + ' (' + op + ')'; }); return; }   // only that record: the rest of its tab reads and saves as usual
    const why = 'Waiting for a look: a save that stopped part way (' + op + ') still has this open', before = Object.keys(held.ids).length + Object.keys(held.tabs).length;
    (j.plan || []).forEach(p => { if (p.id) held.ids[p.id] = why; if (p.tab) held.tabs[p.tab] = why; if (p.e && SAVE_TYPES[p.e]) held.cellTabs[SAVE_TYPES[p.e].tab] = why;
      if (p.t === 'reconcile' && p.set) (p.set.records || []).forEach(x => { held.ids[x.id] = why; if (SAVE_TYPES[x.entity]) held.cellTabs[SAVE_TYPES[x.entity].tab] = why; }); });
    ((j.receipt && j.receipt.records) || []).forEach(x => { held.ids[x.id] = why; if (SAVE_TYPES[x.entity]) held.cellTabs[SAVE_TYPES[x.entity].tab] = why; });
    ((j.receipt && j.receipt.ranges) || []).forEach(x => { const t = String(x).split('!')[0].replace(/^'|'$/g, '').replace(/''/g, "'"); if (t) held.tabs[t] = why; });
    if (!j.plan && Object.keys(held.ids).length + Object.keys(held.tabs).length === before) held.all = held.all || 'Saving is closed: a save that stopped part way (' + op + ') can’t be read, so what it touched is unknown; it waits for the owner';
  });
  return held;
}
function saveHeldWhy_(held, entity, id, tab) {
  if (!held) return ''; if (held.all) return held.all;
  if (tab && held.cellTabs && held.cellTabs[tab]) return held.cellTabs[tab];   // a cell write to a tab with a held record
  if (id && held.ids[id]) return held.ids[id];
  const t = tab || (entity && SAVE_TYPES[entity] ? SAVE_TYPES[entity].tab : ''); return t && held.tabs[t] ? held.tabs[t] : '';
}
/** The owner closes a save that stopped part way and waits for a look. Owner only. Nothing is released by a flag: the outcome is carried
    out and checked, and the save stays held unless the check passes.
    d: { op, outcome: 'rollback' | 'forward' | 'reconcile' | 'setaside', records:[{entity,id,revision}], cells:[{range,values}], all }
    - rollback: every part it landed is put back, then every part is checked to be exactly as it was before. Refused if a part changed since.
    - forward: every part not yet landed is applied, then every part is checked to be exactly what the save wrote. Refused likewise.
    - reconcile: the owner names the revision of every record (and the cells of every range) the save touched, as he has checked them;
      the server checks each is exactly that now, with a matching saved hash, journals the set and only then closes the save. all:true
      (for a row that is missing or doesn't check out, so what it touched is unknown) checks every record of the agent instead.
    - setaside: a row that claims to be open but the engine never opened (or that doesn't check out and isn't open): marked, never applied. */
function saveResolve_(P, d) {
  if (!P.owner) return { ok: false, reason: 'only the owner can close a save that needs a look' };
  const how = String(d.outcome || '');
  if (['rollback', 'forward', 'reconcile', 'setaside'].indexOf(how) < 0) return { ok: false, reason: 'Say how to close it: rollback, forward or reconcile. Nothing was changed.' };
  const lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) return { ok: false, busy: true, reason: 'Busy for a moment. Try again.' };
  try {
    saveRecover_();
    const op = String(d.op || ''), log = book_().getSheetByName('Saves'), row = log && op ? saveLogFind_(log, op) : 0, open = saveOpenGet_() || [], isOpen = open.indexOf(op) >= 0;
    const j = row ? saveLogRead_(log, row) : null, when = new Date().toISOString();
    if (how === 'setaside') {
      if (!j) return { ok: false, reason: 'no such operation' };
      if (isOpen) return { ok: false, reason: 'That save is open: roll it back, finish it or reconcile it. Nothing was changed.' };
      if (j.signed && !SAVE_OPEN[j.state]) return { ok: false, reason: 'That journal row checks out (' + j.state + '); there is nothing to set aside.' };
      saveLogForce_(log, j, 'set aside · never applied', { op, state: 'set aside' }, 'set aside by ' + P.actor + ' on ' + when + (j.signed ? '' : '; the row did not check out'));
      return { ok: true, op, state: 'set aside · never applied' };
    }
    if (!isOpen) return { ok: false, reason: j ? 'That save is not open (' + j.state + '). Nothing was changed.' : 'no such operation' };
    if (j && j.signed && j.agent !== P.agent) return { ok: false, reason: 'no such operation' };
    if (j && j.signed && /^migrate/.test(j.kind)) return { ok: false, reason: 'the migration is closed by running it again, once its problems are fixed' };
    if (!j || !j.signed || !j.plan) {
      if (how !== 'reconcile' || d.all !== true) return { ok: false, untrusted: true, reason: 'This save’s journal row is missing or doesn’t check out, so what it touched isn’t known. Only a reconciliation of every record (all: true) can close it. Nothing was changed.' };
      return saveReconcile_(P, log, op, j, null);
    }
    if (j.state !== 'needs a look') return { ok: false, premature: true, reason: 'Recovery hasn’t finished with that save yet (' + j.state + '). Try again in a moment. Nothing was changed.' };
    if (how === 'reconcile') return saveReconcile_(P, log, op, j, d);
    if (j.kind !== 'save' && j.kind !== 'transition') return { ok: false, reason: 'A ' + j.kind + ' is closed by reconciling it. Nothing was changed.' };
    const P2 = { agent: j.agent, actor: j.actor }, st = j.plan.map(p => saveStepState_(P2, p)), name = p => p.id || p.a1 || p.tab;
    if (how === 'rollback') {
      const why = j.plan.map((p, k) => st[k] === 'diverged' ? name(p) + ' changed since' : (st[k] === 'done' || st[k] === 'nohash') && p.t === 'rec' && !p.created && !p.before ? name(p) + ' kept only a check of what it replaced' : '').filter(Boolean);
      if (why.length) return { ok: false, reason: 'Can’t roll this back: ' + why.join('; ') + '. Finish it or reconcile it. Nothing was changed.' };
      saveLogState_(log, j.row, 'undoing', null, 'rollback by ' + P.actor + ' on ' + when);
      const done = saveBack_(P2, log, saveLogRead_(log, j.row), 'rolled back by the owner', 'rolled back by ' + P.actor + ' on ' + when + ' and checked');
      const after = saveLogRead_(log, j.row); return done ? { ok: true, op, state: after.state } : { ok: false, op, state: after.state, reason: after.note };
    }
    const why = j.plan.map((p, k) => st[k] === 'todo' || st[k] === 'done' || st[k] === 'nohash' ? '' : name(p) + (/^undone/.test(st[k]) ? ' was already undone' : ' changed since')).filter(Boolean);
    if (why.length) return { ok: false, reason: 'Can’t finish this: ' + why.join('; ') + '. Roll it back or reconcile it. Nothing was changed.' };
    const done = saveForward_(P2, log, j, st, 'committed · finished by the owner', 'finished by ' + P.actor + ' on ' + when + ' and checked');
    const after = saveLogRead_(log, j.row); return done ? { ok: true, op, state: after.state } : { ok: false, op, state: after.state, reason: after.note };
  } finally { lock.releaseLock(); }
}
const saveCellName_ = p => p.t === 'append' ? p.tab + '!' + p.at + ':' + (p.at + (p.rows || p.after.length) - 1) : p.a1;
function saveCellNow_(p) {
  const sh = book_().getSheetByName(p.tab); if (!sh) return null;
  const h = p.after.length, w = Math.max.apply(null, p.after.map(r => r.length)), r1 = p.t === 'append' ? p.at : p.r1, c1 = p.t === 'append' ? 1 : p.c1;
  return r1 + h - 1 > sh.getMaxRows() ? Array.from({ length: h }, () => Array(w).fill('')) : sh.getRange(r1, c1, h, w).getDisplayValues();
}
const saveBlock_ = (rows, h, w) => JSON.stringify(Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, k) => String(((rows || [])[i] || [])[k] == null ? '' : rows[i][k]))));
function saveReconcileCheck_(agent, set, adopt) {   // '' when every record holds exactly the content named (by its hash) at the revision named, and every range what was named
  const ctx = { tabs: {} }, bad = [];
  (set.records || []).forEach(x => { const spec = SAVE_TYPES[x.entity], t = spec && saveCtxTab_(ctx, x.entity, false), hit = t ? saveFind_(t.sh, t.c, String(x.id)) : [];
    if (hit.length !== 1) { bad.push(x.id + ' is missing or duplicated'); return; }
    const r = saveRow_(t.sh, t.c, hit[0], spec), h = saveHash_(saveImage_(r));
    if (r.agent !== agent) bad.push(x.id + ' is missing or duplicated');
    else if (h !== String(x.hash)) bad.push(x.id + ' doesn\u2019t hold the content named');
    else if (r.revision === Number(x.revision)) { if (adopt && r.hash !== h) saveAdopt_({ agent }, adopt, x.entity, t, r, { accept: true }); }   // changed by hand: kept as its own revision
    else if (!(adopt && r.revision === Number(x.revision) + 1 && r.hash === h)) bad.push(x.id + ' is at revision ' + r.revision + ' now, not ' + x.revision); });
  (set.cells || []).forEach(x => { const p = x.part, now = saveCellNow_(p), w = Math.max.apply(null, p.after.map(r => r.length));
    if (!now || saveBlock_(now, p.after.length, w) !== saveBlock_(x.values, p.after.length, w)) bad.push(x.range + ' doesn\u2019t hold what was named'); });
  return bad.join('; ');
}
function saveReconcile_(P, log, op, j, d) {
  const set = { records: [], cells: [] }, why = [];
  if (!d) {   // what the save touched is unknown: every record of this agent, each with a matching saved hash
    Object.keys(SAVE_TYPES).forEach(e => { const spec = SAVE_TYPES[e], sh = saveTab_(spec, false), c = sh && saveCols_(sh, spec, false); if (!c) return; const seen = {};
      for (let r = 2; r <= sh.getLastRow(); r++) { const x = saveRow_(sh, c, r, spec); if (!x.id || x.agent !== P.agent) continue;
        if (seen[x.id]) why.push(x.id + ' is on two rows'); seen[x.id] = 1;
        if (!x.hash) why.push(x.id + ' is half written (no saved hash)');
        set.records.push({ entity: e, id: x.id, revision: x.revision, hash: saveHash_(saveImage_(x)) }); } });
  } else {
    const named = {}, namedCells = {}, want = {}, wantCells = {};
    (Array.isArray(d.records) ? d.records : []).forEach(x => { if (x && x.id) named[String(x.id)] = x; });
    (Array.isArray(d.cells) ? d.cells : []).forEach(x => { if (x && x.range) namedCells[String(x.range)] = x; });
    const gone = p => { const t = saveCtxTab_({ tabs: {} }, p.e, false); return p.created && (!t || !saveFind_(t.sh, t.c, p.id).length); };   // a record the save would have made, never made
    j.plan.forEach(p => { if (p.t === 'adopt' || p.t === 'outside') want[p.id] = { e: p.e }; else if (p.t === 'rec') { if (!gone(p)) want[p.id] = p; } else if (p.t === 'range' || p.t === 'append') wantCells[saveCellName_(p)] = p; });
    const inPlan = {}; j.plan.forEach(p => { if (p.id) inPlan[p.id] = 1; });
    ((j.receipt && j.receipt.records) || []).forEach(x => { if (x && x.id && SAVE_TYPES[x.entity] && !inPlan[x.id]) want[x.id] = { e: x.entity }; });   // and every record its receipt names
    Object.keys(want).forEach(id => { if (!named[id]) why.push(id + ' isn’t named'); else set.records.push({ entity: want[id].e, id, revision: Number(named[id].revision), hash: String(named[id].hash || '') }); });
    Object.keys(wantCells).forEach(a => { if (!namedCells[a]) why.push(a + ' isn’t named'); else set.cells.push({ range: a, values: namedCells[a].values, part: wantCells[a] }); });
    Object.keys(named).concat(Object.keys(namedCells)).forEach(k => { if (!want[k] && !wantCells[k]) why.push(k + ' isn’t part of that save'); });
  }
  if (!why.length) { const bad = saveReconcileCheck_(P.agent, set); if (bad) why.push(bad); }
  if (why.length) return { ok: false, stale: why.some(w => /at revision/.test(w)), reason: 'Not reconciled: ' + why.slice(0, 8).join('; ') + '. Look again; nothing was changed.' };
  const rop = 'reconcile-' + Utilities.getUuid().replace(/-/g, '').slice(0, 16), at = new Date().toISOString();
  const receipt = { op: rop, kind: 'reconcile', state: 'committed', target: op, actor: P.actor, agent: P.agent, verifiedBy: P.by, at };
  if (d) { receipt.records = set.records.map(x => ({ entity: x.entity, id: x.id, revision: x.revision, revId: x.id + '@' + x.revision })); receipt.ranges = set.cells.map(x => x.range); }
  else receipt.count = set.records.length;
  const rrow = saveJournal_(log, rop, P, 'reconcile', 'intent', receipt, '', [{ t: 'reconcile', target: op, all: !d, set }]);   // 1. the set, journaled
  const done = saveReconcileFinish_(log, saveLogRead_(log, rrow));                                                               // 2. checked again, then the save closed
  const r = saveLogRead_(log, rrow);
  return done ? { ok: true, op, state: 'reconciled by the owner', reconcile: rop, records: receipt.records || [], count: set.records.length } : { ok: false, op, reconcile: rop, state: r.state, reason: r.note };
}
// Also run by recovery when a reconciliation stopped part way: the set is checked again; the target is closed only if it still holds.
function saveReconcileFinish_(log, rj) {
  const part = rj.plan && rj.plan[0];
  if (!part || part.t !== 'reconcile') { saveLogState_(log, rj.row, 'failed · not understood', null, 'nothing was changed'); return false; }
  const trow = saveLogFind_(log, part.target), tj = trow ? saveLogRead_(log, trow) : null;
  const already = tj && tj.signed && tj.receipt && tj.receipt.reconciledBy === rj.op;
  if (!already) {
    const bad = saveReconcileCheck_(rj.agent, part.set, log);   // checked again, and a record changed by hand is kept as its own revision
    if (bad) { saveLogState_(log, rj.row, 'failed · changed before it finished', Object.assign({}, rj.receipt || {}, { state: 'failed' }), bad.slice(0, 1000)); return false; }   // the target stays held
    if (tj) saveLogForce_(log, tj, 'reconciled by the owner', Object.assign({}, tj.signed && tj.receipt ? tj.receipt : { op: part.target }, { state: 'reconciled', reconciledBy: rj.op,
      set: part.all ? { all: true, count: (part.set.records || []).length } : { records: part.set.records, ranges: (part.set.cells || []).map(x => x.range) } }), (tj.note ? tj.note + ' | ' : '') + 'reconciled by ' + rj.actor + ' (' + rj.op + ')');
  }
  saveOpenSet_(part.target, false);
  saveLogState_(log, rj.row, 'committed', null, '');
  return true;
}
function saveJournal_(log, op, P, kind, state, receipt, reqHash, plan) {
  const planS = JSON.stringify(plan), recS = JSON.stringify(receipt), cells = saveCells_(planS), f = x => String(x == null ? '' : x);
  const row = [op, new Date(), f(P.agent), f(P.actor), f(P.by), kind, state, recS, f(reqHash), '', saveSig_(op, f(P.agent), f(P.actor), f(P.by), kind, state, recS, f(reqHash), planS)].concat(cells);
  if (SAVE_OPEN[state]) saveOpenSet_(op, true);   // on the engine's list first: a row that lands without it is never trusted
  const at = log.getLastRow() + 1;
  try { log.getRange(at, 1, 1, row.length).setValues([row]); }
  catch (e) { if (SAVE_OPEN[state]) try { if (!saveLogFind_(log, op)) saveOpenSet_(op, false); } catch (e2) { } throw e; }   // the row never landed: nothing of it was applied, so it isn't open
  return at;
}
// A record changed outside the save path (its hash no longer matches): recorded as its own revision first, so no stale save overwrites it.
// With SAVE_OUTSIDE = 'hold' (see the writer boundary below) it is held for the owner instead, unless the caller accepts it (the owner's
// reconcile, or the engine's own older jobs: how.actor names them).
function saveAdopt_(P, log, entity, t, rec, how) {
  const now = saveHash_(saveImage_(rec)); if (rec.hash === now) return rec;
  if (rec.hash && !how && saveOutsideHold_()) return saveHoldOutside_(log, entity, rec);
  const actor = (how && how.actor) || 'outside the save path';   // how.accept alone: the owner's reconcile (labelled as before)
  const op = 'adopt-' + Utilities.getUuid().replace(/-/g, '').slice(0, 16), rev = rec.revision + 1;
  const receipt = { op, kind: 'adopt', state: 'committed', records: [{ entity, id: rec.id, revision: rev, revId: rec.id + '@' + rev }], actor, agent: rec.agent, verifiedBy: 'hash', at: new Date().toISOString() };
  const jrow = saveJournal_(log, op, { agent: rec.agent, actor, by: 'hash' }, 'adopt', 'intent', receipt, '', [{ t: 'adopt', e: entity, id: rec.id, base: rec.revision, rev, hash: now }]);
  t.sh.getRange(rec.row, t.c.Revision, 1, 3).setValues([[rev, rec.agent, now]]);
  saveLogState_(log, jrow, 'committed', receipt, how && how.actor ? 'written by ' + actor : rec.hash ? 'changed outside the save path' : 'first save-path hash');
  return Object.assign({}, rec, { revision: rev, hash: now });
}
/* ---- The writer boundary (save-path.md, "The writer boundary: a separate owner"). Practice; both settings are unset today. ----
   SAVE_BOUNDARY = 'owner': the save path writes only while the Sheet is set up so that no other Google account can change a record tab
   or the journal: the account this engine runs as owns the Sheet, and each of those tabs carries a sheet protection (not a warning, no
   unprotected ranges, no domain editing) whose editors are that account alone. Google enforces it for every other account, including
   the owner's own and every connector, artifact and job signed in as it. Checked before every save, decision, drain and sweep;
   anything else: refused, nothing written. What it can't check: that the engine's account is used for nothing else.
   SAVE_OUTSIDE = 'hold': a record whose saved hash doesn't match (changed by any hand but the engine's) is held for the owner, never
   adopted on its own: the save that meets it is refused as held, the sweep journals it so readers outside the engine hold it too, and
   the owner closes it with resolve (reconcile). The engine's own older jobs (ripple_) are bracketed so their writes aren't taken for one. */
const SAVE_GUARDED = () => Object.keys(SAVE_TYPES).map(e => SAVE_TYPES[e].tab).concat(['Saves']);
function saveOutsideHold_() { return PropertiesService.getScriptProperties().getProperty('SAVE_OUTSIDE') === 'hold'; }
function saveClosed_(P, why, tail) {   // the owner sees why; anyone else sees maintenance (never the why)
  return P && P.owner ? { ok: false, maint: true, reason: 'Saving is closed: ' + why + '. ' + tail } : SAVE_MAINT();
}
var saveBoundaryMemo_ = null;   // one execution's answer (a few seconds at most): the check reads every guarded tab's protection
function saveBoundaryWhy_() {   // '' when the boundary is set up (or not asked for)
  const want = String(PropertiesService.getScriptProperties().getProperty('SAVE_BOUNDARY') || '');
  if (!want) return '';
  if (saveBoundaryMemo_ && saveBoundaryMemo_.want === want && Date.now() - saveBoundaryMemo_.at < 20000) return saveBoundaryMemo_.why;
  const why = saveBoundaryCheck_(want); saveBoundaryMemo_ = { want, why, at: Date.now() }; return why;
}
function saveBoundaryCheck_(want) {
  if (want !== 'owner') return 'the writer boundary setting isn\u2019t understood';
  const ss = book_(), low = x => String(x || '').toLowerCase(); let me = '', own = '';
  try { me = low(Session.getEffectiveUser().getEmail()); } catch (e) { me = ''; }
  try { const o = ss.getOwner && ss.getOwner(); own = o ? low(o.getEmail()) : ''; } catch (e) { own = ''; }
  if (!me || own !== me) return 'the Sheet isn\u2019t owned by the engine\u2019s own account';
  for (const tab of SAVE_GUARDED()) {
    const sh = ss.getSheetByName(tab); if (!sh) return tab + ' isn\u2019t set up yet';
    let ps = []; try { ps = sh.getProtections(SpreadsheetApp.ProtectionType.SHEET) || []; } catch (e) { return tab + '\u2019s protection can\u2019t be read'; }
    const sole = p => { try { return !p.isWarningOnly() && !(p.canDomainEdit && p.canDomainEdit()) && !((p.getUnprotectedRanges && p.getUnprotectedRanges()) || []).length && p.getEditors().every(u => low(u.getEmail()) === me); } catch (e) { return false; } };
    if (!ps.some(sole)) return tab + ' can be changed by another account';
  }
  return '';
}
function saveHoldOutside_(log, entity, rec, held) {   // journaled as a save waiting for a look (once): held for engine reads, saves and connector views
  const already = !!saveHeldWhy_(held || saveHeld_(log, rec.agent), entity, rec.id);
  if (!already) {
    const op = 'outside-' + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    const receipt = { op, kind: 'outside', state: 'needs a look', records: [{ entity, id: rec.id, revision: rec.revision }], actor: 'outside the engine', agent: rec.agent, verifiedBy: 'hash', at: new Date().toISOString() };
    saveJournal_(log, op, { agent: rec.agent, actor: 'outside the engine', by: 'hash' }, 'outside', 'needs a look', receipt, '', [{ t: 'outside', e: entity, id: rec.id }]);
    if (held) held.ids[rec.id] = SAVE_OUTSIDE_WHY;
  }
  return Object.assign({}, rec, { outside: true, already });
}
const SAVE_STABLE_FX = /^=HYPERLINK\("[^"]*"(\s*,\s*"[^"]*")?\)$/i;   // a link with fixed text never recalculates
const SAVE_OUTSIDE_WHY = 'Waiting for a look: this record was changed outside the engine';
function saveRecordsIn_(each) {   // every record row with an ID and a saved hash: each(entity, t, rec)
  const ss = book_();
  Object.keys(SAVE_TYPES).forEach(e => { const spec = SAVE_TYPES[e], sh = ss.getSheetByName(spec.tab), c = sh && saveCols_(sh, spec, false); if (!c) return;
    for (let r = 2; r <= sh.getLastRow(); r++) { const rec = saveRow_(sh, c, r, spec); if (rec.id && rec.hash) each(e, { sh, c }, rec); } });
}
function saveSweepIn_() {   // the caller holds the lock: hold every record whose hash doesn't match (once each)
  const log = saveLog_(), held = {}; let n = 0;
  saveRecordsIn_((e, t, rec) => { if (saveHash_(saveImage_(rec)) === rec.hash) return; held[rec.agent] = held[rec.agent] || saveHeld_(log, rec.agent);
    if (!saveHoldOutside_(log, e, rec, held[rec.agent]).already) n++; });
  return n;
}
// The fields the engine's older job (ripple_) writes directly. Only a change confined to these, on a record that matched before it ran,
// is recorded as the engine's own; anything else stays held for the owner (a hand edit made while it ran is never taken for its own).
const SAVE_ENGINE_FIELDS = { listing: ['status'], seller: ['listed', 'status', 'photoDay', 'closedOn'] };
function saveSweep_() {   // hold mode, on a schedule (a cutover step): what was changed by hand is held now, not only when a save meets it
  if (!saveOn_() || !saveOutsideHold_()) return -1;
  const bw = saveBoundaryWhy_(); if (bw) { console.warn('saveSweep_: not run, saving is closed: ' + bw); return -1; }
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return -1;
  try { saveRecover_(); return saveSweepIn_(); } finally { lock.releaseLock(); }
}
function savePlanRange_(s, ctx) {   // the Office's old cell-range writes, through the same gate: operation id, compare-and-set, journal
  const ss = book_();
  if (s.append) {
    const sh = ss.getSheetByName(String(s.append)); if (!sh) return { error: 'no tab ' + s.append };
    if (/^Save/.test(sh.getName())) return { error: 'that tab is the journal' };
    const vals = s.values; if (!Array.isArray(vals) || !vals.length || !vals.every(Array.isArray)) return { error: 'nothing to append' };
    const at = (ctx.appends[sh.getName()] || sh.getLastRow()) + 1; ctx.appends[sh.getName()] = at + vals.length - 1;
    const w = Math.max.apply(null, vals.map(r => r.length)), c = saveColsAny_(sh); if (c && w >= c) return { error: 'that would write over the record columns' };
    return { t: 'append', tab: sh.getName(), at, after: vals.map(r => r.map(v => saveImg_(saveCell_(v)))) };
  }
  const m = /^(?:'((?:[^']|'')+)'|([^!]+))!([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(String(s.range)); if (!m) return { error: 'range not understood' };
  const tab = (m[1] || m[2]).replace(/''/g, "'"), sh = ss.getSheetByName(tab); if (!sh) return { error: 'no tab ' + tab };
  if (/^Save/.test(tab)) return { error: 'that tab is the journal' };
  const vals = s.values; if (!Array.isArray(vals) || !vals.length || !vals.every(Array.isArray)) return { error: 'nothing to write' };
  const col = x => x.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0), r1 = Number(m[4]), c1 = col(m[3]), w = Math.max.apply(null, vals.map(r => r.length));
  if (r1 < 2) return { error: 'the header row is not saved this way' };
  const ic = saveColsAny_(sh); if (ic && c1 + w - 1 >= ic) return { error: 'that would write over the record columns' };
  const letter = n => n > 26 ? letter(Math.floor((n - 1) / 26)) + letter((n - 1) % 26 + 1) : String.fromCharCode(64 + n), r2 = r1 + vals.length - 1, c2 = c1 + w - 1;
  const a1 = "'" + tab.replace(/'/g, "''") + "'!" + m[3] + r1 + (r2 > r1 || c2 > c1 ? ':' + letter(c2) + r2 : ''), now = sh.getRange(r1, c1, vals.length, w).getDisplayValues();
  const exp = Array.isArray(s.expect) ? s.expect : null; if (!exp) return { error: 'a cell-range save needs what the cells held when you edited them' };
  const pad = rows => Array.from({ length: vals.length }, (_, i) => Array.from({ length: w }, (_, j) => String(((rows[i] || [])[j]) == null ? '' : rows[i][j])));
  if (JSON.stringify(pad(now)) !== JSON.stringify(pad(exp))) return { conflict: true, current: { range: a1, values: now } };
  if (s.guard) {   // the row's identity as the screen showed it (address, buyers, ...): a moved or re-sorted row fails here, not on the wrong record
    const g = /^(?:'((?:[^']|'')+)'|([^!]+))!([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(String(s.guard.range || ''));
    if (!g || (g[1] || g[2]).replace(/''/g, "'") !== tab || !Array.isArray(s.guard.values)) return { error: 'guard not understood' };
    const gr = Number(g[4]), gc = col(g[3]), gh = Number(g[6]) - gr + 1, gw = col(g[5]) - gc + 1, gnow = sh.getRange(gr, gc, gh, gw).getDisplayValues();
    const gp = rows => Array.from({ length: gh }, (_, i) => Array.from({ length: gw }, (_, j) => String(((rows[i] || [])[j]) == null ? '' : rows[i][j])));
    if (JSON.stringify(gp(gnow)) !== JSON.stringify(gp(s.guard.values))) return { conflict: true, current: { range: String(s.guard.range), values: gnow } };
  }
  const raw = saveKeepFx_(sh.getRange(r1, c1, vals.length, w));   // for an undo: values, and formulas as formulas
  return { t: 'range', tab, a1, r1, c1, before: now, beforeRaw: raw.map(r => r.map(saveImg_)), after: vals.map(r => { const x = r.slice(); while (x.length < w) x.push(''); return x.map(v => saveImg_(saveCell_(v))); }) };
}
function saveColsAny_(sh) { const w = Math.max(sh.getLastColumn(), 1), h = sh.getRange(1, 1, 1, w).getValues()[0].map(String), i = h.indexOf('Record ID'); return i >= 0 ? i + 1 : 0; }
// A run's write counts only while the caller (the verified principal) holds the job's current generation, the lease hasn't run out and
// the job is running. It returns the run's scope: its own job record and its listing.
function saveFence_(P, f, held) {
  const t = saveCtxTab_({ tabs: {} }, 'job', false), hit = t ? saveFind_(t.sh, t.c, String(f.job || '')) : [];
  if (hit.length !== 1) return { ok: false, stale: true, reason: 'job not found; nothing was saved' };
  const r = saveRow_(t.sh, t.c, hit[0], SAVE_TYPES.job); if (r.agent !== P.agent) return { ok: false, stale: true, reason: 'job not found; nothing was saved' };
  const h = saveHeldWhy_(held, 'job', r.id); if (h) return { ok: false, held: true, reason: h + '. Nothing was saved.' };
  const v = saveView_('job', r).fields, until = Date.parse(String(v.leaseUntil || ''));
  if (Number(v.generation) !== Number(f.generation) || String(v.state) !== 'running') return { ok: false, stale: true, reason: 'A newer run of this job has started (or it was stopped). This run’s result was not saved.' };
  if (String(v.holder) !== P.id) return { ok: false, stale: true, reason: 'This job is held by another run. This run’s result was not saved.' };
  if (!(until > Date.now())) return { ok: false, stale: true, reason: 'This run’s lease ran out. Its result was not saved; lease the job again.' };
  let L = {}; try { L = JSON.parse(r.links || '{}'); } catch (e) { L = {}; }
  return { scope: { job: r.id, listing: String(L.listing || '') } };
}
/** A worker claims a job: the server bumps its generation, so any older run is fenced out from that moment. d: { op, listing:'L-…', kind, holder, minutes } */
function saveLease_(P, d) {
  if (!saveMayWrite_(P, 'job')) return { ok: false, reason: 'not allowed to run jobs' };
  const kind = saveText_(d.kind, 40), listing = String(d.listing || ''); if (!kind || !/^L-[a-z0-9]{8,40}$/.test(listing)) return { ok: false, reason: 'a job needs a kind and a listing ID' };
  const op = String(d.op || ''); if (!/^(?=.*[A-Za-z])[A-Za-z0-9_-]{8,80}$/.test(op)) return { ok: false, reason: 'each lease needs its own operation id (with at least one letter)' };
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return { ok: false, busy: true, reason: 'Busy for a moment. Try again.' };
  try {
    saveRecover_();
    const log0 = book_().getSheetByName('Saves'), again = log0 && saveLogFind_(log0, op);
    const t = saveCtxTab_({ tabs: {} }, 'job', true), n = t.sh.getLastRow(); let rec = null;
    for (let r = 2; r <= n; r++) { const x = saveRow_(t.sh, t.c, r, SAVE_TYPES.job); let l = {}; try { l = JSON.parse(x.links || '{}'); } catch (e) { l = {}; }
      if (x.id && x.agent === P.agent && String(x.fields[0]) === kind && l.listing === listing) { if (rec) return { ok: false, reason: 'two job records for this listing; fix it first' }; rec = x; } }
    if (rec && !again && !P.owner) {   // another principal's live claim is never taken over (only the owner, or the same principal retrying, may)
      const v = saveView_('job', rec).fields, live = String(v.state) === 'running' && Date.parse(String(v.leaseUntil || '')) > Date.now();
      if (live && String(v.holder) !== P.id) return { ok: false, taken: true, reason: 'Another run holds this job until ' + v.leaseUntil + '. Nothing was changed.' };
    }
    const until = new Date(Date.now() + Math.min(Math.max(Number(d.minutes) || 30, 5), 240) * 60000);
    const step = { entity: 'job', id: rec ? rec.id : undefined, _server: true, _lease: true, changes: { kind, listing, holder: saveText_(P.id, 80), leaseUntil: until, state: 'running' }, links: { listing } };   // the holder is the verified principal, never a name from the request
    const r = saveRun_(P, { op, steps: [step], label: 'lease ' + kind, reqKey: JSON.stringify({ lease: kind, listing }) }, true);
    if (!r.ok) return r;
    const g = r.receipt && r.receipt.lease; if (!g) return { ok: false, reason: 'that operation was not a lease' };
    return { ok: true, repeat: !!r.repeat, job: g.job, generation: g.generation, holder: g.holder, until: g.until, revision: g.revision, receipt: r.receipt };
  } finally { lock.releaseLock(); }
}

/* ---- apply one planned part; and recovery ---- */
function saveRoom_(sh, lastRow) { const m = sh.getMaxRows(); if (lastRow > m) sh.insertRowsAfter(m, lastRow - m); }   // getRange never grows a tab (appendRow did)
function saveApply_(P, p) {
  const ss = book_();
  if (p.t === 'append') { const sh = ss.getSheetByName(p.tab), w = Math.max.apply(null, p.after.map(r => r.length)); saveRoom_(sh, p.at + p.after.length - 1); sh.getRange(p.at, 1, p.after.length, w).setValues(p.after.map(r => { const x = r.map(saveUnimg_); while (x.length < w) x.push(''); return x; })); return; }
  if (p.t === 'range') { ss.getSheetByName(p.tab).getRange(p.r1, p.c1, p.after.length, p.after[0].length).setValues(p.after.map(r => r.map(saveUnimg_))); return; }
  const spec = SAVE_TYPES[p.e], sh = saveTab_(spec, true), c = saveCols_(sh, spec, true), hit = saveFind_(sh, c, p.id);
  const row = hit.length ? hit[0] : Math.max(sh.getLastRow() + 1, 2); saveRoom_(sh, row);
  const cur = hit.length ? saveKeepFx_(sh.getRange(row, 1, 1, c.width))[0] : Array(c.width).fill('');   // a formula anywhere in the row is written back as the formula
  const img = p.after.map(saveUnimg_), was = (p.before || []).map(saveUnimg_), n = spec.fields.length, same = (a, b) => saveHash_([a]) === saveHash_([b]);
  for (let i = 0; i < n; i++) if (!hit.length || !same(img[i], was[i])) cur[i] = img[i];   // only the cells this save changes
  cur[c['Record ID'] - 1] = p.id; cur[c.Revision - 1] = p.rev; cur[c.Agent - 1] = P.agent; cur[c['Saved hash'] - 1] = ''; cur[c.Links - 1] = img[n];
  sh.getRange(row, 1, 1, c.width).setValues([cur]);                                                            // the whole record in one write
  sh.getRange(row, c['Saved hash']).setValue(saveHash_(saveImage_(saveRow_(sh, c, row, spec))));                // then its hash, as the Sheet stored it
}
// Same as the Office would display it? (for recovery of cell-range parts, where the Sheet may have turned "640000" into a number)
function saveSame_(shown, wrote) {
  const a = String(shown == null ? '' : shown).trim(), b = String(wrote == null ? '' : (wrote instanceof Date ? Utilities.formatDate(wrote, 'America/Los_Angeles', 'M/d/yyyy H:mm:ss') : wrote)).replace(/^'/, '').trim();
  if (a === b) return true;
  const num = s => /^-?\$?[\d,]*\.?\d+%?$/.test(s) ? Number(s.replace(/[$,%]/g, '')) : NaN; if (!isNaN(num(a)) && num(a) === num(b)) return true;
  const dt = s => { const t = Date.parse(String(s).replace(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/, '$3/$1/$2')); return isNaN(t) ? NaN : Math.floor(t / 60000); };
  return !isNaN(dt(a)) && /\d{4}/.test(b) && dt(a) === dt(b);
}
function saveStepState_(P, p) {   // 'todo' | 'done' | 'nohash' | 'undone' | 'undone-nohash' | 'diverged'
  const ss = book_();
  if (p.t === 'append' || p.t === 'range') {
    const sh = ss.getSheetByName(p.tab); if (!sh) return 'diverged';
    const r1 = p.t === 'append' ? p.at : p.r1, c1 = p.t === 'append' ? 1 : p.c1, w = Math.max.apply(null, p.after.map(r => r.length));
    if (r1 + p.after.length - 1 > sh.getMaxRows()) return p.t === 'append' ? 'todo' : 'diverged';   // the rows it needs were never added: it never landed
    const now = sh.getRange(r1, c1, p.after.length, w).getDisplayValues(), want = p.after.map(r => r.map(saveUnimg_));
    const before = p.t === 'append' ? want.map(r => r.map(() => '')) : p.before;
    if (now.every((r, i) => r.every((v, j) => String(v) === String((before[i] || [])[j] == null ? '' : before[i][j])))) return 'todo';   // as it was (never landed, or put back)
    if (now.every((r, i) => r.every((v, j) => saveSame_(v, (want[i] || [])[j])))) return 'done';
    return 'diverged';
  }
  const spec = SAVE_TYPES[p.e], sh = saveTab_(spec, false), c = sh && saveCols_(sh, spec, false), hit = c ? saveFind_(sh, c, p.id) : [];
  if (!c && !p.created) return 'diverged';
  if (hit.length > 1) return 'diverged';
  if (!hit.length) return p.created ? 'todo' : 'diverged';
  const r = saveRow_(sh, c, hit[0], spec), h = saveHash_(saveImage_(r));
  if (r.revision === p.rev) return !r.hash ? 'nohash' : r.hash === h ? 'done' : 'diverged';
  if (!p.created && r.revision === p.base && h === p.beforeHash && r.hash === h) return 'todo';
  const was = p.created ? saveHash_(spec.fields.map(() => '').concat([''])) : p.beforeHash;   // put back: a NEW revision holding exactly the old content
  if (r.revision === p.rev + 1 && h === was) return !r.hash ? 'undone-nohash' : r.hash === h ? 'undone' : 'diverged';
  return 'diverged';
}
function saveFixHash_(p) { const spec = SAVE_TYPES[p.e], sh = saveTab_(spec, false), c = saveCols_(sh, spec, false), row = saveFind_(sh, c, p.id)[0]; sh.getRange(row, c['Saved hash']).setValue(saveHash_(saveImage_(saveRow_(sh, c, row, spec)))); }
function saveUndo_(P, p) {   // put a landed part back the way it was (a record gets a NEW revision holding its old content)
  const ss = book_();
  if (p.t === 'append') { ss.getSheetByName(p.tab).getRange(p.at, 1, p.after.length, Math.max.apply(null, p.after.map(r => r.length))).clearContent(); return; }
  if (p.t === 'range') { const b = (p.beforeRaw || p.before).map(r => r.map(saveUnimg_)); ss.getSheetByName(p.tab).getRange(p.r1, p.c1, b.length, b[0].length).setValues(b); return; }
  const before = p.before || (p.created ? SAVE_TYPES[p.e].fields.map(() => '').concat(['']) : null);
  if (!before) throw new Error(p.id + ' kept only a check of what it replaced, so it can’t be put back');
  saveApply_(P, Object.assign({}, p, { after: before, before: p.after, rev: p.rev + 1 }));
}
// Finishing a save: what hasn't landed is applied, then every part is checked to be exactly what the save wrote. Only then committed.
function saveForward_(P, log, j, st, state, note) {
  j.plan.forEach((p, k) => { if (st[k] === 'todo') saveApply_(P, p); else if (st[k] === 'nohash') saveFixHash_(p); });
  const now = j.plan.map(p => saveStepState_(P, p)), off = j.plan.filter((p, k) => now[k] !== 'done').map(p => p.id || p.a1 || p.tab);
  if (off.length) { saveLogState_(log, j.row, 'needs a look', null, 'finishing it didn’t check out (' + off.join(', ') + '); it stays held'); return false; }
  saveLogState_(log, j.row, state, Object.assign({}, j.receipt || {}, { state: 'committed' }), note, saveCompact_(j.plan)); return true;
}
// Rolling a save back: every landed part is put back, then every part is checked to be exactly as it was before. Only then released.
function saveBack_(P, log, j, state, note) {
  const st = j.plan.map(p => saveStepState_(P, p));
  j.plan.forEach((p, k) => { if (st[k] === 'done' || st[k] === 'nohash') saveUndo_(P, p); else if (st[k] === 'undone-nohash') saveFixHash_(p); });
  const now = j.plan.map(p => saveStepState_(P, p)), off = j.plan.filter((p, k) => now[k] !== 'todo' && now[k] !== 'undone').map(p => p.id || p.a1 || p.tab);
  if (off.length) { saveLogState_(log, j.row, 'needs a look', null, (j.note ? j.note + ' | ' : '') + 'not back as it was: ' + off.join(', ') + ' (changed meanwhile); the rest was put back. It stays held until the owner closes it.'); return false; }
  saveLogState_(log, j.row, state, Object.assign({}, j.receipt || {}, { state: 'rolled back' }), note); return true;
}
/** Finish or undo every operation that stopped part way (a timeout, a Google error). Idempotent: running it again changes nothing more.
    Only saves on the engine's open list are touched, and only from rows that check out. */
function saveRecover_() {
  const open = saveOpenGet_(); if (!open || !open.length) return 0;
  const log = book_().getSheetByName('Saves'); if (!log) return 0;   // held (saveHeld_): an open save with no row waits for the owner
  let fixed = 0;
  open.forEach(op => {
    const row = saveLogFind_(log, op); if (!row) return;
    const j = saveLogRead_(log, row); if (!j.signed) return;                          // never acted on; held until the owner closes it
    if (!SAVE_OPEN[j.state]) { saveOpenSet_(op, false); return; }                      // closed in the journal just before a stop
    if (/^migrate/.test(j.kind) || (j.state !== 'intent' && j.state !== 'undoing')) return;   // a stopped migration is settled by running it again
    try { fixed += saveRecoverOne_(log, j); }
    catch (e) { try {   // one bad row never stops every later save: it is tried again next time, and after 3 failed tries it waits for Chris
      const k = (Number((/^recovery try (\d+)/.exec(String(log.getRange(row, 10).getValue())) || [])[1]) || 0) + 1, why = String(e && e.message || e).slice(0, 160);
      if (k >= 3) saveLogState_(log, row, 'needs a look', null, 'recovery could not finish or undo this after 3 tries (' + why + '); nothing more was changed');
      else log.getRange(row, 10).setValue('recovery try ' + k + ' failed: ' + why);
    } catch (e2) { } }
  });
  return fixed;
}
function saveRecoverOne_(log, j) {
  const P = { agent: j.agent, actor: j.actor };
  if (!j.plan) { saveLogState_(log, j.row, 'needs a look', null, 'journal row unreadable; nothing was changed by recovery'); return 0; }
  if (j.kind === 'reconcile') return saveReconcileFinish_(log, j) ? 1 : 0;
  if (j.kind === 'adopt') { const p = j.plan[0], spec = SAVE_TYPES[p.e], sh = saveTab_(spec, false), c = sh && saveCols_(sh, spec, false), hit = c ? saveFind_(sh, c, p.id) : [];
    if (hit.length === 1) { const r = saveRow_(sh, c, hit[0], spec); if (r.revision === p.base) sh.getRange(r.row, c.Revision, 1, 3).setValues([[p.rev, r.agent, saveHash_(saveImage_(r))]]); }
    saveLogState_(log, j.row, 'committed', null, 'finished on recovery'); return 1; }
  const st = j.plan.map(p => saveStepState_(P, p));
  if (j.state === 'intent' && st.every(x => x === 'todo' || x === 'done' || x === 'nohash')) return saveForward_(P, log, j, st, 'committed', 'finished on recovery') ? 1 : 0;   // roll forward
  // something else changed one of its parts since: undo the parts that landed, keep the other change, and hold it for Chris
  if (j.state === 'intent') saveLogState_(log, j.row, 'undoing', null, 'undoing: ' + j.plan.filter((p, k) => st[k] === 'diverged').map(p => p.id || p.a1 || p.tab).join(', ') + ' changed meanwhile');
  return saveBack_(P, log, saveLogRead_(log, j.row), 'rolled back', 'rolled back on recovery and checked') ? 1 : 0;
}

/* ---- the mailbox: writers that can only reach the Sheet (the claude.ai copies, AI jobs through the Sheets connector) ---- */
// They append one row to "Save requests": [when, op, from, JSON {steps,...}, '']. The engine applies it here, under the same lock and
// journal, and writes the result back on that row. Appending the same op twice is harmless: the second is answered with the same receipt.
// A long request may start with "~" and go on in the cells after Result, each starting with "~" (the Desk's mailbox, #7). What it may
// change is the list above (saveMailboxWhy_). Every pass stamps F1 "Drained <time> agent=<agent>", so a copy that only sees the Sheet
// can tell the mailbox is really being drained (nothing looks connected when it isn't).
function saveDrainReq_(r) {
  const head = String(r[3] == null ? '' : r[3]); if (head.charAt(0) !== '~') return head;
  let s = head.slice(1); for (let k = SAVE_REQUEST_HEADERS.length; k < r.length; k++) { const c = String(r[k] == null ? '' : r[k]); if (!c) break; if (c.charAt(0) !== '~') return ''; s += c.slice(1); }
  return s;
}
function saveDrain_() {
  if (!saveOn_()) return 0;
  { const bw = saveBoundaryWhy_(); if (bw) { console.warn('saveDrain_: not drained, saving is closed: ' + bw);
    try { const mb = book_().getSheetByName('Save requests'); if (mb) mb.getRange(1, SAVE_REQUEST_HEADERS.length + 1).setValue('Not drained ' + new Date().toISOString() + ': saving is closed (the owner can see why with saveVerify_)'); } catch (e) { }
    return 0; } }
  const props = PropertiesService.getScriptProperties(), owner = props.getProperty('OWNER_AGENT') || 'owner';
  const sh = tab_('Save requests', SAVE_REQUEST_HEADERS);   // the Desk appends here, so the tab is made (once) when saving is on
  const v = sh.getLastRow() < 2 ? [] : sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(sh.getLastColumn(), SAVE_REQUEST_HEADERS.length)).getValues(); let n = 0, trouble = false;
  v.forEach((r, i) => {
    if (String(r[4] || '') || !String(r[1] || '')) return;
    const from = String(r[2] || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30) || 'sheet';
    const P = { id: owner + ':sheet-' + from, actor: 'sheet-' + from, agent: owner, by: 'Sheet edit access (unverified sender)', mailbox: true, entities: [] };
    let req = null; try { req = JSON.parse(saveDrainReq_(r)); } catch (e) { req = null; }
    let res; try { res = req ? saveRun_(P, Object.assign({}, req, { op: String(r[1]) })) : { ok: false, reason: 'request not understood' }; } catch (e) { res = { ok: false, unknown: true, reason: String(e.message || e).slice(0, 200) }; }
    if (res.busy || res.unknown) trouble = true;
    if (res.busy || res.unknown || res.held || res.proposed) return;   // left for the next pass (held: until the stopped save it waits on is finished or closed; proposed: until the owner decides)
    // agent: the agent this mailbox saves as (the Desk reads it here; see save-path.md)
    sh.getRange(i + 2, 5).setValue(JSON.stringify(res.ok ? { ok: true, agent: owner, receipt: res.receipt } : { ok: false, agent: owner, conflict: !!res.conflict, reason: res.reason }).slice(0, SAVE_PART)); n++;
  });
  // The stamp says a pass finished (rows waiting on a held save or the owner are normal); a pass that hit trouble leaves it to age, and
  // a fresh stamp (under 30 minutes) isn't rewritten, so an idle pass writes nothing.
  const st = /^Drained (\S+) agent=(\S+)$/.exec(String(sh.getRange(1, SAVE_REQUEST_HEADERS.length + 1).getValue() || ''));
  if (!trouble && !(st && st[2] === owner && Date.now() - Date.parse(st[1]) < 30 * 60000)) sh.getRange(1, SAVE_REQUEST_HEADERS.length + 1).setValue('Drained ' + new Date().toISOString() + ' agent=' + owner);
  return n;
}

/* ---- option (c): the mailbox's listing changes wait for the owner's OK in the Office ----
   A proposal is a journal row (kind "proposal", state "proposed") with the change as it was asked, checked against the committed revision
   it names, signed like every row, and nothing applied. The owner sees it (action "proposals") and approves or declines it (action
   "decide"). Approving applies it as the owner, as its own operation, against the revision it named: if the record changed since, it is
   a conflict and nothing is applied. The mailbox row then gets the receipt of what was applied (or "not approved").
   Approving is two journal writes (the applied operation commits, then the proposal row says approved), so the proposal row is never
   trusted on its own: before a proposal is answered, listed or decided, its applied operations are looked up (saveProposalChild_). One
   that committed makes it approved (saveProposalSettle_), with that operation's receipt; one still open makes it wait (never declined). */
function saveProposalOps_(op) { const a = []; for (let k = 0; k < 10; k++) a.push('ok-' + saveDigest_('proposal|' + op + (k ? '|' + k : '')).slice(0, 40)); return a; }
// { state:'committed', j } | { state:'open' } (open, or a row that doesn't check out: unknown) | { state:'none', next } (next: the op a new approval uses, '' when out of tries)
function saveProposalChild_(log, op, agent) {
  let next = '';
  for (const c of saveProposalOps_(op)) { const at = saveLogFind_(log, c); if (!at) { next = next || c; break; } const a = saveLogRead_(log, at);
    if (!a.signed || SAVE_OPEN[a.state]) return { state: 'open' };
    if (/^committed/.test(a.state)) return a.by === 'office key' && a.agent === agent && /^approved: /.test(String(a.receipt && a.receipt.label || '')) ? { state: 'committed', j: a }
      : { state: 'open' }; }   // only the owner's approval of this agent's change counts; anything else under that name is never taken as one (it blocks a decision)   // otherwise undone or not applied: the next name is a fresh attempt
  return { state: 'none', next };
}
function saveProposalSettle_(log, j) {   // the caller holds the lock; j: a proposal row. Answers j as it now stands.
  if (j.kind !== 'proposal' || j.state !== 'proposed') return j;
  const c = saveProposalChild_(log, j.op, j.agent); if (c.state !== 'committed') return Object.assign({}, j, { child: c.state });
  const rc = Object.assign({}, c.j.receipt, { proposal: j.op, approvedAs: c.j.op, decidedBy: c.j.by, decidedAt: c.j.receipt && c.j.receipt.at });
  if (j.signed) saveLogState_(log, j.row, 'approved', rc, 'approved by the owner');
  else { const open = saveOpenGet_(); if (!open || open.indexOf(j.op) >= 0) return Object.assign({}, j, { child: 'open' });   // an open save's row: only resolve closes it
    saveLogForce_(log, j, 'approved', rc, 'approved by the owner (the row did not check out; the approval did)'); }   // the signed approval is the proof
  return saveLogRead_(log, j.row);
}
function saveProposalAnswer_(P, j, log) {
  if (log) j = saveProposalSettle_(log, j);
  if (j.state === 'proposed') return { ok: false, proposed: true, state: j.state, receipt: j.receipt, reason: 'Waiting for the owner\u2019s OK in the Office. Nothing changes until then.' };
  if (j.state === 'approved') return { ok: true, repeat: true, state: j.state, receipt: j.receipt, records: [], latest: saveLatest_(P, j.receipt) };
  return { ok: false, repeat: true, state: j.state, receipt: j.receipt, reason: 'The owner didn\u2019t approve this change. Nothing was saved.' };
}
function saveProposalsWaiting_(log, agent) { const n = log.getLastRow(); return n < 2 ? 0 : log.getRange(2, 1, n - 1, 7).getValues().filter(r => String(r[2]) === agent && String(r[5]) === 'proposal' && String(r[6]) === 'proposed').length; }
function saveProposalKeep_(P, log, op, reqHash, steps, d, r0) {   // the caller holds the lock and has checked every part (nothing is created)
  if (saveProposalsWaiting_(log, P.agent) >= SAVE_PROPOSALS_MAX) return { ok: false, reason: 'Too many changes are already waiting for the owner\u2019s OK. Nothing was saved.' };
  const keep = steps.map(s => { const k = { entity: String(s.entity), changes: s.changes || {} }; if (s.id) { k.id = String(s.id); k.base = Number(s.base); } if (s.links) k.links = s.links; return k; });
  const receipt = { op, kind: 'proposal', state: 'proposed', records: r0.records.filter(x => steps.some(s => String(s.id || '') === x.id)).map(x => ({ entity: x.entity, id: x.id, base: x.revision - 1 })), actor: P.actor, agent: P.agent, verifiedBy: P.by, at: r0.at, label: r0.label };
  saveJournal_(log, op, P, 'proposal', 'proposed', receipt, reqHash, [{ t: 'proposal', steps: keep, requires: (d.requires || []).map(x => ({ entity: String(x.entity), id: String(x.id), revision: Number(x.revision) })) }]);
  return saveProposalAnswer_(P, saveLogRead_(log, saveLogFind_(log, op)));
}
function saveProposals_(P) {
  if (!P.owner) return { ok: false, reason: 'only the owner sees the changes waiting for an OK' };
  const lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) return { ok: false, busy: true, reason: 'Busy for a moment. Try again.' };
  try {
    saveRecover_();
    const log = book_().getSheetByName('Saves'), n = log ? log.getLastRow() : 0; if (n < 2) return { ok: true, proposals: [] };
    const held = saveHeld_(log, P.agent), open = saveOpenGet_() || [], out = [];
    log.getRange(2, 1, n - 1, 7).getValues().forEach((r, i) => {
      if (String(r[5]) !== 'proposal' || String(r[6]) !== 'proposed' || String(r[2]) !== P.agent || open.indexOf(String(r[0])) >= 0) return;   // an open save is never a proposal (resolve closes it)
      const j = saveProposalSettle_(log, saveLogRead_(log, i + 2)), p = Array.isArray(j.plan) && j.plan[0];
      if (j.state !== 'proposed') return;   // its approval had already committed: settled just now
      if (j.child === 'open' || (!j.signed && saveProposalChild_(log, j.op, j.agent).state !== 'none')) { out.push({ op: j.op, finishing: true, reason: 'Your OK on this is still being applied (or needs a look), so it can\u2019t be approved or declined now.' }); return; }
      if (!j.signed || !p || p.t !== 'proposal') { out.push({ op: j.op, bad: true, reason: 'This one doesn\u2019t check out, so it can only be declined.' }); return; }
      out.push({ op: j.op, at: (j.receipt && j.receipt.at) || '', from: j.actor.replace(/^sheet-/, ''), verifiedBy: j.by, label: (j.receipt && j.receipt.label) || '',
        steps: p.steps.map(s => { const now = s.id && SAVE_TYPES[s.entity] ? (saveReadIn_(P, { entity: s.entity, id: s.id }, held).records || [])[0] : null, cur = {};
          if (now && !now.held) Object.keys(s.changes).forEach(k => { cur[k] = now.fields[k]; });
          return { entity: s.entity, id: s.id, base: s.base, changes: s.changes, now: now ? (now.held ? { held: true } : { revision: now.revision, fields: cur, address: now.fields.address || '' }) : null }; }) });
    });
    return { ok: true, proposals: out };
  } finally { lock.releaseLock(); }
}
function saveDecide_(P, d) {
  if (!P.owner) return { ok: false, reason: 'only the owner approves or declines a waiting change' };
  const how = String(d.decision || ''); if (how !== 'approve' && how !== 'decline') return { ok: false, reason: 'Say approve or decline. Nothing was changed.' };
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return { ok: false, busy: true, reason: 'Busy for a moment. Nothing was changed; try again.' };
  try {
    saveRecover_();
    const log = saveLog_(), row = saveLogFind_(log, String(d.op || '')); if (!row) return { ok: false, reason: 'no such change' };
    const j0 = saveLogRead_(log, row), at = new Date().toISOString();
    if (j0.kind !== 'proposal' || j0.agent !== P.agent) return { ok: false, reason: 'no such change' };   // checked before anything is written
    const j = saveProposalSettle_(log, j0);
    if (j.state === 'approved' || j.state === 'declined') return { ok: j.state === (how === 'approve' ? 'approved' : 'declined'), repeat: true, state: j.state, receipt: j.receipt, reason: 'That change was already ' + j.state + '.' };
    if (j.state !== 'proposed') return { ok: false, reason: 'that change isn\u2019t waiting for an OK' };
    const child = saveProposalChild_(log, j.op, j.agent);   // never declined over an approval that applied, or may have
    if (child.state !== 'none') return { ok: false, held: true, reason: 'Your OK on this is still being applied (or needs a look). Nothing was changed.' };
    if (!j.signed) {   // never applied: what it says can't be trusted
      const open = saveOpenGet_(); if (!open || open.indexOf(j.op) >= 0) return { ok: false, reason: 'That row belongs to a save that is still open, so it isn\u2019t a change to decline. Close it as a save that needs a look (resolve). Nothing was changed.' };
      if (how !== 'decline') return { ok: false, reason: 'That one doesn\u2019t check out, so it can only be declined. Nothing was changed.' };
      saveLogForce_(log, j, 'declined', { op: j.op, kind: 'proposal', state: 'declined', decidedBy: P.by, decidedAt: at }, 'declined by the owner (the row did not check out)'); return { ok: true, state: 'declined' };
    }
    if (how === 'decline') { saveLogState_(log, row, 'declined', Object.assign({}, j.receipt, { state: 'declined', decidedBy: P.by, decidedAt: at }), 'declined by the owner'); return { ok: true, state: 'declined' }; }
    const p = Array.isArray(j.plan) && j.plan[0]; if (!p || p.t !== 'proposal') return { ok: false, reason: 'That change can\u2019t be read; decline it. Nothing was changed.' };
    const applyOp = child.next;   // one that stopped and was undone gets a fresh attempt (a committed one settled it above)
    if (!applyOp) return { ok: false, reason: 'This change couldn\u2019t be applied after several tries; decline it and ask for it again. Nothing was changed.' };
    const r = saveRun_(P, { op: applyOp, steps: p.steps.map(s => ({ entity: s.entity, id: s.id, base: s.base, changes: s.changes, links: s.links })),
      requires: (p.requires || []).map(x => ({ entity: x.entity, id: x.id, revision: x.revision })), label: 'approved: ' + String((j.receipt && j.receipt.label) || 'a change from the Sheet') }, true);
    if (!r.ok) return Object.assign({}, r, { reason: (r.reason || 'Not applied.') + (r.conflict ? ' It still waits; decline it or ask for it again.' : '') });
    const fin = saveProposalSettle_(log, saveLogRead_(log, row));   // the proposal row says approved only after its operation committed
    return { ok: true, state: fin.state, receipt: fin.receipt, records: r.records };
  } finally { lock.releaseLock(); }
}

/* ---- one-time IDs for existing rows (practice first; on the live Sheet only with Chris's OK) ---- */
// Gives every existing record row an ID, revision 1, the owner's agent and a hash, in the columns at the right. Changes nothing else.
// Fails closed: a duplicated or malformed ID, an ID with no agent, or data already sitting where the new columns go stops it before
// anything is written. Links (a seller's or offer's listing) are filled only when exactly one listing has that exact address.
// Resumable: the run has a parent journal row ("migrate") and one row per tab chunk ("migrate-tab", with the IDs it writes), each
// committed as it lands. A run that stopped part way is settled from what actually landed the next time it runs, then finished.
// It reports done only after every ID and link in every record tab has been checked; until then the save path stays closed (saveHeld_).
function saveMigrate_(opts) {
  opts = opts || {}; const props = PropertiesService.getScriptProperties(), owner = props.getProperty('OWNER_AGENT') || 'owner', ss = book_();
  const lock = LockService.getScriptLock(); if (!lock.tryLock(30000)) return { ok: false, reason: 'busy' };
  try {
    if (!opts.dry) saveRecover_();
    const earlier = saveMigrateSettle_(ss.getSheetByName('Saves'), !!opts.dry);   // an earlier run that stopped part way
    if (earlier.problems.length) return { ok: false, reason: 'Nothing more was changed. An earlier run of the migration stopped part way and left these to look at:', problems: earlier.problems };
    const problems = [], plan = [], seen = {}, addr = s => String(s || '').toLowerCase().replace(/[^a-z0-9#]/g, ' ').replace(/\s+/g, ' ').trim();
    const listings = {};
    Object.keys(SAVE_TYPES).forEach(e => {
      const spec = SAVE_TYPES[e], sh = ss.getSheetByName(spec.tab); if (!sh || sh.getLastRow() < 2) return;
      const width = Math.max(sh.getLastColumn(), 1), head = sh.getRange(1, 1, 1, width).getValues()[0].map(String), idAt = head.indexOf('Record ID') + 1;
      if (head.filter(h => h === 'Record ID').length > 1) { problems.push(spec.tab + ': two Record ID columns'); return; }
      if (!head.includes('Record ID') && saveOrphanIds_(sh, spec)) { problems.push(spec.tab + ': record IDs without a Record ID column (renamed?)'); return; }
      const c0 = idAt || Math.max(width, spec.head.length) + 1, rows = sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(width, c0 + SAVE_COLS.length - 1)).getValues();
      if (idAt && sh.getRange(1, idAt, 1, SAVE_COLS.length).getValues()[0].join('|') !== SAVE_COLS.join('|')) { problems.push(spec.tab + ': record columns moved'); return; }
      const out = [];
      rows.forEach((r, i) => {
        const id = String(r[c0 - 1] || ''), rest = r.slice(c0, c0 + SAVE_COLS.length - 1), content = r.slice(0, spec.fields.length).some(v => v !== '' && v !== null);
        if (!idAt && (id || rest.some(v => v !== ''))) { problems.push(spec.tab + ' row ' + (i + 2) + ': data where the record columns would go'); return; }
        if (id) {
          if (!new RegExp('^' + spec.prefix + '-[a-z0-9]{8,40}$').test(id)) problems.push(spec.tab + ' row ' + (i + 2) + ': malformed ID');
          else if (seen[id]) problems.push(spec.tab + ' row ' + (i + 2) + ': ID also on ' + seen[id]);
          else if (!String(r[c0 + 1] || '')) problems.push(spec.tab + ' row ' + (i + 2) + ': ID without an agent');
          seen[id] = spec.tab + ' row ' + (i + 2);
          if (e === 'listing') (listings[addr(r[0])] = listings[addr(r[0])] || []).push(id);
          out.push(null); return;
        }
        if (rest.some(v => v !== '')) { problems.push(spec.tab + ' row ' + (i + 2) + ': revision or agent without an ID'); return; }
        if (!content) { out.push(null); return; }
        out.push({ row: i + 2, vals: r.slice(0, spec.fields.length) });
      });
      plan.push({ e, spec, sh, c0, out });
    });
    if (problems.length) return { ok: false, reason: 'Nothing was changed. Fix these first:', problems };
    const lg = ss.getSheetByName('Saves'), used = Object.assign({}, seen, lg ? saveIdsEverUsed_(lg) : {}), linksNote = [];   // a dry run creates nothing
    plan.forEach(p => p.out.forEach(x => { if (!x) return; x.id = saveNewId_(p.spec, id => used[id]); used[x.id] = 1; if (p.e === 'listing') (listings[addr(x.vals[0])] = listings[addr(x.vals[0])] || []).push(x.id); }));
    const lkAt = { seller: 2, offer: 1 };   // the column holding the home's address
    let count = 0;
    plan.forEach(p => p.out.forEach(x => { if (!x) return; count++;
      let links = '';
      if (lkAt[p.e] !== undefined) { const hits = listings[addr(x.vals[lkAt[p.e]])] || [];
        if (hits.length === 1) links = JSON.stringify({ listing: hits[0] }); else linksNote.push(p.spec.tab + ' row ' + x.row + ': ' + (hits.length ? hits.length + ' listings match' : 'no listing matches') + ', left unlinked'); }
      x.cells = [x.id, 1, owner, saveHash_(x.vals.concat([links])), links]; }));
    if (opts.dry) return { ok: true, dry: true, wouldAdd: count, unlinked: linksNote };
    const written = {}; let log = ss.getSheetByName('Saves'), op = '', jrow = 0;
    if (count) {
      const P = { agent: owner, actor: 'migration', by: 'run by the owner' }; log = saveLog_(); op = 'migrate-' + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
      jrow = saveJournal_(log, op, P, 'migrate', 'intent', { op, kind: 'migrate', count }, '', [{ t: 'migrate', tabs: plan.filter(p => p.out.some(Boolean)).map(p => p.spec.tab) }]);
      plan.forEach(p => {
        const rows = p.out.filter(Boolean);
        for (let k = 0; k < rows.length; k += 200) {   // one journal row per chunk of a tab, committed as soon as its IDs have landed
          const chunk = rows.slice(k, k + 200), cop = op + '.' + p.e + '.' + (k / 200 + 1);
          const part = { t: 'migtab', e: p.e, tab: p.spec.tab, c0: p.c0, rows: chunk.map(x => [x.row, x.cells]) };
          const crow = saveJournal_(log, cop, P, 'migrate-tab', 'intent', { op: cop, kind: 'migrate-tab', parent: op, tab: p.spec.tab, records: chunk.map(x => ({ entity: p.e, id: x.id, revision: 1 })) }, '', [part]);
          if (p.sh.getRange(1, p.c0).getValue() !== 'Record ID') p.sh.getRange(1, p.c0, 1, SAVE_COLS.length).setValues([SAVE_COLS]);
          const lo = chunk[0].row, hi = chunk[chunk.length - 1].row, block = p.sh.getRange(lo, p.c0, hi - lo + 1, SAVE_COLS.length).getValues();
          chunk.forEach(x => { block[x.row - lo] = x.cells; (written[p.spec.tab] = written[p.spec.tab] || {})[x.row] = x.cells; });
          p.sh.getRange(lo, p.c0, hi - lo + 1, SAVE_COLS.length).setValues(block);   // one write per chunk, only the record columns
          saveLogState_(log, crow, 'committed', null, '');
        }
      });
    }
    // Done only when every record tab checks out: every row with content has one well-formed ID of its own, a revision and an agent;
    // what this run wrote is exactly there, with a hash that matches; every link names an existing record of the same agent.
    const bad = saveMigrateVerify_(ss, written);
    if (bad.length) {   // never reported done; the parent row stays open, so the save path stays closed until a run checks out
      const note = ('checked: ' + bad.join('; ')).slice(0, 2000);
      if (jrow) saveLogState_(log, jrow, 'needs a look', null, note);
      else { log = saveLog_(); op = 'migrate-' + Utilities.getUuid().replace(/-/g, '').slice(0, 16); saveJournal_(log, op, { agent: owner, actor: 'migration', by: 'run by the owner' }, 'migrate', 'needs a look', { op, kind: 'migrate', count: 0 }, '', [{ t: 'migrate', tabs: [] }]); saveLogState_(log, saveLogFind_(log, op), 'needs a look', null, note); }
      return { ok: false, verified: false, reason: (count ? 'IDs were written, but checking' : 'Checking') + ' them found problems. Saving stays closed until they are fixed and the migration is run again:', problems: bad, added: count };
    }
    if (jrow) saveLogState_(log, jrow, 'committed', { op, kind: 'migrate', count, unlinked: linksNote.length, verified: true }, linksNote.join('; ').slice(0, 2000));
    earlier.parents.forEach(r => saveLogState_(log, r, 'stopped part way \u00b7 finished by ' + (op || 'a later run that checked every ID'), null, null));
    return { ok: true, verified: true, added: count, unlinked: linksNote };
  } finally { lock.releaseLock(); }
}

// An earlier run that stopped part way: each of its chunk rows still at "intent" is settled from what actually landed (all of its IDs in
// the tab: committed; none: not applied, so this run redoes those rows; some: needs a look and nothing more is done). Its parent rows are
// returned, to be closed once this run has checked every ID.
function saveMigrateSettle_(log, dry) {
  const out = { problems: [], parents: [] }; if (!log || log.getLastRow() < 2) return out;
  const v = log.getRange(2, 1, log.getLastRow() - 1, 7).getValues(), open = saveOpenGet_() || [];
  v.forEach((r, i) => {
    const kind = String(r[5]), st = String(r[6]); if (!SAVE_OPEN[st] || !/^migrate/.test(kind)) return;
    const j = saveLogRead_(log, i + 2), part = j.plan && j.plan[0];
    if (!j.signed || open.indexOf(j.op) < 0) { out.problems.push('journal row ' + (i + 2) + ' (' + r[0] + ') doesn\u2019t check out'); return; }
    if (kind === 'migrate') { out.parents.push(i + 2); return; }
    if (kind !== 'migrate-tab') return;
    if (!part || part.t !== 'migtab') { out.problems.push('journal row ' + (i + 2) + ' (' + r[0] + ') can\u2019t be read'); return; }
    const sh = book_().getSheetByName(part.tab), spec = SAVE_TYPES[part.e], c = sh && saveCols_(sh, spec, false), count = {};
    if (c && sh.getLastRow() > 1) sh.getRange(2, c['Record ID'], sh.getLastRow() - 1, 1).getValues().forEach(r => { const k = String(r[0]); count[k] = (count[k] || 0) + 1; });   // one read per chunk
    const found = part.rows.map(x => count[String(x[1][0])] || 0);
    if (found.some(n => n > 1)) { out.problems.push(part.tab + ': an ID from ' + r[0] + ' is on more than one row'); return; }
    const landed = found.filter(n => n === 1).length;
    if (landed && landed < found.length) { out.problems.push(part.tab + ': ' + r[0] + ' landed on ' + landed + ' of ' + found.length + ' rows'); return; }
    if (!dry) saveLogState_(log, i + 2, landed ? 'committed' : 'not applied \u00b7 redone by a later run', null, landed ? 'found landed by a later run' : '');
  });
  return out;
}
function saveMigrateVerify_(ss, written) {
  const bad = [], where = {}, recs = {};
  Object.keys(SAVE_TYPES).forEach(e => {
    const spec = SAVE_TYPES[e], sh = ss.getSheetByName(spec.tab); if (!sh || sh.getLastRow() < 2) return;
    const c = saveCols_(sh, spec, false); if (!c) { if (written[spec.tab]) bad.push(spec.tab + ': record columns missing'); return; }
    const all = sh.getRange(2, 1, sh.getLastRow() - 1, c.width).getValues(), n = spec.fields.length;   // one read per tab
    for (let row = 2; row <= all.length + 1; row++) {
      const v = all[row - 2], r = { row, id: String(v[c['Record ID'] - 1]), revision: Number(v[c.Revision - 1]) || 0, agent: String(v[c.Agent - 1]), hash: String(v[c['Saved hash'] - 1]), fields: v.slice(0, n), links: String(v[c.Links - 1] || '') };
      const content = r.fields.some(x => x !== '' && x !== null);
      if (!r.id) { if (content) bad.push(spec.tab + ' row ' + row + ': no ID'); continue; }
      if (!new RegExp('^' + spec.prefix + '-[a-z0-9]{8,40}$').test(r.id)) { bad.push(spec.tab + ' row ' + row + ': malformed ID'); continue; }
      if (where[r.id]) { bad.push(spec.tab + ' row ' + row + ': ID also on ' + where[r.id]); continue; }
      where[r.id] = spec.tab + ' row ' + row; recs[r.id] = { e, agent: r.agent, revision: r.revision, links: r.links, tab: spec.tab, row };
      if (!(r.revision >= 1) || !r.agent) bad.push(spec.tab + ' row ' + row + ': revision or agent missing');
      const w = written[spec.tab] && written[spec.tab][row];
      if (w && (r.id !== w[0] || r.revision !== 1 || r.agent !== w[2] || r.hash !== w[3] || r.links !== w[4] || r.hash !== saveHash_(saveImage_(r)))) bad.push(spec.tab + ' row ' + row + ': not what the migration wrote');
    }
  });
  Object.keys(recs).forEach(id => { const x = recs[id], spec = SAVE_TYPES[x.e]; if (!x.links) return;
    let L = null; try { L = JSON.parse(x.links); } catch (e) { bad.push(x.tab + ' row ' + x.row + ': links unreadable'); return; }
    Object.keys(L || {}).forEach(k => { const to = String(L[k]).split('@')[0], t = recs[to], want = (spec.links || {})[k];
      if (!want || !t || t.e !== want || t.agent !== x.agent) bad.push(x.tab + ' row ' + x.row + ': link ' + k + ' names no ' + (want || k) + ' record of the same agent'); }); });
  return bad;
}

/* ---- a verified restore (cutover doc, "Going back"): a fingerprint of every tab before the cutover, and a full check after ---- */
// Run from the editor just before the Sheet is copied (cutover step 3b). Keep the printed fingerprint with the copy.
function saveFingerprint_() {
  const out = {};
  book_().getSheets().forEach(sh => { const v = sh.getDataRange().getValues().map(r => r.map(x => x instanceof Date ? 'D' + x.getTime() : typeof x + ':' + String(x)));
    out[sh.getName()] = saveMac_('tab|' + sh.getName() + '|' + JSON.stringify(v)).slice(0, 22); });
  return out;
}
// After a restore (and any time): with a fingerprint, every tab must be exactly as it was copied; nothing may be open; every journal row
// must check out; every record must have one well-formed ID, a revision, an agent and links that resolve. Records whose content no
// longer matches their saved hash are listed as "outside" (changed by hand or by an old writer): their next save adopts them.
function saveVerify_(fingerprint) {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(30000)) return { ok: false, problems: ['busy'] };
  try {
    const ss = book_(), problems = [], outside = [], open = saveOpenGet_();
    { const bw = saveBoundaryWhy_(); if (bw) problems.push('writer boundary: ' + bw); }
    if (!open) problems.push('the list of open saves can’t be read'); else if (open.length) problems.push('open saves: ' + open.join(', ') + ' (after a restore, clear the Script property ' + SAVE_OPEN_PROP + ')');
    const log = ss.getSheetByName('Saves');
    if (log && log.getLastRow() > 1) { const ops = log.getRange(2, 1, log.getLastRow() - 1, 1).getValues(), seen = {};
      ops.forEach((r, i) => { const op = String(r[0]); if (!op) return; if (seen[op]) problems.push('journal: ' + op + ' is on two rows'); seen[op] = 1;
        const j = saveLogRead_(log, i + 2); if (!j.signed) problems.push('journal row ' + (i + 2) + ' (' + op + ') doesn’t check out'); else if (SAVE_OPEN[j.state]) problems.push('journal row ' + (i + 2) + ' (' + op + ') is still open'); }); }
    saveMigrateVerify_(ss, {}).forEach(x => problems.push(x));
    Object.keys(SAVE_TYPES).forEach(e => { const spec = SAVE_TYPES[e], sh = ss.getSheetByName(spec.tab), c = sh && saveCols_(sh, spec, false); if (!c) return;
      for (let r = 2; r <= sh.getLastRow(); r++) { const x = saveRow_(sh, c, r, spec); if (x.id && x.hash !== saveHash_(saveImage_(x))) outside.push(spec.tab + ' ' + x.id);
        if (x.id && saveOutsideHold_()) { const f = sh.getRange(r, 1, 1, spec.fields.length).getFormulas()[0];   // hold mode hashes values: a formula that can recalculate would read as a hand edit
          f.forEach((v, k) => { if (v && !SAVE_STABLE_FX.test(v)) problems.push(spec.tab + ' ' + x.id + ': ' + spec.fields[k] + ' holds a formula that can recalculate; make it a value before hold mode'); }); } } });
    if (fingerprint) { const now = saveFingerprint_();
      Object.keys(fingerprint).forEach(t => { if (!(t in now)) problems.push('tab ' + t + ' is missing'); else if (now[t] !== fingerprint[t]) problems.push('tab ' + t + ' is not as it was copied'); });
      Object.keys(now).forEach(t => { if (!(t in fingerprint)) problems.push('tab ' + t + ' was not in the copy'); }); }
    return { ok: !problems.length, problems, outside };
  } finally { lock.releaseLock(); }
}

/* ---- the old paths while the save path is on (save-path.md, "Who still uses the old paths") ----
   The portals, the Office's old ops, the 15-minute jobs and ripple_ read the record tabs directly. While the path is on they run only:
   under the save lock (never in the middle of a save), after recovery, never while a save they could see is held, and never on a Sheet
   that holds another agent's records (they don't know about agents). Off: exactly as before. A setting that isn't on/off: never. */
var saveInGate_ = false;
// Inside the gate this run already holds the script lock: a nested take/release (titleWatch_, prepSet_, buyerPost_, …) must neither wait
// on it nor let it go early. Every old path takes the lock through here.
const SAVE_HELD_LOCK = { tryLock: () => true, waitLock: () => { }, releaseLock: () => { }, hasLock: () => true };
function scriptLock_() { return saveInGate_ ? SAVE_HELD_LOCK : LockService.getScriptLock(); }
const SAVE_RECORD_READ = ['Listings', 'Sellers', 'Offers', 'Buyer deals'];   // what the portals, the Office's old ops and ripple_ read of the record tabs
function saveLegacy_(fn, closed, tabs) {
  const mode = saveMode_();
  if (mode === 'off' || saveInGate_) return fn();
  if (mode === 'bad') return closed('the save setting isn’t understood');
  const lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) return closed('busy');
  try {
    saveRecover_(); const why = saveLegacyWhy_(tabs); if (why) return closed(why);
    saveInGate_ = true; try { return fn(); } finally { saveInGate_ = false; }
  } finally { lock.releaseLock(); }
}
function saveLegacyWhy_(tabs) {   // '' when an old reader or writer of these tabs (null: any) can run now; the caller holds the lock
  const owner = PropertiesService.getScriptProperties().getProperty('OWNER_AGENT') || 'owner', ss = book_(), held = saveHeld_(ss.getSheetByName('Saves'), owner);
  if (held.all) return held.all;
  const hit = tabs ? tabs.filter(t => held.cellTabs[t] || held.tabs[t]) : Object.keys(held.cellTabs).concat(Object.keys(held.tabs));
  if (hit.length) return 'a save that stopped part way still has ' + hit[0] + ' open';
  for (const e of Object.keys(SAVE_TYPES)) { const spec = SAVE_TYPES[e]; if (tabs && tabs.indexOf(spec.tab) < 0) continue;
    const sh = ss.getSheetByName(spec.tab), c = sh && saveCols_(sh, spec, false); if (!c || sh.getLastRow() < 2) continue;
    if (sh.getRange(2, c.Agent, sh.getLastRow() - 1, 1).getValues().some(r => String(r[0]) && String(r[0]) !== owner)) return spec.tab + ' holds another agent’s records'; }
  return '';
}
const SAVE_MAINT = () => ({ ok: false, maint: true, reason: 'Down for a few minutes of maintenance.' });   // what a client sees: never the why
function saveRipple_() {
  if (saveMode_() === 'off') return ripple_();
  if (!saveInGate_ || saveBoundaryWhy_()) return;   // a broken boundary: the engine writes nothing (not even adoptions)
  if (saveOutsideHold_()) saveSweepIn_();   // what someone changed by hand is held first, so ripple_'s writes are never mistaken for theirs
  if (saveLegacyWhy_(null)) return;
  saveEngineWrites_(ripple_);
}
function saveEngineWrites_(fn) {   // the caller holds the lock (inside the gate): an older engine job's direct record writes, recorded as the engine's own
  if (!saveOutsideHold_()) return fn();
  const was = {}; saveRecordsIn_((e, t, rec) => { if (saveHash_(saveImage_(rec)) === rec.hash) was[e + '|' + rec.id] = saveImage_(rec).map(String); });
  try { return fn(); } finally {
    const log = saveLog_(), held = {};
    saveRecordsIn_((e, t, rec) => { const img = saveImage_(rec); if (saveHash_(img) === rec.hash) return;
      const before = was[e + '|' + rec.id], spec = SAVE_TYPES[e], ok = SAVE_ENGINE_FIELDS[e] || [];
      const mine = before && img.map(String).every((v, k) => v === before[k] || ok.indexOf(spec.fields[k]) >= 0);
      if (mine) saveAdopt_(null, log, e, t, rec, { actor: 'the engine (an older job)' });
      else { held[rec.agent] = held[rec.agent] || saveHeld_(log, rec.agent); saveHoldOutside_(log, e, rec, held[rec.agent]); } });
  }
}   // ripple_ writes record tabs: only when nothing anywhere is held
// The Office's two old record writes, through the save path while it is on: a listing's status, a seller's photo day.
function saveLegacyRecord_(entity, match, changes, label) {
  const owner = PropertiesService.getScriptProperties().getProperty('OWNER_AGENT') || 'owner', P = { id: owner + ':office', actor: 'office', agent: owner, by: 'office key', owner: true };
  const spec = SAVE_TYPES[entity], sh = saveTab_(spec, false), c = sh && saveCols_(sh, spec, false); if (!c) return { ok: false, reason: 'Run the one-time ID migration first. Nothing was saved.' };
  const rows = []; for (let r = 2; r <= sh.getLastRow(); r++) { const x = saveRow_(sh, c, r, spec); if (match(x)) rows.push(x); }
  if (!rows.length) return null;
  const hit = rows[rows.length - 1];   // as before: the last matching row (a relisted home's newer row)
  if (!hit.id) return { ok: false, reason: 'That row has no record ID yet; run the one-time ID migration first. Nothing was saved.' };
  if (hit.agent !== owner) return null;
  { const bw = saveBoundaryWhy_(); if (bw) return saveClosed_(P, bw, 'Nothing was saved.'); }
  const rec = saveAdopt_(P, saveLog_(), entity, { sh, c }, hit); if (rec.outside) return { ok: false, held: true, reason: SAVE_OUTSIDE_WHY + '. Nothing was saved.' };
  const r = saveRun_(P, { op: 'office-' + Utilities.getUuid().replace(/-/g, '').slice(0, 20), steps: [{ entity, id: rec.id, base: rec.revision, changes }], label }, true);
  return r.ok ? { ok: true, row: rec.row, receipt: r.receipt } : { ok: false, held: !!r.held, reason: r.reason || 'Not saved.' };
}
