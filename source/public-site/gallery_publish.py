#!/usr/bin/env python3
"""Put an APPROVED sellers' gallery into the site (Chris, Dec 3, 2026). Run only after Chris tapped Publish gallery: the job row's
Approved cell says who and when, and that record is passed here.

    python3 source/public-site/gallery_publish.py --build /tmp/gallery-239/site --listing source/listings/239.json \
        --by "Chris" --on 2026-12-03 [--repo .] [--reviewed '<the job row Included cell>']

Copies the built page to preview/<key>-<token>.html and its photos into photos/<key>/ (never overwriting an existing photo with a
different one, never a held-back photo), adds the gallery's photos to photos/<key>/index.json, and writes the listing file's
preview_token (when new) and its approval record "gallery_approved": {"by", "on"}: source/checks/private_paths.py lets a preview/ page
ship only with that record. --reviewed refuses to publish anything other than exactly what Chris reviewed.
It doesn't commit or push: the job does that next (listing-launch.md, "Photos are in Drive").
"""
import argparse, datetime, json, os, re, shutil, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from preview_page import held_slugs


def fail(msg):
    print('NOT PUBLISHED: ' + msg)
    sys.exit(2)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--build', required=True)
    ap.add_argument('--listing', required=True)
    ap.add_argument('--by', required=True)
    ap.add_argument('--on', required=True)
    ap.add_argument('--repo', default=os.path.realpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')))
    ap.add_argument('--reviewed', default='')
    a = ap.parse_args()
    if not a.by.strip():
        fail('no approval: who approved it is required')
    try: datetime.date.fromisoformat(a.on)
    except ValueError: fail('--on must be the approval date, YYYY-MM-DD')
    rep = json.load(open(os.path.join(a.build, 'build.json')))
    L = json.load(open(a.listing))
    key, token = rep['key'], rep['token']
    if L.get('preview_token') and L['preview_token'] != token:
        fail('the build has another token than the listing file: a gallery link never changes. Rebuild it.')
    if a.reviewed:
        try: reviewed = json.loads(a.reviewed)
        except ValueError: fail('--reviewed is not the job row\'s Included list')
        if reviewed != rep['included']:
            fail('what was built is not what Chris reviewed. Build it again and bring it back to review.')
    held = held_slugs(L.get('preview', {}))
    if held & set(rep['included']):
        fail('a held-back photo is in the build: ' + ', '.join(sorted(held & set(rep['included']))))
    page = os.path.join(a.build, rep['page'])
    if not re.fullmatch(r'preview/[A-Za-z0-9]+-[a-f0-9]{8,32}\.html', rep['page']) or not os.path.exists(page):
        fail('the built page is missing')
    src, dst = os.path.join(a.build, 'photos', key), os.path.join(a.repo, 'photos', key)
    os.makedirs(dst, exist_ok=True); os.makedirs(os.path.join(a.repo, 'preview'), exist_ok=True)
    for n in sorted(os.listdir(src)):
        if n == 'gallery.json':
            continue
        base = re.sub(r'(-800)?\.(jpg|webp)$', '', n)
        if base in held:
            fail('a held-back photo is in the build: ' + base)
        d = os.path.join(dst, n)
        if not os.path.exists(d):   # a photo the site already has (e.g. from "Listing photos from Drive") keeps its own copy
            shutil.copy(os.path.join(src, n), d)
    idx_path, gal = os.path.join(dst, 'index.json'), json.load(open(os.path.join(src, 'gallery.json')))
    idx = json.load(open(idx_path)) if os.path.exists(idx_path) else {'listing': key, 'credit': gal.get('credit', ''), 'photos': []}
    have = {p['slug'] for p in idx['photos']}
    idx['photos'] += [p for p in gal['photos'] if p['slug'] not in have]
    json.dump(idx, open(idx_path, 'w'), indent=1)
    shutil.copy(page, os.path.join(a.repo, rep['page']))
    L['preview_token'] = token
    L['gallery_approved'] = {'by': a.by.strip(), 'on': a.on}
    json.dump(L, open(a.listing, 'w'), indent=1, ensure_ascii=False); open(a.listing, 'a').write('\n')
    print(json.dumps({'published': rep['page'], 'photos': len(gal['photos']), 'live_url': rep['live_url']}))


if __name__ == '__main__':
    main()
