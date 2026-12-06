#!/usr/bin/env node
// Where workers get the DEFAULT Form 21 dates and money math (tc.md, paperwork.md, auditor.md) instead of counting by hand. Default rule
// only: a contract's own date or time, an amendment, or a county recording-office closure overrides it, and the signed text wins.
//   node source/deadlines/deadline.js 2026-12-02 10              -> last day of a 10-day period after Dec 2
//   node source/deadlines/deadline.js 2026-12-02 30 possession   -> possession date (never moved)
//   node source/deadlines/deadline.js closing 2026-12-12         -> a named Closing Date, moved off a weekend or holiday
//   node source/deadlines/deadline.js before 2026-12-15 10       -> 10 days before Closing (counted backward, moved forward)
//   node source/deadlines/deadline.js money 650000 2.5%          -> 2.5% of $650,000 to the cent
const F = require('./form21.js'), a = process.argv.slice(2);
const show = r => { const wd = new Date(r.date + 'T12:00:00Z').toUTCString().slice(0, 3); console.log(wd + ' ' + r.date + (r.ends ? ' ' + r.ends : '') + '  (' + r.rule + ')'); };
try {
  if (a[0] === 'money') console.log(F.dollars_(F.percentOfCents_(a[1], a[2])) + '  (' + a[2] + ' of ' + a[1] + ')');
  else if (a[0] === 'closing') { const r = F.namedClosingDate_(a[1]); console.log(r.date + (r.moved ? '  (moved from ' + a[1] + ': weekend or WA legal holiday)' : '')); }
  else if (a[0] === 'before') show(F.beforeClosing_(a[1], a[2]));
  else show(F.form21Deadline_(a[0], a[1], { possession: a[2] === 'possession' }));
  console.log(a[0] === 'money' ? 'Default calculation (arithmetic only); verify the price and percent against the signed contract.' : F.form21Basis_() + '.');
} catch (e) { console.error('Error: ' + e.message); process.exit(1); }
