"""homes.ranchpnw.com/office is retired (Chris, Dec 6, 2026): office/index.html in this repo is only a redirect to
office.ranchpnw.com that forgets the old Office's keys on this site. This checks that the redirect page
  1. is what ship.sh puts there (and ship.sh never builds the full Office into this repo),
  2. holds no key, Sheet ID or engine URL,
  3. covers every storage name the built Office uses (read from an inject_sites.py build, so a new key can't be missed),
  4. in a real browser: with no unsent work it removes only the Office's keys (listing-page, portal and Desk keys stay) and
     lands on office.ranchpnw.com with the #hash kept; with unsent clears or drafts, or storage it can't read, it clears
     nothing, writes nothing, shows none of the content and stays put with a plain link. (A write from another tab while it
     runs can't lose work: that path never deletes anything.)
Usage: python3 source/checks/test_office_redirect.py [--ship]"""
import json, os, re, subprocess, sys, tempfile
R = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
SRC = os.path.join(R, 'source/office/homes-redirect.html')
page = open(SRC).read()
built = open(os.path.join(R, 'office/index.html')).read()
ship = open(os.path.join(R, 'source/office/ship.sh')).read()
office = open(os.path.join(R, 'source/office/index.html')).read()
bad = []
def check(ok, what):
    print(('ok   ' if ok else 'FAIL ') + what)
    if not ok: bad.append(what)

# 1. what ships
SHIP = '--ship' in sys.argv   # run by ship.sh before it copies the page into place
if not SHIP: check(built == page, 'office/index.html is the redirect page (source/office/homes-redirect.html)')
check('cp "$HOMES/source/office/homes-redirect.html" "$HOMES/office/index.html"' in ship, 'ship.sh copies the redirect page to office/index.html')
check(not re.search(r'(cp|>)\s*[^\n]*\$STAGE[^\n]*"\$HOMES/office/', ship) and not re.search(r'>\s*"\$HOMES/office/', ship),
      'ship.sh never writes a built Office into this repo')
check(len(page) < 6000 and len(page.splitlines()) < 80, 'redirect page is small')

# 2. nothing private in it
for pat, what in [(r'script\.google(usercontent)?\.com|/macros/s/|AKfyc', 'engine URL'),
                  (r'docs\.google\.com|spreadsheets|googleapis', 'Sheet or Google endpoint'),
                  (r'[A-Za-z0-9_-]{25,}', 'long token (a key or Sheet ID)'),
                  (r'\bfetch\s*\(|XMLHttpRequest|sendBeacon|navigator\.|document\.cookie|@[a-z0-9-]+\.[a-z]', 'network call, cookie or address'),
                  (r'setItem|innerHTML|insertAdjacentHTML|document\.write', 'storage write or HTML injection (text only, it only reads and removes)')]:
    check(not re.search(pat, page), 'no ' + what)
check('https://office.ranchpnw.com/' in page and 'location.replace' in page and 'location.hash' in page, 'redirects to office.ranchpnw.com, keeping the #hash')
check(re.search(r'<a [^>]*href="https://office\.ranchpnw\.com/"', page) is not None, 'visible plain link fallback')
check(not re.search(r'<button|<textarea|<input|\.value\b|textContent|innerText', page), 'no button, box or text copied from storage onto the page')

# 3. every storage name the built Office uses (source/office/index.html plus what inject_sites.py adds: records.js,
#    improve.js, social.js) is either cleared, or is work not yet sent and kept on purpose
exact = re.findall(r"'([^']+)'", re.search(r'var EXACT = \[([^\]]*)\]', page).group(1))
prefix = re.findall(r"'([^']+)'", re.search(r'var PREFIX = \[([^\]]*)\]', page).group(1))
cleared = lambda n: n in exact or any(n.startswith(x) for x in prefix)
WORK = ['ranch.doneq', 'ranch.doneq.bad', 'ranch.doneq.op.', 'ranch.draft.']   # unsent clears and drafts: never shown, never deleted here
check(re.findall(r"'([^']+)'", re.search(r'var WORK = \[([^\]]*)\], WORKP = \[([^\]]*)\]', page).group(0)) == WORK, 'the page knows the unsent-work names')
fd, tmp = tempfile.mkstemp(suffix='.html'); os.close(fd)
subprocess.run([sys.executable, os.path.join(R, 'source/office/inject_sites.py'), os.path.join(R, 'source/office/index.html'),
                os.path.join(R, 'source/office/sites.json'), tmp], check=True, capture_output=True)
