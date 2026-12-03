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
- Listings: **Listing ID** (`L-` and 10 characters, given by the engine once and never changed: it is the listing's identity everywhere
  below), **Photos folder** (Drive folder id), **Floor plan required** (Yes/No), **Gallery** (the live link, written only once Live:
  the Office, the Desk and the sellers' "Your photos" card all read it there), **Portal code** (mirrors the Sellers code). A listing is
  found by its Listing ID, or by its full street address with any unit ("1200 Main St Unit 4" is not "Unit 5") only when exactly one live
  row has it. Two rows that match are refused, never guessed: mark the old one Removed. One folder belongs to one listing.
- **Preview jobs**: one row per key `preview|<Listing ID>|<folder id>`: Key, Home, Folder, State, Reason, Queued, Updated, Tries, Photos,
  Floor plans, Other, Newest change, **Manifest** (every file as counted at the tap: id, name, folder, size, modified time), **Review**
  (Chris's private review copy), Note, Floor plan required, Folder name, **Gallery** (the link it will have), **Included** (the exact
  photos Chris reviews, each pinned `{slug, id, sha256}`), **Approved** ("<who> · <when>"), Portal, Portal reason, Access approved,
  **Listing ID**, **Generation**, **Lease**, **Lease until**, **Held** (the held-back photos, pinned the same way), **Private check**,
  **Approved gen**, **Commit**, **Published gen**. State: Queued, Building, Ready (for review), Publishing (approved), Pushing, Live,
  **Unlinked** (published, but the listing doesn't carry the link yet), Blocked, Replaced. The engine writes each step's row in **one
  write** (state and every fact it stands for together) and reads it back before it answers, so no screen ever sees a Ready without its
  pins and privacy check, or a Pushing without its commit. Only the engine writes this row: never add or edit one by hand. Every tap or Retry moves **Generation** on and clears
  the review, the pins, the approval, the privacy check and the lease, so nothing from an older generation can land; the gallery link
  (its token) and Published gen stay. A row from before listing ids is re-keyed by the engine once (its To do row follows); one that was
  Building, Ready or Publishing then waits for Retry, because what it had reviewed wasn't pinned. A Live one stays Live.
- **Sellers**: one row per listing, found by its **Listing ID**; a row with no Listing ID yet is used only when it is the one row with
  exactly this street address (the engine then stamps the id on it). Code, Sellers, Home, Page, …, Emails, **Access** (Off/On; the engine
  adds it after whatever columns Chris has, such as Phone, and keeps portals that already had a code On) and **Listing ID**. A row with no
  code yet is not a portal: the engine gives it a code with Access Off. The sellers' names and emails come only from Chris, in the Office;
  without them the portal is "Blocked: Needs the sellers' names and emails". Names and Phone are for Chris's eyes in the Office and the
  Desk: read from the engine each time they open, held in the page's memory, never in the browser's storage; never in a seller or public view.
- To do: the job's one row, B "preview", E = the job key.

### Each run: the job's steps, every one through the engine's fence
The job never writes the Preview jobs row itself. It calls the engine's worker ops with **its own worker key, never Chris's office key**:
**previewClaim**, **previewBeat**, **previewReady**, **previewPushing**, **previewLive**, **previewFail**. That key can do those six steps
and nothing else (no approve, relink, Retry, seller names or access, Sheet tools or any other owner step), and the engine refuses the
office key for these six, so a job still set up with Chris's key fails loudly instead of running with owner power. Without the worker
key the job does nothing: nothing is built or published. Each names its row by `job` (the key) and carries the `gen` and `lease` the claim handed out; the engine finds the row by
its key wherever it has moved, and refuses ("stale") anything whose generation or lease isn't the current one. **Stale means stop: throw
the work away and write nothing anywhere.**
1. **Claim.** `previewClaim` (phase build, publish or all) hands this worker ONE job with a 20-minute lease, or nothing. A second worker
   gets nothing while the lease runs. Never work a row you didn't claim.
2. **Check the folder is exactly as counted.** List the folder and its subfolders with the Drive connector and compare **file by file**
   with the Manifest: the same ids, names, folders, sizes and modified times (not the count and the newest time). Any difference:
   `previewFail` "The folder changed since your tap (N files then, M now). The upload may still be going". Can't open it: "Folder not
   found, or I don't have access to it". Stop.
3. **Pull exactly the Manifest's photo and plan files by file id** (never "other") into a new folder outside the repository. The listing's
   facts file is `source/listings/<page key>.json` from the claim (no Page yet: the house number's file), and its address must be this
   listing's full street address (unit included); if not,
   `previewFail` "Build error: …" and stop.
4. **Build** outside the repository: `python3 source/public-site/drive_preview.py --listing source/listings/<key>.json --manifest
   manifest.json --files <that folder> --out <new folder> --hold '<the claim's held pins>' [--token <the token in the row's Gallery
   link>]`. Each file's bytes must be the Manifest's size; each photo is pinned to its Drive id and the sha256 of its bytes. A held photo
   stays held by its name or by its bytes; a held entry that matches no file stops the build (privacy fails closed): never rename or drop
   a held entry to get past it. The gallery's photos go in a folder named by that exact set (`photos/<key>/<set>/`), so a new set never
   overwrites what a live gallery shows. A build error: `previewFail` "Build error: <one plain line>".
5. **Beat, then publish the review copy privately.** `previewBeat` first (stale: stop). Then review.html and its photos as a **private**
   claude.ai artifact for this generation. Never share it.
6. **The privacy gate (separate from the gallery, before anything is Ready).** Signed out (a browser with no claude.ai session) and from
   another account, open the review copy's link **and every file it serves directly**: all must be refused. Decide on **content, not
   status**: the review copy carries this build's own marker (`<meta name="ranch-review" content="ranch-review-…">`, added when it is
   published), and the page is "open" if the answer carries it, whatever the status; **every file** the review copy serves (every photo,
   held ones too, the signature, any stylesheet or script; no cap) is fetched, at most 6 at once within an overall time limit, and one
   whose bytes hash-match the published file is "open". "Denied" is only a refusal the gate positively recognises, without the content:
   an explicit 401/403 that is not a bot challenge or firewall block and carries no image or binary body, a redirect to a sign-in page
   (by its path or host, not any address that mentions "auth"), or the host's **known** sign-in page (a 2xx or 404), recognised by its
   stable, specific content (the signature of 2+ strings the proof records; until it is recorded, such a page is "unknown"). Everything
   else is "unknown", never "denied": an unrecognised 200 body or app shell, a file that isn't the published bytes (re-encoded or
   transformed, whatever its content-type), an unrecognised 404 or any other 4xx, a 429 or 5xx, a bot challenge or firewall block (a
   `cf-mitigated` header, a challenge page, a Cloudflare "error code: 10xx"), a network error, a timeout, and any file not checked in time. Record `{page, asset, why}` with the build: it goes to `previewReady`, and the row keeps the verdict for this generation.
   Anything open: `previewReady` turns the row Blocked "Privacy check failed…". Anything unknown: it is held as Blocked "Privacy check
   couldn't decide (…). Tap Retry to build a new review copy and check again" with Private check "Unknown · …". Either way nothing is Ready or shared. A hidden
   or unlinked page is not private. This gate is about the review copy and its direct assets only; the live gallery is unlisted by design.
   Before the first real review copy, the real host must have passed `source/design/preview-privacy-proof.md` (Chris approves and runs it),
   including the unrelated-account test (a synthetic second account Chris creates himself, or documented host access-control evidence).
   Until then: no client photos in a review copy and no seller sharing.
   (Photos already in the public repository that were held back, such as photos/239 03 and 11, are a separate cleanup that waits for
   Chris's approval: do not touch them here.)
7. **Ready for review.** `previewReady` with Review, Gallery (the link it will have), Included and Held (build.json's pins), the privacy
   result and a summary. The engine checks the lease, the generation, the pins and the privacy result, then sets Ready and Private check
   "Passed · <when> · gen N", all in one write, and closes the To do row. Do **not** write the listing's Gallery cell, push anything, or
   open the portal. No answer (an error, or the reply never came): call `previewReady` again with the same payload, up to 3 times. A
   Ready that already landed is answered ok (`already: true`) and only its To do row is finished; nothing is written twice. Still no
   answer: stop. The row stays Building, and once its lease runs out the next claim builds it again for the same generation (at most 3
   builds per generation; then the engine sets Blocked "the build stopped 3 times without finishing. Tap Retry"). A Ready whose To do row
   didn't close is closed by the engine's 15-minute pass.
8. **Publish, only when Chris approved this generation.** Chris's Publish gallery records Approved and **Approved gen** (it is refused
   for a screen that showed an older generation, or before the privacy check passed). A publish claim comes only for a Publishing row
   whose Approved gen is its Generation. Rebuild from the same folder (steps 2-4, with the claim's Held), then `python3
   source/public-site/gallery_publish.py --build <out> --listing source/listings/<key>.json --by <who> --on <date> --approved '<the
   claim's Included>' --held '<the claim's Held>' --job <key> --gen <gen>`. It publishes only exactly the approved pins (same ids, same
   bytes, same order), refuses a token change, any held photo, a different file already at a name, and an older generation than the one
   already published; it writes the page last. Work in a **fresh clone of main** and note the commit it starts from (the parent).
   Commit there, run `private_paths.py` (refused: discard the clone and `previewFail`). Then `previewPushing` with the commit: the engine
   records Pushing, the commit and the lease in one write. **Push only after `previewPushing` answered ok.** No answer: call it again
   with the same commit, up to 3 times (one that already landed is answered ok, `already: true`, but only while this worker's lease
   runs). Stale, or still no answer: discard the clone; this commit never leaves the computer.
   **The push is a compare-and-swap on the parent:** `git push --force-with-lease=main:<parent> origin HEAD:main`. It lands only if main
   is still exactly the commit the build started from. Never force it otherwise, never rebase it onto a newer main, never retry it on
   one. Landed: `previewLive` with the same commit. Refused or no clear answer: look at main itself (a fresh clone), never guess:
   - main contains the commit (it landed after all): `previewLive` with it;
   - main moved on without it (for example another listing published first): it can never land; `previewFail` with phase reconcile
     and a reason (still yours: back to Publishing, built again on the new main; stale: stop);
   - main is still the parent: the outcome isn't certain. Stop and report nothing; the row stays Pushing and the next run settles it.
   **The gallery that was live stays live**, exactly as it was, in every case.
9. **A lost acknowledgement, or a publisher that stopped.** A row left **Pushing** keeps its Commit. Its publisher may only be paused,
   holding a commit that could still land, so nothing is published again until its outcome is known. Once the lease runs out, the next
   claim is phase "reconcile":
   Decide on **one snapshot** of main (a fresh clone): never check the site and then fence a newer tip.
   - The commit is in main: `previewLive` with it (it is idempotent: a second call changes nothing).
   - It isn't: **shut the door first.** Push an empty commit ("Gallery job <key> gen <gen>: commit <short> is retired") on main's tip with
     the same compare-and-swap. Once it lands, any commit built on an older main can never land, so the paused publisher's push is
     refused when it wakes. If the empty commit is refused (main moved), check again (the commit may have landed meanwhile), up to 3
     times; still unsettled, stop and leave the row Pushing. Only after the door is shut: `previewFail` with phase reconcile, which puts it
     back to Publishing with its commit cleared, to publish again, and writes "Publishing again: …" on the To do row.
   Every publish and reconcile run of a generation is counted on the row (the count survives the trip back to Publishing); after 6 runs
   without a confirmed gallery the engine sets Blocked "Publish error: after 6 runs the gallery still isn't confirmed on the site…", so
   Chris hears about it (for example when the site refuses every push, or refuses the gallery but takes the empty commit). Its commit
   stays on the row: Chris's Retry keeps it as "<sha>@<older generation>", and the next publish settles it (in main, or the door shut on
   it) before anything new is pushed; it is never confirmed as the new generation's. A Publishing row that still carries a commit (from
   before this rule) is settled the same way. A push refused before it left this computer is reported with `notPushed: true`, which
   clears the commit (nothing to settle).
   A tap on a Pushing row is refused: "Publishing right now" while its lease runs, then "Checking whether the last publication went
   through" until the next run has settled it. Never publish a different build over it.
   `previewLive` writes the listing's Gallery cell (only its own listing, only while this folder is linked) and **reads it back**:
   - Linked: it closes the To do row and only then sets the row **Live** (`state: "Live", linked: true`).
   - Not linked (the listing is gone, two rows carry its id, or another folder is linked now): the row is **Unlinked**, never Live
     (`state: "Unlinked", linked: false`, with the reason). Its To do row stays open as "Waiting: Published, but the link isn't on the
     listing: …", the Office and the Desk say "Published, not linked", and the job reports it as **unlinked**, not as done. Nothing is
     pushed again: once Chris puts the listing right (for a relink, linking this folder again), the engine's 15-minute pass links it,
     verifies it, closes the To do row and makes it Live. A relink alone never retires it; tapping Photos are in Drive for the other
     folder does (Replaced).
   Before it answers, `previewLive` reads back the job row, the listing's link and the To do row and checks each against what it meant
   (Live: this generation, no lease, the link on the listing, the To do row closed; Unlinked: the To do row waiting). Anything else is an
   error, never a success. If `previewLive` errors, call it again with the same `gen` and commit (up to 3 times): it finishes the rest,
   and on a row that is already Live it repairs a missing link or open To do row (`repaired: true`) without rebuilding or pushing.
   Still no answer: stop; the row stays Pushing and the next run confirms it from the site.

