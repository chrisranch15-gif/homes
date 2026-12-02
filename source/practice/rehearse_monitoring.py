"""Quiet-monitoring rehearsal (practice only). Runs the dead-man check (source/checks/deadman.py) against the real engine's
health answer from the practice server, and through scripted days of checks every 30 minutes, and counts what would reach Chris.
Run: python3 source/practice/rehearse_monitoring.py"""
import json, os, subprocess, sys, tempfile, time, urllib.request, shutil
from datetime import datetime, timedelta, timezone
HERE = os.path.dirname(os.path.abspath(__file__)); R = os.path.dirname(os.path.dirname(HERE)); sys.path.insert(0, os.path.join(R, 'source', 'checks'))
import deadman
PT = timezone(timedelta(hours=-8)); PORT = 8768
res = []
def check(ok, what): print(('ok   ' if ok else 'FAIL ') + what); res.append(ok)
def healthy(age=5, **kw):
    h = {'ok': True, 'beats': [{'job': 'Engine (watch)', 'ageMin': age, 'ok': True, 'failsInRow': 0}, {'job': 'Watch', 'ageMin': age, 'ok': True, 'failsInRow': 0}], 'oldestWaitingMin': 0, 'staleDoing': 0, 'deadlineSoon': False}
    h.update(kw); return h
def run(timeline, start):
    """timeline: function(i, now) -> health or None, every 30 minutes; returns all notices and logs"""
    state, notes, logs, now = {}, [], [], start
    for i in range(len(timeline) if isinstance(timeline, list) else timeline[1]):
        h = timeline[i] if isinstance(timeline, list) else timeline[0](i, now)
        state, n, l = deadman.step(state, h, now); notes += [(now, x) for x in n]; logs += l; now += timedelta(minutes=30)
    return notes, logs, state
day = datetime(2026, 12, 3, 9, 0, tzinfo=PT)

print('\n1. A quiet day: 28 checks, nothing wrong')
n, l, _ = run((lambda i, now: healthy(), 28), day); check(not n and not l, 'no notice and nothing recorded (got %d notices)' % len(n))
print('\n2. The engine stops at 10 AM for 3 hours, then comes back')
n, l, _ = run((lambda i, now: healthy(age=5 if i < 2 or i >= 8 else 5 + (i - 1) * 30), 20), day)
check(len(n) == 2, 'one notice when it stops, one more when it has lasted 2 hours: %d' % len(n))
check(any('closed engine-stale' in x for x in l), 'it closes on its own after two clean checks, for the morning summary (no notice)')
print('\n3. The engine stops answering at all for 1 hour')
n, l, _ = run((lambda i, now: None if 2 <= i < 4 else healthy(), 10), day); check(len(n) == 1 and 'not answering' in n[0][1], 'exactly one notice: %s' % [x[1] for x in n])
print('\n4. Flapping: the engine fails every other check for 4 hours')
n, l, _ = run((lambda i, now: healthy(age=60) if i % 2 else healthy(), 8), day)
check(sum('opened' in x for x in l) == 1, 'one incident, not one per failure (opened %d times)' % sum('opened' in x for x in l)); check(len(n) == 2 and 'after 2 hours' in n[1][1], 'two notices in 4 hours: when it starts, and once when it has lasted 2 hours (%d)' % len(n))
print('\n5. Overnight: the engine stops at 2 AM, nothing due soon')
night = datetime(2026, 12, 3, 1, 0, tzinfo=PT)
n, l, _ = run((lambda i, now: healthy(age=90 + i * 30) if i >= 2 else healthy(), 18), night)
check(all(t.astimezone(PT).hour >= 8 for t, _ in n) and len(n) >= 1, 'no notice before 8 AM; one at 8 AM: %s' % [t.strftime('%H:%M') for t, _ in n][:3])
print('\n6. Overnight, but a deal deadline is within 12 hours')
n, l, _ = run((lambda i, now: healthy(age=90 + i * 30, deadlineSoon=True) if i >= 2 else healthy(deadlineSoon=True), 6), night)
check(n and n[0][0].astimezone(PT).hour < 8, 'it interrupts at night because a deadline is close (at %s)' % (n[0][0].strftime('%H:%M') if n else '-'))
print('\n7. Overnight, the engine stops answering after it reported a deadline close')
n, l, _ = run((lambda i, now: None if i >= 2 else healthy(deadlineSoon=True), 6), night)
check(n and n[0][0].astimezone(PT).hour < 8, 'it remembers the deadline and still interrupts (at %s)' % (n[0][0].strftime('%H:%M') if n else '-'))
print('\n8. A step keeps failing (mail watch)')
fail = lambda k: dict(healthy(), beats=healthy()['beats'][:1] + [{'job': 'Watch', 'ageMin': 5, 'ok': False, 'failsInRow': k}])
n, l, _ = run((lambda i, now: fail(i + 1), 12), day); check(len(n) == 2 and 'Watch' in n[0][1], 'one notice at 3 failures in a row, one more after 2 hours: %d' % len(n))
print('\n9. Work waiting with no job picking it up')
n, l, _ = run((lambda i, now: healthy(oldestWaitingMin=60 + i * 30), 6), day); check(len(n) == 1 and 'waiting' in n[0][1], 'one notice when a waiting row is 2+ hours old (%d)' % len(n))

