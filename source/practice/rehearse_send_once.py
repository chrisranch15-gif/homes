"""Send once, whatever happens (practice only; Codex PR #12). The real Office and the real Desk send TC check-ins through the practice
engine's sendCheckin (Code.gs), which writes a claim on the Sends tab before it calls the pretend Gmail (practice/mailbox.js). Nothing
reaches Google. For each screen, with the other screen open too:
  - two screens on the same correction, both tapping Send: one email; the Sent log write fails, the engine writes it on the next call
    (once), and after a reload both screens know it went (the Change it card says Sent);
  - a second, distinct approved correction answering the same email: it goes too, once;
  - Gmail takes it but the answer never reaches the page: the page reads the claim and shows it went; nothing is sent again;
  - Gmail fails and no one can tell if it went: nothing is retried; both screens ask Chris ("It went" / "Not there: send it now"),
    also after a reload; his "send it now" sends it once;
  - recipients changed away from the thread's: refused (nothing sent) until he taps "Send as a new email", then one new email;
and in Claude (connector mode, no claim possible): a Change it revision can only be reviewed, not sent, and changed recipients on a reply
ask first and then go as a new email.
Run: python3 source/practice/rehearse_send_once.py"""
import json, os, shutil, subprocess, sys, tempfile, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from rehearse_changeit_send import build, free_port, KEY, ME, MSG
results = []
def check(ok, what):
    print(('ok   ' if ok else 'FAIL ') + what); results.append(bool(ok))

IDS = {'escrow': '2b3c4d5e6f708192', 'insp': '3c4d5e6f70819203', 'agent': '4d5e6f7081920314'}
MAIL = [{'id': 'tlender', 'messages': [
    {'from': 'Chris Ranch <' + ME + '>', 'to': 'lender@example.invalid', 'subject': 'Appraisal', 'body': 'Hi there, has the appraisal been ordered?', 'daysAgo': 1},
    {'id': MSG, 'from': 'Lender Example <lender@example.invalid>', 'to': ME, 'subject': 'Re: Appraisal', 'body': 'I will order the appraisal.', 'daysAgo': 0.5}]}] + [
    {'id': 't' + n, 'messages': [{'id': i, 'from': n.title() + ' Example <' + n + '@example.invalid>', 'to': ME, 'subject': n.title() + ' question', 'body': 'A question for you.', 'daysAgo': 0.3}]} for n, i in IDS.items()]

def sheet(t):
    out = os.path.join(t, 'final.json')
    subprocess.run(['node', os.path.join(HERE, 'rehearse_changeit.js'), '--json', out], check=True, capture_output=True, env=dict(os.environ, TZ=os.environ.get('TZ', 'America/Los_Angeles')))
    final = json.load(open(out)); sh = final['sheet']['TC shadow']; home = final['home']
    rev = next(r for r in sh if str(r[2]).endswith('(revised per Chris)'))
    rev[6] = 'To: lender@example.invalid | Reply-to: ' + MSG
    day = rev[3]
    row = lambda c, why, subj, body, who, rid: [rev[0], home, c, day, why, 'Subject: ' + subj + '\n\nHi there, ' + body + ' Thank you!\nChris', 'To: ' + who + ('' if not rid else ' | Reply-to: ' + rid), 'other', '', '', '', '']
    sh.append(row('Check-in ready: lender · appraiser name (revised per Chris)', 'Chris also wants the appraiser name.\n\n(replaces: Change it fb:99, 12/3/2026 09:01:00)', 'Appraiser', 'who is the appraiser?', 'lender@example.invalid', MSG))
    sh.append(row('Check-in ready: escrow · wire call', 'Wire call.', 'Wire call', 'can we set the wire call?', 'escrow@example.invalid', IDS['escrow']))
    sh.append(row('Check-in ready: inspector · report time', 'Report.', 'Report', 'when does the report land?', 'insp@example.invalid', IDS['insp']))
    sh.append(row('Check-in ready: agent · keys', 'Keys.', 'Keys', 'where should the keys go?', 'agent@example.invalid', IDS['agent']))
    return final

