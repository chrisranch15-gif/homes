"""Every public page counts its visits (Chris, Dec 9, 2026: "tracking should be at every page").
A page passes if it loads /visits.js or posts its own visit or sign scan. Usage: python3 source/checks/test_visits.py"""
import os, re, subprocess, sys
R = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NOT_PAGES = ('source/', 'marketing/', 'print/', 'signature/', 'hub/', 'office/')   # sources, emails, print pieces, and Chris's own redirects
bad = []
for f in subprocess.check_output(['git', 'ls-files', '--cached', '--others', '--exclude-standard', '*.html'], cwd=R, text=True).split('\n'):
    p = os.path.join(R, f)
    if not f or f.startswith(NOT_PAGES) or not os.path.exists(p): continue
    s = open(p, encoding='utf-8').read()
    if not re.search(r'src="/visits\.js" data-page="[a-z0-9-]{1,30}"|type:\s*["\'](?:visit|scan)["\']|["\']visit["\']', s): bad.append(f)
if not os.path.exists(os.path.join(R, 'visits.js')): bad.append('visits.js is missing')
print('visits: ' + ('every page counts' if not bad else 'NOT counted: ' + ', '.join(bad)))
sys.exit(1 if bad else 0)
