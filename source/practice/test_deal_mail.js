// Deal mail in ordinary code: the real engine (Code.gs) with a practice Sheet and a pretend Gmail. No AI, nothing sent.
// Run: node source/practice/test_deal_mail.js
'use strict';
const { loadEngine, Book } = require('./gas_sim'), { makeMailbox } = require('./mailbox');
const ME = 'chris@practice.invalid';
let n = 0, bad = 0; const ok = (c, what) => { n++; if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + what); };
const day = 864e5;
function sheet() {
  return {
    Listings: [['Address', 'City', 'Price', 'Status', 'Sellers', 'Page', 'Desk', 'Portal code', 'Listed', 'Photo'],
      ['4242 Practice Ln E', 'Bonney Lake', 650000, 'Pending', 'Sam Sample', '', 'https://desk.practice.invalid/4242', 'PX', '', ''],
      ['77 Other Home Rd', 'Renton', 400000, 'Active', 'Other Owners', '', '', 'ZZ', '', ''],
      ['512 Launch Ave', 'Kent', 500000, 'Preparing', 'New Sellers', '', '', 'LL', '', ''],
      ['900 Sold Ct', 'Auburn', 450000, 'Sold', 'Old Sellers', '', '', 'SS', '', '']],
    Sellers: [['Code', 'Sellers', 'Home', 'Page', 'Listed', 'Status', 'Photo day', 'Closed on', 'Emails', 'Settlement statement'],
      ['PX', 'Sam Sample', '4242 Practice Ln E', '', '', 'Pending', '', '', 'sam@sellers.invalid', ''],
      ['SS', 'Old Sellers', '900 Sold Ct', '', '', 'Closed', '', '', 'old@sellers.invalid', '']],
    Offers: [['Received', 'Address', 'Buyers', "Buyer's agent", 'Brokerage', 'Price', 'Financing', 'Earnest money', 'Seller credit asked', 'Status', 'Response due', 'Notes', 'Doc', 'Closing', 'Inspection'],
      ['2026-11-20', '4242 Practice Ln E', 'B', 'Pat Agent', 'R', 640000, '', '', '', 'Accepted', '', '', 'pat@buyeragent.invalid', '', '']],
    'Deal contacts': [['Home', 'Role', 'Name', 'Email', 'Phone', 'Source'],
      ['4242 Practice Ln E', 'Escrow', 'Erin', 'erin@escrowco.invalid', '', 'Chris'],
      ['77 Other Home Rd', 'Escrow', 'Erin', 'erin@escrowco.invalid', '', 'Chris'],
      ['4242 Practice Ln E', 'Lender', 'Lou', 'lou@lender.invalid', '', 'Chris']],
    'To do': [['When', 'Job', 'Address', 'Why', 'Ref', 'Status', 'Done at', 'Note']]
  };
}
const M = (from, subject, body, ago, extra) => Object.assign({ from, to: ME, subject, body, daysAgo: ago || 0.1 }, extra || {});
function setup(threads, mode) {
  const box = makeMailbox({ me: ME, threads });
  const E = loadEngine({ books: { P: new Book('P', sheet()) }, props: Object.assign({ SHEET_ID: 'P', OFFICE_KEY: 'k'.repeat(32) }, mode ? { DEAL_MAIL: mode } : {}), gmail: box.GmailApp, me: ME,
    fetch: () => { throw new Error('no AI in this test'); } });
  return { E, box, rows: () => (E.books.P.getSheetByName('Deal mail') || { rows: [] }).rows.slice(1), todo: () => E.books.P.getSheetByName('To do').rows.slice(1), pass: () => { E.cache.clear(); E.call('watch_'); } };
}

console.log('1. An empty check');
{ const S = setup([], 'on'); S.pass(); S.pass();
  ok(S.rows().length === 0, 'no new mail: no rows'); ok(S.E.log.fetches.length === 0, 'no model or outside calls'); ok(S.E.log.mail.length === 0 && S.box.log.sent.length === 0, 'no notifications or emails'); }

console.log('\n2. Matching');
const T = [
  { id: 'tA', messages: [M('Pat Agent <pat@buyeragent.invalid>', 'Repair addendum - 4242 Practice Ln E', 'See attached.', 0.5), M('Pat Agent <pat@buyeragent.invalid>', 'Re: Repair addendum', 'Following up, any word?', 0.1)] },
  { id: 'tB', messages: [M('Lou Lender <lou@lender.invalid>', 'Loan update', 'Underwriting cleared the file.')] },
  { id: 'tC', messages: [M('Erin <erin@escrowco.invalid>', 'Escrow opened', 'Opened today.')] },
  { id: 'tD', messages: [M('Someone <a@b.invalid>', 'Showing feedback 77 Other Home Rd', 'Loved the yard.')] },
  { id: 'tE', messages: [M('Someone <c@d.invalid>', 'Pre-listing question for 512 Launch Ave', 'When are photos?')] },
  { id: 'tF', messages: [M('Old <old@sellers.invalid>', 'Thanks again, 900 Sold Ct', 'Happy in the new place.')] },
  { id: 'tG', messages: [M('Market <news@x.invalid>', 'Prices near 4242 Practice Ln', 'Weekly.', 0.1, { headers: { 'List-Unsubscribe': '<mailto:u@x>' } })] },
  { id: 'tH', messages: [M('Buyer Agent <q@e.invalid>', 'Offer of 4242 dollars over list', 'On a different home.')] },
  { id: 'tI', messages: [M(ME, 'Re: Repair addendum - 4242 Practice Ln E', 'My own note.')] },
  { id: 'tJ', messages: [M('Title <t@title.invalid>', 'Files for 4242 Practice Ln and 77 Other Home', 'Two orders.')] }];
