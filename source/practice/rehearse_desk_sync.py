"""Practice only: everyday Desk sync (office.ranchpnw.com/desk), Chris's deal notes and deal checklist, against the practice engine
and a pretend Sheet. Two signed-in browser sessions: a phone (iPhone 13 emulation) and a laptop, plus a third for a device that had
values before it ever synced. Covers: save a note and check off an item on the phone, refresh, see both on the laptop under the same
deal; offline edits that stay and sync when the connection returns; edits from both at once (both kept, a choice shown, nothing lost);
a mismatched Desk binding and another listing refused; the off switch keeping work on the device; device-only values kept on first
sync; and no outward action (no mail, no drafts, no AI, no seller-facing tab changed).
Usage: rehearse_desk_sync.py <homes worktree> <new built desk/index.html> <out dir> <live desk/index.html (office repo main)> <earlier Desk>
<live desk>: the Desk on office.ranchpnw.com/desk now (it syncs), for the rollback in 8f. <earlier Desk>: a Desk from before this sync,
which kept notes in its own snapshot (lc.state), for the upgrade and quarantine cases 8d and 8e: office repo 7ebfdb9:desk/index.html.
The Desk is the 19917 Desk, so the pretend Sheet gets a practice copy of that one Listings row; every note and item is made up."""
import json, os, shutil, subprocess, sys, tempfile, time, urllib.request
if len(sys.argv) < 6: sys.exit(__doc__)
R, NEW, OUT, LIVE, EARLIER = sys.argv[1:6]; os.makedirs(OUT, exist_ok=True)
if 'lc.unc.' in open(EARLIER).read(): sys.exit('8d and 8e need a Desk from before this sync (it keeps notes in lc.state) as the 5th argument')
PORT = int(os.environ.get("REHEARSE_PORT", "8794")); KEY = 'practice-office-key-0123456789abcdef'; U = 'http://localhost:%d' % PORT
LINK = 'E6iKnuAbJ77ML5sArMqhEq'; DESKCELL = 'https://claude.ai/artifact/%s#desk' % LINK; ADDR = '19917 145th St E'
from playwright.sync_api import sync_playwright
res = []

# the web Desk keeps notes under lc.notes.<listing>.<sign-in>.<Desk link>; this finds the one for the sign-in now in the browser
NK = """(() => { const k = localStorage.getItem('ranch.officeKey') || ''; let h = 2166136261; for (let i = 0; i < k.length; i++) h = Math.imul(h ^ k.charCodeAt(i), 16777619);
  const pre = 'lc.notes.L-19917.' + (h >>> 0).toString(36) + '.'; return Object.keys(localStorage).find(x => x.startsWith(pre)) || ''; })()"""