build = open(tmp).read(); os.remove(tmp)
names, unknown = set(), []
for arg in re.findall(r"\b(?:localStorage|sessionStorage)\.(?:getItem|setItem|removeItem)\(\s*([^,)]*)", build):
    m = re.match(r"'([^']*)'\s*(\+)?", arg)
    if m and m.group(1) == 'ranch.' and m.group(2): continue   # the Office's store(): its names are read below
    if m: names.add(m.group(1))   # a literal key, or a literal prefix ('imp:' + k)
    elif re.fullmatch(r'[A-Za-z_]\w*', arg.strip()) and re.search(r"\b(?:const|let|var)\s+%s\s*=\s*'([^']+)'" % arg.strip(), build):
        names.add(re.search(r"\b(?:const|let|var)\s+%s\s*=\s*'([^']+)'" % arg.strip(), build).group(1))
    else: unknown.append(arg)
check(not unknown, 'every storage key in the built Office is a name this test can read' + (' (not: %s)' % ', '.join(unknown) if unknown else ''))
check("localStorage.getItem('ranch.' + k)" in office, "the Office's store() keeps its names under 'ranch.'")
names |= {'ranch.' + n for n in re.findall(r"\bstore(?:Del|Keys)?\(\s*'([^']+)'", office)}
names |= {'ranch.' + m + '.' for m in re.findall(r"(?:const|let) DONEQ_P = '([^']+)\.'", office)}
names |= {'ranch.' + m + '.' for m in re.findall(r"function draftKey\(.*?return '([a-z]+)\.'", office)}
check(len(names) >= 15 and {'ranch.officeKey', 'ranch.socdrafts', 'ranch.socsched', 'imp:', 'ranch.doneq.op.', 'ranch.draft.'} <= names,
      'found the built Office storage names (%d)' % len(names))
miss = sorted(n for n in names if not cleared(n) and n not in WORK)
check(not miss, 'redirect clears every Office name (unsent work only when empty)' + (' (missing: %s)' % ', '.join(miss) if miss else ''))
hit = sorted(n for n in WORK if cleared(n) or cleared(n + 'x'))
check(not hit, 'unsent work (ranch.doneq, ranch.doneq.bad, ranch.doneq.op.*, ranch.draft.*) is never cleared unseen' + (' (would clear: %s)' % ', '.join(hit) if hit else ''))
check(not re.search(r'sessionStorage|indexedDB|document\.cookie|caches\.', build), 'the built Office keeps nothing outside localStorage')

# 4. in a real browser
try:
    import shutil
    from playwright.sync_api import sync_playwright
    chrome = shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('chromium-browser')   # as open_check.py
except ImportError:
    check(False, 'playwright installed (pip install playwright && python -m playwright install chromium)'); sys.exit(1)
OFFICE_KEYS = ['ranch.officeKey', 'ranch.sheet', 'ranch.inbox', 'ranch.bounces', 'ranch.theme', 'ranch.done', 'ranch.done.owner',
               'ranch.done.abc123', 'ranch.photosend.19917', 'ranch.socdrafts', 'ranch.socsched', 'imp:use', 'imp:ses', 'imp:order:Office', 'imp:hidden:Office']
KEEP = ['ranch.v', 'ranch.seller.code', 'ranch.seller.code.last', 'ranch.buyer.code', 'ranch.prepopen', 'lc.state', 'ranch.something.new']
EMPTY_WORK = {'ranch.doneq': '[]', 'ranch.doneq.bad': '', 'ranch.draft.1.a.seller': '{"body":"  ","subject":""}'}   # nothing unsent
DRAFT = 'Hi Pat, the inspection is <b>Friday</b> at 10.'
WORK_ITEMS = {'ranch.draft.19917.tehaleh.seller': '{"subject":"Inspection","body":%s}' % json.dumps(DRAFT), 'ranch.doneq.op.x1': '{"op":"x1","id":"m1"}'}
def seed(extra): return '<script>%s;sessionStorage.setItem("ranch.by","x")</script>' % ';'.join(
    'localStorage.setItem(%s,%s)' % (json.dumps(k), json.dumps(v)) for k, v in dict([(k, '1') for k in OFFICE_KEYS + KEEP], **extra).items())
