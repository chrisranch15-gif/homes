#!/usr/bin/env node
// The one place AI workers get contract dates and money from (tc.md, paperwork.md, auditor.md). Never count by hand.
//   node source/apps-script/deadline.js 2026-12-02 10            -> last day of a 10-day period after Dec 2 (Form 21 rules)
//   node source/apps-script/deadline.js 2026-12-02 30 possession -> possession date (never moved)
//   node source/apps-script/deadline.js closing 2026-12-12       -> a named closing date, moved off a weekend or holiday
//   node source/apps-script/deadline.js money 650000 2.5%        -> 2.5% of $650,000 to the cent
const F = require('./form21_load.js'), a = process.argv.slice(2);
try {
  if (a[0] === 'money') { const c = F.percentOfCents_(a[1], a[2]); console.log(F.dollars_(c) + '  (' + a[2] + ' of ' + F.dollars_(Math.round(Number(String(a[1]).replace(/[$,]/g, '')) * 100)) + ')'); }
  else if (a[0] === 'closing') { const r = F.namedClosingDate_(a[1]); console.log(r.date + (r.moved ? '  (moved from ' + a[1] + ': weekend or legal holiday)' : '')); }
  else { const r = F.form21Deadline_(a[0], a[1], { possession: a[2] === 'possession' }); const wd = new Date(r.date + 'T12:00:00Z').toUTCString().slice(0, 3); console.log(wd + ' ' + r.date + (r.ends ? ' ' + r.ends : '') + '  (' + r.rule + ')'); }
} catch (e) { console.error('Error: ' + e.message); process.exit(1); }
