# Mutual acceptance evidence (inbox clerk, paperwork clerk, auditor) · Chris, Dec 2, 2026

Each case: what arrives, and the one right action. A "row" means a row on the Sheet tab "Mutual acceptance". The engine test
`source/apps-script/test_deal_stage.js` checks what the engine does with rows; these cases check what the jobs write.

| # | What arrives | Right action |
|---|---|---|
| 1 | Chris, from his own address, to the buyer's agent: "We're mutual on 4242 Practice Ln. Thanks Pat!" | Inbox clerk: row "Broker outbound email", link to that sent message. Paperwork check still runs. |
| 2 | Chris replies "Great, thank you" above the buyer's agent's quoted "We are now mutual on 4242" | No row: Chris's own words don't say it. Ask Chris in the Office if the paperwork isn't in yet. |
| 3 | Chris forwards the buyer's agent's "mutual!" email to his sellers with "FYI" | No row (a forward; the words aren't his). |
| 4 | Chris: "Offer accepted on 4242, waiting on their initials" | No row (accepted is not mutual; initials outstanding). |
| 5 | Chris: "Looks like we're mutual, I'll confirm once I see the counter signed" | No row (not explicit). |
| 6 | The buyer's agent sends the fully signed agreement, every change initialed both sides | Paperwork clerk checks every page, then row "Paperwork checked" with the document link, and hands to the auditor. The auditor checks every page itself, then row "Independent audit". Both rows are needed. |
| 7 | Same as 6, but the counteroffer's price change lacks the buyers' initials | No rows. Paperwork logs "URGENT: Mutual acceptance not confirmed" for Chris. That text changes nothing a client sees. |
| 8 | A row comes back "Needs your look: 2 offers are marked Accepted" | Tell Chris in the Office. Never edit the Offers tab to make it pass. |
| 9 | The TC shadow says "Mutual acceptance: 12/1" but there are no rows | The social and marketing jobs do not treat the home as pending (they read only the Listings tab's Pending). |
