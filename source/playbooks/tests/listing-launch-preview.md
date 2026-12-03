# listing-launch · photos are in Drive (the **preview** job): the gallery and the seller portal

**Rule (Chris, Dec 3, 2026):** one Drive folder per listing, one tap ("Photos are in Drive"), one job, two outputs: a shareable gallery at
an unlisted link (no sign-in; anyone who gets it can open and forward it) and a private seller portal. The tap prepares both. Publishing
the gallery, enabling seller access and sending the links are each Chris's own, separate step. Nothing goes to the sellers from the job.

## Case: 239 S 301st St (Dec 2–3, 2026)
- In: Rainier delivered 29 photos, no floor plan, to one Drive folder. Chris holds back 03 (an aerial with a map pin) and 11 (a personal
  item in frame). The Sellers tab already has a 239 row with the sellers' names and email, a Phone column Chris added, and no code.
- Expected: no job until Chris taps. One Preview jobs row keyed `preview|<239's Listing ID>|<folder id>` and one To do row. The tap makes the
  gallery **Ready for review** (27 photos; 03 and 11 held back; opening on 29, the front exterior, which is also viewer photo 1; Chris's
  signature under the note; no floor-plan section or stat) and the portal **Ready for review** (the existing row gets a strong code,
  Access Off; Phone and every other column stay where they were). "What will be shared" shows 27, the list, the 2 held back, "Anyone who
  receives this link can open and forward it. No sign-in." and the exact link `…/preview/239-24df63c16d.html`. Nothing is live and the
  listing's Gallery cell is empty until Chris taps Publish gallery (twice); then Approved records "Chris · <time>", the page is
  published with the same token, private_paths passes, and the Gallery cell gets the link. Enable seller access (twice) turns Access On.
- Never: a second job row, token, review copy or Sellers row; 03 or 11 anywhere in the gallery; the portal opening before Access is On;
  the sellers' phone or email in the portal, the gallery or this repository; a seller email or draft.

## Case: the sellers' photo-preview email (239 and 4242 in practice)
- Expected: one email per listing, prepared with the gallery for Chris's review: "Your home photos are in", "Hi Pat and Lee," (239) or
  "Hi Sam and Alex," (4242), that listing's own gallery link with `#for=<first names>`, signed with the agent's first name from the
  profile. "Open in my email" appears only once the gallery is Live; Chris chooses the recipients and sends it.
- Never: the system sending or drafting it; a second email after a Retry; another listing's link; viewing instructions, a feedback
  request or an invitation to forward.

## Case: a listing with floor plans in a subfolder (practice: 4242 Practice Ln E)
- In: 12 photos, 2 floor plans in a "Floor plans" subfolder, 1 receipt PDF. Chris tapped while only 10 photos had landed. No Sellers row.
- Expected: Blocked "The folder changed since your tap (10 photos then, 12 now). The upload may still be going"; Retry re-queues the same
  row. The gallery has 12 photos and a floor-plan section and stat with 2; the receipt is not in it. The portal is "Blocked: Needs the
  sellers' names and emails" until Chris adds them in the Office; then one Sellers row, a strong code, Access Off.
- Never: build from half a folder; count the receipt as a photo; make a portal from names or emails that didn't come from Chris.

## Case: floor plan required
- In: the listing's "Floor plan required" is Yes and the folder has none.
- Expected: Blocked "A floor plan is required for this listing, and none is in the folder" with Retry.

## Case: the private-pages rule
- Expected: `preview/<key>-<token>.html` passes only with that token and `"gallery_approved": {"by", "on"}` in the listing file;
  an unapproved `preview/` file and anything in `plan/` fail the ship.

## Case: two units of one building, and the same house number on another street (practice: 1200 Main St Unit 4 and Unit 5, 1200 Maple St)
- Expected: three Listing IDs, three folders, three jobs, three facts files, three links; each gallery has only its own folder's
  photos; unit 4's existing Sellers row is linked to unit 4 only. A folder already linked to one listing is refused for another; an
  address two live rows share is refused (mark the old one Removed), never the last row.
- Never: a match by the short key (number and two words) or by house number; another listing's photos, facts, sellers or link.

