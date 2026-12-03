"""The private-pages rule (source/checks/private_paths.py): only an approved gallery passes in preview/; plan/, portals, CMAs, deal
documents and client folders never do. Fast and offline; ship.sh and Checks run it.   python3 source/checks/test_private_paths.py"""
import os, subprocess, sys, tempfile, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from private_paths import problems, main

OK = {'by': 'Chris', 'on': '2026-12-03'}
LISTINGS = {'239': {'preview_token': '24df63c16d', 'gallery_approved': OK}, '4242': {'preview_token': 'ab12cd34ef'},
            '77': {'preview_token': '0011223344', 'gallery_approved': {'by': '', 'on': '2026-12-03'}},
            '88': {'preview_token': '5566778899', 'gallery_approved': {'by': 'Chris', 'on': 'yesterday'}}}
TEXT = {'preview/239-24df63c16d.html': '<html>photos</html>', 'preview/239-24df63c16d-mail.html': ''}
fails = []


def check(name, files, want_bad, text=None):
    got = problems(files, LISTINGS.get, lambda f: (text or TEXT).get(f, ''))
    if bool(got) != want_bad:
        fails.append(f'{name}: got {got}, want {"a refusal" if want_bad else "a pass"}')


check('an approved gallery passes', ['preview/239-24df63c16d.html'], False)
check('an unapproved gallery fails', ['preview/4242-ab12cd34ef.html'], True)
check('a gallery with the wrong token fails', ['preview/239-ffffffffff.html'], True)
check('a gallery for a listing with no file fails', ['preview/9999-24df63c16d.html'], True)
check('an approval with no name fails', ['preview/77-0011223344.html'], True)
check('an approval with no date fails', ['preview/88-5566778899.html'], True)
check('any other file name in preview/ fails', ['preview/239-24df63c16d-mail.html'], True)
check('a photo in preview/ fails', ['preview/239.jpg'], True)
check('a CMA-looking name in preview/ fails', ['preview/cma239-24df63c16d.html'], True)
check('a gallery holding an email address fails', ['preview/239-24df63c16d.html'], True, {'preview/239-24df63c16d.html': 'write me at someone@example.com'})
for f in ['plan/239-abc.html', 'plan/cma-239.html', 'plan/index.html']:
    check('plan/ always fails: ' + f, [f], True)
for f in ['sellers/239.json', 'cma/239.pdf', 'deals/239-contract.pdf', 'portal/239.html', 'clients/list.csv', 'marketing/deal-docs/x.pdf']:
    check('a private folder fails: ' + f, [f], True)
check('the public pages pass', ['239.html', 'sellers.html', 'photos/239/01-x.webp', 'source/listings/239.json', 'source/plans/plan.py'], False)

# The real repository passes as it stands (13157 and 239 have their approval records)
root = os.path.realpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
r = subprocess.run([sys.executable, os.path.join(root, 'source/checks/private_paths.py')], cwd=root, capture_output=True, text=True)
if r.returncode != 0: fails.append('this repository fails the rule: ' + r.stdout.strip())

# And in a real git folder: an unapproved file is refused until its approval record is written
with tempfile.TemporaryDirectory() as t:
    os.makedirs(os.path.join(t, 'preview')); os.makedirs(os.path.join(t, 'source', 'listings'))
    open(os.path.join(t, 'preview', '4242-ab12cd34ef.html'), 'w').write('<html></html>')
    json.dump({'preview_token': 'ab12cd34ef'}, open(os.path.join(t, 'source', 'listings', '4242.json'), 'w'))
    subprocess.run(['git', 'init', '-q'], cwd=t); subprocess.run(['git', 'add', '-A'], cwd=t)
    devnull = open(os.devnull, 'w'); so = sys.stdout; sys.stdout = devnull
    try:
        before = main(t)
        json.dump({'preview_token': 'ab12cd34ef', 'gallery_approved': OK}, open(os.path.join(t, 'source', 'listings', '4242.json'), 'w'))
        after = main(t)
    finally: sys.stdout = so
    if (before, after) != (1, 0): fails.append(f'git folder: before approval {before} (want 1), after {after} (want 0)')

if fails:
    print('Private pages rule: %d failed' % len(fails)); [print('  ' + f) for f in fails]; sys.exit(1)
print('Private pages rule: all passed')
