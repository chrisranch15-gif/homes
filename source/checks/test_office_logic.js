// Office logic tests: pure helpers pulled straight out of source/office/index.html and run in node.
// Run by ship.sh; every bug fixed in the Office's logic adds a case here (engineer.md "Must do" 3).
// Usage: node source/checks/test_office_logic.js
'use strict';
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'office', 'index.html'), 'utf8');

// pull one top-level `function name(...) { ... }` out of the page by brace matching
function grab(name) {
  const i = html.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('missing function ' + name + ' in the Office');
  let j = html.indexOf('{', i), depth = 0;
  for (; j < html.length; j++) { if (html[j] === '{') depth++; else if (html[j] === '}' && --depth === 0) break; }
  return html.slice(i, j + 1);
}

const fails = []; let checks = 0;
function check(name, got, want) { checks++; if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(name + ': got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want)); }

// 1. Publishing the sellers' dates queues a social job only when that moment's posts don't exist yet (papercut 2026-12-01 11:30:
//    it queued "pending" for 19917 though 19917-pending.json was built days earlier, waking a run for nothing).
{
  const made = { '19917:pending': true };
  const hasSocial = (n, ev) => !!made[n + ':' + ev];
  const socialAfterDates = new Function('hasSocial', grab('socialAfterDates') + '; return socialAfterDates;')(hasSocial);
  check('dates: pending set already made', socialAfterDates('19917', true, false), '');
  check('dates: pending set not made yet', socialAfterDates('13157', true, false), 'pending');
  check('dates: closed and no sold set', socialAfterDates('19917', true, true), 'sold');
  check('dates: neither ticked', socialAfterDates('13157', false, false), '');
}

// 2. The seller-dates form still calls it (a helper nobody calls fixes nothing)
if (!/socialAfterDates\(n, f\.get\('pend'\), closed\)/.test(html)) fails.push('seller-dates submit no longer calls socialAfterDates');
// 3. ...and records the ask (Hub done socnow:<n>:<ev>, as the button does), so publishing again before the set ships doesn't queue it twice
if (!/socialAfterDates\(n, f\.get\('pend'\), closed\);[^\n]*'socnow:' \+ n \+ ':' \+ ev/.test(html)) fails.push('seller-dates submit does not record the socnow ask');

// 4. The inbox sorts with plain rules and no AI (Chris, Dec 2, 2026): opening or refreshing it makes zero model calls
{
  const DEAL_WORDS = (/const DEAL_WORDS = '([^']+)'/.exec(html) || [])[1];
  const homeOf = new Function(grab('homeOf') + '; return homeOf;')();
  const plainSort = new Function('DEAL_WORDS', 'homeOf', grab('plainSort') + '; return plainSort;')(DEAL_WORDS, homeOf);
  const AUTO = /no-?reply|do-?not-?reply|mailer-daemon|notifications?@|postmaster|bounce/i;
  const ls = [{ address: '19917 145th St E' }, { address: '13157 175th Ave SE' }, { address: '500 S 300th St' }, { address: '77 Other Home Rd' }];
  const s = (subject, snippet, from, extra) => plainSort(Object.assign({ subject, snippet, from: from || 'Pat <pat@x.com>' }, extra || {}), ls, AUTO);
  check('inbox: address names the listing', s('Inspection response - 19917 145th St E', '').deal, '19917 145th St E');
  check('inbox: directional street', s('Escrow for 500 S 300th', '').deal, '500 S 300th St');
  check('inbox: a bare number (a price) is not a listing', s('Offer at 19917 dollars over', '').deal, '');
  check('inbox: deal words make it a deal', [s('Earnest money receipt', '').kind, s('Earnest money receipt', '').urgency], ['deal', 'now']);
  check('inbox: two listings are flagged, not guessed', [s('Files for 19917 145th and 13157 175th', '').deal, s('Files for 19917 145th and 13157 175th', '').why], ['', 'Mentions more than one of your homes']);
  check('inbox: automated sender', [s('Weekly rates', '', 'noreply@news.com').kind, s('Weekly rates', '', 'noreply@news.com').urgency], ['auto', 'fyi']);
  check('inbox: website lead', [s('New lead: tour request', '', 'Ranch Leads <leads@x.com>').kind, s('New lead: tour request', '', 'Ranch Leads <leads@x.com>').urgency], ['lead', 'now']);
  check('inbox: a person waiting', [s('Monday meeting', 'Still on?').kind, s('Monday meeting', 'Still on?').urgency], ['person', 'today']);
  check('inbox: answered already', s('Inspection 19917 145th', '', '', { replied: true }).urgency, 'fyi');
  check('inbox: never pre-writes a reply', s('Inspection 19917 145th', '').reply, '');
}
if (/caps\.sample\.json\(`You sort email/.test(html)) fails.push('the inbox still calls AI to sort on load');
if (!/plainSort\(t, listings\(\), AUTO\)/.test(html)) fails.push('loadInbox no longer uses the plain sort');

// 5. The listing kit on the main listing screen (Chris, Dec 3, 2026): property page, shareable gallery, private seller portal,
//    social & print files, each Ready or Missing with a plain reason. Reads what's loaded; writes nothing.
{
  const listingKit = new Function(grab('listingKit') + '; return listingKit;')();
  const looks = { editorial: 'Estate Editorial' };
  const full = { key: '4242', address: '4242 Practice Ln E', page: true, token: true, preview: '4242-0123456789.html', look: 'editorial', print: ['lookbook.pdf'], social: ['carousel-1.jpg'] };
  const st = (l, k) => listingKit(l, k, looks).map(x => x.id + ':' + (x.ready ? 'Ready' : 'Missing'));
  const all = listingKit({ address: '4242 Practice Ln E', code: 'PRAC-0001', sellers: 'Practice sellers' }, full, looks);
  check('kit: everything there', st({ code: 'X' }, full), ['page:Ready', 'gallery:Ready', 'portal:Ready', 'files:Ready']);
  check('kit: links', all.map(x => x.href || (x.files || []).map(f => f[1]).join(',')), ['https://homes.ranchpnw.com/4242', 'https://homes.ranchpnw.com/preview/4242-0123456789.html', 'https://homes.ranchpnw.com/sellers#code=PRAC-0001', 'https://homes.ranchpnw.com/marketing/4242/editorial/lookbook.pdf,https://homes.ranchpnw.com/marketing/4242/editorial/carousel-1.jpg']);
  check('kit: files reason', all[3].why, 'Estate Editorial look · 1 print, 1 social');
  check('kit: the portal reason never repeats the code', all[2].why.indexOf('PRAC-0001'), -1);
  check('kit: the Sheet page link wins over the built one', listingKit({ page: 'https://homes.ranchpnw.com/4242-x' }, full, looks)[0].href, 'https://homes.ranchpnw.com/4242-x');
  check('kit: no portal code', st({}, full), ['page:Ready', 'gallery:Ready', 'portal:Missing', 'files:Ready']);
  check('kit: no portal code says why', listingKit({}, full, looks)[2].why, 'No portal code yet. It’s made when you launch.');
  check('kit: no pieces at all', st({}, null), ['page:Missing', 'gallery:Missing', 'portal:Missing', 'files:Missing']);
  check('kit: no pieces, plain reasons', listingKit({}, null, looks).map(x => x.why), ['Not built yet. It goes up when you approve the launch.', 'Not made yet. It’s made once the photos are in.', 'No portal code yet. It’s made when you launch.', 'Not made yet. Built at launch from the listing’s facts.']);
  const noTok = Object.assign({}, full, { token: false, preview: '' });
  check('kit: no preview token', st({ code: 'X' }, noTok), ['page:Ready', 'gallery:Missing', 'portal:Ready', 'files:Ready']);
  check('kit: no preview token, no link', listingKit({}, noTok, looks)[1].href, '');
  check('kit: token saved but page not published', listingKit({}, Object.assign({}, full, { preview: '' }), looks)[1].why, 'A gallery link is saved but the page isn’t published yet');
  check('kit: look picked, nothing built', listingKit({}, Object.assign({}, full, { print: [], social: [] }), looks)[3].why, 'Estate Editorial look picked, nothing built yet');
}

// 6. The old "All tools" screen (listingSheet) is retired: each of its actions has a home on the main listing screen (deskView).
//    The screen is rendered here with practice data and every action is looked for in what it draws.
{
  const moreTools = new Function(grab('moreTools') + '; return moreTools;')();
  check('more: always prep, market, files', moreTools({}).map(x => x.act || x.imp), ['prep', 'market', 'files']);
  check('more: before launch keeps launch, order photos, open title', moreTools({ stage: 'ready' }).map(x => x.act), ['launch', 'shoot', 'title', 'prep', 'market', 'files']);
  check('more: live keeps Zillow & Redfin numbers after the first entry', moreTools({ stage: 'live' }).map(x => x.act), ['prep', 'portals', 'market', 'files']);
  {
    const LISTING_FILES = { '239': { key: '239', address: '239 S 301st St', preview: '239-x.html' }, 'lot': { key: 'lot', address: '', page: true } };
    const filesFor = new Function('LISTING_FILES', 'hk', grab('filesFor') + '; return filesFor;')(LISTING_FILES, new Function(grab('hk') + '; return hk;')());
    check('files: same address finds its files', (filesFor('239 S 301st St') || {}).key, '239');
    check('files: another home with the same number gets nothing', filesFor('239 Main St'), null);
  }
  check('more: offers and seller questions when there are some', moreTools({ offers: 2, offerSub: '2 offers · best $1', questions: 1, question: 'When is the open house?', docs: 3 }).map(x => [x.act || x.imp, x.t]),
    [['offers', 'Compare offers'], ['questions', 'Seller question: 1'], ['prep', 'Seller checklist & home facts'], ['market', 'Market stats for the sellers'], ['files', 'Deal documents']]);
  check('more: accepted offer', moreTools({ offers: 1, accepted: true }).map(x => x.t)[0], 'Accepted offer');

  // render deskView with stand-ins for the Office's state (practice listing, nothing live)
  const HOME = '4242 Practice Ln E';
  const L = { address: HOME, city: 'Practice', price: 650000, status: 'Active', sellers: 'Practice sellers', page: 'https://homes.ranchpnw.com/4242', code: 'PRAC-0001', listed: Date.now() - 3 * 864e5 };
  const stubs = {
    listings: () => [L], stageOf: () => ({ key: 'live', label: 'Live' }), shootFor: () => null, S: { sheet: { marketing: [], docs: [] }, codeSure: null },
    hk: new Function(grab('hk') + '; return hk;')(), offersFor: () => [['', HOME, 'Buyer', '', '', 640000]], offerAccepted: () => false, offerWho: () => 'Buyer',
    SocialUI: undefined, setsFor: () => [], lastPosted: () => 0, shortDay: () => '', esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    doneIds: () => new Set(), shootAppt: () => '', shootDate: () => '', socialAsked: () => false, money: n => '$' + n, STAGES: [['ready', 'Getting ready'], ['live', 'Live'], ['contract', 'Under contract'], ['closed', 'Closed']],
    shadowRows: () => [], dueAt: () => 0, upNext: () => [], upCard: () => '', SIGN_SETS: {}, DESK_19917: 'https://office.ranchpnw.com/desk/#desk', dcSection: () => '',
    ohList: () => [], whatChanged: () => '', socLabel: () => '', ASSET_BASE: '', whereFrom: () => ({ missing: [] }), I: { chev: '' }, $: () => null,
    ImproveUI: { questionsFor: () => [{ r: ['', '', '', '', 'When is the open house?', '', '', '', 'For Chris'] }] },
    LISTING_FILES: { '4242': { key: '4242', address: HOME, page: true, token: true, preview: '4242-0123456789.html', look: 'editorial', print: ['lookbook.pdf'], social: [] } },
    LAUNCH_LOOKS: [['editorial', 'Estate Editorial']] };
  let shown = '';
  stubs.sheet = h => { shown = h; };
  const names = Object.keys(stubs);
  const src = ['deskView', 'row2', 'deskSocial', 'filesFor', 'listingKit', 'kitBlock', 'moreTools'].map(grab).join('\n');
  new Function(...names, src + '; return deskView;')(...names.map(n => stubs[n]))(HOME);
  const acts = new Set([...shown.matchAll(/data-(act|imp)="([^"]+)"/g)].map(m => (m[1] === 'imp' ? 'imp:' : '') + m[2]));
  // every action the old screen had (offers, questions, prep, market, files, launch/shoot/phototell/title before launch, feedback/portals live, socopen/socfresh, rmask, close)
  for (const a of ['offers', 'imp:questions', 'prep', 'market', 'files', 'feedback', 'portals', 'socfresh', 'rmask', 'close', 'newcode'])
    check('desk view has ' + a, acts.has(a), true);
  check('desk view: no "All tools" link left', /listingold/.test(shown), false);
  check('desk view: kit block shown', (shown.match(/data-kit="/g) || []).length, 4);
  check('desk view: kit counts', /Listing kit · 4 of 4 ready/.test(shown), true);
  check('desk view: same seller portal link', shown.includes('href="https://homes.ranchpnw.com/sellers#code=PRAC-0001"'), true);
  check('desk view: same public page link', shown.includes('href="https://homes.ranchpnw.com/4242"'), true);
  check('desk view: gallery link', shown.includes('href="https://homes.ranchpnw.com/preview/4242-0123456789.html"'), true);
  // once the Zillow numbers are in (checklist ✓, its button gone), the More list still has them
  stubs.S.sheet.portals = [['', HOME]];
  new Function(...names, src + '; return deskView;')(...names.map(n => stubs[n]))(HOME);
  check('desk view: Zillow & Redfin numbers after the first entry', /data-act="portals"/.test(shown), true);
  // before launch: the old screen's launch, order photos and open title
  stubs.stageOf = () => ({ key: 'ready', label: 'Getting ready' }); L.code = ''; L.page = '';
  new Function(...names, src + '; return deskView;')(...names.map(n => stubs[n]))(HOME);
  const pre = new Set([...shown.matchAll(/data-act="([^"]+)"/g)].map(m => m[1]));
  for (const a of ['launch', 'shoot', 'title', 'prep']) check('desk view before launch has ' + a, pre.has(a), true);
  check('desk view: no portal code, no New portal code button', pre.has('newcode'), false);
  // 19917 still falls back to its full Desk
  check('desk view: 19917 Desk fallback', /const desk = l\.desk \|\| \(\/19917\/\.test\(a\) \? DESK_19917 : ''\);/.test(grab('deskView')), true);
}
if (/function listingSheet\(|data-act="listingold"|a === 'listingold'/.test(html)) fails.push('the retired listingSheet or its "All tools" link is still in the Office');
if (!/else if \(a === 'socfresh'\)[^\n]*deskView\(x\)/.test(html)) fails.push('Create social posts no longer re-draws the listing screen');
if (!html.includes("const DESK_19917 = (window.claude && window.claude.use) ? 'https://claude.ai/artifact/E6iKnuAbJ77ML5sArMqhEq#desk' : 'https://office.ranchpnw.com/desk/#desk';")) fails.push('the 19917 Desk fallback changed');

if (fails.length) { console.log('Office logic: ' + fails.length + ' failed'); fails.forEach(f => console.log('  ' + f)); process.exit(1); }
console.log('Office logic: all ' + checks + ' passed');
