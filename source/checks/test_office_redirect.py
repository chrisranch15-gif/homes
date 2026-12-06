"""homes.ranchpnw.com/office is retired (Chris, Dec 6, 2026): office/index.html in this repo is only a redirect to
office.ranchpnw.com that forgets the old Office's keys on this site. This checks that the redirect page
  1. is what ship.sh puts there (and ship.sh never builds the full Office into this repo),
  2. holds no key, Sheet ID or engine URL,
  3. covers every storage name the Office uses (read from source/office/index.html, so a new Office key can't be missed),
  4. in a real browser: removes only the Office's keys (listing-page, portal and Desk keys stay) and lands on
     office.ranchpnw.com with the #hash kept.
Usage: python3 source/checks/test_office_redirect.py"""
import os, re, sys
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
check(built == page, 'office/index.html is the redirect page (source/office/homes-redirect.html)')
check('cp "$HOMES/source/office/homes-redirect.html" "$HOMES/office/index.html"' in ship, 'ship.sh copies the redirect page to office/index.html')
check(not re.search(r'(cp|>)\s*[^\n]*\$STAGE[^\n]*"\$HOMES/office/', ship) and not re.search(r'>\s*"\$HOMES/office/', ship),
      'ship.sh never writes a built Office into this repo')
check(len(page) < 4000 and len(page.splitlines()) < 60, 'redirect page is tiny')

# 2. nothing private in it
for pat, what in [(r'script\.google(usercontent)?\.com|/macros/s/|AKfyc', 'engine URL'),
                  (r'docs\.google\.com|spreadsheets|googleapis', 'Sheet or Google endpoint'),
                  (r'[A-Za-z0-9_-]{25,}', 'long token (a key or Sheet ID)'),
                  (r'\bfetch\s*\(|XMLHttpRequest|sendBeacon|navigator\.|document\.cookie|@[a-z0-9-]+\.[a-z]', 'network call, cookie or address'),
                  (r'setItem|getItem', 'storage read or write (it only removes)')]:
    check(not re.search(pat, page), 'no ' + what)
check('https://office.ranchpnw.com/' in page and 'location.replace' in page and 'location.hash' in page, 'redirects to office.ranchpnw.com, keeping the #hash')
check(re.search(r'<a [^>]*href="https://office\.ranchpnw\.com/"', page) is not None, 'visible plain link fallback')

# 3. every Office storage name is covered
exact = re.findall(r"'([^']+)'", re.search(r'var EXACT = \[([^\]]*)\]', page).group(1))
prefix = re.findall(r"'([^']+)'", re.search(r'var PREFIX = \[([^\]]*)\]', page).group(1))
check("localStorage.getItem('ranch.' + k)" in office, "the Office still keeps everything under 'ranch.'")
names = set(re.findall(r"\bstore(?:Del|Keys)?\(\s*'([^']+)'", office))
names |= {m + '.' for m in re.findall(r"(?:const|let) DONEQ_P = '([^']+)\.'", office)}
names |= {m + '.' for m in re.findall(r"function draftKey\(.*?return '([a-z]+)\.'", office)}
check(len(names) >= 10 and 'officeKey' in names and 'doneq.op.' in names and 'draft.' in names, 'found the Office storage names (%d)' % len(names))
miss = [n for n in names if n not in exact and not any(n.startswith(p) for p in prefix)]
check(not miss, 'redirect clears every Office storage name' + (' (missing: %s)' % ', '.join(sorted(miss)) if miss else ''))
check(len(re.findall(r'localStorage|sessionStorage', office)) == len(re.findall(r'localStorage', office[office.index('function store(k, v)'):office.index('function payloadOf')])),
      'the Office touches storage only through store()/storeDel()/storeKeys() (no other storage to clear)')

# 4. in a real browser
try:
    import shutil
    from playwright.sync_api import sync_playwright
    chrome = shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('chromium-browser')   # as open_check.py
except ImportError:
    check(False, 'playwright installed (pip install playwright && python -m playwright install chromium)'); sys.exit(1)
OFFICE_KEYS = ['ranch.officeKey', 'ranch.sheet', 'ranch.inbox', 'ranch.bounces', 'ranch.theme', 'ranch.done', 'ranch.done.owner',
               'ranch.done.abc123', 'ranch.doneq', 'ranch.doneq.bad', 'ranch.doneq.op.x1', 'ranch.photosend.19917', 'ranch.draft.19917.tehaleh.seller']
KEEP = ['ranch.v', 'ranch.seller.code', 'ranch.seller.code.last', 'ranch.buyer.code', 'ranch.prepopen', 'lc.state', 'ranch.something.new']
seed = '<script>%s;sessionStorage.setItem("ranch.by","x")</script>' % ';'.join('localStorage.setItem(%r,"1")' % k for k in OFFICE_KEYS + KEEP)
landed = []
def serve(route):
    u = route.request.url
    if u.startswith('https://homes.ranchpnw.com/office/'): return route.fulfill(status=200, content_type='text/html', body=page)
    if u.startswith('https://homes.ranchpnw.com/seed'): return route.fulfill(status=200, content_type='text/html', body=seed)
    if u.startswith('https://homes.ranchpnw.com/'): return route.fulfill(status=200, content_type='text/html', body='<p>listing</p>')
    if u.startswith('https://office.ranchpnw.com/'): landed.append(u); return route.fulfill(status=200, content_type='text/html', body='<p>office</p>')
    return route.abort()
with sync_playwright() as p:
    b = p.chromium.launch(**({'executable_path': chrome} if chrome else {})); ctx = b.new_context(); ctx.route('**/*', serve); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('https://homes.ranchpnw.com/seed')
    pg.goto('https://homes.ranchpnw.com/office/#listing=19917'); pg.wait_for_url('https://office.ranchpnw.com/**', timeout=5000)
    check(pg.url == 'https://office.ranchpnw.com/#listing=19917', 'lands on office.ranchpnw.com with the #hash (%s)' % pg.url)
    pg.goto('https://homes.ranchpnw.com/listing')
    left = pg.evaluate('() => Object.keys(localStorage).sort()')
    check(not [k for k in OFFICE_KEYS if k in left], 'Office keys removed on homes.ranchpnw.com')
    check(sorted(KEEP) == [k for k in left if k in KEEP] and len(left) == len(KEEP), 'listing-page, portal and Desk keys kept (%s)' % ', '.join(left))
    pg2 = ctx.new_page(); pg2.goto('https://homes.ranchpnw.com/office/'); pg2.wait_for_url('https://office.ranchpnw.com/**', timeout=5000)
    check(pg2.url == 'https://office.ranchpnw.com/', 'no hash: lands on https://office.ranchpnw.com/')
    check(not errs, 'no page errors' + (': ' + '; '.join(errs) if errs else ''))
    b.close()
print('PASS: homes.ranchpnw.com/office is only a redirect' if not bad else 'FAIL: %d check(s)' % len(bad))
sys.exit(1 if bad else 0)
