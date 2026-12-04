"""Publication gate for listing pages (Codex review of PR 13, Dec 4, 2026). The site is served from the built pages checked into
this repo, so a page that once passed and is left behind after its listing stops passing could still go out. This runs in CI
(checks.yml) and blocks the change, without deleting anything:
  - every listing page at the site root that search engines may index (no noindex) must come from a listing that passes
    listing.refusal() today: MLS number, real price, listed status, and a release record for that MLS number;
  - and it must be exactly what the builder makes from that listing now (built into a staging folder and compared), so a stale or
    hand-edited page can't be promoted.
Previews (noindex) are not checked here. Run: python3 source/checks/publish_gate.py [repo root]"""
import importlib.util, json, os, sys, tempfile
R = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
spec = importlib.util.spec_from_file_location('listing', os.path.join(R, 'source', 'public-site', 'listing.py'))
listing = importlib.util.module_from_spec(spec); spec.loader.exec_module(listing)
listing.R = R
bad = []
stage = tempfile.mkdtemp(prefix='publish-gate-')
for f in sorted(os.listdir(os.path.join(R, 'source', 'listings'))):
    if not f.endswith('.json'): continue
    key = f[:-5]; page = os.path.join(R, key + '.html')
    if not os.path.exists(page): continue
    live = open(page).read()
    if not listing.indexable(live): continue
    L = json.load(open(os.path.join(R, 'source', 'listings', f)))
    why = listing.refusal(L)
    if why: bad.append(f'{key}.html is indexable but its listing fails the gate ({why})'); continue
    try: fresh = open(listing.build(key, out=stage)).read()
    except SystemExit as e: bad.append(f'{key}.html is indexable but its listing no longer builds ({e})'); continue
    if fresh != live: bad.append(f'{key}.html is indexable but is not what the builder makes from its listing now (stale or edited by hand)')
for b in bad: print('BLOCKED ' + b)
print('publish gate: ' + ('%d blocked' % len(bad) if bad else 'every indexable listing page has a passing listing and release record'))
sys.exit(1 if bad else 0)
