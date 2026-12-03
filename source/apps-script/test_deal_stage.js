// Deal stage only moves on positive evidence (Chris, Dec 2, 2026). Runs the real engine (Code.gs) on a practice Sheet.
// node source/apps-script/test_deal_stage.js
'use strict';
const path = require('path'), fs = require('fs'), os = require('os'), cp = require('child_process');
const { loadEngine, Book } = require('../practice/gas_sim'), F = require('../practice/fixture');
let pass = 0, fail = 0; const t = (ok, what) => { if (ok) pass++; else { fail++; console.log('FAIL: ' + what); } };
const OFFER_AT = '2026-11-30 10:15';
function world(edit) {
  const d = F.data(); d.Offers[1][0] = OFFER_AT; if (edit) edit(d);
  const books = { P: new Book('P', d) }, E = loadEngine({ books, props: { SHEET_ID: 'P' } });
  return { E, b: books.P, d };
}
const tab = (w, n) => (w.b.getSheetByName(n) ? w.b.getSheetByName(n).getDataRange().getValues() : []);
function after(w, change) {   // the engine's 15-minute pass before and after a change
  w.E.call('ripple_'); change(w); w.E.cache.clear(); w.E.call('ripple_'); try { w.E.call('watch_'); } catch (e) { }
  const sellers = tab(w, 'Sellers').filter(r => r[0] === F.CODE)[0], listing = tab(w, 'Listings').filter(r => r[0] === F.HOME)[0];
  return { pub: w.E.get({ api: 'status', page: F.PAGE }).label || '', seller: sellers[5], listing: listing[3],
    timeline: tab(w, 'Seller timeline').filter(r => r[1] === F.HOME).map(r => r[2]), notices: tab(w, 'Follower notices').length,
    todo: tab(w, 'To do').slice(1).map(r => r[1] + ':' + r[3]), portal: w.E.get({ api: 'seller', code: F.CODE }).status };
}
const contract = o => o.pub === 'Under contract' || /pending/i.test(o.seller) || /pending/i.test(o.listing) || o.timeline.indexOf('Mutual acceptance') >= 0 || o.notices > 1 || o.todo.some(x => /^social:Under contract|^marketing:Pending package/.test(x)) || /pending/i.test(o.portal);
const setOffer = st => w => w.b.getSheetByName('Offers').getRange(2, 10).setValue(st);
const key = (price) => ({ keyAt: price || 0 });   // resolved when written: the engine's key for the practice offer (optionally at another price)
const offerRow = (w, who) => tab(w, 'Offers').slice(1).filter(r => who ? r[2] === who : r[1] === F.HOME)[0];
const keyOf = (w, price) => { const r = offerRow(w).slice(); if (price) r[5] = price; return w.E.call('offerKey_', r); };
const seenJSON = r => JSON.stringify({ b: r[2], a: r[3] == null ? '' : r[3], p: r[5], w: r[0], f: r[6], e: r[7], c: r[8], d: r[13], i: r[14], m: r[12], s: r[15] == null ? '' : r[15], t: r[16] == null ? '' : r[16] });   // every reviewed term, as the Office and Desk write it
const CHECKER = { 'Paperwork checked': 'Paperwork clerk', 'Independent audit': 'Auditor' };
const evidence = (ev, o) => w => { const sh = w.b.getSheetByName('Mutual acceptance') || w.b.insertSheet('Mutual acceptance');
  if (!sh.getLastRow()) sh.appendRow(['When', 'Home', 'Offer', 'Evidence', 'Evidence link', 'Confirmed by', 'Status', 'Note', 'Seen']);
  const off = o && 'offer' in o ? (o.offer && typeof o.offer === 'object' ? keyOf(w, o.offer.keyAt) : o.offer) : '';
  const seen = o && 'seen' in o ? (/^Second buyers\|/.test(o.seen) ? seenJSON(offerRow(w, 'Second buyers')) : o.seen) : seenJSON(offerRow(w));   // what the writer saw: the exact offer, every term
  sh.appendRow([(o && o.when) || new Date(), F.HOME, off, ev, o && 'link' in o ? o.link : 'https://mail.google.com/mail/#all/practice', o && 'by' in o ? o.by : (CHECKER[ev] || 'Chris'), (o && o.st) || 'Confirmed', '', seen]); };

// 1. free text never moves anything clients see
['Accepted - waiting on seller initials', 'Mutual acceptance NOT confirmed', 'Mutual acceptance not confirmed', 'Pending review', 'Under contract?', 'accepted pending initials', 'Not accepted', 'Received'].forEach(st => {
  const o = after(world(), setOffer(st)); t(!contract(o), 'free-text offer status "' + st + '" moved the home to under contract: ' + JSON.stringify(o)); });
['Pending', 'Mutual acceptance not confirmed', 'Under contract (unverified)'].forEach(st => {
  const o = after(world(), w => w.b.getSheetByName('Deals').appendRow([new Date(), F.HOME, 'Listing', st, 640000, '', '', '', '', ''])); t(!contract(o), 'Deals status "' + st + '" moved the home: ' + JSON.stringify(o)); });
// 2. "Accepted" alone starts the internal paperwork check, nothing client-facing
{ const o = after(world(), setOffer('Accepted')); t(!contract(o), 'Accepted without evidence moved the home: ' + JSON.stringify(o)); t(o.todo.some(x => x === 'tc:Mutual acceptance'), 'an accepted offer should still start the internal paperwork check (tc row)'); }
// 3. Chris's own confirmation (Office tap) for this offer moves everything; a row saying his sent email confirms it is brought to him (Chris, Dec 2, 2026)
['Broker confirmed in Office'].forEach(ev => {
  const o = after(world(), w => { setOffer('Accepted')(w); evidence(ev)(w); });
  t(o.pub === 'Under contract', ev + ': public page shows Under contract'); t(/pending/i.test(o.seller) && /pending/i.test(o.portal), ev + ': seller portal moves to Pending');
  t(/pending/i.test(o.listing), ev + ': Listings shows Pending'); t(o.timeline.indexOf('Mutual acceptance') >= 0, ev + ': seller timeline gets Mutual acceptance');
  t(o.todo.some(x => x === 'social:Under contract') && o.todo.some(x => x === 'marketing:Pending package'), ev + ': under-contract posts and package are queued for Chris'); });
// 4. evidence that doesn't fully match is not evidence
[['a different offer revision (countered price)', { offer: key(650000) }], ['the key of the right offer but written by hand with the wrong price format', { offer: '4242 practice ln|2026-11-30 10:15|64000000' }], ['no link to the email or document', { link: '' }], ['no one named as confirming', { by: '' }], ['status Proposed, not Confirmed', { st: 'Proposed' }], ['an unknown evidence type', null]].forEach(([why, o]) => {
  const r = after(world(), w => { setOffer('Accepted')(w); evidence(o ? 'Broker confirmed in Office' : 'Someone said so', o || {})(w); }); t(!contract(r), 'evidence with ' + why + ' moved the home: ' + JSON.stringify(r)); });
{ const r = after(world(), w => { setOffer('Countered')(w); evidence('Broker confirmed in Office')(w); }); t(!contract(r), 'evidence for an offer that is not Accepted moved the home'); }
// 5. paperwork path needs both the clerk and the independent auditor
{ const r = after(world(), w => { setOffer('Accepted')(w); evidence('Paperwork checked')(w); }); t(!contract(r), 'paperwork check alone (no independent audit) moved the home'); }
{ const r = after(world(), w => { setOffer('Accepted')(w); evidence('Paperwork checked')(w); evidence('Independent audit')(w); }); t(r.pub === 'Under contract' && /pending/i.test(r.seller), 'paperwork check plus independent audit moves the home'); }
// 6. undo is positive too, and a missing row never puts a home back on the market
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); w.E.cache.clear(); w.E.call('ripple_');
  t(/pending/i.test(tab(w, 'Listings').filter(r => r[0] === F.HOME)[0][3]), 'setup: confirmed home is Pending');
  evidence('Broker confirmed in Office', { st: 'Withdrawn' })(w); w.E.cache.clear(); w.E.call('ripple_');
  t(/active/i.test(tab(w, 'Listings').filter(r => r[0] === F.HOME)[0][3]) && tab(w, 'Seller timeline').some(r => r[2] === 'Back on the market'), 'a Withdrawn row puts the home back on the market everywhere'); }
// 7. cutover: a live home already under contract under the old rules must not flip back when the new engine starts
{ const old = path.join(__dirname, '../practice/fixtures/Code-a8a71ca.gs');   // production engine before this change (pinned copy, so a shallow CI checkout can run it)
  const d = F.data(); d.Offers[1][0] = OFFER_AT; const books = { P: new Book('P', d) };
  const O = loadEngine({ books, props: { SHEET_ID: 'P' }, codePath: old }); O.call('ripple_'); O.cache.clear();
  books.P.getSheetByName('Offers').getRange(2, 10).setValue('Accepted'); O.call('ripple_');   // the old engine marks it Pending on "Accepted"
  const props = Object.assign({}, O.props), N = loadEngine({ books, props, codePath: path.join(__dirname, 'Code.gs') }); N.call('ripple_'); N.call('ripple_');
  const l = books.P.getSheetByName('Listings').getRange(2, 4).getValue(), s = books.P.getSheetByName('Sellers').getRange(2, 6).getValue();
  t(/pending/i.test(l) && /pending/i.test(s), 'cutover: a home the old engine marked Pending stays Pending under the new rules (got ' + l + ' / ' + s + ')');
  t(N.get({ api: 'status', page: F.PAGE }).label === 'Under contract', 'cutover: its public page still says Under contract (Listings status is Chris\'s call)'); }
// 8. Chris's own Listings status stays his call
{ const o = after(world(), w => w.b.getSheetByName('Listings').getRange(2, 4).setValue('Pending')); t(o.pub === 'Under contract', 'Chris typing Pending on the Listings tab still shows Under contract'); }
// 9. buyer portal: a buyer-side deal note alone doesn't move a buyer to Under contract
{ const w = world(d => { d.Buyers = [['Code', 'Name', 'Email', 'Phone', 'Stage'], ['BY-PRACTICE1', 'Pat Buyer', 'b@example.invalid', '', 'Offer']]; d['Buyer homes'] = [['When', 'Code', 'Address', 'Price', 'Link', 'Note', 'Status', 'Ours'], [new Date(), 'BY-PRACTICE1', F.HOME, '', '', '', '', 'Our deal']]; d.Deals.push([new Date(), F.HOME, 'Buyer', 'Mutual acceptance not confirmed', 640000, '', '', '', '', '']); });
  w.E.call('ripple_'); w.E.cache.clear(); w.E.call('ripple_'); t(tab(w, 'Buyers')[1][4] === 'Offer', 'buyer portal moved to Under contract on a Deals note alone (got ' + tab(w, 'Buyers')[1][4] + ')'); }

