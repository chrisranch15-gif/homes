# Quiet monitoring (design; nothing live has changed)

Goal (Chris, Dec 2, 2026): an empty check makes no noise at all; real work gets done; a missed or stalled run is caught by something
outside what failed; Chris hears about each real incident once, and again only if it gets worse.

## What happens today (measured Dec 2)
- "Ranch hourly check" (:19, 7 AM–8 PM) and "Ranch urgent watch" (:49, 7 AM–9:49 PM) each start a new AI session, read the To do tab
  and usually answer "Quiet." A sampled quiet run: about 92k tokens of instructions and tools, $0.34 at list price. Each run shows up in the
  Claude app as a new unread session, and both tasks have the run-finished phone notification turned on.
- The only check that the engine itself is alive lives inside the urgent-watch prompt, so it stops when that task stops.
- Office and Desk buttons that "start the job now" work only in the claude.ai copies. On office.ranchpnw.com the call fails and the error
  is silently ignored, so the job waits for the next hourly check.

## The design
| Layer | Does | Runs on | AI? |
|---|---|---|---|
| **Find work** | The engine's 15-minute pass (`watch_`) already writes a To do row only when something happened. Keep it. | Apps Script | No |
| **Start work** | Until a direct start is proven, the hourly check stays, but merged with the urgent watch into **one task every 30 minutes**, at the same 30-minute latency for deal mail, with half the runs. Its run-finished phone notification goes **off**; its "Quiet." runs then leave only the unread session behind. Urgent items still push from inside the run (the playbooks' explicit push step). | Claude scheduled task | Only when a row is waiting |
| **Direct start (to prove)** | The engine starts the AI job the moment it writes a waiting row, so no clock is needed: either the engine calls the task-start API with its own key (the key would sit in the engine's Script properties), or the web Office's "now" buttons go through the engine the same way. **Not demonstrated yet.** If proven, the scheduled check drops to a slow fallback (every few hours). | Apps Script | — |
| **Heartbeats** | The engine writes when each of its jobs last finished (`Heartbeats` tab, PR #5's idea) and serves a no-client-data health answer: last pass, oldest waiting To do row, failures. | Apps Script | No |
| **Dead-man check** | Something outside the engine and outside Claude reads that health answer every 30 minutes and raises an incident if the last pass is over 45 minutes old, the oldest waiting row is over 2 hours old in the day, or the health answer doesn't come. Candidate: a GitHub Action (free; independent of Google and Claude), whose failure GitHub reports to Chris. | GitHub Actions | No |
| **Incidents** | One record per problem (`Incidents` tab, or a private GitHub issue for engine-down). Opening it notifies once. Repeat checks only update "still happening, since …". Chris is notified again only if it escalates (an hour longer, a deal deadline now inside 24 hours, or a second system failing). It closes itself when the problem clears. | Apps Script and the Action | No |
| **Quiet hours** | Overnight, incidents are recorded silently and summarized at 8 AM, unless a deal deadline falls before 10 AM or the engine is down. | | |
| **Digest** | Successful routine work goes to the morning brief and the Office's activity list, never a push. | | AI writes the brief |

## Rehearse before asking for a live change
In the practice environment (`source/practice/`), with the engine stopped and started on purpose:
1. **Duplicate events:** the same deal email seen twice gives one To do row and one job run.
2. **Missed run:** the engine stops for 50 minutes; the dead-man check opens one incident, says so once, and closes it when the engine resumes.
3. **Stalled work:** a row stays "Doing" past 2 hours; it's handed back once, with one incident if it stalls again.
4. **Overnight:** an incident at 2 AM makes no push and appears in the 8 AM summary, unless a deadline is due before 10 AM.
5. **Flapping:** an engine that fails every other pass gives one incident, not one per pass.
6. **Quota:** the engine's mail quota runs out; an incident, no retry storm.

## Live changes this needs (each needs Chris's OK)
- Turn off the run-finished phone notification on the hourly and urgent tasks (reversible in a minute).
- Merge the two tasks into one every 30 minutes (reversible: re-enable the old pair).
- Delete the 8 tasks that have been disabled since Nov 26 (after a final read of each).
- Turn on the dead-man Action and the engine health answer (a merge to `main`, which deploys the engine).