class Server:
    def __init__(self, t, final, name):
        self.port = free_port(); state = os.path.join(t, 'sheet-%s.json' % name); mail = os.path.join(t, 'mail-%s.json' % name)
        json.dump(final['sheet'], open(state, 'w')); json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY}, open(state + '.props', 'w')); json.dump(MAIL, open(mail, 'w'))
        self.state = state
        self.out = open(state + '.log', 'w+')
        self.p = subprocess.Popen(['node', os.path.join(HERE, 'server.js'), '--root', t, '--state', state, '--port', str(self.port), '--mail', mail, '--me', ME], stdout=self.out, stderr=subprocess.STDOUT, text=True)
        for _ in range(100):
            try: self.log(); return
            except Exception:
                if self.p.poll() is not None: raise SystemExit('The practice server stopped (%s): %s' % (self.p.returncode, open(self.state + '.log').read()[-1500:]))
                time.sleep(0.1)
        self.stop(); raise SystemExit('The practice server did not answer on port %d' % self.port)
    def get(self, path): return urllib.request.urlopen('http://localhost:%d%s' % (self.port, path), timeout=10).read()
    def log(self):
        try: return json.loads(self.get('/__practice/log'))
        except Exception:
            if self.p.poll() is not None: raise SystemExit('The practice server stopped (%s): %s' % (self.p.returncode, open(self.state + '.log').read()[-1500:]))
            raise
    def sent(self): return self.log()['box']['sent']
    def claims(self): return (json.load(open(self.state)).get('Sends') or [])[1:]
    def stop(self): self.p.terminate(); self.p.wait(5)

SCREENS = {
    'office': dict(name='the Office', zone='America/Chicago', path='/office/', where='#sheet', form='form.tcci', send='[data-act=tccisend]', went='[data-act=tcciwent]', now='[data-act=tccinow]', outside='[data-act=tccioutside]'),
    'desk': dict(name='the Desk', zone='Pacific/Honolulu', path='/desk/#desk', where='#tcdrafts', form='form[data-form=tc-ci]', send='[data-act=tc-ci-send]', went='[data-act=tc-ci-went]', now='[data-act=tc-ci-now]', outside='[data-act=tc-ci-outside]')}
CLAUDE = """window.claude = { use: n => n === 'mcp' ? Promise.resolve({ callTool: (server, name, input) => fetch('/engine', { method: 'POST', headers: { 'Content-Type': 'text/plain' },
  body: JSON.stringify({ type: 'office', key: %s, op: 'tool', server, name, input }) }).then(r => r.json()).then(j => { if (!j.ok) throw { message: j.reason }; return j.result; }) }) : Promise.reject({ code: 'unavailable' }) };"""

class Screen:
    def __init__(self, b, srv, kind, home, claude=False):
        self.c = dict(SCREENS[kind]); self.kind = kind; self.srv = srv; self.home = home; self.claude = claude
        if claude and kind == 'desk': self.c['path'] = '/app/#desk'
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id=self.c['zone'])
        ctx.add_init_script("try { localStorage.setItem('ranch.officeKey', %s) } catch (e) {}" % json.dumps(KEY))
        if claude: ctx.add_init_script(CLAUDE % json.dumps(KEY))
        self.pg = ctx.new_page(); self.errs = []; self.pg.on('pageerror', lambda e: self.errs.append(str(e)))
        self.lose = False
        self.pg.route('**/engine', self._route); self.open()
    def _route(self, route):
        body = route.request.post_data or ''
        if self.lose and '"sendCheckin"' in body: self.lose = False; route.fetch(); return route.abort()   # Gmail took it; the answer never arrives
        route.continue_()
    def open(self, again=False):
        pg = self.pg
        if again: pg.reload()   # a real reload (a goto to the same URL with a #hash would not load the page again)
        else: pg.goto('http://localhost:%d%s' % (self.srv.port, self.c['path']))
        if self.kind == 'office':
            pg.wait_for_function('() => typeof S !== "undefined" && typeof tcSheet === "function" && S.sheet && S.sheet.shadow && S.sheet.todo', timeout=25000)
            pg.evaluate('a => tcSheet(a)', self.home)
        else:
            try: pg.wait_for_selector(self.c['where'] + ' ' + self.c['form'], timeout=25000)
            except Exception: pass
        pg.wait_for_timeout(900)
    def reload(self): self.open(again=True)
    def forms(self): return self.pg.evaluate("([w, f]) => [...document.querySelectorAll(w + ' ' + f)].map(x => ({ k: x.dataset.k, text: x.parentElement.innerText }))", [self.c['where'], self.c['form']])
    def form(self, token):
        if self.kind == 'office': self.pg.evaluate('a => { const s = document.querySelector("#sheet"); if (!s || !s.querySelector("form.tcci")) tcSheet(a); }', self.home); self.pg.wait_for_timeout(200)
        f = [x for x in self.forms() if token.lower() in x['text'].lower()]; return f[0]['k'] if f else None
    def loc(self, k, what=''): return self.pg.locator('%s %s[data-k="%s"] %s' % (self.c['where'], self.c['form'], k, what)).first
    def has(self, k, sel): return self.pg.locator('%s %s[data-k="%s"] %s' % (self.c['where'], self.c['form'], k, sel)).count() > 0
    def tap(self, k, sel=None, wait=2500):
        self.loc(k, sel or self.c['send']).evaluate('b => b.click()'); self.pg.wait_for_timeout(wait)
    def send(self, k): self.tap(k, wait=500); self.tap(k)
    def fix(self): return self.pg.evaluate("w => [...document.querySelectorAll(w + ' [data-fixstate]')].map(e => e.dataset.fixstate)", self.c['where'])