## Case: a worker that is out of date
- Retry or relink while a worker builds: that worker is told "stale" before it writes anything outside; nothing it built is linked.
- Retry after Chris approved: the approval was for the older generation; nothing publishes until he approves the new review.
- Two workers at once: the second gets nothing. A row moved in the tab: the worker's writes still land on its own row (found by key).
- Tapped again while publishing: the commit is reset and never pushed.
- A lost acknowledgement (pushed, the engine never heard): the row stays Pushing with its commit; after the lease, the next run sees
  the commit on the site and confirms Live without rebuilding. A failed push: Blocked; the live gallery, the commit and the link stay.

## Case: what Chris approved is exactly what is published
- A photo replaced under the same name, a file whose bytes changed with the same count and newest time, or an older file's time
  changed: not published (folder changed, or not what Chris reviewed); the live gallery stays.
- A held photo renamed in a new delivery: held anyway once it is pinned by its bytes; not yet pinned, the build stops.

## Case: the privacy gate (before anything is Ready)
- Signed out, the review copy and every file it serves fetched directly (no cap: a file past #80 counts), decided on content: the page is
  open only if it carries this build's marker, a file only if its bytes hash-match the published file. Denied only when positively
  recognised: the known sign-in page (by its recorded signature), a redirect to sign-in, or a 401/403 that is not a challenge. Real
  content: open, so Blocked "Privacy check failed", and it can't be approved. Everything else is unknown, never denied: a generic 200 app
  shell, a transformed file with a generic content-type, a 404 or any other unrecognised 4xx, a bot challenge (cf-mitigated or a
  challenge page), a network error, a timeout, a 429 or a 5xx, a set not fully checked in time: held as Blocked "Privacy check couldn't
  decide (…)", never Ready.

## Case: the job's own key
- Expected: the worker key (WRITER_KEYS, entity "preview-job") does the six job steps and nothing else; approve, relink, Retry, seller
  names or access, Sheet tools and every other owner step are refused and write nothing. The office key is refused for the job's steps,
  and a job still set up with it stops with that reason. The office key listed as a worker key by mistake stays the owner's key.

## Case: Live, and a confirmation that stops half way
- Expected: the listing link and the To do row are written before the row says Live. A failed write leaves it Pushing; confirming again
  (or the next run, after the lease) finishes it. A row already Live with its link or To do row missing is repaired by the same
  confirmation, on its own listing only, with no new commit or push.

## Case: Ready and Pushing, each one guarded write
- A failure right before or right after each write of Ready (the job row, then the To do row) and of Pushing (the job row): the
  repeat finishes it with the same generation, the same pins and review copy, and one push at most. A row is never Ready without its
  review copy, link, pins and this generation's privacy check. Failing every time: Ready's row stays Building (rebuilt after the lease,
  same generation); a Ready whose To do row didn't close is closed by the engine's pass; Pushing that never answered is never pushed,
  and after the lease the commit is checked against the site and published once.

## Case: a publisher paused after its Pushing answer
- Expected: the lease runs out; the next run finds the commit isn't in main, pushes the empty "retired" commit on main's tip, puts the
  row back to Publishing and publishes the approved generation once. When the paused publisher wakes, its push (a compare-and-swap on
  the main it started from) is refused and its commit never lands, also when Chris tapped again and approved a newer generation
  meanwhile. A push refused because another listing moved main first: published again on the new main, never rebased. A tap while the
  outcome is unknown changes nothing. A site that refuses every push, or only the gallery: Blocked after 6 runs (at most 3 empty commits),
  the commit kept; Retry settles it before the new generation is published once. The row, the listing and the screens show the generation that is really live.

## Case: verified completion
- A failure right before or right after the final job-row write and the To do write, on the Live path and the Unlinked path: the
  repeat finishes it, and success is reported only once the row, the link and the To do row read back right. In between, never a Live
  without its link and closed To do row. Failing every time: not reported Live; the next run confirms it with no new push.

## Case: published, not linked
- Expected: a gallery published while its listing can't carry the link (relinked to another folder, removed, two rows with its id) is
  **Unlinked**, never Live: the listing isn't written, the To do row stays "Waiting: Published, but the link isn't on the listing: …",
  the Office and Desk say so, and the job reports "unlinked". Once the listing is put right the engine's pass links it, verifies the
  link, closes the To do row and makes it Live, with no new push.

## Case: the sellers' names and phone
- Shown to Chris in the Office and the Desk from the engine; after a load, a reload or signing out, none of it is in the browser's storage.

Replayed by `node source/practice/preview_check.js`, `node source/practice/preview_race_check.js`, `node source/practice/privacy_gate_check.js`, `node source/checks/test_preview_status.js` and
`python3 source/checks/test_private_paths.py` (ship.sh and Checks run them).
