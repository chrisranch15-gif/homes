"""Engine watch: ordinary software that notices when the engine stops (replaces the "engine check" part of the hourly
"Ranch urgent watch" AI task). Run by .github/workflows/engine-watch.yml every 30 minutes, 7 AM to 9 PM Pacific.
It reads the engine's public health times (api=health: when the 15-minute pass and the deal-mail pass last finished;
nothing private) and fails the run only when a NEW problem starts, or once a day while it lasts. A failed run is
GitHub's notice to the repository owner. Healthy or same-problem runs: no AI, no notice.
  python3 source/checks/engine_watch.py            (live: reads the engine, keeps its memory in .engine-watch/state.json)
"""
import json, os, sys, time, urllib.request
from datetime import datetime, timezone

API = 'https://script.google.com/macros/s/AKfycbz0ALnuwyuwKaRkr2sGS7N_TPJ3DIXYYRiLP7RiNlBvv5HfQMxfy82jS88ihRab7Duu/exec'
WATCH_STALE = 45 * 60      # the engine runs every 15 minutes: three missed passes is a problem
DEAL_STALE = 45 * 60
AGAIN = 24 * 3600          # a problem that lasts is mentioned again once a day

def ts(s):
    try: return datetime.fromisoformat(str(s).replace('Z', '+00:00')).timestamp()
    except Exception: return None

def decide(health, state, now, deal_mail_on=False):
    """health: the api=health answer, or None when the engine couldn't be reached. Returns (alert_text or '', new_state)."""
    problems = {}
    if health is None: problems['unreachable'] = 'The engine could not be reached.'
    else:
        w = ts(health.get('watchAt'))
        if 'watchAt' not in health: pass   # the engine with api=health isn't deployed yet: nothing to judge, no notice
        elif not w: problems['nowatch'] = 'The engine has no record of finishing a 15-minute pass.'
        elif now - w > WATCH_STALE: problems['stale'] = 'The engine has not finished its 15-minute pass since %s.' % datetime.fromtimestamp(w, timezone.utc).strftime('%Y-%m-%d %H:%M UTC')
        if deal_mail_on:
            d = ts(health.get('dealMailAt'))
            if not d or now - d > DEAL_STALE: problems['dealmail'] = 'The deal-mail pass has not finished recently, so new deal email may not show in the Office.'
    told = dict(state.get('told', {}))
    news = [k for k in sorted(problems) if k not in told or now - told[k] >= AGAIN]
    for k in news: told[k] = now
    for k in list(told):
        if k not in problems: del told[k]          # cleared: forgotten quietly, so a later return is news again
    text = ' '.join(problems[k] for k in news)
    return (text + ' Check the Apps Script triggers and the engine-deploy run.' if text else ''), {'told': told, 'last': now}

def main():
    path = os.environ.get('ENGINE_WATCH_STATE', '.engine-watch/state.json')
    try: state = json.load(open(path))
    except Exception: state = {}
    health = None
    for attempt in range(3):
        try:
            health = json.loads(urllib.request.urlopen(API + '?api=health', timeout=30).read()); break
        except Exception: time.sleep(10)
    if health is not None and not health.get('ok'): health = None
    alert, state = decide(health, state, time.time(), os.environ.get('DEAL_MAIL_ON') == '1')
    os.makedirs(os.path.dirname(path) or '.', exist_ok=True); json.dump(state, open(path, 'w'))
    if alert: print('::error::' + alert); sys.exit(1)
    print('Engine healthy' if health else 'Engine unreachable (already reported)')

if __name__ == '__main__': main()
