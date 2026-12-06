# Deadline worksheet for Chris to sign off

**Form revision these rules come from:** NWMLS Form 21 (Residential Purchase and Sale Agreement), General Terms, "Computation of Time",
as worded in the ©2021 and ©2022 copies, plus NWMLS Legal Bulletin 219 (2021, counting back from Closing). The latest revision found in
public copies is **Rev. 7/23**; Chris confirms below which revision his signed contracts use and that this wording matches it.
Holidays: Washington legal holidays, RCW 1.16.050 (state, not federal).

**Signed off by / date:** ____________________ (Chris Ranch, broker) / ____________ · Form 21 revision on Chris's contracts: ________

Until that line is filled in, the calculator (`source/deadlines/form21.js`, command line `deadline.js`) is an **advisory cross-check only**:
the signed documents and Chris's confirmation decide every date, and no reminder, verified date or workflow step relies on a calculator date
(tc.md, paperwork.md, auditor.md). The test (`node source/deadlines/test_deadlines.js`) reads this table: it fails if the calculator disagrees
with an "Expected" cell, or answers a row marked "refused". A row Chris corrects here becomes a test. Rows marked "by hand" are not Form 21
periods and are not run through the calculator. Every Form 21 period ends at 9:00 PM on its last day, except Possession.

Rules in one line each: days start the day after the event; 5 days or fewer count only business days; 6 or more count calendar days and a
last day on a weekend or WA legal holiday moves to the next business day; Possession never moves; a Closing Date on a weekend or holiday
moves to the next business day; days counted back from Closing start the day before Closing and a weekend or holiday last day moves forward.

| # | Situation (generic deal) | Command | Expected | Why | Signed text overrides when | Chris OK? |
|---|---|---|---|---|---|---|
| 1 | Mutual Wed Dec 2, 2026; 10-day inspection | `2026-12-02 10` | 2026-12-14 | Day 10 is Sat Dec 12; moves to Mon | The contract or an addendum names a date or time | [ ] |
| 2 | Mutual Tue Nov 24, 2026; earnest money in 2 days | `2026-11-24 2` | 2026-11-30 | Wed is day 1; Thanksgiving and the Friday after are holidays; weekend skipped | Specific Term 7 sets other days | [ ] |
| 3 | Notice Fri Dec 4, 2026; 3-day response | `2026-12-04 3` | 2026-12-09 | 3 business days: Mon, Tue, Wed | The notice or addendum sets its own deadline | [ ] |
| 4 | Notice Fri Dec 4, 2026; 5-day response | `2026-12-04 5` | 2026-12-11 | 5 is still business days: Mon to Fri | The notice or addendum sets its own deadline | [ ] |
| 5 | Mutual Fri Dec 4, 2026; 6-day period | `2026-12-04 6` | 2026-12-10 | 6 or more is calendar days, so it ends a day earlier than case 4 | An amendment changed the number of days | [ ] |
| 6 | Notice Wed Jun 17, 2026; 2-day response | `2026-06-17 2` | 2026-06-22 | Thu is day 1; Juneteenth (Fri) and the weekend skipped | The notice sets its own deadline | [ ] |
| 7 | Notice Fri Oct 9, 2026; 1-day response | `2026-10-09 1` | 2026-10-12 | Columbus Day is a federal holiday only; Form 21 uses WA holidays, so Mon counts | The notice sets its own deadline | [ ] |
| 8 | Mutual Fri Dec 4, 2026; 21-day financing contingency | `2026-12-04 21` | 2026-12-28 | Day 21 is Christmas (Fri); weekend follows; Mon | Form 22A names other days or a date | [ ] |
| 9 | Mutual Fri Nov 20, 2026; 7-day period | `2026-11-20 7` | 2026-11-30 | Day 7 is the Friday after Thanksgiving (WA legal holiday); Mon | An amendment changed the period | [ ] |
| 10 | Notice Thu Jul 1, 2027; 3-day response | `2027-07-01 3` | 2027-07-07 | July 4 is a Sunday, observed Mon Jul 5: Fri, Tue, Wed | The notice sets its own deadline | [ ] |
| 11 | Closing Wed Dec 30, 2026; possession 3 days after | `2026-12-30 3 possession` | 2027-01-02 | Possession counts calendar days and is never moved, even to a Saturday | The contract names a possession date or time (or a rent-back) | [ ] |
| 12 | Closing Date written as Sat Dec 12, 2026 | `closing 2026-12-12` | 2026-12-14 | Closing on a weekend moves to Mon | The county recording office is also closed Mon | [ ] |
| 13 | Closing Date written as Fri Dec 31, 2027 | `closing 2027-12-31` | 2028-01-03 | New Year's 2028 is a Saturday, so the holiday is Fri Dec 31; Mon Jan 3 | The county recording office is also closed Mon | [ ] |
| 14 | Closing Tue Dec 15, 2026; something due 10 days before | `before 2026-12-15 10` | 2026-12-07 | Counting back lands on Sat Dec 5; moves forward to Mon | The addendum names its own date | [ ] |
| 15 | Price $650,000; 2.5% | `money 650000 2.5%` | $16,250.00 | Whole cents, no rounding drift | The signed figure differs: the signed figure wins | [ ] |
| 16 | Closing Tue Dec 15, 2026; something due 3 days before | `before 2026-12-15 3` | refused | Bulletin 219 doesn't say whether short periods count business days backward: count by hand | Always by hand | [ ] |
| 17 | A "0-day" period after Sat Dec 5, 2026 | `2026-12-05 0` | refused | Form 21 doesn't define a 0-day period; possession "on Closing" is the Closing Date itself | Always by hand | [ ] |
| 18 | Mutual Mon Dec 28, 2099; 10 days | `2099-12-28 10` | refused | The answer (Jan 2100) is outside the years whose holidays are checked | Always by hand | [ ] |
| 19 | Form 17: mutual Wed Nov 25, 2026; seller's disclosure due | by hand | 2026-12-04 | Statutory clock, not Form 21: RCW 64.06.030, 5 business days after mutual acceptance "or as otherwise agreed"; no 9 PM rule | The agreement sets another delivery time | [ ] |
| 20 | Form 17: buyer receives it Fri Dec 4, 2026; 3 business days to rescind | by hand | 2026-12-09 | RCW 64.06.030, 3 business days after receipt; if Closing falls inside that window it moves to the end of it (RCW 64.06.040); no 9 PM rule | The agreement sets another time ("or as otherwise agreed") | [ ] |

Not covered on purpose (count these by hand from the signed text): a specific date or time written in the contract, an amendment that
changed a period, a county recording-office closure that isn't a legal holiday, 5 days or fewer counted back from Closing, 0-day periods,
and statutory clocks such as Form 17 (RCW 64.06).