**The worker key (Chris's step; never done by the job, never in chat or a file).** Shaped like the save path's writer keys
(`source/design/save-path.md`, claude/durable-saves), so the two use one Script property:
1. Chris makes a long random key (32+ characters) on his own computer, e.g. `openssl rand -base64 33`.
2. He saves it as a secret named **`PREVIEW_WORKER_KEY`** on the job's environment (the one the preview job runs in). The job reads that
   secret and sends it as `"key"` in every worker call's JSON body (`{"type": "office", "key": <PREVIEW_WORKER_KEY>, "op": ..., ...}`),
   never logs or prints it, and never uses the office key. If the secret is missing, or the engine answers "locked" or "take the job's own
   key", the job stops and reports that line to Chris (it never treats it as "nothing to do").
3. He computes its SHA-256, base64 web-safe without `=` padding: `printf %s '<key>' | openssl dgst -sha256 -binary | openssl base64 -A | tr '+/' '-_' | tr -d '='`.
4. In the engine's Project Settings → Script properties, he adds to `WRITER_KEYS` (JSON; create it as `{}` if missing) the entry
   `"<that hash>": {"actor": "preview-job", "agent": "owner", "entities": ["preview-job"]}`. Only the hash is stored, never the key.
   It must be a new key: the office key is never a worker key (the engine ignores it there, so the Office keeps working).
5. To revoke it: delete that entry. The job's next call is refused ("locked"), and nothing it started can land.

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
and `source/practice/preview_race_check.js` (ship.sh runs both).
