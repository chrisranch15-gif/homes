# Email in the Office and the Desk: AI off by default, deal mail in plain code, TC drafts on request

Branch `claude/email-desk` (Dec 2, 2026). Nothing here is live. Every switch below waits for Chris's approval.

## 1. The inbox with AI off (proven in practice)
- The Office used to send the inbox to a model on every open, every Refresh and every 5-minute quiet refresh, and only showed
  Reply when the model had written one. Now plain rules sort it (`plainSort` / `homeOf`): automated senders, new leads, mail
  about a listing (house number plus street word) or with deal words, newsletters, threads he answered last.
- Every email has Read (the whole Gmail thread inside the Office, plus Open in Gmail) and Reply (an empty box). Save to drafts
  makes a reply draft in the same thread. Send: first tap shows Gmail's recipients, second tap sends exactly that draft.
- Proof: `source/practice/rehearse_inbox.py`, steps 1–4 (open, refresh twice, read, draft, send: 0 model calls).

## 2. Deal mail in plain code (replaces the AI inbox clerk's sorting)
- Engine `dealMail_` (every 15 minutes, inside the existing `watch_` pass): homes that are launching, active or pending, plus any
  with a live offer; people from Deal contacts, Sellers emails and the offer's buyer's-agent column.
- Match order: a thread already assigned → the address(es) in the email → a known person. Two homes, or a person on two deals:
  "Which deal?" for Chris to pick. Each message is one row on the "Deal mail" tab, found by message id, with a Gmail link and
  the Desk link when the home has one. Flags (they only sort, never decide): wire or bank words, a look-alike address, 35R /
  termination / notice words, inspection response, appraisal.
- Switch: Script property `DEAL_MAIL` = off (today) / shadow (both old and new run) / on (new only).
- Proof: `source/practice/test_deal_mail.js` (32 checks), rehearsal steps 5–6.

## 3. The three scheduled tasks: what each does, and what replaces it

| Task (now) | Its duties | Replaced by | Still needs coverage |
|---|---|---|---|
| Ranch urgent watch (:49, 7–21, AI) | (a) engine-stale check on a Heartbeats tab (the tab doesn't exist, so it never fires) | Engine watch, a free GitHub Action every 30 min: one email per new problem, once a day while it lasts (`engine_watch.py`, 8 tests) | — |
| | (b) inbox rows → inbox clerk: sort party mail, Which deal? | Deal mail (section 2) | — |
| | (b) read PDFs, deadlines, TC shadow log, Deal contacts roles, his sent mail | Not plain code. On request: Draft TC reply and the TC chat. | Deadline reading from documents: on request, or a budgeted job only if Chris approves one |
| | (b) URGENT pushes (wire, 35R, termination, look-alike) | Flags put these first in Needs you | A phone push for flagged mail needs a channel he approves (the engine can email him a one-line notice; none is built) |
| Ranch hourly check (:19, 7–20, AI) | Reads To do and runs dispatch for every job (launch, social, marketing, tc, seller questions, research, review) | Mail jobs stop arriving once DEAL_MAIL=on (no "New email" / "Which deal?" rows). An empty check could run as plain code first and start a session only when a row waits | The other jobs keep it; changing its trigger is a separate approval |
| Review watcher (:41 hourly, AI) | Counts open PRs marked for review, then follows review-watcher.md | Separate from Gmail. Options: a GitHub Action on pull-request events (free, no Claude unless a PR is marked), or the same check every 4 hours | Pick one; until then it stays |

Verification before any schedule is retired:
1. Deploy with `DEAL_MAIL=shadow` for 7 days. Each day compare the Deal mail tab with the To do rows and TC shadow the old
   clerk wrote: every deal message the clerk logged must be on Deal mail (misses are fixed before going on).
2. Engine watch runs alongside the urgent watch for those 7 days; stop the engine for 50 minutes once, on purpose, and confirm
   exactly one email.
3. Then `DEAL_MAIL=on` and turn off the urgent watch (Chris's approval). The hourly check stays until its own change is approved.

## 4. Draft TC reply (on request, quick model)
- A button on any email's Read screen in the Office (and on the deal screen's email). One tap = one model call. Nothing else
  calls a model: opening, refreshing, editing, saving and sending are all 0 calls.
- The model gets: the one thread (last 6 messages, quoted history cut), the deal's verified facts from the Sheet (address,
  status, list price; with an accepted offer: sale price, financing, earnest money, closing date, inspection deadline, mutual
  date; the buyer's agent only when the email isn't from the sellers), the approved guidance (from `source/voice.md`,
  `source/tc/voice.md` and tc.md "Drafting"), and his approved preferences. Never seller notes, offer notes, TC rows or buyer names.
