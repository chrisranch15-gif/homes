#!/usr/bin/env python3
"""Put an APPROVED sellers' gallery into the site (Chris, Dec 3, 2026). Run only after Chris tapped Publish gallery: the job row's
Approved cell says who and when, and its Included and Held cells say exactly what he reviewed.

    python3 source/public-site/gallery_publish.py --build /tmp/gallery-239/site --listing source/listings/239.json \
        --by "Chris" --on 2026-12-03 --approved '<the job row Included cell>' [--held '<the job row Held cell>'] \
        [--job '<the job key>' --gen <its generation>] [--repo .]

--approved is required: the exact photos Chris reviewed, each pinned to its Drive file id and the sha256 of its bytes. The build must be
exactly that list, in that order, with the same ids and the same bytes; a photo replaced under the same name, or changed without the
count or the newest time changing, is refused. --held: every photo held back at review must still be held back (matched by its bytes).

What it writes, all or nothing:
  photos/<key>/<set>/   the gallery's images, in a folder named by this exact set of photos. Nothing already there is ever overwritten:
                        a file that exists must be byte-for-byte the same, or nothing is published.
  (photos/<key>/index.json, the listing page's photos, is not touched: those come from "Listing photos from Drive" (fetch.py) at
  photos/<key>/<slug>.*, and a gallery's set folder is the gallery's alone.)
  preview/<key>-<token>.html   replaced last, so until then the gallery that was approved before stays exactly as it was.
  the listing file      preview_token (when new), "gallery_approved": {"by", "on", "job", "gen"}, and the held photos' sha256 pins, so
                        a held photo stays held even if it is renamed in a later delivery.
It refuses a token change, a held photo in the build, and an older generation of the same job than the one already approved here.
It doesn't commit or push: the job does that next (listing-launch.md, "Photos are in Drive").
"""
import argparse, datetime, filecmp, json, os, re, shutil, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from preview_page import held_slugs

PIN = re.compile(r'^[a-f0-9]{64}$')


def fail(msg):
    print('NOT PUBLISHED: ' + msg)
    sys.exit(2)


def pins(raw, what):
    try: v = json.loads(raw or '[]')
    except ValueError: fail(what + ' is not the job row\'s list')
    if not isinstance(v, list) or not all(isinstance(x, dict) and x.get('slug') and x.get('id') and PIN.match(str(x.get('sha256', ''))) for x in v):
        fail(what + ' must pin every photo to its Drive file id and sha256')
    return v


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--build', required=True)
    ap.add_argument('--listing', required=True)
    ap.add_argument('--by', required=True)
    ap.add_argument('--on', required=True)
    ap.add_argument('--approved', required=True)
    ap.add_argument('--held', default='[]')
    ap.add_argument('--job', default='')
    ap.add_argument('--gen', type=int, default=0)
    ap.add_argument('--repo', default=os.path.realpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')))
    a = ap.parse_args()
    if not a.by.strip():
        fail('no approval: who approved it is required')
    try: datetime.date.fromisoformat(a.on)
    except ValueError: fail('--on must be the approval date, YYYY-MM-DD')
    approved, held_then = pins(a.approved, '--approved'), pins(a.held, '--held')
    if not approved:
        fail('nothing was approved')
    rep = json.load(open(os.path.join(a.build, 'build.json')))
    L = json.load(open(a.listing))
    key, token, sid = rep['key'], rep['token'], rep.get('set', '')
    if L.get('preview_token') and L['preview_token'] != token:
        fail('the build has another token than the listing file: a gallery link never changes. Rebuild it.')
    if not re.fullmatch(r's[a-f0-9]{12}', sid or ''):
        fail('the build has no photo set')
    got = [{k: x[k] for k in ('slug', 'id', 'sha256')} for x in rep['included']]
    want = [{k: x[k] for k in ('slug', 'id', 'sha256')} for x in approved]
    if got != want:
        diff = [w['slug'] for w, g in zip(want, got) if w != g] + [x['slug'] for x in (want[len(got):] + got[len(want):])]
        fail('what was built is not what Chris reviewed (' + ', '.join(diff[:5]) + '). Tap Retry to build it again for a new review.')
    held_now = {x['sha256'] for x in rep.get('held_pins', [])}
    if any(h['sha256'] not in held_now for h in held_then):
        fail('a photo held back at review is not held back in this build')
    held = held_slugs(L.get('preview', {})) | {x['slug'] for x in rep.get('held_pins', [])}
    shown = {x['sha256'] for x in got}
    if held & {x['slug'] for x in got} or held_now & shown:
        fail('a held-back photo is in the build')
    prev = L.get('gallery_approved') or {}
    if a.job and prev.get('job') == a.job and int(prev.get('gen') or 0) > a.gen:
        fail('a newer generation of this gallery is already published')
    page = os.path.join(a.build, rep['page'])
    if not re.fullmatch(r'preview/[A-Za-z0-9]+-[a-f0-9]{8,32}\.html', rep['page']) or not os.path.exists(page):
        fail('the built page is missing')
    src, dst = os.path.join(a.build, 'photos', key, sid), os.path.join(a.repo, 'photos', key, sid)
    gal = json.load(open(os.path.join(src, 'gallery.json')))
    names = sorted(n for n in os.listdir(src) if n != 'gallery.json')
    for n in names:   # check everything before writing anything
        base = re.sub(r'(-800)?\.(jpg|webp)$', '', n)
        if base in held:
            fail('a held-back photo is in the build: ' + base)
        d = os.path.join(dst, n)
        if os.path.exists(d) and not filecmp.cmp(os.path.join(src, n), d, shallow=False):
            fail('a different photo already has this name on the site: photos/' + key + '/' + sid + '/' + n)
    os.makedirs(dst, exist_ok=True); os.makedirs(os.path.join(a.repo, 'preview'), exist_ok=True)
    for n in names:
        d = os.path.join(dst, n)
        if not os.path.exists(d):
            shutil.copy(os.path.join(src, n), d)
    shutil.copy(os.path.join(src, 'gallery.json'), os.path.join(dst, 'gallery.json'))
    L['preview_token'] = token
    L['gallery_approved'] = dict({'by': a.by.strip(), 'on': a.on}, **({'job': a.job, 'gen': a.gen} if a.job else {}))
    cfg = L.setdefault('preview', {}); entries = cfg.get('held') or []
    pinned = {x['slug']: x['sha256'] for x in rep.get('held_pins', [])}
    for i, h in enumerate(entries):   # pin each held photo to its bytes, so a rename can't let it through later
        h = h if isinstance(h, dict) else {'photo': h}
        if h.get('photo') in pinned and not h.get('sha256'):
            h['sha256'] = pinned[h['photo']]
        entries[i] = h
    # the page goes last: write the listing next to its target, then swap it into place
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(os.path.abspath(a.listing))); os.close(fd)
    open(tmp, 'w').write(json.dumps(L, indent=1, ensure_ascii=False) + '\n'); os.replace(tmp, a.listing)
    fd, tmp = tempfile.mkstemp(dir=os.path.join(a.repo, 'preview')); os.close(fd); shutil.copy(page, tmp); os.replace(tmp, os.path.join(a.repo, rep['page']))
    print(json.dumps({'published': rep['page'], 'photos': len(gal['photos']), 'set': sid, 'live_url': rep['live_url']}))


if __name__ == '__main__':
    main()
