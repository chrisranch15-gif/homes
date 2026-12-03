# Practice environment

A safe copy of the system on one computer, for rehearsing a listing and testing changes before anything goes live.
Nothing here talks to Google, the live Sheet, Gmail, Metricool, or the live sites.

| Piece | What it is |
|---|---|
| `gas_sim.js` | Runs the **real** engine (with a pretend, read-only Google Drive for the photo folders) (`source/apps-script/Code.gs`, unchanged) in Node, with a pretend Google Sheet and pretend Gmail. Mail, drafts and timers are recorded, never sent. Each setValue, setValues or appendRow is one write, as in Sheets. |
| `fixture.js` | A fictional listing (4242 Practice Ln E), its sellers, and planted buyer-side names and contacts that must never reach a seller. |
| `server.js` | A local web app: serves the built pages (portal, listing pages) with their engine address pointed at the practice engine. Saves the practice Sheet to a file after every write. `--crash-after-writes N` stops it mid-save to rehearse an interruption. |
| `preview_check.js` | The **Photos are in Drive** release check (ship.sh runs it): two listings, two pretend Drive folders (239 S 301st St: 29 photos, no floor plan, 03 and 11 held back; 4242 Practice Ln E: 12 photos + 2 floor plans in a "Floor plans" subfolder). Drives the built Office and Desk at phone size and asserts tap → queued → building → ready, one job row and one preview link per home, Blocked with a reason and Retry, and the same after a reload. `--shots DIR` saves screenshots. |
| `preview_worker.js` | The job's steps from listing-launch.md ("Photos are in Drive"), run against the practice engine through its fenced worker ops (claim, beat, ready, pushing, live, fail): the real gallery builder makes the page, the review copy goes to a practice "private artifact" folder only the signed-in owner can open, and "publishing" commits to a practice site. |
| `preview_race_check.js` | The **Photos are in Drive** race check (ship.sh runs it): two units of one building and a same-number home (disjoint photos, facts, Sellers rows and links); Retry or relink while building, Retry after approval, two workers, a moved row, a lost acknowledgement, a failed push; a photo replaced under the same name, changed bytes with the same count and newest time, a renamed held photo; the privacy gate. |
| `rehearse.py` | The listing rehearsal: builds the page from the listing record, checks facts and photos, opens the real seller portal in a browser, and checks privacy, saving, refresh, a second device, an interrupted save, rollback and deal stage. |

Run it (Node 18+, Python 3, Playwright with Chrome or Chromium):

```bash
python3 source/practice/rehearse.py
```

Each line prints `ok`, `FAIL` (something that must hold and didn't), or `FINDING` (a known weakness being tracked). The run exits non-zero only on a FAIL.

The preview release check (Node 18+, Python 3 with Pillow, Playwright for Node):

```bash
node source/practice/preview_check.js
node source/practice/preview_race_check.js   # no browser needed
```
