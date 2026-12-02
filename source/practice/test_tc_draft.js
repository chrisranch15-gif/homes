// Draft TC reply and Remember this: the real engine (Code.gs) with a practice Sheet, a pretend Gmail and a pretend model that
// records exactly what it was sent. Checks what goes to the model (privacy), what comes back, the log and cap, and preferences.
// Run: node source/practice/test_tc_draft.js
'use strict';
const { loadEngine, Book } = require('./gas_sim'), { makeMailbox } = require('./mailbox');
const ME = 'chris@practice.invalid', KEY = 'k'.repeat(32);
let n = 0, bad = 0; const ok = (c, what) => { n++; if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + what); };
const sheet = () => ({
  Listings: [['Address', 'City', 'Price', 'Status', 'Sellers', 'Page', 'Desk', 'Portal code', 'Listed', 'Photo'],
    ['4242 Practice Ln E', 'Bonney Lake', 650000, 'Pending', 'Sam Sample', '', '', 'PX', '', '']],
  Sellers: [['Code', 'Sellers', 'Home', 'Page', 'Listed', 'Status', 'Photo day', 'Closed on', 'Emails', 'Settlement statement', 'Notes'],
    ['PX', 'Sam Sample', '4242 Practice Ln E', '', '', 'Pending', '', '', 'sam@sellers.invalid', '', 'PRIVATE: moving for a divorce, lowest 600k']],
  Offers: [['Received', 'Address', 'Buyers', "Buyer's agent", 'Brokerage', 'Price', 'Financing', 'Earnest money', 'Seller credit asked', 'Status', 'Response due', 'Notes', 'Doc', 'Closing', 'Inspection'],
    ['2026-11-20', '4242 Practice Ln E', 'Quinn Planted-Buyer', 'Pat Agent', 'Planted Realty', 640000, 'Conventional', 10000, '', 'Accepted', '', 'PRIVATE offer note', 'pat@buyeragent.invalid', '2026-12-30', '']],
  'TC shadow': [['When', 'Address', 'Kind', 'Item'], ['x', '4242 Practice Ln E', 'Log', 'Lender is PRIVATE Lending Co']],
  'Deal contacts': [['Home', 'Role', 'Name', 'Email', 'Phone', 'Source'], ['4242 Practice Ln E', 'Escrow', 'Erin', 'erin@escrowco.invalid', '', 'Chris']]
});
const threads = [
  { id: 'tPat', messages: [{ from: 'Pat Agent <pat@buyeragent.invalid>', to: ME, subject: 'Closing - 4242 Practice Ln E', body: 'Hi Chris, are we still on for closing? Also can the buyers do a walkthrough Friday?\n\nOn Mon, Someone wrote:\n> old quoted text QUOTED-OLD', daysAgo: 0.2 }] },
  { id: 'tLast', messages: [{ from: 'Sam Sample <sam@sellers.invalid>', to: ME, subject: 'Closing', body: 'When do we close?', daysAgo: 0.3 }, { from: 'Chris <' + ME + '>', to: 'sam@sellers.invalid', subject: 'Re: Closing', body: 'Checking now.', daysAgo: 0.1 }] },
  { id: 'tSam', messages: [{ from: 'Sam Sample <sam@sellers.invalid>', to: ME, subject: 'Quick question', body: 'Hi Chris, when do we close on 4242 Practice Ln E?', daysAgo: 0.1 }] }
];
function setup(props, reply) {
  const box = makeMailbox({ me: ME, threads }), sent = [];
  const E = loadEngine({ books: { P: new Book('P', sheet()) }, props: Object.assign({ SHEET_ID: 'P', OFFICE_KEY: KEY, ANTHROPIC_API_KEY: 'practice' }, props || {}), gmail: box.GmailApp, me: ME,
    fetch: (u, o) => { const p = JSON.parse(o.payload); sent.push(p); const text = p.messages[0].content;
      const out = reply ? reply(text) : /You draft one email reply/.test(text) ? { body: 'Hi Pat,\n\nYes, closing is on track.\n\nChris', missing: ['Walkthrough time'], decision: 'Whether the buyers can do a walkthrough Friday' }
        : { preference: 'Lead with the answer.', audience: 'professional', deal: false };
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(out) }], usage: { input_tokens: 2000, output_tokens: 180 } }) }; } });
  const post = d => E.post(Object.assign({ type: 'office', key: KEY }, d));
  return { E, box, sent, post, tab: n2 => (E.books.P.getSheetByName(n2) || { rows: [] }).rows };
}

