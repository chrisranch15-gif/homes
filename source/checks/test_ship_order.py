"""ship.sh must not touch a shipped copy of the Office or Desk until every check has passed (papercut 2026-12-01 21:24:
a failed gate left changed files in the repos). Reads ship.sh and checks that each shipped path is written only after
the last check (open_check.py). Usage: python3 source/checks/test_ship_order.py"""
import os, re, sys
s = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'office', 'ship.sh')).read()
lines = [l for l in s.splitlines() if l.strip() and not l.lstrip().startswith('#')]
gate = max((i for i, l in enumerate(lines) if 'open_check.py' in l), default=-1)
shipped = [r'"\$HOMES/office/index\.html"', r'"\$OFFICE/index\.html"', r'"\$OFFICE/desk/index\.html"', r'/home/claude/hub/index\.html']
bad = []
for i, l in enumerate(lines[:gate]):
    for p in shipped:
        # a write: redirect into it, cp/mv onto it, or python open(..., 'w') on it
        if re.search(r'>\s*' + p, l) or re.search(r'\b(cp|mv|install)\b.*' + p + r'\s*($|;|&|\|)', l) or (re.search(p, l) and "'w'" in l):
            bad.append(l.strip()[:100])
    if re.search(r'build_office\.py\s+"\$OFFICE"', l): bad.append(l.strip()[:100])   # writes $OFFICE/desk/index.html
if gate < 0: bad.append('no open_check.py gate in ship.sh')
# the real publication gate runs on the repository's own pages, and stops the script, before anything is written or pushed
pg = next((i for i, l in enumerate(lines) if 'publish_gate.py' in l), -1)
if pg < 0 or not re.search(r'publish_gate\.py[^|;&]*\|\|\s*\{[^}]*exit 1', lines[pg]): bad.append('ship.sh does not stop on the publication gate (publish_gate.py ... || exit 1)')
elif pg > gate: bad.append('the publication gate runs after a shipped copy may be written')
print('FAIL: ship.sh writes a shipped copy before the last check:\n  ' + '\n  '.join(bad) if bad else 'PASS: ship.sh writes shipped copies only after every check')
sys.exit(1 if bad else 0)
