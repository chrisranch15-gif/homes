"""Clears rehearsal (practice only): an email cleared in the Office on a phone with no signal stays cleared on the phone, says
plainly it has not synced, and reaches the laptop once the phone is back online (save inventory R2, homes PR 24). Two signed-in browser sessions
share one practice engine; nothing here reaches Google or Gmail.
Run: python3 source/practice/rehearse_clears.py"""
import json, os, shutil, subprocess, sys, tempfile, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); R = os.path.dirname(os.path.dirname(HERE))
PORT = 8779; KEY = 'practice-office-key-0123456789abcdef'; ME = 'chris@practice.invalid'
results = []
def check(ok, what):
    print(('ok   ' if ok else 'FAIL ') + what); results.append(ok)

MAIL = [
    {'id': 'tperson', 'messages': [{'from': 'Carmen Example <carmen@example.invalid>', 'to': ME, 'subject': 'Monday meeting', 'body': 'Are we still on for Monday at 10?', 'daysAgo': 0.3}]},
    {'id': 'tpaint', 'messages': [{'from': 'Alex Example <alex@example.invalid>', 'to': ME, 'subject': 'Paint colors', 'body': 'Which paint color did the sellers pick?', 'daysAgo': 0.4}]},
    {'id': 'tperson2', 'messages': [{'from': 'Jamie Example <jamie@example.invalid>', 'to': ME, 'subject': 'Gutter quote', 'body': 'Did the gutter quote come in?', 'daysAgo': 0.5}]},
    {'id': 'ttab1', 'messages': [{'from': 'Riley Example <riley@example.invalid>', 'to': ME, 'subject': 'Lockbox code', 'body': 'What is the lockbox code?', 'daysAgo': 0.6}]},
    {'id': 'ttab2', 'messages': [{'from': 'Morgan Example <morgan@example.invalid>', 'to': ME, 'subject': 'Staging date', 'body': 'When is staging?', 'daysAgo': 0.7}]},
    {'id': 'tlock', 'messages': [{'from': 'Sam Example <sam@example.invalid>', 'to': ME, 'subject': 'Inspection', 'body': 'Inspection Friday?', 'daysAgo': 0.8}]},
    {'id': 'tcoffee', 'messages': [{'from': 'Dana Example <dana@example.invalid>', 'to': ME, 'subject': 'Coffee Tuesday', 'body': 'Coffee Tuesday morning?', 'daysAgo': 0.9}]},
]