const S = setup(T, 'shadow'); S.pass();
const R = id => S.rows().filter(r => r[2] === id);
ok(R('tA').length === 2 && R('tA').every(r => r[3] === '4242 Practice Ln E'), 'each message from the buyer agent is a row on 4242 (2 messages, 2 rows)');
ok(R('tA')[0][7] === 'Address and a person on the deal' && R('tA')[1][7] === 'Earlier message in this thread', 'the reply without the address follows its thread');
ok(R('tB').length === 1 && R('tB')[0][3] === '4242 Practice Ln E' && R('tB')[0][7] === 'A person on this deal', 'the lender, who never names the address, is matched by Deal contacts');
ok(R('tC').length === 1 && R('tC')[0][9] === 'Which deal?' && R('tC')[0][4] === '4242 Practice Ln E / 77 Other Home Rd' && R('tC')[0][3] === '', 'escrow on two deals is held as "Which deal?" with both homes, not guessed');
ok(R('tD').length === 1 && R('tD')[0][3] === '77 Other Home Rd', 'an active listing is watched');
ok(R('tE').length === 1 && R('tE')[0][3] === '512 Launch Ave', 'a launching listing is watched');
ok(R('tF').length === 0, 'a sold home is not');
ok(R('tG').length === 0, 'a newsletter is not deal mail');
ok(R('tH').length === 0, 'a bare number (a price) is not an address');
ok(R('tI').length === 0, 'Chris’s own messages are not listed');
ok(R('tJ').length === 1 && R('tJ')[0][9] === 'Which deal?', 'an email naming two homes is held for Chris');
ok(R('tA')[0][10] === 'https://mail.google.com/mail/u/0/#all/tA' && R('tA')[0][11] === 'https://desk.practice.invalid/4242', 'each row links the original thread and that listing’s Desk');
ok(R('tD')[0][11] === '', 'a listing with no Desk yet gets no link (not a wrong one)');
ok(S.E.log.fetches.length === 0, 'matching made 0 model calls');
const before = S.rows().length; S.pass(); ok(S.rows().length === before, 'a second pass adds nothing: each message shows once');

console.log('\n3. Chris picks the home, and the thread remembers');
{ const k = 'k'.repeat(32), id = R('tC')[0][1];
  let r = S.E.post({ type: 'office', key: k, op: 'dealMail', id, listing: '900 Sold Ct' }); ok(r.ok === false, 'a home that is not one of the choices or a live listing is refused');
  r = S.E.post({ type: 'office', key: k, op: 'dealMail', id, listing: '77 Other Home Rd' });
  ok(r.ok && R('tC')[0][3] === '77 Other Home Rd' && R('tC')[0][9] === 'Assigned', 'assigning by message id sets the home and Status');
  S.box.threads.find(t => t.id === 'tC').messages.push({ id: 'mC2', from: 'Erin <erin@escrowco.invalid>', to: ME, subject: 'Re: Escrow opened', body: 'Earnest money received.', date: new Date().toISOString() });
  S.pass(); const c2 = S.rows().filter(r2 => r2[1] === 'mC2')[0];
  ok(c2 && c2[3] === '77 Other Home Rd' && c2[7] === 'You assigned this thread', 'the next message in that thread goes to the home Chris picked');
  r = S.E.post({ type: 'office', key: k, op: 'dealMail', id: 'mC2', status: 'Done' }); ok(r.ok && c2 && S.rows().filter(r2 => r2[1] === 'mC2')[0][9] === 'Done', 'marking one handled');
  r = S.E.post({ type: 'office', key: 'wrong'.repeat(7), op: 'dealMail', id: 'mC2', status: 'Done' }); ok(r.ok === false && r.reason === 'locked', 'the wrong office key changes nothing'); }

