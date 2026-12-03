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

Chris, Dec 3, 2026: one Drive folder per listing, one tap, one job, one private link. The engine did the counting when he tapped; this job
builds the gallery. Nothing goes to the sellers: sharing the link with them stays Chris's own step. The photos stay private the whole way:
never in this repository, never at a public link.

Where things live (columns are found by their header, never by position):
- Listings: **Photos folder** (Drive folder id), **Floor plan required** (Yes/No), **Preview** (the private link, written at the end).
- **Preview jobs**: one row per key `preview|<home key>|<folder id>`: Key, Home, Folder, State, Reason, Queued, Updated, Tries, Photos,
  Floor plans, Other, Newest change, **Manifest** (JSON: id, name, kind photo/plan/other, size, modified, path), Preview, Note, Floor plan
  required, Folder name. State is Queued, Building, Ready, Blocked or Replaced. Never add a row; only change the one that's there.
- To do: the job's one row, B "preview", E = the job key.

Each run, for every To do row with B "preview" that's waiting:
1. **Take it.** Find its Preview jobs row by Key (= To do column E). Work it only if State is **Queued** and Manifest isn't empty (an empty
   Manifest means the engine hasn't counted the folder yet: leave it, the engine does it within 15 minutes). Note Tries. Set State
   "Building" and Updated to now.
2. **Check the folder didn't change since the tap.** List the folder and its subfolders with the Drive connector (search_files with the
   folder as parent, then each subfolder). If the number of files or the newest modified time differs from the Manifest: State "Blocked",
   Reason "The folder changed since your tap (N files then, M now). The upload may still be going". Can't open it: Reason "Folder not
   found, or I don't have access to it". Mark the To do row Done with that line and stop for this job.
3. **Pull exactly the Manifest's photo and plan files** (kind "photo" or "plan"; never "other") with the Drive connector's
   download_file_content, each saved as `<file id>.<ext>` in a new folder outside the repository (e.g. /tmp/preview-<key>/drive). Nothing else
   from Drive, and nothing into the repository.
4. **Build:** save the Manifest cell as manifest.json next to it and run
   `python3 source/public-site/drive_preview.py --listing source/listings/<key>.json --manifest manifest.json --files <that folder> --out <a new folder outside the repo>`.
   It builds the same design as the 239 preview, leaves out the listing's held-back photos (`preview.held` in the listing file: waiting on
   Chris, separate from `skip`), leaves out the floor-plan section when there are none, and refuses a folder inside the repository or one
   that holds other files. A held-back photo whose name matches no file in the folder stops the build (privacy fails closed): Blocked,
   Reason "Build error: held-back photo ... matches no file", and never rename or drop a held entry to get past it; that is Chris's call. If the
   listing has no facts file yet, make a minimal one (address, city, state, photo day, credit) first. Look at it on a phone before
   publishing, like a senior designer. A build error: State "Blocked", Reason "Build error: <one plain line>".
5. **Publish privately.** Publish the built folder (index.html, photos/) as a **private** claude.ai artifact. If the job row's Preview
   already has a link, publish to **that same artifact** (its url), so a retry or a second tap updates the same page and never makes a
   second one. Never share it, never make it public. A publish error: State "Blocked", Reason "Publish error: <one plain line>".
6. **Finish.** Read the job row again. If Tries changed while you worked (Chris tapped again), only write the Preview link and leave it
   Queued: the next run builds the new folder. Otherwise set State "Ready", Reason blank, Preview = the link, Note = "<n> held back for
   your OK" when any were held (blank otherwise), Updated = now; write the same link into the listing's Preview cell; and mark the To do
   row Done with one line: "<n> photos, <n> floor plans (or no floor plan), <n> held back".

What Chris sees (the Office and the Desk read the job row through `source/app/src/preview.js`): "Queued · next check H:19", "Building",
"Ready for review · open" (with "No floor plan for this listing" when there's none), or "Blocked: <reason> · Retry". Retry and a second
tap re-queue the same row. A missing floor plan only blocks when the listing's "Floor plan required" is Yes.

Never: send or draft anything to the sellers, change Drive sharing, put a seller photo in this repository, publish a second artifact for
the same job, or build from a folder that isn't the one on the job row. The practice run of these steps is
`source/practice/preview_worker.js`, checked by `source/practice/preview_check.js` (ship.sh runs it).
