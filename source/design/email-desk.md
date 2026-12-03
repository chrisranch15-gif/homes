# Email in the Office and the Desk: AI off by default, deal mail in plain code, TC drafts on request

Branch `claude/email-desk` (Dec 2, 2026). Nothing here is live. Every switch below waits for Chris's approval.

## 1. The inbox with AI off (proven in practice)
- The Office used to send the inbox to a model on every open, every Refresh and every 5-minute quiet refresh, and only showed
  Reply when the model had written one. Now plain rules sort it (`plainSort` / `homeOf`): automated senders, new leads, mail
  about a listing (house number plus street word) or with deal words, newsletters, threads he answered last.
- Every email has Read (the whole Gmail thread inside the Office, plus Open in Gmail) and Reply (an empty box). Save to drafts
  makes a reply draft in the same thread. Send: first tap shows Gmail's recipients, second tap sends exactly that draft.
- Proof: `source/practice/rehearse_inbox.py`, steps 1–4 (open, refresh twice, read, draft, send: 0 model calls).
- It stands alone (Dec 3, practice): commit 92a1c8c cherry-picks cleanly onto main by itself and its rehearsal passes there, steps 1–4,
  18 of 18, 0 model calls. It changes only the Office page (no engine change, no new deployment): the reading, drafting and sending it
  uses are already in the deployed engine. The same rehearsal run against main without it fails: opening the inbox makes 1 model call.
- The Desk (`source/app`, rule 19) makes no model call on open either: every model call in it sits behind a tap (Think it through,
  Ask, Tell, Draft it for me, Read notes, Check in, the seller note). Proof: `source/practice/check_desk_ai_off.py` opens the built Desk
  with a pretend claude.ai connection and counts: 0 model calls and 0 AI sessions on open, on its Overview and through 16 minutes of
  its timers; one tap = one call. Its only automatic Gmail write is the existing "Gmail drafts on" setting (off unless he turns it on):
  a draft of a waiting seller message, never a send. So the narrow fix needs no Desk change.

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

### Duty by duty (Dec 3, 2026)
Every duty the two Gmail tasks carry (the urgent watch, and the mail part of the hourly check: its inbox shifts), from `inbox-clerk.md`
and `dispatch.md`, with the check that proves the replacement does it. The list lives in `source/design/email-duties.json`;
`source/checks/test_duty_coverage.py` (run by ship.sh with `--rehearse`) fails if a playbook duty isn't listed, a playbook changed
since the duties were mapped, a proving check is missing or failing, or this table isn't the one built from the list. TC drafting itself (`tc.md`) stays on the hourly check and isn't replaced; only its inbox hand-off is listed (I11, H2).

**The old tasks keep running.** Nothing is retired: 7 duties are not covered and 8 only partly (below). The urgent watch is the
closest: U1–U3 are covered and U4 stays with the hourly check, but it starts inbox-clerk shifts, so it carries every I duty too.

