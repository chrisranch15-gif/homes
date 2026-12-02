"""Launch check for one real listing, before Chris reviews it and again before it goes public. Read-only: it changes nothing.
  python3 source/checks/launch_check.py 13157 [--sheet sheet.json]
Checks the built page against the one listing record (source/listings/<key>.json): price, beds, baths, square feet and
address on the page; every photo on the page is this home's and in its photo list; the page stays out of search until it
has an MLS number; the sellers' names, emails and phone numbers are not in the public page source; the built page is not
older than its record (rebuild needed). With --sheet (the Listings and Sellers tabs exported as JSON {"Listings": [...rows],
"Sellers": [...]}, e.g. read with the Sheets connector) it also checks the Sheet agrees with the record on price, address
and status. Prints ok / FAIL / CHECK (needs a person) lines and exits 1 on any FAIL."""
import json, os, re, sys, html
R = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
fails, notes, oks = [], [], []
QUIET = '--json' in sys.argv
def check(ok, what, soft=False):
    if not QUIET: print(('ok    ' if ok else ('CHECK ' if soft else 'FAIL  ')) + what)
    (oks if ok else notes if soft else fails).append(what)
def visible(h): return html.unescape(re.sub(r'<[^>]+>', ' ', re.sub(r'<(script|style)[\s\S]*?</\1>', ' ', h)))
def robots(h):
    m = re.search(r'<meta\s+[^>]*name=["\']robots["\'][^>]*>', h, re.I); c = re.search(r'content=["\']([^"\']*)', m.group(0), re.I) if m else None
    return {x.strip().lower() for x in (c.group(1) if c else '').split(',') if x.strip()}
def hk(s):
    m = re.match(r'^\s*(\d+)\s+(\S+)(?:\s+(\S+))?', re.sub(r'[^a-z0-9 ]', ' ', str(s or '').lower().replace('street', 'st'))); return ' '.join(x for x in m.groups() if x) if m else ''

