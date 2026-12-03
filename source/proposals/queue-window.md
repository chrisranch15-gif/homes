# Proposal for Chris: work past row 600 of "To do" (not run, not deployed)

**Status:** proposed, Dec 3, 2026 (PR #12 review). Nothing here has been run against the live Sheet, the live engine or the scheduled task.

## The gap
The hourly scheduled task's first step reads only `'To do'!A1:H600` (rows 2–600) and ends "Quiet." when none of them is waiting.
Rows are never deleted, so once the tab passes 600 rows, new work lands where that first step can't see it and no run starts.

## The fix on this branch (practice only)
- **The engine keeps one beacon row inside the first 600 rows** (`beacon_` in source/apps-script/Code.gs, the last step of the
  15-minute check). It looks at every row past 600 using the first step's own rule:
  - F blank (except seller questions between 8 PM and 8 AM);
  - or F "Doing" with When more than 2 hours old.
  If any such row exists, the beacon's F is blank, so the first step wakes, and H names the rows. Otherwise F is "Clear".
- **No repeats.** Rows already answered ("Waiting: …", "Done", "Backed off …") never count, so nothing repeats once it's handled.
  The beacon row is rewritten only when its F or H changes.
- **Rows never move.** The beacon never deletes or inserts rows, so a run writing a row by its number is never thrown off.
- **dispatch.md reads the whole tab** and never treats the beacon as a job.
- **The scheduled task is unchanged.**
- **Tested in practice:** `node source/apps-script/test_todo_beacon.js` (13 checks, in 4 time zones). It runs the real engine on a
  700-row queue and applies the first step word for word to exactly `'To do'!A1:H600` (15 checks). It shows:
  - quiet when nothing past row 600 needs work;
  - wakes on waiting rows past 600;
  - an actionable alert naming a row stuck on "Doing" past 600;
  - no alert or rewrite for rows already answered;
  - quiet hours respected, judged 15 minutes ahead (the beacon is read up to 15 minutes after it's written), with the 7:50 PM and
    7:50 AM edges tested;
  - not placed on a long tab without the hand-made row: one "Needs you" line a day in Checks, nothing moved;
  - no row moved.

## One step only Chris (or a session he approves) can do: placing the beacon
- **Under 600 rows:** if the live tab has fewer than 600 rows when the engine change deploys, the engine appends the beacon by itself.
- **600 rows or more:** the engine can't place it without moving rows, so it never does. It says so once a day in Checks ("Needs you",
  shown in the Office) and changes nothing else. Then, once:
  1. Pick a quiet moment: no To do row with F blank or "Doing", and no run in progress (between hourly runs).
  2. Insert one row at row 2 (right-click row 2 → Insert 1 row above) and, in the same minute, fill it in: A today's date and time,
     B `engine`, C `All`, D `Work past row 600 (the engine keeps this row)`, E `engine|beacon`, F `Clear`.
     Don't leave it empty: the Desk, the Office and runs add rows with "append", which fills the first empty row under the header.
  3. The next 15-minute check finds it by E and keeps it current.

## Verifying it against the real scheduler: an authorized, isolated rehearsal (proposed, not run)
The practice tests copy the first step's wording; only a real run proves the real task reads it the same way. This needs Chris's go-ahead.

1. **A copy, not the live Sheet.**
   - Make a copy of the Sheet ("Ranch rehearsal: queue window").
   - Keep only the To do tab and the tabs the engine reads. Replace client names, addresses and emails with made-up ones.
2. **A copy of the engine.**
   - Make a separate Apps Script project bound to the copy, with this branch's Code.gs.
   - Its SHEET_ID is the copy's ID.
   - Leave out every trigger except one manual run of `watch_`.
   - No mail: the copy has no Gmail scopes in its manifest, and its MailApp/GmailApp calls are stubbed to log.
3. **A copy of the hourly task.**
   - Make a one-shot scheduled task with the live task's text word for word, except the Sheet ID.
   - It points at the copy and runs once, on demand (fire it by hand). It has no Gmail connector and no other connectors.
   - dispatch.md runs in "say what you would do" mode: it lists the job and rows it would take, and writes nothing.
4. **Cases, each with one fire:**
   - **A:** 700 rows, all handled, with the beacon "Clear" → expect the single line "Quiet."
   - **B:** add a blank row at 701 → run `watch_` once (beacon blank, H names 701) → fire → expect it to wake and name row 701.
   - **C:** mark 701 "Waiting: test" → run `watch_` → fire → expect "Quiet."
   - **D:** put a row 3 hours old on "Doing" at 650 → `watch_` → fire → expect it to wake and name row 650 as stuck.
5. **Pass:** the task's answers match the practice test on each case.
6. **Clean up:** delete the one-shot task, the script project and the copy. Record the results in the Hub.
7. **If any case fails:** don't deploy the engine change. File a papercut with the task's exact reply.

Rollback once deployed: remove the `beacon_` call and function, then set the beacon row's F to `Clear` by hand (if it was blank when the
engine stopped, the first step would otherwise wake every hour for nothing). A row that says "Clear" is ignored.
