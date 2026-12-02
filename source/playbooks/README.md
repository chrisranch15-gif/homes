# Playbooks: how the Ranch system's agents work, and how they get better

Every recurring agent job reads its instructions from a file in this folder, not from text hidden in a
scheduled task. A scheduled task's own prompt is only: "set up, read CLAUDE.md, locked-rules.md and
improve.md, then follow playbooks/<job>.md", plus a few PRIVATE VALUES (addresses that must never be in
this repo). That way every instruction has a history, a review, and one place to change.

| Job | Playbook | Runs |
|---|---|---|
| Inbox clerk: reads every deal email and document, logs it, hands off | `inbox-clerk.md` | hourly check + urgent watch (deal mail read within ~30 min) |
| Paperwork clerk: every page signed and initialed, mutual packet, seller dates | `paperwork.md` | on hand-off from the inbox clerk |
| Transaction coordinator: deadlines, drafts, seller updates (shadow mode) | `tc.md` | on hand-off, deadline checks 8 AM / noon / 4 PM |
| Auditor: independent second check of every deal, draft and settlement statement | `auditor.md` | nightly 3:13 AM, and right away on money documents |
| Listing launch | `listing-launch.md` | when photos arrive |
| Listing marketing: pending packages, changes, upgrades, settlement statements | `listing-marketing.md` | on demand |
| Social posts for listing moments | `social-posts.md` | on demand |
| Seller questions ("Ask Chris" in the portal) | `seller-answers.md` | on demand, 8 AM–8 PM |
| Growth: answer pages | `growth-answers.md` | weekdays, one page a day |
| Chief of staff: morning brief | `morning-brief.md` | daily 5:47 AM |
| Chief of staff: nightly upkeep (documents, social results, tonight's lessons) | `nightly-upkeep.md` | nightly 2:13 AM |
| Engineer: the only job that changes code | `engineer.md` | Wednesdays, and every build session |
| Weekly improvement review | `weekly-review.md` | Mondays |
| Researcher | `researcher.md` | weekly, Thursdays |
| Weekly design round | `design-round.md` | Mondays |
| Pages and answer engines (AEO) | `pages-aeo.md` | inside the weekly scan |
| Tax-season notes | `tax-season.md` | Feb 2 every year |
| Nightly town-guide drafts | `town-guides.md` | nightly |

Every rulebook starts with a short **Must do** list. The auditor checks each run against it.

Every marketing job first reads the marketing brain: `source/marketing/brain/brain.md` (strategy) and its README (how Chris teaches it).

Every job also follows:
- `locked-rules.md`: rules no job and no review may loosen. Only Chris changes them, in his own words.
- `improve.md`: how every job files papercuts, logs Chris's edits, runs the copy checker, keeps quiet hours.

## The loop

1. Jobs do the work and file **papercuts** (Sheet tab "Papercuts") whenever something gets in their way.
2. Chris's **edits** (caption changes before Approve, rewrites of drafts before sending) are saved in "Edits".
3. **Results** come in: post engagement (Metricool), leads and visits, design usage, seller questions and check-ins, deal history.
4. The **weekly review** (`weekly-review.md`) reads all of it and proposes at most 5 changes to these playbooks,
   to `source/voice.md`, or to the portal's "get ahead" notes, in plain words with a real example.
5. Chris taps **Approve / Not quite / I don't understand / Skip** in the Office. Approved changes are tested
   against saved examples (`tests/`) and committed here, with one-tap Undo. The next review reports whether they helped.

Nothing in this loop ever loosens a locked rule, sends anything on its own, or stores client contact details.

## How jobs start (Nov 26, 2026)
One scheduled task, "Ranch hourly check", runs `dispatch.md`, one job per shift (Dec 1, 2026). The Google engine watches for free every 15 minutes and
writes a row to the Sheet's **To do** tab when something happens (photos in, mutual acceptance, a new deal email, a seller
question, a marketing change, a listing going pending or sold). The hourly check reads that tab first and stops at once if
it's empty. Office and Desk taps add a row and start it right away. The old per-job hourly tasks are paused.
Weekly and monthly tasks (weekly review, design round, researcher, town guides, tax notes) still run on their own.
