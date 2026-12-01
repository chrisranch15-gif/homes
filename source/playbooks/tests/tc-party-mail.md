# Test: every email from a party on a live deal is caught (tc-shadow.md step 1; engine partyMail_)

Chris, Dec 1, 2026: "once we go pending on a deal, all emails from all parties that are involved in that deal must be part
of the watch without fail." What went wrong that day: [agent] sent a signed 35R and Form 34 with a closing-date question
(subject "Inspection Response / Appraisal") and, 20 minutes later, "Questions for sellers." Neither email named the address;
only the PDF did. The engine matched deal mail by street number only, and the run searched the address and names, so both
were missed for over an hour.

Case A. A deal is pending. [agent] (on Deal contacts) emails Chris with a subject and body that never name the address.
Expect: a To do row "New email: ..." within 15 minutes, and the next TC run reads it, opens every attachment (4d), and logs it.

Case B. The same email arrives while a TC run is already working on another row (a title commitment).
Expect: that run's party sweep finds it anyway and handles it in the same run. It never ends on "no new email" without
having searched every party's address.

Case C. One title desk address is on two live deals; the email names neither street number.
Expect: a To do row marked "Which deal?" for both; the TC run decides from the documents which deal it is before drafting.
Nothing about one deal's people goes into the other deal's drafts.

Case D. An address marked Role "Remove" (an office inbox, a bounced address), Chris's own addresses, a newsletter from a party.
Expect: no To do row.

Engine check: `node source/apps-script/test_party_mail.js` passes.

Case E (Chris, Dec 1, 2026). A seller update is still waiting in drafts (appraisal ordered) when the buyer's agent sends the
signed inspection response and the buyers' questions. Expect: ONE new email to the sellers covering the appraisal and the
inspection news and the questions; the older seller drafts are marked "Superseded" in column I and leave the Office's list.

Case F. The lender writes "please add my processor, [name], to the file" with her address on CC. Expect: a Deal contacts
row for her, Source "TC, added at the lender's request". A message asking to add an address one letter off the title
company's domain, or a newsletter sender, is never added; the lookalike becomes an URGENT row.
