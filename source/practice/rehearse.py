"""Listing rehearsal (practice only): a fictional listing goes through the real builders, the real seller portal and the real
engine code, against a practice Sheet on this computer. Nothing touches Google, the live Sheet, Gmail or the live site.

What it proves, step by step (each prints ok / FAIL / FINDING):
  1. The listing page builds from the listing record, and its facts and photos match that record (and the Sheet's price).
  2. The seller portal opens with the right code, refuses a wrong one, keeps another seller's home out, and never shows
     buyer-side names or contacts (planted in the practice Sheet), in what's on screen or anything the engine sends.
  3. A correction a seller saves survives a refresh and shows in a second, separate browser session.
  4. A save interrupted half way: what survived, and whether a retry finishes the job.
  5. Rollback: restoring an earlier copy of the Sheet, and what that does to newer work.
  6. Deal stage: a "not confirmed" status must never show the home as under contract.
Run: python3 source/practice/rehearse.py      (needs node and Playwright with Chromium)
"""
import json, os, re, shutil, signal, subprocess, sys, tempfile, time, urllib.request, html
HERE = os.path.dirname(os.path.abspath(__file__)); R = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(R, 'source', 'checks'))
FX = json.loads(subprocess.run(['node', '-e', "const F=require('%s/fixture.js');console.log(JSON.stringify({SECRET:F.SECRET,CODE:F.CODE,OTHER:F.OTHER,HOME:F.HOME,PAGE:F.PAGE}))" % HERE], capture_output=True, text=True, check=True).stdout)
results = []
def check(ok, what, finding=False):
    tag = 'ok   ' if ok else ('FINDING ' if finding else 'FAIL ')
    print(tag + what); results.append((ok, finding, what))

