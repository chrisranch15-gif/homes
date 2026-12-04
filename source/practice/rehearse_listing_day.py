"""Practice: one ordinary listing day in the Office, on a phone and a second device (Chris, Dec 4, 2026).
Runs the real Office (built by inject_sites.py) against the practice engine (server.js: the real Code.gs on a pretend Sheet,
a pretend Gmail and a pretend AI that is counted). Nothing reaches Google, Gmail or a client.

  1. Phone (390px): sign in, open 13157 from the listings list, check the kit is 13157's.
  2. Open a real campaign file from 13157's kit, preview it, download it (a real PDF from this repo).
  3. Write with me: a seller update. Writing happens only on the tap; edit it, refresh, the edit is still there.
  4. Save it to Gmail drafts: one draft, to nobody (Chris adds the sellers), nothing sent.
  5. An agent email that names a seller is caught by the privacy check and can't be saved until it's fixed.
  6. Schedule an open house on the phone; open the same listing on a second device (1280px, fresh browser): it's there.
  7. Zero AI calls from signing in, the inbox, opening listings and refreshing; exactly one per Write tap.
Usage: python3 source/practice/rehearse_listing_day.py [--shots DIR]"""
import json, os, re, shutil, subprocess, sys, tempfile, time, urllib.request
R = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
SHOTS = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else ''
PORT, KEY, HOME = 8781, 'practice-office-key-0123456789abcdef', '13157 175th Ave E #P2'
from playwright.sync_api import sync_playwright
fails, notes = [], []
def check(name, ok, got=''):
    (notes if ok else fails).append(name + ('' if ok else ': got ' + str(got)[:300]))
