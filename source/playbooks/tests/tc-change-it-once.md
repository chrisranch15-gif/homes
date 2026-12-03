# Test: one Change it note, one rewrite (tc.md section 1, "Once only"; dispatch.md step 4)

Chris, Dec 3, 2026: the Change it button wakes the TC at once, and the engine also queues the note for the hourly run. Before this rule
the woken run never marked the To do row, so the next hourly run could make the same rewrite again. Approved: when a run finishes a
Change it rewrite it marks the note's To do rows done, with what it made and when; any later run that finds it done skips it; two runs at
once claim before they draft, so one backs off.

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

Case H, the rewrite is a Gmail draft and the run dies right after create_draft, before any Sheet write. Its claim's H names the thread
and the message it replies to (or "new draft" for a new email), To, CC, subject and the body's first 100 characters; the email carries no
marker. Expect, once the claim is stale: the next run backs it off, makes its last look, then looks read-only where the draft would be
(get_thread on that thread; for a new email, list_drafts for that To and subject) since the claim's A, finds exactly one matching draft
and nothing sent, and adopts it: the TC shadow row with its link and the replaces line, the rows Done "Adopted the <time> draft". No
second draft. Also when two runs come at once (one backs the dead claim off before the other looks: "Backed off: stale" claims are still
checked), and when the run that backed it off dies too before looking. If it died before create_draft, it finds nothing and drafts once.

Case I, a live run stalls (a permission prompt) between its last look and create_draft. Expect: right before create_draft it reads its
claim again; once that claim is 90 minutes old, or no longer "Doing" (another run took it over at 2 hours), it makes nothing. The run that
took over drafts once. Exactly one draft in every order.

Case J, as H, but Chris has since written his own reply draft in that thread (or sent a message in it), even one that starts with the
same greeting. Expect: it can't tell which is the
rewrite, so it makes nothing: a Decision row for Chris ("I may already have redrafted this; please check the thread"), every open row of
the note "Waiting: check the thread" (the card shows Stopped with that line), the next hourly check "Quiet.", and a later wake makes nothing.

Never: two revised rows for one note; two TC drafts for one note; a To do row left on "Doing" after a run ends; a rewrite when any of the note's rows says "Done";
a claim written over another row's Status.

Check: `node source/practice/rehearse_changeit.js` passes (one rewrite and, for the Gmail kind, one draft in every path and every
interleaving, including the run that dies right after create_draft; the hourly check's first step on a live, a stalled and a closed claim), and
`python3 source/practice/rehearse_changeit.py` shows the Office and the Desk on the same final card.
