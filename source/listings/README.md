# Listing facts

One file per listing (`<street number>.json`). The listing page, seller portal, launch plan, signs and
social posts all read from it, so a fact is entered once.

## Listing input sheet (NWMLS Form 1 in TransactionDesk)

With Realist and the TransactionDesk input sheet open in Chrome, Claude copies public-record facts across
and saves them here. Copied from Realist (public record): subdivision/building name (from the legal
description), garage sq ft, sq ft and lot-size source, tax year and annual taxes, owner city/state,
occupant type, bank/REO, builder, style code, new construction, roof, heating, cooling, parking, basement,
HOA and common-interest community (when the legal description says condo), school district, middle and
high school.

Left for Chris (judgment or not in public record): price and dates, compensation, elementary school when the
district has more than one boundary, beds and baths by floor, exterior, energy source, sewer, appliances,
floor coverings, HOA dues and contact, remarks, showing instructions, condition.

## The sellers' photo preview (`preview`)

`hero` (a fallback), `trio` and `groups` (rooms in walk-through order) set up the sellers' gallery: an unlisted page anyone with the link can open and
forward (`source/public-site/drive_preview.py`, built from the listing's Drive folder; see listing-launch.md, "Photo preview from Drive"). The gallery's
photos live in `photos/<key>/<set>/`, a folder named by the exact set of photos Chris approved, so a new set never overwrites a live one.
- The opening photo (the hero and viewer photo 1) is the first photo of the group titled Front, Outside or Exterior; `preview.hero`
  is Chris's override.
- `preview_token`: the link's token (`preview/<key>-<token>.html`). Never regenerate it once the sellers have the link.
- `gallery_approved`: `{"by": <who>, "on": "YYYY-MM-DD", "job": <job key>, "gen": <generation>}`, Chris's approval to publish, written
  by `gallery_publish.py` (an older generation of the same job is never published over a newer one). Without it, private_paths.py
  refuses the page.
- `skip`: near-duplicates left out of the gallery.
- `held`: photos held back **until Chris says they can show**, each `{"photo": <slug>, "why": <a few plain words>, "until": ...}`.
  Kept apart from `skip` on purpose: a held photo is left off every page (preview gallery, hero, trio, lightbox and the public listing
  page) and Chris's review says how many are waiting on him. Keep the "why" plain and free of personal details (this file is public).
  Once a gallery is published, each held entry also gets `"sha256"` (the bytes of that photo), so it stays held even if a later delivery
  renames it. A held entry with no sha256 that matches no file stops the build: check the names, never drop the entry to get past it.
