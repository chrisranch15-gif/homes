# Listing launch

## Must do
1. Photos in: the sellers' photo preview comes first, and it starts with Chris's tap (Photos are in Drive), built by the **preview** job below.
2. Every fact verified; square feet is the larger number; any other disagreement stays hidden and goes to Chris.
3. Vacant, occupied or staged recorded on the Listings row.
4. Page words stay "draft" (photos and facts only) until the sellers' story is in and Chris approves.
5. Build page, pieces, portal and the listed social set; look at every piece like a senior designer; ship.
6. Nothing public or indexed until it has an MLS number and Chris's OK. Never send or post.

Read `source/marketing/brain/brain.md` first. Also follow `locked-rules.md` and `improve.md`, and CLAUDE.md
(every fact verified, photos only of the home, credit Anthony Jones / Rainier Real Estate Photography, KW disclosure,
the agent is the hero, Chris's direct line only).

A listing launches **on its own as soon as its photos are in** (Photo shoots tab Status "Ready" or "Delivered", or photos
already in `photos/<key>/`); Chris doesn't need to tap anything (Chris, Nov 26, 2026: "Should I need to click launch
listing?" No). The engine puts a "launch" row on the To do tab when photos arrive, and the hourly check (dispatch.md) runs this playbook; the Office's Launch button starts it sooner. Chris, Nov 26, 2026: "Why not just start it." Start at once, do everything that
can be done, and leave clear notes in the Office for anything that's waiting on him.

## Each run
1. **Find launches to work on.** Listings tab rows with Status "Preparing" whose page isn't built yet (and any
   "Launch requested" row on the Marketing tab). If the Office's message names one, do it first. A listing whose photos
   aren't in yet just gets "waiting for photos" (step 3). Key = street number.
2. **Facts.** `source/listings/<key>.json` (see `source/listings/README.md`). If it doesn't exist, create it from what's
   verified: the Listings tab (address, city, price, sellers), public record (Realist, if a session can reach it),
   the photo shoot and the Launch notes. **Square feet: always use the larger number** when public record and the
   floor plan (or any two sources) disagree; no note, papercut or question needed (Chris, Nov 26, 2026: "We will use
   the larger square footage. As long as we source public record on the MLS listing, you do not need to worry about
   sourcing the public record or the square footage situation. Just make sure it's the larger one always.").
   If two sources disagree on anything else (price, beds), don't pick: keep the
   field hidden (e.g. `sqft_note`), file a papercut, and add a Needs-you row for Chris (Marketing tab: [now, address,
   "Launch: needs your answer", "<the question in one line>", ""]). Never invent a fact.
2b. **Vacant, occupied or staged** (Chris, Nov 25 and Dec 1, 2026). Record which on the Listings row's notes (and the stager and their
   pickup notice, if staged). It decides later steps: a vacant home's inspection email is a notice only, an occupied one is a to-do
   list for the sellers, and a staged home can't close early until the staging is out. If the record doesn't say, log it in the
   Marketing row for Chris to answer; never guess.
