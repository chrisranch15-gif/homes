"""Change it rehearsal, the Send tap (practice only). The revised check-in the TC made (rehearse_changeit.js) waits on the real Office
and the real Desk (office build), served by the practice engine with a pretend Gmail (practice/mailbox.js). Nothing reaches Google.
For each screen, on a fresh Sheet and mailbox:
  - before Chris taps: no draft and no send, on open and on reload;
  - his Send (two taps, as on the phone) sends exactly one message, a reply in the lender's thread (the message named by the row's
    "Reply-to"), to the right people, with his edited wording;
  - another tap, a double tap while it's going out, or a reload never sends it again, and both screens then show the note as "Sent";
  - a check-in with no "Reply-to" goes out as a new message, only on his tap.
The Office page runs in Chicago time and the Desk in Honolulu time, so the Sent time must read the same on both.
Run: python3 source/practice/rehearse_changeit_send.py"""
import json, os, re, shutil, socket, subprocess, sys, tempfile, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); R = os.path.dirname(os.path.dirname(HERE))
KEY = 'practice-office-key-0123456789abcdef'; ME = 'chris@practice.invalid'
MSG = '19a2b3c4d5e6f701'   # the lender's email the revision answers (Gmail ids are hex)
EDIT = 'Hi there, just checking in. Has the appraisal been ordered, and is there a visit date yet? We would love to plan around it.\nThank you!\nChris'
results = []
def check(ok, what):
    print(('ok   ' if ok else 'FAIL ') + what); results.append(ok)

MAIL = [{'id': 'tlender', 'messages': [
    {'from': 'Chris Ranch <' + ME + '>', 'to': 'lender@example.invalid', 'subject': 'Appraisal', 'body': 'Hi there, has the appraisal been ordered?', 'daysAgo': 1},
    {'id': MSG, 'from': 'Lender Example <lender@example.invalid>', 'to': ME, 'subject': 'Re: Appraisal', 'body': 'Inspection is done; I will order the appraisal.', 'daysAgo': 0.5}]},
    {'id': 'ttitle', 'messages': [{'from': 'Title Example <title@example.invalid>', 'to': ME, 'subject': 'File opened', 'body': 'We have opened the file.', 'daysAgo': 3}]}]

def build(t):
    os.makedirs(os.path.join(t, 'office'))
    subprocess.run([sys.executable, os.path.join(R, 'source/office/inject_sites.py'), os.path.join(R, 'source/office/index.html'), os.path.join(R, 'source/office/sites.json'), os.path.join(t, 'office/index.html')], check=True, capture_output=True)
    h = open(os.path.join(t, 'office/index.html')).read().replace('__MY_EMAILS__', json.dumps([ME])); open(os.path.join(t, 'office/index.html'), 'w').write(h)
    app = os.path.join(t, 'app'); shutil.copytree(os.path.join(R, 'source/app'), app)
    for d in ('photos', 'thumbs'): os.makedirs(os.path.join(app, d), exist_ok=True)
    subprocess.run([sys.executable, 'build.py', 'https://claude.ai/artifact/practice'], cwd=app, check=True, capture_output=True)
    subprocess.run([sys.executable, 'build_office.py', t], cwd=app, check=True, capture_output=True)

def sheet(t):
    out = os.path.join(t, 'final.json')
    subprocess.run(['node', os.path.join(HERE, 'rehearse_changeit.js'), '--json', out], check=True, capture_output=True, env=dict(os.environ, TZ=os.environ.get('TZ', 'America/Los_Angeles')))
    final = json.load(open(out)); sh = final['sheet']['TC shadow']
    rev = next(r for r in sh if str(r[2]).endswith('(revised per Chris)'))
    rev[6] = 'To: lender@example.invalid | Reply-to: ' + MSG   # the revision answers the lender's email
    today = rev[3]
    sh.append([rev[0], final['home'], 'Check-in ready: title · closing date confirmed', today, 'Closing is two weeks out.', 'Subject: Closing date\n\nHi there, confirming we close on the 15th. Thank you!\nChris', 'To: title@example.invalid', 'escrow/title', '', '', '', ''])
    return final

def free_port():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); n = s.getsockname()[1]; s.close(); return n

