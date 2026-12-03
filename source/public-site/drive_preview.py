#!/usr/bin/env python3
"""The sellers' photo gallery, built from a listing's Drive folder (Chris, Dec 3, 2026).

    python3 source/public-site/drive_preview.py --listing source/listings/239.json --manifest job-manifest.json \
        --files /tmp/gallery-239/drive --out /tmp/gallery-239/site [--key 239] [--token <from the job row>] [--origin https://homes.ranchpnw.com]

--manifest  the job's Manifest cell from the "Preview jobs" tab (a JSON list: id, name, kind, size, modified, path).
--files     where the builder saved exactly those files from Drive, each named by its Drive file id (any extension).
--out       an empty folder OUTSIDE this repository. It gets:
              preview/<key>-<token>.html   the gallery as it will be live (unlisted, noindex, no sign-in), photos at /photos/<key>/
              photos/<key>/                the shown photos and plans, sized like "Listing photos from Drive" (<slug>.jpg, .webp, -800.webp)
                                           plus gallery.json (their index entries)
              review.html, brand/          Chris's private review copy: the same page with relative paths, for a private claude.ai artifact
              build.json                   what went in (the "What will be shared" summary reads it)
            Nothing goes into the repository here. Only after Chris taps Publish gallery does gallery_publish.py copy preview/ and photos/
            into it (listing-launch.md, "Photos are in Drive").
--token     the gallery's token when the listing file has none yet (kept on the job row until publishing writes it to the listing).
            The listing's preview_token always wins: a gallery's link never changes.
--hold      held-back photos already pinned on the job row (its Held cell: [{slug, id, sha256}]): a held photo stays held even if it was
            renamed, because it is matched by the sha256 of its bytes as well as by its name.

Every photo is pinned to what it is, not what it's called: its Drive file id and the sha256 of the downloaded bytes (and the bytes must
be the manifest's size). build.json lists them ("included" and "held_pins"), and gallery_publish.py publishes only exactly those.
The gallery's images go in their own folder named by that exact set (photos/<key>/<set>/), so a new set never overwrites the photos a
live gallery already shows; until the new page replaces it, the approved gallery stays exactly as it was.

Same design as the 13157 and 239 pages (preview_page.render). Only the manifest's files are used: a file in --files that the manifest
doesn't name is ignored, and a manifest file that's missing stops the build. Held-back photos (the listing's preview "held", waiting on
Chris) and skipped near-duplicates (preview "skip") are never sized or copied. With no floor plan, there is no floor-plan section or stat.
"""
import argparse, hashlib, json, os, re, secrets, shutil, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from preview_page import render, held_slugs, opening

ROOT = os.path.realpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
SIG = os.path.join(ROOT, 'brand', 'chris-ranch-signature-v2.png')
FORWARD = 'Anyone who receives this link can open and forward it. No sign-in.'


def slug(name):   # the same rule as source/photos/fetch.py, so a gallery photo and a listing photo share one name
    base = re.sub(r'\.[A-Za-z0-9]{2,5}$', '', name)
    return re.sub(r'[^a-z0-9]+', '-', base.lower()).strip('-') or 'photo'