- It returns the draft into the normal reply box, the facts it needed but didn't have ("Not on file, so left out"), and any
  decision that is his ("Your call"). A "Redo with the stronger model" link is the only way to Sonnet.
- Every call goes through one door (`aiCall_`) shared with the Concierge: same "Concierge log" (Route = feature), same daily
  ceiling (`AI_DAILY_CAP_CENTS`, default $1/day). The Office's existing AI requests now go through it too (before: unlogged, uncapped).
- Proof: `test_tc_draft.js` (37 checks), rehearsal step 7.

## 5. Remember this
- After he edits a drafted reply and saves or sends it: "Remember this". He writes the lesson, or taps "Suggest from my edit"
  (one logged call, feature "Remember this: compare"). The suggestion shows in the box for him to correct. Nothing is saved
  until he taps Save; he picks All my drafts or Only this deal, and who it's for.
- Tab "Draft preferences"; "Draft preferences" in the inbox header lists them with Edit and Remove. Drafts use every approved
  "All drafts" one plus that deal's own. Normal edits and sends make 0 model calls (the Edits tab logging is unchanged).

## 6. The Office chat
- Already there: the Concierge (engine `ask_`), with tools to read Sheet tabs, search his email and propose a draft (it never
  sends). Change: the Office now asks for the quick model unless he ticks "Stronger model"; before, any request with
  "draft" or "email" in it went to Sonnet automatically.

## 7. Cost (estimates, Dec 2026 prices; actual charges come from the log after approval)
Prices per million tokens: Haiku $0.10 in / $0.50 out; Sonnet $2 / $10. Input sizes measured from the real prompts the engine builds
(tokens ≈ characters ÷ 4); output assumed 250 tokens.

| Request | Input | Quick | Stronger |
|---|---|---|---|
| Draft TC reply, typical 3-message thread | ~1,200 tokens | $0.00025 | $0.005 |
| Draft TC reply, long 6-message thread | ~3,700 tokens | $0.0005 | $0.010 |
| **100 typical TC drafts** | | **about $0.03** | about $0.50 |
| Remember this: compare (each) | ~550 tokens | $0.0001 (100 = 1¢) | — |
| Chat: "Draft an email to Carmen about Monday's meeting" (2 rounds with an email search) | ~5,800 tokens | $0.0008 | $0.016 |

Routine work (inbox, deal mail, engine watch) costs $0: Apps Script and GitHub Actions on a public repo are free.
Actual charges: `compare_tc.js` (six representative fictional TC emails through both models, side by side, with Anthropic's
token counts) costs about 6¢ in total and runs only with Chris's approval and a key.

## 8. What depends on the Desk
- The Office's deal screen (`deskView`) works for every listing: Waiting on you, its deal email, Read / Reply / Draft TC reply.
- The separate Desk app (`source/app`) is built per listing (19917 today) and doesn't read Gmail yet. Rule 19 says the Office and the
  Desk ship together, so before this ships the Desk needs the same Deal email panel (reading the Deal mail tab, reusing the engine's
  Gmail bridge), or Chris agrees the Office deal screen is the Desk for email.

## 9. team@ranchpnw.com
- In Chris's connected Gmail there is no mail to, from or copied to team@ (or transactions@, which tc/voice.md names "once set up").
  So it isn't something his inbox uses today. Whether it is a separate mailbox, an alias of his or a group can be seen in two places:
  Gmail Settings › Accounts › "Send mail as" (an alias appears there), and the domain's mail host admin (a separate user or a group).
- Reuse: the engine's Gmail bridge, Deal mail matcher and Draft TC reply all run as the account the engine is deployed under. A
  separate TC mailbox means a second engine deployment under that account (same code, its own office key and its own Sheet tabs),
  which is also the shape a second agent gets. An alias only needs the Office to send from it (Gmail's `from` option).
- Nothing is connected or changed until Chris approves.
