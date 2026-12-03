"""Save-path rehearsal (practice only): the real web Office (built from source/office/index.html) signed in to the practice engine,
saving through the one save path (source/design/save-path.md). Nothing here touches Google or the live Sheet.
  1. a tap saves through the engine's gate and leaves one journal receipt
  2. a page loaded before a row was added above it: its tap is refused, no other home's offer is touched, and Chris is told
  3. the engine unreachable: the change is kept (sealed on the device), then sent once when it's back
  4. the switch off (Script property SAVE_PATH not "on"): the Office signs in for its old route and the save path writes nothing
  5. the claude.ai copy reading straight through its Sheets connector, against a held save: never a partial save shown
  6. office.ranchpnw.com reading through the engine, against a held save: the same
  7. option (c) of what the mailbox may change: a listing change asked for through the Sheet waits for Chris's OK in the Office
Run: python3 source/practice/rehearse_saves.py"""
import json, os, shutil, subprocess, sys, tempfile, time, urllib.parse, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); R = os.path.dirname(os.path.dirname(HERE))
PORT = 8768; KEY = 'practice-office-key-0123456789abcdef'
results = []
def check(ok, what):
    print(('ok   ' if ok else 'FAIL ') + what); results.append(ok)

def main():
    from playwright.sync_api import sync_playwright
    t = tempfile.mkdtemp(prefix='saves-rehearsal-'); state = os.path.join(t, 'sheet.json'); os.makedirs(os.path.join(t, 'office'))
    subprocess.run([sys.executable, os.path.join(R, 'source/office/inject_sites.py'), os.path.join(R, 'source/office/index.html'), os.path.join(R, 'source/office/sites.json'), os.path.join(t, 'office/index.html')], check=True, capture_output=True)
    h = open(os.path.join(t, 'office/index.html')).read().replace('__MY_EMAILS__', '[]'); open(os.path.join(t, 'office/index.html'), 'w').write(h)
    d = json.loads(subprocess.run(['node', '-e', "const F=require('%s/fixture.js');const d=F.data();d.Listings[1][3]='Active';d.Offers[1][0]='2026-11-30 10:15';d['Hub done']=[['When','Id','How','What']];console.log(JSON.stringify(d))" % HERE], capture_output=True, text=True, check=True).stdout)
    json.dump(d, open(state, 'w')); json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY, 'OWNER_AGENT': 'chris', 'SAVE_PATH': 'on', 'SAVE_SECRET': 'practice-only-secret-not-for-live-use-0001'}, open(state + '.props', 'w'))
    serve = lambda: subprocess.Popen(['node', os.path.join(HERE, 'server.js'), '--root', t, '--state', state, '--port', str(PORT)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    def up():
        for _ in range(60):
            try: urllib.request.urlopen('http://localhost:%d/engine?api=ping' % PORT, timeout=2); return
            except Exception: time.sleep(0.1)
    srv = serve(); up()
    sheet = lambda: json.load(open(state)); HOME = '4242 Practice Ln E'
    try:
        with sync_playwright() as p:
            chrome = shutil.which('google-chrome') or shutil.which('chromium')
            b = p.chromium.launch(**({'executable_path': chrome} if chrome else {}))
            ctx = b.new_context(viewport={'width': 390, 'height': 844}); errs = []
            def office():
                pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.goto('http://localhost:%d/office/' % PORT); pg.wait_for_timeout(1200)
                if pg.locator('#keyf').count(): pg.fill('#keyf [name=k]', KEY); pg.locator('#keyf').evaluate('f => f.requestSubmit()'); pg.wait_for_timeout(2500)
                pg.wait_for_function('() => typeof Durable !== "undefined" && Durable.principal()', timeout=15000)
                return pg
            print('\n1. A tap saves through the engine\'s gate')
            pa = office()
            check(not errs and pa.evaluate('Durable.principal()') == 'chris:office', 'the Office opens and signs its saves in as the person the engine verified (chris:office)')
            pa.evaluate("a => offersSheet(a)", HOME); pa.wait_for_timeout(500)
            btn = pa.locator('[data-act="offeraccept"]').first; btn.click(); btn.click(); pa.wait_for_timeout(2500)
            s = sheet(); ours = [r for r in s['Offers'][1:] if r[1] == HOME][0]
            check(ours[9] == 'Accepted', 'the Offers row says Accepted')
            j = [r for r in s.get('Saves', [])[1:] if r[5] == 'save' and 'Offers' in str(r[7])]
            check(len(j) == 1 and j[0][6] == 'committed' and j[0][3] == 'office' and j[0][4] == 'office key', 'one journal receipt: committed, by office, verified by the office key')
            print('\n2. A page loaded before a row was added above it')
            pc = office()   # loads the Sheet now
            srv.terminate(); srv.wait(5)
            s = sheet(); s['Offers'].insert(1, ['2026-11-29 09:00', '77 Other Home Rd', 'Other buyers', 'Other agent', 'Other Realty', 400000, '', '', '', 'Countered', '', '', '', '', '']); json.dump(s, open(state, 'w'))
            srv = serve(); up()
            pc.evaluate("a => offersSheet(a)", HOME); pc.wait_for_timeout(400)
            ro = pc.locator('[data-act="offerreopen"]'); clicked = ro.count() > 0
            if clicked: ro.click(); pc.wait_for_timeout(3000)
            body = pc.inner_text('body'); s = sheet()
            other = [r for r in s['Offers'][1:] if r[1] == '77 Other Home Rd'][0]; ours = [r for r in s['Offers'][1:] if r[1] == HOME][0]
            check(clicked and other[9] == 'Countered', "the stale tap leaves another home's offer alone (other home: %s)" % other[9])
            check(ours[9] == 'Accepted', 'and our offer is unchanged (nothing written anywhere)')
            check('changed somewhere else' in body and 'need' in pc.inner_text('#savebar'), 'Chris is told it changed since he opened it, and it waits in "needs a look"')
            print('\n3. The engine unreachable: kept on the device, sent once when it\'s back')
            pd = office()
            srv.terminate(); srv.wait(5)
            pd.evaluate("() => append('Hub done', [[nowStamp(), 'practice:kept-1', 'Handled', 'Kept while the engine was away']]).catch(() => {})"); pd.wait_for_timeout(1500)
            bar = pd.inner_text('#savebar') if pd.locator('#savebar').count() else ''
            check('not saved yet' in bar, 'the bar says it isn\'t saved yet (never "saved")')
            ls = pd.evaluate("() => Object.keys(localStorage).filter(k => k.startsWith('ranch.outbox.v4.')).map(k => localStorage.getItem(k)).join(' ')")
            check(ls and 'Kept while the engine was away' not in ls, 'what is kept on the device is sealed (the words aren\'t readable in storage)')
            srv = serve(); up()
            pd.locator('#savebar [data-a="retry"]').click(); pd.wait_for_timeout(3000)
            s = sheet(); rows = [r for r in s.get('Hub done', [])[1:] if r[1] == 'practice:kept-1']
            check(len(rows) == 1 and (not pd.locator('#savebar').count() or 'not saved' not in pd.inner_text('#savebar')), 'when the engine is back it lands once (%d row), and the bar no longer says "not saved"' % len(rows))
            pd.locator('#savebar [data-a="retry"]').count() and pd.locator('#savebar [data-a="retry"]').click(); pd.wait_for_timeout(1500)
            check(len([r for r in sheet().get('Hub done', [])[1:] if r[1] == 'practice:kept-1']) == 1, 'tapping Retry again doesn\'t add a second row')
            print('\n4. The switch off (SAVE_PATH unset): the Office keeps its old writes')
            srv.terminate(); srv.wait(5); json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY, 'OWNER_AGENT': 'chris'}, open(state + '.props', 'w')); srv = serve(); up()
            pe = office(); n0 = len(sheet().get('Saves', []))
            pe.evaluate("() => append('Hub done', [[nowStamp(), 'practice:off-1', 'Handled', 'Saved the old way']])"); pe.wait_for_timeout(1500)
            s = sheet()
            check(pe.evaluate('Durable.principal()') == 'owner:office' and len([r for r in s.get('Hub done', [])[1:] if r[1] == 'practice:off-1']) == 1 and len(s.get('Saves', [])) == n0,
                  'the ping names no principal, so the Office signs in for its old route: the row lands once and the save path writes nothing')
            # ---- 5 and 6: reads against a held save (synthetic data; source/design/save-path.md, "Reading through the connector") ----
            srv.terminate(); srv.wait(5); json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY, 'OWNER_AGENT': 'chris', 'SAVE_PATH': 'on', 'SAVE_SECRET': 'practice-only-secret-not-for-live-use-0001'}, open(state + '.props', 'w')); srv = serve(); up()
            hit = lambda path: json.loads(urllib.request.urlopen('http://localhost:%d%s' % (PORT, path), timeout=10).read().decode() or 'null') if 'sheet-fail' not in path and 'land-after' not in path else urllib.request.urlopen('http://localhost:%d%s' % (PORT, path), timeout=10).read()
            q = urllib.parse.quote
            shown = lambda pg: pg.evaluate("h => { const r = ((S.sheet || {}).listings || []).find(r => r[0] === h); return S.sheet && S.sheet.listings === null ? null : (r ? r[3] : '') }", HOME)
            held = lambda pg: pg.evaluate("() => Object.keys(S.held || {})")
            status = lambda pg: pg.inner_text('.status')
            refresh = lambda pg: (pg.evaluate("() => loadSheet().then(render)"), pg.wait_for_timeout(300))
            CLAUDE = ("window.claude = { use: async n => n !== 'mcp' ? null : { callTool: async (server, name, input) => {"
                      " if (server !== 'Google Sheets' || name !== 'get_values') throw new Error('not in this rehearsal');"
                      " const r = await (await fetch('/__practice/sheet?range=' + encodeURIComponent(input.range))).json(); if (r.error) throw new Error(r.error); return r; } } };")
            def connector():
                c = b.new_context(viewport={'width': 390, 'height': 844}); c.add_init_script(CLAUDE); pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.goto('http://localhost:%d/office/' % PORT); pg.wait_for_function('() => S.sheet && S.at', timeout=15000); pg.wait_for_timeout(300); return pg, c
            print('\n5. The claude.ai copy, reading straight through its Sheets connector, against a held save')
            pk, ck = connector()
            was = [r for r in sheet()['Listings'][1:] if r[0] == HOME][0][3]
            check(not pk.evaluate('S.officeMode') and was and shown(pk) == was and not held(pk), 'before: it reads the Sheet itself (no engine) and shows the listing as it is (%s)' % was)
            h1 = hit('/__practice/hold?home=%s&status=Practice-Held-A&op=practice-held-1' % q(HOME))
            refresh(pk)
            check(shown(pk) == was and held(pk) == ['listings'] and 'Practice-Held-A' not in pk.inner_text('body'), 'a stopped save with Listings open: that tab keeps what it showed last; the half-saved status never shows')
            check('didn’t finish' in status(pk) and 'Everything is running' not in status(pk), 'the status line says a save didn’t finish (never "Everything is running")')
            check(pk.evaluate("() => S.sheet.leads !== null && S.sheet.offers !== null && S.sheet.deals !== null"), 'every other tab still reads')
            pk2, ck2 = connector()
            check(shown(pk2) is None and 'Practice-Held-A' not in pk2.inner_text('body'), 'a page opened fresh during the hold shows no listings rather than the half-saved one')
            ck2.close()
            hit('/__practice/sheet-fail?tab=Saves'); refresh(pk)
            check(len(held(pk)) == len(pk.evaluate("() => Object.keys(S.sheet)")) and 'couldn’t be checked' in status(pk), 'when the journal can’t be read, nothing new is shown on any tab (fail closed)')
            hit('/__practice/sheet-fail?tab=')
            check(hit('/__practice/release?home=%s&op=practice-held-1' % q(HOME)).get('ok'), 'Chris reconciles the stopped save')
            refresh(pk)
            check(shown(pk) == 'Practice-Held-A' and not held(pk), 'once it is closed, the next read shows the listing as Chris settled it')
            cur = json.loads(urllib.request.urlopen(urllib.request.Request('http://localhost:%d/engine' % PORT, data=json.dumps({'type': 'save', 'key': KEY, 'action': 'read', 'entity': 'listing', 'id': h1['id']}).encode()), timeout=10).read())['records'][0]
            land = {'type': 'save', 'key': KEY, 'action': 'save', 'op': 'practice-land-1', 'steps': [{'entity': 'listing', 'id': h1['id'], 'base': cur['revision'], 'changes': {'status': 'Practice-Landed'}}]}
            hit('/__practice/land-after?n=6&save=%s' % q(json.dumps(land))); n0 = len(sheet().get('Saves', []))
            refresh(pk)
            check(len(sheet().get('Saves', [])) == n0 + 1 and shown(pk) == 'Practice-Landed' and not held(pk), 'a save that lands while the tabs are being read: the tab it touched is read again, so it shows the save whole')
            ck.close()
            print('\n6. office.ranchpnw.com, reading through the engine, against a held save')
            po = office()
            check(po.evaluate('S.officeMode') and shown(po) == 'Practice-Landed' and not held(po), 'before: it reads through the engine and shows the listing as it is')
            hit('/__practice/hold?home=%s&status=Practice-Held-B&op=practice-held-2' % q(HOME)); refresh(po)
            check(shown(po) == 'Practice-Landed' and held(po) == ['listings'] and 'Practice-Held-B' not in po.inner_text('body'), 'the engine holds the Listings tab: the Office keeps what it showed last, never the half-saved status')
            check('didn’t finish' in status(po), 'and says a save didn’t finish')
            c3 = b.new_context(viewport={'width': 390, 'height': 844}); p3 = c3.new_page(); p3.on('pageerror', lambda e: errs.append(str(e))); p3.goto('http://localhost:%d/office/' % PORT); p3.wait_for_timeout(1000)
            if p3.locator('#keyf').count(): p3.fill('#keyf [name=k]', KEY); p3.locator('#keyf').evaluate('f => f.requestSubmit()')
            p3.wait_for_function('() => S.sheet && S.at', timeout=15000); p3.wait_for_timeout(300)
            check(shown(p3) is None and 'Practice-Held-B' not in p3.inner_text('body'), 'a fresh sign-in during the hold shows no listings rather than the half-saved one')
            c3.close()
            hit('/__practice/release?home=%s&op=practice-held-2' % q(HOME)); refresh(po)
            check(shown(po) == 'Practice-Held-B' and not held(po), 'once Chris closes it, the next read shows it as he settled it')
            print('\n7. Option (c): a listing change asked for through the Sheet waits for Chris\'s OK in the Office')
            urllib.request.urlopen('http://localhost:%d/__practice/mailbox?option=proposals' % PORT, timeout=10).read()
            cur = json.loads(urllib.request.urlopen(urllib.request.Request('http://localhost:%d/engine' % PORT, data=json.dumps({'type': 'save', 'key': KEY, 'action': 'read', 'entity': 'listing', 'id': h1['id']}).encode()), timeout=10).read())['records'][0]
            srv.terminate(); srv.wait(5); s = sheet(); s['Save requests'] = [['When', 'Op', 'From', 'Request', 'Result'], ['2026-12-03', 'practice-ask-1', 'helper', json.dumps({'steps': [{'entity': 'listing', 'id': h1['id'], 'base': cur['revision'], 'changes': {'price': 655000}}], 'label': 'price'}), '']]; json.dump(s, open(state, 'w')); srv = serve(); up()
            urllib.request.urlopen('http://localhost:%d/__practice/drain' % PORT, timeout=10).read()
            price = lambda: [r for r in sheet()['Listings'][1:] if r[0] == HOME][0][2]
            p0 = price(); refresh(po)
            check(str(p0) != '655000' and po.evaluate("() => (S.proposals || []).length") == 1, 'drained: nothing applied (price still %s); the Office lists one change waiting for an OK' % p0)
            po.locator('[data-act="upkind"][data-k="listing"]').first.click(); po.wait_for_timeout(300)
            txt = po.inner_text('#needs')
            check('Change to approve' in txt and 'New: 655000' in txt and ('Now: ' + str(p0)) in txt and 'not verified' in txt, 'it shows every value in full, what it is now, and that the sender is not verified')
            po.locator('[data-act="propok"]').first.click(); po.wait_for_timeout(1500)
            check(str(price()) == '655000' and po.evaluate("() => (S.proposals || []).length") == 0, 'Approve applies it (as Chris, through the engine) and it leaves the list')
            urllib.request.urlopen('http://localhost:%d/__practice/drain' % PORT, timeout=10).read()
            res = json.loads(sheet()['Save requests'][1][4] or '{}')
            check(res.get('ok') and res['receipt']['verifiedBy'] == 'office key', 'the mailbox row gets the receipt of what Chris approved')
            check(not errs, 'no script errors on any page' + ('' if not errs else ': ' + errs[0][:200]))
            b.close()
    finally:
        if srv.poll() is None: srv.terminate()
        shutil.rmtree(t, ignore_errors=True)
    bad = sum(1 for ok in results if not ok)
    print('\nRESULT: %d checks, %d failed' % (len(results), bad)); sys.exit(1 if bad else 0)

main()
