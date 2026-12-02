// Model comparison for Draft TC reply: six fictional, representative TC emails go through the real engine code (tcDraft_) on the
// quick and the stronger model, and the drafts, token counts and cost are written side by side for Chris to judge.
// It spends real money (about 6 cents for all twelve drafts, at Dec 2026 prices) and needs his approval and an API key:
//   ANTHROPIC_API_KEY=... node source/practice/compare_tc.js --yes > compare.html
// The key is read from the environment only. Every name, address and email here is made up (.invalid).
'use strict';
const { execFileSync } = require('child_process'), { loadEngine, Book } = require('./gas_sim'), { makeMailbox } = require('./mailbox');
if (process.argv.indexOf('--yes') < 0 || !process.env.ANTHROPIC_API_KEY) { console.error('Needs Chris’s approval (--yes) and ANTHROPIC_API_KEY in the environment. Nothing was sent.'); process.exit(2); }
const ME = 'agent@practice.invalid', KEY = 'k'.repeat(32), H = '4242 Practice Ln E';
const M = (from, body, ago) => ({ from, to: ME, subject: 'Re: ' + H, body, daysAgo: ago });
const CASES = [
  ['Escrow needs a document', [M('Erin Escrow <erin@escrow.invalid>', 'Hi, we opened escrow on ' + H + '. Please send the seller’s mortgage lender name and loan number so we can order the payoff. Thanks!', 0.2)]],
  ['Lender, appraisal status', [M('Lou Lender <lou@lender.invalid>', 'Hi! Appraisal is ordered on ' + H + '. Appraiser will reach out for access. Anything I should know about the property?', 0.3)]],
  ['Buyer’s agent asks for a repair credit (his decision)', [M('Pat Agent <pat@buyeragent.invalid>', 'Hi, attached is our inspection response for ' + H + '. Buyers are asking for a $6,000 credit for the roof. We need a response by Friday at 5.', 0.1)]],
  ['His sellers ask when they close', [M('Sam Sample <sam@sellers.invalid>', 'Hi! Quick question, when exactly do we close and when do we need to be out?', 0.1)]],
  ['Title asks for HOA details (fact not on file)', [M('Tia Title <tia@title.invalid>', 'Good morning, does ' + H + ' have an HOA? If so please send the management company contact so we can order the resale certificate.', 0.4)]],
  ['Buyer’s agent asks for early possession (his decision), long thread', [M('Pat Agent <pat@buyeragent.invalid>', 'Thanks for the quick turnaround on the inspection response.', 3), M('Chris <' + ME + '>', 'Of course, happy we got that settled.', 2.5), M('Pat Agent <pat@buyeragent.invalid>', 'One more thing: the buyers’ lease ends on the 20th. Any chance the sellers would allow possession a few days before closing? They would sign whatever is needed.', 0.2)]]
];
const threads = CASES.map((c, i) => ({ id: 'c' + i, messages: c[1] }));
const sheet = { Listings: [['Address', 'City', 'Price', 'Status'], [H, 'Bonney Lake', 650000, 'Pending']],
  Sellers: [['Code', 'Sellers', 'Home', 'Page', 'Listed', 'Status', 'Photo day', 'Closed on', 'Emails'], ['PX', 'Sam Sample', H, '', '', 'Pending', '', '', 'sam@sellers.invalid']],
  Offers: [['Received', 'Address', 'Buyers', "Buyer's agent", 'Brokerage', 'Price', 'Financing', 'Earnest money', 'Seller credit asked', 'Status', 'Response due', 'Notes', 'Doc', 'Closing', 'Inspection'],
    ['2026-11-20', H, 'B', 'Pat Agent', 'Sample Realty', 640000, 'Conventional', 10000, '', 'Accepted', '', '', 'pat@buyeragent.invalid', '2026-12-30', '2026-12-05']],
  'Deal contacts': [['Home', 'Role', 'Name', 'Email'], [H, 'Escrow', 'Erin', 'erin@escrow.invalid'], [H, 'Lender', 'Lou', 'lou@lender.invalid'], [H, 'Title', 'Tia', 'tia@title.invalid']] };
const realFetch = (u, o) => {   // the key goes to curl on stdin (a config line), never on its command line where other programs could read it
  const cfg = 'header = "x-api-key: ' + process.env.ANTHROPIC_API_KEY.replace(/["\\]/g, '') + '"\nheader = "content-type: application/json"\nheader = "anthropic-version: 2023-06-01"\ndata-binary = "@' + require('path').join(require('os').tmpdir(), 'tc-compare-body.json') + '"\n';
  require('fs').writeFileSync(require('path').join(require('os').tmpdir(), 'tc-compare-body.json'), o.payload);
  const out = execFileSync('curl', ['-sS', u, '-K', '-'], { input: cfg }).toString();
  return { getResponseCode: () => (/"type":"error"/.test(out) ? 500 : 200), getContentText: () => out }; };
const box = makeMailbox({ me: ME, threads });
const E = loadEngine({ books: { P: new Book('P', JSON.parse(JSON.stringify(sheet))) }, props: { SHEET_ID: 'P', OFFICE_KEY: KEY, ANTHROPIC_API_KEY: 'from-env', AI_DAILY_CAP_CENTS: '50' }, gmail: box.GmailApp, me: ME, fetch: realFetch });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let html = '<!doctype html><meta charset=utf-8><title>Draft TC reply: model comparison</title><style>body{font:15px/1.5 system-ui;margin:24px;max-width:1100px}td{vertical-align:top;padding:10px;border-top:1px solid #ccc;white-space:pre-wrap;width:50%}</style><h1>Draft TC reply: quick vs stronger model</h1><table>';
let tot = { quick: 0, standard: 0 };
CASES.forEach((c, i) => { const row = ['quick', 'standard'].map(t => { const r = E.post({ type: 'office', key: KEY, op: 'tcDraft', threadId: 'c' + i, home: H, tier: t }); tot[t] += +r.cents || 0;
  return r.ok ? esc(r.body) + '\n\n<small>Missing: ' + esc((r.missing || []).join(', ') || 'none') + (r.decision ? '<br>Your call: ' + esc(r.decision) : '') + '<br>' + r.inTok + ' in, ' + r.outTok + ' out, ' + r.cents.toFixed(3) + '¢</small>' : 'Error: ' + esc(r.reason); });
  html += '<tr><th colspan=2 align=left><h3>' + esc(c[0]) + '</h3><small>' + esc(c[1][c[1].length - 1].body) + '</small></th></tr><tr><td><b>Quick (Haiku)</b>\n' + row[0] + '</td><td><b>Stronger (Sonnet)</b>\n' + row[1] + '</td></tr>'; });
html += '</table><p>Actual charges from Anthropic’s token counts: quick ' + tot.quick.toFixed(3) + '¢ for 6 drafts, stronger ' + tot.standard.toFixed(3) + '¢. Per 100 drafts: quick $' + (tot.quick / 6).toFixed(3) + ', stronger $' + (tot.standard / 6).toFixed(3) + '.</p>';
process.stdout.write(html);