t = tempfile.mkdtemp(prefix='listing-day-')
try:
    os.makedirs(t + '/site/office')
    for f in ['marketing', 'preview', '13157.html']:   # the real files the kit links to
        src = os.path.join(R, f); dst = os.path.join(t, 'site', f)
        if os.path.isdir(src): shutil.copytree(src, dst)
        elif os.path.exists(src): shutil.copy(src, dst)
    subprocess.run([sys.executable, R + '/source/office/inject_sites.py', R + '/source/office/index.html', R + '/source/office/sites.json', t + '/site/office/index.html'], check=True)
    h = open(t + '/site/office/index.html').read().replace('__MY_EMAILS__', '[]').replace("(ASSET_BASE || 'https://homes.ranchpnw.com/')", "'/'")
    open(t + '/site/office/index.html', 'w').write(h)
    d = json.loads(subprocess.run(['node', '-e', "const F=require('%s/source/practice/fixture.js');console.log(JSON.stringify(F.data()))" % R], capture_output=True, text=True, check=True).stdout)
    d['Listings'].append([HOME, 'Bonney Lake (Tehaleh)', 465000, 'Ready for review', 'Practice Sellers', 'https://homes.ranchpnw.com/13157', '', 'PX-PRACTICE2', '', ''])
    d['Deal contacts'] = [['Address', 'Role', 'Name', 'Email', 'Phone', 'Company', 'By', 'When'],
                          ['4242 Practice Ln E', "Buyer's agent", 'Pat Planted-Agent', 'pat.planted@example.invalid', '253-555-0199', 'Planted Realty', 'Chris', '']]
    d['Open houses'] = [['Id', 'Listing', 'Day', 'Start', 'End', 'Status', 'Updated']]   # the real Sheet has this tab; the practice fixture doesn't yet
    json.dump(d, open(t + '/sheet.json', 'w')); json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY, 'ANTHROPIC_API_KEY': 'practice-not-a-real-key'}, open(t + '/sheet.json.props', 'w'))
    json.dump([], open(t + '/mail.json', 'w'))
    srv = subprocess.Popen(['node', R + '/source/practice/server.js', '--root', t + '/site', '--state', t + '/sheet.json', '--port', str(PORT), '--mail', t + '/mail.json'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    log = lambda: json.load(urllib.request.urlopen('http://localhost:%d/__practice/log' % PORT))
    try:
        for _ in range(80):
            try: urllib.request.urlopen('http://localhost:%d/engine?api=ping' % PORT, timeout=5); break
            except Exception: time.sleep(0.1)
        with sync_playwright() as p:
            b = p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
            def signin(ctx):
                pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.goto('http://localhost:%d/office/' % PORT); pg.wait_for_timeout(1200)
                if pg.locator('#keyf').count(): pg.fill('#keyf [name=k]', KEY); pg.locator('#keyf').evaluate('f => f.requestSubmit()')
                pg.wait_for_function('() => typeof S !== "undefined" && S.sheet && S.sheet.listings && S.sheet.listings.length > 1', timeout=20000); pg.wait_for_timeout(1500)
                return pg, errs
            shot = lambda pg, n: pg.screenshot(path=os.path.join(SHOTS, n)) if SHOTS else None
            if SHOTS: os.makedirs(SHOTS, exist_ok=True)
            phone = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, accept_downloads=True)
            pg, errs = signin(phone)
            check('signing in and loading the inbox makes no AI call', len(log()['ai']) == 0, log()['ai'])
            # 1. the right listing, opened the way Chris opens it
            row = pg.locator('[data-act="listing"][data-a="%s"]' % HOME).first
            check('13157 is in the listings list', row.count() == 1)
            row.click(); pg.wait_for_timeout(800)
            check('the listing screen is 13157', HOME in pg.locator('#sheet h3').first.text_content())
            keys = set(pg.eval_on_selector_all('[data-act=kitview]', 'es => es.map(e => e.dataset.k)'))
            check('every file in the kit is 13157’s', keys == {'13157'}, keys)
            check('opening the listing makes no AI call', len(log()['ai']) == 0, log()['ai'])
            shot(pg, '1-listing.png')
            # 2. preview and download a real campaign file
            pg.locator('[data-kitfiles] summary').click(); pg.wait_for_timeout(600)
            pg.locator('[data-act=kitview][data-v="flyer"]').click(); pg.wait_for_timeout(600)
            check('the flyer preview opens', pg.locator('#kitview').count() == 1)
            shot(pg, '2-preview.png')
            with pg.expect_download() as dl: pg.locator('#kitview a[download]').click()
            fn = os.path.join(t, dl.value.suggested_filename); dl.value.save_as(fn)
            check('the download is 13157’s flyer, a real PDF', dl.value.suggested_filename.startswith('13157-') and open(fn, 'rb').read(5) == b'%PDF-', dl.value.suggested_filename)
            pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
            check('Escape closes only the preview', pg.locator('#kitview').count() == 0 and pg.locator('#sheet').count() == 1)
            # 3. Write with me: a seller update
            pg.locator('[data-act="write"][data-v="seller"]').first.click(); pg.wait_for_timeout(500)
            check('opening Write with me makes no AI call', len(log()['ai']) == 0, log()['ai'])
            pg.fill('#wrn', 'photos are in, page next'); pg.locator('[data-act="writego"]').click()
            pg.wait_for_function("() => document.querySelector('#wrb') && document.querySelector('#wrb').value.length > 20", timeout=20000)
            check('one Write tap, one AI call', len(log()['ai']) == 1, len(log()['ai']))
            prompt = log()['ai'][0]['body']
            check('the seller prompt follows Chris’s voice guide', 'How Chris writes' in prompt or 'HOW CHRIS WRITES' in prompt, prompt[:200])
            shot(pg, '3-draft.png')
            pg.fill('#wrb', pg.input_value('#wrb') + ' Edited on the phone.'); pg.wait_for_timeout(300)
            check('the screen says the unsaved edit is kept on this device only', 'Kept on this device only' in pg.locator('#sheet').text_content())
            pg.reload(); pg.wait_for_function('() => typeof S !== "undefined" && S.sheet && S.sheet.listings && S.sheet.listings.length > 1', timeout=20000); pg.wait_for_timeout(1200)
            check('refreshing makes no AI call', len(log()['ai']) == 1, len(log()['ai']))
            pg.locator('[data-act="listing"][data-a="%s"]' % HOME).first.click(); pg.wait_for_timeout(500)
            pg.locator('[data-act="write"][data-v="seller"]').first.click(); pg.wait_for_timeout(500)
            check('the edit survives a refresh', pg.input_value('#wrb').endswith('Edited on the phone.'), pg.input_value('#wrb'))
            # 4. save to Gmail drafts; nothing sent
            pg.locator('[data-act="writesave"]').click(); pg.wait_for_timeout(1500)
            L = log(); box = L.get('box') or {}
            drafts = box.get('drafts') or []
            check('one Gmail draft, nothing sent', len(L.get('openDrafts') or []) == 1 and not box.get('sent') and not any('send' in c for c in box.get('calls', [])), (L.get('openDrafts'), box.get('calls')))
            check('the draft carries the edit, with no one in the To line', bool(drafts) and 'Edited on the phone.' in json.dumps(drafts[-1]) and not str(drafts[-1].get('to') or '').strip(), drafts[-1:])
            pg.locator('[data-act="writesave"]').click(force=True); pg.wait_for_timeout(1200)
            check('tapping Save again makes no second draft', len((log().get('openDrafts') or [])) == 1, log().get('openDrafts'))
            pg.fill('#wrb', pg.input_value('#wrb') + ' The appraisal is on [appraisal date].'); pg.wait_for_timeout(300)
            check('a [blank] left in the draft blocks saving', pg.locator('[data-act="writesave"]').is_disabled() and 'blank' in pg.locator('#wrchk').text_content().lower(), pg.locator('#wrchk').text_content())
            # 5. an agent email that names a seller is caught
            pg.locator('[data-act="deskback"]').click(); pg.wait_for_timeout(500)
            pg.evaluate("() => deskView('4242 Practice Ln E')"); pg.wait_for_timeout(500)
            pg.locator('[data-act="write"][data-v="agent"]').first.click(); pg.wait_for_timeout(400)
            tx = pg.locator('[data-to]').text_content()
            check('the agent email leaves To blank and names the confirmed buyer’s agent', 'To: left blank' in tx and 'Written for Pat Planted-Agent' in tx and 'pat.planted@' not in pg.locator('#sheet').text_content(), tx)
            pg.locator('[data-act="writego"]').dblclick(); pg.wait_for_function("() => document.querySelector('#wrb') && document.querySelector('#wrb').value.length > 20", timeout=20000)
            pg.wait_for_timeout(600)
            check('a double tap on Write is one AI call', len(log()['ai']) == 2, len(log()['ai']))
            check('a seller’s name in an agent email is flagged', 'is one of the sellers' in pg.locator('#wrchk').text_content(), pg.locator('#wrchk').text_content())
            check('…and it can’t be saved or copied', pg.locator('[data-act="writesave"]').is_disabled() and pg.locator('[data-act="writecopy"]').is_disabled())
            shot(pg, '4-privacy.png')
            pg.fill('#wrb', pg.input_value('#wrb').replace('Sam mentioned your buyers loved the kitchen. ', '')); pg.wait_for_timeout(300)
            check('fixed, it can be saved', not pg.locator('[data-act="writesave"]').is_disabled())
            ap = log()['ai'][-1]['body']
            check('the agent prompt has only their own offer and no seller names', '640,000' in ap and 'Sam and Alex' not in ap and 'Quinn' not in ap, ap[-600:])
            pg.locator('[data-act="writesave"]').click(); pg.wait_for_timeout(1500)
            dr = (log().get('box') or {}).get('drafts') or []
            check('the agent email saves once, with To blank, nothing sent', len(dr) == 2 and not str(dr[-1].get('to') or '').strip() and not (log().get('box') or {}).get('sent'), [x.get('to') for x in dr])
            check('two Write taps, two AI calls', len(log()['ai']) == 2, len(log()['ai']))
            # 6. an open house added on the phone shows on the second device
            pg.evaluate("a => deskView(a)", HOME); pg.wait_for_timeout(400)
            pg.evaluate("() => { const d = [...document.querySelectorAll('#sheet details')].find(x => /Open houses/.test(x.textContent)); d.open = true; }")
            pg.fill('#ohf [name=day]', '2026-12-12'); pg.locator('[data-act="ohadd"]').click(); pg.wait_for_timeout(1500)
            check('the open house saved on the phone', len(pg.evaluate("a => ohList(a)", HOME)) == 1, pg.locator('#toast').text_content())
            desk = b.new_context(viewport={'width': 1280, 'height': 900}); pg2, errs2 = signin(desk)
            pg2.locator('[data-act="listing"][data-a="%s"]' % HOME).first.click(); pg2.wait_for_timeout(600)
            ohs = pg2.evaluate("a => ohList(a).map(r => r[2])", HOME)
            check('the open house shows on the second device', any('12' in str(x) for x in ohs), ohs)
            check('the second device has no half-written draft from the phone (drafts live in Gmail)', pg2.evaluate("() => { try { return Object.keys(localStorage).filter(k => /draft\\./.test(k)).length } catch (e) { return -1 } }") == 0)
            if SHOTS: pg2.screenshot(path=os.path.join(SHOTS, '5-second-device.png'))
            check('no AI calls beyond the two Write taps', len(log()['ai']) == 2, len(log()['ai']))
            check('no page errors', not errs and not errs2, errs + errs2)
            b.close()
    finally:
        srv.terminate()
finally:
    shutil.rmtree(t, ignore_errors=True)
for n in notes: print('ok   ' + n)
for f in fails: print('FAIL ' + f)
print('Listing day: %d of %d passed' % (len(notes), len(notes) + len(fails)))
sys.exit(1 if fails else 0)
