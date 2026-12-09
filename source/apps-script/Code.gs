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
  'introduction':        { label: 'Introduction from a friend', needs: ['name', 'phone', 'email', 'question'] },   // someone introducing a friend: the receipt goes to them, never to the friend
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
const STUDIO_PUB_MOD_HEX = 'ad71631766a24aa6c3b64eb352bebd4c3990ddb8447216ab7f1f263c5011dd833c7b95fd5a89415ec26a3c4b73d84fce22719835a824ead0652794a9df2339983c3c0c0820622f97babd1b69e85972bb266b66648fdc6ba916803b8816c132fb6464db90241b2e74594b1d870b2b5e8f1c19dd60062aafc3bdaab073e6ce86976362087a6d8339305b9318c7604dde2f807a5deef949e6c0989646c6b0ec8ae7fea6e92724204876a34ec417b28270ebc6511bcc3ef630936a8853aef4a024f8eb9f39d2308dedc2c8fc4d9cc05a4d677189185114b7484530b002324e6b1bfdc969d5c2cc63c2ae54d113cccd33c358bfc6357e3d2815b7de6431ae3f081ec1';

function studioBytesToHex_(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

function studioSha256Hex_(str) {
  return studioBytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(str || ''), Utilities.Charset.UTF_8));
}

function studioModPow_(base, exp, mod) {
  let res = BigInt(1);
  base = base % mod;
  while (exp > BigInt(0)) {
    if (exp % BigInt(2) === BigInt(1)) res = (res * base) % mod;
    exp = exp / BigInt(2);
    base = (base * base) % mod;
  }
  return res;
}

function studioVerifyRsa_(msg, sigHex, modHex) {
  const sHex = String(sigHex || '').trim().toLowerCase();
  const mHex = String(modHex || STUDIO_PUB_MOD_HEX).trim().toLowerCase();
  if (!/^[0-9a-f]{512}$/.test(sHex) || !/^[0-9a-f]{512}$/.test(mHex)) return false;
  const mod = BigInt('0x' + mHex);
  const s = BigInt('0x' + sHex);
  if (s <= BigInt(0) || s >= mod) return false;
  const dec = studioModPow_(s, BigInt(65537), mod);
  let padded = dec.toString(16);
  while (padded.length < 512) padded = '0' + padded;
  const want = '0001' + new Array(203).join('ff') + '003031300d060960864801650304020105000420' + studioSha256Hex_(msg);
  if (padded.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= padded.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

function studioSigningPayload_(d) {
  const t = String(d.type || '');
  const ts = String(d.ts || '');
  const nonce = String(d.nonce || '');
  let bodyStr = '';
  if (t === 'studio-alert') bodyStr = String(d.recipient || '') + '|' + String(d.subject || '') + '|' + String(d.text || '');
  else if (t === 'studio-sync-since') bodyStr = String(d.sinceIso || '') + '|' + String(d.bridgeUrl || '') + '|' + (d.bridgeSecret ? studioSha256Hex_(d.bridgeSecret) : '');
  return t + '|' + ts + '|' + nonce + '|' + studioSha256Hex_(bodyStr);
}

function studioVerifyRequest_(d) {
  const ts = Number(d.ts || 0);
  const now = Date.now();
  if (!isFinite(ts) || Math.abs(now - ts) > 300000) return { ok: false, error: 'Stale or missing timestamp' };
  const nonce = String(d.nonce || '').trim();
  if (!/^[A-Za-z0-9_-]{12,80}$/.test(nonce)) return { ok: false, error: 'Invalid nonce' };
  const cache = CacheService.getScriptCache();
  const ck = 'stnonce:' + nonce;
  if (cache.get(ck)) return { ok: false, error: 'Replay detected' };
  const msg = studioSigningPayload_(d);
  if (!studioVerifyRsa_(msg, d.sig)) return { ok: false, error: 'Invalid RSA signature' };
  cache.put(ck, '1', 360);
  return { ok: true };
}

function studioAlertPost_(d) {
  const chk = studioVerifyRequest_(d);
  if (!chk.ok) return { ok: false, status: 403, error: chk.error };
  const reqEmail = String(d.recipient || '').trim().toLowerCase();
  const me = String(AGENT_EMAIL || '').trim().toLowerCase();
  if (!reqEmail || !me || reqEmail !== me) {
    return { ok: false, status: 403, error: 'Apps Script mailer may only deliver to configured agent email' };
  }
  const subject = clean_(d.subject || 'Office Alert', 200);
  const text = String(d.text || '').slice(0, 8000);
  const htmlBody = shell_('<p style="margin:0 0 6px;font:12px Arial;letter-spacing:.18em;color:#8C6A43;text-transform:uppercase">Listing Studio &amp; Office</p><h1 style="font:400 24px/1.2 Georgia,serif;margin:0 0 14px">' + esc_(subject) + '</h1><pre style="white-space:pre-wrap;font:15px/1.6 Arial;margin:0">' + esc_(text) + '</pre>');
  GmailApp.sendEmail(AGENT_EMAIL, subject, text, { htmlBody: htmlBody, name: 'Ranch Office' });
  return { ok: true, delivered: true, provider: 'apps_script_gmail', recipient: AGENT_EMAIL, at: new Date().toISOString() };
}

function studioSyncSincePost_(d) {
  const chk = studioVerifyRequest_(d);
  if (!chk.ok) return { ok: false, status: 403, error: chk.error };
  if (d.bridgeUrl && d.bridgeSecret && /^https:\/\//.test(String(d.bridgeUrl))) {
    const props = PropertiesService.getScriptProperties();
    props.setProperty('STUDIO_BRIDGE_URL', String(d.bridgeUrl).trim());
    props.setProperty('STUDIO_BRIDGE_SECRET', String(d.bridgeSecret).trim());
  }
  const sinceMs = d.sinceIso ? Date.parse(String(d.sinceIso)) : (Date.now() - 86400 * 1000);
  const events = [];
  const rowTs = (val) => {
    if (val instanceof Date) return val.getTime();
    const s = String(val || '').trim();
    if (!s) return 0;
    const ms = Date.parse(s);
    if (isFinite(ms)) return ms;
    const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(s);
    if (m) return Date.parse(m[1] + 'T' + m[2] + ':00-08:00') || 0;
    return 0;
  };
  const getRows = (name) => {
    const sh = book_().getSheetByName(name);
    return sh ? sh.getDataRange().getValues().slice(1) : [];
  };
  getRows('Leads').forEach((r, idx) => {
    const t = rowTs(r[0]);
    if (!t || t < sinceMs) return;
    events.push({
      event_kind: 'lead',
      legacy_source_key: 'sheet-sync:lead:' + (idx + 2) + ':' + t,
      listing_hint: String(r[6] || r[7] || ''),
      notified_by_legacy: true,
      payload: { raw_type: String(r[1] || 'Inquiry'), name: String(r[2] || ''), phone: String(r[3] || ''), email: String(r[4] || ''), details: String(r[5] || ''), home_label: String(r[6] || ''), page: String(r[7] || ''), came_from: String(r[8] || ''), status: String(r[9] || 'New'), received_at: new Date(t).toISOString() }
    });
  });
  getRows('To do').forEach((r, idx) => {
    const t = rowTs(r[0]);
    if (!t || t < sinceMs) return;
    events.push({
      event_kind: 'task',
      legacy_source_key: 'sheet-sync:todo:' + String(r[4] || (idx + 2) + ':' + t),
      listing_hint: String(r[2] || ''),
      notified_by_legacy: false,
      payload: { job: String(r[1] || 'tc'), address: String(r[2] || ''), why: String(r[3] || ''), ref: String(r[4] || ''), status: String(r[5] || 'Open'), note: String(r[7] || ''), queued_at: new Date(t).toISOString() }
    });
  });
  getRows('Seller updates').forEach((r, idx) => {
    const t = rowTs(r[0]);
    if (!t || t < sinceMs) return;
    events.push({
      event_kind: 'seller_update',
      legacy_source_key: 'sheet-sync:upd:' + (idx + 2) + ':' + t,
      listing_hint: String(r[1] || ''),
      notified_by_legacy: true,
      payload: { title: String(r[2] || 'Update'), body: String(r[3] || ''), author: String(r[4] || ''), source_date: new Date(t).toISOString() }
    });
  });
  getRows('Seller questions').forEach((r, idx) => {
    const t = rowTs(r[0]);
    if (!t || t < sinceMs) return;
    events.push({
      event_kind: 'seller_question',
      legacy_source_key: 'sheet-sync:q:' + (idx + 2) + ':' + t,
      listing_hint: String(r[2] || ''),
      notified_by_legacy: true,
      payload: { question: String(r[4] || ''), answer: String(r[6] || '') }
    });
  });
  getRows('Seller check-ins').forEach((r, idx) => {
    const t = rowTs(r[0]);
    if (!t || t < sinceMs) return;
    events.push({
      event_kind: 'seller_checkin',
      legacy_source_key: 'sheet-sync:ci:' + (idx + 2) + ':' + t,
      listing_hint: String(r[2] || ''),
      notified_by_legacy: true,
      payload: { stage: String(r[3] || ''), score: String(r[4] || ''), words: String(r[5] || ''), occurred_at: new Date(t).toISOString() }
    });
  });
  return { ok: true, sinceIso: new Date(sinceMs).toISOString(), count: events.length, events: events, bridgeConfigured: !!PropertiesService.getScriptProperties().getProperty('STUDIO_BRIDGE_SECRET'), at: new Date().toISOString() };
}

function bridgeHmacHex_(bodyStr, secret) {
  return studioBytesToHex_(Utilities.computeHmacSha256Signature(String(bodyStr || ''), String(secret || ''), Utilities.Charset.UTF_8));
}

const BRIDGE_RETRY_HEADERS = ['Queued', 'Event kind', 'Source key', 'Attempts', 'Last error', 'Payload json', 'Status'];

function bridgeSendDirect_(url, secret, bodyStr) {
  const sig = bridgeHmacHex_(bodyStr, secret);
  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'X-Legacy-Signature': 'sha256=' + sig },
    payload: bodyStr,
    muteHttpExceptions: true
  });
  const code = res.getResponseCode();
  if (code < 200 || code >= 300) throw new Error('HTTP ' + code + ': ' + String(res.getContentText() || '').slice(0, 120));
  return true;
}

function bridgeEmit_(ev) {
  try {
    const props = PropertiesService.getScriptProperties();
    const url = String(props.getProperty('STUDIO_BRIDGE_URL') || '').trim();
    const secret = String(props.getProperty('STUDIO_BRIDGE_SECRET') || '').trim();
    const bodyStr = JSON.stringify(ev);
    if (!url || !secret) {
      tab_('Bridge retry', BRIDGE_RETRY_HEADERS).appendRow([new Date(), String(ev.event_kind || ''), String(ev.legacy_source_key || ''), 0, 'Bridge secret not configured', bodyStr, 'Pending']);
      return false;
    }
    try {
      return bridgeSendDirect_(url, secret, bodyStr);
    } catch (err) {
      tab_('Bridge retry', BRIDGE_RETRY_HEADERS).appendRow([new Date(), String(ev.event_kind || ''), String(ev.legacy_source_key || ''), 1, String(err && err.message || err).slice(0, 200), bodyStr, 'Pending']);
      return false;
    }
  } catch (outerErr) {
    console.error('bridgeEmit_:', outerErr);
    return false;
  }
}

function bridgeRetryFlush_() {
  try {
    const props = PropertiesService.getScriptProperties();
    const url = String(props.getProperty('STUDIO_BRIDGE_URL') || '').trim();
    const secret = String(props.getProperty('STUDIO_BRIDGE_SECRET') || '').trim();
    if (!url || !secret) return 0;
    const ss = book_();
    const sh = ss.getSheetByName('Bridge retry');
    if (!sh || sh.getLastRow() < 2) return 0;
    const rows = sh.getDataRange().getValues();
    let sent = 0;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][6] || '') !== 'Pending') continue;
      const attempts = Number(rows[i][3] || 0);
      if (attempts >= 8) continue;
      try {
        bridgeSendDirect_(url, secret, String(rows[i][5] || '{}'));
        sh.getRange(i + 1, 7).setValue('Sent');
        sent++;
      } catch (err) {
        sh.getRange(i + 1, 4).setValue(attempts + 1);
        sh.getRange(i + 1, 5).setValue(String(err && err.message || err).slice(0, 200));
      }
    }
    return sent;
  } catch (e) {
    console.error('bridgeRetryFlush_:', e);
    return 0;
  }
}

