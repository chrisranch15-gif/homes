# Proving the review copy is private on the real host (a plan for Chris to approve)

Status: **plan only. Nothing here has been run.** Every step that touches claude.ai, the live site or Drive waits for Chris's OK, and
Chris (or a session he approves for exactly these steps) runs it. No client photo, name or address is used anywhere: only the synthetic
test images below.

## Why this is needed

The gallery job's privacy gate (listing-launch.md, "Photos are in Drive", step 6) refuses to mark a gallery Ready unless the review copy
and one of its photos are **denied** to a signed-out fetch. The practice run proves the job *checks* this and *stops* when it fails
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
3. **A second account**: a different claude.ai account that is *not* in Chris's organisation and has never been shared anything. (If only
   an in-organisation account is available, run it too, but record it separately: the rule is "owner only", so it must also be denied.)

## Steps (run in this order; record every result in the table at the end)

1. **Make the test page** (local only): generate the 3 images, build with `drive_preview.py` into a temp folder. Check `review.html`
   opens locally and shows 3 photos.
2. **Publish it the way the job publishes a review copy**: one *private* claude.ai artifact (default visibility, not shared), with
   `review.html` as the page and the photos as its files. Write down the artifact link and the published path of one photo
   (e.g. `photos/9999/<set>/privacy-test-1.webp`) and that photo's direct URL as the artifact service serves it.
3. **Owner, page**: open the artifact link signed in as Chris. Expect: it opens, 3 photos visible.
4. **Owner, direct photo**: open the photo's direct URL signed in. Expect: the image loads (or the host's own owner-only viewer shows it).
5. **Signed out, page**: open the artifact link in the private window, and `curl -s -o /dev/null -w '%{http_code}' <link>`. Expect: a
   sign-in page or 401/403/404. **Not** the page: no marker string in the response, and no photo URLs in it.
6. **Signed out, direct photo**: `curl -s -o /tmp/x -w '%{http_code} %{content_type} %{redirect_url}' <photo URL>`. Expect: 401/403/404,
   or a 3xx whose Location is a sign-in page (the job's gate reads exactly these as "denied"; any other answer is "open"). **Not**
   `200 image/webp`, and not a redirect to a CDN or file URL. Check `/tmp/x` is not an image.
7. **Second account, page and photo**: signed in as the second account, open both URLs. Expect: denied for both (no page, no image).
8. **Guessing**: signed out, change the photo name in the URL to `privacy-test-2.webp` and to a name that doesn't exist. Expect: both
   denied the same way (the host must not reveal which names exist by answering differently).
9. **Caches and copies**: signed out, fetch the photo URL again with `Cache-Control: no-cache` and once through a second network (phone
   hotspot). Expect: denied both times. After 24 hours, search the marker string on Google and Bing. Expect: no results.
10. **Revocation**: as the owner, delete the artifact. Then repeat steps 3 and 4 as the owner. Expect: gone for the owner too (404), and
    the direct photo URL no longer loads, signed in or out.
11. **The job's own gate against the real host**: before deleting (between steps 9 and 10), run the gate the job uses (a signed-out fetch
    of the page and of one direct photo, `privacyGate` in `source/practice/preview_worker.js`) against the real URLs. Expect:
    `{page: "denied", asset: "denied"}`. If the real host answers in a way the gate reads as "open", the gate is wrong and must be fixed
    before any real review copy is made.

## What passes

All of these, with nothing else:
- Owner: page and photo open (steps 3, 4).
- Signed out and second account: page and photo denied, every time, including guessed names and a no-cache fetch (steps 5–9).
- No marker string in any search engine (step 9).
- After deletion: nothing opens for anyone (step 10).
- The job's gate reads the real host as denied (step 11).

**If any signed-out or second-account fetch returns the page or an image, stop.** The gallery job stays off for real listings
(the worker key is not created) until the hosting is changed and this whole plan passes again.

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

| Step | Viewer | URL | Expected | Got | Pass |
|---|---|---|---|---|---|
| 3 | Owner | page | opens | | |
| 4 | Owner | photo | loads | | |
| 5 | Signed out | page | denied | | |
| 6 | Signed out | photo | denied | | |
| 7 | Second account | page / photo | denied / denied | | |
| 8 | Signed out | guessed names | denied, same answer | | |
| 9 | Signed out | no-cache, second network, search | denied, no results | | |
| 10 | Everyone | page / photo after delete | gone | | |
| 11 | Job's gate | page / photo | denied / denied | | |
