"""Practice only: everyday Desk sync (office.ranchpnw.com/desk), Chris's deal notes and deal checklist, against the practice engine
and a pretend Sheet. Two signed-in browser sessions: a phone (iPhone 13 emulation) and a laptop, plus a third for a device that had
values before it ever synced. Covers: save a note and check off an item on the phone, refresh, see both on the laptop under the same
deal; offline edits that stay and sync when the connection returns; edits from both at once (both kept, a choice shown, nothing lost);
a mismatched Desk binding and another listing refused; the off switch keeping work on the device; device-only values kept on first
sync; and no outward action (no mail, no drafts, no AI, no seller-facing tab changed).
Usage: rehearse_desk_sync.py <homes worktree> <new built desk/index.html> <out dir>
The Desk is the 19917 Desk, so the pretend Sheet gets a practice copy of that one Listings row; every note and item is made up."""
import json, os, shutil, subprocess, sys, tempfile, time, urllib.request
R, NEW, OUT = sys.argv[1:4]; os.makedirs(OUT, exist_ok=True)
PORT = 8794; KEY = 'practice-office-key-0123456789abcdef'; U = 'http://localhost:%d' % PORT
LINK = 'E6iKnuAbJ77ML5sArMqhEq'; DESKCELL = 'https://claude.ai/artifact/%s#desk' % LINK; ADDR = '19917 145th St E'
from playwright.sync_api import sync_playwright
res = []
def check(ok, what): print(('ok   ' if ok else 'FAIL ') + what); res.append(bool(ok))
t = tempfile.mkdtemp(prefix='desk-sync-', dir=os.path.dirname(os.path.abspath(__file__)))
root = t + '/site'; os.makedirs(root + '/desk')
subprocess.run([sys.executable, R + '/source/office/inject_sites.py', R + '/source/office/index.html', R + '/source/office/sites.json', root + '/index.html'], check=True, capture_output=True)
h = open(root + '/index.html').read().replace('__MY_EMAILS__', '[]'); open(root + '/index.html', 'w').write(h)
shutil.copy(NEW, root + '/desk/index.html')
HERE = R + '/source/practice'; state = t + '/sheet.json'
d = json.loads(subprocess.run(['node', '-e', "const F=require('%s/fixture.js');console.log(JSON.stringify(F.data()))" % HERE], capture_output=True, text=True, check=True).stdout)
d['Listings'].append([ADDR, 'Practice', 1, 'Pending', '', '', DESKCELL, '', '2026-11-01', ''])
json.dump(d, open(state, 'w')); json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY}, open(state + '.props', 'w'))
srv = None
def start():
    global srv
    srv = subprocess.Popen(['node', HERE + '/server.js', '--root', root, '--state', state, '--port', str(PORT)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for _ in range(80):
        try: urllib.request.urlopen(U + '/engine?api=ping', timeout=5); return
        except Exception: time.sleep(0.1)
def stop(): srv.terminate(); srv.wait()
def restart(edit_sheet=None, props=None):   # the engine restarts with a changed Sheet or Script properties (as Chris would change them)
    stop()
    if edit_sheet: s = json.load(open(state)); edit_sheet(s); json.dump(s, open(state, 'w'))
    if props is not None: pr = json.load(open(state + '.props')); pr.update(props); [pr.pop(k) for k, v in list(pr.items()) if v is None]; json.dump(pr, open(state + '.props', 'w'))
    start()
sheet = lambda: json.load(open(state))
rows = lambda: [r for r in sheet().get('Desk notes', [])[1:]]
note = lambda k: next((r for r in rows() if r[2] == k), None)
item = lambda words: next((r for r in rows() if str(r[2]).startswith('task-') and str(r[3])[4:] == words), None)
history = lambda: sheet().get('Desk notes history', [])[1:]
start()
# the engine's own 15-minute pass (ripple_) runs on any office call, Desk sync or not; run it once first so the Sheet we compare
# against already has what that pass makes, and every difference at the end comes from this rehearsal
for _ in range(2): urllib.request.urlopen(U + '/__practice/ripple').read()   # its first pass only takes stock; the second makes its tabs
before = sheet()
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/opt/pw-browsers/chromium')
        phone_dev = {k: v for k, v in p.devices['iPhone 13'].items() if k != 'default_browser_type'}
        def session(phone):
            ctx = b.new_context(**phone_dev) if phone else b.new_context(viewport={'width': 1280, 'height': 800})
            pg = ctx.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.goto(U + '/'); pg.wait_for_timeout(1200)
            if pg.locator('#keyf').count(): pg.fill('#keyf [name=k]', KEY); pg.locator('#keyf').evaluate('f => f.requestSubmit()'); pg.wait_for_timeout(2000)
            return ctx, pg, errs
        def desk(pg): pg.goto(U + '/desk/#desk'); pg.reload(); pg.wait_for_timeout(3500); pg.wait_for_selector('#dealwork', timeout=15000)
        W = lambda pg: pg.inner_text('#dealwork')
        def write(pg, text):
            pg.locator('#dealwork [data-act=edit][data-v="deal-note"]').click(); pg.wait_for_timeout(300)
            pg.fill('#dealwork form[data-form="book-note"] textarea', text); pg.locator('#dealwork form[data-form="book-note"] button:has-text("Save note")').click(); pg.wait_for_timeout(2000)
        def add(pg, words):
            pg.fill('#dealwork form[data-form="task-add"] input[name=text]', words); pg.locator('#dealwork form[data-form="task-add"] button').click(); pg.wait_for_timeout(2000)
        row = lambda pg, words: pg.locator('#dealwork [data-task]', has_text=words).first
        def tick(pg, words): row(pg, words).locator('input[data-act="task-tick"]').click(); pg.wait_for_timeout(2000)
        ticked = lambda pg, words: row(pg, words).locator('input[data-act="task-tick"]').is_checked()
        def shot(pg, name): pg.locator('#dealwork').scroll_into_view_if_needed(); pg.screenshot(path=OUT + '/' + name)
        synced = lambda pg: pg.locator('#dealwork [data-note-synced]').count() > 0 and pg.locator('#dealwork [data-tasks-synced]').count() > 0

        print('1. Phone (iPhone 13): save a deal note and check off a checklist item')
        A, pa, ea = session(True); desk(pa)
        n1 = 'Practice deal note: lender wants the HOA certificate by Friday.'; t1 = 'Order the practice appraisal'; t2 = 'Send the practice HOA docs to escrow'
        write(pa, n1); add(pa, t1); add(pa, t2); tick(pa, t1); shot(pa, '1-phone-saved.png')
        r = note('dealNote'); i1 = item(t1)
        check(r and r[3] == n1 and r[4] == 1 and r[0] == 'artifact-' + LINK and r[1] == ADDR, 'the deal note is in the pretend Sheet, version 1, under this Desk’s key and home (%s)' % (r[:5] if r else None))
        check(i1 and i1[3] == '[x] ' + t1 and i1[4] == 2 and i1[0] == 'artifact-' + LINK, 'the checked item is its own record: added (v1), checked off (v2) (%s)' % (i1[2:5] if i1 else None))
        check(synced(pa) and 'Saved across devices' in W(pa), 'the phone says “Saved across devices” only now the shared record has both')
        print('2. Phone: refresh')
        desk(pa)
        check(n1 in W(pa) and ticked(pa, t1) and not ticked(pa, t2), 'after a refresh the phone shows the note and the checked item')
        print('3. Laptop: a second signed-in browser, same deal')
        Bx, pb, eb = session(False); desk(pb); shot(pb, '3-laptop.png')
        check(n1 in W(pb) and ticked(pb, t1) and not ticked(pb, t2) and synced(pb), 'the laptop shows the same note and the same checked item')

        print('4. Phone offline: edits stay and sync when the connection returns')
        n2 = 'Practice deal note, edited with no connection.'
        A.set_offline(True); write(pa, n2); tick(pa, t2); shot(pa, '4-phone-offline.png')
        check(n2 in W(pa) and ticked(pa, t2), 'offline, the phone keeps the new note and the checked item')
        check('will sync' in W(pa) and pa.locator('#dealwork [data-note-held]').count() > 0 and pa.locator('#dealwork [data-tasks-held]').count() > 0 and 'Saved across devices' not in W(pa),
              'it says “Saved on this phone · will sync”, never “Saved across devices”')
        local = pa.evaluate("() => localStorage.getItem('lc.state') || ''")
        check(n2 in local and ('[x] ' + t2) in local, 'both are saved in this phone’s own storage while offline')
        check(note('dealNote')[3] == n1 and item(t2)[3] == '[ ] ' + t2, 'nothing reached the Sheet while offline')
        A.set_offline(False); pa.wait_for_timeout(4000)
        check(note('dealNote')[3] == n2 and item(t2)[3] == '[x] ' + t2, 'when the connection returns, both are sent without a refresh (note v%s, item v%s)' % (note('dealNote')[4], item(t2)[4]))
        check(synced(pa) and 'will sync' not in W(pa), 'and only then the phone says “Saved across devices”')
        desk(pb); check(n2 in W(pb) and ticked(pb, t2), 'the laptop sees both after a refresh')

        print('5. Both edit at once: nothing is lost, a choice is shown')
        desk(pa); desk(pb)   # both at the same versions
        n3 = 'Practice note from the phone, saved first.'; n4 = 'Practice note from the laptop, started from the same version.'
        write(pa, n3); write(pb, n4); shot(pb, '5-laptop-conflict.png')
        check(note('dealNote')[3] == n3, 'the laptop’s older edit did not overwrite the phone’s')
        cb = pb.locator('#dealwork [data-note-conflict="dealNote"]')
        check(cb.count() > 0 and 'Two versions, pick one' in cb.inner_text() and n3 in cb.inner_text() and n4 in cb.inner_text(), 'the laptop shows “Two versions, pick one” with both notes')
        check(pb.locator('#dealwork [data-note-synced]').count() == 0, 'the laptop never says “Saved across devices” for its version')
        k2 = item(t2)[2]
        tick(pa, t2)   # phone unchecks item 2
        row(pb, t2).locator('[data-act="task-rm"]').click(); pb.wait_for_timeout(2000)   # laptop removes it, from the older version
        cc = pb.locator('#dealwork [data-note-conflict="%s"]' % k2)
        check(item(t2)[3] == '[ ] ' + t2 and cc.count() > 0 and ('To do: ' + t2) in cc.inner_text() and ('Removed: ' + t2) in cc.inner_text(), 'an item changed on both: the phone’s uncheck stands, the laptop’s removal is kept and offered')
        t3 = 'Confirm the practice walk-through time'
        add(pa, t3); desk(pb); k3 = item(t3)[2]
        tick(pa, t3); tick(pb, t3)   # both check the same item: the same answer, so nothing to choose
        check(item(t3)[3] == '[x] ' + t3 and pb.locator('#dealwork [data-note-conflict="%s"]' % k3).count() == 0 and ticked(pb, t3), 'both checking the same item agree: no choice to make, checked everywhere')
        desk(pb)
        check(pb.locator('#dealwork [data-note-conflict="dealNote"]').count() > 0 and n4 in W(pb), 'after a refresh the laptop still has its note and the choice')
        pb.locator('#dealwork [data-note-conflict="dealNote"] [data-act="note-keep"]').click(); pb.wait_for_timeout(2500)
        check(note('dealNote')[3] == n4 and n3 in [h[4] for h in history() if h[3] == 'dealNote'], '“Keep mine everywhere” saves the laptop’s note; the phone’s is kept in Desk notes history')
        pb.locator('#dealwork [data-note-conflict="%s"] [data-act="note-take"]' % k2).click(); pb.wait_for_timeout(800)
        check(not ticked(pb, t2) and pb.locator('#dealwork [data-note-conflict]').count() == 0 and item(t2)[3] == '[ ] ' + t2, '“Use that version” takes the phone’s item; no choice left')
        desk(pa); check(n4 in W(pa) and synced(pa), 'the phone picks up the kept note on its next open')

        print('6. Another listing, and a mismatched Desk binding, are refused')
        wrong = pa.evaluate("""() => Promise.all([
            window.RANCH_NOTES({ desk: 'L-19917', link: '%s', address: '4242 Practice Ln E', action: 'save', note: 'task-wrong00001', text: '[x] Wrong listing', base: 0, opId: 'op-wrong-listing-1' }),
            window.RANCH_NOTES({ desk: 'L-19917', link: 'SomeOtherDeskLink01', address: '%s', action: 'save', note: 'dealNote', text: 'Wrong Desk', base: 0, opId: 'op-wrong-desk-0001' })])""" % (LINK, ADDR))
        check(all(x.get('hold') and not x.get('ok') for x in wrong) and not any('Wrong' in str(r[3]) for r in rows()), 'a save aimed at another listing, or from another Desk’s link, is held and writes nothing')
        restart(lambda s: [r.__setitem__(6, 'https://claude.ai/artifact/AnotherDeskLink0001#desk') for r in s['Listings'][1:] if r[0] == ADDR])
        desk(pa); n5 = 'Practice note while the Listings row names another Desk.'; write(pa, n5)
        check(n5 in W(pa) and note('dealNote')[3] == n4 and 'Saved across devices' not in W(pa), 'when Listings names a different Desk: held, kept on the phone, nothing written, never “saved across devices”')
        restart(lambda s: [r.__setitem__(6, DESKCELL) for r in s['Listings'][1:] if r[0] == ADDR])
        desk(pa); check(note('dealNote')[3] == n5 and synced(pa), 'with the binding put back, the next open sends it')

        print('7. The off switch (DESK_NOTES_OFF=1) keeps work on the device')
        restart(props={'DESK_NOTES_OFF': '1'})
        desk(pa); t4 = 'Practice item added with the switch off'; add(pa, t4); tick(pa, t4); shot(pa, '7-off-switch.png')
        check(ticked(pa, t4) and item(t4) is None and 'will sync' in W(pa) and 'Saved across devices' not in W(pa), 'switched off: the item is added and checked on the phone, marked “will sync”, and nothing is written')
        desk(pa); check(ticked(pa, t4), 'it survives a refresh while switched off')
        restart(props={'DESK_NOTES_OFF': None})
        desk(pa); check(item(t4) and item(t4)[3] == '[x] ' + t4 and synced(pa), 'switched back on: the next open sends it')

        print('8. Values on a device before its first sync are kept, never overwritten by an empty shared one')
        desk(pb); write(pb, ''); check(note('dealNote')[3] == '' and note('dealNote')[4] > 1, 'the laptop clears the shared deal note (an empty shared value, v%s)' % note('dealNote')[4])
        # a third computer whose values were written before it ever synced (say, in an older Desk): typed with the engine out of
        # reach, then its sync records are dropped, so this device holds the values and has no idea of any shared version
        C, pc, ec = session(False); cut = lambda r: r.abort(); C.route('**/engine', cut); pc.goto(U + '/desk/#desk'); pc.wait_for_timeout(3500)
        write(pc, 'Practice note written on this computer before it ever synced.'); add(pc, 'Practice item only on this computer'); tick(pc, 'Practice item only on this computer'); pc.wait_for_timeout(1000)
        pc.evaluate("""() => { const s = JSON.parse(localStorage.getItem('lc.state')); delete s.noteSync; localStorage.setItem('lc.state', JSON.stringify(s)); }""")
        check(note('dealNote')[3] == '' and item('Practice item only on this computer') is None, 'nothing from the third computer reached the Sheet yet')
        C.unroute('**/engine', cut); desk(pc); shot(pc, '8-first-sync.png')
        cn = pc.locator('#dealwork [data-note-conflict="dealNote"]')
        check('before it ever synced' in W(pc) and cn.count() > 0 and note('dealNote')[3] == '', 'its own note is kept and offered next to the (empty) shared one; the shared one is not overwritten')
        check(item('Practice item only on this computer') and item('Practice item only on this computer')[3].startswith('[x]') and ticked(pc, 'Practice item only on this computer'), 'its own checked item, not on any other device yet, is sent and stays checked')
        pc.locator('#dealwork [data-note-conflict="dealNote"] [data-act="note-keep"]').click(); pc.wait_for_timeout(2500)
        check(note('dealNote')[3] == 'Practice note written on this computer before it ever synced.', '“Keep mine everywhere” sends it')

        print('8b. A shared record that went missing is sent again; an over-long note is kept to what the Sheet holds')
        gone = item(t1)[2]
        restart(lambda s: s.__setitem__('Desk notes', [r for r in s['Desk notes'] if r[2] != gone]))
        desk(pa); check(item(t1) and item(t1)[3] == '[x] ' + t1 and ticked(pa, t1) and synced(pa), 'an item whose row was deleted from the Sheet is sent again from the phone, still checked')
        longnote = 'Practice long note. ' * 230
        write(pa, longnote); local = pa.evaluate("() => JSON.parse(localStorage.getItem('lc.state')).tenants")
        held_here = [l.get('dealNote', '') for t in local.values() for k, l in t['listings'].items() if k == 'L-19917'][0]
        check(3990 <= len(note('dealNote')[3]) <= 4000 and held_here == note('dealNote')[3] and synced(pa), 'a note over 4,000 characters: the phone keeps exactly what the Sheet keeps, so “saved across devices” is true (Sheet %d, phone %d, labels %s)' % (len(note('dealNote')[3]), len(held_here), pa.locator('#dealwork [data-note-synced], #dealwork [data-note-held], #dealwork [data-here-only], #dealwork [data-note-conflict]').all_inner_texts()))

        print('9. No outward action')
        log = json.loads(urllib.request.urlopen(U + '/__practice/log').read())
        out = [k for k in log['ops'] if k.startswith('tool:') and not any(w in k for w in ('get_values', 'read', 'list', 'search', 'get_'))]
        check(not log['mail'] and not log['drafts'] and not log['ai'] and not out, 'no mail, no drafts, no AI, no outside writes (mail %d, drafts %d, AI %d, writes %s)' % (len(log['mail']), len(log['drafts']), len(log['ai']), out))
        now = sheet(); keep = ['Listings', 'Sellers', 'Seller updates', 'Seller timeline', 'Showing schedule', 'Showing agents', 'Offers', 'Leads', 'TC shadow']
        changed = [n for n in keep if json.dumps(now.get(n)) != json.dumps(before.get(n))]
        check(not changed and not any(n in now for n in ('Portal notes', 'Marketing changes', 'Seller questions')), 'no seller-facing or listing tab changed, and no portal or marketing tab was made (changed: %s)' % changed)
        added = sorted(n for n in now if n not in before)
        print('   tabs added:', added)
        check(added == ['Desk notes', 'Desk notes history'], 'the only new tabs are Desk notes and Desk notes history')
        errs = ea + eb + ec
        check(not errs, 'no script errors in any session' + (': ' + errs[0][:200] if errs else ''))
        print('engine calls:', {k: v for k, v in log['ops'].items()})
        b.close()
finally:
    stop(); shutil.rmtree(t, ignore_errors=True)
print('RESULT: %d of %d passed' % (sum(res), len(res)))
sys.exit(0 if all(res) else 1)