function doPost_(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, reason: 'Bad request' }); }
  const type = String(d.type || '');
  if (type === 'studio-alert') return out_(studioAlertPost_(d));
  if (type === 'studio-sync-since') return out_(studioSyncSincePost_(d));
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
    { const c = CacheService.getScriptCache(), n = Number(c.get('checkRows') || 0); if (n > 300) return out_({ ok: true, saved: 0, throttled: true }); c.put('checkRows', String(n + rows.length), 3600); }   // a flood can't fill the Checks tab (or make the engine read the Sheet)
    let engine, why = '';   // A5: the web app answers even when the 15-minute timer has stopped, so the nightly check can see a stale heartbeat. The reply is one word, never the detail
    if (rows.length) { try { why = engineProblem_(); engine = why ? 'stale' : 'ok'; } catch (e) { engine = 'unknown'; console.log('engine heartbeat check: ' + e); } }   // an empty post never opens the Sheet
    if (why) { const c = CacheService.getScriptCache(); if (!c.get('engineFlagged')) { c.put('engineFlagged', '1', 21600); rows.push([Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd HH:mm'), 'Engine', '', 'Problem', clean_(why, 200)]); } }   // one Checks row per 6 hours (the cache's longest hold), however often this is called
    if (rows.length) { const sh = tab_('Checks', ['When', 'Site', 'URL', 'Result', 'Detail']); sh.getRange(sh.getLastRow() + 1, 1, rows.length, 5).setValues(rows); }
    return out_({ ok: true, saved: rows.length, engine: engine });
  }
  if (d.website) return out_({ ok: true });               // hidden field: bots only
  if (/^buyer-(answer|home|take|pass)$/.test(type)) return out_(buyerPost_(type, d));
  if (type === 'seller-prep') return out_(sellerPrep_(d));
  if (type === 'seller-facts') return out_(sellerFacts_(d));
  if (type === 'seller-checkin') {                         // "How are we doing?" from the portal: private to Chris, feeds the weekly review
    const sel = sellerAuth_(d.code); if (!sel) return out_({ ok: false, reason: 'Please sign in again.' });
    const score = Math.max(1, Math.min(5, Number(d.score) || 0)) || '';
    tab_('Seller check-ins', CHECKIN_HEADERS).appendRow([new Date(), sel.code, sel.home, clean_(d.stage, 40), score, clean_(d.words, 1000)]);
    const hasCheckinAlert = !!((score && score <= 3) || clean_(d.words, 1000));
    if (hasCheckinAlert) try { GmailApp.sendEmail(AGENT_EMAIL, 'Your sellers checked in \u00b7 ' + sel.home + (score ? ' \u00b7 ' + score + ' of 5' : ''), (score ? 'Score: ' + score + ' of 5\n' : '') + (clean_(d.words, 1000) || ''), { name: 'Ranch seller portal' }); } catch (e) { }   // a worried seller can't wait for the weekly review
    bridgeEmit_({
      event_kind: 'seller_checkin',
      legacy_source_key: 'gas-checkin:' + sel.code + ':' + Date.now(),
      listing_hint: sel.home,
      notified_by_legacy: hasCheckinAlert,
      payload: { code: sel.code, stage: clean_(d.stage, 40), score: score, words: clean_(d.words, 1000), occurred_at: new Date().toISOString() }
    });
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
    const msgKey = 'gas-smsg:' + sel.code + ':' + Date.now();
    bridgeEmit_({ event_kind: 'seller_question', legacy_source_key: msgKey, listing_hint: sel.home, notified_by_legacy: true, payload: { question: v.question } });
    return out_({ ok: true });
  }
  if (v.phone.replace(/\D/g, '').length < 10) return out_({ ok: false, reason: 'Please add a phone number with area code.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email)) return out_({ ok: false, reason: 'Please add a valid email.' });

  // a guest who already signed in and changes anything (details, Unlisted, value report): fix their row, don't add a new one
  if (type === 'open-house' && d.update) { const u = openHouseUpdate_(v, d); if (u) return out_(u); }

  // the same person pressing twice within two minutes counts once
  const cache = CacheService.getScriptCache(), key = 'dup:' + type + ':' + v.email + (type === 'question' || type === 'introduction' ? ':' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, v.question)).slice(0, 12) : '');   // two different questions or introductions both count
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

  let legacyNotified = false;
  try { notifyAgent_(type, t.label, v); legacyNotified = true; } catch (err) { console.error('agent email', err); }
  try { if (type === 'open-house') queueConfirm_(type, v); else confirm_(type, v); } catch (err) { console.error('confirmation', err); }
  const leadKey = 'gas-lead:' + type + ':' + studioSha256Hex_(v.email + '|' + v.listing + '|' + v.source + '|' + Math.floor(Date.now() / 120000)).slice(0, 24);
  bridgeEmit_({
    event_kind: 'lead',
    legacy_source_key: leadKey,
    listing_hint: v.listing || v.page,
    notified_by_legacy: legacyNotified,
    payload: { raw_type: t.label, name: v.name, phone: v.phone, email: v.email, details: details_(type, v), page: v.page, came_from: v.source, status: 'New', received_at: new Date().toISOString() }
  });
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
  const ss = book_(), vals = n => { const sh = ss.getSheetByName(n); return sh ? recHide_(ss, n, sh.getDataRange().getValues()).slice(1) : []; };   // R6: held records left alone
  const row = vals('Listings').filter(r => !/removed/i.test(String(r[3] || '')) && String(r[5] || '').replace(/\/+$/, '').split('/').pop().replace(/\.html$/i, '').toLowerCase() === page).pop();
  let stage = 'live', label = '';
  if (row) { const k = homeKey_(row[0]), st = String(row[3] || ''), all = (recIdentity_(vals('Listings'))[k] || {}).all || [], me = recHomes_([row])[0], h = (x => x && x.c.length ? x : null)(me && recSame_(all, me)), tag = recTag_(row),
      mine = (s, tg, when) => { const o = !!h && homeKey_(s) === k ? recOwner_(all, String(s || ''), tg || '') : {}; return o.h === h && o.tag === tag && (!!tg || !recBefore_(h, tag, when)); };   // R6: only rows bound to this page's own listing (never a neighbor's, or an earlier listing's of this home)
    const acc = vals('Offers').some(r => mine(r[1], recTagIn_(r[REC_TABS.Offers.bind - 1]), r[0]) && /accept|mutual|pending|under contract/i.test(String(r[9] || '')) && !/not accepted|unaccepted/i.test(String(r[9] || '')));
    const d = vals('Deals').filter(r => mine(r[1], recTagIn_(r.join(' ')), recDealDay_(r))).pop(), ds = d ? String(d[3] || '') : '';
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
  { const l = LockService.getScriptLock(); if (l.tryLock(20000)) { try { recSettle_(); } catch (e) { console.log('recSettle_: ' + e); } finally { l.releaseLock(); } } }   // R6: saves that stopped part way finish before the queue reads them
  try { watch_(); heartbeat_('Engine (watch)', 'ok'); } catch (e) { console.log('watch: ' + e); heartbeat_('Engine (watch)', 'error: ' + e); }   // A5: the urgent watch alarms when this row is over 60 minutes old
  try { titleWatch_(); } catch (e) { console.log('title: ' + e); }
  try { sendFollowerNotices_(); } catch (e) { console.log('notices: ' + e); }
  try { ohReminders_(); } catch (e) { console.log('oh reminders: ' + e); }
  try { dealContactsWatch_(); } catch (e) { console.log('contacts: ' + e); }
  try { draftLinks_(); } catch (e) { console.log('draft links: ' + e); }
  { const l = LockService.getScriptLock(); if (l.tryLock(20000)) { try { ripple_(); } catch (e) { console.log('ripple: ' + e); } finally { l.releaseLock(); } } }   // never two at once (freshen_ takes the same lock)
  try { neighborsTick_(); } catch (e) { console.log('neighbors: ' + e); }
}

/* ---------- Rainier Real Estate Photography (HD Photo Hub): orders and finished photos, from email ---------- */
const SHOOT_HEADERS = ['Key', 'Address', 'Status', 'Order', 'Package', 'Total', 'Ordered', 'Ready', 'Download page', 'Photos', 'Updated', 'Appointment', 'City', 'Booking'];   // M: the city of the booking in L (Rainier's booking email, or typed by Chris); photo day needs it. N: which booking that is (Rainier's order number and booking email), so M is never carried to another booking
const SHOOT_PHOTO_HEADERS = ['Key', 'Address', 'N', 'Title', 'Original'];
const RAINIER = 'https://view.rainierrephoto.com';
function parseDownloadPage_(html) { // owner-preview page (/h/<id>) embeds every file as JSON; photos are media type 1
  const out = [], re = /"nMediaTypeID":(\d+),"sMediaName":"([^"]*)","sOrigMediaKey":"([^"]+)"[^{}]*?"sExtension":"([a-z0-9]+)"/gi; let m;
  while ((m = re.exec(html))) if (m[1] === '1') out.push({ title: m[2], url: 'https://media.hd.pics/' + m[3] + '.' + m[4] });
  return out;
}
/* Heartbeats (A5): one row per job, overwritten on every run (never appended twice), so a stopped engine shows as an old time.
   The urgent-watch task alerts Chris when "Engine (watch)" is over 60 minutes old; the nightly site check flags it too.
   A heartbeat problem never stops the job it reports on. */
const HEARTBEAT_HEADERS = ['Name', 'Last run', 'Note', 'Last ok'];
function heartbeat_(name, note) {   // an error run keeps the Last ok time it had
  try {
    const sh = tab_('Heartbeats', HEARTBEAT_HEADERS), i = sh.getDataRange().getValues().findIndex((r, j) => j > 0 && String(r[0]) === name), now = new Date(), ok = note === 'ok';
    sh.getRange(i > 0 ? i + 1 : sh.getLastRow() + 1, 1, 1, ok ? 4 : 3).setValues([[name, now, clean_(note, 120)].concat(ok ? [now] : [])]);
  } catch (e) { console.log('heartbeat: ' + e); }
}
function heartbeatAge_(name) {   // { min since the last ok run (Infinity if none), note } for the job's row, or null when it has never written one
  const sh = book_().getSheetByName('Heartbeats'), r = sh ? sh.getDataRange().getValues().slice(1).filter(x => String(x[0]) === name)[0] : null; if (!r) return null;
  const t = r[3] instanceof Date ? r[3].getTime() : Date.parse(r[3]);
  return { min: isFinite(t) ? Math.floor((Date.now() - t) / 60000) : Infinity, note: String(r[2] || '') };
}
function engineProblem_() {   // '' when the 15-minute watch had an ok run within the hour (one failed run alone is not an alarm)
  const h = heartbeatAge_('Engine (watch)'), err = /^error/i.test(h ? h.note : '') ? ' (last run: ' + h.note + ')' : '';
  return !h ? 'The 15-minute engine watch has never written its heartbeat' : h.min <= 60 ? ''
    : (isFinite(h.min) ? 'The 15-minute engine watch last ran ok ' + h.min + ' minutes ago' : 'The 15-minute engine watch has no ok run on record') + err;
}
/* ---------------- the watcher: free checks every 15 minutes; Claude only runs when the "To do" tab has work ----------------
   (Chris, Nov 26, 2026: "Is there a better way to do this where we don't eat up usage?") The hourly Claude task reads this tab
   first and stops at once when nothing is waiting. Jobs: launch | tc | social | marketing | seller-question. Ref keeps each event to one row. */
const TODO_HEADERS = ['When', 'Job', 'Address', 'Why', 'Ref', 'Status', 'Done at', 'Note'];
function todo_(job, address, why, ref, seen) {
  const key = job + '|' + ref; if (seen[key]) return; seen[key] = 1;
  tab_('To do', TODO_HEADERS).appendRow([Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd HH:mm'), job, address || '', clean_(why, 200), key, seen._seed ? 'Before the switch' : '', '', '']);
  if (!seen._seed) {
    bridgeEmit_({
      event_kind: 'task',
      legacy_source_key: 'gas-todo:' + key,
      listing_hint: address || '',
      notified_by_legacy: false,
      payload: { job: job, address: address || '', why: clean_(why, 200), ref: key, status: 'Open', queued_at: new Date().toISOString() }
    });
  }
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
  const ss = book_(), get = n => { const sh = ss.getSheetByName(n); return sh ? recHide_(ss, n, sh.getDataRange().getValues()) : []; };   // R6: a save still in flight, or a conflict, is left alone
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
  bridgeRetryFlush_();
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
  const ss = book_(), get = n => { const sh = ss.getSheetByName(n); return sh ? recHide_(ss, n, sh.getDataRange().getValues()) : []; };   // R6: a save in flight or a conflict is left alone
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
function syncPhotos() {   // Rainier's emails are read first, with no lock; then one sync at a time reads and writes the Sheet, so a row is never worked out by two runs at once
  const at = Date.now(), ev = photoEvents_(), p = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) { console.log('syncPhotos: another run holds the lock, so this one waits for the next'); return; }
  try { if (Number(p.getProperty('photoSyncRead') || 0) > at) { console.log('syncPhotos: a run that read Rainier\u2019s emails later has already written them'); return; }   // never older emails over newer
    p.setProperty('photoSyncRead', String(at)); syncPhotos_(ev); } finally { lock.releaseLock(); }
}
function photoEvents_() {
  const ADDR = /(\d+ [^,|]*?\b(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ct|Court|Pl|Place|Ln|Lane|Way|Blvd|Loop|Cir|Circle|Ter|Hwy|Pkwy)\b\.?(?: (?:[NSEW]{1,2}\b|(?:North|South|East|West)(?:east|west)?(?=,)))?(?:,? #\S+|,? (?:Unit|Apt) ?\S+)?),? ([A-Za-z .]+), (?:WA|Washington) (\d{5})/i;   // a spelled-out direction only before a comma, so "North Bend" stays a city
  const msgs = []; GmailApp.search('from:rainierrephoto.com newer_than:45d', 0, 60).forEach(t => t.getMessages().forEach(m => msgs.push(m)));
  msgs.sort((a, b) => a.getDate() - b.getDate());
  // 1. What each Rainier email says. Every sync reads all 45 days again, so what a row ends up saying is worked out from all of them (step 2), never from one email at a time.
  return msgs.map(m => {
    const subj = m.getSubject().replace(/\s+/g, ' '), body = m.getPlainBody(), when = Utilities.formatDate(m.getDate(), 'America/Los_Angeles', 'yyyy-MM-dd');
    const id = (/\/(?:m|d|h)\/([A-F0-9]{32})/i.exec(m.getBody()) || [])[1] || '';
    const o = /Order #\s*(\d+)/i.exec(subj);
    if (/thank you for your order/i.test(subj) && o) {
      const flat = body.replace(/\s+/g, ' ');
      const after = flat.slice(flat.indexOf('PROJECT DETAILS'));
      const am = ADDR.exec(after.replace(/^PROJECT DETAILS\s+[^@]*@\S+\s+/, ''));
      const addr = am ? am[1].trim() : '';
      console.log('order ' + o[1] + ' address: ' + (addr || 'NOT FOUND'));
      if (!addr) return null;
      const pkg = ((/Packages\s+(.+?)\s+\$[\d,]+\.\d\d/.exec(flat) || [])[1] || '').replace(/\s*\*\s*/g, ' \u00b7 ').replace(/^\u00b7\s*/, '').trim();
      const total = (/(?<!SUB-)TOTAL\s*\|?\s*(\$[\d,]+\.\d\d)/.exec(flat) || [])[1] || '';
      const full = addr + ', ' + am[2].trim() + ', WA ' + am[3];   // the city Rainier names: it tells two homes on one street apart
      return { kind: 'order', key: homeKey_(addr), addr: full, order: o[1], pkg, total, when, id };
    }
    const appt = /^Appointment Confirmation for (.+)$/i.exec(subj);   // Rainier's booking email: the shoot day and time
    if (appt) {
      const at = /Appointment Date\s*(?:&|&amp;|and)\s*Time\s*([A-Za-z]+,\s+[A-Za-z]+\s+\d{1,2},\s+\d{4}\s*@\s*\d{1,2}:\d{2}\s*[ap]m)/i.exec(body.replace(/\s+/g, ' '));
      if (!at) return null;
      let addr = appt[1].trim(); const num = (addr.match(/^\d+/) || [])[0];   // the city, from the subject or else this street address where the email's own text names it
      if (num && !photoCity_(addr)) { const flat = body.replace(/\s+/g, ' '), g = new RegExp('\\b' + num + '\\b', 'g'); let n; while ((n = g.exec(flat))) { const y = new RegExp(ADDR.source, 'iy'); y.lastIndex = n.index; const b = y.exec(flat); if (b && photoStreet_(b[1]) === photoStreet_(addr)) { addr = photoStreetLine_(addr) + ', ' + b[2].trim() + ', WA ' + b[3]; break; } } }
      return { kind: 'appt', key: homeKey_(addr), addr, appt: at[1].replace(/\s+/g, ' '), when, mid: String(m.getId()) };   // mid: this booking email, which never changes
    }
    const ready = /^(.*?)\s+is ready!?$/i.exec(subj);
    if (ready && id) return { kind: 'ready', key: homeKey_(ready[1].trim()), addr: ready[1].trim(), when, id };
    return null;
  }).filter(e => e && e.key);
}
function syncPhotos_(ev) {
  const shoots = tab_('Photo shoots', SHOOT_HEADERS), pics = tab_('Shoot photos', SHOOT_PHOTO_HEADERS);
  const sv = shoots.getDataRange().getValues(), row = {}; sv.slice(1).forEach((r, i) => { row[r[0]] = i + 2; });
  const stamp = Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd HH:mm');
  const put = (key, vals) => { // vals: {col index: value}; creates the row if needed
    let r = row[key]; if (!r) { const f = fin[key] || {}, id = fin[key] ? ident(f) : { m: '', n: '' };   // a new row is made whole in one write: its home (address with city), time, city and booking come first, its facts after
      shoots.appendRow([key, f.full || f.addr || vals[1] || ''].concat(Array(8).fill(''), [stamp, f.L || '', id.m, id.n])); r = row[key] = shoots.getLastRow(); vals = Object.assign({}, vals, { 1: '' }); }
    Object.keys(vals).forEach(c => { if (vals[c] !== '' && vals[c] != null) shoots.getRange(r, Number(c) + 1).setValue(vals[c]); });
    shoots.getRange(r, 11).setValue(stamp); return r;
  };
  // 2. Per row, the home and booking the emails add up to: an email for another street or another named city is another home's, and everything before it (its time, order, photos) is that other home's.
  //    The City column (M) is the city of the booking in Appointment (L): only what Rainier's booking email names, or what Chris types there. Booking (N) says which booking that is (order number and
  //    booking email): Chris's city is kept only while N is exactly the same, so a new order or a new booking email, even for the same time, needs it again.
  const norm = v => String(v || '').replace(/\s+/g, ' ').trim(), fin = {}, readies = [], D = id => RAINIER + '/d/' + id;
  const pv = pics.getLastRow() > 1 ? pics.getRange(2, 1, pics.getLastRow() - 1, 2).getValues() : [];
  const listed = {}; pv.forEach(p => { listed[String(p[0])] = 1; });
  const fits = (h, c) => { const hc = photoCity_(h.addr); return !c || !hc || hc === c; };   // a booking can be a home in city c: it names c, or no city (as a booking naming this street and no city is taken by a row at it); one that went with a home by proof, not its written street, also needs that home's city
  const sameHome = (a, b) => !!(a && b && photoSameStreet_(a.st, b.st) && !(a.c && b.c && a.c !== b.c));
  ev.forEach(e => {
    const r0 = sv[(row[e.key] || 0) - 1]; let f = fin[e.key];
    if (!f) { const n0 = r0 ? norm(r0[13]) : '', p = /^o:(\S*) a:(\S*)$/.exec(n0) || [], h0 = r0 ? { st: photoStreet_(r0[1]), c: photoCity_(r0[1]) || photoCityName_(r0[12]) } : null;   // the home: its address's city first (City, M, is the booking's)
      f = fin[e.key] = { h0, home: h0 && { st: h0.st, c: h0.c }, L: r0 ? norm(r0[11]) : '', L0: r0 ? norm(r0[11]) : '', M0: r0 ? String(r0[12] || '') : '', Lc: null, N0: n0, oid: p[1] || '', aid: p[2] || '', aid0: p[2] || '', appts: [], I0: r0 ? String(r0[8] || '') : '', addr: '', ready: null, D0: r0 ? String(r0[3] || '') : '', lastOrder: null, seg: 0, links: {}, nb: false, full: '', readies: [], med: !!(r0 && (String(r0[7] || '') || String(r0[8] || '') || String(r0[9] || ''))) }; }
    const st = photoStreet_(e.addr), c = photoCity_(e.addr), loose = f.home && photoSameStreet_(st, f.home.st);   // "4242 Practice Ln" may be "4242 Practice Ln E", or another home
    const proven = e.kind === 'appt' ? !!(f.home && !f.seg && ((e.mid && e.mid === f.aid0) || (f.h0 && st === f.h0.st)))   // a booking email: the one the row's Booking already names, or one for the street the row's address says (as Chris wrote it, or set it to match)
      : e.kind === 'order' && f.home && ((e.id ? !!(f.links[e.id] || (!f.seg && f.I0 === D(e.id)))   // an order with a delivery link: only a link this row already has
      : !!((f.oid && String(e.order) === f.oid) || (!f.seg && f.D0 && String(e.order) === f.D0)))   // one with no link: the order number the row already has
      || (!f.seg && !f.D0 && !f.lastOrder && !f.med && !listed[e.key] && !f.appts.some(h => h.held && photoStreet_(h.addr) === st && fits(h, c))));   // or the first order for a row that holds only its booking (no order, link, photos or count yet): nothing of another home's can come with it
    const maybe = f.home && (st === f.home.st || (loose && proven));   // an email with the street written with or without a direction is this home only when it's proven; otherwise an order is another home (cleared and rebound), and a booking email is held (below)
    const fuller = () => { if (maybe && proven && e.kind === 'order' && st.length > f.home.st.length) { f.home.st = st; if (c) f.addr = e.addr; } };   // the same home: its fuller street from now on, so "Ln W" after "Ln E" is another home
    if (e.kind === 'ready') {   // a "ready" email never takes a row over or moves it; one for another home is ignored, and one that names no city is taken only through a verified link (step 2b)
      e.c = c; e.st = st; e.seg = f.seg; readies.push(e);
      if (f.home && loose && !(c && f.home.c && c !== f.home.c)) f.readies.push(e);   // checked in step 2b (city and exact street, or its link)
      else if (!f.home && c) { f.home = { st, c }; f.addr = f.full = e.addr; f.readies.push(e); }
      return; }
    if (e.kind === 'appt' && f.home && loose && !maybe && !(c && f.home.c && c !== f.home.c)) { e.seg = f.seg; e.held = true; e.home = f.home; f.appts.push(e); return; }   // a booking for "Ln E" on a row at "Ln" (or the other way round) may be another home's: never put on the row; it goes with that home if an order shows it, and otherwise waits for Chris
    const other = !f.home || !maybe || (c && f.home.c && c !== f.home.c); if (!other) fuller();
    if (other) { if (f.home) { if (!f.seg) f.first = { st: f.home.st, c: f.home.c }; f.L = ''; f.Lc = ''; f.oid = ''; f.aid = ''; f.lastOrder = null; f.seg++; f.links = {}; f.nb = true; f.full = ''; } f.home = { st, c }; f.addr = e.addr; f.readies = [];
      const was = f.appts.filter(h => h.seg < f.seg && (h.held && !h.byCity ? photoStreet_(h.addr) === st && fits(h, c) : h.home.st === st && fits(h, c) && (photoStreet_(h.addr) === st || photoCity_(h.addr) || !c || !h.home.c || h.home.c === c))), ap = was[was.length - 1]; was.forEach(h => { h.held = false; h.home = f.home; }); if (ap) { f.L = ap.appt; f.Lc = photoCity_(ap.addr) ? photoCityText_(ap.addr) : ''; f.aid = ap.mid || ''; ap.held = false; f.lastAppt = ap; } }   // the latest booking email for this very home (held, or put on before another home took the row) goes with it   // another home from here on: nothing before this email is its
    else if (c && !f.home.c && st === f.home.st) { f.home.c = c; f.addr = e.addr; const la = f.lastAppt, lc = la && photoCity_(la.addr); if (lc && lc !== c) { f.L = ''; f.Lc = ''; f.aid = ''; la.held = true; la.byCity = c; f.lastAppt = null; } if (!f.seg && f.h0 && !f.h0.c && f.med) f.amb = true; }   // a row with photos or a link from a home whose city was never known: whose they were can't be told now; a booking on it naming another city is held off it
    e.seg = f.seg; if (c && st === f.home.st) f.full = e.addr;   // this home written out with its city, for its photo list
    if (e.kind === 'order') { f.nb = true; f.lastOrder = f.oid = String(e.order); if (e.id) f.links[e.id] = 1; (f.orders = f.orders || {})[f.oid] = f.seg; }   // Rainier's order email links the delivery page its photos arrive on
    if (e.kind === 'appt') { f.lastAppt = e; e.home = f.home; f.appts.push(e); f.nb = true; f.L = e.appt; f.Lc = c ? photoCityText_(e.addr) : ''; f.aid = e.mid || ''; if (!other && st === f.home.st && (c || !f.home.c)) f.addr = e.addr; } });   // a booking email naming no city never takes the city off the row's address
  Object.keys(fin).forEach(key => { const f = fin[key]; if (!f.home) return;   // a booking held while the row was another spelling of its street, when the row's home ended on that very street (its own order proved it): it's this home's after all, if no later booking was put on
    const now = f.appts.filter(h => h.held && h.seg === f.seg && photoStreet_(h.addr) === f.home.st && !(f.home.c && photoCity_(h.addr) && photoCity_(h.addr) !== f.home.c)), ap = now[now.length - 1]; now.forEach(h => { h.held = false; });
    if (ap && (!f.lastAppt || ev.indexOf(ap) > ev.indexOf(f.lastAppt))) { const c = photoCity_(ap.addr); f.L = ap.appt; f.Lc = c ? photoCityText_(ap.addr) : ''; f.aid = ap.mid || ''; f.nb = true; f.lastAppt = ap; } });
  // 2b. Whose photos: a "ready" email is this row's only when it names this street and city, or its delivery link is this booking's own (its order email's link, or the link already on the row for this same home)
  Object.keys(fin).forEach(key => { const f = fin[key]; const linked = !f.seg && !!f.I0 && Object.keys(f.links).some(id => D(id) === f.I0), mine0 = linked || (!f.seg && !!f.D0 && !!f.orders && f.orders[f.D0] === 0);   // this run's own order links the delivery on the row, or is the order on it
    if (f.amb && linked) f.amb = false; f.mine0 = mine0;   // photos are ruled its own only through their delivery link; the order number alone keeps only status and order facts   // its own order links the very delivery on the row: the same home after all
    const was = f.first || f.h0, same0 = sameHome(was, f.home) && !(f.seg && was && was.st !== f.home.st) && !f.amb;   // the row's home as this sync found it (with any city its own emails added) against the home it ends with
    f.moved = !!(f.h0 && f.home && !same0);
    const ok = f.readies.filter(e => (e.c && e.c === f.home.c && e.st === f.home.st) || f.links[e.id] || (same0 && f.I0 === D(e.id)));
    ok.forEach(e => { e.ok = 1; }); f.ready = ok.pop() || null; });   // the latest that is verified
  const held = readies.filter(e => !e.ok && !readies.some(x => x.ok && x.id === e.id));   // "ready" emails no row takes: Chris sees them, once each, rather than nowhere
  if (held.length) { const wt = tab_('What happened', WHAT_HEADERS), had = {}; wt.getDataRange().getValues().forEach(r => { had[String(r[3])] = 1; });
    held.forEach(e => { const u = D(e.id); if (had[u]) return; had[u] = 1; console.log('photos for ' + e.addr + ' not taken: no city and no link to a booking (' + e.key + ')'); wt.appendRow(["'" + Utilities.formatDate(new Date(), 'America/Los_Angeles', "yyyy-MM-dd'T'HH:mm"), e.addr, 'Photos ready from Rainier for \u201c' + e.addr + '\u201d aren\u2019t on the Photo shoots tab: I can\u2019t match them to the booking a row holds now. Check that email before using them.', u, 'Photo sync']); }); }   // under syncPhotos' lock
  Object.keys(fin).forEach(key => { const hb = fin[key].appts.filter(e => e.held); if (!hb.length) return;   // booking emails held off a row: Chris sees each once, and nothing of theirs is on the row
    const wt = tab_('What happened', WHAT_HEADERS), had = {}; wt.getDataRange().getValues().forEach(r => { had[String(r[3])] = 1; });
    hb.forEach(e => { const tag = 'booking held: ' + key + ' ' + (e.mid || e.appt); if (had[tag]) return; had[tag] = 1; console.log('booking for ' + e.addr + ' held off row ' + key);
      wt.appendRow(["'" + Utilities.formatDate(new Date(), 'America/Los_Angeles', "yyyy-MM-dd'T'HH:mm"), e.addr, 'Rainier booked ' + e.appt + ' for \u201c' + e.addr + '\u201d, which ' + (e.byCity ? 'names another city than Rainier\u2019s order for Photo shoots row \u201c' + key + '\u201d (' + e.byCity + ')' : 'doesn\u2019t match the street on Photo shoots row \u201c' + key + '\u201d') + ', so I haven\u2019t put that time on it. If it\u2019s that home\u2019s booking, make the row\u2019s address match; if it\u2019s another home\u2019s, nothing to do.', tag, 'Photo sync']); }); });
  // 2c. A row that now holds another home changes hands in two steps, each leaving it whole if the run stops there:
  //     first the old home's photo list is set aside (the row still names the old home, with only that home's own status and link);
  //     then one write puts the new home's address, booking, time and city on the row and clears everything the old home had.
  //     It's read back before anything of the new home's (status, link, photos) is written under it. A run that stops in between is finished by the next sync, which reads the same emails.
  const ident = f => { const n = f.nb ? 'o:' + f.oid + ' a:' + f.aid : f.N0; return { n, m: n === f.N0 && f.L === f.L0 ? (f.M0 || f.Lc || '') : (f.Lc || '') }; };   // the very same booking keeps its city (Chris's included); any other, even at the same time, has only what its own email names
  if (Object.keys(fin).length && shoots.getRange(1, 13).getValue() !== 'City') shoots.getRange(1, 13).setValue('City');
  if (Object.keys(fin).length && shoots.getRange(1, 14).getValue() !== 'Booking') shoots.getRange(1, 14).setValue('Booking');
  Object.keys(fin).forEach(key => { const f = fin[key], r = row[key]; if (!r || !f.home) return;
    if (f.moved || (f.h0 && !f.h0.c && f.home.c)) {   // another home, or a row that never named its city now naming one: either way its identity is written (and read back) before anything is shown under it
      const keepAll = !f.moved && f.mine0;   // the same home now naming its city, through its own order (the order number or delivery link on the row): its facts stay, and only its identity is written; facts nothing ties to it go
      if (!keepAll) { shoots.getRange(r, 10).setValue('');   // no photo count while its list goes
        pv.forEach((p, i) => { if (String(p[0]) === key) pics.getRange(i + 2, 1).setValue('set aside: ' + key); }); }
      const short = !f.moved && !f.seg && f.h0 && f.h0.st !== f.home.st ? f.h0.st : null;   // its own photos, listed under the street as written before its order proved the fuller one: relabeled first
      if (keepAll && short && f.full) pv.forEach((p, i) => { if (String(p[0]) === key && photoStreet_(p[1]) === short) pics.getRange(i + 2, 2).setValue(f.full); });
      const id = ident(f), want = [f.full || f.addr || String(shoots.getRange(r, 2).getValue() || '')].concat(Array(8).fill(''), [stamp, f.L, id.m, id.n]);
      if (keepAll) { shoots.getRange(r, 11, 1, 4).setValues([want.slice(9)]); shoots.getRange(r, 2).setValue(want[0]); }   // its time, city and booking, then its address: never over a fact Chris has just typed
      else shoots.getRange(r, 2, 1, 13).setValues([want]);
      SpreadsheetApp.flush();
      const raw = shoots.getRange(r, 2, 1, 13).getValues()[0], got = raw.map(norm);
      if (got.some((v, j) => j !== 9 && !(keepAll && j >= 1 && j <= 8) && (j === 10 && raw[j] instanceof Date ? !photoApptSame_(raw[j], want[j]) : v !== norm(want[j])))) {   // all but the time stamp: its address, cleared facts, time (a time the Sheet stored as a date, by its value), city and booking
        f.hold = true; console.log('photo shoot row ' + key + ' didn\u2019t read back as the new home: nothing of its is written this sync');
        const wt = tab_('What happened', WHAT_HEADERS), tag = 'held: ' + key + ' ' + want[12] + ' ' + stamp.slice(0, 10); if (!wt.getDataRange().getValues().some(x => String(x[3]) === tag)) wt.appendRow(["'" + Utilities.formatDate(new Date(), 'America/Los_Angeles', "yyyy-MM-dd'T'HH:mm"), want[0], 'Photo shoot row \u201c' + key + '\u201d changed while I was moving it to ' + want[0] + ', so I\u2019m leaving its status and photos off until it reads right. Check that row on the Photo shoots tab.', tag, 'Photo sync']); }
      else console.log('photo shoot row ' + key + ' now names its home (' + want[0] + ')' + (keepAll ? '' : ': its old facts cleared'));
      return; }
    const short = !f.seg && f.h0 && f.h0.st !== f.home.st ? f.h0.st : null;   // the row's street as written before its own order (same number or link) proved the fuller one
    const off = x => { const ps = photoStreet_(x[0][1]), pc = photoCity_(x[0][1]); return (f.ready ? ps !== f.home.st && ps !== short : !photoSameStreet_(ps, f.home.st)) || (pc && f.home.c && pc !== f.home.c); };   // with its delivery here to list again, the exact street (a list written without the direction may be another home's); without it, a list already kept stays
    const mine = pv.map((p, i) => [p, i]).filter(x => String(x[0][0]) === key), stray = mine.some(off), all = stray && f.ready;
    if (short && f.full && !all) mine.filter(x => !off(x) && photoStreet_(x[0][1]) === short).forEach(x => pics.getRange(x[1] + 2, 2).setValue(f.full));   // its own photos, relabeled with the street its order proved before the row is
    mine.filter(x => all || off(x)).forEach(x => pics.getRange(x[1] + 2, 1).setValue('set aside: ' + key));   // under another key, nothing that looks photos up by Key finds them
    if (stray) shoots.getRange(r, 10).setValue(f.ready ? '' : mine.filter(x => !off(x)).length || ''); });   // with its own delivery here, its list is made again fresh (never doubled); without it, the count is what's left
  // 3. The emails' other facts (status, order, package, dates, photos), from this row's own home only, then what step 2 decided
  ev.forEach(e => {
    const r = row[e.key];
    const f = fin[e.key], keep = s => /ready/i.test(s) || (/cancel/i.test(s) && f.L === f.L0 && (f.lastOrder === null || f.lastOrder === f.D0));   // a sync reading the same emails never undoes "Ready" or a cancellation (a new booking or a new order can)
    if (e.seg !== f.seg || f.hold || e.held) return;   // another home's email, from before this row's home took the key; or a row that didn't change hands cleanly
    if (e.kind === 'order') { put(e.key, { 1: r ? '' : e.addr, 2: r && keep(String(shoots.getRange(r, 3).getValue())) ? '' : 'Ordered', 3: e.order, 4: e.pkg.slice(0, 200), 5: e.total, 6: e.when, 8: e.id ? D(e.id) : '' }); return; }
    if (e.kind === 'appt') { const st = r ? String(shoots.getRange(r, 3).getValue()) : ''; if (shoots.getRange(1, 12).getValue() !== 'Appointment') shoots.getRange(1, 12).setValue('Appointment'); put(e.key, { 1: r ? '' : e.addr, 2: keep(st) ? '' : 'Scheduled' }); return; }
    if (f.ready !== e) return;   // only the row's own latest "ready" email, verified in step 2b
    const rr = put(e.key, { 1: r ? '' : e.addr, 2: 'Ready', 7: e.when, 8: D(e.id) });
    if (String(shoots.getRange(rr, 10).getValue()) !== '') return; // already listed, or Rainier asked for a browser
    try {
      const html = UrlFetchApp.fetch(RAINIER + '/h/' + e.id, { followRedirects: true, muteHttpExceptions: true }).getContentText();
      if (/Just a moment/i.test(html)) { shoots.getRange(rr, 10).setValue('Open download page'); return; }
      const list = parseDownloadPage_(html); console.log('photos page ' + e.addr + ': ' + html.length + ' chars, ' + list.length + ' photos | ' + html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 400)); if (!list.length) return;
      const home = f.full || f.addr || String(shoots.getRange(rr, 2).getValue() || e.addr);   // the row's own home, city included, so anything reading the list can check whose photos they are
      if (pics.getLastRow() > 1) pics.getRange(2, 1, pics.getLastRow() - 1, 1).getValues().forEach((p, i) => { if (String(p[0]) === e.key) pics.getRange(i + 2, 1).setValue('set aside: ' + e.key); });   // with no count on the row, any list under its key is one a stopped run didn't finish: never doubled
      pics.getRange(pics.getLastRow() + 1, 1, list.length, 5).setValues(list.map((p, i) => [e.key, home, i + 1, p.title, p.url]));
      shoots.getRange(rr, 10).setValue(list.length);
    } catch (err) { console.log('photos ' + e.addr + ': ' + err); }
  });
  Object.keys(fin).forEach(key => { const f = fin[key], r = row[key]; if (!r || f.hold) return;
    const b = String(shoots.getRange(r, 2).getValue() || ''); if (f.addr && (photoStreet_(f.addr) !== photoStreet_(b) || photoCity_(f.addr) !== photoCity_(b))) shoots.getRange(r, 2).setValue(f.addr);
    const { n, m } = ident(f);
    if (String(shoots.getRange(r, 13).getValue() || '') !== m || norm(shoots.getRange(r, 12).getValue()) !== f.L || norm(shoots.getRange(r, 14).getValue()) !== n) shoots.getRange(r, 12, 1, 3).setValues([[f.L, m, n]]); });   // the time, its city and which booking, in one write: nothing reads one without the others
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
      .concat(tab_('Photo shoots', SHOOT_HEADERS).getDataRange().getValues().slice(1).filter((h => r => (r[3] || r[11]) && photoRowIsHome_(r, sel.home, h))(photoDayHome_(sel.home))).map(r => ({ at: new Date(r[6] || r[10]).getTime(), what: 'Photos ordered', reach: '' })))).slice(0, 25),   // only a confirmed order (Rainier's order number or appointment), never a request or draft   // filter first, then keep 25, so early milestones never drop off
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
  if (v.question && type !== 'open-house' && type !== 'off-market') rows.push([type === 'introduction' ? 'Introduction' : 'Question', esc_(v.question)]);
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
    'question': [home === 'the home' ? 'Your question' : 'Your question about ' + home, 'Thanks for your question. I\u2019ll reply personally, usually the same day.'],   // never repeats what a stranger typed
    'alerts': ['New Tehaleh listings', 'You\u2019re on my list for new homes in Tehaleh. When one of ours comes on the market, I\u2019ll send it to you first.'],
    'updates': ['The Retreat at Glacier Pointe', 'I\u2019ll write when there\u2019s real news on the clubhouse opening, and only then.'],
    'introduction': ['Thank you for the introduction', 'Thank you for thinking of me. I\u2019ll reach out to them personally and take good care of them.'],
    'community-tour': ['Your Tehaleh tour', 'I\u2019d love to show you around the trails, parks and neighborhoods. I\u2019ll reach out to plan a time.'],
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
  if (type === 'question' || type === 'introduction') return v.question;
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
// Drafts saved through Claude's Gmail connection have every link swapped for a Google link that expires in a day (Chris, Dec 9, 2026:
// "Don't let me send out links that are temporary"). Only the new message counts, not the older email quoted under it.
function checkLinks_(text) {
  const own = String(text || '').split(/<blockquote|class="?[^">]*gmail_quote/i)[0];
  if (/google\.com\/url\?[^"'\s<>]*(?:&|&amp;)ust=\d/i.test(own)) throw new Error('Not sent: this email has a temporary link that stops working after a day. Open it in Gmail, paste the real link in, and send.');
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
    if (name === 'send_message') checkLinks_(a.draftId ? GmailApp.getDraft(String(a.draftId)).getMessage().getBody() : [a.htmlBody, a.body].join('\n'));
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
/* ---------- Photo day, checked (R7, Dec 5, 2026) ----------
   The Office's "Tell the sellers" and "Set photo day" set the seller portal countdown (Sellers!G) only on a tap, through this op: the
   plain photoDay op plus `expect` (the date the Office's screen showed there, '' for blank). It fails closed:
   - the date must be the home's currently booked shoot: Photo shoots rows by Key, and every one of them must name this home's
     street and city (photoDayHome_: the one home Listings and Sellers have under the key, sellers bound by portal code), so a street
     key two homes share never lends one home another's shoot; the last row wins. A cancelled, blank, missing, unparseable or
     ambiguous appointment, another home under the key, a city that isn't known or differs, refuses the write, so a late request can't land and no seller gets another home's date (ripple_ uses the same rule);
   - if the countdown already shows that date, nothing is written;
   - otherwise it writes only if the countdown still shows `expect`, under the script lock, and reads the cell back.
   `read: true` is a separate, read-only status query ({ ok, date, shoot }); it never writes, whatever else is sent.
   Without `expect` the op behaves exactly as before (the Seller checklist's Save date). */
function photoDayYmd_(v) {
  if (v instanceof Date) return isNaN(v) ? '' : Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const t = String(v || '').trim(); if (!t) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const x = new Date(t); return isNaN(x) ? '' : Utilities.formatDate(x, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}
const PHOTO_UNIT_ = /^\s*(#|(unit|apt|apartment|suite|ste|bldg|building|lot|space|spc|trlr)\b|(fl|floor)\.?\s*\d{1,3}\b|\d+(st|nd|rd|th)\s+(fl|floor)\b)/i;   // the part of an address that is inside the home's street address (the Office's PHOTO_UNIT matches)
function photoStreet_(s) {   // a street address compared whole: the street line only, usual words shortened, unit kept (the Office's photoStreet matches)
  const ab = { street: 'st', avenue: 'ave', road: 'rd', drive: 'dr', court: 'ct', place: 'pl', lane: 'ln', boulevard: 'blvd', circle: 'cir', terrace: 'ter', highway: 'hwy', parkway: 'pkwy',
    north: 'n', south: 's', east: 'e', west: 'w', northeast: 'ne', northwest: 'nw', southeast: 'se', southwest: 'sw', unit: '#', apt: '#', apartment: '#', suite: '#', ste: '#', building: 'bldg', space: 'spc', floor: 'fl' };
  const parts = String(s || '').split(','), unit = parts.slice(1).filter(p => PHOTO_UNIT_.test(p));   // "100 Main St, Unit 2" keeps its unit
  return [parts[0]].concat(unit).join(' ').toLowerCase().replace(/[a-z]+/g, w => ab[w] || w).replace(/[^a-z0-9#]+/g, ' ').replace(/\s*#\s*/g, ' #').trim(); }
function photoSameStreet_(a, b) { if (a === b) return true; const x = String(a).split(' '), y = String(b).split(' '), [s, l] = x.length < y.length ? [x, y] : [y, x]; if (l.length !== s.length + 1) return false;   // the same street, one written without one direction ("4242 E Practice Ln", "...Ln E #2"); never a unit, never another direction
  for (let i = 1; i < l.length; i++) if (/^(n|s|e|w|ne|nw|se|sw)$/.test(l[i]) && l.slice(0, i).concat(l.slice(i + 1)).join(' ') === s.join(' ')) return true; return false; }
function photoStreetLine_(s) { const parts = String(s || '').split(','); return [parts[0]].concat(parts.slice(1).filter(p => PHOTO_UNIT_.test(p))).map(p => p.trim()).join(', '); }   // the address without its city
function photoCityName_(c) {   // a city compared whole: "Bonney Lake (Tehaleh)", "Bonney Lake, WA 98391" and "bonney lake" match; anything with a number left in it isn't a city
  const t = String(c || '').replace(/\([^)]*\)/g, ' ').toLowerCase().replace(/\d{5}(-\d{4})?/g, ' ').replace(/\b(wa|washington)\b\.?\s*$/, ' ');
  return /\d/.test(t) ? '' : t.replace(/[^a-z]+/g, ' ').trim(); }
function photoCityText_(s) { const parts = String(s || '').split(',').slice(1).filter(p => !PHOTO_UNIT_.test(p)); for (let i = 0; i < parts.length; i++) if (photoCityName_(parts[i])) return parts[i].trim(); return ''; }   // the city as written ("Bonney Lake")
function photoCity_(s) {   // the city an address names after its street (and unit), or '' when it names none
  const parts = String(s || '').split(',').slice(1).filter(p => !PHOTO_UNIT_.test(p));
  for (let i = 0; i < parts.length; i++) { const c = photoCityName_(parts[i]); if (c) return c; } return ''; }
function photoPage_(v) { return String(v || '').trim().replace(/\/+$/, '').split('/').pop().toLowerCase(); }   // "https://homes.ranchpnw.com/4242" and "4242" are the same page
function photoDayHome_(addr) {   // the one home (street and city) the Sheet has under this address's street key, or null when it can't be told
  const k = homeKey_(addr); if (!k || !photoStreet_(addr)) return null;
  const vals = n => { const sh = book_().getSheetByName(n); return sh ? sh.getDataRange().getValues().slice(1) : []; }, ls = vals('Listings'), homes = {};
  const city = r => { const a = photoCity_(r[0]), b = photoCityName_(r[1]); return a && b && a !== b ? '' : a || b; };   // Listings: the address's own city, or column B; both and differing tells nothing
  const add = (st, c) => { homes[st && c ? st + '|' + c : '?'] = { st, c }; };
  ls.forEach(r => { if (!r[0] || homeKey_(r[0]) !== k) return; const c = city(r); if (!c && /^removed$/i.test(String(r[3] || ''))) return; add(photoStreet_(r[0]), c); });   // a removed listing with no city can't hold a current booking
  vals('Sellers').forEach(r => { if (!r[2] || homeKey_(r[2]) !== k) return;   // a seller is bound to its listing by portal code, or else by its listing page; its own address must not contradict it
    const l = ls.find(x => x[7] && r[0] && String(x[7]).toUpperCase() === String(r[0]).toUpperCase()) || ls.find(x => x[5] && r[3] && photoPage_(x[5]) === photoPage_(r[3]));
    const st = photoStreet_(r[2]), c = photoCity_(r[2]);
    if (l) return add(st === photoStreet_(l[0]) && (!c || c === city(l)) ? st : '', city(l));
    if (!c && (r[7] || /closed|sold/i.test(String(r[5] || '')))) return;   // a closed sale with no city can't hold a current booking
    add(st, c); });
  if (!ls.some(r => r[0] && photoStreet_(r[0]) === photoStreet_(addr) && homeKey_(r[0]) === k)) return null;   // as the Office: the home must be on the Listings tab
  const ks = Object.keys(homes); if (ks.length !== 1 || ks[0] === '?') return null;   // none, two homes, or one whose city isn't known
  const h = homes[ks[0]], c = photoCity_(addr); return photoStreet_(addr) === h.st && (!c || c === h.c) ? h : null; }
function photoRowIsHome_(r, addr, h) {   // a Photo shoots row is this home's: the one home under its street key, the same street, and no other city named (never another home's shoot in a seller's portal)
  if (!h || !homeKey_(addr) || homeKey_(r[1]) !== homeKey_(addr)) return false; const m = photoCityName_(r[12]), b = photoCity_(r[1]), c = m && b && m !== b ? '?' : m || b;
  return photoStreet_(r[1]) === h.st && !!c && c === h.c; }   // the row must name this home's city itself: one listing under the key isn't a binding. h: photoDayHome_(addr), read once by the caller. The same street exactly, as photo day: "Ln" may be another home's "Ln W"
function photoShootNow_(rows) {   // a home's current shoot booking, from its own Photo shoots rows (the caller has checked they're this home's): the last row, as photo day. s: 'ok' (one real calendar date, its city named in M), 'cancelled', 'none' (the last row has no time), 'wait' (no city named), 'date' (not one real date). One selector for photo day, the countdown and ripple_'s notices (round 13)
  const r = rows[rows.length - 1]; if (!r) return { s: 'none' }; const t = norm_(r[11]);
  if (/cancel/i.test(String(r[2] || ''))) return { s: 'cancelled', r: r, t: t };
  if (!t) return { s: 'none', r: r };
  const all = t.match(/[A-Za-z]+\s+\d{1,2},\s+\d{4}/g) || [], day = all.length === 1 ? photoDayReal_(all[0]) : '';
  return { s: !photoCityName_(r[12]) ? 'wait' : !day ? 'date' : 'ok', r: r, t: t, day: day }; }
function photoDayReal_(w) {   // "December 12, 2026" as yyyy-MM-dd, read as photo day reads it, only when that reads back as the same written month, day and year (never "Bogusmonth 12", never February 30 rolled into March); else '' (round 14)
  const m = /^([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})$/.exec(String(w || '').trim()), months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const n = m ? m[1].toLowerCase() : '', mo = n.length >= 3 ? months.findIndex(x => x.indexOf(n) === 0) + 1 : 0; if (!mo) return '';
  const day = photoDayYmd_(new Date(m[1] + ' ' + m[2] + ', ' + m[3] + ' 12:00')), want = m[3] + '-' + ('0' + mo).slice(-2) + '-' + ('0' + Number(m[2])).slice(-2);
  return day === want ? day : ''; }
function photoApptSame_(d, text) {   // a time the Sheet stored as a date is the written appointment's day and time ("Saturday, December 12, 2026 @ 10:00 am"), in the Sheet's own time zone; anything it can't check isn't
  const m = /([A-Za-z]+) (\d{1,2}), (\d{4})\s*@\s*(\d{1,2}):(\d{2})\s*([ap]m)/i.exec(String(text || '')); if (!m || !(d instanceof Date) || isNaN(d)) return false;
  let tz = ''; try { tz = book_().getSpreadsheetTimeZone(); } catch (e) { } tz = tz || Session.getScriptTimeZone() || 'America/Los_Angeles';
  const f = Utilities.formatDate(d, tz, 'MMMM|d|yyyy|h|mm|a').toLowerCase().split('|');
  return f[0] === m[1].toLowerCase() && Number(f[1]) === Number(m[2]) && f[2] === m[3] && Number(f[3]) === Number(m[4]) && f[4] === m[5] && f[5] === m[6].toLowerCase(); }
function norm_(v) { return String(v || '').replace(/\s+/g, ' ').trim(); }
function photoDayRows_(addr) {   // this address's Photo shoots rows, or null when whose shoot it is can't be told (another home shares the street key, the city isn't known, or a row under it names another street or city, or none)
  const h = photoDayHome_(addr); if (!h) return null;
  const rows = tab_('Photo shoots', SHOOT_HEADERS).getDataRange().getValues().slice(1).filter(r => String(r[0] || '') === homeKey_(addr));
  const city = r => { const m = photoCityName_(r[12]), b = photoCity_(r[1]); return m && b && m !== b ? '?' : m || b; }, last = rows[rows.length - 1];
  if (rows.some(r => photoStreet_(r[1]) !== h.st || (city(r) && city(r) !== h.c))) return null;   // a row under the key for another street or city, or whose address and City column disagree
  return last && norm_(last[11]) && photoCityName_(last[12]) !== h.c ? null : rows; }   // the booking's own city (column M) must be this home's: a booking whose email named no city isn't anyone's until Chris says
function photoDayShoot_(addr) {   // the day of this address's currently booked shoot, or '' (none, cancelled, blank, unparseable, more than one date, or not clearly this home's)
  const rows = photoDayRows_(addr); if (!rows) return '';
  const b = photoShootNow_(rows); return b.s === 'ok' ? b.day : '';
}
function photoDayIf_(d) {
  const code = String(d.code || '').toUpperCase(), date = String(d.date || ''), expect = String(d.expect || '');
  if (!code) return { ok: false, reason: 'Bad request' };
  if (d.read === true) {   // read-only: what the countdown shows and the booked day, no lock, no write
    const rows = tab_('Sellers', SELLER_HEADERS).getDataRange().getValues(); let r = null; for (let i = 1; i < rows.length; i++) if (String(rows[i][0]).toUpperCase() === code) { r = rows[i]; break; }
    if (!r) return { ok: false, reason: 'No seller with that code' };
    return { ok: true, read: true, date: photoDayYmd_(r[6]), shoot: photoDayShoot_(r[2]) };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (expect && !/^\d{4}-\d{2}-\d{2}$/.test(expect))) return { ok: false, reason: 'Bad request' };
  const lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) return { ok: false, reason: 'busy, so try again in a moment', busy: true };
  try {
    const sh = tab_('Sellers', SELLER_HEADERS), rows = sh.getDataRange().getValues();
    let i = 1; for (; i < rows.length; i++) if (String(rows[i][0]).toUpperCase() === code) break;
    if (i >= rows.length) return { ok: false, reason: 'No seller with that code' };
    const now = photoDayYmd_(rows[i][6]), shoot = photoDayShoot_(rows[i][2]);
    if (!shoot || shoot !== date) return { ok: false, reason: shoot ? 'The shoot is booked for a different day now' : 'There\u2019s no booked shoot to hold the date to', stale: true, date: now, shoot: shoot };
    if (now === date) return { ok: true, date: now, same: true };
    if (now !== expect) return { ok: false, reason: 'The countdown changed since you opened it', conflict: true, date: now };
    if (rows[0][6] !== 'Photo day') sh.getRange(1, 7).setValue('Photo day').setFontWeight('bold');
    sh.getRange(i + 1, 7).setValue(new Date(date + 'T12:00:00')); SpreadsheetApp.flush();
    const back = photoDayYmd_(sh.getRange(i + 1, 7).getValue());
    return back === date ? { ok: true, date: back } : { ok: false, reason: 'The Sheet did not keep the date', date: back };
  } finally { lock.releaseLock(); }
}
function officePost_(d) {
  if (!officeOk_(d.key)) return { ok: false, reason: 'locked' };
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
    if (d.op === 'photoDay' && (d.expect !== undefined || d.read === true)) return photoDayIf_(d);   // the Office's photo day: a checked write or a read-only query (R7)
    if (d.op === 'photoDay') {                               // the date the countdown in the seller portal points at
      const sh = tab_('Sellers', SELLER_HEADERS), rows = sh.getDataRange().getValues(), code = String(d.code || '').toUpperCase();
      if (sh.getRange(1, 7).getValue() !== 'Photo day') sh.getRange(1, 7).setValue('Photo day').setFontWeight('bold');
      for (let i = 1; i < rows.length; i++) if (String(rows[i][0]).toUpperCase() === code) { sh.getRange(i + 1, 7).setValue(d.date ? new Date(d.date + 'T12:00:00') : ''); return { ok: true }; }
      return { ok: false, reason: 'No seller with that code' };
    }
    if (d.op === 'deskNote') return deskNote_(d);            // Desk notes on every signed-in device (office.ranchpnw.com/desk)
    if (d.op === 'record') return record_(d);                // R6: offer status, marketing change OK, improvement calls, seller answers, by record id
    return { ok: false, reason: 'unknown' };
  } catch (err) { return { ok: false, reason: String(err && err.message || err).slice(0, 300) }; }
}
/* ---------- Desk notes: the web Desk's notes and deal checklist, kept in the Sheet so every signed-in device shows the same one (Dec 4, 2026) ----------
   The closing note and the home book note (the pilot), plus Chris's own deal notes and deal checklist items (everyday sync, practice
   first). Each checklist item is its own record: Note "task-<id>", Text "[ ] item" (open), "[x] item" (done) or "[-] item" (removed),
   versioned and kept in history exactly like a note. None of these saves sends, publishes, drafts or changes access; everything
   else in the web Desk stays on the device. Every save is checked here, not trusted from the page:
   - it arrives on the office route, so the office password was checked (officePost_), and it's recorded under the account the engine runs as;
   - it names its Desk and home, the home must be exactly one live row on Listings, and a Desk stays bound to the home it first saved for;
   - it names one of the Desk notes (closingNote, homeBookNote, dealNote) or one checklist item (task-<id>, one line marked [ ], [x]
     or [-], at most DESK_TASK_MAX on the list and DESK_TASK_ROWS records in all; deskNoteKind_), the version it was edited from
     (base) and its own save id (opId). Anything missing is refused
     with hold: true, and the Desk keeps the note on the device. A retried save (same opId) lands once; a save from an older version
     never overwrites a newer one: it comes back as a conflict with the saved text, for Chris to choose.
   Every change copies the version it replaces to "Desk notes history", so any earlier note can be put back.
   Turn it off with the Script property DESK_NOTES_OFF=1: the Desk then keeps notes on the device, as before.
   Who: the web app runs as its owner, so the sign-in that matters is the office password (officeOk_). The "By" column records the
   owner account and refuses rows saved under a different one (say, after the Sheet is copied to another agent's script).
   A note typed straight into the "Desk notes" tab reaches devices only if its Version number is raised too. */
const DESK_NOTE_HEADERS = ['Desk', 'Address', 'Note', 'Text', 'Version', 'Saved', 'By', 'Save id'];
const DESK_NOTE_HISTORY = ['Replaced', 'Desk', 'Address', 'Note', 'Text', 'Version', 'Saved', 'By', 'Save id'];
const DESK_NOTE_FIELDS = { closingNote: 'Closing note', homeBookNote: 'Home book note', dealNote: 'Deal notes' };
const DESK_TASK_KEY = /^task-[a-z0-9]{6,24}$/, DESK_TASK_TEXT = /^\[[ x-]\] \S[^\n]{0,199}$/, DESK_TASK_MAX = 80, DESK_TASK_ROWS = 400;   // 80 open or done; removed ones are kept but don't count, up to 400 records
// which records a Desk may save: the three notes by name, or one checklist item ("task-<id>") whose text is one marked line
function deskNoteKind_(note, text) {
  if (Object.prototype.hasOwnProperty.call(DESK_NOTE_FIELDS, note)) return '';
  if (!DESK_TASK_KEY.test(note)) return 'That isn\u2019t one of the Desk notes.';
  return DESK_TASK_TEXT.test(deskNoteClean_(text)) ? '' : 'A checklist item is one line, marked [ ], [x] or [-].';
}
function deskNoteClean_(t) { return String(t == null ? '' : t).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, 4000); }
// Always written with a leading apostrophe: Sheets keeps it as plain text (never a formula, date or number) and drops the apostrophe on read.
function deskNoteText_(t) { return "'" + deskNoteClean_(t); }
function deskNoteRead_(t) { return t instanceof Date ? t.toISOString() : String(t == null ? '' : t); }
function deskNote_(d) {
  const hold = reason => ({ ok: false, hold: true, nowrite: true, reason: reason });   // every hold below comes before any write: the Desk may treat it as not written
  if (PropertiesService.getScriptProperties().getProperty('DESK_NOTES_OFF')) return hold('Desk notes are kept on each device for now.');
  const desk = String(d.desk || ''), link = String(d.link || ''), home = homeKey_(d.address);
  if (!/^L-[A-Za-z0-9-]{1,40}$/.test(desk) || !/^[A-Za-z0-9]{10,40}$/.test(link) || !home) return hold('This save doesn\u2019t say which Desk and home it\u2019s for.');
  // The Desk-to-home tie comes from the Listings tab, never from the request, and holds for the very first save too. A row names
  // its Desk in the Desk column, either by id (L-...) or by the Desk's saved link (https://claude.ai/artifact/<id>, optionally #desk).
  // Exactly one live row may name this Desk, and it must be the home asked about. Anything else (no row, two rows, a cell that is
  // some other link) is held and the note stays on the device.
  const ls = book_().getSheetByName('Listings');   // looked up, never created
  if (!ls) return hold('There\u2019s no Listings tab.');
  const live = ls.getDataRange().getDisplayValues().slice(1).filter(r => r[0] && !/^removed$/i.test(String(r[3] || '').trim()));
  const names = cell => { cell = String(cell || '').trim(); const id = cell.match(/^(L-[A-Za-z0-9-]{1,40})$/), url = cell.match(/^https:\/\/claude\.ai\/artifact\/([A-Za-z0-9]{10,40})(?:#desk)?$/);
    return id && id[1] === desk ? id[1] : url && url[1] === link ? 'artifact-' + url[1] : ''; };   // the Desk's storage key, from the row itself
  const mine = live.filter(r => names(r[6]));
  if (mine.length !== 1) return hold(mine.length ? 'More than one Listings row names this Desk.' : 'No Listings row names this Desk.');
  if (homeKey_(mine[0][0]) !== home) return hold('This Desk belongs to another home on the Listings tab.');
  // Notes are filed under the key the Listings row gives (its L- id, or artifact-<link id>), never under the id the request sends,
  // so a request can't open a second set of notes for the same home or take another Desk's key.
  const key = names(mine[0][6]);
  const listed = live.filter(r => homeKey_(r[0]) === home);
  if (listed.length !== 1) return hold('This home is on more than one Listings row.');
  const me = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  let sh = book_().getSheetByName('Desk notes');   // a read never creates the tab; the first save does
  const rows = () => sh ? sh.getDataRange().getValues().slice(1).map((r, i) => ({ r: r, at: i + 2 })).filter(x => x.r[0] === key) : [];
  // each record with the save id that made it, so a Desk can tell its own save from another device's by id, never by its words
  const view = list => { const o = {}; list.forEach(x => { o[x.r[2]] = { text: deskNoteRead_(x.r[3]), rev: Number(x.r[4]) || 0, saved: x.r[5] ? new Date(x.r[5]).getTime() : 0, op: String(x.r[7] || '') }; }); return o; };
  // A refusal that waiting won't fix says why (code + reason) and is not a hold, so the Desk stops retrying and never promises it "will sync".
  const refuse = (code, reason) => ({ ok: false, refused: true, code: code, reason: reason });
  const bound = list => { const b = list.find(x => homeKey_(x.r[1]) !== home); if (b) return refuse('home', 'This Desk\u2019s notes belong to another home.');
    const o = list.find(x => x.r[6] && String(x.r[6]).toLowerCase() !== me); return o ? refuse('account', 'These notes were saved under another account.') : null; };
  let list = rows(), wrong = bound(list); if (wrong) return wrong;
  if (d.action === 'get') return { ok: true, notes: view(list) };
  // Did one save land? Read-only (never creates a tab, writes nothing), with the same Desk, home and account bounds as get. The Desk
  // asks when a save went unanswered, so it never calls a change discarded that may already be on Chris's other devices.
  if (d.action === 'status') {
    const note = String(d.note || ''), op = String(d.opId || '');
    if (deskNoteKind_(note, '[ ] x')) return refuse('kind', 'That isn\u2019t one of the Desk notes.');
    if (!/^[A-Za-z0-9-]{8,64}$/.test(op)) return hold('This check has no save id.');
    const cur = list.find(x => x.r[2] === note), current = view(list)[note] || { text: '', rev: 0, saved: 0 };
    if (cur && String(cur.r[7]) === op) return { ok: true, committed: true, rev: Number(cur.r[4]) || 0, current: current };
    const hs = book_().getSheetByName('Desk notes history');   // a version it replaced later, kept with its save id
    // the newest 2,000 history rows only (a Desk asks soon after a save goes unanswered; 2,000 later versions of one Desk's notes would take years)
    const last = hs ? hs.getLastRow() : 0, from = Math.max(2, last - 1999);
    const h = last >= 2 ? hs.getRange(from, 1, last - from + 1, 9).getValues().find(r => r[1] === key && String(r[3]) === note && String(r[8]) === op) : null;
    return h ? { ok: true, committed: true, rev: Number(h[5]) || 0, current: current } : { ok: true, committed: false, current: current };
  }
  if (d.action !== 'save') return hold('Unknown note action.');
  const note = String(d.note || ''), base = d.base, op = String(d.opId || '');
  const kind = deskNoteKind_(note, d.text); if (kind) return refuse('kind', kind);
  if (typeof base !== 'number' || !Number.isInteger(base) || base < 0) return hold('This save doesn\u2019t say which version it was edited from.');
  if (!/^[A-Za-z0-9-]{8,64}$/.test(op)) return hold('This save has no save id.');
  const lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) return { ok: false, hold: true, nowrite: true, retry: true, reason: 'Busy for a moment.' };
  try {
    sh = tab_('Desk notes', DESK_NOTE_HEADERS); list = rows(); wrong = bound(list); if (wrong) return wrong;
    const cur = list.find(x => x.r[2] === note), rev = cur ? Number(cur.r[4]) || 0 : 0;
    // a retry of a save that already landed: same save id AND same words (a reused id with different words is a new edit, checked below)
    const rec = x => x && { note: String(x.r[2]), text: deskNoteRead_(x.r[3]), rev: Number(x.r[4]) || 0, op: String(x.r[7]) };   // the record as the Sheet holds it
    if (cur && String(cur.r[7]) === op && deskNoteRead_(cur.r[3]) === deskNoteClean_(d.text)) return { ok: true, rev: rev, same: true, record: rec(cur), notes: view(list) };
    // an edit from an older version is a choice for Chris first, before any limit (a stale restore gets "two versions", not "full")
    if (base !== rev) return { ok: false, conflict: true, current: view(list)[note] || { text: '', rev: 0, saved: 0 }, notes: view(list) };
    const removed = t => /^\[-\] /.test(t);
    if (DESK_TASK_KEY.test(note)) { const ts = list.filter(x => DESK_TASK_KEY.test(String(x.r[2]))), text = deskNoteClean_(d.text);
      if (!cur && ts.length >= DESK_TASK_ROWS) return refuse('rows', 'This checklist has kept ' + DESK_TASK_ROWS + ' items, removed ones included, so it can\u2019t take a new one.');
      // the 80 open-or-done limit counts a new item AND a removed item brought back, never the one being changed
      if (!removed(text) && (!cur || removed(deskNoteRead_(cur.r[3]))) && ts.filter(x => x !== cur && !removed(deskNoteRead_(x.r[3]))).length >= DESK_TASK_MAX)
        return refuse('full', 'Your checklist already holds ' + DESK_TASK_MAX + ' items. Remove one first.'); }
    const row = [key, listed[0][0], note, deskNoteText_(d.text), rev + 1, new Date(), me, op];
    if (cur) { tab_('Desk notes history', DESK_NOTE_HISTORY).appendRow([new Date(), cur.r[0], cur.r[1], cur.r[2], deskNoteText_(deskNoteRead_(cur.r[3])), cur.r[4], cur.r[5], cur.r[6], cur.r[7]]); sh.getRange(cur.at, 1, 1, 8).setValues([row]); }
    else sh.appendRow(row);
    // read the row back: "saved" only when the Sheet holds this exact note, version, save id and words
    SpreadsheetApp.flush(); const after = rows(), got = rec(after.find(x => x.r[2] === note));
    if (!got || got.rev !== rev + 1 || got.op !== op || got.text !== deskNoteClean_(d.text)) return { ok: false, hold: true, unsure: true, reason: 'The Sheet didn\u2019t show this save back.', notes: view(after) };   // written, perhaps: not "nowrite"
    return { ok: true, rev: rev + 1, record: got, notes: view(after) };
  } finally { lock.releaseLock(); }
}
/* ---------- R6 record plan: BEGIN (this block is identical in source/apps-script/Code.gs and source/app/src/records.js; test_records.js checks) ----------
   Writes that matter (an offer's status, a marketing change's OK, an improvement call, a seller question's answer) find their record by
   its id, or, before the record has one, by its exact words; check the version (a fingerprint of the record's own cells) the screen read;
   and only then say which cells change. Nothing here reads or writes the Sheet: the engine (record_) runs this plan under its lock,
   and the Office and the Desk use the same functions to say which records they showed, so both sides agree on what is meant. */
const REC_TABS = {
  'Offers': { width: 17, id: 18, bind: 19 },     // A Received .. Q SOC asked; R Record id; S Listing (which listing it was made on, tied by Chris)
  'Marketing changes': { width: 7, id: 8 },      // A When .. G Note; H Record id
  'Improvement review': { width: 14, id: 15 },   // A Week of .. N Undo; O Record id
  'Seller questions': { width: 11, id: 12 }      // A When asked .. K Source of the answer; L Record id
};
const REC_KINDS = { offer: 'Offers', bind: 'Offers', mchange: 'Marketing changes', review: 'Improvement review', answer: 'Seller questions' };
const REC_ID = /^rec-[a-z0-9]{8,32}$/, REC_CHANGED = 'This changed since you opened it. Refresh.';
const REC_CONFLICT = 'This changed while it was saving, so I stopped. Check it in the Sheet before you tap again.', REC_OFFICE = 'Open the Office to do this.';
const REC_HELD = 'This is still being finished. Check What happened.';
const REC_CALLS = /^(Approve|Not quite|None of these|I don't understand|Skip|Picked [A-D])$/;
function recCells_(row, width) { const out = []; for (let i = 0; i < width; i++) { const v = row ? row[i] : ''; out.push(v === null || v === undefined ? '' : String(v)); } return out; }
// the record's version: a 53-bit fingerprint of its own cells (never its id), as the Sheet displays them
function recFp_(row, width) {
  const s = JSON.stringify(recCells_(row, width)); let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 'v' + (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
// a record's version: its own cells, and its Listing cell when that has words (so a row never tied reads as it did before that column)
function recVer_(tab, row) { const t = REC_TABS[tab], c = recCells_(row, t.width), b = t.bind ? String((row && row[t.bind - 1]) || '').trim() : '';
  return b ? recFp_(c.concat([b]), t.width + 1) : recFp_(c, t.width); }
function recIdOf_(tab, row) { const id = String((row && row[REC_TABS[tab].width]) || '').trim(); return REC_ID.test(id) ? id : ''; }
// what a screen sends for a record it shows: its id (blank until the engine gives it one) and the version it read
function recRef_(tab, row) { return { id: recIdOf_(tab, row), ver: recVer_(tab, row) }; }
function recHome_(s) { const m = String(s || '').toLowerCase().replace(/street/g, 'st').replace(/[^a-z0-9 ]/g, ' ').match(/^\s*(\d+)\s+(\S+)(?:\s+(\S+))?/); return m ? m.slice(1).filter(Boolean).join(' ') : ''; }
function recAccepted_(st) { st = String(st || ''); return /accept|mutual|pending|under contract/i.test(st) && !/not accepted|unaccepted/i.test(st); }
function recWho_(r) { const t = String(r[2] || 'Offer'), m = /\(([^)]+)\)/.exec(t); return m ? m[1] : t.trim().split(/\s+/).slice(-1)[0]; }
// Which listing an offer belongs to (R6, Dec 6 review). A listing is a home (its whole street address, unit and direction included, and
// its city) and a transaction (the Listings row it was listed on: its tag, from the row's portal code, or from its address and city
// when it has none yet). Only a listing with its portal code has a tag anyone writes: before its code, nothing is tied to it. Two rows of
// one home with the same tag (the same portal code, or neither with one) can't be told apart: nothing counts for either until one gets
// its own code. An offer counts for a listing only on a verified binding:
//  - its Listing cell (Offers S) carries that listing's tag: tied when it was logged from that listing, or by Chris's tap; or
//  - with no tag, its address names that home's whole street address and exactly its city (", WA" and a ZIP aside; or the City cell's
//    words outside a bracket, "Bonney Lake (Tehaleh)" also being "Bonney Lake"), that home was listed only once, and the offer isn't
//    dated before the listing's Listed date.
// A Removed Listings row with its own portal code is still that home's earlier listing (its tag and date stay evidence; it's never on
// the market); a Removed copy of a live listing (its tag, in any spelling) is set aside, and one without a code only marks its tag as once
// there (old); either one on another Listed date says the home was listed before (prior), so no untied row binds by its address alone. A tag
// that names no listing at all (its row deleted, or a code changed by hand) is never read as untied: the row is unclear until Chris
// ties it.
// Anything less is a candidate, never a match: an offer without a city, a city that only starts the same ("Bonney Lake Heights"), or a
// home listed more than once (an old offer at the same address is never the new listing's). A candidate is shown and holds the
// listing's saves and the ripple until it's tied; nothing is moved for it. Listings rows are one home only when street address and
// city agree word for word, so a row never borrows another row's city.
const REC_SHORT = { street: 'st', avenue: 'ave', av: 'ave', road: 'rd', drive: 'dr', lane: 'ln', court: 'ct', place: 'pl', boulevard: 'blvd', highway: 'hwy', parkway: 'pkwy', terrace: 'ter',
  circle: 'cir', north: 'n', south: 's', east: 'e', west: 'w', northeast: 'ne', northwest: 'nw', southeast: 'se', southwest: 'sw', apartment: 'unit', apt: 'unit', suite: 'unit', ste: 'unit', washington: 'wa' };
function recAddr_(s) { const out = []; String(s || '').toLowerCase().replace(/#/g, ' unit ').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).forEach(w => { if (!w) return; w = REC_SHORT[w] || w;
  if (!(w === 'unit' && out[out.length - 1] === 'unit')) out.push(w); }); return out.join(' '); }
function recTok_(s) { const a = recAddr_(s); return a ? a.split(' ') : []; }
function recPre_(x, y) { if (x.length > y.length) return false; for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false; return true; }   // y starts with x
function recPlace_(c) { return c.filter((w, i) => w !== 'wa' && w !== 'usa' && w !== 'us' && !/^\d{5}$/.test(w) && !(/^\d{4}$/.test(w) && /^\d{5}$/.test(c[i - 1] || ''))); }   // city words only: never the state, a ZIP (or the +4 right after it) or the country
const REC_GONE = /sold|closed|expired|withdrawn|cancel/i;   // a Listings status that is off the market
function recTagIn_(s) { const m = /\bL-([a-z0-9]{8})\b/i.exec(String(s || '')); return m ? 'L-' + m[1].toLowerCase() : ''; }   // a listing tag written in a cell
// a Listings row's transaction tag (A address, B city, H portal code): never the portal code itself, which is a sign-in. Without a code,
// its address and city words (", WA" or a ZIP aside, so a respelled city is the same listing)
function recTag_(r) { r = r || []; const code = String(r[7] || '').trim().toUpperCase();
  return 'L-' + recFp_([code ? 'code ' + code : 'row ' + recAddr_(r[0]) + ' | ' + recPlace_(recTok_(r[1])).join(' ')], 1).slice(1, 9).padStart(8, '0'); }
// a date cell as yyyy-mm-dd, whether it reads as a Date (the engine) or as the Sheet shows it (the screens); other words as written
function recDay_(v) { const s = String(v == null ? '' : v).trim(); if (!s) return '';
  const m = !(v instanceof Date) && /^(\d{4})-(\d\d)-(\d\d)(?:[ T]|$)/.exec(s); if (m) return m[1] + '-' + m[2] + '-' + m[3];   // "2026-12-06" or "2026-12-06 14:05" as written, the same in every browser
  const d = v instanceof Date ? v : new Date(s.replace(/^(\d{4})-(\d\d)-(\d\d)$/, '$1/$2/$3')), p = n => String(n).padStart(2, '0');
  return isNaN(d) ? s : d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
function recCity_(x, y) { const n = Math.min(x.length, y.length); for (let i = 0; i < n; i++) if (x[i] !== y[i]) return false; return true; }   // a row's city agrees when every word matches as far as the shorter goes; a row without one agrees with any (it then binds only where its street address names one home)
// the Listings tab (A address, B city, D status, H portal code) as homes: { a: street address words, c: city words, names: the city
// as it may be written (exactly), tags: every listing of it (and Removed ones with their own code), rows: how many listings it has had,
// dup: two live rows share a tag (the same row written twice, its code, Listed date, status, price and city alike, is one listing), coded: the tags made from
// a portal code (the only ones written into a row), day: each listing's Listed date, pre: each listing's tag before its code, sig: its row as
// written, old: the tags of Removed rows without a code, prior: a Removed row on another Listed date (an earlier listing), live: a
// row not Removed, cur: its listings on the market, last: its latest listing not Removed (by Listed date), bad: the row of the listing it
// is now when that row's own address and city disagree (recClash_; [A, B, kind]): such a home binds nothing until Chris fixes it }
function recHomes_(listings, pool) { const out = [], gone = r => /removed/i.test(String((r || [])[3] || ''));   // live rows first: a Removed row is only evidence
  (listings || []).filter(r => !gone(r)).concat((listings || []).filter(gone)).forEach(r => { r = r || []; let a = recEnd_(recTok_(r[0]), 2); const w = recTok_(r[1]), c = recPlace_(w), c2 = recPlace_(recTok_(String(r[1] || '').replace(/\([^)]*\)/g, ' ')));
    if (a.length < 2 || /^address$/i.test(String(r[0]).trim())) return;
    const clash = !gone(r) && recClash_(r);   // its own A and B disagree: while it's the home's listing now, the home binds nothing until Chris fixes the row
    [w, c].some(v => v.length && a.length > v.length + 1 && recPre_(v, a.slice(a.length - v.length)) && (a = a.slice(0, a.length - v.length)));   // the city written in the address too, as the City column has it ("\u2026, Bonney Lake, WA") or as its city words
    let h = out.filter(x => x.a.join(' ') === a.join(' ') && x.c.join(' ') === c.join(' '))[0];   // one home per street address and city exactly: a row without its city is never merged into one with a city (or the other way), so it never borrows one
    const tag = recTag_(r), day = recDay_(r[8]), code = String(r[7] || '').trim(), st = String(r[3] || ''), sig = [st, r[2], r[1]].map(v => String(v || '').trim().toLowerCase()).join('|'), who = recSellers_(r[4]), near = x => x.live && recCould_(recRowAt_(r), x);   // near: a live home this row's street (or a shorter form of it) and city could be
    const same = gone(r) && (h && h.tags.indexOf(tag) >= 0 ? h : out.filter(x => x.live && x.tags.indexOf(tag) >= 0)[0]);
    if (same) { if ((code ? day && same.day[tag] !== day || recOthers_(who, same.who[tag]) : !(day && same.day[tag] === day && recSameSellers_(who, same.who[tag])))) same.prior = true; return; }   // a Removed copy of a live listing (its tag): set aside, and evidence of an earlier listing unless it's surely the same one (its code; without one, its Listed date) and its sellers don't differ
    if (gone(r) && !code) { out.filter(x => x === h || near(x)).forEach(x => {   // its home, and each listed home its street and city could be
        if (day && Object.keys(x.pre).some(t => x.pre[t] === tag && x.day[t] === day && recSameSellers_(who, x.who[t]))) return;   // the live row before its code: the same Listed date (never two blanks) and the same sellers, both named
        if (x.old.indexOf(tag) < 0) x.old.push(tag); x.prior = true; }); return; }   // a Removed row without a code: never a home of its own; unless it's the live row before its code (same Listed date), evidence of an earlier listing
    if (!h) out.push(h = { a: a, c: c, names: [c, c2].map(v => v.join(' ')).filter((v, i, l) => v && l.indexOf(v) === i), badT: {}, tags: [], rows: 0, dup: false, coded: [], day: {}, pre: {}, sig: {}, who: {}, old: [], prior: false, live: false, cur: [], last: '', at: '' });
    if (clash) h.badT[tag] = [String(r[0]).trim(), String(r[1] || '').trim(), clash];   // badT: each listing (by tag) whose row's address and city disagree
    if (gone(r)) { h.tags.push(tag); h.rows++; h.coded.push(tag); h.day[tag] = day; h.who[tag] = who; out.forEach(x => { if (x !== h && near(x)) x.prior = true; }); return; }   // an earlier listing with its own code (and history for each listed home it could be)
    if (h.tags.indexOf(tag) < 0) { h.tags.push(tag); h.rows++; if (code) h.coded.push(tag); h.day[tag] = day; h.pre[tag] = recTag_([r[0], r[1]]); h.sig[tag] = sig; h.who[tag] = who; } else if (!(code && day && h.day[tag] === day && h.sig[tag] === sig)) h.dup = true;   // the same row written twice (code, Listed date, status, price and city all alike) is one listing
    h.live = true; if (!REC_GONE.test(st) && h.cur.indexOf(tag) < 0) h.cur.push(tag);
    if (!h.last || day >= h.at) { h.last = tag; h.at = day; } });   // the latest Listed date (a row without one counts as the oldest; a tie goes to the lower row)
  out.forEach(h => { const l = recLive_(h); h.bad = (l ? [l] : h.cur.length ? h.cur : Object.keys(h.badT)).filter(t => h.badT[t]).map(t => h.badT[t]); });   // bad: the listing it is now disagrees with itself (an earlier listing's row never holds a clean new one); with no one listing now, any on the market
  out.forEach(h => { h.n = (pool || listings || []).filter(r => recCould_(recRowAt_(r || []), h)).length; });   // n: every Listings row ever (Removed, copies, any spelling, any city; pool: the whole tab) that could be this home
  return out; }
// a Listings row's street read on its own, never with B's help: A up to its first comma (a unit after it kept; a state or ZIP at its end
// set aside), so a city written in A never hides the street. null for a header or a row too short to read.
function recRowAt_(r) { if (!r[0] || /^address$/i.test(String(r[0]).trim())) return null; const parts = String(r[0]).split(','); let k = 1; while (k < parts.length && /^\s*(#|(unit|apt|apartment|suite|ste)\b)/i.test(parts[k])) k++;
  const s = recEnd_(recTok_(parts.slice(0, k).join(' ')), 2), b = String(r[1] || '');
  return s.length < 2 ? null : { s: s, c: [recPlace_(recTok_(b)), recPlace_(recTok_(b.replace(/\([^)]*\)/g, ' ')))], unsure: (parts.length < 2 && !String(r[1] || '').trim()) || recLoose_(s) }; }   // c: its city in B (as written, and without a part in brackets); unsure: where its street ends and a city begins can't be told (no comma and no city in B, or recLoose_)
// whether a Listings row's own address (A) and city (B) disagree, so neither can be trusted to say which home it is: the last city written
// in A after the comma that ends its street isn't B's (a lot, space, unit or other number, a state or ZIP, and a part in brackets
// (or country) set aside; Mt and Mount, Ft and Fort, St and Saint, Pt for Port or Point, Is, Pk, Hts, Hbr, Lk, Vly, Bch, Spgs, Ctr, Crk and Fed alike; a neighborhood before the city, or one part of B, is fine), a city in A is B's city without the direction it starts with ("\u2026, Wenatchee"
// with East Wenatchee), a direction on its own between A's commas that a unit or B's city could take, or B's city starting with a
// direction run into A with no comma before it ("#5-E Wenatchee" or "Unit 5 E Wenatchee" with East Wenatchee: that direction could be
// the unit's or the street's). Such a listing binds nothing on any path (its address, a tag, a tie or the memory) until Chris fixes the
// row. A county, "City of" or "Unincorporated" in B or in A's city parts is 'unsure': which city it is can't be proved, so it's held too.
// A street that, with only a proved city (B's, at its end) set aside, doesn't end in a street type word and at most a direction and a
// unit is 'run' too (recStreetOk_): "100 Main St Seattle" with Tacoma, or "100 Broadway", can't be told from a longer street.
const REC_TOWN = { mount: 'mt', fort: 'ft', saint: 'st', port: 'pt', point: 'pt', island: 'is', park: 'pk', heights: 'hts', harbor: 'hbr', lake: 'lk', valley: 'vly', beach: 'bch', springs: 'spgs', center: 'ctr', creek: 'crk', federal: 'fed' };
function recClash_(r) {   // '' when they agree; 'city' when A names another city; 'run' when where A's street ends can't be told; 'unsure' when which city can't be proved
  const key = w => w.map(x => REC_TOWN[x] || x).join('');   // a city's words as one key (SeaTac and Sea-Tac alike)
  const place = x => { const w = recPlace_(recTok_(String(x || '').replace(/\([^)]*\)/g, ' ')));   // a part's city words: a part in brackets, a state, ZIP or country set aside
    return (w.length > 1 || w[0] !== 's') && w.every(v => ['wash', 'state', 'united', 'states', 'of', 'america', 'u', 's', 'a'].indexOf(v) >= 0) ? [] : w; };
  const B = String(r[1] || ''), A = String(r[0] || ''), parts = A.split(','); let k = 1; while (k < parts.length && /^\s*(#|(unit|apt|apartment|suite|ste)\b)/i.test(parts[k])) k++;
  const bk = place((/\(([^)]*)\)/.exec(B) || [])[1] || ''), b0 = B.split(/,|\s-\s|\//).map(place).filter(w => w.length), bp = b0.length ? b0 : bk.length ? [bk] : []; if (!bp.length) return recStreetOk_(recEnd_(recTok_(parts.slice(0, k).join(' ')), 2)) ? '' : 'run';   // B's city parts ("Bonney Lake, Tehaleh", "Puyallup - South Hill", "East Wenatchee/Douglas")
  if ([B].concat(parts.slice(k)).some(x => (w => w.some((v, i) => /^(county|co|cnty|cty|unincorporated)$/.test(v) || (v === 'city' && w[i + 1] === 'of')))(recTok_(x)))) return 'unsure';   // a county, "City of" or "Unincorporated" in its city: which city it is can't be proved, so it's held
  const bs = [[].concat.apply([], bp)].concat(bp), names = bs.concat([bk]).filter(v => v.length).map(key);   // B whole, each of its parts, or only the part in brackets ("Bonney Lake (Tehaleh)")
  const s = recEnd_(recTok_(parts.slice(0, k).join(' ')), 2), lone = x => (w => w.length === 1 && REC_DIRS.test(w[0]))(place(x)), dir = bs.some(v => REC_DIRS.test(v[0]));
  if (parts.slice(k).some(lone) && (s.indexOf('unit') >= 0 || dir)) return 'run';   // a direction on its own between commas: the street's only when there's no unit and no city starting with one it could be ("4242 Practice Ln, E" in Bonney Lake)
  const cs = parts.slice(k).map(place).map(w => (i => i > 0 ? w.slice(0, i) : w)(w.findIndex(x => /\d/.test(x) || /^(unit|lot|space|spc|sp|bldg|building|fl|floor|rm|room|no|trlr|trailer)$/.test(x)))).filter(w => w.length && !w.some(x => /\d/.test(x)) && !(w.length === 1 && w[0].length < 3)
    && !/^(#|unit|lot|space|spc|sp|bldg|building|fl|floor|rm|room|no|trlr|trailer|upper|lower|rear|front|back|adu|ph|penthouse|basement|bsmt|cottage)$/.test(w[0]));   // the city parts after A's street (a unit, lot or other number after a city in the same part cut off: "\u2026, Seattle #5")
  const segs = A.split(',').filter(x => place(x).length), last = place(segs[segs.length - 1]).join(' '), full = recEnd_(recTok_(A), 2);
  const ran = (w, v) => w.length > v.length + 1 && recPre_(v, w.slice(w.length - v.length));   // words that end in a city with more before them
  const st = (w => { for (let n = w.length - 2; n > 0; n--) if (names.indexOf(key(w.slice(w.length - n))) >= 0) return w.slice(0, w.length - n); return w; })(s);   // its street with only a city proved set aside: B's city, if A's street ends with it (a one-letter direction left right before it could be the city's: "100 Main St W Richland" with Richland, so it's held; NE, SW and the like never start a city)
  return (cs.length > 0 && names.indexOf(key(cs[cs.length - 1])) < 0 && names.indexOf(key([].concat.apply([], cs))) < 0)   // the city A ends with isn't B's
    || cs.some(c => names.indexOf(key(c)) < 0 && bs.some(v => REC_DIRS.test(v[0]) && v.length > 1 && key(c) === key(v.slice(1)))) ? 'city'   // B's city without its direction
    : dir && bs.some(v => REC_DIRS.test(v[0]) && (ran(s, v) || (ran(full, v) && !(segs.length > 1 && last === v.join(' '))))) || !recStreetOk_(st) || (st.length < s.length && /^[nsew]$/.test(st[st.length - 1])) ? 'run' : ''; }   // B's city, starting with a direction, run into A with no comma before it
// whether a street's words end where a street ends: its street type words together (St, Ave, Rd, Way, Trail..., or a pair such as
// "Ave Ct" or "Loop Rd"; a "St" right after its number, as in St Paul Ave, aside; never after a direction, as "E St" is a street), never after other words that follow a
// numbered street ("320th Federal Way", "320 Federal Way"), then at most a route number after Hwy or SR, a direction (N.E. with its dots too) and a unit,
// lot, space or building (a number or one letter, then at most one more: "Unit 5 E", "#5-A", "Space 12"). Like recLoose_, but no other
// words, so a city left in it ("100 Main St Seattle", "100 Main St Federal Way") or a street with no type ("100 Broadway") can't be
// told from a longer street, and its listing is held. (A city run into a street with no type of its own and no number, "100 Main
// University Place", reads as a street named that: where it ends can't be told without the comma.)
function recStreetOk_(s) { const ty = w => REC_TYPES.test(w) || /^(trail|square|route|sr)$/.test(w), first = REC_DIRS.test(s[1] || '') ? 2 : 1;
  let at = s.map((w, i) => i && ty(w) ? i : -1).filter(i => i >= 0); if (at.length > 1 && at[0] === 1 && s[1] === 'st') at = at.slice(1);
  if (!at.length || at[at.length - 1] - at[0] !== at.length - 1 || s.slice(first, at[0] - 1).some(w => /^\d+(st|nd|rd|th)?$/.test(w))) return false;
  const t = at[at.length - 1]; let j = t + 1; if (/^(hwy|route|sr)$/.test(s[t]) && /^\d+$/.test(s[j] || '')) j++;
  if (REC_DIRS.test(s[j] || '')) { j++; if (/^[ns]$/.test(s[j - 1]) && /^[ew]$/.test(s[j] || '')) j++; }
  if (/^(lot|space|spc|sp|bldg|building|trlr|trailer)$/.test(s[j] || '') && s[j + 1] === 'unit') j++;   // "Space #12" (# reads as unit)
  if (/^(unit|lot|space|spc|sp|bldg|building|trlr|trailer)$/.test(s[j] || '') && /\d|^[a-z]$/.test(s[j + 1] || '')) { j += 2; if (/^([a-z]|\d+)$/.test(s[j] || '') && /\d/.test(s[j - 1] + (s[j] || ''))) j++; }
  return j === s.length; }
// whether an address names a city after the comma that ends its street
function recCityIn_(s) { const t = recTok_(s), p = recRowAt_([s, '']); return !!(p && recPre_(p.s, t) && recPlace_(t.slice(p.s.length)).length); }
// a street's words without a state, ZIP (or its +4) or country at their end, never fewer than min words
function recEnd_(s, min) { s = s.slice(); while (s.length > min) { const w = s[s.length - 1]; if (s[s.length - 2] !== 'unit' && (w === 'wa' || w === 'usa' || w === 'us' || /^\d{5}$/.test(w) || (/^\d{4}$/.test(w) && /^\d{5}$/.test(s[s.length - 2] || '')))) s.pop(); else break; } return s; }   // (a unit's own number is never a ZIP)
// whether a street's words may run into a city: no street type, or more words after its last one than a direction and a unit
function recLoose_(s) { let li = -1; s.forEach((w, i) => { if (i && REC_TYPES.test(w)) li = i; }); if (li < 0) return true; const tail = s.slice(li + 1); let j = 0;
  if (REC_DIRS.test(tail[j] || '')) j++; if (tail[j] === 'unit' && tail[j + 1]) j += 2; return j < tail.length; }
// whether a row (recRowAt_) could be home h, on any spelling: the same house number, the street's name words of one inside the other's
// (a street type, a direction or city words more or less, in any order), and no unit that clearly differs (recUnitFits_). Its city is
// never used to rule a row out (a city can be written many ways). A direction rules a row out only when both sides state it clearly:
// the row is not unsure (recRowAt_), the home's street is not loose (recLoose_) and the home has a city; otherwise "North Bend" could read as n.
const REC_DIRS = /^(n|s|e|w|ne|nw|se|sw)$/, REC_TYPES = /^(st|ave|rd|ln|dr|ct|pl|blvd|hwy|pkwy|ter|cir|way|loop|trl|sq)$/;
function recCould_(p, h) { if (!p) return false;
  const part = t => { const o = { num: t[0], name: [], dir: [], unit: [] }; for (let i = 1; i < t.length; i++) { const w = t[i]; if (w === 'unit') { o.unit = t.slice(i + 1); break; } else if (REC_DIRS.test(w)) o.dir.push(w); else if (!REC_TYPES.test(w)) o.name.push(w); } return o; };
  const x = part(p.s), y = part(h.a), trim = u => recTrim_(u, p.c || []), sub = (u, v) => u.every(w => v.indexOf(w) >= 0), fits = (u, v) => !u.length || !v.length || (sub(u, v) && sub(v, u)), clear = !p.unsure && !recLoose_(h.a) && h.c.length;   // a direction rules a row out only when both sides state it clearly; a unit only when both are one clean word
  return x.num === y.num && (sub(x.name, y.name) || sub(y.name, x.name)) && recUnitFits_(trim(x.unit), recHomeUnit_(h)) && (!clear || fits(x.dir, y.dir)); }
// whether two units (the words after "unit", "#" or "Apt"; a Listings row's own city in B set aside from its end) could be one: two units each written as one clean word
// differ unless they're the same word or the same number written with a leading zero (1 and 5, 5 and 5A, 5A and 5B, B1 and B10, A and B
// differ; 05 and 5 could be one). A unit written in parts ("5-A", "5 A", or other words after it: a building, a city with no comma) could be
// any unit, so the home holds.
// Two units that could be one are only ever a maybe: never taken as the same unit, and nothing is moved for it.
// a home's unit as its Listings row has it, with any state, ZIP or its own city left at the end of A set aside
function recHomeUnit_(h) { const i = h.a.indexOf('unit'); return i < 0 ? [] : recTrim_(h.a.slice(i + 1), [h.c].concat(h.names.map(n => n.split(' ')))); }
// a unit's words with a state, ZIP or country and then one of its own city's spellings (cities) set aside from their end
function recTrim_(u, cities) { u = recEnd_(u, 1); const c = cities.filter(c => c.length && u.length > c.length && recPre_(c, u.slice(u.length - c.length)))[0]; return c ? u.slice(0, u.length - c.length) : u; }
function recUnitFits_(u, v) { if (!u.length || !v.length || u.length > 1 || v.length > 1 || u[0] === v[0]) return true;
  const n = /^([a-z]*)(\d+)([a-z]*)$/, a = n.exec(u[0]), b = n.exec(v[0]);
  return !!(a && b && a[1] === b[1] && +a[2] === +b[2] && a[3] === b[3]); }
// the listing a home is now: its one listing on the market, or its last one when none is; '' when two are on the market
function recLive_(h) { return h.dup ? '' : h.cur.length === 1 ? h.cur[0] : h.cur.length ? '' : h.last; }
// whose a row is (s: its address; tag: its Listing cell's tag, if any): { h, tag } a verified binding to one listing of home h;
// { cand: [homes], loose: [homes] } homes it could be, never counted (loose: those only by a unit written another way, or run into a city that starts with a direction; cut: those of them by the second); {} none. A shorter street address (no direction or unit) fits nothing.
function recOwner_(homes, s, tag) { const t = recTok_(s); if (t.length < 2) return {};
  let st = homes.filter(h => recPre_(h.a, t) && t[h.a.length] !== 'unit'); const top = Math.max.apply(null, [0].concat(st.map(h => h.a.length))); st = st.filter(h => h.a.length === top);
  const oc = h => recPlace_(t.slice(h.a.length)).join(' '), cf = h => !oc(h) || h.names.some(n => recCity_(n.split(' '), oc(h).split(' '))), fit = h => cf(h) && !odd(h);   // nothing after the street, or a city that agrees
  const odd = h => !unitOf(h.a).length && String(s).indexOf(',') >= 0 && !!p && p.s.length === h.a.length + 1 && recPre_(h.a, p.s) && REC_DIRS.test(p.s[h.a.length]);   // odd: a home without a unit whose street a comma ends one direction past ("100 Main St E, Wenatchee" for 100 Main St in East Wenatchee): never bound, held
  const p = recRowAt_([s, '']), unitOf = a => { const i = a.indexOf('unit'); return i < 0 ? [] : a.slice(i + 1); }, dirs = a => a.slice(1, a.indexOf('unit') < 0 ? a.length : a.indexOf('unit')).filter(w => REC_DIRS.test(w)), cw = p && recPre_(p.s, t) ? recPlace_(t.slice(p.s.length)) : [];
  if (p && cw.length) p.c = [cw];   // the city after its comma is its own city (set aside from its unit's end)
  const may = () => homes.filter(h => (st.indexOf(h) < 0 || (!fit(h) && cw.length && p && p.s.length > h.a.length)) && p && recCould_(p, h) && (!cw.length || !h.c.length || h.names.some(n => recCity_(n.split(' '), cw)))
      && (u => { const v = recHomeUnit_(h); return u.length && v.length && !(u.length === 1 && v.length === 1 && u[0] === v[0]); })(recTrim_(unitOf(p.s), p.c || []))
      && (x => { const y = dirs(h.a); return !x.length || !y.length || x.join(' ') === y.join(' '); })(dirs(p.s)));   // a unit written another way ("5-A" or "5 A" for 5A, "05" for 5) in a city that agrees (after a comma, also a home whose street the row's runs past), no direction before the unit that differs: the homes it could be, never a match by itself
  const dfc = h => !!unitOf(h.a).length && REC_DIRS.test(oc(h).split(' ')[0]), lonely = x => x.split(',').some(y => (w => w.length === 1 && REC_DIRS.test(w[0]))(recPlace_(recTok_(y)))), lone = lonely(String(s).split(',').slice(1).join(',')),   // a direction on its own between commas ("Unit 5, E, Wenatchee", "East" or "E." alike) could be the unit's
      sure = h => !dfc(h) || (!!p && String(s).indexOf(',') >= 0 && !lone && p.s.join(' ') === h.a.join(' '));
  // sure: a unit home whose city starts with a direction (East Wenatchee) reads a record's street only to a comma that ends it there ("#5-E Wenatchee",
  // "Unit 5 East, Wenatchee" or "#5-East Wenatchee" could be unit 5E), never a lone direction between commas ("Unit 5, E, Wenatchee"); on every path (a tag or a tie never settles it). A home whose own Listings row
  // contradicts itself (bad: recClash_) is never bound at all: its rows are only ever candidates until Chris fixes the row.
  const cut = st.filter(h => cf(h) && (odd(h) || !sure(h))), loose = m => m.concat(cut.filter(h => m.indexOf(h) < 0));   // cut: homes it could be only by a direction that could be the street's, the unit's or the city's; with the unit maybes, never bound (rewritten, never tied)
  const b = recNamed_(homes, tag);   // tied to a listing: that one, when the row's own address doesn't say otherwise (a unit written another way does: never bound, even by a tag)
  if (b.length) return b.length === 1 && !b[0].dup && !b[0].bad.length && st.indexOf(b[0]) >= 0 && fit(b[0]) && sure(b[0]) ? { h: b[0], tag: tag } : { cand: b, loose: loose(may()).filter(h => b.indexOf(h) >= 0), cut: cut.filter(h => b.indexOf(h) >= 0) };
  if (tag) { const c0 = st.filter(h => fit(h) || cut.indexOf(h) >= 0), maybe = may().filter(h => c0.indexOf(h) < 0), c = c0.concat(maybe); return c.length ? { cand: c, loose: loose(maybe), cut: cut } : {}; }   // a tag no listing has now is never read as untied: the homes it could be, never a match
  const exact = st.filter(h => !h.bad.length && oc(h) && fit(h) && h.names.indexOf(oc(h)) >= 0 && sure(h));
  if (exact.length === 1 && exact[0].n === 1 && exact[0].rows === 1 && !exact[0].prior && !exact[0].dup) return { h: exact[0], tag: exact[0].tags[0] };   // by address only for a home with exactly one Listings row ever, in any spelling
  const c0 = st.filter(h => exact.indexOf(h) >= 0 || !h.c.length || fit(h) || cut.indexOf(h) >= 0), maybe = may().filter(h => c0.indexOf(h) < 0), cand = c0.concat(maybe);   // no city, or one that only starts the same
  return cand.length ? { cand: cand, loose: loose(maybe), cut: cut.filter(h => cand.indexOf(h) >= 0) } : {}; }   // loose: those it could be only by a unit written another way, never taken as the home's own
// the homes a listing tag names; none for a tag no listing has now
// sellers as name words ("John & Mary Smith": john, mary, smith); two sellers differ only when both are named and share no name word
function recSellers_(v) { return String(v || '').toLowerCase().replace(/&/g, ' ').replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w.length > 1 && w !== 'and'); }
function recOthers_(x, y) { return !!(x && y && x.length && y.length && !x.some(w => y.indexOf(w) >= 0)); }   // evidence they differ (sets history, never collapses)
function recSameSellers_(x, y) { return !!(x && y && x.length && y.length && x.slice().sort().join(' ') === y.slice().sort().join(' ')); }   // evidence they're the same: both named, the same name words
function recNamed_(homes, tag) { return tag ? homes.filter(h => h.tags.indexOf(tag) >= 0) : []; }
// a row (when: its date) dated before listing cur of home h was listed
function recBefore_(h, cur, when) { const d = h ? h.day[cur] : '', w = recDay_(when); return !!(d && /^\d{4}-\d\d-\d\d$/.test(d) && /^\d{4}-\d\d-\d\d$/.test(w) && w < d); }
// an untied row received before the listing it could be was listed, at a home listed more than once: an earlier listing's
function recEarlier_(h, cur, when) { return !!h && (h.rows > 1 || h.prior) && recBefore_(h, cur, when); }
// a Deals row's date for that rule: the earliest of Updated, Contract date and Closing date (a re-saved old deal keeps its contract date)
function recDealDay_(r) { return [(r || [])[0], (r || [])[7], (r || [])[8]].map(recDay_).filter(d => /^\d{4}-\d\d-\d\d$/.test(d)).sort()[0] || ''; }
// what Chris is told about a home whose own Listings row contradicts itself (recClash_)
function recBadSay_(h) { const x = h.bad[0]; return 'The Listings tab has ' + x[0] + ((w => (w.length === 1 && w[0] === 's') || w.some(v => ['wash', 'state', 'united', 'states', 'of', 'america', 'u', 's', 'a'].indexOf(v) < 0))(recPlace_(recTok_(x[1]))) ? ' with the city ' + x[1] : ' with no city') + (x[2] === 'run' ? ', and I can\u2019t tell where its street ends and its city begins' : x[2] === 'unsure' ? ', and I can\u2019t be sure which city it\u2019s in' : ', and they don\u2019t agree'); }
// the listing a screen shows, from its own Listings address (and city, when it gives one): { h } or { amb: [homes] } or {}
function recListing_(homes, address) { const t = recTok_(address);
  let st = homes.filter(h => h.live && recPre_(h.a, t) && t[h.a.length] !== 'unit'); const top = Math.max.apply(null, [0].concat(st.map(h => h.a.length))); st = st.filter(h => h.a.length === top);
  const sc = h => recPlace_(t.slice(h.a.length)).join(' '), named = st.filter(h => sc(h) && h.names.indexOf(sc(h)) >= 0), use = named.length ? named : st.filter(h => !sc(h));
  return use.length === 1 ? { h: use[0] } : use.length ? { amb: use } : {}; }
// the listing a screen shows (recListing_), where the screen's street (the Desk's street alone, or the Office's A; a unit after a comma kept) can also be a row that disagrees
// with itself: that row's home when nothing else is; never a clean listing in its place, and fail closed (amb) when both are on the market
function recWant_(homes, address) { return (w => { if (w.amb) return w; const b = homes.filter(h => h.live && h.bad.length && h.bad.some(x => ((recRowAt_([x[0], '']) || {}).s || []).join(' ') === ((recRowAt_([address, '']) || {}).s || []).join(' ')));   // a row that disagrees whose street (A to its first comma) is the screen's address: the Desk's street alone
    const bm = b.filter(h => h.cur.length);   // (an earlier listing's row off the market never holds a clean listing on it)
    return !b.length || (w.h && b.indexOf(w.h) >= 0) ? w : w.h ? (bm.length ? { amb: [w.h].concat(bm) } : w) : b.length === 1 ? { h: b[0] } : { amb: b }; })(recListing_(homes, address)); }
// the offers that count for a listing (rows: the Offers tab with its header): { at, odd, tie } row indexes, cur (the listing's tag,
// which a tie writes), and err when a save must wait. odd: offers that could be this listing's (shown, never counted); tie: those of
// them a tie would make this listing's (its tag, and nothing in the offer's own address against it).
function recOffersOn_(rows, address, listings) { const homes = recHomes_(listings), want = recWant_(homes, address), A = String(address || '').trim(), bi = REC_TABS.Offers.bind - 1;
  if (recTok_(address).length < 2) return { at: [], odd: [], err: 'This doesn\u2019t say which home.' };
  if (want.amb) return { at: [], odd: [], err: want.amb.some(h => h.bad.length) ? recBadSay_(want.amb.filter(h => h.bad.length)[0]) + ', so I can\u2019t tell which listing ' + A + ' is. Fix the address or city on the Listings tab, then refresh.' : want.amb.some(h => !h.c.length) ? 'A Listings row for ' + A + ' has no city, so I can\u2019t tell which listing it is. Add the city (or remove the extra row) in the Listings tab, then refresh.'
    : 'More than one listing matches ' + A + '. Make the addresses in the Listings tab tell them apart (unit or city), then refresh.' };
  const t0 = recTok_(address), at = [], odd = [], unit = [], ran = [], held = [], live = r => r[1] && !/withdrawn|rejected|expired/i.test(String(r[9] || ''));
  if (!want.h) { const longer = homes.filter(h => h.live && t0.length < h.a.length && recPre_(t0, h.a));   // the screen's address is a shorter form of a listing's
    for (let i = 1; i < (rows || []).length; i++) { const r = rows[i] || []; if (live(r) && recTok_(r[1])[0] === t0[0]) odd.push(i); }
    return { at: [], odd: odd, err: longer.length ? 'The Listings tab has ' + A + ' with more to its address (direction or unit). Use the whole address here, then refresh.'
      : 'There\u2019s no listing for ' + A + ' in the Listings tab, so no offer can be tied to it. Add it there, then refresh.' }; }
  const L = want.h, cur = recLive_(L), tie = [], later = [];   // later: offers a tie will make this listing's once it has its portal code
  if (L.dup) return { at: [], odd: [], tie: [], err: 'Two Listings rows for ' + A + ' have the same portal code (or neither has one yet), so I can\u2019t tell this listing from the earlier one. Give this listing its own portal code in the Listings tab, then refresh.' };
  const can = L.c.length && L.coded.indexOf(cur) >= 0;   // only a listing with its portal code is tied to
  if (!cur) return { at: [], odd: [], tie: [], err: 'Two Listings rows for ' + A + ' are on the market. Mark the old one Sold, Withdrawn or Removed, then refresh.' };
  if (L.bad.length) return { at: [], tie: [], err: recBadSay_(L) + ', so I can\u2019t tie or count any offer for it. Fix the address or city on the Listings tab, then refresh.',   // its own row contradicts itself: nothing binds it
    odd: (rows || []).map((r, i) => i && r && live(r) ? i : 0).filter(i => { if (!i) return false; const tg = recTagIn_(rows[i][bi]), o = recOwner_(homes, rows[i][1], tg); return !(tg && L.tags.indexOf(tg) >= 0 && tg !== cur) && !(o.cand && !tg && recEarlier_(L, cur, rows[i][0])) && (o.cand ? o.cand.indexOf(L) >= 0 : !o.h && recTok_(rows[i][1])[0] === L.a[0]); }) };   // its offers shown (never counted), so the screen says why
  for (let i = 1; i < (rows || []).length; i++) { const r = rows[i] || []; if (!live(r)) continue;
    const tg = recTagIn_(r[bi]), o = recOwner_(homes, r[1], tg);
    if (o.h === L) { if (o.tag !== cur) continue;   // tied to an earlier listing of this home: that listing's history, never this one's
      if (tg || !recBefore_(L, cur, r[0])) at.push(i); else { odd.push(i); (can ? tie : later).push(i); } }   // untied and dated before this listing: nothing says it's this one's
    else if (o.cand && o.cand.indexOf(L) >= 0 && !tg && recEarlier_(L, cur, r[0])) continue;   // untied, and received before this listing was listed: an earlier one's
    else if (o.cand ? o.cand.indexOf(L) >= 0 : !o.h && recTok_(r[1])[0] === L.a[0]) { odd.push(i); if ((o.cut || []).indexOf(L) >= 0) ran.push(i); else if ((o.loose || []).indexOf(L) >= 0) unit.push(i); else if (tg && tg === cur && o.cand && o.cand.length === 1 && o.cand[0] === L) held.push(i); if (recOwner_(homes, r[1], cur).h === L) (can ? tie : later).push(i); } }   // could be this listing's, or has its number and fits none (unit: only by a unit written another way)
  const fix = odd.filter(i => tie.indexOf(i) < 0 && later.indexOf(i) < 0 && unit.indexOf(i) < 0 && ran.indexOf(i) < 0 && held.indexOf(i) < 0), who = l => l.map(i => recWho_(rows[i])).join(', ');
  const one = (l, how, fix) => l.length ? 'The ' + (l.length > 1 ? 'offers from ' : 'offer from ') + who(l) + ' ' + how(l.length > 1) + ', so a tie won\u2019t settle ' + (l.length > 1 ? 'them' : 'it') + '. If ' + (l.length > 1 ? 'they\u2019re' : 'it\u2019s') + ' this listing\u2019s, ' + fix + '.' : '';
  const plain = [one(unit, m => m ? 'write the unit another way' : 'writes the unit another way', 'write the unit as ' + A + ' does' + (unit.every(i => recCityIn_(rows[i][1])) ? '' : ' and add the city after a comma')), one(ran, m => m ? 'don\u2019t show whether the direction in them belongs to the street, the unit or the city' : 'doesn\u2019t show whether the direction in it belongs to the street, the unit or the city', 'write the address as the Listings tab has it, with a comma before the city'), one(held, m => m ? 'carry this listing\u2019s tag, but their addresses aren\u2019t this listing\u2019s' : 'carries this listing\u2019s tag, but its address isn\u2019t this listing\u2019s', 'make its address and the Listings tab agree')].filter(Boolean).join(' ');   // the same advice the engine gives
  return { at: at, odd: odd, tie: tie, cur: can ? cur : '', err: !L.c.length ? 'Add the city for ' + A + ' in the Listings tab, then refresh.'   // a listing without its city isn't a whole address: shown, never saved
    : !can && odd.length ? [later.length ? 'The Offers tab has ' + who(later) + ' that I can\u2019t tie to ' + A + ' until it has its portal code (it\u2019s made when you launch). Add the code in the Listings tab, then tie ' + (later.length > 1 ? 'them.' : 'it.') : 'Add the portal code for ' + A + ' in the Listings tab when you launch.',
      fix.length ? 'The Offers tab has ' + who(fix) + ' under an address that isn\u2019t quite this listing\u2019s. Make it match the Listings tab (unit and city too), then refresh.' : '', plain].filter(Boolean).join(' ')   // only the offers a tie will settle are named for one
    : [tie.length ? 'The Offers tab has ' + who(tie) + ' that I can\u2019t tie to this listing on my own. If they\u2019re this listing\u2019s, tap \u201cTie to this listing\u201d on each one, then save again.' : '',
      fix.length ? 'The Offers tab has ' + who(fix) + ' under an address that isn\u2019t quite this listing\u2019s. Make it match the Listings tab (unit and city too), then refresh.' : '', plain].filter(Boolean).join(' ') }; }
// whether a row (s: its address; tag: a listing tag it carries) counts for the listing a screen shows, by the same rule as the engine
function recCounts_(listings, address, s, tag, when) { const homes = recHomes_(listings), want = recWant_(homes, address); if (!want.h || !want.h.c.length) return false;
  const o = recOwner_(homes, s, tag || ''), cur = recLive_(want.h); return o.h === want.h && o.tag === cur && (!!tag || !recBefore_(want.h, cur, when)); }
// Find the record a screen means. By id when it has one; otherwise the one row whose words are exactly what the screen read.
function recFind_(tab, rows, ref) {
  const t = REC_TABS[tab]; if (!t || !ref || typeof ref.ver !== 'string' || typeof ref.id !== 'string') return { err: 'changed' };
  const hits = [], blank = recFp_([], t.width);   // a blank row is never a record, so a screen that lost its row can't land in an empty one
  if (ref.ver === blank) return { err: 'changed' };
  if (ref.id) { for (let i = 1; i < rows.length; i++) if (String((rows[i] || [])[t.width] || '').trim() === ref.id) hits.push(i);
    if (hits.length !== 1) return { err: hits.length ? 'twice' : 'changed' };
    return recVer_(tab, rows[hits[0]]) === ref.ver ? { at: hits[0] } : { err: 'changed' }; }
  for (let i = 1; i < rows.length; i++) if (recVer_(tab, rows[i]) === ref.ver) hits.push(i);
  return hits.length === 1 ? { at: hits[0] } : { err: hits.length ? 'same' : 'changed' };
}
function recText_(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, n); }
// req: what the screen asked; tabs: { [tab]: display values, header first; Listings for an offer }; ctx: { who, now (the save's time, as text) }.
// Gives { ok: false, code, reason } (nothing to write), or { ok: true, tab, cells: [{ at, col, value, text }], targets, hub, what }.
// cells: at = index in rows (Sheet row = at + 1), col = 1-based column; text = keep as typed (never a formula).
function recPlan_(req, tabs, ctx) {
  const no = (code, reason) => ({ ok: false, code: code, reason: reason || REC_CHANGED });
  const who = recText_(ctx && ctx.who, 40).replace(/[^\p{L} .'\u2019-]/gu, '') || 'Agent';
  const tab = REC_KINDS[req && req.kind]; if (!tab) return no('kind', 'That isn\u2019t something this can save.');
  const rows = (tabs && tabs[tab]) || [];
  const one = ref => { const f = recFind_(tab, rows, ref); if (!f.err) return { at: f.at, r: rows[f.at] };
    return { bad: f.err === 'same' ? no('same', 'Two rows in ' + tab + ' read exactly the same, so I can\u2019t tell which one you meant. Remove the extra one in the Sheet, then refresh.') : no(f.err === 'twice' ? 'twice' : 'changed') }; };
  const done = (cells, targets, what, hub) => ({ ok: true, tab: tab, cells: cells, targets: targets, what: what, hub: hub || null });
  if (req.kind === 'bind') {   // Chris says an offer the screen showed as unclear is this listing's: its Listing cell gets the listing's tag
    const on = recOffersOn_(rows, req.address, tabs.Listings), bc = REC_TABS.Offers.bind; if (!on.cur) return no('home', on.err);
    if (String(req.tag || '') !== on.cur) return no('changed');   // the listing was relisted (or changed) since the screen loaded
    const f = one(req.ref); if (f.bad) return f.bad; if (on.tie.indexOf(f.at) < 0) return no('changed');   // only an offer shown as unclear here, which the tie makes this listing's
    const was = String(f.r[bc - 1] || '').trim(), wt = recTagIn_(was);
    if (was && (!wt || recNamed_(recHomes_(tabs.Listings), wt).length)) return no('kind', 'That offer\u2019s Listing cell already says something. Clear it in the Offers tab if it\u2019s wrong, then refresh.');   // never over another tie (one naming no listing now may be replaced)
    return done([{ at: f.at, col: bc, value: String(req.address || '').trim() + ' \u00b7 ' + on.cur, text: true }], [f.at], 'Offer tied to ' + String(req.address || '').trim() + ': ' + recWho_(f.r));
  }
  if (req.kind === 'offer') {
    const on = recOffersOn_(rows, req.address, tabs.Listings), k = recHome_(req.address); if (on.err) return no('home', on.err);   // never another listing's offer
    const live = on.at, seen = Array.isArray(req.seen) ? req.seen : [];
    if (!seen.length || seen.length !== live.length) return no('changed');   // an offer was logged, withdrawn or moved since the screen loaded
    const at = []; for (let i = 0; i < seen.length; i++) { const f = one(seen[i]); if (f.bad) return f.bad; if (live.indexOf(f.at) < 0 || at.indexOf(f.at) >= 0) return no('changed'); at.push(f.at); }
    let acc = -1; if (req.accept) { const f = one(req.accept); if (f.bad) return f.bad; if (at.indexOf(f.at) < 0) return no('changed'); acc = f.at;
      if (at.some(i => i !== acc && recAccepted_(rows[i][9]))) return no('changed'); }   // another offer is already marked accepted
    const cells = [], moves = [];
    at.forEach(i => { const st = String(rows[i][9] || '');
      const to = acc >= 0 ? (i === acc ? 'Accepted' : /^received|^countered/i.test(st) ? 'Not accepted' : st) : (recAccepted_(st) || /not accepted/i.test(st) ? 'Received' : st);
      if (to !== st) { cells.push({ at: i, col: 10, value: to }); moves.push(recWho_(rows[i]) + ' \u2192 ' + to); } });
    if (!cells.length) return no('changed');   // nothing would change: the screen is out of date
    const what = acc >= 0 ? 'offer accepted' : 'offers reopened';
    return done(cells, at, what + ': ' + moves.join('; '), ['offer-status:' + k, what, moves.join('; ')]);
  }
  const f = one(req.ref); if (f.bad) return f.bad;
  if (req.kind === 'mchange') {
    if (req.status === 'Approved') return done([{ at: f.at, col: 5, value: 'Approved' }], [f.at], 'Marketing change approved: ' + recText_(f.r[2], 60));
    const note = recText_(req.note, 1000); if (req.status !== 'Redo' || !note) return no('kind', 'Say what should change.');
    return done([{ at: f.at, col: 4, value: (String(f.r[3] || '') + ' \u00b7 ' + who + ': ' + note).replace(/^ \u00b7 /, '').slice(0, 4000), text: true }, { at: f.at, col: 5, value: 'Redo' }], [f.at], 'Marketing change sent back: ' + recText_(f.r[2], 60));
  }
  if (req.kind === 'review') {
    if (req.undo === true) return done([{ at: f.at, col: 14, value: 'Undo' }], [f.at], 'Improvement undo: ' + recText_(f.r[2], 60));
    if (!REC_CALLS.test(String(req.call || ''))) return no('kind', 'That isn\u2019t one of the choices.');
    return done([{ at: f.at, col: 10, value: String(req.call) }, { at: f.at, col: 11, value: recText_(req.note, 1000), text: true }], [f.at], 'Improvement ' + req.call + ': ' + recText_(f.r[2], 60));
  }
  // answer: a seller's question, answered (or an auto-answer fixed) in the agent's words
  const text = recText_(req.text, 2000); if (!text) return no('kind', 'Write the answer first.');
  return done([{ at: f.at, col: 7, value: text, text: true }, { at: f.at, col: 8, value: who }, { at: f.at, col: 9, value: req.fix ? 'Fixed by ' + who : 'Answered' }, { at: f.at, col: 10, value: String((ctx && ctx.now) || ''), text: true }],
    [f.at], (req.fix ? 'Answer fixed: ' : 'Answered: ') + recText_(f.r[4], 60));
}
// The row as it must read after the save: its cells with the planned values.
function recAfter_(tab, row, cells, at) { const t = REC_TABS[tab], out = recCells_(row, t.width); if (t.bind) out[t.bind - 1] = String((row && row[t.bind - 1]) || '');
  cells.forEach(c => { if (c.at === at) out[c.col - 1] = String(c.value); }); return out; }
// One fingerprint of a request, without its save id or sign-in, so a reused save id with different words is told apart from a retry.
function recSig_(req) { const keep = {}; ['kind', 'address', 'accept', 'seen', 'ref', 'tag', 'status', 'note', 'call', 'undo', 'text', 'fix', 'who'].forEach(k => { if (req && req[k] !== undefined) keep[k] = req[k]; });
  return recFp_([JSON.stringify(keep)], 1); }
/* ---------- R6 record plan: END ---------- */
/* ---------- R6 \u00b7 Writes that matter, by record identity (Dec 5, 2026) ----------
   op 'record' from the Office and the web Desk: an offer's status (Mark accepted / Not accepted after all), a marketing change's
   Approve / Not quite, an improvement review call or Undo, and a seller question's answer. Each used to write by the row number the
   screen loaded, so a row inserted or changed in between could take the write. Now:
   - the record is found by its Record id (a column at the end of its tab), or, before it has one, by its exact words (recFind_);
     an offer belongs to a listing by its whole address, unit, city and direction included (recOffersOn_), never by number and street;
   - the version the screen read (a fingerprint of the record's cells) must still be the version in the Sheet, or nothing is written
     and the screen says "This changed since you opened it. Refresh.";
   - it runs under the script lock, so two engine saves never interleave;
   - every save is a durable intent before any record changes: a "Record saves" row with the save id, the exact record ids, each
     record's version before and after, and the cells to write (State: pending). Then the rows are written and read back (saved),
     the Hub done line goes in, tagged with the save id so it's there exactly once (done). A save that stops part way (a timeout, a
     Sheets error) is finished from that row by a retry with the same save id or by the engine's next pass (recSettle_), and only
     when every record still reads as it did before or as planned. Otherwise it's a conflict: nothing more is written, it's listed in
     What happened, and the queue (watch_) and ripple_ leave those records alone until Chris writes Checked in its State;
   - every save not finished yet is listed in "Open saves" (written before its intent, removed once it's done or Checked), so an
     unfinished save is found however long the log grows. A record is held while any open save names it, and a new save that
     touches a held record is refused ("This is still being finished. Check What happened.") rather than planned on part-written rows;
   - a save id reused for a different request is refused.
   A record gets its id the first time one of these saves touches it (the Record id header is added then too, never over anything);
   recordIds() gives every row one at once when Chris runs it. A hand edit landing mid-save is caught by the version checks, not
   prevented. Nothing here sends, drafts or publishes. */
const REC_LOG_HEADERS = ['When', 'Kind', 'Tab', 'Records', 'What', 'Save id', 'Request', 'By', 'State', 'Updated', 'Plan', 'Hub done'];
const REC_LOG_SCAN = 3000;
function recCol_(n) { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; }
function recNewId_() { return 'rec-' + String(Utilities.getUuid()).replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 16); }
function recNow_() { return Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd HH:mm'); }
function recMaxCols_(sh, t) { return typeof sh.getMaxColumns === 'function' ? sh.getMaxColumns() : Math.max(t.id, t.bind || 0); }
// the tab's display values (what the screens read), padded to the Record id column, header first
function recRead_(sh, t) { const last = sh.getLastRow(), n = Math.max(t.id, t.bind || 0), w = Math.min(n, recMaxCols_(sh, t)); if (!last) return [];
  return sh.getRange(1, 1, last, w).getDisplayValues().map(r => { r = r.slice(); while (r.length < n) r.push(''); return r; }); }   // to the Record id column (and the Listing column, where a tab has one)
// '' when the Record id column is ours (or free); otherwise why nothing may be written there
function recSetup_(tab, rows, kind) { const t = REC_TABS[tab], head = String((rows[0] || [])[t.id - 1] || '').trim(), bh = t.bind ? String((rows[0] || [])[t.bind - 1] || '').trim() : '';
  if (head && head !== 'Record id') return 'Column ' + recCol_(t.id) + ' of the ' + tab + ' tab is used for \u201c' + head.slice(0, 30) + '\u201d, so nothing was saved.';
  if (kind === 'bind' && bh && bh !== 'Listing') return 'Column ' + recCol_(t.bind) + ' of the ' + tab + ' tab is used for \u201c' + bh.slice(0, 30) + '\u201d, so nothing was saved.';
  for (let i = 1; i < rows.length; i++) { const v = String(rows[i][t.id - 1] || '').trim(); if (v && !REC_ID.test(v)) return 'Column ' + recCol_(t.id) + ' of the ' + tab + ' tab holds other words, so nothing was saved.'; }
  return ''; }
function recHeader_(sh, t, rows) { if (String((rows[0] || [])[t.id - 1] || '').trim()) return;
  const mc = recMaxCols_(sh, t); if (mc < t.id && typeof sh.insertColumnsAfter === 'function') sh.insertColumnsAfter(mc, t.id - mc);
  sh.getRange(1, t.id).setValue('Record id'); }
function recBindHeader_(sh, t, rows) { if (!t.bind || String((rows[0] || [])[t.bind - 1] || '').trim()) return;
  const mc = recMaxCols_(sh, t); if (mc < t.bind && typeof sh.insertColumnsAfter === 'function') sh.insertColumnsAfter(mc, t.bind - mc);
  sh.getRange(1, t.bind).setValue('Listing'); rows[0][t.bind - 1] = 'Listing'; }
// the newest rows of the save log, oldest first, each with its Sheet row
function recLog_(ls) { if (!ls) return []; const last = ls.getLastRow(); if (last < 2) return []; const from = Math.max(2, last - REC_LOG_SCAN + 1);
  return ls.getRange(from, 1, last - from + 1, REC_LOG_HEADERS.length).getDisplayValues().map((r, i) => ({ at: from + i, r: r })); }
// the save log, made the first time (its header is written whenever the tab is empty, even if an earlier try stopped right after making it)
function recLogTab_(ss) { const sh = ss.getSheetByName('Record saves') || ss.insertSheet('Record saves');
  if (!sh.getLastRow()) sh.getRange(1, 1, 1, REC_LOG_HEADERS.length).setValues([REC_LOG_HEADERS]);
  else if (!String(sh.getRange(1, REC_LOG_HEADERS.length).getDisplayValues()[0][0] || '').trim()) sh.getRange(1, REC_LOG_HEADERS.length).setValue(REC_LOG_HEADERS[REC_LOG_HEADERS.length - 1]);   // a log made before its last column
  return sh; }
// "Open saves": one row per save not finished yet (Save id, Tab, Records, its row in Record saves). It stays small, so it is read whole.
const REC_OPEN_HEADERS = ['Save id', 'Tab', 'Records', 'Log row', 'Since'];
function recOpenTab_(ss) { const sh = ss.getSheetByName('Open saves') || ss.insertSheet('Open saves');
  if (!sh.getLastRow()) sh.getRange(1, 1, 1, REC_OPEN_HEADERS.length).setValues([REC_OPEN_HEADERS]); return sh; }
function recOpen_(ss) { const sh = ss.getSheetByName('Open saves'), last = sh ? sh.getLastRow() : 0; if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, 4).getDisplayValues().map((r, i) => ({ at: i + 2, op: String(r[0]).trim(), tab: String(r[1]).trim(), ids: String(r[2]).split(' ').filter(Boolean), logAt: Number(r[3]) || 0 })).filter(e => e.op); }
// an open save's row in Record saves ({ at, r }), checked by its save id and looked for through the whole log if rows moved; null if never logged
function recLogRow_(ls, e) { const last = ls ? ls.getLastRow() : 0; if (last < 2) return null;
  if (e.logAt >= 2 && e.logAt <= last) { const r = ls.getRange(e.logAt, 1, 1, REC_LOG_HEADERS.length).getDisplayValues()[0]; if (r[5] === e.op) return { at: e.logAt, r: r }; }
  const f = ls.getRange(2, 6, last - 1, 1).getDisplayValues(); for (let i = f.length - 1; i >= 0; i--) if (f[i][0] === e.op) return { at: i + 2, r: ls.getRange(i + 2, 1, 1, REC_LOG_HEADERS.length).getDisplayValues()[0] };
  return null; }
// an open save with no row in Record saves: never logged when its Log row is still blank (it stopped before its intent, so nothing
// was written). Otherwise its row was removed by hand: it stays held, and Chris is told once.
function recNeverLogged_(ls, o) { return !o.logAt; }
function recLost_(ss, o) { const sh = ss.getSheetByName('Open saves'); if (!sh || /^Log row gone/.test(String(sh.getRange(o.at, 5).getDisplayValues()[0][0]))) return;
  sh.getRange(o.at, 5).setValue('Log row gone ' + recNow_());
  tab_('What happened', WHAT_HEADERS).appendRow(["'" + Utilities.formatDate(new Date(), 'America/Los_Angeles', "yyyy-MM-dd'T'HH:mm"), 'All',
    'A save that hadn\u2019t finished (' + o.op + ', ' + o.tab + ') is no longer in Record saves, so I\u2019m keeping its records held. Check them in the ' + o.tab + ' tab, and once they\u2019re right, delete its line in Open saves.', 'Office and Desk', 'Record saves']); }
function recClose_(ss, op) { const sh = ss.getSheetByName('Open saves'); if (!sh) return;
  recOpen_(ss).filter(e => e.op === op).reverse().forEach(e => sh.deleteRow(e.at)); }
function recMark_(ls, at, state) { ls.getRange(at, 9, 1, 2).setValues([[state, "'" + recNow_()]]); }   // State and Updated, one write
// one record's planned cells ([column, value, text]), side-by-side cells as one write; typed words always stay text
function recWriteRow_(sh, row, cells) { const runs = [];
  cells.slice().sort((a, b) => a[0] - b[0]).forEach(c => { const v = c[2] && c[1] !== '' ? "'" + c[1] : c[1], r = runs[runs.length - 1];
    if (r && r.col + r.v.length === c[0]) r.v.push(v); else runs.push({ col: c[0], v: [v] }); });
  runs.forEach(r => sh.getRange(row, r.col, 1, r.v.length).setValues([r.v])); }
// whether Hub done already has this save's line (its How ends "\u00b7 save:<save id>")
function recHubHas_(hub, op, whole) { const last = hub.getLastRow(); if (last < 2 || hub.getLastColumn() < 3) return false; const from = whole ? 2 : Math.max(2, last - REC_LOG_SCAN + 1);
  return hub.getRange(from, 3, last - from + 1, 1).getDisplayValues().some(r => String(r[0]).slice(-(op.length + 5)) === 'save:' + op); }
// a save that couldn't finish: said where Chris looks (What happened, in the Office and the Desk)
function recNotice_(ss, r, p, why) {
  tab_('What happened', WHAT_HEADERS).appendRow(["'" + Utilities.formatDate(new Date(), 'America/Los_Angeles', "yyyy-MM-dd'T'HH:mm"), String((p && p.home) || 'All'),
    'A save didn\u2019t finish, because ' + why + '. It was ' + String(r[4]).replace(/:\s*/g, ', ') + '. Check it in the ' + r[2] + ' tab, and once it\u2019s right, write Checked in its State in Record saves.', 'Office and Desk', 'Record saves']); }
// Finish a save from its log row e ({ at, r }): pending -> rows written and read back -> saved -> Hub done line (once) -> done.
// The caller holds the script lock. Gives { state: 'done' | 'conflict' }.
function recFinish_(ss, ls, e) {
  const r = e.r, tab = String(r[2]), t = REC_TABS[tab], sh = t ? ss.getSheetByName(tab) : null; let p = null; try { p = JSON.parse(r[10]); } catch (x) { }
  const stop = why => { recMark_(ls, e.at, 'conflict'); recNotice_(ss, r, p, why); return { state: 'conflict' }; };
  if (!sh || !p || !Array.isArray(p.rows)) return stop('its plan couldn\u2019t be read');
  let state = String(r[8]).trim();
  if (state === 'pending') {
    const find = rows => p.rows.map(x => { const h = []; for (let i = 1; i < rows.length; i++) if (recIdOf_(tab, rows[i]) === x.id) h.push(i); return h.length === 1 ? h[0] : -1; });
    const rows = recRead_(sh, t), at = find(rows);
    for (let k = 0; k < p.rows.length; k++) { if (at[k] < 0) return stop('a record it was saving is gone or appears twice');
      const v = recVer_(tab, rows[at[k]]); if (v !== p.rows[k].old && v !== p.rows[k].new) return stop('a record it was saving changed meanwhile'); }
    p.rows.forEach((x, k) => { if (recVer_(tab, rows[at[k]]) !== x.new) recWriteRow_(sh, at[k] + 1, x.cells); });   // only what isn't written yet
    SpreadsheetApp.flush();
    const after = recRead_(sh, t), now = find(after);
    if (p.rows.some((x, k) => now[k] < 0 || recVer_(tab, after[now[k]]) !== x.new)) return stop('the Sheet didn\u2019t read back as planned');
    recMark_(ls, e.at, 'saved'); state = 'saved';
  }
  if (state === 'saved') {
    const hub = p.hub ? ss.getSheetByName('Hub done') : null;   // the Office's own log of what was handled; never created here
    // the save's own row says where its Hub done line is: 'appending=' is written before the append and 'appended=' after it. Blank:
    // never tried, so append. 'appended=': there, never again. 'appending=': it stopped in between, so the whole Hub done tab is searched
    // for this save's line (only then, however long Hub done has grown) before anything is appended.
    const mark = String(r[11] || '');
    if (hub && !/^appended=/.test(mark)) {
      if (!(/^appending=/.test(mark) && recHubHas_(hub, String(r[5]), true))) { ls.getRange(e.at, 12).setValue("'appending=" + recNow_()); SpreadsheetApp.flush(); hub.appendRow(["'" + recNow_(), p.hub[0], p.hub[1] + ' \u00b7 save:' + r[5], p.hub[2]]); }
      ls.getRange(e.at, 12).setValue("'appended=" + recNow_()); }
    recMark_(ls, e.at, 'done'); state = 'done'; recClose_(ss, String(r[5]));
  }
  return { state: state === 'done' ? 'done' : 'conflict' };
}
// The engine's pass: finish every save that stopped part way. The caller holds the script lock (ripple_, syncShowings, record_).
function recSettle_() { const ss = book_(), ls = ss.getSheetByName('Record saves'); let n = 0;
  recOpen_(ss).forEach(o => { const e = recLogRow_(ls, o), st = e ? String(e.r[8]).trim().toLowerCase() : '';
    if (!e && !recNeverLogged_(ls, o)) { recLost_(ss, o); return; }   // its log row was removed by hand: held, and Chris is told
    if (!e || st === 'done' || st === 'checked') { recClose_(ss, o.op); return; }   // never logged (so nothing was written), finished, or Chris checked it
    if (!/^(pending|saved)$/.test(st)) return;   // a conflict waits for Chris
    try { recFinish_(ss, ls, e); n++; }
    catch (x) { console.log('recSettle_: ' + x);   // the Sheet refused it (a protected cell, a dropdown): tried each pass; after an hour it's a conflict Chris sees
      try { const p = JSON.parse(e.r[10] || '{}'); if (p.t && Date.now() - p.t > 3600e3) { recMark_(ls, e.at, 'conflict'); recNotice_(ss, e.r, p, 'the Sheet kept refusing it (' + String((x && x.message) || x).slice(0, 120) + ')'); } } catch (y) { } } });
  return n; }
// Records the queue and ripple must leave alone: every record an open save names (pending, saved or a conflict), until that save is done or
// Chris writes Checked; a record two open saves name stays held until both are. { tab: { id: 1 } }
function recHeld_(ss) { const held = {}, ls = ss.getSheetByName('Record saves');
  recOpen_(ss).forEach(o => { const e = recLogRow_(ls, o), st = e ? String(e.r[8]).trim().toLowerCase() : 'pending';   // listed, not logged yet: in flight
    if (st === 'done' || st === 'checked') return; const m = held[o.tab] = held[o.tab] || {}; o.ids.forEach(id => { m[id] = 1; }); });
  return held; }
// a tab's rows as just read (header first) with every held record blanked, row positions kept; read the rows first, then this
function recHide_(ss, tab, rows) { const t = REC_TABS[tab]; if (!t || !rows || rows.length < 2) return rows; const m = recHeld_(ss)[tab];
  if (!m || !Object.keys(m).length) return rows;
  return rows.map((r, i) => i && m[String((r || [])[t.width] || '').trim()] ? [] : r); }
function record_(d) {
  const refuse = (code, reason) => ({ ok: false, nowrite: true, refused: true, code: code, reason: reason });
  const tab = REC_KINDS[d.kind]; if (!tab) return refuse('kind', 'That isn\u2019t something this can save.');
  const op = String(d.opId || ''); if (!/^[A-Za-z0-9-]{8,64}$/.test(op)) return refuse('opid', 'This save has no save id.');
  const t = REC_TABS[tab], me = String(Session.getEffectiveUser().getEmail() || '').toLowerCase(), sig = recSig_(d);
  const lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) return { ok: false, nowrite: true, busy: true, reason: 'Busy for a moment. Try again.' };
  try {
    const ss = book_(), sh = ss.getSheetByName(tab); if (!sh) return refuse('tab', 'There\u2019s no ' + tab + ' tab.');
    const view = (rows, i) => ({ tab: tab, id: recIdOf_(tab, rows[i]), row: i + 1, ver: recVer_(tab, rows[i]), values: recCells_(rows[i], t.width), bind: t.bind ? String(rows[i][t.bind - 1] || '') : undefined });
    const answer = (fin, ids, what, same) => { const now = recRead_(sh, t), recs = ids.map(id => now.findIndex((r, i) => i > 0 && recIdOf_(tab, r) === id)).filter(i => i > 0).map(i => view(now, i));
      return fin.state === 'done' ? { ok: true, same: same, what: what, records: recs } : { ok: false, conflict: true, unsure: true, same: same, reason: REC_CONFLICT, records: recs }; };
    // the same save id again: finish it if it stopped part way, then answer as it stands; never a second write
    const open = recOpen_(ss).filter(o => o.op === op)[0], prior = open ? recLogRow_(ss.getSheetByName('Record saves'), open) : recLog_(ss.getSheetByName('Record saves')).filter(e => e.r[5] === op).pop();
    if (open && !prior && !recNeverLogged_(ss.getSheetByName('Record saves'), open)) return refuse('held', REC_HELD);   // its log row was removed by hand
    if (open && !prior) recClose_(ss, op);   // listed but never logged: it stopped before its intent, so nothing was written; plan it afresh
    if (open && prior && /^(done|checked)$/i.test(String(prior.r[8]).trim())) recClose_(ss, op);   // finished, but stopped before it left the list
    if (prior) {
      if (prior.r[6] !== sig) return refuse('reused', 'This save id was already used for something else. Refresh, then try again.');
      const st = String(prior.r[8]).trim(), fin = /^(pending|saved)$/.test(st) ? recFinish_(ss, ss.getSheetByName('Record saves'), prior) : { state: st === 'done' ? 'done' : 'conflict' };
      return answer(fin, String(prior.r[3]).split(' ').filter(Boolean), String(prior.r[4]), true);
    }
    recSettle_();   // any other save that stopped part way is finished first, so this one plans on the Sheet as it really is
    const rows = recRead_(sh, t), bad = recSetup_(tab, rows, d.kind); if (bad) return refuse('setup', bad);
    const lsh = tab === 'Offers' ? ss.getSheetByName('Listings') : null, listings = lsh && lsh.getLastRow() ? lsh.getDataRange().getDisplayValues() : [];
    const plan = recPlan_(d, { [tab]: rows, Listings: listings }, { who: d.who, now: Utilities.formatDate(new Date(), 'America/Los_Angeles', "yyyy-MM-dd'T'HH:mm:ssXXX") });   // a time with its offset, so quiet hours read it exactly
    if (!plan.ok) return { ok: false, nowrite: true, changed: plan.code === 'changed' || plan.code === 'twice', code: plan.code, reason: plan.reason };
    const held = recHeld_(ss)[tab] || {};   // a save that couldn't finish still names one of these records: never plan over part-written rows
    if (plan.targets.some(i => held[recIdOf_(tab, rows[i])])) return refuse('held', REC_HELD);
    // every record this save touches gets its Record id first (the header too, the first time); an id never changes a record's version
    recHeader_(sh, t, rows); if (d.kind === 'bind') recBindHeader_(sh, t, rows);
    const ids = plan.targets.map(i => { let id = recIdOf_(tab, rows[i]); if (!id) { id = recNewId_(); sh.getRange(i + 1, t.id).setValue(id); rows[i][t.width] = id; } return id; });
    const first = rows[plan.targets[0]] || [];
    const p = { t: Date.now(), home: tab === 'Offers' ? String(d.address || '') : tab === 'Marketing changes' ? String(first[1] || '') : tab === 'Seller questions' ? String(first[2] || '') : 'All',
      hub: plan.hub, rows: plan.targets.map((i, k) => ({ id: ids[k], old: recVer_(tab, rows[i]), new: recVer_(tab, recAfter_(tab, rows[i], plan.cells, i)),
        cells: plan.cells.filter(c => c.at === i).map(c => [c.col, String(c.value), c.text ? 1 : 0]) })) };
    // the intent, durable before any record changes
    const ls = recLogTab_(ss), row = [new Date(), d.kind, tab, ids.join(' '), "'" + plan.what, op, sig, me, 'pending', "'" + recNow_(), JSON.stringify(p)];
    const os = recOpenTab_(ss); os.appendRow([op, tab, ids.join(' '), '', "'" + recNow_()]); const oat = os.getLastRow();   // listed first, so it can't be forgotten
    ls.appendRow(row); SpreadsheetApp.flush();
    const e = { at: ls.getLastRow(), r: row.map(v => typeof v === 'string' ? v.replace(/^'/, '') : v) };
    os.getRange(oat, 4).setValue(e.at);   // logged: from here a missing log row means it was removed, never that it wasn't written
    // rule 22 is unchanged: the Office and Desk redraw from this answer; Listings, the seller portal and the pages follow at the engine's
    // next pass (ripple_, within 15 minutes, or when a screen opens). This op writes only the records it names.
    return answer(recFinish_(ss, ls, e), ids, plan.what, false);
  } finally { lock.releaseLock(); }
}
// One pass that gives every row on the four tabs its Record id. Optional (each save above gives its own record one), and a change
// to the live Sheet: run it from the editor only with Chris's OK. Each id goes into an empty cell only, checked just before it's written.
function recordIds() {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return 'Busy; try again in a minute.';
  try {
    return Object.keys(REC_TABS).map(tab => { const sh = book_().getSheetByName(tab), t = REC_TABS[tab]; if (!sh) return tab + ': no tab';
      const rows = recRead_(sh, t), bad = recSetup_(tab, rows); if (bad) return tab + ': skipped. ' + bad;
      recHeader_(sh, t, rows); let n = 0;
      for (let i = 1; i < rows.length; i++) { if (!recCells_(rows[i], t.width).some(v => v !== '') || recIdOf_(tab, rows[i])) continue;
        const cell = sh.getRange(i + 1, t.id); if (String(cell.getDisplayValue() || '').trim()) continue; cell.setValue(recNewId_()); n++; }
      return tab + ': ' + n + ' new ids'; }).join(' \u00b7 ');
  } finally { lock.releaseLock(); }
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
      const dupHome = clean_(d.listing, 160), dupPage = clean_(d.page, 30), dupSrc = clean_(d.source, 40), dupDet = 'Already has a Buyer Pass (code ' + String(rows[i][0]).toUpperCase() + '). Send them their link.';
      tab_('Leads', LEAD_HEADERS).appendRow([new Date(), 'Buyer Pass asked again', name, phone, email, dupDet, dupHome, dupPage, dupSrc, 'New']);
      bridgeEmit_({ event_kind: 'lead', legacy_source_key: 'gas-bp-again:' + studioSha256Hex_(email + '|' + dupHome).slice(0, 20) + ':' + Math.floor(Date.now() / 120000), listing_hint: dupHome || dupPage, notified_by_legacy: true, payload: { raw_type: 'Buyer Pass asked again', name: name, phone: phone, email: email, details: dupDet, page: dupPage, came_from: dupSrc, status: 'New', received_at: new Date().toISOString() } });
      return { ok: true, again: true }; }
    const code = newBuyerCode_(name), home = clean_(d.listing, 160), bpPage = clean_(d.page, 30), bpSrc = clean_(d.source, 40), bpDet = 'Started a Buyer Pass at the open house (code ' + code + ')';
    sh.appendRow([code, name, 'Chris', new Date(), 'Getting started', '', '', '', d.offmarket ? 'Consult requested' : '', phone, email, 'Open house \u00b7 ' + home, clean_(d.verdict, 200)]);
    if (home) tab_('Buyer homes', BUYER_HOME_HEADERS).appendRow([new Date(), code, home, '', 'Toured at the open house', clean_(d.verdict, 40), 'Open house', 'Toured']);
    tab_('Leads', LEAD_HEADERS).appendRow([new Date(), 'Buyer Pass started', name, phone, email, bpDet, home, bpPage, bpSrc, 'New']);
    bridgeEmit_({ event_kind: 'lead', legacy_source_key: 'gas-bp-start:' + code, listing_hint: home || bpPage, notified_by_legacy: true, payload: { raw_type: 'Buyer Pass started', name: name, phone: phone, email: email, details: bpDet, page: bpPage, came_from: bpSrc, status: 'New', received_at: new Date().toISOString() } });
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
// R6: the short key (number and street) is only where to look; a home is its whole address (directional, unit, city).
// recIdentity_(Listings rows, header dropped) -> { key: { home, all, skip: [] } | { amb: 'address; address', blank, quiet, all } | { bad, quiet, all } }
// (bad: what Chris is told when the key's home has a live Listings row whose address and city disagree, recClash_; nothing binds it): amb when two
// different homes still on the market share the key (rows are one home only when street address and city agree; blank: the rows that
// are another row's street address without its city) (a sold or withdrawn neighbor never blocks a new listing; quiet when none is on the
// market); home is null when the address can't be read in full (a listing needs its city: a street address alone is never a whole
// one, even when it's the only listing there). all: every home ever listed under the key, so a row is counted for a home only when
// that home fits it better than any neighbor, past or present.
const REC_OFF_MARKET = REC_GONE;
// the tag changes Chris made with the Office's New portal code (Hub done: How "listing tag moved", Subject "L-old > L-new"), followed
// to the newest: the same listing under a new code, never a new listing. Nothing else counts as one. Kept by short key (Item
// "code:<address>"), so a line only ever speaks for the home it names: { key: { old tag: newest tag } }.
function recMoved_(rows) { const by = {}; (rows || []).forEach(r => { const x = /^\s*(L-[a-z0-9]{8})\s*>\s*(L-[a-z0-9]{8})\s*$/i.exec(/^listing tag moved$/i.test(String(r[2] || '').trim()) ? String(r[3] || '') : ''), at = /^code:(.+)$/i.exec(String(r[1] || '').trim());
  if (x && at) { const m = by[homeKey_(at[1])] = by[homeKey_(at[1])] || {}; m[recTagIn_(x[1])] = recTagIn_(x[2]); } });
  Object.keys(by).forEach(k => { const m = by[k]; Object.keys(m).forEach(t => { const seen = {}; let v = m[t]; while (m[v] && !seen[v]) { seen[v] = 1; v = m[v]; } m[t] = v; }); }); return by; }
// a tag as the key's listings know it: itself when a listing (or a Removed one with its code) has it; otherwise the same listing's tag
// across a New portal code line (old to new, or new to old while the Office is part way through saving it); else unchanged (unclear)
function recAlias_(d, mv, t) { if (!t || !d || !d.all) return t; const has = x => d.all.some(h => h.tags.indexOf(x) >= 0); if (has(t)) return t;
  if (mv[t] && has(mv[t])) return mv[t]; const back = Object.keys(mv).filter(x => mv[x] === t && has(x)); return back.length === 1 ? back[0] : t; }
function recIdentity_(listings) { const by = {}, every = {}, idn = {}, rows = [];   // rows: the whole tab, so a home's count of rows that could be it never stops at its short key
    // every: Removed rows too (an earlier listing's tag and date stay evidence)
  (listings || []).forEach(r => { if (!r || !r[0]) return; const k = homeKey_(r[0]), s = r.map(v => v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(v)); (every[k] = every[k] || []).push(s); rows.push(s); if (!/removed/i.test(r[3])) (by[k] = by[k] || []).push(s); });
  Object.keys(by).forEach(k => { const on = by[k].filter(r => !REC_OFF_MARKET.test(r[3])), use = on.length ? on : by[k], hs = recHomes_(use, rows), all = recHomes_(every[k], rows);
    idn[k] = hs.length > 1 ? { amb: use.map(r => r[0] + (r[1] ? ', ' + r[1] : '')).filter((v, i, a) => a.indexOf(v) === i).sort().join('; '), blank: use.filter(r => { const h = recHomes_([r])[0]; return h && !h.c.length && hs.some(x => x.c.length && x.a.join(' ') === h.a.join(' ')); }).map(r => r[0]).filter((v, i, a) => a.indexOf(v) === i).join('; '), quiet: !on.length, all: all }
      : (h => h && (h.cur.length > 1 || h.dup) ? { amb: use.map(r => r[0] + (r[1] ? ', ' + r[1] : '')).filter((v, i, a) => a.indexOf(v) === i).sort().join('; '), twice: !h.dup, dup: h.dup, quiet: !on.length, all: all }   // one home on the market twice (relisted, the old row still Active), or two rows of it that can't be told apart
        : h && h.bad.length ? { bad: recBadSay_(h), badA: h.bad[0][0], st: ((recRowAt_([h.bad[0][0], '']) || {}).s || []).join(' ') + ', ' + (h.bad[0][0].split(',').slice(1).map(x => recPlace_(recTok_(x))).filter(w => w.length).pop() || []).join(' '), id: recHomeId_(h), alt: ((recRowAt_([h.bad[0][0], '']) || {}).s || []).join(' ') + ', ' + h.c.join(' '), tag: h.coded.indexOf(recLive_(h)) >= 0 ? recLive_(h) : '', quiet: !on.length, all: all }   // its own Listings row contradicts itself (recClash_): no home until Chris fixes it, so nothing binds or moves
        : { home: h, now: h ? recLive_(h) : '', coded: !!h && h.coded.indexOf(recLive_(h)) >= 0, quiet: !on.length, all: all, skip: [] })((h => h && h.c.length ? h : null)(hs[0] && recSame_(all, hs[0]))); });   // its own row's city only, never another row's
  return idn; }
function recSame_(homes, h) { return homes.filter(x => x.a.join(' ') === h.a.join(' ') && x.c.join(' ') === h.c.join(' '))[0] || null; }
// a home's identity: its whole street address and its whole city, as words ("4242 practice ln e, bonney lake tehaleh"); a home has
// one only once its listing has a city (recIdentity_), and a change to either is a different identity
function recHomeId_(h) { return h.a.join(' ') + ', ' + h.c.join(' '); }
// an identity saved before a city's ", WA" or ZIP was set aside ("\u2026, bonney lake wa"), as it reads now: the same home, never a new one
function recIdNow_(id) { const i = String(id || '').indexOf(', '); if (i < 0) return String(id || ''); const c = recPlace_(id.slice(i + 2).split(' ').filter(Boolean)); let a = recEnd_(id.slice(0, i).split(' ').filter(Boolean), 2);
  if (c.length && a.length > c.length + 1 && recPre_(c, a.slice(a.length - c.length))) a = a.slice(0, a.length - c.length); return a.join(' ') + ', ' + c.join(' '); }   // (and one saved before a state or ZIP at the end of A was set aside, with the city before it: "\u2026unit 5 e wenatchee wa 98802, e wenatchee")
// whose a row under key k is (s: its address; tag: the listing tag it carries, if any): 'yes' only on a verified binding to the
// key's home as listed now (recOwner_: its tag, or its whole street address and exact city when the home was listed only once);
// 'unsure' when it could be that home (no city, a city that only starts the same, a home listed more than once, or a shorter form of
// its street address): never counted, never ignored; 'no' otherwise (another home's row, or an earlier listing's of this home, and
// always for a shared key or a home without a whole address).
function recOwn_(idn, k, s, tag, when) { const d = idn[k]; if (!d || d.amb || !d.home) return 'no'; const w = recOwner_(d.all, String(s || ''), tag || '');
  if (w.h === d.home) return w.tag !== d.now ? 'no' : !tag && when && recBefore_(d.home, d.now, when) ? 'unsure' : 'yes';   // a verified binding to this listing (untied, never dated before it); to an earlier listing of this home: that one's history
  if (w.cand && w.cand.indexOf(d.home) >= 0 && !tag && when && recEarlier_(d.home, d.now, when)) return 'no';   // an untied offer received before this listing was listed: an earlier one's
  return (w.cand && w.cand.indexOf(d.home) >= 0) || (!w.h && !w.cand && recShort_(d.home, s)) ? 'unsure' : 'no'; }
// whether an address is a shorter form of a home's (its street words cut short, before any direction or unit), with or without a city
// or ZIP after it that agrees: "4242 Practice Ln" or "4242 Practice Ln, Bonney Lake" for 4242 Practice Ln E
function recShort_(h, s) { const t = recTok_(s); let j = 0; while (j < t.length && j < h.a.length && t[j] === h.a[j]) j++;
  return j >= 2 && j < h.a.length && recCity_(h.c, recPlace_(t.slice(j))); }
function ripple_() {
  try { recSettle_(); } catch (e) { console.log('recSettle_: ' + e); }   // R6: finish any save that stopped part way (the caller holds the lock)
  const ss = book_(), get = n => { const sh = ss.getSheetByName(n); return sh ? recHide_(ss, n, sh.getDataRange().getValues()) : []; };   // and leave held records alone
  const props = PropertiesService.getScriptProperties(), saved = bigGet_(props, 'ripple'), first = !saved;
  let prev = {}; try { prev = JSON.parse(saved || '{}'); } catch (e) { }
  Object.keys(prev).forEach(k => { const p = prev[k]; if (!p) return; if (typeof p.appt === 'string') p.appt = norm_(p.appt); if (p.told === undefined && p.appt) { p.told = p.ok === 0 ? '' : p.appt; p.mig = 1; } });   // saved before round 13: a time as typed is compared as photo day reads it (spaces don't make a move), and a booking already announced counts as told (one held for its city doesn't: the snapshot never kept the day told before it)
  const tz = 'America/Los_Angeles', today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), seen = {};
  tab_('To do', TODO_HEADERS).getDataRange().getValues().slice(1).forEach(r => { seen[r[4]] = 1; });
  const now = {}, put = (k, a) => (now[k] = now[k] || { a: a });
  // R6: under a key two different homes on the market share, nothing moves on its own: that key keeps its last state and Chris is told
  // once. A listing row, offer, deal, seller row or timeline line under a key counts for that home only when its whole address fits it.
  let last = null;   // the last unclear row own() read (doubt() files it as held or other)
  const moved = recMoved_(get('Hub done')), idn = recIdentity_(get('Listings').slice(1)), loose = {}, ran = {}, held = {}, other = {}, own = (k, s, tag, when) => { last = null; const tg = recAlias_(idn[k], moved[k] || {}, tag), v = recOwn_(idn, k, s, tg, when);   // loose: rows that could be the home only by a unit written another way (ran: of them, a unit run into a city that starts with a direction); held: rows with this listing's tag whose own address says otherwise
    if (v === 'unsure' && idn[k] && idn[k].home) { const w = recOwner_(idn[k].all, String(s || ''), ''); if ((w.loose || []).indexOf(idn[k].home) >= 0) { const l = loose[k] = loose[k] || {}; l[String(s)] = Math.max(l[String(s)] || 0, w.cand.length === 1 ? 1 : 2); if ((w.cut || []).indexOf(idn[k].home) >= 0) (ran[k] = ran[k] || {})[String(s)] = true; } else { const w2 = tg && tg === idn[k].now && recOwner_(idn[k].all, String(s || ''), tg); last = { k: k, s: String(s), held: !!(w2 && w2.cand && w2.cand.length === 1 && w2.cand[0] === idn[k].home) }; } } return v; }, fits = (k, s, tag) => own(k, s, tag) === 'yes', sTag = r => recTagIn_(r.join(' ')) || (String(r[0] || '').trim() ? recTag_(['', '', '', '', '', '', '', r[0]]) : ''), withCity = r => r[0] + (r[1] ? ', ' + r[1] : '');
  const unsure = {}, doubt = (k, s, untagged) => { const l = unsure[k] = unsure[k] || []; if (l.indexOf(String(s)) < 0) l.push(String(s)); if (last && last.k === k && last.s === String(s)) { const m = last.held && !untagged ? held : other; (m[k] = m[k] || {})[String(s)] = true; } };   // a row that could be this home or an earlier one (held: only a row doubted here with this listing's tag written in it)
  const skip = (k, s, tag) => { const l = idn[k] && idn[k].skip; const w = l && recOwner_(idn[k].all, String(s), recAlias_(idn[k], moved[k] || {}, tag || '')); if (!l || w.h || (w.cand && w.cand.indexOf(idn[k].home) >= 0) || l.indexOf(String(s)) >= 0) return; l.push(String(s)); };   // another listed home's row (past or present), or an earlier listing's of this home, is just history
  get('Listings').slice(1).forEach(r => { if (!r[0] || /removed/i.test(r[3])) return; const k = homeKey_(r[0]), w = idn[k] && idn[k].home ? own(k, withCity(r), recTag_(r)) : 'yes'; if (w === 'no') return;   // an old neighbor's row
    if (w === 'unsure') doubt(k, withCity(r));
    const o = put(k, String(r[0]));
    o.status = String(r[3] || ''); o.price = Number(String(r[2] || '').replace(/[^\d.]/g, '')) || 0; o.page = String(r[5] || '').replace(/\/+$/, '').split('/').pop().replace(/\.html$/i, ''); });
  const ohBy = {}, ohLast = {}; get('Open houses').slice(1).forEach(r => { if (r[0]) ohLast[r[0]] = r; });   // latest row per open house: a later "Canceled" row cancels it
  Object.keys(ohLast).forEach(id => { const r = ohLast[id]; if (!/cancel/i.test(String(r[5] || ''))) (ohBy[String(r[1])] = ohBy[String(r[1])] || []).push(String(r[0]) + '|' + r[2] + ' ' + r[3]); });
  Object.values(now).forEach(o => { o.oh = (ohBy[o.page] || []).sort(); });
  get('Offers').slice(1).forEach(r => { if (!r[1]) return; const k = homeKey_(r[1]); if (!now[k]) return;
    if (/accept|mutual|pending|under contract/i.test(String(r[9] || '')) && !/not accepted|unaccepted/i.test(String(r[9] || ''))) { const tg = recTagIn_(r[REC_TABS.Offers.bind - 1]), w = own(k, r[1], tg, r[0]); if (w === 'yes') now[k].accepted = 1; else if (w === 'unsure') doubt(k, r[1]); else skip(k, r[1], tg); } });
  get('Deals').slice(1).forEach(r => { const k = homeKey_(r[1] || r[0]); if (!now[k]) return; const st = String(r[3] || ''), a = r[1] || r[0], tg = recTagIn_(r.join(' '));   // a deal is tied by the listing's tag written in any of its cells
    const w = /closed|sold|pending|contract|mutual/i.test(st) ? own(k, a, tg, recDealDay_(r)) : 'yes';
    if (w !== 'yes') { if (!/closed|sold/i.test(st)) { if (w === 'unsure') doubt(k, a); else skip(k, a, tg); } return; }   // another home's deal under the same short key (a closed one is just history)
    if (/closed|sold/i.test(st)) now[k].closed = 1; else if (/pending|contract|mutual/i.test(st)) now[k].accepted = 1; });   // one status per home: a deal marked pending counts too
  get('Sellers').slice(1).forEach(r => { const k = homeKey_(r[2]); if (r[2] && now[k] && !/closed/i.test(String(r[5] || ''))) { const tg = sTag(r), w = tg && !recNamed_(idn[k].all || [], recAlias_(idn[k], moved[k] || {}, tg)).length ? 'no' : own(k, r[2], tg); if (w === 'unsure') doubt(k, r[2], !recTagIn_(r.join(' '))); else if (w === 'no') skip(k, r[2], tg); } });   // (a portal code is not a tag written in the row)   // a portal code no listing here has (a deleted listing's, or one not saved to Listings yet) is never this listing's portal row
  const past = k => { const d = idn[k]; return (d && d.home && !d.amb && prev[recHomeId_(d.home)]) || prev[k] || {}; };   // merge: the listing's own memory (R6 keeps it by the home's whole address)
  const byK = {}; get('Photo shoots').slice(1).forEach(r => { const k = String(r[0] || ''); if (now[k]) (byK[k] = byK[k] || []).push(r); });
  Object.keys(byK).forEach(k => { const o = now[k], rs = byK[k]; if (!rs.some(r => norm_(r[11]) || /ready|deliver|cancel/i.test(r[2]))) return;   // the listing's shoot time and photos, only from its own rows (round 12)
    const h = photoDayHome_(o.a), d = idn[k], mine = rs.map(r => { const tg = recTagIn_(r.join(' ')), w = d && d.home ? own(k, String(r[1] || '') + (r[12] ? ', ' + r[12] : ''), tg) : 'yes'; return photoRowIsHome_(r, o.a, h) && (w === 'yes' || (w === 'unsure' && !tg)); }), booked = rs.filter(r => norm_(r[11]));
    if (rs.some((r, i) => mine[i] && /ready|deliver/i.test(r[2]))) o.photos = 1;   // photos in only from the listing's own shoot
    if (mine.every(Boolean)) { o.clear = 1; const b = photoShootNow_(rs);   // its current booking, as photo day (round 13): never an older row's time, never a cancelled one
      if (b.t && b.s !== 'cancelled') { o.appt = b.t; o.ac = String(b.r[12] || ''); o.ok = b.s === 'ok' ? 1 : 0; o.why = b.s; }
      else if (b.s === 'cancelled' || rs.length > 1) { o.appt = ''; o.gone = b.s === 'cancelled' ? 'cx' : 'old'; o.gt = b.t || ''; } }   // cancelled, or a newer row with no time supersedes the older booking: no current booking. (The only row, its time blank for a pass, keeps its last booking)
    else { const seen = String(past(k).unm || '').split(' / ').filter(Boolean), cur = [...new Set(booked.map(r => norm_(r[11])))]; o.add = cur.filter(t => seen.indexOf(t) < 0); o.unm = seen.filter(t => cur.indexOf(t) < 0).slice(-20).concat(cur).join(' / '); o.uh = h ? 0 : 1; } });   // a row under the key that isn't clearly this home's (as photo day): no shoot time is the listing's; Chris settles each booking time new under it
  Object.keys(now).forEach(k => { const o = now[k], p = past(k); if (o.appt === undefined && p.appt !== undefined) { o.appt = p.appt; o.ac = p.ac; o.ok = p.ok; } o.told = o.appt === '' ? '' : first && o.ok ? o.appt : p.told; o.dated = o.why === 'date' ? o.appt : o.appt === p.dated ? p.dated : ''; if (!o.photos && p.photos) o.photos = 1; if (o.clear) return; if (!o.unm && p.unm) o.unm = p.unm; });   // nothing of its own to read now: its last booking (clear or not), the booking the sellers were last to be told (told: set only when they're asked to be told), photos and the times Chris was told about are kept (never announced again), and nothing about them is sent meanwhile
  Object.values(now).forEach(o => { o.pending = !!(o.accepted || /pending|contract/i.test(o.status)) ; o.closed = !!(o.closed || /sold|closed/i.test(o.status)); });
  // R6: the memory is kept by each home's whole address (recHomeId_), never by the short key, so a home is only ever compared with its
  // own past. Nothing moves this pass for a key that two homes on the market share, whose address can't be read in full, whose home
  // changed since the last pass (another home took the short key), or whose offer save is still being finished; Chris is told once.
  const heldK = {}; { const m = recHeld_(ss).Offers || {}, osh = ss.getSheetByName('Offers');
    if (osh && Object.keys(m).length) osh.getDataRange().getValues().slice(1).forEach(r => { if (m[String(r[REC_TABS.Offers.width] || '').trim()]) heldK[homeKey_(r[1])] = 1; }); }
  const snap = {}, pairs = [], notes = [];
  Object.keys(now).forEach(k => { const d = idn[k] || {}, o = now[k], under = Object.keys(prev).filter(x => prev[x] && prev[x].a && homeKey_(prev[x].a) === k);
    if (d.amb || !d.home) { under.forEach(x => { snap[x] = prev[x]; }); if (d.bad && prev['?u' + k]) snap['?u' + k] = prev['?u' + k];   // everything under this key stays as it was (while its row disagrees, the unclear rows Chris was told about too)
      const why = d.bad && (!d.quiet || under.some(x => ((prev[x].id && [d.id, d.alt, d.st].indexOf(recIdNow_(prev[x].id)) >= 0) || (d.tag && prev[x].tag === d.tag)) && !prev[x].closed && !REC_GONE.test(prev[x].status || ''))) ? 'bad ' + d.bad : d.quiet ? 'quiet' : d.amb ? d.amb : 'unreadable ' + o.a, was = (prev['?' + k] || {}).why; snap['?' + k] = d.bad ? { why: why, id: d.id, alt: d.alt, st: d.st, tag: d.tag } : { why: why };   // (id, its street to the first comma with its city, and portal code tag: the home whose row disagreed, to say once it's fixed)
      if (why !== 'quiet' && why !== was) notes.push([d.bad ? d.badA : o.a, d.bad ? d.bad + '. Until it\u2019s fixed, I\u2019m not moving its status, seller portal, timeline or posts on my own, and no offer, deal or seller row counts for it. Fix the address or city on the Listings tab'
        : d.dup ? 'Two Listings rows for ' + o.a + ' have the same portal code (or neither has one yet), so I can\u2019t tell this listing from the earlier one. I\u2019m not moving its status, seller portal, timeline or posts on my own. Give this listing its own portal code in the Listings tab'
        : d.twice ? 'Two Listings rows for ' + o.a + ' are on the market (' + d.amb + '), so I\u2019m not moving its status, seller portal, timeline or posts on my own. Mark the old listing Sold, Withdrawn or Removed in the Listings tab'
        : d.amb && d.blank ? 'A Listings row for ' + d.blank + ' has no city, so I can\u2019t tell it from the other row (' + d.amb + '). I\u2019m not moving its status, seller portal, timeline or posts on my own. Add the city (or remove the extra row) in the Listings tab'
        : d.amb ? 'Two homes share a short address (' + d.amb + '), so I\u2019m not moving either one\u2019s status, seller portal, timeline or posts on my own. Update them by hand while both are listed'
        : 'I can\u2019t read ' + o.a + ' as a whole address (number, street and city), so I\u2019m not moving its status, seller portal, timeline or posts on my own. Fix its address in the Listings tab']);
      return; }
    // its own past only: the entry with this exact identity, or (once, from the memory before identities) the one entry whose address is
    // this home's whole street address. Never a neighbor's, a shorter address's, or this home's under an earlier city.
    const id = recHomeId_(d.home), hit = prev[id] ? id : under.filter(x => prev[x].id && recIdNow_(prev[x].id) === id)[0] || under.filter(x => { const w = !prev[x].id && recOwner_(d.all, prev[x].a); return w && (w.h === d.home || (w.cand && (c => c.length === 1 && c[0] === d.home)(w.cand.filter(h => (w.loose || []).indexOf(h) < 0 || ((w.cut || []).indexOf(h) >= 0 && w.cand.length === 1))))); })[0], p = hit ? prev[hit] : {};
    o.id = id; o.tag = d.now; o.day = d.home.day[d.now] || ''; o.who = d.home.who[d.now] || []; if (d.skip.length) o.skip = d.skip.slice().sort().join('; ');
    if (hit && !p.id) { snap[id] = o; return; }   // memory from before identities (counted by the short key): this pass only records the home, so nothing moves on the switch-over
    const before = (prev['?' + k] || {}).why;   // last pass this key had no home I could read in full (no city, say)
    const fresh = (!hit && (under.length || (before && before !== 'quiet'))) || (hit && p.tag && p.tag !== d.now && (moved[k] || {})[p.tag] !== d.now && !(p.tag === d.home.pre[d.now] && d.home.tags.indexOf(p.tag) < 0 && d.home.old.indexOf(p.tag) < 0 && 'day' in p && ((p.day && p.day === d.home.day[d.now]) || (!p.day && d.home.n === 1)) && recSameSellers_(p.who, d.home.who[d.now]) && !p.closed && !REC_GONE.test(p.status || ''))) || (hit && !d.coded && p.tag === d.now && 'day' in p && p.day && d.home.day[d.now] && p.day !== d.home.day[d.now] && (p.closed || REC_GONE.test(p.status || '')));   // another home took the key, or this home was listed again
    const pb = prev['?' + k] || {}, back = /^bad /.test(before || '') && !(hit && fresh) && ([pb.id, pb.alt].indexOf(id) >= 0 || pb.st === id || (!!pb.tag && pb.tag === d.now));   // back: this home, its row fixed since (never an earlier listing's past; its id, its street to the comma with B's city or with the city its A named, or its portal code)
    if (back || fresh) { snap[id] = back && hit ? Object.assign({}, p, { a: o.a, id: id }) : o; if (back && prev['?u' + k]) snap['?u' + k] = prev['?u' + k];   // (its unclear rows Chris was told about stay told; a home I tracked before its row disagreed keeps that past, so what changed meanwhile moves on the next pass)
        // (the same row getting its first portal code, at launch, is the same listing: the Listed date it had, or none, and no Removed row left with its old tag)   // another home took the key, or this home was listed again (a new listing is never compared with the old one's past)
      notes.push([o.a, back ? 'The Listings row for ' + o.a + ' agrees with its city now, so I picked it up again without moving anything this time. Check its status, seller portal and timeline once' : hit ? o.a + ' isn\u2019t the listing I tracked last time (a new Listings row, or a portal code changed outside the Office), so I started fresh for it and didn\u2019t move anything this time. Check its status, seller portal and timeline once' : 'The listing at this address isn\u2019t the one I tracked last time (' + (under.map(x => prev[x].id || prev[x].a).join('; ') || 'an address without its city') + '), so I started fresh for ' + id + ' and didn\u2019t move anything this time. Check its status, seller portal and timeline once, and any earlier home\u2019s too']); return; }
    if (unsure[k]) { const why = unsure[k].slice().sort().join('; '), pu = prev['?u' + k] || {}, was = pu.why; snap[id] = Object.assign({}, p, { a: o.a, id: id, skip: p.skip });
      const ul = unsure[k].filter(s => (loose[k] || {})[s] && !(ran[k] || {})[s]), uc = unsure[k].filter(s => (loose[k] || {})[s] && (ran[k] || {})[s]), ut = unsure[k].filter(s => !(loose[k] || {})[s] && (held[k] || {})[s] && !(other[k] || {})[s]);   // (other: the same address on a row the tag doesn't speak for keeps the usual advice)   // rows that write the unit another way, or run it into a city that starts with a direction: a tie or tag never settles those
      const say = (l, how, fix) => l.length ? l.join('; ') + ' ' + how(l.length > 1) + ', so a tie or tag won\u2019t settle ' + (l.length > 1 ? 'them' : 'it') + '. If ' + (l.length > 1 ? 'they\u2019re' : 'it\u2019s') + ' this home\u2019s, ' + fix : '';
      const unit = [say(ul, m => m ? 'write the unit another way' : 'writes the unit another way', 'write the unit as ' + o.a + ' does' + (ul.every(recCityIn_) ? '' : ' and add the city after a comma')), say(uc, m => m ? 'don\u2019t show whether the direction in them belongs to the street, the unit or the city' : 'doesn\u2019t show whether the direction in it belongs to the street, the unit or the city', 'write the address as the Listings tab has it, with a comma before the city'), say(ut, m => m ? 'carry this listing\u2019s tag, but their addresses aren\u2019t this listing\u2019s' : 'carries this listing\u2019s tag, but its address isn\u2019t this listing\u2019s', 'make its address and the Listings tab agree')].filter(Boolean).join('. ');
      const all = ul.length + uc.length + ut.length === unsure[k].length, only = d.coded && all, alone = only && d.home.n === 1 && !d.home.prior && ul.concat(uc).every(s => loose[k][s] === 1) && !ut.length, kind = (only ? 'unit ' : '') + (alone ? 'alone ' : '') + (d.coded ? 'coded ' : '') + ul.slice().sort().join('; ') + (uc.length ? ' | ' + uc.slice().sort().join('; ') : '') + (ut.length ? ' || ' + ut.slice().sort().join('; ') : '');   // every row one of those: only that advice (and no earlier home when it has none); before a portal code, no tie either (as the Office says)
      snap['?u' + k] = { why: why, kind: kind };
      if (why !== was || ('kind' in pu && pu.kind !== kind)) notes.push([o.a, 'A row under ' + why + ' could be ' + o.a + (alone ? '' : ' or a home listed here before') + ', so I\u2019m not moving ' + o.a + ' on my own. ' + (only ? unit : unit ? (d.coded ? unit + '. For the other ' + (unsure[k].length - ul.length - uc.length - ut.length > 1 ? 'rows' : 'row') + ', tap \u201cTie to this listing\u201d on an offer in the Office, or add the direction, unit or city to a deal or seller row, or write this listing\u2019s tag (' + d.now + ') in it' : 'Add its portal code in the Listings tab first (it\u2019s made when you launch). ' + unit + (all ? '' : '. Then tie its other offers in the Office, or add the direction, unit or city to another deal or seller row'))
        : (d.coded ? 'For an offer, tap \u201cTie to this listing\u201d on it in the Office; for a deal or seller row, add the direction, unit or city, or write this listing\u2019s tag (' + d.now + ') in it' : 'Add its portal code in the Listings tab first (it\u2019s made when you launch)' + (all ? '' : ', then tie its offers in the Office')))]);   // a mix: the advice for those rows first, then the Tie or tag advice for the others only
      return; }
    if (heldK[k]) { snap[id] = Object.assign({}, p, { a: o.a, id: id, skip: p.skip }); return; }   // an offer save still being finished: as it was
    snap[id] = o; pairs.push({ k: k, id: id, o: o, p: p }); });
  if (first) { bigPut_(props, 'ripple', JSON.stringify(snap, (key, v) => key === 'skip' || key.charAt(0) === '?' ? undefined : v)); return; }   // (notices still go out on the next pass)
  const log = (a, what, where) => tab_('What happened', WHAT_HEADERS).appendRow(["'" + Utilities.formatDate(new Date(), tz, "yyyy-MM-dd'T'HH:mm"), a, what, where.filter(Boolean).join(' \u00b7 '), 'Ripple']);
  notes.forEach(n => log(n[0], n[1], ['Office and Desk']));
  const sellers = tab_('Sellers', SELLER_HEADERS), sv = sellers.getDataRange().getValues(), sRow = k => { for (let i = 1; i < sv.length; i++) if (sv[i][2] && homeKey_(sv[i][2]) === k && fits(k, sv[i][2], sTag(sv[i]))) return i + 1; return 0; };   // (a doubtful row held the key above)
  pairs.forEach(({ k, o, p }) => { if (o.skip && o.skip !== p.skip) log(o.a, 'A row under ' + o.skip + ' (in Offers, Deals or Sellers) doesn\u2019t match this listing\u2019s whole address, so it isn\u2019t counted for ' + o.a + '. If it\u2019s this home\u2019s, make its address match the Listings tab', ['Offers, Deals or Sellers tab']); });   // (Photo shoots rows: R7's one item for an unclear key, with the countdown check)
  const listingsSh = ss.getSheetByName('Listings'), lv = listingsSh ? listingsSh.getDataRange().getValues() : [], lRow = k => { for (let i = 1; i < lv.length; i++) if (lv[i][0] && homeKey_(lv[i][0]) === k && !/removed/i.test(lv[i][3]) && fits(k, withCity(lv[i]), recTag_(lv[i]))) return i + 1; return 0; };
  const tl = tab_('Seller timeline', TIMELINE_HEADERS), tlv = tl.getDataRange().getValues(), hasTl = (a, m) => tlv.some(r => { const k = homeKey_(a), d = idn[k], w = homeKey_(r[1]) === k ? own(k, r[1]) : 'no';   // a line already written for this listing: bound to it, or without
    const day = d && d.home && d.home.day[d.now], at = recDay_(r[0]);   // (or written on or after this listing's Listed date, when its key has only ever had this home)
    return (w === 'yes' || (w === 'unsure' && d && d.home && d.all.filter(x => x.live).length === 1 && ((d.home.n === 1 && d.home.rows === 1 && !d.home.prior) || (/^\d{4}-\d\d-\d\d$/.test(day || '') && at >= day)))) && new RegExp(m, 'i').test(String(r[2])); });   // its city when its key has only ever had this one home, listed once (never another home's or an earlier listing's line)
  const migGone = [];
  pairs.forEach(({ k, id, o, p }) => { const a = o.a, sr = sRow(k), lr = lRow(k);   // task and notice keys use the home's identity
    if (o.pending && !p.pending && !o.closed) {                                   // offer accepted, or marked pending anywhere
      const where = ['Office and Desk'];
      if (lr && !/pending|contract|sold|closed/i.test(listingsSh.getRange(lr, 4).getValue())) { listingsSh.getRange(lr, 4).setValue('Pending'); where.push('Listings: Pending'); }
      if (sr && !/pending|closed/i.test(sellers.getRange(sr, 6).getValue())) { sellers.getRange(sr, 6).setValue('Pending'); where.push('seller portal: Under contract'); }
      if (!hasTl(a, 'mutual')) { tl.appendRow([new Date(), a, 'Mutual acceptance', '', 'Done']); where.push('seller timeline'); }
      todo_('marketing', a, 'Public page: mark it under contract', 'page-pending:' + id, seen); where.push('public page queued');
      if (followerNotice_(a, 'pending:' + id, 'Under contract', a.split(',')[0] + ' is now under contract. Thank you for following it. If you\u2019d like to hear about homes like it, just reply.')) where.push('follower notice ready for your OK');
      where.push('contract tracking, under-contract posts and postcard queued');
      log(a, 'Under contract', where);
    }
    if (p.accepted && !o.accepted && !o.closed && lr && /^pending$/i.test(String(listingsSh.getRange(lr, 4).getValue()))) {   // acceptance undone ("Not accepted after all"): back on the market everywhere
      const where = ['Office and Desk', 'Listings: Active', 'public page'];
      listingsSh.getRange(lr, 4).setValue('Active'); o.status = 'Active'; o.pending = false;
      if (sr && /pending/i.test(sellers.getRange(sr, 6).getValue())) { sellers.getRange(sr, 6).setValue('Active'); where.push('seller portal: Active'); }
      tl.appendRow([new Date(), a, 'Back on the market', '', 'Done']); where.push('seller timeline');
      if (followerNotice_(a, 'back:' + id + ':' + today, 'Back on the market', a.split(',')[0] + ' is back on the market. If you\u2019d like to see it, just reply and I\u2019ll set up a time.')) where.push('follower notice ready for your OK');
      log(a, 'Back on the market', where);
    }
    const acNow = photoCityName_(o.ac), acWas = p.ac === undefined ? null : photoCityName_(p.ac);
    const cityStep = !!o.appt && o.appt === p.appt && ((acWas !== null && acNow !== acWas) || (acWas === null && !!acNow && !!sr && !sv[sr - 1][6]));   // the booking's city (column M) changed; the first pass after this ships only fills a blank countdown
    const unmatched = (what, why) => log('Photo shoots row \u201c' + k + '\u201d', 'A Rainier booking (' + what + ') ' + (why === 'city' ? 'names no city, so I can\u2019t tell which home it\u2019s for' : why === 'date' ? 'under \u201c' + k + '\u201d doesn\u2019t name one real calendar day, so I can\u2019t tell which day it is' : why === 'home' ? 'is on the Photo shoots tab under \u201c' + k + '\u201d, but which listing it\u2019s for isn\u2019t clear: another listing or seller shares that street, or the listing\u2019s city isn\u2019t on the Listings tab' : 'on the Photo shoots row under \u201c' + k + '\u201d doesn\u2019t match one listing: its street or city isn\u2019t clearly any one home\u2019s') + '. I haven\u2019t set a countdown or asked you to tell anyone. ' + (why === 'city' ? 'If you know the home, type its city in that row\u2019s City column (M).' : why === 'date' ? 'Check the time on that row of the Photo shoots tab.' : why === 'home' ? 'Check the Listings and Sellers tabs.' : 'Check that row on the Photo shoots tab.') + (sr && sv[sr - 1][6] ? ' A seller portal countdown under this street still shows a date: check it.' : ''), ['Photo shoots tab']);   // no claim that it's any listing's shoot (round 12)
    if (o.add && o.add.length) unmatched(o.add.join('; '), o.uh ? 'home' : 'row');   // once when the key becomes unclear (its bookings), then only a booking time new under it
    if (o.appt && !o.unm && !o.ok && (o.why === 'date' ? o.appt !== p.dated : (o.appt !== p.appt || cityStep) && !(cityStep && acWas === null))) unmatched(o.appt, o.why === 'date' ? 'date' : 'city');   // the listing's own current row, but a booking naming no city (not this home's until Chris says) or not one date
    if (o.gone && p.told && p.mig && !(sr && sv[sr - 1][6])) migGone.push(a + ' (' + p.told + ')');   // first pass after round 13 ships, no countdown: listed once below, never assumed untold (round 14)
    else if (o.gone && p.told) log('Photo shoots row \u201c' + k + '\u201d', (o.gone === 'cx' ? 'Rainier\u2019s shoot under \u201c' + k + '\u201d' + (o.gt ? ' (' + o.gt + ')' : '') + ' is marked cancelled, so ' + (o.gt === p.told ? 'it' : 'the booking I had (' + p.told + ')') + ' isn\u2019t current.' : 'The booking I had under \u201c' + k + '\u201d (' + p.told + ') isn\u2019t current: the newest row on the Photo shoots tab there has no time.') + ' I haven\u2019t changed the countdown or asked you to tell anyone.' + (sr && sv[sr - 1][6] ? ' A seller portal countdown under this street still shows a date: check it.' : '') + (o.gone === 'old' ? ' Check the Photo shoots tab.' : ''), ['Photo shoots tab']);   // the booking the sellers were to be told is cancelled or superseded: Chris's to pass on, once (round 13). On the first pass after round 13 ships, with no seller countdown, the old snapshot can't tell a cancellation from weeks ago: those are listed together in one item instead
    if (o.appt && !o.unm && o.ok && ((o.appt !== p.appt && o.appt !== p.told) || cityStep)) {   // Rainier booked or moved the shoot, or its city was filled in or changed
      const where = ['Office: Tell the sellers'], m = /([A-Za-z]+\s+\d{1,2},\s+\d{4})/.exec(o.appt), d = m ? new Date(m[1] + ' 12:00') : null;
      const mine = sr && photoStreet_(sv[sr - 1][2]) === photoStreet_(a) && !!photoDayRows_(sv[sr - 1][2]);   // this seller's own shoot, and no other home shares the street key
      const own = mine && d && !isNaN(d) && photoDayShoot_(sv[sr - 1][2]) === Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
      if (!(cityStep && acWas === null && !own)) {   // the first pass after this ships only catches up a countdown it can set
        if (own) { sellers.getRange(sr, 7).setValue(d); where.push('seller portal countdown'); } else if (sr) where.push(mine ? 'seller portal countdown not set: the shoot day isn\u2019t clear, check the Photo shoots tab' : 'seller portal countdown not set: check which home this shoot is for');
        o.told = o.appt; log(a, (o.appt === p.appt && o.appt === p.told ? (acNow ? 'Photo shoot city now ' + o.ac + ': ' : 'Photo shoot city cleared: ') : p.told ? 'Photo shoot moved to ' : 'Photos booked for ') + o.appt, cityStep && !own && sr && sv[sr - 1][6] ? where.concat(['the seller portal countdown still shows a date: check it']) : where);
      }
    }
    if (o.photos && !p.photos) log(a, 'Photos are in', ['Office: photo preview and launch started', 'Order photos removed']);
    const isLive = st => /^(active|live|for sale)/i.test(st || '');
    if (isLive(o.status) && p.status !== undefined && !isLive(p.status) && !o.pending && !o.closed) {   // went live on the market
      const where = ['Office and Desk'];
      if (sr) { if (!/^active/i.test(sellers.getRange(sr, 6).getValue())) sellers.getRange(sr, 6).setValue('Active'); if (!sellers.getRange(sr, 5).getValue()) sellers.getRange(sr, 5).setValue(new Date()); where.push('seller portal: Live, day count started'); }
      if (!hasTl(a, 'live|listed|on the market')) { tl.appendRow([new Date(), a, 'Live on the market', '', 'Done']); where.push('seller timeline'); }
      todo_('social', a, 'Just listed', 'listed:' + id, seen); where.push('just-listed posts queued');
      if (/tehaleh/i.test(String((get('Listings').slice(1).filter(r => homeKey_(r[0]) === k && fits(k, withCity(r), recTag_(r)))[0] || [])[1]) + ' ' + a) && followerNotice_(a, 'alerts:' + id, 'New in Tehaleh', 'A new Tehaleh home just came on the market: ' + a.split(',')[0] + (o.price ? ', offered at $' + o.price.toLocaleString('en-US') : '') + '. If you\u2019d like to see it, just reply and I\u2019ll set up a time.')) where.push('new-listing alert ready for your OK');
      log(a, 'Live on the market', where);
    }
    (p.oh ? (o.oh || []).filter(x => p.oh.indexOf(x) < 0) : []).forEach(x => {   // (the first pass after this change only records them)         // a new open house: pages and portal already read it live
      const when = x.split('|')[1];
      todo_('social', a, 'Open house invite: ' + when, 'oh:' + x.split('|')[0], seen);
      { const d = ohDay_(x.split('|')[0]); followerNotice_(a, 'oh:' + x.split('|')[0], 'Open house', 'There\u2019s an open house at ' + a.split(',')[0] + ' on ' + (d ? d.label : when) + '. Come see it in person.'); }
      log(a, 'Open house added: ' + when, ['public page', 'seller portal', 'open house invite posts queued']);
    });
    if (o.price && p.price && o.price !== p.price) {                              // price changed in the Sheet, the Office or the Desk
      todo_('marketing', a, 'New price $' + o.price.toLocaleString('en-US') + ': update the public page, the Desk and the portal; draft new-price posts', 'price:' + id + ':' + o.price, seen);
      followerNotice_(a, 'price:' + id + ':' + o.price, 'New price', a.split(',')[0] + ' is now offered at $' + o.price.toLocaleString('en-US') + '. If you\u2019d like to see it, just reply and I\u2019ll set up a time.');
      log(a, 'New price $' + o.price.toLocaleString('en-US') + ' (was $' + p.price.toLocaleString('en-US') + ')', ['Office and Desk', 'public page, portal and new-price posts queued']);
    }
    if (o.closed && !p.closed) {                                                  // closed
      const where = ['Office and Desk'];
      if (lr && !/sold|closed/i.test(listingsSh.getRange(lr, 4).getValue())) { listingsSh.getRange(lr, 4).setValue('Sold'); where.push('Listings: Sold'); }
      if (sr) { if (!/closed/i.test(sellers.getRange(sr, 6).getValue())) sellers.getRange(sr, 6).setValue('Closed'); if (!sellers.getRange(sr, 8).getValue()) sellers.getRange(sr, 8).setValue(new Date()); where.push('seller portal: Closed'); }
      if (!hasTl(a, 'closing|closed')) { tl.appendRow([new Date(), a, 'Closing day', '', 'Done']); where.push('seller timeline'); }
      todo_('marketing', a, 'Public page: mark it sold', 'page-sold:' + id, seen);
      followerNotice_(a, 'sold:' + id, 'Sold', a.split(',')[0] + ' has sold. Thank you for following it. If you\u2019d like to hear about homes like it, just reply.'); where.push('public page and just-sold posts queued');
      log(a, 'Closed', where);
    }
  });
  if (migGone.length) log('Photo shoots tab', 'Before this update I had shoot bookings for these homes that are now cancelled or no longer current: ' + migGone.join('; ') + '. No seller portal countdown shows them, so I can\u2019t tell whether their sellers were given the day. I haven\u2019t asked you to tell anyone. If you told any of them yourself, check the Photo shoots tab.', ['Photo shoots tab']);   // one internal item for the first pass after round 13 ships (round 14)
  bigPut_(props, 'ripple', JSON.stringify(snap));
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