def run(b, t, final, kind):
    other = 'desk' if kind == 'office' else 'office'; N = SCREENS[kind]['name']; O = SCREENS[other]['name']
    srv = Server(t, final, kind); home = final['home']
    try:
        print('\n%s (with %s open too) · fresh Sheet and mailbox' % (N[0].upper() + N[1:], O))
        P, Q = Screen(b, srv, kind, home), Screen(b, srv, other, home)
        ka, kq = P.form('appraisal ordered'), Q.form('appraisal ordered')
        check(ka and kq == ka and not srv.sent() and not srv.claims(), 'both screens show the revision; nothing sent, no claim yet')

        # 1. both screens tap Send on the same correction; the Sent log write (the engine's, to TC feedback) fails
        srv.get('/__practice/fault?sheet=TC%20feedback')
        P.tap(ka, wait=400); Q.tap(ka, wait=400)
        P.loc(ka, P.c['send']).evaluate('b => b.click()'); Q.loc(ka, Q.c['send']).evaluate('b => b.click()'); P.pg.wait_for_timeout(3000); Q.pg.wait_for_timeout(500)
        s = srv.sent(); lender = [x for x in s if x.get('thread') == 'tlender']
        check(len(s) == 1 and lender and lender[0].get('inReplyTo') == MSG, 'both screens tapped Send on it: one email, a reply in the lender\'s thread (%d sent)' % len(s))
        cl = srv.claims()
        check(len(cl) == 1 and cl[0][4] == 'Sent' and ('Office' if kind == 'office' else 'Desk') in cl[0][3], 'one claim on the Sends tab, Sent, by %s (%s)' % (N, cl[0][3] if cl else '-'))
        tcfb = json.load(open(srv.state)).get('TC feedback') or []
        mine = [r for r in tcfb if str(r[3]) == 'Sent' and 'Change it: (replaces' in str(r[4])]
        check(len(mine) == 1 and srv.claims()[0][4] == 'Sent', 'the first Sent log write failed; the other screen\'s tap ("already sent") wrote the owed TC feedback row, once')
        P.reload(); Q.reload()
        check(not P.form('appraisal ordered') and not Q.form('appraisal ordered') and len(srv.sent()) == 1, 'after a reload: neither screen offers it again; still one email')
        check(P.fix() == ['sent'] and Q.fix() == ['sent'], 'the Change it card says Sent on both (%s / %s)' % (P.fix(), Q.fix()))

        # 2. a second, distinct correction answering the same email
        k2 = P.form('appraiser name'); P.send(k2); s = srv.sent()
        check(len(s) == 2 and s[1].get('thread') == 'tlender' and 'appraiser' in s[1].get('body', '') and len([x for x in srv.claims() if x[4] == 'Sent']) == 2, 'a second approved correction for the same email: it goes too, once, in the same thread')
        P.send(k2) if P.form('appraiser name') else None
        check(len(srv.sent()) == 2 and not P.form('appraiser name'), '... and not again')
        tcfb = json.load(open(srv.state)).get('TC feedback') or []; logs = [r for r in tcfb if str(r[3]) == 'Sent' and 'fb:99' in str(r[4])]
        check(len(logs) == 1 and 'AS SENT' in str(logs[0][4]), 'its TC feedback "Sent" row (ORIGINAL / AS SENT, for the TC to learn from) is written once, by the engine')

        # 3. Gmail takes it, the answer never reaches the page
        kc = P.form('wire call'); P.tap(kc, wait=400); P.lose = True; P.tap(kc, wait=3500)
        s = [x for x in srv.sent() if x.get('thread') == 'tescrow']
        check(len(s) == 1 and not P.form('wire call'), 'Gmail took it, the answer was lost: the page read the claim, shows it went, and offers no Send')
        P.reload(); check(len([x for x in srv.sent() if x.get('thread') == 'tescrow']) == 1 and not P.form('wire call'), '... a reload sends nothing more')

        # 4. Gmail fails and no one can tell whether it went
        kf = P.form('keys'); srv.get('/__practice/fault?gmail=before'); P.send(kf)
        ag = lambda: [x for x in srv.sent() if x.get('thread') == 'tagent']
        check(not ag() and P.has(kf, P.c['went']) and P.has(kf, P.c['now']) and not P.has(kf, P.c['send']), 'Gmail failed, no answer either way: nothing retried; he is asked "It went" or "Not there: send it now"')
        P.reload(); Q.reload(); kq = Q.form('keys')
        check(not ag() and P.has(kf, P.c['went']) and kq and Q.has(kq, Q.c['went']) and not Q.has(kq, Q.c['send']), 'after a reload, and on %s: the same question, no Send button' % O)
        P.tap(kf, P.c['now'], wait=3000); s = ag()
        check(len(s) == 1 and s[0].get('inReplyTo') == IDS['agent'] and not P.form('keys'), 'he chose "Not there: send it now": one reply, in its thread')
        Q.reload(); check(len(ag()) == 1 and not Q.form('keys'), '%s: nothing more sent, not offered' % O)

        # 5. recipients changed away from the thread's
        ke = P.form('report time'); P.loc(ke, '[name=to]').fill('someone@example.invalid'); P.pg.wait_for_timeout(200); P.send(ke)
        none = not [x for x in srv.sent() if 'someone@' in str(x.get('to')) or x.get('thread') == 'tinsp']
        check(none and P.has(ke, P.c['outside']) and 'outside the thread' in P.loc(ke).inner_text(), 'To changed from the inspector to someone else: refused, nothing sent; it says it would go as a new email outside the thread')
        P.loc(ke, '[name=to]').fill('insp@example.invalid'); P.pg.wait_for_timeout(200); P.tap(ke, P.c['outside'], wait=1500)
        check(not [x for x in srv.sent() if x.get('thread') == 'tinsp' or 'someone@' in str(x.get('to'))] and P.has(ke, P.c['send']) and not P.has(ke, P.c['outside']), 'he changed To back, then tapped the old "Send as a new email": nothing sent; the plain Send button is back')
        P.loc(ke, '[name=to]').fill('someone@example.invalid'); P.pg.wait_for_timeout(200); P.send(ke)
        P.tap(ke, P.c['outside'], wait=3000); s = [x for x in srv.sent() if 'someone@' in str(x.get('to'))]
        check(len(s) == 1 and s[0].get('kind') == 'new' and s[0].get('thread') != 'tinsp' and not s[0].get('inReplyTo') and not P.form('report time'), 'he tapped "Send as a new email": one new email to exactly who he named, outside the thread')
        check(len(srv.sent()) == 5 and not P.errs and not Q.errs, 'five emails in all, one per approval; no script errors' + ('' if not (P.errs or Q.errs) else ': ' + (P.errs + Q.errs)[0][:160]))
    finally:
        srv.stop()

