"""Practice only: the phone workflow on office.ranchpnw.com as it is live (Office at /, Desk at /desk/), against the practice engine.
Open a listing, reach its page and files, open its Desk, save a listing correction (deal contact) and a Desk note, refresh,
then check both from a second browser session. Usage: rehearse_phone_saves.py <homes worktree> <built desk/index.html> <out dir>"""
import json, os, shutil, subprocess, sys, tempfile, time, urllib.request
R, DESK, OUT = sys.argv[1], sys.argv[2], sys.argv[3]; os.makedirs(OUT, exist_ok=True)
PORT = 8791; KEY = 'practice-office-key-0123456789abcdef'; HOME = '4242 Practice Ln E'
from playwright.sync_api import sync_playwright
res = []
def check(ok, what): print(('ok   ' if ok else 'FAIL ') + what); res.append(ok)
t = tempfile.mkdtemp(prefix='phone-saves-', dir=os.path.dirname(os.path.abspath(__file__)))
root = t + '/site'; os.makedirs(root + '/desk')
subprocess.run([sys.executable, R + '/source/office/inject_sites.py', R + '/source/office/index.html', R + '/source/office/sites.json', root + '/index.html'], check=True, capture_output=True)
h = open(root + '/index.html').read().replace('__MY_EMAILS__', '[]'); open(root + '/index.html', 'w').write(h)
shutil.copy(DESK, root + '/desk/index.html')
HERE = R + '/source/practice'; state = t + '/sheet.json'
d = json.loads(subprocess.run(['node', '-e', "const F=require('%s/fixture.js');console.log(JSON.stringify(F.data()))" % HERE], capture_output=True, text=True, check=True).stdout)
d['Listings'][1][3] = 'Pending'
d['Deal contacts'] = [['Address', 'Role', 'Name', 'Email', 'Phone', 'Company', 'By', 'When'], [HOME, 'Lender', 'Pat Practice', 'pat@lender.invalid', '', 'Practice Lending', 'TC', '2026-12-01 09:00']]
d.setdefault('Seller updates', [['When', 'Address', 'Headline', 'Message', 'By']])
d['Listings'].append(['19917 145th St E', 'Practice', 1, 'Pending', '', '', 'https://claude.ai/artifact/E6iKnuAbJ77ML5sArMqhEq#desk', '', '2026-11-01', ''])   # the Desk's home (practice copy of the row)
SYNC = 'window.RANCH_NOTES' in open(DESK).read()   # a Desk that keeps notes on every signed-in device
json.dump(d, open(state, 'w')); json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY}, open(state + '.props', 'w'))
srv = subprocess.Popen(['node', HERE + '/server.js', '--root', root, '--state', state, '--port', str(PORT)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
sheet = lambda: json.load(open(state))
U = 'http://localhost:%d' % PORT
try:
    for _ in range(50):
        try: urllib.request.urlopen(U + '/engine?api=ping', timeout=5); break
        except Exception: time.sleep(0.1)
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
        def session():
            ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1); pg = ctx.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.goto(U + '/'); pg.wait_for_timeout(1200)
            if pg.locator('#keyf').count(): pg.fill('#keyf [name=k]', KEY); pg.locator('#keyf').evaluate('f => f.requestSubmit()'); pg.wait_for_timeout(2500)
            return ctx, pg, errs
        print('1. Open the Office and a listing')
        A, pa, ea = session()
        check(not ea and HOME.split(' ')[0] in pa.inner_text('body'), 'Office opens on the phone with the practice listing, no script errors' + (': ' + ea[0][:150] if ea else ''))
        pa.evaluate('a => deskView(a)', HOME); pa.wait_for_timeout(800); pa.screenshot(path=OUT + '/1-listing.png')
        links = pa.eval_on_selector_all('#sheet a', 'es => es.map(e => e.textContent.trim() + " -> " + e.getAttribute("href"))')
        page = [l for l in links if 'homes.ranchpnw.com/4242' in l]
        check(bool(page), 'its property page link is on the listing screen (%s)' % (page[:1] or links[:4]))
        tools = pa.inner_text('#sheet')
        check('Marketing' in tools or 'Templates' in tools or 'files' in tools.lower(), 'marketing files are reachable from the listing screen')
        print('2. Save a correction: fix the lender’s email on the deal contact')
        pa.evaluate("a => dcEdit(a, 'pat@lender.invalid', 'Pat Practice')", HOME); pa.wait_for_timeout(400)
        pa.fill('#dcf [name=email]', 'pat.practice@lender.invalid'); pa.locator('[data-act=dcsave]').click(); pa.wait_for_timeout(2500)
        rows = [r for r in sheet().get('Deal contacts', [])[1:] if r[0] == HOME]
        check(any(r[3] == 'pat.practice@lender.invalid' and r[2] == 'Pat Practice' for r in rows), 'the new address is saved on this home’s Deal contacts')
        check(any(r[1] == 'Remove' and r[3] == 'pat@lender.invalid' for r in rows), 'the old address is retired, not left live')
        check(not any(r[0] != HOME and 'pat' in str(r[3]) for r in sheet()['Deal contacts'][1:]), 'nothing landed on another home')
        pa.reload(); pa.wait_for_timeout(2500); pa.evaluate('a => deskView(a)', HOME); pa.wait_for_timeout(800)
        check('pat.practice@lender.invalid' in pa.text_content('#sheet'), 'after a refresh the listing shows the corrected contact')
        print('3. Open the Desk and save a note')
        pa.goto(U + '/desk/#desk'); pa.wait_for_timeout(3500); pa.screenshot(path=OUT + '/2-desk.png')
        check(not ea and 'Desk' in pa.title() + pa.inner_text('body')[:2000] or len(pa.inner_text('body')) > 200, 'the Desk opens from the Office on the phone' + (': ' + ea[0][:150] if ea else ''))
        # A Sheet-backed Desk save (seller update) and an on-device note (the home book note)
        pa.set_default_timeout(15000)
        pa.wait_for_timeout(2500); pa.evaluate("() => document.querySelectorAll('details').forEach(d => d.open = true)")
        f = pa.locator('form[data-form="live-update"]')
        if f.count():
            f.locator('[name=headline]').fill('Practice note'); f.locator('[name=msg]').fill('Practice Desk note, safe to ignore.'); f.locator('button').first.click(); pa.wait_for_timeout(2500)
            su = [r for r in sheet().get('Seller updates', [])[1:] if r[2] == 'Practice note']
            check(bool(su), 'Desk seller update saved to the Sheet (row address: %s)' % (su[0][1] if su else 'none'))
        else: check(False, 'Desk seller-update form not found at #live (forms: %s)' % pa.eval_on_selector_all('[data-form]', 'es => es.map(e => e.dataset.form)'))
        note = 'Practice book note %d' % int(time.time())
        pa.goto(U + '/desk/#home-book'); pa.wait_for_timeout(2500)
        e = pa.locator('[data-act=edit][data-v="home-note"]')
        if e.count():
            e.first.click(); pa.wait_for_timeout(500); pa.fill('form[data-form="book-note"] textarea', note); pa.locator('form[data-form="book-note"] button').click(); pa.wait_for_timeout(1500)
        else: print('DBG5 no edit button; body:', pa.inner_text('body')[:300].replace('\n', ' | '))
        local = pa.evaluate("() => { try { return (localStorage.getItem('lc.state') || '').indexOf('Practice book note') >= 0; } catch (e) { return false; } }")
        check(local, 'Desk home note saved on this device')
        pa.reload(); pa.wait_for_timeout(3000)
        check(note in pa.inner_text('body'), 'after a refresh this device still shows the note')
        if SYNC: check(pa.locator('[data-note-synced]').count() > 0, 'the note says it is on all signed-in devices')
        else: check(pa.locator('[data-here-only]').count() > 0, 'the note says it is kept on this device only (honest label)')
        print('4. A second session (another device)')
        Bx, pb, eb = session()
        pb.evaluate('a => deskView(a)', HOME); pb.wait_for_timeout(800)
        check('pat.practice@lender.invalid' in pb.text_content('#sheet') and 'pat@lender.invalid' not in pb.text_content('#sheet'), 'second device sees the corrected contact and not the old address')
        pb.goto(U + '/desk/#home-book'); pb.wait_for_timeout(3500)
        if SYNC: check(note in pb.inner_text('body'), 'second device sees the Desk home note')
        else: check(note not in pb.inner_text('body'), 'second device does not see it: this Desk keeps notes on the device (known, labeled)')
        pb.goto(U + '/desk/#desk'); pb.wait_for_timeout(3000)
        print('errors:', ea[:2], eb[:2])
        b.close()
finally:
    srv.terminate(); shutil.rmtree(t, ignore_errors=True)
print('RESULT: %d of %d passed' % (sum(res), len(res)))