| Duty | Task | From | Duty | Status | Proved by (or what is missing) |
|---|---|---|---|---|---|
| U1 | urgent watch | dispatch.md The urgent watch | Cheap check: new deal mail waiting? Start an inbox shift (deal mail read within about 45 minutes) | covered | `test_deal_mail.js` "no new mail: no rows"; `test_deal_mail.js` "no model or outside calls"; `test_deal_mail.js` "on: deal mail goes to Deal mail only; no To do row wakes an AI session"; `test_deal_mail.js` "the health check shows when deal mail last ran (times only)" |
| U2 | urgent watch | dispatch.md The urgent watch | Never two sweeps at once (an email logged twice) | covered | `test_deal_mail.js` "a second pass adds nothing: each message shows once" |
| U3 | urgent watch | task message (Heartbeats tab) | Notice when the engine has stopped | covered | `test_engine_watch.py` "the engine stops: one notice, not one every 30 minutes"; `test_engine_watch.py` "deal mail stops while the engine runs: its own notice" |
| U4 | urgent watch | dispatch.md The urgent watch | Mutual acceptance rows start an inbox shift (read the signed agreement, hand to paperwork) | stays | Nothing new: the hourly check keeps this job. The urgent watch only made it start up to 30 minutes sooner. |
| I1 | urgent watch + hourly check | inbox-clerk.md Must do 1, section 1 | Sweep mail from, to or cc every party on every live deal, last 2 days | covered | `test_deal_mail.js` "the lender, who never names the address, is matched by Deal contacts"; `test_deal_mail.js` "mail that only copies a party (cc) is deal mail"; `test_deal_mail.js` "mail addressed to a party (to) is deal mail"; `test_deal_mail.js` "the sellers, from the Sellers tab, are parties without naming the address"; `test_deal_mail.js` "someone whose newest Deal contacts row says Remove is no longer a party"; `test_deal_mail.js` "an active listing is watched"; `test_deal_mail.js` "a launching listing is watched"; `test_deal_mail.js` "a sold home is not"; `test_deal_mail.js` "once Chris adds her to Deal contacts, the next pass picks the email up" |
| I2 | urgent watch + hourly check | inbox-clerk.md section 1 | Also search each live address and the deal words (35R, escrow, earnest money...) | partly | `test_deal_mail.js` "each message from the buyer agent is a row on 4242 (2 messages, 2 rows)"; `test_deal_mail.js` "a bare number (a price) is not an address"; `test_office_logic.js` "inbox: deal words make it a deal" · **Missing:** Mail with deal words but no address and no known party (a new title officer) is not a Deal mail row; it shows only in the Office inbox, sorted first. Covering it means a deal-word search in dealMail_ held as Which deal? (more noise), or Chris adding the person to Deal contacts. |
| I3 | urgent watch + hourly check | inbox-clerk.md section 1 | Which deal? Decide which deal; never log one deal's mail on another | covered | `test_deal_mail.js` "escrow on two deals is held as "Which deal?" with both homes, not guessed"; `test_deal_mail.js` "an email naming two homes is held for Chris"; `test_deal_mail.js` "the next message in that thread goes to the home Chris picked"; `rehearse_inbox.py` "tapping the home saves it on that message (found by message id)" |
| I4 | urgent watch + hourly check | inbox-clerk.md Must do 2, section 2 | Open and read every PDF (agreement, addenda, appraisal, title, HOA, settlement statement); facts from signed documents | not covered | **Missing:** Plain code can't read documents. On request only (Pull from the documents, the TC chat), or a budgeted document job if Chris approves one. Until then the hourly check's inbox clerk keeps it. |
| I5 | urgent watch + hourly check | inbox-clerk.md Must do 2, section 2 | Inspection report: log that it arrived, never its contents; URGENT if it came without a signed 35C | partly | `test_deal_mail.js` "deal mail only reads Gmail: no draft, send, label, archive or delete"; `test_deal_mail.js` "an inspection response is flagged" · **Missing:** No flag yet for an inspection report attachment, and no 35C check. Needs a flag on attachment names (engine change) plus the document reading in I4. |
| I6 | urgent watch + hourly check | inbox-clerk.md Must do 3, section 5 | Clear what Chris already answered in his sent mail, so he never answers twice | partly | `test_office_logic.js` "inbox: answered already" · **Missing:** A Deal mail row stays New after he replies in Gmail until he taps it handled. Needs dealMail_ to mark a row Done when a later message in its thread is from Chris (engine change). |
| I7 | urgent watch + hourly check | inbox-clerk.md Must do 4, section 3 | Log each new item once, with the deadline it touches or starts | partly | `test_deal_mail.js` "a second pass adds nothing: each message shows once"; `test_deal_mail.js` "each row links the original thread and that listing’s Desk" · **Missing:** No deadline is worked out. Needs Form 21 deadline counting (separate branch claude/form21-deadlines, not merged here) fed from the signed documents (I4). |
| I8 | urgent watch + hourly check | inbox-clerk.md Must do 5, section 3 | URGENT: wire or bank change, look-alike address, 35R / termination / notices, inspection response, appraisal | covered | `test_deal_mail.js` "wire or bank details are flagged first"; `test_deal_mail.js` "an address one letter off a known escrow company is flagged"; `test_deal_mail.js` "a 35R notice is flagged"; `test_deal_mail.js` "an inspection response is flagged"; `test_deal_mail.js` "an appraisal is flagged"; `test_deal_mail.js` "routine mail has no flag" |
| I9 | urgent watch + hourly check | inbox-clerk.md Must do 5, section 3 | URGENT items needing documents: SOC discrepancy, appraisal under value, a real lender/title problem | not covered | **Missing:** These come from reading the documents (I4) or judging the email. Stays with the inbox clerk on the hourly check. |
| I10 | urgent watch + hourly check | inbox-clerk.md Must do 5; dispatch.md Each run 7 | Push URGENT items to Chris's phone the same shift | not covered | **Missing:** A channel Chris approves (the engine can email him a one-line notice; none is built). Until then flags only show when he opens the Office. |
| I11 | urgent watch + hourly check | inbox-clerk.md Must do 6, section 6 | Hand-off to the TC: a reply or decision is needed | covered | `rehearse_inbox.py` "4242's deal screen lists both messages under Waiting on you, and nothing twice"; `rehearse_inbox.py` "Reply opens an empty reply box on that thread"; `rehearse_inbox.py` "one tap, one call, on the quick model"; `test_tc_draft.js` "returns a draft to edit" |
| I12 | urgent watch + hourly check | inbox-clerk.md Must do 6, section 6 | Hand-off to paperwork (signed documents) and the auditor (settlement statements, money documents) | not covered | **Missing:** Needs a flag or To do row for messages carrying signed documents or a settlement statement (engine change), or the inbox clerk keeps it. |
| I13 | urgent watch + hourly check | inbox-clerk.md Must do 7 | Never draft, send, forward, label, archive or delete mail; never pass on an inspection report | covered | `test_deal_mail.js` "deal mail only reads Gmail: no draft, send, label, archive or delete"; `test_deal_mail.js` "no notifications or emails"; `rehearse_inbox.py` "saving a draft sends nothing"; `rehearse_inbox.py` "and sent nothing (the one message sent is the reply from step 4)" |
| I14 | urgent watch + hourly check | inbox-clerk.md Must do 8 | Nothing new: log nothing | covered | `test_deal_mail.js` "no new mail: no rows" |
| I15 | urgent watch + hourly check | inbox-clerk.md section 2 (Offers) | Fill Offers N-Q from the offer (closing, inspection, SOC); flag SOC discrepancy or a weekend closing | not covered | **Missing:** Reading the offer document (I4). Stays with the inbox clerk. |
| I16 | urgent watch + hourly check | inbox-clerk.md section 2 (Mutual acceptance) | Log the mutual acceptance date from the signed agreement and hand to paperwork | stays | Nothing new: stays on the hourly check. |
| I17 | urgent watch + hourly check | inbox-clerk.md section 2 (Notices start clocks) | A 35R, inspection reply, 22A/22D, notice to perform or extension: log the deadline it starts | partly | `test_deal_mail.js` "a 35R notice is flagged" · **Missing:** The deadline itself (Form 21 counting) is not worked out; see I7. |
| I18 | urgent watch + hourly check | inbox-clerk.md section 3 | A seller's question by email also goes on Seller questions (For Chris) | partly | `test_deal_mail.js` "the sellers, from the Sellers tab, are parties without naming the address" · **Missing:** No Seller questions row is written. Needs dealMail_ to add one for seller mail (engine change), or Chris answers from the Office. |
| I19 | urgent watch + hourly check | inbox-clerk.md section 3 | Deal history: note when this lender, title or inspector had trouble before | not covered | **Missing:** A lookup of the sender on Deal history shown on the Deal mail card (Office change). |
| I20 | urgent watch + hourly check | inbox-clerk.md section 4 | Deal contacts: fill Role and Phone from signatures; add people on request; Remove rows | partly | `test_deal_mail.js` "someone whose newest Deal contacts row says Remove is no longer a party" · **Missing:** Roles and phones are not filled from signatures, and 'adding my assistant' is not picked up. Stays with the inbox clerk. |
| I21 | urgent watch + hourly check | inbox-clerk.md section 5 | Read Chris's sent mail: fill column I, 'Chris sent it from Gmail', 'Missed it' rows for the TC to learn | not covered | **Missing:** TC shadow bookkeeping. Stays with the hourly check (the TC's voice learning reads the same mail). |
| I22 | urgent watch + hourly check | inbox-clerk.md section 5 (TC chats) | TC chats: log Chris's notes; answer 'Pull from the documents' rows | stays | Not mail. Stays on the hourly check (dispatch routes Pull from the documents to the inbox job). |
| H1 | hourly check | dispatch.md Which job a row belongs to | Route 'New email' and 'Which deal?' To do rows to an inbox shift | covered | `test_deal_mail.js` "on: deal mail goes to Deal mail only; no To do row wakes an AI session"; `test_deal_mail.js` "shadow: the old rows still come, so the two can be compared"; `rehearse_inbox.py` "the escrow email naming two homes asks which deal, on its own card" |
| H2 | hourly check | dispatch.md Each run 6 | A client's email: the next shift is the TC, so client replies go out fast | partly | `rehearse_inbox.py` "Needs you shows the two new messages from Pat under 4242, once each"; `test_tc_draft.js` "knows the email is from his sellers"; `test_tc_draft.js` "the buyer’s agent and brokerage are left out when writing to the sellers" · **Missing:** No draft is waiting before he opens it (by design: AI only on his tap). A phone notice for client mail needs the channel in I10. |
| O1 | urgent watch + hourly check | Chris, Dec 2, 2026 (the narrow fix) | The inbox opens and refreshes with 0 model calls; Read, Reply, Save to drafts and Send still work | covered | `rehearse_inbox.py` "opening the inbox made 0 model calls"; `rehearse_inbox.py` "refreshing twice (the button and the 5-minute refresh) still made 0 model calls"; `rehearse_inbox.py` "the whole back-and-forth shows, oldest first, read from Gmail"; `rehearse_inbox.py` "one draft is saved as a reply in the same thread, to Pat"; `rehearse_inbox.py` "the second tap sends it, in the same thread, to Carmen"; `rehearse_inbox.py` "the whole visit made 0 model calls"; `check_desk_ai_off.py` "opening it and its Overview, then 16 minutes of its timers, made 0 model calls and started 0 AI sessions" |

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
- The separate Desk app (`source/app`) is built per listing (19917 today) and doesn't read Gmail yet. It makes no model call on open
  (section 1, `check_desk_ai_off.py`), so the inbox fix needs nothing from it. Rule 19 says the Office and the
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
