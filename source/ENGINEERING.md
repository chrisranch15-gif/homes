# Engineering log

What broke (or nearly did), why, and what now guards it. The engineer reads this before every change (source/playbooks/engineer.md).
Newest first. Plain words; no client details.

| Date | What broke | Why | What guards it now |
|---|---|---|---|
| 2026-12-02 | A ship would have moved five social sets' "made" time to a day later with no change to their words | build_assets.py read it from git history, which was rewritten | An unchanged set keeps its time (social_made.py; test_social_made.py in ship.sh) |
| 2026-12-02 | A failed ship gate left built Office files in the repos | ship.sh wrote the pages before its last checks | ship.sh builds into a staging folder and copies only after every check (test_ship_order.py; tried with a broken page: nothing changed) |
| 2026-12-02 | Printed info sheets (upgrades, costs) had no brokerage name | The shared sheet footer left it out | Footer names the brokerage; test_print_pieces.py checks every look |
| 2026-12-01 | The engine's party-mail test failed | Two helpers were added to the engine without updating its test | Test updated; engineer.md lists it, and it runs before any engine ship |
| 2026-12-01 | The portals showed "code didn't match" | The engine's Sheet setting pointed at a new empty Sheet after a brief outage | Engine retries and never swaps in an empty Sheet; errors show "maintenance" and keep the code (5d042bd, bba660d) |
| 2026-12-01 | The Office came up blank | An edit cut out working code (photo day, buyers, lead source) by mistake | ship.sh opens every built page in a real browser; reviews account for every removed line (2ea6560, 1614c96, rule 24) |
| 2026-12-01 | A TC draft logged without its link couldn't be sent | The row was written before the draft's link was known | The Office shows a send path; the engine links it hourly by exact subject and recipients (d840593) |
| 2026-11-30 | A lender email bounced | An address copied from a search preview lost its dot | Addresses only from full headers; every send checks addresses against Chris's mail (locked-rules.md) |
| 2026-11-30 | A "story" to-do fired when the sellers wrote nothing | Blank answers joined with spaces counted as text | Story to-do only when real words are present (57e6625) |
