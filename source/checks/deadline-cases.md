# Deadline cases for Chris to check once by eye

Fifteen made-up deals run through the contract-day calculator (`source/deadlines/form21.js`). Each row says what a broker would expect
under the default NWMLS Form 21 computation-of-time rule and Washington's legal holidays (RCW 1.16.050). The test
(`node source/deadlines/test_deadlines.js`) reads this table and fails if the calculator disagrees with any "Expected" cell, so a row
Chris corrects here becomes a test. Every period ends at 9:00 PM on its last day, except Possession.

Rules in one line each: days start the day after the event; 5 days or fewer count only business days; 6 or more count calendar days and a
last day on a weekend or WA legal holiday moves to the next business day; Possession never moves; a Closing Date on a weekend or holiday
moves to the next business day; days counted back from Closing start the day before Closing and a weekend or holiday last day moves forward.

| # | Situation (generic deal) | Command | Expected | Why | Chris OK? |
|---|---|---|---|---|---|
| 1 | Mutual Wed Dec 2, 2026; 10-day inspection | `2026-12-02 10` | 2026-12-14 | Day 10 is Sat Dec 12; moves to Mon | [ ] |
| 2 | Mutual Tue Nov 24, 2026; earnest money in 2 days | `2026-11-24 2` | 2026-11-30 | Wed is day 1; Thanksgiving and the Friday after are holidays; weekend skipped | [ ] |
| 3 | Notice Fri Dec 4, 2026; 3-day response | `2026-12-04 3` | 2026-12-09 | 3 business days: Mon, Tue, Wed | [ ] |
| 4 | Notice Fri Dec 4, 2026; 5-day response | `2026-12-04 5` | 2026-12-11 | 5 is still business days: Mon to Fri | [ ] |
| 5 | Mutual Fri Dec 4, 2026; 6-day period | `2026-12-04 6` | 2026-12-10 | 6 or more is calendar days, so it ends a day earlier than case 4 | [ ] |
| 6 | Notice Wed Jun 17, 2026; 2-day response | `2026-06-17 2` | 2026-06-22 | Thu is day 1; Juneteenth (Fri) and the weekend skipped | [ ] |
| 7 | Notice Fri Oct 9, 2026; 1-day response | `2026-10-09 1` | 2026-10-12 | Columbus Day is a federal holiday only; Form 21 uses WA holidays, so Mon counts | [ ] |
| 8 | Mutual Fri Dec 4, 2026; 21-day financing contingency | `2026-12-04 21` | 2026-12-28 | Day 21 is Christmas (Fri); weekend follows; Mon | [ ] |
| 9 | Mutual Fri Nov 20, 2026; 7-day period | `2026-11-20 7` | 2026-11-30 | Day 7 is the Friday after Thanksgiving (WA legal holiday); Mon | [ ] |
| 10 | Notice Thu Jul 1, 2027; 3-day response | `2027-07-01 3` | 2027-07-07 | July 4 is a Sunday, observed Mon Jul 5: Fri, Tue, Wed | [ ] |
| 11 | Closing Wed Dec 30, 2026; possession 3 days after | `2026-12-30 3 possession` | 2027-01-02 | Possession counts calendar days and is never moved, even to a Saturday | [ ] |
| 12 | Closing Date written as Sat Dec 12, 2026 | `closing 2026-12-12` | 2026-12-14 | Closing on a weekend moves to Mon (also check the county recording office) | [ ] |
| 13 | Closing Date written as Fri Dec 31, 2027 | `closing 2027-12-31` | 2028-01-03 | New Year's 2028 is a Saturday, so the holiday is Fri Dec 31; Mon Jan 3 | [ ] |
| 14 | Closing Tue Dec 15, 2026; something due 10 days before | `before 2026-12-15 10` | 2026-12-07 | Counting back lands on Sat Dec 5; moves forward to Mon | [ ] |
| 15 | Price $650,000; 2.5% | `money 650000 2.5%` | $16,250.00 | Whole cents, no rounding drift | [ ] |

Not covered on purpose (count these by hand from the signed text): a specific date or time written in the contract, an amendment that
changed a period, a county recording-office closure that isn't a legal holiday, and 5 days or fewer counted back from Closing.
