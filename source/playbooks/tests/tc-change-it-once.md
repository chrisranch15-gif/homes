# Test: one Change it note, one rewrite (tc.md section 1, "Once only"; dispatch.md step 4)

Chris, Dec 3, 2026: the Change it button wakes the TC at once, and the engine also queues the note for the hourly run. Before this rule
the woken run never marked the To do row, so the next hourly run could make the same rewrite again. Approved: when a run finishes a
Change it rewrite it marks the note's To do rows done, with what it made and when; any later run that finds it done skips it; two runs at
once claim before they draft, so one backs off. PR #12 review (Dec 3): the revision is always a reviewable row Chris sends himself,
never a Gmail draft a run makes (a run that died after create_draft left a draft no Sheet row could vouch for).

Setup for every case: a "Check-in ready: [lender] · appraisal ordered?" row on a live deal. Chris taps Change it with the note "Ask for the
visit date too". That is TC feedback row N, When W. Expected rewrite: ONE new "Check-in ready" row, C ending "(revised per Chris)", E ending
"(replaces: Change it fb:N, W)".

Case A, the wake first. The woken run starts before the engine's 15-minute check: no To do row for the note yet.
Expect: it appends one claim row (A now, D "Change it claim", E "tc|fb:N:W", F "Doing", H "Claim <run id> · Check-in row"), reads To do again, wins, makes the
one revised row, then sets its claim F "Done", G the time, H "Revised per Chris: …". With the engine's time-zone pin (Code.gs fbRef_, the
last commit on this branch) the engine sees the claim and queues nothing. Without it (the engine live before that commit) the engine queues its
own row (blank) and the next hourly run marks it "Done", H "Already done: Revised per Chris: …", with no rewrite. Both pass. Either way the Office and the Desk show "Ready" with what changed, from
the moment the claim is marked.

Case B, the hourly run alone (no wake: the Office outside Claude). The dispatcher sets the engine's row "Doing", tc.md claims, wins,
rewrites and marks both rows Done. A wake later the same day (Chris taps Check again, or another shift): skip, nothing new.

Case C, both at once. The wake and the hourly run start within the same minute; both read "not done", both append a claim.
Expect: whichever claim is on the lower Sheet row wins; the other sets its claim "Backed off: <winner> has it" and makes nothing. Exactly one
revised row. True for every order of their reads and writes (source/practice/rehearse_changeit.js tries them all).

Case D, the winner dies after its claim (no Done, claim over 2 hours old), even before the engine queued anything. Expect: the stale claim
wakes the hourly check's first step as it is worded live ('To do'!A1:H600: a row with Status "Doing" and a When more than 2 hours old), so
the run does not end "Quiet."; dispatch.md step 1 picks tc; tc.md marks it "Backed off: stale", claims, rewrites once. A live claim (under
2 hours) with no other waiting row leaves the check "Quiet."; so does a closed one (Done or Backed off).
If it died after making the draft (the revised row is in TC shadow but no To do row says Done), the next run sees the "(replaces: …)"
line and marks the rows "Already done": no second draft.

Case E, a second Change it on the same item (a new note, a new TC feedback row M). It is a new note: one more rewrite, for M only.

Case F, the winner decides no rewrite is needed, or it waits on Chris. Expect: its claim ends like the note's other rows ("Done" with why,
or "Waiting: <why>"), never left on "Doing"; the card says Ready or Stopped, not "Your TC is on it".

Case G, a duplicate anyway (an older run ignored the rule). Expect: the newer revised row gets I "Superseded: duplicate of the <time>
revision. Not sent.", no Gmail draft deleted, a papercut filed.

Case H, the original was a reply to the lender's email (or a Gmail draft). Expect: still a "Check-in ready" row, G ending
"| Reply-to: <message id>" (from the original row's G, or the clerk's "thread:"; for an older Gmail-draft row without it, one read-only
get_draft of that draft) so Chris's one tap in the Office or the Desk sends it in that thread. No create_draft, update_draft or send, and no
other Gmail read; the old Gmail draft stays in his Drafts and E says not to send it. No message id to be found: no row, a Decision row
asking which email it answers. Needs an attachment: no row, a Decision row.

