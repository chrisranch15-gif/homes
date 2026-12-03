"""Change it rehearsal, the screens (practice only). Takes the Sheet the node rehearsal ends with (the wake rewrote the check-in,
the engine queued its row late, the hourly run marked it "Already done"), serves it from the practice engine, and opens the real
Office and the real Desk (office build) on a phone-sized screen. Both must show the same card for the note ("Ready", with what
changed) and exactly one revised check-in.
Run: python3 source/practice/rehearse_changeit.py [screenshot-prefix]   (e.g. /tmp/changeit2- writes changeit2-office.png, changeit2-desk.png)"""
import json, os, re, shutil, subprocess, sys, tempfile, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); R = os.path.dirname(os.path.dirname(HERE))
PORT = 8771; KEY = 'practice-office-key-0123456789abcdef'
SHOT = sys.argv[1] if len(sys.argv) > 1 else ''
results = []
def check(ok, what):
    print(('ok   ' if ok else 'FAIL ') + what); results.append(ok)

def main():
    from playwright.sync_api import sync_playwright
    t = tempfile.mkdtemp(prefix='changeit-rehearsal-'); state = os.path.join(t, 'sheet.json'); out = os.path.join(t, 'final.json')
    subprocess.run(['node', os.path.join(HERE, 'rehearse_changeit.js'), '--json', out], check=True, capture_output=True, env=dict(os.environ, TZ=os.environ.get('TZ', 'America/Los_Angeles')))
    final = json.load(open(out)); json.dump(final['sheet'], open(state, 'w')); json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY}, open(state + '.props', 'w'))
    home, key = final['home'], final['key']
    # the Office, built as ship.sh and the Checks workflow build it
    os.makedirs(os.path.join(t, 'office'))
    subprocess.run([sys.executable, os.path.join(R, 'source/office/inject_sites.py'), os.path.join(R, 'source/office/index.html'), os.path.join(R, 'source/office/sites.json'), os.path.join(t, 'office/index.html')], check=True, capture_output=True)
    h = open(os.path.join(t, 'office/index.html')).read().replace('__MY_EMAILS__', '[]'); open(os.path.join(t, 'office/index.html'), 'w').write(h)
    # the Desk, office build (the one that talks to the engine instead of Claude's connectors)
    app = os.path.join(t, 'app'); shutil.copytree(os.path.join(R, 'source/app'), app)
    for d in ('photos', 'thumbs'): os.makedirs(os.path.join(app, d), exist_ok=True)
    subprocess.run([sys.executable, 'build.py', 'https://claude.ai/artifact/practice'], cwd=app, check=True, capture_output=True)
    subprocess.run([sys.executable, 'build_office.py', t], cwd=app, check=True, capture_output=True)
    srv = subprocess.Popen(['node', os.path.join(HERE, 'server.js'), '--root', t, '--state', state, '--port', str(PORT)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for _ in range(50):
        try: urllib.request.urlopen('http://localhost:%d/engine?api=ping' % PORT, timeout=5).read(); break
        except Exception: time.sleep(0.1)
    try:
        with sync_playwright() as p:
            chrome = shutil.which('google-chrome') or shutil.which('chromium')
            b = p.chromium.launch(**({'executable_path': chrome} if chrome else {}))
            def page():
                ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
                ctx.add_init_script("try { localStorage.setItem('ranch.officeKey', %s) } catch (e) {}" % json.dumps(KEY))
                pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); return ctx, pg, errs
            print('\n1. The Office, on the deal')
            _, po, errs = page(); po.goto('http://localhost:%d/office/' % PORT); po.wait_for_timeout(1500)
            if po.locator('#keyf').count(): po.fill('#keyf [name=k]', KEY); po.locator('#keyf').evaluate('f => f.requestSubmit()'); po.wait_for_timeout(2500)
            for attempt in range(2):   # a cold first load of the page in this sandbox can come up before its script runs: reload once
                try: po.wait_for_function('() => typeof S !== "undefined" && typeof tcSheet === "function" && S.sheet && S.sheet.todo', timeout=20000); break
                except Exception:
                    if attempt:
                        print('     (the Office has not loaded the To do tab: %s)' % po.evaluate('() => typeof S === "undefined" ? "no S" : JSON.stringify(Object.keys(S.sheet || {}))')); raise
                    print('     (the Office was not ready after 20 seconds; reloading once)'); po.reload(); po.wait_for_timeout(1500)
            po.evaluate('a => tcSheet(a)', home); po.wait_for_timeout(600)
            o_state = po.evaluate("() => [...document.querySelectorAll('#sheet [data-fixstate]')].map(e => ({ key: e.dataset.fixstate, title: e.querySelector('.t').innerText.trim(), text: e.querySelector('.s').innerText.trim() }))")
            o_body = po.inner_text('#sheet'); o_rev = len(re.findall(r'\(revised per Chris\)', o_body))
            check(not errs, 'the Office opens without script errors' + ('' if not errs else ': ' + errs[0][:200]))
            check(len(o_state) == 1 and o_state[0]['key'] == 'ready', 'the Office shows the note as %s' % o_state)
            check(o_rev == 1, 'the Office lists exactly one "(revised per Chris)" check-in (found %d)' % o_rev)
            if SHOT:
                po.locator('#sheet [data-fixstate]').first.scroll_into_view_if_needed(); po.evaluate("() => { const e = document.querySelector('#sheet [data-fixstate]'); e && e.closest('.row') && e.closest('.row').scrollIntoView({ block: 'start' }); }")
                po.wait_for_timeout(300); po.screenshot(path=SHOT + 'office.png'); print('     screenshot', SHOT + 'office.png')
            print('\n2. The Desk (office build), on the same listing')
            _, pd, errsd = page(); pd.goto('http://localhost:%d/desk/#desk' % PORT)
            try: pd.wait_for_selector('#tcdrafts [data-fixstate]', timeout=20000)
            except Exception: pass
            d_state = pd.evaluate("() => [...document.querySelectorAll('#tcdrafts [data-fixstate]')].map(e => ({ key: e.dataset.fixstate, title: e.querySelector('b').innerText.trim(), text: e.querySelectorAll('.small')[1].innerText.trim() }))")
            d_cards = pd.evaluate("() => [...document.querySelectorAll('#tcdrafts form[data-form=tc-ci]')].length")
            d_rev = pd.evaluate("() => [...document.querySelectorAll('#tcdrafts form[data-form=tc-ci]')].filter(f => /Chris asked for the visit date too/.test(f.parentElement.innerText)).length")   # the Desk drops "(revised ...)" from titles; the revised row's why-line says it
            check(not errsd, 'the Desk opens without script errors' + ('' if not errsd else ': ' + errsd[0][:200]))
            check(len(d_state) == 1 and d_state[0]['key'] == 'ready', 'the Desk shows the note as %s' % d_state)
            check(d_cards == 1 and d_rev == 1, 'the Desk shows exactly one revised check-in to send (%d check-in card, %d revised row read)' % (d_cards, d_rev))
            check(bool(o_state) and bool(d_state) and o_state[0]['key'] == d_state[0]['key'] and o_state[0]['title'] == d_state[0]['title'] and o_state[0]['text'] == d_state[0]['text'],
                  'the Office and the Desk say the same thing: "%s · %s"' % (d_state[0]['title'] if d_state else '?', d_state[0]['text'] if d_state else '?'))
            if SHOT:
                pd.evaluate("() => { const e = document.querySelector('#tcdrafts'); e && e.scrollIntoView({ block: 'start' }); }"); pd.wait_for_timeout(300)
                pd.screenshot(path=SHOT + 'desk-checkin.png'); print('     screenshot', SHOT + 'desk-checkin.png')
                pd.evaluate("() => { const e = document.querySelector('#tcdrafts [data-fixstate]'); e && e.parentElement.scrollIntoView({ block: 'center' }); }"); pd.wait_for_timeout(300)
                pd.screenshot(path=SHOT + 'desk.png'); print('     screenshot', SHOT + 'desk.png')
            b.close()
    finally:
        srv.terminate(); srv.wait(5); shutil.rmtree(t, ignore_errors=True)
    bad = results.count(False)
    print('\nRESULT: %d checks, %d failed' % (len(results), bad)); sys.exit(1 if bad else 0)

main()