def notes_rec(pg):
    return json.loads(pg.evaluate("() => localStorage.getItem(" + NK + ") || 'null'") or 'null') or {}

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
        local = pa.evaluate("() => localStorage.getItem(" + NK + ") || ''")
        check(n2 in local and ('[x] ' + t2) in local, 'both are saved in this phone’s own storage while offline')
        check(note('dealNote')[3] == n1 and item(t2)[3] == '[ ] ' + t2, 'nothing reached the Sheet while offline')
        A.set_offline(False); pa.wait_for_timeout(4000)
        check(note('dealNote')[3] == n2 and item(t2)[3] == '[x] ' + t2, 'when the connection returns, both are sent without a refresh (note v%s, item v%s)' % (note('dealNote')[4], item(t2)[4]))
        check(synced(pa) and 'will sync' not in W(pa), 'and only then the phone says “Saved across devices”')
        desk(pb); check(n2 in W(pb) and ticked(pb, t2), 'the laptop sees both after a refresh')

        print('4b. A save that is still out when the page goes away, quick edits, a browser that won’t keep it, an offline removal, a refusal')
        is_save = lambda r: '"action":"save"' in (r.request.post_data or '')
        hold = lambda r: None if is_save(r) else r.continue_()   # saves never answered; reads go through
        local_note = lambda pg: notes_rec(pg).get('fields', {}).get('dealNote', '')
        def save_fast(pg, text):
            pg.locator('#dealwork [data-act=edit][data-v="deal-note"]').click(); pg.fill('#dealwork form[data-form="book-note"] textarea', text)
            pg.locator('#dealwork form[data-form="book-note"] button:has-text("Save note")').click()
        A.route('**/engine', hold); n6 = 'Practice note saved while its request was still out.'
        save_fast(pa, n6); pa.wait_for_timeout(60); pa.reload(); pa.wait_for_timeout(3500)
        check(n6 in W(pa) and local_note(pa) == n6 and pa.locator('#dealwork [data-note-held]').count() > 0 and pa.locator('#dealwork [data-note-synced]').count() == 0, 'reloaded 60 ms after Save with the request still out: the note is on the phone, marked “will sync” (%s / %s)' % (local_note(pa)[:40], W(pa)[:200].replace('\n', ' | ')))
        check(note('dealNote')[3] == n2, 'and nothing was claimed or written while it was out')
        A.unroute('**/engine', hold); pa.evaluate("() => window.dispatchEvent(new Event('online'))"); pa.wait_for_timeout(3000)
        check(note('dealNote')[3] == n6 and synced(pa), 'once requests go through, it is sent and only then reads “Saved across devices”')
        n7, n8 = 'Practice quick edit one.', 'Practice quick edit two, right after.'
        save_fast(pa, n7); pa.wait_for_timeout(150); save_fast(pa, n8); pa.wait_for_timeout(60); pa.reload(); pa.wait_for_timeout(4500)
        check(local_note(pa) == n8 and note('dealNote')[3] == n8 and n8 in W(pa) and synced(pa), 'two quick edits then an instant reload: the second one is what the phone and the Sheet hold (Sheet v%s)' % note('dealNote')[4])
        A.set_offline(True); pa.evaluate("() => { const s = Storage.prototype.setItem; window.__keep = s; Storage.prototype.setItem = function (k, v) { if (String(k).indexOf('lc.') === 0) throw new Error('QuotaExceededError'); return s.call(this, k, v); }; }")
        n9 = 'Practice note this browser refuses to keep.'; save_fast(pa, n9); pa.wait_for_timeout(1500)
        un = pa.locator('#dealwork [data-note-unsaved="dealNote"]')
        check(un.count() > 0 and 'Not saved on this phone' in un.inner_text() and un.locator('[data-act="note-copy"]').count() > 0 and pa.locator('#dealwork [data-note-held]').count() == 0 and n9 in W(pa),
              'a browser that won’t keep it: “Not saved on this phone” with Copy, never “will sync”, and the words stay on screen')
        pa.evaluate("() => { Storage.prototype.setItem = window.__keep; }"); A.set_offline(False); pa.wait_for_timeout(2500)   # coming back online sends it on its own
        if un.count(): un.locator('[data-act="note-retry"]').click(); pa.wait_for_timeout(3000)
        check(note('dealNote')[3] == n9 and synced(pa) and local_note(pa) == n9, 'storage back and connected: it is kept here and sent')
        held = []
        def hold2(r):
            if is_save(r): held.append(r)
            else: r.continue_()
        A.route('**/engine', hold2)
        pa.evaluate("() => { window.__toasts = []; new MutationObserver(m => m.forEach(x => x.addedNodes.forEach(n => { if (n.classList && n.classList.contains('toast')) window.__toasts.push(n.textContent); }))).observe(document.body, { childList: true }); }")
        n10, n11 = 'Practice edit whose answer comes back late.', 'Practice newer edit made while the first was out.'
        save_fast(pa, n10); pa.wait_for_timeout(400); save_fast(pa, n11); pa.wait_for_timeout(400)
        check(len(held) == 1, 'one save at a time: the newer edit waits for the first answer')
        held.pop(0).continue_(); pa.wait_for_timeout(1500)
        toasts = pa.evaluate('() => window.__toasts')
        check(note('dealNote')[3] == n10 and len(held) == 1 and not any('Saved across devices' in x for x in toasts) and any('will sync' in x for x in toasts)
              and pa.locator('#dealwork [data-note-held]').count() > 0 and pa.locator('#dealwork [data-note-synced]').count() == 0 and n11 in W(pa),
              'the first answer lands while the newer edit is still out: the toast and the field both say “will sync”, never “Saved across devices” (%s)' % toasts)
        held.pop(0).continue_(); A.unroute('**/engine', hold2); pa.wait_for_timeout(2500)
        check(note('dealNote')[3] == n11 and synced(pa), 'when the newer edit lands, then it reads “Saved across devices”')
        v = note('dealNote')[4]; pa.evaluate("() => window.dispatchEvent(new Event('online'))"); pa.wait_for_timeout(2000)
        check(note('dealNote')[4] == v, 'nothing already shared is saved again (no extra version)')
        A.set_offline(True); n12 = 'Practice note written offline, then Start over tapped.'; save_fast(pa, n12); pa.wait_for_timeout(800)
        def tap(act): pa.evaluate("a => { const b = document.createElement('button'); b.dataset.act = a; b.hidden = true; document.body.appendChild(b); b.click(); b.remove(); }", act); pa.wait_for_timeout(500)
        tap('sim-reset'); blk = pa.locator('[data-reset-blocked]')
        check(blk.count() > 0 and 'copy or discard each one' in blk.inner_text(), 'Start over with an offline edit waiting: paused, says why and where to copy or discard it')
        tap('close'); tap('reset-yes'); pa.wait_for_timeout(300)
        check(pa.locator('[data-reset-blocked]').count() > 0, 'and the confirm step itself is guarded too')
        tap('close'); pa.goto(U + '/desk/#desk'); pa.wait_for_timeout(2500)
        check(local_note(pa) == n12 and n12 in W(pa) and pa.locator('#dealwork [data-note-held], #dealwork [data-here-only]').count() > 0, 'the offline edit is still there and still waiting')
        A.set_offline(False); pa.evaluate("() => window.dispatchEvent(new Event('online'))"); pa.wait_for_timeout(3000)
        check(note('dealNote')[3] == n12 and synced(pa), 'back online it is sent; then nothing holds Start over back')
        print('4c. Two tabs of the Desk in the same browser, saving while offline')
        jcount = lambda pg: pg.evaluate("() => Object.keys(localStorage).filter(k => k.indexOf('lc.op.') === 0).length")
        cutsave = lambda r: r.abort() if is_save(r) else r.continue_()
        pa2 = A.new_page(); pa2.on('pageerror', lambda e: ea.append(str(e))); desk(pa2)
        A.route('**/engine', cutsave)
        nA, nB, tB = 'Practice note from tab one.', 'Practice note from tab two.', 'Practice item from tab two'
        save_fast(pa, nA); pa.wait_for_timeout(300); add(pa2, tB); save_fast(pa2, nB)
        pa.wait_for_timeout(1500); pa2.wait_for_timeout(1500)   # both tabs' 700 ms whole-Desk saves have fired; the later one wrote over the other
        check(jcount(pa) >= 3, 'each unsent change has its own journal entry (%d)' % jcount(pa))
        pa.close(); pa2.close()
        pa = A.new_page(); pa.on('pageerror', lambda e: ea.append(str(e))); pa.goto(U + '/desk/#desk'); pa.wait_for_timeout(3500); pa.wait_for_selector('#dealwork', timeout=15000)
        cf = pa.locator('#dealwork [data-note-conflict="dealNote"]')
        check(cf.count() > 0 and nA in cf.inner_text() and nB in cf.inner_text() and 'another tab' in cf.inner_text(), 'reopened: the two tabs’ different notes are both there, as an explicit choice')
        check(row(pa, tB).count() > 0 and 'will sync' in row(pa, tB).inner_text(), 'the other tab’s new item is back too, waiting to send')
        check(note('dealNote')[3] == n12 and item(tB) is None, 'nothing reached the Sheet while saves were failing')
        j0 = jcount(pa); pa.evaluate("() => { const b = document.createElement('button'); b.dataset.act = 'tone'; b.dataset.v = 'celebratory'; b.hidden = true; document.body.appendChild(b); b.click(); b.remove(); }"); pa.wait_for_timeout(1500)   # an unrelated change and its whole-Desk save
        tap('sim-reset'); tap('close'); tap('reset-yes'); tap('close')
        check(jcount(pa) == j0 and pa.locator('#dealwork [data-note-conflict="dealNote"]').count() > 0, 'an ordinary save and a Start over attempt leave every journal entry in place (%d)' % jcount(pa))
        A.unroute('**/engine', cutsave); pa.evaluate("() => window.dispatchEvent(new Event('online'))"); pa.wait_for_timeout(3000)
        check(item(tB) and item(tB)[3] == '[ ] ' + tB and note('dealNote')[3] == n12, 'back online: the item syncs; the note waits for the choice')
        pa.locator('#dealwork [data-note-conflict="dealNote"] [data-act="note-keep"]').click(); pa.wait_for_timeout(3000)
        check(note('dealNote')[3] == nB and synced(pa) and jcount(pa) == 0, 'Keep this one sends it; every journal entry is gone once confirmed')
        tap('sim-reset'); check(pa.locator('[data-reset-blocked]').count() == 0, 'with nothing waiting, Start over is no longer paused'); tap('close')
        t5 = 'Practice item removed offline'; add(pa, t5); k5 = item(t5)[2]
        A.route('**/engine', lambda r: r.abort() if is_save(r) else r.continue_())
        row(pa, t5).locator('[data-act="task-rm"]').click(); pa.wait_for_timeout(1500)
        r5 = row(pa, t5)
        check(r5.count() > 0 and 'removed on this phone, will sync' in r5.inner_text() and r5.locator('[data-act="task-undo"]').count() > 0 and pa.locator('#dealwork [data-tasks-synced]').count() == 0 and pa.locator('#dealwork [data-tasks-held] [data-act="notes-retry"]').count() > 0,
              'a removal that couldn’t be sent stays on the list, struck through, “will sync”, with Undo and Try now; the list never reads synced')
        pa.reload(); pa.wait_for_timeout(3500)
        check(row(pa, t5).count() > 0 and 'removed on this phone' in row(pa, t5).inner_text() and pa.locator('#dealwork [data-tasks-synced]').count() == 0, 'it is still there, still waiting, after a reload')
        desk(pb); check(row(pb, t5).count() > 0 and not ticked(pb, t5) and item(t5)[3] == '[ ] ' + t5, 'before it is confirmed, the laptop still shows the item (the Sheet has it open)')
        A.unroute('**/engine'); pa.locator('#dealwork [data-act="notes-retry"]').click(); pa.wait_for_timeout(3000)
        check(item(t5)[3] == '[-] ' + t5 and row(pa, t5).count() == 0 and synced(pa), 'Try now sends the removal; once confirmed it leaves the phone’s list')
        desk(pb); check(row(pb, t5).count() == 0, 'and after that the laptop no longer shows it')
        full = json.dumps({'ok': False, 'refused': True, 'code': 'full', 'reason': 'Your checklist already holds 80 items. Remove one first.'})
        A.route('**/engine', lambda r: r.fulfill(status=200, content_type='application/json', body=full) if is_save(r) else r.continue_())
        t6 = 'Practice item the full list turns away'; add(pa, t6)
        rf = row(pa, t6).locator('[data-note-refused]')
        check(rf.count() > 0 and '80 items' in rf.inner_text() and all(rf.locator('[data-act="%s"]' % a).count() for a in ('note-retry', 'note-copy', 'note-discard')) and 'will sync' not in row(pa, t6).inner_text() and pa.locator('#dealwork [data-tasks-stuck]').count() > 0,
              'a refusal shows its reason with Try again, Copy and Discard, and never “will sync”')
        pa.reload(); pa.wait_for_timeout(3500)
        check(row(pa, t6).locator('[data-note-refused]').count() > 0 and item(t6) is None, 'after a reload it still shows the refusal and nothing was sent again on its own')
        A.unroute('**/engine'); row(pa, t6).locator('[data-act="note-discard"]').click(); pa.wait_for_timeout(800)
        check(row(pa, t6).count() == 0 and item(t6) is None and synced(pa), 'Discard takes it off this phone; the Sheet never had it')

        print('4d. Reloads between offline edits, a third draft, entries from another sign-in, Discard while waiting, a snapshot that won’t save')
        conflict = lambda pg: pg.locator('#dealwork [data-note-conflict="dealNote"]')
        def online(pg): A.unroute('**/engine'); pg.evaluate("() => window.dispatchEvent(new Event('online'))"); pg.wait_for_timeout(3000)
        def reopen(pg): pg.reload(); pg.wait_for_timeout(3500); pg.wait_for_selector('#dealwork', timeout=15000)
        A.route('**/engine', cutsave)
        v1, v2 = 'Practice note v1, saved offline.', 'Practice note v2, saved offline after a reload.'
        save_fast(pa, v1); pa.wait_for_timeout(1500); reopen(pa); save_fast(pa, v2); pa.wait_for_timeout(1500)
        check(jcount(pa) == 1 and conflict(pa).count() == 0, 'save offline, reload, save again: the newer edit supersedes the one this tab brought back (%d entry)' % jcount(pa))
        online(pa)
        check(note('dealNote')[3] == v2 and synced(pa) and jcount(pa) == 0, 'back online: v2 is sent and confirmed, and no journal entry is left')
        reopen(pa)
        check(local_note(pa) == v2 and v2 in W(pa) and conflict(pa).count() == 0 and synced(pa), 'reopened: still v2, no choice, nothing reverts to v1')
        A.route('**/engine', cutsave)
        v3, v4 = 'Practice note v3, edit then reload.', 'Practice note v4, edit then reload again.'
        save_fast(pa, v3); pa.wait_for_timeout(1500); reopen(pa); save_fast(pa, v4); pa.wait_for_timeout(1500); reopen(pa)
        check(conflict(pa).count() == 0 and local_note(pa) == v4 and v4 in W(pa) and pa.locator('#dealwork [data-note-held]').count() > 0 and jcount(pa) == 1, 'edit, reload, edit, reload, all offline: no fake “another tab” choice, v4 waits to send')
        online(pa)
        check(note('dealNote')[3] == v4 and synced(pa) and jcount(pa) == 0, 'back online: v4 is the shared note')
        A.route('**/engine', cutsave)
        d0, d1, d2 = 'Practice draft one.', 'Practice draft two.', 'Practice draft three.'
        save_fast(pa, d0); pa.wait_for_timeout(1500)
        pa.evaluate("""([a, b]) => { const key = Object.keys(localStorage).find(k => k.indexOf('lc.op.') === 0), e = JSON.parse(localStorage.getItem(key)), pre = key.slice(0, key.lastIndexOf('.') + 1);
            [a, b].forEach((t, i) => localStorage.setItem(pre + 'op-practice-draft-' + i, JSON.stringify(Object.assign({}, e, { text: t, op: 'op-practice-draft-' + i, at: e.at + 1000 * (i + 1), tab: 'tother' + i })))); }""", [d1, d2])
        reopen(pa); seen = []
        for _ in range(3):
            if conflict(pa).count() == 0: break
            seen.append(conflict(pa).inner_text()); conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(1200)
        check(len(seen) == 2 and d2 in seen[0] and d1 in seen[0] and d0 in seen[1] and conflict(pa).count() == 0 and local_note(pa) == d2, 'three drafts of one note: each other draft is offered in turn, none comes back silently (%d choices)' % len(seen))
        online(pa)
        check(note('dealNote')[3] == d2 and synced(pa) and jcount(pa) == 0, 'the kept draft is sent; the journal is empty')
        # a sign-in switch on the same computer: an unsent edit made under one office key, then the Desk opened under another
        vs = 'Practice note left waiting under the first sign-in.'
        A.route('**/engine', cutsave); save_fast(pa, vs); pa.wait_for_timeout(1500)
        A.unroute('**/engine'); A.route('**/engine', lambda r: r.abort())   # the other sign-in never reaches the engine in this practice
        real_key = pa.evaluate("() => localStorage.getItem('ranch.officeKey')"); pa.evaluate("() => localStorage.setItem('ranch.officeKey', 'practice-other-office-key')")
        reopen(pa); ob = pa.locator('#dealwork [data-orphans]')
        # receipts kept under the first sign-in for saves with no journal entry left (an earlier save whose fate is still unknown) count too, once each
        ux = pa.evaluate("() => { const ks = Object.keys(localStorage), j = new Set(ks.filter(k => k.indexOf('lc.op.L-19917.') === 0).map(k => k.split('.').pop())); return ks.filter(k => k.indexOf('lc.unc.L-19917.') === 0).map(k => k.split('.').pop()).filter(o => !j.has(o)).length; }")
        print('   receipts under the first sign-in with no journal entry:', ux)
        check(ob.count() > 0 and ob.get_attribute('data-orphans') == str(1 + ux) and 'under a different sign-in or Desk link' in ob.inner_text() and 'Open the Desk with that sign-in and link' in ob.inner_text()
              and vs not in ob.inner_text() and pa.locator('[data-act="orphan-copy"], [data-act="orphan-discard"], [data-orphan]').count() == 0 and jcount(pa) == 1,
              'under another sign-in: only a count and how to get it back; no words, no Copy, no Discard, the entry untouched')
        pa.evaluate("() => localStorage.setItem('lc.op.L-19917.op-practice-broken', '{not json')")
        reopen(pa); check(pa.locator('#dealwork [data-orphans]').get_attribute('data-orphans') == str(2 + ux) and jcount(pa) == 2, 'an entry that can’t be read is counted too, and left alone')
        pa.evaluate("k => localStorage.setItem('ranch.officeKey', k)", real_key); A.unroute('**/engine'); A.route('**/engine', cutsave); reopen(pa)
        check(pa.locator('#dealwork [data-orphans]').get_attribute('data-orphans') == '1' and local_note(pa) == vs and vs in W(pa) and pa.locator('#dealwork [data-note-held] [data-act="note-discard"]').count() > 0,
              'back under the first sign-in: the edit is its own again, waiting to send, with Discard; only the unreadable one is still just counted')
        tap('sim-reset'); check(pa.locator('[data-reset-blocked]').count() > 0, 'its own waiting edit pauses Start over'); tap('close')
        online(pa)
        check(note('dealNote')[3] == vs and synced(pa) and jcount(pa) == 1, 'back online it is sent and confirmed; the unreadable entry is still there, untouched')
        tap('sim-reset'); check(pa.locator('[data-reset-blocked]').count() == 0 and jcount(pa) == 1, 'an entry this session can’t claim doesn’t pause Start over (the journal outlives a reset)'); tap('close')
        pa.evaluate("() => localStorage.removeItem('lc.op.L-19917.op-practice-broken')"); desk(pa); d2 = note('dealNote')[3]   # practice cleanup; the shared note is the baseline below
        A.set_offline(True)   # the browser knows it's offline: nothing goes out, so a Discard can say it never reached them
        v5, t7 = 'Practice note discarded while it waits.', 'Practice item discarded while it waits'
        save_fast(pa, v5); pa.wait_for_timeout(1500); add(pa, t7)
        hd = pa.locator('#dealwork [data-note-held] [data-act="note-discard"]')
        check(hd.count() > 0 and row(pa, t7).locator('[data-act="note-discard"]').count() > 0, 'a change waiting to send has its own Discard (the note and the new item)')
        hd.click(); pa.wait_for_timeout(800); row(pa, t7).locator('[data-act="note-discard"]').click(); pa.wait_for_timeout(800)
        check(local_note(pa) == d2 and row(pa, t7).count() == 0 and jcount(pa) == 0 and pa.locator('#dealwork [data-note-held]').count() == 0, 'Discard puts back the shared note, takes the item off, and leaves no journal entry')
        tap('sim-reset'); check(pa.locator('[data-reset-blocked]').count() == 0, 'with nothing waiting, Start over goes ahead'); tap('close'); A.set_offline(False); A.route('**/engine', cutsave)
        pa.evaluate("() => { const s = Storage.prototype.setItem; window.__keep2 = s; Storage.prototype.setItem = function (k, v) { if (k === 'lc.state') throw new Error('QuotaExceededError'); return s.call(this, k, v); }; }")
        v6 = 'Practice note the snapshot refuses but the journal keeps.'; save_fast(pa, v6); pa.wait_for_timeout(1500)
        check(pa.locator('#dealwork [data-note-held]').count() > 0 and pa.locator('#dealwork [data-note-unsaved]').count() == 0 and jcount(pa) == 1, 'the whole-Desk save fails but the journal keeps the edit: “will sync”, not “Not saved”')
        pa.evaluate("() => { Storage.prototype.setItem = window.__keep2; }"); online(pa)
        check(note('dealNote')[3] == v6 and synced(pa) and jcount(pa) == 0, 'back online it is sent and confirmed')

        print('4e. A choice that survives a reload, an older edit from a closed tab, Discard while a save is out, another tab here')
        def newtab(ctx):
            pg = ctx.new_page(); pg.on('pageerror', lambda e: ea.append(str(e))); pg.goto(U + '/desk/#desk'); pg.wait_for_timeout(3500); pg.wait_for_selector('#dealwork', timeout=15000); return pg
        for act, pick in (('note-keep', 1), ('note-take', 0)):
            dr = ['Practice draft from tab one (%s).' % act, 'Practice draft from tab two (%s).' % act]
            A.route('**/engine', cutsave); p1 = newtab(A); p2 = newtab(A)
            save_fast(p1, dr[0]); p1.wait_for_timeout(1200); save_fast(p2, dr[1]); p2.wait_for_timeout(1500)
            p1.close(); p2.close(); pa.close(); pa = newtab(A); reopen(pa)
            check(conflict(pa).count() > 0 and dr[0] in conflict(pa).inner_text() and dr[1] in conflict(pa).inner_text(), 'two tabs’ drafts, then a reload with the choice on screen: the choice is still there (%s)' % act)
            conflict(pa).locator('[data-act="%s"]' % act).click(); pa.wait_for_timeout(1500)
            check(conflict(pa).count() == 0 and jcount(pa) == 1, 'one tap settles it: the choice doesn’t come back and one entry is left to send (%d)' % jcount(pa))
            reopen(pa); check(conflict(pa).count() == 0 and dr[pick] in W(pa), 'and after another reload there is still no choice')
            online(pa); check(note('dealNote')[3] == dr[pick] and synced(pa) and jcount(pa) == 0, 'back online the picked draft is the shared note, and the journal is empty')
        held.clear(); A.route('**/engine', hold2)
        n13 = 'Practice note whose save is out when Discard would be tapped.'; save_fast(pa, n13); pa.wait_for_timeout(800)
        check(len(held) == 1 and pa.locator('#dealwork [data-note-held]').count() > 0 and pa.locator('#dealwork [data-act="note-discard"][data-v="dealNote"]:visible').count() == 0, 'while its save is out, the change offers no Discard')
        held.pop(0).continue_(); pa.wait_for_timeout(2000)
        check(note('dealNote')[3] == n13 and synced(pa) and pa.locator('#dealwork [data-act="note-discard"]').count() == 0, 'the answer lands: “Saved across devices”, and the Sheet has it')
        t8 = 'Practice item whose save is out'
        pa.fill('#dealwork form[data-form="task-add"] input[name=text]', t8); pa.locator('#dealwork form[data-form="task-add"] button').click(); pa.wait_for_timeout(800)
        check(len(held) == 1 and row(pa, t8).count() > 0 and row(pa, t8).locator('[data-act="note-discard"]:visible').count() == 0, 'a new checklist item whose save is out offers no Discard either')
        held.pop(0).continue_(); pa.wait_for_timeout(2000); A.unroute('**/engine', hold2)
        check(item(t8) and item(t8)[3] == '[ ] ' + t8 and synced(pa), 'and once answered it is on the shared list, saved across devices')
        n14, n15 = 'Practice older edit from a tab closed offline.', 'Practice newer edit, confirmed in another tab.'
        pB = newtab(A); A.route('**/engine', cutsave); pC = newtab(A); save_fast(pC, n14); pC.wait_for_timeout(1500); pC.close(); A.unroute('**/engine')
        write(pB, n15); v15 = note('dealNote')[4]; reopen(pB); cb = conflict(pB); ct = cb.inner_text() if cb.count() else ''
        check(note('dealNote')[3] == n15 and cb.count() > 0 and 'On all your devices' in ct and 'An edit from another tab on this phone, not sent' in ct and ct.index(n15) < ct.index(n14),
              'an older unsent edit from a closed tab doesn’t replace the newer shared note: the newer one stays on screen, the older one is offered and labelled as such')
        cb.locator('[data-act="note-take"]').click(); pB.wait_for_timeout(3000)
        check(note('dealNote')[3] == n14 and note('dealNote')[4] == v15 + 1 and conflict(pB).count() == 0 and synced(pB) and jcount(pB) == 0, 'Use that one sends it from the newer version (v%s), no second choice' % note('dealNote')[4])
        pB.close(); desk(pa)   # the first tab catches up first, so the only difference below is the one this case makes
        n16, n17 = 'Practice note v1 in the first tab.', 'Practice note v2 in a second tab that saw v1.'
        A.route('**/engine', cutsave); save_fast(pa, n16); pa.wait_for_timeout(1500)
        pB = newtab(A); save_fast(pB, n17); pB.wait_for_timeout(1500); A.unroute('**/engine')
        pa.evaluate("() => window.dispatchEvent(new Event('online'))"); pa.wait_for_timeout(2500)
        pB.evaluate("() => window.dispatchEvent(new Event('online'))"); pB.wait_for_timeout(2500)
        cb = conflict(pB)
        check(note('dealNote')[3] == n16 and cb.count() > 0 and 'From another tab on this phone' in cb.inner_text() and 'your other device' not in cb.inner_text(), 'a version that came from another tab in this browser is called that, not “your other device” (%s / %s)' % (note('dealNote')[3], cb.inner_text().replace('\n', ' | ') if cb.count() else W(pB)[:200].replace('\n', ' | ')))
        cb.locator('[data-act="note-keep"]').click(); pB.wait_for_timeout(2500); pB.close(); desk(pa)
        check(note('dealNote')[3] == n17 and synced(pa) and jcount(pa) == 0, 'Keep mine everywhere settles it')

        print('4f. A new edit while a choice is up, a snapshot another tab wrote, a newer version from the laptop, a save that never answers')
        tone = lambda pg: pg.evaluate("() => { const b = document.createElement('button'); b.dataset.act = 'tone'; b.dataset.v = 'celebratory'; b.hidden = true; document.body.appendChild(b); b.click(); b.remove(); }")
        in_storage = lambda pg, words: pg.evaluate("w => Object.keys(localStorage).some(k => k.indexOf('lc.op.') === 0 && (localStorage.getItem(k) || '').indexOf(w) >= 0)", words)
        for case, early in (('S7b', True), ('S7', False)):
            dr, nw = ['Practice %s draft one.' % case, 'Practice %s draft two.' % case], 'Practice %s newer edit while the choice is up.' % case
            pO = newtab(A) if early else None
            A.route('**/engine', cutsave); p1 = newtab(A); p2 = newtab(A)
            save_fast(p1, dr[0]); p1.wait_for_timeout(1200); save_fast(p2, dr[1]); p2.wait_for_timeout(1500); p1.close(); p2.close(); pa.close()
            pa = newtab(A); pO = pO or newtab(A)
            save_fast(pa, nw); pa.wait_for_timeout(1500)
            check(conflict(pa).count() > 0 and dr[0] in conflict(pa).inner_text() and nw in W(pa) and in_storage(pa, dr[0]), '%s: a new edit while the choice is up keeps the offered draft in the journal' % case)
            tone(pO); pO.wait_for_timeout(1500); pa.close(); pO.close(); pa = newtab(A)   # another tab, opened %s, writes the whole-Desk snapshot last
            ct = conflict(pa).inner_text() if conflict(pa).count() else ''
            check(dr[0] in ct and nw in ct and in_storage(pa, dr[0]), '%s: another tab’s snapshot written last: reopened, the newest edit is on screen and the draft is still offered (%s)' % (case, ct.replace('\n', ' | ')[:160]))
            conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(1500); online(pa)
            check(note('dealNote')[3] == nw and synced(pa) and jcount(pa) == 0, '%s: Keep this one sends the newest edit; then the journal is empty' % case)
        n18, n19, n20, n21 = 'Practice S8 older edit from a closed tab.', 'Practice S8 newer, confirmed here.', 'Practice S8 from the laptop, newer still.', 'Practice S8 an edit here.'
        A.route('**/engine', cutsave); pC = newtab(A); save_fast(pC, n18); pC.wait_for_timeout(1500); pC.close(); A.unroute('**/engine')
        write(pa, n19); reopen(pa)
        check(conflict(pa).count() > 0 and n18 in conflict(pa).inner_text(), 'S8: the closed tab’s edit is offered')
        desk(pb); write(pb, n20); pa.evaluate("() => window.dispatchEvent(new Event('online'))"); pa.wait_for_timeout(3000)
        ct = conflict(pa).inner_text() if conflict(pa).count() else ''
        check(n20 in ct and n18 in ct and jcount(pa) == 1, 'S8: a newer version from the laptop comes onto the screen and the unsent edit is still offered against it (%s)' % ct.replace('\n', ' | ')[:160])
        save_fast(pa, n21); pa.wait_for_timeout(2000)
        check(conflict(pa).count() > 0 and n18 in conflict(pa).inner_text() and in_storage(pa, n18) and note('dealNote')[3] == n20, 'S8: an edit here doesn’t silently remove it either; nothing is sent until Chris picks')
        reopen(pa); ct = conflict(pa).inner_text() if conflict(pa).count() else ''
        check('Saved in this tab, not sent yet' in ct and 'On all your devices' not in ct and n21 in ct and n18 in ct, 'S8: the edit here is labelled “not sent yet”, never “On all your devices”, also after a reload')
        conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(3000)
        check(note('dealNote')[3] == n21 and synced(pa) and jcount(pa) == 0, 'S8: Keep this one sends the edit made here')
        hung = []
        A.route('**/engine', lambda r: hung.append(r) if is_save(r) else r.continue_())
        n22 = 'Practice note whose save never answers.'; save_fast(pa, n22); pa.wait_for_timeout(5000)
        check(len(hung) == 1 and pa.locator('#dealwork [data-act="note-discard"]:visible').count() == 0, 'a save that hasn’t answered yet: no Discard while it is out')
        pa.wait_for_timeout(30000)
        dv = pa.locator('#dealwork [data-note-held] [data-act="note-discard"]:visible')
        check(dv.count() > 0 and pa.locator('#dealwork [data-note-synced]').count() == 0, 'after 30 seconds with no answer: “will sync” (it goes again with the same save id), never “saved”; Discard is back')
        dv.click(); pa.wait_for_timeout(800)
        for r in hung:
            try: r.abort()
            except Exception: pass
        A.unroute('**/engine'); pa.wait_for_timeout(2500)
        check(local_note(pa) == n21 and jcount(pa) == 0 and note('dealNote')[3] == n21 and 'may already have reached your other devices' in W(pa),
              'Discard puts back the shared note and says truthfully that the change may already have reached the other devices; nothing was written')
        v21 = note('dealNote')[4]; reopen(pa)
        check(local_note(pa) == n21 and note('dealNote')[3] == n21 and note('dealNote')[4] == v21 + 1 and synced(pa) and pa.locator('#dealwork [data-note-checking]').count() == 0,
              'reopened and online: it hadn’t landed, so the shared note is written back from that same version; the old save can never land now, and only then is it settled (v%s)' % note('dealNote')[4])
        n22b = 'Practice note saved on the laptop while the phone was checking.'
        desk(pb); write(pb, n22b); pa.evaluate("() => window.dispatchEvent(new Event('online'))"); pa.wait_for_timeout(3500)
        check(note('dealNote')[3] == n22b and n22b in W(pa) and pa.locator('#dealwork [data-note-checking]').count() == 0 and synced(pa) and conflict(pa).count() == 0,
              'a save from another device afterwards comes in as usual')
        tap('sim-reset'); check(pa.locator('[data-reset-blocked]').count() == 0, 'and Start over is no longer paused'); tap('close')
        print('4g. A pick isn’t replaced by another tab’s newer edit; a late answer to this tab’s own save is named truthfully')
        d12 = ['Practice S12 draft one.', 'Practice S12 draft two.']; e12 = 'Practice S12 edit in a second tab.'
        A.route('**/engine', cutsave); p1 = newtab(A); p2 = newtab(A)
        save_fast(p1, d12[0]); p1.wait_for_timeout(1200); save_fast(p2, d12[1]); p2.wait_for_timeout(1500); p1.close(); p2.close(); pa.close()
        pa = newtab(A); pB = newtab(A); save_fast(pB, e12); pB.wait_for_timeout(1500); pB.close()
        conflict(pa).locator('[data-act="note-take"]').click(); pa.wait_for_timeout(1500)
        ct = conflict(pa).inner_text() if conflict(pa).count() else ''
        check(ct.index(d12[0]) < ct.index('Saved in another tab') < ct.index(e12) if (d12[0] in ct and e12 in ct and 'Saved in another tab' in ct) else False,
              'Use that one keeps the picked draft on screen; the other tab’s newer edit is offered next, labelled as another tab’s (%s)' % ct.replace('\n', ' | ')[:200])
        conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(1500); online(pa)
        check(note('dealNote')[3] == d12[0] and synced(pa) and jcount(pa) == 0, 'Keep this one then sends the picked draft; the journal is empty')
        hung = []
        A.route('**/engine', lambda r: hung.append(r) if is_save(r) else r.continue_())
        n23, n24 = 'Practice S11b save answered late.', 'Practice S11b newer edit before the resend.'
        save_fast(pa, n23); pa.wait_for_timeout(33000)
        urllib.request.urlopen(urllib.request.Request(hung[0].request.url, data=hung[0].request.post_data.encode(), headers={'Content-Type': 'text/plain;charset=utf-8'})).read()   # the engine gets it after all
        for r in hung:
            try: r.abort()
            except Exception: pass
        A.unroute('**/engine'); A.route('**/engine', cutsave); save_fast(pa, n24); pa.wait_for_timeout(1500); A.unroute('**/engine'); online(pa); pa.wait_for_timeout(1500)
        ct = conflict(pa).inner_text() if conflict(pa).count() else ''
        late = [h[4] for h in history() if h[3] == 'dealNote'].count(n23)
        check(note('dealNote')[3] == n24 and not ct and synced(pa) and jcount(pa) == 0 and late == 1,
              'N2: this tab’s own save landed after it timed out; the newer edit made here replaces it with no choice to make (the late save is kept once in history: %d) (%s)' % (late, ct.replace('\n', ' | ')[:120]))
        if conflict(pa).count(): conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(2500)   # (a build without N2 leaves a choice: settle it so the rest can run)

        print('4h. Saves with no answer: landed after all, landed late, a reload while checking, discarded before the check')
        def hang_saves():
            hung = []; A.route('**/engine', lambda r: hung.append(r) if is_save(r) else r.continue_()); return hung
        def land(r): urllib.request.urlopen(urllib.request.Request(r.request.url, data=r.request.post_data.encode(), headers={'Content-Type': 'text/plain;charset=utf-8'})).read()   # the engine gets it after all
        def drop(hung):
            for r in hung:
                try: r.abort()
                except Exception: pass
            A.unroute('**/engine')
        checking = lambda pg: pg.locator('#dealwork [data-note-checking]').count() > 0
        def nudge(pg): pg.evaluate("() => window.dispatchEvent(new Event('online'))"); pg.wait_for_timeout(3500)
        vers = lambda: len([x for x in history() if x[3] == 'dealNote'])
        n30, n31, n32 = 'Practice S14 save that landed but whose answer was lost.', 'Practice S15 save that landed late, after a reload.', 'Practice S16 save discarded here before it landed.'
        hung = hang_saves(); save_fast(pa, n30); pa.wait_for_timeout(1500); land(hung[0]); v30 = vers(); pa.wait_for_timeout(32000)
        check(note('dealNote')[3] == n30 and pa.locator('#dealwork [data-note-held]').count() > 0 and pa.locator('#dealwork [data-note-synced]').count() == 0, 'S14: it landed but the answer never came: “will sync”, never “saved across devices” on a guess')
        drop(hung); nudge(pa)
        check(note('dealNote')[3] == n30 and synced(pa) and not checking(pa) and jcount(pa) == 0 and conflict(pa).count() == 0 and vers() == v30,
              'S14: the check finds it landed: “Saved across devices”, no choice, no second version')
        check(pa.locator('#dealwork [data-act="note-discard"]:visible').count() == 0, 'S14: once the check says it landed there is nothing to discard')
        hung = hang_saves(); save_fast(pa, n31); pa.wait_for_timeout(33000); reopen(pa)
        check(pa.locator('#dealwork [data-note-held]').count() > 0 and n31 in W(pa) and local_note(pa) == n31 and note('dealNote')[3] == n30, 'S15: reloaded with no answer yet: the note stays on the phone, “will sync”')
        land(hung[0]); drop(hung); nudge(pa)
        check(note('dealNote')[3] == n31 and synced(pa) and not checking(pa) and jcount(pa) == 0 and conflict(pa).count() == 0, 'S15: it landed after the time-out: the check confirms it, “Saved across devices”')
        hung = hang_saves(); save_fast(pa, n32); pa.wait_for_timeout(33000)
        pa.locator('#dealwork [data-note-held] [data-act="note-discard"]:visible').click(); pa.wait_for_timeout(1500)
        check(local_note(pa) == n31 and 'may already have reached your other devices' in W(pa) and 'never reached' not in W(pa), 'S16: Discard while checking puts back the shared note and says it may already have reached the other devices')
        land(hung[0]); drop(hung); nudge(pa)
        ct = conflict(pa).inner_text() if conflict(pa).count() else ''
        check(note('dealNote')[3] == n32 and n32 in ct and n31 in ct and 'Sent earlier from this tab' in ct and local_note(pa) == n31,
              'S16: it had landed after all: never undone on its own; both versions offered, the landed one named “Sent earlier from this tab” (%s)' % ct.replace('\n', ' | ')[:200])
        conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(2500)
        check(note('dealNote')[3] == n31 and synced(pa) and conflict(pa).count() == 0, 'S16: Keep mine everywhere puts the discarded change right, only when Chris picks it')

        tposts = []; A.on('request', lambda r: tposts.append(r.post_data or '') if '/engine' in r.url else None)
        t9 = 'Practice S17 new item whose save went unanswered'
        hung = hang_saves(); pa.fill('#dealwork form[data-form="task-add"] input[name=text]', t9); pa.locator('#dealwork form[data-form="task-add"] button').click(); pa.wait_for_timeout(33000)
        r9 = row(pa, t9); r9.locator('[data-act="note-discard"]:visible').click(); pa.wait_for_timeout(1500)
        check(row(pa, t9).count() == 1 and 'discarded here, checking' in row(pa, t9).inner_text(), 'S17: a new item discarded while checking stays on the list, “discarded here, checking…”')
        land(hung[0]); drop(hung); nudge(pa); k9 = item(t9)[2]
        c9 = pa.locator('#dealwork [data-task="%s"] [data-note-conflict="%s"]' % (k9, k9))
        check(c9.count() == 1 and ('To do: ' + t9) in c9.inner_text() and pa.locator('#dealwork [data-task="%s"] [data-stuck], #dealwork [data-task="%s"] [data-note-refused]' % (k9, k9)).count() == 0,
              'S17: it had landed: the choice is in its own visible row, with the landed item')
        c9.locator('[data-act="note-take"]').click(); pa.wait_for_timeout(1500); nudge(pa)
        check(item(t9)[3] == '[ ] ' + t9 and not ticked(pa, t9) and pa.locator('#dealwork [data-note-conflict]').count() == 0, 'S17: “Use that version” keeps the item')
        tap('sim-reset'); check(pa.locator('[data-reset-blocked]').count() == 0, 'S17: nothing left waiting, so Start over isn’t paused'); tap('close')
        empty = [x for x in tposts if '"action":"save"' in x and '"note":"task-' in x and '"text":""' in x]
        check(not empty, 'S17: no empty checklist line was ever sent (%d)' % len(empty))

        print('4k. Any save without a definite answer is checked before it is resent or called discarded; its receipt outlives tabs and Start over')
        ukeys = lambda pg: pg.evaluate("() => Object.keys(localStorage).filter(k => k.indexOf('lc.unc.') === 0).length")
        def after_send(how):   # the save reaches the engine, then its answer is lost (aborted), rejected (500) or unreadable
            def h(r):
                if not is_save(r): return r.continue_()
                r.fetch()
                if how == 'abort': r.abort()
                elif how == 'reject': r.fulfill(status=500, content_type='text/html', body='')
                else: r.fulfill(status=200, content_type='text/html', body='<html>Service error</html>')
            return h
        for how, word in (('abort', 'aborted'), ('reject', 'rejected'), ('malformed', 'unreadable')):
            w = 'Practice P1a save whose answer was %s.' % word; base_txt = note('dealNote')[3]
            A.route('**/engine', after_send(how)); save_fast(pa, w); pa.wait_for_timeout(2500); A.unroute('**/engine')
            check(note('dealNote')[3] == w and pa.locator('#dealwork [data-note-synced]').count() == 0 and pa.locator('#dealwork [data-note-held]').count() > 0 and ukeys(pa) == 1,
                  'P1a (%s): it landed but the answer was %s: no 30-second wait, “will sync”, its receipt kept' % (how, word))
            if how == 'malformed':
                v = vers(); reopen(pa); nudge(pa)
                check(synced(pa) and note('dealNote')[3] == w and vers() == v and ukeys(pa) == 0, 'P1a (%s): reloaded: its status says it landed: “Saved across devices”, no second version' % how)
                continue
            pa.locator('#dealwork [data-note-held] [data-act="note-discard"]:visible').click(); pa.wait_for_timeout(300)
            check('may already have reached your other devices' in pa.inner_text('body') and 'never reached' not in pa.inner_text('body'), 'P1a (%s): Discard says it may already have reached the other devices, never that it didn’t' % how)
            reopen(pa); ct = conflict(pa).inner_text() if conflict(pa).count() else ''
            check(note('dealNote')[3] == w and w in ct and base_txt in ct and 'your other device' not in ct and 'on this phone' in ct,
                  'P1a (%s): after a reload its status says it landed: a choice (named as this phone’s, by save id), never undone on its own (%s)' % (how, ct.replace('\n', ' | ')[:220]))
            conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(2500)
            check(note('dealNote')[3] == base_txt and synced(pa) and ukeys(pa) == 0, 'P1a (%s): Keep mine everywhere makes the discard real' % how)
        m1, m2 = 'Practice P1b first attempt.', 'Practice P1b second attempt.'; mb = note('dealNote')[3]
        hung = hang_saves(); save_fast(pa, m1); pa.wait_for_timeout(33000); save_fast(pa, m2); pa.wait_for_timeout(33000)
        check(ukeys(pa) == 2, 'P1b: two attempts with no answer: two receipts, one per save id')
        pa.locator('#dealwork [data-note-held] [data-act="note-discard"]:visible').click(); pa.wait_for_timeout(1500)
        land(hung[0]); land(hung[1]); drop(hung); nudge(pa); ct = conflict(pa).inner_text() if conflict(pa).count() else ''
        check(note('dealNote')[3] == m1 and m1 in ct and mb in ct and m2 not in ct and ukeys(pa) == 0,
              'P1b: the first attempt’s receipt outlived the second: it landed, so the choice is the first; the second (sent from the same version) can never land')
        conflict(pa).locator('[data-act="note-take"]').click(); pa.wait_for_timeout(1500)
        z, zb = 'Practice P1b save discarded, then a stale tab and Start over.', note('dealNote')[3]
        pS = newtab(A)   # a tab opened before, holding an older copy
        hung = hang_saves(); save_fast(pa, z); pa.wait_for_timeout(33000)
        pa.locator('#dealwork [data-note-held] [data-act="note-discard"]:visible').click(); pa.wait_for_timeout(1500)
        tone(pS); pS.wait_for_timeout(1500); pS.close()   # the stale tab writes its whole copy of the notes last
        tap('sim-reset'); tap('reset-yes'); pa.wait_for_timeout(1500)
        check(ukeys(pa) >= 1, 'P1b: after a stale tab’s write and Start over, the discarded save’s receipt is still there')
        land(hung[0]); drop(hung); desk(pa); nudge(pa); ct = conflict(pa).inner_text() if conflict(pa).count() else ''
        check(note('dealNote')[3] == z and z in ct and zb in ct, 'P1b: it landed after all: the choice comes back, with the version it was discarded back to')
        conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(2500)
        check(note('dealNote')[3] == zb and synced(pa) and ukeys(pa) == 0, 'P1b: Keep mine everywhere makes the discard real')
        g = 'Practice P1b save that lands between its check and the write-back.'; cap = []
        A.route('**/engine', lambda r: (cap.append(r.request), r.abort()) if is_save(r) else r.continue_()); save_fast(pa, g); pa.wait_for_timeout(1500); A.unroute('**/engine')
        fences = []
        def fence_hold(r):
            if not is_save(r): return r.continue_()
            fences.append(1); land_req(cap[0]); r.continue_()   # the original lands just before the write-back reaches the engine
        def land_req(q): urllib.request.urlopen(urllib.request.Request(q.url, data=q.post_data.encode(), headers={'Content-Type': 'text/plain;charset=utf-8'})).read()
        A.route('**/engine', fence_hold); gv = note('dealNote')[3]
        pa.locator('#dealwork [data-note-held] [data-act="note-discard"]:visible').click(); pa.wait_for_timeout(3000); A.unroute('**/engine')
        check(fences and note('dealNote')[3] == g and conflict(pa).count() == 0 and 'may already have reached your other devices' in W(pa), 'P1b: the write-back meets the landed save and isn’t written; nothing is overwritten, still checking')
        nudge(pa); ct = conflict(pa).inner_text() if conflict(pa).count() else ''
        check(note('dealNote')[3] == g and g in ct and gv in ct and ukeys(pa) == 0, 'P1b: the next check finds it landed: a choice, the Sheet untouched')
        conflict(pa).locator('[data-act="note-take"]').click(); pa.wait_for_timeout(1500)

        print('4l. A discard this phone can’t record changes nothing; a success-shaped answer that doesn’t match is not taken as one')
        uncs = lambda pg: pg.evaluate("() => Object.keys(localStorage).filter(k => k.indexOf('lc.unc.') === 0).sort().map(k => localStorage.getItem(k))")
        q = 'Practice P1-2 save whose discard this phone can’t record.'
        A.route('**/engine', after_send('abort')); save_fast(pa, q); pa.wait_for_timeout(2500); A.unroute('**/engine')
        u0, j0 = uncs(pa), jcount(pa)
        marks = lambda pg: pg.evaluate("() => Object.keys(localStorage).filter(k => k.indexOf('lc.und.') === 0).map(k => k.split('.').pop())")
        uop = lambda pg, text: [json.loads(x)['op'] for x in uncs(pg) if json.loads(x).get('text') == text]
        check(len(u0) == 1 and note('dealNote')[3] == q and j0 >= 1, 'P1-2: a save landed with its answer lost: one receipt, its journal entry kept')
        mk0 = set(marks(pa))   # discard marks earlier sections left (a mark outlives its receipt): only new ones count below
        for mode, word in (('throw', 'storage full'), ('readback', 'read-back differs')):
            pa.evaluate("""m => { const s = Storage.prototype.setItem; window.__keep = s; Storage.prototype.setItem = function (k, v) { if (String(k).indexOf('lc.und.') === 0) { if (m === 'throw') throw new Error('QuotaExceededError'); return s.call(this, k, '0'); } return s.call(this, k, v); }; }""", mode)
            pa.locator('#dealwork [data-note-held] [data-act="note-discard"]:visible').click(); pa.wait_for_timeout(800)
            bt = pa.inner_text('body'); held_ok = pa.locator('#dealwork [data-note-held]').count() > 0; lq = local_note(pa); jn = jcount(pa)
            pa.evaluate("() => { Storage.prototype.setItem = window.__keep; }")
            un = uncs(pa)
            check('Couldn’t record that on this phone. Nothing was discarded.' in bt and q in W(pa) and held_ok and lq == q and jn == j0 and un == u0 and set(marks(pa)) == mk0 and note('dealNote')[3] == q,
                  'P1-2 (%s): “Couldn’t record that on this phone. Nothing was discarded.”: the edit, its journal entry and its receipt are as they were, still “will sync”' % word)
        reopen(pa); nudge(pa)
        check(synced(pa) and note('dealNote')[3] == q and ukeys(pa) == 0, 'P1-2: after a reload its status says it landed: “Saved across devices”, its receipt goes')
        for bad, word in (({'text': 'Practice wrong words.'}, 'other words'), ({'op': 'op-not-this-one'}, 'another save id'), ({'note': 'homeBookNote'}, 'another field'), (None, 'no record')):
            w = 'Practice P1-2 save answered ok with %s.' % word; v = vers()
            def fake_for(bad):
              def fake(r):
                if not is_save(r): return r.continue_()
                r.fetch(); d0 = json.loads(r.request.post_data); rec = {'note': d0.get('note'), 'text': d0.get('text'), 'op': d0.get('opId'), 'rev': 99}
                body = {'ok': True, 'rev': 99, 'saved': 1}
                if bad is not None: rec.update(bad); body['record'] = rec
                r.fulfill(status=200, content_type='application/json', body=json.dumps(body))
              return fake
            A.route('**/engine', fake_for(bad)); save_fast(pa, w); pa.wait_for_timeout(2500); A.unroute('**/engine')
            check(ukeys(pa) == 1 and pa.locator('#dealwork [data-note-synced]').count() == 0 and pa.locator('#dealwork [data-note-held]').count() > 0 and note('dealNote')[3] == w,
                  'P1-2 (ok with %s): not taken as an answer: its receipt is kept, “will sync”, never “Saved across devices”' % word)
            nudge(pa)
            check(synced(pa) and ukeys(pa) == 0 and vers() == v + 1 and note('dealNote')[3] == w, 'P1-2 (ok with %s): the next check reads its status: it landed once, now “Saved across devices”' % word)

        q6a, q6b, q6base = 'Practice N6 first edit, discarded while the office is unreachable.', 'Practice N6 second edit.', note('dealNote')[3]; mk6 = set(marks(pa))
        A.route('**/engine', lambda r: r.abort()); save_fast(pa, q6a); pa.wait_for_timeout(1500)
        pa.locator('#dealwork [data-act="note-discard"]:visible').first.click(); pa.wait_for_timeout(1500)
        save_fast(pa, q6b); pa.wait_for_timeout(1500)
        first6 = lambda: bool(uop(pa, q6a)) and uop(pa, q6a)[0] in marks(pa)
        check(first6(), 'N6: an earlier edit discarded while its save is unanswered: its discard is recorded')
        pa.evaluate("""o => { const s = Storage.prototype.setItem; window.__keep = s; Storage.prototype.setItem = function (k, v) { if (String(k).indexOf('lc.und.') === 0 && String(k).endsWith('.' + o)) throw new Error('QuotaExceededError'); return s.call(this, k, v); }; }""", uop(pa, q6b)[0])
        pa.locator('#dealwork [data-note-held] [data-act="note-discard"]:visible').click(); pa.wait_for_timeout(800)
        bt6 = pa.inner_text('body'); pa.evaluate("() => { Storage.prototype.setItem = window.__keep; }")
        check('Nothing was discarded' in bt6 and local_note(pa) == q6b and first6() and len(set(marks(pa)) - mk6) == 1, 'N6: a later Discard that can’t be recorded puts each receipt back exactly: the earlier discard is still recorded')
        A.unroute('**/engine'); nudge(pa); nudge(pa)
        check(note('dealNote')[3] == q6b and synced(pa) and ukeys(pa) == 0 and q6a not in W(pa), 'N6: back online: the earlier discard holds, the later edit is sent (Sheet: %s)' % note('dealNote')[3][:40])

        print('4m. Checks the office keeps refusing stop on their own and say so; the same words written back elsewhere need no choice (N4, N1)')
        stq = []
        no_status = lambda r: (stq.append(1), r.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': False, 'hold': True, 'reason': 'Desk notes are turned off.'}))) if '"action":"status"' in (r.request.post_data or '') else (r.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': False, 'hold': True, 'reason': 'Desk notes are turned off.'})) if is_save(r) else r.continue_())
        q4, q4b = 'Practice N4 save whose checks the office keeps refusing.', note('dealNote')[3]
        A.route('**/engine', after_send('abort')); save_fast(pa, q4); pa.wait_for_timeout(2500); A.unroute('**/engine')
        A.route('**/engine', no_status); pa.locator('#dealwork [data-note-held] [data-act="note-discard"]:visible').click(); pa.wait_for_timeout(2500)
        for _ in range(3): nudge(pa)
        un4 = pa.locator('#dealwork [data-note-unchecked]')
        check(un4.count() > 0 and 'couldn’t confirm' in un4.inner_text() and un4.locator('[data-act="notes-recheck"]').count() > 0 and pa.locator('#dealwork [data-note-synced]').count() == 0,
              'N4: after three refusals the discard says the office couldn’t confirm it, with Check again; never “synced” and not “checking…” forever')
        n0 = len(stq); pa.wait_for_timeout(70000)
        check(len(stq) == n0, 'N4: and it isn’t polled every minute any more (%d checks in 70 s)' % (len(stq) - n0))
        reopen(pa); check(pa.locator('#dealwork [data-note-unchecked]').count() > 0, 'N4: reopened while the office still refuses: still marked, still with Check again')
        A.unroute('**/engine'); nudge(pa)   # the office answers again on its own (the connection comes back), no Check again
        ct = conflict(pa).inner_text() if conflict(pa).count() else ''
        check(q4 in ct and q4b in ct and pa.locator('#dealwork [data-note-unchecked]').count() == 0 and 'couldn’t confirm' not in W(pa) and all('"stuck":""' in x for x in uncs(pa)),
              'N7: once the office answers, “couldn’t confirm” goes at once; it had landed, so it’s a choice, never undone on its own')
        conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(2500)
        check(note('dealNote')[3] == q4b and synced(pa) and ukeys(pa) == 0, 'N4: Keep mine everywhere settles it')
        q5, q5b = 'Practice N4 save discarded where the office refuses the write-back.', note('dealNote')[3]
        A.route('**/engine', cutsave); save_fast(pa, q5); pa.wait_for_timeout(2500); A.unroute('**/engine')
        fq = []
        rows_no = lambda r: (fq.append(1), r.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': False, 'refused': True, 'code': 'rows', 'reason': 'The Desk notes tab is full.'}))) if is_save(r) else r.continue_()
        A.route('**/engine', rows_no); pa.locator('#dealwork [data-note-held] [data-act="note-discard"]:visible').click(); pa.wait_for_timeout(3000)
        nudge(pa); nudge(pa)
        check(len(fq) == 1 and pa.locator('#dealwork [data-note-unchecked]').count() > 0 and note('dealNote')[3] == q5b, 'N4: a write-back the office refuses (rows) is tried once, not again on its own; the discard is marked, Check again offered (%d write-backs)' % len(fq))
        A.unroute('**/engine'); pa.locator('#dealwork [data-note-unchecked] [data-act="notes-recheck"]').click(); pa.wait_for_timeout(4000)
        check(note('dealNote')[3] == q5b and synced(pa) and ukeys(pa) == 0 and conflict(pa).count() == 0, 'N4: Check again once the office takes it: the discard holds everywhere, “Saved across devices”')
        desk(pb); r1 = note('dealNote'); same1 = r1[3]
        restart(lambda s: [r.__setitem__(4, int(r[4]) + 1) or r.__setitem__(7, 'op-elsewhere-n1-0001') for r in s['Desk notes'][1:] if r[2] == 'dealNote'])
        n1w = 'Practice N1 laptop edit from the words the other device wrote back.'; write(pb, n1w)
        check(note('dealNote')[3] == n1w and int(note('dealNote')[4]) == int(r1[4]) + 2 and pb.locator('#dealwork [data-note-conflict]').count() == 0 and synced(pb),
              'N1: the shared record moved on with the same words this edit started from: sent again from that version, no choice')
        nudge(pa)

        print('4n. A Discard made while a check is out is never undone by that check, in this tab or another (P1-2)')
        held_st = []
        def hold_status(r):
            if '"action":"status"' in (r.request.post_data or ''): held_st.append(r); return
            r.continue_()
        def release():
            for r in list(held_st):
                try: r.continue_()
                except Exception: pass
            held_st.clear()
        def tapd(pg): pg.evaluate("() => { const b = document.createElement('button'); b.dataset.act = 'note-discard'; b.dataset.v = 'dealNote'; b.hidden = true; document.body.appendChild(b); b.click(); b.remove(); }"); pg.wait_for_timeout(800)
        online = lambda pg: pg.evaluate("() => window.dispatchEvent(new Event('online'))")
        def choice_of(pgs, mine, theirs):
            for pg in pgs:
                c = conflict(pg); ct = c.inner_text() if c.count() else ''
                if mine in ct and theirs in ct: return pg
            return None
        for how in ('landed', 'never landed', 'stuck, then the office answers'):
            w = 'Practice race save (%s), discarded while its check is out.' % how; wb = note('dealNote')[3]
            A.route('**/engine', cutsave if how == 'never landed' else after_send('abort')); save_fast(pa, w); pa.wait_for_timeout(2500); A.unroute('**/engine')
            if how.startswith('stuck'):
                A.route('**/engine', no_status)
                for _ in range(3): nudge(pa)
                A.unroute('**/engine')
                check(pa.locator('#dealwork [data-note-unchecked]').count() > 0, 'race (%s): marked “couldn’t confirm”' % how)
            A.route('**/engine', hold_status); online(pa); pa.wait_for_timeout(1500)
            out = len(held_st); tapd(pa); wop0 = (uop(pa, w) or [''])[0]; rec = bool(wop0) and wop0 in marks(pa)
            A.unroute('**/engine'); release(); pa.wait_for_timeout(4000)
            check(out >= 1 and rec, 'race (%s): Discard while its check is out is recorded (%d checks out)' % (how, out))
            if how == 'never landed':
                nudge(pa)
                check(note('dealNote')[3] == wb and synced(pa) and ukeys(pa) == 0 and wop0 in marks(pa) and conflict(pa).count() == 0, 'race (%s): the late answer doesn’t undo the discard: it’s made real, nothing to choose; its discard mark stays' % how)
            else:
                pg = choice_of([pa], w, wb)
                check(pg is not None and ukeys(pa) == 0 and pa.locator('#dealwork [data-note-unchecked]').count() == 0, 'race (%s): the late answer sees the discard: it landed, so a choice, never dropped' % how)
                if pg: conflict(pg).locator('[data-act="note-keep"]').click(); pg.wait_for_timeout(2500)
                check(note('dealNote')[3] == wb and synced(pa), 'race (%s): Keep mine everywhere makes the discard real' % how)
        w, wb = 'Practice race save discarded in a second tab while the first tab’s check is out.', note('dealNote')[3]
        A.route('**/engine', after_send('abort')); save_fast(pa, w); pa.wait_for_timeout(2500); A.unroute('**/engine')
        A.route('**/engine', hold_status); online(pa); pa.wait_for_timeout(1000); pS2 = newtab(A)   # both tabs' checks are held
        out = len(held_st); tapd(pS2); rec = bool(uop(pa, w)) and uop(pa, w)[0] in marks(pa)
        A.unroute('**/engine'); release(); pa.wait_for_timeout(4000)
        pg = choice_of([pa, pS2], w, wb)
        check(out >= 1 and rec and pg is not None and ukeys(pa) == 0, 'race (another tab): a Discard in a second tab while this tab’s check is out is seen by that check: a choice, never dropped (%d checks out)' % out)
        if pg: conflict(pg).locator('[data-act="note-keep"]').click(); pg.wait_for_timeout(2500)
        pS2.close(); nudge(pa)
        check(note('dealNote')[3] == wb and synced(pa), 'race (another tab): Keep mine everywhere makes the discard real')

        print('4p. A discarded save that had landed keeps its choice through a reload mid-check, a failed write and another tab’s snapshot (P1)')
        resk = lambda pg: pg.evaluate("() => Object.keys(localStorage).filter(k => k.indexOf('lc.res.') === 0).length")
        stored_choice = lambda pg: ((notes_rec(pg).get('sync') or {}).get('dealNote') or {}).get('conflict') or {}
        w, wb, tp = 'Practice P1 save discarded, then the page reloads mid-check.', note('dealNote')[3], 'Practice P1 second field still being checked'
        add(pa, tp)
        A.route('**/engine', after_send('abort')); save_fast(pa, w); pa.wait_for_timeout(2500); tick(pa, tp); A.unroute('**/engine')
        wop = uop(pa, w)
        check(ukeys(pa) == 2 and note('dealNote')[3] == w and item(tp)[3] == '[x] ' + tp, 'P1: two saves on different fields landed with their answers lost: two receipts')
        A.route('**/engine', hold_status); tapd(pa); pa.wait_for_timeout(700)
        # from here this tab can't write its notes snapshot (lc.notes), as if it closed before the next write: only what is already kept counts
        pa.evaluate("() => { const s = Storage.prototype.setItem; window.__keep = s; Storage.prototype.setItem = function (k, v) { if (String(k).indexOf('lc.notes.') === 0) throw new Error('QuotaExceededError'); return s.call(this, k, v); }; }")
        first = [r for r in held_st if wop and wop[0] in (r.request.post_data or '')]
        if first: held_st.remove(first[0]); first[0].continue_()
        pa.wait_for_timeout(2000)
        task_held = [r for r in held_st if '"note":"task-' in (r.request.post_data or '')]
        check(first and task_held and not uop(pa, w) and resk(pa) == 1 and bool(wop) and wop[0] in marks(pa) or False,
              'P1: its check answered “landed”: the choice is kept on its own key before its receipt goes (its discard mark stays), while the second field’s check is still out')
        snap_lost = not stored_choice(pa)
        pa.reload(); pa.wait_for_timeout(3500); pa.wait_for_selector('#dealwork', timeout=15000)   # the page goes away before that loop finishes
        pg = choice_of([pa], w, wb)
        check(snap_lost and pg is not None and note('dealNote')[3] == w and local_note(pa) == wb, 'P1: reloaded before the check finished (its next check still out): the choice is on screen, both versions, before anything else answers')
        A.unroute('**/engine'); release(); nudge(pa)
        pg = choice_of([pa], w, wb)
        check(pg is not None and ticked(pa, tp) and ukeys(pa) == 0 and resk(pa) == 1 and note('dealNote')[3] == w, 'P1: once the checks answer, the choice is still there and the other field settles')
        if pg: conflict(pg).locator('[data-act="note-keep"]').click(); pg.wait_for_timeout(2500)
        check(note('dealNote')[3] == wb and synced(pa) and resk(pa) == 0, 'P1: Keep mine everywhere makes the discard real and clears the kept choice')

        w2, wb2 = 'Practice P1 save discarded where this phone won’t keep the choice.', note('dealNote')[3]
        A.route('**/engine', after_send('abort')); save_fast(pa, w2); pa.wait_for_timeout(2500); A.unroute('**/engine')
        pa.evaluate("() => { const s = Storage.prototype.setItem; window.__keep = s; Storage.prototype.setItem = function (k, v) { if (String(k).indexOf('lc.res.') === 0) throw new Error('QuotaExceededError'); return s.call(this, k, v); }; }")
        tapd(pa); pa.wait_for_timeout(3500)
        w2op = uop(pa, w2); sc = stored_choice(pa)
        check(choice_of([pa], w2, wb2) is not None and w2op and w2op[0] in marks(pa) and resk(pa) == 0 and note('dealNote')[3] == w2 and local_note(pa) == wb2 and sc.get('text') == w2,
              'P1: the choice can’t be kept on its own key: its receipt and discard mark stay, both versions and the choice are on screen and saved')
        pa.evaluate("() => { Storage.prototype.setItem = window.__keep; }"); reopen(pa)
        check(choice_of([pa], w2, wb2) is not None and not uop(pa, w2) and resk(pa) == 1 and note('dealNote')[3] == w2, 'P1: reopened with storage working: the kept receipt is checked again, the choice is kept and offered')
        conflict(pa).locator('[data-act="note-take"]').click(); pa.wait_for_timeout(1500)
        check(w2 in W(pa) and synced(pa) and resk(pa) == 0 and ukeys(pa) == 0 and conflict(pa).count() == 0, 'P1: Use that version takes the shared one and clears the kept choice')
        reopen(pa); check(w2 in W(pa) and synced(pa) and conflict(pa).count() == 0, 'P1: and it stays decided after a reload')

        w3, wb3 = 'Practice P1 save discarded while another tab still shows it.', note('dealNote')[3]
        A.route('**/engine', after_send('abort')); save_fast(pa, w3); pa.wait_for_timeout(2500); A.unroute('**/engine')
        pO = A.new_page(); pO.on('pageerror', lambda e: ea.append(str(e))); pO.route('**/engine', lambda r: r.abort())   # an older tab that can't reach the office
        pO.goto(U + '/desk/#desk'); pO.wait_for_timeout(3500); pO.wait_for_selector('#dealwork', timeout=15000)
        check(w3 in W(pO), 'P1: a second tab still shows the save as waiting')
        tapd(pa); pa.wait_for_timeout(3500)
        check(choice_of([pa], w3, wb3) is not None and not uop(pa, w3) and resk(pa) == 1, 'P1: discarded here, it had landed: a choice, kept on its own key, receipt gone')
        tone(pO); pO.wait_for_timeout(1500); sc = stored_choice(pa)
        check(not sc and local_note(pa) == w3, 'P1: the second tab then writes its older snapshot over this one (the choice is gone from it)')
        pO.close(); reopen(pa)
        check(choice_of([pa], w3, wb3) is not None and note('dealNote')[3] == w3, 'P1: reopened after that: the kept choice is back with both versions, never the discarded words taken silently')
        nudge(pa)
        check(choice_of([pa], w3, wb3) is not None and note('dealNote')[3] == w3 and resk(pa) == 1, 'P1: and it stays after the next check, until Chris picks')
        conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(2500); nudge(pa)
        check(note('dealNote')[3] == wb3 and synced(pa) and resk(pa) == 0 and ukeys(pa) == 0, 'P1: Keep mine everywhere settles it everywhere')

        print('4q. A pick in an older tab, or an older read, never removes a newer kept choice for the same field (Codex P1, review P2)')
        reskey = lambda pg, op: pg.evaluate("o => Object.keys(localStorage).some(k => k.indexOf('lc.res.') === 0 && k.endsWith('.' + o))", op)
        ctext = lambda pg: conflict(pg).inner_text() if conflict(pg).count() else ''
        def landed_discard(pg, words):   # a save that lands with its answer lost, then discarded here: a choice, kept on its own key
            A.route('**/engine', after_send('abort')); save_fast(pg, words); pg.wait_for_timeout(2500); A.unroute('**/engine')
            op = (uop(pg, words) or [''])[0]; tapd(pg); pg.wait_for_timeout(3500); return op
        for pick, word in (('note-take', 'Use'), ('note-keep', 'Keep'), ('note-discard', 'Discard')):
            b0 = note('dealNote')[3]; wa, wbb = 'Practice choice A for the stale %s.' % word, 'Practice choice B, discarded after A, stale %s.' % word
            aop = landed_discard(pa, wa)
            check(choice_of([pa], wa, b0) is not None and reskey(pa, aop), 'stale %s: choice A is up in this tab and kept' % word)
            pa.route('**/engine', lambda r: r.abort())   # this tab goes stale: it reads nothing from here on
            pT = newtab(A); conflict(pT).locator('[data-act="note-take"]').click(); pT.wait_for_timeout(1500)   # a second tab decides A
            bop = landed_discard(pT, wbb)
            check(choice_of([pT], wbb, wa) is not None and reskey(pT, bop) and not uop(pT, wbb) and note('dealNote')[3] == wbb and not reskey(pT, aop),
                  'stale %s: the second tab took A, then B landed and was discarded there: choice B kept, its receipt retired' % word)
            check(choice_of([pa], wa, b0) is not None, 'stale %s: the stale tab still shows choice A' % word)
            if pick == 'note-discard': tapd(pa)
            else: conflict(pa).locator('[data-act="%s"]' % pick).click(); pa.wait_for_timeout(1500)
            check(reskey(pa, bop), 'stale %s: %s on A in the stale tab leaves B’s kept choice alone' % (word, word))
            pT.close(); pa.unroute('**/engine'); reopen(pa)
            quiet = not (local_note(pa) == wbb and conflict(pa).count() == 0)
            for _ in range(3):   # the two tabs' unsent edits (this tab's Keep, the other tab's side of B) are offered first, as drafts are
                ct = ctext(pa)
                if wbb in ct or not conflict(pa).locator('[data-act="note-keep"]').count(): break
                conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(1500); quiet = quiet and not (local_note(pa) == wbb and conflict(pa).count() == 0)
            ct = ctext(pa)
            check(quiet and wbb in ct, 'stale %s: reopened, choice B is offered (after any unsent drafts); B is never taken silently (%s)' % (word, ct.replace('\n', ' | ')[:120]))
            nudge(pa); ct = ctext(pa)
            check(wbb in ct and note('dealNote')[3] == wbb and reskey(pa, bop), 'stale %s: and after a read it is still offered, until Chris picks' % word)
            conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(2500); nudge(pa)
            check(note('dealNote')[3] != wbb and synced(pa) and resk(pa) == 0 and ukeys(pa) == 0, 'stale %s: Keep mine everywhere settles B' % word)

        b0, wbb = note('dealNote')[3], 'Practice choice B kept while an older read is still out.'
        gets = []
        def hold_get(r):   # the read is answered by the engine now, but the answer reaches the page only later
            if '"action":"get"' in (r.request.post_data or ''): f = r.fetch(); gets.append((r, f.status, f.headers, f.body())); return
            r.continue_()
        pS = A.new_page(); pS.on('pageerror', lambda e: ea.append(str(e))); pS.route('**/engine', hold_get)
        pS.goto(U + '/desk/#desk'); pS.wait_for_timeout(3500); pS.wait_for_selector('#dealwork', timeout=15000)
        n_get = len(gets); bop = landed_discard(pa, wbb)
        check(n_get >= 1 and choice_of([pa], wbb, b0) is not None and reskey(pa, bop), 'older read: a read taken before B landed is held; B is discarded here and its choice kept')
        r0 = gets.pop(0); r0[0].fulfill(status=r0[1], headers=r0[2], body=r0[3]); pS.wait_for_timeout(2000)
        check(reskey(pa, bop) and choice_of([pS], wbb, b0) is not None, 'older read: its answer (older than B) arrives afterwards: B’s kept choice stays, and that tab shows it too')
        pS.close(); reopen(pa)
        check(choice_of([pa], wbb, b0) is not None and note('dealNote')[3] == wbb, 'older read: reopened, choice B is still offered, never taken silently')
        # review P2: another tab's older snapshot holds an older choice for the same field; reopened before any read
        pa.evaluate("() => { const key = " + NK + "; const s = JSON.parse(localStorage.getItem(key)); s.sync.dealNote.conflict = { text: 'Practice an older version from another tab snapshot.', rev: 1, saved: 1, op: 'older-op-0001' }; localStorage.setItem(key, JSON.stringify(s)); }")
        held_g = []
        A.route('**/engine', lambda r: held_g.append(r) if '"action":"get"' in (r.request.post_data or '') else r.continue_())
        pa.reload(); pa.wait_for_timeout(3500); pa.wait_for_selector('#dealwork', timeout=15000); ct = ctext(pa)
        check(wbb in ct and 'older version from another tab' not in ct, 'P2: an older snapshot’s older choice gives way on open: the newer kept choice B is the one shown')
        conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(1500)
        A.unroute('**/engine')
        for r in held_g:
            try: r.continue_()
            except Exception: pass
        nudge(pa); nudge(pa)
        check(note('dealNote')[3] != wbb and local_note(pa) != wbb and synced(pa) and resk(pa) == 0, 'P2: Keep mine everywhere on it settles B; the discarded words never come back as “Saved across devices”')

        print('4r. A kept choice whose shared record is deleted, or recreated at its version by another save, is retired; Start over isn’t paused for good (review P2)')
        dvers = lambda: len([h for h in history() if h[3] == 'dealNote'])
        for how in ('deleted', 'recreated'):
            b0, wr = note('dealNote')[3], 'Practice kept choice whose shared record is then %s.' % how
            rop = landed_discard(pa, wr)
            check(choice_of([pa], wr, b0) is not None and reskey(pa, rop), '%s: a kept choice is up' % how)
            if how == 'deleted': restart(lambda sh: sh.__setitem__('Desk notes', [sh['Desk notes'][0]] + [r for r in sh['Desk notes'][1:] if r[2] != 'dealNote']))
            else: restart(lambda sh: [r.__setitem__(7, 'op-recreated-elsewhere-0001') or r.__setitem__(3, 'Practice recreated at the same version.') for r in sh['Desk notes'][1:] if r[2] == 'dealNote'])
            reopen(pa); nudge(pa); nudge(pa)
            if conflict(pa).count(): conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(2500); nudge(pa)
            check(not reskey(pa, rop) and conflict(pa).count() == 0 and synced(pa) and note('dealNote') and note('dealNote')[3] == local_note(pa) != wr,
                  '%s: a read after it was kept shows that version is no longer shared: the kept choice is retired, no choice is left, nothing discarded comes back (Sheet: %s)' % (how, (note('dealNote') or [''] * 4)[3][:50]))
            v0 = dvers()
            for _ in range(2): reopen(pa); nudge(pa)
            check(dvers() == v0 and conflict(pa).count() == 0 and synced(pa), '%s: reopened twice: nothing is sent again (%d versions, then %d)' % (how, v0, dvers()))
            tap('sim-reset'); paused = pa.locator('[data-reset-blocked]').count() > 0; tap('close')
            check(not paused and resk(pa) == 0, '%s: Start over isn’t paused by it' % how)

        print('4s. Retiring a kept choice removes only the journal entries its own replay wrote, never another tab’s edit with the same words; superseded words aren’t brought back (Codex P1, review R9)')
        jentries = lambda pg: pg.evaluate("() => Object.keys(localStorage).filter(k => k.indexOf('lc.op.') === 0).map(k => { let e = {}; try { e = JSON.parse(localStorage.getItem(k)) || {}; } catch (x) { } return Object.assign(e, { key: k }); })")
        def move_shared(words):   # the shared record moves on elsewhere (another device), one version up
            restart(lambda sh: [r.__setitem__(3, words) or r.__setitem__(4, int(r[4]) + 1) or r.__setitem__(7, 'op-moved-elsewhere-%d' % int(r[4])) for r in sh['Desk notes'][1:] if r[2] == 'dealNote'])
        x0, wk = note('dealNote')[3], 'Practice kept choice, then the shared note moves on and another tab edits back to the earlier words.'
        kop = landed_discard(pa, wk)
        check(choice_of([pa], wk, x0) is not None and reskey(pa, kop), 'Codex: a kept choice is up (earlier words X on this tab)')
        move_shared('Practice Z from another device.'); zrev = int(note('dealNote')[4])
        bkey = pa.evaluate("""([x, base, link]) => { const k = localStorage.getItem('ranch.officeKey') || ''; let h = 2166136261; for (let i = 0; i < k.length; i++) h = Math.imul(h ^ k.charCodeAt(i), 16777619);
          const op = 'n-tabb-' + Date.now().toString(36), key = 'lc.op.L-19917.' + op;
          localStorage.setItem(key, JSON.stringify({ v: 1, k: 'dealNote', text: x, base: base, op: op, at: Date.now(), tab: 'tB', who: (h >>> 0).toString(36), link: link })); return key; }""", [x0, zrev, LINK])
        nudge(pa); nudge(pa)   # this tab reads Z and retires its kept choice; it never saw tab B's entry
        bsurv = [e for e in jentries(pa) if e['key'] == bkey]
        check(not reskey(pa, kop) and len(bsurv) == 1 and bsurv[0].get('text') == x0 and bsurv[0].get('base') == zrev,
              'Codex: the kept choice is retired, and tab B’s own edit (same words, newer base, never seen here) is still in the journal')
        pB = newtab(A); nudge(pB)   # tab B comes back
        r = note('dealNote')
        check(r[3] == x0 and int(r[4]) == zrev + 1 and not [e for e in jentries(pB) if e['key'] == bkey] and pB.locator('#dealwork [data-note-conflict]').count() == 0,
              'Codex: tab B reopened: its edit is sent from the version it was made on (v%s → v%s), nothing to choose' % (zrev, r[4]))
        pB.close(); reopen(pa); nudge(pa)
        check(synced(pa) and local_note(pa) == x0 and resk(pa) == 0, 'Codex: this tab then shows B’s words as saved across devices')

        e1, e2, w9, b9 = 'Practice R9 newer edit E made while the check was out.', 'Practice R9 edit E2 that replaces E here.', 'Practice R9 save discarded but landed.', note('dealNote')[3]
        A.route('**/engine', after_send('abort')); save_fast(pa, w9); pa.wait_for_timeout(2500); A.unroute('**/engine')
        held9 = []
        def h9(r):
            pd = r.request.post_data or ''
            if '"action":"status"' in pd: held9.append(r); return
            if is_save(r): return r.abort()
            r.continue_()
        A.route('**/engine', h9); tapd(pa); pa.wait_for_timeout(800); save_fast(pa, e1); pa.wait_for_timeout(1500)
        first9 = [r for r in held9 if '"opId":"' in (r.request.post_data or '') and (uop(pa, w9) or ['?'])[0] in (r.request.post_data or '')]
        if first9: held9.remove(first9[0]); first9[0].continue_()
        pa.wait_for_timeout(2000); r9 = [json.loads(pa.evaluate("k => localStorage.getItem(k)", k)) for k in pa.evaluate("() => Object.keys(localStorage).filter(k => k.indexOf('lc.res.') === 0)")]
        check(any(o.get('mine') == e1 for o in r9), 'R9: the discarded save had landed: its choice is kept with this tab’s newer edit E as “mine”')
        save_fast(pa, e2); pa.wait_for_timeout(1500)   # Chris replaces E here with E2 (kept in the journal)
        move_shared('Practice R9 Z from another device.')
        A.unroute('**/engine')
        for r in held9:
            try: r.continue_()
            except Exception: pass
        held9.clear(); nudge(pa); nudge(pa)
        check(not [e for e in jentries(pa) if e.get('text') == e1], 'R9: once the shared note moves on, the superseded E isn’t written back into the journal')
        reopen(pa); ct = ctext(pa)
        check(e1 not in ct and 'Saved in another tab' not in ct, 'R9: reopened, E is never offered as “Saved in another tab” (%s)' % ct.replace('\n', ' | ')[:120])
        for _ in range(3):
            if not conflict(pa).count(): break
            conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(2500); nudge(pa)
        check(note('dealNote')[3] == e2 and synced(pa) and resk(pa) == 0, 'R9: Keep sends E2, the edit Chris made last')

        print('4t. A kept choice’s own copies carry its id in the entry itself; it is retired only once they are gone; Chris’s own edits are never touched (review R11a, Codex)')
        tagged = lambda pg, op: [e for e in jentries(pg) if isinstance(e.get('res'), dict) and e['res'].get('op') == op]
        def settled(pg, words, v0, what):
            reopen(pg); nudge(pg)
            check(conflict(pg).count() == 0 and not [e for e in jentries(pg) if e.get('text') == words] and synced(pg) and dvers() == v0,
                  '%s: reopened afterwards: no earlier words offered as “not sent”, nothing sent to the Sheet (%d versions, then %d)' % (what, v0, dvers()))
        # R11a: another tab puts the kept choice again (resPut rewrites it whole), then the shared note moves on
        x1, w11 = note('dealNote')[3], 'Practice R11a save discarded but landed.'
        k11 = landed_discard(pa, w11); nudge(pa)
        t11 = tagged(pa, k11)
        check(choice_of([pa], w11, x1) is not None and reskey(pa, k11) and t11 and all(e.get('text') == x1 and e['res'].get('who') and e['res'].get('link') for e in t11),
              'R11a: a kept choice is up, and the copy its replay sent carries the choice’s id, sign-in and Desk link in the entry')
        pa.evaluate("""() => Object.keys(localStorage).filter(k => k.indexOf('lc.res.') === 0).forEach(k => { const o = JSON.parse(localStorage.getItem(k));
          localStorage.setItem(k, JSON.stringify({ v: 1, k: o.k, op: o.op, mine: o.mine, was: o.was, base: o.base, theirs: o.theirs, at: Date.now() })); })""")   # as another tab putting it again would
        move_shared('Practice R11a newer words from another device.'); v0 = dvers()
        nudge(pa); nudge(pa)
        check(conflict(pa).count() == 0 and not tagged(pa, k11) and not [e for e in jentries(pa) if e.get('text') == x1] and synced(pa) and not reskey(pa, k11) and dvers() == v0,
              'R11a: the shared note moved on: the kept choice is retired with its own copies; nothing sent (%s)' % ctext(pa).replace('\n', ' | ')[:120])
        settled(pa, x1, v0, 'R11a')

        # the replay copy can't be written at all (storage full): never an entry without its tag, never a false draft
        x2, w12 = note('dealNote')[3], 'Practice save discarded but landed while this phone won’t keep journal entries.'
        A.route('**/engine', after_send('abort')); save_fast(pa, w12); pa.wait_for_timeout(2500); A.unroute('**/engine'); k12 = (uop(pa, w12) or [''])[0]
        pa.evaluate("() => { const s = Storage.prototype.setItem; window.__keepJ = s; Storage.prototype.setItem = function (k, v) { if (String(k).indexOf('lc.op.') === 0) throw new Error('QuotaExceededError'); return s.call(this, k, v); }; }")
        tapd(pa); pa.wait_for_timeout(3500); nudge(pa)
        check(reskey(pa, k12) and not [e for e in jentries(pa) if e.get('text') == x2], 'journal full: the kept choice is kept; its replay copy isn’t written, so there is no entry without its tag')
        pa.evaluate("() => { Storage.prototype.setItem = window.__keepJ; }")
        move_shared('Practice newer words after the journal-full replay.'); v0 = dvers(); nudge(pa); nudge(pa)
        check(conflict(pa).count() == 0 and not reskey(pa, k12) and synced(pa) and dvers() == v0, 'journal full: once the shared note moves on, the kept choice is retired; nothing sent')
        settled(pa, x2, v0, 'journal full')

        # its copy can't be removed (storage refuses): the kept choice stays and is tried again; nothing retired early, nothing sent
        x3, w13 = note('dealNote')[3], 'Practice save discarded but landed whose copy this phone won’t remove at first.'
        k13 = landed_discard(pa, w13); nudge(pa)
        check(reskey(pa, k13) and tagged(pa, k13), 'cleanup fails: a kept choice is up with its tagged copy')
        pa.evaluate("() => { const s = Storage.prototype.removeItem; window.__keepR = s; Storage.prototype.removeItem = function (k) { if (String(k).indexOf('lc.op.') === 0) return; return s.call(this, k); }; }")
        move_shared('Practice newer words while removal fails.'); v0 = dvers(); nudge(pa); nudge(pa)
        check(reskey(pa, k13) and tagged(pa, k13) and dvers() == v0, 'cleanup fails: the copy can’t be removed, so the kept choice isn’t retired (it is tried again); nothing sent')
        pa.evaluate("() => { Storage.prototype.removeItem = window.__keepR; }"); nudge(pa); nudge(pa)
        check(conflict(pa).count() == 0 and not reskey(pa, k13) and not tagged(pa, k13) and synced(pa) and dvers() == v0, 'cleanup fails: storage working again, the next read removes the copy and only then retires the kept choice')
        settled(pa, x3, v0, 'cleanup fails')

        # the page goes away after the copies are removed but before the kept choice is retired
        x4, w14 = note('dealNote')[3], 'Practice save discarded but landed, page closed mid-cleanup.'
        k14 = landed_discard(pa, w14); nudge(pa)
        move_shared('Practice newer words before the page closed mid-cleanup.'); v0 = dvers()
        pa.evaluate("o => Object.keys(localStorage).filter(k => k.indexOf('lc.op.') === 0).forEach(k => { const e = JSON.parse(localStorage.getItem(k)); if (e.res && e.res.op === o) localStorage.removeItem(k); })", k14)
        check(reskey(pa, k14) and not tagged(pa, k14), 'interrupted: its copies are gone, the kept choice is still on its key')
        reopen(pa); nudge(pa); nudge(pa)
        check(conflict(pa).count() == 0 and not reskey(pa, k14) and synced(pa) and dvers() == v0, 'interrupted: reopened, the next read retires it; no choice left, nothing sent')
        settled(pa, x4, v0, 'interrupted')

        # R11b: Chris edits back to the earlier words himself while the choice is up: his edit is his, never removed with the copies
        x5, w15 = note('dealNote')[3], 'Practice R11b save discarded but landed.'
        k15 = landed_discard(pa, w15); nudge(pa)
        A.route('**/engine', lambda r: r.abort() if is_save(r) else r.continue_())
        save_fast(pa, 'Practice R11b something else.'); pa.wait_for_timeout(1500); save_fast(pa, x5); pa.wait_for_timeout(1500); A.unroute('**/engine')
        mine5 = [e for e in jentries(pa) if e.get('text') == x5]
        check(mine5 and not [e for e in mine5 if e.get('res')], 'R11b: Chris’s own edit back to the earlier words is in the journal, untagged')
        move_shared('Practice R11b newer words from another device.'); nudge(pa); nudge(pa)
        for _ in range(3):
            if not conflict(pa).count(): break
            conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(2500); nudge(pa)
        check(note('dealNote')[3] == x5 and synced(pa) and resk(pa) == 0, 'R11b: his edit is offered and sent with Keep mine, never removed with the kept choice’s copies')

        print('4u. Follow-ups: typed words are never a replay copy; an earlier version isn’t called “not saved”; a discard mark without its receipt does nothing')
        who_hash = pa.evaluate("""() => { const k = localStorage.getItem('ranch.officeKey') || ''; let h = 2166136261; for (let i = 0; i < k.length; i++) h = Math.imul(h ^ k.charCodeAt(i), 16777619); return (h >>> 0).toString(36); }""")
        # U1: a kept choice is up; another tab's draft takes its place; Chris types the earlier words himself, keeps them, and the kept
        # choice comes back over them: his entry stays untagged, and once the shared note moves on his words are offered, never removed
        x1, w1 = note('dealNote')[3], 'Practice U1 save discarded but landed.'
        k1 = landed_discard(pa, w1); nudge(pa)
        check(choice_of([pa], w1, x1) is not None and reskey(pa, k1), 'U1: a kept choice is up (earlier words on this tab)')
        d1 = 'Practice U1 draft from another tab.'
        pa.evaluate("""([d, who, link]) => { const op = 'n-tabu1-' + Date.now().toString(36); localStorage.setItem('lc.op.L-19917.' + op, JSON.stringify({ v: 1, k: 'dealNote', text: d, base: 0, op: op, at: 1, tab: 'tU1', who: who, link: link })); }""", [d1, who_hash, LINK])
        reopen(pa); ct = ctext(pa)
        check(d1 in ct and 'Saved in another tab' in ct, 'U1: another tab’s draft is offered in its place (%s)' % ct.replace('\n', ' | ')[:120])
        A.route('**/engine', lambda r: r.abort() if is_save(r) else r.continue_())
        save_fast(pa, 'Practice U1 something else.'); pa.wait_for_timeout(1200); save_fast(pa, x1); pa.wait_for_timeout(1200); A.unroute('**/engine')
        conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(2500)
        mine1 = [e for e in jentries(pa) if e.get('text') == x1]
        check(mine1 and not [e for e in mine1 if e.get('res')], 'U1: Keep this one; with the kept choice back on screen, the words Chris typed stay in the journal untagged (%s)' % [bool(e.get('res')) for e in mine1])
        move_shared('Practice U1 newer words from another device.'); nudge(pa); nudge(pa)
        for _ in range(3):
            if not conflict(pa).count(): break
            conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(2500); nudge(pa)
        check(note('dealNote')[3] == x1 and synced(pa) and resk(pa) == 0, 'U1: his words are offered and Keep mine everywhere sends them; they’re never removed with the kept choice')

        # U2: the kept choice is put back after this device's record of the field was lost (another tab's older snapshot): its last
        # confirmed text is gone. Once the shared note moves on, the earlier version is taken: never “Not saved on this phone”, no choice
        x2, w2 = note('dealNote')[3], 'Practice U2 save discarded but landed.'
        k2 = landed_discard(pa, w2); nudge(pa)
        pa.evaluate("() => { const key = " + NK + "; const s = JSON.parse(localStorage.getItem(key)); delete s.sync.dealNote; localStorage.setItem(key, JSON.stringify(s)); }")
        reopen(pa); nudge(pa)
        check(choice_of([pa], w2, x2) is not None and reskey(pa, k2) and local_note(pa) == x2, 'U2: its record lost, the kept choice is put back on open with both versions')
        move_shared('Practice U2 newer words from another device.'); z2 = note('dealNote')[3]; v0 = dvers()
        pa.evaluate("() => { window.__unsaved = 0; new MutationObserver(() => { if (document.querySelector('[data-note-unsaved]')) window.__unsaved++; }).observe(document.body, { childList: true, subtree: true }); }")
        nudge(pa); nudge(pa); seen = pa.evaluate('() => window.__unsaved')
        check(not seen and conflict(pa).count() == 0 and synced(pa) and local_note(pa) == z2 and not reskey(pa, k2) and dvers() == v0,
              'U2: the shared note moved on: the newer version is taken, “Not saved on this phone” never shows (%d), no choice, nothing sent (%s)' % (seen, ctext(pa).replace('\n', ' | ')[:120]))
        reopen(pa); nudge(pa)
        check(conflict(pa).count() == 0 and synced(pa) and local_note(pa) == z2 and dvers() == v0, 'U2: and it stays that way after a reload')

        # U3: discard marks with no receipt (a cross-tab race leaves one): one whose save no tab holds shows and changes nothing; one on a
        # save still waiting here is the discard Chris tapped for exactly that edit, so the save is discarded here, never sent again
        mk = lambda w, op: 'lc.und.L-19917.%s.%s.%s' % (w, LINK, op)
        pa.evaluate("k => localStorage.setItem(k, '1')", mk(who_hash, 'n-orphan-u3-0001')); v0 = dvers()
        nudge(pa); tap('sim-reset'); paused = pa.locator('[data-reset-blocked]').count() > 0; tap('close')
        check(synced(pa) and conflict(pa).count() == 0 and pa.locator('#dealwork [data-note-checking], #dealwork [data-note-unchecked]').count() == 0 and not paused and dvers() == v0,
              'U3: a discard mark whose save no tab holds shows nothing, hides nothing and doesn’t pause Start over')
        pa.evaluate("k => localStorage.removeItem(k)", mk(who_hash, 'n-orphan-u3-0001'))
        u3, b3 = 'Practice U3 save the office held without writing.', note('dealNote')[3]
        A.route('**/engine', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': False, 'hold': True, 'nowrite': True, 'retry': True, 'reason': 'Busy for a moment.'})) if is_save(r) else r.continue_())
        save_fast(pa, u3); pa.wait_for_timeout(1500); A.unroute('**/engine')
        op3 = ([e['op'] for e in jentries(pa) if e.get('text') == u3] or [''])[0]
        check(op3 and ukeys(pa) == 0 and note('dealNote')[3] == b3 and u3 in W(pa), 'U3: the office held it without writing: its receipt is gone, the edit waits on this phone')
        pa.evaluate("k => localStorage.setItem(k, '1')", mk(who_hash, op3))   # another tab's Discard marked it just as this tab dropped the receipt
        u3posts = []; A.on('request', lambda r: u3posts.append(r.post_data or '') if '/engine' in r.url else None)
        nudge(pa); nudge(pa)
        check(note('dealNote')[3] == b3 and local_note(pa) == b3 and synced(pa) and conflict(pa).count() == 0 and ukeys(pa) == 0 and op3 in marks(pa) and resk(pa) == 0
              and not any(op3 in x and '"action":"save"' in x for x in u3posts) and not [e for e in jentries(pa) if e.get('text') == u3],
              'U3: that save is discarded here, never sent again: the earlier words stay everywhere, its entry is gone (its mark stays), nothing to choose (%s)' % ctext(pa).replace('\n', ' | ')[:120])

        print('4v. A Discard in another tab lands while this tab’s save is out: never retried, reloaded back, rebased (N1, N2) or sent by a third tab (Codex P1)')
        vheld = []
        def vhold(r):
            if is_save(r): vheld.append(r)
            else: r.continue_()
        vabort = lambda r: r.abort() if is_save(r) else r.continue_()
        def vrel(how):
            for r in list(vheld):
                try:
                    if how == 'nowrite': r.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': False, 'hold': True, 'nowrite': True, 'retry': True, 'reason': 'Busy for a moment.'}))
                    else: r.continue_()
                except Exception: pass
            vheld.clear()
        def vtab():   # another tab of this browser whose own saves never get out, so only its Discard counts
            tp = A.new_page(); tp.on('pageerror', lambda e: ea.append(str(e))); tp.route('**/engine', vabort)
            tp.goto(U + '/desk/#desk'); tp.wait_for_timeout(3500); tp.wait_for_selector('#dealwork', timeout=15000); return tp
        def vout(words, n_tabs=1):   # this tab's save goes out and is held; the other tab(s) open holding it, and the first one discards it
            A.route('**/engine', vhold); save_fast(pa, words); pa.wait_for_timeout(600)
            tabs = [vtab() for _ in range(n_tabs)]; op = (uop(pa, words) or [''])[0]
            tapd(tabs[0]); tabs[0].wait_for_timeout(1500); return op, tabs
        vwords = lambda pg, w: w in W(pg) or bool([e for e in jentries(pg) if e.get('text') == w])
        # V1: answered "not written" after the mark; then the retry, a third tab holding the same save, a reload, and a later typed edit
        wb, v1 = note('dealNote')[3], 'Practice V1 save discarded in another tab while it was out, then not written.'
        op1, tabs = vout(v1, 2)
        check(op1 and op1 in marks(pa) and len(vheld) == 1 and v1 in W(pa) and v1 not in W(tabs[0]), 'V1: this tab’s save is out; another tab discards it: the mark is written before the answer')
        vrel('nowrite'); A.unroute('**/engine'); pa.wait_for_timeout(1500)
        check(not vwords(pa, v1) and op1 in marks(pa) and note('dealNote')[3] == wb, 'V1: the office answers “not written”: the discard stands in this tab too; the mark stays')
        nudge(pa)
        check(note('dealNote')[3] == wb and not vwords(pa, v1), 'V1: the next check doesn’t send it again')
        tabs[1].unroute('**/engine'); nudge(tabs[1])
        check(note('dealNote')[3] == wb and v1 not in W(tabs[1]), 'V1: a third tab that held the same save discards it too; it never sends it')
        for tp in tabs: tp.close()
        reopen(pa); nudge(pa)
        check(note('dealNote')[3] == wb and not vwords(pa, v1) and conflict(pa).count() == 0 and synced(pa), 'V1: reloaded: still discarded, nothing to choose')
        v1b = 'Practice V1 later edit Chris types after the discard.'; save_fast(pa, v1b); pa.wait_for_timeout(2500)
        check(note('dealNote')[3] == v1b and synced(pa), 'V1: a later edit he types goes out as usual')
        # V2 (N1): while it is out, another device writes the same words back; the answer is a conflict an automatic rebase would resend
        wb, v2 = note('dealNote')[3], 'Practice V2 save discarded in another tab while it was out, then a conflict.'
        op2, tabs = vout(v2)
        restart(lambda sh: [r.__setitem__(4, int(r[4]) + 1) or r.__setitem__(7, 'op-same-words-v2-0001') for r in sh['Desk notes'][1:] if r[2] == 'dealNote'])
        vrel('continue'); A.unroute('**/engine'); pa.wait_for_timeout(2500)
        check(note('dealNote')[3] == wb and not vwords(pa, v2) and op2 in marks(pa), 'V2 (N1): the conflict isn’t rebased and resent under a new id: the shared note keeps its words')
        nudge(pa); tabs[0].close()
        check(note('dealNote')[3] == wb and not vwords(pa, v2) and conflict(pa).count() == 0 and synced(pa), 'V2 (N1): and the next check leaves it that way')
        # V3 (N2): this tab's earlier save lands with its answer lost; the newer edit is out and discarded in another tab; the conflict
        # names this tab's own late save, which N2 would rebase over
        v3a, v3b = 'Practice V3 earlier save whose answer was lost.', 'Practice V3 newer edit discarded in another tab while it was out.'
        A.route('**/engine', after_send('abort')); save_fast(pa, v3a); pa.wait_for_timeout(2500); A.unroute('**/engine')
        op3b, tabs = vout(v3b)
        vrel('continue'); A.unroute('**/engine'); pa.wait_for_timeout(2500)
        check(note('dealNote')[3] == v3a and not vwords(pa, v3b) and op3b in marks(pa), 'V3 (N2): the conflict with this tab’s own late save isn’t rebased: the discarded edit never lands (Sheet: %s)' % note('dealNote')[3][:50])
        nudge(pa); tabs[0].close(); nudge(pa)
        check(note('dealNote')[3] == v3a and v3a in W(pa) and not vwords(pa, v3b) and conflict(pa).count() == 0 and synced(pa), 'V3 (N2): the next read shows the late save as the shared note; nothing to choose')

        print('4w. A button already on screen when another tab discards that save (Try again, Use that one, Keep this one): the discard stands (Codex P1)')
        def wtoasts(pg): pg.evaluate("() => { window.__wt = []; if (window.__wto) window.__wto.disconnect(); (window.__wto = new MutationObserver(m => m.forEach(x => x.addedNodes.forEach(n => { if (n.classList && n.classList.contains('toast')) window.__wt.push(n.textContent); })))).observe(document.body, { childList: true }); }")
        wsaid = lambda pg: ' | '.join(pg.evaluate('() => window.__wt || []'))
        wfix = lambda body: (lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps(body)) if is_save(r) else r.continue_())
        wop = lambda pg: (notes_rec(pg).get('sync', {}).get('dealNote') or {}).get('op') or ''
        # W1: this tab's save is refused and shows Try again; another tab opens, shows the same refusal and discards it; then Try again here
        wb, w1 = note('dealNote')[3], 'Practice W1 refused here, then discarded in another tab.'
        A.route('**/engine', wfix({'ok': False, 'refused': True, 'code': 'rows', 'reason': 'The Desk notes tab is full.'})); save_fast(pa, w1); pa.wait_for_timeout(1500)
        op1 = wop(pa); A.unroute('**/engine')
        check(pa.locator('#dealwork [data-note-refused="dealNote"] [data-act="note-retry"]').count() > 0 and op1, 'W1: the refusal is on screen here, with Try again')
        tw = vtab(); check(tw.locator('#dealwork [data-note-refused="dealNote"]').count() > 0, 'W1: another tab shows the same refusal')
        tw.locator('#dealwork [data-note-refused="dealNote"] [data-act="note-retry"]').click(); tw.wait_for_timeout(1500)   # it tries once more there (it doesn't get out), then discards it
        tapd(tw); tw.wait_for_timeout(800)
        check(op1 in marks(pa) and w1 not in W(tw), 'W1: that tab tries again (a new id), then discards it; the id this tab still shows is marked too, though no receipt was open')
        wtoasts(pa); pa.locator('#dealwork [data-note-refused="dealNote"] [data-act="note-retry"]').click(); pa.wait_for_timeout(2500)
        check(note('dealNote')[3] == wb and not vwords(pa, w1) and 'Discarded in another tab' in wsaid(pa) and pa.locator('#dealwork [data-note-refused]').count() == 0,
              'W1: Try again here (a stale button) doesn’t resend it under a new id: the screen shows the discard (%s)' % wsaid(pa)[:120])
        nudge(pa); tw.close(); check(note('dealNote')[3] == wb and not vwords(pa, w1), 'W1: and the next check leaves it discarded')
        w1b = 'Practice W1 a new edit Chris types afterwards.'; save_fast(pa, w1b); pa.wait_for_timeout(2500)
        check(note('dealNote')[3] == w1b and synced(pa), 'W1: a new edit he types afterwards lands as usual')
        # W2: two tabs' edits wait ("not written"); this tab shows the other tab's as a choice; that tab discards it; then Use that one here
        wb, w2c, w2a = note('dealNote')[3], 'Practice W2 the other tab’s edit, discarded there.', 'Practice W2 this tab’s own edit.'
        A.route('**/engine', wfix({'ok': False, 'hold': True, 'nowrite': True, 'retry': True, 'reason': 'Busy for a moment.'}))
        tw = vtab(); save_fast(tw, w2c); tw.wait_for_timeout(1200); save_fast(pa, w2a); pa.wait_for_timeout(1200); reopen(pa)
        check(conflict(pa).count() > 0 and w2c in ctext(pa) and local_note(pa) == w2a, 'W2: this tab shows the other tab’s edit as a choice (%s)' % ctext(pa).replace('\n', ' | ')[:160])
        tapd(tw); tw.wait_for_timeout(800); A.unroute('**/engine')
        wtoasts(pa)
        if conflict(pa).count(): conflict(pa).locator('[data-act="note-take"]').click(); pa.wait_for_timeout(2500)
        check(note('dealNote')[3] != w2c and w2c not in W(pa) and not [e for e in jentries(pa) if e.get('text') == w2c] and local_note(pa) == w2a and 'discarded in another tab' in wsaid(pa),
              'W2: Use that one doesn’t take or send the discarded edit; this tab’s own edit stays (%s / %s)' % (note('dealNote')[3][:40], wsaid(pa)[:100]))
        check(note('dealNote')[3] == w2a and conflict(pa).count() == 0 and local_note(pa) == w2a, 'W2: and this tab’s own edit goes out right away, without waiting for the next check (the other tab’s discarded save is still being checked)')
        nudge(pa); tw.close()
        check(note('dealNote')[3] == w2a and w2c not in W(pa) and conflict(pa).count() == 0, 'W2: the discarded one never lands')
        # W3: this tab's save is answered with a conflict (another device wrote first) and shows Keep mine everywhere; another tab, holding
        # the same save, discards it; then Keep mine everywhere here (it would re-send under a new id)
        w3, w3o = 'Practice W3 this tab’s edit, a conflict here, then discarded in another tab.', 'Practice W3 another device’s version.'
        restart(lambda sh: [r.__setitem__(3, w3o) or r.__setitem__(4, int(r[4]) + 1) or r.__setitem__(7, 'op-other-device-w3-0001') for r in sh['Desk notes'][1:] if r[2] == 'dealNote'])
        save_fast(pa, w3); pa.wait_for_timeout(2500); op3 = wop(pa)
        check(conflict(pa).count() > 0 and w3o in ctext(pa) and conflict(pa).locator('[data-act="note-keep"]').count() > 0 and op3, 'W3: the conflict is on screen here, with Keep mine everywhere')
        tw = vtab(); tapd(tw); tw.wait_for_timeout(800)
        check(op3 in marks(pa) and w3 not in W(tw), 'W3: the other tab discards that save; its id is marked, though no receipt was open')
        wtoasts(pa); conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(3000)
        check(note('dealNote')[3] == w3o and not vwords(pa, w3) and 'Discarded in another tab' in wsaid(pa),
              'W3: Keep mine everywhere here (a stale button) doesn’t re-send it under a new id: the screen shows the discard (%s / %s)' % (note('dealNote')[3][:40], wsaid(pa)[:100]))
        nudge(pa); tw.close()
        check(note('dealNote')[3] == w3o and w3o in W(pa) and not vwords(pa, w3) and conflict(pa).count() == 0 and synced(pa), 'W3: the next read shows the other device’s version; nothing to choose')
        # W5: two tabs' drafts again; the discarded edit is the one on screen here, and Keep this one is tapped
        wb, w3a, w3c = note('dealNote')[3], 'Practice W5 this tab’s own edit, still waiting.', 'Practice W5 the other tab’s later edit, discarded there.'
        A.route('**/engine', wfix({'ok': False, 'hold': True, 'nowrite': True, 'retry': True, 'reason': 'Busy for a moment.'}))
        tw = vtab(); save_fast(pa, w3a); pa.wait_for_timeout(1200); save_fast(tw, w3c); tw.wait_for_timeout(1200); reopen(pa)
        check(conflict(pa).count() > 0 and local_note(pa) == w3c and w3a in ctext(pa), 'W5: the other tab’s later edit is on screen here, this tab’s own is offered')
        tapd(tw); tw.wait_for_timeout(800); A.unroute('**/engine')
        wtoasts(pa); conflict(pa).locator('[data-act="note-keep"]').click(); pa.wait_for_timeout(2500)
        check(note('dealNote')[3] == wb and w3c not in W(pa) and not [e for e in jentries(pa) if e.get('text') == w3c] and 'Discarded in another tab' in wsaid(pa),
              'W5: Keep this one doesn’t keep or send the discarded edit: the screen shows the discard (%s / %s)' % (note('dealNote')[3][:40], wsaid(pa)[:100]))
        check(conflict(pa).count() > 0 and w3a in ctext(pa), 'W5: this tab’s own edit is offered again, nothing lost')
        if conflict(pa).count(): conflict(pa).locator('[data-act="note-take"]').click(); pa.wait_for_timeout(2500)
        tw.close(); nudge(pa)
        check(note('dealNote')[3] == w3a and synced(pa) and w3c not in W(pa), 'W5: Chris picks his own edit and it lands; the discarded one never does')
        # W4: Discard on an edit this browser couldn't keep still works (no other tab can hold it, so nothing needs marking)
        wb, w4 = note('dealNote')[3], 'Practice W4 edit this browser won’t keep, then discarded.'
        A.set_offline(True); pa.evaluate("() => { const s = Storage.prototype.setItem; window.__keep4 = s; Storage.prototype.setItem = function (k, v) { if (String(k).indexOf('lc.') === 0) throw new Error('QuotaExceededError'); return s.call(this, k, v); }; }")
        save_fast(pa, w4); pa.wait_for_timeout(1500); un4 = pa.locator('#dealwork [data-note-unsaved="dealNote"]'); wtoasts(pa)
        check(un4.count() > 0 and un4.locator('[data-act="note-discard"]').count() > 0, 'W4: “Not saved on this phone”, with Discard')
        un4.locator('[data-act="note-discard"]').click(); pa.wait_for_timeout(800)
        check(w4 not in W(pa) and 'Nothing was discarded' not in wsaid(pa) and 'Discarded' in wsaid(pa), 'W4: Discard takes it off the screen (%s)' % wsaid(pa)[:100])
        pa.evaluate("() => { Storage.prototype.setItem = window.__keep4; }"); A.set_offline(False); pa.wait_for_timeout(2500); nudge(pa)
        check(note('dealNote')[3] == wb and w4 not in W(pa), 'W4: and it never reaches the Sheet')

        print('4x. A save that changed id keeps its discard through journal recovery and a late “written” answer (Codex P1, round 4)')
        def ptab():   # another tab of this browser whose saves go out as the context allows
            tp = A.new_page(); tp.on('pageerror', lambda e: ea.append(str(e)))
            tp.goto(U + '/desk/#desk'); tp.wait_for_timeout(3500); tp.wait_for_selector('#dealwork', timeout=15000); return tp
        REFUSE = {'ok': False, 'refused': True, 'code': 'rows', 'reason': 'The Desk notes tab is full.'}
        NOWRITE = {'ok': False, 'hold': True, 'nowrite': True, 'retry': True, 'reason': 'Busy for a moment.'}
        def retry(pg):
            b = pg.locator('#dealwork [data-note-refused="dealNote"] [data-act="note-retry"]')
            if b.count(): b.click()
        # X1: refused as A; Try again sends B, answered "not written" (held here); a tab still showing A discards A; that tab and the one
        # holding B close; a fresh tab recovers B from the journal before it is sent
        wb, x1 = note('dealNote')[3], 'Practice X1 refused, tried again offline, then discarded in another tab.'
        A.route('**/engine', wfix(REFUSE)); tr = ptab(); save_fast(tr, x1); tr.wait_for_timeout(1500); opA = wop(tr)
        tw = vtab(); A.unroute('**/engine'); A.route('**/engine', wfix(NOWRITE)); retry(tr); tr.wait_for_timeout(1500); opB = wop(tr)
        check(opA and opB and opA != opB and [e for e in jentries(tr) if e.get('op') == opB and e.get('text') == x1] and note('dealNote')[3] == wb,
              'X1: Try again gave the save a new id (B); B waits in the journal, not written')
        tapd(tw); tw.wait_for_timeout(800); A.unroute('**/engine')
        check(opA in marks(tw) and x1 not in W(tw), 'X1: a tab still showing A discards it (it never saw B) (marks %s / A %s / %s)' % (marks(tw)[-3:], opA, W(tw)[:120].replace('\n', ' | ')))
        tr.close(); tw.close()
        tf = ptab(); tf.wait_for_timeout(1500); nudge(tf)
        check(note('dealNote')[3] == wb and x1 not in W(tf) and not [e for e in jentries(tf) if e.get('text') == x1],
              'X1: a fresh tab recovering B from the journal finds A’s discard on B’s line and never sends it (Sheet: %s / %s)' % (note('dealNote')[3][:50], W(tf)[:160].replace('\n', ' | ')))
        save_fast(tf, x1); tf.wait_for_timeout(2500)
        check(note('dealNote')[3] == x1 and synced(tf), 'X1: Chris types the same words again: a save of its own, it lands')
        tf.close()
        # (test harness only: X2 starts from an empty journal and no choice on screen, so nothing X1 left behind carries over)
        pa.evaluate("() => { Object.keys(localStorage).filter(k => k.indexOf('lc.op.') === 0).forEach(k => localStorage.removeItem(k)); const key = " + NK + "; const s = JSON.parse(localStorage.getItem(key)); if (s && s.sync && s.sync.dealNote) { s.sync.dealNote.conflict = null; localStorage.setItem(key, JSON.stringify(s)); } }")
        reopen(pa); nudge(pa)
        # X2: refused as A; a tab still showing A discards it while Try again's B is out; B's "written" answer comes late
        wb, x2 = note('dealNote')[3], 'Practice X2 refused, tried again, discarded in another tab while that try was out.'
        A.route('**/engine', wfix(REFUSE)); tr = ptab(); save_fast(tr, x2); tr.wait_for_timeout(1500); tw = vtab(); A.unroute('**/engine')
        A.route('**/engine', vhold); retry(tr); tr.wait_for_timeout(800)
        check(len(vheld) == 1, 'X2: B is out')
        opB = wop(tr); tapd(tw); tw.wait_for_timeout(800)
        # that tab marked B's open receipt too; take that mark back so only A carries the discard (as when the other tab can't see B's
        # receipt yet): B's line must still carry it
        tw.evaluate("op => Object.keys(localStorage).filter(k => k.indexOf('lc.und.') === 0 && k.endsWith('.' + op)).forEach(k => localStorage.removeItem(k))", opB)
        check(opA in marks(tw) and opB not in marks(tw), 'X2: only A is marked while B is out')
        tw.close(); vrel('continue'); A.unroute('**/engine'); tr.wait_for_timeout(2500)
        check(note('dealNote')[3] == x2, 'X2: B landed (the Sheet has it)')
        check(opB in [json.loads(u)['op'] for u in uncs(tr)], 'X2: its receipt is kept: a “written” answer for a save whose line was discarded is never taken as the end of it')
        nudge(tr); nudge(tr)
        ct2 = ctext(tr); choice2 = conflict(tr).count() > 0 and x2 in ct2
        check(choice2 or (note('dealNote')[3] == wb and x2 not in W(tr)), 'X2: the next check settles it as a discarded save: the discard holds (the earlier words are written back) or it comes back as a choice (Sheet: %s / %s)' % (note('dealNote')[3][:40], ct2.replace('\n', ' | ')[:120]))
        if choice2: conflict(tr).locator('[data-act="note-keep"]').click(); tr.wait_for_timeout(2500)
        check(note('dealNote')[3] == wb and conflict(tr).count() == 0, 'X2: the earlier words are the shared note; nothing else to choose')
        tr.close(); reopen(pa); nudge(pa)

        print('4j. A choice is named by save id, never by matching words (S13)')
        t8 = 'Practice S13 order the pre-inspection'; add(pa, t8); desk(pb); k8 = item(t8)[2]
        A.route('**/engine', cutsave); tick(pa, t8); row(pa, t8).locator('[data-act="task-rm"]').click(); pa.wait_for_timeout(2000)   # the phone, offline: checks it, then removes it
        tick(pb, t8)   # the laptop checks the same item: the same words the phone tried first
        A.unroute('**/engine'); nudge(pa)
        cc = pa.locator('#dealwork [data-note-conflict="%s"]' % k8); ct = cc.inner_text() if cc.count() else ''
        check(item(t8)[3] == '[x] ' + t8 and cc.count() > 0 and 'Sent earlier from this tab' not in ct and 'other device' in ct,
              'S13: the laptop’s check, the same words the phone tried offline, is named “your other device”, not “sent earlier from this tab” (%s)' % ct.replace('\n', ' | ')[:200])
        sent_store = pa.evaluate("() => Object.keys(localStorage).filter(k => k.indexOf('lc.sent.') === 0).map(k => localStorage.getItem(k)).join('\\n')")
        check(t8 not in sent_store and 'Practice' not in sent_store, 'what this browser sent is kept as save ids only, never words')
        cc.locator('[data-act="note-take"]').click(); pa.wait_for_timeout(1000)
        check(ticked(pa, t8) and pa.locator('#dealwork [data-note-conflict]').count() == 0, 'S13: Use that version takes the laptop’s check')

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
        pc.evaluate("() => { const k = " + NK + "; const s = JSON.parse(localStorage.getItem(k)); s.sync = {}; localStorage.setItem(k, JSON.stringify(s)); }")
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
        write(pa, longnote); held_here = local_note(pa)
        check(3990 <= len(note('dealNote')[3]) <= 4000 and held_here == note('dealNote')[3] and synced(pa), 'a note over 4,000 characters: the phone keeps exactly what the Sheet keeps, so “saved across devices” is true (Sheet %d, phone %d, labels %s)' % (len(note('dealNote')[3]), len(held_here), pa.locator('#dealwork [data-note-synced], #dealwork [data-note-held], #dealwork [data-here-only], #dealwork [data-note-conflict]').all_inner_texts()))

        print('8c. Two sign-ins in one browser: one never sees or sends the other’s notes, and each gets its own back')
        KEYB = 'practice-office-key-B-fedcba9876543210'
        nA, tA = 'Practice ACCOUNT-A private note, unsent.', 'Practice ACCOUNT-A private item'
        posts = []; A.on('request', lambda r: posts.append(r.post_data or '') if '/engine' in r.url else None)
        A.route('**/engine', cutsave); add(pa, tA); A.unroute('**/engine')
        held = []; A.route('**/engine', lambda r: held.append(r) if is_save(r) else r.continue_()); save_fast(pa, nA); pa.wait_for_timeout(1500)
        check(len(held) >= 1 and nA in W(pa), 'under sign-in A: an unsent note and item, the note’s save still out')
        pK = A.new_page(); pK.goto(U + '/__practice/log'); pK.wait_for_timeout(300)   # another tab of this site (a plain page, so nothing in it calls the engine)
        restart(props={'OFFICE_KEY': KEYB}); at = len(posts)
        pK.evaluate("k => localStorage.setItem('ranch.officeKey', k)", KEYB); pa.wait_for_timeout(1500)   # another tab signs in as B
        for r in held:   # A's save answers only now, after the sign-in changed
            try: d0 = json.loads(r.request.post_data); r.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True, 'rev': 42, 'note': d0.get('note'), 'opId': d0.get('opId'), 'saved': 1}))
            except Exception: pass
        pa.wait_for_timeout(1500); A.unroute('**/engine')
        body = pa.inner_text('body')
        check('signed in differently' in body and nA not in body and tA not in body, 'the open tab of A: its notes leave the screen and it asks for a reload (%s)' % [('signed in differently' in body), nA in body, tA in body, [l for l in body.split('\n') if 'ACCOUNT-A' in l or 'signed in' in l][:4]])
        recA = pa.evaluate("() => { const ks = Object.keys(localStorage).filter(k => k.startsWith('lc.notes.L-19917.')); return ks.map(k => JSON.parse(localStorage.getItem(k))); }")
        a_rec = [x for x in recA if x.get('fields', {}).get('dealNote') == nA]
        check(len(a_rec) == 1 and a_rec[0]['sync'].get('dealNote', {}).get('pending') and pa.evaluate("() => localStorage.getItem('ranch.officeKey')") == KEYB,
              'the late answer for A is ignored: A’s note is still kept under A, still waiting; B’s sign-in is untouched (%s)' % json.dumps([[x.get('who'), x.get('fields', {}).get('dealNote', '')[:30], x.get('sync', {}).get('dealNote')] for x in recA])[:600])
        pN = A.new_page(); pN.goto(U + '/desk/#desk'); pN.wait_for_timeout(4000); reopen(pa)
        for pg, nm in ((pN, 'a new tab'), (pa, 'the reloaded tab')):
            bt = pg.inner_text('body')
            check(nA not in bt and tA not in bt and 'signed in differently' not in bt, 'under sign-in B, %s shows none of A’s notes anywhere on the page' % nm)
        pN.wait_for_timeout(1500)
        check(not any(nA in x or tA in x for x in posts[at:]), 'under sign-in B no request carries A’s notes (%d requests)' % len(posts[at:]))
        restart(props={'OFFICE_KEY': KEY}); pN.evaluate("k => localStorage.setItem('ranch.officeKey', k)", KEY); pN.close(); pK.close()
        reopen(pa); nudge(pa)
        check(note('dealNote')[3] == nA and item(tA) is not None and nA in W(pa) and synced(pa), 'signed in as A again: A’s note and item come back and are sent')
        Lx, pL, eL = session(False); lposts = []; Lx.on('request', lambda r: lposts.append(r.post_data or '') if '/engine' in r.url else None)
        desk(pL); LEG = 'Practice LEGACY note kept by an older Desk.'
        pL.evaluate("""t => { const s = JSON.parse(localStorage.getItem('lc.state')); Object.values(s.tenants).forEach(x => { if (x.listings['L-19917']) x.listings['L-19917'].dealNote = t; }); localStorage.setItem('lc.state', JSON.stringify(s)); }""", LEG)
        desk(pL); nudge(pL)
        lk = pL.locator('#dealwork [data-legacy-locked]')
        check(lk.count() == 1 and lk.get_attribute('data-legacy') == '1' and 'can’t tell who wrote it' in lk.inner_text() and LEG not in pL.evaluate("() => document.documentElement.outerHTML")
              and pL.locator('[data-act^="legacy-"]').count() == 0 and not any(LEG in x for x in lposts) and note('dealNote')[3] == nA,
              'a note an older Desk kept with no sign-in is only counted, even under the office this home belongs to: no words, no Copy, Use or Discard, never sent')
        desk(pL); check(pL.locator('#dealwork [data-legacy-locked]').count() == 1 and LEG in pL.evaluate("() => localStorage.getItem('lc.state')"), 'after a reload: still counted only, still in the older Desk’s own storage')
        Lx.close()

        print('8d. Upgrading from an earlier Desk with a note it never sent, then rolling back')
        shutil.copy(EARLIER, root + '/desk/index.html')
        Ux, pu, eu = session(True); uposts = []; Ux.on('request', lambda r: uposts.append(r.post_data or '') if '/engine' in r.url else None)
        def cb(pg): pg.goto(U + '/desk/#closing-book'); pg.reload(); pg.wait_for_timeout(3500)
        def cwrite(pg, text):
            pg.locator('[data-act=edit][data-v="closing-note"]').first.click(); pg.wait_for_timeout(300)
            pg.fill('form[data-form="book-note"][data-k="closingNote"] textarea', text); pg.locator('form[data-form="book-note"][data-k="closingNote"] button:has-text("Save note")').click(); pg.wait_for_timeout(2000)
        cnote = lambda: note('closingNote'); cvers = lambda: len([x for x in history() if x[3] == 'closingNote'])
        lstate = lambda pg: pg.evaluate("() => localStorage.getItem('lc.state') || ''")
        def legacy_part(pg):
            s0 = json.loads(lstate(pg)); return json.dumps([s0.get('noteSync'), [{f: t['listings'].get('L-19917', {}).get(f) for f in ('closingNote', 'homeBookNote', 'dealNote', 'dealTasks')} for t in s0['tenants'].values()]], sort_keys=True)
        u1, u2 = 'Practice UPG closing note the live Desk confirmed.', 'Practice UPG closing note the live Desk never sent.'
        cb(pu); cwrite(pu, u1); Ux.set_offline(True); cwrite(pu, u2); pu.wait_for_timeout(1000); Ux.set_offline(False)
        check(cnote()[3] == u1 and u2 in lstate(pu), 'on the earlier Desk: one closing note confirmed, a newer one kept on the phone, not sent')
        was = legacy_part(pu); at = len(uposts)
        shutil.copy(NEW, root + '/desk/index.html')
        Ux.route('**/engine', cutsave); desk(pu); Ux.unroute('**/engine'); nudge(pu)
        uk = pu.locator('#dealwork [data-legacy-locked]')
        check(uk.count() == 1 and uk.get_attribute('data-legacy') == '1' and u2 not in pu.evaluate("() => document.documentElement.outerHTML") and pu.locator('[data-act^="legacy-"]').count() == 0,
              'after the upgrade: only the unsent note is counted (the confirmed one isn’t); its words aren’t on the page and there’s nothing to tap')
        check(cnote()[3] == u1 and not any(u2 in x for x in uposts[at:]) and legacy_part(pu) == was, 'nothing is sent, and the earlier Desk’s storage is unchanged')
        v0 = cvers(); desk(pu); check(pu.locator('#dealwork [data-legacy-locked]').count() == 1 and legacy_part(pu) == was, 'after a reload: the same')
        shutil.copy(EARLIER, root + '/desk/index.html'); cb(pu); pu.evaluate("() => window.dispatchEvent(new Event('online'))"); pu.wait_for_timeout(4000); cb(pu)
        bt = pu.inner_text('body'); r0 = cnote()
        check(u2 in bt and r0[3] == u2 and cvers() == v0 + 1 and 'Two versions' not in bt and u1 in [x[4] for x in history() if x[3] == 'closingNote'],
              'rolled back to the earlier Desk: it still has its note, sends it, and it lands once (no choice); the confirmed one is in history (v%s)' % r0[4])
        shutil.copy(NEW, root + '/desk/index.html'); desk(pu); nudge(pu)
        check(pu.locator('#dealwork [data-legacy-locked]').count() == 0, 'back on this build: the note the earlier Desk has now sent isn’t counted any more')
        Ux.close()

        print('8e. What an earlier Desk kept stays counted only, under every sign-in, even one this home now belongs to (P1-1)')
        Gx, pg8, eg = session(False); gseen = []
        Gx.on('request', lambda r: gseen.append((r.url or '') + '\n' + (r.post_data or '')))
        gets = []
        def on_resp(r):
            try:
                if '/engine' in r.url and '"action":"get"' in (r.request.post_data or ''): gets.append(bool(r.json().get('ok')))
            except Exception: pass
        Gx.on('response', on_resp)
        desk(pg8)
        LG = {'dealNote': 'Practice LEGACY-P1 deal note, A only.', 'closingNote': 'Practice LEGACY-P1 closing note, A only.', 'homeBookNote': 'Practice LEGACY-P1 home book note, A only.'}
        LGT = 'Practice LEGACY-P1 checklist item, A only'
        pg8.evaluate("""([f, t]) => { const s = JSON.parse(localStorage.getItem('lc.state')); Object.values(s.tenants).forEach(x => { const l = x.listings['L-19917']; if (!l) return; Object.assign(l, f); l.dealTasks = Object.assign({}, l.dealTasks || {}, { 'task-legacyp1001': '[ ] ' + t }); }); localStorage.setItem('lc.state', JSON.stringify(s)); }""", [LG, LGT])
        secrets = list(LG.values()) + [LGT]
        def lraw(pg):
            ls = [t0['listings']['L-19917'] for t0 in json.loads(lstate(pg) or '{}').get('tenants', {}).values() if 'L-19917' in t0.get('listings', {})]
            return json.dumps([[l.get(f) for f in ('dealNote', 'closingNote', 'homeBookNote')] + [(l.get('dealTasks') or {}).get('task-legacyp1001')] for l in ls])
        was8 = lraw(pg8)
        check(all(x in was8 for x in secrets), 'an earlier Desk’s storage holds a deal, closing and home book note and a checklist item, never sent')
        def tapv(pg, act, v): pg.evaluate("([a, v]) => { const b = document.createElement('button'); b.dataset.act = a; b.dataset.v = v; b.hidden = true; document.body.appendChild(b); b.click(); b.remove(); }", [act, v]); pg.wait_for_timeout(1000)
        def leaked(pg): return [x for x in secrets if x in pg.evaluate("() => document.documentElement.outerHTML + [...document.querySelectorAll('textarea,input')].map(t => t.value).join('\\n')")]
        def quarantined(pg, who):
            desk(pg); nudge(pg); lk = pg.locator('#dealwork [data-legacy-locked]')
            check(lk.count() == 1 and lk.get_attribute('data-legacy') == '4' and 'can’t tell who wrote them' in lk.inner_text() and pg.locator('[data-act^="legacy-"]').count() == 0 and not leaked(pg),
                  '%s: the four are only counted; none of their words on the page, nothing to tap (%s)' % (who, leaked(pg)))
            for v in ('dealNote', 'closingNote', 'homeBookNote', 'task-legacyp1001'):
                for act in ('legacy-copy', 'legacy-use', 'legacy-drop'): tapv(pg, act, v)
            for h in ('#closing-book', '#home-book', '#desk'):
                pg.goto(U + '/desk/' + h); pg.wait_for_timeout(2500)
                check(not leaked(pg), '%s: forced Copy/Use/Discard do nothing, and the %s page shows none of them' % (who, h))
            reopen(pg); check(pg.locator('#dealwork [data-legacy-locked]').count() == 1 and not leaked(pg), '%s, re-opened: still counted only' % who)
        # B: a different office key the engine accepts for this same home and Desk link, with no shared rows yet (as if B's office had
        # just been given this home): its get succeeds, which still says nothing about who wrote what an earlier Desk left here
        kept_rows = []
        def no_rows(s0):
            kept_rows[:] = [r for r in s0.get('Desk notes', [])[1:]]; s0['Desk notes'] = s0.get('Desk notes', [[]])[:1]
        restart(no_rows, props={'OFFICE_KEY': KEYB}); pg8.evaluate("k => localStorage.setItem('ranch.officeKey', k)", KEYB); at8 = len(gseen)
        g0 = len(gets); quarantined(pg8, 'B, validly signed in for this same home and Desk')
        check(any(gets[g0:]) and not rows(), 'B (same home, same Desk link, no shared rows) is valid: the engine answers its reads ok (%s)' % gets[g0:][:6])
        check(not any(x in q0 for q0 in gseen[at8:] for x in secrets) and lraw(pg8) == was8, 'B: no request carries them (%d requests), and the earlier Desk’s storage is exactly as it was' % len(gseen[at8:]))
        restart(lambda s0: s0.__setitem__('Desk notes', s0['Desk notes'][:1] + kept_rows), props={'OFFICE_KEY': KEY})
        pg8.evaluate("k => localStorage.setItem('ranch.officeKey', k)", KEY); pa.evaluate("k => localStorage.setItem('ranch.officeKey', k)", KEY); at8 = len(gseen)
        quarantined(pg8, 'A, this home’s office')
        check(not any(x in q0 for q0 in gseen[at8:] for x in secrets) and lraw(pg8) == was8 and item(LGT) is None, 'A: nothing of them is sent either; the earlier Desk’s storage is unchanged')
        shutil.copy(EARLIER, root + '/desk/index.html'); cb(pg8)
        check(lraw(pg8) == was8 and LG['closingNote'] in pg8.inner_text('body'), 'rolled back to the earlier Desk under A: its own copy of all four is still there, and it shows its closing note')
        shutil.copy(NEW, root + '/desk/index.html'); desk(pg8)
        check(not eg, 'no script errors in the A-to-B session' + (': ' + eg[0][:200] if eg else ''))
        Gx.close()

        print('8f. Rolling back to the live Desk (it already syncs) and forward again')
        shutil.copy(LIVE, root + '/desk/index.html'); desk(pa); nudge(pa); n0, v0 = note('dealNote')[3], dvers()
        check(local_note(pa) == n0 and synced(pa) and conflict(pa).count() == 0 and dvers() == v0, 'on the live Desk: the deal note is there, saved across devices; nothing sent again')
        nl = 'Practice deal note edited on the live Desk during a rollback.'; write(pa, nl)
        check(note('dealNote')[3] == nl and dvers() == v0 + 1, 'an edit on the live Desk reaches the shared record')
        shutil.copy(NEW, root + '/desk/index.html'); desk(pa); nudge(pa)
        check(local_note(pa) == nl and synced(pa) and conflict(pa).count() == 0 and dvers() == v0 + 1, 'forward on this build: the edit is there, saved across devices; nothing sent again')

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
