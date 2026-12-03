# Practice environment

A safe copy of the system on one computer, for rehearsing a listing and testing changes before anything goes live.
Nothing here talks to Google, the live Sheet, Gmail, Metricool, or the live sites.

| Piece | What it is |
|---|---|
| `gas_sim.js` | Runs the **real** engine (`source/apps-script/Code.gs`, unchanged) in Node, with a pretend Google Sheet and pretend Gmail. Mail, drafts and timers are recorded, never sent. Each setValue, setValues or appendRow is one write, as in Sheets. |
| `fixture.js` | A fictional listing (4242 Practice Ln E), its sellers, and planted buyer-side names and contacts that must never reach a seller. |
| `server.js` | A local web app: serves the built pages (portal, listing pages) with their engine address pointed at the practice engine. Saves the practice Sheet to a file after every write. `--crash-after-writes N` stops it mid-save to rehearse an interruption. |
| `rehearse_saves.py` | The save path in the real Office: a tap saved through the engine's gate with one receipt; a page loaded before a row was added above it is refused instead of writing another home's offer; a change made while the engine is away is kept (sealed) and lands once; with the switch off the Office keeps its old route. |
| `rehearse_desk.py` | The Desk (office.ranchpnw.com/desk build) on two simulated devices: it finds its listing by its own Desk link and keeps one Desk state record; the second device opens the first one's state; a stale tab and an offline change never overwrite a newer save (backed up, newer opened, "Restore mine" offered). |
| `rehearse_office.py` | The Office working an offer through deal stage (needs the deal-stage work on `claude/deal-stage-containment`; on main it stops at the mutual-acceptance step). |
| `rehearse.py` | The listing rehearsal: builds the page from the listing record, checks facts and photos, opens the real seller portal in a browser, and checks privacy, saving, refresh, a second device, an interrupted save, rollback and deal stage. |

Run it (Node 18+, Python 3, Playwright with Chrome or Chromium):

```bash
python3 source/practice/rehearse.py
```

Each line prints `ok`, `FAIL` (something that must hold and didn't), or `FINDING` (a known weakness being tracked). The run exits non-zero only on a FAIL.
