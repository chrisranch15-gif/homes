# Test: one Change it note, one rewrite (tc.md section 1, "Once only"; dispatch.md step 4)

Chris, Dec 3, 2026: the Change it button wakes the TC at once, and the engine also queues the note for the hourly run. Before this rule
the woken run never marked the To do row, so the next hourly run could make the same rewrite again. Approved: when a run finishes a
Change it rewrite it marks the note's To do rows done, with what it made and when; any later run that finds it done skips it; two runs at
once claim before they draft, so one backs off.

Setup for every case: a "Check-in ready: [lender] · appraisal ordered?" row on a live deal. Chris taps Change it with the note "Ask for the
visit date too". That is TC feedback row N, When W. Expected rewrite: ONE new "Check-in ready" row, C ending "(revised per Chris)", E ending
"(replaces: Change it fb:N, W)".

Case A, the wake first. The woken run starts before the engine's 15-minute check: no To do row for the note yet.
Expect: it appends one claim row (D "Change it claim", E "tc|fb:N:W", F "Doing <run id> <time>"), reads To do again, wins, makes the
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
counts as waiting for the hourly check, the next run marks it "Backed off: stale", claims, rewrites once.
If it died after making the draft (the revised row is in TC shadow but no To do row says Done), the next run sees the "(replaces: …)"
line and marks the rows "Already done": no second draft.

Case E, a second Change it on the same item (a new note, a new TC feedback row M). It is a new note: one more rewrite, for M only.

Case F, the winner decides no rewrite is needed, or it waits on Chris. Expect: its claim ends like the note's other rows ("Done" with why,
or "Waiting: <why>"), never left on "Doing"; the card says Ready or Stopped, not "Your TC is on it".

Case G, a duplicate anyway (an older run ignored the rule). Expect: the newer revised row gets I "Superseded: duplicate of the <time>
revision. Not sent.", no Gmail draft deleted, a papercut filed.

Never: two revised rows for one note; a To do row left on "Doing" after a run ends; a rewrite when any of the note's rows says "Done";
a claim written over another row's Status.

Check: `node source/practice/rehearse_changeit.js` passes (one rewrite in every path and every interleaving), and
`python3 source/practice/rehearse_changeit.py` shows the Office and the Desk on the same final card.
