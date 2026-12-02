# One assistant, a second agent, and AI that costs nothing when there's nothing to do

Status (Dec 2, 2026): design plus a tested prototype in `source/assistant/` (70 checks, each run again with the server clock in UTC, Pacific
and Tokyo: `node source/assistant/test_assistant.js`). An independent review found 14 problems in the first version; all are fixed and each has a check.
Nothing here is wired into the engine, the Office or the Desk, and nothing live has changed. Every live step at the end needs Chris's OK.

## Order of work
1. **Listing recovery and dependable saves first** (`claude/write-path`: one save path with IDs, versions, receipts; PR #9 deal stage).
2. Then this foundation, built on the same save path, so the assistant and every job save the same way the screens do.

## What is connected today, and what is actually used (names only, never values)
| Provider / service | Where it is configured | Used? (evidence) |
|---|---|---|
| Anthropic API | Engine Script property `ANTHROPIC_API_KEY`; read by `ask_` (the Concierge) and `officeAi_` (`op: 'ai'`, the web Office's email triage) | Yes, lightly: "Concierge log" has 3 requests (Nov 24 and 28), 4.2¢ total. `officeAi_` writes no log, so its use can't be counted |
| Claude (scheduled tasks) | 14 enabled scheduled tasks on the claude.ai account, all on Opus 5.5 | Yes, daily. Not billed per call through the API key |
| OpenAI | No key name, no code, no workflow secret | **Not configured, not used.** The only mentions are crawler names in robots/llms files |
| Runway | GitHub secret `RUNWAYML_API_SECRET` (`listing-film.yml`, `source/video/make.py`) | Yes: 37 saved clips, last film Nov 22 |
| Metricool | claude.ai connector (no key in code) | Yes: Office and Desk social panels, social and nightly jobs |
| Gmail | Engine runs as Chris (`GmailApp`: search, drafts, form receipts, budget email); Gmail connector on every task | Yes |
| Google Sheets, Drive, Calendar | Connectors (Office claude.ai copy, every task) | Yes |
| Google Docs, Slides, Canva, Gamma, Claude Docs | Attached to every scheduled task | No playbook uses them (only the researcher mentions Canva/Gamma as ideas). Attached, not used |
| GitHub | Secret `CLASPRC_JSON` (engine deploy) | Yes |
| Office access | One shared Script property `OFFICE_KEY` | Yes: the only identity the engine knows |

Other engine property names (non-secret settings): `SHEET_ID`, `AI_PROVIDER`, `AI_DAILY_CAP_CENTS`, `OWN_EMAILS`, `KW_EMAIL`, `TITLE_NAME`, `TITLE_DOMAIN`, `SECRET`.

## Ordinary software first; AI only when it earns its keep
- **Today:** "Ranch hourly check", "Ranch urgent watch" and the "Review watcher" each start a new Opus session just to look, up to
  ~53 sessions a day, most ending "Quiet." (A measured quiet run cost about $0.34 at list price.)
- **Design (`scheduler.js`):** the engine's existing 15-minute pass decides with plain code: rows waiting, rows stalled, engine alive.
  - An empty check starts **0** AI sessions, sends **0** notifications, and remembers only the time.
  - Each waiting To do row is handed to a session **once** (a ledger keyed by agent and Ref, so agents never share a session). One session
    per agent and job takes all its rows. A start that fails is tried again; a failed or empty read restarts nothing. It runs under the
    engine's script lock, so two checks never overlap.
  - A stalled row (2 hours after it was handed over, or "Doing") opens **one** incident. Everything new in a pass goes out as **one**
    notification (40 stalled jobs: one message). It is mentioned again once, when twice as old and at least an hour later, and closes quietly.
    A problem that clears and returns within 2 hours (a flapping engine) isn't announced again. 8 PM to 8 AM Pacific nothing goes out
    except the engine being down; the rest goes once at 8 AM. All Sheet times are read as Pacific, whatever the server's clock.
- **Questions:** approved guidance and authorized records are searched first. What ordinary code can answer (the hold-ups list, a field
  lookup) is answered with **no model**; a question that only matches records still goes to the small model, with just those records.
  When the evidence isn't there, the answer says what's missing (and pulls fresh email or documents once, if the task allows) instead of guessing.
- **Models:** only the matched records go to the model, never the whole Sheet.
  - Routine questions use the small model (Haiku). Drafting and judgment use Sonnet.
  - The small model can hand off once.
  - There is a daily ceiling per agent; past it, record answers still work.

## One assistant across the Office and the Desk (`gateway.js`)
- **One door:** every AI request goes through the engine (the Office, the Desk, the TC, jobs). Today there are two doors: `ask_` and `officeAi_`.
  The second has no log and no ceiling. It should close.
- **What it can do:** answer questions (records first, with sources), draft (saved "Waiting for Chris", never sent), and use **approved app
  actions** only: `queue_job`, `draft_message`, `open_desk`, `mark_done`, per workflow. Anything client-facing still waits for Chris (rule 1).
- **Same assistant on both screens:** the Office and the Desk call the same gateway with the same key. A Desk opened on a listing passes that
  listing's id, so the context is that listing.

## The TC is a workflow, not a second assistant
- It has its own key mapped to `{ agent, workflow: 'tc', deals: [that deal] }`.
- It follows its own approved rules (the TC playbooks become its guidance records) and reads only its deal's listing, offers, timeline, To do rows,
  documents and contacts, plus approved guidance.
- It may draft and queue on that deal, nothing else. Its usage is logged as `tc`.
- Asking about another deal, even one of the same agent, is refused before any model runs.

## A second, independent agent
- **Who:** identity comes only from the key. The server stores a hash of each key and maps it to `{ agent, workflow, deals }`.
  Nothing in a request can change it. Another agent's record answers "no such record", exactly like a missing one.
- **What is enforced on the server:** deals and listings, tasks (To do), documents, drafts, guidance and AI requests all go through
  `access.filter` / `access.allowed`. A screen hiding something is never the protection.
- **Credentials:** provider keys are looked up by name on the server and go only to their own provider. They never appear in an answer, a log row
  or a screen. Anthropic is for reasoning; OpenAI for images (once Chris adds a key; until then image requests say "not connected").
- **Usage:** each request logs agent, workflow, provider, model, route (records / small / large / escalated / missing / capped / image), tokens,
  cost and deal. The agent and workflow come from the key, so nobody can log in another's name.

## Save-path decisions that would force a rewrite for a second agent
1. **One shared office key.** `store_` (write-path branch) takes the agent as an argument, which is right. But the only key today is `OFFICE_KEY`,
   so wiring the Office would mean passing "Chris" from the screen. **Decide now:** per-agent, per-workflow keys (hashed), agent from the key
   only, before `store_` is wired. Wiring it with a fixed agent and fixing it later is a rewrite.
2. **Two save paths in progress.** `store_` saves through the engine. `durable.js` and `deskstate.js` (branches `claude/durable-saves` and
   `claude/desk-state`, not on main) write from the browser straight to the Sheet through Chris's Google connector. A browser-to-Sheet write
   can't be limited per agent (Google sharing is per Sheet), so anything built on it is redone for agent two.
   **Recommendation:** keep durable.js's retry queue and "saved only when confirmed" bar, but point its transport at the engine's `store_`.
   Don't make direct Desk-state writes the long-term path. Its tab names ("Desk state L-19917") also carry no agent.
3. **The engine is single-tenant by construction.** `AGENT_NAME`, `AGENT_EMAIL`, `BRAND` and the Concierge rules are constants, and
   `book_()` reads one `SHEET_ID`, so every function is implicitly Chris (rule 18).
   **Decide now:** the tenant boundary is one data store per agent (a Sheet today, a database later), chosen from the key. Name, phone,
   team and voice come from that agent's profile record. Each new direct use of those constants adds rewrite cost.
   The `Agent` column on rows stays, as a second check.
4. **Rows found by position or address text.** Office writes by row number (the measured wrong-home save), `watch_` refs like `mc:<row>`,
   and listing identity is the address text (`homeKey_`). Move to record IDs (the write-path's `ID` column) before more is built on them.
5. **AI jobs use Chris's full Google access.** Every scheduled task reads and writes the whole Sheet and mailbox through his connectors.
   That can't be scoped to one agent or one deal. The TC and the other jobs should read and save through the engine with their own scoped keys.
6. **Usage that can be written in someone else's name.** The Concierge logs and caps by `d.agent` from the request body. `officeAi_` logs nothing.
7. **Portal codes.** A seller code finds a Sellers row with no agent. The lookup must return the agent, and the portal must read only that agent's rows.
8. **The Desk is one listing.** `LID = 'L-19917'` and `DESK_19917` are fixed, and only 19917 has a Desk link in Listings. The Desk has to open on any
   listing (`#desk/<listing id>`, as `deskLink` produces) before "open the right Desk" works for the other homes.

## The proof: one Office-to-Desk workflow ("what's holding up this listing?")
1. **Office:** `holdups()` reads the listing's rows (Listings, Photo shoots, Shoot photos, Marketing changes, Seller questions, To do) with plain code.
   Each hold-up is one sentence built only from the quoted cells, with the tab and row it came from. Oldest first.
2. **Open the right Desk:** `deskLink()` gives that listing's own Desk, or the shared Desk opened on that listing id.
3. **Explain from the source:** the sentence and its sources come back together; the assistant can add wording, never new facts.
4. **Draft or queue the next step:**
   - Late photos give a short check-in draft, saved "Waiting for Chris".
   - Photos delivered but not pulled in become a launch job, queued once.
   - A seller question is never drafted without facts: it goes to the gateway, which answers from records or says what's missing.
5. **The quiet check** then hands the queued job to exactly one session.

Tests (`test_assistant.js`), the three asked for among them:
- Sheet times are read as Pacific (winter and summer, late evening) on a server clock in any time zone.
- An **empty hourly check**, run 14 times in a day, starts 0 AI sessions and sends 0 notifications.
- An **actionable event** over 6 passes (plus a retry) starts 1 session, and leaves the ledger quietly when done.
- A **stalled job** gives 1 alert, 1 "worse" at twice the age, and nothing more. It closes quietly. At night it waits for 8 AM. A stopped engine is reported at once.
- The tests also cover agent B and agent A's listing, the TC limited to one deal, key privacy, usage by agent/workflow/provider,
  records-first answers, missing evidence, model choice and escalation, OpenAI for images, "not connected" honesty, the daily ceiling (also
  before escalating), provider failures, unapproved or other-deal guidance, fresh pulls from the wrong agent or deal, look-alike addresses,
  a step a screen makes up, blank dates, agent-less keys and records, failed starts, failed reads, alert storms, a flapping engine.
- Each of these was checked by breaking the code on purpose and seeing the matching test fail.

## Live changes this needs (none made; each needs Chris's OK)
1. Per-agent hashed keys in the engine (replacing the single `OFFICE_KEY` for new calls; the old key keeps working during the switch).
2. The quiet check inside the engine's 15-minute pass, starting sessions with `fire_trigger`. That needs a Claude API token as an engine
   Script property (Chris pastes it, rule 3). Alternative: a GitHub Action holding the token as a secret. After a week of matching results,
   the three polling tasks stop running on a clock (they stay, started only when there's work).
3. One AI door: `officeAi_` goes through the gateway (logged, capped), and the Concierge takes the agent from the key.
4. The Desk opens on any listing (`#desk/<listing id>`); the Office's Listings rows link there.
5. An OpenAI key, only if Chris wants image work (a Script property he pastes himself).
