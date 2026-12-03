"""Inbox rehearsal (practice only): the real web Office, signed in to the practice engine with a pretend Gmail, proves the
inbox works with AI off. It opens, refreshes, reads a thread, saves a reply as a draft and sends a reply, and counts model
calls the whole time (the practice engine has an AI key set, so any AI call would be counted, not blocked).
Nothing here reaches Google, Gmail or Anthropic.
Run: python3 source/practice/rehearse_inbox.py"""
import json, os, shutil, subprocess, sys, tempfile, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); R = os.path.dirname(os.path.dirname(HERE))
PORT = 8771; KEY = 'practice-office-key-0123456789abcdef'; ME = 'chris@practice.invalid'
results = []
def check(ok, what, finding=False):
    print(('ok   ' if ok else ('FINDING ' if finding else 'FAIL ')) + what); results.append((ok, finding))

HOME = '4242 Practice Ln E'
MAIL = [   # a fictional inbox; every address is .invalid
    {'id': 'tdeal', 'messages': [
        {'from': 'Pat Agent <pat@buyeragent.invalid>', 'to': ME, 'subject': 'Inspection response - 4242 Practice Ln E', 'body': 'Hi Chris, attached is the inspection response for 4242 Practice Ln E. Buyers ask for a repair credit.', 'daysAgo': 2},
        {'from': 'Chris Ranch <' + ME + '>', 'to': 'pat@buyeragent.invalid', 'subject': 'Re: Inspection response - 4242 Practice Ln E', 'body': 'Thanks Pat, I will review with my sellers.', 'daysAgo': 1.5},
        {'from': 'Pat Agent <pat@buyeragent.invalid>', 'to': ME, 'subject': 'Re: Inspection response - 4242 Practice Ln E', 'body': 'Any update? Our response deadline is Friday at 5.', 'daysAgo': 0.2}]},
    {'id': 'tlead', 'messages': [{'from': 'Ranch Leads <leads@practice.invalid>', 'to': ME, 'subject': 'New lead: tour request for 77 Other Home Rd', 'body': 'Name: Jordan Example. Wants to tour Saturday.', 'daysAgo': 0.1}]},
    {'id': 'tnews', 'messages': [{'from': 'Market News <noreply@news.invalid>', 'to': ME, 'subject': 'Your weekly newsletter', 'body': 'Rates this week. Unsubscribe here.', 'daysAgo': 0.5}]},
    {'id': 'tperson', 'messages': [{'from': 'Carmen Example <carmen@example.invalid>', 'to': ME, 'subject': 'Monday meeting', 'body': 'Are we still on for Monday at 10?', 'daysAgo': 0.3}]},
    {'id': 'tdupA', 'messages': [{'from': 'Sam Example <sam@example.invalid>', 'to': ME, 'subject': 'Quick question', 'body': 'Message from the FIRST same-subject thread.', 'daysAgo': 0.6}]},
    {'id': 'tdupB', 'messages': [{'from': 'Lee Example <lee@example.invalid>', 'to': ME, 'subject': 'Quick question', 'body': 'Message from the SECOND same-subject thread.', 'daysAgo': 0.7}]},
    {'id': 'tfail', 'messages': [{'from': 'Robin Example <robin@example.invalid>', 'to': ME, 'subject': 'Lunch next week', 'body': 'Free for lunch next week?', 'daysAgo': 0.8}]},
    {'id': 'tboth', 'messages': [{'from': 'Title Co <escrow@title.invalid>', 'to': ME, 'subject': 'Escrow numbers for 4242 Practice Ln E and 77 Other Home Rd', 'body': 'Two files opened today.', 'daysAgo': 0.4}]},
]

