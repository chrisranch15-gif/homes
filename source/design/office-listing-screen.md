# The Office listing screen: one screen per listing (Dec 3, 2026)

Chris: "Put the property page, shareable gallery, private seller portal, and social and print assets together on the main
listing screen. Show what's ready and what's missing. Compare `deskView` with the older `listingSheet` reached through All
tools. Combine the shared code, keep unique actions accessible, and retire the old screen only when each remaining action
has a tested home."

Where: `source/office/index.html`. Main listing screen: `deskView(a)`. Old screen: `listingSheet(a)` (opened by the
"All tools" link, `data-act="listingold"`). Tests: `source/checks/test_office_logic.js` sections 5 and 6.

## 1. Inventory: every action on the two screens

| Action (what Chris taps) | `data-act` / link | deskView (main) | listingSheet (old) | Now |
|---|---|---|---|---|
| Stage pills, day on market | (display) | yes | status line only | deskView |
| Ask the TC | `asktc` | yes (contract, closed) | no | deskView |
| Waiting on you (Up next cards for this home) | `upCard` acts | yes | yes ("For you") | shared: same `upNext` + `upCard` |
| Next dates (TC shadow) | (display) | yes (contract) | no | deskView |
| Deal contacts | `dcSection` acts | yes (contract, closed) | no | deskView |
| Seller portal shown as set up | checklist "Seller portal · Code" | yes | "Seller portal · names · Code" link | deskView checklist + **Listing kit** |
| Open title | `title` | yes, until title is opened | yes, before launch | deskView checklist, plus "More for this listing" while Getting ready |
| Mark title reviewed | `titlerev` | yes | no | deskView |
| Order photos / Tell the sellers about the shoot | `shoot`, `phototell` | yes | yes (before launch) | deskView checklist, plus Order photos in "More" while Getting ready |
| Launch | `launch` | yes (Getting ready, until the launch is built) | yes (until live) | deskView checklist, plus "More" while Getting ready |
| Just-listed / under-contract posts: Review | `socopen` | yes | yes (See them) | shared: `deskSocial` |
| Create social posts | `socfresh` | yes | yes | shared: `deskSocial`; the handler now redraws deskView (it used to jump to the old screen) |
| Zillow & Redfin numbers | `portals` | yes, until the first entry | yes, any time live | deskView checklist, plus "More" while live (so it can be updated again) |
| Open house feedback | `feedback` | yes | yes | deskView |
| Open house sign-in signs | sign PDF links | yes (Open houses) | yes | deskView (same URLs) |
| Schedule / cancel an open house | `ohadd`, `ohcancel` | yes | no | deskView |
| Offers (compare, accepted) | `offers` | contract stage only | yes, any stage | **moved**: "More for this listing" whenever there are offers |
| Seller questions for Chris | `data-imp="questions"` | no | yes | **moved**: "More for this listing" when there are some |
| Seller checklist & home facts | `prep` | no | yes (before launch) | **moved**: "More for this listing" |
| Market stats for the sellers | `market` | no | yes (live) | **moved**: "More for this listing" |
| Deal documents | `files` | contract stage only | yes (live, pending) | **moved**: "More for this listing", every stage |
| Where they came from | `src` | yes (closed) | no | deskView |
| Close date | `deal` | yes | no | deskView |
| Public page link | `l.page` | yes ("Public page") | yes | **Listing kit** (same URL, same label) |
| Seller portal link | `homes.ranchpnw.com/sellers#code=<code>` | yes | yes | **Listing kit** (same URL) |
| New portal code | `newcode` | yes | no | **Listing kit**, portal row (unchanged two-tap confirm) |
| Marketing studio (the full Desk) | `l.desk`, else `DESK_19917` for 19917 | yes | yes ("The Desk") | **Listing kit**, files row (same URL, same 19917 fallback) |
| What changed this week | `whatChanged` | yes | yes | shared |
| Remove listing… | `rmask` | yes | yes | deskView |
| All tools | `listingold` | yes | — | **removed** (nothing left that only it had) |

## 2. What was combined or removed

