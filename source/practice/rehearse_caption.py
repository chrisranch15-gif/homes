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
            check('after the write the button reads Write it again, and the follow-up stays with Write without it and Clear answer', pg.locator('[data-ask]').count() == 1 and pg.locator('[data-act="writeskip"]').count() == 1 and pg.locator('[data-act="writeclear"]').count() == 1 and 'Write it again' in pg.locator('[data-act="writego"]').text_content(), pg.locator('[data-act="writego"]').text_content())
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
            pg.wait_for_function("n => window.__wn === undefined && !document.querySelector('[data-act=writego]').disabled && document.querySelector('#wrb').value.length > 10", arg=0, timeout=20000); pg.wait_for_timeout(500)   # the follow-up now stays on screen (Dec 4), so wait on the draft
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
            # 8. change course after the question, with a caption already there and no refresh (Chris, Dec 4):
            #    Write without it stays on screen and writes from the facts without his answer; Clear answer makes no call.
            u0 = pg.url
            def idle(): pg.wait_for_function("() => !document.querySelector('[data-main]').disabled", timeout=20000); pg.wait_for_timeout(300)
            def tap(act):
                pg.locator('[data-act="%s"]' % act).first.click(); pg.wait_for_timeout(300)
                if 'Tap again' in pg.locator('[data-main]').text_content(): pg.locator('[data-main]').click(); pg.wait_for_timeout(300)
            pg.fill('#wrn', 'caption for the dining room photo'); tap('writego')
            pg.fill('#wra', 'walnut table under the window'); n = len(ai()); tap('writego'); idle()
            cap1 = pg.input_value('#wrb')
            check('a caption written from his answer, and the follow-up stays on screen with both choices', len(ai()) == n + 1 and 'walnut table' in ai()[-1]['body'] and pg.locator('[data-ask]').count() == 1 and pg.locator('[data-act="writeskip"]').is_visible() and pg.locator('[data-act="writeclear"]').is_visible() and len(cap1) > 10, (len(ai()) - n, pg.locator('[data-ask]').count()))
            n = len(ai()); pg.locator('[data-act="writeclear"]').click(); pg.wait_for_timeout(500)
            check('Clear answer: no writing call; the answer is gone; his request and the caption stay', len(ai()) == n and pg.input_value('#wra') == '' and pg.input_value('#wrn') == 'caption for the dining room photo' and pg.input_value('#wrb') == cap1, (len(ai()) - n, pg.input_value('#wra'), pg.input_value('#wrb')[:60]))
            check('after Clear answer, Write without it is still there and Clear answer is off', pg.locator('[data-act="writeskip"]').is_visible() and pg.locator('[data-act="writeclear"]').is_disabled())
            pg.fill('#wra', 'blue tile backsplash'); n = len(ai()); tap('writeskip'); idle()
            p8 = ai()[-1]['body'] if len(ai()) == n + 1 else ''
            check('Write without it: one call, without the answer he typed, telling the writer not to ask', len(ai()) == n + 1 and 'blue tile' not in p8 and 'walnut' not in p8 and 'Do not ask a question' in p8, (len(ai()) - n, p8.split('FACTS:')[-1][-300:]))
            check('Write without it: no question again, and his typed answer is kept but marked unused', pg.locator('[data-ask] [data-noans]').count() == 1 and pg.input_value('#wra') == 'blue tile backsplash' and len(pg.input_value('#wrb')) > 10)
            n = len(ai()); tap('writego'); idle()
            check('Write it again after that still leaves the answer out', len(ai()) == n + 1 and 'blue tile' not in ai()[-1]['body'], '')
            pg.fill('#wrb', pg.input_value('#wrb') + ' My edit.'); pg.locator('#wrb').dispatch_event('input')
            n = len(ai()); pg.locator('[data-act="writeskip"]').click(); pg.wait_for_timeout(300)
            check('with his edits in the draft, Write without it asks for a second tap first', 'Tap again' in pg.locator('[data-main]').text_content() and len(ai()) == n)
            pg.locator('[data-main]').click(); pg.wait_for_timeout(300); idle()
            check('and that second tap still writes without the answer', len(ai()) == n + 1 and 'blue tile' not in ai()[-1]['body'], '')
            pg.fill('#wra', 'blue tile backsplash, white grout'); n = len(ai()); tap('writego'); idle()
            check('changing the answer and tapping Write uses it again', len(ai()) == n + 1 and 'white grout' in ai()[-1]['body'] and pg.locator('[data-ask] [data-noans]').count() == 0, '')
            check('all of step 8 without a page load', pg.url == u0 and pg.evaluate('() => performance.getEntriesByType("navigation").length') == 1)
            shot('5-change-course.png')
            # 9. review fixes: the skip survives Clear answer and a re-open; Clear answer disarms "Tap again"; an empty note never leaks
            n = len(ai()); tap('writeskip'); idle(); pg.locator('[data-act="writeclear"]').click(); pg.wait_for_timeout(300)
            n = len(ai()); tap('writego'); idle()
            check('Write without it, Clear answer, Write it again: no question again, one call, no answer', len(ai()) == n + 1 and pg.locator('[data-ask] input#wra').input_value() == '' and 'white grout' not in ai()[-1]['body'] and 'Write it with this' not in pg.locator('[data-act="writego"]').text_content(), (len(ai()) - n, pg.locator('[data-act="writego"]').text_content()))
            pg.evaluate('a => writeSheet(a, "seller")', HOME); pg.wait_for_timeout(200); pg.evaluate('a => writeSheet(a, "marketing")', HOME); pg.wait_for_timeout(300)
            n = len(ai()); tap('writego'); idle()
            check('the choice survives switching kinds and back', len(ai()) == n + 1 and 'never ask a question' in ai()[-1]['body'], '')
            pg.fill('#wrb', pg.input_value('#wrb') + ' Keep this edit.'); pg.locator('#wrb').dispatch_event('input')
            pg.fill('#wra', 'oak'); pg.locator('#wra').dispatch_event('input')
            n = len(ai()); pg.locator('[data-act="writego"]').click(); pg.wait_for_timeout(300)
            check('with his edits, Write asks for a second tap', 'Tap again' in pg.locator('[data-act="writego"]').text_content() and len(ai()) == n)
            pg.locator('[data-act="writeclear"]').click(); pg.wait_for_timeout(300); pg.locator('[data-act="writego"]').click(); pg.wait_for_timeout(400)
            check('Clear answer disarms it: the next tap asks again before replacing his edits', len(ai()) == n and 'Keep this edit.' in pg.input_value('#wrb') and 'Tap again' in pg.locator('[data-act="writego"]').text_content(), (len(ai()) - n, pg.input_value('#wrb')[-30:]))
            pg.evaluate('a => writeSheet(a, "marketing")', HOME); pg.wait_for_timeout(300)
            # an empty note and a question that came from the writer: Write without it must not send the typed answer
            pg.evaluate('''() => { window.__stub = 0; window.__prompts = []; caps.sample = { json: async p => { window.__prompts.push(p); window.__stub++; return window.__stub === 1 ? { question: 'What stands out most?' } : { subject: '', body: 'PRACTICE DRAFT. A bright, easy home.' }; } }; }''')
            pg.fill('#wrb', ''); pg.locator('#wrb').dispatch_event('input'); pg.fill('#wrn', ''); pg.locator('#wrn').dispatch_event('input'); pg.wait_for_timeout(200)
            tap('writego'); pg.wait_for_timeout(300)
            check('empty note: the writer’s question shows', pg.locator('[data-ask]').count() == 1 and 'What stands out most?' in pg.locator('[data-ask]').text_content(), pg.evaluate('() => window.__stub'))
            pg.fill('#wra', 'SECRETANSWER'); pg.locator('#wra').dispatch_event('input'); tap('writeskip'); idle()
            pe = pg.evaluate('() => window.__prompts[window.__prompts.length - 1]')
            check('empty note: Write without it never sends the typed answer, and tells the writer not to ask', pg.evaluate('() => window.__stub') == 2 and 'SECRETANSWER' not in pe and 'never ask a question' in pe, pe.split('FACTS:')[-1][-200:])
            check('empty note: the answer is marked unused', pg.locator('[data-ask] [data-noans]').count() == 1)
            # 10. Codex @ a369406. P1: a slow writer while he moves to another listing never carries that listing's answer back.
            OTHER = '77 Other Home Rd'
            pg.evaluate('''() => { window.__hold = []; window.__prompts = []; caps.sample = { json: p => { window.__prompts.push(p); return new Promise(r => window.__hold.push(r)); } }; }''')
            pg.evaluate('a => { for (const k of Object.keys(localStorage)) if (k.includes("draft.")) localStorage.removeItem(k); writeSheet(a, "marketing"); }', HOME); pg.wait_for_timeout(300)
            pg.fill('#wrn', 'caption for the porch photo'); tap('writego')
            pg.fill('#wra', 'cedar porch swing'); pg.locator('#wra').dispatch_event('input'); tap('writeskip')   # A: Write without it, the writer is slow
            pg.evaluate('a => writeSheet(a, "marketing")', OTHER); pg.wait_for_timeout(300)
            pg.fill('#wrn', 'caption for the yard photo'); tap('writego')
            pg.fill('#wra', 'SENSITIVE-B-SENTINEL'); pg.locator('#wra').dispatch_event('input'); pg.wait_for_timeout(200)
            pg.evaluate("() => window.__hold.shift()({ subject: '', body: 'PRACTICE DRAFT. A porch for slow mornings.' })"); pg.wait_for_timeout(800)
            keyA = pg.evaluate('a => draftKey(a, "marketing")', HOME)
            stA = pg.evaluate('k => localStorage.getItem(k) || ""', keyA) or pg.evaluate('k => store(k) || ""', keyA)
            check('a slow caption for A, landing while B is open, never stores B’s answer in A', 'SENSITIVE-B-SENTINEL' not in stA and 'A porch for slow mornings' in stA and 'cedar porch swing' in stA, stA[:300])
            check('B’s sheet is left as it is: its answer and question stay, no A caption drawn over it', pg.input_value('#wra') == 'SENSITIVE-B-SENTINEL' and 'porch' not in pg.input_value('#wrb'), pg.input_value('#wrb'))
            check('no prompt ever carried B’s answer', not any('SENSITIVE-B-SENTINEL' in x for x in pg.evaluate('() => window.__prompts')))
            # P2: a skipped Write that comes back with a question, or fails, keeps the skip; the next plain Write doesn't ask again or use the answer
            pg.evaluate('a => { for (const k of Object.keys(localStorage)) if (k.includes("draft.")) localStorage.removeItem(k); writeSheet(a, "marketing"); }', HOME); pg.wait_for_timeout(300)
            pg.evaluate('''() => { window.__mode = 'q'; window.__prompts = []; caps.sample = { json: async p => { window.__prompts.push(p); if (window.__mode === 'q') return { question: 'Which side of the house?' }; if (window.__mode === 'err') throw new Error('writer busy'); return { subject: '', body: 'PRACTICE DRAFT. A bright side yard.' }; } }; }''')
            pg.fill('#wrn', 'caption for the side yard photo'); tap('writego')
            pg.fill('#wra', 'UNUSED-ANSWER'); pg.locator('#wra').dispatch_event('input'); tap('writeskip')
            n0 = len(pg.evaluate('() => window.__prompts'))
            pg.evaluate("() => { window.__mode = 'ok'; }"); tap('writego'); idle()
            pr = pg.evaluate('() => window.__prompts')
            check('after a skipped Write came back with a question, the next Write still skips: one call, no answer, no new question', len(pr) == n0 + 1 and 'UNUSED-ANSWER' not in pr[-1] and 'bright side yard' in pg.input_value('#wrb') and 'Which side' not in (pg.locator('[data-ask]').text_content() if pg.locator('[data-ask]').count() else ''), (len(pr) - n0, pr[-1][-200:]))
            check('and it says the caption was written without the answer', pg.locator('[data-noans]').count() == 1 and 'without this answer' in pg.locator('[data-noans]').text_content())
            pg.evaluate('a => { for (const k of Object.keys(localStorage)) if (k.includes("draft.")) localStorage.removeItem(k); writeSheet(a, "marketing"); }', HOME); pg.wait_for_timeout(300)
            pg.evaluate("() => { window.__mode = 'q'; }")
            pg.fill('#wrn', 'caption for the garage photo'); tap('writego')
            pg.evaluate("() => { window.__mode = 'err'; }"); pg.fill('#wra', 'UNUSED-TWO'); pg.locator('#wra').dispatch_event('input'); tap('writeskip'); idle()
            check('a skipped Write that fails says so and writes no caption', pg.input_value('#wrb') == '' and pg.locator('[data-noans]').count() == 0)
            check('and the button no longer promises to use the answer', 'with this' not in pg.locator('[data-main]').text_content(), pg.locator('[data-main]').text_content())
            pg.evaluate("() => { window.__mode = 'ok'; }"); n0 = len(pg.evaluate('() => window.__prompts')); tap('writego'); idle()
            pr = pg.evaluate('() => window.__prompts')
            check('after a failed skip, the plain retry still skips: no answer sent', len(pr) == n0 + 1 and 'UNUSED-TWO' not in pr[-1] and 'never ask a question' in pr[-1], pr[-1][-200:])
            # P2: "Tap again" is for exactly what he tapped
            pg.fill('#wrb', pg.input_value('#wrb') + ' MY EDIT.'); pg.locator('#wrb').dispatch_event('input')
            n0 = len(pg.evaluate('() => window.__prompts')); pg.locator('[data-act="writego"]').click(); pg.wait_for_timeout(300)
            check('with edits, Write asks for a second tap', 'Tap again' in pg.locator('[data-main]').text_content())
            pg.locator('[data-act="writeskip"]').first.click() if pg.locator('[data-act="writeskip"]:not([data-main])').count() == 0 else pg.locator('[data-act="writeskip"]:not([data-main])').click(); pg.wait_for_timeout(300)
            check('switching to Write without it is a new action: it asks again, no call', len(pg.evaluate('() => window.__prompts')) == n0 and 'without the answer' in pg.locator('[data-main]').text_content() and 'MY EDIT.' in pg.input_value('#wrb'))
            pg.fill('#wrb', pg.input_value('#wrb') + ' MORE.'); pg.locator('#wrb').dispatch_event('input'); pg.wait_for_timeout(200)
            check('an edit while it waits takes the warning away', 'Tap again' not in pg.locator('[data-main]').text_content())
            pg.locator('[data-main]').click(); pg.wait_for_timeout(300)
            check('so the next tap asks again before replacing the newer edit', len(pg.evaluate('() => window.__prompts')) == n0 and 'MORE.' in pg.input_value('#wrb') and 'Tap again' in pg.locator('[data-main]').text_content())
            pg.evaluate('a => writeSheet(a, "marketing")', OTHER); pg.wait_for_timeout(200); pg.evaluate('a => writeSheet(a, "marketing")', HOME); pg.wait_for_timeout(300)
            pg.locator('[data-main]').click(); pg.wait_for_timeout(300)
            check('leaving and coming back cancels the armed tap: the next tap asks again', len(pg.evaluate('() => window.__prompts')) == n0 and 'MORE.' in pg.input_value('#wrb'))
            pg.locator('[data-main]').click(); idle()
            check('the confirmed tap writes once', len(pg.evaluate('() => window.__prompts')) == n0 + 1)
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
