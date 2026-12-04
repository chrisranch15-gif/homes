"""Publication gate for listing pages (Codex review of PR 13, Dec 4, 2026). The site is served from the built pages checked into
this repo, so a page that once passed and is left behind after its listing stops passing could still go out. This runs in CI
(checks.yml) and blocks the change, without deleting anything:
  - every listing page at the site root that search engines may index (no noindex) must come from a listing that passes
    listing.refusal() today: MLS number, real price, listed status, and a release record for that MLS number;
  - and it must be exactly what the builder makes from that listing now (built into a staging folder and compared), so a stale or
    hand-edited page can't be promoted.
  - every other .html at the site root must be recorded in source/listings/site-pages.json; one that looks like a built listing
    page with no listing file (removed or renamed) is blocked, and a hand-built listing page is pinned by its md5.
Previews (noindex) built from a listing file are not checked here. ship.sh runs this before it changes anything. Run: python3 source/checks/publish_gate.py [repo root]"""
import importlib.util, json, os, sys, tempfile
R = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
spec = importlib.util.spec_from_file_location('listing', os.path.join(R, 'source', 'public-site', 'listing.py'))
listing = importlib.util.module_from_spec(spec); spec.loader.exec_module(listing)
listing.R = R
import hashlib, re
bad = []
stage = tempfile.mkdtemp(prefix='publish-gate-')
built_marker = re.compile(r'\{"api": "[^"]*", "key": "')   # the config script every listing.py page carries
known = json.load(open(os.path.join(R, 'source', 'listings', 'site-pages.json')))['pages']
# Start from what would actually be served (every .html at the site root), not from the source files, so a page whose
# listing file was removed or renamed is still checked.
for name in sorted(f for f in os.listdir(R) if f.endswith('.html')):
    key, page = name[:-5], os.path.join(R, name)
    live = open(page).read()
    src = os.path.join(R, 'source', 'listings', key + '.json')
    if os.path.exists(src):
        if not listing.indexable(live): continue   # previews (noindex) are not checked here
        L = json.load(open(src))
        why = listing.refusal(L)
        if why: bad.append(f'{name} is indexable but its listing fails the gate ({why})'); continue
        try: fresh = open(listing.build(key, out=stage)).read()
        except SystemExit as e: bad.append(f'{name} is indexable but its listing no longer builds ({e})'); continue
        if fresh != live: bad.append(f'{name} is indexable but is not what the builder makes from its listing now (stale or edited by hand)')
    elif built_marker.search(live):
        bad.append(f'{name} is a built listing page with no listing file (source/listings/{key}.json missing or renamed)')
    elif name in known:
        k = known[name]
        if k.get('md5') and hashlib.md5(live.encode()).hexdigest() != k['md5']: bad.append(f'{name} is a hand-built listing page that changed; review it and update its md5 in source/listings/site-pages.json')
    else:
        bad.append(f'{name} is at the site root but is neither built from a listing file nor recorded in source/listings/site-pages.json')
for b in bad: print('BLOCKED ' + b)
print('publish gate: ' + ('%d blocked' % len(bad) if bad else 'every root page is accounted for; every indexable listing page has a passing listing and release record'))
sys.exit(1 if bad else 0)