def run(screen, b, t, final):
    PORT = free_port()
    state = os.path.join(t, 'sheet-%s.json' % screen); mail = os.path.join(t, 'mail.json')
    json.dump(final['sheet'], open(state, 'w')); json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY}, open(state + '.props', 'w')); json.dump(MAIL, open(mail, 'w'))
    srv = subprocess.Popen(['node', os.path.join(HERE, 'server.js'), '--root', t, '--state', state, '--port', str(PORT), '--mail', mail, '--me', ME], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    log = lambda: json.loads(urllib.request.urlopen('http://localhost:%d/__practice/log' % PORT, timeout=10).read())
    for _ in range(100):
        try: log(); break
        except Exception:
            if srv.poll() is not None: raise SystemExit('The practice server stopped: ' + srv.stdout.read()[-800:])
            time.sleep(0.1)
    else: srv.terminate(); raise SystemExit('The practice server did not answer on port %d' % PORT)
    home = final['home']
    def page(zone):
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, timezone_id=zone)   # Chris's phone and laptop in different zones
        ctx.add_init_script("try { localStorage.setItem('ranch.officeKey', %s) } catch (e) {}" % json.dumps(KEY))
        pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); return pg, errs
    def office():
        pg, errs = page('America/Chicago'); pg.goto('http://localhost:%d/office/' % PORT); pg.wait_for_timeout(1500)
        if pg.locator('#keyf').count(): pg.fill('#keyf [name=k]', KEY); pg.locator('#keyf').evaluate('f => f.requestSubmit()'); pg.wait_for_timeout(2500)
        for attempt in range(2):
            try: pg.wait_for_function('() => typeof S !== "undefined" && typeof tcSheet === "function" && S.sheet && S.sheet.shadow && S.sheet.todo', timeout=20000); break
            except Exception:
                if attempt: raise
                pg.reload(); pg.wait_for_timeout(1500)
        pg.evaluate('a => tcSheet(a)', home); pg.wait_for_timeout(800); return pg, errs
    def desk():
        pg, errs = page('Pacific/Honolulu'); pg.goto('http://localhost:%d/desk/#desk' % PORT)
        try: pg.wait_for_selector('#tcdrafts [data-fixstate]', timeout=20000)
        except Exception: pass
        pg.wait_for_timeout(800); return pg, errs
    open_ = office if screen == 'office' else desk
    form = '.tcci' if screen == 'office' else 'form[data-form=tc-ci]'
    send = '[data-act=tccisend]' if screen == 'office' else '[data-act=tc-ci-send]'
    where = '#sheet' if screen == 'office' else '#tcdrafts'
    other_where, other_form = ('#tcdrafts', 'form[data-form=tc-ci]') if screen == 'office' else ('#sheet', '.tcci')
    def forms(pg, w=where, f=form): return pg.evaluate("([w, f]) => [...document.querySelectorAll(w + ' ' + f)].map(x => ({ k: x.dataset.k, text: x.parentElement.innerText }))", [w, f])
    def fix(pg, w=where): return pg.evaluate("w => [...document.querySelectorAll(w + ' [data-fixstate]')].map(e => e.dataset.fixstate + ' · ' + e.innerText.replace(/\\s+/g, ' ').trim())", w)
    mailOut = lambda L: [x for x in L['box']['sent']]
    touched = lambda L: [c for c in L['box']['calls'] if c.startswith('createDraft') or c in ('draft.send', 'reply', 'replyAll', 'sendEmail')]
    try:
        print('\n%s · %s' % ('The Office' if screen == 'office' else 'The Desk (office build)', 'fresh Sheet and mailbox'))
        pg, errs = open_()
        fs = forms(pg); ka = next((x['k'] for x in fs if 'visit date' in x['text'] or 'Appraisal' in x['text']), None); kb = next((x['k'] for x in fs if 'closing date' in x['text'].lower()), None)
        check(not errs and ka and kb, 'opens without script errors and offers both check-ins to send (the revision and a plain one)' + ('' if not errs else ': ' + errs[0][:160]))
        L = log(); check(not mailOut(L) and not touched(L) and not L['box']['drafts'], 'on open: nothing sent, no draft made (Gmail calls: %s)' % (sorted(set(L['box']['calls'])) or 'none'))
        pg.reload(); pg.wait_for_timeout(4000)
        if screen == 'office': pg.wait_for_function('() => typeof tcSheet === "function" && S.sheet && S.sheet.shadow', timeout=20000); pg.evaluate('a => tcSheet(a)', home); pg.wait_for_timeout(800)
        L = log(); check(not mailOut(L) and not touched(L) and not L['box']['drafts'], 'after a reload: still nothing sent, no draft')

        # his edit, then his two taps
        f = pg.locator('%s %s[data-k="%s"]' % (where, form, ka)).first
        f.locator('[name=body]').fill(EDIT); pg.wait_for_timeout(200)
        f.locator(send).click(); pg.wait_for_timeout(500)
        L = log(); check(not mailOut(L), 'first tap: asks him to tap again, sends nothing')
        pg.locator('%s %s[data-k="%s"] %s' % (where, form, ka, send)).first.evaluate('b => { b.click(); b.disabled = false; b.click(); }'); pg.wait_for_timeout(3500)   # his tap, and another while it is still going out
        L = log(); s = mailOut(L); sentAt = time.time()
        one = s[0] if len(s) == 1 else {}
        check(len(s) == 1, 'second tap, plus a third while it was still going out: exactly one message went out (%d)' % len(s))
        check(one.get('thread') == 'tlender' and one.get('inReplyTo') == MSG and one.get('kind') in ('reply', 'replyAll'), 'it is a reply in the lender\'s thread: thread %s, in reply to %s (%s)' % (one.get('thread'), one.get('inReplyTo'), one.get('kind')))
        check(re.findall(r'[\w.+-]+@[\w.-]+', str(one.get('to', ''))) == ['lender@example.invalid'] and not one.get('cc'), 'to the lender only: %s' % one.get('to'))
        check(str(one.get('body', '')).strip() == EDIT.strip(), 'with his edited wording, word for word')
        made = [c for c in L['box']['calls'] if c.startswith('createDraft')]
        check(not L['openDrafts'] and len(made) == 1 and L['box']['calls'].count('draft.send') == 1, 'one draft made and sent (the engine sends through a draft so Gmail names the message), none left in Drafts')

        # again: programmatic taps on the sent row, then a double tap on the plain one while it's going out
        if screen == 'office':
            pg.evaluate("k => { S.tcSure = k; return Promise.all([tcCheckinSend(k), tcCheckinSend(k)]); }", ka); pg.wait_for_timeout(1500)
        else:
            pg.evaluate("() => location.reload()"); pg.wait_for_timeout(5000)
        L = log(); check(len(mailOut(L)) == 1, 'tapping Send on it again (%s): still one message' % ('two more taps at once' if screen == 'office' else 'a reload, and its card is gone'))
        fb = pg.locator('%s %s[data-k="%s"]' % (where, form, kb)).first
        fb.locator(send).click(); pg.wait_for_timeout(400)
        fb2 = pg.locator('%s %s[data-k="%s"] %s' % (where, form, kb, send)).first
        fb2.evaluate('b => { b.click(); b.disabled = false; b.click(); b.disabled = false; b.click(); }'); pg.wait_for_timeout(3500)   # three quick taps while it goes out: one send
        L = log(); s = mailOut(L); new = [x for x in s if 'title@example.invalid' in str(x.get('to'))]
        check(len(new) == 1 and new[0].get('kind') == 'new' and new[0].get('thread') != 'ttitle' and not new[0].get('inReplyTo'), 'the check-in with no "Reply-to": one new message on his tap (not a reply, not in any thread): %s' % [(x.get('kind'), x.get('thread')) for x in new])
        check(len(s) == 2, 'two sends in all, one per check-in (%d)' % len(s))

        # reload, and the other screen: no second send, the note shows Sent on both
        pg2, e2 = open_(); L = log()
        check(len(mailOut(L)) == 2 and not [x for x in forms(pg2) if x['k'] in (ka, kb)], 'after a reload: nothing more sent, neither check-in offered again')
        mine = fix(pg2)
        pgo, eo = (desk() if screen == 'office' else office()); other = fix(pgo, other_where); L = log()
        check(len(mailOut(L)) == 2 and not [x for x in forms(pgo, other_where, other_form) if x['k'] in (ka, kb)], 'the %s: nothing sent on open, neither check-in offered' % ('Desk' if screen == 'office' else 'Office'))
        check(len(mine) == 1 and mine[0].startswith('sent') and len(other) == 1 and other[0].startswith('sent') and mine[0] == other[0] and 'Check again' not in mine[0] + other[0], 'both screens (one in Chicago, one in Honolulu) show the note as Sent, the same time and words, nothing left to check: "%s" / "%s"' % (mine[0] if mine else '-', other[0] if other else '-'))
        from datetime import datetime, timedelta; from zoneinfo import ZoneInfo
        pac = [datetime.fromtimestamp(sentAt, ZoneInfo('America/Los_Angeles')) + timedelta(minutes=d) for d in (-1, 0)]
        shown = re.search(r'Sent (?:[A-Z][a-z]{2} \d+, )?(\d+:\d\d [AP]M)', mine[0] if mine else '')
        check(bool(shown) and shown.group(1) in [t.strftime('%-I:%M %p') for t in pac], 'the Sent time is when he really sent it, on the Sheet clock (Pacific): %s' % (shown.group(1) if shown else '-'))
        check(not errs and not e2 and not eo, 'no script errors on any page')
    finally:
        srv.terminate(); srv.wait(5)

def main():
    from playwright.sync_api import sync_playwright
    t = tempfile.mkdtemp(prefix='changeit-send-')
    try:
        build(t); final = sheet(t)
        with sync_playwright() as p:
            chrome = shutil.which('google-chrome') or shutil.which('chromium')
            b = p.chromium.launch(**({'executable_path': chrome} if chrome else {}))
            run('office', b, t, json.loads(json.dumps(final)))
            run('desk', b, t, json.loads(json.dumps(final)))
            b.close()
    finally:
        shutil.rmtree(t, ignore_errors=True)
    bad = results.count(False)
    print('\nRESULT: %d checks, %d failed' % (len(results), bad)); sys.exit(1 if bad else 0)

if __name__ == '__main__': main()
