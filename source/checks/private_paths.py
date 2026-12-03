"""Refuses to ship if the public repo holds a private page (Chris, Dec 2 and Dec 3, 2026).

Private, always: seller launch plans and CMAs (plan/), seller portals' data, deal documents and client information. None of them ever
lives in this public repository, in any folder.

Shareable, only when approved: a sellers' photo gallery, preview/<key>-<token>.html (unlisted, noindex, no sign-in; anyone who gets
the link can open and forward it). A file in preview/ passes only if source/listings/<key>.json has that same "preview_token" AND
Chris's approval record "gallery_approved": {"by": ..., "on": "YYYY-MM-DD"} (written when he taps Publish gallery), its name says
nothing about a portal, CMA, plan or deal, and it holds no email address.

Run by Checks on every push and pull request, and by ship.sh:  python3 source/checks/private_paths.py
Tested by source/checks/test_private_paths.py.
"""
import datetime, json, os, re, subprocess, sys

GALLERY = re.compile(r'^preview/([A-Za-z0-9]+)-([a-f0-9]{8,32})\.html$')
PRIVATE_DIR = re.compile(r'(^|/)(plan|plans|cma|cmas|sellers|portal|portals|deal|deals|deal-docs|documents|clients?)/', re.I)
PRIVATE_WORD = re.compile(r'cma|portal|seller|deal|plan|contract|settlement|statement', re.I)
EMAIL = re.compile(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}')


def approved(L):
    a = L.get('gallery_approved') if isinstance(L, dict) else None
    if not isinstance(a, dict) or not str(a.get('by') or '').strip():
        return False
    try:
        datetime.date.fromisoformat(str(a.get('on')))
        return True
    except ValueError:
        return False


def problems(files, listing, read):
    """files: tracked paths. listing(key) -> the listing dict or None. read(path) -> the file's text. Returns [(path, why)]."""
    bad = []
    for f in files:
        if f.startswith('plan/'):
            bad.append((f, 'a launch plan or CMA (plan/ is always private)')); continue
        if PRIVATE_DIR.search(f) and not f.startswith('source/'):
            bad.append((f, 'a seller portal, CMA, deal-document or client folder')); continue
        if not f.startswith('preview/'):
            continue
        m = GALLERY.match(f)
        if not m:
            bad.append((f, 'not an approved gallery page (preview/<key>-<token>.html only)')); continue
        if PRIVATE_WORD.search(m.group(1)):
            bad.append((f, 'its name points at something private')); continue
        L = listing(m.group(1))
        if not L or L.get('preview_token') != m.group(2):
            bad.append((f, 'no listing file with this token (source/listings/%s.json)' % m.group(1))); continue
        if not approved(L):
            bad.append((f, 'no approval record: "gallery_approved": {"by", "on"} in source/listings/%s.json' % m.group(1))); continue
        if EMAIL.search(read(f) or ''):
            bad.append((f, 'it holds an email address'))
    return bad


def main(root='.'):
    files = subprocess.run(['git', 'ls-files'], capture_output=True, text=True, cwd=root).stdout.split('\n')
    files = [f for f in files if f]

    def listing(key):
        p = os.path.join(root, 'source', 'listings', key + '.json')
        try: return json.load(open(p)) if os.path.exists(p) else None
        except ValueError: return None

    def read(f):
        try: return open(os.path.join(root, f), encoding='utf-8', errors='replace').read()
        except OSError: return ''

    bad = problems(files, listing, read)
    for f, why in bad: print('PRIVATE PAGE IN PUBLIC REPO:', f, '·', why)
    ok = len([f for f in files if f.startswith('preview/')])
    print(('private pages: none in the public repo (%d approved galleries)' % ok) if not bad else 'NOT SHIPPING: move these out of the public repo')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else '.'))