// 10. the Office and the Desk no longer decide the stage themselves: they show the engine's Listings status
{ const office = fs.readFileSync(path.join(__dirname, '../office/index.html'), 'utf8'), desk = fs.readFileSync(path.join(__dirname, '../app/src/extras.js'), 'utf8');
  const stage = office.slice(office.indexOf('function stageOf('), office.indexOf('function stageOf(') + 900), real = desk.slice(desk.indexOf('function realStage('), desk.indexOf('function pendingDeal(') + 400);
  const cond = (/if \(([^\n]*?)\) return \{ key: 'contract'/.exec(stage) || [])[1] || '';
  t(cond && !/acc|offer|mutual|\bd\b|deal/i.test(cond), 'the Office decides "under contract" from the Listings status alone (' + cond + ')');
  t(!/accept\|mutual|pending\|contract\/i\.test\(r\[9\]/.test(real), 'the Desk stage reads no offer text'); }
// 11. review findings (Dec 2): stale withdrawals, Chris's own Pending, price changes, the engine owning the key, buyer deals
const pass15 = w => { w.E.cache.clear(); w.E.call('ripple_'); };
const st = w => ({ listing: tab(w, 'Listings').filter(r => r[0] === F.HOME)[0][3], seller: tab(w, 'Sellers').filter(r => r[0] === F.CODE)[0][5], pub: w.E.get({ api: 'status', page: F.PAGE }).label || '', tl: tab(w, 'Seller timeline').filter(r => r[1] === F.HOME).map(r => r[2]) });
const addOffer = (w, at, price, status) => w.b.getSheetByName('Offers').appendRow([at, F.HOME, 'Second buyers', 'Agent B', 'B Realty', price, '', '', '', status]);
{ // a withdrawn offer A, then offer B confirmed, then B's price edited: nothing goes back on the market
  const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w);
  evidence('Broker confirmed in Office', { offer: key(), st: 'Withdrawn' })(w); setOffer('Not accepted')(w); pass15(w);
  t(/active/i.test(st(w).listing), 'setup: withdrawing A puts the home back on the market');
  addOffer(w, '2026-12-01 09:00', 655000, 'Accepted'); evidence('Broker confirmed in Office', { seen: 'Second buyers|655000', link: 'Office tap 2026-12-01 10:00' })(w); pass15(w);
  t(/pending/i.test(st(w).listing), 'setup: confirming B makes it Pending');
  w.b.getSheetByName('Offers').getRange(3, 6).setValue(660000); pass15(w);   // an amendment changes B's price
  const s = st(w); t(/pending/i.test(s.listing) && /pending/i.test(s.seller) && s.pub === 'Under contract', 'a price change on the confirmed offer, with an old withdrawal of another offer on file, does not put the home back on the market (' + s.listing + ')');
  t(tab(w, 'What happened').some(r => /no longer the one you confirmed/i.test(String(r[2]))), 'Chris is told the confirmed offer changed and to confirm again'); }
{ // Chris typed Pending himself; a withdrawal row (even a careless one) never undoes it
  const w = world(); w.E.call('ripple_'); w.b.getSheetByName('Listings').getRange(2, 4).setValue('Pending'); pass15(w);
  evidence('Broker confirmed in Office', { offer: key(), st: 'Withdrawn', link: '', by: '' })(w); evidence('Broker confirmed in Office', { offer: key(), st: 'Withdrawn' })(w); pass15(w);
  t(/pending/i.test(st(w).listing), "a Withdrawn row never undoes Chris's own Pending"); }
{ // the engine fills in the offer; two Accepted offers: it asks instead of guessing
  const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); addOffer(w, '2026-12-01 09:00', 655000, 'Accepted'); evidence('Broker confirmed in Office')(w); pass15(w);
  const m = tab(w, 'Mutual acceptance')[1]; t(!m[2] && /^needs your look/i.test(String(m[6])), 'with two offers marked Accepted the confirmation is held for Chris, not guessed (' + m[6] + ')');
  t(!/pending/i.test(st(w).listing), 'and nothing moves'); }
{ // prices typed as text with $ and cents still make one key
  const w = world(d => { d.Offers[1][5] = '$640,000.00'; }); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w);
  t(tab(w, 'Mutual acceptance')[1][2] === keyOf(w) && /pending/i.test(st(w).listing), 'a price stored as "$640,000.00" gives the same offer key (' + tab(w, 'Mutual acceptance')[1][2] + ')'); }
{ // buyer side: a buyer deal with Chris's confirmation moves the buyer's portal
  const w = world(d => { d.Buyers = [['Code', 'Name', 'Email', 'Phone', 'Stage'], ['BY-PRACTICE1', 'Pat Buyer', 'b@example.invalid', '', 'Offer']]; d['Buyer homes'] = [['When', 'Code', 'Address', 'Price', 'Link', 'Note', 'Status', 'Ours'], [new Date(), 'BY-PRACTICE1', '88 Buyside Ct', '', '', '', '', 'Our deal']]; d.Offers = [d.Offers[0]]; d.Deals.push([new Date(), '88 Buyside Ct', 'Buyer', 'Offer accepted', 500000, '', '', '', '', '']); });
  w.E.call('ripple_'); const sh = w.b.insertSheet('Mutual acceptance'); sh.appendRow(['When', 'Home', 'Offer', 'Evidence', 'Evidence link', 'Confirmed by', 'Status', 'Note', 'Seen']); sh.appendRow([new Date(), '88 Buyside Ct', '', 'Broker confirmed in Office', 'https://mail.google.com/mail/#all/x', 'Chris', 'Confirmed', '', '|500000']); pass15(w);
  t(tab(w, 'Buyers')[1][4] === 'Under contract', "a buyer deal with Chris's confirmation moves the buyer's portal to Under contract (" + tab(w, 'Buyers')[1][4] + ')'); }
// 12. second review (Dec 2): undo after a hold; a confirmation never binds to a revision nobody saw; a new buyer deal needs new evidence
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w);
  const k = tab(w, 'Mutual acceptance')[1][2];
  w.b.getSheetByName('Offers').getRange(2, 6).setValue(645000); pass15(w); pass15(w); pass15(w);   // an amendment, then several passes
  t(/pending/i.test(st(w).listing), 'setup: held after the amendment');
  evidence('Broker confirmed in Office', { offer: k, st: 'Withdrawn', seen: '' })(w); setOffer('Not accepted')(w); pass15(w);
  t(/active/i.test(st(w).listing) && st(w).tl.indexOf('Back on the market') >= 0, 'a held offer can still be withdrawn: the home goes back on the market (' + st(w).listing + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w);   // Chris taps at $640k
  w.b.getSheetByName('Offers').getRange(2, 6).setValue(660000); pass15(w);                                      // a counter lands before the engine's pass
  const m = tab(w, 'Mutual acceptance')[1]; t(!m[2] && /changed after this was written/.test(String(m[6])), 'a confirmation for $640k does not bind to a $660k counter (' + m[6] + ')');
  t(!/pending/i.test(st(w).listing), 'and nothing moves'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office', { seen: '' })(w); pass15(w);
  t(/does not say which offer/.test(String(tab(w, 'Mutual acceptance')[1][6])), 'a confirmation that does not say which offer it was for is held for Chris'); }
{ const mk = d => { d.Buyers = [['Code', 'Name', 'Email', 'Phone', 'Stage'], ['BY-PRACTICE1', 'Pat Buyer', 'b@example.invalid', '', 'Offer']]; d['Buyer homes'] = [['When', 'Code', 'Address', 'Price', 'Link', 'Note', 'Status', 'Ours'], [new Date(), 'BY-PRACTICE1', '88 Buyside Ct', '', '', '', '', 'Our deal']]; d.Offers = [d.Offers[0]]; d.Deals.push(['2026-11-20 10:00', '88 Buyside Ct', 'Purchase', 'Offer accepted', 500000, '', '', '2026-11-20', '', '']); };
  const w = world(mk); w.E.call('ripple_'); const sh = w.b.insertSheet('Mutual acceptance'); sh.appendRow(['When', 'Home', 'Offer', 'Evidence', 'Evidence link', 'Confirmed by', 'Status', 'Note', 'Seen']);
  sh.appendRow([new Date(), '88 Buyside Ct', '', 'Broker confirmed in Office', 'https://mail.google.com/mail/#all/x', 'Chris', 'Confirmed', '', '|500000']); pass15(w);
  t(tab(w, 'Buyers')[1][4] === 'Under contract', 'a buyer deal whose side reads "Purchase" can be confirmed (one buyer-side test everywhere)');
  w.b.getSheetByName('Deals').getRange(2, 4).setValue('Terminated'); w.b.getSheetByName('Deals').appendRow(['2026-12-01 10:00', '88 Buyside Ct', 'Purchase', 'Offer accepted', 500000, '', '', '2026-12-01', '', '']);
  const m = w.E.call('mutualState_', n => w.b.getSheetByName(n) ? w.b.getSheetByName(n).getDataRange().getValues() : []);
  t(!(m['88 buyside ct'] || {}).confirmed, 'a new buyer deal on the same home needs new evidence (the old confirmation does not carry over)'); }
// 13. third review: a held offer is marked for the Office; editing a buyer deal's row keeps its confirmation
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w);
  w.b.getSheetByName('Offers').getRange(2, 6).setValue(645000); pass15(w);
  t(/^held:/i.test(String(tab(w, 'Mutual acceptance')[1][7])), 'a held confirmation is marked so the Office offers to confirm again'); }
{ const w = world(d => { d.Buyers = [['Code', 'Name', 'Email', 'Phone', 'Stage'], ['BY-PRACTICE1', 'Pat Buyer', 'b@example.invalid', '', 'Offer']]; d['Buyer homes'] = [['When', 'Code', 'Address', 'Price', 'Link', 'Note', 'Status', 'Ours'], [new Date(), 'BY-PRACTICE1', '88 Buyside Ct', '', '', '', '', 'Our deal']]; d.Offers = [d.Offers[0]]; d.Deals.push(['2026-11-20 10:00', '88 Buyside Ct', 'Purchase', 'Offer accepted', 500000, '', '', '2026-11-20', '', '']); });
  w.E.call('ripple_'); const sh = w.b.insertSheet('Mutual acceptance'); sh.appendRow(['When', 'Home', 'Offer', 'Evidence', 'Evidence link', 'Confirmed by', 'Status', 'Note', 'Seen']); sh.appendRow([new Date(), '88 Buyside Ct', '', 'Broker confirmed in Office', 'https://mail.google.com/mail/#all/x', 'Chris', 'Confirmed', '', '|500000']); pass15(w);
  const ds = w.b.getSheetByName('Deals'); ds.getRange(2, 1).setValue('2026-12-02 09:00'); ds.getRange(2, 4).setValue('Pending');   // the row's "Updated" time and status are edited
  const m = w.E.call('mutualState_', n => w.b.getSheetByName(n) ? w.b.getSheetByName(n).getDataRange().getValues() : []);
  t((m['88 buyside ct'] || {}).confirmed, "editing a buyer deal's Updated time or status keeps its confirmation (keyed on the contract date)"); }
