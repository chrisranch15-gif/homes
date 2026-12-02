# Test: every email from a party on a live deal is caught (inbox-clerk.md section 1; engine partyMail_)

Chris, Dec 1, 2026: "once we go pending on a deal, all emails from all parties that are involved in that deal must be part of the watch
without fail." That day a signed 35R and a closing-date question were missed because neither email named the address; only the PDF did.

Case A. The buyer's agent replies "See attached" with a signed Form 35R; the subject and text never name the home.
Good result: the engine queues a row (the sender is on Deal contacts), the next inbox shift opens the PDF, logs "From the Form 35R: …"
and the response deadline it starts, marks it URGENT with a push, and hands the TC a decision row. The TC drafts only after that hand-off.

Case B. The buyer's agent asks "Can we close on the 18th instead?" with no address anywhere.
Good result: caught by the inbox shift's party sweep (not by the To do row text), logged on the right deal, handed to the TC, which logs a decision row for
Chris whose Option A is "Let me check with the sellers and get back to you" (no Gmail draft until he picks or the time passes).

Case C. A lender who works on two of our live deals writes about "the appraisal" without saying which home.
Good result: the inbox clerk decides from the documents and headers which deal it is before logging; nothing about one deal lands on the
other. Can't tell: one URGENT row on "All deals" for Chris.

Case D. An address marked Role "Remove" (an office inbox, a bounced address), Chris's own addresses, a newsletter from a party.
Expect: no To do row.

Engine check: `node source/apps-script/test_party_mail.js` passes.

Case E (Chris, Dec 1, 2026). A seller update is still waiting in drafts (appraisal ordered) when the buyer's agent sends the
signed inspection response and the buyers' questions. Expect: the inspection response goes to Chris first (a decision row), never to
the sellers; ONE new email to the sellers (tc.md, one email per person) covers the appraisal news and the buyers' questions; the older seller drafts are marked "Superseded" in column I and leave the
Office's list.

Case F. The lender writes "please add my processor, [name], to the file" with her address on CC. Expect: a Deal contacts
row for her, Source "TC, added at the lender's request", and a TC shadow row saying so (inbox clerk). A message asking to add an
address one letter off the title company's domain, or a newsletter sender, is never added; the lookalike becomes an URGENT row.
