"""Tests for engine_watch.decide: quiet when healthy, one notice per new problem, once a day while it lasts, quiet on clearing."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from engine_watch import decide
from datetime import datetime, timezone
iso = lambda t: datetime.fromtimestamp(t, timezone.utc).isoformat()
bad = 0
def ok(c, what):
    global bad
    print(('ok   ' if c else 'FAIL ') + what); bad += 0 if c else 1
T = 1_800_000_000
healthy = lambda now: {'ok': True, 'watchAt': iso(now - 300), 'dealMailAt': iso(now - 300)}
s = {}; alerts = 0
for i in range(28):                                   # a healthy day, every 30 minutes
    a, s = decide(healthy(T + i * 1800), s, T + i * 1800, True); alerts += bool(a)
ok(alerts == 0, 'a healthy day: 28 checks, 0 notices')
stopped = T + 100000; s = {}; seen = []
for i in range(48):                                   # the engine stops and stays stopped for a day
    now = stopped + 3600 + i * 1800
    a, s = decide({'ok': True, 'watchAt': iso(stopped), 'dealMailAt': iso(stopped)}, s, now, True); seen.append(a)
ok(sum(1 for a in seen if a) == 1 and 'since' in seen[0], 'the engine stops: one notice, not one every 30 minutes')
a, s = decide({'ok': True, 'watchAt': iso(stopped), 'dealMailAt': iso(stopped)}, s, stopped + 3600 + 48 * 1800, True)
ok(bool(a), 'still stopped a day later: mentioned once more')
a, s = decide(healthy(stopped + 200000), s, stopped + 200000, True)
ok(not a and not s['told'], 'it recovers: no notice, and it is forgotten')
a, s = decide({'ok': True, 'watchAt': iso(stopped + 200000 + 4000 - 300), 'dealMailAt': iso(stopped)}, s, stopped + 200000 + 4000, True)
ok('deal-mail' in a and 'pass since' not in a, 'deal mail stops while the engine runs: its own notice')
a, s = decide(None, {}, T, False)
ok('could not be reached' in a, 'the engine cannot be reached: a notice')
a2, s = decide(None, s, T + 1800, False)
ok(not a2, 'and not again 30 minutes later')
a, s = decide({'ok': True, 'watchAt': iso(T - 60)}, {}, T, False)
ok(not a, 'deal mail off: its time is not checked')
a, s = decide({'ok': True, 'at': iso(T)}, {}, T, False)
ok(not a, 'an engine without the health times yet (not deployed): no notice')
print('RESULT:', 'all passed' if not bad else '%d failed' % bad); sys.exit(1 if bad else 0)
