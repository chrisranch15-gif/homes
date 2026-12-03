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

const fails = [];
function check(name, got, want) { if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(name + ': got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want)); }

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
// 5. Summaries first (Chris, Dec 3, 2026): the list shows after one wait (the searches), before any whole thread is read;
//    rows still being checked are never folded away (python3 source/practice/bench_inbox.py measures and verifies it end to end)
{ const li = grab('loadInbox'), shown = li.indexOf('S.busy.inbox = false; render();'), read = li.indexOf("'get_thread'");
  if (shown < 0 || read < 0 || shown > read) fails.push('the inbox waits on whole-thread reads before showing the list');
  if ((li.slice(0, shown).match(/await /g) || []).length !== 1) fails.push('the first inbox screen waits on more than one round of Gmail requests');
  if (!/up = m => m\.urgency === 'now' \|\| m\.urgency === 'today' \|\| m\.checking === 'recheck',/.test(html)) fails.push('rows still being checked can be folded under FYI'); }

if (fails.length) { console.log('Office logic: ' + fails.length + ' failed'); fails.forEach(f => console.log('  ' + f)); process.exit(1); }
console.log('Office logic: all passed');
