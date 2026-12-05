"""Practice only: Desk notes on every signed-in device (office.ranchpnw.com/desk), against the practice engine and a pretend Sheet.
Two signed-in browser sessions stand in for a phone and a laptop. Covers: save, refresh, second device, a conflict and how it's
settled, a save while the engine can't be reached, and rolling back to the live Desk (which already syncs these notes) and forward again.
Usage: REHEARSE_PORT=<port> rehearse_desk_notes.py <homes worktree> <new built desk/index.html> <current live desk/index.html> <out dir>
The Desk is the 19917 Desk, so the pretend Sheet gets a practice copy of that one Listings row; every note's text is made up."""
import json, os, shutil, subprocess, sys, tempfile, time, urllib.request
R, NEW, OLD, OUT = sys.argv[1:5]; os.makedirs(OUT, exist_ok=True)
PORT = int(os.environ.get('REHEARSE_PORT', '8793')); KEY = 'practice-office-key-0123456789abcdef'; U = 'http://localhost:%d' % PORT
from playwright.sync_api import sync_playwright
res = []
def check(ok, what): print(('ok   ' if ok else 'FAIL ') + what); res.append(bool(ok))
t = tempfile.mkdtemp(prefix='desk-notes-', dir=os.path.dirname(os.path.abspath(__file__)))
root = t + '/site'; os.makedirs(root + '/desk')
subprocess.run([sys.executable, R + '/source/office/inject_sites.py', R + '/source/office/index.html', R + '/source/office/sites.json', root + '/index.html'], check=True, capture_output=True)
h = open(root + '/index.html').read().replace('__MY_EMAILS__', '[]'); open(root + '/index.html', 'w').write(h)
desk = lambda f: shutil.copy(f, root + '/desk/index.html')
desk(NEW)
HERE = R + '/source/practice'; state = t + '/sheet.json'
d = json.loads(subprocess.run(['node', '-e', "const F=require('%s/fixture.js');console.log(JSON.stringify(F.data()))" % HERE], capture_output=True, text=True, check=True).stdout)
d['Listings'].append(['19917 145th St E', 'Practice', 1, 'Pending', '', '', 'https://claude.ai/artifact/E6iKnuAbJ77ML5sArMqhEq#desk', '', '2026-11-01', ''])
json.dump(d, open(state, 'w')); json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY}, open(state + '.props', 'w'))
srv = None
def start():
    global srv
    srv = subprocess.Popen(['node', HERE + '/server.js', '--root', root, '--state', state, '--port', str(PORT)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for _ in range(80):
        try: urllib.request.urlopen(U + '/engine?api=ping', timeout=5); return
        except Exception: time.sleep(0.1)
def stop(): srv.terminate(); srv.wait()
notes = lambda: {r[2]: r for r in json.load(open(state)).get('Desk notes', [])[1:]}
history = lambda: json.load(open(state)).get('Desk notes history', [])[1:]
start()
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
        def session():
            ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1); pg = ctx.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.goto(U + '/'); pg.wait_for_timeout(1200)
            if pg.locator('#keyf').count(): pg.fill('#keyf [name=k]', KEY); pg.locator('#keyf').evaluate('f => f.requestSubmit()'); pg.wait_for_timeout(2000)
            return ctx, pg, errs
        def book(pg): pg.goto(U + '/desk/#home-book'); pg.reload(); pg.wait_for_timeout(3000)   # a fresh open, even if already there
        def write(pg, text):
            pg.locator('[data-act=edit][data-v="home-note"]').first.click(); pg.wait_for_timeout(300)
            pg.fill('form[data-form="book-note"] textarea', text); pg.locator('form[data-form="book-note"] button').click(); pg.wait_for_timeout(2500)
        body = lambda pg: pg.inner_text('body')
        def shot(pg, name):   # the note's section, as it looks on the phone
            el = pg.locator('[data-note-conflict], [data-note-synced], [data-note-held]').first
            if el.count(): el.scroll_into_view_if_needed(); pg.evaluate('() => window.scrollBy(0, -260)')
            pg.screenshot(path=OUT + '/' + name)
        print('1. Phone: save a Desk note')
        A, pa, ea = session(); book(pa)
        n1 = 'Practice home book note, version one.'
        write(pa, n1); shot(pa, '1-saved.png')
        row = notes().get('homeBookNote')
        check(row and row[3] == n1 and row[4] == 1 and row[0] == 'artifact-E6iKnuAbJ77ML5sArMqhEq', 'the note is in the pretend Sheet, version 1, under this Desk’s link from Listings (%s)' % (row[:5] if row else None))
        check(pa.locator('[data-note-synced]').count() > 0, 'the Desk says it’s on all signed-in devices')
        print('2. Phone: refresh')
        pa.reload(); pa.wait_for_timeout(3500)
        check(n1 in body(pa), 'after a refresh the phone still shows the note')
        print('3. Laptop: a second signed-in browser')
        Bx, pb, eb = session(); book(pb); shot(pb, '3-second-device.png')
        check(n1 in body(pb), 'the second device shows the note')
        print('4. Both edit: the laptop edits from version 1 after the phone saved version 2')
        n2 = 'Practice note, version two, from the phone.'; write(pa, n2)
        check(notes()['homeBookNote'][3] == n2 and notes()['homeBookNote'][4] == 2, 'phone saved version 2')
        n3 = 'Practice note from the laptop, started from version one.'; write(pb, n3); shot(pb, '4-conflict.png')
        check(notes()['homeBookNote'][3] == n2, 'the older edit did not overwrite the newer note')
        check(n3 in body(pb) and pb.locator('[data-note-conflict]').count() > 0 and n2 in pb.inner_text('[data-note-conflict]'), 'the laptop keeps its own note and shows the other version to choose from')
        pb.reload(); pb.wait_for_timeout(3500)
        check(n3 in body(pb) and pb.locator('[data-note-conflict]').count() > 0, 'after a refresh the laptop still has its note and the choice')
        pb.locator('[data-act="note-keep"]').click(); pb.wait_for_timeout(2500)
        check(notes()['homeBookNote'][3] == n3 and notes()['homeBookNote'][4] == 3, '“Keep mine everywhere” saves it as version 3')
        pa.reload(); pa.wait_for_timeout(3500)
        check(n3 in body(pa), 'the phone picks it up on its next open')
        check([r[4] for r in history()] == ['Practice home book note, version one.', n2], 'every replaced version is kept in Desk notes history (backup)')
        print('5. Phone: save while the engine can’t be reached')
        cut = lambda r: r.abort(); A.route('**/engine', cut)   # the site loads; only the engine can't be reached
        n4 = 'Practice note written with no connection.'; write(pa, n4)
        check(n4 in body(pa) and pa.locator('[data-note-held]').count() > 0, 'the note stays on the phone, marked as not on other devices yet')
        pa.reload(); pa.wait_for_timeout(3500)
        check(n4 in body(pa), 'it survives a refresh while still offline')
        check(notes()['homeBookNote'][3] != n4, 'nothing reached the Sheet while cut off')
        A.unroute('**/engine', cut); pa.reload(); pa.wait_for_timeout(4000)
        check(notes()['homeBookNote'][3] == n4 and pa.locator('[data-note-synced]').count() > 0, 'when the engine is back, the next open sends it (version %s)' % notes()['homeBookNote'][4])
        book(pb); check(n4 in body(pb), 'and the laptop sees it')
        # The Desk to roll back to is the live one (office.ranchpnw.com/desk), which already syncs these notes (since Dec 5, 2026): a
        # rollback must keep every note on the shared record, and nothing written in either build may be lost or land twice.
        print('6. Roll back to the live Desk, then forward again')
        desk(OLD); pa.reload(); pa.wait_for_timeout(3500); pa.goto(U + '/desk/#home-book'); pa.wait_for_timeout(3000)
        check(n4 in body(pa) and pa.locator('[data-note-synced]').count() > 0, 'the live Desk opens with the note, saved across devices')
        n5 = 'Practice note edited in the older Desk.'; write(pa, n5)
        check(notes()['homeBookNote'][3] == n5, 'an edit in the older Desk reaches the shared record too (version %s)' % notes()['homeBookNote'][4])
        v5 = len(history()); desk(NEW); pa.reload(); pa.wait_for_timeout(4000)
        check(n5 in body(pa) and pa.locator('[data-note-synced]').count() > 0 and pa.locator('[data-note-conflict]').count() == 0 and notes()['homeBookNote'][3] == n5 and len(history()) == v5,
              'back on the new Desk, the edit made during the rollback is there, saved across devices, and nothing is sent again')
        print('7. An edit made in the older Desk with no connection, while another device saved a different note')
        desk(OLD); C, pc, ec = session(); book(pc)   # a third device, on the older Desk
        cutc = lambda r: r.abort(); C.route('**/engine', cutc)
        n6 = 'Practice note written on a third device in the older Desk, offline.'; write(pc, n6)
        check(n6 in body(pc) and pc.locator('[data-note-held]').count() > 0 and notes()['homeBookNote'][3] == n5, 'the older Desk keeps it on that device, marked as not on other devices yet')
        n6b = 'Practice note saved on the phone meanwhile.'; write(pa, n6b)
        desk(NEW); C.unroute('**/engine', cutc); book(pc); shot(pc, '7-existing-note.png')
        check(n6 in body(pc) and pc.locator('[data-note-conflict]').count() > 0 and n6b in pc.inner_text('[data-note-conflict]') and notes()['homeBookNote'][3] == n6b,
              'forward on the new Desk: its own note is kept and offered next to the saved one; nothing is overwritten')
        pc.locator('[data-act="note-take"]').click(); pc.wait_for_timeout(800)
        check(n6b in body(pc) and pc.locator('[data-note-conflict]').count() == 0, '“Use that version” takes the saved note')
        print('8. A save lands but its answer is lost; the older Desk checks it before changing the note')
        def lose(r):   # the engine gets the save and writes it; the phone never hears back
            if 'deskNote' in (r.request.post_data or '') and '"save"' in (r.request.post_data or ''): r.fetch(); r.abort()
            else: r.continue_()
        book(pa); A.route('**/engine', lose)
        n7 = 'Practice note whose answer was lost.'; write(pa, n7)
        A.unroute('**/engine', lose)
        check(notes()['homeBookNote'][3] == n7 and pa.locator('[data-note-held]').count() > 0, 'the Sheet has it; the phone still marks it as not yet on other devices')
        desk(OLD); pa.reload(); pa.wait_for_timeout(3500); pa.goto(U + '/desk/#home-book'); pa.wait_for_timeout(3000)
        n8 = 'Practice note changed in the older Desk after that save was unanswered.'; write(pa, n8)
        desk(NEW); book(pa); shot(pa, '8-lost-answer.png')
        check(n8 in body(pa) and notes()['homeBookNote'][3] == n8 and pa.locator('[data-note-synced]').count() > 0 and pa.locator('[data-note-conflict]').count() == 0,
              'the older Desk checked the lost answer first, then sent the change; forward again, it is saved across devices')
        check([r[4] for r in history()].count(n7) == 1, 'the save whose answer was lost landed exactly once')
        errs = ea + eb + ec
        check(not errs, 'no script errors in any session' + (': ' + errs[0][:200] if errs else ''))
        ops = json.loads(urllib.request.urlopen(U + '/__practice/log').read())['ops']
        print('engine calls:', {k: v for k, v in ops.items() if 'desk' in k.lower()}, '· AI calls:', ops.get('ai', 0))
        b.close()
finally:
    stop(); shutil.rmtree(t, ignore_errors=True)
print('RESULT: %d of %d passed' % (sum(res), len(res)))
sys.exit(0 if all(res) else 1)
