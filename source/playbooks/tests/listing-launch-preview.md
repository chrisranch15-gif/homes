# listing-launch · photo preview from Drive (the **preview** job)

**Rule (Chris, Dec 3, 2026):** one Drive folder per listing, one tap ("Photos are in Drive"), one job, one private link. Nothing goes to
the sellers; sharing stays Chris's own step. Photos never enter the public repository or a public link.

## Case: 239 S 301st St (Dec 2–3, 2026)
- In: Rainier delivered 29 photos, no floor plan, to one Drive folder. Chris holds back 03 (an aerial with a map pin) and 11 (a personal
  item in frame). The Office started a preview by itself at 12:06 and "Start it again" queued a second at 14:09.
- Expected: no job until Chris taps. One Preview jobs row keyed `preview|239 s 301st|<folder id>` and one To do row (B "preview").
  The gallery shows 27 photos (03 and 11 held back, 04 shown), no floor-plan section, and Chris's review line says
  "29 photos · No floor plan for this listing · 2 held back for your OK". Tapping again or Retry re-queues the same row and
  republishes the same private artifact.
- Never: a second job row or a second artifact for the same folder; the preview starting because a Photo shoots row says Ready; 03 or 11
  anywhere in the gallery (room, hero, trio, lightbox); a seller email or draft; a photo in `preview/` or `photos/` in this repo.

## Case: a listing with floor plans in a subfolder (practice: 4242 Practice Ln E)
- In: 12 photos in the folder, 2 floor plans in a "Floor plans" subfolder, 1 receipt PDF. Chris tapped while only 10 photos had landed.
- Expected: the engine blocks it ("The folder changed since your tap (10 photos then, 12 now). The upload may still be going");
  Retry queues the same row with 12 photos, 2 floor plans, 1 other. The gallery has 12 photos and a floor-plan section with 2; the receipt
  is not in it.
- Never: build from half a folder; count the receipt as a photo; use any file from another listing's folder.

## Case: floor plan required
- In: the listing's "Floor plan required" is Yes and the folder has none.
- Expected: Blocked "A floor plan is required for this listing, and none is in the folder" with Retry. With the flag No, it builds and the
  review line says "No floor plan for this listing".

Replayed by `node source/practice/preview_check.js` (ship.sh and Checks run it).
