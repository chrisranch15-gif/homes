// Test: "under contract" is held while paperwork says mutual acceptance isn't confirmed (Code.gs mutualHeldHomes_ and its use in ripple_).
const fs = require('fs'), path = require('path'), src = fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8');
const grab = n => { const i = src.indexOf('function ' + n + '('); let d = 0; for (let k = src.indexOf('{', i); k < src.length; k++) { if (src[k] === '{') d++; if (src[k] === '}' && !--d) return src.slice(i, k + 1); } };
const F = new Function(grab('homeKey_') + grab('mutualHeldHomes_') + 'return { homeKey_, mutualHeldHomes_ };')();
const head = ['Logged', 'Address', 'What came in', 'Due', 'E', 'F', 'G', 'H', 'What actually happened'];
const fail = m => { console.error('FAIL:', m); process.exit(1); };
let h = F.mutualHeldHomes_([head, ['t', '19917 145th St E', 'URGENT: Mutual acceptance not confirmed: sellers have not initialed the closing-date change', '', '', '', '', '', '']]);
if (!h['19917 145th st']) fail('an open not-confirmed row holds the home');
h = F.mutualHeldHomes_([head, ['t', '19917 145th St E', 'URGENT: Mutual acceptance not confirmed: x', '', '', '', '', '', 'Sellers initialed 12/3; confirmed']]);
if (h['19917 145th st']) fail('an answered row releases the hold');
h = F.mutualHeldHomes_([head, ['t', '19917 145th St E', 'URGENT: Missing initials: Form 22D page 2, seller', '', '', '', '', '', '']]);
if (h['19917 145th st']) fail('missing initials on an unchanged page do not hold mutual acceptance');
// ripple_ uses the hold before it compares with the last run, and only for a home that wasn't already pending.
const r = src.slice(src.indexOf('function ripple_('), src.indexOf('function ripple_(') + 6000);
if (!/mutualHeldHomes_\(get\('TC shadow'\)\)/.test(r)) fail('ripple_ reads the hold');
if (r.indexOf('mutualHeldHomes_') > r.indexOf("if (first) { bigPut_(props, 'ripple'")) fail('the hold is applied before the first-run snapshot and the comparison');
console.log('PASS: under contract is held until mutual acceptance is confirmed');
