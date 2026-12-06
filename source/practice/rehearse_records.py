"""Practice only: R6, writes that matter by record identity, in a real browser against the practice engine (real Code.gs) and a pretend Sheet.
For each write type (offer status, marketing change Approve / Not quite, improvement review call / Undo, seller answer, and the lower-risk
buyer stage and open house feedback): a normal tap writes the right row; a row inserted above between the load and the tap still writes the
right record; a record changed between the load and the tap is refused with nothing written; a double tap writes once; an engine failure
says so honestly. Then rule 22 (one tap reaches every place that shows it), and rollback: the live screens against the new engine and the
new columns, and the previous engine (origin/main Code.gs) against the Sheet this run leaves behind. No mail, drafts or AI.
Usage: rehearse_records.py <homes worktree> <new desk/index.html> <out dir> <live office.html> <live desk/index.html> <live source tree>
(the live builds and source tree: origin/main, what is shipped now). Port: REHEARSE_PORT (default 8933)."""
import json, os, shutil, subprocess, sys, tempfile, time, urllib.request
R, NEW_DESK, OUT, LIVE_OFFICE, LIVE_DESK, LIVE_SRC = sys.argv[1:7]; os.makedirs(OUT, exist_ok=True)
PORT = int(os.environ.get('REHEARSE_PORT', '8933')); U = 'http://localhost:%d' % PORT; KEY = 'practice-office-key-0123456789abcdef'
HOME = '4242 Practice Ln E'; DESK_HOME = '19917 145th St E'; DESKCELL = 'https://claude.ai/artifact/E6iKnuAbJ77ML5sArMqhEq#desk'
CHANGED = 'This changed since you opened it. Refresh.'
from playwright.sync_api import sync_playwright
res = []
def check(ok, what): print(('ok   ' if ok else 'FAIL ') + what); res.append(bool(ok))

t = tempfile.mkdtemp(prefix='records-', dir=os.path.dirname(os.path.abspath(__file__)))
root = t + '/site'; os.makedirs(root + '/desk')
subprocess.run([sys.executable, R + '/source/office/inject_sites.py', R + '/source/office/index.html', R + '/source/office/sites.json', root + '/new-office.html'], check=True, capture_output=True)
NEW_OFFICE = root + '/new-office.html'; _h = open(NEW_OFFICE).read().replace('__MY_EMAILS__', '[]'); open(NEW_OFFICE, 'w').write(_h)
def use(office, desk): h = open(office).read().replace('__MY_EMAILS__', '[]'); open(root + '/index.html', 'w').write(h); shutil.copy(desk, root + '/desk/index.html')
use(NEW_OFFICE, NEW_DESK)
HERE = R + '/source/practice'; state = t + '/sheet.json'
d = json.loads(subprocess.run(['node', '-e', "const F=require('%s/fixture.js');console.log(JSON.stringify(F.data()))" % HERE], capture_output=True, text=True, check=True).stdout)
CODE = d['Sellers'][1][0]
d['Listings'].append([DESK_HOME, 'Practice', 1, 'Active', '', 'https://homes.ranchpnw.com/19917', DESKCELL, '', '2026-11-01', ''])
# R6: offers logged from a listing are tied to it (Offers S: the listing's tag), as the Office's Log an offer writes them
TAGS = json.loads(subprocess.run(['node', '-e', "const R=require('%s/../app/src/records.js');const L=JSON.parse(process.argv[1]);console.log(JSON.stringify(L.map(r=>R.tag(r))))" % HERE, json.dumps(d['Listings'])], capture_output=True, text=True, check=True).stdout)
TIE = {str(r[0]): str(r[0]) + ' · ' + TAGS[i] for i, r in enumerate(d['Listings']) if i}
off = lambda who, home, price, st='Received': ['2026-12-01 09:00', home, 'Practice Buyers (%s)' % who, 'Agent ' + who, 'Practice Realty', price, 'Conventional', 10000, 0, st, '', '', '', '2027-01-15', '10 days', '', '', '', TIE[home]]
d['Offers'] = [['Received', 'Address', 'Buyers', "Buyer's agent", 'Brokerage', 'Price', 'Financing', 'Earnest money', 'Seller credit asked', 'Status', 'Response due', 'Notes', 'Doc', 'Closing', 'Inspection', 'SOC offered', 'SOC asked'],
               off('Ana', HOME, 640000), off('Ben', HOME, 655000), off('Cy', HOME, 630000, 'Countered'), off('Dot', DESK_HOME, 800000), off('Eve', DESK_HOME, 810000)]