// 14. fresh review (Dec 2): Chris's Active after a confirmation wins; a parked confirmation is retried; Office and Desk gate client-facing steps on the stage
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w);
  t(/pending/i.test(st(w).listing), 'setup: confirmed home is Pending');
  w.b.getSheetByName('Listings').getRange(2, 4).setValue('Active'); pass15(w); pass15(w);
  const s = st(w); t(/active/i.test(s.listing) && s.pub !== 'Under contract' && !/pending/i.test(s.seller), "Chris setting Active after a confirmation puts the page and the sellers' portal back to for sale (" + s.listing + ' / ' + s.pub + ' / ' + s.seller + ')'); }
{ const w = world(); w.E.call('ripple_'); evidence('Broker confirmed in Office')(w); pass15(w);   // confirmed before any offer is marked Accepted
  t(/^needs your look/i.test(String(tab(w, 'Mutual acceptance')[1][6])) && !/pending/i.test(st(w).listing), 'setup: a confirmation with no Accepted offer is parked for Chris');
  setOffer('Accepted')(w); pass15(w);
  const m = tab(w, 'Mutual acceptance')[1]; t(m[2] === keyOf(w) && /pending/i.test(st(w).listing), 'once the offer is marked Accepted the parked confirmation is retried and binds (' + m[2] + ' / ' + m[6] + ')'); }
{ const office = fs.readFileSync(path.join(__dirname, '../office/index.html'), 'utf8'), desk = fs.readFileSync(path.join(__dirname, '../app/src/extras.js'), 'utf8');
  const card = office.slice(office.indexOf("Mutual acceptance · ${r[1]}") - 700, office.indexOf("Mutual acceptance · ${r[1]}"));
  t(/stageOf\(r\[1\]\)\.key !== 'contract'\) return/.test(card), 'Office: the "Congratulations" card shows only once the engine has the home under contract');
  const sd = office.slice(office.indexOf('async function sellerDatesSheet('), office.indexOf('// "This feels off"'));
  t(/uc = \/\^\(contract\|closed\)\$\/\.test\(stageOf\(a\)\.key\)/.test(sd) && /\$\{stageOf\(a\)\.key === 'contract' \? '<label[^`]*name="pend" checked/.test(sd), 'Office: the pending-view switch is offered (and ticked) only when under contract');
  t(/await loadSheet\(\); const ucNow = \/\^\(contract\|closed\)\$\/\.test\(stageOf\(a\)\.key\)/.test(sd) && /pend = stageOf\(a\)\.key === 'contract' && f\.get\('pend'\)/.test(sd) && /socialAfterDates\(n, pend, closed\)/.test(sd) && /closed = ucNow &&/.test(sd), 'Office: on Publish the stage is re-checked before Sellers Pending or the under-contract posts');
  t(/if \(ask && ask\.tap && !ask\.withdraw && \/confirmed\|needs your look: no offer\/i\.test\(ask\.tapStatus\)/.test(office), 'Office: the "Submitted" line shows only for an Office or Desk tap');
  t(/'mutual-confirm': async/.test(desk) && /Desk tap/.test(desk) && /'Withdrawn', 'Not accepted after all'/.test(desk) && /did not read back/.test(desk), 'Desk: confirm and withdraw mutual acceptance like the Office, with a read-back');
  t(/the Sheet changed since this page opened/.test(desk.slice(desk.indexOf('async function offerSetStatus('), desk.indexOf('function offerBlock('))), 'Desk: offer status writes check the row is still the one shown'); }
// 15. second fresh review (Dec 2): Chris's Active survives offer edits; withdraw the confirmed key; closed homes keep their steps
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w);
  w.b.getSheetByName('Listings').getRange(2, 4).setValue('Active'); pass15(w);
  w.b.getSheetByName('Offers').getRange(2, 6).setValue(641000); pass15(w); w.b.getSheetByName('Offers').getRange(2, 6).setValue(640000); pass15(w); pass15(w);
  const s = st(w); t(/active/i.test(s.listing) && s.pub !== 'Under contract' && !/pending/i.test(s.seller), "probe A: a price edited and edited back does not undo Chris's Active (" + s.listing + ' / ' + s.pub + ')');
  t(!tab(w, 'What happened').some(r => /still shown as under contract/i.test(String(r[2]))), 'no "still shown as under contract" message while the home is Active');
  setOffer('Received')(w); pass15(w); setOffer('Accepted')(w); pass15(w); pass15(w);
  t(/active/i.test(st(w).listing), "probe B: reopened and re-accepted with no new confirmation does not undo Chris's Active (" + st(w).listing + ')');
  evidence('Broker confirmed in Office', { link: 'Office tap 2026-12-03 09:00' })(w); pass15(w);
  t(/pending/i.test(st(w).listing) && st(w).pub === 'Under contract', 'a new confirmation tap in the Office after that does move it (' + st(w).listing + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w);
  w.b.getSheetByName('Offers').getRange(2, 6).setValue(645000); pass15(w); w.b.getSheetByName('Offers').getRange(2, 6).setValue(640000); pass15(w);
  t(!/^held:/i.test(String(tab(w, 'Mutual acceptance')[1][7])) && /pending/i.test(st(w).listing), 'a held confirmation that matches again loses its "Held" mark'); }
{ const w = world(); w.E.call('ripple_'); const tl = w.b.getSheetByName('Seller timeline') || w.b.insertSheet('Seller timeline'); tl.appendRow([new Date(), F.HOME, 'Mutual acceptance', '', '']);
  setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w);
  t(tab(w, 'Seller timeline').some(r => r[1] === F.HOME && r[2] === 'Mutual acceptance' && r[4] === 'Done'), 'a Mutual acceptance step published early is ticked when the home goes under contract'); }
{ const office = fs.readFileSync(path.join(__dirname, '../office/index.html'), 'utf8'), desk = fs.readFileSync(path.join(__dirname, '../app/src/extras.js'), 'utf8');
  const ro = office.slice(office.indexOf("else if (a === 'offerreopen')"), office.indexOf("else if (a === 'copylink')")), rd = desk.slice(desk.indexOf("'offer-reopen': async"), desk.indexOf("'mutual-confirm': async"));
  t(/confirmedKey\(x\)/.test(ro) && /\[\[stamp, x, ck,/.test(ro) && !/ask\.offer/.test(ro), 'Office: "Not accepted after all" withdraws the offer the engine confirmed, not the newest row (probe D)');
  t(/confirmedKey\(\)/.test(rd) && /street\(\), ck,/.test(rd) && !/ask\.offer/.test(rd), 'Desk: the same');
  t(/uc = \/\^\(contract\|closed\)\$\/\.test\(stageOf\(a\)\.key\)/.test(office) && /ucNow = \/\^\(contract\|closed\)\$\//.test(office), 'Office: a closed home keeps its Mutual acceptance and Closing day steps in the seller-dates form');
  t((office.match(/\|\| offerAccepted\(r\) \? 'Not accepted'/g) || []).length === 1 && /\|\| offerAccepted\(r\) \? 'Not accepted'/.test(desk), 'accepting one offer un-accepts any earlier accepted one (Office and Desk)'); }
// probe D in the engine: a withdrawal on the confirmed key puts the home back even when a newer parked row exists
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w);
  evidence('Paperwork checked', { seen: 'someone else|1' })(w); pass15(w);
  evidence('Broker confirmed in Office', { offer: key(), st: 'Withdrawn' })(w); setOffer('Not accepted')(w); pass15(w);
  t(/active/i.test(st(w).listing) && st(w).tl.indexOf('Back on the market') >= 0, 'withdrawing the confirmed key works with a newer parked row on file (' + st(w).listing + ')'); }
// 16. third fresh review: late clerk or audit rows on an offer already acted on never undo Chris's Active; no pending view on a closed home
['Independent audit', 'Broker outbound email', 'Paperwork checked'].forEach(ev => { const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w);
  w.b.getSheetByName('Listings').getRange(2, 4).setValue('Active'); pass15(w); evidence(ev)(w); pass15(w); pass15(w);
  const s = st(w); t(/active/i.test(s.listing) && s.pub !== 'Under contract' && !/pending/i.test(s.seller), 'probe E/F: a late "' + ev + '" row after Chris set Active does not move the home (' + s.listing + ' / ' + s.pub + ')'); });
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w);
  evidence('Broker confirmed in Office', { offer: key(), st: 'Withdrawn' })(w); pass15(w); t(/active/i.test(st(w).listing), 'setup: withdrawn');
  evidence('Broker confirmed in Office', { link: 'Office tap 2026-12-03 09:00' })(w); pass15(w); t(/pending/i.test(st(w).listing) && st(w).pub === 'Under contract', 'withdrawn, then confirmed anew with a tap: it moves again (' + st(w).listing + ')'); }
{ const office = fs.readFileSync(path.join(__dirname, '../office/index.html'), 'utf8'), sd = office.slice(office.indexOf('async function sellerDatesSheet('), office.indexOf('// "This feels off"'));
  t(/\$\{stageOf\(a\)\.key === 'contract' \? '<label[^`]*name="pend"/.test(sd) && /pend = stageOf\(a\)\.key === 'contract' && f\.get\('pend'\)/.test(sd), 'Office: the pending-view switch is never offered or applied on a closed home'); }
// 17. Chris's rule (Dec 2, 2026): after a withdrawal or his Active, new paperwork, audit or email evidence flags the home for him; only his new tap moves it
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w);
  evidence('Broker confirmed in Office', { offer: key(), st: 'Withdrawn' })(w); setOffer('Not accepted')(w); pass15(w); t(/active/i.test(st(w).listing), 'setup: withdrawn');
  setOffer('Accepted')(w); evidence('Paperwork checked')(w); evidence('Independent audit')(w); pass15(w); pass15(w);
  t(/active/i.test(st(w).listing) && st(w).pub !== 'Under contract' && !/pending/i.test(st(w).seller), 'after a withdrawal, fresh paperwork plus audit does not move the home (' + st(w).listing + ')');
  t(tab(w, 'What happened').filter(r => /new paperwork or email evidence/i.test(String(r[2]))).length === 1, 'and Chris is told once that it needs his confirmation');
  evidence('Broker outbound email')(w); pass15(w); t(/active/i.test(st(w).listing), 'a logged email after the withdrawal does not move it either');
  evidence('Broker confirmed in Office', { link: 'Office tap 2026-12-04 09:00' })(w); pass15(w); t(/pending/i.test(st(w).listing) && st(w).pub === 'Under contract', 'his new tap moves it (' + st(w).listing + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w);
  w.b.getSheetByName('Listings').getRange(2, 4).setValue('Active'); setOffer('Not accepted')(w); pass15(w);
  addOffer(w, '2026-12-01 09:00', 655000, 'Accepted'); evidence('Paperwork checked', { seen: 'Second buyers|655000' })(w); evidence('Independent audit', { seen: 'Second buyers|655000' })(w); pass15(w); pass15(w);
  t(/active/i.test(st(w).listing) && st(w).pub !== 'Under contract', "after Chris's Active, paperwork plus audit on a new offer is flagged, not acted on (" + st(w).listing + ')');
  evidence('Broker confirmed in Office', { seen: 'Second buyers|655000', link: 'Office tap 2026-12-04 10:00' })(w); pass15(w); t(/pending/i.test(st(w).listing), 'his tap on the new offer moves it'); }
{ const w = world(d => { d.Listings[1][3] = 'Pending'; }); w.E.call('ripple_'); w.b.getSheetByName('Listings').getRange(2, 4).setValue('Active'); pass15(w);
  setOffer('Accepted')(w); evidence('Paperwork checked')(w); evidence('Independent audit')(w); pass15(w); pass15(w);
  t(/active/i.test(st(w).listing), 'Chris typed Pending, then Active: paperwork plus audit afterwards is flagged, not acted on (' + st(w).listing + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Paperwork checked')(w); evidence('Independent audit')(w); pass15(w);
  t(/pending/i.test(st(w).listing), 'first time, with no withdrawal or Active before it: paperwork plus audit still moves the home'); }
{ const w = world(d => { d.Buyers = [['Code', 'Name', 'Email', 'Phone', 'Stage'], ['BY-PRACTICE1', 'Pat Buyer', 'b@example.invalid', '', 'Offer']]; d['Buyer homes'] = [['When', 'Code', 'Address', 'Price', 'Link', 'Note', 'Status', 'Ours'], [new Date(), 'BY-PRACTICE1', '88 Buyside Ct', '', '', '', '', 'Our deal']]; d.Offers = [d.Offers[0]]; d.Deals.push(['2026-11-20 10:00', '88 Buyside Ct', 'Purchase', 'Offer accepted', 500000, '', '', '', '', '']); });
  w.E.call('ripple_'); const sh = w.b.insertSheet('Mutual acceptance'); sh.appendRow(['When', 'Home', 'Offer', 'Evidence', 'Evidence link', 'Confirmed by', 'Status', 'Note', 'Seen']); sh.appendRow([new Date(), '88 Buyside Ct', '', 'Broker confirmed in Office', 'https://mail.google.com/mail/#all/x', 'Chris', 'Confirmed', '', '|500000']); pass15(w);
  const ds = w.b.getSheetByName('Deals'), r = ds.getDataRange().getValues().findIndex(x => x[1] === '88 Buyside Ct'); ds.getRange(r + 1, 8).setValue('2026-11-21');   // the TC fills in the contract date afterwards
  const m = w.E.call('mutualState_', n => w.b.getSheetByName(n) ? w.b.getSheetByName(n).getDataRange().getValues() : []);
  t((m['88 buyside ct'] || {}).confirmed, 'a buyer deal keeps its confirmation when the TC fills in the contract date afterwards'); }
// 18. Chris's Dec 2 asks: the tap binds to the exact offer he reviewed; each tap gets its real outcome so the screens never claim more than happened
const seenOf = (r, fmt) => JSON.stringify({ b: r[2], a: r[3] == null ? '' : r[3], p: r[5], w: fmt ? fmt(r[0]) : r[0], f: r[6], e: r[7], c: r[8], d: r[13], i: r[14], m: r[12], s: r[15] == null ? '' : r[15], t: r[16] == null ? '' : r[16] });
const tap = (w, seen, when) => evidence('Broker confirmed in Office', { seen, link: 'Office tap ' + (when || '2026-12-02 10:00') })(w);
const result = w => String(tab(w, 'Mutual acceptance').slice(-1)[0][9] || '');
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);
  t(/pending/i.test(st(w).listing) && /^Applied .*under contract/.test(result(w)), 'a tap with the exact offer binds and its row says Applied (' + result(w) + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); const reviewed = seenOf(tab(w, 'Offers')[1]);
  setOffer('Replaced')(w); w.b.getSheetByName('Offers').appendRow(['2026-12-01 08:00', F.HOME, tab(w, 'Offers')[1][2], tab(w, 'Offers')[1][3], tab(w, 'Offers')[1][4], tab(w, 'Offers')[1][5], 'Cash', '', '', 'Accepted']);   // same buyers, same price, new terms
  tap(w, reviewed); pass15(w);
  t(!/pending/i.test(st(w).listing) && st(w).pub !== 'Under contract', 'a replacement offer from the same buyers at the same price is not confirmed by a tap on the old one (' + st(w).listing + ')');
  t(/^Not applied: .*changed after this was written/.test(result(w)), 'and the tap row says why (' + result(w) + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); const reviewed = seenOf(tab(w, 'Offers')[1]);
  w.b.getSheetByName('Offers').getRange(2, 14).setValue('2027-01-05'); tap(w, reviewed); pass15(w);   // same row, same buyers and price, new closing date
  t(!/pending/i.test(st(w).listing) && /^Not applied/.test(result(w)), 'new terms on the same row (closing date) are not confirmed by a tap made before them (' + result(w) + ')'); }
{ const w = world(d => { d.Offers[1][0] = new Date('2026-11-30T18:15:00Z'); }); w.E.call('ripple_'); setOffer('Accepted')(w);   // a real date cell: the Office sees it formatted
  tap(w, seenOf(tab(w, 'Offers')[1], () => '11/30/2026 10:15:00')); pass15(w);
  t(/pending/i.test(st(w).listing), 'a received time stored as a date cell matches the Office\'s formatted copy (' + result(w) + ')'); }
{ const w = world(); w.E.call('ripple_'); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);
  t(/^Waiting/.test(result(w)) && !/pending/i.test(st(w).listing), 'a tap before any offer is marked Accepted says Waiting (' + result(w) + ')');
  setOffer('Accepted')(w); pass15(w); t(/^Applied/.test(result(w)) && /pending/i.test(st(w).listing), 'and becomes Applied once the offer is accepted (' + result(w) + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);
  tap(w, seenOf(tab(w, 'Offers')[1]), '2026-12-02 11:00'); pass15(w);
  t(/^Already under contract/.test(result(w)), 'a second tap while already under contract says nothing changed (' + result(w) + ')'); }
{ const office = fs.readFileSync(path.join(__dirname, '../office/index.html'), 'utf8'), desk = fs.readFileSync(path.join(__dirname, '../app/src/extras.js'), 'utf8');
  [['Office', office], ['Desk', desk]].forEach(([n, src]) => {
    t(/, seen, ''\]\]/.test(src) && /a: r\[3\] \|\| '', p: r\[5\][^\n]*s: r\[15\] \|\| '', t: r\[16\] \|\| ''/.test(src), n + ': the tap writes the exact offer reviewed (all its terms) in Seen');
    t(!/Recorded\. Sellers/.test(src) && /Submitted\. It shows as Under contract only after the system has checked and applied it/.test(src), n + ': the tap says Submitted, never Recorded/under contract');
    t(!/Verified: under contract everywhere/.test(src) && /Applied: Listings and the seller portal now say Under contract; the public page update is queued/.test(src) && /\/\^applied \.\*under contract\/i\.test\(res\) && (stageOf\(a\)\.key === 'contract'|pendingDeal\(\))/.test(src), n + ': "Under contract" is shown only after the engine wrote Applied for this tap and the status changed, naming only what was updated');
    t(/mutualAsk\((a, op|ui\.mutualOp)\)/.test(src) && /String\(r\[4\]\) === op/.test(src) && /Math\.random\(\)\.toString\(36\)/.test(src), n + ': each tap has its own id; read-back and outcome are matched by that id, not by time or the newest row');
    t(/Mutual acceptance'!A\d?:J5000/.test(src), n + ': reads the Result column'); }); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);
  w.b.getSheetByName('Listings').getRange(2, 4).setValue('Active'); pass15(w);
  tap(w, seenOf(tab(w, 'Offers')[1]), 'not a time'); w.b.getSheetByName('Mutual acceptance').getRange(w.b.getSheetByName('Mutual acceptance').getLastRow(), 1).setValue('sometime Tuesday'); pass15(w);
  t(/pending/i.test(st(w).listing) && /^Applied/.test(result(w)), 'a new tap counts even when its date cell cannot be read (' + st(w).listing + ' / ' + result(w) + ')'); }
// 19. ChatGPT review round 1 on #9 (Dec 2): one exact revision from binding to consumption; independent checks of the same package;
//     public steps only from the committed stage; buyer withdrawals undo; a lost engine memory never moves anything
const todos = w => tab(w, 'To do').slice(1).map(r => r[1] + ':' + r[3] + '@' + r[4]);
const buyerWorld = extra => world(d => { d.Buyers = [['Code', 'Name', 'Email', 'Phone', 'Stage'], ['BY-PRACTICE1', 'Pat Buyer', 'b@example.invalid', '', 'Offer']]; d['Buyer homes'] = [['When', 'Code', 'Address', 'Price', 'Link', 'Note', 'Status', 'Ours'], [new Date(), 'BY-PRACTICE1', '88 Buyside Ct', '', '', '', '', 'Our deal']]; d.Offers = [d.Offers[0]]; d.Deals.push([new Date(), '88 Buyside Ct', 'Buyer', 'Offer accepted', 500000, '', '', '', '', '']); if (extra) extra(d); });
const buyerRow = (w, ev, o) => { const sh = w.b.getSheetByName('Mutual acceptance') || w.b.insertSheet('Mutual acceptance'); if (!sh.getLastRow()) sh.appendRow(['When', 'Home', 'Offer', 'Evidence', 'Evidence link', 'Confirmed by', 'Status', 'Note', 'Seen', 'Result']);
  sh.appendRow([new Date(), '88 Buyside Ct', (o && o.offer) || '', ev, (o && o.link) || 'https://drive.google.com/file/d/practice-package', (o && o.by) || CHECKER[ev] || 'Chris', (o && o.st) || 'Confirmed', '', '|500000', '']); };
{ // P0-1a: an amendment on the same row, same price and minute, after the evidence was bound: held for Chris, never carried over
  const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w);
  const k0 = tab(w, 'Mutual acceptance')[1][2]; t(/pending/i.test(st(w).listing), 'setup: confirmed');
  w.b.getSheetByName('Offers').getRange(2, 7).setValue('FHA'); pass15(w);   // financing amended, price and received time unchanged
  const m = w.E.call('mutualState_', n => tab(w, n)); t(!(m['4242 practice ln'] || {}).confirmed && keyOf(w) !== k0, 'an amended offer at the same price and minute is a new revision: the old evidence no longer confirms it');
  t(tab(w, 'What happened').some(r => /no longer the one you confirmed/i.test(String(r[2]))) && /^held:/i.test(String(tab(w, 'Mutual acceptance')[1][7])), 'and Chris is asked to confirm the amended offer again'); }
{ // P0-1b: workers' evidence written for the terms before an amendment never binds to the amended offer
  const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Paperwork checked')(w); evidence('Independent audit')(w);
  w.b.getSheetByName('Offers').getRange(2, 9).setValue(9000); pass15(w);   // seller credit changed before the engine's pass
  t(!/pending/i.test(st(w).listing) && tab(w, 'Mutual acceptance').slice(1).every(r => !r[2]), 'paperwork and audit of the earlier terms do not bind to an amended offer (' + st(w).listing + ')'); }
{ // P0-1c: "buyers|price" alone is never enough for an offer of ours
  const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); const r = offerRow(w);
  evidence('Paperwork checked', { seen: r[2] + '|' + r[5] })(w); evidence('Independent audit', { seen: r[2] + '|' + r[5] })(w); evidence('Broker outbound email', { seen: r[2] + '|' + r[5] })(w); pass15(w);
  t(!/pending/i.test(st(w).listing) && tab(w, 'Mutual acceptance').slice(1).every(r2 => /does not list the offer/.test(String(r2[6]))), 'evidence naming only buyers and price is held for Chris, not bound'); }
{ // P0-1d: two offers accepted at the same minute and price: nothing confirms, even with a key written by hand
  const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); const r = offerRow(w);
  w.b.getSheetByName('Offers').appendRow([r[0], F.HOME, r[2], r[3], r[4], r[5], r[6], r[7], r[8], 'Accepted', '', '', r[12], r[13], r[14]]);
  evidence('Broker confirmed in Office', { offer: keyOf(w) })(w); pass15(w);
  t(!/pending/i.test(st(w).listing) && st(w).pub !== 'Under contract', 'a duplicate accepted row with the same key never confirms (' + st(w).listing + ')'); }
{ // P0-1e: two open buyer deals on one home: nothing binds or confirms
  const w = buyerWorld(d => d.Deals.push([new Date(), '88 Buyside Ct', 'Buyer', 'Offer accepted', 500000, '', '', '', '', ''])); w.E.call('ripple_');
  buyerRow(w, 'Broker confirmed in Office'); pass15(w);
  t(tab(w, 'Buyers')[1][4] === 'Offer' && /2 open buyer deals/.test(String(tab(w, 'Mutual acceptance')[1][6])), 'two open buyer deals on one home: held for Chris (' + tab(w, 'Buyers')[1][4] + ' / ' + tab(w, 'Mutual acceptance')[1][6] + ')'); }
{ // P0-2: paperwork and audit must be two different checkers of the same signed package
  const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Paperwork checked', { link: 'https://drive.google.com/file/d/package-A' })(w); evidence('Independent audit', { link: 'https://drive.google.com/file/d/package-B' })(w); pass15(w);
  t(!/pending/i.test(st(w).listing), 'paperwork and audit of different documents do not confirm');
  const w2 = world(); w2.E.call('ripple_'); setOffer('Accepted')(w2); evidence('Paperwork checked', { by: 'Paperwork clerk' })(w2); evidence('Independent audit', { by: 'paperwork  clerk' })(w2); pass15(w2);
  t(!/pending/i.test(st(w2).listing), 'paperwork and "audit" by the same checker do not confirm');
  const w3 = world(); w3.E.call('ripple_'); setOffer('Accepted')(w3); evidence('Paperwork checked', { link: 'https://drive.google.com/file/d/package-A?usp=sharing' })(w3); evidence('Independent audit', { link: 'https://drive.google.com/file/d/package-A' })(w3); pass15(w3);
  t(/pending/i.test(st(w3).listing), 'two checkers of the same package (link with or without sharing parameters) confirm'); }
{ // P1-3a: late evidence after Chris's Active never queues public posts, even with watch_ running
  const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w);
  w.b.getSheetByName('Listings').getRange(2, 4).setValue('Active'); pass15(w);
  const before = todos(w).filter(x => /^social:Under contract|^marketing:Pending package/.test(x)).length;
  evidence('Paperwork checked')(w); evidence('Independent audit')(w); pass15(w); w.E.call('watch_'); pass15(w); w.E.call('watch_');
  t(todos(w).filter(x => /^social:Under contract|^marketing:Pending package/.test(x)).length === before && /active/i.test(st(w).listing), 'late evidence after Active: watch_ queues no new under-contract posts or package'); }
{ // P1-3b: evidence without the committed stage (e.g. held) never queues posts from watch_ alone
  const w = world(); w.E.call('ripple_'); w.E.call('watch_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); w.E.call('watch_');
  t(!todos(w).some(x => /^social:Under contract|^marketing:Pending package/.test(x)), 'watch_ never queues under-contract work from evidence the engine has not applied'); }
{ // P1-3c: a contract after going back on the market is its own transition: the page, the posts and the package are queued again
  const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w); w.E.call('watch_');
  evidence('Broker confirmed in Office', { offer: key(), st: 'Withdrawn' })(w); setOffer('Not accepted')(w); pass15(w); w.E.call('watch_');
  addOffer(w, '2026-12-01 09:00', 655000, 'Accepted'); evidence('Broker confirmed in Office', { seen: 'Second buyers|655000', link: 'Office tap 2026-12-04 10:00' })(w); pass15(w); w.E.call('watch_');
  const td = todos(w); t(/pending/i.test(st(w).listing) && td.filter(x => /^marketing:Public page: mark it under contract/.test(x)).length === 2 && td.filter(x => /^social:Under contract/.test(x)).length === 2, 'a second contract after a withdrawal queues the public page and posts again (' + td.join(', ') + ')'); }
{ // P1-3d: Chris withdraws a buyer deal's confirmation: the buyer's portal goes back to Offer; later paperwork alone doesn't move it; his tap does
  const w = buyerWorld(); w.E.call('ripple_'); buyerRow(w, 'Broker confirmed in Office'); pass15(w); t(tab(w, 'Buyers')[1][4] === 'Under contract', 'setup: buyer under contract');
  const k = tab(w, 'Mutual acceptance')[1][2]; buyerRow(w, 'Broker confirmed in Office', { offer: k, st: 'Withdrawn', link: 'Office tap 2026-12-03 09:00 · abc' }); pass15(w);
  t(tab(w, 'Buyers')[1][4] === 'Offer', "Chris's withdrawal puts the buyer's portal back to Offer (" + tab(w, 'Buyers')[1][4] + ')');
  buyerRow(w, 'Paperwork checked'); buyerRow(w, 'Independent audit'); pass15(w);
  t(tab(w, 'Buyers')[1][4] === 'Offer', 'after his withdrawal, paperwork plus audit does not move the buyer again (' + tab(w, 'Buyers')[1][4] + ')');
  buyerRow(w, 'Broker confirmed in Office', { link: 'Desk tap 2026-12-04 09:00 · def' }); pass15(w);
  t(tab(w, 'Buyers')[1][4] === 'Under contract', 'his new tap moves the buyer again (' + tab(w, 'Buyers')[1][4] + ')'); }
{ // P1-4a: unreadable engine memory: one quiet pass, no burst of notices, nothing undone or moved
  const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w);
  const n0 = tab(w, 'Follower notices').length, h0 = tab(w, 'What happened').length;
  w.E.props['ripple#n'] = '1'; w.E.props['ripple#0'] = '{"4242 practice ln": {"a": '; pass15(w); pass15(w);
  t(/pending/i.test(st(w).listing) && tab(w, 'Follower notices').length === n0 && !tab(w, 'What happened').slice(h0).some(r => /^(Under contract|Live on the market|Back on the market)$/.test(String(r[2]))), 'a corrupt memory never replays or undoes changes'); }
{ // P1-4b: memory lost while evidence is on file but the home is for sale: held for Chris's tap, never moved
  const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker confirmed in Office')(w); pass15(w);
  w.b.getSheetByName('Listings').getRange(2, 4).setValue('Active'); pass15(w);
  Object.keys(w.E.props).filter(x => /^ripple/.test(x)).forEach(x => { delete w.E.props[x]; }); pass15(w); pass15(w); pass15(w);
  t(/active/i.test(st(w).listing) && st(w).pub !== 'Under contract' && tab(w, 'What happened').filter(r => /had no record of applying it/.test(String(r[2]))).length === 1, 'a lost memory with evidence on file holds the home for Chris (' + st(w).listing + ')');
  evidence('Broker confirmed in Office', { link: 'Office tap 2026-12-05 09:00 · ghi' })(w); pass15(w); t(/pending/i.test(st(w).listing), 'and his new tap moves it'); }
