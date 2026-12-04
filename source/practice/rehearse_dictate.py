"""Practice only: the Dictate button (Chris, Dec 4, 2026) in the Office and the Desk, at iPhone 13 size with an iPhone user agent,
against the practice engine and a pretend Sheet. The microphone is pretend too: a stand-in SpeechRecognition that hands back
words when told to, so every step is checked the same way each run. It also models the on-device check (Codex, Dec 4): the button
shows only when SpeechRecognition.available({processLocally: true}) answers 'available', and every recognizer must start with
processLocally = true. 'unavailable', 'downloadable' and a recognizer with no on-device API (iPhone Safari today) get the tip.
Covers: listening shown, Stop, words at the cursor without losing typed text, the page's own autosave runs, and that dictating
never submits a form, runs the writer, saves a note or drafts or sends anything; the keyboard-microphone tip where in-app
dictation can't work (no recognizer, the claude.ai copy, microphone refused); a re-drawn sheet stops listening.
Usage: rehearse_dictate.py <homes worktree> <built web desk/index.html> <out dir> [<claude.ai Desk build: source/app/index.html>]"""
import json, os, shutil, subprocess, sys, tempfile, time, urllib.request
R, DESK, OUT = sys.argv[1:4]; ART = sys.argv[4] if len(sys.argv) > 4 else ''; os.makedirs(OUT, exist_ok=True)
PORT = 8795; KEY = 'practice-office-key-0123456789abcdef'; U = 'http://localhost:%d' % PORT; HOME = '4242 Practice Ln E'
from playwright.sync_api import sync_playwright
res = []
def check(ok, what): print(('ok   ' if ok else 'FAIL ') + what); res.append(bool(ok))
t = tempfile.mkdtemp(prefix='dictate-')
root = t + '/site'; os.makedirs(root + '/desk')
subprocess.run([sys.executable, R + '/source/office/inject_sites.py', R + '/source/office/index.html', R + '/source/office/sites.json', root + '/index.html'], check=True, capture_output=True)
h = open(root + '/index.html').read().replace('__MY_EMAILS__', '[]'); open(root + '/index.html', 'w').write(h)
shutil.copy(DESK, root + '/desk/index.html')
HERE = R + '/source/practice'; state = t + '/sheet.json'
d = json.loads(subprocess.run(['node', '-e', "const F=require('%s/fixture.js');console.log(JSON.stringify(F.data()))" % HERE], capture_output=True, text=True, check=True).stdout)
d['Listings'].append(['19917 145th St E', 'Practice', 1, 'Pending', '', '', 'https://claude.ai/artifact/E6iKnuAbJ77ML5sArMqhEq#desk', '', '2026-11-01', ''])
json.dump(d, open(state, 'w')); json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY}, open(state + '.props', 'w'))
srv = subprocess.Popen(['node', HERE + '/server.js', '--root', root, '--state', state, '--port', str(PORT)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
for _ in range(80):
    try: urllib.request.urlopen(U + '/engine?api=ping', timeout=5); break
    except Exception: time.sleep(0.1)
ops = lambda: json.loads(urllib.request.urlopen(U + '/__practice/log').read())['ops']
RISKY = lambda o: {k: v for k, v in o.items() if any(w in k.lower() for w in ('draft', 'send', 'ai', 'desknote', 'write', 'mail', 'append', 'post'))}

# the pretend microphone: records every recognizer made; .say() hands back results the way the browser does
FAKE = r'''
window.__sr = []; window.__submits = 0; window.__clicks = [];
document.addEventListener('submit', () => { window.__submits++; }, true);
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-act]'); if (b) window.__clicks.push(b.dataset.act); }, true);
class FakeSR {
  constructor() { window.__sr.push(this); this.started = false; this.stopped = false; this.aborted = false; this.list = []; }
  start() { this.started = true; this.localAtStart = this.processLocally; }
  static available(o) { window.__availAsked = o; return Promise.resolve(window.__availStatus || 'available'); }
  stop() { this.stopped = true; setTimeout(() => { if (this.onend) this.onend(); }, 30); }
  abort() { this.aborted = true; }
  say(text, final) { const alt = [{ transcript: text, confidence: 0.9 }]; alt.isFinal = !!final; const i = this.list.length;
    if (this.list.length && !this.list[this.list.length - 1].isFinal) this.list[this.list.length - 1] = alt; else this.list.push(alt);
    if (this.onresult) this.onresult({ resultIndex: Math.min(i, this.list.length - 1), results: this.list }); }
  fail(code) { if (this.onerror) this.onerror({ error: code }); if (this.onend) this.onend(); }
  end() { if (this.onend) this.onend(); }
}
FakeSR.prototype.processLocally = false;
window.SpeechRecognition = FakeSR; window.webkitSpeechRecognition = FakeSR;
'''
NO_SR = "delete window.SpeechRecognition; delete window.webkitSpeechRecognition; window.SpeechRecognition = undefined; window.webkitSpeechRecognition = undefined;"
CLAUDE = "window.claude = { use: n => Promise.resolve(null) };"   # stands in for the claude.ai frame (no microphone there)
sr = lambda pg, js: pg.evaluate('() => { const r = window.__sr[window.__sr.length - 1]; ' + js + ' }')
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
        phone = {k: v for k, v in p.devices['iPhone 13'].items() if k != 'default_browser_type'}
        def office(extra=''):
            ctx = b.new_context(**phone); ctx.add_init_script(FAKE + extra); pg = ctx.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.goto(U + '/'); pg.wait_for_timeout(1200)
            if pg.locator('#keyf').count(): pg.fill('#keyf [name=k]', KEY); pg.locator('#keyf').evaluate('f => f.requestSubmit()'); pg.wait_for_timeout(2500)
            pg.evaluate('() => { window.__submits = 0; window.__clicks = []; }')   # signing in was the one submit; count from here
            return ctx, pg, errs
        dict_after = lambda sel: sel + ' + .dict'

        print('1. Office · Write with me (iPhone 13, iPhone user agent)')
        A, pa, ea = office()
        check(pa.evaluate('() => /iPhone/.test(navigator.userAgent) && innerWidth') == 390, 'iPhone 13 size and user agent')
        pa.evaluate('a => writeSheet(a, "seller")', HOME); pa.wait_for_timeout(400)
        btns = pa.locator('#sheet .dict-b')
        check(btns.count() == 2 and pa.locator(dict_after('#wrn') + ' .dict-b').count() == 1 and pa.locator(dict_after('#wrb') + ' .dict-b').count() == 1, 'Dictate beside “What should it say?” and the draft (%d buttons)' % btns.count())
        box = pa.locator(dict_after('#wrb') + ' .dict-b').bounding_box()
        check(box and box['height'] >= 44 and box['width'] >= 44, 'the button is at least 44×44 to tap (%dx%d)' % (box['width'], box['height']))
        check(all(x == 'button' for x in pa.eval_on_selector_all('#sheet .dict-b', 'bs => bs.map(b => b.type)')), 'every Dictate button is type=button (can’t submit a form)')
        typed = 'Hi Sam and Alex. Talk soon.'
        pa.locator('#wrb').tap(); pa.keyboard.type(typed); [pa.keyboard.press('ArrowLeft') for _ in range(10)]   # cursor before “Talk soon.”
        before = ops(); wbtn = pa.locator('#sheet [data-act=writego]').inner_text()
        pa.locator(dict_after('#wrb') + ' .dict-b').tap(); pa.wait_for_timeout(150)
        st = pa.locator(dict_after('#wrb') + ' .dict-s')
        check(pa.locator(dict_after('#wrb') + ' .dict-b').inner_text() == 'Stop' and 'on' in pa.locator(dict_after('#wrb') + ' .dict-b').get_attribute('class') and pa.locator(dict_after('#wrb') + ' .dict-b').get_attribute('aria-pressed') is None, 'while listening the button reads Stop (its label changes; no aria-pressed as well)')
        check('Listening…' in st.inner_text() and pa.locator(dict_after('#wrb') + ' .dict-dot').is_visible() and st.get_attribute('aria-live') == 'polite', 'a pulsing dot and “Listening…” show (aria-live)')
        check(sr(pa, 'return r.started && r.continuous === false && r.interimResults === true;'), 'iPhone: one phrase per tap (continuous off), words show as they come')
        pa.screenshot(path=OUT + '/1-office-listening.png')
        sr(pa, 'r.say("the photos are", false);'); pa.wait_for_timeout(50)
        check('the photos are' in pa.inner_text(dict_after('#wrb') + ' .dict-i') and 'the photos are' not in st.inner_text() and pa.get_attribute(dict_after('#wrb') + ' .dict-i', 'aria-hidden') == 'true' and pa.input_value('#wrb') == typed, 'words in progress show beside the button, outside the live region (VoiceOver won’t read them back); the field is untouched until they’re final')
        sr(pa, 'r.say("The photos are in.", true);'); pa.wait_for_timeout(50)
        check(pa.input_value('#wrb') == 'Hi Sam and Alex. The photos are in. Talk soon.', 'the words go in at his cursor, keeping everything he typed (%r)' % pa.input_value('#wrb'))
        saved = json.loads(pa.evaluate('a => localStorage.getItem("ranch." + draftKey(a, "seller")) || localStorage.getItem(draftKey(a, "seller")) || "{}"', HOME) or '{}')
        check(saved.get('body') == pa.input_value('#wrb'), 'the page’s own autosave ran (draft kept on this device, as when he types)')
        pa.locator(dict_after('#wrb') + ' .dict-b').tap(); pa.wait_for_timeout(200)
        check(sr(pa, 'return r.stopped;') and pa.locator(dict_after('#wrb') + ' .dict-b').inner_text() == 'Dictate' and st.inner_text() == 'Stopped.' and pa.inner_text(dict_after('#wrb') + ' .dict-i') == '', 'Stop stops listening, says Stopped, and puts the button back')
        pa.screenshot(path=OUT + '/2-office-after.png')
        print('2. Office · the note line: listening ends after a pause with no “final” result')
        pa.locator('#wrn').fill('first weekend went well')
        pa.locator(dict_after('#wrn') + ' .dict-b').tap(); pa.wait_for_timeout(100)
        sr(pa, 'r.say("and three showings", false); r.end();'); pa.wait_for_timeout(100)
        check(pa.input_value('#wrn') == 'first weekend went well' and 'Not added: “and three showings”' in pa.inner_text(dict_after('#wrn') + ' .dict-s'), 'words still in progress when it ends never go in on their own; they show so he can retype them (%r)' % pa.input_value('#wrn'))
        check(pa.locator(dict_after('#wrn') + ' .dict-b').inner_text() == 'Dictate', 'and the button comes back by itself')
        print('2b. Office · undo, a second field, words that can’t go in, full width')
        pa.locator('#wrb').fill('Hi Sam.'); pa.locator(dict_after('#wrb') + ' .dict-b').tap(); pa.wait_for_timeout(100)
        pa.evaluate('() => { const f = document.querySelector("#wrb"); f.focus(); f.setSelectionRange(7, 7); }')   # his cursor back in the field while it listens
        sr(pa, 'r.say("see you friday", true);'); pa.wait_for_timeout(50)
        check(pa.input_value('#wrb') == 'Hi Sam. See you friday', 'with the field focused, words go in at the cursor with a capital after a full stop (%r)' % pa.input_value('#wrb'))
        pa.keyboard.press('Control+z'); pa.wait_for_timeout(50)
        check(pa.input_value('#wrb') == 'Hi Sam.', 'Undo takes the dictated words back out (%r)' % pa.input_value('#wrb'))
        n0 = pa.evaluate('() => window.__sr.length')
        pa.locator(dict_after('#wrn') + ' .dict-b').tap(); pa.wait_for_timeout(300)
        check(pa.evaluate('n => window.__sr[n - 1].aborted && window.__sr.length === n + 1 && window.__sr[n].started', n0) and pa.locator(dict_after('#wrn') + ' .dict-b').inner_text() == 'Stop' and pa.locator(dict_after('#wrb') + ' .dict-b').inner_text() == 'Dictate', 'tapping Dictate on a second field closes the first, then listens there')
        pa.locator(dict_after('#wrn') + ' .dict-b').tap(); pa.wait_for_timeout(250)   # stop that one
        pa.locator(dict_after('#wrb') + ' .dict-b').tap(); pa.wait_for_timeout(100); n1 = pa.evaluate('() => window.__sr.length')
        pa.evaluate('a => { document.querySelector("#wrn + .dict .dict-b").click(); writeSheet(a, "seller"); }', HOME); pa.wait_for_timeout(300)
        check(pa.evaluate('() => window.__sr.length') == n1 and pa.locator('#sheet .dict-b.on').count() == 0, 'a switch to a field that is re-drawn before it starts never starts listening')
        pa.locator(dict_after('#wrb') + ' .dict-b').tap(); pa.wait_for_timeout(100); n1 = pa.evaluate('() => window.__sr.length')
        pa.evaluate('() => { document.querySelector("#wrn + .dict .dict-b").click(); Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); }'); pa.wait_for_timeout(300)
        check(pa.evaluate('() => window.__sr.length') == n1 and pa.locator('#sheet .dict-b.on').count() == 0, 'a switch while the page goes to the background never starts listening')
        pa.evaluate('() => { delete document.hidden; delete document.visibilityState; }')
        pa.locator(dict_after('#wrn') + ' .dict-b').tap(); pa.wait_for_timeout(100)
        pa.evaluate('() => { document.querySelector("#wrn").readOnly = true; }')
        sr(pa, 'r.say("hold this thought", true);'); pa.wait_for_timeout(50); pa.locator(dict_after('#wrn') + ' .dict-b').tap(); pa.wait_for_timeout(200)
        check('Not added: “hold this thought”' in pa.inner_text(dict_after('#wrn') + ' .dict-s'), 'words that couldn’t go in are shown so he can retype them')
        pa.evaluate('() => { document.querySelector("#wrn").readOnly = false; }')
        for vw in (640, 390):
            pa.set_viewport_size({'width': vw, 'height': 844}); pa.wait_for_timeout(150)
            ww = pa.evaluate('() => [document.querySelector("#wrn + .dict").getBoundingClientRect().width, document.querySelector("#wrf").getBoundingClientRect().width]')
            check(abs(ww[0] - ww[1]) < 2, 'at %dpx the Dictate row spans the form’s full width (%d of %d)' % (vw, ww[0], ww[1]))
            pa.screenshot(path=OUT + '/2b-office-%d.png' % vw)
        print('2c. Office · the caption question (homes PR 20) with Dictate: answer by voice, nothing writes on its own, locked while Writing')
        pa.evaluate('''() => { window.__ai = 0; caps.sample = { json: async p => { window.__ai++; window.__lastPrompt = p; await new Promise(r => setTimeout(r, 1500)); return { subject: '', body: 'PRACTICE DRAFT. White oak island, morning light.' }; } }; }''')
        pa.evaluate('a => writeSheet(a, "marketing")', HOME); pa.wait_for_timeout(400)
        pa.locator('#wrn').fill('Write a short caption for the kitchen photo'); pa.evaluate('() => { window.__clicks = []; window.__submits = 0; }')
        pa.locator('[data-act="writego"]').tap(); pa.wait_for_timeout(400)
        check(pa.locator('#sheet [data-ask]').count() == 1 and pa.evaluate('() => window.__ai') == 0, 'the photo question shows first, with no writing call')
        check(pa.locator(dict_after('#wra') + ' .dict-b').count() == 1, 'the answer box has its own Dictate button')
        pa.locator(dict_after('#wra') + ' .dict-b').tap(); pa.wait_for_timeout(150)
        sr(pa, 'r.say("white oak island", false);'); pa.wait_for_timeout(50); sr(pa, 'r.say("white oak island, morning light", true);'); pa.wait_for_timeout(50)
        pa.locator(dict_after('#wra') + ' .dict-b').tap(); pa.wait_for_timeout(250)
        check(pa.input_value('#wra') == 'White oak island, morning light', 'the spoken answer lands in the answer box (%r)' % pa.input_value('#wra'))
        check(pa.evaluate('() => window.__ai') == 0 and pa.evaluate('() => window.__submits') == 0 and pa.evaluate('() => window.__clicks.filter(a => a !== "writego")') == [], 'dictating the answer writes nothing, submits nothing and taps nothing')
        pa.locator('#wra').press('Enter'); pa.wait_for_timeout(300)
        check(pa.evaluate('() => window.__ai') == 0 and '?' not in pa.url, 'Return in the answer box neither writes nor reloads')
        pa.locator('[data-act="writego"]').tap(); pa.wait_for_timeout(300)
        lk = pa.evaluate('() => ["#wrn", "#wra", "#wrb"].map(s => document.querySelector(s).readOnly)')
        check(all(lk) and pa.evaluate('() => window.__ai') == 1, 'he taps Write himself: one call, and the note, answer and draft are read-only while Writing %r' % lk)
        btn = pa.locator(dict_after('#wra') + ' .dict-b')
        if btn.count(): btn.tap(); pa.wait_for_timeout(150); sr(pa, 'r.say("extra words", true);'); pa.wait_for_timeout(50)
        check(pa.input_value('#wra') == 'White oak island, morning light' and pa.input_value('#wrn') == 'Write a short caption for the kitchen photo', 'Dictate can’t change the note or answer while Writing')
        pa.wait_for_function("() => !document.querySelector('[data-act=writego]').disabled", timeout=10000); pa.wait_for_timeout(300)
        check(pa.evaluate('() => window.__ai') == 1 and 'White oak island, morning light' in pa.evaluate('() => window.__lastPrompt') and 'PRACTICE DRAFT' in pa.input_value('#wrb'), 'the caption comes back once, written from his spoken answer')
        pa.evaluate('() => { caps.sample = null; window.__clicks = []; window.__submits = 0; }')   # that Write was his own tap; the later no-press checks count from here
        print('3. Office · a re-drawn sheet, the page going to the background, a refused microphone')
        pa.locator(dict_after('#wrb') + ' .dict-b').tap(); pa.wait_for_timeout(100)
        pa.evaluate('a => writeSheet(a, "seller")', HOME); pa.wait_for_timeout(200)
        check(sr(pa, 'return r.aborted;'), 're-drawing the sheet stops listening')
        pa.locator(dict_after('#wrb') + ' .dict-b').tap(); pa.wait_for_timeout(100)
        pa.evaluate('() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); }'); pa.wait_for_timeout(150)
        check(sr(pa, 'return r.stopped;') and pa.locator(dict_after('#wrb') + ' .dict-b').inner_text() == 'Dictate', 'switching away from the page stops listening')
        pa.evaluate('() => { delete document.hidden; }')
        after = ops()
        check(RISKY(after) == RISKY(before), 'no draft, send, writer or save reached the engine while dictating (%s)' % RISKY(after))
        check(pa.evaluate('() => window.__submits') == 0 and 'writego' not in pa.evaluate('() => window.__clicks') and 'writesave' not in pa.evaluate('() => window.__clicks'), 'no form submitted, Write and Save never pressed')
        check(pa.locator('#sheet [data-act=writego]').inner_text() == wbtn or 'Write it again' in pa.locator('#sheet [data-act=writego]').inner_text(), 'the writer did not run')
        pa.locator(dict_after('#wrb') + ' .dict-b').tap(); pa.wait_for_timeout(100)
        sr(pa, 'r.fail("not-allowed");'); pa.wait_for_timeout(100)
        check('Microphone is off for this site' in pa.inner_text(dict_after('#wrb')), 'a refused microphone says so plainly')
        check(pa.evaluate('() => document.activeElement && document.activeElement.id') == 'wrb' and pa.locator(dict_after('#wrb') + ' .dict-b').count() == 0, 'after a refusal the tip replaces the button and focus goes back to his field')
        pa.screenshot(path=OUT + '/3-office-refused.png')
        print('4. Office · reply to an email')
        check(pa.evaluate('() => window.__sr.length > 3 && window.__sr.every(r => !r.started || r.localAtStart === true)'), 'Office (sections 1–3): every recognizer started with processLocally = true (%d made)' % pa.evaluate('() => window.__sr.length'))
        A.close(); A, pa, ea2 = office(); ea += ea2   # a fresh page: after a refusal the Office shows the tip for the rest of the visit
        pa.evaluate('() => replySheet({ id: "t1", subject: "Re: 4242 Practice Ln E", msgId: "a1", from: "Pat <pat@example.invalid>", reply: "" })'); pa.wait_for_timeout(200)
        before = ops()
        pa.locator('#rb').fill('Thanks Pat,'); pa.locator(dict_after('#rb') + ' .dict-b').tap(); pa.wait_for_timeout(100)
        sr(pa, 'r.say("see you Saturday at noon", true);'); pa.wait_for_timeout(50); pa.locator(dict_after('#rb') + ' .dict-b').tap(); pa.wait_for_timeout(200)
        check(pa.input_value('#rb') == 'Thanks Pat, see you Saturday at noon', 'reply: words added after what he typed (%r)' % pa.input_value('#rb'))
        check(pa.locator('#replyf').count() == 1 and pa.evaluate('() => window.__submits') == 0 and RISKY(ops()) == RISKY(before), 'reply: still open, nothing saved to drafts or sent')
        pa.screenshot(path=OUT + '/4-office-reply.png')
        check(not ea, 'no page errors in the Office (%s)' % ea[:2])
        check(pa.evaluate('() => window.__availAsked') == {'langs': ['en-US'], 'processLocally': True}, 'the Office asks only whether on-device speech is available (no download)')
        check(pa.evaluate('() => window.__sr.length > 0 && window.__sr.every(r => !r.started || r.localAtStart === true)'), 'Office: every recognizer started with processLocally = true')
        A.close()

        print('5. Office · where in-app dictation can’t work, the keyboard tip shows instead')
        C, pc, ec = office(NO_SR)
        pc.evaluate('a => writeSheet(a, "seller")', HOME); pc.wait_for_timeout(300)
        check(pc.locator('#sheet .dict-b').count() == 0 and pc.locator('#sheet .dict-h').count() == 2 and 'microphone on your keyboard' in pc.inner_text('#sheet .dict-h >> nth=0'), 'no recognizer in this browser: the tip, no button')
        pc.screenshot(path=OUT + '/5-office-tip.png'); C.close()
        for case, extra in (('on-device speech unavailable', "window.__availStatus = 'unavailable';"), ('on-device model only downloadable', "window.__availStatus = 'downloadable';"),
                            ('a recognizer with no on-device API (iPhone Safari today)', "delete FakeSR.available; delete FakeSR.prototype.processLocally;")):
            C, pc, ec = office(extra)
            pc.evaluate('a => writeSheet(a, "seller")', HOME); pc.wait_for_timeout(300)
            check(pc.locator('#sheet .dict-b').count() == 0 and pc.locator('#sheet .dict-h').count() == 2 and pc.evaluate('() => window.__sr.length') == 0, case + ': the tip, no button, no recognizer made')
            C.close()
        C = b.new_context(**phone); C.add_init_script(FAKE + CLAUDE); pc = C.new_page(); pc.goto(U + '/'); pc.wait_for_timeout(1200)
        pc.evaluate('() => replySheet({ id: "t1", subject: "Re", msgId: "a1", from: "Pat <pat@example.invalid>", reply: "" })'); pc.wait_for_timeout(200)
        check(pc.evaluate('() => S.officeMode') is not True and pc.locator('#sheet .dict-b').count() == 0 and pc.locator('#sheet .dict-h').count() == 1, 'the claude.ai copy (no microphone there): the tip, no button')
        C.close()

        print('6. Desk (office.ranchpnw.com/desk) · home book note and Add facts from notes')
        D, pd, ed = office()
        pd.goto(U + '/desk/#home-book'); pd.reload(); pd.wait_for_timeout(3000)
        pd.locator('[data-act=edit][data-v="home-note"]').first.click(); pd.wait_for_timeout(300)
        f = 'form[data-form="book-note"] textarea'
        pd.locator(f).fill('Furnace filter is 16x25.'); before = ops()
        pd.locator(f + ' + .dict .dict-b').tap(); pd.wait_for_timeout(100)
        check(pd.locator(f + ' + .dict .dict-b').inner_text() == 'Stop' and 'Listening…' in pd.inner_text(f + ' + .dict'), 'Desk note: listening shown')
        pd.screenshot(path=OUT + '/6-desk-listening.png')
        sr(pd, 'r.say("Water shutoff is in the garage.", true);'); pd.wait_for_timeout(50)
        pd.locator(f + ' + .dict .dict-b').tap(); pd.wait_for_timeout(300)
        check(pd.input_value(f) == 'Furnace filter is 16x25. Water shutoff is in the garage.', 'Desk note: words added after his (%r)' % pd.input_value(f))
        check(pd.locator(f).count() == 1 and RISKY(ops()) == RISKY(before) and pd.evaluate('() => window.__submits') == 0, 'Desk note: not saved until he taps Save note')
        pd.goto(U + '/desk/#desk-facts'); pd.wait_for_timeout(1500)
        if pd.locator('#in').count():
            pd.locator('#in').fill('Roof replaced in 2023.'); pd.locator('#in + .dict .dict-b').tap(); pd.wait_for_timeout(100)
            sr(pd, 'r.say("new water heater last spring", true); r.end();'); pd.wait_for_timeout(150)
            check(pd.input_value('#in') == 'Roof replaced in 2023. New water heater last spring' and pd.evaluate('() => window.__submits') == 0 and RISKY(ops()) == RISKY(before), 'Add facts from notes: words added, nothing read or saved')
        else: check(False, 'Add facts from notes field not found on the Desk')
        check(not ed, 'no page errors in the Desk (%s)' % ed[:2])
        check(pd.evaluate('() => window.__sr.length > 0 && window.__sr.every(r => !r.started || r.localAtStart === true)'), 'Desk: every recognizer started with processLocally = true')
        D.close()
        print('7. Desk · the claude.ai copy shows the tip')
        if ART:
            E3 = b.new_context(**phone); E3.add_init_script(FAKE + CLAUDE); pe = E3.new_page(); pe.goto('file://' + os.path.abspath(ART) + '#desk-facts'); pe.wait_for_timeout(2000)
            check(pe.locator('#in + .dict .dict-h').count() == 1 and pe.locator('#in + .dict .dict-b').count() == 0, 'the Desk outside the web copy (claude.ai artifact build): the tip, no button')
            pe.screenshot(path=OUT + '/7-desk-tip.png'); E3.close()
        b.close()
finally:
    srv.terminate(); srv.wait()
print('%d/%d ok' % (sum(res), len(res)))
sys.exit(0 if all(res) else 1)