3. **Photos.** If `photos/<key>/` is missing, get them from the "Shoot photos" tab, or from the Photo shoots row's
   download page (column I, Rainier's delivery page: open it in a browser, use its "download all" link). When the
   delivered Drive photos are known, write `source/photos/<key>.json` (same shape as the others) and push: the "Listing photos from Drive"
   action downloads and sizes them. Wait for it (check photos/<key>/index.json after a few minutes). If photos aren't
   delivered yet, note "waiting for photos" and stop here for this listing.
3b. **The sellers' photo preview has its own job now** (Chris, Dec 3, 2026). It starts when Chris taps **Photos are in Drive** on the
   listing in the Office or the Desk, never by itself: the Office used to start it when a Photo shoots row said ready, and "Start it again"
   queued a second job (239 S 301st St, Dec 2–3). A launch run doesn't build it. If the listing has no "Photos folder" yet, add a Marketing
   row for Chris: [now, address, "Launch: needs your answer", "Link the photos folder on the listing, then tap Photos are in Drive", ""].
   The build itself is the **preview** job below.
4. **Write the page's words** (lede, features, groups, story, details) from the photos, verified facts and the sellers'
   own story (the "Home facts" tab: favorite thing, a day here, what only locals know), per the brain (the client is the
   hero; specific beats superlative; Fair Housing). The lede and story pass the story check (brain.md 6b): open with the
   life the home gives, never the spec sheet; the specs live in the facts grid below it. A page written only from public
   record and photos is a first draft, and it does not publish: set `"words": "draft"` in the listing file and the page shows photos
   and the facts grid only, no lede or story (Chris, Nov 30, 2026: the remarks "don't really get posted until her stuff
   gets done or until I actually do it myself"). When the sellers save their story, the engine adds a "rewrite the page
   words" to-do: write them from it, show Chris, and set `"words": "final"` only after he approves, or when he writes them
   himself. Same for the MLS marketing remarks: draft them for Chris; he posts them.
   Run the copy checker (`--kind print`) and `--story` on the lede.
5. **Build:** `python3 source/public-site/listing.py <key>` (a listing with no MLS number builds as a private preview:
   noindex, "Coming soon"), `python3 source/marketing/pieces.py <key> og`, add `source/marketing/pieces/<key>.json`
   if needed and `python3 source/marketing/pieces.py <key>` (all print and digital pieces in all three looks, with the
   look Chris chose at launch: Design usage tab "chosen at launch"), the seller portal (Sellers tab row with a code; the
   portal reads it), and the social "listed" set (social-posts.md; it may be fired as its own task). Look at every page
   and image you made like a senior designer before shipping.
6. **Ship** per CLAUDE.md rule 19 (ship.sh, push both repos, publish the Office and the Desk). Don't add the page to the
   public index, sitemap or llms.txt until it has an MLS number and Chris has approved it.
7. **Tell Chris in the Office:** Marketing tab row [now, address, "Launch ready for your review", "<what's ready>",
   "<preview link>"], set the Listings tab Status to "Ready for review", and set its Photo column (J) to the front
   photo's URL so the Office shows the home instead of a blank square. When Chris approves (Marketing tab or the
   Concierge), add the MLS number when he gives it, rebuild (it goes public and indexed), and set Status "Active".

Never post, send, email or publish anything public without Chris's OK. File papercuts for anything that slowed you down.
If nothing needs doing, end with "Quiet."

## Photo preview from Drive (the **preview** job)

Chris, Dec 3, 2026: one Drive folder per listing, one tap ("Photos are in Drive"), one job, **two outputs**:
- **The gallery**: a shareable, unlisted page at `homes.ranchpnw.com/preview/<key>-<token>.html` (noindex, not in the sitemap, no
  sign-in). It is made for the sellers to forward to family and friends, so anyone who receives the link can open and forward it.
- **The seller portal**: private. One Sellers row per listing with a strong random code; it opens only once its **Access** is On.

The tap only *prepares* both. Each step after it is Chris's, separately: he reviews the private copy, **publishes the gallery** (one
approval, recorded with his name and the time), **enables seller access** (another), and **sends the links** himself. Nothing goes to the
sellers from this job, ever, and nothing about it runs on a schedule except the engine's counting.

Automatic detection: Drive has no "upload finished" event. The engine polls the linked folder and *suggests* ("Photos look finished")
when the count stops changing; Chris's tap stays the trigger.

### The gallery template (Chris, Dec 3, 2026: the 239 gallery is the standard for every seller preview)
- **The front exterior opens it**: the hero, and photo 1 in the full-screen viewer (tapping the hero opens the viewer at 1). The default
  is the first photo of the group titled Front, Outside or Exterior; `preview.hero` in the listing file is Chris's override. Every other
  photo keeps its order.
- **Chris's signature image under the note** (`/brand/chris-ranch-signature-v2.png`, 190x63, alt "Chris"). It goes only on notes Chris
  approves as coming directly from him; never on agent-voice or system copy, and another agent's page never carries it (rule 18).
- **No floor plans, no floor-plan section and no floor-plan stat.** With plans, both show.
- Held-back photos (`preview.held`) are nowhere in it: not the hero, trio, rooms or viewer. `photo_preview.py` and `drive_preview.py`
  build it from the same code (`preview_page.py`), so a rebuild is the same page. Leave 13157's preview as it is (Chris: not rebuilt).

### What's allowed in `preview/` (source/checks/private_paths.py; ship.sh and Checks refuse anything else)
- Only `preview/<key>-<token>.html`, and only when `source/listings/<key>.json` has that `preview_token` **and** Chris's approval record
  `"gallery_approved": {"by": ..., "on": "YYYY-MM-DD"}` (written by `gallery_publish.py` when the approved job publishes).
- Never: `plan/` (launch plans and CMAs, always private), anything portal, CMA, deal, contract, settlement or seller-named, and no email
  address in a gallery page.