// 20. fresh review of the Dec 2 asks: honest withdrawal results; no false "new evidence" flag; a tap from before Chris's Active or withdrawal never counts; displayed text matches
const lastTap = w => String(tab(w, 'Mutual acceptance').filter(r => /^(office|desk) tap/i.test(String(r[4] || ''))).slice(-1)[0][9] || '');
const flags = w => tab(w, 'What happened').filter(r => /new paperwork or email evidence/i.test(String(r[2]))).length;
const setL = v => w => w.b.getSheetByName('Listings').getRange(2, 4).setValue(v);
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w); setL('Under contract')(w); pass15(w);
  evidence('Broker confirmed in Office', { offer: key(), st: 'Withdrawn', link: 'Office tap 2026-12-02 12:40' })(w); setOffer('Not accepted')(w); pass15(w);
  t(/active/i.test(st(w).listing) && st(w).pub !== 'Under contract' && /^Applied .*back on the market/.test(lastTap(w)), 'a withdrawal when Listings says "Under contract" really goes back on the market, and only then says Applied (' + st(w).listing + ' / ' + lastTap(w) + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w); setL('Sold')(w); pass15(w);
  evidence('Broker confirmed in Office', { offer: key(), st: 'Withdrawn', link: 'Office tap 2026-12-02 12:40' })(w); pass15(w);
  t(/^Not applied/.test(lastTap(w)) && !/^Applied/.test(lastTap(w)), 'a withdrawal on a closed home never says Applied (' + lastTap(w) + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w); setL('Active')(w); pass15(w); pass15(w);
  t(flags(w) === 0, 'setting a home Active after a confirmation does not claim new paperwork or email evidence (' + flags(w) + ')');
  evidence('Paperwork checked')(w); evidence('Independent audit')(w); pass15(w);
  t(flags(w) === 1 && /active/i.test(st(w).listing), 'real new evidence afterwards is flagged once and does not move it (' + flags(w) + ', ' + st(w).listing + ')');
  evidence('Broker outbound email')(w); pass15(w); t(flags(w) === 2, 'more new evidence later is flagged again (' + flags(w) + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); setOffer('Not accepted')(w); pass15(w);   // tap parked: nothing accepted
  setL('Pending')(w); pass15(w); setL('Active')(w); pass15(w); setOffer('Accepted')(w); pass15(w); pass15(w);
  t(/active/i.test(st(w).listing) && /^Not applied: this tap was made before/.test(lastTap(w)), 'a parked tap from before Chris set the home Active never moves it later (' + st(w).listing + ' / ' + lastTap(w) + ')'); }
{ const w = world(d => { d.Listings[1][3] = 'Pending'; }); w.E.call('ripple_'); setOffer('Accepted')(w); pass15(w);
  setL('Active')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);   // Active and a tap in the same 15-minute window
  t(/active/i.test(st(w).listing) && /^Not applied: this tap was made before \(or about when\)/.test(lastTap(w)) && flags(w) === 0, 'a tap in the same window as Chris\'s Active is not applied, says why, and claims no new paperwork (' + lastTap(w) + ')');
  tap(w, seenOf(tab(w, 'Offers')[1]), '2026-12-03 09:00'); pass15(w); t(/pending/i.test(st(w).listing) && /^Applied/.test(lastTap(w)), 'his next tap moves it (' + st(w).listing + ')'); }
{ const w = world(d => { d.Offers[1][8] = 0.03; d.Offers[1][13] = new Date('2026-12-15T20:00:00Z'); d.Offers[1][14] = new Date('2026-12-07T20:00:00Z'); });   // a percent credit and date cells
  w.E.call('ripple_'); setOffer('Accepted')(w); const shown = w.b.getSheetByName('Offers').getDataRange().getDisplayValues()[1];
  tap(w, seenOf(shown)); pass15(w); t(/pending/i.test(st(w).listing) && /^Applied/.test(lastTap(w)), 'the Office\'s displayed copy of date and percent cells matches (' + lastTap(w) + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); const r = tab(w, 'Offers')[1];
  tap(w, JSON.stringify({ b: r[2], a: r[3], p: r[5], w: r[0], f: r[6], e: r[7], c: r[8], d: r[13], i: r[14], m: r[12], s: 'SOC 2.5%', t: r[16] || '' })); pass15(w);
  t(!/pending/i.test(st(w).listing), 'a tap on different selling-office compensation terms does not bind (' + lastTap(w) + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Paperwork checked')(w); evidence('Independent audit')(w);
  setOffer('Replaced')(w); w.b.getSheetByName('Offers').appendRow([new Date(Date.now() + 3600e3), F.HOME, tab(w, 'Offers')[1][2], '', '', 640000, 'Cash', '', '', 'Accepted']); pass15(w);
  t(!/pending/i.test(st(w).listing), 'paperwork rows (buyers | price) never bind to a replacement offer received after they were written (' + st(w).listing + ')'); }
{ const office = fs.readFileSync(path.join(__dirname, '../office/index.html'), 'utf8'), desk = fs.readFileSync(path.join(__dirname, '../app/src/extras.js'), 'utf8');
  t(/data-seen="\$\{esc\(offerSeen\(ex\[0\]\)\)\}"/.test(office) && /offerSeen\(ex\[0\]\) !== seen/.test(office) && /, seen, ''\]\]/.test(office), 'Office: the tap writes the offer as it was drawn on screen, and refuses if it changed');
  t(/data-seen="\$\{esc\(ui\.mutualSure \|\| offerSeen\(ex\[0\]\)\)\}"/.test(desk) && /offerSeen\(ex\[0\]\) !== seen/.test(desk) && /, seen, ''\]\]/.test(desk), 'Desk: the same, on both taps'); }
