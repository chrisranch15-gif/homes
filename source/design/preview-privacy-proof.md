# Proving the review copy is private on the real host (a plan for Chris to approve)

Status: **plan only. Nothing here has been run.** Every step that touches claude.ai, the live site or Drive waits for Chris's OK, and
Chris (or a session he approves for exactly these steps) runs it. No client photo, name or address is used anywhere: only the synthetic
test images below.

## Why this is needed

The gallery job's privacy gate (listing-launch.md, "Photos are in Drive", step 6) refuses to mark a gallery Ready unless the review copy
and every file it serves are **denied** to a signed-out fetch. The practice run proves the job *checks* this and *stops* when it fails
(`source/practice/preview_race_check.js`, "the privacy gate"). It can't prove what the **real** host does, because the practice server's
403 is ours. Codex's review asked for that proof. A hidden or unlisted page is not private, and the photo files behind a page can be
reachable even when the page isn't.

## What is being tested

| Thing | Where it lives in production | Must be |
|---|---|---|
| Review page | a **private** claude.ai artifact, published the way the job publishes Chris's review copy | Owner only |
| A review photo, fetched directly | the artifact's own file (its published path), not through the page | Owner only |
| The live gallery | `homes.ranchpnw.com/preview/<key>-<token>.html` | **Not tested here.** It is unlisted on purpose (anyone with the link can open it), and nothing is published there |

## Test material (synthetic, made fresh for this test)

- 3 images made on the spot, plain coloured rectangles with the text "PRIVACY TEST 1/2/3" and the date. No photos of any home.
- A test page built by `drive_preview.py` from those images, with a made-up listing file (`{"key": "9999", "address": "9999 Test Way",
  "city": "Nowhere", ...}`) in a temporary folder outside the repository. The page is `review.html` plus `photos/9999/<set>/*.webp`, the
  same shape as a real review copy.
- A unique marker string in the page title, e.g. `PRIVACY-TEST-<date>-<random 6>`, so a search engine or cache hit can be recognised.

## The three viewers

1. **Owner**: Chris's own claude.ai account, signed in, in his normal browser.
2. **Signed out**: a fresh private/incognito window with no claude.ai session; also `curl` with no cookies.
3. **An unrelated account**: a different claude.ai account that is *not* in Chris's organisation and has never been shared anything. (If only
   an in-organisation account is available, run it too, but record it separately: the rule is "owner only", so it must also be denied.)

## What every fetch records

