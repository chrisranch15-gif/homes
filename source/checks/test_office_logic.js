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
if (!/socialAfterDates\(n, (f\.get\('pend'\)|pend), closed\)/.test(html)) fails.push('seller-dates submit no longer calls socialAfterDates');
// 3. ...and records the ask (Hub done socnow:<n>:<ev>, as the button does), so publishing again before the set ships doesn't queue it twice
if (!/socialAfterDates\(n, (f\.get\('pend'\)|pend), closed\);[^\n]*'socnow:' \+ n \+ ':' \+ ev/.test(html)) fails.push('seller-dates submit does not record the socnow ask');

if (fails.length) { console.log('Office logic: ' + fails.length + ' failed'); fails.forEach(f => console.log('  ' + f)); process.exit(1); }
console.log('Office logic: all passed');
