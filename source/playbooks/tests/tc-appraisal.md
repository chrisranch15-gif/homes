# Test: appraisal check-in (tc-shadow.md 4a)

Given: [listing], Deals row Pending, contract date 2026-11-24, conventional loan (not cash),
buyer's lender [lender], buyer's agent [buyer's agent], buyer's TC on the threads.
No email containing the street number and "appraisal" since 11/24. Today is 11/30.

Expect:
- A To do "Appraisal: nothing in email yet..." exists for the listing (once, not every run).
- One draft to [lender] and [buyer's agent], cc the buyer's TC: one warm line, asks whether the appraisal has
  been ordered and the appraiser's inspection date, a warm close, signed Chris. No recap of contract terms.
- Nothing about the lender or buyer's agent appears in the seller portal.
- Asking the TC "Has the appraisal been ordered?" on the listing answers: nothing in email shows it ordered yet,
  and offers the same check-in draft.
- After an email says the appraisal was ordered, the answer names who said it and when, and no new draft is made.