console.log('\n4. Flags (plain-word rules)');
{ const F = setup([
    { id: 'w', messages: [M('Erin <erin@escrowco.invalid>', 'Updated wire instructions 4242 Practice Ln', 'Please use our new bank details.')] },
    { id: 'l', messages: [M('Erin <erin@escrovco.invalid>', 'Closing docs 4242 Practice Ln', 'Sign here.')] },
    { id: 'n', messages: [M('Pat Agent <pat@buyeragent.invalid>', 'Form 35R 4242 Practice Ln', 'Buyers notice.')] },
    { id: 'p', messages: [M('Lou Lender <lou@lender.invalid>', 'Loan update', 'Docs to title Friday.')] }], 'on'); F.pass();
  const fl = id => (F.rows().filter(r => r[2] === id)[0] || [])[8];
  ok(/^Money or wire/.test(fl('w')), 'wire or bank details are flagged first');
  ok(/^Look-alike/.test(fl('l')), 'an address one letter off a known escrow company is flagged');
  ok(/deadline/.test(fl('n')), 'a 35R notice is flagged');
  ok(fl('p') === '', 'routine mail has no flag');
  const G = setup([
    { id: 'i', messages: [M('Pat Agent <pat@buyeragent.invalid>', 'Inspection response 4242 Practice Ln', 'Buyers ask for two repairs.')] },
    { id: 'a', messages: [M('Lou Lender <lou@lender.invalid>', 'Appraisal is in', 'Value came in at contract price.')] }], 'on'); G.pass();
  const gl = id => (G.rows().filter(r => r[2] === id)[0] || [])[8];
  ok(gl('i') === 'Inspection response', 'an inspection response is flagged');
  ok(gl('a') === 'Appraisal', 'an appraisal is flagged'); }

console.log('\n4b. Who counts as a party, and what deal mail may do in Gmail');
{ const P = setup([
    { id: 'cc', messages: [M('Unknown Sender <x@somewhere.invalid>', 'Quick question', 'Copying the lender here.', 0.1, { cc: 'Lou Lender <lou@lender.invalid>' })] },
    { id: 'to', messages: [M('Helper <h@other.invalid>', 'Docs', 'Sent to the buyer agent too.', 0.1, { to: ME + ', pat@buyeragent.invalid' })] },
    { id: 'sel', messages: [M('Sam Sample <sam@sellers.invalid>', 'Question', 'When do we hand over the keys?')] },
    { id: 'rm', messages: [M('Former Helper <ex@gone.invalid>', 'Hello again', 'Checking in.')] }], 'on');
  P.E.books.P.getSheetByName('Deal contacts').rows.push(['4242 Practice Ln E', 'Lender', 'Ex', 'ex@gone.invalid', '', 'TC'], ['4242 Practice Ln E', 'Remove', 'Ex', 'ex@gone.invalid', '', 'TC']); P.pass();
  const home = id => (P.rows().filter(r => r[2] === id)[0] || [])[3];
  ok(home('cc') === '4242 Practice Ln E', 'mail that only copies a party (cc) is deal mail');
  ok(home('to') === '4242 Practice Ln E', 'mail addressed to a party (to) is deal mail');
  ok(home('sel') === '4242 Practice Ln E', 'the sellers, from the Sellers tab, are parties without naming the address');
  ok(!home('rm'), 'someone whose newest Deal contacts row says Remove is no longer a party');
  ok(P.box.log.calls.every(c => c === 'search' || c === 'getThreadById') && P.box.log.sent.length === 0 && P.box.log.drafts.length === 0, 'deal mail only reads Gmail: no draft, send, label, archive or delete'); }

console.log('\n5. Switching');
{ const off = setup(T, null); off.pass(); ok(off.E.books.P.getSheetByName('Deal mail') === null, 'off (no DEAL_MAIL property): nothing new is written, as today');
  ok(off.todo().some(r => /New email/.test(r[3])), 'off: the old "New email" To do rows still come, as today');
  ok(S.todo().some(r => /New email/.test(r[3])), 'shadow: the old rows still come, so the two can be compared');
  const on = setup(T, 'on'); on.pass(); ok(on.rows().length > 0 && !on.todo().some(r => /New email|Which deal/.test(r[3])), 'on: deal mail goes to Deal mail only; no To do row wakes an AI session');
  const h = on.E.get({ api: 'health' }); ok(h.ok && 'watchAt' in h && h.dealMailAt, 'the health check shows when deal mail last ran (times only)'); }
console.log('\nA contact added after the email arrived');
{ const S = setup([{ id: 'tLate', messages: [M('Nia New <nia@newtitle.invalid>', 'Preliminary report', 'Attached.', 0.1)] }], 'on'); S.pass();
  ok(S.rows().length === 0, 'unknown sender: not deal mail yet');
  S.E.books.P.getSheetByName('Deal contacts').rows.push(['4242 Practice Ln E', 'Title', 'Nia', 'nia@newtitle.invalid', '', 'Chris']);
  S.E.call('watch_');   // cache kept, as between two real passes
  ok(S.rows().length === 1 && S.rows()[0][3] === '4242 Practice Ln E', 'once Chris adds her to Deal contacts, the next pass picks the email up'); }
console.log('\nRESULT: ' + n + ' checks, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