Case I, delayed completion after a takeover. A run stalls (a permission prompt) after its last check and appends its row more than 2 hours
after its claim; another run took the claim over at 2 hours and made the revision. Expect: the late run reads TC shadow after appending,
sees the earlier row with the same replaces line, sets its own I "Superseded: duplicate of the <time> revision. Not sent." and marks
nothing new. If it dies before that, the Office and the Desk still show only the first row (changeit.js `repeat`). One revision offered,
in every order. A run that notices first that its claim is 90 minutes old makes nothing.

Case J, Chris has his own draft in the thread that opens like the revision but with other terms (say, moving closing up a week).
Expect: nothing changes: no run reads Gmail, so nothing is adopted, merged or overwritten; one reviewable row, his draft untouched.

Case K, Chris edits the revised row in the Office before sending, then a late wake or the next hourly run. Expect: "Already done",
his words kept exactly; no second revision.

Case L, a read fails, or comes back cut off. Expect: a failed read ends the run with nothing made (its claim goes stale; the next run takes
it over and makes the one revision). A short TC shadow read that misses the revision: the run's own row steps aside when it reads the
whole tab after appending (Case I), so one revision is offered.

Case M, a crash before marking completion: after the revision row, or after any of the marks. Expect: the next run finds the replaces
line and marks "Already done"; one revision, every row closed.

Never: two revisions offered for one note; a Gmail draft made, changed, sent or deleted by a run; a To do row left on "Doing" after a run
ends; a rewrite when any of the note's rows says "Done"; a claim written over another row's Status.

Check: `node source/practice/rehearse_changeit.js` passes (one revision offered and Gmail untouched in every path and every
interleaving, Cases H to M included; the hourly check's first step on a live, a stalled and a closed claim), and
`python3 source/practice/rehearse_changeit.py` shows the Office and the Desk on the same final card.
`python3 source/practice/rehearse_changeit_send.py` taps Send on each screen against a pretend Gmail: nothing goes out or is drafted
before his second tap; then exactly one message, a reply in the thread of the "Reply-to" message, with his edited words; extra taps and
reloads send nothing more; both screens show "Sent" at the real time; a check-in with no "Reply-to" goes out as a new message, only on his tap.
Sending once (engine `sendCheckin`, a claim on the Sends tab before Gmail; needs a deploy decision): `node source/apps-script/test_send_once.js`
and `python3 source/practice/rehearse_send_once.py` pass: two screens tapping Send on one correction send one email; a lost answer, a
failed Sent log and a reload never send again; a send nobody can confirm is never retried, Chris chooses "It went" or "Send it now";
two distinct corrections answering one email each go once; recipients changed away from the thread are refused until he taps "Send as
a new email"; in Claude (no claim possible) a Change it revision is review-only.
How it knows (PR #12 review, round 6). The page names the exact revision (its "(replaces: …)" line, blank included, even when only one row
has that key) and the row's version as Chris saw it (ChangeIt.rowVer: the check-in text, the draft and who it goes to). The engine checks
both before the lock and again under it; a row that changed, or was replaced under the same key, is refused and nothing is claimed or sent.
The claim has its own id and is read back before Gmail is touched; the engine then makes a Gmail draft of exactly that message (its people
checked against the plan), records the draft on the claim, reads the claim back again, and sends the draft. A draft can go only once, and
Gmail names the message it sent: that id is the proof on the claim. After a lost answer: a draft still in Drafts means it didn't go;
otherwise only exactly one message in the claim's thread, from Chris, dated after the claim, with the same people, subject and words, and
held by no other claim (and no other open claim of the same message) counts as sent. Anything else stays Unknown for Chris to settle.
The TC feedback "Sent" receipt carries the claim id in column G and is read back, so a lost answer never writes it twice; the claim says
"Sent (not logged yet)" until the receipt reads back, and the next pass settles it. `test_send_once.js` covers each of these cases.

Scope (say so wherever this is described; do not advertise more):
- Once-only covers the Office outside Claude and the office Desk, which send through the engine. A check-in sent from Claude (the
  connector Desk or Office) does not go through the shared claim: it is not once-only, and a Change it revision there is review-only.
- One agent's practice. The office key and the screen name on a claim ("Office key · Desk") say which screen asked, not which person:
  they are not an individual's identity. Anyone holding the key acts as the agent.
- The Sends tab holds whole messages (people, subject, words). It stays in the agent's own Sheet with the agent as the only editor: never
  shared, never published, never copied into the repo. After 90 days the agent can clear a claim's words (To, CC, Subject, Body,
  Snapshot, Log); never delete its rows, since a claim is named by its row.