def main():
    from playwright.sync_api import sync_playwright
    t = tempfile.mkdtemp(prefix='clears-rehearsal-'); state = os.path.join(t, 'sheet.json'); mail = os.path.join(t, 'mail.json')
    os.makedirs(os.path.join(t, 'office'))
    subprocess.run([sys.executable, os.path.join(R, 'source/office/inject_sites.py'), os.path.join(R, 'source/office/index.html'), os.path.join(R, 'source/office/sites.json'), os.path.join(t, 'office/index.html')], check=True, capture_output=True)
    h = open(os.path.join(t, 'office/index.html')).read().replace('__MY_EMAILS__', '[]'); open(os.path.join(t, 'office/index.html'), 'w').write(h)
    d = json.loads(subprocess.run(['node', '-e', "const F=require('%s/fixture.js');console.log(JSON.stringify(F.data()))" % HERE], capture_output=True, text=True, check=True).stdout)
    # the live Sheet has this tab, exactly four columns wide (the practice engine refuses anything past D, as Sheets does);
    # the shared fixture doesn't have it. 2,100 older rows prove a clear past row 2,000 still reaches the laptop
    d['Hub done'] = [['When', 'Thread', 'How', 'Subject']] + [['2026-11-01 09:00', 'old-%d' % i, 'cleared', ''] for i in range(2100)]
    json.dump(d, open(state, 'w')); json.dump(MAIL, open(mail, 'w'))
    json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY}, open(state + '.props', 'w'))
    srv = subprocess.Popen(['node', os.path.join(HERE, 'server.js'), '--root', t, '--state', state, '--port', str(PORT), '--mail', mail, '--me', ME], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for _ in range(50):
        try: urllib.request.urlopen('http://localhost:%d/__practice/log' % PORT, timeout=10).read(); break
        except Exception: time.sleep(0.1)
    hubdone = lambda: [r[1] for r in json.load(open(state)).get('Hub done', [])[1:] if not str(r[1]).startswith('old-')]
    try:
        with sync_playwright() as p:
            chrome = shutil.which('google-chrome') or shutil.which('chromium')
            b = p.chromium.launch(**({'executable_path': chrome} if chrome else {}))
            def office(w, hgt):
                ctx = b.new_context(viewport={'width': w, 'height': hgt}); pg = ctx.new_page(); errs = []
                pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.goto('http://localhost:%d/office/' % PORT); pg.wait_for_timeout(1200)
                pg.fill('#keyf [name=k]', KEY); pg.locator('#keyf').evaluate('f => f.requestSubmit()'); pg.wait_for_timeout(3500)
                return ctx, pg, errs
            phone, ph, perr = office(390, 844)
            laptop, lp, lerr = office(1280, 800)
            listed = lambda pg: pg.evaluate("() => { const d = doneIds(); return (S.inbox || []).filter(m => !d.has(m.id)).map(m => m.id); }")
            toast = lambda pg: pg.inner_text('#toast')

            print('\n1. Both sessions open with the same inbox')
            check(not perr and not lerr, 'both sessions open without script errors')
            check('tpaint' in listed(ph) and 'tpaint' in listed(lp), 'the paint email is open on the phone and on the laptop')

            print('\n2. Online clear: reaches the Sheet at once')
            ph.evaluate('() => { S.inboxMoved = 0; }')
            ph.locator('[data-act="mdone"][data-id="tperson"]').evaluate('b => b.click()'); ph.wait_for_timeout(1200)
            check('tperson' in hubdone(), 'the clear is a Hub done row in the shared Sheet')
            rows = [r for r in json.load(open(state))['Hub done'] if r[1] == 'tperson']
            check(len(rows) == 1 and len(rows[0]) == 4 and str(rows[0][2]).startswith('cleared · op:'), 'the row is four columns, its operation id in How: ' + str(rows[:1]))
            e = ph.evaluate("() => tool('Google Sheets', 'get_values', { spreadsheetId: SHEET, range: \"'Hub done'!E1:E\" }).then(() => 'read', e => e.message)")
            check('exceeds grid limits' in e, 'the practice Sheet refuses a read past column D, as the live one does: ' + e)
            check(ph.evaluate("() => doneQueue().length") == 0, 'nothing waits in the phone queue')

            print('\n3. Offline clear on the phone')
            phone.set_offline(True)
            ph.locator('[data-act="mdone"][data-id="tpaint"]').evaluate('b => b.click()'); ph.wait_for_timeout(1500)
            check('tpaint' not in listed(ph), 'the phone shows it cleared at once')
            check('tpaint' not in hubdone(), 'the shared Sheet does not have it yet (the write failed)')
            check([r[1] for r in ph.evaluate("() => doneQueue().map(r => [0, r.id])")] == ['tpaint'], 'it waits in the phone queue')
            tt = toast(ph); check('this device' in tt and 'synced to' not in tt, 'the phone says plainly it has not synced: ' + tt)
            check('1 clear is saved on this device and waiting to sync' in ph.inner_text('#inbox') and ph.locator('[data-act="donesync"]').count() == 1, 'the inbox shows a lasting pending line with Try now')
            saved = ph.evaluate("() => Object.keys(localStorage).filter(k => k.startsWith('ranch.doneq')).map(k => localStorage.getItem(k)).join('|')")
            check('tpaint' in saved and 'Which paint color' not in saved and 'Paint colors' not in saved, 'the pending record on the phone holds no email subject')
            ph.evaluate('() => loadSheet().then(render)'); ph.wait_for_timeout(2500)   # a page can't reload with no signal; this is the Office's own refresh
            check('tpaint' not in listed(ph) and [r[1] for r in ph.evaluate("() => doneQueue().map(r => [0, r.id])")] == ['tpaint'], 'after a refresh with no signal it is still cleared and still queued')
            lp.reload(); lp.wait_for_timeout(3500)
            check('tpaint' in listed(lp), 'the laptop still shows it open (honest: the save has not reached the shared record)')
            check('tperson' not in listed(lp), 'the laptop shows the online clear from step 2')

            print('\n4. Signal returns')
            phone.set_offline(False); ph.wait_for_timeout(2500)
            check('tpaint' in hubdone(), 'the queued clear reaches the shared Sheet on its own')
            check(ph.evaluate("() => doneQueue().length") == 0, 'the phone queue is empty')
            tt = toast(ph); check('synced to your other devices' in tt, 'the phone says it synced only now: ' + tt)
            lp.reload(); lp.wait_for_timeout(3500)
            check('tpaint' not in listed(lp), 'after a refresh the laptop shows it cleared')
            check(hubdone().count('tpaint') == 1, 'one Hub done row, not a duplicate')
            check(len(json.load(open(state))['Hub done']) > 2001, 'the clear landed past row 2,000 and the laptop still read it')
            check(ph.locator('[data-donepending]').count() == 0, 'the pending line is gone on the phone once synced')

            print('\n5. Signal fine, the Sheet fails: coming back to the screen retries (no online event involved)')
            ph.route('**/engine**', lambda r: r.fulfill(status=500, body='busy'))
            ph.locator('[data-act="mdone"][data-id="tcoffee"]').evaluate('b => b.click()'); ph.wait_for_timeout(1500)
            tt = toast(ph); check('didn’t confirm' in tt and 'back online' not in tt, 'the phone names the real cause: ' + tt)
            check([r[1] for r in ph.evaluate("() => doneQueue().map(r => [0, r.id])")] == ['tcoffee'] and 'tcoffee' not in hubdone(), 'it waits in the phone queue, not in the Sheet')
            ph.unroute('**/engine**')
            ph.evaluate("() => { S.at = Date.now(); document.dispatchEvent(new Event('visibilitychange')); }"); ph.wait_for_timeout(2000)   # the phone unlocked
            check('tcoffee' in hubdone() and ph.evaluate("() => doneQueue().length") == 0, 'returning to the Office sends what was waiting')

            print('\n6. The phone reloads while a clear is still being sent')
            hold = []
            def slow(route):
                body = route.request.post_data or ''
                if 'append_values' in body: hold.append(route)   # never answered: the page goes away first
                else: route.continue_()
            ph.route('**/engine**', slow)
            ph.locator('[data-act="mdone"][data-id="tperson2"]').evaluate('b => b.click()'); ph.wait_for_timeout(1500)
            check(len(hold) == 1 and [r[1] for r in ph.evaluate("() => doneQueue().map(r => [0, r.id])")] == ['tperson2'], 'the clear was on the phone list before its send finished')
            ph.unroute('**/engine**'); ph.reload(); ph.wait_for_timeout(4000)
            check('tperson2' in hubdone() and ph.evaluate("() => doneQueue().length") == 0, 'after the reload the phone sent it on its own and the list is empty')
            for r in hold:
                try: r.abort()
                except Exception: pass
            lp.reload(); lp.wait_for_timeout(3500)
            check('tperson2' not in listed(lp), 'the laptop shows it cleared')

            print('\n7. Two tabs on the laptop, no signal, each clears one: both survive and both go up')
            lp2 = laptop.new_page(); lp2.on('pageerror', lambda e: lerr.append(str(e))); lp2.goto('http://localhost:%d/office/' % PORT); lp2.wait_for_timeout(3500)
            laptop.set_offline(True)
            lp.locator('[data-act="mdone"][data-id="ttab1"]').evaluate('b => b.click()'); lp2.locator('[data-act="mdone"][data-id="ttab2"]').evaluate('b => b.click()'); lp.wait_for_timeout(1500)
            keys = lp.evaluate("() => Object.keys(localStorage).filter(k => k.startsWith('ranch.doneq.op.')).map(k => JSON.parse(localStorage.getItem(k)).id).sort()")
            check(keys == ['ttab1', 'ttab2'], 'both clears are saved on the laptop, one record each: ' + str(keys))
            lp2.close(); laptop.set_offline(False); lp.reload(); lp.wait_for_timeout(4000)
            check(hubdone().count('ttab1') == 1 and hubdone().count('ttab2') == 1 and lp.evaluate("() => doneQueue().length") == 0, 'after a reload both reach the Sheet once and the list is empty')

            print('\n8. Locked out: a clear is refused, out loud, and nothing is kept under a guess')
            ph.evaluate("() => { localStorage.setItem('ranch.officeKey', ''); render(); }"); ph.wait_for_timeout(300)
            before = ph.evaluate("() => Object.keys(localStorage).filter(k => k.startsWith('ranch.doneq.op.')).length")
            ph.evaluate("() => { const b = document.querySelector('[data-act=\"mdone\"][data-id=\"tlock\"]'); if (b) b.click(); else markDone((S.inbox || []).find(m => m.id === 'tlock'), 'cleared'); }"); ph.wait_for_timeout(800)
            tt = toast(ph); check('Sign in to your office first' in tt and 'Nothing was cleared' in tt, 'the phone says to sign in first: ' + tt)
            check('tlock' not in hubdone() and ph.evaluate("() => Object.keys(localStorage).filter(k => k.startsWith('ranch.doneq.op.')).length") == before, 'nothing was sent or queued')
            print('\n9. A tab that never finished opening opens itself once the engine answers')
            c9 = b.new_context(viewport={'width': 1280, 'height': 800}); e9 = []
            ta = c9.new_page(); tb = c9.new_page()
            for pg in (ta, tb): pg.on('pageerror', lambda e: e9.append(str(e))); pg.goto('http://localhost:%d/office/' % PORT)
            ta.wait_for_timeout(1500)
            check(ta.locator('#keyf').count() == 1 and tb.locator('#keyf').count() == 1, 'two tabs, both at Sign in')
            ta.fill('#keyf [name=k]', KEY); ta.locator('#keyf').evaluate('f => f.requestSubmit()'); ta.wait_for_timeout(4000)
            check(len(listed(ta)) > 0 and listed(tb) == listed(ta), 'signing in in one tab opens the other too (its inbox is there)')
            check(tb.locator('#keyf').count() == 0 and tb.evaluate('() => !!caps.mcp && !!S.office'), 'and its idle sign-in sheet closed')
            tc = c9.new_page(); tc.on('pageerror', lambda e: e9.append(str(e)))
            tc.route('**/engine**', lambda r: r.abort())   # no signal at open: the first ping never lands
            tc.goto('http://localhost:%d/office/' % PORT); tc.wait_for_timeout(1500)
            check(tc.locator('#keyf').count() == 1 and not tc.evaluate('() => !!caps.mcp'), 'offline at open: the sign-in sheet says it couldn’t reach the engine, nothing loaded')
            tc.unroute('**/engine**'); tc.evaluate("() => window.dispatchEvent(new Event('online'))"); tc.wait_for_timeout(4000)
            check(len(listed(tc)) > 0 and tc.locator('#keyf').count() == 0, 'back online: the tab opens itself, inbox loaded, sheet closed')
            td = c9.new_page(); td.on('pageerror', lambda e: e9.append(str(e))); td.route('**/engine**', lambda r: r.abort())
            td.goto('http://localhost:%d/office/' % PORT); td.wait_for_timeout(1500); td.fill('#keyf [name=k]', 'half-typed')
            td.unroute('**/engine**'); td.evaluate("() => window.dispatchEvent(new Event('online'))"); td.wait_for_timeout(4000)
            check(td.locator('#keyf').count() == 1 and td.input_value('#keyf [name=k]') == 'half-typed' and len(listed(td)) > 0 and td.locator('#keyf .already').count() == 1, 'a sign-in sheet someone is typing in stays open while the tab opens behind it, and says you are already signed in')
            check(not e9, 'no script errors in the step 9 tabs' + ('' if not e9 else ': ' + e9[0][:200]))
            c9.close()

            print('\n10. A re-ping while a password is being tried stands down: one startup, one try')
            c10 = b.new_context(viewport={'width': 1280, 'height': 800}); e10 = []; te = c10.new_page(); te.on('pageerror', lambda e: e10.append(str(e)))
            te.goto('http://localhost:%d/office/' % PORT); te.wait_for_timeout(1500)
            te.evaluate("() => { window.__loads = 0; const o = loadAll; loadAll = function () { window.__loads++; return o.apply(this, arguments); }; }")
            held, pings = [], []
            def hold(route):
                if '"ping"' in (route.request.post_data or ''): pings.append(1); held.append(route) if len(pings) == 1 else route.continue_()
                else: route.continue_()
            te.route('**/engine**', hold)
            te.fill('#keyf [name=k]', KEY); te.locator('#keyf').evaluate('f => f.requestSubmit()'); te.wait_for_timeout(500)
            te.evaluate("() => { window.dispatchEvent(new Event('online')); document.dispatchEvent(new Event('visibilitychange')); quietRefresh(); }"); te.wait_for_timeout(800)
            check(len(pings) == 1, 'while the password ping is out, coming online, the screen and the quiet tick send no second ping (%d sent)' % len(pings))
            held[0].continue_(); te.wait_for_timeout(4000); te.unroute('**/engine**')
            check(te.evaluate('() => window.__loads') == 1 and len(listed(te)) > 0 and te.locator('#keyf').count() == 0, 'the password\'s answer opens the tab once (%s Sheet loads)' % te.evaluate('() => window.__loads'))
            check(not e10, 'no script errors in step 10' + ('' if not e10 else ': ' + e10[0][:200]))
            c10.close()

            print('\n11. Two identities: a key nobody has verified never sends, drops or re-files A\'s clears')
            c11 = b.new_context(viewport={'width': 1280, 'height': 800}); e11 = []; pa = c11.new_page(); pa.on('pageerror', lambda e: e11.append(str(e)))
            pa.goto('http://localhost:%d/office/' % PORT); pa.wait_for_timeout(1500)
            pa.fill('#keyf [name=k]', KEY); pa.locator('#keyf').evaluate('f => f.requestSubmit()'); pa.wait_for_timeout(4000)
            mode = {'v': 'queue'}; heldB, sentB = [], []
            def gate(route):
                body = route.request.post_data or ''
                try: j = json.loads(body)
                except Exception: j = {}
                if j.get('key') == 'key-B':
                    if j.get('op') == 'ping': heldB.append(route)
                    else: sentB.append(j.get('op')); route.abort()
                elif mode['v'] == 'queue' and 'append_values' in body: route.abort()   # A has no signal for its clear
                else: route.continue_()
            pa.route('**/engine**', gate)
            idA = listed(pa)[0]
            pa.locator('[data-act="mdone"][data-id="%s"]' % idA).evaluate('b => b.click()'); pa.wait_for_timeout(1500)
            qA = lambda: pa.evaluate("() => Object.keys(localStorage).filter(k => k.startsWith('ranch.doneq.op.')).map(k => JSON.parse(localStorage.getItem(k))).map(r => [r.id, r.scope])")
            q0 = qA(); check([r[0] for r in q0] == [idA], 'A\'s clear waits on this laptop: ' + str(q0))
            mode['v'] = 'open'
            kick = "() => { window.dispatchEvent(new Event('online')); document.dispatchEvent(new Event('visibilitychange')); quietRefresh(); }"
            # a: a stale sheet with B typed in, while A is signed in
            pa.evaluate('() => unlockSheet()'); pa.fill('#keyf [name=k]', 'key-B'); pa.locator('#keyf').evaluate('f => f.requestSubmit()'); pa.wait_for_timeout(600)
            check(pa.evaluate("() => localStorage.getItem('ranch.officeKey')") == KEY and not heldB and 'already signed in' in toast(pa), 'a stale sign-in sheet is refused: A stays signed in, B is never tried')
            # b: another tab wrote B and its storage event hasn't landed here yet
            pa.evaluate("() => localStorage.setItem('ranch.officeKey', 'key-B')"); pa.evaluate(kick); pa.wait_for_timeout(1500)
            check(not sentB and qA() == q0 and idA not in hubdone(), 'delayed storage event: online, screen and refresh send nothing under B, and A\'s clear stays as it was')
            for r in heldB: r.fulfill(status=200, content_type='application/json', body='{"ok":false,"reason":"locked"}')
            heldB.clear(); pa.evaluate("() => localStorage.setItem('ranch.officeKey', '" + KEY + "')"); pa.wait_for_timeout(300)
            # c: locked here, then B is entered and its answer is held
            pa.evaluate("() => { localStorage.setItem('ranch.officeKey', ''); render(); unlockSheet(); }"); pa.wait_for_timeout(300)
            pa.fill('#keyf [name=k]', 'key-B'); pa.locator('#keyf').evaluate('f => f.requestSubmit()'); pa.wait_for_timeout(500)
            pa.evaluate(kick); pa.wait_for_timeout(1500)
            check(len(heldB) == 1 and not sentB and qA() == q0 and idA not in hubdone(), 'B\'s sign-in held: one ping only; nothing else sent under B, A\'s clear untouched and not filed under B')
            heldB[0].fulfill(status=200, content_type='application/json', body='{"ok":false,"reason":"locked"}'); heldB.clear(); pa.wait_for_timeout(800)
            check(pa.locator('#keyf').count() == 1 and 'didn’t work' in pa.inner_text('#sheet'), 'B refused: the sheet says the password didn’t work')
            pa.fill('#keyf [name=k]', KEY); pa.locator('#keyf').evaluate('f => f.requestSubmit()'); pa.wait_for_timeout(4500)
            check(hubdone().count(idA) == 1 and qA() == [] and not sentB, 'A signs back in: A\'s clear goes up once and the queue is empty')
            check(not e11, 'no script errors in step 11' + ('' if not e11 else ': ' + e11[0][:200]))
            c11.close()

            print('\n12. Back from the desk: a page that missed the key change checks the new key and keeps working')
            c12 = b.new_context(viewport={'width': 1280, 'height': 800}); e12 = []; pm = c12.new_page(); pm.on('pageerror', lambda e: e12.append(str(e)))
            pm.goto('http://localhost:%d/office/' % PORT); pm.wait_for_timeout(1500)
            pm.fill('#keyf [name=k]', KEY); pm.locator('#keyf').evaluate('f => f.requestSubmit()'); pm.wait_for_timeout(4000)
            # the restored page: still signed in, its verified key the old one, the new valid key stored by the desk's sign-in
            stale = "() => { S.officeKeyOk = 'old-key-before-the-desk-sign-in'; }"
            pm.evaluate(stale); check(pm.evaluate('() => doneScope()') == '', 'the restored page does not act on the unchecked key')
            pm.evaluate("() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))"); pm.wait_for_timeout(2500)
            check(pm.evaluate('() => S.officeKeyOk') == KEY and pm.evaluate('() => doneScope()') != '', 'pageshow from the back cache checks the stored key and binds it')
            pm.evaluate(stale)
            got = pm.evaluate("() => tool('Google Sheets', 'get_values', { spreadsheetId: SHEET, range: \"'Hub done'!A1:D1\" }).then(() => 'ok', e => e.message)"); pm.wait_for_timeout(2500)
            check('being checked' in got and pm.evaluate('() => S.officeKeyOk') == KEY, 'a background call in that state waits, starts the check itself, and the tab binds: ' + got)
            idM = listed(pm)[0]
            pm.locator('[data-act="mdone"][data-id="%s"]' % idM).evaluate('b => b.click()'); pm.wait_for_timeout(1500)
            check(idM in hubdone() and 'being checked' not in toast(pm), 'a clear right after goes up, with no "being checked" message')
            check(not e12, 'no script errors in step 12' + ('' if not e12 else ': ' + e12[0][:200]))
            c12.close()
            check(not perr and not lerr, 'no script errors in either session' + ('' if not (perr or lerr) else ': ' + (perr + lerr)[0][:200]))
            b.close()
    finally:
        srv.terminate(); srv.wait(5); shutil.rmtree(t, ignore_errors=True)
    bad = results.count(False)
    print('\nRESULT: %d checks, %d failed' % (len(results), bad)); sys.exit(1 if bad else 0)

if __name__ == '__main__': main()
