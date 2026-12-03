"""Duty coverage: every duty the Gmail scheduled tasks carry (source/design/email-duties.json) is either proven by a named
check that passes, or says plainly what is missing. Fails when:
  - the inbox clerk's playbook gains a "Must do" item or a section the list doesn't name (a new duty nobody mapped),
  - the inbox clerk's playbook or dispatch.md's urgent-watch / routing / each-run text changed since the duties were mapped
    (re-read it, update email-duties.json, then record the new fingerprints with --rehash),
  - a covered or partly covered duty names no proving check, or a check that no longer exists or doesn't pass,
  - a duty that isn't fully covered doesn't say what it needs,
  - the duty table in source/design/email-desk.md isn't exactly the one built from the list (rebuild it with --write-table),
  - anything says the old tasks may be retired (they keep running until Chris approves).
Usage: python3 source/checks/test_duty_coverage.py [--rehearse] [--write-table] [--rehash]
  --rehearse also runs the browser rehearsals (slower; ship.sh uses it)."""
import hashlib, json, os, re, subprocess, sys
R = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
P = lambda *a: os.path.join(R, *a)
JS = P('source/design/email-duties.json'); DOC = P('source/design/email-desk.md')
fails = []
def need(c, msg):
    if not c: fails.append(msg)

D = json.load(open(JS))
duties = D['duties']; ids = [d['id'] for d in duties]
need(D.get('old_tasks_keep_running') is True, 'email-duties.json must keep old_tasks_keep_running: true (nothing is retired without Chris)')
need(len(ids) == len(set(ids)), 'duty ids repeat')

# 1. Every duty in the playbooks is named, and the playbooks haven't changed since they were mapped
clerk = open(P('source/playbooks/inbox-clerk.md')).read(); dispatch = open(P('source/playbooks/dispatch.md')).read()
def section(text, head):
    i = text.find('\n## ' + head); return '' if i < 0 else text[i + 1:].split('\n## ', 1)[0]
PRINTS = {'inbox-clerk.md': clerk, 'dispatch.md: Which job a row belongs to': section(dispatch, 'Which job a row belongs to'),
          'dispatch.md: Each run': section(dispatch, 'Each run'), 'dispatch.md: The urgent watch': section(dispatch, 'The urgent watch')}
prints = {k: hashlib.sha256(v.encode()).hexdigest()[:16] for k, v in PRINTS.items()}
if '--rehash' in sys.argv:
    t = open(JS).read(); line = '"playbook_fingerprints": ' + json.dumps(prints, ensure_ascii=False) + ','   # one line, the rest of the file as written
    t = re.sub(r'"playbook_fingerprints": \{[^}]*\},', lambda m: line, t) if '"playbook_fingerprints"' in t else t.replace('"old_tasks_keep_running": true,', '"old_tasks_keep_running": true,\n  ' + line, 1)
    open(JS, 'w').write(t); json.loads(t); print('fingerprints recorded'); sys.exit(0)
for k, h in prints.items():
    need(PRINTS[k], '%s: section not found' % k)
    need(D.get('playbook_fingerprints', {}).get(k) == h, '%s changed since the duties were mapped: re-read it, update email-duties.json, then run with --rehash' % k)
must = section(clerk, 'Must do')
srcs = ' | '.join(d['source'] for d in duties)
for n in re.findall(r'^(\d+)\. ', must, re.M):
    need(re.search(r'inbox-clerk\.md[^|]*Must do [\d, ]*\b' + n + r'\b', srcs), 'inbox-clerk.md "Must do" %s has no duty in email-duties.json' % n)
for n in re.findall(r'^## (\d+)\. ', clerk, re.M):
    need(re.search(r'inbox-clerk\.md[^|]*section ' + n + r'\b', srcs), 'inbox-clerk.md section %s has no duty in email-duties.json' % n)
need('dispatch.md The urgent watch' in srcs, 'the urgent watch (dispatch.md) has no duties listed')

# 2. Each duty has a status, a proof or a stated gap
for d in duties:
    st = d.get('status')
    need(st in D['statuses'], '%s: unknown status %r' % (d['id'], st))
    if st in ('covered', 'partly'): need(d.get('proof'), '%s is %s but names no proving check' % (d['id'], st))
    if st != 'covered': need(str(d.get('need', '')).strip(), '%s is %s but doesn\'t say what is missing' % (d['id'], st))
    for f, text in d.get('proof', []):
        need(os.path.exists(P(f)), '%s: proving file %s is missing' % (d['id'], f))
        if os.path.exists(P(f)): need(text in open(P(f)).read() or text.replace('"', '\\"') in open(P(f)).read(), '%s: check "%s" is not in %s (renamed or removed?)' % (d['id'], text, f))