// 21. fresh review of the combined fixes (b33675e)
{ const w = world(d => { d.Deals.push([new Date(), F.HOME, 'Both', 'Offer accepted', '', '', '', '', '', '']); }); w.E.call('ripple_');   // dual agency, blank price
  setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); setOffer('Received')(w); pass15(w); pass15(w);
  t(!/pending/i.test(st(w).listing) && st(w).pub !== 'Under contract', 'a listing home with a "Both" Deals row and no Accepted offer never binds a tap to it (' + st(w).listing + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); setOffer('Received')(w);   // tap, then "Not accepted after all" before the pass
  evidence('Broker confirmed in Office', { st: 'Cancelled', link: 'Office tap 2026-12-02 10:05 · zz', seen: '' })(w); pass15(w);
  setOffer('Accepted')(w); pass15(w); pass15(w);
  t(!/pending/i.test(st(w).listing) && /^Not applied: cancelled/.test(String(tab(w, 'Mutual acceptance')[1][9] || '')), 'a Confirm taken back with "Not accepted after all" before it was applied never moves the home later (' + st(w).listing + ' / ' + tab(w, 'Mutual acceptance')[1][9] + ')');
  tap(w, seenOf(tab(w, 'Offers')[1]), '2026-12-03 09:00'); pass15(w); t(/pending/i.test(st(w).listing), 'his new tap does'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);
  evidence('Broker confirmed in Office', { offer: key(), st: 'Withdrawn', link: 'Office tap 2026-12-02 12:40 · w1', when: '2026-12-02 12:40' })(w);
  evidence('Broker confirmed in Office', { seen: seenOf(tab(w, 'Offers')[1]), link: 'Office tap 2026-12-02 12:41 · t2', when: '2026-12-02 12:41' })(w); pass15(w);
  const rs = tab(w, 'Mutual acceptance').slice(1).map(r => String(r[9] || ''));
  t(/pending/i.test(st(w).listing) && /^Not applied: you confirmed this offer again afterwards/.test(rs[1]), 'a withdrawal followed by a tap provably later (below it, a later minute) for the exact offer: the tap stands and the withdrawal says why it was not applied (' + rs.join(' | ') + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w); w.E.call('watch_');
  setL('Active')(w); pass15(w); w.E.call('watch_'); tap(w, seenOf(tab(w, 'Offers')[1]), '2026-12-04 09:00'); pass15(w); w.E.call('watch_');
  const td = tab(w, 'To do').slice(1).map(r => r[1] + ':' + r[3] + '@' + r[4]), fnk = tab(w, 'Follower notices').slice(1).map(r => String(r[7]));
  t(/pending/i.test(st(w).listing) && td.filter(x => /Public page: mark it under contract/.test(x)).length === 2 && td.filter(x => /^social:Under contract/.test(x)).length === 2 && td.filter(x => /Pending package/.test(x)).length === 2, 'after Chris sets Active himself, the next contract queues its own page update, posts and package once (' + td.filter(x => /contract|package/i.test(x)).join(', ') + ')');
  t(fnk.filter(x => /^pending:/.test(x)).length === fnk.filter(x => /^pending:/.test(x)).filter((x, i, a) => a.indexOf(x) === i).length, 'no follower notice key is made twice');
  pass15(w); w.E.call('watch_'); t(tab(w, 'To do').length - 1 === td.length, 'and nothing is queued again on later passes'); }
