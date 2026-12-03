#!/usr/bin/env python3
"""The sellers' private photo preview, built from a listing's Drive folder (Chris, Dec 3, 2026).

    python3 source/public-site/drive_preview.py --listing source/listings/239.json --manifest job-manifest.json \
        --files /tmp/preview-239/drive --out /tmp/preview-239/site [--key 239]

--manifest  the job's Manifest cell from the "Preview jobs" tab (a JSON list: id, name, kind, size, modified, path).
--files     where the builder saved exactly those files from Drive, each named by its Drive file id (any extension).
--out       an empty folder OUTSIDE this repository: index.html + photos/ go there, then get published as a PRIVATE
            claude.ai artifact (listing-launch.md, "Photo preview from Drive"). The photos never enter the public repo.

Same design as the 239 preview (preview_page.render). Only the manifest's files are used: a file in --files that the
manifest doesn't name is ignored, and a manifest file that's missing stops the build. Held-back photos (the listing's
preview "held", waiting on Chris) are left out; with no floor plan, the floor-plan section is left out.
Writes <out>/build.json: what went in, so the job row and Chris's review can say it plainly.
"""
import argparse, json, os, re, shutil, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from preview_page import render, held_slugs

ROOT = os.path.realpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))


def slug(name):
    base = re.sub(r'\.[A-Za-z0-9]{2,5}$', '', name)
    return re.sub(r'[^a-z0-9]+', '-', base.lower()).strip('-') or 'photo'


def find(files_dir, fid):
    for n in sorted(os.listdir(files_dir)):
        if n == fid or os.path.splitext(n)[0] == fid:
            return os.path.join(files_dir, n)
    return None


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
    a = ap.parse_args()
    out = os.path.realpath(a.out)
    if out == ROOT or out.startswith(ROOT + os.sep):
        fail('the gallery holds the sellers\' photos and never goes inside the public repository. Use a folder outside it.')
    L = json.load(open(a.listing))
    key = a.key or (re.match(r'\d+', L.get('address', '')) or [''])[0] or 'home'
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
        items.append((s, f, src))
    if not any(f['kind'] == 'photo' for _, f, _ in items):
        fail('no photos in the manifest')

    held = held_slugs(L.get('preview', {}))
    lost = sorted(held - {s for s, _, _ in items})
    if lost:                        # privacy fails closed: a held-back photo renamed in a new delivery must never slip through
        fail('held-back photo(s) ' + ', '.join(lost) + ' match no file in the folder. Check the names and update "held" in '
             + os.path.basename(a.listing) + ' before the preview is built', 5)
    if os.path.exists(out) and os.listdir(out):
        mine = {'index.html', 'photos', 'build.json'}
        if set(os.listdir(out)) - mine:
            fail('--out already holds other files. Use a new, empty folder (only an earlier preview build is cleared)')
        for n in os.listdir(out):   # a retry rebuilds the same gallery from scratch: nothing from an older folder survives
            pth = os.path.join(out, n)
            shutil.rmtree(pth) if os.path.isdir(pth) else os.remove(pth)
    os.makedirs(os.path.join(out, 'photos'), exist_ok=True)
    used = []
    for s, f, src in items:
        if s in held:
            continue
        if src.lower().endswith('.pdf'):
            if not shutil.which('pdftoppm'):
                fail(f'{f["name"]} is a PDF and this computer can\'t turn it into a picture (pdftoppm)', 4)
            png = os.path.join(out, s + '.png')
            subprocess.run(['pdftoppm', '-png', '-r', '110', '-singlefile', src, png[:-4]], check=True)
            src = png
        im = ImageOps.exif_transpose(Image.open(src)).convert('RGB')
        for w, suffix in ((1600, ''), (800, '-800')):
            x = im.copy(); x.thumbnail((w, w * 2))
            x.save(os.path.join(out, 'photos', f'{s}{suffix}.webp'), 'WEBP', quality=82, method=4)
        if src.endswith('.png') and os.path.dirname(src) == out:
            os.remove(src)
        used.append((s, f))

    have = [s for s, _ in used]
    plans = [s for s, f in used if f['kind'] == 'plan']
    page, total, groups = render(L, key, have, plans, 'photos/', og='')
    open(os.path.join(out, 'index.html'), 'w').write(page)
    shown = {s for _, ss in groups for s in ss} | set(plans)
    for s, _ in used:               # a photo left off the page (skip) isn't published beside it either
        if s not in shown:
            for suffix in ('', '-800'):
                os.remove(os.path.join(out, 'photos', f'{s}{suffix}.webp'))
    rep = {'photos': sum(1 for s, f in used if f['kind'] == 'photo' and s in shown), 'plans': len(plans),
           'held': sorted(s for s, f, _ in items if s in held), 'files': [f['id'] for s, f in used if s in shown],
           'no_floor_plan': not plans, 'total_shown': total}
    json.dump(rep, open(os.path.join(out, 'build.json'), 'w'), indent=1)
    print(json.dumps(rep))


if __name__ == '__main__':
    main()