# 3. The named checks pass (fast ones always; browser rehearsals with --rehearse)
FAST = {'source/practice/test_deal_mail.js': ['node'], 'source/practice/test_tc_draft.js': ['node'], 'source/checks/test_office_logic.js': ['node'],
        'source/checks/test_engine_watch.py': [sys.executable]}
SLOW = {'source/practice/rehearse_inbox.py': [sys.executable], 'source/practice/check_desk_ai_off.py': [sys.executable]}
run = dict(FAST, **(SLOW if '--rehearse' in sys.argv else {}))
used = sorted({f for d in duties for f, _ in d.get('proof', [])})
need(all(f in FAST or f in SLOW for f in used), 'a proving file has no way to run here: %s' % [f for f in used if f not in FAST and f not in SLOW])
outs = {}
for f in used:
    if f not in run: continue
    r = subprocess.run(run[f] + [P(f)], capture_output=True, text=True, cwd=R, timeout=900); outs[f] = (r.returncode, r.stdout + r.stderr)
    need(r.returncode == 0, '%s failed (exit %d)' % (f, r.returncode))
for d in duties:
    for f, text in d.get('proof', []):
        if f not in outs: continue
        code, out = outs[f]
        if re.search(r'^(ok|FAIL) ', out, re.M):   # the whole check line, or the same line with only a count or detail in brackets after it
            need(any(l == 'ok   ' + text or (l.startswith('ok   ' + text + ' (') and l.endswith(')')) for l in out.splitlines()), '%s: "%s" did not pass in %s' % (d['id'], text, f))
        else: need(code == 0 and "check('" + text + "'" in open(P(f)).read(), '%s: "%s" did not pass in %s' % (d['id'], text, f))   # all-or-nothing tests print only failures

# 4. The plan's table is the one built from this list
def row(d):
    task = {'both': 'urgent watch + hourly check'}.get(d['task'], d['task'])
    pr = '; '.join('`%s` "%s"' % (f.split('/')[-1], t) for f, t in d.get('proof', []))
    gap = d.get('need', '') if d['status'] != 'covered' else ''
    cell = pr + ((' · **Missing:** ' if d['status'] in ('partly', 'not covered') else ' · ') + gap if gap else '')
    return '| %s | %s | %s | %s | %s | %s |' % (d['id'], task, d['source'], d['duty'], d['status'], cell.strip(' ·').replace('|', '/'))
HEAD = ['| Duty | Task | From | Duty | Status | Proved by (or what is missing) |', '|---|---|---|---|---|---|']
want = HEAD + [row(d) for d in duties]
doc = open(DOC).read(); lines = doc.split('\n')
start = lines.index(HEAD[0]) if HEAD[0] in lines else -1
end = start
while start >= 0 and end < len(lines) and lines[end].startswith('|'): end += 1
if '--write-table' in sys.argv and start >= 0:
    open(DOC, 'w').write('\n'.join(lines[:start] + want + lines[end:])); print('table written'); lines = open(DOC).read().split('\n')
need(start >= 0 and lines[start:start + len(want)] == want and not (start + len(want) < len(lines) and lines[start + len(want)].startswith('|')),
     'email-desk.md: the duty table is not the one built from email-duties.json (run with --write-table)')
need(not re.search(r'\bretir(e|ed|es|ing)\b', ' '.join(json.dumps(d) for d in duties), re.I), 'a duty says an old task is retired')

gaps = [d['id'] for d in duties if d['status'] in ('not covered', 'partly')]
if fails:
    print('\n'.join('FAIL ' + f for f in fails)); print('RESULT: %d problems' % len(fails)); sys.exit(1)
print('PASS: %d duties mapped (%d covered, %d partly, %d not covered, %d stay); %d proving checks %s; gaps: %s' % (len(duties),
      sum(d['status'] == 'covered' for d in duties), sum(d['status'] == 'partly' for d in duties), sum(d['status'] == 'not covered' for d in duties),
      sum(d['status'] == 'stays' for d in duties), sum(len(d.get('proof', [])) for d in duties), 'passed' if '--rehearse' in sys.argv else 'found (browser ones not run; add --rehearse)', ', '.join(gaps)))