def main():
    from playwright.sync_api import sync_playwright
    t = tempfile.mkdtemp(prefix='inbox-rehearsal-'); state = os.path.join(t, 'sheet.json'); mail = os.path.join(t, 'mail.json')
    os.makedirs(os.path.join(t, 'office'))
    subprocess.run([sys.executable, os.path.join(R, 'source/office/inject_sites.py'), os.path.join(R, 'source/office/index.html'), os.path.join(R, 'source/office/sites.json'), os.path.join(t, 'office/index.html')], check=True, capture_output=True)
    h = open(os.path.join(t, 'office/index.html')).read().replace('__MY_EMAILS__', '[]'); open(os.path.join(t, 'office/index.html'), 'w').write(h)
    d = json.loads(subprocess.run(['node', '-e', "const F=require('%s/fixture.js');const d=F.data();d.Listings[1][3]='Pending';console.log(JSON.stringify(d))" % HERE], capture_output=True, text=True, check=True).stdout)
    json.dump(d, open(state, 'w')); json.dump(MAIL, open(mail, 'w'))
    json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY, 'ANTHROPIC_API_KEY': 'practice-not-a-real-key'}, open(state + '.props', 'w'))   # AI is available, so a call would be counted
    srv = subprocess.Popen(['node', os.path.join(HERE, 'server.js'), '--root', t, '--state', state, '--port', str(PORT), '--mail', mail, '--me', ME], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    log = lambda: json.loads(urllib.request.urlopen('http://localhost:%d/__practice/log' % PORT, timeout=10).read())
    for _ in range(50):
        try: log(); break
        except Exception: time.sleep(0.1)
    try:
        with sync_playwright() as p:
            chrome = shutil.which('google-chrome') or shutil.which('chromium')
            b = p.chromium.launch(**({'executable_path': chrome} if chrome else {}))
            ctx = b.new_context(viewport={'width': 390, 'height': 844}); pg = ctx.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.goto('http://localhost:%d/office/' % PORT); pg.wait_for_timeout(1200)
            pg.fill('#keyf [name=k]', KEY); pg.locator('#keyf').evaluate('f => f.requestSubmit()'); pg.wait_for_timeout(3500)
            inbox = lambda: pg.inner_text('#inbox')

            print('\n1. The inbox opens with AI off')
            check(not errs, 'the Office opens without script errors' + ('' if not errs else ': ' + errs[0][:200]))
            ib = inbox(); L = log()
            check('Inspection response' in ib and 'New lead' in ib and 'Monday meeting' in ib, 'the inbox lists the deal email, the new lead and the person waiting')
            check(len(L['ai']) == 0 and not L['ops'].get('ai'), 'opening the inbox made 0 model calls (engine AI requests: %d, calls out: %d)' % (L['ops'].get('ai', 0), len(L['ai'])))
            first = ib.find('Inspection response'); news = ib.find('weekly newsletter')
            check(first >= 0 and (news < 0 or first < news), 'the deal email sorts above the newsletter')
            check('About ' + HOME in ib, 'the deal email is matched to its listing by the address in it')
            check('Mentions more than one of your homes' in ib, 'an email naming two listings is flagged, not guessed')
            pg.locator('[data-act="inbox"]').click(); pg.wait_for_timeout(2500)
            pg.evaluate('() => loadInbox()'); pg.wait_for_timeout(2500)   # the same load the 5-minute quiet refresh runs
            L = log(); check(len(L['ai']) == 0 and not L['ops'].get('ai'), 'refreshing twice (the button and the 5-minute refresh) still made 0 model calls')
            check(not pg.evaluate("() => (S.inbox || []).some(m => m.checking)"), 'once the checks land, no row still says it is being checked')
            pg.evaluate('() => { S.inboxMoved = Date.now(); }')   # the rows were just re-sorted under his finger
            pg.locator('[data-act="mdone"][data-id="tlead"]').evaluate('b => b.click()'); pg.wait_for_timeout(200)
            check('tlead' not in pg.evaluate("() => JSON.parse(store('done') || '[]')"), 'a ✕ tapped just as the list re-sorted clears nothing (he is asked to tap again)')

            print('\n2. Read the original thread inside the Office')
            row = pg.locator('#inbox .row', has_text='Inspection response').first
            row.locator('[data-act="readmail"]').click(); pg.wait_for_timeout(1500)
            sh = pg.inner_text('#sheet')
            check('attached is the inspection response' in sh and 'Our response deadline is Friday' in sh, 'the whole back-and-forth shows, oldest first, read from Gmail')
            check(pg.locator('#sheet a', has_text='Open in Gmail').count() == 1, 'the original thread opens in Gmail with one tap')

            print('\n2b. A slow or failed read never lands on the wrong sheet')
            pg.locator('[data-act="close"]').first.click(); pg.wait_for_timeout(300)
            # hold Gmail's answer per thread: the first same-subject thread answers late, the lunch thread fails late
            pg.evaluate("""() => { const real = caps.mcp.callTool.bind(caps.mcp); const wait = ms => new Promise(r => setTimeout(r, ms));
              caps.mcp.callTool = async (s, n, x) => { if (n === 'get_thread' && x && x.threadId === 'tdupA') { const r = await real(s, n, x); await wait(2500); return r; }
                if (n === 'get_thread' && x && x.threadId === 'tfail') { await wait(1200); throw new Error('Gmail did not answer'); }
                return real(s, n, x); }; }""")
            pg.locator('[data-act="readmail"][data-id="tdupA"]').click(); pg.wait_for_timeout(200)
            pg.locator('[data-act="close"]').first.click() if pg.locator('#sheet [data-act="close"]').count() else pg.evaluate('close()')
            pg.locator('[data-act="readmail"][data-id="tdupB"]').click(); pg.wait_for_timeout(3500)   # the first thread's late answer arrives in this window
            sh = pg.inner_text('#sheet') if pg.locator('#sheet').count() else ''
            check('SECOND same-subject thread' in sh and 'FIRST same-subject thread' not in sh, 'two threads with the same subject: the late answer for the first never replaces the second')
            pg.evaluate('close()'); pg.wait_for_timeout(200)
            pg.locator('[data-act="readmail"][data-id="tdupA"]').click(); pg.wait_for_timeout(200); pg.evaluate('close()')
            pg.wait_for_timeout(3000)
            check(pg.locator('#sheet').count() == 0, 'a late answer after the sheet is closed does not reopen it')
            pg.locator('[data-act="readmail"][data-id="tfail"]').click(); pg.wait_for_timeout(200); pg.evaluate('close()')
            pg.wait_for_timeout(1800)
            check(pg.locator('#sheet').count() == 0, 'a failed read after the sheet is closed does not reopen it')
            pg.locator('[data-act="readmail"][data-id="tfail"]').click(); pg.wait_for_timeout(1800)
            sh = pg.inner_text('#sheet') if pg.locator('#sheet').count() else ''
            check('Couldn' in sh and 'Gmail did not answer' in sh, 'a failed read on the open sheet still says so plainly')
            pg.evaluate('close()'); pg.wait_for_timeout(200)
            L = log(); check(len(L['ai']) == 0 and not L['ops'].get('ai'), 'reading (all of the above) made 0 model calls')
            row = pg.locator('#inbox .row', has_text='Inspection response').first
            row.locator('[data-act="readmail"]').click(); pg.wait_for_timeout(1500)   # back on the deal thread for step 3

            print('\n3. Write a reply and save it as a draft')
            pg.locator('#sheet [data-act="reply"]').click(); pg.wait_for_timeout(500)
            check(pg.input_value('#rb') == '', 'the reply box starts empty: nothing was pre-written by AI')
            pg.fill('#rb', 'Hi Pat, my sellers will respond by Thursday.'); pg.locator('#replyf [type=submit]').click(); pg.wait_for_timeout(2000)
            L = log(); dr = L['box']['drafts']
            check(len(dr) == 1 and dr[0].get('thread') == 'tdeal' and 'pat@buyeragent.invalid' in dr[0]['to'], 'one draft is saved as a reply in the same thread, to Pat')
            check(len(L['box']['sent']) == 0, 'saving a draft sends nothing')
            check(len(L['ai']) == 0, 'writing and saving the reply made 0 model calls')

            print('\n4. Send a reply (practice mailbox only)')
            pg.locator('[data-act="close"]').first.click() if pg.locator('[data-act="close"]').count() else None
            row = pg.locator('#inbox .row', has_text='Monday meeting').first
            row.locator('[data-act="reply"]').click(); pg.wait_for_timeout(500)
            pg.fill('#rb', 'Yes, Monday at 10 works. See you then.')
            pg.locator('#rsend').click(); pg.wait_for_timeout(2000)
            L = log(); txt = pg.inner_text('#rsend')
            check(len(L['box']['sent']) == 0 and 'carmen@example.invalid' in txt, 'the first tap only addresses it and shows who it goes to (%s)' % txt[:80])
            pg.locator('#rsend').click(); pg.wait_for_timeout(2000)
            L = log(); sent = L['box']['sent']
            check(len(sent) == 1 and sent[0]['thread'] == 'tperson' and 'carmen@example.invalid' in sent[0]['to'], 'the second tap sends it, in the same thread, to Carmen')
            check(len(L['openDrafts']) == 1, 'sending leaves no extra draft behind (only the one saved on purpose in step 3 is still there)')
            check(len(L['ai']) == 0 and not L['ops'].get('ai'), 'the whole visit made 0 model calls')
            check(not errs, 'no script errors along the way' + ('' if not errs else ': ' + errs[0][:200]))
            b.close()
    finally:
        srv.terminate(); srv.wait(5); shutil.rmtree(t, ignore_errors=True)
    bad = sum(1 for ok, f in results if not ok and not f); fnd = sum(1 for ok, f in results if not ok and f)
    print('\nRESULT: %d checks, %d failed, %d findings' % (len(results), bad, fnd)); sys.exit(1 if bad else 0)

main()