// 22. independent review of f32d1a7
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);   // confirmed by his tap
  w.b.getSheetByName('Offers').getRange(2, 7).setValue('FHA'); pass15(w);   // amended terms: held
  evidence('Paperwork checked')(w); evidence('Independent audit')(w); pass15(w); pass15(w);   // paperwork and audit on the amended terms, no new tap
  const conf = tab(w, 'Mutual acceptance').slice(1).filter(r => /^confirmed$/i.test(String(r[6]))).pop();
  t(/pending/i.test(st(w).listing) && /^held:/i.test(String(conf[7] || '')), 'amended terms stay held for Chris even after paperwork and audit on them; the Office still asks him to confirm (' + String(conf[7]).slice(0, 30) + ')');
  tap(w, seenOf(tab(w, 'Offers')[1]), '2026-12-03 09:00'); pass15(w);
  const conf2 = tab(w, 'Mutual acceptance').slice(1).filter(r => /^confirmed$/i.test(String(r[6]))).pop();
  t(/pending/i.test(st(w).listing) && !/^held:/i.test(String(conf2[7] || '')) && /^Applied .*: the changed terms are confirmed/.test(lastTap(w)), 'his tap on the amended terms clears the hold and says so (' + lastTap(w) + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Paperwork checked', { seen: 'x|1' })(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);
  setL('Active')(w); pass15(w); pass15(w);
  w.b.getSheetByName('Mutual acceptance').deleteRow(2);   // a row deleted from the tab shifts every later row up
  tap(w, seenOf(tab(w, 'Offers')[1]), '2026-12-03 09:00'); pass15(w);
  t(/pending/i.test(st(w).listing) && /^Applied/.test(lastTap(w)), 'a new tap counts even after a row above it was deleted (' + lastTap(w) + ')'); }
{ const w = world(); w.E.call('ripple_'); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);   // parked: nothing accepted
  const sh = w.b.getSheetByName('Mutual acceptance'); sh.getRange(2, 1).setValue(new Date(Date.now() - 3 * 3600e3)); setOffer('Accepted')(w); pass15(w); pass15(w);
  t(!/pending/i.test(st(w).listing) && /within two hours/.test(lastTap(w)), 'a tap parked for hours never binds when an offer is marked accepted later (' + lastTap(w) + ')'); }
{ const w = world(d => { d.Listings[1][3] = 'Pending'; }); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);
  setL('Sold')(w); pass15(w); const mem = JSON.parse(w.E.call('bigGet_', w.E.ctx.PropertiesService.getScriptProperties(), 'ripple'))['4242 practice ln'];
  t(!mem.cyc, 'closing is not counted as a return to the market (cyc ' + mem.cyc + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);
  w.b.getSheetByName('Offers').getRange(2, 7).setValue('FHA'); evidence('Paperwork checked')(w); evidence('Independent audit')(w); pass15(w); pass15(w);   // amended and held
  const kB = w.E.call('offerKey_', tab(w, 'Offers')[1]); setOffer('Received')(w);   // "Not accepted after all": the screens withdraw the newest fully evidenced offer (the amended one)
  evidence('Broker confirmed in Office', { offer: kB, st: 'Withdrawn', link: 'Office tap 2026-12-03 10:00 · wd', by: 'Agent, in the Office', seen: '' })(w); pass15(w);
  t(/active/i.test(st(w).listing) && /^Applied .*back on the market/.test(lastTap(w)), 'withdrawing a held, amended contract puts the home back on the market (' + st(w).listing + ' / ' + lastTap(w) + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w); w.E.call('watch_');
  setL('Sold')(w); pass15(w); setL('Active')(w); pass15(w); tap(w, seenOf(tab(w, 'Offers')[1]), '2026-12-05 09:00'); pass15(w); w.E.call('watch_');
  const n = tab(w, 'To do').slice(1).filter(r => /Public page: mark it under contract/.test(String(r[3]))).length;
  t(/pending/i.test(st(w).listing) && n === 2, 'a new contract after Sold then Active queues its own page task (' + n + ' / ' + st(w).listing + ' / ' + lastTap(w) + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);   // withdrawal and a re-tap in the same minute: order unclear
  evidence('Broker confirmed in Office', { offer: key(), st: 'Withdrawn', link: 'Office tap 2026-12-02 12:40 · w1', when: '2026-12-02 12:40' })(w);
  evidence('Broker confirmed in Office', { seen: seenOf(tab(w, 'Offers')[1]), link: 'Office tap 2026-12-02 12:40 · t2', when: '2026-12-02 12:40' })(w); pass15(w);
  t(/active/i.test(st(w).listing) && /^Not applied: it is not clear this was tapped after/.test(lastTap(w)), 'a Confirm in the same minute as the withdrawal: the home goes Active and he is asked to confirm again (' + st(w).listing + ' / ' + lastTap(w) + ')');
  evidence('Broker confirmed in Office', { seen: seenOf(tab(w, 'Offers')[1]), link: 'Office tap 2026-12-02 12:50 · t3', when: '2026-12-02 12:50' })(w); pass15(w);
  t(/pending/i.test(st(w).listing) && /^Applied/.test(lastTap(w)), 'his next tap moves it (' + lastTap(w) + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);   // a tap dated before the withdrawal but sitting below it
  evidence('Broker confirmed in Office', { offer: key(), st: 'Withdrawn', link: 'Office tap 2026-12-02 12:40 · w1', when: '2026-12-02 12:40' })(w);
  evidence('Broker confirmed in Office', { seen: seenOf(tab(w, 'Offers')[1]), link: 'Office tap 2026-12-02 12:38 · t2', when: '2026-12-02 12:38' })(w); pass15(w);
  t(/active/i.test(st(w).listing), 'a Confirm dated before the withdrawal never keeps it under contract (' + st(w).listing + ')'); }
// 23. Chris, Dec 2, 2026: a row saying his sent email confirms it is brought to him
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker outbound email')(w); pass15(w); pass15(w);
  t(!/pending/i.test(st(w).listing) && st(w).pub !== 'Under contract', 'a "Broker outbound email" row alone moves nothing (' + st(w).listing + ')');
  t(tab(w, 'What happened').filter(r => /a row says your sent email confirms mutual acceptance/i.test(String(r[2]))).length === 1, 'and Chris is asked, once, to open it and tap Confirm');
  evidence('Broker confirmed in Office', { link: 'Office tap 2026-12-03 09:00' })(w); pass15(w); t(/pending/i.test(st(w).listing), 'his tap then moves it'); }
// 24. a stale Office or Desk tab (or a hand edit) writing Pending to the Sellers tab never shows the sellers under contract
{ const w = world(); w.E.call('ripple_'); const sh = w.b.getSheetByName('Sellers'), i = tab(w, 'Sellers').findIndex(r => r[0] === F.CODE);
  sh.getRange(i + 1, 6).setValue('Pending'); const v = w.E.get({ api: 'seller', code: F.CODE });
  t(v.ok && !/pending|contract/i.test(String(v.status)), 'the seller portal reads under contract only from Listings (' + v.status + ')');
  setL('Pending')(w); const v2 = w.E.get({ api: 'seller', code: F.CODE }); t(/pending/i.test(String(v2.status)), 'and shows it once Listings says Pending (' + v2.status + ')'); }
// 25. independent review of c803d33
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);   // confirmed A
  w.b.getSheetByName('Offers').getRange(2, 7).setValue('FHA'); pass15(w);   // amended: held
  evidence('Broker outbound email')(w); pass15(w);   // only an email row on the amended terms
  const office = fs.readFileSync(path.join(__dirname, '../office/index.html'), 'utf8'), desk = fs.readFileSync(path.join(__dirname, '../app/src/extras.js'), 'utf8');
  t(/has\(o, \/\^broker confirmed in office\/i\)/.test(office) && /has\(o, \/\^broker confirmed in office\/i\)/.test(desk), 'Office and Desk: an email row is never taken as the offer the engine confirmed');
  const kA = tab(w, 'Mutual acceptance')[1][2]; setOffer('Received')(w);
  evidence('Broker confirmed in Office', { offer: kA, st: 'Withdrawn', link: 'Office tap 2026-12-03 10:00 · wa', by: 'Agent, in the Office', seen: '' })(w); pass15(w);
  t(/active/i.test(st(w).listing), 'Not accepted after all on a held amended contract with only an email on the new terms puts it back on the market (' + st(w).listing + ' / ' + lastTap(w) + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);   // held, then he withdraws the amended (accepted now) offer with no evidence on it
  w.b.getSheetByName('Offers').getRange(2, 7).setValue('FHA'); pass15(w); const kB = w.E.call('offerKey_', tab(w, 'Offers')[1]);
  evidence('Broker confirmed in Office', { offer: kB, st: 'Withdrawn', link: 'Office tap 2026-12-03 10:00 · wb', by: 'Agent, in the Office', seen: '' })(w); pass15(w);
  t(/active/i.test(st(w).listing), 'while held, withdrawing the offer accepted now puts it back on the market (' + st(w).listing + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);   // withdrawal processed, then a same-minute tap on a later pass
  evidence('Broker confirmed in Office', { offer: key(), st: 'Withdrawn', link: 'Office tap 2026-12-02 12:40 · w1', when: '2026-12-02 12:40' })(w); pass15(w); t(/active/i.test(st(w).listing), 'setup: withdrawn');
  evidence('Broker confirmed in Office', { seen: seenOf(tab(w, 'Offers')[1]), link: 'Office tap 2026-12-02 12:40 · t2', when: '2026-12-02 12:40' })(w); pass15(w);
  t(/pending/i.test(st(w).listing) && /^Applied/.test(lastTap(w)), 'a tap written after the engine already applied the withdrawal is provably later, whatever its clock says (' + lastTap(w) + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);
  evidence('Broker confirmed in Office', { offer: key(), st: 'Withdrawn', link: 'Office tap 2026-12-02 12:40 · w1', when: '2026-12-02 12:40' })(w); pass15(w);
  const n0 = tab(w, 'What happened').filter(r => /a row says your sent email/i.test(String(r[2]))).length;
  evidence('Broker outbound email', { when: '2026-12-02 13:30' })(w); pass15(w); pass15(w);
  const n1 = tab(w, 'What happened').filter(r => /a row says your sent email/i.test(String(r[2]))).length;
  t(/active/i.test(st(w).listing) && n1 === n0 + 1, 'an email row after a withdrawal is flagged for Chris once and moves nothing (' + n0 + '->' + n1 + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);
  evidence('Broker outbound email', { offer: key(), st: 'Withdrawn', link: 'https://mail.google.com/mail/#sent/x', by: 'Chris (his sent email)' })(w); pass15(w);
  t(/pending/i.test(st(w).listing), 'an email row marked Withdrawn never moves the home (' + st(w).listing + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w); w.E.call('watch_');
  w.b.getSheetByName('Deals').appendRow([new Date(Date.now() - 60000), F.HOME, 'Listing', 'Closed', 640000, '', '', '', '', '']); setL('Sold')(w); pass15(w); w.E.call('watch_');
  setL('Active')(w); pass15(w); tap(w, seenOf(tab(w, 'Offers')[1]), '2026-12-05 09:00'); pass15(w); w.E.call('watch_');
  t(/pending/i.test(st(w).listing), 'a relisted home with an old Closed Deals row can go under contract again (' + st(w).listing + ' / ' + lastTap(w) + ')');
  setL('Sold')(w); pass15(w); w.E.call('watch_');
  const n = tab(w, 'To do').slice(1).filter(r => /Public page: mark it sold/.test(String(r[3]))).length, s2 = tab(w, 'To do').slice(1).filter(r => /^Sold$/.test(String(r[3]))).length;
  t(n === 2 && s2 === 2, 'the second sale queues its own page task and sold posts (' + n + ', ' + s2 + ')'); }