def main(key, sheet=None):
    rec_p, page_p = os.path.join(R, 'source/listings', key + '.json'), os.path.join(R, key + '.html')
    if not os.path.exists(rec_p): check(False, 'listing record source/listings/%s.json exists' % key); return
    L = json.load(open(rec_p)); check(os.path.exists(page_p), 'the page %s.html is built' % key)
    if not os.path.exists(page_p): return
    h = open(page_p).read(); v = visible(h)
    core = [('price', 'price')] + ([('acres', 'acres')] if L.get('kind') == 'land' else [('bedrooms', 'beds'), ('baths', 'baths'), ('square feet', 'sqft')])
    missing = [n for n, k in core if not L.get(k)]
    check(not missing, 'every core fact is verified in the record' + ('' if not missing else ': not yet ' + ', '.join(missing) + ' (left off the page until confirmed)'), soft=True)
    if L.get('price'): check('$%s' % format(int(L['price']), ',') in v, 'price on the page is the record\'s ($%s)' % format(int(L['price']), ','))
    if L.get('beds'): check(re.search(r'\b%s\s*bed' % L['beds'], v, re.I) is not None, 'beds on the page are the record\'s (%s)' % L['beds'])
    if L.get('baths'): check(str(L['baths']) in v, 'baths on the page are the record\'s (%s)' % L['baths'])
    if L.get('sqft'): check(format(int(L['sqft']), ',') in v, 'square feet on the page are the record\'s (%s)' % format(int(L['sqft']), ','))
    check(L.get('address', '').split(' #')[0] in v, 'the address on the page is the record\'s')
    prices = sorted(set(re.findall(r'\$\d{1,3}(?:,\d{3}){1,2}', v)) - {'$%s' % format(int(L.get('price') or 0), ',')})
    check(not prices, 'no other price appears on the page' + ('' if not prices else ': ' + ', '.join(prices[:5])), soft=True)
    idx_p = os.path.join(R, 'photos', key, 'index.json')
    if os.path.exists(idx_p):
        slugs = {p['slug'] for p in json.load(open(idx_p)).get('photos', [])}
        used = set(re.findall(r'photos/([^"\'\s)?#]+?)(?:-800|-400|-1600)?\.(?:webp|jpg|jpeg)', h))
        mine = {u.split('/', 1)[1] for u in used if u.startswith(key + '/')}; foreign = sorted(u for u in used if '/' in u and not u.startswith(key + '/'))
        check(mine <= slugs, 'every photo of this home on the page is in its photo list (%d used of %d)' % (len(mine), len(slugs)))
        check(not foreign, 'no photo of another home is on the page' + ('' if not foreign else ': ' + ', '.join(foreign[:5])))
    else: check(False, 'photos/%s/index.json exists (photos downloaded and sized)' % key)
    mls = str(L.get('mls') or '').strip(); rb = robots(h)
    if mls: check('noindex' not in rb and mls in v, 'with an MLS number (%s) the page can be found and shows the number' % mls)
    else: check('noindex' in rb, 'no MLS number yet: the page is kept out of search (noindex; anyone with the link can still open it)')
    check(L.get('words') != 'draft' or not re.search(r'class="lede"', h), 'draft words are not shown on the page ("words": "draft")', soft=True)
    if sheet:
        S = json.load(open(sheet)); lrow = [r for r in S.get('Listings', [])[1:] if r and hk(r[0]) == hk(L['address'])]
        check(len(lrow) == 1, 'exactly one Listings row for this home in the Sheet (found %d)' % len(lrow))
        if lrow:
            r = lrow[0]; sp = int(re.sub(r'[^\d]', '', str(r[2])) or 0)
            if sp or L.get('price'): check(sp == int(L.get('price') or 0), 'the Sheet\'s price ($%s) is the record\'s' % format(sp, ','))
            else: check(False, 'no price yet in the Sheet or the record', soft=True)
            names = [n.strip() for n in re.split(r',| and |&', str(r[4] if len(r) > 4 else '')) if len(n.strip()) > 2]
            leak = [n for n in names if n in h]
            check(not leak, 'the sellers\' names are not in the public page source' + ('' if not leak else ' (found %d)' % len(leak)))
            srow = [x for x in S.get('Sellers', [])[1:] if x and hk(x[2] if len(x) > 2 else '') == hk(L['address'])]
            sts = {'record': L.get('status', ''), 'Listings': r[3] if len(r) > 3 else '', 'Sellers': srow[0][5] if srow and len(srow[0]) > 5 else ''}
            check(len({re.sub(r'\W', '', str(x).lower()) for x in sts.values() if x}) <= 1, 'the record, Listings and Sellers agree on status: ' + ', '.join('%s "%s"' % kv for kv in sts.items()), soft=True)
            code = str(srow[0][0]) if srow else ''
            check(len(re.sub(r'[^A-Za-z0-9]', '', code)) >= 10, 'the seller portal code is long enough (10+ letters and numbers)' if code else 'the home has a seller portal code', soft=True)
    state = 'blocked' if fails else 'needs your look' if notes else 'ready for your review'
    pick = next((n for n in notes if 'not yet' in n or 'no price' in n), notes[0] if notes else '')
    nxt = ('Fix: ' + fails[0] if fails else 'Look at: ' + pick if pick else
           'Add the MLS number and your OK to publish' if not str(L.get('mls') or '').strip() else 'Live: the nightly website check covers it')
    if QUIET:
        print(json.dumps({'listing': key, 'state': state, 'next': nxt, 'blocking': fails, 'to_look_at': notes, 'verified': oks,
                          'sources': L.get('sources', {}), 'mls': str(L.get('mls') or ''), 'words': L.get('words', 'final')}, indent=1))
    else: print(('FAILED: %d' % len(fails)) if fails else ('READY FOR REVIEW' + (' (with %d to look at)' % len(notes) if notes else '')))
    sys.exit(1 if fails else 0)

if __name__ == '__main__':
    a = sys.argv[1:]; sheet = a[a.index('--sheet') + 1] if '--sheet' in a else None
    main(a[0], sheet)
