# Test: the queue past row 600 and the engine's beacon (dispatch.md "To do columns"; Code.gs beacon_)

The hourly task's first step reads only 'To do'!A1:H600. The engine keeps one beacon row inside that window (B "engine", E "engine|beacon"):
F blank when rows past 600 are waiting or stuck on "Doing" over 2 hours, with H naming them; F "Clear" otherwise.

Setup: a To do tab of 700 rows, every row "Done", the beacon at row 2.

Case A, nothing to do. Beacon "Clear". Expect: the first step says "Quiet."; no run.

Case B, a waiting row at 701 (a tc "Your note" row). Beacon blank, H "Past row 600: waiting rows 701. Read the whole tab."
Expect: the run starts, reads the whole tab ('To do'!A:H), picks tc for row 701 by the usual order, sets it "Doing", does it.
The beacon is never picked, set, marked or counted, and never gets "Waiting: unknown job".

Case C, a row at 650 stuck on "Doing" for 3 hours. H names it as stuck. Expect: the run sets it back to blank and takes it (dispatch.md
"Not waiting right now"), unless it is a "Change it claim", which tc.md backs off as stale.

Case D, a row at 690 marked "Waiting: lender has not confirmed". Expect: beacon "Clear"; no run, and no run the hour after.

Case E, a seller question at 702 at 9 PM. Expect: no run until morning; at 8 AM the beacon is blank and the 8 AM run takes it.

Never: a run that reads only the first 600 rows; the beacon marked, set "Doing" or taken as a job; a row deleted or inserted by a run.

Check: `node source/apps-script/test_todo_beacon.js` (the engine side, the first step word for word).
