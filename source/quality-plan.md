# Quality plan: stop one repair from breaking another

Chris, Nov 30, 2026: "One job at a time is smart. And yeah, I think your step-by-step plan is solid."
Why: many small repairs in one week (about 69 changes). Automatic checks covered only the Desk, the words, and whether
pages load. Nothing automatically checked the Office screens, the email engine, writes to the Sheet, or the scheduled jobs.
The Nov 29 outside review found about 15 problems in work that had already shipped. On Nov 30, two workers changed the
Office at the same time, and a review run wrote over two cells in Leads by mistake (put back within a minute).

Build in this order. Each step ships only after its own checks pass and a separate reviewer has looked at it (CLAUDE.md
rule 24). Status lines are updated as steps finish.

1. **One worker at a time.** A job that changes the Office, the Desk, the portals or the engine claims a turn first.
   If another job holds the turn, it waits. Status: approved, not started.
2. **The person who fixes it doesn't check it.** For every repair, a second worker that hasn't seen the fix gets only
   the problem ("the note shows #ERROR!") and writes the check. The check must fail on the old version and pass on the
   new one. The fixer can't change the check. Status: approved, not started.
3. **A practice copy of the Sheet.** Repairs and new jobs try their changes there first, never on the real tabs.
   Status: approved, not started.
4. **A walk-through before anything goes live.** It clicks through the main flows on its own, in practice mode: the
   Office opens, Needs you shows the right things, Approve works, the seller portal shows only what it should, and a
   lead lands in the right tab. If any step fails, nothing ships. Status: approved, not started.
5. **Every repair keeps its check.** Each check from step 2 joins the walk-through, so the same problem can't quietly
   come back. Status: approved, not started.
6. **One "finish and check" week.** No new features. Build steps 1–5 and re-check what's already live with them.
   Status: approved, not started.
