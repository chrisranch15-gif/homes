"""How the nightly site check reads the engine's reply (A5). Run: python3 source/checks/test_site_check.py
Runs the real run.py with every outside call stubbed (pages load empty, the engine answers with a canned reply). Nothing leaves this machine."""
import subprocess, sys, os
RUN = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'run.py')
STUB = r'''
import io, sys, runpy, urllib.request
class Reply(io.BytesIO):
    status = 200
    headers = {'Content-Type': 'text/html'}
def fake(req, timeout=0):
    url = req.full_url if hasattr(req, 'full_url') else req
    if 'script.google' not in url: return Reply(b'')
    if sys.argv[2] == 'RAISE': raise OSError('connection reset')
    return Reply(sys.argv[2].encode())
urllib.request.urlopen = fake
runpy.run_path(sys.argv[1], run_name='__main__')
'''
cases = [  # (engine reply, exit code, error lines, warning lines)
    ('{"ok":true,"saved":3,"engine":"ok"}', 0, 0, 0),
    ('{"ok":true,"saved":3,"engine":"stale"}', 1, 1, 0),
    ('{"ok":true,"saved":3,"engine":"unknown"}', 1, 1, 0),   # the engine couldn't read its own heartbeat
    ('{"ok":true,"saved":3}', 0, 0, 1),                      # an engine from before A5
    ('{"ok":true,"saved":0,"throttled":false}', 1, 1, 0),    # any throttled field at all is never read as a legacy engine
    ('{"ok":true,"saved":0,"throttled":true}', 1, 1, 0),     # flood guard tripped: health can't be confirmed, so it fails safe
    ('{"ok":false,"maint":true,"reason":"Down"}', 1, 1, 0),
    ('<html>Sign in</html>', 1, 1, 0),
    ('', 1, 1, 0),
    ('RAISE', 1, 1, 0),
]
bad = []
for reply, code, errs, warns in cases:
    p = subprocess.run([sys.executable, '-I', '-c', STUB, RUN, reply], capture_output=True, text=True)
    got = (p.returncode, p.stdout.count('::error::'), p.stdout.count('::warning::'))
    if got != (code, errs, warns): bad.append(f'{reply!r}: got exit/errors/warnings {got}, want {(code, errs, warns)}\n{p.stderr[-300:]}')
if bad: print('FAIL\n' + '\n'.join(bad)); sys.exit(1)
print(f'PASS: site check engine replies ({len(cases)} cases)')