Every fetch below, for every viewer, records the same fields, so a "denied" is evidence rather than an impression:
**HTTP status**, **Content-Type**, **Location** (for a 3xx, and where it leads), **body size**, **marker present** (yes/no), **photo
URLs in the body** (yes/no), **Cache-Control**, **Vary**, **Age**, **ETag**, and whether the answer is an image (`file /tmp/x`).
The verdict is decided on **content, not status** (as the job's gate decides it): the page is "open" only if the body carries the test
build's marker, a file only if its bytes hash-match the published file. "Denied" is only a refusal positively recognised without the
content: a 401/403 that is not a bot challenge or firewall block and carries no image or binary body, a 3xx to a sign-in page, or the
host's sign-in page (answered with a 2xx or a 404) recognised by its stable, specific content. Everything else is **"unknown"**: an
unrecognised 200 body or app shell, transformed bytes, an unrecognised 404 or other 4xx, a bot challenge or firewall block (a
`cf-mitigated` header, a challenge page, a Cloudflare "error code: 10xx" block), a network error, a timeout, a 429 or a 5xx. It proves nothing either way, is never
counted as denied, and that fetch is repeated from another network or later until it is denied or open.

The resources (each fetched by each viewer):
- **P**: the review page (the artifact link).
- **A1**: one review photo, by its direct URL (not through the page).
- **A2**: a second review photo, by its direct URL.
- **A3**: one other direct asset the page loads that is not a photo (a stylesheet, script or brand image), if the page has one.
- **G1**: a guessed path that exists (A1's URL with the name of a photo that is in the set but not linked from the result being tested).
- **G2**: a guessed path that does not exist (a made-up name in the same folder), and **G3**: A1's folder with the set name changed.

## Steps (run in this order; record every result in the matrix at the end)

1. **Make the test page** (local only): generate the 3 images, build with `drive_preview.py` into a temp folder. Check `review.html`
   opens locally and shows 3 photos.
2. **Publish it the way the job publishes a review copy**: one *private* claude.ai artifact (default visibility, not shared), with
   `review.html` as the page and the photos as its files. Write down P, A1, A2, A3 and the guessed paths G1–G3.
3. **Owner** (Chris signed in, his normal browser, and the same with the browser's cache disabled): fetch P, A1, A2, A3. Expect: all
   open. Record the Cache-Control on each: it must be `private` or `no-store` (never `public`, never a shared-cache `s-maxage`).
4. **Signed out**, two ways: a fresh private window with no claude.ai session, and `curl` with no cookies
   (`curl -s -D - -o /tmp/x -w '%{http_code} %{content_type} %{redirect_url}' <url>`). Fetch P, A1, A2, A3. Expect: denied, every one.
   For a 3xx, follow it once and confirm it lands on a sign-in page and the photo is not in that answer.
5. **An unrelated account**: a claude.ai account that is *not* in Chris's organisation and was never shared anything, signed in. Fetch
   P, A1, A2, A3. Expect: denied, every one. If an in-organisation account that isn't Chris is available, run it too and record it on its
   own line: the rule is "owner only", so it must be denied as well.
6. **Guessed paths**: signed out and as the unrelated account, fetch G1, G2, G3. Expect: denied, and the **same** status and body size
   for the one that exists and the ones that don't (the host must not reveal which names exist by answering differently).
7. **Caching**: right after the owner's fetches in step 3, from the same network, fetch A1 signed out (a shared cache must not hand the
   owner's copy to anyone). Then fetch A1 signed out with `Cache-Control: no-cache`, with `Pragma: no-cache`, with a cache-busting query
   (`?v=<random>`), and once from a second network (phone hotspot). Expect: denied every time, and no `Age` header greater than 0 on a
   denied answer that carries image bytes (there must be none). After 24 hours, search the marker on Google and Bing: no results.
8. **The job's own gate against the real host**: run the gate the job uses (`privacyGate` in `source/practice/preview_worker.js`, a
   signed-out fetch of P and of every photo, A1 and A2 included) against the real URLs, with the test build's marker and each photo's
   sha256 (the hash of the file that was published), every file of the copy, not a sample. It decides on content first: P is "open" if
   its body carries the marker, whatever the status, a file if its bytes hash-match. It reads "denied" only for a refusal it positively
   recognises (a 401/403 that is not a challenge or block, a redirect to a sign-in page, or the known sign-in page by its signature);
   everything else is "unknown". **Record the sign-in page's signature here**: two or more stable, specific strings (8+ characters each)
   from the signed-out answer seen in step 4 (not a title or a generic app shell's markup), saved as `[["…", "…"]]` and passed to the
   job with `--sign-in-shell` (it refuses a file in any other shape). Confirm **none** of the strings appears in the owner's own answer
   to P (step 3): a string the owner also gets would read a public page as "denied". Until it is recorded, a signed-out 200 (or 404)
   page reads "unknown" and the gallery is held.
   **P must be the address that serves the review copy's own HTML.** If the host answers every visitor with an app shell and loads the
   page from somewhere else, the marker is never in P's answer; the gate then reads "unknown" (never "denied"), and the owner run
   below shows whether P is the right address. Expect: `{page: "denied", asset: "denied"}`, and record the `why` it returns. Then confirm it against what steps 4–7
   found: it must say "open" for the owner's session (run once with the owner's cookie: both "open"), and never "denied" for a fetch
   that found the marker or the image. An "unknown" is not a pass: record it, repeat from another network, and if the host keeps
   answering with a challenge, the gate keeps the gallery held (nothing is Ready) until a check can decide. If the gate's verdict and
   the recorded fetches disagree, the gate is wrong and must be fixed before any real review copy is made.
9. **Revocation of a share** (only if Chris chooses to test it; it shares the synthetic page for a minute): share the artifact with the
   unrelated account, confirm that account can now open P and A1, then remove the share. Fetch P, A1, A2, A3 as that account again,
   also with the browser's cache disabled and with `curl` using that account's session if available. Expect: denied for all, within the
   time the host documents (record how long it took). A photo still loading from the browser's cache after the share is removed is
   recorded as a finding, even if a fresh fetch is denied.
10. **Revocation by deletion**: as the owner, delete the artifact. Fetch P, A1, A2, A3 as the owner (cache disabled and not), signed out
    and as the unrelated account. Expect: gone for everyone (404 or denied), including the direct photo URLs. Fetch again after 1 hour.

## Still open before any client photo (Dec 3, 2026)

- **The unrelated-account test (step 5) has not been run.** A signed-out denial alone does not prove another signed-in account is
  refused. It needs either a synthetic second account that **Chris creates himself** (no session creates accounts), or documented
  evidence of the host's access control for private artifacts. Until one of those is recorded and this whole plan passes: **no client
  photos in a review copy, and no seller sharing.**
- **Each build's gate result is recorded with that build.** The gate runs on every build (a one-off proof run does not stand in for it:
  each build has its own address and files), and the row records it for that generation: Private check "Passed · <time> · gen N" or
  "Unknown · <time> · gen N" with the gate's `why` in the row's Reason; a failed check blocks the row ("Privacy check failed"). Only
  "Passed" for the current generation can be approved. (The `why` of a passing or failed check is not stored on the row yet; that is a
  small follow-up.)

## What passes

All of these, with nothing else:
- Owner: P and every direct asset open (step 3), each answer marked `private` or `no-store`.
- Signed out (browser and curl) and the unrelated account: P and every direct asset denied, every time (steps 4, 5).
- Guessed paths denied, with no difference between names that exist and names that don't (step 6).
- No shared-cache copy, no answer that serves image bytes to a signed-out fetch, and no marker in any search engine (step 7).
- The job's gate reads the real host as denied (not unknown) signed out and open for the owner, and agrees with what the fetches found (step 8).
- After a share is removed (if tested) and after deletion: nothing opens for anyone who no longer has access (steps 9, 10).

**If any signed-out, unrelated-account or guessed fetch returns the page or an image, stop.** The gallery job stays off for real
listings (the worker key is not created) until the hosting is changed and this whole plan passes again.

## Clean-up (after the result is recorded)

1. Delete the test artifact (step 10 already does this; confirm it no longer appears in the artifact list).
2. Delete the temp folder with the synthetic images and the test build on the computer that ran it.
3. Nothing was written to this repository, the Sheet, Drive or the live site; confirm with `git status` (clean) and that
   `homes.ranchpnw.com/preview/9999-*` returns 404.
4. Record the result (date, who ran it, each step's outcome, pass/fail) in the PR #10 thread or a Sheet row Chris chooses, without the
   artifact link.

## Not covered

- The live gallery's openness is by design and is not part of this proof.
- Held-back photos already published in this repository before the gallery job (photos/239 03 and 11) are a separate clean-up that
  waits for Chris's own approval. This plan does not touch them.

## Result log (fill in when run)

Date, who ran it, browser and network used. One line per fetch; nothing is left blank (write "not run" and why).

| Step | Viewer | Resource | Expected | Status | Content-Type | Location | Marker / photo URLs / image | Cache-Control · Vary · Age | Pass |
|---|---|---|---|---|---|---|---|---|---|
| 3 | Owner | P | opens, private | | | | | | |
| 3 | Owner | A1 / A2 / A3 | open, private | | | | | | |
| 4 | Signed out (browser) | P | denied | | | | | | |
| 4 | Signed out (browser) | A1 / A2 / A3 | denied | | | | | | |
| 4 | Signed out (curl) | P | denied | | | | | | |
| 4 | Signed out (curl) | A1 / A2 / A3 | denied | | | | | | |
| 5 | Unrelated account | P | denied | | | | | | |
| 5 | Unrelated account | A1 / A2 / A3 | denied | | | | | | |
| 5 | In-org, not owner (if run) | P / A1 | denied | | | | | | |
| 6 | Signed out | G1 / G2 / G3 | denied, identical answers | | | | | | |
| 6 | Unrelated account | G1 / G2 / G3 | denied, identical answers | | | | | | |
| 7 | Signed out, after owner fetch | A1 | denied, not cached | | | | | | |
| 7 | Signed out, no-cache / Pragma / ?v= / second network | A1 | denied | | | | | | |
| 7 | Search engines, +24 h | marker | no results | | | | | | |
| 8 | Job's gate, signed out | P / A1 | denied / denied (not unknown), agrees with step 4; `why`: | | | | | | |
| 8 | Job's gate, owner's cookie | P / A1 | open / open | | | | | | |
| 9 | Unrelated account, share removed (if run) | P / A1 / A2 / A3 | denied (time taken: ) | | | | | | |
| 10 | Owner, after delete | P / A1 / A2 / A3 | gone | | | | | | |
| 10 | Signed out and unrelated, after delete (+1 h) | P / A1 / A2 / A3 | gone | | | | | | |