mc = lambda home, piece, ask, note: ['2026-12-02 10:00', home, piece, ask, 'Ready', '', note]
d['Marketing changes'] = [['When', 'Listing', 'Piece', 'Change asked', 'Status', 'Result link', 'Note'], mc(HOME, 'Flyer', 'Swap the hero photo', 'New hero'),
                          mc(HOME, 'Brochure', 'Shorter intro', 'Two lines'), mc(HOME, 'Sign rider', 'Add the open house date', 'Sat 1-3'), mc(DESK_HOME, 'Postcard', 'New postcard', 'Just listed')]
ir = lambda n, title, call='', applied='': ['2026-11-30', n, title, 'It happened twice this week.', 'Change one line.', 'Before words', 'After words', 'title emails', 'Tried on 3', call, '', applied, '', '']
d['Improvement review'] = [['Week of', '#', 'Title', 'What happened', "What I'd change", 'Before', 'After', 'Where it shows up', 'Test result', "Chris's call", 'Note', 'Applied', 'Did it help?', 'Undo'],
                           ir(1, 'Practice item one'), ir(2, 'Practice item two'), ir(3, 'Practice applied item', 'Approve', '2026-12-01')]
d['Seller questions'] = [['When asked', 'Seller code', 'Home', 'Stage', 'Question', 'Kind', 'Answer', 'Answered by', 'Status', 'Answered at', 'Source of the answer'],
                         ['2026-12-03 09:00', CODE, HOME, '', 'When is the practice appraisal?', '', '', '', 'For Chris', '', '']]
d['Buyers'] = [['Code', 'Buyers', 'Agent', 'Started', 'Stage', 'Areas', 'Price', 'Top 3', 'Unlisted', 'Phone', 'Email', 'Came from', 'Notes'],
               ['BX-PRACT001', 'Practice Buyer One', 'Chris', '2026-11-01', 'Getting started', '', '', '', '', '', 'one@example.invalid', 'Practice', '']]
d['Open house feedback'] = [['When', 'Home', 'Name', 'Email', 'Is this the one', 'Feedback', 'Shared with sellers'],
                            ['2026-11-29 13:00', HOME, 'Guest One', 'g1@example.invalid', 'Maybe', 'Loved the practice kitchen.', ''], ['2026-11-29 13:30', HOME, 'Guest Two', 'g2@example.invalid', 'No', 'Practice yard felt small.', '']]
d['Showings'] = [['When', 'Home', 'Type', 'Feedback']]
d['Hub done'] = [['When', 'Thread', 'How', 'Subject']]
json.dump(d, open(state, 'w')); json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY}, open(state + '.props', 'w'))