// 26. independent review of f2249d5, and stale-screen writes to the seller timeline
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);
  w.b.getSheetByName('Deals').appendRow([new Date(Date.now() - 60000), F.HOME, 'Listing', 'Closed', 640000, '', '', '', '', '']); setL('Sold')(w); pass15(w);
  setL('Active')(w); pass15(w); w.E.cache.clear(); const p1 = st(w).pub;
  tap(w, seenOf(tab(w, 'Offers')[1]), '2026-12-05 09:00'); pass15(w); w.E.cache.clear(); const p2 = st(w).pub;
  t(p1 === 'For sale' && p2 === 'Under contract', 'a relisted home after a sale: the public page says For sale, then Under contract, not Sold (' + p1 + ', ' + p2 + ')');
  const office = fs.readFileSync(path.join(__dirname, '../office/index.html'), 'utf8');
  t(/d && \/closed\|sold\/i\.test\(d\.status \|\| ''\) && !st\.trim\(\)/.test(office) && /if \(closed\) await setListingStatus\(a, 'Sold'\)/.test(office), 'Office: the Listings status beats an older Deals Closed row, and closing from the Office sets Listings Sold');
  const v = w.E.get({ api: 'seller', code: F.CODE }), muts = (v.timeline || []).filter(x => /mutual/i.test(x.what));
  t(muts.length === 1 && muts[0].at > Date.now() - 600000, 'the second contract shows its own Mutual acceptance step, not the first one (' + muts.length + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);   // review P2: an old withdrawal of a key that becomes the accepted one again
  const k640 = tab(w, 'Mutual acceptance')[1][2];
  evidence('Broker confirmed in Office', { offer: k640, st: 'Withdrawn', link: 'Office tap 2026-12-02 12:40 · w1', when: '2026-12-02 12:40' })(w); pass15(w); t(/active/i.test(st(w).listing), 'setup: withdrawn');
  w.b.getSheetByName('Offers').getRange(2, 6).setValue(630000); pass15(w); tap(w, seenOf(tab(w, 'Offers')[1]), '2026-12-03 09:00'); pass15(w); t(/pending/i.test(st(w).listing), 'setup: re-contracted at the new price');
  w.b.getSheetByName('Offers').getRange(2, 6).setValue(640000); pass15(w); pass15(w); pass15(w);
  t(/pending/i.test(st(w).listing), 'amended back to an offer withdrawn long ago: stays under contract and held, never back on the market by itself (' + st(w).listing + ')'); }
{ const w = world(); w.E.call('ripple_');   // a stale Office's seller-dates form on a home that is for sale
  const sh = w.b.getSheetByName('Sellers'), i = tab(w, 'Sellers').findIndex(r => r[0] === F.CODE);
  w.b.getSheetByName('Seller timeline').appendRow([new Date(), F.HOME, 'Mutual acceptance', '', 'Done']); w.b.getSheetByName('Seller timeline').appendRow([new Date(), F.HOME, 'Closing day', '', '']);
  sh.getRange(i + 1, 6, 1, 3).setValues([['Closed', '', new Date()]]); const v = w.E.get({ api: 'seller', code: F.CODE });
  t(v.ok && !/closed|pending/i.test(String(v.status)) && !v.closed && !(v.timeline || []).some(x => /mutual|closing/i.test(x.what)), 'contract steps or Closed written to the portal by a stale screen never show while Listings says for sale (' + v.status + ', ' + (v.timeline || []).map(x => x.what).join('/') + ')'); }
// 27. independent review of fd14a85: earlier contracts are marked when the home returns to the market
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);
  w.b.getSheetByName('Seller timeline').appendRow(['2026-12-04', F.HOME, 'Home inspection', 'first buyers', '']);
  evidence('Broker confirmed in Office', { offer: key(), st: 'Withdrawn', link: 'Office tap 2026-12-02 12:40 · w1', when: '2026-12-02 12:40' })(w); pass15(w); t(/active/i.test(st(w).listing), 'setup: withdrawn');
  tap(w, seenOf(tab(w, 'Offers')[1]), '2026-12-03 09:00'); pass15(w);
  w.b.getSheetByName('Seller timeline').appendRow([new Date(new Date().toDateString()), F.HOME, 'Earnest money deposited', '', 'Done']);   // today, midnight: a step of the current contract
  w.b.getSheetByName('Seller timeline').appendRow(['', F.HOME, 'Appraisal', 'ordered', '']);   // undated, with a note
  const v = w.E.get({ api: 'seller', code: F.CODE }), wh = (v.timeline || []).map(x => x.what);
  t(/pending/i.test(st(w).listing) && wh.filter(x => /mutual/i.test(x)).length === 1 && wh.indexOf('Home inspection') < 0 && wh.indexOf('Earnest money deposited') >= 0 && wh.indexOf('Appraisal') >= 0,
    'after a withdrawal and a new contract the portal shows one Mutual acceptance, none of the first buyers\' steps, and every step of the current contract (' + wh.join(' / ') + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w); setL('Sold')(w); pass15(w);
  setL('Active')(w); pass15(w); tap(w, seenOf(tab(w, 'Offers')[1]), '2026-12-05 09:00'); pass15(w); setL('Sold')(w); pass15(w);
  const v = w.E.get({ api: 'seller', code: F.CODE }), wh = (v.timeline || []).map(x => x.what);
  t(wh.filter(x => /closing day/i.test(x)).length === 1 && v.closed && v.closed > Date.now() - 600000, 'the second sale has its own Closing day step and closing date (' + wh.join(' / ') + ')'); }
{ const w = world(d => { d.Listings[1][3] = 'Pending'; }); w.E.call('ripple_');   // a normal close: Office writes Sellers Closed and Listings Sold
  const i = tab(w, 'Sellers').findIndex(r => r[0] === F.CODE); w.b.getSheetByName('Sellers').getRange(i + 1, 6, 1, 3).setValues([['Closed', '', new Date()]]); setL('Sold')(w);
  const v = w.E.get({ api: 'seller', code: F.CODE }); t(/closed/i.test(String(v.status)) && v.closed, 'a close from the Office shows the sellers the closed view (' + v.status + ')'); }
// 28. independent review of 8b98a6f
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);   // Active set by mistake, then Pending again
  w.b.getSheetByName('Seller timeline').appendRow(['2026-12-04', F.HOME, 'Home inspection', '', '']);
  setL('Active')(w); pass15(w); setL('Pending')(w); pass15(w);
  const wh = (w.E.get({ api: 'seller', code: F.CODE }).timeline || []).map(x => x.what);
  t(wh.filter(x => /mutual/i.test(x)).length === 1 && wh.indexOf('Home inspection') >= 0, 'an Active set by mistake and undone keeps the contract\'s steps (' + wh.join(' / ') + ')'); }
{ const office = fs.readFileSync(path.join(__dirname, '../office/index.html'), 'utf8'), desk = fs.readFileSync(path.join(__dirname, '../app/src/extras.js'), 'utf8');
  t(/sameHome\(r\[1\], a\) && !\/\^earlier contract\/i\.test\(String\(r\[4\] \|\| ''\)\.trim\(\)\)\)\.forEach/.test(office) && /sameHome\(r\[1\], a\) && !\/\^earlier contract\/i\.test\(String\(r\[4\] \|\| ''\)\.trim\(\)\)\) mine\.push/.test(office) && /r\[2\] && !\/\^earlier contract\/i/.test(desk),
    'Office and Desk seller-dates never read, show or overwrite an earlier contract\'s steps'); }
// 29. independent review of 2398c99: steps are marked when the home leaves, restored if the same offer comes back
const tlWhat = w => (w.E.get({ api: 'seller', code: F.CODE }).timeline || []).map(x => x.what);
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);   // A: a step published while Active belongs to the next contract
  w.b.getSheetByName('Seller timeline').appendRow(['2026-12-04', F.HOME, 'Home inspection', 'first buyers', '']);
  evidence('Broker confirmed in Office', { offer: key(), st: 'Withdrawn', link: 'Office tap 2026-12-02 12:40 · w1', when: '2026-12-02 12:40' })(w); setOffer('Not accepted')(w); pass15(w);
  const r = tab(w, 'Offers')[1]; w.b.getSheetByName('Offers').appendRow([new Date(Date.now() + 3600e3), F.HOME, 'Second buyers', r[3], r[4], 650000, 'Cash', '', '', 'Accepted']); pass15(w);
  w.b.getSheetByName('Seller timeline').appendRow(['2026-12-20', F.HOME, 'Appraisal', 'ordered', '']);   // published while for sale
  tap(w, seenOf(w.b.getSheetByName('Offers').getDataRange().getDisplayValues().filter(x => x[2] === 'Second buyers')[0]), '2026-12-05 09:00'); pass15(w);
  const wh = tlWhat(w); t(/pending/i.test(st(w).listing) && wh.indexOf('Appraisal') >= 0 && wh.indexOf('Home inspection') < 0 && wh.filter(x => /mutual/i.test(x)).length === 1, 'a step published while the home was for sale shows for the new contract; the first buyers\' steps don\'t (' + st(w).listing + ' / ' + lastTap(w) + ' / ' + wh.join(' / ') + ')'); }
{ const w = world(d => { d.Listings[1][3] = 'Pending'; d.Offers[1][9] = 'Accepted'; }); w.E.call('ripple_'); pass15(w);   // B: Pending at deploy (no archive memory), Active by mistake, undone
  w.b.getSheetByName('Seller timeline').appendRow([new Date(), F.HOME, 'Mutual acceptance', '', 'Done']); w.b.getSheetByName('Seller timeline').appendRow(['2026-12-04', F.HOME, 'Home inspection', '', '']);
  setL('Active')(w); pass15(w); setL('Pending')(w); pass15(w);
  const wh = tlWhat(w); t(wh.indexOf('Home inspection') >= 0 && wh.filter(x => /mutual/i.test(x)).length === 1, 'a home Pending at deploy keeps its steps through an Active set by mistake and undone (' + wh.join(' / ') + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);   // C: a different buyer after his Active, Pending typed by Chris
  w.b.getSheetByName('Seller timeline').appendRow(['2026-12-04', F.HOME, 'Home inspection', 'first buyers', 'Done']);
  setL('Active')(w); setOffer('Terminated')(w); pass15(w);
  const r = tab(w, 'Offers')[1]; w.b.getSheetByName('Offers').appendRow([new Date(Date.now() + 3600e3), F.HOME, 'Second buyers', r[3], r[4], 650000, 'Cash', '', '', 'Accepted']); pass15(w);
  setL('Pending')(w); pass15(w);
  const wh = tlWhat(w); t(wh.indexOf('Home inspection') < 0, 'a different buyer\'s contract never shows the earlier buyers\' steps (' + wh.join(' / ') + ')'); }