console.log('1. Draft TC reply to the buyer’s agent');
{ const S = setup(); const r = S.post({ op: 'tcDraft', threadId: 'tPat' });
  ok(r.ok && /closing is on track/.test(r.body), 'returns a draft to edit');
  ok(S.sent.length === 1 && S.sent[0].model === 'claude-haiku-5-5', 'one model call, on the quick model');
  const pr = S.sent[0].messages[0].content;
  ok(/Address: 4242 Practice Ln E/.test(pr) && /Sale price: 640000/.test(pr) && /Closing date:/.test(pr), 'gets the verified deal facts (address, sale price, closing date)');
  ok(/are we still on for closing/.test(pr) && !/QUOTED-OLD/.test(pr), 'gets the thread, with old quoted text cut');
  ok(!/PRIVATE/.test(pr), 'never gets seller notes, offer notes or TC rows (nothing marked PRIVATE)');
  ok(!/Quinn/.test(pr), 'never gets the buyers’ names');
  ok(/Decisions belong to the agent/.test(pr) && /safe to send exactly as written/.test(pr), 'gets the approved TC guidance');
  ok(r.missing.indexOf('Walkthrough time') >= 0 && r.missing.indexOf('Inspection deadline') >= 0, 'missing facts are listed (from the model and from the empty Inspection cell)');
  ok(/walkthrough/i.test(r.decision), 'a decision that is his is named, not answered');
  ok(r.home === '4242 Practice Ln E' && r.msgId, 'finds the deal from the email and replies to its newest message');
  ok(!/Mutual acceptance/.test(pr), 'no mutual date unless the Deals tab has a contract date (the offer\u2019s received date is never used)');
  ok(S.box.log.sent.length === 0 && S.box.log.drafts.length === 0, 'nothing is sent or saved to Gmail');
  const lg = S.tab('Concierge log'); ok(lg.length === 2 && lg[1][3] === 'Draft TC reply' && lg[1][5] === 2000 && lg[1][6] === 180, 'logged once: feature, model, tokens');
  ok(Math.abs(r.cents - 0.029) < 1e-9, 'cost from token counts: 0.029 cents (2,000 in and 180 out on the quick model)');
  const r2 = S.post({ op: 'tcDraft', threadId: 'tPat', tier: 'standard' });
  ok(S.sent[1].model === 'claude-sonnet-5-5' && Math.abs(r2.cents - 0.58) < 1e-9, 'the stronger model only when asked: 0.58 cents for the same draft');
}
console.log('\n2. Draft TC reply to the sellers');
{ const S = setup(); const r = S.post({ op: 'tcDraft', threadId: 'tSam' }); const pr = S.sent[0].messages[0].content;
  ok(r.ok && /sellers, are on this email/.test(pr), 'knows the email is from his sellers');
  ok(!/Pat Agent|Planted Realty|pat@/.test(pr), 'the buyer’s agent and brokerage are left out when writing to the sellers');
  ok(!/PRIVATE/.test(pr), 'and no private notes');
  const r2 = S.post({ op: 'tcDraft', threadId: 'tLast' }), pr2 = S.sent[1].messages[0].content;
  ok(r2.ok && !/Pat Agent|Planted Realty/.test(pr2) && /sellers, are on this email/.test(pr2), 'he wrote last to his sellers: still treated as a seller email, no buyer-side names');
  ok(r2.msgId === S.box.threads.find(t => t.id === 'tLast').messages[0].id, 'and the reply answers the sellers\u2019 message, not his own'); }
console.log('\n3. The budget and the key');
{ const S = setup({ AI_DAILY_CAP_CENTS: '0.05' }); S.post({ op: 'tcDraft', threadId: 'tPat' }); S.post({ op: 'tcDraft', threadId: 'tPat' });
  const r = S.post({ op: 'tcDraft', threadId: 'tPat' });
  ok(S.sent.length === 2 && r.ok === false && /budget/.test(JSON.stringify(r)), 'past the daily budget: refused, nothing sent to the model');
  const S2 = setup({ ANTHROPIC_API_KEY: '' }); const r2 = S2.post({ op: 'tcDraft', threadId: 'tPat' });
  ok(S2.sent.length === 0 && r2.ok === false, 'no key: refused plainly'); }