### Where things live (columns are found by their header, never by position)
- Listings: **Photos folder** (Drive folder id), **Floor plan required** (Yes/No), **Gallery** (the live link, written only once Live:
  the Office, the Desk and the sellers' "Your photos" card all read it there), **Portal code** (mirrors the Sellers code).
- **Preview jobs**: one row per key `preview|<home key>|<folder id>`: Key, Home, Folder, State, Reason, Queued, Updated, Tries, Photos,
  Floor plans, Other, Newest change, **Manifest**, **Review** (Chris's private review copy), Note, Floor plan required, Folder name,
  **Gallery** (the link it will have), **Included** (the exact photos Chris reviews), **Approved** ("<who> · <when>"), **Portal**,
  **Portal reason**, **Access approved**. State: Queued, Building, Ready (for review), Publishing (approved), Live, Blocked. Never add
  a row; only change the one that's there. Retry and a second tap re-queue the same row and keep the same token and review copy.
- **Sellers**: one row per home, found by Home. Code, Sellers, Home, Page, …, Emails, and **Access** (Off/On; the engine adds it after
  whatever columns Chris has, such as Phone, and keeps portals that already had a code On). A row with no code yet is not a portal: the
  engine gives it a code with Access Off. The sellers' names and emails come only from Chris, in the Office; without them the portal is
  "Blocked: Needs the sellers' names and emails". Phone is for Chris's eyes in the Office and the Desk; never in a seller or public view.
- To do: the job's one row, B "preview", E = the job key.

### Each run, for every To do row with B "preview" that's waiting
1. **Take it.** Find its Preview jobs row by Key (= To do column E). Work it only if State is **Queued** and Manifest isn't empty (an empty
   Manifest means the engine hasn't counted the folder yet: leave it). Note Tries. Set State "Building" and Updated to now.
2. **Check the folder didn't change since the tap.** List the folder and its subfolders with the Drive connector. If the number of files
   or the newest modified time differs from the Manifest: State "Blocked", Reason "The folder changed since your tap (N files then, M
   now). The upload may still be going". Can't open it: "Folder not found, or I don't have access to it". Mark the To do row Done with
   that line and stop for this job.
3. **Pull exactly the Manifest's photo and plan files** (never "other") into a new folder outside the repository. Nothing else from Drive.
4. **Build** outside the repository: `python3 source/public-site/drive_preview.py --listing source/listings/<key>.json --manifest
   manifest.json --files <that folder> --out <new folder> [--token <the token in the row's Gallery link>]`. It writes the gallery page,
   the review copy (review.html), the photos and build.json (count, included, held back, the live link). It refuses a folder inside the
   repository; a held-back photo that matches no file stops the build (privacy fails closed): never rename or drop a held entry to get
   past it. A build error: State "Blocked", Reason "Build error: <one plain line>".
5. **Publish the review copy privately**: review.html and its photos as a **private** claude.ai artifact; if the row's Review already
   has a link, publish to that same artifact. Never share it.
6. **Ready for review.** Read the row again. If Tries changed while you worked, write only Review and Gallery and leave it Queued.
   Otherwise: State "Ready", Review, Gallery (the link it will have), Included (build.json's list), Note "<n> held back for your OK"
   when any were held, Updated = now; mark the To do row Done ("Gallery ready for Chris's review: …"). Do **not** write the listing's
   Gallery cell, push anything, or open the portal.
7. **Publish, only when Chris approved.** For a row with State "Publishing" and Approved filled (Chris tapped Publish gallery twice in
   the Office or the Desk): rebuild from the same folder, then `python3 source/public-site/gallery_publish.py --build <out> --listing
   source/listings/<key>.json --by <who> --on <date> --reviewed '<the row's Included>'`. It refuses a token change, any held photo, and
   anything that differs from what Chris reviewed. Commit the page, photos and listing file to main, run `private_paths.py`, and push only
   if it passes. Then State "Live", the listing's **Gallery** cell = the live link, and the To do row Done ("Gallery live: <link>").
   No approval on the row: Blocked "No approval on the row. Tap Publish gallery again".

What Chris sees (the Office and the Desk read every state through `source/app/src/preview.js`): Gallery · Queued, Building, Ready for
review (the review copy and "What will be shared"), Approved, publishing, Live (the live link), or Blocked: <reason> with Retry; and
Seller portal · Queued, Blocked (with the names-and-emails form in the Office), Ready for review (the code), or Access on (the link with
its code). The approval buttons show only when it's Ready for review, and each asks for a second tap.

### The sellers' "photo preview" email (Chris, Dec 3, 2026: the standard for every listing)
Prepared with the gallery and the portal, worked out from the listing's own state (`email()` in preview.js), and shown to Chris in the
Office and the Desk for review. The system never sends it and never saves it as a draft; a second tap or a Retry can't make a second one.
Once the gallery is Live, "Open in my email" opens it in Chris's own email, where he picks the recipients and sends it himself (rule 1).

> Subject: Your home photos are in
>
> Hi {the sellers' first names},
>
> The photos are in, and they look great! I put together a preview so you can take a first look.
>
> [View your photo preview]({that listing's gallery link}#for={first names})
>
> I'll send you the full listing page when it's ready to share.
>
> {the agent's first name, from the profile (rule 18)}

Leave out photo-viewing instructions, requests for feedback and invitations to forward. A paragraph for one listing only (like 239's
photo-cleanup note) is not in the template: Chris adds it himself before his name. Plain-text email can't carry link text, so the link
sits on its own line under "View your photo preview". Checked by copy_check.py.

"What will be shared" (Chris sees it before he publishes): the photo count and the list in order, what is held back, the exact sentence
**"Anyone who receives this link can open and forward it. No sign-in."**, and the exact link.

The forward note: the sellers' "Your photos" card says the gallery opens without a code so they can send it to family and friends. That is
why it holds only photos Chris approved, and nothing private.

Never: send or draft anything to the sellers, turn on seller access or publish a gallery without Chris's tap, change Drive sharing, put a
photo in this repository before Chris approved it, publish a second artifact for the same job, or build from a folder that isn't the one
on the job row. The practice run of these steps is `source/practice/preview_worker.js`, checked by `source/practice/preview_check.js`
(ship.sh runs it).
