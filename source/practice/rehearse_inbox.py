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
    {'id': 'tboth', 'messages': [{'from': 'Title Co <escrow@title.invalid>', 'to': ME, 'subject': 'Escrow numbers for 4242 Practice Ln E and 77 Other Home Rd', 'body': 'Two files opened today.', 'daysAgo': 0.4}]},
]

def main():
    from playwright.sync_api import sync_playwright
    t = tempfile.mkdtemp(prefix='inbox-rehearsal-'); state = os.path.join(t, 'sheet.json'); mail = os.path.join(t, 'mail.json')
    os.makedirs(os.path.join(t, 'office'))
    subprocess.run([sys.executable, os.path.join(R, 'source/office/inject_sites.py'), os.path.join(R, 'source/office/index.html'), os.path.join(R, 'source/office/sites.json'), os.path.join(t, 'office/index.html')], check=True, capture_output=True)
    h = open(os.path.join(t, 'office/index.html')).read().replace('__MY_EMAILS__', '[]'); open(os.path.join(t, 'office/index.html'), 'w').write(h)
    d = json.loads(subprocess.run(['node', '-e', "const F=require('%s/fixture.js');const d=F.data();d.Listings[1][3]='Pending';d.Edits=[['When','From','Kind','Audience','Original','As edited','Home','What happened']];console.log(JSON.stringify(d))" % HERE], capture_output=True, text=True, check=True).stdout)
    json.dump(d, open(state, 'w')); json.dump(MAIL, open(mail, 'w'))
    json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY, 'ANTHROPIC_API_KEY': 'practice-not-a-real-key', 'DEAL_MAIL': 'on'}, open(state + '.props', 'w'))   # AI is available, so a call would be counted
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

            print('\n2. Read the original thread inside the Office')
            row = pg.locator('#inbox .row', has_text='Inspection response').first
            row.locator('[data-act="readmail"]').click(); pg.wait_for_timeout(1500)
            sh = pg.inner_text('#sheet')
            check('attached is the inspection response' in sh and 'Our response deadline is Friday' in sh, 'the whole back-and-forth shows, oldest first, read from Gmail')
            check(pg.locator('#sheet a', has_text='Open in Gmail').count() == 1, 'the original thread opens in Gmail with one tap')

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
            print('\n5. Deal mail: matched in plain code, shown once, linked to the thread (and the Desk when the home has one)')
            urllib.request.urlopen('http://localhost:%d/__practice/pass' % PORT, timeout=20).read()   # one engine pass, as every 15 minutes
            urllib.request.urlopen('http://localhost:%d/__practice/pass' % PORT, timeout=20).read()   # and a second: nothing new should appear
            pg.reload(); pg.wait_for_timeout(3500)
            nd = pg.inner_text('#needs')
            check('4242 Practice Ln E' in nd and nd.count('Deal email') == 2, 'Needs you shows the two new messages from Pat under 4242, once each (%d found)' % nd.count('Deal email'))
            check('Which deal? · Title Co' in nd, 'the escrow email naming two homes asks which deal, on its own card')
            card = pg.locator('#needs .row', has_text='Which deal? · Title Co').first
            card.locator('[data-act="dmassign"]', has_text='77 Other').click(); pg.wait_for_timeout(2500)
            rows = json.load(open(state)).get('Deal mail', [])
            esc_rows = [r for r in rows[1:] if r[2] == 'tboth']
            check(len(esc_rows) == 1 and esc_rows[0][3] == '77 Other Home Rd' and esc_rows[0][9] == 'Assigned', 'tapping the home saves it on that message (found by message id)')
            check('Which deal? · Title Co' not in pg.inner_text('#needs'), 'and the question goes away')
            print('\n6. The deal screen for that home shows its email; read and reply from there')
            pg.locator('#needs [data-act="listing"]', has_text='4242').first.click(); pg.wait_for_timeout(1200)
            sh = pg.inner_text('#sheet')
            check('DESK' in sh.upper() and sh.count('Deal email · 4242') == 2 and 'Escrow numbers' not in sh, "4242's deal screen lists both messages under Waiting on you, and nothing twice")
            pg.locator('#sheet [data-act="dmread"]').first.click(); pg.wait_for_timeout(1500)
            check('Our response deadline is Friday' in pg.inner_text('#sheet'), 'Read opens the original thread inside the Office')
            pg.locator('#sheet [data-act="reply"]').first.click(); pg.wait_for_timeout(500)
            check(pg.input_value('#rb') == '', 'Reply opens an empty reply box on that thread')
            pg.locator('[data-act="close"]').first.click(); pg.wait_for_timeout(300)
            L = log(); check(len(L['ai']) == 0 and not L['ops'].get('ai'), 'deal mail made 0 model calls')
            check(len(L['box']['sent']) == 1, 'and sent nothing (the one message sent is the reply from step 4)')
            print('\n7. Draft TC reply, on request only, then Remember this')
            pg.reload(); pg.wait_for_timeout(3500)
            pg.locator('#needs [data-act="listing"]', has_text='4242').first.click(); pg.wait_for_timeout(1200)   # the deal screen (the inbox row was handled in step 3)
            pg.locator('#sheet [data-act="dmread"]').first.click(); pg.wait_for_timeout(1500)
            check(log()['ai'] == [], 'opening the email still made 0 model calls')
            pg.locator('#sheet [data-act="tcdraft"]').click(); pg.wait_for_timeout(2500)
            L = log(); body = pg.input_value('#rb'); sh = pg.inner_text('#sheet')
            check(len(L['ai']) == 1 and L['ai'][0]['model'] == 'claude-haiku-5-5', 'one tap, one call, on the quick model')
            check('preliminary title report' in body, 'the draft lands in the reply box to edit')
            check('Appraisal date' in sh and 'Accepted offer terms' in sh, 'missing facts are shown above it (%s)' % sh[sh.find('Not on file'):][:90].replace('\n', ' '))
            check('Stronger model' not in sh and 'Redo with the stronger model' in sh, 'the stronger model is a separate, labeled choice')
            pr = L['ai'][0]['prompt']
            check('Our response deadline is Friday' in pr and HOME in pr and 'Planted Lending' not in pr and 'Plantedbuyer' not in pr, 'the model got the thread and the deal facts, not the TC notes or buyer names')
            pg.fill('#rb', 'Pat, closing is on track. Please send the preliminary title report.'); pg.locator('#replyf [type=submit]').click(); pg.wait_for_timeout(2000)
            L = log(); check(len(L['ai']) == 1, 'editing and saving the draft made 0 more model calls')
            check(any('preliminary title report' in (d.get('body') or '') and d.get('thread') == 'tdeal' for d in L['box']['drafts']), 'the edited reply is a Gmail draft in the same thread')
            edits = json.load(open(state)).get('Edits', [])
            check(any('preliminary title report' in str(r[4]) and 'closing is on track' in str(r[5]) for r in edits[1:]), 'his edit (the draft before and after) is logged on the Edits tab, as before')
            pg.locator('#remb').click(); pg.wait_for_timeout(600)
            check(pg.locator('#pref').count() == 1 and log()['ai'].__len__() == 1, 'Remember this opens; nothing is called until he asks')
            pg.locator('#remsug').click(); pg.wait_for_timeout(1500)
            L = log(); sug = pg.input_value('#pref')
            check(len(L['ai']) == 2 and 'lead with the ask' in sug, 'Suggest from my edit: one more call, and the suggestion shows for him to correct')
            check(not json.load(open(state)).get('Draft preferences'), 'nothing is saved yet')
            pg.fill('#pref', 'With escrow and title, skip the small talk and lead with the ask.'); pg.locator('#remf button.pill', has_text='Save').click(); pg.wait_for_timeout(1500)
            pr_rows = json.load(open(state)).get('Draft preferences', [])
            check(len(pr_rows) == 2 and pr_rows[1][4] == 'Approved' and pr_rows[1][1] == 'All drafts', 'Save keeps it as an approved preference for all drafts')
            pg.locator('[data-act="prefs"]').click(); pg.wait_for_timeout(1200)
            check(pg.locator('#sheet .prefed').evaluate_all('e => e.map(x => x.value).join()').find('skip the small talk') >= 0 and pg.locator('#sheet [data-act="prefdel"]').count() == 1, 'Draft preferences lists it, with Edit and Remove')
            pg.locator('#sheet [data-act="prefdel"]').first.click(); pg.wait_for_timeout(1500)
            pr_rows = json.load(open(state)).get('Draft preferences', [])
            check(pr_rows[1][4] == 'Removed' and 'None yet' in pg.inner_text('#sheet'), 'Remove takes it out of use')
            L = log(); check(len(L['box']['sent']) == 1, 'and nothing more was sent')
            uses = [r for r in json.load(open(state)).get('Concierge log', [])[1:]]
            check(len(uses) == 2 and uses[0][3] == 'Draft TC reply' and uses[1][3] == 'Remember this: compare', 'both calls are on the usage log, by feature')
            check(not errs, 'no script errors along the way' + ('' if not errs else ': ' + errs[0][:200]))
            b.close()
    finally:
        srv.terminate(); srv.wait(5); shutil.rmtree(t, ignore_errors=True)
    bad = sum(1 for ok, f in results if not ok and not f); fnd = sum(1 for ok, f in results if not ok and f)
    print('\nRESULT: %d checks, %d failed, %d findings' % (len(results), bad, fnd)); sys.exit(1 if bad else 0)

main()
