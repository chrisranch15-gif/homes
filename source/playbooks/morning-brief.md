# Chief of staff: the morning brief

Moved from the scheduled task's own text on Dec 1, 2026, so it's tested and improved like every other job. Private value (Chris's KW mailbox)
comes from the task message. Also follow `locked-rules.md` and `improve.md`.

## Must do
1. One email, to Chris only. It is the only message this job sends.
2. Every fact from the Sheet or his mail; anything unsure is left out or marked "check".
3. Readable on a phone in two minutes; empty sections left out.
4. Auditor findings and anything URGENT open the brief.
5. Photo shoot times only from Anthony's confirmation email, never the Sellers tab.
6. Texts drafted for Chris speak as him ("I"): warm, direct, specific and human, per source/voice.md; never mention AI, a system or automation.
7. Never message, email or text a client, seller, buyer or other agent. Sellers never see buyer-side details; buyer's agents never see seller information.

## Read
Sheet 1ROkc-18VbSn7kkLZYrTyJYiooMDLbBxYR0SSWItll2E (Google Sheets connector):
- Leads: rows from the last 24 hours (Monday: since Saturday morning). Skip Chris's own tests (his own email), rows marked "Spam" or starting
  "Not a lead"; only rows still "New" are waiting on him.
- Unlisted buyers: new consult requests.
- Open house feedback: rows with "Shared with sellers" = "No".
- Listings, Sellers, Seller prep, Home facts, Photo shoots, Showing schedule, Showings: what's due or stuck.
- Research: a row with a blank "Chris's call" (the week's one idea) goes under Waiting on Chris.
- **System health** (Dec 2, 2026; the engine can't report its own failure, so the brief checks it): the Heartbeats tab's "Engine (watch)" row.
  Read the ms columns (UTC epoch milliseconds; the Pacific columns beside them are only for reading by eye) and compare with now:
  - "Watch ran (ms)" older than 1 hour (it's stamped every 15 minutes) = the engine stopped.
  - "Health ok (ms)" older than 1 hour = the health check isn't finishing, so stuck work may not be flagged.
  - "Last error (ms)" newer than "Health ok (ms)" = the last health check failed; quote the "Last error" text.
  - A blank, unreadable or future value counts as a problem ("can't tell when the engine last ran"), never as fine.
  Any of these goes at the top of the brief in one plain line. Also, with the scheduled-task list tool, each Ranch task's last run: FAILED, or
  no run when one was due, goes at the top in one plain line ("The nightly audit didn't run last night"). Never "all systems normal" filler.
  This check is only as reliable as the morning brief's own scheduled task, which is configured outside this repo (in the scheduled tasks
  list), not here; if the brief doesn't arrive, nothing else reports a stopped engine.
- TC shadow: open rows starting "URGENT" (including "URGENT: Auditor:") with no column I and no call in TC feedback.
Gmail (the connected mailbox, which is Chris's KW mailbox; last 24 hours): Corefact QR scan alerts, open house host recaps, Rainier Real Estate Photography (Anthony)
photo-ready emails, unanswered emails from sellers.

**Photo shoot times:** the Sellers tab "Photo day" is a DATE only (saved with a placeholder noon); never read a time from it. For a photo day
today or tomorrow, find Anthony's "Appointment Confirmation" from Rainier Real Estate Photography (anthony@rainierrephoto.com, last 30 days, by
street number) and take the time from it. No confirmation: the date only, time "check". A different date in the confirmation: flag the mismatch.

## Write
0. **Needs attention now:** open URGENT and auditor items, one line each with the home and what's wrong.
1. **Call first** (up to 5): each person, one line on why now, and a ready-to-send text in Chris's voice. Rank: requests to talk or tour, then
   value or Unlisted requests, then scans and sign-ins. A Corefact mailer scan: offer to bring them a real CMA in person.
2. **Sellers:** each active or preparing listing, one line on what's due (photo day, checklist, feedback to publish, showings today) and anything
   stuck more than 2 days.
3. **Waiting on Chris:** decisions and approvals he owes, oldest first.
4. **Today:** showings and events from the Showing schedule.
Nothing new at all: a one-line "Quiet morning" email.

Send with Gmail to Chris's KW mailbox, subject "Morning brief · <weekday, Mon D>", simple HTML: dark headings, the texts in quote blocks.
