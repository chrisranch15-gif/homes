"""Refuses to ship if the public repo holds a private page (Chris, Dec 2, 2026): seller launch plans and CMAs (plan/) and
seller photo previews (preview/) never live in this public repository. Allowed exceptions are listed by path and need Chris's OK.
Run by Checks on every push and pull request, and by ship.sh."""
import subprocess, sys
ALLOW = {'preview/13157-6f4bbe5426.html',   # sent to the 13157 sellers before this rule; stays until that listing is public (Chris's call, A1b)
         'preview/239-24df63c16d.html'}     # Chris, Dec 3, 2026: unlisted link is fine for photo previews; his sellers shouldn't have to sign in
files = subprocess.run(['git', 'ls-files', 'plan', 'preview'], capture_output=True, text=True).stdout.split()
bad = [f for f in files if f not in ALLOW]
for f in bad: print('PRIVATE PAGE IN PUBLIC REPO:', f)
print('private pages: none in the public repo' if not bad else 'NOT SHIPPING: move these out of the public repo')
sys.exit(1 if bad else 0)
