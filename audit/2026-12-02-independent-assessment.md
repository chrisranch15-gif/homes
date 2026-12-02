# The Office & Desk: independent engineering assessment

**Assessment only.** This document is the only change in its pull request. It changes no application code, no data,
no scheduled jobs and no settings. Do not merge it until the founder decides.

| | |
|---|---|
| Date | 2026-12-02 |
| Author | Claude Code, a dedicated cloud session. It is separate from the original build conversation and was not the builder. |
| Repositories inspected | `chrisranch15-gif/homes` at `main` = `a8a71ca` (the assessment began at `34cf1af`; `a8a71ca` adds one answer-page draft). `chrisranch15-gif/office` at `main` = `42e49e8`. Open PR heads: #2 `9ee5a9f`, #3 `c5b9a73`, #4 `a874fb7`, #5 `f02c545`, #7 `8512589`. |
| Also inspected (read-only) | The account's scheduled-task configuration (20 tasks), the run records of sample scheduled runs, the original build session's metadata, GitHub Actions run history, and branch protection settings |
| Not accessible | The live Google Sheet, the Apps Script project and its triggers, the live sites (this session's network policy blocks homes.ranchpnw.com and office.ranchpnw.com), the claude.ai artifacts' stored data, and phone notification logs |
| Sanitized | The repository is public. Client details, credentials, internal IDs and exploitable specifics are withheld here and were given to the founder privately. |

Labels used below: **Confirmed** (I saw it in code, config or run records), **Reported** (a document or commit says so and I couldn't verify it), **Inference**, **Assumption**, **Unknown**.

---

## 1. Executive verdict (founder summary)

**The vision and the product experience are worth keeping. The plumbing underneath is not yet dependable. Most of what you've felt has specific, fixable causes, and none of them requires a rebuild.**

1. **Why saves don't stick (Confirmed).** There is no single way information gets saved. The Office and the Desk save through at least six different paths. Some go to the Sheet, some stay on one device or one website, and some report "done" even when the save failed. The Desk keeps its own copy of listing facts that the Office and the portals never read. The Office and the Desk exist as five separate copies on five web addresses, and each copy has its own memory. So a change made in one place often doesn't exist in another. This is the main cause of "it didn't save", and it is fixable while keeping Google Sheets.
2. **Why the hourly notifications happen (Confirmed).** Each scheduled check starts a brand-new AI session, even when there is nothing to do. That is about 29 sessions a day between 7 AM and 10 PM, plus nightly and weekly jobs. Most have phone notifications turned on, and every run shows up in your app as a new unread item. A "Quiet." run uses roughly 110,000 tokens of AI context, about $0.34 at list price, just to read a spreadsheet tab and find it empty. Checking for work should be free, conventional software. The AI should start only when there is work.
3. **The "original conversation" (Confirmed).** It runs on the same Claude Code engine and model as this session. It is a Cowork cloud session. The difference is not capability; it is how it's being used. One conversation has been the builder, operator, reviewer-responder and product manager for 10 days. It holds about 670,000 tokens of context, has been summarized at least once, and has used about $715 of API-equivalent usage. Long, overloaded sessions lose detail and make more mistakes. Short, focused sessions that start from the repository are more reliable. Most of the valuable knowledge is already written down in the repository (CLAUDE.md, the playbooks and the review protocol), so the conversation can become optional.
4. **Security needs prompt attention (Confirmed).** Both repositories are public. Some material meant to be private can be read by anyone. One seller-portal access code is still in public history, and one key gives broad control of your email. Details are in your private copy. Nothing found suggests anyone has misused them. *(Inference: there's no evidence either way.)*
5. **Tests pass but prove too little (Confirmed).** Every existing check passed in an isolated run. But no test saves something, reads it back, or opens the real Office against a practice Sheet. That is why defects can pass checks and still reach you.
6. **What you can safely use today.** Listing pages and marketing pieces built by the page builders, and the Office as a dashboard to *view* information. Treat Desk edits, approval taps and anything you need on another device as "check it saved" until the save foundation is fixed. Keep contract deadlines on your own calendar until you've validated the deadline calculator (worksheet in §15).

**Recommendation:** Option D in §22: dedicated Claude Code for engineering, conventional software for watching and saving, AI only where judgment is needed, and the original conversation optional. The first five actions are in §25. The earliest dependable path back to production is about one to two weeks of focused work on saving, security and quiet monitoring *(estimate)*, done alongside your listing work rather than blocking it.

---

## 2. The engineering environment, as demonstrated

| Capability | Status in this session | Evidence |
|---|---|---|
| Dedicated Claude Code | **Confirmed.** A Claude Code cloud session on Anthropic's infrastructure (`anthropic_cloud`), started from the desktop app, in the Default environment. | Session record |
| Execution | **Confirmed.** A Linux container in the cloud. Nothing runs on your computer. The container is temporary; anything not pushed is lost when it's reclaimed. | Environment |
| Repository access | **Confirmed.** Read and push to both repositories, on the branch `claude/jolly-hawking-4hwb4k` only. GitHub REST works; GraphQL and some admin endpoints are blocked (the Pages settings call was refused). | `gh api` calls |
| Multiple repositories | **Confirmed.** Both were cloned and their full history fetched. Other repositories in the account exist but are outside scope. | `list_repos` |
| Dev and test tools | **Confirmed:** Node 22, Python 3.13, git, gh, and Playwright Chromium. Python Playwright needed a one-line install inside the session. | Ran every suite (§12) |
| Browser/UI testing | **Confirmed.** Built the Desk and the Office and opened them in headless Chromium; the Golden Listing Test rendered on phone and desktop. | open_check, golden_listing |
| Live site inspection | **Not available.** The network policy blocks homes.ranchpnw.com and office.ranchpnw.com. That is a settings change for you to make, not a limit of the platform. | Proxy refusal |
| Running in isolation | **Confirmed.** Tests ran in a scratch copy made with `git archive`; PR branches were tested in throwaway worktrees. | |
| Context across sessions | **Partial.** Repository files persist. The account's Claude Code memory is on but empty for this repo. A new session knows only what the repo and memory hold. | |
| Autonomous/unattended work | **Confirmed in principle.** Scheduled tasks run unattended in the cloud, with your computer off. **Not demonstrated** in this session: a continuous loop. | Run records of existing tasks |
| Scheduling | **Confirmed.** This session can list, create and fire scheduled tasks; the minimum interval is normally hourly. I created none. | `list_triggers` |
| Event-driven execution | **Partial.** GitHub pull-request events can be delivered into a session that subscribes. A task can be fired on demand. **Not demonstrated:** Apps Script starting a Claude task directly. | Tool definitions |
| Receiving external review | **Confirmed mechanism.** GitHub comments are readable via REST. A ChatGPT verdict arrives as a PR comment. | PR comment history |
| Limits | Five-hour rate-limit windows apply to AI sessions *(seen in run records)*. Apps Script quotas apply to the engine. GitHub Actions minutes apply. | |
| Dependency on your device | **None** for cloud sessions and scheduled tasks. | |

### Comparison with the original build environment
**Confirmed** from session metadata:
- The original conversation is a Claude Code session in Anthropic's cloud, running through **Cowork** (tagged `cowork-remote`).
- It uses the same Claude Code version (2.1.334) and the same model as this session.
- It has been open since Nov 22. Context used: about 672k of 1M tokens, with automatic summarizing past 784k; a summary boundary is recorded.
- Recorded usage is about **$715 at API list price**. An earlier build session (Nov 20–22) recorded about **$226**.
- Of the 297 commits on `homes`, 196 came from that one conversation.

So the claim that it "uses Claude Code's engine in the cloud" is **true**. There is no evidence that a capability gap shaped the architecture. **What did shape it (Inference, strongly supported):**
- **One session doing everything.** Builder, operator (shipping artifacts, answering reviews, creating scheduled tasks), product manager and support desk all at once. Its context fills with chat, and older decisions survive only as summaries.
- **Speed over structure.** 297 commits in 14 days, up to 50 a day; the engine was deployed to production 58 times. Every change ships straight to `main`, which publishes immediately.
- **The claude.ai artifact model** encouraged writing to the Sheet directly from the browser, and running a separate copy of each app per web address.
- **Cowork scheduled runs** carry a large system prompt plus 11 connectors. That is why even an empty check costs about 100k tokens.

**What dedicated Claude Code changes, measurably:**
- Fresh, scoped sessions that start from the repository.
- Pull requests with CI.
- Throwaway worktrees for experiments.
- Subagents for independent review. This assessment used three: data saving, security, and pull requests.

**What it does not change:** using Claude Code does not by itself make the software better. The gains come from discipline: a gated `main`, tests that check real outcomes, one write path, and short tasks.

---

## 3. Complete system inventory and where the authoritative copy of each lives

| Component | Authoritative source | Lives in production at | In git? | Notes |
|---|---|---|---|---|
| Public listing pages, guides, answer pages, sell/reviews pages | `homes/source/public-site`, `source/answers`, `source/listings/*.json` | GitHub Pages (homes.ranchpnw.com), built files at the repo root | Yes | Healthy pipeline. Built files are committed next to their sources. |
| Private launch plans, CMAs and photo previews | Built by `source/plans/plan.py` and `photo_preview.py` | **Served from the public repo** | Yes, which is the problem | See §17 |
| The Office | `homes/source/office/index.html`, about 316 KB in one file | (1) homes.ranchpnw.com/office (2) office.ranchpnw.com (3) a private claude.ai artifact | Copies 1 and 2 yes. **Copy 3 contains a private calendar setting that exists only in the artifact.** | Three copies; ship.sh updates them; publishing to claude.ai is a manual step |
| The Desk | `homes/source/app/src/*.js`, about 600 KB | (1) a claude.ai artifact for one listing (2) office.ranchpnw.com/desk | Yes, as built output | The build is hard-coded to one listing's title and URL; there's no per-listing Desk build |
| Email engine | `homes/source/apps-script/Code.gs`, about 1,750 lines and 180 KB | The Apps Script project, auto-deployed on every push to `main` that changes Code.gs | Code yes. **Triggers, script properties (keys, Sheet ID), the web-app access setting and the deployment history: no** | Triggers are created by hand-run setup functions; the live trigger list can't be verified from here |
| Data | One Google Sheet, about 60 tabs | Your Google account | **No.** No schema file, no backup in git | Columns are found by position |
| Seller and buyer portals | `source/public-site/sellers.template.html`, `buyers.template.html` | Pages, with data from the engine | Yes | |
| Scheduled AI jobs | Prompts in the account's scheduled-task settings; playbooks in `source/playbooks/` | Claude cloud | **The prompts are not in git** and contain private values | 20 tasks: 12 enabled, 8 disabled (§13) |
| Listing films | `source/video/`, `listing-film.yml` | GitHub Actions + Runway | Yes | Last success Nov 22; 4 failures recorded |
| Listing photos | `source/photos/*.json`, `listing-photos.yml` | GitHub Actions + Drive | Yes | Last run Nov 26 succeeded |
| Nightly site check | `site-check.yml`, `source/checks/run.py` | GitHub Actions | Yes | Green every night Nov 25 to Dec 2 |
| TC Standard (your living rulebook for the TC) | A claude.ai Doc artifact | claude.ai | **No** | The TC playbook depends on it |
| Design mockups, presentations, competitor audit, etc. | Artifacts listed in the original session | claude.ai | **No** | Reference material, not runtime |
| Social | Metricool (drafts) | Metricool | No | |
| gotehaleh.com town guide | Separate public repo `gotehaleh` | | Yes, out of scope | Attached to the original build sessions; not inspected |
| Ranch OS, OneRBN and other repositories | Separate | | | **Not touched.** Ranch OS was attached to the first build session as a source; I found no runtime dependency on it. |

**Duplicated logic (Confirmed):**
- The same actions (for example "photo day") are written once in the browser, for the claude.ai copies, and once in the engine, for the web copies. The two already behave differently.
- "Is this home accepted?" is decided by the same loose text match in `ripple_`, `watch_` and the Office's `stageOf`.
- Listing facts live both in the Desk's own saved document and in the Sheet.

**Reported but unverifiable from here:**
- The engine runs `watch_` and `ripple_` every 15 minutes.
- The private Office copy is current.
- No rows were stranded in the empty Sheet the engine briefly switched to on Dec 1 (§10).

---

## 4. System map

```
 Visitors/sellers/buyers ──forms, portals──▶ Apps Script engine (web app, runs as owner)
                                                │  writes rows, sends receipts/notices to owner
 Owner (phone/laptop)                           ▼
  ├─ Office copy A (claude.ai) ──Sheets connector──▶ ┐
  ├─ Office copy B/C (web) ──engine "tool" calls──▶  ├──▶ ONE Google Sheet (~60 tabs)
  ├─ Desk copy A (claude.ai) ─▶ artifact store (own JSON) + some Sheet reads/writes
  └─ Desk copy B (web) ─▶ browser localStorage only  ◀── never reaches the Sheet
                                                │
 Engine timers (every 15 min): watch_ (mail+Sheet ▶ "To do" rows), ripple_ (Sheet ▶ Sheet), syncShowings
                                                │
 Claude scheduled tasks (hourly :19, :49, nightly, weekly) ── read "To do" ── run a playbook
   └─ write Sheet rows, Gmail drafts, Claude Docs, push to main (pages, Office/Desk, artifacts)
 Push to main ─▶ GitHub Pages publishes (no gate) ; Code.gs change ─▶ engine redeploys (no gate)
 ChatGPT reviewer (hourly) ─▶ PR comments ─▶ Claude "review watcher" task (:41) ─▶ fixes / merges
```

---

## 5–9. Production readiness

| Capability | Status | Evidence |
|---|---|---|
| Listing page builder | **Verified working** | Golden Listing Test passes: facts, price, noindex until there's an MLS number, photos, phone and desktop, no script errors. Nightly site check green for 8 days. |
| Marketing pieces and social designs | **Verified to build** | Built by ship.sh in a clean copy; copy checker clean. Content accuracy is reviewed by people, not tests. |
| Office opens and shows data | **Verified to open** (locally, without data) / **Unverified live** | open_check passed. Live data paths need a practice Sheet to test. |
| Office saving | **Partially working** | Several taps save only on that device or ignore failures (§10). |
| Desk | **Partially working** | The claude.ai Desk saves to the artifact store; the web Desk saves to one device only. Desk fact changes never reach the Sheet. |
| Listing creation (end to end) | **Partially working, unverified end to end** | Builders are fine; launch is an AI playbook run on demand. The scheduled launch task is disabled; the work now goes through the hourly check. |
| Seller portal | **Unverified live; code looks sound** | Data separation for showings is enforced in code. Access-code strength depends on who made the code (§17). |
| Buyer portal | **Unverified** | |
| Photography intake | **Partially working** | Drive photo workflow green, last run Nov 26. Photo-day logic is duplicated (§3). |
| Approvals | **Partially working** | Approve/Redo writes use row numbers from a cached copy of the Sheet that can be up to 7 days old. Wrong-row writes are possible. |
| Publication | **Working, but ungated** | Every push to `main` publishes, with no required checks and no branch protection. |
| Data persistence | **Broken for cross-device and cross-copy use** | §10 |
| Transaction coordination | **Unverified; one confirmed logic defect** | The "accepted" text match counts statuses like "mutual acceptance not confirmed" as accepted (§11, #4). |
| Contract deadline math | **Not in production** | PR #3 is open and advisory; it needs your validation (§15). |
| Email intake | **Unverified live** | The engine deployed successfully 58 times. Its triggers aren't visible from here. Only two engine tests exist, both for mail matching. |
| Scheduled jobs | **Working, but noisy and costly** | Run records show success; §13 |
| Health monitoring | **Not implemented** | PR #5 is open. Today the only staleness check is inside the urgent-watch prompt. |
| Integrations (Metricool, Drive, Gmail, Calendar) | **Working through connectors; unverified end to end** | |

**Last known-good version:**
- No release has been tagged or marked known-good.
- Current `main` (`a8a71ca`) passes every existing check.
- The most recent recorded breakages, on Dec 1 (blank Office; portals saying "code didn't match"), were fixed in `1614c96`, `bba660d` and `5d042bd`.

Recommendation: after the containment step, verify `main` live and **tag it** `known-good-2026-12-xx`, so rollbacks have a target.

### Safe operating path for upcoming listings (now, while the work proceeds)
1. Build launches the way that works: page builder, pieces and social designs, plus your approval. The Golden Listing Test is the gate.
2. Make fact, price and status changes in **one** place, the Office's listing record (Sheet), not the Desk. After each change, open the listing page and the seller portal to confirm it shows.
3. Do approvals on one device. Refresh before tapping Approve.
4. Keep contract deadlines on your calendar, calculated by you or your TC. Treat AI deadline rows as a second opinion until the worksheet in §15 is signed off.
5. Use new seller portals only after the access-code fix in your private copy. Generate long random codes.
6. Fallback if the Office misbehaves: the Sheet itself, plus Gmail drafts. Both are durable and readable.

---

## 10. Why saves fail: root causes (data persistence)

### Confirmed
1. **No single save path.** There are at least six, listed below. The same action is coded twice: in the browser for the claude.ai copies and in the engine for the web copies.
   - the Sheets connector, used by the claude.ai copies;
   - engine `tool` calls, used by the web copies;
   - engine-only actions;
   - the Desk saving its whole state as one document;
   - device-only browser storage;
   - scheduled AI jobs writing through the connector. PR #2 itself notes "Done" landing on the wrong row three times.
2. **Desk changes never reach the Sheet.** The Desk's internal engine makes no Sheet calls. A price change approved in the Desk updates only the Desk, yet tells the seller it's "reflected everywhere your home appears" (`source/app/src/engine.js` ~848–851). That message also contradicts CLAUDE.md rule 2.
3. **office.ranchpnw.com/desk saves to one device only.** Its storage adapter always rejects the shared store (`source/app/build_office.py` ~43–46). Saving then falls back to browser storage (`app.js` ~123–124).
4. **The Desk's account save overwrites the whole document,** with no version check. A snapshot arriving from another device replaces local edits (`app.js` ~126, ~143). Edits made before the store connects are marked clean and never pushed (`app.js` ~121–124). Most failures are swallowed (`app.js` ~127).
5. **Taps that say done but don't save shared state.**
   - "Handled" on leads and feedback writes to browser storage only.
   - Several writes discard errors (22 swallowed `catch` blocks in the Office, 15 in the Desk).
   - The engine answers `ok:true` when its checklist write failed because the lock was busy (Code.gs ~1371–1373, ~827–830).
6. **Preferences are kept per device** (section order and hiding, theme, social schedule markers). Across five web addresses and several devices, they will always look "not saved".
7. **Two ways of locating the Sheet.** The claude.ai copies write to a fixed Sheet ID. The engine uses a stored setting, which on Dec 1 briefly pointed at a new empty Sheet. `5d042bd` switched it back but did not reconcile anything written in between. The engine still creates a new Sheet if its setting is missing (Code.gs ~1179).

### Likely
8. **Fixed read ranges** (for example `A1:J400`, `A1:D2000`): rows saved beyond them are never read, so "done" items come back.
9. **Writes aimed at row numbers** taken from a cached copy that can be up to 7 days old (its "Updated" label shows no date). A sort or insert in the Sheet makes the write land on the wrong record. No tab has a stable ID column.
10. **Columns are read by position**, so a renamed or inserted column breaks readers silently. The system overview document admits this.
11. **Writes are not coordinated:**
    - Engine `tool` writes take no lock.
    - A long Gmail scan holds the script lock while other saves time out after 3–10 seconds.
12. **Copies drift.** The private claude.ai Office is rebuilt only when a specific file exists in the shipping container; otherwise ship.sh prints "left unchanged".

### Why it has got worse as the system grew (Inference)
Each new screen added its own save path and its own local cache. More scheduled writers and more copies mean more chances to write to the wrong row, to the wrong store, or to a store only one device sees. Fixes so far have patched one screen at a time (`c414904`, `28fe803`, `45a4c7f`, `8fd2107`, `bba660d`) without creating one write path, stable IDs or confirmed writes. They treat symptoms.

### Assessment of the proposed fixes
- **PR #2 "durable saves".** It does real work: a device-side outbox, read-back verification, an "unsaved" bar. But it compensates on each device for a server that has no write identity:
  - It doesn't cover engine-only actions, device-only writes or Desk facts.
  - Its conflict "before" value is read at send time, not when you made the edit.
  - Its outbox is per device and per web address.
  - It keeps client data in browser storage.
- **PR #7 "Desk state sync".** It adds a third copy of the Desk state:
  - Nothing creates its tab.
  - It trusts each device's clock.
  - Its read-then-write is not atomic.
  - It still doesn't put Desk facts where the Office and portals read them.

  Both PRs point in the right direction, but both need to be rebuilt on a server-side write API rather than merged.

### Recommended target, keeping Google Sheets
1. **One write API in the engine,** for example `write(entity, id, patch, baseVersion, opId)`. Every client and every AI job writes through it, including the claude.ai copies.
2. **Stable record IDs** (UUID), plus `Version`, `UpdatedAt` and `UpdatedBy` columns. Columns are found by header name, and a missing header fails loudly.
3. **Server-confirmed writes:**
   - Take the script lock.
   - Check the version; on a conflict, return "conflict" and never overwrite.
   - Record each operation ID in an Ops log, so a retry is never applied twice.
   - Return the saved record. The screen says "Saved" only from that reply.
4. **An append-only change log tab:** who, what, old and new values. It is also the recovery tool.
5. **Desk facts live in the Sheet;** the Desk's own document becomes a cache.
6. **Preferences go in a Prefs tab,** keyed by agent.
7. **Whole-tab or date-window reads** instead of fixed caps.
8. **One Sheet ID** in one configuration. The engine refuses to create a new Sheet. A Sheet fingerprint is checked by every client.
9. **One deployed Office/Desk app with configuration** instead of five copies.

**Can Sheets carry this?** Yes, at one agent's volume (thousands of rows, a few writes a minute), **if the engine is the only writer.** The limits:
- Each engine call takes seconds.
- One lock serializes all writes.
- Hand edits bypass the safeguards (use protected ranges).

For multiple agents, keep the same write API and move the backend to a real database (for example Postgres or Firestore) when demand is proven. With the API stable, that becomes a backend swap, not a rewrite.

---

## 11. Existing engineering work (pull requests)

All Checks runs were green on every head. I re-ran each PR's tests in throwaway worktrees and all passed. All five open PRs currently have merge conflicts: `ship.sh` against main, `Code.gs` between #3, #4 and #5, and `checks.yml` and `app.js` between #2 and #7.

| PR | State | Latest verdict vs head | My assessment | Recommended |
|---|---|---|---|---|
| #1 Review protocol + Checks | Merged `51cb680`, live | No blockers @ head | Docs and CI only. Good. | — |
| #6 Golden Listing Test | Merged `34cf1af`, live | No blockers @ head | Good, and a real end-to-end test of one slice | Extend (§14) |
| #2 Durable saves | Open | Changes required @ head | The remaining findings are valid (stale "before" value; storage writes outside the lock) | Supersede with a server write API |
| #3 Form 21 + WA holidays | Open | No blockers @ head | Logic matches the repository's stated rule. The engine doesn't call it yet. Accepts 0-day periods. | Broker worksheet (§15), then rebase and merge as advisory |
| #4 Mutual acceptance hold | Open | Changes required @ head | Holds only when a warning row already exists. Its test checks the order of source text rather than behavior. **Does not implement the founder's outbound-email rule.** | Close; rebuild to the founder's design |
| #5 Health monitor | Open | Changes required @ head | Solid, and tested against a fake Sheet. ChatGPT's findings are valid: only the oldest overdue item per class is reported; incidents outside the window are dropped, then re-alert. | One correction round, then merge after #3 |
| #7 Desk state sync | Open, stacked on an outdated #2 | Changes required @ head | Stale and not atomic; nothing creates its tab | Supersede (§10) |

**Additional findings neither reviewer raised:**
- **(Confirmed)** On `main`, "accepted" is any Offers status matching `accept|mutual|pending|under contract`, minus only "not accepted" and "unaccepted". So "Mutual acceptance not confirmed" counts as accepted, in `ripple_`, `watch_` and the Office `stageOf`. This defect directly affects what sellers and the public see.
- **(Confirmed)** **CLAUDE.md rule 24**, an independent code-review skill run on engine changes, has no recorded evidence for #3, #4 or #5; only ChatGPT reviewed them.
- **(Confirmed)** The protocol of record (`source/REVIEW-PROTOCOL.md` §1b) says founder approvals happen in a Claude conversation, not in GitHub comments. Today's founder decisions were posted as GitHub comments relayed by ChatGPT. The revised round-counting rule is not yet written into the protocol file. **The protocol file should be updated, and the decisions confirmed by the founder in a Claude session.**
- **Merge order:** #3, then #5, then a rebuilt #4, then a rebuilt #2 and #7 together on the server write API. Each rebase needs fresh CI and a fresh verdict.

**Where I disagree:**
- **With the builder (#2):** "single user, so origin scoping is fine" conflicts with CLAUDE.md rules 18 and 25. ChatGPT's point on separating each agent's data stands.
- **With the builder (#4):** its test is weaker than described.
- **With ChatGPT:** none of substance on the findings themselves. I'd add the accepted-text defect above and the 0-day period gap in #3.
- **With both:** layering more client-side machinery (outboxes, client-side merge, device clocks) onto a server with no write identity treats the symptom. The fix belongs in the engine.

---

## 12. Testing and deployment weaknesses

**What runs today (all green, Confirmed):**
- Desk logic tests (45);
- two engine tests (mail matching and caching);
- Code.gs parse check;
- copy rules (12 fixtures, plus a social copy scan);
- answer-page checks;
- Golden Listing Test (one fictional home, phone and desktop);
- the browser "opens and isn't blank" check for the Office and the Desk.

**Why defects still pass:**
- The page-open check loads the Office from a local file with **no data and no engine**. It proves the page draws, not that anything saves.
- There is **no test** that saves through any path and reads the record back, and no practice Sheet. The quality plan's practice Sheet and walk-through steps are marked "approved, not started".
- The engine has about 1,750 lines that touch Gmail, the Sheet and portals, covered by two narrow tests.
- **Nothing gates production:**
  - `main` has no branch protection.
  - Pages publishes every push.
  - The engine deploy workflow deploys every Code.gs change to the **live** web app **without waiting for Checks**; it is a separate workflow.
  - The `office` repo has no CI at all.
- **Many writers push directly to `main`**: build sessions, and scheduled jobs (one pushed an answer-page draft during this assessment). The quality plan records two workers changing the Office at the same time.
- **No staging:** one Sheet, one engine deployment, one site.
- **Rollback** means reverting on `main`, with no tagged known-good version. Sheet data has no backup or point-in-time restore beyond Google's version history *(Assumption: not checked)*.
- **ship.sh** writes the built Office before its last checks run (known, filed). It depends on fixed folder paths from the original environment, and leaves the claude.ai publish as a manual step.

**Recommended workflow:**
- Protect `main`: Checks required, pull requests only, and only the review/merge path may merge.
- Make the engine deploy depend on Checks.
- Add a practice Sheet and practice engine deployment, plus "save and read back" integration tests against them.
- Visual baseline screenshots of the Office, the Desk, a listing page and a portal, compared on every PR.
- Keep scheduled jobs' content commits on a separate, path-restricted lane: listing JSON and answer drafts only.
- Tag a known-good version after each verified ship.

---

## 13. Scheduled tasks and notification audit

Confirmed from the account's scheduled-task settings and run records. Each run starts a **new** cloud session. Push notifications are configured per task.

| Task | Schedule (Pacific) | Enabled | Push | What it does | Uses AI to find work? | Recommendation |
|---|---|---|---|---|---|---|
| Ranch hourly check | :19, 7 AM–8 PM (14/day) | yes | on | Reads "To do"; usually "Quiet."; otherwise runs one playbook and refires itself | **Yes** | Event-driven: start only when the engine finds rows |
| Ranch urgent watch | :49, 7 AM–9:49 PM (15/day) | yes | on | Same check for deal mail, plus an engine heartbeat check | **Yes** | Merge into the above; move the heartbeat check to conventional code |
| Review watcher | :41 hourly (24/day) | yes | off | Checks GitHub for review verdicts | **Yes** (one shell command first) | Event-driven via GitHub PR subscription, or only while PRs are open |
| Nightly audit | 3:13 AM | yes | on | Independent auditor of deals | Yes, appropriately | Keep, but run only when live deals exist; push only on findings due today |
| Morning brief | 5:47 AM | yes | on | Emails you a brief | Yes, appropriately | Keep; becomes the digest |
| Nightly upkeep | 2:13 AM | yes | on | Files documents, social results, lessons | Mixed | Split: conventional filing, AI only for lessons |
| Town-guide drafts | 11:07 PM | yes | on | Drafts guides | Yes | Weekly or on demand |
| Growth: answer pages | 10:37 AM weekdays | yes | off | One answer page draft; pushes to main | Yes | Keep; commit through a pull request |
| Weekly engineer | Wed 1:23 PM | yes | off | Fixes papercuts | Yes | Replace with dedicated engineering sessions and a queue |
| Weekly review / design round / researcher | Mon/Mon/Thu | yes | on | Proposals | Yes | Consolidate into one weekly item |
| Tax-season notes | Feb 2 | yes | on | Drafts | Yes | Keep |
| 8 others (launch, seller questions, social, marketing, TC shadow, TC archive, morning guide questions) | — | **disabled** | — | Superseded by the dispatcher | — | Delete after confirmation |

**Measured cost and noise:**
- One empty urgent-watch run: 4 model calls, about 92k tokens of system prompt and tools, **$0.34 at list price**, answer "Quiet."
- One hourly run that did a little work: **$0.66**.
- Estimate: about 29 such daytime runs, plus 24 review-watcher runs, gives roughly **$10–$25 a day at list price, or about $300–$750 a month, largely to discover nothing**. *(Estimate. Under a subscription this is usage quota, not a bill. Not measured over a month.)*
- Each run creates a new session that shows as **unread** in your app. That, plus push being on for the hourly and urgent tasks, is the most likely source of the "quiet" notifications. *(Push on: Confirmed. Each run creating an unread session: Confirmed. Exactly which runs produced phone pushes: Unknown; the notification log isn't visible here.)*

**What happens on failure today:**
- A failed scheduled run is recorded in the task's run record, but nothing alerts you.
- The engine's own staleness check exists only inside the urgent-watch prompt, so if the AI task stops, monitoring stops with it.

**Proposed notification philosophy:**

| Level | What | Channel |
|---|---|---|
| 0, Silent | Routine checks with no change | Nothing. Logged only. |
| 1, Record | Completed routine work | Activity log in the Office; included in the morning brief |
| 2, Surface | Opportunities, approvals waiting | One "Needs you" list in the Office; no push |
| 3, Interrupt | Deal deadline due today or tomorrow, mutual acceptance, wire question, inspection response, failed or stale job | Phone push, **once per issue**, and again only if it changes or escalates |

Rules:
- Every alert has an ID, so acknowledged items stay quiet.
- Identical repeats are suppressed.
- Alerts are ranked by business impact.
- Decisions are labeled "Decision for you".

**Silent but not blind:** a conventional health check, in Apps Script or a GitHub Action, writes heartbeats for the engine, each scheduled task and each workflow. It alerts only when something is stale or failed. It must not live inside the AI job it is watching.

---

## 14. Opportunities to eliminate unnecessary AI execution

| Work | Today | Should be |
|---|---|---|
| "Is there work?" checks | AI session, about 100k tokens | Apps Script, free |
| Health and staleness | Inside an AI prompt | Conventional check plus alert |
| Row routing, status updates, duplicate prevention | AI playbook steps | Engine code with tests |
| Deadline and money math | Playbook text plus AI | Tested code (PR #3), with AI explaining only |
| Completion verification | AI self-report | Server-confirmed writes and the change log |
| Review watching | AI hourly | GitHub event subscription |
| Document interpretation, drafting, creative work, judgment, the auditor's independent read | AI | **Keep AI**: this is where it earns its cost |

**Golden Listing Test, full lifecycle (proposed).** Extend PR #6 from "page builds" to a scripted run against a practice Sheet and engine. Each step is checked after a refresh and on a second simulated device:
- create the listing;
- photos;
- page, pieces, portal and social set;
- fact and photo accuracy;
- branding and brokerage disclosure;
- privacy (the seller portal never shows buyer-side data);
- approval, then publish;
- fact correction ripples everywhere;
- an offer, then mutual acceptance (only per the founder rule);
- milestones and an amendment;
- duplicate email events and an injected integration failure.

If one of seven assets fails, the other six stay and only the failed one is redone. Variants: a condo (HOA documents), luxury, vacant/occupied, assumable loan, multiple offers, a termination, and a back-up offer.

---

## 15. Transaction accuracy and the founder's rules

The founder's rules (restated) are not yet implemented:
- **Mutual acceptance starts only when** (a) Chris explicitly confirms it in an authentic **outbound** email on the right transaction, or (b) another party sends it **and** the paperwork check passes (initials, signatures, consistent terms, complete documents).
- Paperwork checks continue after Chris's confirmation.
- The independent auditor reads original documents, not the coordinator's notes.

**Required design for (a):**
- The sender must be Chris's own address or alias; reuse the existing own-address logic.
- Reject "Fwd:" messages.
- Read only the text above any quoted reply.
- Require an explicit phrase plus the property, sent to that deal's other party.
- Test against quoted, forwarded, third-party and ambiguous fixtures.
- Fix the "accepted" text match (§11) everywhere it's used.

**Broker validation worksheet (proposed; to be delivered as a one-page Google Sheet you fill in, with no code or GitHub):**

| # | Scenario | Rule source | Inputs | Calculator result | Your expected | ✓ |
|---|---|---|---|---|---|---|
| 1 | 10-day period ending on a Saturday | Form 21 time computation | Mutual Wed Dec 2 2026 | Mon Dec 14 | | |
| 2 | 3-day period over Thanksgiving | Form 21 + RCW 1.16.050 | Mon Nov 23 2026 | Mon Nov 30 | | |
| 3 | 5-day period | business days | Fri Nov 20 2026 | Tue Dec 1 | | |
| 4 | **6-day period ends before the 5-day one** | calendar days | Fri Nov 20 2026 | Mon Nov 30 | | |
| 5 | Juneteenth on a Saturday (observed Fri) | holiday rule | Tue Jun 15 2027 + 3 | Mon Jun 21 | | |
| 6 | Christmas observed Friday | | Tue Dec 21 2027 + 3 | Mon Dec 27 | | |
| 7 | New Year's observed the prior Dec 31 | | Tue Dec 28 2027 + 3 | Mon Jan 3 2028 | | |
| 8 | July 4 observed Fri Jul 3 | | Wed Jul 1 2026 + 2 | Mon Jul 6 | | |
| 9 | Closing on the day after Thanksgiving | closing rolls | Fri Nov 27 2026 | Mon Nov 30 | | |
| 10 | Closing on observed Veterans Day | county recording closures? | Fri Nov 10 2028 | Mon Nov 13 | | |
| 11 | Possession date on a holiday | possession does not roll | 30 days from Dec 2 2026 | Fri Jan 1 2027 | | |
| 12 | 0-day period | ? | | **Accepted; should be refused?** | | |
| 13 | Mutual acceptance after 9 PM, on a weekend, or on a holiday | | | ? | | |
| 14 | Inspection response chain (Form 35 → 35R → reply), notice delivered after 9 PM | | | ? | | |
| 15 | Amendment restating a deadline (Form 22-series) | | | ? | | |
| 16 | Earnest money, commission split and credits (rounding) | | | ? | | |

Form versions to confirm: the current NWMLS Form 21 and the inspection, financing and other addenda in use. The calculator stays **advisory** until every row is signed off.

---

## 16. Original conversation: dependencies and independence plan

**What depends on it today (Confirmed or Inference):**
- **Engineering responsibility:** 196 of 297 commits; it ships artifacts and answers reviews.
- **The newest decisions in its context:** 670k tokens, partly summarized.
- **Ownership of the private Office and Desk artifacts.** They are account artifacts, listed as that session's outputs.
- **The TC Standard doc.**
- **The scheduled tasks it created.** They are stored at account level and keep running if the conversation closes; Confirmed.

**Already independent:**
- CLAUDE.md, the locked rules, the playbooks, the review protocol, the engineering log, the system overview, the voice guide and the copy rules. This is unusually good written knowledge.

**To extract:**
- The private Office configuration (calendar setting) into a private config store.
- The TC Standard into the repository (sanitized) or a backed-up doc.
- The scheduled-task prompts into a private config file, with private values in a secret store.
- Any decisions from the last 10 days not yet in CLAUDE.md. *(Ask the original conversation to export a "decisions not yet written down" list once, then retire it from engineering.)*

**Original Chat Independence Test (proposed).** A fresh Claude Code session, given only the repositories and private config access, must:
1. explain the architecture from the repo;
2. run all checks green;
3. build and open the Office, the Desk and a listing;
4. diagnose a planted defect (for example a wrong-row write);
5. run the Golden Listing Test against the practice Sheet;
6. publish the Office artifacts;
7. answer a ChatGPT review on a PR;
8. recover a half-finished ship.

All of it must work with the original conversation closed. Pass, and the conversation becomes optional.

**Recommendation:** dedicated Claude Code becomes the **sole engineering owner**. The original conversation becomes an **optional creative and strategy assistant**, with no operational duties.

---

## 17. Security and privacy (sanitized)

**Verified:**
- Both repositories are **public**.
- **No API keys or OAuth tokens were found** in either repository's current files or history; secrets are referenced only via GitHub Secrets.

| Severity | Finding (sanitized) | Recommended |
|---|---|---|
| Critical | Some pages intended to be private (plans, previews) are served from the public repository, so anyone browsing GitHub can read them. "Unlisted" and "noindex" keep search engines away; they do not stop people. | Host private pages outside the public repo, behind access checks; purge them from history (founder decision) |
| Critical | A historical client access credential remains in public git history | Rotate it now (details in the private copy) |
| Critical | One shared owner key grants broad control of the owner's mailbox, Sheet and calendar through the engine. It's stored in the browser on two web addresses, including the public listings domain. Protection against repeated wrong guesses needs strengthening. | Per-device revocable tokens or Google sign-in; a real lockout; allow-list the operations; remove the Office from the public listings domain |
| High | Public form endpoints have weak per-sender rate limits and can be used to flood the Sheet and the owner's inbox | Per-sender limits, caps, a bot check on forms |
| High | The owner's email address appears in public documentation | Remove it, and from history |
| Medium | Portal code strength depends on who generated the code; one generator uses a small alphabet | Uniform long random codes; rotate at closing |
| Medium | The engine deploy uses a broad owner Google credential, with unpinned tool versions, and deploys without a review gate | Pin versions; gate on Checks; consider a dedicated deploy identity |
| Low | Deal-stage dates and unapproved social drafts are in public source | Move them to private config/data |

**Good practice already present:**
- Output escaping in the portals and the Office.
- Formula-injection and header-injection guards.
- HMAC-protected unsubscribe links.
- Showing data separated as rule 4 requires.

**Multi-tenant readiness: not ready.** Agent identity is hard-coded in the engine, the Office and the portals. There is one Sheet, one key and one engine per business. That's acceptable for one agent today, but the write API (§10) should carry an `agentId` from the start, so a second agent doesn't force a rewrite.

---

## 18. Commercial readiness
Not ready to sell. These need to come first:
- private hosting for client pages;
- real authentication;
- per-agent configuration and data separation;
- one deployed app instead of copies;
- a server write API;
- gated deploys;
- monitoring.

**What to do now, cheaply:** make every new piece configuration-driven (agent name, brand, phone, voice), and give the write API an `agentId`. **Defer** billing, self-service signup and an enterprise admin console until a few agents have used a hosted pilot.

## 19. Revenue opportunities
- **A. Listing appointment conversion (highest return, smallest build).**
  - The launch plan and CMA pages already exist. Hosted privately (see §17), a personalized "your home, launched" preview becomes a listing-presentation weapon: a sample page using the seller's own photos or a facade shot, the story direction, a seller-portal demo with sample data, and the launch timeline.
  - Measure it: plans sent, plans opened (the beacon already exists), and appointments won.
- **B. Client service:** milestone updates in the seller portal, a closing-day summary, and a post-close "home file" that leads to reviews and referrals. Track review requests sent against reviews received.
- **C. Real lead generation:** follow-the-home and open-house sign-ins feed the Leads tab. The gap is **follow-up and attribution:** source, then first reply, then appointment, then signed. Reuse market and homeowner intelligence from separate initiatives (Ranch OS, PropertyRadar, Corefact, OneRBN) **only through an agreed interface;** these are opportunities, not authorized merges. AI-search visibility is a traffic metric, not a lead metric.
- **D. Subscription:** the most sellable focused product is **"Listing Launch": page, pieces, seller portal and one-click launch**. It is simpler than the full Office and has a low support burden if it's self-serve, with optional films as a metered add-on. Validate with 3–5 agents on a hosted pilot after the foundation work.

## 20. Experience worth protecting
The listing page design system, the three marketing "looks", the seller portal's calm timeline, the Office's "Needs you" first screen, phone-first layouts, the plain-English voice, "the agent is the hero", and one-tap approvals. **Protection:**
- Visual baseline screenshots (phone and desktop) for each, compared on every PR.
- No redesign as part of the reliability work.
- The write-API migration keeps the screens and changes only what they call.

## 21. Operating economics
- **Measured:**
  - The original build session: about $715 (list price).
  - The earlier build session: about $226.
  - One empty scheduled run: $0.34. One light run: $0.66.
  - Runway: about $0.25 for one regenerated clip *(reported in session metadata)*.
- **Estimated:** $300–$750 a month (list price) in scheduled checks that mostly find nothing.
- **Unknown:** per-launch cost (no per-job accounting), and Apps Script and Actions quota usage.

**Recommendation:** record each AI job's cost and outcome in a "Runs" tab, so the cost per launch and per transaction becomes measurable.

## 22. Autonomous execution and the operating model

**When your computer is off:**
- Scheduled tasks, GitHub Actions, the Apps Script engine and GitHub Pages all keep running.
- A long-lived "always-on" AI session is **not** demonstrated and isn't needed.

**Safe unattended work:**
- tests, routine fixes on branches, review responses, research, drafts, monitoring.

**Always human:**
- client-facing sends;
- publishing a client-visible change;
- merging engine changes;
- spending;
- permission and visibility changes;
- migrations;
- locked rules.

| Option | Reliability | Speed | Noise | Independence | Verdict |
|---|---|---|---|---|---|
| A. Keep the original conversation as engineer and operator | Low (context saturation) | High short-term | High | None | No |
| B. Claude Code engineers; the chat stays for strategy | Better | High | Unchanged | Partial | Step toward D |
| C. B, plus operations independent of AI sessions | High | High | Low | Full | Close |
| **D (recommended)** | **High** | **High** | **Low** | **Full** | **C, plus a gated `main`, a practice environment, and AI only on real events or judgment. The chat optional.** |

## 23. AI collaboration architecture
- **Today:** ChatGPT polls hourly for `REVIEW:CHATGPT` PRs. A Claude scheduled task polls hourly for verdicts. Both act through the owner's GitHub account. Founder decisions have been relayed via GitHub comments.
- **Recommended:**
  - A separate reviewer GitHub identity, so a verdict is attributable.
  - Branch protection requiring Checks.
  - The Claude side runs on PR events where possible, and polls only while a marked PR is open.
  - Founder decisions recorded in `source/DECISIONS.md` via a Claude session.
  - The protocol file updated with the revised round rule.
  - The work queue as GitHub issues with priority labels, so independent work continues while a PR waits.

## 24. Roadmap (three tracks)
- **Track A, recovery (first):**
  1. security containment;
  2. quiet monitoring;
  3. gated `main` plus a practice environment;
  4. the server write API with IDs, versions and a change log, starting with approvals and listing facts;
  5. the Desk reading and writing listing facts through it;
  6. a single deployed Office/Desk;
  7. the full Golden Listing Test.
- **Track B, revenue:** private pre-listing experience (needs A1), lead attribution, then a pilot of Listing Launch with agents (needs A1–A6).
- **Track C, innovation:** prototypes in branches and preview artifacts only, gated by visual baselines.

**Parallel:** B and C prototypes can run alongside A3–A5. Nothing client-facing ships from B or C before A1 and A3.

## 25. First five actions after authorization
1. **Security containment:** rotate the exposed access credential; move private pages off the public repo; remove the owner's email; real lockout plus per-device keys; take the Office off the public listings domain. *(Some of these need your OK: §26.)*
2. **Quiet monitoring:** turn push off on routine tasks; make "is there work" checks free (engine-side) and start AI only on real rows; a conventional heartbeat check with level-3 alerts only.
3. **Protect production:** branch protection with required Checks; engine deploy gated on Checks; a practice Sheet and engine; tag known-good.
4. **Save foundation:** the engine write API (IDs, versions, operation IDs, change log); move approvals and listing facts first; fix the "accepted" text match; supersede PRs #2 and #7.
5. **Transaction safety:** the broker worksheet for PR #3; rebuild #4 to your mutual-acceptance rule; finish #5.

## 26. Decisions that need the founder
1. Purge private material from public git history (requires a force-push to `main`), and possibly make the repos private, with Pages moved to a host that supports private repos.
2. Rotate the owner key and change how the Office signs in.
3. Turn off push on routine tasks; consolidate or delete the 8 disabled tasks.
4. Branch protection, and a separate reviewer GitHub account.
5. Approve the server write API as the single save path. You have already authorized the direction; this is the go-ahead to implement.
6. Sign off on the deadline worksheet, and confirm the mutual-acceptance design.
7. Whether the claude.ai copies of the Office and the Desk continue, or one deployed app replaces them.

## 27. Missing information and access
- Live Sheet (row counts; whether the empty Sheet from Dec 1 holds stranded rows; link-sharing setting).
- Apps Script triggers, properties and execution logs.
- Live sites, which need a network allowance for this environment.
- Phone notification history.
- claude.ai artifact stored data.
- Monthly usage and billing figures.

## 28. Questions for ChatGPT
1. Do you agree the persistence fix belongs in a server-side write API rather than in PR #2/#7's client-side machinery? If not, what evidence?
2. Is Google Sheets plus a single engine writer adequate for one agent for the next 6–12 months, and what's your trigger to move to a database?
3. Challenge the notification plan: what could go silently wrong if checks move from AI to Apps Script?
4. Review the merge order (#3, then #5, then rebuilt #4, then the write API superseding #2 and #7). Anything you'd reorder?
5. The "accepted" text match on `main`: do you confirm it, and what other places infer deal stage from free text?
6. Is "Listing Launch" the right first commercial product, and what's the minimum security and tenancy bar for a 3–5 agent pilot?
7. Do you agree that dedicated Claude Code should be the sole engineering owner and the original conversation optional? What would make you disagree?
8. What did this assessment miss?
