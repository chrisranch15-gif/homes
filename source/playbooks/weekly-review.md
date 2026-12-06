# Weekly improvement review

Runs Monday mornings. Also follow `locked-rules.md` and `improve.md`.

**Start from the latest copy (Chris, Nov 30, 2026).** Before reading anything, get the newest homes and office repos
from GitHub (fetch, then work on `origin/main`). If a copy already on the machine is older or different, don't build
on it and don't push from it.
Google Sheet `1ROkc-18VbSn7kkLZYrTyJYiooMDLbBxYR0SSWItll2E`.

**Who reads this:** Chris. He's not technical. Every item must make sense on a phone in 30 seconds, with a
real example so he can tell the system understood correctly. No jargon (no "prompt", "token", "regex",
"trajectory", "playbook diff"). If an item can't be said plainly, it isn't ready.

## 1. Did last week's changes help?
For each "Improvement review" row with an Applied date and a blank "Did it help?": measure the one thing
it was meant to change, with numbers ("Since the title-email change: you edited 0 of 3 drafts, before it was
3 of 4"). If there have been fewer than 3 chances to see it, write "Too early to tell: <n> so far. I'll keep
watching." and keep it for next week. Never call a verdict on 1–2 examples. If it made things worse, propose
the Undo as an item.

## 2. Gather the week
- **Papercuts** with Status "New" (group the same problem; count "Seen again" notes).
- **Edits**: what Chris changed before using something (captions, emails, check-ins, portal answers).
- **Drafts he edited in Gmail** (Chris, Nov 30, 2026: the AI must truly learn from his edits, in Gmail too). For every Gmail draft a
  job made this week outside the TC (photo previews, seller and agent emails, follower notices, Office replies), find what he
  actually sent (Sent mail, same thread or subject). If he changed it, add an Edits row (Where "Gmail") with Before / After,
  scrubbed per improve.md 2. If he deleted it unsent, note that too: a draft he never uses is the clearest feedback there is.
  Then look across all Edits by Kind: a change he made 2+ times is a pattern; propose it as an item, and for the jobs it
  affects, show one real before/after.
- **TC feedback** and the TC shadow "Match?" column (Worse / Missed it).
- **Seller questions**: group by Stage and topic ("3 of the last 4 sellers asked about the appraisal around
  pending day 10"); note answers Chris fixed.
- **Seller check-ins** (scores and words).
- **Results**: run `source/playbooks/results.md` (score every post from Metricool, write the "Post results" tab, update
  "What's working"). Also: Metricool post analytics for posts on the "Social posts" tab (reach, engagement, saves);
  Leads tab (which pages and posts brought leads); Design usage; listing-page visitors if available.
- **Usage**: which Office and Desk sections Chris opened and tapped ("Usage" tab), and sections he hasn't
  opened in 3+ weeks.
- **Deal history**: repeated trouble with the same lender, title company or inspector.
- **Research** rows with Chris's call "Approve" that haven't been built.
- **Marketing brain inbox** rows with Status "New" (links, screenshots, ideas Chris sent): read each (WebFetch for links),
  write a short summary in our own words with the source into `source/marketing/brain/library/<topic>.md`, set Status
  "Summarized", and if it should change what we make, propose that as an item (with a before/after example from a real
  recent piece). Never paste an article or book in; one short quote at most.
- **Marketing results**: which hooks, calls to action, moments and looks earned saves, shares, messages and leads;
  add measured facts to `source/marketing/brain/evidence.md` (facts only; rule changes go to brain.md via an item).
- **Answer engines** (first review of each month): run the monthly check in `source/playbooks/pages-aeo.md`.

## 2b. Tone reports ("This feels off")
For each "Tone reports" row with Status "New" (a row marked "Redo asked" was already redone the moment Chris tapped it, since Dec 1, 2026; read it only as a lesson for the voice, never redo it again):
- **Feels right** → save the text as a good example in `source/playbooks/tests/tone/feels-right.md` (no names or
  numbers), mark "Fixed" ("kept as a good example").
- **Anything else** → find the cause without asking Chris to explain it. Read the text and its trail (column G; if
  blank, re-create how it would be written today from the playbook, brain and voice guide). List the suspects (each
  rule, phrase pattern or voice line that shaped it). Rewrite the piece 3 ways, each leaving out or changing one
  suspect, plus keep everything else the same. Make it one review item: Title "Which one sounds like you?",
  What happened = the feeling Chris named and the piece (one line), What I'd change = blank, Before = the original,
  After = the versions as lines starting "A: ", "B: ", "C: ". Set the report's Status "Diagnosing".
- When Chris picks a version ("Picked B"), the suspect that version removed or changed is the cause: write it in the
  report's "What caused it", and make the matching fix (narrow the rule, add a voice line, add a copy-checker warning)
  as a normal item next week, or apply it at once if it's only narrowing a phrase rule. Save the original as a
  "feels off" example in `tests/tone/feels-off.md` with the feeling. "None of these" (with Chris's note) → try 3 different suspects using his note, and bring the item back; never drop it.
  (Chris, Dec 1, 2026: the 19917 under-contract set "disappeared" when he picked None of these. He wanted it back, telling the story of the launch and the sale, not repeating the house's facts.) Never show the trail itself to Chris unless he asks how something was made.

## 3. Pick at most 5 improvements, most valuable first
("Which one sounds like you?" picks from step 2b are extra and don't count toward the 5.)
Kinds of change you may propose:
- wording or a step in a playbook (`source/playbooks/*.md`, never `locked-rules.md`);
- a line in `source/voice.md` (how Chris writes, by audience) from a pattern seen at least 3 times;
- a "get ahead" note in the seller portal for a stage where sellers keep asking the same thing
  (title, the stage and day it appears, the text in Chris's voice);
- moving or hiding an Office/Desk section;
- a copy-checker rule (`source/checks/copy_rules.json`);
- a change to the marketing brain (`source/marketing/brain/brain.md`) or a page's words, FAQs or structured data
  (`pages-aeo.md`; the design is locked);
- a fix for a papercut;
- "What's working" examples for the social copy brief (the best-performing posts, with numbers).
Never propose loosening a locked rule. If a locked rule causes friction, you may say so plainly as
information ("Sellers asked for the lender's number twice; the rule says no, so I said I'd reach out").

Write each as one "Improvement review" row:
- **Week of** (Monday's date) · **#** · **Title** (plain, under 10 words)
- **What happened:** one or two sentences with a real example ("Twice this week the draft to title opened
  'Hi team'. You changed it to the officer's first name both times.")
- **What I'd change:** one sentence.
- **Before** / **After:** the exact words that change (not code). For a layout change: "Open Houses: 3rd → 6th".
- **Where it shows up:** "emails to title and escrow".
- **Test result:** see step 4.
Leave Chris's call, note, Applied, Did it help, Undo blank.

## 4. Test before Chris sees it
For each item, replay it against saved real examples in `source/playbooks/tests/` (and recent real cases
from the Sheet): write what the job would produce with the change and without it, and check that the change
fixes what it should and breaks nothing else (facts still right, locked rules still kept, copy checker clean).
Put a plain line in **Test result**: "Tried on 4 past title emails: all now use the first name; nothing else
changed." If it fails, fix the proposal or drop it.

## 5. Chris's calls (each run, before writing new items)
Read rows from earlier weeks where Chris's call is set:
- **Approve** → make the change (edit the file in the homes repo; for a portal note, add a row to the Sheet's "Portal notes" tab
  (Stage | From day | Title | Text | Active "yes"); for layout, `source/office/layout.json`), run the tests and checks, commit and push it to main, then ship
  from that clean, current main per CLAUDE.md rule 19 if Office/Desk/portal files changed, and put "YYYY-MM-DD · <commit short id>" in Applied. Mark the
  related papercuts "Fixed" with the week.
- **Not quite** (the button says "Edit" since Dec 1, 2026) → the Office or the Desk wakes this task the moment he taps (Chris, Dec 1, 2026:
  "anytime there's a not quite, that typically means we want something right away... Real estate moves too quick"). Rewrite the
  proposal right away using his note, put the new version back on the same row (new What I'd change / Before / After, clear Chris's
  call and note in J:K, add "reworked <date> from your note" to the Note column) so it shows again for his OK the same day. His note
  is a lesson: record what it taught in the Note column. Never hold it for next week.
- **I don't understand** → same: rewrite the item right away, the same row, simpler words, a more concrete example, shorter.
  File a papercut against this review ("item <n> wasn't clear: <why>").
- **Skip** → leave it; don't propose the same thing again for 8 weeks unless new evidence is strong.
- **Undo** column set to "Undo" by Chris → `git revert` that commit and push it to main, then ship, write "Undone YYYY-MM-DD".

## 6. Tell Chris
End with a push notification whose first line is: "Your weekly review is ready: <n> improvements, about 3
minutes." Nothing else goes to him. If there is nothing worth proposing, say so in one line and still report
"did it help" results.
