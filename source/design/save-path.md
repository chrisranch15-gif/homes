# One save path (design, prototype on branch `claude/write-path`)

Status: prototype and tests only. Nothing uses it yet, and nothing here is deployed. Cutover needs Chris's approval (below).

## Why
Measured in the practice environment (`source/practice/`):
- the real Office, given a Sheet where a row was added above after it loaded, changed **another home's offer** and left the intended
  one untouched (`rehearse_office.py`, step 4);
- a seller's save cut off half way left the answer saved but not its history, and retrying didn't repair it (`rehearse.py`, step 4);
- rolling back by restoring a copy of the Sheet erases everything saved after that copy (`rehearse.py`, step 5).

## How it works (`store_` in Code.gs)
| Need | How |
|---|---|
| Find the right record | Each record has an **ID** (a random UUID) in an `ID` column. Saves look it up by ID, never by row number. A duplicated ID is refused, not guessed. |
| Never overwrite newer work | Each record has a **Version**. A save says which version it started from; if the record has moved on, nothing is written and the newer record comes back to the screen ("Changed since you opened it"). |
| Retries don't double up | Each save carries an **operation ID**. The same operation sent again returns its first result. |
| Survive a save that dies half way | The save writes a **receipt** to the `Saves` tab first (pending, with the record's before and after), then the record in one row write, then marks the receipt done. The next save, or a timer, finishes a pending receipt from what it recorded, or marks it failed if the record has since moved on. |
| A record you can read | `Saves` is also the history: who, when, which record, before and after. It's the basis for a per-record undo that keeps newer work (instead of restoring a whole Sheet). |
| Screens say "Saved" only when it is | The answer comes back with the saved record. The screen shows what the server saved, not what it hoped to save. |
| Agents are separate | Every record carries its **Agent**. The agent comes from the caller's key (never from the request). A record of another agent is "no such record". Reads return only the caller's records. |
| Old readers keep working | `ID, Version, Updated, Updated by, Agent` are added to the **right** of each tab. Everything that reads columns by position today keeps reading the same columns. |

Tests: `source/apps-script/test_store.js` (37 checks: stops at every point of a save, retries, conflicts, rows inserted above,
duplicated IDs, a second agent, the portal and engine still reading the Sheet after the columns are added).
**Not proven yet:** two saves at the same instant on the real Apps Script lock (practice runs one at a time); Apps Script
quotas under load; restore drills. These are part of the live trial below.

## Multi-agent readiness (Listing Launch subscription)
- The agent ID travels with every save and read from day one, so a second agent is new rows and a new key, not a rewrite.
- **Flag:** the one shared office key, one Sheet and one engine per business are fine for Chris alone. For a pilot agent, each agent
  needs their own key (revocable), and either their own Sheet or this API filtering by agent. **Choosing "a copy of the app per agent" for
  the pilot would mean maintaining copies; avoid it.** One deployed Office/Desk with per-agent configuration is the path.
- AI jobs should read and save through the same calls with an agent-scoped key, so a job for one agent can't read another's records.
- Portals: today a seller code finds a Sellers row. For agents, the code check must also return the agent, and the portal reads only that agent's rows.

## Cutover, in order (each step reversible, each needs Chris's OK where it touches live data)
1. **Practice first:** run the Office against the practice engine with the new calls (approvals, then listing facts).
2. **Add the columns** (`ID…Agent`) to Listings and Marketing changes and give existing rows IDs and Agent = Chris. One-time, reversible
   (the columns can be removed; nothing reads them yet). *Live Sheet edit: needs approval.*
3. **Turn on the new calls for approvals only** in the Office (web and claude.ai copies at the same time, rule 19). Old copies still
   save the old way, so for one week both paths run, and a nightly check compares them: any row changed outside `store_` is listed.
4. **Find every other writer** of those tabs and move it: the claude.ai Office's direct connector writes, the Desk, the engine's own
   jobs (`watch_` to-dos refer to rows by number: `mc:<row>`), and AI jobs writing through the Sheets connector (playbooks).
   Until a writer moves, protect the tab's ID column (a Sheets protected range) so hand edits can't change IDs.
5. **Listing facts next**, then the Desk (its facts become Sheet records; its own saved copy becomes a cache).
6. Retire the old write calls once the nightly comparison is clean for a week.

**Rollback at each step:** turn the new calls off in the screens (they fall back to today's behavior); the added columns stay harmless.

## Google Sheets: keep it, with limits
For one agent (thousands of rows, a few saves a minute) Sheets plus this protocol is adequate. Move to a database when any of these
is measured: saves waiting on the lock more than ~5 seconds at the 95th percentile, Apps Script quota warnings, a restore that
can't meet "back to any save in the last 30 days", or a second paying agent whose data must be separated beyond row filtering.
The save calls stay the same, so that move is a backend change, not a rewrite of the screens.