SEED = {}
def serve(route):
    u = route.request.url
    if u.startswith('https://homes.ranchpnw.com/office/?blocked'):   # a browser that refuses storage: reading it throws
        return route.fulfill(status=200, content_type='text/html', body=page.replace('<head>', '<head><script>Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } })</script>', 1))
    if u.startswith('https://homes.ranchpnw.com/office/'): return route.fulfill(status=200, content_type='text/html', body=page)
    if u.startswith('https://homes.ranchpnw.com/seed'): return route.fulfill(status=200, content_type='text/html', body=seed(SEED))
    if u.startswith('https://homes.ranchpnw.com/'): return route.fulfill(status=200, content_type='text/html', body='<p>listing</p>')
    if u.startswith('https://office.ranchpnw.com/'): return route.fulfill(status=200, content_type='text/html', body='<p>office</p>')
    return route.abort()
def left(ctx):
    pg = ctx.new_page(); pg.goto('https://homes.ranchpnw.com/listing'); out = pg.evaluate('() => Object.keys(localStorage).sort()'); pg.close(); return out
with sync_playwright() as p:
    b = p.chromium.launch(**({'executable_path': chrome} if chrome else {})); errs = []
    def fresh(extra):
        ctx = b.new_context(); ctx.route('**/*', serve); SEED.clear(); SEED.update(extra)
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto('https://homes.ranchpnw.com/seed'); return ctx, pg
    # no unsent work: clears and goes straight on
    ctx, pg = fresh(EMPTY_WORK)
    pg.goto('https://homes.ranchpnw.com/office/#listing=19917'); pg.wait_for_url('https://office.ranchpnw.com/**', timeout=5000)
    check(pg.url == 'https://office.ranchpnw.com/#listing=19917', 'no unsent work: lands on office.ranchpnw.com with the #hash (%s)' % pg.url)
    l = left(ctx)
    check(l == sorted(KEEP), 'no unsent work: Office keys and empty work removed, listing-page, portal and Desk keys kept (%s)' % ', '.join(l))
    pg2 = ctx.new_page(); pg2.goto('https://homes.ranchpnw.com/office/'); pg2.wait_for_url('https://office.ranchpnw.com/**', timeout=5000)
    check(pg2.url == 'https://office.ranchpnw.com/', 'no hash: lands on https://office.ranchpnw.com/'); ctx.close()
    # unsent work, or storage it can't read: nothing cleared, nothing shown, no redirect
    HELD = 'This old copy of the Office has unsent work saved on this device. Nothing has been deleted.'
    for name, extra, url in [('unsent draft', {'ranch.draft.19917.tehaleh.seller': WORK_ITEMS['ranch.draft.19917.tehaleh.seller']}, '/office/#listing=19917'),
                             ('queued clear', {'ranch.doneq.op.x1': WORK_ITEMS['ranch.doneq.op.x1']}, '/office/#listing=19917'),
                             ('unreadable storage (no work in it)', {}, '/office/?blocked#listing=19917')]:
        ctx, pg = fresh(extra)
        pg.goto('https://homes.ranchpnw.com' + url); pg.wait_for_timeout(1500)
        body = pg.inner_text('body'); html = pg.content()
        check(pg.url.startswith('https://homes.ranchpnw.com/office/'), name + ': stays on the page, no redirect (%s)' % pg.url)
        check(HELD in body and 'tell Claude' in body and pg.locator('a[href="https://office.ranchpnw.com/"]').count() >= 1, name + ': says work is saved and nothing deleted, with a plain link')
        check('Inspection' not in html and 'Friday' not in html and 'm1' not in body, name + ': none of the work is shown')
        check(left(ctx) == sorted(OFFICE_KEYS + KEEP + list(extra)), name + ': nothing cleared, the key stays with the work'); ctx.close()
    check(not errs, 'no page errors' + (': ' + '; '.join(errs) if errs else ''))
    b.close()
print('PASS: homes.ranchpnw.com/office is only a redirect' if not bad else 'FAIL: %d check(s)' % len(bad))
sys.exit(1 if bad else 0)