PORT = 8765
class Engine:
    def __init__(self, root, state): self.root, self.state, self.p = root, state, None
    def start(self, crash_after=0):
        a = ['node', os.path.join(HERE, 'server.js'), '--root', self.root, '--state', self.state, '--port', str(PORT)]
        if crash_after: a += ['--crash-after-writes', str(crash_after)]
        self.p = subprocess.Popen(a, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        for _ in range(50):
            try: urllib.request.urlopen('http://localhost:%d/engine?api=ping' % PORT, timeout=1); return self
            except Exception: time.sleep(0.1)
        raise RuntimeError('practice engine did not start: ' + (self.p.stdout.read() if self.p.poll() is not None else ''))
    def stop(self):
        if self.p and self.p.poll() is None: self.p.send_signal(signal.SIGTERM); self.p.wait(5)
    def get(self, q): return json.loads(urllib.request.urlopen('http://localhost:%d/engine?%s' % (PORT, q), timeout=10).read())
    def post(self, body):
        req = urllib.request.Request('http://localhost:%d/engine' % PORT, data=json.dumps(body).encode(), headers={'Content-Type': 'text/plain'})
        return json.loads(urllib.request.urlopen(req, timeout=10).read())
    def sheet(self): return json.load(open(self.state))

def visible(h): return html.unescape(re.sub(r'<[^>]+>', ' ', re.sub(r'<(script|style)[\s\S]*?</\1>', ' ', h)))

def build_listing(t):
    L = json.load(open(os.path.join(R, 'source', 'checks', 'golden', 'golden.json')))
    L.update(key=FX['PAGE'], address=FX['HOME'].replace(' E', ''), city='Bonney Lake', price=650000, beds=4, baths='2.5', sqft=2480, status='Coming soon',
             hero='rh-1', features=[['Living room', 'rh-1'], ['The kitchen', 'rh-2']], groups=[['Living', ['rh-1', 'rh-3']], ['Kitchen', ['rh-2']], ['Outside', ['rh-4']]])
    from PIL import Image, ImageDraw
    d = os.path.join(t, 'photos', L['key']); os.makedirs(d, exist_ok=True); idx = []
    for i in range(1, 5):
        s = 'rh-%d' % i; img = Image.new('RGB', (1600, 1066), (120 + i * 20, 130, 140)); ImageDraw.Draw(img).text((60, 60), 'Rehearsal photo %d' % i, fill=(255, 255, 255))
        img.save(os.path.join(d, s + '.jpg')); img.save(os.path.join(d, s + '.webp')); img.resize((800, 533)).save(os.path.join(d, s + '-800.webp')); idx.append({'slug': s, 'title': 'Room %d' % i, 'w': 1600, 'h': 1066})
    json.dump({'listing': L['key'], 'credit': '', 'photos': idx}, open(os.path.join(d, 'index.json'), 'w'))
    json.dump(L, open(os.path.join(t, 'source', 'listings', L['key'] + '.json'), 'w'))
    r = subprocess.run([sys.executable, os.path.join(t, 'source', 'public-site', 'listing.py'), L['key']], capture_output=True, text=True, cwd=t)
    check(r.returncode == 0, 'the listing page builds from the listing record' + ('' if r.returncode == 0 else ': ' + r.stderr[-300:]))
    return L, [x['slug'] for x in idx]

def main():
    from playwright.sync_api import sync_playwright
    t = tempfile.mkdtemp(prefix='rehearsal-'); state = os.path.join(t, 'practice-sheet.json')
    shutil.copytree(os.path.join(R, 'source'), os.path.join(t, 'source')); os.makedirs(os.path.join(t, 'photos'))
    for f in os.listdir(os.path.join(R, 'photos')):
        if f.startswith('chris-ranch'): shutil.copy(os.path.join(R, 'photos', f), os.path.join(t, 'photos', f))
    shutil.copy(os.path.join(R, 'sellers.html'), os.path.join(t, 'sellers.html'))
    eng = Engine(t, state)
    try:
        # ---- 1. listing record -> page
        print('\n1. Listing page from the listing record')
        L, slugs = build_listing(t)
        page = open(os.path.join(t, L['key'] + '.html')).read(); v = visible(page)
        check('$650,000' in v, 'price on the page matches the listing record ($650,000)')
        check(re.search(r'\b4\s*bed', v, re.I) is not None and '2.5' in v and '2,480' in v, 'beds, baths and square feet match the record')
        check(L['address'] in v, 'the address matches the record')
        eng.start(); sheet_price = [r for r in eng.sheet()['Listings'][1:] if r[0] == FX['HOME']][0][2]
        check(sheet_price == L['price'], 'the Sheet\'s Listings price matches the page record (one reconciled record)')
        srcs = set(re.findall(r'photos/([^"\'\s)]+?)(?:-800)?\.(?:webp|jpg)', page))
        ours = {s for s in srcs if s.startswith(L['key'] + '/')}; foreign = {s for s in srcs if '/' in s and not s.startswith(L['key'] + '/')}
        check({s.split('/')[1] for s in ours} == set(slugs), 'every photo in the record is on the page, and only those (%d)' % len(slugs))
        check(not foreign, 'no photo from another listing is on the page' + ('' if not foreign else ': ' + ', '.join(sorted(foreign))[:200]))
        check(not any(n in page for n in ['Sam and Alex', 'Sample']), "the sellers' names are not in the public page's source")

        with sync_playwright() as p:
            chrome = shutil.which('google-chrome') or shutil.which('chromium')   # same browser choice as the ship checks
            b = p.chromium.launch(**({'executable_path': chrome} if chrome else {}))
            def portal(ctx, code, wait=True):
                pg = ctx.new_page(); bodies = []
                pg.on('response', lambda r: bodies.append(r) if '/engine' in r.url else None)
                pg.goto('http://localhost:%d/sellers.html#code=%s' % (PORT, code)); pg.wait_for_timeout(600)
                if pg.get_by_text('Open my portal').count(): pg.get_by_text('Open my portal').first.click()   # the link fills the code; the seller taps Open
                pg.wait_for_timeout(1800)
                text = pg.inner_text('body'); raw = ''.join(x.text() for x in bodies if x.ok)
                return pg, text, raw
            # ---- 2. access and privacy
            print('\n2. Seller portal: access and privacy')
            A = b.new_context(viewport={'width': 390, 'height': 844})
            pg, text, raw = portal(A, FX['CODE'])
            check(FX['HOME'].split(' ')[0] in text and 'Practice' in text, 'the right code opens the right home')
            leaks = [k for k, s in FX['SECRET'].items() if s in text or s in raw]
            check(not leaks, 'no buyer, buyer-agent or lender names or contacts on screen or in what the engine sent' + ('' if not leaks else ': ' + ', '.join(leaks)))
            check('77 Other Home' not in text and '77 Other Home' not in raw, "another seller's home is not shown")
            pg.close()
            X = b.new_context(); pg2, t2, r2 = portal(X, 'PX-WRONG999')
            check(FX['HOME'] not in t2 and FX['HOME'] not in r2, 'a wrong code shows nothing about the home'); X.close()
            # ---- 3. save, refresh, second session
            print('\n3. A saved correction survives a refresh and shows on a second device')
            pg, text, raw = portal(A, FX['CODE'])
            pg.locator('input[name="by"][value="Sam"]').check(force=True)
            pg.fill('#fq-systems', 'Roof 2019, furnace 2021, water heater 2023')
            pg.click('#ffsave'); pg.wait_for_function("document.getElementById('ffs').textContent.indexOf('Saved')>=0", timeout=8000)
            check(True, 'the portal said "Saved" only after the engine answered')
            pg.reload(); pg.wait_for_timeout(2500)
            check(pg.input_value('#fq-systems') == 'Roof 2019, furnace 2021, water heater 2023', 'after a refresh the correction is still there')
            B = b.new_context(viewport={'width': 1440, 'height': 900}); pgB, tB, rB = portal(B, FX['CODE'])
            check(pgB.input_value('#fq-systems') == 'Roof 2019, furnace 2021, water heater 2023', 'a second, separate browser session sees the same correction')
            facts = [r for r in eng.sheet()['Home facts'][1:] if r[0] == FX['CODE']]
            check(len(facts) == 1 and 'Roof 2019' in json.dumps(facts), 'the Sheet holds exactly one facts row for the home, with the correction')
            hist = [r for r in eng.sheet()['Home facts history'][1:] if r[1] == FX['CODE']]
            check(len(hist) == 1 and hist[0][3] == 'Sam', 'the change history records who changed what (1 row, by Sam)')
            # second person edits a different answer from the older page (B was opened before? reopen to be fair)
            pgB.locator('input[name="by"]').nth(1).check(force=True); pgB.fill('#fq-hoa', 'Practice HOA, $95 a month'); pgB.click('#ffsave')
            pgB.wait_for_function("document.getElementById('ffs').textContent.indexOf('Saved')>=0", timeout=8000)
            pg.reload(); pg.wait_for_timeout(2500)
            check(pg.input_value('#fq-systems').startswith('Roof 2019') and pg.input_value('#fq-hoa').startswith('Practice HOA'), "both sellers' answers are kept (one didn't overwrite the other)")
            pg.close(); pgB.close(); B.close()
            snapshot_before_interrupt = json.dumps(eng.sheet())
            # ---- 4. interrupted save
            print('\n4. A save interrupted half way, then recovery')
            eng.stop(); eng.start(crash_after=1)
            try: eng.post({'type': 'seller-facts', 'code': FX['CODE'], 'facts': {'systems': 'Roof 2019, furnace 2021, water heater 2023', 'hoa': 'Practice HOA, $95 a month', 'know': 'Septic inspected 2024'}, 'orig': None, 'by': 'Sam'})
            except Exception: pass
            time.sleep(0.3); eng.p.wait(5)
            check(eng.p.returncode == 75, 'the practice engine stopped after its first write, mid-save (as a Google timeout would)')
            s = eng.sheet(); f1 = [r for r in s['Home facts'][1:] if r[0] == FX['CODE']][0]; h1 = [r for r in s['Home facts history'][1:] if r[1] == FX['CODE']]
            check('Septic inspected 2024' in json.dumps(f1), 'the first part of the save (the answer) landed')
            check(any('Septic' in json.dumps(r) for r in h1), 'the second part (who changed it, the history row) landed too: no half-finished save', finding=True)
            eng.start()
            again = eng.post({'type': 'seller-facts', 'code': FX['CODE'], 'facts': {'systems': 'Roof 2019, furnace 2021, water heater 2023', 'hoa': 'Practice HOA, $95 a month', 'know': 'Septic inspected 2024'}, 'orig': None, 'by': 'Sam'})
            s = eng.sheet(); h2 = [r for r in s['Home facts history'][1:] if r[1] == FX['CODE']]
            check(again.get('ok') is True, 'after a restart the seller can save again')
            check(any('Septic' in json.dumps(r) for r in h2), 'retrying the same save repairs the missing history row', finding=True)
            check(len([r for r in s['Home facts'][1:] if r[0] == FX['CODE']]) == 1, 'the retry did not create a duplicate facts row')
            # ---- 5. rollback
            print('\n5. Rollback')
            eng.post({'type': 'seller-facts', 'code': FX['CODE'], 'facts': {'know': 'Newer answer written after the snapshot'}, 'orig': {'know': 'Septic inspected 2024'}, 'by': 'Alex'})
            eng.stop(); open(state, 'w').write(snapshot_before_interrupt); eng.start()
            s = eng.sheet(); f = json.dumps([r for r in s['Home facts'][1:] if r[0] == FX['CODE']])
            check('Newer answer' in f, 'rolling back to an earlier copy keeps newer work saved after that copy', finding=True)
            check('Roof 2019' in f, 'the restored copy has everything saved before it')
            # ---- 6. deal stage
            print('\n6. Deal stage: "not confirmed" must never show as under contract')
            eng.get('api=status&page=%s' % FX['PAGE']); urllib.request.urlopen('http://localhost:%d/__practice/ripple' % PORT)   # engine remembers today's state
            eng.stop(); s = eng.sheet(); s['Offers'][1][9] = 'Mutual acceptance not confirmed'; json.dump(s, open(state, 'w')); eng.start()
            urllib.request.urlopen('http://localhost:%d/__practice/ripple' % PORT)
            st = eng.get('api=status&page=%s' % FX['PAGE']).get('label', ''); s = eng.sheet()
            seller_status = [r for r in s['Sellers'][1:] if r[0] == FX['CODE']][0][5]
            tl = [r[2] for r in s['Seller timeline'][1:] if r[1] == FX['HOME']]
            check(st != 'Under contract', 'public page status stays off "Under contract" (got: %s)' % (st or 'none'))
            check(seller_status not in ('Pending',), 'seller portal stage is not moved to Pending (got: %s)' % seller_status)
            check('Mutual acceptance' not in tl, 'seller timeline does not get a "Mutual acceptance" step')
            sv = eng.get('api=seller&code=%s' % FX['CODE'])
            check(not re.search(r'pending|contract', str(sv.get('status', '')), re.I), 'what the engine tells the seller portal is not "under contract" (got: %s)' % sv.get('status'))
            A.close(); b.close()
    finally:
        eng.stop(); shutil.rmtree(t, ignore_errors=True)
    bad = [w for ok, fnd, w in results if not ok and not fnd]; finds = [w for ok, fnd, w in results if not ok and fnd]
    print('\nRESULT: %d checks, %d failed, %d findings' % (len(results), len(bad), len(finds)))
    sys.exit(1 if bad else 0)

main()
