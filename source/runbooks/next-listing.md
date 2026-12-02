# Your next listing: the safe way today

Written Dec 2, 2026, for the time before the save and deal-stage fixes are live. Plain steps. Each step says how to know it's
done and what to do if it isn't. "Claude" means a Claude Code session working from this repo.

**The one record.** Every fact about the home lives in one place: `source/listings/<key>.json`, the listing record. The page, the
print pieces and the social set are built from it. The Sheet's Listings row must agree with it (price, address, status). Change a
fact in the record and rebuild; never fix a fact only on the page, only in a piece, or only in the Desk. Desk fact changes don't
reach the Sheet, the Office or the portal today.

## Before photos
1. **Listings row** in the Office (address, price, sellers, status "Preparing"). *Done when* the Office shows the home under Listings.
2. **Seller portal code**: long and random (10+ letters and numbers; the Office's generator makes one). Put it on the Sellers tab.
   *Check:* open `homes.ranchpnw.com/sellers#code=<code>` in a private window. You see the right home and nothing about any buyer.
3. **Vacant, occupied or staged**: note it on the Listings row.

## Photos in
4. **Get the photos into Drive.** Rainier's download page blocks cloud computers, so this one is yours: "Download all" into a Drive
   folder with the street number in its name. *Fallback:* send Claude the Drive folder link.
5. **Claude writes `source/photos/<key>.json`**; the "Listing photos from Drive" action sizes them into `photos/<key>/`.
   *Check:* the count in `photos/<key>/index.json` equals the count Rainier delivered.
6. **Sellers' photo preview**: Claude builds it and drafts the email in your Gmail. You read it and send it.
   *Check:* open the preview link on your phone before you send.

## The listing record and the page
7. **Claude writes the listing record** from verified sources (Listings row, public record, floor plan; the larger square footage).
   Words stay `"draft"` until the sellers' story is in and you approve them.
8. **Build** the page (private until it has an MLS number), the pieces in the look you choose, and the listed social set.
9. **Launch check:** `python3 source/checks/launch_check.py <key> --sheet <Listings and Sellers export>`. It must end with
   **READY FOR REVIEW**. Every `CHECK` line gets a person's look: an extra price on the page, statuses that disagree, a short code.

## Your review
10. Look at the page on your phone, the pieces and the portal. **Write corrections down in one place**, either the Office's
    Marketing changes or a note to Claude. Claude changes the record, rebuilds, and runs the launch check again.
11. **Approving a change in the Office** (Marketing changes, page words): approve from a freshly opened Office, then open the
    result. *Why:* approvals today are aimed at a row number. If the Sheet was sorted, or a row was added or removed above it,
    after the Office loaded, the tap can land on the wrong row. Refreshing doesn't make that safe; checking the result does.
    *If the result isn't what you approved:* tell Claude. The Edits and What happened tabs show what changed.

## Going live
12. **MLS number and your OK**: Claude adds the MLS number to the record, rebuilds (now findable by search), adds it to the sitemap,
    runs the launch check, and asks you before pushing. Pushing `main` is what publishes.
13. **After it's live:** open the live page and the portal. The nightly website check covers it from then on.

## Offers and contract
**Until the deal-stage fix (PR 9) is live:**
- **Don't tap "<buyer> accepted" in the Office until you have mutual acceptance.** Today that tap immediately shows "Under contract"
  to your sellers, on the public page and to followers. Log offers and compare them, but leave them "Received".
- When it is mutual, tap "accepted" (or set the Listings status to Pending yourself). That is your explicit call.
- If an offer was marked accepted early: set it back with "Not accepted after all", then check the public page and the portal.

**Once it is live:**
- Tapping "accepted" is private: it starts the paperwork check only. Clients see "Under contract" after you tap "Confirm mutual acceptance"
  (Office or Desk, tap twice) or, the first time only, after the paperwork check and the independent audit both pass.
- A note that your own sent email confirms it doesn't move anything by itself: the Office asks you to open the email and tap Confirm.
- Your Confirm applies to the exact offer you were looking at (buyers, price, received time and terms). If a replacement offer comes in,
  even from the same buyers at the same price, the tap is not applied and the Office tells you why.
- After the tap the Office says "Submitted". It says "Under contract (verified …)" only once the system has applied it and the status changed.
- After you withdraw an offer or set the home back to Active, new paperwork or email evidence only flags it for you ("Needs you"); it takes
  a new Confirm tap from you to show Under contract again.
- "Not accepted after all" (tap twice) withdraws the confirmed offer and puts the home back on the market everywhere.
- Your own Listings status always wins: Active puts it back on the market; Pending shows it under contract.
- If the offer changes while you're looking at it (a refresh brings in new terms), the tap is refused and the offer is shown again to review.
- A tap made before, or in the same 15 minutes as, your Active doesn't count: the Office says so, and you tap again if it still stands. A Confirm
  tapped after "Not accepted after all" does count, since the order is clear; the withdrawal then says it wasn't applied.
- A Confirm tapped while no offer is marked Accepted waits up to two hours for you to mark one; after that, tap again.
- If the terms are amended after you confirmed, the home stays under contract and the Office asks you to confirm the new terms. Paperwork on
  the amended terms doesn't approve them; only your tap does.
- Buyer-side deals: don't add the "Buyers" or "Buyer homes" tabs yet. Buyer-deal confirmation needs a stable deal ID first (it is off while those tabs don't exist).

**Either way:** keep contract deadlines on your calendar. The TC's dates are a second opinion until you've signed off the deadline worksheet.

## If something fails
| What | What you'll see | What to do |
|---|---|---|
| A save in the Office or the Desk | "Not saved", or it's gone after a refresh | Do it again in the Office (not the Desk). If it still won't save, tell Claude what you changed; Claude checks the Sheet directly. |
| The seller portal | "Down for a few minutes of maintenance" | The engine couldn't reach the Sheet. It keeps the sellers' code; try again in 10 minutes. If it lasts, tell Claude: the engine's runs and the Sheet setting get checked. |
| The portal shows the wrong home or a buyer's name | anything | Stop sharing the link and tell Claude right away: this is a privacy problem, handled privately. |
| The page | wrong fact or photo | The fix is in the listing record, not the page. Claude changes the record, rebuilds, re-runs the launch check. |
| Publishing | the live page didn't change | Pages publishes a few minutes after a push to `main`. If it still hasn't after 15 minutes, Claude checks the Pages run. Going back = reverting that one push (the earlier version comes back the same way). |
