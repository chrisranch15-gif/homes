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
const key = (price) => '4242 practice ln|' + OFFER_AT + '|' + (price || 640000);
const evidence = (ev, o) => w => { const sh = w.b.getSheetByName('Mutual acceptance') || w.b.insertSheet('Mutual acceptance');
  if (!sh.getLastRow()) sh.appendRow(['When', 'Home', 'Offer', 'Evidence', 'Evidence link', 'Confirmed by', 'Status', 'Note']);
  sh.appendRow([new Date(), F.HOME, (o && o.offer) || key(), ev, o && 'link' in o ? o.link : 'https://mail.google.com/mail/#all/practice', o && 'by' in o ? o.by : 'Chris', (o && o.st) || 'Confirmed', '']); };

// 1. free text never moves anything clients see
['Accepted - waiting on seller initials', 'Mutual acceptance NOT confirmed', 'Mutual acceptance not confirmed', 'Pending review', 'Under contract?', 'accepted pending initials', 'Not accepted', 'Received'].forEach(st => {
  const o = after(world(), setOffer(st)); t(!contract(o), 'free-text offer status "' + st + '" moved the home to under contract: ' + JSON.stringify(o)); });
['Pending', 'Mutual acceptance not confirmed', 'Under contract (unverified)'].forEach(st => {
  const o = after(world(), w => w.b.getSheetByName('Deals').appendRow([new Date(), F.HOME, 'Listing', st, 640000, '', '', '', '', ''])); t(!contract(o), 'Deals status "' + st + '" moved the home: ' + JSON.stringify(o)); });
// 2. "Accepted" alone starts the internal paperwork check, nothing client-facing
{ const o = after(world(), setOffer('Accepted')); t(!contract(o), 'Accepted without evidence moved the home: ' + JSON.stringify(o)); t(o.todo.some(x => x === 'tc:Mutual acceptance'), 'an accepted offer should still start the internal paperwork check (tc row)'); }
// 3. Chris's own confirmation (Office tap or outbound email) for this offer moves everything
['Broker confirmed in Office', 'Broker outbound email'].forEach(ev => {
  const o = after(world(), w => { setOffer('Accepted')(w); evidence(ev)(w); });
  t(o.pub === 'Under contract', ev + ': public page shows Under contract'); t(/pending/i.test(o.seller) && /pending/i.test(o.portal), ev + ': seller portal moves to Pending');
  t(/pending/i.test(o.listing), ev + ': Listings shows Pending'); t(o.timeline.indexOf('Mutual acceptance') >= 0, ev + ': seller timeline gets Mutual acceptance');
  t(o.todo.some(x => x === 'social:Under contract') && o.todo.some(x => x === 'marketing:Pending package'), ev + ': under-contract posts and package are queued for Chris'); });
// 4. evidence that doesn't fully match is not evidence
[['a different offer revision (countered price)', { offer: key(650000) }], ['no link to the email or document', { link: '' }], ['no one named as confirming', { by: '' }], ['status Proposed, not Confirmed', { st: 'Proposed' }], ['an unknown evidence type', null]].forEach(([why, o]) => {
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
{ const old = path.join(os.tmpdir(), 'Code-main.gs'); fs.writeFileSync(old, cp.execSync('git show origin/main:source/apps-script/Code.gs', { cwd: path.join(__dirname, '../..') }));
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

// 10. the Office and the Desk give the engine's answer (dates as text, as the Sheets connector returns them, or as Dates)
{ const grab = f => { const src = fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), a = src.indexOf('function offerWhenJs'), b = src.indexOf('return out; }', src.indexOf('function mutualStateJs')) + 'return out; }'.length;
    return new Function(src.slice(a, b) + '\nreturn { mutualStateJs, offerKeyJs };')(); };
  const E = loadEngine({ books: { P: new Book('P', F.data()) }, props: { SHEET_ID: 'P' } }), hk = s => E.call('homeKey_', s);
  const cases = [];
  const off = (when, price, st) => [when, F.HOME, 'B', 'A', 'R', price, '', '', '', st];
  const mu = (o, ev, st, link, by) => [new Date(), F.HOME, o, ev, link === undefined ? 'https://x' : link, by === undefined ? 'Chris' : by, st, ''];
  const k1 = '4242 practice ln|2026-11-30 10:15|640000';
  cases.push([[off('2026-11-30 10:15', 640000, 'Accepted')], [mu(k1, 'Broker confirmed in Office', 'Confirmed')]]);
  cases.push([[off(new Date('2026-11-30T18:15:00Z'), 640000, 'Accepted')], [mu(k1, 'Broker outbound email', 'Confirmed')]]);
  cases.push([[off('11/30/2026 10:15:00', 640000, 'Accepted')], [mu(k1, 'Paperwork checked', 'Confirmed'), mu(k1, 'Independent audit', 'Confirmed')]]);
  cases.push([[off('2026-11-30 10:15', 640000, 'Accepted')], [mu(k1, 'Paperwork checked', 'Confirmed')]]);
  cases.push([[off('2026-11-30 10:15', 650000, 'Accepted')], [mu(k1, 'Broker confirmed in Office', 'Confirmed')]]);
  cases.push([[off('2026-11-30 10:15', 640000, 'Accepted - pending initials')], [mu(k1, 'Broker confirmed in Office', 'Confirmed')]]);
  cases.push([[off('2026-11-30 10:15', 640000, 'Accepted')], [mu(k1, 'Broker confirmed in Office', 'Confirmed'), mu(k1, 'Broker confirmed in Office', 'Withdrawn')]]);
  cases.push([[off('2026-11-30 10:15', 640000, 'Accepted')], [mu(k1, 'Broker confirmed in Office', 'Withdrawn'), mu(k1, 'Broker confirmed in Office', 'Confirmed')]]);
  cases.push([[off('2026-11-30 10:15', 640000, 'Accepted')], [mu(k1, 'Broker confirmed in Office', 'Confirmed', '', 'Chris')]]);
  for (const f of ['office/index.html', 'app/src/extras.js']) { const J = grab(f);
    cases.forEach(([o, m], i) => { const eng = E.call('mutualState_', n => n === 'Offers' ? [['h']].concat(o) : n === 'Mutual acceptance' ? [['h']].concat(m) : []);
      const js = J.mutualStateJs(o, m, hk), a = JSON.stringify(eng[hk(F.HOME)] || {}), b = JSON.stringify(js[hk(F.HOME)] || {});
      t(a === b, f + ' case ' + (i + 1) + ' differs from the engine: ' + a + ' vs ' + b); }); }
  const exp = [true, true, true, false, false, false, false, true, false];
  cases.forEach(([o, m], i) => { const e = E.call('mutualState_', n => n === 'Offers' ? [['h']].concat(o) : n === 'Mutual acceptance' ? [['h']].concat(m) : []); t(!!(e[hk(F.HOME)] || {}).confirmed === exp[i], 'case ' + (i + 1) + ' expected confirmed=' + exp[i]); }); }
console.log((fail ? 'FAIL' : 'PASS') + ': deal stage moves only on positive evidence (' + pass + ' checks' + (fail ? ', ' + fail + ' failed' : '') + ')');
process.exit(fail ? 1 : 0);
