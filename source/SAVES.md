# Save inventory: Office and Desk from the phone (Dec 4, 2026)

Read-only inventory for issue #7 ("inventory the save actions I can reach from my phone"). Code at `origin/main` dce8529.
Surfaces: **Office** (`source/office/index.html`, one page: office.ranchpnw.com and the claude.ai copy), **web Desk**
(`source/app/src/*.js` built with `build_office.py` for office.ranchpnw.com/desk, where `caps.db` is null and the adapter
routes Sheets and Gmail through the engine's `op: 'tool'`) and **claude.ai Desk** (same code, `caps.db` = artifact db).
Engine: `source/apps-script/Code.gs` (`officePost_`, line 1347; `officeCall_`, line 1278).

## Summary

Most Office saves are already shared: they write straight to the Sheet (`append_values` / `update_values` through the
engine's `tool` op on the web, or the Sheets connector on claude.ai) or to Gmail, so a second signed-in device sees them
after a refresh. In practice, a deal-contact fix, a new deal, a Hub done clear and both Desk notes showed up on a second
session. The weak spots are elsewhere. (1) **Write with me fails for any home with an upcoming dated TC row.** `draftFacts`
calls an undefined `day()` (office/index.html:1726), so the draft sheet throws a ReferenceError and doesn't open. This was
confirmed in practice, and those homes are the deals Chris writes about most. (2) **Everything on the web Desk except the two
notes stays on the device** (`localStorage 'lc.state'`). The banner says so, but individual toasts claim more ("Reply sent
to your seller", "Your seller sees it now", "Every asset rebuilt"). On both Desk surfaces, those engine-state actions only
reach the Desk's built-in demo seller view, never the Sheet-backed seller portal (`public-site/sellers.template.html`).
(3) **The two Desk notes live in two stores that never meet.** The claude.ai Desk keeps them in the artifact db blob, and the
web Desk keeps them in the Sheet's "Desk notes" tab (op `deskNote`). (4) **The claude.ai Desk saves its whole state as one
last-writer-wins blob**, so an edit made on another device at the same time can be lost without a warning. (5) **Needs-you
clears** (`markDone`) show as done at once, but the Sheet write fails silently and is never retried. In practice, after an
offline clear the phone showed it cleared while the other session still showed it open. (6) **TC check-in edits and decision
picks are kept only in memory** and are lost on a refresh (confirmed). Drafts: Write with me drafts are device-only and say so
(confirmed). Reply and TC Gmail drafts sync through Gmail once saved. Typed text is unsaved until that tap.

How each line was checked: **[practice]** = run against the practice engine (`source/practice/server.js`, real Code.gs,
pretend Sheet) at phone size with a second browser session; everything else is **by code reading**.

Legend. Sync: **Shared** (Sheet or Gmail record, every signed-in device after refresh) · **Device** (this browser only) ·
**Memory** (lost on refresh) · **Surface** (depends on Office/web Desk/claude.ai Desk) · **Silent-fail** (looks saved, may not be).
Outward: what else the save sets off (send, publish, seller/buyer-facing, access, status/price, starts a job).

## The synced baseline: Desk notes pilot (op `deskNote`)

| Action | Where | Saves | Goes to | Sync | Notes |
|---|---|---|---|---|---|
| Closing note, Home book note (web Desk) | `extras.js:445` FORMS `book-note` (fields in `extras.js:272`, `:298`); push `extras.js:141`, pull `:151`; conflict `note-keep`/`note-take` `extras.js:402-403` | `closingNote`, `homeBookNote` | engine op `deskNote` → Sheet "Desk notes" (+ "Desk notes history") `Code.gs:1411`; also `lc.state` | **Shared** [practice: `rehearse_phone_saves.py`, 14/14] | Version check, save id, offline hold and retry, conflicts offered. Labels only say "On all your signed-in devices" after the engine confirms. This is the pattern to reuse. |
| Same two notes (claude.ai Desk) | same form; `if (!NOTE_SYNC \|\| caps.db)` branch `extras.js:446` | same | artifact db doc `concierge/state` (whole Desk blob) `app.js:126` | **Surface**: shared between claude.ai sessions only, last writer wins | Never reaches the "Desk notes" tab, and the web Desk never reads the blob. Toast says "Saved." |

## Office (source/office/index.html)

Line numbers are the handler; the button is the `data-act` named (click dispatcher `index.html:2236-2420`).

| # | Action (button/field → handler) | Saves | Goes to | Sync | UI claim vs reality | Outward | Pri | Recommended fix |
|---|---|---|---|---|---|---|---|---|
| O1 | Write with me → `writego`/typing in `#wrb` (`writeSheet` 1759, `writeGo` 1793) | draft subject/body/note per home+kind | `localStorage ranch.draft.<home>.<city>.<kind>` | **Device** [practice] | Honest: "Kept on this device only until you tap Save to Gmail drafts". **But the sheet throws `ReferenceError: day is not defined` for any home with an upcoming dated TC row** (`draftFacts`, line 1726) [practice] | none until Save | P1 | Fix `day` now (release R1). Storage: options only (decision C) |
| O2 | Write with me → Save to Gmail drafts (`writesave` → `writeOut` 1821 → `mail('draft')` 2156) | Gmail draft (To blank) + "Edits" row when changed | Gmail draft; Sheet "Edits" | **Shared** (Gmail) | "Saved to your Gmail drafts" matches | draft only | P1 | none |
| O3 | Reply → Save to drafts (`reply` → `replySheet` 1267) | reply in thread | Gmail draft (`create_draft` with `replyToMessageId`); "Edits" row; `markDone(m,'drafted')` | **Shared** once saved; typed text is **Memory** until then | Honest | draft only | P1 | Options only (decision C) |
| O4 | TC Gmail draft → Edit → Save / Save & send (`tcSaveEdit` 528, form `.tcedit` 633) | edited draft (re-made with signature), relinks TC row | Gmail `update_draft`/`create_draft`+`delete_draft`; Sheet "TC shadow"!F (`tcRelink` 454); "TC feedback" Edited | **Shared** | matches | Save & send **sends** | P1 | none |
| O5 | TC draft → Send (twice) (`tcsend` → `tcSend` 542) | sends draft; "TC feedback" Sent | Gmail `send_message {draftId}`; Sheet | **Shared** | matches | **sends** | P1 | none |
| O6 | TC check-in / decision: editing To/CC/Subject/Body (`form.tcci` oninput 632) and option pick (`tcpick` 2407) | `S.tcCi[k]`, `S.tcPick[k]` | in-memory only | **Memory** [practice: edit gone after refresh] | No label; a refresh or another device shows the TC's original | feeds a send | P1 | Device-keep now (R4); shared options in decision C |
| O7 | Check-in → Approve & send (`tccisend` → `tcCheckinSend` 572); Decision → Save to Gmail drafts (`tcdecdraft` → 587) | email; "TC feedback" Sent/Handled | Gmail send / draft; Sheet | **Shared** | matches; a failed log write is caught, so it doesn't send twice | **sends** | P1 | none |
| O8 | TC Not now / Change it / This feels off (`tccall` → `tcCall` 671; `tcfix` 2415) | call + note | Sheet "TC feedback"; `fire_trigger` | **Shared** | matches ("Not saved" on failure) | starts TC rewrite | P1 | none |
| O9 | Needs you / inbox clears: ✕ (`mdone` 2252), Later (`nlater` 2271), Clear (`nclear` 2272), Decline (`ndecline` 2273), Handled (`leaddone` 2391), Feedback received (`fbok` 2401), Preview sent (`pvsent` 2267), reply-drafted, photo-day told → `markDone` 174 | item id | `localStorage ranch.done` **and** `append('Hub done')` with `.catch(() => {})` | **Silent-fail**: Shared when the write lands, else Device forever [practice: offline clear stayed device-only after refresh; other session still open] | Toast says "Cleared"/"Handled" either way | Decline with a note → "Papercuts" + social redo | P1 | R2: pending + retry + honest label (no new storage) |
| O10 | Deal contacts: Save (`dcsave` 2326, form `dcEdit` 1414), Looks good (`dcok` 2316), Confirm several (`dcokmany` 2319) | contact row (old address retired with a Remove row) | Sheet "Deal contacts" (append-only; newest wins) | **Shared** [practice: `rehearse_phone_saves.py`] | matches; "Not saved" on failure | changes who drafts go to | P1 | none |
| O11 | Bounce fix (`bfix` 2294) | right address on every home + Sellers emails | Sheet "Deal contacts", Sellers!I; `markDone` | **Shared** (the markDone part as O9) | matches | changes seller recipients | P1 | none |
| O12 | Offers: Log offer (`offerSheet` 2211), Mark accepted (twice) / Reopen (`offeraccept`/`offerreopen` → `offerSetStatus` 1359) | offer row; status of every offer on the home | Sheet "Offers" append; Offers!J by **row number from the last load**; "Hub done" | **Shared**, but the status write has no fresh re-read | matches | **status**: drives stage everywhere (rule 22) | P1 | R6: re-read the row and check it before writing |
| O13 | Seller dates → Publish (`sellerdates` → `sellerDatesSheet` 637, submit 655) | seller timeline rows; Sellers!F Pending/Closed and H sale date | Sheet "Seller timeline" (re-read fresh), Sellers; To do + `fire_trigger` for posts | **Shared** | matches | **seller-facing**, **status**, starts social job | P1 | none (keep out of the first slice) |
| O14 | Open house add / cancel (`ohadd` 2368, `ohcancel` 2375) | OH row (Published/Canceled) | Sheet "Open houses" | **Shared** | matches | **publishes** to the listing page | P1 | none |
| O15 | Seller checklist: Photo day, Add/Edit/Remove "From Chris" items (`prepSheet` 1923 → `eng` 2104) | photo day; prep items | office mode: engine ops `photoDay` (`Code.gs:1382`), `prepItem` (`:1374`); claude.ai: Sellers!G, "Seller prep" | **Shared** (practice blocked: `prep.json` not served by the practice site) | matches | **seller-facing** (countdown, their checklist) | P1 | none |
| O16 | Photo-day email: opening the sheet (`photoTell` 998, line 1007) | photo day for the seller code | engine `photoDay` on **open**, not on a tap | **Shared** | Says "Their portal countdown is set to this date": it was written just by opening | **seller-facing without a tap** | P1 | R7: write on Send/Save only |
| O17 | Photo-day email Send / Save to drafts (`photoTell` go) | email; "Marketing" row; `markDone` | Gmail; Sheet | **Shared** | matches | **sends** to sellers; seller-facing row | P1 | none |
| O18 | Add or update a deal (`deal` → `dealSheet` 1993) | deal row (newest wins) | Sheet "Deals" | **Shared** [practice] | matches | **status/price** in Business | P1 | none |
| O19 | Remove listing (`rmask` → `removeListing` 1852) | Listings!D = Removed | engine op `listingStatus` (`Code.gs:1351`) / update_values | **Shared** | matches | **status** everywhere | P1 | none |
| O20 | Launch this listing (`launchSheet` 2069, `#lf` submit) | Listings row (if new), "Design usage", "Marketing" Launch requested, To do job | Sheet; `fire_trigger` | **Shared** | matches | starts launch job (page, posts) | P1 | none |
| O21 | Open title → Send / Save to drafts (`titleSheet` 1863) | email; "Marketing" Title opened (send only) | Gmail; Sheet | **Shared** | matches | **sends**; seller-facing row | P1 | none |
| O22 | Title reviewed (`titlerev` 2337) | "Marketing" row | Sheet | **Shared** | "Your sellers see Title reviewed" | **seller-facing** | P1 | none |
| O23 | Email a deal contact → Send / Save to drafts (`dcgo` 2331, form `dcMail` 1422) | email | Gmail | **Shared** | matches | **sends** | P1 | none |
| O24 | Order photos → Email Anthony / Book on site / Text (`shoot-email` 2244, `shootSheet` 1886 link click) | Gmail draft; "Photo shoots" Requested row (`shootLog` 1907, failures swallowed) | Gmail; Sheet | **Shared**; the log row is **Silent-fail** | matches | vendor order (paid: confirmed by Chris) | P2 | add "not logged" toast |
| O25 | Open house feedback → Publish / Publish all (`feedbackSheet` 1966) | edited text + "Yes <time>" by **row number**; "Showings" rows | Sheet | **Shared** | matches | **seller-facing** | P2 | R6 re-read check |
| O26 | Zillow & Redfin numbers (`portalsSheet` 1908) | views/saves | Sheet "Portals" | **Shared** | matches | **seller-facing** | P2 | none |
| O27 | Market stats → Save to their portal (`marketSheet` 2023) | monthly rows | Sheet "Market" | **Shared** | matches | **seller-facing** | P2 | none |
| O28 | Agent network sent (`sent-network` 2419) | "Marketing" row | Sheet | **Shared** | matches | **seller-facing** | P2 | none |
| O29 | Marketing changes: Approve / Not quite + note (`mchg` 2282, 2288) | status, note by **row number** | Sheet "Marketing changes"; `fire_trigger` | **Shared** | matches | approval **publishes** the new piece next run | P2 | R6 re-read check |
| O30 | Social: Make posts now (`socnow` 2266), pending package posted (`pendposted` 2280), fresh posts (`socfresh` 2342) | Hub done / To do rows | Sheet; `fire_trigger` | **Shared** (`socnow`'s Hub done write is silent on failure) | matches | starts social jobs | P2 | none |
| O31 | Social caption/time edit → Save (`social.js:158`), Approve (`social.js:118`) | caption/time drafts; scheduled post | `localStorage ranch.socdrafts` + Sheet "Edits"; Metricool + "Social posts"; `ranch.socsched` marker | Edits **Shared** (newest wins on load, `social.js:27`); Approve claude.ai only (web Office shows "Approve in Claude") | matches | **schedules a public post** | P2 | none |
| O32 | Follower notices: write + Send (`listgo` 2303), Approve / Skip (`fngo`/`fnskip` 2307) | notice text and status (re-reads the row first) | Sheet "Follower notices"; "Edits" | **Shared** | "It goes out within 15 minutes" | **sends to followers** | P2 | none (a good pattern) |
| O33 | Buyers: add buyer (`buyeraddgo` 2388), stage (`buyerstage` 2382, Buyers!E by row), ask/home/update (2384), link deal (`bdeal` 2366) | buyer rows | Sheet "Buyers", "Buyer asks/homes/updates", "Buyer deals" | **Shared** | "It's in their portal now" | **buyer-facing**; new portal access code | P2 | R6 for stage |
| O34 | New portal code (twice) (`newcode` 2354) | code on six tabs (re-read first) | Sheet | **Shared** | matches | **access change** (old link stops) | P2 | none |
| O35 | Deal source (`srcset` 2345), marketing spend (`spendgo` 2377), neighbor log (`nbsent`/`nblog` → `nbLog` 901) | log rows | Sheet "Deal sources", "Marketing spend", "Neighbor log" | **Shared** | matches | none | P2 | none |
| O36 | Concierge / TC chat (`concierge` 2428): chat history; TC deal note (2451) | chat (memory); TC chats rows | memory; Sheet "TC chats" | chat **Memory**; TC notes **Shared** | "Saved to the deal file" only after the write | Pull-from-documents starts a TC job | P2 | none |
| O37 | Concierge proposals (`runProposal` 2545) and Tell Ranch (`tell` 2172): edited card text, then Save draft / Post / Request / Add to calendar / Log | draft, seller update, marketing change, deal, event | Gmail; Sheet "Seller updates", "Marketing changes", "Marketing", "Deals"; Calendar | card edits **Memory**; results **Shared** | matches | **seller-facing** update; calendar event; marketing job | P2 | none |
| O38 | Calendar Accept / Decline (`rsvp` 2417) | RSVP | Google Calendar | **Shared** | matches | **notifies the organizer** | P2 | none |
| O39 | Improve: weekly review calls (`improve.js:52`), seller question answers (`:73`), Something's off (`:87`), Seller asked log (`:96`), marketing brain (`:105`), tone report (`:122`) | rows (review/answers by **row number**) | Sheet "Improvement review", "Seller questions", "Papercuts", "Marketing brain inbox", "Tone reports", "Edits" | **Shared** | matches | answers are **seller-facing**; Approve changes playbooks | P2 | R6 for row writes |
| O40 | Arrange sections (`improve.js:167`), usage counts (`:126`) | order/hidden; tap counts | `localStorage imp:*`; "Usage" flushed when not local | arrange **Device**; usage **Shared** later | no claim | none | P3 | decision E |
| O41 | Theme (`theme` 2239), office password (`keyf` 2576) | theme; key | `localStorage ranch.theme`, `ranch.officeKey` | **Device** (by design) | n/a | sign-in | P3 | none |
| O42 | Caches: Sheet, inbox (4 min), bounces memo (`loadSheet` 248, `loadInbox` 355, `loadBounces` 374) | read caches | `localStorage ranch.sheet/inbox/bounces` | **Device** cache, not a save | n/a | none | P3 | none |
| O43 | Jobs started from the Office on office.ranchpnw.com (`queueJob` 2049, `fireNow` 2062) | To do row; immediate wake-up | Sheet "To do"; `fire_trigger` fails on the web (the engine has no Claude Code Remote route) and the failure is swallowed | To do **Shared**; the immediate start is web-**Silent-fail** (the hourly check picks it up) | "Making them now" on the web means within the hour | starts jobs | P3 | say "within the hour" on the web |

## Web Desk (office.ranchpnw.com/desk) and claude.ai Desk (source/app/src)

Engine-state actions (`E.*`, `L()...`, `DB...`) go through `save()` (`app.js:119`). On the **web Desk**, that is only
`localStorage 'lc.state'`. On the **claude.ai Desk**, it is also the artifact db doc `concierge/state`, the whole Desk as one
blob that the last writer wins. "Sheet" rows go through `callTool('Google Sheets', ...)`, which works on both surfaces.

| # | Action (handler; button/field) | Saves | Goes to | Sync | UI claim vs reality | Outward | Pri | Recommended fix |
|---|---|---|---|---|---|---|---|---|
| D1 | Closing note / Home book note | see the baseline table | web: op `deskNote`; claude.ai: blob | **Surface**: two stores that never meet | web labels are accurate; the web's on-device text (`NOTE_HERE_ONLY`, `extras.js:2`) sends him to claude.ai, whose notes are a different copy | none | P1 | decision B; R5 label fix |
| D2 | Facts: edit a fact (`app.js:1469` FORMS `fact`, form `app.js:858`), Verify (`app.js:1416`), Square feet (`app.js:1468`), research Apply (`app.js:1391`), Recheck (`extras.js:420`) | fact value, status, source | engine state | web **Device** (same path as D5); claude.ai **Shared** blob (last writer wins) | "Saved. Every asset rebuilt." / "Confirmed — now on every page, email and post" / "Updated everywhere": on the web it only updates this browser; on both surfaces it changes the Desk's generated pieces, not the live listing page | feeds marketing copy | P1 | decision A (option 1: engine op to a Home facts tab) |
| D3 | Facts: Find facts in my notes (`intake` `app.js:1478` → `readNotes` 1021) | pending facts | engine state (AI via engine `op: 'ai'` on the web) | as D2 | "facts added as pending" (true on this device) | none | P1 | decision A |
| D4 | Seller question reply (`reply` `app.js:1479`, form `app.js:803`; AI draft `draft` 1378 → `ui['draft-<id>']`) | approval with text | engine state; the draft text is **Memory** | as D2 | **"Reply sent to your seller."** Nothing is sent. Only the Desk's demo outbox changes, and on the web only in this browser | claims a send | P1 | R3 honest toast now; real answers already go through Improve "Ask Chris" (O39) |
| D5 | Setup: seller name/email/tone/consent (`seller-setup` `app.js:1476`), brokerage (`brokerage` 1475), tone chip (1359), Gmail drafting on/off (`gmail` 1410), look (`mode` 1418), rules (`policy` 1417) | Desk settings | engine state | web **Device** [practice: saved in `lc.state`, the second session didn't see it, nothing in the Sheet]; claude.ai blob | "Seller saved." / "your name updates everywhere"; the banner (`app.js:762`) is honest | Gmail drafting setting turns on auto-drafts (D16) | P1 | decision A; brokerage and agent go to the agent profile (rule 18) |
| D6 | Under contract dates (`contract` `app.js:1470`, form 791) | contract dates | engine state | as D2 | **"Timeline confirmed. Your seller sees it now; reminders are queued."** Only the demo seller view sees it; the real portal reads "Seller timeline" (O13) | claims seller-facing | P1 | R3; route to O13's tab later |
| D7 | Showing confirmed (`confirm-showing` 1471), showing feedback (`feedback` 1472), lead reached (`lead-contacted` 1397) | demo showing/lead state | engine state | as D2 | "Shared with your seller — without the buyer's name": demo only | claims seller-facing | P1 | R3; the real ones are D12 and the Office |
| D8 | Note to seller (`seller-note` 1477 via `writeSellerNote` 1017), Tell the Concierge tools (`tell` 1035: open house request, seller note, lead photo, price request, pending facts) | demo outbox, approvals | engine state (the marketing change tool writes the Sheet, as D14) | as D2 | "Saved as a draft for you to send" / "Sent": demo outbox (becomes a Gmail draft only via D16) | price request waits for approval | P2 | R3 |
| D9 | Approve / Decline / Call / Resolve / Authorize live (`app.js:1372-1377`), seller-portal approve/decline (1357-1358) | approvals, exceptions, demo MLS state | engine state | as D2 | "Launched. The seller has their…": demo | demo status | P2 | R3; keep demo actions labeled |
| D10 | Schedule open house request (`schedule-oh` 1480) | demo OH request | engine state | as D2 | "Sent to your seller for approval": demo | claims seller-facing | P2 | R3; the real one is D12 |
| D11 | Home book favorites add/remove (`fav` `extras.js:450`, `fav-del` 412), silent talker cards (`talker` 451, toggle 414) | lists | engine state | as D2 | no claim on the web beyond the banner | print pieces | P2 | decision A |
| D12 | Live: Open house Publish (`oh-add` `extras.js:1026`) / Cancel (`oh-cancel` 959) | OH row | Sheet "Open houses" (`liveAppend` 513) | **Shared** both surfaces | "Published · …" after the write | **publishes** | P1 | none |
| D13 | Live: Seller update (`live-update` 1021), Marketing log (`live-mk` 1022), Portals numbers (`live-portal` 1023), Showing feedback for sellers (`live-show` 1037) | rows | Sheet "Seller updates", "Marketing", "Portals", "Showings" | **Shared** [practice: seller update row] | matches | **seller-facing** | P1 | none (hard-coded address: rule 18 papercut) |
| D14 | Marketing change Approve / Not quite (`mch-ok` 425, `mch-redo` 432); TC Change it (`tc-fix` 436); Make posts now (`soc-now` `app.js:1409`) | status by **row number**; To do | Sheet; `fire_trigger` | **Shared** | matches | publishes the replacement; starts jobs | P2 | R6 re-read check |
| D15 | Offers: Mark accepted / Reopen (`offer-accept` 974 → `offerSetStatus` 682) | Offers!J by **row number**; Hub done | Sheet | **Shared** | matches | **status** | P1 | R6 |
| D16 | Gmail drafting for the seller (`syncDrafts` `app.js:218`, runs after every save when Setup → Gmail = drafts) | Gmail drafts from the demo outbox; marker `m.gmail` | Gmail; marker in engine state | web: each device keeps its own outbox and marker, so two devices can make **duplicate drafts** | none | drafts to the seller | P2 | guard per device / turn off on the web |
| D17 | TC drafts: Edit/Save (`tc-edit` `extras.js:438` → `tcSaveDesk` 860), Send (`tc-send` 981), Save & send (`tc-savesend`) | Gmail draft; "TC shadow"!F relink; "TC feedback" | Gmail; Sheet | **Shared** | matches | **sends** | P1 | none |
| D18 | TC check-in / decision edits and picks (`extras.js:743` → `ui.tcCi`, `tc-pick` 985) | edits, pick | **Memory** | **Memory** (same as O6; Office confirmed in practice) | no label | feeds a send | P1 | R4 |
| D19 | Check-in send / draft / skip / handled (`tc-ci-send` 984, `tc-decdraft` 987, `tc-skip` 997, `tc-handled` 1001) | email; TC feedback | Gmail; Sheet | **Shared**; the on-screen `ui.tcCalls` state is Memory until the next load | matches | **sends** | P1 | none |
| D20 | Check in with … → Save in Gmail drafts (`ci-draft` `app.js:1403`, from `checkIn` 1071) | Gmail draft; the AI text in the sheet is Memory | Gmail | **Shared** once saved | matches | draft | P2 | decision C |
| D21 | Showing agent feedback request (`show-fb` `extras.js:1010`), Feedback received (`show-fbok` 1005) | Gmail draft; Hub done | Gmail; Sheet | **Shared** | matches | draft to the agent | P2 | none |
| D22 | Photo order/hide/star → Publish (`photo-save` `extras.js:968`) | layout | Sheet "Photo layout" | **Shared** | "Published. The listing page updates within a minute." | **publishes** | P2 | none |
| D23 | Social: pull from Metricool (`social-sync` → `socialSync` 936), caption edit / Approve (`social.js`) | Social rows; caption drafts; post | Sheet "Social"; "Edits" + `ranch.socdrafts`; Metricool | claude.ai **Shared**. On the web Desk the adapter refuses Metricool (`build_office.py`), but `isLocal()` is false there, so **Approve shows and then fails** ("Metricool said: … opens from claude.ai") | error is honest; dead button | **schedules a post** | P2 | R9: show "Approve in Claude" on the web |
| D24 | Design usage log (`logDesign` `extras.js:582`), outbound link clicks (`app.js:1439`), sign toggle (1367), open-house host tools (`oh-guest` 1464, `oh-walkin`, `oh-end` 1368) | logs; demo | Sheet "Design usage" (silent); engine state | Shared / as D2 | demo toasts | none | P3 | none |
| D25 | Builder tools: clock, sample week, simulations, reset, run tests, Quick listing (`quick` `extras.js:452`) | demo state | engine state | as D2 | demo | none | P3 | keep labeled as demo |
| D26 | Improve and Social blocks on the Desk | as O39-O40 | as Office | as Office | as Office | as Office | P2/P3 | as Office |

Builder-only reads and sign-ins (seller login, follower login, home book login: `sessionStorage 'lc.session'`) are not saves.

## Proposed small releases (in priority order)

Each release stands alone, can be checked in practice, and is rolled back by reverting its commit (and re-shipping per
rule 19). Releases touching the engine, Sheet writes or drafts get the rule 24 review.

**Order after review (Codex, Dec 4).** R1 shipped (PR 23). R2 runs in parallel (PR 26). Next come the safety boundaries, ahead of
the copy-only releases: **R6** (offer, status, recipient, seller-facing and approval writes get record identity and a server-side
version check) and **R7** (no write on open). Then R4, R3, R5, R8, R9. R10 waits for decision A. The numbers below keep their
original labels so earlier comments still match.

1. **R1 · Write with me opens on deal homes.** Define the missing date formatter in `draftFacts`
   (office/index.html:1726; for example a local `day = t => new Date(t).toLocaleDateString('en-US', { weekday: 'short',
   month: 'short', day: 'numeric' })`). Verify: practice with a dated "TC shadow" row for the home, so `writeSheet(home,
   'seller')` opens and the facts list the date; add a case to the Office checks. Rollback: revert. No data change.
2. **R2 · Needs-you clears that actually land (PR 26).** An incremental offline-clear patch on the existing tab, not the
   durable architecture (see D). Requirements from review: the pending record is stored before the write is sent, so a reload
   mid-save still retries; nothing unsynced is ever evicted silently; a visible, lasting pending state is shown, not only a
   toast; the queue is bound to the signed-in office and is never replayed under another one; "synced" is claimed only after a
   readback finds the row; the queue stores minimal text; the Hub done read covers the whole tab. Job-start markers (launch,
   fresh posts) are not queued as clears. No new storage. Verify: the offline scenario in this inventory's practice check (phone offline → clear → back online →
   refresh) ends with the Hub done row present and the second session cleared. Rollback: revert; pending ids stay harmless in
   localStorage.
3. **R3 · Honest Desk toasts.** When `!caps.db` (web Desk), engine-state actions (D2-D10) say "Saved on this device only".
   On both surfaces, drop "sent to your seller" / "your seller sees it now" where only the demo view changes, or point to the
   real place (Seller updates, Seller timeline). Copy-only, through `copy_check.py`. Verify: practice tap on each and a toast
   snapshot. Rollback: revert.
4. **R4 · TC check-in edits survive a refresh (on the device).** Persist `S.tcCi`/`S.tcPick` (Office) and
   `ui.tcCi`/`ui.tcPick` (Desk) in localStorage, keyed by the TC row key plus a hash of the TC's text, so a rewritten
   check-in drops the stale edit. Clear on send/skip/handled, and label it "Kept on this device until you send". No shared
   storage (decision C). Verify: the inventory check step 3 then keeps the edit; a TC rewrite discards it. Rollback: revert.
5. **R5 · One answer for the two Desk notes.** Until decision B, change the claude.ai Desk label (currently none,
   `noteLabel` returns '' when `caps.db`) and `NOTE_HERE_ONLY` so neither surface implies the other sees its note. Verify:
   labels in both builds. Rollback: revert.
6. **R6 · Writes that matter get record identity and a server check.** Re-reading a row before writing by row number
   (as Follower notices do, `fngo`) narrows the window but is **not a concurrency guarantee**: a row can be inserted or changed
   between the read and the write. For offer and status writes (Offers!J in O12/D15), recipient changes, seller-facing writes
   and approvals (Marketing changes O29/D14, Improvement review / Seller questions O39), the write goes through one engine op
   that finds the record by a stable id (not a row number), checks a version the screen read, writes under the script lock,
   and returns the record as written. A mismatch refuses: "This changed since you opened it. Refresh." Lower-risk row writes
   (Buyers!E O33, Open house feedback O25) can use re-read-and-match first. Marking an offer accepted never implies mutual
   acceptance; that stays Chris's separate confirmation. Verify in practice: insert a row and change the record between the
   load and the tap. Expect a refusal and no write. Rollback: revert, then redeploy the previous engine.
7. **R7 · Photo day written on a tap, not on open.** Opening a draft must never write or publish anything seller-facing; the
   date is set only by an explicit, confirmed tap. Move the `photoDay` write in `photoTell` (office/index.html:1007) to the
   Send / Save to drafts handler, or give it its own "Set photo day" button. Verify: opening the sheet leaves Sellers!G
   unchanged in practice. Rollback: revert.
8. **R8 · Web Desk Approve points to Claude.** In `social.js`, treat the web Desk like the web Office (`RANCH_ENGINE_CHECKS`
   set means no Metricool) so it shows "Approve in Claude". Verify: web Desk build shows the link, claude.ai unchanged. Rollback: revert.
9. **R9 · No duplicate auto-drafts from two devices (D16).** On the web Desk, either hide Setup → Gmail drafting or key the
   "drafted" marker in the Sheet. Verify: two practice sessions with drafting on make one draft. Rollback: revert.
10. **R10 · Web Desk facts and seller setup reach every device.** Only after decision A. It reuses the deskNote pattern
    (version, save id, hold and retry, conflict) behind one engine op per record type. Verify like the notes pilot
    (phone → laptop, offline, conflict, rollback via a Script property kill switch like `DESK_NOTES_OFF`).

## Storage decisions needed

**A. Web Desk engine state (facts, seller setup, contract dates, favorites, talkers).** Today it's `lc.state` per device.
1. *Engine op per record, deskNote-style* (recommended, with limits): agreed as the direction for internal notes and checklist
   records Chris is authorized to keep (PR 27 does exactly that). It is **not** a blanket migration: status, dates and
   seller-facing facts each need their own reviewed release, and every record type reuses the authoritative server path
   (home binding, idempotent save ids, version conflicts, recovery), never a client-side Sheets shortcut. Candidate homes: facts to a "Desk facts" tab (or the existing "Home facts" keyed by
   home); seller setup to Sellers; contract dates to "Seller timeline" (the tab the real portal already reads). Small, checked
   server-side, reuses the notes pilot's version and hold logic. It costs one op and one tab per record type.
2. *One versioned JSON blob per Desk in a Sheet cell*, compare-and-set on a version. It is the quickest, but the trimmed state
   is hundreds of KB (a cell holds 50,000 characters), so it would need splitting. A whole-blob conflict is all or nothing.
3. *Retire or label the demo engine actions on the web Desk* and send Chris to the Office for the real ones (Seller
   timeline, Seller updates, Showings). No storage; less to keep in sync.

**B. Desk notes across surfaces** (the claude.ai blob vs the "Desk notes" tab).
1. ~~The claude.ai Desk writes the "Desk notes" tab with the Sheets connector.~~ **Rejected as written** (review, Dec 4): it
   drops the engine's server-side checks, and duplicating them in the client is not trust. Prefer the same authenticated engine
   op from both surfaces. Otherwise, a truthful read-only view with a link, or an explicit "separate copy" label.
2. Make office.ranchpnw.com/desk the home for notes. The claude.ai Desk shows them read-only (read from the tab) with an
   "Edit on your phone's Desk" link.
3. Keep them separate and label each one "this copy only". No work, but it doesn't meet "one system" (rule 23).

**C. Drafts: Write with me, reply text, TC check-in edits** (options only; Chris said not to start by moving writer or reply
drafts into Sheets).
1. *Device, but durable*: keep localStorage (Write with me already does) and add it for reply text and check-in edits (R4),
   always labeled. No new storage.
2. *Gmail drafts as the shared store*: an explicit "Save to Gmail drafts" exists already. Auto-saving would create drafts
   he didn't ask for (To blank), and check-ins carry To/CC, so a draft could go out from Gmail by mistake. Not recommended
   for check-ins.
3. *Engine op "draft" with a versioned "Drafts" tab* (deskNote pattern): shared and conflict-safe, but it is the Sheets move
   Chris asked to hold. Only on his say-so.
4. *Artifact db on claude.ai only*: syncs between claude.ai sessions, not to the web Office or Desk (the same split as B).

**D. Needs-you clears ("Hub done").** 1. Keep the Sheet tab, add a pending queue with retry and an honest label (R2, no new
storage). This is an incremental patch, not the definitive design. 2. A new engine op `done` with an idempotent operation id,
server timestamp, scope check and returned record: the durable design, with server-side dedupe. It is one more op to review,
and the recommended follow-up once R2 is in. Either way, local draft or queue recovery is labeled device-only and cleared when
the account changes.

**E. Office layout preferences (Arrange, theme).** 1. Leave device-only (P3, honest). 2. A per-agent "Settings" row in the
Sheet (fits rule 18's agent profile when the Office is licensed).

## How this was checked

- `source/practice/rehearse_phone_saves.py` (existing): 14/14. That covers the deal-contact correction on both sessions, the
  Desk seller update in the Sheet, and the Desk home note on a second session via `deskNote`.
- An inventory spot-check (practice only, synthetic data; **builder-reported, not independently run**; the script was kept outside the
  repo, and a reproducible fixture is to be added alongside R6): 17/17 expectations held. Covered: Write with me
  device-only plus the `day` ReferenceError on a home with a dated TC row; Hub done clear synced online and stuck device-only
  when made offline; TC check-in edit gone after a refresh; deal saved and visible on a second session; web Desk seller setup
  in `lc.state` only, not on the second session, not in the Sheet. The seller checklist step couldn't run because the
  practice site doesn't serve `prep.json`, so it stays **unverified** (code reading only).
- Not claimed here: an "offer accepted" marker or a drafted message is never evidence of verified mutual acceptance. The
  outbound-confirmation and TC document rules still govern. The contract-date calculator stays advisory until it is checked
  against the broker form worksheet.