def run_claude(b, t, final, kind):
    N = SCREENS[kind]['name']; srv = Server(t, final, 'claude-' + kind)
    try:
        print('\n%s in Claude (connector mode: no claim possible) · fresh Sheet and mailbox' % (N[0].upper() + N[1:]))
        P = Screen(b, srv, kind, final['home'], claude=True); ka = P.form('appraisal ordered'); kc = P.form('wire call')
        check(ka and not P.has(ka, P.c['send']) and 'from your Office outside Claude' in P.loc(ka).inner_text() and kc and P.has(kc, P.c['send']), 'a Change it revision can be reviewed, not sent, here (send it from the Office); other check-ins keep Send')
        P.loc(kc, '[name=to]').fill('someone@example.invalid'); P.pg.wait_for_timeout(200); P.send(kc)
        check(not srv.sent() and P.has(kc, P.c['outside']), 'changed recipients on a reply: asks first ("a new email outside the thread"), nothing sent')
        P.tap(kc, P.c['outside'], wait=3000); s = srv.sent()
        check(len(s) == 1 and s[0].get('kind') == 'new' and s[0].get('to') == 'someone@example.invalid' and not s[0].get('inReplyTo'), 'after "Send as a new email": one new email, to who he named')
        check(not P.errs, 'no script errors' + ('' if not P.errs else ': ' + P.errs[0][:160]))
    finally:
        srv.stop()

def main():
    from playwright.sync_api import sync_playwright
    t = tempfile.mkdtemp(prefix='send-once-')
    try:
        build(t); final = sheet(t)
        with sync_playwright() as p:
            chrome = shutil.which('google-chrome') or shutil.which('chromium')
            b = p.chromium.launch(**({'executable_path': chrome} if chrome else {}))
            for kind in ('office', 'desk'): run(b, t, json.loads(json.dumps(final)), kind)
            for kind in ('office', 'desk'): run_claude(b, t, json.loads(json.dumps(final)), kind)
            b.close()
    finally:
        shutil.rmtree(t, ignore_errors=True)
    bad = results.count(False)
    print('\nRESULT: %d checks, %d failed' % (len(results), bad)); sys.exit(1 if bad else 0)

if __name__ == '__main__': main()