def find(files_dir, fid):
    for n in sorted(os.listdir(files_dir)):
        if n == fid or os.path.splitext(n)[0] == fid:
            return os.path.join(files_dir, n)
    return None


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def fail(msg, code=2):
    print('BUILD STOPPED: ' + msg)
    sys.exit(code)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--listing', required=True)
    ap.add_argument('--manifest', required=True)
    ap.add_argument('--files', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--key', default='')
    ap.add_argument('--token', default='')
    ap.add_argument('--origin', default='https://homes.ranchpnw.com')
    ap.add_argument('--hold', default='[]')
    a = ap.parse_args()
    out = os.path.realpath(a.out)
    if out == ROOT or out.startswith(ROOT + os.sep):
        fail('the build folder must be outside the repository. Only an approved gallery goes in, through gallery_publish.py.')
    L = json.load(open(a.listing))
    key = a.key or L.get('key') or (re.match(r'\d+', L.get('address', '')) or [''])[0] or 'home'
    if not re.fullmatch(r'[A-Za-z0-9]+', key):
        fail('the listing key must be letters and numbers only')
    token = L.get('preview_token') or a.token or secrets.token_hex(5)
    if not re.fullmatch(r'[a-f0-9]{8,32}', token):
        fail('the gallery token must be 8 to 32 lowercase hex characters')
    man = json.load(open(a.manifest))
    if not isinstance(man, list) or not man:
        fail('the manifest is empty')

    from PIL import Image, ImageOps
    items, seen = [], {}
    for f in man:
        if f.get('kind') not in ('photo', 'plan'):
            continue
        s = slug(f['name'])
        if f.get('kind') == 'plan' and 'floor' not in s:
            s = 'floor-plan-' + s   # one rule for "is this a floor plan" everywhere: the engine decided; the slug says so
        n = seen.get(s, 0); seen[s] = n + 1
        if n:
            s = f'{s}-{n + 1}'      # two files with one name (in two subfolders) stay two photos
        src = find(a.files, f['id'])
        if not src:
            fail(f'{f["name"]} is in the manifest but wasn\'t downloaded (file id {f["id"]})', 3)
        if f.get('size') and os.path.getsize(src) != int(f['size']):
            fail(f'{f["name"]} isn\'t the file that was counted (its size changed since the tap). Tap Retry', 6)
        f = dict(f, sha256=sha256(src))
        items.append((s, f, src))
    if not any(f['kind'] == 'photo' for _, f, _ in items):
        fail('no photos in the manifest')

    cfg = L.get('preview', {})
    try: pins = json.loads(a.hold or '[]')
    except ValueError: fail('--hold is not the job row\'s Held list')
    entries = [h if isinstance(h, dict) else {'photo': h} for h in (cfg.get('held') or [])]
    held_hash = {h['sha256'] for h in entries if h.get('sha256')} | {p['sha256'] for p in pins if isinstance(p, dict) and p.get('sha256')}
    by_slug, by_hash = {s for s, _, _ in items}, {f['sha256'] for _, f, _ in items}
    lost = sorted(h.get('photo') or h.get('sha256') for h in entries if h.get('photo') not in by_slug and h.get('sha256') not in by_hash)
    if lost:                        # privacy fails closed: a held-back photo renamed in a new delivery (and not pinned by its bytes) never slips through
        fail('held-back photo(s) ' + ', '.join(lost) + ' match no file in the folder. Check the names and update "held" in '
             + os.path.basename(a.listing) + ' before the gallery is built', 5)
    # held: by its name, or by its bytes (a renamed held photo is still held)
    held = held_slugs(cfg) | {s for s, f, _ in items if f['sha256'] in held_hash}
    skip = set(cfg.get('skip') or [])
    if os.path.exists(out) and os.listdir(out):
        mine = {'preview', 'photos', 'review.html', 'brand', 'build.json'}
        if set(os.listdir(out)) - mine:
            fail('--out already holds other files. Use a new, empty folder (only an earlier gallery build is cleared)')
        for n in os.listdir(out):   # a retry rebuilds the same gallery from scratch: nothing from an older folder survives
            pth = os.path.join(out, n)
            shutil.rmtree(pth) if os.path.isdir(pth) else os.remove(pth)
    # The page decides what it shows (groups, plans, skips); only those photos are sized. Held and skipped photos never are.
    keep = [(s, f, src) for s, f, src in items if s not in held and s not in skip]
    have = [s for s, _, _ in keep]
    plans = [s for s, f, _ in keep if f['kind'] == 'plan']
    pics = {s: 1 for s in have if s not in plans}
    hero = opening(L, [[t, [s for s in ss if s in pics]] for t, ss in (cfg.get('groups') or L.get('groups') or [])], pics)   # = the page's opening photo
    _, _, groups = render(L, key, have, plans, '/')
    shown = {s for _, ss in groups for s in ss} | set(plans)
    pinned = {s: f for s, f, _ in keep if s in shown}
    sid = 's' + hashlib.sha256('\n'.join(f'{s} {pinned[s]["id"]} {pinned[s]["sha256"]}' for s in sorted(pinned)).encode()).hexdigest()[:12]   # this exact set
    pdir = os.path.join(out, 'photos', key, sid)
    os.makedirs(pdir, exist_ok=True); os.makedirs(os.path.join(out, 'preview'), exist_ok=True)
    B = f'/photos/{key}/{sid}/'
    page, total, groups = render(L, key, have, plans, B, og=f'{a.origin}{B}{hero}.webp' if hero else '')
    review, _, _ = render(L, key, have, plans, f'photos/{key}/{sid}/', og='', brand='.')
    index = []
    for s, f, src in keep:
        if s not in shown:
            continue
        if src.lower().endswith('.pdf'):
            if not shutil.which('pdftoppm'):
                fail(f'{f["name"]} is a PDF and this computer can\'t turn it into a picture (pdftoppm)', 4)
            png = os.path.join(out, s + '.png')
            subprocess.run(['pdftoppm', '-png', '-r', '110', '-singlefile', src, png[:-4]], check=True)
            src = png
        im = ImageOps.exif_transpose(Image.open(src)).convert('RGB')
        big = im.copy(); big.thumbnail((1600, 1600))
        big.save(os.path.join(pdir, s + '.jpg'), quality=84, optimize=True, progressive=True)
        big.save(os.path.join(pdir, s + '.webp'), quality=80)
        small = im.copy(); small.thumbnail((800, 800)); small.save(os.path.join(pdir, s + '-800.webp'), quality=78)
        if src.endswith('.png') and os.path.dirname(src) == out:
            os.remove(src)
        index.append({'slug': s, 'title': re.sub(r'^\d+-', '', os.path.splitext(f['name'])[0]), 'w': big.width, 'h': big.height, 'id': f['id'], 'sha256': f['sha256'], 'kind': f['kind']})
    page_path = os.path.join(out, 'preview', f'{key}-{token}.html')
    open(page_path, 'w').write(page)
    open(os.path.join(out, 'review.html'), 'w').write(review)
    if os.path.exists(SIG):
        os.makedirs(os.path.join(out, 'brand'), exist_ok=True); shutil.copy(SIG, os.path.join(out, 'brand'))
    json.dump({'listing': key, 'credit': L.get('credit', ''), 'photos': [{k: x[k] for k in ('slug', 'title', 'w', 'h')} for x in index]},
              open(os.path.join(pdir, 'gallery.json'), 'w'), indent=1)
    order = [s for _, ss in groups for s in ss] + plans
    rep = {'key': key, 'token': token, 'set': sid, 'page': f'preview/{key}-{token}.html', 'live_url': f'{a.origin}/preview/{key}-{token}.html',
           'photos': sum(1 for x in index if x['kind'] == 'photo'), 'plans': len(plans), 'total_shown': total,
           'included': [{'slug': s, 'id': pinned[s]['id'], 'sha256': pinned[s]['sha256']} for s in order],
           'held': sorted(s for s, _, _ in items if s in held), 'held_pins': [{'slug': s, 'id': f['id'], 'sha256': f['sha256']} for s, f, _ in items if s in held],
           'skipped': sorted(s for s, _, _ in items if s in skip and s not in held),
           'files': [x['id'] for x in index], 'no_floor_plan': not plans, 'hero': hero, 'forward': FORWARD}
    json.dump(rep, open(os.path.join(out, 'build.json'), 'w'), indent=1)
    print(json.dumps(rep))


if __name__ == '__main__':
    main()
