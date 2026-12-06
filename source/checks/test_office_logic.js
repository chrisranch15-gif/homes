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
// 4b. "You replied last" is judged by date and by the sender's own mailbox (Dec 6, 2026: a newer question after his reply could
//     drop out of view; a display name holding his address counted as him). Synthetic .invalid addresses only.
{
  const own = ['owner@practice.invalid', 'Team@Practice.invalid'];
  const OM = new Function('CALENDARS', grab('senderAddr') + grab('isOwnerAddr') + (/const ME = \{[^\n]*\};/.exec(html) || [''])[0] + '; return ME;')(own);
  const lastWord = new Function(grab('lastWord') + '; return lastWord;')(), AUTO = /no-?reply|notifications?@/i;
  const O = 'Owner <owner@practice.invalid>', P = 'Pat <pat@example.invalid>', at = h => new Date(Date.UTC(2026, 11, 5, h)).toISOString();
  const lw = ms => { const w = lastWord(ms, OM.test, AUTO); return [w.answered, w.theirs && w.theirs.id]; };
  check('replied: owner replied last', lw([{ id: 'a', sender: P, date: at(9) }, { id: 'b', sender: O, date: at(10) }]), [true, 'a']);
  check('replied: new incoming after the owner reply', lw([{ id: 'a', sender: P, date: at(9) }, { id: 'b', sender: O, date: at(10) }, { id: 'c', sender: P, date: at(11) }]), [false, 'c']);
  check('replied: by date, not by order (a newer question listed before his reply)', lw([{ id: 'c', sender: P, date: at(11) }, { id: 'b', sender: O, date: at(10) }]), [false, 'c']);
  check('replied: an automated notice after his reply is not someone waiting', lw([{ id: 'a', sender: P, date: at(9) }, { id: 'b', sender: O, date: at(10) }, { id: 'n', sender: 'Sign <notifications@esign.invalid>', date: at(11) }]), [true, 'a']);
  check('replied: display-name spoofing is not the owner', [OM.test('"owner@practice.invalid" <pat@example.invalid>'), OM.test('owner@practice.invalid <pat@example.invalid>'), lw([{ id: 'a', sender: P, date: at(9) }, { id: 's', sender: '"owner@practice.invalid" <pat@example.invalid>', date: at(10) }])], [false, false, [false, 's']]);
  check('replied: uppercase addresses match his own', [OM.test('Owner <OWNER@PRACTICE.INVALID>'), OM.test('team@practice.invalid'), OM.test('OWNER@practice.invalid')], [true, true, true]);
  check('replied: a longer or different address is not his', [OM.test('xowner@practice.invalid'), OM.test('owner@practice.invalid.evil.invalid'), OM.test('owner+x@practice.invalid'), OM.test(''), OM.test(P)], [false, false, false, false, false]);
  check('replied: missing dates keep the thread in view', [lw([{ id: 'a', sender: P }, { id: 'b', sender: O, date: at(10) }]), lw([{ id: 'a', sender: P, date: at(9) }, { id: 'b', sender: O }]), lw([{ id: 'b', sender: O, date: 'not a date' }])], [[false, 'a'], [false, 'a'], [false, null]]);
  check('replied: no addresses known (public copy) means nothing counts as his', new Function('CALENDARS', grab('senderAddr') + grab('isOwnerAddr') + (/const ME = \{[^\n]*\};/.exec(html) || [''])[0] + '; return ME;')([]).test(O), false);
  check('replied: the summary and the thread read both use lastWord', [/lastWord\(t\.messages, ME\.test, INBOX_AUTO\)/.test(grab('loadInbox')), /const w = lastWord\(ms, ME\.test\)/.test(grab('loadInbox')), /t\.replied = ME\.test\(/.test(html)], [true, true, false]);
}
// 5. Summaries first (Chris, Dec 3, 2026): the list shows after one wait (the searches), before any whole thread is read;
//    rows still being checked are never folded away (python3 source/practice/bench_inbox.py measures and verifies it end to end)
{ const li = grab('loadInbox'), shown = li.indexOf('S.busy.inbox = false; render();'), read = li.indexOf("'get_thread'");
  if (shown < 0 || read < 0 || shown > read) fails.push('the inbox waits on whole-thread reads before showing the list');
  if ((li.slice(0, shown).match(/await /g) || []).length !== 1) fails.push('the first inbox screen waits on more than one round of Gmail requests');
  if (!/up = m => m\.urgency === 'now' \|\| m\.urgency === 'today' \|\| m\.checking === 'recheck' \|\| m\.unsure,/.test(html)) fails.push('rows still being checked can be folded under FYI'); }

// 5. The listing kit on the main listing screen (Chris, Dec 3-4, 2026): property page, shareable gallery, private seller portal and
//    every campaign file, each with an honest state. Only "ready" counts; prepared, unconfirmed and missing never do. Writes nothing.
function grabConst(name) { const m = html.match(new RegExp('const ' + name + ' = ([\\s\\S]*?\\});')); if (!m) throw new Error('missing const ' + name); return 'const ' + name + ' = ' + m[1] + ';'; }
const ST_SRC = html.match(/const ST_LIVE = [^;]*;/)[0] + '\n';
const KIT_SRC = [grabConst('ROADS'), grabConst('KIT_STATE'), grabConst('PIECE_STATE')].join('\n') + '\n' + ST_SRC + html.match(/const STAGE_AT = [^\n]*\n/)[0] + html.match(/const MOMENT_HOLD = [^\n]*\n/)[0] + ['pieceState', 'homeKey', 'cityKey', 'filesFor', 'listingKit', 'kitUrl', 'kitFiles', 'gmailFind', 'partnerFiles', 'kitStage', 'kitBlock'].map(grab).join('\n');
const PIECES = [{ id: 'carousel-1', name: 'Instagram carousel · slide 1', kind: 'social', file: 'carousel-1.jpg', img: 'carousel-1.jpg', moment: 'listed', gap: '' },
  { id: 'carousel-2', name: 'Instagram carousel · slide 2', kind: 'social', file: 'carousel-2.jpg', img: 'carousel-2.jpg', moment: '', gap: '' },
  { id: 'agent-email', name: 'Agent email', kind: 'email', file: 'agent-email.html', img: 'agent-email.jpg', moment: 'listed', gap: '' },
  { id: 'flyer', name: 'Take-one flyer', kind: 'print', file: 'flyer.pdf', img: 'marketing/thumbs/4242-editorial-flyer.jpg', moment: '', gap: 'No price yet, so the price line is blank' },
  { id: 'lookbook', name: 'Lookbook', kind: 'print', file: 'lookbook.pdf', img: 'marketing/thumbs/4242-editorial-lookbook.jpg', moment: '', gap: '' }];
const FULL = { key: '4242', address: '4242 Practice Ln E', city: 'Practice', page: true, soon: false, gallery: 'approved', approved: '2026-12-04', preview: '4242-0123456789.html', look: 'editorial', looks: ['editorial'], pieces: PIECES, missing: ['Upgrades sheet'] };
{
  const K = new Function('LISTING_FILES', 'ASSET_BASE', 'S', 'esc', 'LAUNCH_LOOKS', KIT_SRC + '; return { listingKit, filesFor, homeKey, kitBlock, kitFiles, pieceState };');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const { listingKit: kit4, homeKey, pieceState } = K({}, '', {}, esc, []), listingKit = (l, k, looks, stage) => kit4(l, k, looks, stage || 'ready');
  const looks = { editorial: 'Estate Editorial' };
  const st = (l, k) => listingKit(l, k, looks).map(x => x.id + ':' + x.state);
  const all = listingKit({ address: '4242 Practice Ln E', page: 'https://homes.ranchpnw.com/4242', code: 'PRAC-0001', sellers: 'Practice sellers' }, FULL, looks);
  check('kit: everything there, but the portal is never claimed', st({ page: 'https://homes.ranchpnw.com/4242', code: 'X' }, FULL), ['page:ready', 'gallery:ready', 'portal:check', 'files:ready']);
  check('kit: only ready counts', all.filter(x => x.ready).length, 3);
  check('kit: links', all.map(x => x.href || ''), ['https://homes.ranchpnw.com/4242', 'https://homes.ranchpnw.com/preview/4242-0123456789.html', 'https://homes.ranchpnw.com/sellers#code=PRAC-0001', '']);
  check('kit: files reason counts each state', all[3].why, 'Estate Editorial look · 2 ready · 2 wait for go-live · 1 draft · 1 missing');
  check('kit: the portal reason never repeats the code', all[2].why.indexOf('PRAC-0001'), -1);
  check('kit: a code alone is not access', all[2].why, 'Code saved on the listing · Practice sellers. Whether the sellers’ access is on isn’t checked from this screen.');
  check('kit: a saved link that isn’t this listing’s page stays openable but says Check', [listingKit({ page: 'https://homes.ranchpnw.com/4242-x' }, FULL, looks)[0].href, listingKit({ page: 'https://homes.ranchpnw.com/4242-x' }, FULL, looks)[0].state], ['https://homes.ranchpnw.com/4242-x', 'check']);
  check('kit: a saved link with no page in the site files is Check', listingKit({ page: 'https://homes.ranchpnw.com/4242' }, null, looks)[0].state, 'check');
  check('kit: built page with no Listings link is not ready', st({}, FULL)[0], 'page:prepared');
  check('kit: coming soon page says so', listingKit({ page: 'https://homes.ranchpnw.com/4242' }, Object.assign({}, FULL, { soon: true }), looks)[0].why, 'homes.ranchpnw.com/4242 · Coming soon version, hidden from search');
  check('kit: no portal code says why', listingKit({}, FULL, looks)[2].why, 'No portal code yet. It’s made when you launch.');
  check('kit: no files at all', st({}, null), ['page:missing', 'gallery:missing', 'portal:missing', 'files:missing']);
  check('kit: no files, plain reasons', listingKit({}, null, looks).map(x => x.why), ['Not built yet. It goes up when you approve the launch.', 'Not made yet. It’s made once the photos are in.', 'No portal code yet. It’s made when you launch.', 'Not made yet. Built at launch from the listing’s facts.']);
  const una = Object.assign({}, FULL, { gallery: 'unapproved', preview: '', approved: '' });
  check('kit: gallery without your OK for this version says approval unverified, no link', [listingKit({}, una, looks)[1].state, listingKit({}, una, looks)[1].href || ''], ['unverified', '']);
  check('kit: unverified gallery names the version to approve', listingKit({}, Object.assign({}, una, { version: 'ab12cd34', shown: 37, held: 2 }), looks)[1].why, 'Made at an unlisted link. No OK from you is on record for this exact version (version ab12cd34 · 37 photos, 2 held back), so it isn’t linked here.');
  check('kit: unverified gallery doesn’t count as ready', listingKit({}, una, looks).filter(x => x.ready).map(x => x.id).indexOf('gallery'), -1);
  check('kit: token saved but page not published', listingKit({}, Object.assign({}, FULL, { gallery: 'saved', preview: '' }), looks)[1].why, 'A gallery link is saved but the page isn’t published yet');
  check('kit: no gallery', listingKit({}, Object.assign({}, FULL, { gallery: 'none', preview: '' }), looks)[1].state, 'missing');
  // a piece that announces a moment waits for that stage, read from the Sheet (stageOf), not from build time (rule 23)
  check('piece: just-listed waits before go-live', pieceState({ moment: 'listed' }, 'ready').state, 'waits');
  check('piece: just-listed is ready once live', pieceState({ moment: 'listed' }, 'live').state, 'ready');
  check('piece: under-contract waits while live', pieceState({ moment: 'contract' }, 'live').state, 'waits');
  // Codex @ 69ed3be: status words can't prove mutual acceptance or a closing, so these always wait in this release
  check('piece: under-contract still waits when the Sheet says contract', pieceState({ moment: 'contract' }, 'contract'), { state: 'waits', why: 'Announces the contract. It waits for you: the Office can’t confirm mutual acceptance yet' });
  check('piece: sold waits, even when the Sheet says closed', [pieceState({ moment: 'sold' }, 'contract').state, pieceState({ moment: 'sold' }, 'closed').state], ['waits', 'waits']);
  check('piece: just-listed and everyday files are unaffected', [pieceState({ moment: 'listed' }, 'contract').state, pieceState({}, 'closed').state], ['ready', 'ready']);
  check('piece: a missing fact makes a draft', pieceState({ gap: 'No price yet, so the price line is blank' }, 'live'), { state: 'draft', why: 'No price yet, so the price line is blank' });
  check('piece: unknown stage counts as not live', pieceState({ moment: 'listed' }, undefined).state, 'waits');
  // the stage the files go by: this exact home's Listings/Deals rows only (Codex, Dec 4)
  {
    const toDate = v => { const t = Date.parse(v); return isNaN(t) ? null : t; };
    const KS = (rows, ds) => new Function('S', 'toDate', grabConst('ROADS') + '\n' + ST_SRC + ['homeKey', 'cityKey', 'kitStage'].map(grab).join('\n') + '; return kitStage;')({ sheet: { listings: [['Address']].concat(rows), deals: (ds || []).map((x, i) => [x.updated !== undefined ? x.updated : '2026-11-' + String(10 + i).padStart(2, '0') + 'T12:00:00', x.address, x.side || 'Listing', x.status, '', '', '', x.contract === undefined ? '2026-12-01' : x.contract]) } }, toDate);
    check('stage: Coming soon is not live, even with a page', KS([['13157 175th Ave E #P2', 'Bonney Lake', 465000, 'Coming soon', '', 'https://homes.ranchpnw.com/13157']])('13157 175th Ave E #P2', 'Bonney Lake').key, 'ready');
    check('stage: Active is live', KS([['13157 175th Ave E #P2', 'Bonney Lake (Tehaleh)', 465000, 'Active']])('13157 175th Ave E #P2', 'Bonney Lake').key, 'live');
    check('stage: an accepted offer alone doesn’t make it under contract', KS([['4242 Practice Ln E', 'Practice', 1, 'Active']])('4242 Practice Ln E', 'Practice').key, 'live');
    check('stage: Deals says mutual while Listings says Active → Check', KS([['4242 Practice Ln E', 'Practice', 1, 'Active', '', '', '', '', '2026-11-20']], [{ address: '4242 Practice Ln E', status: 'Mutual acceptance' }])('4242 Practice Ln E', 'Practice').key, 'check');
    check('stage: Listings Pending and Deals mutual → under contract', KS([['4242 Practice Ln E', 'Practice', 1, 'Pending', '', '', '', '', '2026-11-20']], [{ address: '4242 Practice Ln E', status: 'Mutual acceptance' }])('4242 Practice Ln E', 'Practice').key, 'contract');
    { const U = KS([['100 Main St #53', 'Tacoma', 1, 'Pending'], ['100 Main St #54', 'Tacoma', 1, 'Active']], [{ address: '100 Main St #53', status: 'Pending' }]); check('stage: two units at different stages stay apart', [U('100 Main St #54', 'Tacoma').key, U('100 Main St #53', 'Tacoma').key], ['live', 'contract']); }
    check('stage: another unit’s sale doesn’t unlock sold pieces', KS([['100 Main St #54', 'Tacoma', 1, 'Active']], [{ address: '100 Main St #53', status: 'Closed' }])('100 Main St #54', 'Tacoma').key, 'live');
    check('stage: the same street in another city never lends its deal (Check, not sold)', KS([['9 Oak Ave', 'Tacoma', 1, 'Active'], ['9 Oak Ave', 'Puyallup', 1, 'Sold']], [{ address: '9 Oak Ave', status: 'Closed' }])('9 Oak Ave', 'Tacoma').key, 'check');
    check('stage: an old buy-side deal on the same home doesn’t make it sold', KS([['9 Oak Ave', 'Tacoma', 1, 'Active']], [{ address: '9 Oak Ave', side: 'Buyer', status: 'Closed' }])('9 Oak Ave', 'Tacoma').key, 'live');
    check('stage: a terminated contract isn’t under contract', KS([['9 Oak Ave', 'Tacoma', 1, 'Active']], [{ address: '9 Oak Ave', status: 'Contract terminated' }])('9 Oak Ave', 'Tacoma').key, 'live');
    check('stage: a deal dated before this listing doesn’t count', KS([['9 Oak Ave', 'Tacoma', 1, 'Active', '', '', '', '', '2026-11-20']], [{ address: '9 Oak Ave', status: 'Closed', contract: '2021-05-01' }])('9 Oak Ave', 'Tacoma').key, 'live');
    check('stage: no Listings row unlocks nothing', KS([])('9 Oak Ave', 'Tacoma').key, 'ready');
    check('stage: a blank status is not live', KS([['9 Oak Ave', 'Tacoma', 1, '']])('9 Oak Ave', 'Tacoma').key, 'ready');
    check('stage: the kit uses it, not stageOf', /const stg = kitStage\(a, l\.city\), parts = listingKit\(l, filesFor\(a, l\.city\), Object\.fromEntries\(LAUNCH_LOOKS\), stg\.key\)/.test(grab('kitBlock')), true);
    // Codex P1 @ 4f57d98: newest deal decides, exact words only, unsure is Check
    const A = [['9 Oak Ave', 'Tacoma', 1, 'Active']], ok = (ds, rows) => KS(rows || A, ds)('9 Oak Ave', 'Tacoma').key;
    check('stage: pending then terminated is not under contract', ok([{ address: '9 Oak Ave', status: 'Pending' }, { address: '9 Oak Ave', status: 'Terminated' }]), 'live');
    check('stage: Listings still Pending after a termination is Check', ok([{ address: '9 Oak Ave', status: 'Pending' }, { address: '9 Oak Ave', status: 'Terminated' }], [['9 Oak Ave', 'Tacoma', 1, 'Pending']]), 'check');
    check('stage: pending a hold is not under contract', ok([{ address: '9 Oak Ave', status: 'Pending' }, { address: '9 Oak Ave', status: 'On hold' }]), 'live');
    check('stage: “mutual acceptance not confirmed” unlocks nothing', ok([{ address: '9 Oak Ave', status: 'Mutual acceptance not confirmed' }]), 'live');
    check('stage: “pending mutual confirmation” is Check, not contract', ok([{ address: '9 Oak Ave', status: 'Pending mutual confirmation' }]), 'check');
    check('stage: “no mutual acceptance” unlocks nothing', ok([{ address: '9 Oak Ave', status: 'No mutual acceptance' }]), 'live');
    check('stage: Pending with no contract date is Check', ok([{ address: '9 Oak Ave', status: 'Pending', contract: '' }]), 'check');
    check('stage: Under contract with a date, Listings still Active, is Check', ok([{ address: '9 Oak Ave', status: 'Under contract' }], [['9 Oak Ave', 'Tacoma', 1, 'Active', '', '', '', '', '2026-11-20']]), 'check');
    check('stage: Under contract with a date is contract', ok([{ address: '9 Oak Ave', status: 'Under contract' }], [['9 Oak Ave', 'Tacoma', 1, 'Under contract', '', '', '', '', '2026-11-20']]), 'contract');
    check('stage: a stale deal from before this listing is ignored', ok([{ address: '9 Oak Ave', status: 'Pending', contract: '2020-01-01' }], [['9 Oak Ave', 'Tacoma', 1, 'Active', '', '', '', '', '2026-11-20']]), 'live');
    check('stage: two Listings rows for one home is Check', ok([], [['9 Oak Ave', 'Tacoma', 1, 'Active'], ['9 Oak Ave', 'Tacoma', 1, 'Pending']]), 'check');
    check('stage: a Listings row with no city is Check', ok([], [['9 Oak Ave', '', 1, 'Active']]), 'check');
    check('stage: no city asked for is Check', KS(A)('9 Oak Ave', '').key, 'check');
    check('stage: a status word it doesn’t know is Check', ok([], [['9 Oak Ave', 'Tacoma', 1, 'Activ']]), 'check');
    check('stage: real Sheet shapes (19917 Pending + dated deal; 11532 Active + Active deal)', [KS([['19917 145th St E', 'Bonney Lake (Tehaleh)', 1, 'Pending']], [{ address: '19917 145th St E', status: 'Pending', contract: '2026-11-24' }])('19917 145th St E', 'Bonney Lake (Tehaleh)').key, KS([['11532 SE 173rd St #53', 'Renton', 1, 'Active']], [{ address: '11532 SE 173rd St #53', status: 'Active', contract: '' }])('11532 SE 173rd St #53', 'Renton').key], ['contract', 'live']);
    // independent review of 91f51f0: Listings and the newest deal must agree
    const L = (st, ds, listed) => ok(ds, [['9 Oak Ave', 'Tacoma', 1, st, '', '', '', '', listed === undefined ? '2026-11-20' : listed]]);
    check('stage: Listings Pending with no deal is Check', L('Pending', []), 'check');
    check('stage: Listings Sold with no deal is Check', L('Sold', []), 'check');
    check('stage: Listings Pending, newest deal back to Active, is Check', L('Pending', [{ address: '9 Oak Ave', status: 'Pending' }, { address: '9 Oak Ave', status: 'Active', contract: '' }]), 'check');
    check('stage: Listings Sold, deal Active, is Check', L('Sold', [{ address: '9 Oak Ave', status: 'Active', contract: '' }]), 'check');
    check('stage: Listings Sold, deal still Pending, is Check', L('Sold', [{ address: '9 Oak Ave', status: 'Pending' }]), 'check');
    check('stage: Listings Pending, deal Closed, is Check (they disagree)', L('Pending', [{ address: '9 Oak Ave', status: 'Closed' }]), 'check');
    check('stage: Listings Pending and a dated Pending deal is contract', L('Pending', [{ address: '9 Oak Ave', status: 'Pending' }]), 'contract');
    check('stage: Listings Sold and a dated Closed deal is closed', L('Sold', [{ address: '9 Oak Ave', status: 'Closed' }]), 'closed');
    check('stage: Preparing with a Closed deal is Check, never sold', L('Preparing', [{ address: '9 Oak Ave', status: 'Closed' }]), 'check');
    check('stage: Coming soon with a Pending deal is Check', L('Coming soon', [{ address: '9 Oak Ave', status: 'Pending' }]), 'check');
    check('stage: Active with a Closed deal is Check (two steps)', L('Active', [{ address: '9 Oak Ave', status: 'Closed' }]), 'check');
    // Codex @ b30c058: a newer Pending deal can't overrule Listings Active; when they disagree it's Check and announcements wait
    check('stage: Active with a dated, newer Pending deal is Check', L('Active', [{ address: '9 Oak Ave', status: 'Pending', updated: '2026-12-04T09:00:00' }]), 'check');
    check('stage: no Listed date, an old Closed deal is Check, not sold', L('Active', [{ address: '9 Oak Ave', status: 'Closed', contract: '2019-03-01' }], ''), 'check');
    check('stage: no Listed date, a Pending deal can’t move an Active home', L('Active', [{ address: '9 Oak Ave', status: 'Pending' }], ''), 'check');
    // Codex @ 7b53ef1: the Updated time orders the rows, not their place in the tab
    check('stage: reversed rows (withdrawal updated later, listed first) is not contract', L('Active', [{ address: '9 Oak Ave', status: 'Withdrawn', updated: '2026-11-20T12:00:00' }, { address: '9 Oak Ave', status: 'Pending', updated: '2026-11-12T12:00:00' }]), 'live');
    check('stage: same rows in the other order give the same answer', L('Active', [{ address: '9 Oak Ave', status: 'Pending', updated: '2026-11-12T12:00:00' }, { address: '9 Oak Ave', status: 'Withdrawn', updated: '2026-11-20T12:00:00' }]), 'live');
    check('stage: disagreeing rows with no Updated time are Check', L('Active', [{ address: '9 Oak Ave', status: 'Pending', updated: '' }, { address: '9 Oak Ave', status: 'Withdrawn', updated: '' }]), 'check');
    check('stage: disagreeing rows with the same Updated time are Check', L('Active', [{ address: '9 Oak Ave', status: 'Pending', updated: '2026-11-12T12:00:00' }, { address: '9 Oak Ave', status: 'Withdrawn', updated: '2026-11-12T12:00:00' }]), 'check');
    check('stage: the real Updated format (M/D/YYYY H:MM:SS) orders rows', L('Active', [{ address: '9 Oak Ave', status: 'Terminated', updated: '11/25/2026 14:40:00' }, { address: '9 Oak Ave', status: 'Pending', updated: '11/20/2026 9:00:00' }]), 'live');
    check('stage: 239 as it is today (Preparing) is before launch', KS([['239 S 301st St, Federal Way, WA 98003', 'Federal Way', '', 'Preparing']])('239 S 301st St, Federal Way, WA 98003', 'Federal Way').key, 'ready');
  }
  // a partner's file (Rich Hunt's loan flyer) opens from Gmail; it's never copied to the public site
  {
    const PF = new Function('CALENDARS', 'esc', ['gmailFind', 'partnerFiles'].map(grab).join('\n') + '; return partnerFiles;');
    const rich = [{ id: 'rich-hunt-loans', name: 'Loan comparison flyer from Rich Hunt (Home Trust Financial)', received: '2026-12-01', approved: '2026-12-04', find: 'subject:("13157 175th Ave E Unit P-2") filename:pdf' }];
    const h = PF([], esc)(rich), h2 = PF(['me@example.invalid'], esc)(rich), h3 = PF([], esc)([Object.assign({}, rich[0], { approved: '' })]);
    check('partner: approved flyer shows its approval date', /Approved by you 2026-12-04 · sent 2026-12-01 · in your Gmail/.test(h), true);
    check('partner: opens a Gmail search, no address in the public copy', [/mail\.google\.com\/mail\/u\/0\/#search\/subject%3A/.test(h), /authuser/.test(h)], [true, false]);
    check('partner: the private copy opens the right account', /authuser=me%40example\.invalid#search/.test(h2), true);
    check('partner: no approval on record says so', /Approval unverified/.test(h3), true);
  }
  check('kit: going live in the Sheet turns the just-listed pieces ready', listingKit({}, FULL, looks, 'live')[3].why, 'Estate Editorial look · 4 ready · 1 draft · 1 missing');
  check('kit: only drafts and waits is not ready', listingKit({}, Object.assign({}, FULL, { pieces: PIECES.filter(p => p.moment || p.gap) }), looks)[3].state, 'prepared');
  check('kit: look picked, nothing built', listingKit({}, Object.assign({}, FULL, { pieces: [], missing: [] }), looks)[3].why, 'Estate Editorial look picked, nothing built yet');
  check('kit: two matches show nothing', st({ code: 'X' }, { ambiguous: true, pieces: [] }), ['page:missing', 'gallery:check', 'portal:check', 'files:check']);
  // the same home written different ways matches; a different unit, direction or city never does (Codex P0, PR #14)
  check('address: same home, other spelling', homeKey('13157 175th Avenue East, Unit P2'), homeKey('13157 175th Ave E #P2'));
  check('address: another unit is another home', homeKey('11532 SE 173rd St #53') === homeKey('11532 SE 173rd St #54'), false);
  check('address: unit vs no unit', homeKey('11532 SE 173rd St #53') === homeKey('11532 SE 173rd St'), false);
  check('address: direction matters', homeKey('239 S 301st St') === homeKey('239 N 301st St'), false);
  const LF = { a: { key: 'a', address: '239 S 301st St', city: 'Federal Way', pieces: [] }, b: { key: 'b', address: '11532 SE 173rd St #53', city: 'Renton', pieces: [] },
    c: { key: 'c', address: '11532 SE 173rd St #54', city: 'Renton', pieces: [] }, d: { key: 'd', address: '500 Main St', city: 'Kent', pieces: [] }, e: { key: 'e', address: '500 Main St', city: 'Auburn', pieces: [] },
    f: { key: 'f', address: '777 Elm St', pieces: [] }, g: { key: 'g', address: '777 Elm Street', pieces: [] }, n: { key: '900', address: '', page: true } };
  const ff = K(LF, '', {}, esc, []).filesFor;
  check('files: same address finds its files', (ff('239 S 301st St', 'Federal Way') || {}).key, 'a');
  check('files: same address, no city given', (ff('239 S 301st St') || {}).key, 'a');
  check('files: another home with the same number gets nothing', ff('239 Main St'), null);
  check('files: the right unit', (ff('11532 SE 173rd St #54', 'Renton') || {}).key, 'c');
  check('files: a unit with no files gets nothing', ff('11532 SE 173rd St #55', 'Renton'), null);
  check('files: the building without a unit gets nothing', ff('11532 SE 173rd St', 'Renton'), null);
  check('files: unit after a comma is not a city', (ff('11532 SE 173rd St, Unit 54') || {}).key, 'c');
  check('files: city after a comma', ff('239 S 301st St, Seattle'), null);
  check('files: city with a community in brackets', (ff('239 S 301st St', 'Federal Way (Twin Lakes)') || {}).key, 'a');
  check('files: city with state and zip', (ff('239 S 301st St', 'Federal Way, WA 98003') || {}).key, 'a');
  check('files: other city', ff('239 S 301st St', 'Seattle'), null);
  check('files: same street, the right city', (ff('500 Main St', 'Auburn') || {}).key, 'e');
  check('files: same street, two cities, none given: nothing', !!(ff('500 Main St') || {}).ambiguous, true);
  check('files: two files for one home: nothing', !!(ff('777 Elm St') || {}).ambiguous, true);
  check('files: no address on file never matches by number', ff('900 Oak Ave'), null);
  // the files list: one tile per file, each with its state; links stay inside this listing's folder
  const kb = K({ '4242': FULL }, '', {}, esc, [['editorial', 'Estate Editorial']]);
  const tiles = kb.kitFiles(kb.listingKit({}, FULL, looks, 'ready')[3]);
  check('files list: a tile carries its state to the preview', /data-s="waits" data-w="Says “Just listed”/.test(tiles), true);
  check('files list: an unknown state still draws', kb.kitFiles({ key: '4242', look: 'editorial', missing: [], pieces: [Object.assign({}, PIECES[1], { state: 'odd', why: '' })] }).includes('Draft'), true);
  check('files list: one tile per file', (tiles.match(/data-act="kitview"/g) || []).length, 5);
  check('files list: every tile is this listing', [...tiles.matchAll(/data-k="([^"]+)"/g)].every(m => m[1] === '4242'), true);
  check('files list: previews point at this listing', [...tiles.matchAll(/src="([^"]+)"/g)].map(m => m[1]), ['https://homes.ranchpnw.com/marketing/4242/editorial/carousel-1.jpg', 'https://homes.ranchpnw.com/marketing/4242/editorial/carousel-2.jpg', 'https://homes.ranchpnw.com/marketing/4242/editorial/agent-email.jpg', 'https://homes.ranchpnw.com/marketing/thumbs/4242-editorial-flyer.jpg', 'https://homes.ranchpnw.com/marketing/thumbs/4242-editorial-lookbook.jpg']);
  check('files list: states shown', ['Ready', 'Waits for go-live', 'Draft'].every(t => tiles.includes(t)), true);
  check('files list: missing named', tiles.includes('Missing in this look: Upgrades sheet'), true);
}
// 6. The old "All tools" screen (listingSheet) is retired: each of its actions has a home on the main listing screen (deskView).
//    The screen is rendered here with practice data and every action is looked for in what it draws.
{
  const moreTools = new Function(grab('moreTools') + '; return moreTools;')();
  check('more: always prep, market, files', moreTools({}).map(x => x.act || x.imp), ['prep', 'market', 'files']);
  check('more: before launch keeps launch, order photos, open title', moreTools({ stage: 'ready' }).map(x => x.act), ['launch', 'shoot', 'title', 'prep', 'market', 'files']);
  check('more: live keeps Zillow & Redfin numbers after the first entry', moreTools({ stage: 'live' }).map(x => x.act), ['prep', 'portals', 'market', 'files']);
  check('more: offers and seller questions when there are some', moreTools({ offers: 2, offerSub: '2 offers · best $1', questions: 1, question: 'When is the open house?', docs: 3 }).map(x => [x.act || x.imp, x.t]),
    [['offers', 'Compare offers'], ['questions', 'Seller question: 1'], ['prep', 'Seller checklist & home facts'], ['market', 'Market stats for the sellers'], ['files', 'Deal documents']]);
  check('more: accepted offer', moreTools({ offers: 1, accepted: true }).map(x => x.t)[0], 'Accepted offer');

  // render deskView with stand-ins for the Office's state (practice listing, nothing live)
  const HOME = '4242 Practice Ln E';
  const L = { address: HOME, city: 'Practice', price: 650000, status: 'Active', sellers: 'Practice sellers', page: 'https://homes.ranchpnw.com/4242', code: 'PRAC-0001', listed: Date.now() - 3 * 864e5 };
  const stubs = {
    listings: () => [L], stageOf: () => ({ key: 'live', label: 'Live' }), shootFor: () => null, S: { sheet: { marketing: [], docs: [], listings: [[HOME, 'Practice', 650000, 'Active']] }, codeSure: null }, deals: () => [], CALENDARS: [], toDate: v => { const t = Date.parse(v); return isNaN(t) ? null : t; },
    hk: new Function(grab('hk') + '; return hk;')(), offersFor: () => [['', HOME, 'Buyer', '', '', 640000]], offerAccepted: () => false, offerWho: () => 'Buyer',
    SocialUI: undefined, setsFor: () => [], lastPosted: () => 0, shortDay: () => '', esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    doneIds: () => new Set(), photoState: () => ({ told: false, drafted: false, needsSet: false }), shootAppt: () => '', shootDate: () => '', socialAsked: () => false, money: n => '$' + n, STAGES: [['ready', 'Getting ready'], ['live', 'Live'], ['contract', 'Under contract'], ['closed', 'Closed']],
    shadowRows: () => [], dueAt: () => 0, upNext: () => [], upCard: () => '', SIGN_SETS: {}, DESK_19917: 'https://office.ranchpnw.com/desk/#desk', dcSection: () => '',
    ohList: () => [], whatChanged: () => '', socLabel: () => '', ASSET_BASE: '', whereFrom: () => ({ missing: [] }), I: { chev: '' }, $: () => null,
    ImproveUI: { questionsFor: () => [{ r: ['', '', '', '', 'When is the open house?', '', '', '', 'For Chris'] }] },
    LISTING_FILES: { '4242': FULL },
    LAUNCH_LOOKS: [['editorial', 'Estate Editorial']] };
  let shown = '';
  stubs.sheet = h => { shown = h; };
  const names = Object.keys(stubs);
  const src = KIT_SRC + '\n' + grabConst('WRITE_KINDS') + '\n' + ['deskView', 'row2', 'deskSocial', 'moreTools'].map(grab).join('\n');
  new Function(...names, src + '; return deskView;')(...names.map(n => stubs[n]))(HOME);
  const acts = new Set([...shown.matchAll(/data-(act|imp)="([^"]+)"/g)].map(m => (m[1] === 'imp' ? 'imp:' : '') + m[2]));
  // every action the old screen had (offers, questions, prep, market, files, launch/shoot/phototell/title before launch, feedback/portals live, socopen/socfresh, rmask, close)
  for (const a of ['offers', 'imp:questions', 'prep', 'market', 'files', 'feedback', 'portals', 'socfresh', 'rmask', 'close', 'newcode'])
    check('desk view has ' + a, acts.has(a), true);
  check('desk view: no "All tools" link left', /listingold/.test(shown), false);
  check('desk view: kit block shown', (shown.match(/data-kit="/g) || []).length, 4);
  check('desk view: newcode finds the exact listing first', /l = listings\(\)\.find\(x => x\.address === ad\) \|\| listings\(\)\.find\(x => homeKey\(x\.address\) === homeKey\(ad\)\)/.test(html), true);
  check('desk view: kit counts only what is ready (portal access is never assumed)', /Listing kit · 3 of 4 ready/.test(shown), true);
  check('desk view: files list with every piece', (shown.match(/data-act="kitview"/g) || []).length, 5);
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

// 7. Write with me (Chris, Dec 4, 2026): seller update, TC reply, agent email, marketing copy from the listing screen.
//    The draft only knows what its audience may see, every draft is checked for the other side's details and the copy rules,
//    and the writing helper runs only when Chris taps Write (never on open or load).
{
  const SIG = { name: 'Chris Ranch', team: 'The Ranch Real Estate Group', brokerage: 'Keller Williams Realty Puget Sound' };
  const W = new Function('COPY_RULES', 'VOICE', 'SIG', grabConst('WRITE_KINDS') + '\n' + grabConst('ASKS') + '\n' + html.match(/const PIC = [^\n]*\n/)[0] + grabConst('NOT_NAMES') + '\nlet COPY_BROKEN = "";\n' + ['draftContext', 'draftPrivacy', 'copyFindings', 'draftTo', 'writePrompt', 'askedFor', 'photoQuestion', 'scrubMk', 'keptLine', 'followUp'].map(grab).join('\n') + '\n' + html.match(/const sameName = [^\n]*\n/)[0] + '; return { draftContext, draftPrivacy, copyFindings, draftTo, writePrompt, askedFor, photoQuestion, scrubMk, keptLine, followUp };')(
    JSON.parse(fs.readFileSync(path.join(__dirname, 'copy_rules.json'), 'utf8')), '- Warm, direct, specific, human.', SIG);
  const D = { l: { address: '4242 Practice Ln E', city: 'Practice', price: 650000, sellers: 'Sam and Alex Sample' }, stage: 'Under contract',
    dates: [{ t: 'Inspection ends · Tue, Dec 8', seller: false }, { t: 'Movers come · Fri, Dec 11', seller: true }],
    timeline: ['2026-12-01 · Mutual acceptance'], marketing: ['2026-12-02 · Just listed posts'],
    offers: [{ buyers: 'Pat Buyer', agent: 'Riley Agent', price: '$640,000', financing: 'Conventional', status: 'Accepted' }, { buyers: 'Jo Other', agent: 'Kim Rival', price: '$655,000', financing: 'Cash', status: 'Received' }],
    contacts: [["Buyer's agent", 'Riley Agent', 'riley@agents.example', '555-0101', 'Example Realty'], ['Lender', 'Lee Lender', 'lee@loans.example', '555-0102', ''], ['TC', 'Tess Coordinator', 'tess@tc.example', '', ''], ['Selling broker', 'Bo Broker', 'bo@brokers.example', '', '']],
    mail: ['Dec 3 · Sam Sample <sam@home.example> · 4242 move date · We move out the 11th'], facts: ['Campaign files built in the editorial look'], sellerEmails: ['sam@home.example'] };
  const D1 = Object.assign({}, D, { contacts: D.contacts.filter(c => c[0] !== 'Selling broker') });   // one confirmed buyer's agent
  const ctx = k => W.writePrompt('4242 Practice Ln E', k, '', k === 'agent' ? D1 : D);
  const sc = ctx('seller'), ac = ctx('agent'), tc = ctx('tc'), mc = ctx('marketing');
  check('write: a seller update never carries the buyer side', ['Pat Buyer', 'Riley', 'Lee Lender', 'riley@', '555-0101', 'Kim Rival', 'Bo Broker'].filter(x => sc.includes(x)), []);
  check('write: a seller update knows the offers’ terms and the dates', [sc.includes('$640,000'), sc.includes('Inspection ends'), sc.includes('Movers come')], [true, true, true]);
  check('write: an agent email never carries the sellers, their dates or their email', ['Sam', 'Alex', 'Mutual acceptance', 'Movers come', 'move out', 'sam@'].filter(x => ac.includes(x)), []);
  check('write: an agent email shows only that agent’s own offer', [ac.includes('$640,000'), ac.includes('$655,000'), ac.includes('Kim Rival'), ac.includes('Jo Other')], [true, false, false, false]);
  check('write: an agent email is written for the one confirmed buyer’s agent (name only, no address)', W.draftTo('agent', D1), { name: 'Riley Agent' });
  check('write: two people who could be the agent → written for nobody, no offer shown', [W.draftTo('agent', D), W.writePrompt('4242 Practice Ln E', 'agent', '', D).includes('$640,000')], [null, false]);
  check('write: a similar name isn’t the same agent', W.writePrompt('4242 Practice Ln E', 'agent', '', Object.assign({}, D1, { offers: [Object.assign({}, D.offers[0], { agent: 'Riley Agentson' })] })).includes('$640,000'), false);
  check('write: two offers from the same agent → neither is shown', W.writePrompt('4242 Practice Ln E', 'agent', '', Object.assign({}, D1, { offers: [D.offers[0], Object.assign({}, D.offers[0], { price: '$600,000' })] })).includes('Their offer'), false);
  check('write: a TC reply knows the deal contacts and recent email', [tc.includes('Tess Coordinator'), tc.includes('move out')], [true, true]);
  check('write: marketing never carries contacts, mail, offers or sellers', ['Riley', 'Tess', 'move out', '$640,000', '$655,000', 'Sam'].filter(x => mc.includes(x)), []);
  check('write: privacy catches the buyer’s agent in a seller update', W.draftPrivacy('seller', 'Riley Agent said the inspection went well.', D), ['Riley Agent is the buyer’s agent']);
  check('write: privacy catches a first name alone', W.draftPrivacy('seller', 'Riley said it went well.', D), ['Riley is the buyer’s agent']);
  check('write: privacy catches any non-seller-side role', W.draftPrivacy('seller', 'Bo called today.', D), ['Bo is on the buyer’s side']);
  check('write: privacy catches the lender’s phone in a seller update', W.draftPrivacy('seller', 'Call (555) 0102 with questions.', D).length > 0 || W.draftPrivacy('seller', 'Call 555-0102 with questions.', D).length > 0, true);
  check('write: privacy catches each seller name in an agent email', [W.draftPrivacy('agent', 'Alex was thrilled.', D), W.draftPrivacy('agent', 'The Samples say hi.', D)], [['Alex is one of the sellers'], []]);
  check('write: privacy catches the sellers’ email', W.draftPrivacy('agent', 'Reach them at sam@home.example', D).includes('the sellers’ email'), true);
  check('write: an unconfirmed buyer-side contact is still caught in a seller update', W.draftPrivacy('seller', 'Jordan’s buyers loved it.', Object.assign({}, D, { contacts: [], block: { offers: [], contacts: [["Buyer's agent", 'Jordan Smith', '', '', '']] } })), ['Jordan is the buyer’s agent'.replace('the buyer’s agent', 'on the buyer’s side')]);
  check('write: an offer filed without the unit is still caught', W.draftPrivacy('seller', 'Quinn called.', Object.assign({}, D, { offers: [], block: { offers: [{ buyers: 'Quinn Plantedbuyer', agent: '' }], contacts: [] } })), ['Quinn is on the buyer’s side']);
  check('write: whole words only ("same" is not Sam)', W.draftPrivacy('agent', 'Same time next week works.', D), []);
  check('write: a clean seller update passes', W.draftPrivacy('seller', 'Your inspection period ends Tuesday, December 8. I’ll let you know as soon as we hear back.', D), []);
  check('write: copy rules flag AI credit in a seller update', W.copyFindings('seller', 'Good news: the system booked a new showing.').some(x => x.level === 'error'), true);
  check('write: copy rules allow Chris’s direct line', W.copyFindings('seller', 'Call me at (253) 335-5630.').filter(x => x.level === 'error'), []);
  check('write: a [blank] left by the writer blocks saving, every kind', ['seller', 'tc', 'agent', 'marketing'].map(k => W.copyFindings(k, 'The appraisal is on [appraisal date].').some(x => x.level === 'error' && /blank/.test(x.why))), [true, true, true, true]);
  { // Marketing copy (Chris, Dec 4): a short caption is one or two lines from known facts; price, address or link only when asked;
    // a photo the writer can't see gets one clear question first; Marketing copy never mentions Gmail drafts.
    const DM = Object.assign({}, D, { facts: ['Campaign files built in the editorial look', 'Property page: https://homes.ranchpnw.com/4242'] });
    const m0 = W.writePrompt('4242 Practice Ln E', 'marketing', 'Write a short caption for the kitchen photo', DM);
    check('caption: one or two lines is the job', /one or two lines/.test(m0), true);
    check('caption: no price, address or link unless asked', ['$650,000', '4242 Practice Ln E', 'homes.ranchpnw.com'].filter(x => m0.split('FACTS:')[1].includes(x)), []);
    check('caption: the city still comes through', m0.includes('a home in Practice'), true);
    const m1 = W.writePrompt('4242 Practice Ln E', 'marketing', 'short caption with the price and the link', DM), m2 = W.writePrompt('4242 Practice Ln E', 'marketing', 'caption with the address', DM);
    check('caption: price and link when the note asks', [m1.includes('$650,000'), m1.includes('homes.ranchpnw.com/4242'), m1.includes('4242 Practice Ln E,')], [true, true, false]);
    check('caption: the address when the note asks', m2.includes('4242 Practice Ln E, Practice'), true);
    check('caption: the page link when asked, even with no campaign files', W.writePrompt('4242 Practice Ln E', 'marketing', 'caption with the link', Object.assign({}, D, { facts: [], l: Object.assign({}, D.l, { page: 'https://homes.ranchpnw.com/4242' }) })).includes('Property page: https://homes.ranchpnw.com/4242'), true);
    check('caption: no link when not asked, even when the page is known', W.writePrompt('4242 Practice Ln E', 'marketing', 'short caption', Object.assign({}, D, { facts: [], l: Object.assign({}, D.l, { page: 'https://homes.ranchpnw.com/4242' }) })).includes('homes.ranchpnw.com'), false);
    check('caption: never a [blank]; a question instead', [/never leave a \[bracketed blank\]/.test(m0), /"question"/.test(m0)], [true, true]);
    check('caption: emails still allow a [blank] and get every fact', [/leave a short \[bracketed blank\]/.test(sc), sc.includes('$650,000'), sc.includes('4242 Practice Ln E')], [true, true, true]);
    check('caption: the answer reaches the writer under a neutral label', (p => [p.includes('Answer from the agent (use it as given): white oak island, morning light'), /About the photo|from Chris/.test(p)])(W.writePrompt('4242 Practice Ln E', 'marketing', 'caption for the kitchen photo', Object.assign({}, DM, { answer: 'white oak island, morning light', ask: 'I can’t see the kitchen photo.' }))), [true, false]);
    check('caption: asked only in whole words, and "no price" is not asking', ['short caption for LinkedIn', 'caption, no price', 'caption, priceless views', 'don’t include the address', "don't include the address", 'caption about the quiet street', 'on-site parking at the open house', 'caption without a link', 'skip the price'].filter(n => ['price', 'address', 'link'].some(k => W.askedFor(k, n))), []);
    check('caption: other ways of asking count', [W.askedFor('address', 'mention the location'), W.askedFor('address', "say where it's located"), W.askedFor('price', 'the asking amount'), W.askedFor('price', 'list it at $650k'), W.askedFor('link', 'add the property page'), W.askedFor('link', 'with a link')], [true, true, true, true, true, true]);
    const DX = Object.assign({}, DM, { marketing: ['2026-12-02 · Just listed post · 4242 Practice Ln E · $650,000'], dates: [{ t: 'Price improvement to $640,000 · Dec 9', seller: false }], ohs: ['Sat Dec 12 · 4242 Practice Ln E · 1–3'] });
    check('caption: price and street stay out of every line unless asked', ['$650,000', '$640,000', '4242 Practice Ln E'].filter(x => W.writePrompt('4242 Practice Ln E', 'marketing', 'short caption', DX).split('FACTS:')[1].includes(x)), []);
    check('caption: those lines keep them when asked', ['$650,000', '4242 Practice Ln E'].map(x => W.writePrompt('4242 Practice Ln E', 'marketing', 'caption with the price and address', DX).includes(x)), [true, true]);
    check('caption: emails keep those lines as they were', W.writePrompt('4242 Practice Ln E', 'seller', '', DX).includes('Price improvement to $640,000'), true);
    check('caption: no agent’s name is written into the writer’s instructions (it comes from the profile)', [grab('writePrompt'), grabConst('WRITE_KINDS'), grab('draftContext'), grab('photoQuestion')].filter(x => /Chris/.test(x.replace(/\/\/[^\n]*/g, ''))).length, 0);
    check('caption: write without it tells the writer not to describe the photo', W.writePrompt('4242 Practice Ln E', 'marketing', 'caption for the kitchen photo', Object.assign({}, DM, { skipped: true })).includes('do not describe what a photo shows'), true);
    check('photo question: asks about the kitchen photo before drafting', /kitchen photo/.test(W.photoQuestion('Write a short caption for the kitchen photo', '')), true);
    check('photo question: names just the room', /^I can't see the kitchen photo\./.test(W.photoQuestion('Write a short caption for the kitchen photo', '')), true);
    check('photo question: "a caption about our primary bath picture"', /^I can't see the primary bath photo\./.test(W.photoQuestion('a caption about our primary bath picture', '')), true);
    check('photo question: answered → none', W.photoQuestion('Write a short caption for the kitchen photo', 'the island'), '');
    check('photo question: no photo in the note → none', W.photoQuestion('short caption for just listed', ''), '');
    check('photo question: a photo with no room named still asks', W.photoQuestion('caption for this photo', '') !== '', true);
    check('photo question: "photos of the deck"', /deck photo/.test(W.photoQuestion('caption for photos of the deck', '')), true);
    { const F = W.followUp, A = (o, n, b, k) => (r => [r.skipped, r.answer, r.unused])(F(o, n, b, k));   // Write without it / Clear answer (Chris, Dec 4)
      check('follow-up: an answer for this note is used', A({ askNote: 'n', answer: 'oak' }, 'n', null), [false, 'oak', false]);
      check('follow-up: Write without it never uses the typed answer', A({ askNote: 'n', answer: 'oak' }, 'n', 'oak', true), [true, '', false]);
      check('follow-up: an empty note still counts as skipped (no answer leaks)', [A({ askNote: '', answer: 'SECRET' }, '', 'SECRET', true), A({ askNote: '', answer: 'SECRET', skipped: true, skipAnswer: 'SECRET' }, '', 'SECRET')], [[true, '', false], [true, '', true]]);
      check('follow-up: after Write without it, the same unused answer or an empty box keeps it', [A({ askNote: 'n', answer: 'oak', skipped: true, skipAnswer: 'oak' }, 'n', 'oak'), A({ askNote: 'n', skipped: true, skipAnswer: 'oak' }, 'n', '')], [[true, '', true], [true, '', false]]);
      check('follow-up: a new answer after Write without it is used', A({ askNote: 'n', skipped: true, skipAnswer: 'oak' }, 'n', 'walnut'), [false, 'walnut', false]);
      check('follow-up: an old string skip from an earlier version never counts as a skip with an empty note', A({ askNote: '', answer: 'x', skipped: '' }, '', 'x'), [false, 'x', false]);
      check('follow-up: another note’s answer is never used', A({ askNote: 'other', answer: 'oak' }, 'n', null), [false, '', false]); }
    check('caption: Write without it drops the question option from the instructions', (p => [/reply \{"question"/.test(p), /\{"question": "…"\}/.test(p), /never ask a question/.test(p)])(W.writePrompt('4242 Practice Ln E', 'marketing', 'caption for the kitchen photo', Object.assign({}, D, { skipped: true }))), [false, false, true]);
    check('photo question: "a photo of the deck"', /^I can't see the deck photo\./.test(W.photoQuestion('Write a caption for a photo of the deck', '')), true);
    check('photo question: two rooms read as photos', /^I can't see the kitchen and primary bath photos\./.test(W.photoQuestion('caption for the kitchen and primary bath photos', '')), true);
    check('photo question: no room-specific example for a deck', /island/.test(W.photoQuestion('caption for the deck photo', '')), false);
    check('photo question: photos mentioned in passing ask nothing', ['caption saying new photos are up', 'caption for the photo shoot on Tuesday', 'give it your best shot', 'caption: the photos are live', 'thank the photographer'].map(n => W.photoQuestion(n, '')), ['', '', '', '', '']);
    check('Marketing copy never mentions Gmail drafts', [W.keptLine('marketing', false, true), W.keptLine('marketing', false, false)].some(x => /Gmail/.test(x)), false);
    check('emails still offer the Gmail draft', /Gmail/.test(W.keptLine('seller', false, true)), true);
  }
  check('write: the prompt carries the voice guide and only that audience’s facts', [sc.includes('Warm, direct, specific, human'), sc.includes('Riley')], [true, false]);
  { // a helper used but defined nowhere it can be reached broke Write with me on every home with an upcoming TC date (Dec 4)
    const uses = ['draftFacts', 'dealView', 'listingSheet', 'deskView'].filter(n => html.includes('function ' + n + '(')).filter(n => /\bday\(/.test(grab(n)) && !/\bday = /.test(grab(n)));
    check('every function that calls day() defines it (there is no global day)', [uses, /\nfunction day\(/.test(html)], [[], false]); }
  { // draftFacts runs with a dated TC row
    const DF = new Function('S', 'listings', 'stageOf', 'shadowRows', 'dueAt', 'ohList', 'sheetRows', grab('draftFacts') + '; return draftFacts;');
    let err = ''; try { DF({ sheet: {} }, () => [{ address: 'A' }], () => ({}), () => [['', 'A', 'Inspection ends', new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10)]], v => Date.parse(v + 'T12:00'), () => [], () => [])('A'); } catch (e) { err = e.message; }
    check('draftFacts runs on a home with an upcoming TC date', err.includes('day is not defined'), false); }
  const ws = grab('writeSheet'), wg = grab('writeGo'), wo = grab('writeOut'), dv = grab('deskView');
  {
    const HOME = '13157 175th Ave E #P2', st = { sheet: { offers: [['', HOME, 'Pat Buyer', 'Riley Agent', '', 465000, 'FHA', '', '', 'Received'], ['', '13157 175th Ave E #P3', 'Jo Other', 'Kim Rival', '', 470000, 'Cash', '', '', 'Received']] },
      inbox: [{ deal: HOME, subject: 'Re: 13157 175th inspection', from: 'tc@example.invalid', snippet: 'ours' }, { deal: '13157 Other Rd', subject: '13157 Other Rd docs', snippet: 'same number, other street' },
        { deal: '', subject: 'Invoice 13157 for your account', snippet: 'digits only' }, { deal: HOME, homes: [HOME, '13157 175th Ave E #P3'], subject: 'P2 and P3', snippet: 'two homes' }] };
    const contacts = [Object.assign([HOME, "Buyer's agent", 'Riley Agent', 'riley@example.invalid', '', ''], { ok: true }), Object.assign([HOME, 'Lender', 'Unconfirmed Lender', 'l@example.invalid', '', ''], { ok: false }), Object.assign(['13157 175th Ave E #P3', 'TC', 'Other Unit TC', 'o@example.invalid', '', ''], { ok: true })];
    const DF = new Function('S', 'listings', 'stageOf', 'shadowRows', 'ohList', 'offersFor', 'money', 'dealContacts', 'filesFor', 'day', 'dueAt', 'sameHome', grabConst('ROADS') + '\n' + ['homeKey', 'cityKey', 'draftFacts'].map(grab).join('\n') + '; return draftFacts;')(
      st, () => [{ address: HOME, city: 'Bonney Lake' }], () => ({ key: 'live', label: 'Live' }), () => [], () => [], () => st.sheet.offers, n => '$' + n, () => contacts, () => null, () => '', () => 0, () => true);
    const f = DF(HOME);
    check('facts: only this unit’s offers', f.offers.map(o => o.agent), ['Riley Agent']);
    check('facts: only contacts you confirmed on this unit', f.contacts.map(c => c[1]), ['Riley Agent']);
    check('facts: no inbox email reaches a draft, even one the inbox sort tied to this home (a guess, not a link)', f.mail, []);
    { // Codex @ 971f168: a thread that names a different unit, when only one unit is loaded, still never reaches the prompt
      const st2 = { sheet: { offers: [] }, inbox: [{ deal: HOME, subject: 'Re: 13157 175th Ave E #P5 docs', from: 'tc@example.invalid', snippet: 'Unit P5 closing papers' }] };
      const f2 = new Function('S', 'listings', 'stageOf', 'shadowRows', 'ohList', 'offersFor', 'money', 'dealContacts', 'filesFor', 'day', 'dueAt', 'sameHome', grabConst('ROADS') + '\n' + ['homeKey', 'cityKey', 'draftFacts'].map(grab).join('\n') + '; return draftFacts;')(
        st2, () => [{ address: HOME, city: 'Bonney Lake' }], () => ({ key: 'live', label: 'Live' }), () => [], () => [], () => [], n => '$' + n, () => [], () => null, () => '', () => 0, () => true)(HOME);
      check('facts: email about another unit, sorted to the only loaded unit, stays out', [f2.mail, JSON.stringify(f2).includes('P5')], [[], false]); }
  }
  check('write: To is blank on every saved draft', /mail\('draft', \{ to: \[\], subject/.test(wo) && !/to\.email/.test(wo + ws), true);
  check('write: unsaved edits say they’re on this device only, and the note follows each edit', /Kept on this device only<\/b> until you tap Save to Gmail drafts/.test(W.keptLine('seller', false, true)) && /kept\.innerHTML = keptLine\(kind, dup, /.test(ws) && /data-kept>\$\{keptLine\(kind, /.test(ws), true);
  check('write: drawing the sheet makes no AI call', /caps\.sample\.json|engine\(/.test(ws + dv + grab('draftFacts')), false);
  check('write: one Write at a time (a double tap is one call)', /if \(WRITING\[key\]\) return;/.test(wg) && /WRITING\[key\] = 1;/.test(wg), true);
  check('write: Write again never throws away edits on one tap', /if \(edited && !ok\) \{ writeGo\.sure = \{ key, t: Date\.now\(\), skip, sig \}/.test(wg), true);
  { // Codex @ a369406 P1: after the wait, nothing is read from whatever sheet is open; P2: confirmation is bound to the exact action
    const after = wg.slice(wg.indexOf('await caps.sample.json'));
    check('write: nothing after the writer answers reads the open sheet’s note or answer', /\$\('#wr[anb]'\)(?!; if \(w\) w\.focus)/.test(after) || !/if \(here\(\)\) \{ writeSheet\(a, kind\); const w = \$\('#wra'\); if \(w\) w\.focus\(\); \}/.test(after), false);   // focusing the box on this draft's own sheet is the one use
    check('write: the answer and note are read before the wait, only from this draft’s own sheet', /mine0 = here\(\)/.test(wg) && /box = mine0 && \$\('#wra'\)/.test(wg) && /note = mine0 && \$\('#wrn'\)/.test(wg), true);
    check('write: the skip is kept before the call, so a question or an error can’t undo it', wg.indexOf("skipped: true, skipAnswer: keptSkip") > -1 && wg.indexOf("skipped: true, skipAnswer: keptSkip") < wg.indexOf('await caps.sample.json'), true);
    check('write: "Tap again" never inherits a skip', /writeGo\.sure\.skip\)/.test(wg), false);
    const WS = new Function(grab('writeSig') + '; return writeSig;')(), base = { body: 'edited', subject: '' };
    const s0 = WS('draft.a.marketing', base, 'kitchen', 'oak', false);
    check('write: the confirmation is for this draft only', s0 === WS('draft.b.marketing', base, 'kitchen', 'oak', false), false);
    check('write: a changed note, answer, caption or action needs a fresh confirmation', [WS('draft.a.marketing', base, 'bath', 'oak', false), WS('draft.a.marketing', base, 'kitchen', 'pine', false), WS('draft.a.marketing', { body: 'edited more' }, 'kitchen', 'oak', false), WS('draft.a.marketing', base, 'kitchen', 'oak', true)].some(x => x === s0), false);
    check('write: the same action on the same text confirms', WS('draft.a.marketing', { body: 'edited', subject: '' }, 'kitchen', 'oak', false) === s0, true);
    const MW = new Function(grab('madeWithout') + '; return madeWithout;')();
    const made = (sk, an) => ({ askNote: 'k', orig: 'cap', madeWith: { note: 'k', skipped: sk, answer: an } });
    check('write: label: written without the answer only when that caption was', [MW(made(true, ''), 'k', 'cap', 'oak'), MW(made(false, 'oak'), 'k', 'cap', 'oak'), MW(made(false, 'oak'), 'k', 'cap', 'pine')], ['The caption below was written without this answer.', '', 'The caption below was written before this answer.']);
    check('write: label: a skip that never made a caption, an edited caption or another note claims nothing', [MW({ askNote: 'k', skipped: true, skipAnswer: 'oak', orig: 'cap' }, 'k', 'cap', 'oak'), MW(made(true, ''), 'k', 'cap edited', 'oak'), MW(made(true, ''), 'other', 'cap', 'oak'), MW(made(true, ''), 'k', 'cap', '')], ['', '', '', '']);
  }
  check('write: an answer that arrives after Chris moved on is kept, not drawn over his screen', /if \(here\(\)\) writeSheet\(a, kind\); else toast/.test(wg), true);
  check('write: a saved draft is not saved twice', /already in your Gmail drafts/.test(wo), true);
  check('write: the AI call is only in Write it', /caps\.sample\.json\(writePrompt/.test(wg), true);
  check('write: nothing sends; it saves a Gmail draft or copies', [/mail\('send'|send_message/.test(wo), /mail\('draft'/.test(wo)], [false, true]);
  check('write: saving re-checks privacy first', /draftPrivacy\(kind, subject/.test(wo), true);
}
if (/function listingSheet\(|data-act="listingold"|a === 'listingold'/.test(html)) fails.push('the retired listingSheet or its "All tools" link is still in the Office');
if (!/else if \(a === 'socfresh'\)[^\n]*deskView\(x\)/.test(html)) fails.push('Create social posts no longer re-draws the listing screen');
if (!html.includes("const DESK_19917 = (window.claude && window.claude.use) ? 'https://claude.ai/artifact/E6iKnuAbJ77ML5sArMqhEq#desk' : 'https://office.ranchpnw.com/desk/#desk';")) fails.push('the 19917 Desk fallback changed');

// 6. Codex, Dec 4: never "replied" from the sent search alone; failed searches and reads are said out loud; the reply goes to the
//    person the row shows. loadInbox runs here against a pretend Gmail.
// Dictate (Chris, Dec 4, 2026): dictated words go in at the cursor and never replace what he typed; dictation never submits,
// writes, saves or sends. The browser run is python3 source/practice/rehearse_dictate.py (iPhone-sized, pretend microphone).
{
  const ins0 = new Function(grab('dictateInsert') + '; return dictateInsert;')(), ins = (...a) => { const o = ins0(...a); return { text: o.text, caret: o.caret }; };
  const DH = new Function(grab('dictateHeard') + grab('dictateMode') + '; return { dictateHeard, dictateMode };')();
  check('dictate: the inserted piece is exactly what was added', (o => [o.at, o.piece, 'Hi Pat. Talk soon'.slice(0, o.at) + o.piece + 'Hi Pat. Talk soon'.slice(o.at) === o.text])(ins0('Hi Pat. Talk soon', 7, 7, 'the appraisal is Monday.')), [7, ' The appraisal is Monday.', true]);
  check('dictate: capital after a full stop or in an empty field', [ins('Done.', 5, 5, 'next week').text, ins('', 0, 0, 'hello').text, ins('Hi Pat,', 7, 7, 'thanks').text, ins('Really?', 7, 7, 'yes').text], ['Done. Next week', 'Hello', 'Hi Pat, thanks', 'Really? Yes']);
  { const run = batches => { let st = null; const out = []; batches.forEach(l => { const h = DH.dictateHeard(st, l); st = h.st; out.push(...h.add); }); return { out, st }; };
    const F = t => ({ t, final: true }), I = t => ({ t, final: false });
    check('dictate results: a repeated event for the same final index goes in once', run([[F('hello there')], [F('hello there')]]).out, ['hello there']);
    check('dictate results: earlier finals re-sent with each batch are not added again', run([[F('hello')], [F('hello'), F('world')]]).out, ['hello', 'world']);
    check('dictate results: "do not send" then "do not send until Friday" at separate indexes: both kept', run([[F('do not send')], [F('do not send'), F('do not send until Friday')]]).out, ['do not send', 'do not send until Friday']);
    check('dictate results: two identical finals at separate indexes: both kept', run([[F('yes')], [F('yes'), F('yes')]]).out, ['yes', 'yes']);
    check('dictate results: an interim after a final: only the final goes in', [run([[F('call the lender'), I('tomor')]]).out, DH.dictateHeard(null, [F('call the lender'), I('tomor')]).interim], [['call the lender'], 'tomor']);
    check('dictate results: words only in progress never go in', run([[I('call the lender')]]).out, []);
    check('dictate results: a shrinking list (trailing words in progress dropped) never re-adds a final', run([[F('send Friday'), I('not')], [F('send Friday')]]).out, ['send Friday']);
    check('dictate results: a new recognizer (no state) starts fresh', [run([[F('send Friday')]]).out, DH.dictateHeard(null, [F('send Friday')]).add], [['send Friday'], ['send Friday']]);
  }
  { const M = o => DH.dictateMode(Object.assign({ here: true, off: false, api: true, hasAvailable: true, hasLocal: true, status: 'available', remoteAllowed: false }, o));
    check('dictate privacy: button only when on-device speech is available', [M({}), M({ status: 'downloadable' }), M({ status: 'downloading' }), M({ status: 'unavailable' }), M({ status: 'none' }), M({ hasAvailable: false, status: '' }), M({ hasLocal: false })], ['button', 'tip', 'tip', 'tip', 'tip', 'tip', 'tip']);
    check('dictate privacy: iPhone Safari today (recognizer, no on-device API) gets the tip', M({ hasAvailable: false, hasLocal: false, status: 'none' }), 'tip');
    check('dictate privacy: no recognizer, the claude.ai copy, or a refused mic: the tip', [M({ api: false }), M({ here: false }), M({ off: true })], ['tip', 'tip', 'tip']);
    check('dictate privacy: the remote-speech switch exists, is off, and only it would allow remote', [M({ status: 'unavailable', remoteAllowed: true }), /const DICT_REMOTE_SPEECH_ALLOWED = false;/.test(html), (html.match(/DICT_REMOTE_SPEECH_ALLOWED/g) || []).length], ['button', true, 3]);
  }
  check('dictate: empty field', ins('', 0, 0, 'hello there'), { text: 'Hello there', caret: 11 });
  check('dictate: at the end, adds a space', ins('First weekend went well', 23, 23, 'three showings'), { text: 'First weekend went well three showings', caret: 38 });
  check('dictate: no cursor known goes at the end', ins('Hi Pat,', null, null, 'thanks'), { text: 'Hi Pat, thanks', caret: 14 });
  check('dictate: in the middle keeps both sides', ins('Hi Pat. Talk soon', 7, 7, 'the appraisal is Monday.'), { text: 'Hi Pat. The appraisal is Monday. Talk soon', caret: 32 });
  check('dictate: before punctuation, no extra space', ins('Thanks for coming', 17, 17, 'by'), { text: 'Thanks for coming by', caret: 20 });
  check('dictate: a selection is kept, words go after it', ins('keep this', 0, 4, 'and'), { text: 'keep and this', caret: 8 });
  check('dictate: after a space or newline, no doubled space', ins('Line one\n', 9, 9, 'line two'), { text: 'Line one\nline two', caret: 17 });
  check('dictate: nothing heard changes nothing', ins('typed words', 5, 5, '   '), { text: 'typed words', caret: 5 });
  check('dictate: out-of-range cursor is clamped', ins('abc', 99, -4, 'd'), { text: 'abc d', caret: 5 });
  check('dictate: never loses a typed character', ['abc def', 'x', ''].every(v => [0, 1, v.length].every(c => { const o = ins(v, c, c, 'word').text; return o.replace(/ ?word ?/i, '') === v || o.replace(/word/i, '').replace(/\s+/g, ' ').trim() === v.replace(/\s+/g, ' ').trim(); })), true);
  const at = html.indexOf('/* ---------- Dictate'), code = html.slice(at, html.indexOf("if (typeof document !== 'undefined' && typeof MutationObserver", at));
  check('dictate: helper is in the Office', at > 0 && code.length > 500, true);
  check('dictate: never submits, clicks or presses keys', /submit|\.click\(|KeyboardEvent|keydown|engine\(|tool\(|mail\(|store\(/.test(code.replace(/never submits a form[^\n]*/g, '').replace(/nothing is submitted, written, saved or sent/g, '')), false);
  check('dictate: its button is type=button', /<button type="button" class="dict-b"/.test(code), true);
  check('dictate: tells the page the text changed (input event), nothing more', (code.match(/dispatchEvent\(/g) || []).length === 1 && /dispatchEvent\(new Event\('input', \{ bubbles: true \}\)\)/.test(code) && /execCommand\('insertText'/.test(code), true);
  check('dictate privacy: every recognizer asks for on-device speech, never downloads a model', /r\.processLocally = DICT\.avail === 'available'/.test(code) && /processLocally: true/.test(code) && !/\.install\(/.test(code) && !/device's own|no new service/.test(html), true);
  check('dictate: a field switch rechecks the field and the page before it starts', /if \(!f\.isConnected \|\| !w\.isConnected \|\| f\.readOnly \|\| f\.disabled \|\| document\.visibilityState !== 'visible'\) return;/.test(code) && /DICT\.next !== want/.test(code), true);
  check('dictate: phones listen one phrase per tap (no Android repeats)', /r\.continuous = !DICT_TOUCH/.test(code) && /Android/.test(code), true);
  check('dictate: the live region never carries the words in progress', /class="dict-s" role="status" aria-live="polite"><\/span><span class="dict-i" aria-hidden="true">/.test(code) && !/aria-pressed/.test(code), true);
  check('dictate: words that could not go in are shown, not dropped', /Not added: /.test(code), true);
  check('dictate: dictateEnd builds no HTML', /innerHTML/.test(grab('dictateEnd')), false);
  check('dictate: only the web Office listens; claude.ai gets the keyboard tip', /const DICT_HERE = \(\) => !!S\.officeMode;/.test(html), true);
  check('dictate: Write with me, reply and TC drafts have it', ['<input id="wrn" name="note" data-dictate', '<textarea id="wrb" class="cgin" data-dictate', '<textarea id="rb" name="body" data-dictate', 'textarea name="body" data-dictate rows="16"', 'textarea name="body" data-dictate rows="10"'].map(x => html.includes(x)), [true, true, true, true, true]);
}

const inboxTests = (async () => {
  const me = 'chris@practice.invalid', ME = { test: a => String(a || '').toLowerCase().indexOf(me) >= 0 };
  const mk = (id, from, at, n) => ({ id, messageCount: n, viewUrl: '', messages: [{ id: id + '-m' + n, sender: from, subject: 'Subject ' + id, snippet: 'hi', date: new Date(Date.UTC(2026, 11, 4, 12) - at * 36e5).toISOString() }] });
  const run = async (gm) => {
    const S = { busy: {}, err: {}, inbox: null };
    const tool = async (srv, name, a) => { if (name === 'search_threads') { const k = /in:sent/.test(a.query) ? 'sent' : /DEAL|offer/.test(a.query) ? 'deal' : 'inbox'; if (gm.fail && gm.fail[k]) throw new Error('down'); return { threads: gm[k] || [] }; }
      if (name === 'get_thread') { if (gm.readFail && gm.readFail[a.threadId]) throw new Error('down'); return gm.threads[a.threadId] || { messages: [] }; } };
    const src = [grab('homeOf'), grab('plainSort'), grab('sortInbox'), grab('lastWord'), 'async ' + grab('loadInbox')].join('\n');
    const f = new Function('S', 'tool', 'ME', 'listings', 'render', 'store', 'DEAL_WORDS', 'INBOX_AUTO', 'let INBOX_LOAD = 0;\n' + src + '; return loadInbox;')(
      S, tool, ME, () => [], () => {}, () => {}, html.match(/const DEAL_WORDS = ('[^\n]*');/)[1].slice(1, -1), /no-?reply|do-?not-?reply|mailer-daemon|notifications?@|postmaster|bounce/i);
    await f(); return S;
  };
  const sent = id => ({ id, messageCount: 2, messages: [{ id: id + '-s', sender: 'Chris <' + me + '>', date: '2026-12-04T13:00:00Z' }] });
  // 16 threads Chris wrote in after the newest message (sent search): over the 15 cap, one isn't read
  const many = Array.from({ length: 16 }, (_, i) => mk('t' + i, 'Pat <pat@example.invalid>', 1 + i * 0.01, 2));
  const thr = {}; many.forEach(t => { thr[t.id] = { messages: [{ id: t.id + '-a', sender: 'Pat <pat@example.invalid>', date: '2026-12-04T10:00:00Z' }, { id: t.id + '-b', sender: 'Chris <' + me + '>', date: '2026-12-04T13:00:00Z' }] }; });
  let S1 = await run({ inbox: many, deal: [], sent: many.map(t => sent(t.id)), threads: thr });
  check('inbox: a thread over the read cap is never marked replied from the sent search', S1.inbox.filter(t => t.replied).length, 15);
  check('inbox: …it stays open, saying it couldn’t be checked', S1.inbox.filter(t => !t.replied).map(t => !!t.unsure), [true]);
  // a read that fails, and a read that only finds automated messages
  S1 = await run({ inbox: [mk('ta', 'Pat <pat@example.invalid>', 1, 2), mk('tb', 'Lou <lou@example.invalid>', 1, 2)], deal: [], sent: [sent('ta'), sent('tb')], readFail: { ta: 1 }, threads: { tb: { messages: [{ id: 'x', sender: 'noreply@esign.invalid' }] } } });
  check('inbox: a failed read or a thread with only notices is not "replied"', S1.inbox.map(t => [t.id, !!t.replied, !!t.unsure]).sort(), [['ta', false, true], ['tb', false, true]]);
  // the newest message is a notice after a person: the row and the reply point at the person's message
  S1 = await run({ inbox: [mk('tn', 'eSign <notifications@esign.invalid>', 0.5, 3)], deal: [], sent: [], threads: { tn: { messages: [{ id: 'p1', sender: 'Chris <' + me + '>' }, { id: 'p2', sender: 'Pat <pat@example.invalid>', snippet: 'Can you confirm?' }, { id: 'p3', sender: 'eSign <notifications@esign.invalid>' }] } } });
  check('inbox: after a notice, the row shows the person and the reply targets their message', [S1.inbox[0].from, S1.inbox[0].msgId, !!S1.inbox[0].target], ['Pat <pat@example.invalid>', 'p2', true]);
  // a newer question after his reply (dated, listed out of order) stays open and the reply targets it (Dec 6, 2026)
  S1 = await run({ inbox: [mk('tr', 'Pat <pat@example.invalid>', 1, 3)], deal: [], sent: [sent('tr')], threads: { tr: { messages: [{ id: 'q2', sender: 'Pat <pat@example.invalid>', snippet: 'One more question', date: '2026-12-04T14:00:00Z' }, { id: 'q1', sender: 'Pat <pat@example.invalid>', date: '2026-12-04T10:00:00Z' }, { id: 'r1', sender: 'Chris <' + me + '>', date: '2026-12-04T13:00:00Z' }] } } });
  check('inbox: a question newer than his reply stays open, the reply aimed at it', [!!S1.inbox[0].replied, S1.inbox[0].msgId, S1.inbox[0].urgency !== 'fyi'], [false, 'q2', true]);
  // the summary pass (Codex @ 8cdcafc): every summary message counts by date, and his last word is folded only once the whole thread confirms it
  { const P = 'Pat <pat@example.invalid>', C = 'Chris <' + me + '>', msg = (id, sender, h) => ({ id, sender, subject: 'Subject', snippet: 'hi', date: '2026-12-04T' + String(h).padStart(2, '0') + ':00:00Z' });
    const sum = (id, n, ms) => ({ id, messageCount: n, viewUrl: '', messages: ms }), shown = t => !t.replied && t.urgency !== 'fyi';
    S1 = await run({ inbox: [sum('rv', 2, [msg('rv1', P, 14), msg('rv2', C, 13)])], deal: [], sent: [], threads: {} });
    check('inbox: a reversed-order summary (his reply older than the question) is not "replied"', [!!S1.inbox[0].replied, shown(S1.inbox[0])], [false, true]);
    check('inbox: reversed summary, no sent match: the row and reply target are the newest incoming message', [S1.inbox[0].msgId, S1.inbox[0].from, S1.inbox[0].date], ['rv1', P, '2026-12-04T14:00:00Z']);
    S1 = await run({ inbox: [sum('fr', 3, [msg('fr1', P, 14), msg('fr2', C, 13)])], deal: [], sent: [{ id: 'fr', messageCount: 3, messages: [msg('fr2', C, 13)] }], readFail: { fr: 1 }, threads: {} });
    check('inbox: reversed summary, failed read: still the newest incoming message, open and flagged', [S1.inbox[0].msgId, S1.inbox[0].from, !!S1.inbox[0].replied, shown(S1.inbox[0])], ['fr1', P, false, true]);
    S1 = await run({ inbox: [sum('ic', 3, [msg('ic1', P, 10), msg('ic2', C, 13)])], deal: [], sent: [], threads: { ic: { messages: [msg('ic1', P, 10), msg('ic2', C, 13), msg('ic3', P, 14)] } } });
    check('inbox: an incomplete summary ending with his reply is read; a newer question in the thread stays open, reply aimed at it', [!!S1.inbox[0].replied, S1.inbox[0].msgId, shown(S1.inbox[0])], [false, 'ic3', true]);
    S1 = await run({ inbox: [sum('ok', 3, [msg('ok1', P, 10), msg('ok2', C, 13)])], deal: [], sent: [], threads: { ok: { messages: [msg('ok0', P, 9), msg('ok1', P, 10), msg('ok2', C, 13)] } } });
    check('inbox: his last word, confirmed by the whole thread, is folded as replied', !!S1.inbox[0].replied, true);
    S1 = await run({ inbox: [sum('rf', 3, [msg('rf1', P, 10), msg('rf2', C, 13)])], deal: [], sent: [], readFail: { rf: 1 }, threads: {} });
    check('inbox: his last word in the summary with a failed read stays open, flagged unsure', [!!S1.inbox[0].replied, !!S1.inbox[0].unsure, shown(S1.inbox[0])], [false, true, true]);
    check('inbox: …and its reply target is the person\u2019s message, never his own', [S1.inbox[0].msgId, S1.inbox[0].from], ['rf1', P]);
    const cap = Array.from({ length: 16 }, (_, i) => sum('cp' + i, 2, [msg('cp' + i + 'a', P, 10), msg('cp' + i + 'b', C, 13)]));
    S1 = await run({ inbox: cap, deal: [], sent: [], threads: {} });
    check('inbox: over the read cap, his summary last word stays open, flagged unsure', [S1.inbox.filter(t => t.replied).length, S1.inbox.filter(t => shown(t) && t.unsure).length], [0, 16]);
    S1 = await run({ inbox: [sum('one', 1, [msg('one1', C, 13)])], deal: [], sent: [], threads: {} });
    check('inbox: a one-message thread from him is the whole thread: replied without a read', !!S1.inbox[0].replied, true);
  }
  // one search down: what loaded shows, and it says part didn't load
  S1 = await run({ inbox: [mk('tq', 'Pat <pat@example.invalid>', 1, 1)], deal: [], sent: [], fail: { deal: 1, sent: 1 }, threads: {} });
  check('inbox: a failed deal or sent search is reported', [S1.partial, S1.noSent], [['the deal search'], true]);
  S1 = await run({ inbox: [], deal: [], sent: [], fail: { deal: 1 }, threads: {} });
  check('inbox: empty results with a failed search never say "caught up" alone', [S1.inbox.length, S1.partial.length > 0], [0, true]);
  S1 = await run({ inbox: [], deal: [], sent: [], fail: { deal: 1, inbox: 1 }, threads: {} });
  check('inbox: both inbox searches down is an error, not an empty inbox', [S1.inbox, !!S1.err.inbox], [null, true]);
  check('inbox: a fresh open still loads the inbox when nothing is cached', /\} else loadInbox\(\);/.test(html), true);
  check('inbox: a partial load is never cached', /if \(!\(S\.partial \|\| \[\]\)\.length && !S\.noSent\) store\('inbox'/.test(grab('loadInbox')), true);
  S1 = await run({ inbox: [mk('tz', 'Bank <notifications@bank.invalid>', 1, 3)], deal: [], sent: [], readFail: { tz: 1 }, threads: {} });
  check('inbox: a notice whose read failed isn’t flagged as maybe-unanswered', !!S1.inbox[0].unsure, false);
  check('inbox: the error shows even over an older list', /const warn = S\.err\.inbox \?/.test(grab('inboxHtml')), true);
  // the reply composer, driven for real against a pretend Gmail (Codex P1s @ 0b86616 and 4e7b537): it only saves drafts; sending is in Gmail
  {
    const RS = new Function('sheet', '$', 'tool', 'mail', 'markDone', 'render', 'close', 'toast', 'esc', 'INBOX_AUTO', 'ME', grab('lastWord') + grab('replySheet') + '; return replySheet;');
    const open = (m, gm) => {
      const log = { drafts: [], tools: [], toasts: [], sheets: [] }, save = { disabled: false, textContent: '' }, ta = { value: 'Thanks, Pat. Tuesday works.', defaultValue: '' }, el = { '#rfrom': { textContent: '' } };
      const form = { body: ta, querySelector: () => save }; el['#replyf'] = form;
      const tool = async (srv, name, a) => { log.tools.push(name); if (name === 'get_thread') return { messages: gm.thread.slice() }; };
      const mail = async (how, x) => { log.drafts.push([how, x.replyToMessageId]); return { id: 'd' + log.drafts.length }; };
      RS(h => log.sheets.push(h), q => el[q], tool, mail, () => { }, () => { }, () => { }, t => log.toasts.push(t), x => String(x), /noreply|notifications@/i, /chris@example\.invalid/i)(m);
      return { log, el, save: () => form.onsubmit({ preventDefault() { } }), tick: () => new Promise(r => setTimeout(r, 0)) };
    };
    const A = { id: 'a1', sender: 'Pat <pat@example.invalid>' }, B = { id: 'b1', sender: 'Lou <lou@example.invalid>' };
    let g = { thread: [A] }, m = { id: 't1', subject: 'Re: 9 Oak', msgId: 'a1', from: A.sender }, c = open(m, g);
    check('reply: the composer has no Send button, only Save to drafts', [/id="rsend"/.test(c.log.sheets[0]), /Save to drafts/.test(c.log.sheets[0]), /You send it from Gmail/.test(c.log.sheets[0])], [false, true, true]);
    // opened showing Pat; the background read then moves the row to Lou
    Object.assign(m, { msgId: 'b1', from: B.sender, target: 1 }); g.thread.push(B);
    await c.save(); await c.tick();
    check('reply: a recipient change after opening blocks Save to drafts', [c.log.drafts, /Lou/.test(c.log.toasts.pop()), c.el['#rfrom'].textContent], [[], true, B.sender]);
    await c.save(); await c.tick();
    check('reply: after he sees the new person, Save drafts to that message', c.log.drafts, [['draft', 'b1']]);
    check('reply: it ends in Gmail to send, naming who it answers', /Send it from Gmail[\s\S]*Your reply to Lou[\s\S]*Open in Gmail/.test(c.log.sheets.pop()), true);
    check('reply: nothing is ever sent from the Office', c.log.tools.concat(c.log.drafts.map(d => d[0])).some(x => /send/.test(x)), false);
    g = { thread: [A] }; m = { id: 't1', subject: 'Re: 9 Oak', msgId: 'a1', from: A.sender, target: 1 }; c = open(m, g); g.thread.push({ id: 'a2', sender: A.sender });
    await c.save(); await c.tick();
    check('reply: a newer message, even from the same person, is read before drafting', [c.log.drafts, /newer message/.test(c.log.toasts.pop())], [[], true]);
    g = { thread: [{ sender: A.sender }] }; c = open({ id: 't1', subject: 'Re', msgId: 'a1', from: A.sender, target: 1 }, g);
    await c.save(); await c.tick();
    check('reply: a message with no id is never treated as confirmed', c.log.drafts, []);
    // a fresh read every time, by date (Codex @ 28787e0): a newer message listed earlier still wins; a failed read drafts nothing
    g = { thread: [{ id: 'n2', sender: B.sender, date: '2026-12-04T14:00:00Z' }, { id: 'n1', sender: A.sender, date: '2026-12-04T10:00:00Z' }] }; c = open({ id: 't1', subject: 'Re', msgId: 'n1', from: A.sender }, g);
    await c.save(); await c.tick();
    check('reply: the newest message by date is the target, not the last one listed', [c.log.drafts, /Lou/.test(c.log.toasts.pop()), c.el['#rfrom'].textContent], [[], true, B.sender]);
    g = { get thread() { throw new Error('down'); } }; c = open({ id: 't1', subject: 'Re', msgId: 'a1', from: A.sender }, g);
    await c.save(); await c.tick();
    check('reply: a failed read says it can\u2019t find the latest message and drafts nothing', [c.log.drafts, /couldn.t find the latest message/.test(c.log.toasts.pop() || '')], [[], true]);
    check('reply: the source has no send call left', /send_message|how === 'send'/.test(grab('replySheet')), false);
  }

})();

// Office clears that fail to reach the Sheet wait in a pending list on the device and go up later (save inventory R2, homes PR 24; Codex review of
// homes PR 26): written to the list before sending, removed only when a read of the Sheet shows the operation id, never evicted.
const clearTests = (async () => {
  const tick = () => new Promise(r => setTimeout(r, 0)), ticks = async (n = 6) => { for (let i = 0; i < n; i++) await tick(); };
  // one "device": its localStorage (st) and the shared Sheet can be handed to a second page load or a second tab of the same device.
  // The mock Sheet is 'Hub done' as it is live: exactly four columns. Any read or write past D fails as Sheets does.
  const COLS = 4, opOf = r => (/op:([a-z0-9]+)$/.exec(r[2] || '') || [])[1];
  const mk = (o = {}) => { const st = o.st || {}, sheet = o.sheet || [], toasts = [], timers = [], calls = [], unlocks = [];
    const net = o.net || { up: true, lose: false, quota: false, hold: null, junk: null };
    const store = (k, v) => { if (v === undefined) return st[k] === undefined ? null : st[k]; if (net.quota) return; st[k] = String(v); };
    const colN = s => s.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
    const append = (tab, rs) => { calls.push(['append', tab, rs.map(r => r.length)]); if (!net.up) return Promise.reject(new Error('offline'));
      if (rs.some(r => r.length > COLS)) return Promise.reject(new Error("Range ('Hub done') exceeds grid limits. Max columns: 4"));
      const go = () => { if (!net.lose) sheet.push(...rs); };
      if (net.hold) return new Promise(res => net.hold.push(() => { go(); res(); }));
      go(); return Promise.resolve(); };
    const tool = async (srv, name, a) => { calls.push([name, a.range]); if (net.toolHold) await new Promise(r => net.toolHold.push(r)); if (!net.up) throw new Error('offline');
      const m = /^'Hub done'!([A-Z]+)\d*:([A-Z]+)$/.exec(a.range || ''); if (!m) throw new Error('unexpected range ' + a.range);
      if (colN(m[2]) > COLS) throw new Error('exceeds grid limits');
      if (net.junk !== null && net.junk !== undefined) return net.junk;   // what a connector hands back when it fails: not { values }
      return { values: [['When', 'Thread', 'How', 'Subject']].concat(sheet).map(r => r.slice(colN(m[1]) - 1, colN(m[2]))) }; };
    const caps = { mcp: o.mcp === null ? null : {} }, nav = { onLine: true }, S = { officeMode: o.artifact ? false : true, ready: o.ready !== false, office: o.me === null ? null : { me: o.me || 'agent@example.invalid' } };
    if (o.key !== undefined) st['ranch.officeKey'] = o.key; else if (st['ranch.officeKey'] === undefined && !o.artifact) st['ranch.officeKey'] = 'k1';
    if (S.office) S.officeKeyOk = o.keyOk !== undefined ? o.keyOk : st['ranch.officeKey'];   // signed in means the engine accepted the stored key
    const prefixed = (k, v) => store('ranch.' + k, v), del = k => { delete st['ranch.' + k]; }, keys = p => Object.keys(st).filter(k => k.indexOf('ranch.' + p) === 0).map(k => k.slice(6));
    const starts = [], signedIn = { n: 0 };
    const later = (fn, ms) => { timers.push(ms); if (!ms) setTimeout(fn, 0); return 0; };   // a follow-up run happens; a 60 s retry is only recorded
    const f = new Function('store', 'storeDel', 'storeKeys', 'append', 'tool', 'toast', 'nowStamp', 'caps', 'navigator', 'setTimeout', 'clearTimeout', 'S', 'SHEET', 'window', 'render', 'engine', 'officeAskSignIn', 'officeSignedIn', 'officeStart', 'unlockSheet',
      "const DONEQ_MAX = 500, doneMem = [], doneSubj = {}, DONE_TRIES = 2, DONEQ_P = 'doneq.op.'; let doneTick = 0; const doneSeen = [];\nconst esc = s => String(s == null ? '' : s).replace(/[&<>\"']/g, ch => '&#' + ch.charCodeAt(0) + ';');\n" + ['doneHash', 'doneBump', 'donePaused', 'doneWho', 'doneScope', 'doneUnbound', 'doneOwnSheet', 'doneAside', 'doneRead', 'doneMigrate', 'doneEdit', 'doneIds', 'doneQueue', 'doneSave', 'doneDrop', 'donePending', 'doneBlocked', 'markDone', 'markStarted', 'doneLocalList', 'doneLocal', 'doneWrite', 'doneWait', 'donePendingHtml', 'doneRemoveTap', 'doneArr', 'officeRePing'].map(grab).join('\n')
      + '\nasync ' + grab('doneOps') + '\nasync ' + grab('flushDone') + '; return { officeRePing, doneLocalList, doneRemoveTap, doneHash, markDone, markStarted, flushDone, doneBump, doneEdit, donePaused, doneQueue, donePending, donePendingHtml, doneSubj, doneIds, doneOps, doneScope, doneWho };')(
      prefixed, del, keys, append, tool, t => toasts.push(t), () => '2026-12-04 10:00', caps, nav, later, () => { }, S, o.sheetId || 'P', undefined, () => { }, b => (o.engine || (async () => { throw new Error('offline'); }))(b), m => unlocks.push(m), () => { signedIn.n++; }, (pp, kk) => { starts.push([pp, kk]); S.office = pp; S.officeKeyOk = kk; caps.mcp = {}; return true; }, o.unlockSheet);
    const q = () => Object.keys(st).filter(k => k.indexOf('ranch.doneq.op.') === 0).map(k => { try { return JSON.parse(st[k]); } catch (e) { return { bad: st[k] }; } }).sort((a, b) => (a.t || 0) - (b.t || 0) || (a.op < b.op ? -1 : 1));
    return Object.assign(f, { starts, signedIn, unlocks, st, sheet, net, toasts, timers, calls, caps, nav, S, q }); };
  const ids = sh => sh.map(r => r[1]), loc = c => JSON.parse(c.st['ranch.done.' + c.doneScope()] || '[]');
  if (!/DONEQ_MAX = 500, doneMem = \[\], doneSubj = \{\}/.test(html) || !/const DONE_TRIES = 2;/.test(html) || !/const DONEQ_P = 'doneq\.op\.';/.test(html) || !/let doneTick = 0;/.test(html) || !/const doneSeen = \[\];/.test(html)) fails.push('clears: the harness constants no longer match the Office');

  let c = mk();
  await c.markDone({ id: 'm1', subject: 'Hi there' }, 'cleared');
  check('clears: online clear writes one four-column row, its operation id in How, and leaves nothing pending', [ids(c.sheet), c.sheet[0].length, c.sheet[0][3], /^cleared · op:c[a-z0-9]+$/.test(c.sheet[0][2]), c.q().length, c.toasts.length], [['m1'], 4, 'Hi there', true, 0, 0]);

  c = mk(); c.net.up = false; c.nav.onLine = false;
  await c.markDone({ id: 'm1', subject: 'Private subject' }, 'cleared'); await c.markDone({ id: 'm2', subject: 'Yo' }, 'later');
  check('clears: offline clears still show cleared on this device (through their saved records), and nothing goes on the local list before the Sheet confirms', [c.doneIds().has('m1') && c.doneIds().has('m2'), loc(c)], [true, []]);
  check('clears: offline clears are on the pending list, in order, one key each', [c.q().map(r => [r.id, r.how]), Object.keys(c.st).filter(k => /^ranch\.doneq\.op\./.test(k)).length], [[['m1', 'cleared'], ['m2', 'later']], 2]);
  check('clears: the pending list keeps no email subject', JSON.stringify(c.q()).includes('Private subject'), false);
  check('clears: offline says plainly it has not synced', /back online/.test(c.toasts[0]) && !/synced to/.test(c.toasts[0]), true);
  check('clears: the inbox shows a lasting pending line with Try now', /2 clears are saved on this device[\s\S]*data-act="donesync"/.test(c.donePendingHtml()), true);
  c.net.up = true; c.nav.onLine = true; await c.flushDone();
  check('clears: back online, both reach the Sheet in order and the list empties', [ids(c.sheet), c.sheet.map(r => r[2].replace(/ · op:.*/, '')), c.q().length, c.donePendingHtml()], [['m1', 'm2'], ['cleared', 'later'], 0, '']);
  check('clears: only then does it say they synced', /2 clears from earlier are synced/.test(c.toasts.pop()), true);
  await c.flushDone(); check('clears: nothing pending, nothing written again', c.sheet.length, 2);

  { // two tabs on one device, both offline, clearing in turn: every clear survives (one key per record, no whole-list rewrite)
    const A = mk(), net = A.net; net.up = false; A.nav.onLine = false; const B = mk({ st: A.st, sheet: A.sheet, net }); B.nav.onLine = false;
    await A.markDone({ id: 'x1', subject: 'S' }, 'cleared'); await B.markDone({ id: 'x2', subject: 'S' }, 'cleared'); await A.markDone({ id: 'x3', subject: 'S' }, 'cleared');
    check('clears: two tabs clearing in turn while offline keep all three', A.q().map(r => r.id).sort(), ['x1', 'x2', 'x3']);
    net.up = true; const R = mk({ st: A.st, sheet: A.sheet }); await R.flushDone();
    check('clears: after a reload, all three from both tabs go up once', [ids(R.sheet).sort(), R.q().length], [['x1', 'x2', 'x3'], 0]); }

  // reload while a send is in flight: the second page load finds it on the list and sends it once
  c = mk(); c.net.hold = [];
  const inflight = c.markDone({ id: 'r1', subject: 'S' }, 'cleared'); await tick();
  check('clears: the record is on the list before the send finishes', c.q().map(r => r.id), ['r1']);
  const c2 = mk({ st: c.st, sheet: c.sheet }); await c2.flushDone();
  check('clears: after a reload mid-send, the new page sends it and the list empties', [ids(c.sheet), c2.q().length], [['r1'], 0]);
  c.net.hold.forEach(f => f()); await inflight;
  check('clears: a late answer from the old page leaves one clear (same operation id, at most a repeated row)', new Set(c.sheet.map(opOf)).size, 1);
  check('clears: a retry after reload sends no subject', c.sheet[0][3], '');

  { // a clear made while another send is running still gets its word once that run ends
    const b = mk(); b.net.hold = []; const first = b.markDone({ id: 'k1', subject: 'S' }, 'cleared'); await tick();
    const second = b.markDone({ id: 'k2', subject: 'S' }, 'cleared'); b.net.hold.forEach(f => f()); b.net.hold = null; b.net.lose = true; await first; await second; await ticks();
    check('clears: a clear made mid-send is still sent and still says it wasn’t confirmed', [ids(b.sheet), b.q().map(r => r.id), b.toasts.some(t => /Cleared on this device\. Your Sheet didn’t confirm it/.test(t))], [['k1'], ['k2'], true]); }

  // the Sheet said yes but the row isn't there: stays pending, no "synced"
  c = mk(); c.net.lose = true; await c.markDone({ id: 'l1', subject: 'S' }, 'cleared');
  check('clears: a send the Sheet does not show stays pending and says it was not confirmed', [c.q().length, /didn’t confirm/.test(c.toasts[0]), c.timers], [1, true, [60000]]);
  c.net.lose = false; await c.flushDone();
  check('clears: next try lands it once and only then says synced', [ids(c.sheet), c.q().length, /from earlier is synced/.test(c.toasts.pop())], [['l1'], 0, true]);

  // already in the Sheet (an earlier send landed but its answer was lost): not sent again
  c = mk(); await c.markDone({ id: 'a1', subject: 'S' }, 'cleared'); const rec = { op: opOf(c.sheet[0]), id: 'a1', how: 'cleared', at: 'x', t: 1, scope: c.doneScope() };
  c.net.up = false; await c.markDone({ id: 'a2', subject: 'S' }, 'cleared'); c.net.up = true;
  c.st['ranch.doneq.op.' + rec.op] = JSON.stringify(rec); await c.flushDone();
  check('clears: a pending clear already in the Sheet is not sent twice', ids(c.sheet), ['a1', 'a2']);

  // a failed read must never look like an empty column (that would send a second row)
  for (const [label, junk] of [['an error string', 'Error: Requested entity was not found.'], ['an empty answer', {}], ['values with no header', { values: [] }], ['a refusal object', { error: 'quota' }]]) {
    c = mk(); c.net.junk = junk; let threw = false; try { await c.doneOps(); } catch (e) { threw = true; }
    await c.markDone({ id: 'j1', subject: 'S' }, 'cleared');
    check('clears: a readback that returns ' + label + ' throws, appends nothing and keeps the clear pending', [threw, c.calls.filter(x => x[0] === 'append').length, c.q().length, /didn’t confirm/.test(c.toasts[0])], [true, 0, 1, true]);
  }
  c = mk(); await c.markDone({ id: 'h1', subject: 'S' }, 'cleared'); c.sheet.push(['x', 'h2', 'cleared · op:zzz', '']);
  check('clears: readback finds operation ids in How and nothing else', [...(await c.doneOps())].length, 2);

  // the grid: never a fifth column, read or written
  c = mk(); await c.markDone({ id: 'g1', subject: 'S' }, 'cleared'); c.net.up = false; await c.markDone({ id: 'g2', subject: 'S' }, 'cleared'); c.net.up = true; await c.flushDone();
  const reads = c.calls.filter(x => x[0] === 'get_values').map(x => x[1]), widths = c.calls.filter(x => x[0] === 'append').flatMap(x => x[2]);
  check('clears: every read stays inside A–D (How only) and every row written is four columns', [[...new Set(reads)], [...new Set(widths)], ids(c.sheet)], [["'Hub done'!C1:C"], [4], ['g1', 'g2']]);
  const hubRanges = (html.match(/'Hub done'!([A-Z]+)\d*(?::([A-Z]+)\d*)?/g) || []).map(s => s.replace(/'Hub done'!/, ''));
  check('clears: no Hub done range in the Office goes past column D', hubRanges.filter(r => /[E-Z]/.test(r.replace(/\d/g, ''))), []);
  check('clears: no Hub done write in the Office carries more than four values', (html.match(/append\('Hub done', [^\n]*/g) || []).filter(l => /, r\.op\]|op\]\]/.test(l)).length, 0);

  // the scope can change during a send (sign-out, a different sign-in): nothing is sent or dropped under the new one
  c = mk({ me: 'one@example.invalid' }); c.net.hold = []; const sw = c.markDone({ id: 'sw1', subject: 'S' }, 'cleared'); await tick();
  c.S.office = { me: 'two@example.invalid' }; c.net.hold.forEach(f => f()); c.net.hold = null; await sw;
  check('clears: a sign-in change mid-send stops the run: the record is not dropped and no retry is armed for the new sign-in', [c.q().map(r => r.id), c.timers.includes(60000)], [['sw1'], false]);
  c.S.office = { me: 'one@example.invalid' }; await c.flushDone();
  check('clears: back as the first sign-in, the readback finds it and nothing is sent twice', [ids(c.sheet), c.q().length], [['sw1'], 0]);
  check('clears: the sign-in is checked again after every wait in a send', (grab('flushDone').match(/if \(!same\(\)\) throw 0/g) || []).length, 3);

  // storage full: nothing pretends, and the clear still tries now
  c = mk(); c.net.quota = true; c.net.up = false;
  await c.markDone({ id: 'q1', subject: 'S' }, 'cleared');
  check('clears: storage full and offline: says this device could not keep it', /couldn’t keep it/.test(c.toasts[0]), true);
  check('clears: a clear held only for this visit is not called saved on this device', [/saved on this device/.test(c.donePendingHtml()), /isn’t kept on this device[\s\S]*clear it again later[\s\S]*donesync/.test(c.donePendingHtml())], [false, true]);
  c = mk(); c.net.quota = true; await c.markDone({ id: 'q2', subject: 'S' }, 'cleared');
  check('clears: storage full but online: it still goes up and nothing is claimed', [ids(c.sheet), c.toasts.length], [['q2'], 0]);

  // damaged data: set aside and said, never silently emptied; the old single-list format moves over once
  c = mk(); c.st['ranch.doneq'] = '{not json'; c.net.up = false; await c.markDone({ id: 'b1', subject: 'S' }, 'cleared');
  check('clears: an unreadable old list is set aside, not thrown away', [c.st['ranch.doneq.bad'], c.st['ranch.doneq']], ['{not json', undefined]);
  check('clears: new clears still queue after that, and the inbox says some could not be read', [c.q().map(r => r.id), /couldn’t be read/.test(c.donePendingHtml())], [['b1'], true]);
  c.st['ranch.doneq.op.zz'] = '[1,2'; await c.flushDone();
  check('clears: an unreadable record is added to what was set aside, never written over, and not sent', [c.st['ranch.doneq.bad'], c.st['ranch.doneq.op.zz'], c.calls.filter(x => x[0] === 'append').length], ['{not json\n[1,2', undefined, 0]);
  c = mk(); c.st['ranch.doneq.op.yy'] = '{bad'; c.net.quota = true; c.net.up = false; await c.markDone({ id: 'b3', subject: 'S' }, 'cleared');
  check('clears: unreadable and storage full: the record is left as it was and the inbox says so', [c.st['ranch.doneq.op.yy'], /couldn’t be read or set aside/.test(c.donePendingHtml())], ['{bad', true]);
  c = mk(); c.net.up = false; await c.markDone({ id: 'v0', subject: 'S' }, 'cleared'); const vs = c.q()[0].scope; c.net.up = true;
  c.st['ranch.doneq'] = JSON.stringify([{ op: 'o1', id: 'v1', how: 'cleared', at: 'x', scope: vs }, { op: 'o2', id: 'v2', how: 'later', at: 'x', scope: vs }]); await c.flushDone();
  check('clears: the older single-list format moves to one key per record, then goes up', [ids(c.sheet).sort(), c.st['ranch.doneq'], c.q().length], [['v0', 'v1', 'v2'], undefined, 0]);

  // full list: never evicts; new clears are refused from the list, out loud
  c = mk(); c.net.up = false; await c.markDone({ id: 'f0', subject: 'S' }, 'cleared'); const sc = c.q()[0].scope; c.q().forEach(r => delete c.st['ranch.doneq.op.' + r.op]);
  for (let i = 0; i < 500; i++) c.st['ranch.doneq.op.o' + i] = JSON.stringify({ op: 'o' + i, id: 'f' + i, how: 'cleared', at: 'x', scope: sc, t: i });
  await c.markDone({ id: 'over', subject: 'S' }, 'cleared');
  check('clears: a full list (500) keeps every old record and does not add the new one', [c.q().length, c.q()[0].id, c.q().some(r => r.id === 'over')], [500, 'f0', false]);
  check('clears: and says this one could not be kept, and the inbox says the list is full', [/couldn’t keep it/.test(c.toasts.pop()), /the list is full/.test(c.donePendingHtml())], [true, true]);
  c.net.up = true; await c.flushDone(); check('clears: back online, all 500 plus the one held for this visit go up', [c.sheet.length, c.q().length], [501, 0]);

  // which office a clear belongs to: who the engine signs in as, never the password
  c = mk({ key: 'old-password' }); c.net.up = false; await c.markDone({ id: 'p1', subject: 'S' }, 'cleared');
  const savedRecs = JSON.stringify(c.q());
  const newPw = mk({ key: 'new-password', st: c.st, sheet: c.sheet }); await newPw.flushDone();
  check('clears: after a password change, clears saved earlier on this device still go up', [ids(c.sheet), newPw.q().length], [['p1'], 0]);
  check('clears: no password, old or new, and no hash of one is stored with a clear', [/old-password|new-password/.test(savedRecs), Object.keys(JSON.parse(savedRecs)[0]).sort()], [false, ['at', 'how', 'id', 'op', 'scope', 't', 'waited']]);
  check('clears: the scope tag reads no password value', /store\('officeKey'\)\)/.test(grab('doneScope') + grab('doneWho')) || /officeKey'\)\s*\+|\+\s*store\('officeKey/.test(grab('doneScope') + grab('doneWho')), false);

  c = mk({ me: 'one@example.invalid' }); c.net.up = false; await c.markDone({ id: 's1', subject: 'S' }, 'cleared');
  const other = mk({ me: 'two@example.invalid', st: c.st, sheet: c.sheet }); await other.flushDone();
  check('clears: clears saved under another office sign-in are not sent', [c.sheet.length, other.q().length], [0, 1]);
  check('clears: and the inbox says so with a way to remove them', /from a different sign-in stays on this device[\s\S]*donediscard/.test(other.donePendingHtml()), true);
  other.S.ready = false;
  check('clears: before start-up finishes, the "different sign-in" line stays hidden', /different sign-in/.test(other.donePendingHtml()), false);
  const back = mk({ me: 'one@example.invalid', st: c.st, sheet: c.sheet }); await back.flushDone(); check('clears: signed back in as before, they go up', ids(c.sheet), ['s1']);

  { // same Sheet, same device: A clears, the office locks, B signs in. Overlapping thread ids.
    const A = mk({ me: 'one@example.invalid' }); A.net.up = false; A.st['ranch.done'] = '["old1"]';
    check('clears: the list from before sign-ins were kept apart hides items only for the first sign-in on this build', A.doneIds().has('old1'), true);
    await A.markDone({ id: 't1', subject: 'S' }, 'cleared');
    check('clears: A sees its own clear hidden', A.doneIds().has('t1'), true);
    A.st['ranch.officeKey'] = '';   // the engine said locked
    check('clears: locked: nothing from this device hides anything, and a clear is refused, out loud', [A.doneIds().has('t1'), A.markDone({ id: 't2', subject: 'S' }, 'cleared'), /Sign in to your office first\. Nothing was cleared\./.test(A.toasts.pop()), A.q().length], [false, false, true, 1]);
    const B = mk({ me: 'two@example.invalid', st: A.st, sheet: A.sheet, key: 'k2', net: A.net });
    check('clears: B does not see A’s clears hidden (queued, this device, or the old list)', [B.doneIds().has('t1'), B.doneIds().has('old1')], [false, false]);
    await B.markDone({ id: 't1', subject: 'S' }, 'cleared'); A.net.up = true; await B.flushDone();
    check('clears: B clearing the same thread id sends only B’s own clear; A’s stays on the device', [B.sheet.length, B.donePending().other.map(r => r.id)], [1, ['t1']]);
    check('clears: A’s and B’s clears are separate records with different scopes', new Set(B.q().concat([{ scope: B.doneScope() }]).map(r => r.scope)).size, 2); }

  // not signed in: nothing is cleared under a guess
  c = mk({ me: null, mcp: null, key: '' }); const r0 = c.markDone({ id: 'u1', subject: 'S' }, 'cleared');
  check('clears: not signed in: refused, nothing queued, nothing kept as cleared, and it says so', [r0, c.q().length, Object.keys(c.st).some(k => /^ranch\.done/.test(k)), /Sign in to your office first/.test(c.toasts[0])], [false, 0, false, true]);
  check('clears: the inbox, Up next and photo-preview clear buttons stop when a clear is refused', [/markDone\(m, 'cleared'\) !== false/.test(html), /'later'\) !== false/.test(html), /a === 'nclear'\) \{ if \(markDone\([^\n]*\) !== false\)/.test(html), /a === 'pvsent'\) \{ if \(markDone\([^\n]*\) === false\) return;/.test(html)], [true, true, true, true]);
  c = mk({ artifact: true, mcp: null }); const r1 = c.markDone({ id: 'ar1', subject: 'S' }, 'cleared');
  check('clears: in Claude with no connected accounts: refused, says to reconnect, never "sign in to your office"', [r1, /Reconnect your accounts in Claude/.test(c.toasts[0]), /office/.test(c.toasts[0])], [false, true, false]);

  { // a genuinely unbound clear (saved by an older build with no office on it): never sent on its own; Send as or Remove, by tap
    const u = mk(); const mine = 'unknown:' + u.doneHash('P');
    u.st['ranch.doneq.op.uu1'] = JSON.stringify({ op: 'uu1', id: 'ub1', how: 'cleared', at: 'x', scope: mine });
    await u.flushDone();
    check('clears: an unbound clear is not sent, and not hidden for whoever is signed in', [u.sheet.length, u.doneIds().has('ub1')], [0, false]);
    check('clears: the inbox offers Send as <who> and Remove for it', /isn’t tied to any sign-in[\s\S]*data-act="donebind">Send it as agent@example\.invalid[\s\S]*data-act="doneunbound"/.test(u.donePendingHtml()), true);
    u.st['ranch.officeKey'] = ''; check('clears: with nobody signed in, Send as is not offered', /donebind/.test(u.donePendingHtml()), false); u.st['ranch.officeKey'] = 'k1';
    u.st['ranch.doneq.op.uu2'] = JSON.stringify({ op: 'uu2', id: 'ub2', how: 'cleared', at: 'x', scope: 'unknown:' + u.doneHash('Q') });
    check('clears: an unbound clear from another Sheet is never offered for Send as here, only Remove', /2 clears on this device[\s\S]*1 of them can’t be matched to this Sheet[\s\S]*Send it as[\s\S]*Remove them/.test(u.donePendingHtml()), true);
    check('clears: Send as binds only this Sheet’s clears, and the second tap acts on exactly what the first tap named', [/a === 'donebind'\) \{ const scope = doneScope\(\), who = doneWho\(\), mine = donePending\(\)\.unbound\.filter\(doneOwnSheet\)/.test(html), /b\.dataset\.who !== who \|\| b\.dataset\.scope !== scope \|\| ops\.some\(o => !mine\.includes\(o\)\)/.test(html), /a === 'doneunbound' \|\| a === 'donediscard'\) doneRemoveTap\(b, /.test(html), /function doneRemoveTap[^\n]*\n[^\n]*\n[^\n]*JSON\.parse\(b\.dataset\.ops/.test(html)], [true, true, true, true]);
    u.doneEdit('uu1', r => { r.scope = u.doneScope(); }); await u.flushDone();   // what the second tap of Send as does
    check('clears: after Send as, it goes up under the signed-in office; the other Sheet’s clear stays', [ids(u.sheet), u.q().map(r => r.op)], [['ub1'], ['uu2']]); }

  { // every clear goes through markDone, so a signed-out Office can never clear from cached data
    const calls = (html.match(/doneWrite\(/g) || []).length;
    check('clears: doneWrite is called only from markDone', [calls, /function markDone[^\n]*return doneWrite\(/.test(html)], [2, true]);
    check('clears: lead handled and feedback in go through markDone and stop on refusal', [/a === 'leaddone'\) \{ if \(markDone\([^\n]*\) === false\) return;/.test(html), /a === 'fbok'\) \{ if \(markDone\([^\n]*\) === false\) return;/.test(html)], [true, true]);
    check('clears: decline, bounce fix and follower notice stop before any change when signed out', [/\$\('#declf'\)\.onsubmit = async e => \{ e\.preventDefault\(\); const w = e\.target\.w\.value\.trim\(\), no = doneBlocked\(\); if \(no\) return toast\(no\);/.test(html), /a === 'bfix'\)[^\n]*if \(doneBlocked\(\)\) return toast\([^\n]*b\.disabled = true;/.test(html), /a === 'listgo'\)[^\n]*if \(doneBlocked\(\)\) return toast\([^\n]*b\.disabled = true;/.test(html)], [true, true, true]);
    check('clears: the photos-are-in job start waits for a sign-in (no repeat start on every screen while locked)', /if \(!ids\.has\('pvstart:' \+ k\) && !doneBlocked\(\)\) \{ markStarted\(/.test(html), true); }

  { // the office signs out while a clear is being sent: say so, and keep it
    const o = mk(); o.net.hold = []; const go = o.markDone({ id: 'so1', subject: 'S' }, 'cleared'); await tick();
    o.st['ranch.officeKey'] = ''; o.net.hold.forEach(f => f()); o.net.hold = null; await go;
    check('clears: signed out mid-send: says it is kept and syncs after signing in again, and keeps it', [o.toasts.some(t => /signed out before this clear synced\. It’s kept on this device and syncs after you sign in again/.test(t)), o.q().map(r => r.id)], [true, ['so1']]);
    o.st['ranch.officeKey'] = 'k1'; await o.flushDone(); check('clears: signed in again, the readback finds it, no second row', [ids(o.sheet), o.q().length], [['so1'], 0]); }

  { // Remove (other sign-in / no sign-in): never while signed out, and the second tap only under the sign-in of the first
    const btn = () => { const d = {}; return { dataset: d, textContent: '', removeAttribute: k => { delete d[k.replace(/^data-/, '')]; } }; };
    const r = mk({ me: 'one@example.invalid' }); r.net.up = false; await r.markDone({ id: 'own1', subject: 'S' }, 'cleared');
    r.st['ranch.doneq.op.oth1'] = JSON.stringify({ op: 'oth1', id: 'x', how: 'cleared', at: 'x', scope: 'someoneelse', t: 1 });
    r.st['ranch.officeKey'] = '';   // a background call came back "locked"; the stale Remove line is still on screen
    const b1 = btn(); r.doneRemoveTap(b1, 'other'); r.doneRemoveTap(b1, 'other');
    check('clears: signed out, Remove (different sign-in) removes nothing, says to sign in, and is not armed', [r.q().map(x => x.id).sort(), /Sign in to your office first\. Nothing was removed\./.test(r.toasts.pop()), b1.dataset.sure], [['own1', 'x'], true, undefined]);
    r.st['ranch.officeKey'] = 'k1'; const b2 = btn(); r.doneRemoveTap(b2, 'other'); r.S.office = { me: 'two@example.invalid' }; r.doneRemoveTap(b2, 'other');
    check('clears: a sign-in change between the two taps removes nothing', [r.q().length, /sign-in changed/.test(r.toasts.pop())], [2, true]);
    r.S.office = { me: 'one@example.invalid' }; const b3 = btn(); r.doneRemoveTap(b3, 'other'); r.doneRemoveTap(b3, 'other');
    check('clears: signed in, the second tap removes exactly the other sign-in’s clear and keeps this office’s own', r.q().map(x => x.id), ['own1']);
    const b4 = btn(); r.doneRemoveTap(b4, 'unbound');
    check('clears: with nothing to remove it says so and does not ask for a second tap', [/Nothing left to remove/.test(r.toasts.pop()), b4.dataset.sure, b4.textContent], [true, undefined, '']);
    check('clears: when the engine says locked, the screen redraws at once (stale lines and buttons go)', /if \(j\.reason === 'locked' && store\('officeKey'\) === key\) \{ store\('officeKey', ''\); if \(typeof render === 'function'\) setTimeout\(render, 0\); \}/.test(html), true);
    check('clears: Send as with nothing left says so', /else \{ render\(\); toast\('Nothing left to send\.'\); \} \}/.test(html), true); }

  { // the sign-in goes away while a send waits, and the failure is an ordinary error (a locked engine): still said
    const e1 = mk(); e1.net.toolHold = []; const go = e1.markDone({ id: 'lk1', subject: 'S' }, 'cleared'); await tick();
    e1.st['ranch.officeKey'] = ''; e1.net.up = false; e1.net.toolHold.forEach(f => f()); e1.net.toolHold = null; await go;
    check('clears: signed out with an error mid-send still says it is kept and syncs after sign-in', [e1.toasts.some(t => /signed out before this clear synced\. It’s kept on this device/.test(t)), e1.q().map(x => x.id)], [true, ['lk1']]);
    const e2 = mk(); e2.net.quota = true; e2.net.toolHold = []; const go2 = e2.markDone({ id: 'lk2', subject: 'S' }, 'cleared'); await tick();
    e2.st['ranch.officeKey'] = ''; e2.net.up = false; e2.net.toolHold.forEach(f => f()); e2.net.toolHold = null; await go2;
    check('clears: a clear held only for this visit says so, never "kept on this device"', [e2.toasts.some(t => /held for this visit only/.test(t)), e2.toasts.some(t => /kept on this device and sync/.test(t))], [true, false]);
    const e3 = mk(); e3.net.up = false; await e3.markDone({ id: 'mx1', subject: 'S' }, 'cleared'); e3.net.up = true; e3.net.quota = true; e3.net.toolHold = []; const go3 = e3.markDone({ id: 'mx2', subject: 'S' }, 'cleared'); await tick();
    e3.st['ranch.officeKey'] = ''; e3.net.up = false; e3.net.toolHold.forEach(f => f()); e3.net.toolHold = null; await go3;
    check('clears: one kept and one held, signed out mid-send: each is named for what it is', e3.toasts.some(t => /these clears synced\. 1 kept on this device syncs after you sign in again\. 1 held for this visit only/.test(t)), true); }

  { // the screens that clear after their own work say when the clear itself didn't save
    check('clears: decline, bounce fix and follower notice say when the clear did not save', (html.match(/\(cleared \? '' : ' Done, but the clear didn’t save: sign in again to clear it\.'\)/g) || []).length, 3);
    check('clears: a bounce leaves the list only when its clear saved', /if \(cleared\) S\.bounces = /.test(html), true);
    check('clears: signed out, the photos-are-in card says it starts after sign-in only if it hasn’t started', /s: doneBlocked\(\) && !ids\.has\('pvstart:' \+ k\) \? 'The sellers’ sneak-peek page and email start once you sign in to your office\.' :/.test(html), true);
    check('clears: Start it again refuses while signed out instead of saying started', /a === 'pvgo'\) \{ if \(doneBlocked\(\)\) return toast\('Sign in to your office first\. Nothing was started\.'\); runLaunchNow/.test(html), true); }

  { const blocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(m => !/\bsrc\s*=/i.test(m[1]) && !/type\s*=\s*["']?(?!text\/javascript|module)[a-z]/i.test(m[1])), bad = [];
    blocks.forEach((m, i) => { try { new (require('vm').Script)(m[2]); } catch (e) { bad.push(i + ': ' + e.message); } });
    check('office: every inline page script parses (a function test can pass while the page itself is broken)', [blocks.length > 0, bad], [true, []]); }

  { // P1: a clear the device couldn't keep is never hidden for good after a reload
    const f = mk(); f.net.up = false; await f.markDone({ id: 'f0', subject: 'S' }, 'cleared'); const sc = f.doneScope(); f.q().forEach(r => delete f.st['ranch.doneq.op.' + r.op]);
    for (let i = 0; i < 500; i++) f.st['ranch.doneq.op.o' + i] = JSON.stringify({ op: 'o' + i, id: 'f' + i, how: 'cleared', at: 'x', scope: sc, t: i });
    await f.markDone({ id: 'over', subject: 'S' }, 'cleared');
    check('clears: queue full and offline: the extra clear hides its item for this visit only', f.doneIds().has('over'), true);
    const r = mk({ st: f.st, sheet: f.sheet, net: f.net });   // reload, still offline
    check('clears: after a reload it is visible again (can be cleared again), never hidden by a local list', [r.doneIds().has('over'), loc(r).includes('over')], [false, false]);
    const g = mk(); g.net.up = false; const realStore = g.st; let failOps = true;
    const proxy = new Proxy(realStore, { set(t, k, v) { if (failOps && String(k).startsWith('ranch.doneq.op.')) return true; t[k] = v; return true; } });
    const g2 = mk({ st: proxy, net: g.net }); await g2.markDone({ id: 'sel1', subject: 'S' }, 'cleared');   // the record write is refused; everything else saves
    const g3 = mk({ st: proxy, net: g.net }); failOps = false;
    check('clears: record write refused, local list fine: hidden this visit, visible again after a reload', [g2.doneIds().has('sel1'), g3.doneIds().has('sel1'), loc(g3)], [true, false, []]);
    const h = mk(); await h.markDone({ id: 'ok1', subject: 'S' }, 'cleared');
    check('clears: once the Sheet confirms a clear, the item stays hidden here until the next Sheet load shows it', [h.doneIds().has('ok1'), loc(h)], [true, ['ok1']]); }

  { // P2: the office key replaced in another tab while a send waits: that run sends nothing more and drops nothing
    const k = mk(); k.net.toolHold = []; const go = k.markDone({ id: 'ck1', subject: 'S' }, 'cleared'); await tick();
    k.st['ranch.officeKey'] = 'k-from-another-tab'; k.net.toolHold.forEach(f => f()); k.net.toolHold = null; await go;
    check('clears: key replaced in shared storage mid-send: nothing appended, the record stays', [k.calls.filter(x => x[0] === 'append').length, k.q().map(r => r.id)], [0, ['ck1']]);
    check('clears: and it says the sign-in changed in another tab, never that the Sheet didn’t confirm it', [k.toasts.some(t => /Your sign-in changed in another tab\. This clear is kept and syncs once this tab reconnects\./.test(t)), k.toasts.some(t => /didn’t confirm/.test(t))], [true, false]);
    let pings = 0; const rp = mk({ engine: async () => { pings++; if (pings === 1) throw new Error('offline'); return { me: 'agent@example.invalid' }; } });
    rp.net.up = false; await rp.markDone({ id: 'rp1', subject: 'S' }, 'cleared'); rp.net.up = true; rp.S.office = null;   // another tab changed the key; this tab must ask again
    await rp.officeRePing();
    check('clears: the first re-ping fails: still signed out here, nothing sent', [rp.S.office, rp.sheet.length], [null, 0]);
    await rp.officeRePing(); await ticks();   // back online / back on screen / quiet refresh
    check('clears: a later re-ping recovers the sign-in and the waiting clear goes up', [!!rp.S.office, ids(rp.sheet), rp.q().length], [true, ['rp1'], 0]);
    check('clears: re-ping is tried on coming online, coming back to the screen and every quiet refresh', [/addEventListener\('online', \(\) => \{ officeRePing\(\);/.test(html), /visibilitychange', \(\) => \{ if \(document\.visibilityState === 'visible'\) officeRePing\(\);/.test(html), /async function quietRefresh\(\) \{ officeRePing\(\);/.test(html)], [true, true, true]);
    let release; const rc = mk({ engine: () => new Promise(r => { release = r; }) }); rc.S.office = null; const pr = rc.officeRePing(); rc.st['ranch.officeKey'] = 'k-newer';
    release({ me: 'stale@example.invalid' }); await pr;
    check('clears: a ping answer for a key that has since changed is not applied', rc.S.office, null);
    const lk = mk({ engine: async () => { throw new Error('locked'); } }); lk.S.office = null; await lk.officeRePing();
    check('clears: a "locked" re-ping asks for the password', lk.unlocks.length, 1);
    let n1 = 0; const ls = mk({ engine: async () => { if (n1++) return { me: 'agent@example.invalid' }; ls.st['ranch.officeKey'] = 'k-other-tab'; throw new Error('locked'); } }); ls.S.office = null; await ls.officeRePing(); await ticks();
    check('clears: a stale "locked" (the key changed while it waited) does not ask for the password', ls.unlocks.length, 0);
    let n2 = 0; const kc = mk({ engine: async () => { n2++; if (n2 === 1) kc.st['ranch.officeKey'] = 'k2'; return { me: 'agent@example.invalid' }; } }); kc.S.office = null; await kc.officeRePing(); await ticks();
    check('clears: a key change during a ping is asked about once more, and that answer is applied', [n2, !!kc.S.office], [2, true]);
    check('clears: engine() forgets a key on "locked" only if it is still the key it sent', /if \(j\.reason === 'locked' && store\('officeKey'\) === key\) \{ store\('officeKey', ''\);/.test(html), true);
    check('clears: the password sheet never covers an open sheet, and a stale one closes once the engine answers', [/function officeAskSignIn[^\n]*\n\s*const open = document\.getElementById\('sheet'\); if \(!open \|\| document\.getElementById\('keyf'\)\) return unlockSheet\(msg\);/.test(html), /function officeSignedIn\(\) \{ clearInterval\(officeAskSignIn\.t\); if \(typeof document === 'undefined'/.test(html)], [true, true]);
    { // the other tab's storage event lands mid-send and clears S.office before the send's wait ends: still "changed in another tab", never "signed out"
      const t = mk(); t.net.toolHold = []; const go = t.markDone({ id: 'ev1', subject: 'S' }, 'cleared'); await tick();
      t.st['ranch.officeKey'] = 'k-other'; t.S.office = null;   // what the storage handler does
      t.net.toolHold.forEach(f => f()); t.net.toolHold = null; await go;
      check('clears: key changed and S.office cleared by the storage event mid-send: says the sign-in changed in another tab, not signed out', [t.toasts.some(x => /sign-in changed in another tab/.test(x)), t.toasts.some(x => /signed out/.test(x)), t.q().map(r => r.id)], [true, false, ['ev1']]); }
    { const a = mk(); a.net.toolHold = []; const go = a.markDone({ id: 'an1', subject: 'S' }, 'cleared'); await tick(); a.st['ranch.officeKey'] = 'k3';
      a.S.office = { me: 'agent@example.invalid' }; a.S.officeKeyOk = 'k3';   // the storage-event re-ping already answered for this key
      a.net.toolHold.forEach(f => f()); a.net.toolHold = null; await go; await ticks();
      check('clears: if the re-ping already answered for the new key, the send just retries (no second sign-out of this tab)', [!!a.S.office, ids(a.sheet)], [true, ['an1']]); }
    check('clears: a flush binds to the key it started with', /const key = store\('officeKey'\), same = \(\) => doneScope\(\) === scope && store\('officeKey'\) === key;/.test(html), true);
    check('clears: another tab changing the office key forgets who this tab is signed in as until the engine answers again', /if \(e\.key === 'ranch\.officeKey' && S\.officeMode\) \{ S\.office = null;[^\n]*officeRePing\(\); \} \}\);/.test(html) && /function officeRePing\(\) \{ if \(!S\.officeMode \|\| \(S\.office && store\('officeKey'\) === S\.officeKeyOk\) \|\| !store\('officeKey'\)/.test(html) && /then\(p => \{ if \(store\('officeKey'\) !== key \|\| \(S\.office && S\.officeKeyOk === store\('officeKey'\)\)\) return false;\n\s*if \(S\.officeMode && !caps\.mcp\) \{ officeSignedIn\(\); return officeStart\(p, key\); \}[^\n]*\n\s*S\.office = p; S\.officeKeyOk = key;/.test(html), true);
    { // review of 1b03338: a re-ping in a tab that never finished opening runs the whole startup, not just a sheet close
      const off = mk({ mcp: null, engine: async () => ({ me: 'agent@example.invalid' }) }); off.S.office = null;   // offline at open: the first ping failed, the Sign in sheet is up
      await off.officeRePing(); await ticks();
      check('clears: offline at open, then back online: the re-ping runs the full startup once and closes the idle sign-in', [off.starts.length, !!off.S.office, off.signedIn.n, off.calls.filter(x => x[0] === 'append').length], [1, true, 1, 0]);
      const two = mk({ mcp: null, key: 'k-tab-a', engine: async () => ({ me: 'agent@example.invalid' }) }); two.S.office = null;   // two tabs at Sign in; the other tab signs in and its key lands here by the storage event
      two.S.officeKeyOk = 'stale'; await two.officeRePing(); await ticks();
      check('clears: two tabs at Sign in, signed in in the other one: this tab starts up too', [two.starts.length, !!two.S.office], [1, true]);
      const up = mk({ engine: async () => ({ me: 'agent@example.invalid' }) }); up.S.office = null; await up.officeRePing(); await ticks();
      check('clears: a tab that already opened only re-binds (no second startup)', [up.starts.length, up.S.officeKeyOk, !!up.S.office], [0, 'k1', true]);
      const sb = /function officeStart\(p, key\) \{[\s\S]*?\n  if \(caps\.mcp\) loadAll\(\); else render\(\); return true; \}/.exec(html);
      check('clears: one startup function: caps, who, the calendars, the desk redirect, the once-only setup and the Sheet load', !!sb && [/if \(p && store\('officeKey'\) !== key\) \{ officeRePing\(\); return false; \}/, /caps\.mcp = officeCaps\.mcp; caps\.sample = p\.ai \? officeCaps\.sample : null; S\.office = p; S\.officeKeyOk = key;/, /if \(!CALENDARS\.length && p\.emails\) CALENDARS = p\.emails;/, /desk=1[^\n]*location\.replace\('\/desk\/#desk'\); return false;/, /if \(officeStart\.done\) \{ if \(caps\.mcp\) loadAll\(\); else render\(\); return true; \}/, /ImproveUI\.init/].every(r => r.test(sb[0])), true);
      check('clears: the first open, the password sheet and the re-ping all use it', [/const key = store\('officeKey'\); let p; try \{ p = await engine\(\{ op: 'ping' \}\); \}\n\s*catch \(err\) \{ if \(officeStart\.done\) return;[\s\S]{0,400}return officeStart\(p, key\);\n  \}\n  officeStart\(null\);\n\}\)\(\);/.test(html), /close\(\); if \(officeStart\(p, key\)\) toast\('Welcome back, Chris\.'\);/.test(html), (html.match(/caps\.mcp = officeCaps\.mcp/g) || []).length], [true, true, 1]);
      check('clears: the storage event forgets which key the re-ping answered for', /S\.office = null; S\.officeKeyOk = ''; doneTick\+\+;/.test(html), true);
      check('clears: the sign-in sheet closes on its own only when nothing is typed in it and no sign-in is under way', [/const f = document\.getElementById\('keyf'\), k = f && f\.k; if \(!f \|\| unlockSheet\.busy\) return;\n\s*if \(k && k\.value\) \{[^\n]*already signed in here[^\n]*return; \} close\(\); \}/.test(html), /if \(unlockSheet\.busy\) return;/.test(html) && /unlockSheet\.busy = true; S\.office = null; S\.officeKeyOk = ''; doneTick\+\+; store\('officeKey', key\);/.test(html)], [true, true]);
      // review of 5bec038: a re-ping stands down while a password is being tried, and a submit ping can't hang forever
      let pb = 0; const bz = mk({ mcp: null, unlockSheet: { busy: true }, engine: async () => { pb++; return { me: 'agent@example.invalid' }; } }); bz.S.office = null;
      await bz.officeRePing(); await ticks();
      check('clears: a re-ping while a password submit is in flight sends nothing and starts nothing', [pb, bz.starts.length, bz.S.office], [0, 0, null]);
      bz.unlockSheet = null; const nb = mk({ mcp: null, unlockSheet: { busy: false }, engine: async () => ({ me: 'agent@example.invalid' }) }); nb.S.office = null; await nb.officeRePing(); await ticks();
      check('clears: once the submit is over, the re-ping runs again and hands its key to the startup', [nb.starts.length, nb.starts[0] && nb.starts[0][1]], [1, 'k1']);
      check('clears: the submit ping gives up after 20 s with its own words, not "wrong password"', /Promise\.race\(\[engine\(\{ op: 'ping' \}\), new Promise\(\(_, no\) => setTimeout\(\(\) => no\(new Error\('timeout'\)\), 20e3\)\)\]\)/.test(html) && /err\.message === 'locked' \? 'That password didn’t work\.[^']*' : 'Couldn’t reach your office just now/.test(html), true);
      // Codex at bf6b2d5: a key nobody has verified never drives the queue, whichever way it arrived
      const vk = mk(); vk.net.up = false; await vk.markDone({ id: 'idA', subject: 'S' }, 'cleared'); vk.net.up = true;
      vk.st['ranch.officeKey'] = 'k-identity-B';   // B typed into this tab, or another tab wrote it and the storage event hasn't landed: S.office still says A
      await vk.flushDone(); await ticks();
      check('clears: an unverified replacement key: this tab counts as signed out, nothing of A is sent, dropped or re-tagged', [vk.doneScope(), vk.calls.filter(x => x[0] === 'append').length, vk.q().map(r => r.id), vk.q()[0] && vk.q()[0].scope === vk.doneHash('P|office:agent@example.invalid')], ['', 0, ['idA'], true]);
      const before = vk.toasts.length; await vk.markDone({ id: 'idB', subject: 'S' }, 'cleared');
      check('clears: and a new clear in that window is refused out loud, not filed under A or B', [vk.q().map(r => r.id), vk.toasts.length > before], [['idA'], true]);
      vk.st['ranch.officeKey'] = 'k1'; await vk.flushDone(); await ticks();
      check('clears: A’s key back: A’s clear goes up and leaves the queue', [ids(vk.sheet), vk.q().length], [['idA'], 0]);
      check('clears: only a ping may use a key the engine has not accepted', /if \(body\.op !== 'ping' && key !== S\.officeKeyOk\) \{ officeRePing\(\); throw new Error/.test(html), true);
      // review of b7803a8 (case M): Back from /desk restores a page that missed the key change; the stored key is valid but not the verified one
      let pm = 0; const bf = mk({ engine: async () => { pm++; return { me: 'agent@example.invalid' }; } }); bf.st['ranch.officeKey'] = 'k-new-valid';
      await bf.officeRePing(); await ticks();
      check('clears: verified key A, valid stored key B, S.office still set: a re-ping checks B and binds it', [pm, bf.S.officeKeyOk, bf.doneScope() !== '', bf.starts.length], [1, 'k-new-valid', true, 0]);
      const bd = mk({ engine: async () => { pm++; return { me: 'agent@example.invalid' }; } }); pm = 0; await bd.officeRePing();
      check('clears: a tab bound to its stored key does not ping again', pm, 0);
      check('clears: who is signed in needs the stored key to be the verified one', /if \(!store\('officeKey'\) \|\| !S\.office \|\| store\('officeKey'\) !== S\.officeKeyOk\) return '';/.test(html), true);
      check('clears: a stale sign-in sheet never swaps a working sign-in, and the kept-open sheet has a Close button', [/if \(S\.office && S\.officeKeyOk && store\('officeKey'\) === S\.officeKeyOk\) \{ close\(\); return toast\('You’re already signed in here\.'\); \}/.test(html), /already signed in here\. <button type=\\?"button\\?" class=\\?"pill ghost\\?" data-act=\\?"close\\?">Close<\/button>/.test(html)], [true, true]);
      check('clears: the re-ping guard names the busy submit', /officeRePing\.busy \|\| \(typeof unlockSheet !== 'undefined' && unlockSheet\.busy\)\) return Promise\.resolve\(false\);/.test(html), true); } }

  { // confirmed clears stay hidden even if the device refuses the local write, and odd local data never throws
    const d = mk(); d.net.quota = true; await d.markDone({ id: 'cq1', subject: 'S' }, 'cleared');
    check('clears: confirmed, local write refused: still hidden for this visit', [ids(d.sheet), d.doneIds().has('cq1')], [['cq1'], true]);
    const m = mk(); m.st['ranch.done.' + m.doneScope()] = '{"not":"a list"}'; m.st['ranch.done'] = '"str"'; let threw = false; try { m.doneIds(); } catch (e) { threw = true; }
    await m.markDone({ id: 'nm1', subject: 'S' }, 'cleared');
    check('clears: a local list that isn’t a list reads as empty, never throws, and still keeps a confirmed id', [threw, JSON.parse(m.st['ranch.done.' + m.doneScope()]), m.doneIds().has('nm1')], [false, ['nm1'], true]);
    check('clears: the record is dropped before the local write', /doneDrop\(ok\); done\.forEach\(doneLocal\);/.test(html), true); }

  { // set-aside data is added once, and a stuck device does not keep rebuilding
    const m = mk(); m.st['ranch.doneq'] = '[{"x":1}]'; m.doneQueue(); m.st['ranch.doneq'] = '[{"x":1}]'; m.doneQueue();
    check('clears: the same unreadable entry is set aside once, not again on every read', m.st['ranch.doneq.bad'], '{"x":1}');
    const k = mk(); k.st['ranch.doneq'] = '{bad'; k.net.quota = true; const i1 = k.doneIds(); k.doneQueue();
    check('clears: stuck (cannot set aside): nothing changes, so doneIds is reused', [k.doneIds() === i1, k.st['ranch.doneq'], k.st['ranch.doneq.bad']], [true, '{bad', undefined]);
    const v = mk(); v.st['ranch.doneq'] = JSON.stringify([{ op: 'mv1', id: 'm1', how: 'cleared', at: 'x', scope: v.doneScope() }]); v.net.quota = true; const j1 = v.doneIds(); v.doneQueue();
    check('clears: storage full during the move to one key per record: the old list stays, nothing is lost, and doneIds is reused', [v.doneIds() === j1, JSON.parse(v.st['ranch.doneq']).length, v.st['ranch.doneq.op.mv1']], [true, 1, undefined]); }

  // doneIds: built once per Sheet load or local change, and counts clears still waiting
  c = mk(); c.net.up = false; await c.markDone({ id: 'w1', subject: 'S' }, 'cleared');
  c.st['ranch.done.' + c.doneScope()] = '[]';   // even if this device's done list lost it, the waiting clear still counts
  const d1 = c.doneIds(); check('clears: doneIds includes clears still waiting to sync', d1.has('w1'), true);
  check('clears: doneIds is reused while nothing changed', c.doneIds() === d1, true);
  c.S.sheet = { done: [['x', 'z9', 'cleared', '']] };
  check('clears: doneIds is rebuilt when the Sheet reloads', [c.doneIds() !== d1, c.doneIds().has('z9')], [true, true]);
  const d2 = c.doneIds(); await c.markDone({ id: 'n9', subject: 'S' }, 'cleared'); check('clears: doneIds is rebuilt when this device clears something', [c.doneIds() !== d2, c.doneIds().has('n9')], [true, true]);
  check('clears: another tab’s change rebuilds doneIds too (storage event)', /addEventListener\('storage', e => \{ if \(!e\.key \|\| \/\^ranch\\\.\(doneq\|done\\\.\)\/\.test\(e\.key\)\) doneTick\+\+;/.test(html), true);

  { // the Sheet takes the row but never shows it back: two sends, then it pauses instead of stacking a copy every minute
    const p = mk(); p.net.lose = true; const appends = () => p.calls.filter(x => x[0] === 'append').length;
    await p.markDone({ id: 'p1', subject: 'S' }, 'cleared'); await p.flushDone(); const t2 = p.timers.length; await p.flushDone(); await p.flushDone();
    check('clears: an unconfirmed clear is sent twice, then paused, with no more retries scheduled', [appends(), p.timers.length === t2, p.q()[0].tries], [2, true, 2]);
    check('clears: the pending line says it is paused and still offers Try now', /paused to avoid copies[\s\S]*data-act="donesync"/.test(p.donePendingHtml()), true);
    p.net.lose = false; p.doneBump(p.donePending().mine.filter(p.donePaused).map(r => r.op), 1); await p.flushDone();
    check('clears: Try now sends a paused clear once more, and it goes up', [appends(), ids(p.sheet), p.q().length], [3, ['p1'], 0]);
    check('clears: Try now un-pauses before it flushes', /a === 'donesync'[^\n]*doneBump\(donePending\(\)\.mine\.filter\(donePaused\)\.map\(r => r\.op\), DONE_TRIES - 1\); flushDone\(\)/.test(html), true); }

  c = mk(); c.net.up = false; c.markStarted({ id: 'pvstart:1', subject: 'S' }, 'started'); await tick();
  check('clears: a failed job-start marker is not queued and shows no toast (another device can still start the job)', [c.q().length, c.toasts.length, loc(c)], [0, 0, ['pvstart:1']]);
  check('clears: launch and fresh-post markers use markStarted', [/markStarted\(\{ id: 'pvstart:'/.test(html), /markStarted\(\{ id: 'socfresh:'/.test(html)], [true, true]);
  check('clears: the Office reads every Hub done row (no 2000-row cap), A to D only', /done: "'Hub done'!A1:D"/.test(html), true);
  { const start = html.slice(html.indexOf('/* ---------- start ---------- */')), at = start.indexOf('S.officeMode = !(window.claude && claude.use);');
    check('clears: office mode is known before the first render, and set nowhere else', [at > -1 && at < start.indexOf('\nrender();'), (html.match(/S\.officeMode = /g) || []).length], [true, 1]); }
  // offer, offer-status and socnow records still write straight to Hub done (records of an action, not clears); R2 covers clears only
  check('clears: the old inline clear writes (lead handled, feedback in, markDone) are gone', (html.replace(grab('markStarted'), '').match(/append\('Hub done', \[\[nowStamp\(\), (?:m\.id|id), /g) || []).length, 0);
  check('clears: the Sheet load, coming online, coming back to the screen and Try now all flush', [/if \(out\.done\) flushDone\(\)/.test(html), /addEventListener\('online', \(\) => \{ officeRePing\(\); if \(caps\.mcp\) flushDone\(\)/.test(html), /visible' && caps\.mcp\) flushDone\(\)/.test(html), /a === 'donesync'[^\n]*flushDone\(\)/.test(html)], [true, true, true, true]);
  check('clears: nothing adopts an unbound clear on its own any more', /doneAdopt/.test(html), false);
})();
// R6 · writes that matter go by record identity (Dec 5, 2026). The engine side is tested in source/apps-script/test_records.js;
// these check the Office uses that one op for every one of these writes, and the lower-risk writes re-read and match first.
const recordTests = (async () => {
  const Records = require(path.join(__dirname, '..', 'app', 'src', 'records.js'));
  check('records: the Office build injects the shared module (one op for the Office and the Desk)', [/\/\*__RECORDS__\*\//.test(html), /__RECORDS__/.test(fs.readFileSync(path.join(__dirname, '..', 'office', 'inject_sites.py'), 'utf8'))], [true, true]);
  check('records: no offer status is written by row number any more', /Offers!J' \+/.test(html), false);
  check('records: no marketing change status or note is written by row number', /'Marketing changes'!(?:D|E)" \+ row/.test(html), false);
  check('records: offerSetStatus uses the record op with every offer on the home, as the offers sheet drew them', [/Records\.save\(\{ kind: 'offer', address: a, accept: acc \? acc\.ref : null, seen: d\.seen \}, recHost\(\)\)/.test(grab('offerSetStatus')), /offersSheet\(a, openOthers\) \{ const l = [^\n]*rs = offerSeen\(a\)\.shown,/.test(html)], [true, true]);
  check('records: Approve and Not quite on a marketing change both use it, with the record each button was drawn for', [(html.match(/Records\.save\(\{ kind: 'mchange', ref, status: /g) || []).length, (html.match(/data-act="mchg" data-row="\$\{i \+ 2\}" \$\{mchRefAttrs\(r\)\}/g) || []).length], [2, 4]);
  // the offers sheet keeps what it drew; an offer listed under another spelling of the address says so instead of failing as "changed" every time
  { const head = ['Received', 'Address', 'Buyers', 'Agent', 'Brokerage', 'Price', 'Financing', 'EM', 'Credit', 'Status'];
    const LH = ['Address', 'City', 'Price', 'Status', 'Sellers', 'Page', 'Desk', 'Portal code', 'Listed', 'Photo'], L19 = [LH, ['19917 145th St E', 'Bonney Lake', 1, 'Active', '', '', '', 'OFF-TEST01', '', '']];
    const tieOf = (a, L) => { const row = L.slice(1).filter(r => r[0] === a)[0]; return row ? a + ' · ' + Records.tag(row) : ''; };
    const o = (w, a, st, L) => ['2026-12-01', a, 'B (' + w + ')', '', '', 1, '', '', '', st || 'Received', '', '', '', '', '', '', '', '', L ? tieOf(a, L) : ''];   // L: logged from that listing (tied)
    const mk = (offers, listings) => { const S = { sheet: { offers, listings: listings || [] } }, sent = [];
      const hk = new Function('return ' + grab('hk'))(), sameHome = new Function('hk', 'return ' + grab('sameHome'))(hk);
      const offersFor = new Function('S', 'sameHome', 'return ' + grab('offersFor'))(S, sameHome), offerRowNo = new Function('S', 'return ' + grab('offerRowNo'))(S), offerWho = new Function('return ' + grab('offerWho'))();
      const R = Object.assign({}, Records, { save: req => { sent.push(req); return Promise.resolve({ ok: true, records: [] }); } });
      const f = new Function('S', 'Records', 'offersFor', 'offerRowNo', 'offerWho', 'recHost', 'recApply', 'const OFFER_SEEN = {};\n' + grab('offerSeen') + '\nasync ' + grab('offerSetStatus') + '\nreturn { offerSeen, offerSetStatus, OFFER_SEEN };')(S, R, offersFor, offerRowNo, offerWho, () => ({}), () => {});
      return Object.assign(f, { S, sent }); };
    const a = mk([o('Ana', '19917 145th St E', '', L19), o('Ben', '19917 145th St E', '', L19)], L19); a.offerSeen('19917 145th St E');
    const ben = a.OFFER_SEEN['19917 145th St E'].refs.find(p => p.n === 3);
    a.S.sheet.offers = [o('Cy', '19917 145th St E', '', L19), o('Ana', '19917 145th St E', '', L19), o('Ben', '19917 145th St E', '', L19)];   // a quiet refresh: row 3 is now Ana
    const r1 = await a.offerSetStatus('19917 145th St E', 3);
    check('records: after a quiet refresh, the tap still sends the offer the sheet drew (Ben), and the offers it showed', [r1.ok, a.sent[0].accept.ver === ben.ref.ver, a.sent[0].seen.length], [true, true, 2]);
    const b = mk([o('Ana', '19917 145th St E', '', L19), o('Ben', '19917 E 145th St')], L19); b.offerSeen('19917 145th St E');
    const r2 = await b.offerSetStatus('19917 145th St E', 2);
    const c = mk([o('Tee', '9 Elm St Tacoma'), o('Ren', '9 Elm St Renton')], [['Address', 'City'], ['9 Elm St', 'Tacoma'], ['9 Elm St', 'Renton']]); c.offerSeen('9 Elm St');
    const r3 = await c.offerSetStatus('9 Elm St', 2);
    check('records: two listings at one street address (different cities): says so, sends nothing, never touches the other listing', [r3.ok, /More than one listing/.test(r3.message), c.sent.length], [false, true, 0]);
    check('records: an offer under another spelling of the address: says which one and how to fix it, sends nothing', [r2.ok, r2.nowrite, r2.message, b.sent.length], [false, true, 'The Offers tab has Ben under an address that isn’t quite this listing’s. Make it match the Listings tab (unit and city too), then refresh.', 0]);
    const LEW = [LH, ['4242 Practice Ln E', 'Bonney Lake', 1, 'Active'], ['4242 Practice Ln W', 'Bonney Lake', 1, 'Active']];
    const e = mk([o('East', '4242 Practice Ln E', '', LEW), o('West', '4242 Practice Ln W', '', LEW)], LEW);
    const sv = e.offerSeen('4242 Practice Ln E'), r4 = await e.offerSetStatus('4242 Practice Ln E', 2);
    check('records: E and W share a house number: E’s sheet lists only E’s offer, and its save goes through with only E’s offer', [sv.shown.map(r => r[2]), r4.ok, e.sent[0] && e.sent[0].seen.length], [['B (East)'], true, 1]);
    // an untied offer without its city: shown with a tie button, never counted; the tie sends the bind op with the listing's tag
    const t = mk([o('Ana', '19917 145th St E', '', L19), o('Ben', '19917 145th St E')], L19), tv = t.offerSeen('19917 145th St E');
    const ft = new Function('S', 'Records', 'offerRowNo', 'recHost', 'recApply', 'OFFER_SEEN', 'offerSeen', 'return async ' + grab('offerTie'))(t.S, Object.assign({}, Records, { save: req => { t.sent.push(req); return Promise.resolve({ ok: true, records: [] }); } }), r => t.S.sheet.offers.indexOf(r) + 2, () => ({}), () => {}, t.OFFER_SEEN, t.offerSeen);
    const rt = await ft('19917 145th St E', 3);
    check('records: an untied offer without its city is shown (unclear), never counted; “Tie to this listing” sends the bind op with the listing’s tag', [tv.rows.map(r => r[2]), tv.odd.map(r => r[2]), rt.ok, t.sent[0] && t.sent[0].kind, t.sent[0] && t.sent[0].tag === Records.tag(L19[1]), t.sent[0] && t.sent[0].ref.ver === Records.ref('Offers', t.S.sheet.offers[1]).ver], [['B (Ana)'], ['B (Ben)'], true, 'bind', true, true]);
    // the Listing column's read failed: a tied offer would read as untied, so nothing is saved or tied, and the sheet says why
    const u = mk([o('Ana', '19917 145th St E', '', L19), o('Ben', '19917 145th St E')], L19); u.S.sheet.offersUnread = true; const uv = u.offerSeen('19917 145th St E'), ru = await u.offerSetStatus('19917 145th St E', 2);
    check('records: without the Listing column, no offer save or tie goes out and the sheet says to refresh', [ru.ok, u.sent.length, uv.tie.length, uv.cur, /Listing column/.test(ru.message || '')], [false, 0, 0, '', true]);
    check('records: loading marks the offers unread when their id and Listing read fails', /if \(out\.offers && !ids\.offers\) out\.offersUnread = true;/.test(html), true);
    // one home for "this listing's offers": the accepted offer, the counts and the TC's context read only offers bound to the listing
    const L2 = [LH, ['19917 145th St E', 'Bonney Lake', 1, 'Sold', '', '', '', 'OLD-TEST01', '', ''], ['19917 145th St E', 'Bonney Lake', 1, 'Active', '', '', '', 'OFF-TEST02', '', '']];
    const S2 = { sheet: { listings: L2, offers: [o('Old', '19917 145th St E', 'Accepted', [LH, L2[1]]), o('New', '19917 145th St E', '', [LH, L2[2]])] } };
    check('records: a relisted home’s earlier accepted offer is never “the accepted offer” on the new listing', new Function('S', 'Records', 'return ' + grab('offersFor'))(S2, Records)('19917 145th St E').map(r => r[2]), ['B (New)']);
    check('records: a new portal code moves tied offers (Offers S) and deals to the new tag in the same pass, after the codes', /Records\.tag\(\['', '', '', '', '', '', '', old\]\)[\s\S]*\['Offers', 'S'\], \['Deals', 'ABCDEFGHIJK'\][\s\S]*for \(const range of plan\)[^\n]*\n\s*for \(const \[range, value\] of retag\)/.test(html), true);
    check('records: the Office reads every Listings row (a home’s rows decide its listing), and a grid that ends before S still loads', [/listings: 'Listings!A1:J',/.test(html), /range: 'Offers!R1:R300' \}\); \} catch \(e2\) \{ if [^\n]*ids\[k\] = \{ values: \[\] \}; \} \} \}\)\)\);/.test(html)], [true, true]);
    check('records: the offers sheet draws a tie button per unclear offer, behind a second tap', [/data-act="offertie"/.test(grab('offerTies')), /a === 'offertie'[^\n]*\n[^\n]*Tap again to tie/.test(html)], [true, true]);
    { // tieFor: the tie a record logged from one listing carries, only under a Listing header, only for a listing with its portal code
      const mkT = (head, L) => { const writes = []; const tool = (_, op, a) => op === 'get_values' ? Promise.resolve({ values: head === null ? [] : [[head]] }) : (writes.push(a), Promise.resolve({}));
        return { writes, f: new Function('listings', 'Records', 'sheetRows', 'tool', 'SHEET', 'return async ' + grab('tieFor'))(() => L.slice(1).map(r => ({ address: r[0] })), Records, () => Promise.resolve(L), tool, 'S1') }; };
      const t1 = mkT(null, L19), t2 = mkT('Lender notes', L19), t3 = mkT('Listing', L19), t4 = mkT('', [LH, ['19917 145th St E', 'Bonney Lake', 1, 'Active', '', '', '', '', '', '']]);
      const v = [await t1.f('19917 145th St E', 'Offers', 'S'), await t2.f('19917 145th St E', 'Offers', 'S'), await t3.f('19917 145th St E', 'Deals', 'K'), await t3.f('19917 145th', 'Offers', 'S'), await t4.f('19917 145th St E', 'Offers', 'S')];
      check('records: the Office sets Removed rows aside as the engine and the Desk do (any status with “removed” in it), never only an exact “Removed”', ['listings', 'kitStage'].map(f => { const g = grab(f); return /\^removed\$|=== 'Removed'/i.test(g) || !/!\/removed\/i\.test\(/.test(g); }), [false, false]);
      check('records: New portal code writes the engine’s proof of the same listing (Hub done “listing tag moved”, old > new) before any code changes', /await append\('Hub done', \[\[nowStamp\(\), 'code:' \+ ad, 'listing tag moved', was \+ ' > ' \+ now\]\]\);[^\n]*\n\s*for \(const range of plan\)/.test(html), true);
    check('records: tieFor ties only to exactly a listing with its portal code, sets a blank Listing header, never writes over another column', [v[0] === tieOf('19917 145th St E', L19), t1.writes.map(w => w.range + '=' + w.values[0][0]), v[1], v[2] === tieOf('19917 145th St E', L19), v[3], v[4], t2.writes.length], [true, ['Offers!S1=Listing'], '', true, '', '', 0]); }
    check('records: Log an offer and both deal saves carry the tie (Offers S, Deals K), and the Office reads Deals through K', [/const tie = await tieFor\(v\.address, 'Offers', 'S'\);/.test(html) && /'', tie\]\]\);/.test(html), (html.match(/const tie = await tieFor\((?:f\.a\.value|v\('address'\)), 'Deals', 'K'\)/g) || []).length, /deals: 'Deals!A1:K300'/.test(html)], [true, 2, true]); }
  check('records: the improvement loop gets the op from the Office', /ImproveUI\.init\(\{ call: tool, record: req => Records\.save\(req, recHost\(\)\)/.test(html), true);
  check('records: the Office reads the Record id columns on their own, never stopping its tabs loading', [/offers: \['Offers', 'Offers!R1:S300'\]/.test(html), /'Marketing changes'!H1:H400/.test(html), /offers: 'Offers!A1:Q300'/.test(html)], [true, true, true]);
  check('records: the Hub done line for offers is written by the op, not the screen', /offer-status:' \+ hk/.test(html), false);
  check('records: office mode goes to the engine, claude.ai to the connector', /engine: S\.officeMode \? recEngine : null, call: tool/.test(grab('recHost')), true);
  check('records: the agent’s name comes from the profile, not typed into the op', /who: String\(AGENT_NAME_OFFICE/.test(grab('recHost')), true);
  // a change since the load says the plain words and loads again; an unconfirmed save never re-enables the button for a blind retry
  { const recFailed = new Function('toast', 'loadSheet', 'render', grab('recFailed') + '; return recFailed;'), said = [], reopened = [];
    const f = recFailed(m => said.push(m), () => Promise.resolve(), () => {});
    const b1 = { disabled: true }, b2 = { disabled: true }, b3 = { disabled: true };
    f({ changed: true, nowrite: true, message: Records.CHANGED }, () => reopened.push(1), b1);
    f({ unsure: true, message: 'I couldn’t confirm this saved. Refresh and check it before you tap again.' }, () => {}, b2);
    f({ busy: true, nowrite: true, message: 'Busy for a moment. Try again.' }, () => {}, b3, 'Ben accepted');
    await new Promise(r => setTimeout(r, 0));
    check('records: changed: “This changed since you opened it. Refresh.”, and it loads again', [said[0], reopened.length], ['This changed since you opened it. Refresh.', 1]);
    check('records: unsure keeps the button off (no blind second tap); not written brings it back', [b1.disabled, b2.disabled, b3.disabled, b3.textContent], [true, true, false, 'Ben accepted']); }
  // the plan the Office sends for an offer, on a loaded Sheet with a row inserted above since: still the right offer
  { const head = ['Received', 'Address', 'Buyers', 'Agent', 'Brokerage', 'Price', 'Financing', 'EM', 'Credit', 'Status'], L19 = [['Address', 'City', 'Price', 'Status', 'Sellers', 'Page', 'Desk', 'Portal code'], ['19917 145th St E', 'Bonney Lake', 1, 'Active', '', '', '', 'OFF-TEST01']];
    const o = (w, st) => ['2026-12-01', '19917 145th St E', 'B (' + w + ')', '', '', 1, '', '', '', st || 'Received', '', '', '', '', '', '', '', '', '19917 145th St E · ' + Records.tag(L19[1])];
    const loaded = [head, o('Ana'), o('Ben')], now = [head, ['2026-11-30', '100 Other St', 'X (Zed)', '', '', 1, '', '', '', 'Received'], o('Ana'), o('Ben')];
    const live = Records.offersOn(loaded, '19917 145th St E', L19).at, p = Records.plan({ kind: 'offer', address: '19917 145th St E', accept: Records.ref('Offers', loaded[2]), seen: live.map(i => Records.ref('Offers', loaded[i])) }, { Offers: now, Listings: L19 }, { who: 'Chris' });
    check('records: the plan finds Ben where he is now (row 4), not where he was loaded (row 3)', [p.ok, p.cells.map(c => [c.at + 1, c.value])], [true, [[3, 'Not accepted'], [4, 'Accepted']]]); }
  // lower-risk writes: re-read and match before writing (O33 buyer stage, O25 open house feedback)
  check('records: a buyer’s stage is written to the row found now by code and the stage shown', [/Buyers!E' \+ at/.test(html), /Buyers!E' \+ bb\.row/.test(html), /String\(hits\[0\]\[0\]\[4\] \|\| 'Getting started'\) === bb\.stage/.test(grab('buyerRowNow'))], [true, false, true]);
  { const fb = grab('feedbackSheet'), reread = fb.indexOf("const now = rows(await tool('Google Sheets', 'get_values'"), write = fb.indexOf("'Open house feedback'!F${at[k]}"), log = fb.indexOf("await append('Showings'");
    check('records: feedback is re-read and matched first; the sellers’ Showings rows go before the card is marked shared (as before R6)', [reread > 0 && reread < log, log < write, /'Open house feedback'!F\$\{o\.x\.row\}/.test(fb)], [true, true, false]); }
})();
// 8. R7 (SAVES O16): the seller portal countdown (Sellers!G) is written only by a tap (Send, Save to drafts, Set photo day), through
//    the real engine (Code.gs in the practice simulator, fictional listing, nothing live). The email and the countdown are separate
//    outcomes; a countdown that didn't take shows as Set photo day after a close, a reload or on another device; every update stays
//    with the sheet that started it; and an old or late request never overwrites a newer date.
const photoDayTests = (async () => {
  const { loadEngine, Book } = require('../practice/gas_sim'), F = require('../practice/fixture');
  const KEY = 'practice-office-key-0123456789abcdef', A = F.HOME, CODE = F.CODE;
  const SHOOT = ['Key', 'Address', 'Status', 'Order', 'Package', 'Total', 'Ordered', 'Ready', 'Download page', 'Photos', 'Updated', 'Appointment'];
  const appt = day => 'Saturday, ' + day + ', 2026 @ 10:00 am';
  const later = async (ms, fn) => { const real = Date.now; Date.now = () => real() + ms; try { return await fn(); } finally { Date.now = real; } };   // the clock moved on (past a send's in-flight window)
  const tick = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
  const SRC = [grab('hk'), grab('shootAppt'), grab('shootDate'), grab('bookedDay'), grab('ymdOf'), grab('niceDay'), grab('countdownOf'), grab('countdownSaw'), grab('photoUnit'), grab('photoStreet'), grab('photoCityName'), grab('photoCity'), grab('photoPage'), grab('photoHomeOf'), grab('photoIdentity'), grab('photoHomes'), grab('photoHome'), grab('photoHash'), grab('photoAppt'), grab('photoState'), grab('photoWarn'), html.match(/const PHOTO_FLIGHT = [^\n]*\n/)[0], grab('photoTxAt'), grab('photoInFlight'), grab('photoAfter'), grab('photoIdent'), 'async ' + grab('photoShootNow'),
    html.match(/const PHOTO_SEQ = \{\}, PHOTO_SENDING = \{\};/)[0], grab('photoLock'), grab('photoLockMine'), 'async ' + grab('photoSheetIds'), 'async ' + grab('photoHubIds'), html.match(/const PHOTO_RECORD_WAIT = [^\n]*\n/)[0], 'async ' + grab('photoRecord'), grab('photoUnlock'), 'async ' + grab('photoDayWrite'), grab('photoTellDone'), html.match(/const PHOTO_MAIL_WAIT = [^\n]*\n/)[0], html.match(/const PHOTO_PRESEND = [^\n]*\n/)[0], 'async ' + grab('photoTell'), 'async ' + grab('photoChecked'), 'async ' + grab('photoSet')].join('\n');
  const ARGS = ['listings', 'shootFor', 'S', 'getRaw', 'sheet', 'esc', '$', 'eng', 'mail', 'append', 'nowStamp', 'markDone', 'doneIds', 'close', 'render', 'toast', 'navigator', 'setTimeout', 'toDate', 'store', 'storeDel', 'doneBlocked'];
  const toDate = v => { const t = Date.parse(v); return isNaN(t) ? null : t; };
  // one shared world: the practice Sheet behind the real engine, and Hub done (what every device reads on load)
  function world(o = {}) {
    const data = F.data(); data.Sellers[1][6] = '';
    data['Photo shoots'] = [SHOOT, ['4242 practice ln', A + ', Bonney Lake, WA 98391', 'Booked', 'R-1', 'Signature', 400, '', '', '', '', '', appt('December 12'), 'Bonney Lake']];
    const book = new Book('P', data), E = loadEngine({ books: { P: book }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY }, me: 'agent@practice.invalid' });
    const W = { book, E, done: new Map(), writes: [], held: [], mailHeld: [], markFail: null, oldEngine: !!o.oldEngine, failNext: 0 };
    W.status = () => String(book.getSheetByName('Photo shoots').getDataRange().getValues()[1][2]); W.cancel = () => book.getSheetByName('Photo shoots').getRange(2, 3).setValue('Cancelled');
    W.mailGo = async () => { W.mailHeld.shift()(); await tick(); };
    W.has = p => [...W.done.keys()].some(i => i === p || i.indexOf(p + ':') === 0);   // an outcome, with or without its transaction
    W.get = p => W.done.get([...W.done.keys()].find(i => i === p || i.indexOf(p + ':') === 0));
    W.post = b => E.post(Object.assign({ type: 'office', key: KEY }, b));
    W.g = () => { const v = book.getSheetByName('Sellers').getDataRange().getValues()[1][6]; return v instanceof Date ? v.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }) : v; };
    W.order = () => String(book.getSheetByName('Photo shoots').getDataRange().getValues()[1][3]);
    W.appt = () => String(book.getSheetByName('Photo shoots').getDataRange().getValues()[1][11]);
    W.reschedule = day => book.getSheetByName('Photo shoots').getRange(2, 12).setValue(appt(day));
    W.release = async () => { const h = W.held.shift(); h(); await tick(); };
    return W;
  }
  function device(W, o = {}) {   // one Office on one device: its own screen, its own copy of the Sheet (loaded now), the shared engine and Hub done
    const D = { toasts: [], boxes: [], cur: null, mails: [], timeouts: [], engCalls: 0, local: o.from ? o.from.local : new Map(), seen: new Set([...W.done.keys()].concat(o.from ? [...o.from.seen] : [])), storage: o.storage || (o.from ? o.from.storage : new Map()) };   // local: this device's own unsynced Hub done records (kept across a reload); storage: this browser's localStorage, shared by its tabs
    D.pend = [];   // lateMark: records a running sync delivers only after this many Hub done reads
    const rows = range => /Photo shoots/.test(range) && W.shootFail ? null : /Hub done/.test(range) ? (D.pend = D.pend.filter(p => { if (--p.n > 0) return true; W.done.set(p.m.id, p.m); D.local.delete(p.m.id); D.seen.add(p.m.id); return false; }), o.hubFail ? null : [['Thread']].concat([...W.done.keys()].map(i => [i]))) : W.post({ op: 'tool', server: 'Google Sheets', name: 'get_values', input: { range } }).result.values;   // Hub done lives in W.done here
    const live = range => { const r = rows(range); return Array.isArray(r) ? r.slice(1) : []; };   // shoots and listings as the Sheet has them now (a fresh read assigns, and is the same)
    D.S = { officeMode: true, sheet: { sellers: rows('Sellers!A1:H').slice(1), get shoots() { return live("'Photo shoots'!A1:M200"); }, set shoots(v) { }, get listings() { return live('Listings!A1:J60'); }, set listings(v) { } } };
    const mkBox = h => { const ids = [...h.matchAll(/id="([^"]+)"/g)].map(m => m[1]), els = {};
      ids.forEach(id => { els['#' + id] = { id, textContent: (new RegExp('id="' + id + '"[^>]*>([^<]*)<').exec(h) || [])[1] || '', disabled: false }; });
      if (els['#ptf']) Object.assign(els['#ptf'], { to: { value: o.to == null ? 'sam@example.invalid' : o.to }, body: { value: 'Hi', defaultValue: 'Hi' } });
      if (els['#ptb']) els['#ptb'].value = 'Hi';
      return { html: h, els, isConnected: true, querySelector: s => els[s] || null }; };
    const close = () => { if (D.cur) D.cur.isConnected = false; D.cur = null; };
    const sheet = h => { close(); D.cur = mkBox(h); D.boxes.push(D.cur); };
    const eng = body => { D.engCalls++; if (body.op !== 'photoDay') throw new Error('unexpected ' + body.op);
      const run = () => { if (W.failNext) { W.failNext--; throw new Error('Engine error'); } W.writes.push(body); if (W.oldEngine) { W.post({ op: 'photoDay', code: body.code, date: body.date }); return { ok: true }; }
        const r = W.post(body); if (!r.ok) throw new Error(r.reason || 'Engine error'); return r; };   // like engine(): a not-ok answer throws its reason
      if (!o.hold) return new Promise((res, rej) => { try { res(run()); } catch (e) { rej(e); } });
      return new Promise((res, rej) => W.held.push(() => { try { res(run()); } catch (e) { rej(e); } })); };
    const timer = (fn, ms) => { if (ms >= 20e3) D.timeouts.push({ fn, ms }); else setTimeout(fn, 0); };
    D.fire = async ms => { const i = D.timeouts.findIndex(t => t.ms === ms); D.timeouts.splice(i, 1)[0].fn(); await tick(); };
    const markDone = async (m, how) => { if (o.duringIntent && /^photointent:/.test(m.id)) o.duringIntent(W);   // something changes while the intent is being recorded
 if (W.markFail && W.markFail(m.id)) { D.local.set(m.id, m); return false; }
      if (o.lateMark) { D.local.set(m.id, m); D.pend.push({ m: Object.assign({ how }, m), n: o.lateMark }); return false; }
      if (o.slowMark) { D.local.set(m.id, m); setTimeout(() => { W.done.set(m.id, m); D.local.delete(m.id); D.seen.add(m.id); }, 0); return false; }   // a sync already running: false now, in the Sheet a moment later
      W.done.set(m.id, Object.assign({ how }, m)); D.seen.add(m.id); return true; };   // true only when the Sheet confirmed it, like the real one
    D.api = new Function(...ARGS, SRC + '; return { photoTell, photoSet, photoState, photoDayWrite, photoChecked };')(
      () => [{ address: A, sellers: 'Sam and Alex Sample', code: o.noCode ? '' : CODE }].concat(W.more || []), () => ({ appt: W.appt(), status: W.status(), order: W.order() }), D.S, async range => rows(range), sheet,
      s => String(s == null ? '' : s), q => q === '#sheet' ? D.cur : null, eng, async (how) => { D.mails.push(how); if (o.mailFail && D.mails.length === 1) throw new Error(o.mailFail === true ? 'Check the address: did you mean sam@example.invalid? If sam@example.invald is right, tap again and it goes.' : o.mailFail); if (o.holdMail) await new Promise(r => W.mailHeld.push(r)); if (o.lateFail) throw new Error(o.lateFail); return {}; },
      async () => { }, () => 'now', markDone, () => new Set([...D.seen, ...D.local.keys()]), close, () => { }, t => D.toasts.push(t), { clipboard: { writeText: async () => { } } }, timer, toDate,
      (k, v) => v === undefined ? (D.storage.has(k) ? D.storage.get(k) : null) : D.storage.set(k, v), k => D.storage.delete(k), () => '');
    D.el = s => D.cur && D.cur.els[s]; D.tap = async s => { D.cur.els[s].onclick(); }; D.last = () => D.toasts.slice(-1)[0];
    D.state = () => { const s = D.api.photoState({ address: A, code: CODE }); return { told: s.told, drafted: s.drafted, cd: s.cd, needsSet: s.needsSet }; };
    D.unsure = () => D.api.photoState({ address: A, code: CODE }).unsure.length;
    return D;
  }
  const SET = 'Their portal countdown is set to Sat, Dec 12.', K0 = device(world()).api.photoState({ address: A, code: CODE }).k, TELL = 'phototell:' + K0, DRAFT = 'photodraft:' + K0;
  const keyNow = W => device(W).api.photoState({ address: A, code: CODE }).k;   // the listing and the appointment booked now

  // A1 open: no write
  { const W = world(), D = device(W); await D.api.photoTell(A);
    check('photo day A1: opening the sheet makes no engine call and writes nothing', [D.engCalls, W.writes.length, W.g()], [0, 0, '']);
    check('photo day A1: opening never claims the countdown is set', [/is set to/.test(D.cur.html), /Sending or saving this also makes sure their portal countdown shows this date\./.test(D.cur.html), !!D.el('#ptday')], [false, true, true]); }
  // A2 Send: exactly one write, confirmed date shown, the email recorded as sent
  { const W = world(), D = device(W); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    check('photo day A2: Send makes exactly one write and the Sheet shows the date', [W.writes.length, W.writes[0] && [W.writes[0].date, W.writes[0].expect], W.g()], [1, ['2026-12-12', ''], '2026-12-12']);
    check('photo day A2: Send shows the confirmed date and closes its sheet', [D.last(), D.cur], ['Sent. ' + SET, null]);
    check('photo day A2: the email is recorded as sent; nothing left to do', [W.has(TELL), W.has(DRAFT), D.state().needsSet], [true, false, false]); }
  // A3 Save to drafts: one write, and a draft is never "told"
  { const W = world(), D = device(W); await D.api.photoTell(A); await D.tap('#ptdr'); await tick();
    check('photo day A3: Save to drafts makes one write and says it is not sent yet', [W.writes.length, D.last()], [1, 'Saved to your Gmail drafts, not sent yet. ' + SET]);
    check('photo day A3: a draft is recorded as drafted, not as the sellers told', [W.has(DRAFT), W.has(TELL), W.get(DRAFT).id.indexOf(DRAFT + ':t') === 0, D.state().drafted, D.state().told], [true, false, true, true, false]);
    check('photo day A3: the listing says drafted, not told', /pst\.drafted \? ' · email drafted, not sent' : pst\.told \? ' · sellers told'/.test(html), true); }
  // A4 cancel or close, or Copy text: no write
  { const W = world(), D = device(W); await D.api.photoTell(A); await D.tap('#ptcp'); D.cur.isConnected = false; D.cur = null; await tick();
    check('photo day A4: Copy text, then close: no write', [D.engCalls, W.writes.length, W.g(), W.done.size], [0, 0, '', 0]); }
  // A5 engine failure: honest words, no "set" claim, the sheet keeps Set photo day; after a close or reload, and on another device, Set photo day is offered
  { const W = world(), D = device(W); W.failNext = 1; await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    const FAIL = 'Sent. Their portal countdown didn’t update (Engine error). Tap Set photo day to try again.';
    check('photo day A5: engine failure is said honestly, with no "set" claim', [D.last(), D.el('#ptnote').textContent, W.g()], [FAIL, FAIL, '']);
    check('photo day A5: the sheet stays open: Send and Save off, Set photo day on', [!!D.cur, D.el('#ptgo').disabled, D.el('#ptdr').disabled, D.el('#ptday').disabled], [true, true, true, false]);
    check('photo day A5: the email is recorded as sent, separately from the countdown', [W.has(TELL), D.state()], [true, { told: true, drafted: false, cd: '', needsSet: true }]);
    D.cur.isConnected = false; D.cur = null;   // closed by the backdrop
    const R = device(W);   // a reload on this device, or the Office on a second device: both start from the Sheet and Hub done
    check('photo day A5: after a close and reload, Set photo day is still offered (not the email)', R.state(), { told: true, drafted: false, cd: '', needsSet: true });
    check('photo day A5: Needs you and the listing offer Set photo day, never the email again', [/if \(ps\.needsSet\) return out\.push\([^\n]*data-act="photoset"/.test(html), /if \(ps\.told \|\| ps\.legacy\) return;/.test(html), /pst\.needsSet \? btn\('photoset', 'Set photo day'\) : pst\.told \|\| pst\.drafted \? '' : pst\.legacy \? btn\('phototell', 'Send updated details'\) : btn\('phototell'/.test(html), /a === 'photoset'\) photoSet\(x\)/.test(html)], [true, true, true, true]);
    await R.api.photoSet(A);
    check('photo day A5: the date-only sheet sends no email and says what it will do', [/no email goes out/.test(R.cur.html), /They have your photo day email/.test(R.cur.html), R.engCalls], [true, true, 0]);
    await R.tap('#psgo'); await tick();
    check('photo day A5: Set photo day from the second device writes once (the failed call wrote nothing), confirmed', [W.writes.length, W.g(), R.last(), R.cur, R.mails.length], [1, '2026-12-12', SET, null, 0]);
    check('photo day A5: nothing left to do on either device after it reloads', [device(W).state().needsSet, R.state().needsSet], [false, false]); }
  { const W = world({ oldEngine: true }), D = device(W); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    check('photo day A5: an engine without the checked op answers ok with no date: never claimed as set', [/is set to/.test(D.last()), /didn’t update/.test(D.last())], [false, true]); }
  // A6 rapid taps: one email, one write; every button off while one runs
  { const W = world(), D = device(W, { hold: true }); await D.api.photoTell(A); await D.tap('#ptgo'); await D.tap('#ptdr'); await D.tap('#ptday'); await D.tap('#ptgo'); await tick();
    check('photo day A6: while one runs, Send, Save and Set photo day are all off', [D.el('#ptgo').disabled, D.el('#ptdr').disabled, D.el('#ptday').disabled], [true, true, true]);
    await W.release();
    check('photo day A6: quick taps send once and write once', [D.mails.length, W.writes.length, W.held.length], [1, 1, 0]); }
  // A7 Gmail fails: no write, nothing recorded
  { const W = world(), D = device(W, { mailFail: true }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    const ids = [...W.done.keys()];
    check('photo day A7: Gmail refused: no write, the intent and its abort are recorded, nothing is "unsure", the buttons come back', [W.writes.length, ids.filter(i => /^photointent:/.test(i)).length, ids.filter(i => /^photoabort:/.test(i)).length, ids.includes(TELL), D.unsure(), D.last(), D.el('#ptgo').disabled, D.el('#ptgo').textContent], [0, 1, 1, false, 0, 'Not saved. Check the address: did you mean sam@example.invalid? If sam@example.invald is right, tap again and it goes.', false, 'Send']);
    await D.tap('#ptgo'); await tick();
    check('photo day A7: trying again after Gmail refused sends once and records it', [D.mails.length, W.has(TELL), W.writes.length], [2, true, 1]); }
  // A8 Set photo day first (the Copy text path), then Send: one write in all
  { const W = world(), D = device(W); await D.api.photoTell(A); await D.tap('#ptday'); await tick();
    check('photo day A8: Set photo day writes once and shows the date; the sheet stays for the email', [W.writes.length, D.last(), D.el('#ptday').textContent, !!D.cur], [1, SET, 'Photo day set', true]);
    await D.tap('#ptgo'); await tick();
    check('photo day A8: Send afterwards does not write again', [W.writes.length, D.last()], [1, 'Sent. ' + SET]); }
  // B1 overlapping sheets: A's late answer never touches sheet B
  { const W = world(), D = device(W, { hold: true }); await D.api.photoTell(A); const sheetA = D.cur; await D.tap('#ptgo'); await tick();
    D.cur.isConnected = false; D.cur = null;   // dismissed while it runs
    await D.api.photoSet(A); const sheetB = D.cur, before = JSON.stringify(Object.values(sheetB.els).map(e => [e.textContent, e.disabled]));
    W.failNext = 1; await W.release();
    check('photo day B1: A resolving after B opened leaves B open and untouched', [D.cur === sheetB, sheetB.isConnected, JSON.stringify(Object.values(sheetB.els).map(e => [e.textContent, e.disabled])) === before], [true, true, true]);
    check('photo day B1: A’s outcome still lands on A’s own sheet and in a toast', [/didn’t update/.test(sheetA.els['#ptnote'].textContent), /didn’t update/.test(D.last())], [true, true]); }
  // B2 delayed old date, then the new date (rescheduled): the late old request never overwrites the newer date
  { const W = world(), A1 = device(W, { hold: true }); await A1.api.photoTell(A); await A1.tap('#ptday'); await tick();   // asks for Dec 12, held
    W.reschedule('December 19'); const B = device(W); await B.api.photoSet(A); await B.tap('#psgo'); await tick();
    check('photo day B2: the new date (Dec 19) is written', [W.g(), B.last()], ['2026-12-19', 'Their portal countdown is set to Sat, Dec 19.']);
    await W.release();
    check('photo day B2: the late Dec 12 request is refused by the engine; the Sheet keeps Dec 19', [W.g(), /is set to/.test(A1.last()), /different day/.test(A1.last())], ['2026-12-19', false, true]); }
  // B3 same device, two requests: the newest wins, the older one claims nothing
  { const W = world(), D = device(W, { hold: true });
    const p1 = D.api.photoDayWrite(CODE, A, '2026-12-12'); await tick(); const p2 = D.api.photoDayWrite(CODE, A, '2026-12-12'); await tick();
    await W.release(); await W.release(); const [r1, r2] = await Promise.all([p1, p2]);
    check('photo day B3: the older of two requests on one device is superseded, the newer is confirmed', [r1.ok, !!r1.superseded, r2.ok], [false, true, true]); }
  // B4 reschedule while the sheet is open: the tap is refused before any engine call
  { const W = world(), D = device(W); await D.api.photoTell(A); W.reschedule('December 19'); await D.tap('#ptday'); await tick();
    check('photo day B4: a sheet for the old day writes nothing after the shoot moved', [D.engCalls, W.g(), D.last()], [0, '', 'Their portal countdown didn’t update (the shoot is booked for Sat, Dec 19 now). Tap Set photo day to try again.']); }
  // B5 no answer in time: read back, say so honestly, and Set photo day recovers it later
  { const W = world(), D = device(W, { hold: true }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    await D.fire(20e3); await tick();   // 20 seconds, no answer: the read-back goes out (held too)
    await D.fire(20e3); await tick();   // and it doesn't answer either
    check('photo day B5: no answer: no "set" claim, the sheet stays with Set photo day', [/is set to/.test(D.last()), /no answer yet/.test(D.last()), !!D.cur, D.el('#ptday').disabled], [false, true, true, false]);
    const readback = W.held.length; await W.release(); await W.release();   // the first request lands late; the read-back never writes
    check('photo day B5: the read-back request never writes', [readback, W.writes.filter(b => b.expect === b.date).length, W.g()], [2, 1, '2026-12-12']);
    const R = device(W); check('photo day B5: after a reload the Sheet decides: it took, so nothing is left to do', R.state().needsSet, false); }
  { const W = world(), D = device(W, { hold: true }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    await D.fire(20e3); await tick(); W.held.shift(); await W.release();   // the first request is lost; the read-back answers: not set
    check('photo day B5: lost request, read-back says not set: honest, and Set photo day is offered after a reload', [/no answer yet/.test(D.last()), W.g(), device(W).state().needsSet], [true, '', true]);
    const R = device(W); await R.api.photoSet(A); await R.tap('#psgo'); await tick();
    check('photo day B5: date-only recovery after the timeout writes once, confirmed', [W.g(), R.last()], ['2026-12-12', SET]); }
  // C1 a date Chris set by hand (Seller checklist Save date) is his choice: never flagged, never replaced without a fresh tap
  { const W = world(), D = device(W); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    W.post({ op: 'photoDay', code: CODE, date: '2026-12-14' }); W.done.set('photoown:' + CODE + ':2026-12-14', { id: 'photoown' });   // what Save date now does
    check('photo day C1: a hand-set date is not flagged as "not set"', device(W).state(), { told: true, drafted: false, cd: '2026-12-14', needsSet: false });
    check('photo day C1: Save date records the hand-set date and updates the local copy', /markDone\(\{ id: 'photoown:' \+ code \+ ':' \+ pd, subject: a \}[^\n]*countdownSaw\(code, pd\)/.test(html), true); }
  // C2 the countdown changed after this screen opened: the tap is refused with the date it shows now; a second, informed tap replaces it
  { const W = world(), D = device(W); await D.api.photoTell(A);
    W.post({ op: 'photoDay', code: CODE, date: '2026-12-14' });   // set elsewhere after this sheet opened
    await D.tap('#ptday'); await tick();
    check('photo day C2: refused, nothing written, says what it shows now', [W.g(), D.last()], ['2026-12-14', 'Their portal countdown didn’t update (their countdown was changed to Mon, Dec 14 since you opened this; tap again to replace it). Tap Set photo day to try again.']);
    await D.tap('#ptday'); await tick();
    check('photo day C2: the second tap, made knowing, replaces it once', [W.g(), D.last(), W.writes.length], ['2026-12-12', SET, 1]); }
  // C3 a draft is not "told": Needs you keeps a reminder with Open drafts and I sent it
  check('photo day C3: Needs you keeps a drafted email visible until it is sent', [/if \(ps\.drafted\) return out\.push\(\{[^\n]*haven’t been told until you send it from Gmail[^\n]*data-act="photosent"/.test(html), /a === 'photosent'\) \{[^\n]*markDone\(\{ id: 'phototell:' \+ photoHome\(l\) \+ ':' \+ ap/.test(html)], [true, true]);
  // C4 the claude.ai copy writes through the same rule as the engine
  { const decide = new Function(grab('photoDayDecide') + '; return photoDayDecide;')();
    check('photo day C4: the shared rule (same, stale, conflict, write)', [decide('2026-12-12', '2026-12-12', '2026-12-12', '').same, decide('', '2026-12-19', '2026-12-12', '').stale, decide('2026-12-14', '2026-12-12', '2026-12-12', '').conflict, decide('', '2026-12-12', '2026-12-12', ''), decide('', '', '2026-12-12', '').stale, decide('2026-12-12', '', '2026-12-12', '').stale], [true, true, true, null, true, true]);
    const e = grab('eng'); check('photo day C4: the claude.ai path uses it, reads back, and never answers ok without the date', [/body\.op === 'photoDay' && \(body\.expect !== undefined \|\| body\.read === true\)[\s\S]*if \(body\.read === true\) return \{ ok: true, read: true, date: cur, shoot \};[\s\S]*photoDayDecide\(cur, shoot, date, expect\)[\s\S]*if \(back !== date\) throw[\s\S]*return \{ ok: true, date: back \}/.test(e)], [true]);
    check('photo day L11: the claude.ai path finds the shoot by street and city too (never the street key alone)', [/const id = photoIdentity\(\{ address: sel\[i\]\[2\] \}, \{ sellers: sel\.slice\(1\), shoots: shs\.slice\(1\), listings: lst\.slice\(1\) \}\)/.test(e), /String\(r\[0\] \|\| ''\) === hk\(sel\[i\]\[2\]\)/.test(e)], [true, false]); }
  // C5 a hand-set date stays on Send or Save; only an explicit Set photo day replaces it
  { const W = world(); W.post({ op: 'photoDay', code: CODE, date: '2026-12-14' }); W.done.set('photoown:' + CODE + ':2026-12-14', { id: 'photoown' });
    const D = device(W); await D.api.photoTell(A);
    check('photo day C5: the sheet says the hand-set date stays', /Their portal countdown stays on Mon, Dec 14, as you set it; Set photo day changes it to this date\./.test(D.cur.html), true);
    await D.tap('#ptgo'); await tick();
    check('photo day C5: Send leaves the hand-set date and says so', [W.writes.length, W.g(), D.last(), D.cur], [0, '2026-12-14', 'Sent. Their portal countdown stays on Mon, Dec 14, as you set it.', null]);
    const E2 = device(W); await E2.api.photoTell(A);
    check('photo day C5: once told, Tell the sellers never opens the email again', [E2.cur, E2.last()], [null, 'They already have this photo day email.']);
    await E2.api.photoSet(A); await E2.tap('#psgo'); await tick();
    check('photo day C5: Set photo day replaces it when Chris asks', [W.g(), E2.last()], ['2026-12-12', SET]); }
  { const W = world(); W.done.set('photoown:' + CODE + ':', { id: 'photoown' }); W.done.set(TELL, { id: TELL });
    check('photo day C5: a date cleared by hand is his choice too: not flagged', device(W).state().needsSet, false);
    check('photo day C5: Save date records a blank as well', /markDone\(\{ id: 'photoown:' \+ code \+ ':' \+ pd, subject: a \}, pd \?/.test(html), true); }
  // C6 the engine refuses because the countdown changed between the read and the write: the next tap knows the new date and replaces it
  { const W = world(), D = device(W, { hold: true }); await D.api.photoTell(A); await D.tap('#ptday'); await tick();
    W.post({ op: 'photoDay', code: CODE, date: '2026-12-14' }); await W.release();
    check('photo day C6: refused by the engine, says what it shows now', [W.g(), /changed to Mon, Dec 14 since you opened this/.test(D.last())], ['2026-12-14', true]);
    const p = D.tap('#ptday'); await tick(); await W.release(); await p;
    check('photo day C6: the next tap replaces it', [W.g(), D.last()], ['2026-12-12', SET]); }
  // C7 I sent it records the day the draft was for, carried on the button
  check('photo day C7: I sent it records the drafted appointment, never today’s guess', [/data-act="photosent" data-a="\$\{esc\(l\.address\)\}" data-k="\$\{esc\(ps\.appt\)\}"/.test(html), /a === 'photosent'\) \{ const ap = b\.dataset\.k \|\| ''[^\n]*if \(!ap\) return toast/.test(html)], [true, true]);
  // C8 no email address, and no seller portal
  { const W = world(), D = device(W, { to: '' }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    check('photo day C8: no email address: no send, no write', [D.mails.length, D.engCalls, D.last()], [0, 0, 'Add their email, or copy the text.']); }
  { const W = world(), D = device(W, { noCode: true }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    check('photo day C8: no seller portal: no countdown line or button, no write, plain toast', [/countdown|ptday/.test(D.cur ? D.cur.html : D.boxes[0].html), D.engCalls, W.g(), D.last()], [false, 0, '', 'Sent.']); }
  // C9 the claude.ai copy writes a date the Sheet reads as that day (M/D/YYYY)
  check('photo day C9: the claude.ai path writes M/D/YYYY, not a bare ISO date', /values: \[\[\+date\.slice\(5, 7\) \+ '\/' \+ \+date\.slice\(8, 10\) \+ '\/' \+ date\.slice\(0, 4\)\]\]/.test(grab('eng')), true);
  // D1 fail closed: a cancelled, blank or moved shoot stops the email and the countdown, even between the check and the engine call
  { const W = world(), D = device(W, { hold: true }); await D.api.photoTell(A); await D.tap('#ptday'); await tick();
    W.cancel(); await W.release();
    check('photo day D1: cancelled between the Office’s check and the engine call: refused, nothing written', [W.g(), /no booked shoot/.test(D.last()), /is set to/.test(D.last())], ['', true, false]); }
  { const W = world(), D = device(W, { hold: true }); await D.api.photoTell(A); await D.tap('#ptday'); await tick();
    W.book.getSheetByName('Photo shoots').getRange(2, 12).setValue(''); await W.release();
    check('photo day D1: appointment blanked while a request waited: refused', [W.g(), /is set to/.test(D.last())], ['', false]); }
  { const W = world(), D = device(W); await D.api.photoTell(A); W.cancel(); await D.tap('#ptgo'); await tick();
    check('photo day D1: cancelled before Send: no email, no intent, no write', [D.mails.length, W.done.size, W.writes.length, D.last()], [0, 0, 0, 'The shoot isn’t booked any more, so nothing was sent.']); }
  { const W = world(), D = device(W); await D.api.photoTell(A); W.reschedule('December 19'); await D.tap('#ptdr'); await tick();
    check('photo day D1: moved before Save to drafts: no email, says the new day', [D.mails.length, W.done.size, D.last()], [0, 0, 'The shoot changed to Sat, Dec 19 at 10:00 am since this was written, so nothing was sent. Close this and open Tell the sellers again for the new details.']); }
  { const W = world(); W.cancel(); const D = device(W); await D.api.photoTell(A);
    check('photo day D1: a cancelled shoot opens nothing and offers nothing', [D.cur, D.state().needsSet, D.api.photoState({ address: A, code: CODE }).day], [null, false, '']); }
  { const W = world(), D = device(W, { hold: true }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick(); await D.fire(20e3);
    check('photo day D1: the check after no answer is a read-only query', W.held.length, 2); await W.release(); await W.release();
    check('photo day D1: ...sent with read: true', W.writes.filter(b => b.read === true).length, 1); }
  // D2 the email outcome across windows, tabs and devices
  { const W = world(), D = device(W, { holdMail: true }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    D.cur.isConnected = false; D.cur = null;   // dismissed while Gmail works
    await D.api.photoTell(A);
    check('photo day D2: reopening the same listing during a send opens nothing', [D.cur, D.last()], [null, 'This photo day email is still going out. Give it a moment.']);
    await W.mailGo();
    check('photo day D2: one email, recorded as sent', [D.mails.length, W.has(TELL)], [1, true]); }
  { const W = world(), D = device(W, { holdMail: true }); await D.api.photoTell(A); const one = D.cur; await D.api.photoTell(A); const two = D.cur;
    one.els['#ptgo'].onclick(); two.els['#ptgo'].onclick(); await tick();
    check('photo day D2: two windows on the same listing tapped together: one email', [D.mails.length, /already going out from another window/.test(D.last())], [1, true]);
    await W.mailGo(); }
  { const W = world(), store = new Map(), T1 = device(W, { holdMail: true, storage: store }), T2 = device(W, { holdMail: true, storage: store });
    await T1.api.photoTell(A); await T2.api.photoTell(A); T1.cur.els['#ptgo'].onclick(); T2.cur.els['#ptgo'].onclick(); await tick();
    check('photo day D2: two tabs in the same browser tapped together: one email', [T1.mails.length + T2.mails.length, /already going out/.test(T2.last())], [1, true]);
    await W.mailGo(); check('photo day D2: the tab lock is released after the send', [...store.keys()].length, 0); }
  { const W = world(), D = device(W); W.markFail = id => /^phototell:/.test(id);   // Gmail sent it, but the Sheet never confirmed the "sent" record
    await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    check('photo day D2: mail went, record unconfirmed: said plainly, never "send again"', [D.mails.length, /hasn’t confirmed that it went yet[^\n]*don’t send it again/.test(D.last())], [1, true]);
    W.markFail = null;
    const R = device(W, { from: D });
    check('photo day D2: a reload on the same device knows it went (its own queued record)', [R.state().told, R.unsure()], [true, 0]);
    const B = device(W);
    check('photo day D2: a second device shows "check Gmail", never the email', [B.state().told, B.unsure()], [false, 1]);
    await B.api.photoTell(A);
    check('photo day D2: ...and Tell the sellers won’t open there', [B.cur, /may still be going out/.test(B.last())], [null, true]);
    const tx = B.api.photoState({ address: A, code: CODE }).unsure[0]; await B.api.photoChecked(A, tx, 'sent');
    check('photo day D2: Chris checks Gmail and taps It went: told everywhere', [device(W).state().told, device(W).unsure()], [true, 0]); }
  { const W = world(), D = device(W); W.markFail = id => /^photointent:/.test(id);   // the start couldn't be recorded
    await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    check('photo day D2: the start not recorded: no email, said plainly, Send comes back', [D.mails.length, D.last(), D.el('#ptgo').disabled], [0, 'I couldn’t record this first, so nothing was sent. Try again in a moment.', false]);
    check('photo day D2: ...and no device is left "unsure"', [D.unsure(), device(W).unsure()], [0, 0]); }
  { const W = world(), D = device(W, { holdMail: true }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick(); await D.fire(90e3);
    check('photo day D2: Gmail never answers: no resend offered, check Gmail', [/Gmail didn’t answer/.test(D.last()), D.el('#ptgo').disabled, D.el('#ptdr').disabled, D.unsure(), device(W).unsure()], [true, true, true, 1, 1]);
    const tx = D.api.photoState({ address: A, code: CODE }).unsure[0]; await D.api.photoChecked(A, tx, 'none');
    check('photo day D2: It didn’t go is refused while the send may still be going out', [/may still be going out/.test(D.last()), D.unsure(), [...W.done.keys()].some(i => /^photonone:/.test(i))], [true, 1, false]);
    await later(16 * 60e3, () => D.api.photoChecked(A, tx, 'none'));
    check('photo day D2: ...and on this device for as long as Gmail hasn’t answered, however late', [D.unsure(), [...W.done.keys()].some(i => /^photonone:/.test(i))], [1, false]);
    W.mailHeld.length = 0; }
  check('photo day D2: Needs you shows the check-Gmail item with three answers; the listing offers no email while unsure', [/if \(ps\.unsure\.length\) \{ const fl = ps\.flight\.includes\(ps\.unsure\[0\]\); return out\.push\([^\n]*\[\['sent', 'It went'\], \['draft', 'It’s in drafts'\]\]\.concat\(fl \? \[\] : \[\['none', 'It didn’t go'\]\]\)[^\n]*data-act="photocheck"/.test(html), /sh && sh\.appt \? \(pst\.unsure\.length \? \[\['sent', 'It went'\][^\n]*data-act="photocheck"[^\n]*: !pst\.day \? '' : pst\.needsSet/.test(html), /a === 'photocheck'\) \{ b\.disabled = true; await photoChecked\(x, b\.dataset\.tx \|\| '', b\.dataset\.w\)/.test(html)], [true, true, true]);
  check('photo day D2: the intent is recorded and confirmed before Gmail is asked', /if \(!\(await photoRecord\(\{ id: 'photointent:'[\s\S]*?after = photoState\(l, await photoHubIds\(\)\)[\s\S]*?const mp = mail\(how/.test(grab('photoTell')), true);
  // E the review of round 2
  { const W = world(), Aa = device(W), Bb = device(W);   // both loaded before either sends
    await Aa.api.photoTell(A); await Aa.tap('#ptgo'); await tick();
    await Bb.api.photoTell(A); await Bb.tap('#ptgo'); await tick();
    check('photo day E1: a device with an old copy of Hub done can’t send it again (fresh read before Gmail)', [Aa.mails.length, Bb.mails.length, /already went out from another window or device/.test(Bb.last())], [1, 0, true]); }
  { const W = world(), Aa = device(W), Bb = device(W); await Aa.api.photoTell(A); await Bb.api.photoTell(A);
    Aa.cur.els['#ptgo'].onclick(); Bb.cur.els['#ptgo'].onclick(); await tick(80);
    check('photo day E2: two devices tapped at the same moment: never two emails, nothing left unsure', [Aa.mails.length + Bb.mails.length <= 1, device(W).unsure()], [true, 0]); }
  { const W = world(), D = device(W, { slowMark: true }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick(80);
    check('photo day E3: a sync already running is waited for, not taken as "not recorded"', [D.mails.length, W.has(TELL), /hasn’t confirmed/.test(D.last()), /I couldn’t record/.test(D.last())], [1, true, false, false]); }
  { const W = world(), D = device(W, { mailFail: 'connection reset' }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    const ids = [...W.done.keys()];
    check('photo day E4: an error Gmail may have sent through is "unsure", never "not saved" with Send back', [/^Gmail answered “connection reset”, so I can’t tell whether it went/.test(D.last()), ids.some(i => /^photoabort:/.test(i)), D.el('#ptgo').disabled, D.el('#ptgo').textContent, device(W).unsure()], [true, false, true, 'Not confirmed', 1]); }
  { const W = world(), D = device(W, { holdMail: true }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick(); await D.fire(90e3);
    check('photo day E5: Gmail silent past 90 seconds: unsure', device(W).unsure(), 1);
    await W.mailGo(); await tick(80);
    check('photo day E5: Gmail answers late: it is recorded as sent, nobody is left unsure', [W.has(TELL), device(W).unsure(), device(W).state().told], [true, 0, true]); }
  { const W = world(); W.book.getSheetByName('Photo shoots').getRange(2, 12).setValue('Saturday, December 12, 2026 @ 10:00 am (moved from December 5, 2026)');
    const D = device(W); await D.api.photoTell(A);
    check('photo day E6: an appointment naming two dates opens nothing, and says why', [D.cur, D.last()], [null, 'That shoot isn’t booked right now, so there’s nothing to tell them yet.']);
    check('photo day E6: Needs you says the appointment isn’t one booked day; the listing says so too', [/t: `Photo day unclear · \$\{l\.address\}`, s: `The appointment reads “/.test(html), /!pst\.day \? ' · not one clear booked day yet'/.test(html)], [true, true]); }
  { const W = world(), D = device(W, { mailFail: 'connection reset' }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    W.reschedule('December 19'); const B = device(W), tx = B.api.photoState({ address: A, code: CODE }).unsure[0];
    check('photo day E7: an unconfirmed send stays visible after the shoot moves', [B.unsure(), B.api.photoState({ address: A, code: CODE }).unsureDay[tx]], [1, '2026-12-12']);
    check('photo day E7: Needs you shows it before the date filters, so it outlives the shoot day', /if \(ps\.unsure\.length\) \{ const fl[^\n]*\n(?:[^\n]*\n){3}\s*if \(!sh \|\| !d \|\|/.test(html), true);
    await B.api.photoChecked(A, tx, 'sent');
    check('photo day E7: It went records the day that email was for', [W.has(TELL), device(W).unsure()], [true, 0]); }
  { const W = world(), D = device(W, { hubFail: true }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    check('photo day E8: Hub done can’t be read: nothing is sent', [D.mails.length, D.last()], [0, 'I couldn’t check your Sheet first, so nothing was sent. Try again in a moment.']); }
  { const W = world(), D = device(W, { lateMark: 7 }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick(200);   // another clear syncing for a while (seven reads ≈ 20 s here)
    check('photo day F1: a record that lands well after markDone said "busy" still lets the email go once', [D.mails.length, W.has(TELL), /I couldn’t record/.test(D.last()), [...W.done.keys()].some(i => /^photoabort:/.test(i))], [1, true, false, false]); }
  { const W = world(), D = device(W, { mailFail: 'connection reset' }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    W.reschedule('December 19'); const B = device(W), tx = B.api.photoState({ address: A, code: CODE }).unsure[0];
    await later(16 * 60e3, async () => { await B.api.photoChecked(A, tx, 'none'); await B.api.photoChecked(A, tx, 'sent'); });   // the second, stale button on the same send
    check('photo day F2: a stale "It went" records nothing for another day', [W.has('phototell:' + keyNow(W)), W.has(TELL), B.last(), device(W).unsure()], [false, false, 'That send isn’t waiting on you any more.', 0]); }
  { const W = world(), D = device(W, { holdMail: true, lateFail: 'Check the address: did you mean sam@example.invalid?' }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick(); await D.fire(90e3);
    check('photo day F3: Gmail silent past 90 seconds: unsure', device(W).unsure(), 1);
    await W.mailGo(); await tick(80);
    check('photo day F3: a late refusal before Gmail was asked records that nothing went; it can be sent again', [device(W).unsure(), W.has(TELL), [...W.done.keys()].some(i => /^photoabort:/.test(i))], [0, false, true]); }
  { const W = world(), D = device(W, { holdMail: true }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick(); await D.fire(90e3);
    check('photo day F4: no countdown write while Gmail is unanswered', [W.writes.length, W.g()], [0, '']);
    await W.mailGo(); await tick(80);
    check('photo day F4: a late success also sets the countdown, once, as an on-time one does', [W.has(TELL), W.writes.length, W.g(), device(W).state().needsSet], [true, 1, '2026-12-12', false]); }
  // G the review of round 3: the appointment checked fresh and in full; the send lifecycle across devices
  { const W = world(), D = device(W); await D.api.photoTell(A); W.shootFail = true; await D.tap('#ptgo'); await tick();
    check('photo day G1: the fresh shoot read fails: nothing sent, nothing recorded, never the copy on screen', [D.mails.length, W.done.size, D.last()], [0, 0, 'I couldn’t check the shoot just now, so nothing was sent. Try again in a moment.']); }
  { const W = world(), D = device(W); await D.api.photoTell(A); W.book.getSheetByName('Photo shoots').getRange(2, 12).setValue('Saturday, December 12, 2026 @ 2:00 pm'); await D.tap('#ptgo'); await tick();
    check('photo day G2: same day, new time: nothing sent, names the new time', [D.mails.length, W.done.size, D.last()], [0, 0, 'The shoot changed to Sat, Dec 12 at 2:00 pm since this was written, so nothing was sent. Close this and open Tell the sellers again for the new details.']);
    check('photo day G2: that message can’t be sent from this sheet any more (a new draft is needed)', [D.el('#ptgo').disabled, D.el('#ptdr').disabled, D.el('#ptday').disabled], [true, true, true]);
    await D.api.photoTell(A); check('photo day G2: a new sheet has the new time', /Photos Sat, Dec 12 at 2:00 pm/.test(D.cur.html), true); }
  { const W = world(), D = device(W); await D.api.photoTell(A); W.book.getSheetByName('Photo shoots').getRange(2, 4).setValue('R-2'); await D.tap('#ptgo'); await tick();
    check('photo day G2: a new Rainier order for the same slot: nothing sent', [D.mails.length, W.done.size], [0, 0]); }
  { const W = world(), D = device(W, { duringIntent: w => w.cancel() }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    const ids = [...W.done.keys()];
    check('photo day G3: cancelled while the intent was recorded: checked again right before Gmail, nothing sent', [D.mails.length, ids.some(i => /^photointent:/.test(i)), ids.some(i => /^photoabort:/.test(i)), device(W).unsure(), D.last()], [0, true, true, 0, 'The shoot isn’t booked any more, so nothing was sent.']); }
  { const W = world(), D = device(W, { duringIntent: w => w.reschedule('December 19') }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    check('photo day G3: moved while the intent was recorded: nothing sent', [D.mails.length, device(W).unsure()], [0, 0]); }
  let G4C = null;
  { const W = world(), D = device(W, { holdMail: true }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick(); await D.fire(90e3);   // the first send: Gmail hasn't answered
    const B = device(W), tx = B.api.photoState({ address: A, code: CODE }).unsure[0];
    check('photo day G4: a second device sees it in flight: It went / It’s in drafts only', [B.api.photoState({ address: A, code: CODE }).flight, /\[\['sent', 'It went'\], \['draft', 'It’s in drafts'\]\]\.concat\(pst\.flight\.includes\(pst\.unsure\[0\]\) \? \[\] : \[\['none', 'It didn’t go'\]\]\)/.test(html)], [[tx], true]);
    await B.api.photoChecked(A, tx, 'none');
    check('photo day G4: It didn’t go from the second device is refused while it may be in flight', [/may still be going out/.test(B.last()), [...W.done.keys()].some(i => /^photonone:/.test(i)), B.unsure()], [true, false, 1]);
    await B.api.photoTell(A);
    check('photo day G4: ...and it can’t send again there', [B.cur, B.mails.length], [null, 0]);
    await later(16 * 60e3, async () => { const C = device(W); await C.api.photoChecked(A, tx, 'none');   // later, Chris checked Gmail and says it didn't go
      check('photo day G4: after the window, It didn’t go is recorded for that send only', [[...W.done.keys()].filter(i => /^photonone:/.test(i)), C.unsure()], [['photonone:' + K0 + ':' + tx], 0]);
      await C.api.photoTell(A);
      check('photo day G4: a new email after that is a warned override', [/you checked Gmail and said it didn’t/.test(C.cur.html), C.el('#ptgo').textContent], [true, 'Send']);
      await C.tap('#ptgo'); await tick();
      check('photo day G4: the first tap only warns and names the risk', [C.mails.length, C.el('#ptgo').textContent, /gives them a second copy/.test(C.last())], [0, 'Send anyway', true]);
      await C.tap('#ptgo'); await tick(); check('photo day G4: the second tap sends it', [C.mails.length, W.has(TELL)], [1, true]); G4C = C; });
    await W.mailGo(); await tick(80);   // the first send's Gmail answers at last
    check('photo day G4: two emails in all: the first, and the one Chris sent anyway after the warning', D.mails.length + G4C.mails.length, 2);
    const Z = device(W);
    check('photo day G4: the late success is still recorded; nobody is offered it again', [D.mails.length + device(W).mails.length, Z.state().told, Z.unsure(), Z.api.photoState({ address: A, code: CODE }).override], [1, true, 0, []]); }
  { const W = world(), D = device(W, { holdMail: true }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick(); await D.fire(90e3);
    const B = device(W), tx = B.api.photoState({ address: A, code: CODE }).unsure[0];
    await later(16 * 60e3, () => B.api.photoChecked(A, tx, 'none'));   // said "didn't go", no resend yet
    await W.mailGo(); await tick(80);
    check('photo day G5: a late success after "didn’t go" is recorded as sent and closes the day', [W.has(TELL), device(W).state().told, device(W).unsure()], [true, true, 0]);
    const C = device(W); await C.api.photoTell(A); check('photo day G5: ...so no further resend is offered', [C.cur, C.mails.length], [null, 0]); }
  { const W = world(), D = device(W, { mailFail: 'connection reset' }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    const tx = D.api.photoState({ address: A, code: CODE }).unsure[0]; W.reschedule('December 19');
    await later(16 * 60e3, async () => { const B = device(W); await B.api.photoChecked(A, tx, 'none');
      check('photo day G6: after a reschedule, It didn’t go is recorded for the old day’s send', [W.done.has('photonone:' + K0 + ':' + tx), B.unsure()], [true, 0]);
      await B.api.photoTell(A); check('photo day G6: the new day’s email is a new message, not an override', [/Photos Sat, Dec 19/.test(B.cur.html), /said it didn’t/.test(B.cur.html)], [true, false]);
      await B.tap('#ptgo'); await tick(); check('photo day G6: it sends once for the new day', [B.mails.length, W.has('phototell:' + keyNow(W))], [1, true]);
      await B.api.photoChecked(A, tx, 'sent'); check('photo day G6: a stale answer on the old send is refused', [B.last(), W.has(TELL)], ['That send isn’t waiting on you any more.', false]); }); }
  { const W = world(), D = device(W, { holdMail: true }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick(); await D.fire(90e3);
    const B = device(W, { hubFail: true }), tx = device(W).api.photoState({ address: A, code: CODE }).unsure[0];
    await later(16 * 60e3, () => B.api.photoChecked(A, tx, 'none'));
    check('photo day G7: It didn’t go is checked against a fresh Hub done; a failed read records nothing', [/couldn’t check your Sheet/.test(B.last()), [...W.done.keys()].some(i => /^photonone:/.test(i))], [true, false]);
    W.mailHeld.length = 0; }
  { const real = Date.now, W = world(), D = device(W, { duringIntent: () => { Date.now = () => real() + 3 * 60e3; } });   // the intent took 3 minutes to record
    try { await D.api.photoTell(A); await D.tap('#ptgo'); await tick(); } finally { Date.now = real; }
    check('photo day G8: too long between the tap and Gmail: nothing sent, the abort recorded, nobody left unsure', [D.mails.length, [...W.done.keys()].some(i => /^photoabort:/.test(i)), device(W).unsure(), D.last()], [0, true, 0, 'That took too long to start, so nothing was sent. Try again.']); }
  check('photo day G8: Gmail itself must start by the deadline, checked last thing in tool(), and a late refusal means nothing went', [/if \(dl && Date\.now\(\) > dl\) throw new Error\('Too late to send it safely, so nothing went\.'\);\n  return payloadOf\(await caps\.mcp\.callTool/.test(html), /deadline: photoTxAt\(tx\) \+ PHOTO_SEND_BY/.test(html), /Too late to send it safely\)/.test(html)], [true, true, true]);
  check('photo day G9: a tx always has 5 characters after its time', /slice\(2, 7\)\.padEnd\(5, '0'\)/.test(html), true);
  { // H1 the Photo shoots tab as the Office really loads it: sheetRows drops the header, so shoots() must not drop another row
    const tabRows = [SHOOT, ['4242 practice ln', A + ', Bonney Lake, WA 98391', 'Booked', 'R-1', 'Signature', 400, '', '', '', '', '', appt('December 12')], ['100 other st', '100 Other St', 'Ordered', 'R-2', 'Signature', 400, '', '', '', '', '', '']];
    const sheetRows = new Function('rows', 'tool', 'SHEET', 'return ' + /const sheetRows = ([^\n]*);\n/.exec(html)[1])(x => x.values, async () => ({ values: tabRows }), 'P');
    const S = { sheet: { shoots: await sheetRows("'Photo shoots'!A1:L200"), listings: [[A, 'Bonney Lake (Tehaleh)']] } };
    const api = new Function('S', [grab('hk'), grab('photoUnit'), grab('photoStreet'), grab('photoCityName'), grab('photoCity'), grab('photoPage'), grab('photoHomeOf'), grab('shoots'), grab('shootFor')].join('\n') + '; return { shoots, shootFor };')(S);
    check('photo day H1: the home in Sheet row 2 (the first shoot) is found', [!!api.shootFor(A), api.shootFor(A) && api.shootFor(A).order, Object.keys(api.shoots()).length], [true, 'R-1', 2]);
    S.sheet.shoots = (await sheetRows('x')).slice(0, 1);   // a tab with only one shoot
    check('photo day H1: a tab with one shoot still has it', Object.keys(api.shoots()), ['4242 practice ln']); }
  { // M (round 7) a shoot's status, download page and photos show next to its own home only: never another home's under a shared street key (rule 9)
    const S = { sheet: {} }, api = new Function('S', [grab('hk'), grab('photoUnit'), grab('photoStreet'), grab('photoCityName'), grab('photoCity'), grab('photoPage'), grab('photoHomeOf'), grab('shoots'), grab('shootFor')].join('\n') + '; return { shootFor };')(S);
    const row = (at, m) => ['4242 practice ln', at, 'Ready', 'R-1', '', '', '', '2026-11-20', 'https://view.invalid/d/x', 3, '', '', m || ''];
    const at = (shoot, ls, a) => { S.sheet.shoots = [shoot]; S.sheet.listings = ls; return !!api.shootFor(a || A); };
    const BL = [A, 'Bonney Lake (Tehaleh)'], TAC = [A, 'Tacoma'];
    check('photo day M1: the home’s own shoot (street and city) shows', at(row(A + ', Bonney Lake, WA 98391', 'Bonney Lake'), [BL]), true);
    check('photo day M2: the same street in another city never shows next to this home', [at(row(A + ', Tacoma, WA 98402'), [BL]), at(row(A, 'Tacoma'), [BL])], [false, false]);
    check('photo day M3 (round 9): a shoot naming no city never shows, even with one listing under the key (no binding)', [at(row(A), [BL]), at(row(A), [BL, TAC]), at(row(A, 'Bonney Lake'), [BL])], [false, false, true]);
    check('photo day M4: another street under the key, or a row whose address and City disagree: not shown', [at(row('4242 Practice Ln W, Bonney Lake'), [BL]), at(row(A + ', Bonney Lake', 'Tacoma'), [BL])], [false, false]);
    check('photo day M6: a shoot row written without the direction isn’t shown as this home’s (as photo day: it may be another home’s)', at(row('4242 Practice Ln, Bonney Lake, WA 98391'), [BL]), false);
    check('photo day M8: an old Listings row under the key with no city, or another seller at the street, makes it unclear: not shown (as the seller portal)', [at(row(A + ', Bonney Lake, WA 98391'), [BL, [A, '', 1, 'Active']]), at(row(A + ', Bonney Lake, WA 98391'), [BL, [A, '', 1, 'Removed']]), (S.sheet.sellers = [['PX-OTHER01', 'Pat', A + ', Tacoma']], at(row(A + ', Bonney Lake, WA 98391'), [BL]))], [false, true, false]); S.sheet.sellers = [];
    check('photo day M9: the listing’s City column says Tacoma: a Bonney Lake shoot isn’t shown next to it (as photo day)', at(row(A + ', Bonney Lake, WA 98391'), [[A, 'Tacoma']]), false);
    check('photo day M7: a listing whose city isn’t known: not shown (as the seller portal)', at(row(A + ', Bonney Lake, WA 98391'), [[A, '']]), false);
    check('photo day M5: a listing with no city, two homes on the Listings tab under the key: not shown', at(row(A + ', Tacoma, WA 98402'), [[A, ''], TAC.concat([]), [A + ', Bonney Lake', '']]), false); }
  // I the review of round 4: confirmations decided fresh; outcomes kept per listing and per appointment
  const at2 = () => 'Saturday, December 12, 2026 @ 2:00 pm', OLD = 'phototell:4242 practice ln:2026-12-12';   // the same day, a new time; an older day-only record
  { const W = world(), A1 = device(W); await A1.api.photoTell(A);   // A's dialog is open before anything happens elsewhere
    const B = device(W, { holdMail: true }); await B.api.photoTell(A); await B.tap('#ptgo'); await tick(); await B.fire(90e3);
    const tx = device(W).api.photoState({ address: A, code: CODE }).unsure[0];
    await later(16 * 60e3, async () => { await device(W).api.photoChecked(A, tx, 'none');
      await A1.tap('#ptgo'); await tick();
      check('photo day I1: an old dialog sees the fresh "didn’t go" and asks first: nothing sent on the first tap', [A1.mails.length, A1.el('#ptgo').textContent, /gives them a second copy/.test(A1.last())], [0, 'Send anyway', true]);
      await A1.tap('#ptgo'); await tick();
      check('photo day I1: the second tap, confirming exactly that, sends it', [A1.mails.length, W.has(TELL)], [1, true]); });
    W.mailHeld.length = 0; }
  { const W = world(), D = device(W, { duringIntent: w => w.done.set(OLD, { id: OLD }) }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    const ids = [...W.done.keys()];
    check('photo day I2: an older record arriving while the intent is recorded stops the send', [D.mails.length, ids.some(i => /^photoabort:/.test(i)), device(W).unsure(), D.last()], [0, true, 0, 'Something changed while this was starting, so nothing was sent. Tap again to check it.']);
    await D.tap('#ptgo'); await tick();
    check('photo day I2: the next tap asks about it, by name', [D.mails.length, /email for Sat, Dec 12 was sent or drafted before, but not the time/.test(D.last())], [0, true]);
    await D.tap('#ptgo'); await tick(); check('photo day I2: and the one after that sends it', [D.mails.length, W.has(TELL)], [1, true]); }
  { const W = world(), A1 = device(W, { holdMail: true }); await A1.api.photoTell(A); await A1.tap('#ptgo'); await tick(); await A1.fire(90e3);
    const t1 = device(W).api.photoState({ address: A, code: CODE }).unsure[0];
    await later(16 * 60e3, async () => { await device(W).api.photoChecked(A, t1, 'none');
      const t2 = 't' + (Date.now() - 1000).toString(36) + 'zzzzz';
      const D = device(W, { duringIntent: w => { w.done.set('photointent:' + K0 + ':' + t2, {}); w.done.set('photonone:' + K0 + ':' + t2, {}); } });   // another send and its "didn't go", all while this intent was recorded
      await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
      check('photo day I2: the first tap asks about the one "didn’t go"', [D.mails.length, D.el('#ptgo').textContent], [0, 'Send anyway']);
      await D.tap('#ptgo'); await tick();
      check('photo day I2: confirmed, then another arrived while the intent was recorded: stopped', [D.mails.length, D.last()], [0, 'Something changed while this was starting, so nothing was sent. Tap again to check it.']);
      await D.tap('#ptgo'); await tick();
      check('photo day I2: ...the confirmation is asked again for the new set', [D.mails.length, /gives them a second copy/.test(D.last())], [0, true]);
      await D.tap('#ptgo'); await tick(); check('photo day I2: ...and only then sent', D.mails.length, 1); });
    W.mailHeld.length = 0; }
  for (const how of ['send', 'draft']) {
    const W = world(), D = device(W); await D.api.photoTell(A); await D.tap(how === 'send' ? '#ptgo' : '#ptdr'); await tick();
    const first = how === 'send' ? TELL : DRAFT;
    W.book.getSheetByName('Photo shoots').getRange(2, 12).setValue(at2());   // same day, 2 pm
    const B = device(W), st = B.api.photoState({ address: A, code: CODE });
    check('photo day I3: after a ' + how + ', a same-day time change is a new appointment, not "already ' + (how === 'send' ? 'told' : 'drafted') + '"', [W.has(first), st.told, st.drafted, st.prior, st.priorDraft, st.appt], [true, false, false, how === 'send', how === 'draft', '2026-12-12@200pm']);
    check('photo day I3: Needs you says the time changed', /t: ps\.prior \|\| ps\.priorOld \? `Photo time changed · \$\{l\.address\}`/.test(html), true);
    await B.api.photoTell(A);
    if (how === 'send') check('photo day I3: after a send, the message is a correction with the new time', [/Quick update, your photos are now scheduled for Sat, Dec 12 at 2:00 pm\./.test(B.cur.html), /They were sent an earlier time; this sends the new one\./.test(B.cur.html)], [true, true]);
    else check('photo day I3: after an unsent draft, a fresh message (never “update”), and a note about the old draft', [/Your photos are scheduled for Sat, Dec 12 at 2:00 pm\./.test(B.cur.html), /Quick update/.test(B.cur.html), /An earlier draft with the old time may still be in your Gmail drafts/.test(B.cur.html)], [true, false, true]);
    await B.tap(how === 'send' ? '#ptgo' : '#ptdr'); await tick();
    check('photo day I3: it goes once, on the first tap, recorded for the new appointment', [B.mails.length, W.has((how === 'send' ? 'phototell:' : 'photodraft:') + keyNow(W)), device(W).api.photoState({ address: A, code: CODE })[how === 'send' ? 'told' : 'drafted']], [1, true, true]);
    await device(W).api.photoTell(A); check('photo day I3: and isn’t offered a third time', [device(W).cur], [null]); }
  { const W = world(); W.done.set(OLD, { id: OLD }); const D = device(W), st = D.api.photoState({ address: A, code: CODE });
    check('photo day I4: an older day-only record: treated as told that day, nothing offered unasked', [st.legacy, st.told, st.confirm, /if \(ps\.told \|\| ps\.legacy\) return;/.test(html)], [true, false, 'older:2026-12-12', true]);
    check('photo day I4: the listing says so and offers an update, never a silent resend', /pst\.legacy \? ' · email sent or drafted before \(time not recorded\)'/.test(html) && /pst\.legacy \? btn\('phototell', 'Send updated details'\)/.test(html), true);
    await D.api.photoTell(A); check('photo day I4: the sheet says the time isn’t known, and never claims they were told (it may have been a draft)', [/was sent or drafted before, but my records don’t say what time/.test(D.cur.html), /Quick update/.test(D.cur.html)], [true, false]);
    check('photo day I4: Needs you and Set photo day word it as sent or drafted, not told', [/: ps\.drafted \? 'Your photo day email is in your Gmail drafts, not sent yet' : 'A photo day email for this day was sent or drafted before'/.test(html), /: st\.legacy \? 'A photo day email for this day was sent or drafted before' : 'No photo day email yet'/.test(html)], [true, true]);
    await D.tap('#ptgo'); await tick(); check('photo day I4: the first tap asks', [D.mails.length, /but not the time/.test(D.last())], [0, true]);
    await D.tap('#ptgo'); await tick(); check('photo day I4: the second sends, recorded for this appointment', [D.mails.length, W.has(TELL), device(W).state().told], [1, true, true]); }
  { const W = world(), D = device(W); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    const other = D.api.photoState({ address: A, code: 'PX-OTHER01' });   // another listing with the same street key
    check('photo day I5: an outcome belongs to its own listing, not every listing sharing the street key', [W.has(TELL), other.told, other.prior, other.home !== D.api.photoState({ address: A, code: CODE }).home], [true, false, false, true]);
    check('photo day I5: no record uses the short street key any more', [...W.done.keys()].some(i => /4242 practice ln/.test(i)), false); }
  { const W = world(), N = device(W, { noCode: true }); await N.api.photoTell(A); await N.tap('#ptgo'); await tick();   // sent before the listing had a code
    const C = device(W), st = C.api.photoState({ address: A, code: CODE });   // launched since: it has its code now
    check('photo day I6: a code added after the send keeps what was recorded under the address', [N.mails.length, [...W.done.keys()].some(i => /^phototell:addr-4242-practice-ln-e:/.test(i)), st.told, st.home], [1, true, true, 'code-' + CODE]);
    await C.api.photoTell(A); check('photo day I6: ...so nothing offers it again', [C.cur, C.mails.length], [null, 0]); }
  { const W = world(), D = device(W); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    W.book.getSheetByName('Photo shoots').getRange(2, 12).setValue('Sat Dec 12, 2026 10:00 AM'); W.book.getSheetByName('Photo shoots').getRange(2, 4).setValue('R-9');
    const st = device(W).api.photoState({ address: A, code: CODE });
    check('photo day I7: the same time reworded, with a new order number, is the same appointment: still told', [st.appt, st.told, st.prior], ['2026-12-12@1000am', true, false]); }
  { const W = world(); W.done.set(OLD, { id: OLD });
    const A1 = device(W, { holdMail: true }); await A1.api.photoTell(A); await A1.tap('#ptgo'); await tick(); await A1.tap('#ptgo'); await tick(); await A1.fire(90e3);
    const tx = device(W).api.photoState({ address: A, code: CODE }).unsure[0];
    await later(16 * 60e3, async () => { await device(W).api.photoChecked(A, tx, 'none'); const D = device(W); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
      check('photo day I8: both reasons at once: the one warning names both', [D.mails.length, /gives them a second copy/.test(D.last()), /was sent or drafted before, but not the time/.test(D.last()), D.api.photoState({ address: A, code: CODE }).confirm], [0, true, true, 'none:' + tx + ',older:2026-12-12']); });
    W.mailHeld.length = 0; }
  { const W = world(); W.done.set('phototell:4242 practice ln:2026-12-05', {}); const D = device(W), st = D.api.photoState({ address: A, code: CODE });   // an older record for another day
    check('photo day I9: an older record for another day: a changed day, never "Quick update" (it may have been a draft)', [st.priorOld, st.prior, st.legacy, st.told, /t: ps\.prior \|\| ps\.priorOld \? `Photo time changed/.test(html)], [true, false, false, false, true]);
    await D.api.photoTell(A); check('photo day I9: the sheet says so plainly', [/A photo day email for an earlier day was sent or drafted before; this one gives them the new day\./.test(D.cur.html), /Quick update/.test(D.cur.html)], [true, false]); }
  { const W = world(), D = device(W); W.book.getSheetByName('Photo shoots').getRange(2, 12).setValue('Saturday, December 12, 2026 @ 10 am');
    const a1 = D.api.photoState({ address: A, code: CODE }).appt; W.book.getSheetByName('Photo shoots').getRange(2, 12).setValue('Saturday, December 12, 2026 @ 10 AM (2 hrs)');
    check('photo day I10: a time without minutes is read as a time, so rewording keeps the appointment', [a1, device(W).api.photoState({ address: A, code: CODE }).appt], ['2026-12-12@1000am', '2026-12-12@1000am']); }
  // J the review of round 5: whose shoot it is, by the whole address (never the street key alone)
  const B2 = '4242 Practice Ln W', addB = W => { W.book.getSheetByName('Listings').appendRow([B2, 'Tacoma', 500000, 'Active', 'Pat Other', '', '', 'PX-OTHER01', '', '']);
    W.book.getSheetByName('Sellers').appendRow(['PX-OTHER01', 'Pat Other', B2, '', '', 'Preparing', '', '', 'pat@example.invalid', '']); W.more = [{ address: B2, sellers: 'Pat Other', code: 'PX-OTHER01' }]; };
  { const W = world(); W.book.getSheetByName('Photo shoots').getRange(2, 2).setValue(B2);   // the only shoot under the key is the other home's
    const D = device(W), st = D.api.photoState({ address: A, code: CODE }); await D.api.photoTell(A);
    check('photo day J1: listing A, a shoot for B under the shared key: blocked, says why, opens nothing', [st.day, st.blocked.indexOf('A photo shoot under this street address is for “4242 Practice Ln W”') === 0, D.cur, D.last() === st.blocked, D.engCalls], ['', true, null, true, 0]); }
  { const W = world(); addB(W); const D = device(W);   // B is a real listing with its own seller; the shoot row is A's
    const sa = D.api.photoState({ address: A, code: CODE }), sb = D.api.photoState({ address: B2, code: 'PX-OTHER01' });
    check('photo day J2: two listings share the street key: both blocked, in both directions', [sa.day, sb.day, /^4242 Practice Ln W, Tacoma shares this street address/.test(sa.blocked), /^4242 Practice Ln E, Bonney Lake \(Tehaleh\) shares this street address/.test(sb.blocked)], ['', '', true, true]);
    await D.api.photoTell(B2); check('photo day J2: B is never offered A’s appointment', [D.cur, D.mails.length, D.engCalls], [null, 0, 0]);
    await D.api.photoSet(A); check('photo day J2: Set photo day is refused too, with no engine call', [D.cur, D.engCalls], [null, 0]);
    const r = await D.api.photoDayWrite(CODE, A, '2026-12-12', ''); check('photo day J2: the countdown write refuses it before the engine', [r.ok, r.stale, D.engCalls, W.g()], [false, true, 0, '']); }
  { const W = world(); const sh = W.book.getSheetByName('Photo shoots'), mine = sh.getDataRange().getValues()[1]; sh.getRange(2, 2).setValue(B2); sh.appendRow(mine);   // an older row for B, then A's
    const st = device(W).api.photoState({ address: A, code: CODE });
    check('photo day J3: an older shoot row for another address under the key: blocked', [st.day, /is for “4242 Practice Ln W”/.test(st.blocked)], ['', true]); }
  { const W = world(); W.more = [{ address: '4242 Practice Ln E Unit 9', sellers: 'Lee', code: 'PX-UNIT9' }]; const D = device(W);
    await D.api.photoTell('9999 Nowhere Rd'); check('photo day J4: a listing that can’t be found: nothing opens', [D.cur, D.last()], [null, 'I can’t find that listing, so there’s nothing to send.']);
    const st = D.api.photoState(W.more[0]); await D.api.photoTell(W.more[0].address);
    check('photo day J4: a listing not on the Listings tab: blocked, never matched by its street key', [st.day, /^I can’t find this listing on your Listings tab/.test(st.blocked), D.cur], ['', true, null]); }
  { const W = world(), D = device(W); await D.api.photoTell(A); addB(W); await D.tap('#ptgo'); await tick();
    check('photo day J5: another home with the same street key appears while the sheet is open: nothing sent, the sheet stops', [D.mails.length, W.done.size, /shares this street address/.test(D.last()), D.el('#ptgo').disabled], [0, 0, true, true]); }
  { const W = world(), D = device(W, { duringIntent: w => addB(w) }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();
    check('photo day J5: ...or while the intent is recorded: checked again before Gmail, nothing sent, abort recorded', [D.mails.length, [...W.done.keys()].some(i => /^photoabort:/.test(i)), device(W).unsure()], [0, true, 0]); }
  // K moving back to an earlier time: what the sellers' latest email says decides, not whether a time was ever sent
  { const W = world(), D = device(W); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();   // 10 am sent
    await later(60e3, async () => { W.book.getSheetByName('Photo shoots').getRange(2, 12).setValue(at2()); const B = device(W); await B.api.photoTell(A); await B.tap('#ptgo'); await tick();   // moved to 2 pm, correction sent
      check('photo day K1: A→B: the correction for 2 pm goes', [B.mails.length, B.api.photoState({ address: A, code: CODE }).told], [1, true]); });
    await later(120e3, async () => { W.reschedule('December 12'); const C = device(W), st = C.api.photoState({ address: A, code: CODE });   // and back to 10 am
      check('photo day K1: B→A after a sent correction: their latest email says 2 pm, so 10 am is due again, as a correction', [st.appt, st.told, st.prior, st.confirm], ['2026-12-12@1000am', false, true, '']);
      await C.api.photoTell(A); check('photo day K1: ...worded as an update with 10 am', /Quick update, your photos are now scheduled for Sat, Dec 12 at 10:00 am\./.test(((C.cur || {}).html || '')), true);
      if (C.cur) await C.tap('#ptgo'); await tick(); check('photo day K1: ...sent on one tap, never on its own', [C.mails.length, device(W).api.photoState({ address: A, code: CODE }).told], [1, true]);
      const Z = device(W); await Z.api.photoTell(A); check('photo day K1: and not offered again while 10 am stands', [Z.cur, Z.mails.length], [null, 0]); }); }
  { const W = world(), D = device(W); await D.api.photoTell(A); await D.tap('#ptdr'); await tick();   // 10 am drafted
    await later(60e3, async () => { W.book.getSheetByName('Photo shoots').getRange(2, 12).setValue(at2()); const B = device(W); await B.api.photoTell(A); await B.tap('#ptdr'); await tick(); });   // 2 pm drafted
    await later(120e3, async () => { W.reschedule('December 12'); const C = device(W), st = C.api.photoState({ address: A, code: CODE });
      check('photo day K2: A→B→A after drafts: the newest draft says 2 pm, so 10 am isn’t "already drafted"', [st.drafted, st.told, st.priorDraft, st.prior], [false, false, true, false]);
      await C.api.photoTell(A); check('photo day K2: a fresh message (never "update"), with a note about the 2 pm draft', [/Your photos are scheduled for Sat, Dec 12 at 10:00 am\./.test(((C.cur || {}).html || '')), /Quick update/.test(((C.cur || {}).html || '')), /An earlier draft with the old time/.test(((C.cur || {}).html || ''))], [true, false, true]);
      if (C.cur) await C.tap('#ptdr'); await tick(); check('photo day K2: saved once; now drafted for 10 am', [C.mails.length, device(W).api.photoState({ address: A, code: CODE }).drafted], [1, true]); }); }
  { const W = world(), D = device(W, { mailFail: 'connection reset' }); await D.api.photoTell(A); await D.tap('#ptgo'); await tick();   // unsure for 10 am
    W.book.getSheetByName('Photo shoots').getRange(2, 12).setValue(at2()); W.reschedule('December 12');
    const st = device(W).api.photoState({ address: A, code: CODE });
    check('photo day K3: an uncertain send survives the time moving away and back, and still blocks a new email', [st.unsure.length, st.told], [1, false]); }
  // review of round 5
  { const op = new Function(grab('photoUnit') + grab('photoStreet') + '; return photoStreet')(), Eg = require('../practice/gas_sim').loadEngine({ books: { P: new (require('../practice/gas_sim').Book)('P', require('../practice/fixture').data()) }, props: { SHEET_ID: 'P' }, me: 'a@practice.invalid' });
    const xs = ['100 Main St, Unit 1, Tacoma, WA 98402', '100 Main St, Unit 2', '100 Main Street #2', '100 Main St, Miami, FL 33101', '100 Main St, 2nd Floor', '100 Main St, 3rd Floor', '100 Main St, Fl 2', '4242 Practice Lane East, Bonney Lake', '12 N 5th Ave, Apt B', '12 North 5th Avenue Apt B', '', null];
    check('photo day J6: the Office reads a street address exactly as the engine does (units after a comma kept)', xs.map(op), xs.map(x => Eg.call('photoStreet_', x)));
    check('photo day J6: two condos at one street address differ; a state isn’t a floor', [op(xs[0]) === op(xs[1]), op(xs[1]) === op(xs[2]), op(xs[3]), op(xs[4]) === op(xs[5]), op(xs[6])], [false, true, '100 main st', false, '100 main st fl 2']); }
  { const W = world(); W.book.getSheetByName('Photo shoots').getRange(2, 2).setValue(A + ', Unit 2, Bonney Lake, WA 98391');
    const st = device(W).api.photoState({ address: A, code: CODE });
    check('photo day J6: a shoot for a unit at this street address isn’t this home’s', [st.day, /is for “4242 Practice Ln E, Unit 2/.test(st.blocked)], ['', true]); }
  check('photo day J7: Needs you flags a blocked shoot only while it is still coming up, and the listing shows why instead of the other home’s time', [/!\/ready\|deliver\|cancel\/i\.test\(kr\[2\] \|\| ''\) && \(!kd \|\| kd >= new Date\(\)\.toLocaleDateString\('en-CA'\)\)\) return out\.push\(\{ ico: I\.alert \|\| I\.doc, t: `Photo day needs a look/.test(html), /sh && sh\.appt && pst\.blocked \? 'Photo day needs a look · ' \+ esc\(pst\.blocked\)/.test(html)], [true, true]);
  { const W = world(); W.done.set(OLD, { id: OLD }); W.reschedule('December 19');
    const D = device(W); await D.api.photoTell(A); if (D.cur) await D.tap('#ptdr'); await tick();   // an old day-only record for Dec 12, then a draft for Dec 19
    check('photo day K4: the newer draft is saved', [D.mails.length, device(W).api.photoState({ address: A, code: CODE }).drafted], [1, true]);
    await later(60e3, async () => { W.reschedule('December 12'); const st = device(W).api.photoState({ address: A, code: CODE });
      check('photo day K4: back to the old record’s day after a newer draft: the old record still counts (Chris confirms first)', [st.legacy, st.confirm, st.told], [true, 'older:2026-12-12', false]); }); }
  // L round 6: the city tells two homes on one street apart; a city that differs or isn't known never matches
  const setShoot = (W, v) => W.book.getSheetByName('Photo shoots').getRange(2, 2).setValue(v);
  { const W = world(); W.book.getSheetByName('Listings').appendRow([A, 'Tacoma', 500000, 'Active', 'Pat Other', '', '', 'PX-OTHER01', '', '']);
    W.book.getSheetByName('Sellers').appendRow(['PX-OTHER01', 'Pat Other', A, '', '', 'Preparing', '', '', 'pat@example.invalid', '']);
    const D = device(W), st = D.api.photoState({ address: A, code: CODE }), so = D.api.photoState({ address: A, code: 'PX-OTHER01' });
    check('photo day L1: two homes, same street and number, different cities: both blocked', [st.day, so.day, /shares this street address/.test(st.blocked), /shares this street address/.test(so.blocked)], ['', '', true, true]);
    await D.api.photoTell(A); const r = await D.api.photoDayWrite(CODE, A, '2026-12-12', '');
    check('photo day L1: nothing opens, and the countdown write is refused before the engine', [D.cur, D.mails.length, r.ok, D.engCalls, W.g()], [null, 0, false, 0, '']); }
  { const W = world(); setShoot(W, A + ', Tacoma, WA 98402'); const D = device(W), st = D.api.photoState({ address: A, code: CODE }); await D.api.photoTell(A);
    check('photo day L2: one listing, a booking that names another city: blocked', [st.day, /^Rainier has a photo shoot here for “4242 Practice Ln E, Tacoma, WA 98402”, but your Listings tab says Bonney Lake/.test(st.blocked), D.cur, D.engCalls], ['', true, null, 0]); }
  { const W = world(); setShoot(W, A); W.book.getSheetByName('Photo shoots').getRange(2, 13).setValue(''); const D = device(W), st = D.api.photoState({ address: A, code: CODE }); await D.api.photoTell(A);
    check('photo day L3: a booking that names no city: blocked, and says how to fix it', [st.day, /^Rainier’s booking email for “4242 Practice Ln E” doesn’t say which city it’s in.*type Bonney Lake in the City column of its row on the Photo shoots tab\./.test(st.blocked), D.cur], ['', true, null]); }
  { const W = world(); W.book.getSheetByName('Listings').getRange(2, 2).setValue(''); const st = device(W).api.photoState({ address: A, code: CODE });
    check('photo day L4: a listing with no city: blocked', [st.day, /I can’t tell which city/.test(st.blocked)], ['', true]); }
  { const W = world(); W.book.getSheetByName('Listings').getRange(2, 1).setValue(A + ', Tacoma, WA 98402'); setShoot(W, A + ', Tacoma, WA 98402'); const st = device(W).api.photoState({ address: A + ', Tacoma, WA 98402', code: CODE });
    check('photo day L5: a listing whose address and city column disagree: blocked, never the friendlier one', [st.day, !!st.blocked], ['', true]); }
  { const W = world(); W.book.getSheetByName('Sellers').getRange(2, 3).setValue(A + ', Tacoma'); const st = device(W).api.photoState({ address: A, code: CODE });
    check('photo day L5: a seller row naming another city than its listing: blocked', [st.day, !!st.blocked], ['', true]); }
  { const W = world(), D = device(W); await D.api.photoTell(A); setShoot(W, A + ', Tacoma, WA 98402'); await D.tap('#ptgo'); await tick();
    check('photo day L6: the booking’s city changes while the sheet is open: nothing sent', [D.mails.length, [...W.done.keys()].some(i => /^phototell:/.test(i))], [0, false]); }
  { const op = new Function(grab('photoUnit') + grab('photoCityName') + grab('photoCity') + '; return photoCity')(), opn = new Function(grab('photoCityName') + '; return photoCityName')();
    const Eg = require('../practice/gas_sim').loadEngine({ books: { P: new (require('../practice/gas_sim').Book)('P', require('../practice/fixture').data()) }, props: { SHEET_ID: 'P' }, me: 'a@practice.invalid' });
    const xs = ['4242 Practice Ln E, Bonney Lake, WA 98391', '100 Main St, Bldg 2, Tacoma', '123 Pine Rd, Lot 5, Graham, WA 98338', '100 Main St, 2nd Floor, Tacoma', '100 Main St, Unit 2, Tacoma WA 98402', '100 Main St, WA 98402', '100 Main St', '12 N 5th Ave, Apt B, Gig Harbor', '', null], ys = ['Bonney Lake (Tehaleh)', 'Tacoma, WA', 'bonney  lake', '', null];
    check('photo day L7: the Office reads a city exactly as the engine does', [xs.map(op), ys.map(opn)], [xs.map(x => Eg.call('photoCity_', x)), ys.map(y => Eg.call('photoCityName_', y))]);
    check('photo day L7: cities read as expected', [op(xs[0]), op(xs[1]), op(xs[2]), op(xs[3]), op(xs[5]), op(xs[6]), opn(ys[0])], ['bonney lake', 'tacoma', 'graham', 'tacoma', '', '', 'bonney lake']); }
  // review of round 6: ordinary homes still match, and the warnings name the right home
  { const W = world(); W.book.getSheetByName('Listings').getRange(2, 8).setValue(''); const st = device(W).api.photoState({ address: A, code: '' });
    check('photo day L8: a listing with no portal code: its seller is bound by the listing page', [st.day, st.blocked], ['2026-12-12', '']); }
  { const W = world(); W.book.getSheetByName('Sellers').appendRow(['OLD-CODE1', 'Old Owners', A, '', '', 'Closed', '', '2025-03-01', '', '']);
    W.book.getSheetByName('Listings').appendRow([A, '', 600000, 'Removed', '', '', '', '', '', '']);
    const D = device(W); check('photo day L8: an old closed seller and a removed listing with no city: not other homes', D.api.photoState({ address: A, code: CODE }).day, '2026-12-12');
    W.book.getSheetByName('Sellers').appendRow(['OLD-CODE2', 'Someone', A, '', '', 'Preparing', '', '', '', '']);
    check('photo day L8: an open seller row with no city and no listing: blocked', /I can’t tell which city “4242 Practice Ln E” is in/.test(device(W).api.photoState({ address: A, code: CODE }).blocked), true); }
  { const W = world(); W.book.getSheetByName('Listings').appendRow([A, 'Tacoma', 500000, 'Active', 'Pat Other', '', '', 'PX-OTHER01', '', '']);
    const so = device(W).api.photoState({ address: A, code: 'PX-OTHER01', city: 'Tacoma' });
    check('photo day L9: on the second home at this street, the warning names the first, never itself', /^4242 Practice Ln E, Bonney Lake \(Tehaleh\) shares this street address/.test(so.blocked), true); }
  { const W = world(); W.book.getSheetByName('Sellers').appendRow(['OLD-CODE3', 'Old Owners', A, '', '', 'Listed', '', '2025-03-01', '', '']);
    check('photo day L10: a seller row with a Closed on date (and no city): not another home, as in the engine', device(W).api.photoState({ address: A, code: CODE }).day, '2026-12-12'); }
  { const W = world(), L = W.book.getSheetByName('Listings'), v = L.getDataRange().getValues(); L.getRange(2, 1, 1, 10).setValues([[A, '', 1, 'Removed', '', '', '', '', '', '']]); L.appendRow(v[1]);
    const st = device(W).api.photoState({ address: A, code: CODE });
    check('photo day L10: an old removed row with no city above the listing: still this home', st.day, '2026-12-12');
    W.book.getSheetByName('Photo shoots').getRange(2, 2).setValue(A + ', Tacoma, WA 98402');
    check('photo day L10: ...and the other-city warning names the listing’s own city', /but your Listings tab says Bonney Lake,/.test(device(W).api.photoState({ address: A, code: CODE }).blocked), true);
    L.getRange(L.getLastRow(), 4).setValue('Removed'); L.getRange(L.getLastRow(), 2).setValue(''); W.book.getSheetByName('Sellers').getRange(2, 3).setValue('1 Other St');
    const z = device(W).api.photoState({ address: A, code: CODE }).blocked; check('photo day L10: only removed rows with no city: says it can’t match, never crashes', /I can’t match this listing to one home/.test(z), true); }
  check('photo day F5: a cancelled shoot says cancelled, not unclear', /\/cancel\/i\.test\(sh\.status \|\| ''\) \? ' · cancelled' : !pst\.day/.test(html), true);
  check('photo day: photoTell has no engine call before the tap handlers', /eng\(|photoDayWrite\(/.test(grab('photoTell').split('const setDay = ')[0]), false);
  check('photo day: the Office loads the Sellers tab (A to H, no emails) with the Sheet', /sellers: 'Sellers!A1:H'/.test(html), true);
})();
{ const day = new Function(grab('shootDate') + grab('bookedDay') + ' return bookedDay;')(), at = w => day({ status: 'Booked', appt: w + ' @ 10:00 am' });   // round 14: the Office reads a booked day exactly as the engine's photoDayReal_
  check('round 14: the Office’s booked day is a real calendar day only (never "Bogusmonth", February 30 or April 31 rolled over)', ['Saturday, December 12, 2026', 'Monday, February 29, 2028', 'Thu, Dec 31, 2026', 'Saturday, Bogusmonth 12, 2026', 'Monday, February 30, 2026', 'Friday, April 31, 2026', 'Sunday, February 29, 2026', 'Ju 4, 2026'].map(at), ['2026-12-12', '2028-02-29', '2026-12-31', '', '', '', '', '']); }
Promise.all([inboxTests, clearTests, recordTests, photoDayTests]).then(() => {
if (fails.length) { console.log('Office logic: ' + fails.length + ' failed'); fails.forEach(f => console.log('  ' + f)); process.exit(1); }
console.log('Office logic: all ' + checks + ' passed');
});
