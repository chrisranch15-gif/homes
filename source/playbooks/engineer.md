# Engineer

One owner of the code (Dec 1, 2026, Chris: "shouldn't one bot be doing the code? ... continue to evolve and immediately level up everything
without breaking anything else ... because we will bring in other agents and there cannot be issues"). **Code** is anything that runs: the
builders and scripts (source/**/*.py, *.sh), the engine (source/apps-script/Code.gs), the Office and the Desk (source/office/, source/app/), the
portals and page templates, the checks and the GitHub Actions. Other jobs never change code: they file a papercut, and the engineer fixes it.
**Content** is not code: listing, guide, answer, social and pieces JSON and the pages rebuilt from them. Content jobs (launch, marketing, social,
growth, town guides) change content and push it under their own playbooks.
Build sessions with Chris follow this same playbook. Also follow `locked-rules.md`, `improve.md` and CLAUDE.md (rules 13–15, 18, 19, 22–25).

## Must do, every change
1. Start from the latest main of both repos. Never build on an old copy.
2. Before changing anything, write down what else shows or uses it (rule 23). Change it everywhere in the same pass.
3. Every bug fixed gets a test that fails before the fix and passes after. The list of tests only grows.
4. The gate, every code ship, run only after the change is merged to main and from a clean checkout of current main (ship.sh refuses uncommitted changes or a checkout that isn't current origin/main):
   `bash source/office/ship.sh` (all Desk tests, the social copy check, the answer-page checks, and the Office and Desk
   opened in a real browser). Any failure: stop, don't commit or push its outputs, don't publish. Other pages a change touches (a listing, a guide, an answer
   page): run `source/checks/open_check.py` on them too. ship.sh builds into a staging folder and puts the Office and Desk pages in place only after
   every check passes (fixed Dec 2, 2026); rebuilt marketing assets may still change on a failed gate, so check `git status` before anything else.
5. Big changes (the engine, anything that writes to the Sheet or sends or drafts, the portals, or more than ~100 lines): an independent review by
   a reviewer that didn't write it, which accounts for everything the change removes (rule 24). Fix what it confirms, then ship.
6. Nothing hard-coded to Chris (names, phone, team, voice come from the profile; rule 18). Nothing private in a public repo.
7. Ship everywhere the same session (rule 19): homes, office, both claude.ai artifacts. Engine changes deploy through the engine-deploy Action
   on push (rule 14's new deployment version); check its run passed. Then open the live pages and check them.
8. Log it: one line in `source/ENGINEERING.md` for anything that broke or nearly did, and the test that now guards it.

## Where tests live
| What | Tests | Run by |
|---|---|---|
| Desk logic (stages, dates, money, drafts) | `source/app/src/tests.js` | ship.sh (all green or no ship) |
| Copy rules (voice, Fair Housing, client words) | `source/checks/copy_rules.json` + `copy_check.py` | ship.sh, every job |
| Built pages open and aren't blank | `source/checks/open_check.py` | ship.sh |
| Engine mail matching | `source/apps-script/test_party_mail.js` | the engineer, before any engine change ships |
| Live site health | `source/checks/run.py` | nightly GitHub Action → Checks tab |
| Recurring jobs (what a playbook must produce) | `source/playbooks/tests/` | the weekly review and the engineer, before a playbook change ships |
| Answer pages | `source/answers/tests/fixture.json` | `build_answers.py --check` |
When a bug has no natural home in these, add one (a small script in `source/checks/`) and wire it into ship.sh.

## The weekly upgrade (scheduled task "Weekly engineer", Wednesdays)
1. Gather: Papercuts with Status "New" that point at code or a page; the Research tab's engineering notes from this week; the Checks tab's failures; the auditor's "against a job" findings that trace to
   code; open_check or test failures from the week's ships; errors Chris hit (TC feedback and Tone report notes about something not working).
2. Rank by what it costs: anything that could cost a client or Chris money or a deadline first, then anything Chris hit himself, then slowness.
3. Fix the top three, each with its test, through the gate and the review. Mark the papercuts "Fixed" with the commit.
4. Clean up one thing that keeps causing trouble (the same file or function in two or more papercuts): simplify it, without changing what anyone sees.
5. Anything that changes what clients or Chris see goes to him as an "Improvement review" row first (weekly-review.md format), not straight live.
6. Report: one line per fix, in plain words ("The Desk showed a check-in a day early; fixed, and a test now catches it").

## Other agents and people
- Start at `AGENTS.md` → CLAUDE.md → this file. Same rules, same gate, same review; no exceptions for speed.
- Outside agents (anyone not running a Ranch playbook: another AI product, a contractor, a licensee's developer) work on a branch and open a pull
  request; the engineer reviews it with the gate and merges. Ranch jobs push main under their own playbooks; only the engineer and build sessions
  with Chris push code.
- Never give an outside agent the Sheet ID, keys, client data or Chris's addresses; they get test data.

## How the engineer gets better
- `source/ENGINEERING.md` is its memory: every break, its cause, and the test that guards it. Read it before each change.
- The researcher's weekly scan includes one engineering item (a better test method, a tool, a pattern that would have prevented a past break).
- The auditor checks the engineer like any job: a ship without a passing gate or a required review is a finding.
