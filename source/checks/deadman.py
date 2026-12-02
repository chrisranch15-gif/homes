"""Dead-man check: runs outside Google and outside Claude (meant for a GitHub Action every 30 minutes, once Chris approves),
reads the engine's health answer (?api=health, no client data), and keeps one record per incident. It tells Chris once when an
incident opens, again only if it gets worse, never for a check that found nothing, and never overnight unless a deal deadline is
close or the engine is down while deals are live. A problem that flickers on and off stays one incident: it closes only after two
clean checks in a row. Closed incidents go to the morning summary, not a notice.

  python3 source/checks/deadman.py --health <url or file> --state <state.json> [--now 2026-12-03T02:00:00-08:00]
Prints one line per notice to send (NOTIFY ...) and per recorded change (LOG ...). Exits 3 when there is something to tell Chris,
so a GitHub Action can turn exactly those runs into the one notice (GitHub emails the owner when a scheduled run fails)."""
import json, sys, urllib.request
from datetime import datetime, timedelta, timezone
PT = timezone(timedelta(hours=-8))   # Pacific standard time; the check's own clock only decides quiet hours
STALE_MIN, QUEUE_MIN, FAILS = 45, 120, 3
LEVELS = [(0, 'open'), (120, '2 hours'), (360, '6 hours'), (1440, 'a day')]

def observe(health, now):
    """health dict (or None when the engine didn't answer) -> {incident id: (what, severity minutes since it started, urgent)}"""
    if health is None or not health.get('ok'):
        return {'engine-unreachable': ('The engine is not answering', None, True)}
    out, beats = {}, {b['job']: b for b in health.get('beats', [])}
    w = beats.get('Engine (watch)')
    if not w or w.get('ageMin') is None or w['ageMin'] > STALE_MIN:
        out['engine-stale'] = ("The engine's 15-minute pass hasn't run" + (' for %d minutes' % w['ageMin'] if w and w.get('ageMin') is not None else ''), None, True)
    for job, b in beats.items():
        if job != 'Engine (watch)' and b.get('failsInRow', 0) >= FAILS:
            out['step-' + job.lower().replace(' ', '-')] = ('Engine step "%s" has failed %d times in a row' % (job, b['failsInRow']), None, job in ('Watch', 'Ripple'))
    hour = now.astimezone(PT).hour
    if 7 <= hour < 22 and health.get('oldestWaitingMin', 0) > QUEUE_MIN:
        out['queue-stale'] = ('Work has been waiting %d minutes and no job has picked it up' % health['oldestWaitingMin'], None, False)
    if health.get('staleDoing', 0):
        out['job-stalled'] = ('%d job(s) started more than 2 hours ago and never finished' % health['staleDoing'], None, False)
    return out

def step(state, health, now):
    """Advance the incident records by one check. Returns (state, notices, logs)."""
    inc, notices, logs = state.setdefault('incidents', {}), [], []
    obs = observe(health, now)
    quiet = not (8 <= now.astimezone(PT).hour < 20)
    if health and health.get('ok'): state['deadlineSoon'] = bool(health.get('deadlineSoon'))   # remembered for when the engine can't answer
    urgent_now = bool(state.get('deadlineSoon'))
    for iid, (what, _, critical) in obs.items():
        r = inc.get(iid)
        if not r or r.get('closed'):
            r = inc[iid] = {'what': what, 'since': now.isoformat(), 'told': -1, 'clean': 0, 'closed': None}
            logs.append('LOG opened %s: %s' % (iid, what))
        r['what'], r['clean'] = what, 0
        age = (now - datetime.fromisoformat(r['since'])).total_seconds() / 60
        level = max(i for i, (m, _) in enumerate(LEVELS) if age >= m)
        hold = quiet and not (critical and urgent_now)
        if level > r['told'] and not hold:
            notices.append('NOTIFY %s: %s%s' % (iid, what, '' if level == 0 else ' (still happening after %s)' % LEVELS[level][1]))
            r['told'] = level
    for iid, r in inc.items():
        if r.get('closed') or iid in obs: continue
        r['clean'] += 1
        if r['clean'] >= 2:
            r['closed'] = now.isoformat(); logs.append('LOG closed %s (for the morning summary%s)' % (iid, '' if r['told'] >= 0 else '; Chris was never interrupted'))
    return state, notices, logs

def main(a):
    get = lambda k, d=None: a[a.index(k) + 1] if k in a else d
    src, sp = get('--health'), get('--state', 'deadman-state.json')
    now = datetime.fromisoformat(get('--now')) if get('--now') else datetime.now(timezone.utc)
    try:
        health = json.loads(urllib.request.urlopen(src, timeout=20).read()) if src.startswith('http') else json.load(open(src))
    except Exception:
        health = None
    try: state = json.load(open(sp))
    except Exception: state = {}
    state, notices, logs = step(state, health, now)
    json.dump(state, open(sp, 'w'), indent=1)
    for x in logs + notices: print(x)
    sys.exit(3 if notices else 0)

if __name__ == '__main__':
    main(sys.argv[1:])
