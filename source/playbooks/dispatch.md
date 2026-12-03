# The hourly check (dispatcher)

Chris, Nov 26, 2026: "I feel like we're scheduling a lot of tasks. Is there a better way to do this where we don't eat up usage?" So the watching
is done for free by the Google engine (`watch_()` in source/apps-script/Code.gs, every 15 minutes), which writes a row to the Sheet's **To do** tab
only when something happened. This task does the work, and only then.

**One job per shift** (Chris, Dec 1, 2026: steps get missed when one run wears several hats). Each run picks ONE job, reads only that job's
playbook, does every waiting row of that job, and then, if other rows are still waiting, starts the next shift right away.

To do columns: A When | B Job | C Address | D Why | E Ref | F Status | G Done at | H Note.
Status: blank = waiting · "Doing" = a shift has it · "Done" · "Waiting: <why>" · "Before the switch" (ignore).
Read the WHOLE tab ('To do'!A:H, to its last row), never only the first 600 rows: the task's cheap first step reads only 'To do'!A1:H600.
**The beacon** (B "engine", E "engine|beacon", one row inside the first 600): the engine keeps it, every 15 minutes, so work past row 600 still
wakes the run. F blank means rows past 600 are waiting or stuck, and H names them; "Clear" means none. It is never a job: don't pick, set,
mark or count it, and never mark it "Waiting: unknown job". Take the rows its H names like any other.

## Which job a row belongs to
Column B, except:
- B "tc" with D starting "New email", "Which deal?" or "Mutual acceptance", or D starting "Pull from the documents" → **inbox**.
- Any D containing "Answer page" → **growth**, whatever B says.
- Everything else in B "tc" (Change it notes, "Your note", "From the inbox…", "From paperwork…", "From the auditor…", "Deadline check") → **tc**.
- B inbox, paperwork, audit, seller-question, review, launch, marketing, social, growth, research → that job. An unknown B: set it "Waiting: unknown job" and file a papercut (the engineer adds a route).

## Not waiting right now
- seller-question rows between 8 PM and 8 AM Pacific (quiet hours): don't pick them and don't count them in step 0.
- Weekends and Washington legal holidays: a tc "Deadline check" row with nothing due today or the next business day gets "Waiting: weekend".
- A "Doing" row older than 2 hours whose D isn't "Change it claim" means a shift died: set it back to blank and take it. Never blank a
  "Change it claim" row: one still "Doing" with When over 2 hours old (the scheduled task's first step wakes on it) is waiting tc work as
  it is, and tc.md backs it off as stale and checks whether it drafted.

## Each run
0. **The cheap check comes first** (in the task's message): no waiting row and no job named in the message means the run already ended "Quiet."
1. **Pick the job.** A job named in the message (from the Office, the Desk or a previous shift's "Next shift: <job>") goes first. Otherwise the
   first of these with a waiting row:
   1. **tc** rows that are Change it notes or "Your note" (Chris is waiting on a redo), stale Change it claims included
   2. **inbox** (new deal mail is read first; the clerk hands on what needs doing)
   3. **seller-question**, then **launch** (sellers waiting: portal answers, their photo preview)
   4. **paperwork**
   5. **tc**
   6. **audit**
   7. **review**, then marketing rows whose D contains "Redo:", then growth rows that are Approved or Redo (Chris said not quite: do it today)
   8. **marketing**, then **social**
   9. **growth**, then **research**
   An inbox shift never starts while an inbox row is "Doing" (two sweeps would log the same email twice); pick the next job instead.
2. Set "Doing" on every waiting row of that job (by the rules above). Attach and clone homes. Also clone office (to /home/claude/office) for
   launch, marketing, social and any job that will ship the Office or the Desk. Read CLAUDE.md, locked-rules.md, improve.md, voice.md and that
   job's playbook. No other playbook.
3. Do the job:
   - **inbox** → inbox-clerk.md (one full sweep covers every waiting row)
   - **paperwork** → paperwork.md
   - **tc** → tc.md (a "Deadline check" row means section 4 for every live deal). Weekends and holidays: urgent items and new mutual acceptances only.
   - **audit** → auditor.md, "Right away", for the documents named
   - **seller-question** → seller-answers.md
   - **review** → weekly-review.md step 5 for that one row only: an Approve is applied now; Not quite, None of these or I don't understand is
     reworked now and put back on the same row for Chris's OK today (Chris, Dec 1, 2026: "nothing like that can wait a full week")
   - **launch** → listing-launch.md (step 3b, the sellers' photo preview and email draft, first)
   - **marketing** → listing-marketing.md: "Pending package" = JOB 1, a change = JOB 2, "Sellers saved upgrades" = JOB 3, "Find the settlement
     statement" = JOB 4, "Sellers shared their story" = JOB 5, "Public page: mark it …" = JOB 6, "New price" = JOB 7, "Redo: …" = JOB 2 (first)
   - **social** → social-posts.md, for that listing and moment (Under contract, Sold, Just listed, Open house invite, or Fresh posts)
   - **growth** → growth-answers.md
   - **research** → researcher.md, "Research cadence" (proposes, never applies client-facing changes)
4. Finished rows: "Done", G the time, H one plain line. Can't finish yet: "Waiting: <why>" (the engine adds a fresh row when something changes).
   Never leave a row on "Doing". Rows a job added for another job (hand-offs) stay blank for their shift. A Change it note is claimed, skipped
   and marked by tc.md §1 "Once only" (a woken run claims it before the engine queues it; a later run that finds it done marks its row
   "Already done" without rewriting). Rows with D "Change it claim" are tc.md's: step 2 never touches them, but one still
   "Doing" with When over 2 hours old (or blank) counts as waiting tc work, so a tc shift runs and tc.md backs it off as stale.
5. Ship once at the end if the job changed the Office or the Desk (CLAUDE.md rule 19).
6. **Next shift:** if step 1 would pick a job now (by the rules above), fire this same task (fire_trigger trig_01HavDAbqKXYeY9L2VnxYPoi) with
   "Next shift: <job>" naming the job step 1 would pick next. Never fire for the job this run just did unless new rows for it arrived during the run.
   When the inbox clerk handed the tc a client's email, the next shift is always tc (client replies are due fast).
7. Same rules as always: drafts only, nothing posted or sent, quiet hours for anything reaching a client, papercuts for anything that slowed you
   down. End with one short line per row done. Chris gets a phone notice only for mutual acceptance, inspection responses, real problems, URGENT
   items and photos in.

## The urgent watch
A second scheduled task ("Ranch urgent watch (deal mail)", at :49 past each hour, 7 AM–9:49 PM) does the cheap check for inbox rows only
(new deal mail, mutual acceptance). If one is waiting and none is "Doing", it runs this playbook with the job set to **inbox**; otherwise "Quiet."
With the hourly check at :19, a shift can start every 30 minutes, so deal mail is read within about 45 minutes of arriving (the engine notices
within 15). Scheduled tasks can't run more often than hourly each, so this is the fastest it goes without a third task.
