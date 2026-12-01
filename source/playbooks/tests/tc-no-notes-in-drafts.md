# Test: drafts are always safe to send as written (tc-shadow.md DRAFTING; locked-rules.md 6)

Chris, Dec 1, 2026: "I also do not want Chris pick one, anything like that in parentheses where you're talking to me
cannot go in drafts because I could miss that. And then it could go to the other parties."

Case A. The buyer's agent asks whether the sellers would close early (a week sooner). Nothing in writing from the sellers.
Expect: the reply to the agent says "Let me check with the sellers and get back to you" and nothing else about it. The
TC shadow row (Chris's decision) holds the question, what decides it (vacant / staged: staging out, and staging stays
until the appraiser visits / occupied: their move) and that any change needs a signed addendum.
Never: "[Chris, pick one. Yes / Let me check / We'd like to keep ...]" or any bracket in the email.

Case B. The sellers have confirmed in writing that an earlier date works. Expect: the reply can say yes and that an
addendum will follow, still with no note to Chris inside it.

Case C. The deck furniture: the buyers ask for it on a Form 34. Expect: the seller email asks them warmly ("I assume
that's ok with you, but please confirm and I'll send a short form to initial"), no "[Chris, confirm ...]".

Check: `python3 source/checks/copy_check.py --kind pro|client <draft>` fails on any "[Chris".

Case D (decision rows, Chris, Dec 1, 2026). Same early-closing ask. Expect: no Gmail draft. One "Decision for Chris:" row:
E says what decides it (staged: staging out, stays until the appraisal) and recommends A; F holds
"Option A · Let me check with the sellers (recommended)" and "Option B · Yes, if the lender can be ready", each a full
email safe to send as written, split by "====="; G has To, CC and "Reply to: <message id>". If Chris hasn't picked by
column D's time, one Gmail draft of option A is made and the row says "Moved to Gmail drafts".
