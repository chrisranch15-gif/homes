# listing-launch · photos are in Drive (the **preview** job): the gallery and the seller portal

**Rule (Chris, Dec 3, 2026):** one Drive folder per listing, one tap ("Photos are in Drive"), one job, two outputs: a shareable gallery at
an unlisted link (no sign-in; anyone who gets it can open and forward it) and a private seller portal. The tap prepares both. Publishing
the gallery, enabling seller access and sending the links are each Chris's own, separate step. Nothing goes to the sellers from the job.

## Case: 239 S 301st St (Dec 2–3, 2026)
- In: Rainier delivered 29 photos, no floor plan, to one Drive folder. Chris holds back 03 (an aerial with a map pin) and 11 (a personal
  item in frame). The Sellers tab already has a 239 row with the sellers' names and email, a Phone column Chris added, and no code.
- Expected: no job until Chris taps. One Preview jobs row keyed `preview|239 s 301st|<folder id>` and one To do row. The tap makes the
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

Replayed by `node source/practice/preview_check.js`, `node source/checks/test_preview_status.js` and
`python3 source/checks/test_private_paths.py` (ship.sh and Checks run them).
