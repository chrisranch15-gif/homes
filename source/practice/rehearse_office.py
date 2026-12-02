"""Office rehearsal (practice only): the real web Office (built from source/office/index.html), signed in to the practice
engine, works through an offer the way Chris does: mark it accepted, then confirm mutual acceptance. A second browser
session checks the result. Also shows the cached row-number risk: a row inserted in the Sheet after the Office loaded
sends a tap to the wrong row.
Run: python3 source/practice/rehearse_office.py"""
import json, os, re, shutil, subprocess, sys, tempfile, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); R = os.path.dirname(os.path.dirname(HERE)); sys.path.insert(0, HERE)
PORT = 8767; KEY = 'practice-office-key-0123456789abcdef'
results = []
def check(ok, what, finding=False):
    print(('ok   ' if ok else ('FINDING ' if finding else 'FAIL ')) + what); results.append((ok, finding))

def main():
    from playwright.sync_api import sync_playwright
    t = tempfile.mkdtemp(prefix='office-rehearsal-'); state = os.path.join(t, 'sheet.json')
    os.makedirs(os.path.join(t, 'office'))
    subprocess.run([sys.executable, os.path.join(R, 'source/office/inject_sites.py'), os.path.join(R, 'source/office/index.html'), os.path.join(R, 'source/office/sites.json'), os.path.join(t, 'office/index.html')], check=True, capture_output=True)
    h = open(os.path.join(t, 'office/index.html')).read().replace('__MY_EMAILS__', '[]'); open(os.path.join(t, 'office/index.html'), 'w').write(h)
    # practice Sheet: the fixture, with the Office key set (the engine's Script property), the home Active with one offer in
    d = json.loads(subprocess.run(['node', '-e', "const F=require('%s/fixture.js');const d=F.data();d.Listings[1][3]='Active';d.Offers[1][0]='2026-11-30 10:15';console.log(JSON.stringify(d))" % HERE], capture_output=True, text=True, check=True).stdout)
    json.dump(d, open(state, 'w')); json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY}, open(state + '.props', 'w'))
    srv = subprocess.Popen(['node', os.path.join(HERE, 'server.js'), '--root', t, '--state', state, '--port', str(PORT)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    get = lambda q: json.loads(urllib.request.urlopen('http://localhost:%d/engine?%s' % (PORT, q), timeout=10).read())
    for _ in range(50):
        try: get('api=ping'); break
        except Exception: time.sleep(0.1)
    ripple = lambda: urllib.request.urlopen('http://localhost:%d/__practice/ripple' % PORT).read()
    sheet = lambda: json.load(open(state))
    HOME = '4242 Practice Ln E'
    try:
        ripple()   # the engine's first pass records today's state
        with sync_playwright() as p:
            chrome = shutil.which('google-chrome') or shutil.which('chromium')
            b = p.chromium.launch(**({'executable_path': chrome} if chrome else {}))
            def office():
                ctx = b.new_context(viewport={'width': 390, 'height': 844}); pg = ctx.new_page(); errs = []
                pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.goto('http://localhost:%d/office/' % PORT); pg.wait_for_timeout(1200)
                if pg.locator('#keyf').count(): pg.fill('#keyf [name=k]', KEY); pg.locator('#keyf').evaluate('f => f.requestSubmit()'); pg.wait_for_timeout(2500)
                return ctx, pg, errs
            print('\n1. The Office opens on practice data')
            A, pa, errs = office()
            check(not errs, 'the Office opens without script errors' + ('' if not errs else ': ' + errs[0][:200]))
            check('Practice' in pa.inner_text('body'), 'it shows the practice listing from the practice Sheet')
            print('\n2. Mark the offer accepted, then confirm mutual acceptance')
            pa.evaluate("a => offersSheet(a)", HOME); pa.wait_for_timeout(500)
            btn = pa.locator('[data-act="offeraccept"]').first; btn.click(); btn.click(); pa.wait_for_timeout(2500)
            check([r for r in sheet()['Offers'][1:] if r[1] == HOME][0][9] == 'Accepted', 'the Offers row now says Accepted')
            ripple(); st = get('api=status&page=4242').get('label', '')
            check(st != 'Under contract', 'an accepted offer alone leaves the public page as is (got: %s)' % (st or 'none'))
            pa.evaluate("a => offersSheet(a)", HOME); pa.wait_for_timeout(500)
            check(pa.locator('[data-act="mutualconfirm"]').count() == 1, 'the Office offers "Confirm mutual acceptance" and says clients still see it for sale')
            c = pa.locator('[data-act="mutualconfirm"]'); c.click(); c.click(); pa.wait_for_timeout(3500)
            body = pa.inner_text('body'); check('Submitted' in body and 'Under contract (verified' not in body, 'right after the tap the Office says Submitted, not Under contract')
            rows = sheet().get('Mutual acceptance', [])
            check(len(rows) == 2 and rows[1][3] == 'Broker confirmed in Office' and rows[1][6] == 'Confirmed', 'one confirmation row is saved (the engine picks the offer, not the screen)')
            ripple(); st = get('api=status&page=4242').get('label', ''); s = sheet()
            check(re.fullmatch(r'4242 practice ln\|2026-11-30 10:15\|640000\|[0-9a-f]{16}', str(s['Mutual acceptance'][1][2])) is not None, 'the engine tied it to the one accepted offer, this exact revision (%s)' % s['Mutual acceptance'][1][2])
            check(st == 'Under contract', 'after the engine pass the public page says Under contract')
            check([r for r in s['Sellers'][1:] if r[2] == HOME][0][5] == 'Pending', 'the seller portal moves to Pending')
            print('\n3. A second session (another device) sees the same thing')
            B, pb, errsB = office(); pb.evaluate("a => offersSheet(a)", HOME); pb.wait_for_timeout(500)
            check('Under contract (verified' in pb.inner_text('body'), 'the second session shows it under contract, verified from what the engine wrote')
            print('\n4. The cached row-number risk (why a refresh or one device is not enough)')
            C, pc, _ = office()   # loads the Sheet now
            s = sheet(); s['Offers'].insert(1, ['2026-11-29 09:00', '77 Other Home Rd', 'Other buyers', 'Other agent', 'Other Realty', 400000, '', '', '', 'Countered', '', '', '', '', '']); json.dump(s, open(state, 'w'))
            srv.terminate(); srv.wait(5)
            srv2 = subprocess.Popen(['node', os.path.join(HERE, 'server.js'), '--root', t, '--state', state, '--port', str(PORT)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True); time.sleep(1)
            pc.evaluate("a => offersSheet(a)", HOME); pc.wait_for_timeout(400)
            ro = pc.locator('[data-act="offerreopen"]')
            if ro.count(): ro.click(); pc.wait_for_timeout(200); ro.click(); pc.wait_for_timeout(2500)   # tap, then "Tap again" to confirm
            body = pc.inner_text('body'); s = sheet(); other = [r for r in s['Offers'][1:] if r[1] == '77 Other Home Rd'][0]; ours = [r for r in s['Offers'][1:] if r[1] == HOME][0]
            check(other[9] == 'Countered', "a tap from a page loaded before a row was inserted leaves another home's offer alone (other home: %s)" % other[9])
            check(ours[9] == 'Accepted' and len(s['Mutual acceptance']) == 2, 'and changes nothing at all: no wrong-row write, no withdrawal')
            check('changed since this page opened' in body, 'the Office says the Sheet changed and to refresh (it refuses instead of guessing)')
            print('note  the same row-number guard is needed on every other Office write (approvals, marketing changes); the save path (source/design/save-path.md) replaces them all')
            srv2.terminate(); srv2.wait(5)
            b.close()
    finally:
        if srv.poll() is None: srv.terminate()
        shutil.rmtree(t, ignore_errors=True)
    bad = sum(1 for ok, f in results if not ok and not f); fnd = sum(1 for ok, f in results if not ok and f)
    print('\nRESULT: %d checks, %d failed, %d findings' % (len(results), bad, fnd)); sys.exit(1 if bad else 0)

main()