srv = None
def start(server_js=HERE + '/server.js'):
    global srv
    srv = subprocess.Popen(['node', server_js, '--root', root, '--state', state, '--port', str(PORT)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for _ in range(100):
        try: urllib.request.urlopen(U + '/engine?api=ping', timeout=5); return
        except Exception: time.sleep(0.1)
OUTWARD = {'mail': 0, 'drafts': 0, 'ai': 0}
def stop():   # every engine this run starts is asked what it sent before it stops
    try:
        lg = json.loads(urllib.request.urlopen(U + '/__practice/log', timeout=5).read())
        for k in OUTWARD: OUTWARD[k] += len(lg.get(k) or [])
    except Exception: pass
    srv.terminate(); srv.wait()
def restart(edit=None, server_js=HERE + '/server.js'):   # the Sheet changes while a screen is open (another device, a hand edit)
    stop()
    if edit: s = json.load(open(state)); edit(s); json.dump(s, open(state, 'w'))
    start(server_js)
sheet = lambda: json.load(open(state))
tabrows = lambda name: sheet().get(name, [])[1:]
find = lambda name, col, val: next((r for r in tabrows(name) if len(r) > col and r[col] == val), None)
saves = lambda: len(tabrows('Record saves'))
start()
for _ in range(2): urllib.request.urlopen(U + '/__practice/ripple').read()   # the engine's 15-minute pass takes stock first, so later changes come from this run
TOASTS = """() => { window.__toasts = []; const seen = new WeakSet(); new MutationObserver(() => { const t = document.querySelector('#toast'); if (t && t.textContent && t.textContent !== window.__last) { window.__last = t.textContent; window.__toasts.push(t.textContent); }
  document.querySelectorAll('.toast').forEach(n => { if (!seen.has(n)) { seen.add(n); window.__toasts.push(n.textContent); } }); }).observe(document.body, { childList: true, subtree: true, characterData: true }); }"""
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
        errors = []
        def session(phone=True):
            ctx = b.new_context(viewport={'width': 390, 'height': 844}) if phone else b.new_context(viewport={'width': 1280, 'height': 800})
            pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
            pg.goto(U + '/'); pg.wait_for_timeout(1200)
            if pg.locator('#keyf').count(): pg.fill('#keyf [name=k]', KEY); pg.locator('#keyf').evaluate('f => f.requestSubmit()'); pg.wait_for_timeout(2500)
            try: pg.wait_for_function("() => typeof S !== 'undefined' && S.sheet && S.sheet.offers && S.sheet.offers.length", timeout=20000)
            except Exception: print('DEBUG errors', errors[:3], pg.evaluate("() => JSON.stringify({ err: typeof S !== 'undefined' && S.err, keys: typeof S !== 'undefined' && S.sheet && Object.keys(S.sheet).filter(k => !S.sheet[k]) })"), pg.inner_text('body')[:300]); raise
            pg.evaluate(TOASTS); return ctx, pg
        toasts = lambda pg: pg.evaluate('() => window.__toasts || []')
        said = lambda pg, words: any(words in x for x in toasts(pg))
        def tap(pg, act, **data):   # a real tap on a button the screen would show, through the page's own click handler
            pg.evaluate("([a, d]) => { const b = document.createElement('button'); b.dataset.act = a; Object.assign(b.dataset, d); document.body.appendChild(b); b.click(); setTimeout(() => b.remove(), 50); }", [act, data])
        def imp(pg, act, **data):
            pg.evaluate("([a, d]) => { const b = document.createElement('button'); b.dataset.imp = a; Object.assign(b.dataset, d); document.body.appendChild(b); b.click(); setTimeout(() => b.remove(), 50); }", [act, data])
        def offers(pg): pg.evaluate('a => offersSheet(a)', HOME); pg.wait_for_timeout(300)
        def accept(pg, who, twice=True):
            btn = pg.locator('#sheet [data-act=offeraccept]', has_text=who).first; btn.click(); pg.wait_for_timeout(150)
            if twice: btn.click()
            pg.wait_for_timeout(2500)
        status = lambda who: (next((r for r in tabrows('Offers') if str(r[2]).endswith('(%s)' % who)), None) or [''] * 10)[9]
        mrow = lambda pg, piece: pg.evaluate('p => S.sheet.mchanges.findIndex(r => r[2] === p) + 2', piece)

        print('1. Offers in the Office (O12): Mark accepted / Not accepted after all')
        A, pa = session()
        offers(pa); n0 = saves(); accept(pa, 'Ben')
        check(status('Ben') == 'Accepted' and status('Ana') == 'Not accepted' and status('Cy') == 'Not accepted' and status('Dot') == 'Received', 'normal tap: Ben accepted, Ana and Cy not accepted, the other home’s offers untouched')
        check(saves() == n0 + 1 and (find('Offers', 2, 'Practice Buyers (Ben)') or [''] * 18)[17].startswith('rec-'), 'one “Record saves” row; Ben’s offer now has its Record id')
        check(sum(1 for r in tabrows('Hub done') if r[1] == 'offer-status:4242 practice ln' and str(r[2]).startswith('offer accepted · save:')) == 1, 'Hub done has the offer-status line exactly once, tagged with its save id (written by the op)')
        check(said(pa, 'Marked accepted'), 'the Office says “Marked accepted”')
        pa.evaluate('() => { close(); render(); }'); pa.wait_for_timeout(400)
        check('Accepted · Ben' in pa.inner_text('#root'), 'rule 22: the Office’s listing row shows “Accepted · Ben” at once, from the answer')
        pa.screenshot(path=OUT + '/1-office-accepted.png')
        offers(pa); pa.locator('#sheet [data-act=offerreopen]').click(); pa.wait_for_timeout(2500)
        check([status(w) for w in ('Ana', 'Ben', 'Cy')] == ['Received', 'Received', 'Received'], 'Not accepted after all: back to Received (found by Record id now)')
        print('   a row inserted above between the load and the tap')
        pa.evaluate('() => loadSheet()'); pa.wait_for_timeout(1500); offers(pa)
        restart(lambda s: s['Offers'].insert(1, ['2026-11-20 08:00', '500 Elsewhere Ave', 'Someone (Zed)', '', '', 1, '', '', '', 'Received', '', '', '', '', '', '', '']))
        accept(pa, 'Ana')
        check(status('Ana') == 'Accepted' and sheet()['Offers'][2][2] == 'Practice Buyers (Ana)' and status('Zed') == 'Received' and status('Ben') == 'Not accepted', 'Ana (now Sheet row 3, not the row 2 the screen loaded) is accepted; the inserted row is untouched (%s)' % [status(w) for w in ('Zed', 'Ana', 'Ben', 'Cy')])
        print('   the record changed between the load and the tap')
        pa.evaluate('() => loadSheet()'); pa.wait_for_timeout(1500); offers(pa); pa.locator('#sheet [data-act=offerreopen]').click(); pa.wait_for_timeout(2500)
        pa.evaluate('() => loadSheet()'); pa.wait_for_timeout(1500); offers(pa); before = json.dumps(sheet()['Offers']); n1 = saves()
        def price(s): next(r for r in s['Offers'] if r[2] == 'Practice Buyers (Ben)')[5] = 659000
        restart(price); before = json.dumps([r[:17] for r in sheet()['Offers']])
        accept(pa, 'Ben')
        check(said(pa, CHANGED), 'the Office says “%s”' % CHANGED)
        check(json.dumps([r[:17] for r in sheet()['Offers']]) == before and saves() == n1, 'nothing was written (Offers unchanged, no Record saves row)')
        pa.wait_for_timeout(1500); check('659' in pa.inner_text('#sheet'), 'and it loads again: the offers sheet now shows Ben’s corrected price')
        print('   a double tap')
        n2 = saves(); btn = pa.locator('#sheet [data-act=offeraccept]', has_text='Cy').first; btn.click(); pa.wait_for_timeout(150)
        pa.evaluate("() => { const b = [...document.querySelectorAll('#sheet [data-act=offeraccept]')].find(x => /Cy/.test(x.textContent)); b.click(); b.disabled = false; b.click(); }"); pa.wait_for_timeout(3000)
        check(status('Cy') == 'Accepted' and saves() == n2 + 1, 'two quick taps: Cy accepted, one save (%d)' % (saves() - n2))
        print('   an engine failure')
        pa.evaluate('() => loadSheet()'); pa.wait_for_timeout(1500); offers(pa); n3 = saves()
        kill = lambda route: route.abort() if '"op":"record"' in (route.request.post_data or '') else route.continue_()
        A.route('**/engine', kill); pa.locator('#sheet [data-act=offerreopen]').click(); pa.wait_for_timeout(2500); A.unroute('**/engine', kill)
        check(said(pa, 'Couldn’t reach your Sheet, so nothing is confirmed') and status('Cy') == 'Accepted' and saves() == n3, 'no answer from the engine: “Couldn’t reach your Sheet, so nothing is confirmed…”, nothing written, never “saved”')
        pa.locator('#sheet [data-act=offerreopen]').click(); pa.wait_for_timeout(2500)
        check(status('Cy') == 'Received', 'once it answers again, the same tap goes through')
        print('   an offer that was never tied and has no city (R6, Dec 6): shown as unclear, never counted, until Chris ties it')
        restart(lambda s: s['Offers'].append(['2026-12-04 09:00', HOME, 'Practice Buyers (Fay)', '', '', 700000, '', '', '', 'Received', '', '', '', '', '', '', '', '', '']))
        pa.evaluate('() => loadSheet()'); pa.wait_for_timeout(1500); offers(pa); n4 = saves()
        tb = pa.locator('#sheet [data-act=offertie]', has_text='Fay')
        check(tb.count() == 1 and pa.locator('#sheet [data-act=offertie]').count() == 1, 'the offers sheet shows Fay (no city, never tied) with one “Tie to this listing” button, and no other')
        accept(pa, 'Ana'); check(saves() == n4 and status('Ana') == 'Received', 'Mark accepted on that listing saves nothing while Fay is unclear')
        offers(pa); tb = pa.locator('#sheet [data-act=offertie]', has_text='Fay'); tb.first.click(); pa.wait_for_timeout(150); tb.first.click(); pa.wait_for_timeout(2500)
        fay = find('Offers', 2, 'Practice Buyers (Fay)') or []
        check(len(fay) > 18 and fay[18].startswith(HOME + ' · L-') and sheet()['Offers'][0][18] == 'Listing' and saves() == n4 + 1 and said(pa, 'Tied to this listing'), 'two taps: Fay’s Listing cell (S, header added) carries the listing’s tag, one Record saves row, “Tied to this listing”')
        pa.evaluate('() => loadSheet()'); pa.wait_for_timeout(1500); offers(pa)
        check(pa.locator('#sheet [data-act=offertie]').count() == 0 and pa.locator('#sheet [data-act=offeraccept]', has_text='Fay').count() == 1, 'after the tie Fay counts for the listing (she can be marked accepted) and nothing is unclear')
        pa.screenshot(path=OUT + '/1-office-tied.png')

        print('2. Marketing changes in the Office (O29): Approve / Not quite')
        pa.evaluate('() => loadSheet()'); pa.wait_for_timeout(1500)
        tap(pa, 'mchg', row=str(mrow(pa, 'Flyer')), v='Approved'); pa.wait_for_timeout(2500)
        check(find('Marketing changes', 2, 'Flyer')[4] == 'Approved' and find('Marketing changes', 2, 'Brochure')[4] == 'Ready', 'normal: the Flyer is Approved, the others still Ready')
        rb = mrow(pa, 'Brochure')
        restart(lambda s: s['Marketing changes'].insert(1, mc('77 Other Home Rd', 'Door hanger', 'Inserted since', '')))
        tap(pa, 'mchg', row=str(rb), v='Redo'); pa.wait_for_timeout(400); pa.fill('#mredof [name=w]', 'Lead with the view'); pa.locator('#mredof button').first.click(); pa.wait_for_timeout(2500)
        br = find('Marketing changes', 2, 'Brochure')
        check(br[4] == 'Redo' and br[3] == 'Shorter intro · Chris: Lead with the view' and find('Marketing changes', 2, 'Door hanger')[4] == 'Ready', 'Not quite after a row was inserted above: the Brochure gets Redo and the note; the inserted row is untouched')
        rs = mrow(pa, 'Sign rider')
        def note(s): next(r for r in s['Marketing changes'] if r[2] == 'Sign rider')[6] = 'Sat 1-4 (changed)'
        restart(note); n4 = saves(); tap(pa, 'mchg', row=str(rs), v='Approved'); pa.wait_for_timeout(2500)
        check(said(pa, CHANGED) and find('Marketing changes', 2, 'Sign rider')[4] == 'Ready' and saves() == n4, 'changed since load: refused with the plain words, still Ready, nothing written')
        pa.evaluate('() => loadSheet()'); pa.wait_for_timeout(1500); rs = mrow(pa, 'Sign rider'); n5 = saves()
        tap(pa, 'mchg', row=str(rs), v='Approved'); tap(pa, 'mchg', row=str(rs), v='Approved'); pa.wait_for_timeout(3000)
        check(find('Marketing changes', 2, 'Sign rider')[4] == 'Approved' and saves() == n5 + 1, 'two quick taps on Approve: one save')

        print('3. Improvement review in the Office (O39): a call, Undo')
        imp(pa, 'review'); pa.wait_for_timeout(600)
        restart(lambda s: s['Improvement review'].insert(1, ir(9, 'Practice item inserted since')))
        pa.locator('#sheet .imp-card', has_text='Practice item one').locator('[data-imp=call][data-v=Approve]').click(); pa.wait_for_timeout(2500)
        it = find('Improvement review', 2, 'Practice item one')
        check(it[9] == 'Approve' and find('Improvement review', 2, 'Practice item inserted since')[9] == '', 'Approve after a row was inserted above: item one (now row 3) is approved; the inserted item untouched')
        def rework(s): next(r for r in s['Improvement review'] if r[2] == 'Practice item two')[6] = 'After words, reworked'
        restart(rework); pa.locator('#sheet .imp-card', has_text='Practice item two').locator('[data-imp=call][data-v=Skip]').click(); pa.wait_for_timeout(2500)
        check(find('Improvement review', 2, 'Practice item two')[9] == '' and said(pa, CHANGED), 'changed since load (reworked): refused, nothing written; it says “%s” and loads the item again' % CHANGED)
        pa.evaluate("() => { const b = document.querySelector('#sheet [data-imp=undo]'); if (b) { b.click(); b.click(); } }"); pa.wait_for_timeout(2500)
        check(find('Improvement review', 2, 'Practice applied item')[13] == 'Undo' and sum(1 for r in tabrows('Record saves') if r[1] == 'review') == 2, 'Undo, tapped twice: written once')

        print('4. Seller questions in the Office (O39): answer')
        pa.evaluate('() => close()'); imp(pa, 'questions'); pa.wait_for_timeout(500); pa.locator('#sheet [data-imp=qopen]').first.click(); pa.wait_for_timeout(300)
        pa.fill('#sheet [data-imp-ans]', 'The appraiser visits Tuesday at 10.')
        restart(lambda s: s['Seller questions'].insert(1, ['2026-12-04 07:00', 'ZZ-OTHER123', '77 Other Home Rd', '', 'Another seller’s question', '', '', '', 'For Chris', '', '']))
        pa.locator('#sheet [data-imp=answer-save]').click(); pa.wait_for_timeout(2500)
        q = find('Seller questions', 4, 'When is the practice appraisal?'); o = find('Seller questions', 4, 'Another seller’s question')
        check(q[6] == 'The appraiser visits Tuesday at 10.' and q[7] == 'Chris' and q[8] == 'Answered' and q[9] and o[6] == '', 'answered after a row was inserted above: the right seller’s question, time stamped; the other seller’s untouched')

        print('5. Lower risk, re-read and match (O33 buyer stage, O25 open house feedback)')
        pa.evaluate('() => { close(); buyerSheet("BX-PRACT001"); }'); pa.wait_for_timeout(400)
        restart(lambda s: s['Buyers'].insert(1, ['BX-OTHER0001', 'Other Buyer', 'Chris', '2026-11-02', 'Searching', '', '', '', '', '', '', '', '']))
        pa.locator('#sheet [data-act=buyerstage][data-v=Touring]').click(); pa.wait_for_timeout(2500)
        check(find('Buyers', 0, 'BX-PRACT001')[4] == 'Touring' and find('Buyers', 0, 'BX-OTHER0001')[4] == 'Searching', 'stage after a row was inserted above: the right buyer is Touring; the inserted buyer untouched')
        def stage(s): next(r for r in s['Buyers'] if r[0] == 'BX-PRACT001')[4] = 'Consult'
        restart(stage); pa.locator('#sheet [data-act=buyerstage][data-v=Searching]').click(); pa.wait_for_timeout(2500)
        check(find('Buyers', 0, 'BX-PRACT001')[4] == 'Consult' and said(pa, CHANGED), 'stage changed elsewhere since load: refused, stays Consult')
        pa.evaluate('a => { close(); feedbackSheet(a); }', HOME); pa.wait_for_timeout(1200)
        restart(lambda s: s['Open house feedback'].insert(1, ['2026-11-28 10:00', HOME, 'Guest Zero', 'g0@example.invalid', 'Yes', 'Inserted since.', '']))
        pa.locator('#sheet .fbi', has_text='Guest One').locator('[data-fb=one]').click(); pa.wait_for_timeout(2500)
        g1, g0 = find('Open house feedback', 2, 'Guest One'), find('Open house feedback', 2, 'Guest Zero')
        check(g1[6].startswith('Yes') and g0[6] == '' and len(tabrows('Showings')) == 1, 'publish after a row was inserted above: Guest One published, the inserted row untouched, one Showings row')
        def fbtext(s): next(r for r in s['Open house feedback'] if r[2] == 'Guest Two')[5] = 'Practice yard felt small, edited.'
        restart(fbtext); pa.locator('#sheet .fbi', has_text='Guest Two').locator('[data-fb=one]').click(); pa.wait_for_timeout(2500)
        check(find('Open house feedback', 2, 'Guest Two')[6] == '' and len(tabrows('Showings')) == 1 and said(pa, CHANGED), 'feedback changed since load: nothing published, no Showings row')

        print('6. The web Desk (D15, D14): the same op')
        pd = A.new_page(); pd.on('pageerror', lambda e: errors.append('desk: ' + str(e)))
        pd.goto(U + '/desk/#desk'); pd.wait_for_timeout(4500); pd.evaluate(TOASTS)
        pd.evaluate("() => document.querySelectorAll('details').forEach(x => x.open = true)")
        check(pd.locator('[data-act=mch-ok]').count() > 0 and pd.locator('[data-act=offer-accept]').count() == 2, 'the Desk shows its Postcard change and its two offers')
        restart(lambda s: s['Marketing changes'].insert(1, mc('77 Other Home Rd', 'Mailer', 'Inserted for the Desk', '')))
        pd.locator('[data-act=mch-ok]').first.click(); pd.wait_for_timeout(2500)
        check(find('Marketing changes', 2, 'Postcard')[4] == 'Approved' and find('Marketing changes', 2, 'Mailer')[4] == 'Ready', 'Desk Approve after a row was inserted above: the Postcard is Approved, the inserted row untouched')
        restart(lambda s: s['Offers'].insert(1, ['2026-11-21 08:00', '600 Elsewhere Ave', 'Someone (Yan)', '', '', 1, '', '', '', 'Received', '', '', '', '', '', '', '']))
        eb = pd.locator('[data-act=offer-accept]', has_text='Eve').first; eb.click(); pd.wait_for_timeout(300); pd.locator('[data-act=offer-accept]', has_text='Eve').first.click(); pd.wait_for_timeout(3000)
        check(status('Eve') == 'Accepted' and status('Dot') == 'Not accepted' and status('Yan') == 'Received', 'Desk Mark accepted after a row was inserted above: Eve accepted, Dot not accepted, the inserted row untouched (%s; %s)' % ([status(w) for w in ('Yan', 'Dot', 'Eve')], toasts(pd)[-2:]))
        pd.screenshot(path=OUT + '/6-desk-accepted.png')
        print('7. Rule 22: one tap, every place that shows it')
        Bx, pb = session(False)
        check('Accepted · Eve' in pb.inner_text('#root'), 'a second device’s Office shows “Accepted · Eve” for the Desk’s home')
        for _ in range(2): urllib.request.urlopen(U + '/__practice/ripple').read()
        check(find('Listings', 0, DESK_HOME)[3] == 'Pending', 'the engine’s pass carries it to Listings (Pending), as before')
        pd.reload(); pd.wait_for_timeout(4500)
        check('Under contract' in pd.inner_text('body'), 'the Desk shows the home under contract after a refresh')
        check(not any('Mutual acceptance' in str(r) and DESK_HOME in str(r) for r in tabrows('Record saves')), 'the op itself recorded only the offer status (no mutual acceptance written by it)')

        print('8. Rollback: the live screens with the new engine and columns, then the previous engine')
        use(LIVE_OFFICE, LIVE_DESK); Lc, pl = session()
        pl.evaluate('a => offersSheet(a)', HOME); pl.wait_for_timeout(300)
        lb = pl.locator('#sheet [data-act=offeraccept]', has_text='Ana').first; lb.click(); pl.wait_for_timeout(150); lb.click(); pl.wait_for_timeout(2500)
        check(status('Ana') == 'Accepted', 'the live Office (origin/main) loads offers with the Record id column there, and its Mark accepted still works')
        live_src_server = LIVE_SRC + '/source/practice/server.js'
        restart(None, live_src_server)
        pl.reload(); pl.wait_for_timeout(1500)
        if pl.locator('#keyf').count(): pl.fill('#keyf [name=k]', KEY); pl.locator('#keyf').evaluate('f => f.requestSubmit()'); pl.wait_for_timeout(2500)
        pl.wait_for_function("() => typeof S !== 'undefined' && S.sheet && S.sheet.offers && S.sheet.offers.length", timeout=20000)
        pl.evaluate('a => offersSheet(a)', HOME); pl.wait_for_timeout(300); pl.locator('#sheet [data-act=offerreopen]').click(); pl.wait_for_timeout(2500)
        check(status('Ana') == 'Received' and status('Ben') == 'Received', 'the previous engine (origin/main Code.gs) with the live Office on this Sheet: offers load and Not accepted after all works')
        pl.evaluate("() => { const b = document.createElement('button'); b.dataset.imp = 'review'; document.body.appendChild(b); b.click(); b.remove(); }"); pl.wait_for_timeout(800)
        check('Practice item' in pl.inner_text('#sheet') or 'No improvements waiting' in pl.inner_text('#sheet'), 'the live improvement review still opens on the Sheet with its Record id column')
        pdl = Lc.new_page(); pdl.on('pageerror', lambda e: errors.append('live desk: ' + str(e))); pdl.goto(U + '/desk/#desk'); pdl.wait_for_timeout(4500)
        check(pdl.locator('[data-act=mch-ok], [data-act=offer-accept], [data-act=offer-reopen]').count() > 0, 'the live web Desk opens on it and shows its offers')
        restart(None); use(NEW_OFFICE, NEW_DESK)

        print('9. No outward action')
        stop(); start()
        check(not any(OUTWARD.values()), 'no mail, no drafts, no AI from any engine this run started (%s)' % OUTWARD)
        check(not errors, 'no script errors in any session' + (': ' + errors[0][:200] if errors else ''))
        b.close()
finally:
    stop(); shutil.rmtree(t, ignore_errors=True)
print('RESULT: %d of %d passed' % (sum(res), len(res)))
sys.exit(0 if all(res) else 1)
