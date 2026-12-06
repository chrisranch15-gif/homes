// Tests for source/deadlines/form21.js (A3; carried from PR 3 and re-checked against Form 21 and RCW 1.16.050 on Dec 6, 2026).
const F = require('./form21.js');
let bad = 0; const eq = (got, want, what) => { if (got !== want) { bad++; console.error('FAIL', what, '· got', got, 'want', want); } };
const D = (e, n, o) => F.form21Deadline_(e, n, o).date;
// The planted-miss deal: mutual Wed Dec 2, 2026, 10-day inspection -> Sat Dec 12 -> Mon Dec 14, 9 PM.
eq(D('2026-12-02', 10), '2026-12-14', '10 calendar days landing on Saturday move to Monday');
eq(F.form21Deadline_('2026-12-02', 10).ends, '9:00 PM Pacific', 'periods end at 9 PM Pacific');
// A 35R on Friday Dec 4 with a 3-day response: business days -> Wed Dec 9.
eq(D('2026-12-04', 3), '2026-12-09', '3 business days skip the weekend');
// Thanksgiving week: mutual Wed Nov 25, 2026 + 3 business days skips Thanksgiving, Native American Heritage Day and the weekend -> Wed Dec 2.
eq(D('2026-11-25', 3), '2026-12-02', 'short periods skip Thanksgiving and the Friday after');
// Earnest money 2 days after Tue Nov 24, 2026 -> Wed 25 is day 1, Thu 26 holiday, Fri 27 holiday -> Mon Nov 30.
eq(D('2026-11-24', 2), '2026-11-30', 'earnest money across Thanksgiving');
// Exactly 5 counts business days; 6 counts calendar days.
eq(D('2026-12-04', 5), '2026-12-11', '5 days = business days');
eq(D('2026-12-04', 6), '2026-12-10', '6 days = calendar days');
// Weekend-rule holidays (RCW 1.16.050): Christmas 2027 is a Saturday (observed Fri Dec 24); July 4, 2027 is a Sunday (observed Mon Jul 5);
// New Year's 2028 is a Saturday (observed Fri Dec 31, 2027).
eq(F.isBusinessDay_(F.dayOf_('2027-12-24')), false, 'Christmas on Saturday: Friday is the holiday');
eq(F.isBusinessDay_(F.dayOf_('2027-07-05')), false, 'July 4 on Sunday: Monday is the holiday');
eq(F.isBusinessDay_(F.dayOf_('2027-12-31')), false, 'New Year on Saturday: Dec 31 is the holiday');
eq(F.isBusinessDay_(F.dayOf_('2026-06-19')), false, 'Juneteenth');
eq(F.isBusinessDay_(F.dayOf_('2026-11-11')), false, 'Veterans Day');
eq(F.isBusinessDay_(F.dayOf_('2026-01-19')), false, 'MLK Day 2026 (third Monday)');
eq(F.isBusinessDay_(F.dayOf_('2026-05-25')), false, 'Memorial Day 2026 (last Monday)');
eq(F.isBusinessDay_(F.dayOf_('2026-12-03')), true, 'an ordinary Thursday');
// Possession never moves; a named closing on a weekend moves to the next business day.
eq(D('2026-12-02', 10, { possession: true }), '2026-12-12', 'possession is not moved off a Saturday');
eq(F.namedClosingDate_('2026-12-12').date, '2026-12-14', 'closing on Saturday moves to Monday');
eq(F.namedClosingDate_('2026-12-25').date, '2026-12-28', 'closing on Christmas (Friday) moves to Monday');
eq(F.namedClosingDate_('2026-12-30').moved, false, 'a weekday closing stays');
// Money: the decimal slip and the wrong-commission miss.
eq(F.percentOfCents_(650000, '2.5%'), 1625000, '2.5% of $650,000 is $16,250.00');
eq(F.dollars_(F.percentOfCents_('$775,000', '2.5')), '$19,375.00', 'commas and $ are read');
eq(F.percentOfCents_(812345, 3), 2437035, 'rounds to the cent');
let threw = 0; try { F.percentOfCents_(650000, '25%'); } catch (e) { threw = 1; } eq(threw, 1, '25% is refused as a likely decimal slip');
threw = 0; try { F.percentOfCents_(650000, 0.025); } catch (e) { threw = 1; } eq(threw, 1, '0.025 is refused as a fraction typed as a percent');
threw = 0; try { D('12/2/2026', 3); } catch (e) { threw = 1; } eq(threw, 1, 'ambiguous dates are refused');
// Strict inputs (review round 1): impossible dates, trailing text, blank or fractional days, infinite prices are refused, never rolled over.
const refuses = (f, what) => { let t = 0; try { f(); } catch (e) { t = 1; } eq(t, 1, what); };
refuses(() => D('2026-02-30', 3), 'Feb 30 is refused, not rolled to March 2');
refuses(() => D('2026-12-02x', 3), 'trailing text is refused');
refuses(() => D('2026-12-02', ''), 'blank days are refused, not counted as 0');
refuses(() => D('2026-12-02', null), 'missing days are refused');
refuses(() => D('2026-12-02', 2.5), 'fractional days are refused');
refuses(() => D('2026-12-02', -1), 'negative days are refused');
refuses(() => F.percentOfCents_(Infinity, '2.5'), 'an infinite price is refused');
refuses(() => F.percentOfCents_('650,000.005', '2.5'), 'fractions of a cent in a price are refused');
refuses(() => F.percentOfCents_(650000, '2.55555'), 'more than 4 decimals in a percent are refused');
eq(F.percentOfCents_('1234.57', '3'), 3704, 'rounds half up to the cent with whole-number math (37.0371 -> $37.04)');
eq(F.percentOfCents_('100.50', '2.5'), 251, '2.5% of $100.50 is $2.51 (2.5125 rounds half up)');
eq(F.form21Deadline_('2026-12-02', 10).rule.indexOf('signed documents win') > 0, true, 'every answer says it is the default rule and the signed documents win');
// Price format (review round 2): one canonical shape only; malformed strings are refused, never squeezed into another amount.
['65 0000', '1,2,3', '$$500', '1,00', '12,3456', '$1,234.567', '1 234', '0,650', '$ 500', '1,234,56'].forEach(s => refuses(() => F.percentOfCents_(s, '2.5'), 'malformed price "' + s + '" is refused'));
eq(F.percentOfCents_('$650,000', '2.5'), 1625000, '$650,000 is read');
eq(F.percentOfCents_('650000', '2.5'), 1625000, '650000 is read');
eq(F.percentOfCents_('650,000.50', '2'), 1300001, '650,000.50 is read (2% = $13,000.01)');
eq(F.percentOfCents_('$1,234.5', '2'), 2469, '$1,234.5 is read as $1,234.50 (2% = $24.69)');
eq(F.percentOfCents_('  $650,000  ', '2.5'), 1625000, 'outer spaces are trimmed');
eq(F.form21Deadline_('2026-12-02', 10).basis.indexOf('not yet broker-confirmed') > 0, true, 'every answer records its basis and that the form revision is unconfirmed');
// Re-checked Dec 6, 2026. Form 21 uses Washington's legal holidays (RCW 1.16.050), not the federal list.
eq(F.isBusinessDay_(F.dayOf_('2026-10-12')), true, 'Columbus Day is a federal holiday only: a WA business day');
eq(D('2026-10-09', 1), '2026-10-12', '1 business day after Fri Oct 9, 2026 lands on Columbus Day');
eq(F.isBusinessDay_(F.dayOf_('2026-11-27')), false, 'Native American Heritage Day (Friday after Thanksgiving) is a WA legal holiday');
eq(F.isBusinessDay_(F.dayOf_('2026-03-20')), true, 'Eid al-Fitr 2026 is a recognized day, not a legal holiday (SSB 5106, 2025)');
eq(F.isBusinessDay_(F.dayOf_('2027-06-18')), false, 'Juneteenth 2027 is a Saturday: observed Friday Jun 18');
eq(F.isBusinessDay_(F.dayOf_('2027-02-15')), false, "Presidents' Day 2027 (third Monday)");
eq(F.isBusinessDay_(F.dayOf_('2027-09-06')), false, 'Labor Day 2027 (first Monday)');
eq(D('2026-06-17', 2), '2026-06-22', '2 business days across Juneteenth (Fri) and the weekend');
eq(D('2026-12-18', 7), '2026-12-28', '7 calendar days landing on Christmas (Fri) move past the weekend to Mon');
eq(D('2026-12-23', 5), '2026-12-31', '5 business days across Christmas');
eq(D('2026-11-20', 7), '2026-11-30', '7 calendar days landing on Native American Heritage Day move to Mon');
refuses(() => D('2021-06-17', 2), 'dates before 2022 are refused (the holiday list is checked from 2022)');
// Review round 1 (Dec 6, 2026): 0-day periods are not defined by Form 21, and an answer outside the checked years is refused.
refuses(() => D('2026-12-05', 0), 'a 0-day period is refused (Form 21 does not define it)');
refuses(() => D('2026-12-05', '0', { possession: true }), 'a 0-day possession period is refused (possession on Closing is the Closing Date)');
refuses(() => D('2099-12-28', 10), 'an answer that lands in 2100 is refused');
refuses(() => D('2099-12-31', 1), 'a business-day count that runs into 2100 is refused');
refuses(() => D('2099-12-01', 60, { possession: true }), 'a possession date in 2100 is refused');
refuses(() => F.beforeClosing_('2022-01-05', 10), 'counting back into 2021 is refused');
eq(D('2099-12-01', 10), '2099-12-11', 'an answer inside 2099 is still given');
// Counting backward from Closing (NWMLS Legal Bulletin 219): start the day before Closing; a weekend or holiday last day moves FORWARD.
eq(F.beforeClosing_('2026-12-14', 10).date, '2026-12-04', '10 days before Mon Dec 14 is Fri Dec 4');
eq(F.beforeClosing_('2026-12-15', 10).date, '2026-12-07', '10 days before Tue Dec 15 is Sat Dec 5, moved forward to Mon Dec 7');
eq(F.beforeClosing_('2026-12-07', 10).date, '2026-11-30', '10 days before Mon Dec 7 is the Friday after Thanksgiving, moved to Mon Nov 30');
refuses(() => F.beforeClosing_('2026-12-15', 3), '5 or fewer days before Closing are refused: count by hand');
// The command line answers in one line, and refuses a bad input with an error code.
const cp = require('child_process'), cli = require('path').join(__dirname, 'deadline.js');
eq(cp.execFileSync('node', [cli, '2026-12-02', '10']).toString().split('\n')[0].slice(0, 30), 'Mon 2026-12-14 9:00 PM Pacific', 'the command line prints the day, date and 9 PM');
let code = 0; try { cp.execFileSync('node', [cli, '2026-02-30', '3'], { stdio: 'pipe' }); } catch (e) { code = e.status; } eq(code, 1, 'the command line exits 1 on a bad date');
// Chris's hand-check table (source/checks/deadline-cases.md): every row's Expected must match what the command line prints.
const rows = require('fs').readFileSync(require('path').join(__dirname, '../checks/deadline-cases.md'), 'utf8').split('\n').filter(l => /^\| \d+ \|/.test(l));
eq(rows.length >= 10, true, 'the hand-check table has at least 10 cases');
rows.forEach(l => { const c = l.split('|').map(s => s.trim()), args = c[3].replace(/`/g, '').split(/\s+/);
  if (c[3] === 'by hand') return eq(/^\d{4}-\d{2}-\d{2}$/.test(c[4]) && /RCW/.test(c[5]), true, 'case ' + c[1] + ': a by-hand row names its date and its statute');
  if (c[4] === 'refused') { let st = 0; try { cp.execFileSync('node', [cli].concat(args), { stdio: 'pipe' }); } catch (e) { st = e.status; } return eq(st, 1, 'case ' + c[1] + ' (' + c[3] + '): must be refused'); }
  let out; try { out = cp.execFileSync('node', [cli].concat(args), { stdio: 'pipe' }).toString().split('\n')[0]; } catch (e) { out = 'refused: ' + String(e.stderr).trim(); }
  eq(out.indexOf(c[4]) === 0 || out.indexOf(' ' + c[4]) === 3, true, 'case ' + c[1] + ' (' + c[3] + '): expected ' + c[4] + ', printed ' + out); });
eq(rows.filter(l => / refused \|/.test(l)).length >= 3 && rows.filter(l => /Form 17/.test(l)).length >= 2, true, 'the worksheet keeps its refusal and Form 17 cases');
eq(/Signed off by \/ date:/.test(require('fs').readFileSync(require('path').join(__dirname, '../checks/deadline-cases.md'), 'utf8')), true, 'the worksheet has its sign-off line');
if (bad) { console.error(bad + ' failed'); process.exit(1); }
console.log('PASS: Form 21 day counting, WA legal holidays and money to the cent');