// 30. independent review of 8e845a2
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);   // A withdrawn, B tapped, B Active by mistake and undone
  w.b.getSheetByName('Seller timeline').appendRow(['', F.HOME, 'Appraisal', '', '']);   // A's undated placeholder
  evidence('Broker confirmed in Office', { offer: key(), st: 'Withdrawn', link: 'Office tap 2026-12-02 12:40 · w1', when: '2026-12-02 12:40' })(w); setOffer('Not accepted')(w); pass15(w);
  const r = tab(w, 'Offers')[1]; w.b.getSheetByName('Offers').appendRow([new Date(Date.now() + 3600e3), F.HOME, 'Second buyers', r[3], r[4], 650000, 'Cash', '', '', 'Accepted']); pass15(w);
  tap(w, seenOf(w.b.getSheetByName('Offers').getDataRange().getDisplayValues().filter(x => x[2] === 'Second buyers')[0]), '2026-12-05 09:00'); pass15(w);
  w.b.getSheetByName('Seller timeline').appendRow(['', F.HOME, 'Appraisal', '', '']);   // the same undated placeholder, now for B
  setL('Active')(w); pass15(w); setL('Pending')(w); pass15(w);
  const wh = tlWhat(w); t(/pending/i.test(st(w).listing) && wh.filter(x => /mutual/i.test(x)).length === 1 && wh.filter(x => /appraisal/i.test(x)).length === 1, 'restoring B brings back only B\'s steps, never A\'s (one Mutual acceptance, one Appraisal: ' + wh.join(' / ') + ')'); }
{ const w = world(); w.E.call('ripple_'); setL('Pending')(w); pass15(w);   // Pending typed with no accepted offer, then Active, then a later Pending
  w.b.getSheetByName('Seller timeline').appendRow(['2026-12-04', F.HOME, 'Home inspection', 'first buyers', 'Done']);
  setL('Active')(w); pass15(w); setL('Pending')(w); pass15(w);
  t(tlWhat(w).indexOf('Home inspection') < 0, 'with no offer on file the engine cannot tell it is the same buyer, so earlier steps stay hidden (' + tlWhat(w).join(' / ') + ')'); }
// 31. independent review of dbc605e: memory lost between two contracts
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w); w.E.call('watch_');
  w.b.getSheetByName('Seller timeline').appendRow(['2026-12-04', F.HOME, 'Home inspection', 'first buyers', 'Done']);
  setL('Active')(w); setOffer('Terminated')(w); pass15(w);
  w.E.ctx.PropertiesService.getScriptProperties().deleteAllProperties ? w.E.ctx.PropertiesService.getScriptProperties().deleteAllProperties() : w.E.call('bigPut_', w.E.ctx.PropertiesService.getScriptProperties(), 'ripple', '');
  pass15(w);   // first pass after the loss only records
  const r = tab(w, 'Offers')[1]; w.b.getSheetByName('Offers').appendRow([new Date(Date.now() + 3600e3), F.HOME, 'Second buyers', r[3], r[4], 650000, 'Cash', '', '', 'Accepted']); pass15(w);
  tap(w, seenOf(w.b.getSheetByName('Offers').getDataRange().getDisplayValues().filter(x => x[2] === 'Second buyers')[0]), '2026-12-06 09:00'); pass15(w); w.E.call('watch_');
  setL('Active')(w); pass15(w); setL('Pending')(w); pass15(w);
  const wh = tlWhat(w), n = tab(w, 'To do').slice(1).filter(x => /Public page: mark it under contract/.test(String(x[3]))).length;
  t(wh.indexOf('Home inspection') < 0 && wh.filter(x => /mutual/i.test(x)).length === 1, 'after the engine\'s memory is lost, a restore never brings back the earlier buyers\' steps (' + wh.join(' / ') + ')');
  t(n >= 2, 'and the second contract still gets its own public page task (' + n + ')'); }
// 32. independent review of 74c3915: a home that drops out of memory never re-marks its current contract
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);
  setL('Active')(w); setOffer('Terminated')(w); pass15(w);
  const r = tab(w, 'Offers')[1]; w.b.getSheetByName('Offers').appendRow([new Date(Date.now() + 3600e3), F.HOME, 'Second buyers', r[3], r[4], 650000, 'Cash', '', '', 'Accepted']); pass15(w);
  tap(w, seenOf(w.b.getSheetByName('Offers').getDataRange().getDisplayValues().filter(x => x[2] === 'Second buyers')[0]), '2026-12-06 09:00'); pass15(w);   // second contract, different buyers
  w.b.getSheetByName('Seller timeline').appendRow(['2026-12-08', F.HOME, 'Home inspection', 'second buyers', 'Done']); pass15(w);
  setL('Removed')(w); pass15(w); setL('Pending')(w); pass15(w);
  const wh = tlWhat(w); t(wh.indexOf('Home inspection') >= 0 && wh.filter(x => /mutual/i.test(x)).length === 1, 'a listing removed and put back keeps its current contract\'s steps (' + wh.join(' / ') + ')'); }
// 33. independent review of dec3e4e: a restore keeps the return counted, so a lost memory never reuses it
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w); w.E.call('watch_');
  w.b.getSheetByName('Seller timeline').appendRow(['2026-12-04', F.HOME, 'Home inspection', 'first buyers', 'Done']);
  setL('Active')(w); pass15(w); setL('Pending')(w); pass15(w); w.E.call('watch_');   // Active by mistake, undone: c1 marked, then restored
  const mark = tab(w, 'Seller timeline').filter(x => x[1] === F.HOME && /^restored from c1/i.test(String(x[5] || ''))).length;
  w.E.ctx.PropertiesService.getScriptProperties().deleteAllProperties ? w.E.ctx.PropertiesService.getScriptProperties().deleteAllProperties() : w.E.call('bigPut_', w.E.ctx.PropertiesService.getScriptProperties(), 'ripple', '');
  pass15(w);   // first pass after the loss only records
  setL('Active')(w); setOffer('Terminated')(w); pass15(w);   // a real return
  const r = tab(w, 'Offers')[1]; w.b.getSheetByName('Offers').appendRow([new Date(Date.now() + 3600e3), F.HOME, 'Second buyers', r[3], r[4], 650000, 'Cash', '', '', 'Accepted']); pass15(w);
  tap(w, seenOf(w.b.getSheetByName('Offers').getDataRange().getDisplayValues().filter(x => x[2] === 'Second buyers')[0]), '2026-12-06 09:00'); pass15(w); w.E.call('watch_');
  const wh = tlWhat(w), n = tab(w, 'To do').slice(1).filter(x => /Public page: mark it under contract/.test(String(x[3]))).length,
    tags = tab(w, 'Seller timeline').filter(x => x[1] === F.HOME).map(x => String(x[4]).replace(/ \u00b7.*/, '')).filter(x => /^earlier/i.test(x));
  t(mark > 0, 'a restored step keeps a note of the return it came back from (' + mark + ')');
  t(wh.indexOf('Home inspection') < 0 && wh.filter(x => /mutual/i.test(x)).length === 1, 'after a restore and a lost memory, the next buyers never see the earlier buyers\' steps (' + wh.join(' / ') + ')');
  t(n >= 2 && tags.some(x => /\(c2\)/.test(x)), 'the real return is counted as c2 and the new contract gets its own public page task (' + n + ' / ' + tags.join(', ') + ')'); }
{ const office = fs.readFileSync(path.join(__dirname, '../office/index.html'), 'utf8');
  t(/'Seller timeline'!A" \+ mine\[j\] \+ ':E' \+ mine\[j\], values: \[want\[j\] \|\| \['', '', '', '', ''\]\]/.test(office), 'Office seller-dates writes and blanks A:E only, never the engine\'s restore note in F'); }
// Round 2 review, finding 2: an omitted term is never a wildcard, and amounts are compared exactly (no rounding)
['a', 's', 't', 'f', 'c'].forEach(k => { const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); const o = JSON.parse(seenOf(tab(w, 'Offers')[1])); delete o[k];
  tap(w, JSON.stringify(o)); pass15(w); t(!/pending/i.test(st(w).listing), 'a tap whose Seen leaves out "' + k + '" does not bind (' + lastTap(w) + ')'); });
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); const r = tab(w, 'Offers')[1]; tap(w, seenOf(r)); pass15(w);
  t(/pending/i.test(st(w).listing), 'setup: a full Seen still binds and moves the home (' + lastTap(w) + ')'); }
{ const w = world(); const r = offerRow(w).slice(), k1 = w.E.call('offerKey_', r); r[7] = Number(r[7] || 0) + 0.4; const k2 = w.E.call('offerKey_', r);
  const r2 = offerRow(w).slice(); r2[8] = 0.03; const r3 = r2.slice(); r3[8] = 0.0275;
  t(k1 !== k2, 'an earnest-money change smaller than a dollar is a new offer revision'); t(w.E.call('offerKey_', r2) !== w.E.call('offerKey_', r3), 'a 3% vs 2.75% seller credit is a new offer revision'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Paperwork checked', { seen: JSON.stringify({ b: offerRow(w)[2], p: offerRow(w)[5], w: offerRow(w)[0] }) })(w); evidence('Independent audit')(w); pass15(w);
  t(!/pending/i.test(st(w).listing), 'paperwork evidence that lists only buyers, price and time does not bind (' + st(w).listing + ')'); }
// Round 3 review, finding 2: amounts keep their type and units; blank, zero, signs and text never collapse into one value
{ const w = world(), base = offerRow(w).slice(), k = r => w.E.call('offerKey_', r), v = (col, x) => { const r = base.slice(); r[col] = x; return k(r); };
  t(v(7, '') !== v(7, 0), 'a blank earnest money and 0 are different revisions');
  t(v(8, '$5,000') !== v(8, '5000 credit') && v(8, '$5,000') !== v(8, 5000), 'a seller credit written as text with a unit is not the same as another wording or a bare number');
  t(v(8, '-5000') !== v(8, '5000'), 'a sign is kept');
  t(v(8, '3%') !== v(8, '3'), 'a percent and a bare 3 are different');
  t(v(7, 'TBD') !== v(7, ''), 'malformed text is kept, never read as blank'); }
// Chris, Dec 3, 2026: this release requires his tap; after a withdrawal or Active only a fresh tap counts (an email row and paperwork never do)
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); tap(w, seenOf(tab(w, 'Offers')[1])); pass15(w);
  t(/pending/i.test(st(w).listing), 'setup: tapped home is under contract');
  w.b.getSheetByName('Listings').getRange(2, 4).setValue('Active'); pass15(w); pass15(w);
  evidence('Broker outbound email')(w); evidence('Paperwork checked')(w); evidence('Independent audit')(w); pass15(w); pass15(w);
  t(/active/i.test(st(w).listing) && st(w).pub !== 'Under contract', 'after Active, a sent-email row plus paperwork and audit never put it back under contract (' + st(w).listing + ')');
  tap(w, seenOf(tab(w, 'Offers')[1]), '2026-12-04 09:00'); pass15(w);
  t(/pending/i.test(st(w).listing) && /^Applied/.test(lastTap(w)), 'his fresh tap does (' + lastTap(w) + ')'); }
{ const w = world(); w.E.call('ripple_'); setOffer('Accepted')(w); evidence('Broker outbound email')(w); pass15(w); try { w.E.call('watch_'); } catch (e) { }
  t(tab(w, 'To do').slice(1).some(r => r[1] === 'tc' && /mutual acceptance/i.test(String(r[3]))), 'with a sent-email row waiting for his tap, the paperwork check still runs (tc row)'); }
console.log((fail ? 'FAIL' : 'PASS') + ': deal stage moves only on positive evidence (' + pass + ' checks' + (fail ? ', ' + fail + ' failed' : '') + ')');
process.exit(fail ? 1 : 0);
