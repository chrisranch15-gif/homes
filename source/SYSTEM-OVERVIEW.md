# The Ranch system: a complete overview for a reviewer (human or AI)

Written Dec 1, 2026 for an outside review. Goal of the review: find what can be simplified, merged or handed off, so the main builder (Claude, in
build sessions with Chris) can spend more time on the big picture. Everything below is how it works today. Private values (email addresses, keys,
the Sheet's ID) are deliberately left out; they live only in scheduled-task settings and in Chris's own accounts.

## 1. What it is, and for whom
- **Owner:** Chris Ranch, The Ranch Real Estate Group (Keller Williams Realty Puget Sound, western Washington). Mostly a listing agent, much of it
  luxury. Not technical; works from his phone; wants outcomes, not settings.
- **What the system does:** listing pages and marketing, seller and buyer portals, open house sign-ins, contract-to-closing coordination (a "TC"),
  social drafts, town guides and answer pages for search, a daily brief, and an owner dashboard (the Office).
- **Second goal:** sell it to other agents as a subscription ("so well connected and so well run that ... agents are scratching their heads wondering
  why they're paying for other CRMs"). Nothing may be hard-coded to Chris.

## 2. The rules everything follows
Full text: `CLAUDE.md` (map and standing rules) and `source/playbooks/locked-rules.md` (rules no job may loosen). The heart of it:
1. **Nothing goes out without Chris.** Emails are Gmail drafts or prefilled messages he sends with one tap; social posts wait for his Approve. The one
   exception: a factual answer to a seller's "Ask Chris" question (dates from signed documents) may appear in that seller's portal.
2. **Quiet hours:** nothing reaches a client 8 PM to 8 AM.
3. **Privacy:** sellers never see buyer-side names or contacts; buyer's agents never see seller info; no client data in the public repos; inspection
   reports are never sent to anyone without Chris's specific yes for that send.
4. **Every fact verified** from a signed document, a record or a written confirmation. No note or bracket to Chris inside a draft.
5. **The agent is the hero:** client-facing words speak as Chris ("I"/"we") and never mention AI or a system. Voice rules: warm, direct, no "Good
   news:"-style colons, dashes or ellipses.
6. **No means not yet:** "Not quite", "Change it" or a declined item is redone the same day, never held for a weekly review.
7. **One action reaches everywhere** (rule 22–23): each fact has one home and every screen reads it.
8. **Engineering:** tests pass before shipping; independent review for big changes, accounting for everything removed; built pages opened in a real
   browser before they ship; ship everywhere the same session.

## 3. The pieces and where they live
| Piece | What it is | Where |
|---|---|---|
| Public site | Listing pages, town guides, answer pages, sell page, Unlisted (off-market buyers), reviews | GitHub Pages, repo `chrisranch15-gif/homes` (public), homes.ranchpnw.com |
| The Office | Chris's dashboard: Needs you, deals, listings, leads, marketing, approvals | `source/office/index.html`; two copies kept identical: office.ranchpnw.com (repo `chrisranch15-gif/office`, the licensable copy), and a private claude.ai artifact (the only one with his calendars); homes.ranchpnw.com/office only redirects to office.ranchpnw.com |
| The Desk | One listing's workspace (deal, contacts, drafts, marketing, social) | `source/app/src/*.js`, built by `source/office/ship.sh`; a claude.ai artifact per listing and office.ranchpnw.com/desk |
| Portals | Seller portal (timeline, showings, questions, marketing results) and buyer portal | served by the engine; pages in the homes repo |
| The engine | Google Apps Script: form intake, portals' data, watching mail every 15 minutes, queuing work, rippling one change everywhere | `source/apps-script/Code.gs` (~1,600 lines), auto-deployed by the `engine-deploy` GitHub Action |
| Data | One Google Sheet, about 60 tabs: Leads, Listings, Sellers, Deals, Offers, Deal contacts, TC shadow (the deal log), TC feedback, TC chats, Seller timeline, Seller questions, To do (the job queue), Marketing changes, Improvement review, Papercuts, Edits, Tone reports, Social, Documents, Research, … | Chris's Google account |
| Builders | Listing pages, print pieces in three looks, social carousels, town guides, answer pages, photo previews | `source/public-site/`, `source/marketing/`, `source/guides/`, `source/answers/` (Python) |
| Films | Listing films from photos (Runway), every clip saved and reused | `source/video/`, `listing-film` GitHub Action |
| Checks | Copy checker (voice, Fair Housing, phone, AI credit), page open check, Desk tests (45), engine mail test, nightly site check | `source/checks/`, `source/app/src/tests.js`, `source/apps-script/test_party_mail.js`, `site-check` Action |
| Rulebooks | One playbook per recurring job; scheduled tasks only point to them | `source/playbooks/` |

## 4. How work starts
- **The engine watches for free.** Every 15 minutes `watch_()` looks at mail and the Sheet and writes a row to the **To do** tab only when something
  happened (a deal email from any party, a mutual acceptance, photos in, a seller question, Chris's Approve / Not quite / Change it, a page-status
  change). `ripple_()` (every 15 minutes) and `freshen_()` (when a portal or the Office opens) push facts to every place that shows them.
- **One hourly scheduled task ("Ranch hourly check", :19 past, 7 AM–8 PM)** reads the To do tab first and stops at once if nothing is waiting
  (cheap). Otherwise it follows `dispatch.md`: **one job per shift**, that job's playbook only, every waiting row of that job, then it fires itself
  again for the next job. Taps in the Office or the Desk fire it immediately with the job named.
- **"Ranch urgent watch" (:49 past, 7 AM–9:49 PM)** does the same cheap check for deal mail only and runs the inbox clerk if any is waiting. Deal
  mail is read within about 45 minutes; the platform allows each scheduled task to run at most hourly.

## 5. The team (each role = one playbook, a short "Must do" list at the top, and its own tests)
| Role | Playbook | When | Reads | Writes / produces | Needs Chris for |
|---|---|---|---|---|---|
| Inbox clerk | inbox-clerk.md | dispatcher, urgent watch | every email from or to any party on a live deal, every PDF | log rows in TC shadow ("From the Form 35R: …"), deadlines a notice starts, Offers terms, Deal contacts, clears what Chris already answered, hand-offs | nothing; pushes URGENT items |
| Paperwork clerk | paperwork.md | on hand-off | signed documents | page-by-page initials and signature check, money-term check, "mutual not confirmed" stop, title packet Gmail draft, seller timeline dates from the contract | sending the packet |
| TC | tc.md | on hand-off, deadline checks 8 AM / noon / 4 PM | the clerk's log, one thread at a time, the TC Standard (a living doc of Chris's rules and lessons) | Gmail drafts, check-ins (text he sends with one tap), decision rows with 2–4 complete email options, seller timeline updates, voice learning from his edits, deal history | every send and every decision (repairs, price, credits, dates) |
| Auditor | auditor.md | nightly 3:13 AM, and right away on money documents | signed documents directly (never the TC's notes), every unsent draft | findings at the top of Needs you: deadlines recounted, every dollar digit by digit, settlement statements line by line, inspection-report and private-detail screening, missed initials, each job's run checked against its Must do list | reading findings |
| Listing launch | listing-launch.md | photos arrive | photo shoot, public record, sellers' story | sellers' photo preview and email draft, listing page (private until MLS number and Chris's OK), print pieces, portal, listed social set | approval, MLS number |
| Listing marketing | listing-marketing.md | on demand | Marketing changes tab | pending package, review copies of changes, upgrades sheet, settlement statement saved for taxes, page words and MLS remarks drafts | approval of words and changes |
| Social | social-posts.md | listing moments, "Create social posts" | listing record, sellers' story, past results | carousels, stories, Google updates (story check, copy check) | Approve schedules them in Metricool |
| Seller answers | seller-answers.md | portal question | contract dates, written confirmations | factual answers straight to the portal; everything else to Chris | non-factual answers |
| Growth (search) | growth-answers.md | weekdays 10:37 AM | search results, Search Console (once connected), questions people ask | one answer page a run (private draft), weekly answer-engine and site checks | Approve publishes |
| Town guides | town-guides.md | nightly | official sources | sourced guide drafts, noindex until approved | approval and his local picks |
| Chief of staff | morning-brief.md, nightly-upkeep.md | 5:47 AM; 2:13 AM | Sheet, mail | morning brief email to Chris; documents filed to Drive; social results from Metricool and Muse; tonight's lessons (up to 3 proposed rule changes) | approving lessons |
| Improver | weekly-review.md, design-round.md, researcher.md | Mon 9:13, Mon 10:43, Thu 1:17 PM | papercuts, edits, results, outside sources | up to 5 improvement proposals a week with tests, design mockups, one idea a week | Approve / Not quite / Skip |
| Engineer | engineer.md | Wed 1:23 PM, and every build session | papercuts, failures, ENGINEERING.md | code fixes, each with a test; the ship gate | anything clients or Chris would see |
| Tax season | tax-season.md | Feb 2 | past sellers | personal tax-season notes as drafts | sending |

## 6. Main flows, end to end
**A deal (our listing):** offer email → engine queues → inbox clerk logs the offer terms → Chris accepts → signed agreement arrives → clerk logs it
→ paperwork clerk checks every page; if a changed term lacks the other side's initials, it stops ("mutual not confirmed") → otherwise pushes Chris,
drafts the title packet, sets seller dates, hands the TC "first 30 minutes" and the auditor a check → TC builds deadline rows, drafts the clients'
congratulations (with a wire-safety line), tracks earnest money → each new email: clerk logs it and any clock it starts (35R, 22A, 22D) → TC drafts
the reply or a decision row → Chris taps → milestones update the seller timeline and portal the same shift → nightly auditor recounts everything
and screens drafts → settlement statement checked line by line → closing → deal history row, settlement statement saved to the sellers' portal.

**A listing launch:** photos delivered → sellers get a photo preview draft first → facts verified (larger square footage rule) → page, pieces,
portal, social set built → Chris approves → MLS number → public.

**Improvement loop:** every job files papercuts and saves Chris's edits → nightly lessons (up to 3) and the weekly review (up to 5) propose changes
with a test replay → Chris approves in the Office → applied at once → the next review measures whether it helped. Locked rules never loosen.

## 7. Quality and safety
- Tests: Desk logic (45), copy rules, page open check, engine mail matching, answer-page checks, and saved real cases for each job in
  `source/playbooks/tests/` (including eight planted past misses the auditor must catch).
- The ship gate (`source/office/ship.sh`) refuses to ship on any failure. Independent reviews before big changes. `source/ENGINEERING.md` logs every
  break and the test that now guards it.
- Chris's past costly misses, now on the auditor's watch list: wrong commission or a missed decimal, a late inspection response, an inspection report
  sent, private seller details told to the other side, missed initials, wrong numbers on settlement statements.

## 8. Known gaps and open questions (honest list)
- The engine marks a listing under contract as soon as an offer is marked accepted, even if paperwork later says mutual acceptance isn't
  confirmed (filed for the engineer).
- `ship.sh` writes the built Office before its last checks run; a failed gate leaves changed files behind (filed).
- Search Console isn't connected yet; the growth job measures with live searches until it is.
- The playbooks total about 24,500 words. The TC side is about 6,500 across three files, down from 7,700 in one, but the new auditor, growth,
  engineer and chief-of-staff files added about 5,500. The longest: tc.md (3,100), listing-marketing.md (2,000), inbox-clerk.md (1,900).
- Each recurring task re-reads CLAUDE.md, the locked rules and its playbook on every run; usage grows with rulebook length.
- Deal mail latency is up to ~45 minutes (engine 15 + shifts every 30).
- Everything depends on one Google Sheet with about 60 tabs and column-position conventions; a renamed column breaks readers silently.

## 9. Where a reviewer could help simplify (my own candidates, not decisions)
1. **Shorter rulebooks:** move repeated rules (voice, addresses, inspection reports, quiet hours) to one shared file each job reads, and cut each
   playbook to its Must do list plus the steps only it does. Target: under 1,000 words a playbook.
2. **Merge low-volume jobs:** seller answers into the TC; town guides into growth; tax season into the chief of staff.
3. **Fewer approval surfaces:** Needs you shows TC drafts, check-ins, decisions, marketing changes, social sets, improvement rows and lessons. One
   unified approval card type would be simpler to build, test and sell.
4. **The Sheet as a database:** a typed store (headers checked on every write) or a real database would remove a class of silent errors before
   other agents use it.
5. **The three Office copies** (claude.ai, homes, office repo) could become one deployed app with a private config, removing the copy-and-publish step.
6. **Event-driven start:** if the platform allows a webhook to start a task, the engine could start the inbox clerk the moment deal mail lands
   instead of waiting for the next half-hour slot.

## 10. Where to read more
`CLAUDE.md` → `source/playbooks/README.md` → `source/playbooks/dispatch.md` → each playbook → `source/README.md` (build steps) →
`DEVELOPERS.md` (a reviewer's walkthrough) → `source/ENGINEERING.md`. This is a public repo: please send notes to Chris rather than changing anything.
