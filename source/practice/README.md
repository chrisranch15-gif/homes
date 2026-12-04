# Practice environment

A safe copy of the system on one computer, for rehearsing a listing and testing changes before anything goes live.
Nothing here talks to Google, the live Sheet, Gmail, Metricool, or the live sites.

| Piece | What it is |
|---|---|
| `gas_sim.js` | Runs the **real** engine (`source/apps-script/Code.gs`, unchanged) in Node, with a pretend Google Sheet and pretend Gmail. Mail, drafts and timers are recorded, never sent. Each setValue, setValues or appendRow is one write, as in Sheets. |
| `fixture.js` | A fictional listing (4242 Practice Ln E), its sellers, and planted buyer-side names and contacts that must never reach a seller. |
| `server.js` | A local web app: serves the built pages (portal, listing pages) with their engine address pointed at the practice engine. Saves the practice Sheet to a file after every write. `--crash-after-writes N` stops it mid-save to rehearse an interruption. |
| `rehearse.py` | The listing rehearsal: builds the page from the listing record, checks facts and photos, opens the real seller portal in a browser, and checks privacy, saving, refresh, a second device, an interrupted save, rollback and deal stage. |
| `bench_inbox.py` | The inbox speed bench: two builds of the Office side by side on one made-up mailbox, Gmail answering after a fixed wait, at phone width. Times tap → usable list, counts the Gmail requests the first screen waited on and every model call, and checks deal mail, the two-homes flag and the read-later rows on every run. `--a old.html --b source/office/index.html --shots DIR`. |

Run it (Node 18+, Python 3, Playwright with Chrome or Chromium):

```bash
python3 source/practice/rehearse.py
```

Each line prints `ok`, `FAIL` (something that must hold and didn't), or `FINDING` (a known weakness being tracked). The run exits non-zero only on a FAIL.