console.log('\n4. Remember this');
{ const S = setup();
  const s1 = S.post({ op: 'prefSuggest', orig: 'Hi Pat, hope your week is great! Closing is on track.', edited: 'Closing is on track.', home: '4242 Practice Ln E' });
  ok(s1.ok && s1.preference === 'Lead with the answer.' && S.sent.length === 1, 'a suggestion from his edit: one logged call');
  ok(!S.tab('Draft preferences').length, 'a suggestion saves nothing');
  ok(S.post({ op: 'prefSuggest', orig: 'same', edited: 'same' }).ok === false && S.sent.length === 1, 'no edit: no call');
  const sv = S.post({ op: 'prefSave', text: 'With escrow, lead with the date.', scope: 'all', audience: 'professional', source: 'suggested' });
  const sd = S.post({ op: 'prefSave', text: 'These sellers want texts, not email.', scope: 'deal', home: '4242 Practice Ln E', audience: 'client' });
  ok(sv.ok && sd.ok && sd.scope === '4242 Practice Ln E' && sv.scope === 'All drafts', 'saved only when he taps Save: one for all drafts, one for this deal');
  S.post({ op: 'tcDraft', threadId: 'tPat' }); let pr = S.sent[S.sent.length - 1].messages[0].content;
  ok(/lead with the date/.test(pr) && /want texts/.test(pr), 'the next draft uses both');
  const list = S.post({ op: 'prefList' }); ok(list.prefs.length === 2, 'he can see them');
  ok(S.post({ op: 'prefSet', id: sv.id, text: 'With escrow and title, lead with the date.' }).ok, 'and edit one');
  ok(S.post({ op: 'prefSet', id: sd.id, remove: true }).ok && S.post({ op: 'prefList' }).prefs.length === 1, 'and remove one');
  S.post({ op: 'tcDraft', threadId: 'tPat' }); pr = S.sent[S.sent.length - 1].messages[0].content;
  ok(/escrow and title, lead with the date/.test(pr) && !/want texts/.test(pr), 'the next draft uses the edited one and not the removed one');
  const S3 = setup(); S3.post({ op: 'prefSave', text: 'Only for 4242.', scope: 'deal', home: '4242 Practice Ln E' });
  S3.E.books.P.getSheetByName('Draft preferences').rows[1][1] = '77 Other Home Rd';
  S3.post({ op: 'tcDraft', threadId: 'tPat' }); ok(!/Only for 4242/.test(S3.sent[0].messages[0].content), 'a deal’s preference stays with its deal');
  const u = S.post({ op: 'aiUse' }); ok(u.by['Draft TC reply'].calls === 2 && u.by['Remember this: compare'].calls === 1, 'usage by feature: drafts and comparisons counted separately');
}
console.log('\n5. The Office chat (the existing Concierge)');
{ const S = setup(null, () => 'Here is a draft for Carmen.'); const q = 'Draft an email to Carmen about Monday\u2019s meeting';
  const r1 = S.post({ op: 'ask', q, tier: 'quick' }); ok(r1.ok && S.sent[0].model === 'claude-haiku-5-5', 'from the Office: the quick model by default');
  S.post({ op: 'ask', q, tier: 'standard' }); ok(S.sent[1].model === 'claude-sonnet-5-5', 'the stronger model when he ticks it');
  S.post({ op: 'ask', q }); ok(S.sent[2].model === 'claude-sonnet-5-5', 'callers that pick nothing keep today\u2019s routing');
  ok(S.sent[0].tools && S.sent[0].tools.some(t => t.name === 'search_email') && S.sent[0].tools.some(t => t.name === 'propose'), 'it can search his email and propose a draft (it never sends)');
  ok(S.tab('Concierge log').length === 4 && S.box.log.sent.length === 0, 'three requests, three log rows, nothing sent');
  console.log('     measured prompt size for that request: ' + JSON.stringify(S.sent[0]).length + ' characters (rules, tools and question, before any email it reads)'); }
console.log('\n7. A model reply with raw line breaks inside the JSON');
{ const box = makeMailbox({ me: ME, threads }), E = loadEngine({ books: { P: new Book('P', sheet()) }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY, ANTHROPIC_API_KEY: 'p' }, gmail: box.GmailApp, me: ME,
    fetch: () => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify({ content: [{ type: 'text', text: 'Here it is:\n{"body": "Hi Pat,\n\nYes, on track.\n\nChris", "missing": [], "decision": ""}' }], usage: { input_tokens: 10, output_tokens: 5 } }) }) });
  const r = E.post({ type: 'office', key: KEY, op: 'tcDraft', threadId: 'tPat' }); ok(r.ok && r.body === 'Hi Pat,\n\nYes, on track.\n\nChris', 'still read correctly, line breaks kept'); }
console.log('\n6. Locked without the office key');
{ const S = setup(); const r = S.E.post({ type: 'office', op: 'tcDraft', threadId: 'tPat', key: 'wrong' }); ok(r.ok === false && S.sent.length === 0, 'a wrong key: nothing read, nothing sent'); }
console.log('\nRESULT: %d checks, %s', n, bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
