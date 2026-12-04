"""Privacy test for the listing kit (Chris, Dec 4, 2026: two sharing rules).
  1. An approved photo gallery may open without a sign-in. A gallery whose sharing Chris hasn't approved
     ("preview": {"approved": ...} in source/listings/<key>.json) never has its unlisted name in a built Office copy.
  2. A published gallery never shows a held-back photo ("preview": {"skip": [...]}).
  3. A built Office copy never carries a seller portal code (codes load from the Sheet at run time, for Chris only).
A token that also shows up elsewhere in the build (say, in Sites data) fails too: on purpose, the safe side.
Usage: python3 source/checks/kit_privacy.py [built office html ...]   (no files: checks the galleries only)"""
import glob, json, os, re, sys
ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
fails = []
listings = {}
for f in glob.glob(os.path.join(ROOT, 'source', 'listings', '*.json')):
    try: d = json.load(open(f))
    except Exception: continue
    if isinstance(d, dict): listings[os.path.basename(f)[:-5]] = d
for k, d in listings.items():
    tok, pv = str(d.get('preview_token') or ''), d.get('preview') if isinstance(d.get('preview'), dict) else {}
    page = os.path.join(ROOT, 'preview', '%s-%s.html' % (k, tok))
    if tok and os.path.exists(page):
        html = open(page).read()
        for ph in pv.get('skip') or []:
            if ph in html: fails.append('%s gallery shows held-back photo %s' % (k, ph))
for out in sys.argv[1:]:
    s = open(out).read()
    m = re.search(r'const LISTING_FILES = (\{.*?\});\s', s)
    if not m: fails.append(out + ': no LISTING_FILES in the build'); continue
    if '__LISTING_FILES__' in s: fails.append(out + ': LISTING_FILES was never filled')
    for k, d in listings.items():
        tok = str(d.get('preview_token') or '')
        ok = bool(re.match(r'\d{4}-\d{2}-\d{2}\b', str((d.get('preview') or {}).get('approved') or '').strip())) if isinstance(d.get('preview'), dict) else False   # a dated OK only
        if tok and not ok and tok in s: fails.append('%s: %s gallery link is in the build without Chris’s OK to share it' % (out, k))
    if re.search(r'sellers#code=[A-Z0-9]', s): fails.append(out + ': a seller portal code is written into the build')
if fails:
    print('Kit privacy: %d failed' % len(fails)); [print('  ' + f) for f in fails]; sys.exit(1)
print('Kit privacy: ok (%d listings, %d builds)' % (len(listings), len(sys.argv) - 1))
