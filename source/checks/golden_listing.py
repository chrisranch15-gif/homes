"""The Golden Listing Test (founder's mandate, Dec 2, 2026): a fictional listing goes through the real listing-page builder in a
scratch copy of the repo, and the result is checked the way a seller would: it builds, the facts are right, nothing reads "None" or
"undefined", every photo loads, it opens without errors on a phone and a desktop, the copy rules pass, and a home without an MLS number
is kept out of search engines (noindex). Then the same home with an MLS number must be indexable. noindex is search behavior only, not
access control: anyone with the link can open the page, and this test does not claim otherwise. Run: python3 source/checks/golden_listing.py
Fictional data only (1234 Golden Test Ln, Testville); nothing is written to the real repo."""
import json, os, re, shutil, subprocess, sys, tempfile, html
from PIL import Image, ImageDraw
R = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
fails = []
def check(ok, what):
    print(('ok   ' if ok else 'FAIL ') + what)
    if not ok: fails.append(what)

def scratch():
    t = tempfile.mkdtemp(prefix='golden-')
    shutil.copytree(os.path.join(R, 'source'), os.path.join(t, 'source'))
    os.makedirs(os.path.join(t, 'photos'))
    for f in os.listdir(os.path.join(R, 'photos')):
        p = os.path.join(R, 'photos', f)
        if os.path.isfile(p) and f.startswith('chris-ranch'): shutil.copy(p, os.path.join(t, 'photos', f))
    return t

def photos(t, key, n=6):
    d = os.path.join(t, 'photos', key); os.makedirs(d)
    colors = [(176, 152, 120), (120, 140, 150), (150, 120, 110), (110, 140, 110), (160, 160, 150), (130, 120, 150)]
    idx = []
    for i in range(1, n + 1):
        slug = f'golden-{i}'; img = Image.new('RGB', (1600, 1066), colors[(i - 1) % 6]); ImageDraw.Draw(img).text((60, 60), f'Golden test photo {i}', fill=(255, 255, 255))
        img.save(os.path.join(d, slug + '.jpg'), quality=80); img.save(os.path.join(d, slug + '.webp')); img.resize((800, 533)).save(os.path.join(d, slug + '-800.webp'))
        idx.append({'slug': slug, 'title': f'Room {i}', 'w': 1600, 'h': 1066})
    json.dump({'listing': key, 'credit': '', 'photos': idx}, open(os.path.join(d, 'index.json'), 'w'))

def run_build(t, L):
    json.dump(L, open(os.path.join(t, 'source', 'listings', L['key'] + '.json'), 'w'))
    out = os.path.join(t, L['key'] + '.html')
    if os.path.exists(out): os.remove(out)
    return subprocess.run([sys.executable, os.path.join(t, 'source', 'public-site', 'listing.py'), L['key']], capture_output=True, text=True, cwd=t)

def refuses(t, L, why):   # the build must stop and write no page (an older page already there is the publish gate's job, below)
    r = run_build(t, L); check(r.returncode != 0 and not os.path.exists(os.path.join(t, L['key'] + '.html')), why)

def build(t, L):
    r = run_build(t, L)
    out = os.path.join(t, L['key'] + '.html')
    check(r.returncode == 0 and os.path.exists(out), 'the page builds' + ('' if r.returncode == 0 else ': ' + (r.stderr or r.stdout)[-300:]))
    return open(out).read() if os.path.exists(out) else ''

def robots(h):   # the actual <meta name=robots> directive, not a substring anywhere on the page
    m = re.search(r'<meta\s+[^>]*name=["\']robots["\'][^>]*>', h, re.I)
    c = re.search(r'content=["\']([^"\']*)', m.group(0), re.I) if m else None
    return {x.strip().lower() for x in (c.group(1) if c else '').split(',') if x.strip()}

def visible(h): return html.unescape(re.sub(r'<[^>]+>', ' ', re.sub(r'<(script|style)[\s\S]*?</\1>', ' ', h)))