| Change | Before | After |
|---|---|---|
| Listing kit block (new) | Links scattered at the bottom of deskView ("Public page", "Seller portal", "New portal code", "Marketing studio") | One "Listing kit · N of 4 ready" block: Property page, Shareable gallery, Private seller portal, Social & print files, each Ready or Missing with a plain reason and its link |
| `listingKit(l, k, looks)` (new, pure) | — | Decides Ready/Missing and the reason for the four pieces; tested on its own |
| `filesFor(a)` + `LISTING_FILES` (new, read only) | The Office could not see which files a listing has | `inject_sites.py` fills `LISTING_FILES` from the repo at build time: `<key>.html`, `preview_token` in `source/listings/<key>.json` (and its published `preview/` file), `marketing/<key>/pieces.json` look and the files in `marketing/<key>/<look>/` |
| `moreTools(c)` (new, pure) | Offers, seller questions, seller checklist, market stats, deal documents lived only on listingSheet (or one stage); launch, order photos, open title and Zillow numbers vanished from deskView once their checklist step was done | One list on deskView under "More for this listing", by stage |
| Social block | `deskSocial` and a copy of it inside listingSheet | `deskSocial` only |
| Places row on deskView | `places` | removed; its four links moved into the kit with the same URLs |
| `listingSheet(a)` | Old screen (~35 lines) | **Removed.** Every action has a home on deskView and a test (section 6 renders deskView and finds each one) |
| `listingold` handler and "All tools" link | Opened the old screen | **Removed** |
| `socfresh` handler | Redrew listingSheet after "Create social posts" (even from deskView) | Redraws deskView |

Not changed: how anything is saved (no new writes, no new Sheet columns), every URL (public page, seller portal, sign PDFs,
`DESK_19917` and the `l.desk || 19917` fallback), and who sees the portal code (only Chris's own Office, as before; the kit's
reason line says "Code set" and does not repeat it).

Ready means:
- Property page: the Listings row has a page link, or `<key>.html` is built in this repo.
- Shareable gallery: the listing file has `preview_token` and `preview/<key>-<token>.html` is published. A token with no page says so.
- Private seller portal: the Listings row has a portal code. (Whether the Sellers row's Access is On is not loaded by the
  Office's listing screen, so the kit doesn't claim it.)
- Social & print files: `marketing/<key>/<look>/` (and its `social-<moment>/` sets) holds pieces for the look picked at launch
  (`marketing/<key>/pieces.json`; with no pieces.json, the first of editorial, arch, heritage that has pieces).
- The listing must match by its whole address (`hk`), so another home with the same street number never borrows its files.
- Gallery and files are as of the last Office build (`ship.sh`), like the Sites gallery and social sets; the kit says so.

Note: `LISTING_FILES` names the published gallery file, and the public Office copy (homes.ranchpnw.com/office) carries it.
Those tokens are already public in `source/listings/<key>.json` and `preview/` in this public repo (allowed by
`private_paths.py`), so this adds no new exposure, but if galleries ever become private, drop `preview` from the injected data.

## 3. What still needs the Claude-hosted Office

The web Office (office.ranchpnw.com, homes.ranchpnw.com/office) reaches the Sheet, Gmail and Calendar through the engine
(`op: 'tool'` → `officeCall_` in `Code.gs`). These still work only in the claude.ai copy, so they can't move to a phone
version yet:

| Feature | Why it needs claude.ai | In the web Office today |
|---|---|---|
| Scheduled social posts (Metricool) | Metricool is a claude.ai connector; the engine has no Metricool route | Refused: "Metricool opens from its own app." Posts waiting for OK show from the built `SOCIAL` data; "Approve in Claude" opens the claude.ai copy |
| Start jobs now (Launch, Create social posts, social after seller dates, TC asks) | `queueJob` / `fireNow` call the Claude Code Remote connector (`fire_trigger`) | The "To do" row is still written, so the hourly run picks it up; the immediate start fails quietly |
| AI features: Tell Ranch, offer terms from an email, market stats extraction, inbox summaries | `caps.sample` is Claude itself in claude.ai | Works only when the engine has its own AI key (`p.ai`); otherwise "Needs Claude — open Ranch on claude.ai" |
| Gmail signature on drafts and sends | The connector adds it | The engine sends without it ("Add your sign-off in the message") |
| Sellers' email prefilled on "Tell the sellers" (photo day) | Read straight from `Sellers!I` only in the claude.ai copy | The To field starts empty; Chris types it (the engine sets the portal countdown when Rainier books or moves the shoot; from the Office it is written only when Chris taps Send, Save to drafts or Set photo day, never on open) |
| Saved Desk work for any listing other than 19917 | The full Desk (`DESK_19917`) is one listing's claude.ai artifact; other listings need `l.desk` | Unchanged; the Desk can't yet open a listing by its permanent ID and keep its saved work |

Recommendation: a primary phone version is fine for the listing screen (everything on it reads the Sheet and built files,
and its taps go through the engine), but not yet for social scheduling, immediate job starts, or AI features until the
engine has Metricool and dispatch routes and an AI key, and not as the Desk until the Desk opens listings by permanent ID.