print('\n10. The real engine (practice server): health answer, a pass, the engine going away')
t = tempfile.mkdtemp(prefix='mon-'); st = os.path.join(t, 's.json'); ds = os.path.join(t, 'deadman.json')
srv = subprocess.Popen(['node', os.path.join(HERE, 'server.js'), '--root', R, '--state', st, '--port', str(PORT)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
try:
    for _ in range(50):
        try: urllib.request.urlopen('http://localhost:%d/engine?api=ping' % PORT, timeout=1); break
        except Exception: time.sleep(0.1)
    urllib.request.urlopen('http://localhost:%d/__practice/pass' % PORT).read()
    h = json.loads(urllib.request.urlopen('http://localhost:%d/engine?api=health' % PORT).read())
    check(h.get('ok') and any(b['job'] == 'Engine (watch)' and b['ok'] for b in h['beats']), 'after a real pass the engine reports every step ok')
    check(not any(k in json.dumps(h) for k in ['Practice Ln', 'Sample', 'Planted', '@']), 'the health answer has no addresses, names or emails')
    r = subprocess.run([sys.executable, os.path.join(R, 'source/checks/deadman.py'), '--health', 'http://localhost:%d/engine?api=health' % PORT, '--state', ds, '--now', '2026-12-03T10:00:00-08:00'], capture_output=True, text=True)
    check(r.returncode == 0 and not r.stdout.strip(), 'the dead-man check against the healthy engine: silent')
    srv.terminate(); srv.wait(5)
    r = subprocess.run([sys.executable, os.path.join(R, 'source/checks/deadman.py'), '--health', 'http://localhost:%d/engine?api=health' % PORT, '--state', ds, '--now', '2026-12-03T10:30:00-08:00'], capture_output=True, text=True)
    check(r.returncode == 3 and 'not answering' in r.stdout, 'with the engine gone: one notice (%s)' % r.stdout.strip().splitlines()[-1:])
    r = subprocess.run([sys.executable, os.path.join(R, 'source/checks/deadman.py'), '--health', 'http://localhost:%d/engine?api=health' % PORT, '--state', ds, '--now', '2026-12-03T11:00:00-08:00'], capture_output=True, text=True)
    check(r.returncode == 0, 'the next check, still gone: no repeat notice')
finally:
    if srv.poll() is None: srv.terminate()
    shutil.rmtree(t, ignore_errors=True)
print('\n11. Duplicate events: the same thing seen twice makes one To do row')
r = subprocess.run(['node', '-e', """const {loadEngine,Book}=require('%s/gas_sim'),F=require('%s/fixture');const b=new Book('P',F.data());const E=loadEngine({books:{P:b},props:{SHEET_ID:'P'}});
const seen={};E.call('todo_','tc',F.HOME,'New email: test','mail:abc:1',seen);E.call('todo_','tc',F.HOME,'New email: test','mail:abc:1',seen);
const seen2={};b.getSheetByName('To do').getDataRange().getValues().slice(1).forEach(r=>{seen2[r[4]]=1});E.call('todo_','tc',F.HOME,'New email: test','mail:abc:1',seen2);
console.log(b.getSheetByName('To do').getDataRange().getValues().slice(1).length)""" % (HERE, HERE)], capture_output=True, text=True)
check(r.stdout.strip() == '1', 'the same email noticed in two passes gives one To do row (got %s)' % r.stdout.strip())
print('\nRESULT: %d checks, %d failed' % (len(res), res.count(False))); sys.exit(0 if all(res) else 1)