def browser(path, t):
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        check(False, 'playwright is installed'); return
    chrome = shutil.which('google-chrome') or shutil.which('chromium')
    with sync_playwright() as p:
        b = p.chromium.launch(**({'executable_path': chrome} if chrome else {}))
        for w, hgt, name in [(390, 844, 'phone'), (1440, 900, 'desktop')]:
            pg = b.new_page(viewport={'width': w, 'height': hgt}); errs = []
            pg.set_default_timeout(20000); pg.set_default_navigation_timeout(20000)   # a hung page fails the check instead of hanging CI
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.goto('file://' + path); pg.wait_for_timeout(1500)
            # Load every image for real: lazy images are made eager, the page is scrolled top to bottom, and each one is decoded.
            pg.evaluate("document.querySelectorAll('img[loading]').forEach(i => i.loading = 'eager')")
            for y in range(0, pg.evaluate('document.body.scrollHeight'), 600): pg.evaluate(f'window.scrollTo(0, {y})'); pg.wait_for_timeout(60)
            pg.evaluate("Promise.all([...document.images].map(i => i.decode().catch(() => null)))"); pg.wait_for_timeout(400)
            local = pg.evaluate("[...document.images].map(i => ({src: i.currentSrc || i.getAttribute('src') || '', ok: i.complete && i.naturalWidth > 0})).filter(x => x.src && !/^https?:/.test(x.src) || /golden-/.test(x.src))")
            broken = [x['src'] for x in local if not x['ok']]
            shown = {re.sub(r'(-800)?\.(webp|jpg)$', '', x['src'].split('/')[-1]) for x in local if x['ok']}
            want = {s for g in json.load(open(os.path.join(R, 'source', 'checks', 'golden', 'golden.json')))['groups'] for s in g[1]}
            check(want <= shown, f'every gallery photo is on the page and loads on a {name} ({len(want & shown)} of {len(want)})')
            words = len(pg.inner_text('body').split())
            check(not errs, f'opens without script errors on a {name}' + ('' if not errs else ': ' + errs[0][:200]))
            check(words > 60, f'has real content on a {name} ({words} words)')
            check(not broken, f'every local photo loads on a {name}' + ('' if not broken else ': ' + ', '.join(broken[:3])))
            pg.close()
        b.close()

