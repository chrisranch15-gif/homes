"""Practice: a short caption from Write with me (Chris, Dec 4, 2026), on the practice listing 4242 Practice Ln E, on a phone.
Chris asked for "a short caption for the kitchen photo" and got a full listing blurb with a [bracketed blank] and Copy turned off.
  1. The note names a photo the writer can't see: one clear question shows beside the input, and no writing call is made.
  2. Answer it, tap Write: one call; the prompt asks for one or two lines and carries no price, address or link; the caption
     comes back short, with no blank, and Copy works.
  3. Marketing copy never mentions Gmail drafts and has no Save to Gmail drafts button.
  4. A writer answer that still leaves a [blank] comes back as a question, never as a draft with Copy turned off.
  5. Asking for the price and the link puts them in the prompt.
Runs the real Office against the practice engine (pretend Sheet, Gmail and AI). Nothing reaches Google, Gmail or a client, and
no real listing is used. Usage: python3 source/practice/rehearse_caption.py [--shots DIR]"""
import json, os, shutil, subprocess, sys, tempfile, time, urllib.request
R = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
SHOTS = sys.argv[sys.argv.index('--shots') + 1] if '--shots' in sys.argv else ''
PORT, KEY, HOME = 8783, 'practice-office-key-0123456789abcdef', '4242 Practice Ln E'
from playwright.sync_api import sync_playwright
fails, notes = [], []
def check(name, ok, got=''): (notes if ok else fails).append(name + ('' if ok else ': got ' + str(got)[:300]))
t = tempfile.mkdtemp(prefix='caption-')
try:
    os.makedirs(t + '/site/office')
    subprocess.run([sys.executable, R + '/source/office/inject_sites.py', R + '/source/office/index.html', R + '/source/office/sites.json', t + '/site/office/index.html'], check=True)
    h = open(t + '/site/office/index.html').read().replace('__MY_EMAILS__', '[]'); open(t + '/site/office/index.html', 'w').write(h)
    d = json.loads(subprocess.run(['node', '-e', "const F=require('%s/source/practice/fixture.js');console.log(JSON.stringify(F.data()))" % R], capture_output=True, text=True, check=True).stdout)
    d['Open houses'] = [['Id', 'Listing', 'Day', 'Start', 'End', 'Status', 'Updated']]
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
            ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
            ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin='http://localhost:%d' % PORT)
            pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.goto('http://localhost:%d/office/' % PORT); pg.wait_for_timeout(1200)
            if pg.locator('#keyf').count(): pg.fill('#keyf [name=k]', KEY); pg.locator('#keyf').evaluate('f => f.requestSubmit()')
            pg.wait_for_function('() => typeof S !== "undefined" && S.sheet && S.sheet.listings && S.sheet.listings.length > 0', timeout=20000); pg.wait_for_timeout(1500)
            shot = lambda n: pg.screenshot(path=os.path.join(SHOTS, n)) if SHOTS else None
            if SHOTS: os.makedirs(SHOTS, exist_ok=True)
            ai = lambda: log()['ai']
            pg.evaluate("a => deskView(a)", HOME); pg.wait_for_timeout(600)
            pg.locator('[data-act="write"][data-v="marketing"]').first.click(); pg.wait_for_timeout(500)
            sheet = lambda: pg.locator('#sheet').text_content()
            check('Marketing copy says nothing about Gmail and has no Save to Gmail drafts button', 'Gmail' not in sheet() and pg.locator('[data-act="writesave"]').count() == 0, sheet()[-300:])
            # 1. a photo the writer can't see: one question first, no call
            pg.fill('#wrn', 'Write a short caption for the kitchen photo'); pg.locator('[data-act="writego"]').click(); pg.wait_for_timeout(600)
            q = pg.locator('[data-ask]')
            check('one clear question shows beside the input', q.count() == 1 and "I can't see the kitchen photo." in q.text_content(), q.text_content() if q.count() else sheet()[:300])
            check('the question sits right under the note, above Write', pg.evaluate("() => { const n = document.querySelector('#wrn'), a = document.querySelector('[data-ask]'), w = document.querySelector('[data-act=writego]'); return !!(n && a && w) && (n.compareDocumentPosition(a) & 4) && (a.compareDocumentPosition(w) & 4) ? true : false }"), '')
            check('no writing call before it is answered', len(ai()) == 0, len(ai()))
            check('the Write button says it will use the answer', 'Write it with this' in pg.locator('[data-act="writego"]').text_content())
            shot('1-question.png')
            pg.locator('[data-act="writego"]').click(); pg.wait_for_timeout(500)
            check('tapping Write again without an answer still makes no call', len(ai()) == 0, len(ai()))
            # 2. answer it: one call, short caption, no blank, Copy works
            pg.fill('#wra', 'white oak island, morning light'); pg.locator('[data-act="writego"]').click()
            pg.wait_for_function("() => document.querySelector('#wrb') && document.querySelector('#wrb').value.length > 10", timeout=20000); pg.wait_for_timeout(400)
            check('one Write tap with the answer, one call', len(ai()) == 1, len(ai()))
            pr = ai()[0]['body']; facts = pr.split('FACTS:')[1] if 'FACTS:' in pr else pr
            check('the prompt asks for one or two lines', 'one or two lines' in pr, pr[:300])
            check('the prompt carries Chris’s answer about the photo', 'white oak island, morning light' in pr)
            check('no price, address or link in what the writer is given', not any(x in facts for x in ['650,000', '$650', HOME, 'homes.ranchpnw.com']), facts[:400])
            body = pg.input_value('#wrb')
            check('the caption is one or two lines, no blank', body.count('\n') <= 1 and '[' not in body and len(body.split()) <= 35, body)
            copy = pg.locator('[data-act="writecopy"]')
            check('Copy is on', copy.is_enabled())
            copy.click(); pg.wait_for_timeout(400)
            check('Copy copies the caption', pg.evaluate('() => navigator.clipboard.readText()') == body, '')
            check('still nothing about Gmail', 'Gmail' not in sheet(), sheet()[-200:])
            shot('2-caption.png')
            check('after the write the question closes and the button reads Write it again', pg.locator('[data-ask]').count() == 0 and 'Write it again' in pg.locator('[data-act="writego"]').text_content(), pg.locator('[data-act="writego"]').text_content())
            check('the answer goes to the writer under a neutral label, not as a quote of the question', 'Answer from the agent (use it as given): white oak island, morning light' in pr and 'About the photo' not in pr, '')
            # 4. a writer answer that leaves a [blank] comes back as a question
            pg.fill('#wrn', 'short caption, stretch the blurb'); pg.locator('[data-act="writego"]').click(); pg.wait_for_timeout(300)
            if 'Tap again' in pg.locator('[data-act="writego"]').text_content(): pg.locator('[data-act="writego"]').click()
            pg.wait_for_function("() => document.querySelector('[data-ask]') || (document.querySelector('#wrb') && document.querySelector('#wrb').value.includes('['))", timeout=8000)
            pg.wait_for_timeout(300)
            check('a new note drops the old photo answer', len(ai()) == 2 and 'white oak' not in ai()[1]['body'], len(ai()))
            check('a [blank] from the writer becomes a question, not a draft', pg.locator('[data-ask]').count() == 1 and '[' not in pg.input_value('#wrb'), (pg.locator('[data-ask]').count(), pg.input_value('#wrb')))
            check('two writing calls so far', len(ai()) == 2, len(ai()))
            shot('3-blank-question.png')
            # 5. price and link only when asked
            pg.fill('#wrn', 'short caption with the price and the link'); pg.locator('[data-act="writego"]').click(); pg.wait_for_timeout(300)
            if 'Tap again' in pg.locator('[data-act="writego"]').text_content(): pg.locator('[data-act="writego"]').click()
            pg.wait_for_function("n => window.__n === undefined && document.querySelector('#wrb') && !document.querySelector('[data-act=writego]').disabled", arg=0, timeout=20000); pg.wait_for_timeout(800)
            pr3 = ai()[-1]['body'] if len(ai()) == 3 else ''
            check('asking for the price and the link puts them in the prompt', '650,000' in pr3 and 'homes.ranchpnw.com/4242' in pr3, pr3.split('FACTS:')[-1][:300])
            # Return in the note field neither reloads the page nor writes
            n1 = len(ai()); u0 = pg.url; pg.fill('#wrn', 'caption for the yard'); pg.locator('#wrn').press('Enter'); pg.wait_for_timeout(800)
            check('Return in the note field keeps the page and makes no call', pg.url == u0 and '?' not in pg.url and len(ai()) == n1 and pg.locator('#wrn').count() == 1, pg.url)
            # 6. "Write without it": the question can be skipped, and the writer is told not to describe the photo
            pg.fill('#wrn', 'caption for the deck photo'); pg.locator('[data-act="writego"]').click(); pg.wait_for_timeout(300)
            if 'Tap again' in pg.locator('[data-act="writego"]').text_content(): pg.locator('[data-act="writego"]').click(); pg.wait_for_timeout(300)
            check('a deck photo gets its own question, with no kitchen example', pg.locator('[data-ask]').count() == 1 and "I can't see the deck photo." in pg.locator('[data-ask]').text_content() and 'island' not in pg.locator('[data-ask]').text_content(), pg.locator('[data-ask]').text_content() if pg.locator('[data-ask]').count() else '')
            n0 = len(ai()); pg.locator('[data-act="writeskip"]').click()
            pg.wait_for_function("() => !document.querySelector('[data-ask]') && !document.querySelector('[data-act=writego]').disabled", timeout=20000); pg.wait_for_timeout(500)
            check('Write without it makes one call, telling the writer not to describe the photo', len(ai()) == n0 + 1 and 'do not describe what a photo shows' in ai()[-1]['body'], len(ai()) - n0)
            shot('4-without-it.png')
            # 7. a slow writer (Codex, Dec 4): while Writing, the note and answer are locked, so nothing typed is overwritten when the answer lands
            pg.evaluate("() => { const f = caps.sample.json; caps.sample.json = async p => { await new Promise(r => setTimeout(r, 2500)); return f(p); }; }")
            pg.fill('#wrn', 'caption for the porch photo'); pg.locator('[data-act="writego"]').click(); pg.wait_for_timeout(300)
            if 'Tap again' in pg.locator('[data-act="writego"]').text_content(): pg.locator('[data-act="writego"]').click(); pg.wait_for_timeout(300)
            pg.fill('#wra', 'wide cedar porch'); n2 = len(ai()); pg.locator('[data-act="writego"]').click(); pg.wait_for_timeout(400)
            locked = pg.evaluate("() => ['#wrn', '#wra', '#wrb'].map(s => { const e = document.querySelector(s); return !e || e.readOnly; })")
            check('while Writing, the note, the answer and the draft are read-only', all(locked) and 'Writing' in pg.locator('[data-act="writego"]').text_content(), locked)
            pg.locator('#wrn').click(); pg.keyboard.type(' EXTRA'); pg.locator('#wra').click(); pg.keyboard.type(' EXTRA')
            check('typing while Writing changes nothing', pg.input_value('#wrn') == 'caption for the porch photo' and pg.input_value('#wra') == 'wide cedar porch', (pg.input_value('#wrn'), pg.input_value('#wra')))
            pg.wait_for_function("() => !document.querySelector('[data-act=writego]').disabled", timeout=20000); pg.wait_for_timeout(400)
            check('after the slow answer lands: one call, the note as sent, the fields editable again', len(ai()) == n2 + 1 and pg.input_value('#wrn') == 'caption for the porch photo' and not pg.evaluate("() => document.querySelector('#wrn').readOnly || document.querySelector('#wrb').readOnly") and len(pg.input_value('#wrb')) > 10, (len(ai()) - n2, pg.input_value('#wrn')))
            check('no page errors', not errs, errs)
            b.close()
    finally:
        srv.terminate()
finally:
    shutil.rmtree(t, ignore_errors=True)
for n in notes: print('ok   ' + n)
for f in fails: print('FAIL ' + f)
print('Short caption: %d of %d passed' % (len(notes), len(notes) + len(fails)))
sys.exit(1 if fails else 0)