def main():
    t = scratch()
    try:
        L = json.load(open(os.path.join(R, 'source', 'checks', 'golden', 'golden.json')))
        photos(t, L['key'])
        h = build(t, L); v = visible(h)
        check('$725,000' in v, 'the price shows as $725,000')
        check(re.search(r'\b3\s*bed', v, re.I) is not None and '2.5' in v, 'beds and baths show')
        check('2,150' in v, 'square feet show')
        check(not re.search(r'\b(None|undefined|NaN|null)\b', v), 'no None, undefined, NaN or null on the page')
        check('noindex' in robots(h), 'without an MLS number the page is kept out of search engines (noindex; search behavior only, not access control)')
        check('(253) 335-5630' in v, "Chris's direct line is on the page")
        check('Keller Williams Realty Puget Sound' in v, 'the brokerage is named in full')
        txt = os.path.join(t, 'golden.txt'); open(txt, 'w').write(v)
        r = subprocess.run([sys.executable, os.path.join(R, 'source', 'checks', 'copy_check.py'), '--kind', 'print', txt], capture_output=True, text=True)
        check(r.returncode == 0, 'the copy rules pass on the page words' + ('' if r.returncode == 0 else ': ' + (r.stdout + r.stderr)[-400:]))
        browser(os.path.join(t, L['key'] + '.html'), t)
        # the public page needs an MLS number, a real price and a recorded go-ahead (Codex, PR 13)
        h0 = build(t, dict(L, price=None)); check('Price coming soon' in visible(h0) and 'noindex' in robots(h0), 'no price and no MLS number builds a noindex Coming soon preview')
        REL = {'by': 'Golden Test Broker', 'on': '2026-12-04', 'mls': '9999999'}
        refuses(t, dict(L, price=None, mls='9999999', status='Active', release=REL), 'an MLS number with no price refuses to build')
        refuses(t, dict(L, price=0, mls='9999999', status='Active', release=REL), 'a zero price refuses to build')
        refuses(t, dict(L, price='725000', mls='9999999', status='Active', release=REL), 'a price written as text refuses to build')
        refuses(t, dict(L, mls='9999999', status='Active'), 'an MLS number with no release record refuses to build')
        for bad, what in [(True, 'true'), ('2026-12-04 Chris', 'free text'), ({'by': '', 'on': '2026-12-04', 'mls': '9999999'}, 'no one named'),
                          ({'by': 'Golden Test Broker', 'on': 'today', 'mls': '9999999'}, 'no real date'), ({'by': 'Golden Test Broker', 'on': '2026-12-04', 'mls': '1111111'}, 'another MLS number')]:
            refuses(t, dict(L, mls='9999999', status='Active', release=bad), 'a release marker that is ' + what + ' is not a recorded go-ahead: refuses to build')
        refuses(t, dict(L, mls='9999999', status='Coming soon', release=REL), 'an MLS number on a Coming soon listing (conflicting stage) refuses to build')
        refuses(t, dict(L, mls='9999999', status='Preparing', release=REL), 'an MLS number on a Preparing listing refuses to build')
        refuses(t, dict(L, status='Active'), 'Active with no MLS number (conflicting stage) refuses to build')
        refuses(t, dict(L, mls='99-99', status='Active', release=dict(REL, mls='99-99')), 'a malformed MLS number refuses to build')
        refuses(t, dict(L, mls=True, status='Active', release=REL), 'an MLS number that is not text refuses to build')
        L2 = dict(L, mls='9999999', status='Active', release=REL); h2 = build(t, L2)
        check('noindex' not in robots(h2), 'with an MLS number the page can be indexed')
        check('9999999' in visible(h2), 'the MLS number shows once it exists')
        browser(os.path.join(t, L2['key'] + '.html'), t)   # the active page gets the same phone and desktop checks
        # an old indexable page left behind when its listing stops passing can never be promoted: the publish gate blocks it
        gate = lambda: subprocess.run([sys.executable, os.path.join(t, 'source', 'checks', 'publish_gate.py'), t], capture_output=True, text=True)
        g = gate(); check(g.returncode == 0, 'the publish gate passes the valid indexable page' + ('' if g.returncode == 0 else ': ' + g.stdout[-300:]))
        json.dump(dict(L2, release=None), open(os.path.join(t, 'source', 'listings', L2['key'] + '.json'), 'w'))
        r = subprocess.run([sys.executable, os.path.join(t, 'source', 'public-site', 'listing.py'), L2['key']], capture_output=True, text=True, cwd=t)
        old = os.path.join(t, L2['key'] + '.html')
        check(r.returncode != 0 and os.path.exists(old) and 'noindex' not in robots(open(old).read()), 'setup: the failed build left the earlier indexable page in place (nothing is deleted)')
        g = gate(); check(g.returncode != 0 and L2['key'] + '.html' in g.stdout, 'the publish gate blocks that stale indexable page')
        json.dump(L2, open(os.path.join(t, 'source', 'listings', L2['key'] + '.json'), 'w'))
        open(old, 'a').write('<!-- edited by hand -->')
        g = gate(); check(g.returncode != 0 and 'stale or edited' in g.stdout, 'and blocks an indexable page that differs from what the builder makes now')
        build(t, L2); g = gate(); check(g.returncode == 0, 'rebuilt from its listing, the page passes again')
        os.rename(os.path.join(t, 'source', 'listings', L2['key'] + '.json'), os.path.join(t, 'source', 'listings', L2['key'] + '-renamed.json'))
        g = gate(); check(g.returncode != 0 and 'no listing file' in g.stdout, 'a built listing page whose listing file was renamed is blocked')
        os.remove(os.path.join(t, 'source', 'listings', L2['key'] + '-renamed.json'))
        g = gate(); check(g.returncode != 0 and 'no listing file' in g.stdout, 'and so is one whose listing file was removed')
        open(os.path.join(t, 'stray.html'), 'w').write('<!doctype html><title>Stray</title>')
        g = gate(); check(g.returncode != 0 and 'stray.html' in g.stdout, 'an unexplained extra page at the site root is blocked')
    finally:
        shutil.rmtree(t, ignore_errors=True)
    print(('FAILED: ' + str(len(fails))) if fails else 'PASS: the golden listing builds, reads right and opens on phone and desktop')
    sys.exit(1 if fails else 0)

main()
