"""Desk state rehearsal (practice only): the real Desk built for office.ranchpnw.com/desk, open on two simulated devices (two browser
profiles, each with its own storage) against the practice engine with the save path on. Nothing here touches Google or the live Sheet.
  1. device A opens the Desk: starter data is never saved; with A's own work it finds its listing by its own address and keeps ONE
     Desk state record (K-...) for it
  2. device B opens the same Desk: it opens A's state (the right deal), and no second record or branch is made
  3. B saves a change; A opens it on its next look
  4. a stale tab on A changes the Desk after B saved: nothing is overwritten; A's change is backed up, the newer one is opened, and
     "Restore mine" puts A's change back on top (Chris's choice)
  5. B offline: its change stays on the device, then saves once when it is back online
  6. A save whose answer was lost is replayed after another device saved something newer: the replay overwrites nothing, the Desk stays
     on the newer revision, and A's unsent work is kept and offered back
  7. office.ranchpnw.com/desk (the engine route): a save that stopped part way holds the Desk state; A's change stays on the device,
     nothing is sent over it, and it lands once Chris closes the stopped save (with an outcome, checked by the engine)
  8. the claude.ai Desk (its Sheets connector reads the Sheet directly; saves go through the "Save requests" mailbox): it opens the
     same state; held the same way, nothing is sent, and it lands through the mailbox once cleared
  9. a save lands while the claude.ai Desk is reading: the connector's read of the records is served from the moment the save is half
     landed (its journal row still says intent); the Desk throws that read away, reads again and opens only the committed state
 10. the Desk link moves to the other listing while both Desks are open: nothing more reaches the old listing; each Desk backs up what
     it had, says the link moved, and asks before saving anything to the new listing
All data is synthetic (a practice listing and made-up marks).
Run: python3 source/practice/rehearse_desk.py"""
import json, os, shutil, subprocess, sys, tempfile, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); R = os.path.dirname(os.path.dirname(HERE))
PORT = 8771; KEY = 'practice-office-key-0123456789abcdef'; DESK = 'https://claude.ai/artifact/practice-desk-rehearsal'
results = []
def check(ok, what):
    print(('ok   ' if ok else 'FAIL ') + what); results.append(bool(ok))

def post(body):
    req = urllib.request.Request('http://localhost:%d/engine' % PORT, data=json.dumps(body).encode(), headers={'Content-Type': 'text/plain'})
    return json.loads(urllib.request.urlopen(req, timeout=10).read())

def main():
    from playwright.sync_api import sync_playwright
    t = tempfile.mkdtemp(prefix='desk-rehearsal-'); state = os.path.join(t, 'sheet.json'); app = os.path.join(t, 'app')
    shutil.copytree(os.path.join(R, 'source/app'), app, ignore=shutil.ignore_patterns('index.html', 'photos', 'thumbs'))
    for d in ('photos', 'thumbs'): os.makedirs(os.path.join(app, d), exist_ok=True)
    subprocess.run([sys.executable, 'build.py', DESK], cwd=app, check=True, capture_output=True)
    plain = open(os.path.join(app, 'index.html')).read()
    subprocess.run([sys.executable, 'build.py', DESK], cwd=app, check=True, capture_output=True, env=dict(os.environ, DESK_PRACTICE='1'))   # with the rehearsal hook
    subprocess.run([sys.executable, 'build_office.py', t], cwd=app, check=True, capture_output=True)   # -> t/desk/index.html
    d = json.loads(subprocess.run(['node', '-e', "console.log(JSON.stringify(require('%s/fixture.js').data()))" % HERE], capture_output=True, text=True, check=True).stdout)
    d['Save requests'] = [['When', 'Op', 'From', 'Request', 'Result']]   # cutover step 7: the claude.ai Desk's mailbox
    json.dump(d, open(state, 'w')); json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY, 'OWNER_AGENT': 'chris', 'SAVE_PATH': 'on', 'SAVE_SECRET': 'practice-only-secret-not-for-live-use-0001'}, open(state + '.props', 'w'))
    srv = subprocess.Popen(['node', os.path.join(HERE, 'server.js'), '--root', t, '--state', state, '--port', str(PORT)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    for _ in range(60):
        try: urllib.request.urlopen('http://localhost:%d/engine?api=ping' % PORT, timeout=2); break
        except Exception: time.sleep(0.1)
    try:
        # the listing record whose Desk link is this Desk (in the live Sheet: the Listings row's Desk column, given its ID by the migration)
        lid = post({'type': 'save', 'key': KEY, 'action': 'save', 'op': 'oprehearselisting01', 'steps': [{'entity': 'listing', 'changes': {'address': '4242 Practice Ln E', 'status': 'Active', 'desk': DESK + '#desk'}}]})['receipt']['records'][0]['id']
        other = post({'type': 'save', 'key': KEY, 'action': 'save', 'op': 'oprehearselisting02', 'steps': [{'entity': 'listing', 'changes': {'address': '77 Other Home Rd', 'status': 'Active', 'desk': 'https://claude.ai/artifact/another-desk'}}]})['receipt']['records'][0]['id']
        recs = lambda: post({'type': 'save', 'key': KEY, 'action': 'read', 'entity': 'deskState'})['records']
        with sync_playwright() as p:
            chrome = shutil.which('google-chrome') or shutil.which('chromium')
            b = p.chromium.launch(**({'executable_path': chrome} if chrome else {}))
            errs = []
            def device():
                ctx = b.new_context(viewport={'width': 390, 'height': 844})
                ctx.add_init_script("try { localStorage.setItem('ranch.officeKey', %s); } catch (e) {}" % json.dumps(KEY))
                return ctx
            def open_desk(ctx):
                pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); logs = []; pg.on('console', lambda m: logs.append(m.text))
                pg.goto('http://localhost:%d/desk/' % PORT)
                try: pg.wait_for_function('() => window.__desk && __desk.status() && __desk.status().state !== "starting"', timeout=20000)
                except Exception:
                    print('the Desk did not start its sync:', pg.url, pg.evaluate('() => [window.__desk && __desk.route(), window.__desk && __desk.status()]'), errs[:3], logs[-5:]); raise
                settle(pg); return pg
            def settle(pg):
                pg.evaluate('async () => { for (let i = 0; i < 6; i++) { await __desk.sync(); if (__desk.status().state !== "sending") break; await __desk.flush(); } }')
            def mark(pg, v):   # a change on the Desk, saved the way the Desk saves (save() -> the Desk state record), then synced now
                pg.evaluate('async v => { await __desk.change(v); await __desk.sync(); }', v)
                settle(pg)
            seen = lambda pg: pg.evaluate('() => __desk.mark()')

            check('window.__desk' not in plain and 'practice-only' not in plain, 'the Desk Chris opens is built without the rehearsal hook')
            print('\n1. Device A opens the Desk')
            A = device(); pa = open_desk(A)
            check(len(recs()) == 0, 'a device starting from nothing does not make its starter data everyone’s Desk')
            pa.evaluate('v => __desk.change(v)', 'A0'); settle(pa)
            check(len(recs()) == 0 and pa.locator('#deskfirst').count() == 1, 'with work on it, a new Desk says it has no saved copy yet and asks (nothing saved on its own)')
            pa.close(); pa = open_desk(A)   # A's own work on this device, opened again
            st = pa.evaluate('__desk.status()')
            check(not errs and st['listing'] == lid, 'the Desk finds its own listing (by the Desk link, not by a street name): %s' % st['listing'])
            pa.evaluate('v => __desk.change(v)', 'A1'); settle(pa)
            check(len(recs()) == 0 and pa.locator('#deskfirst').count() == 1, 'opened again, the work Chris hasn’t chosen to save as the Desk is still not saved on its own; he is asked again')
            pa.locator('#deskfirst [data-k="save"]').click(); pa.wait_for_timeout(300); settle(pa); r = recs()
            check(len(r) == 1 and r[0]['links'].get('listing') == lid and json.loads(r[0]['fields']['body'])['settings']['practiceMark'] == 'A1', 'ONE Desk state record for that listing, holding A’s change (%s, revision %s)' % (r[0]['id'] if r else '-', r[0]['revision'] if r else '-'))

            print('\n2. Device B opens the same Desk')
            B = device(); pb = open_desk(B)
            check(seen(pb) == 'A1' and len(recs()) == 1, 'B opens A’s Desk (the right deal), and there is still one record')
            check(pb.evaluate('__desk.status().id') == recs()[0]['id'], 'B works on the same K- record')

            print('\n3. B saves a change; A opens it')
            r_before = recs()[0]['revision']; mark(pb, 'B2'); pa.evaluate('() => __desk.sync()'); settle(pa)
            check(seen(pa) == 'B2' and recs()[0]['revision'] == r_before + 1, 'A opens B’s change on its next look (revision %s)' % recs()[0]['revision'])

            print('\n4. A stale tab')
            pa2 = A.new_page(); pa2.on('pageerror', lambda e: errs.append(str(e))); pa2.goto('http://localhost:%d/desk/' % PORT)
            pa2.wait_for_function('() => window.__desk && __desk.status() && __desk.status().state !== "starting"', timeout=20000); settle(pa2)
            mark(pb, 'B3')   # B saves while A's second tab sits open with revision 3
            pa2.evaluate('v => __desk.change(v)', 'A-stale'); settle(pa2)
            body = json.loads(recs()[0]['fields']['body'])['settings']['practiceMark']
            check(body == 'B3', 'the stale tab’s change does not overwrite B’s newer save (server holds %s)' % body)
            check(seen(pa2) == 'B3' and pa2.locator('#deskbar').count() == 1, 'the tab opens the newer Desk and offers its own change back')
            check(pa2.evaluate("() => Object.keys(localStorage).filter(k => k.indexOf('lc.desk.backup.') === 0).some(k => JSON.parse(localStorage.getItem(k)).settings.practiceMark === 'A-stale')"), 'its change is backed up on the device first')
            pa2.locator('#deskbar [data-k="restore"]').click(); pa2.wait_for_timeout(300); settle(pa2)
            body = json.loads(recs()[0]['fields']['body'])['settings']['practiceMark']
            check(body == 'A-stale' and len(recs()) == 1, '“Restore mine” saves it on top, by Chris’s choice (server holds %s; one record)' % body)

            print('\n5. B offline, then online')
            B.set_offline(True)
            pb.evaluate('v => __desk.change(v)', 'B-offline')
            pb.evaluate('() => __desk.sync()'); pb.wait_for_timeout(300)
            check(json.loads(recs()[0]['fields']['body'])['settings']['practiceMark'] == 'A-stale' and pb.evaluate("() => JSON.parse(localStorage.getItem('lc.state')).settings.practiceMark") == 'B-offline', 'offline: the change stays on B; the Sheet is untouched')
            B.set_offline(False); settle(pb)
            body = json.loads(recs()[0]['fields']['body'])['settings']['practiceMark']
            check(body == 'A-stale' and seen(pb) == 'A-stale' and pb.locator('#deskbar').count() == 1, 'back online, B had a change made on an older revision: it is backed up, the newest is opened, and B is offered its own back')
            pb.locator('#deskbar [data-k="restore"]').click(); pb.wait_for_timeout(300); settle(pb)
            r = recs(); body = json.loads(r[0]['fields']['body'])['settings']['practiceMark']
            check(body == 'B-offline' and len(r) == 1, 'restored and saved once (server holds %s, revision %s)' % (body, r[0]['revision']))
            print('\n6. A replay of an older save, after a newer one from another device (A keeps its unsent work)')
            lose = {'on': True}
            def lossy(route):   # the engine saves A's change, but the answer never reaches A
                body = route.request.post_data or ''
                if lose['on'] and '"action":"save"' in body.replace(' ', ''):
                    lose['on'] = False; route.fetch(); route.abort(); return
                route.continue_()
            A.route('**/engine', lossy)
            pa.evaluate('() => __desk.sync()'); settle(pa)   # A catches up first
            pa.evaluate('async v => { await __desk.change(v); await __desk.sync(); }', 'A-lost-answer'); pa.wait_for_timeout(300)
            landed = recs()[0]['revision']
            pa.evaluate('v => __desk.change(v)', 'A-unsent')
            pb.evaluate('() => __desk.sync()'); settle(pb); mark(pb, 'B-newer'); newer = recs()[0]['revision']
            A.unroute('**/engine'); settle(pa); pa.wait_for_timeout(300)
            body = json.loads(recs()[0]['fields']['body'])['settings']['practiceMark']
            check(newer == landed + 1 and body == 'B-newer' and recs()[0]['revision'] == newer, 'the replay of A’s older save (revision %s) overwrites nothing: B’s revision %s stands' % (landed, newer))
            check(seen(pa) == 'B-newer' and pa.locator('#deskbar').count() == 1 and pa.evaluate("() => Object.keys(localStorage).filter(k => k.indexOf('lc.desk.backup.') === 0).some(k => JSON.parse(localStorage.getItem(k)).settings.practiceMark === 'A-unsent')"),
                  'A shows the newest, keeps its unsent work as a backup and offers it back')
            check(pa.evaluate('__desk.status().base') == newer, 'A is on revision %s, not the replayed one' % newer)
            j = [x for x in json.load(open(state)).get('Saves', [])[1:] if 'deskState' in str(x[7])]
            r = recs(); check(len(j) == r[0]['revision'] and all(x[6] == 'committed' for x in j), 'every revision has one committed receipt in the journal (%d receipts, revision %s)' % (len(j), r[0]['revision']))
            def practice(what, body=None):
                req = urllib.request.Request('http://localhost:%d/__practice/desk/%s' % (PORT, what), data=json.dumps(body or {}).encode(), headers={'Content-Type': 'text/plain'})
                return json.loads(urllib.request.urlopen(req, timeout=20).read())
            def release(h):   # Chris looks at the held record, then closes the stopped save with an outcome the engine carries out and checks
                v = post({'type': 'save', 'key': KEY, 'action': 'read', 'entity': 'deskState', 'id': h['id'], 'inspect': True})['records'][0]
                r = post({'type': 'save', 'key': KEY, 'action': 'resolve', 'op': h['op'], 'outcome': 'reconcile', 'records': [{'entity': 'deskState', 'id': h['id'], 'revision': v['revision'], 'hash': v['contentHash']}]})
                return r.get('ok')
            def hold():
                r = recs()[0]; h = practice('hold', {'id': r['id'], 'revision': r['revision'] + 1}); h['id'] = r['id']; return h
            journal = lambda: [x for x in json.load(open(state)).get('Saves', [])[1:] if 'deskState' in str(x[7])]
            mailbox_rows = lambda: json.load(open(state)).get('Save requests', [])[1:]
            body_now = lambda: json.loads(recs()[0]['fields']['body'])['settings']['practiceMark']

            print('\n7. office.ranchpnw.com/desk (the engine route): a stopped save holds the Desk state')
            pa.evaluate('() => __desk.sync()'); settle(pa)
            check(pa.evaluate('__desk.route()') == 'engine', 'A saves through the engine (verified office key)')
            before = recs()[0]; h = hold(); n_j = len(journal())
            check(recs()[0].get('held') and 'fields' not in recs()[0], 'the engine reads the held Desk state as held, with nothing in it')
            pa.evaluate('v => __desk.change(v)', 'A-while-held'); settle(pa)
            check(pa.evaluate('__desk.status().state') == 'held' and pa.locator('.toast', has_text='stopped part way').count() >= 1, 'A says its change is kept on the device while the stopped save waits for a look')
            check(len(journal()) == n_j and pa.evaluate("() => JSON.parse(localStorage.getItem('lc.state')).settings.practiceMark") == 'A-while-held', 'nothing was sent over the held record; the change is on the device')
            check(release(h), 'Chris closes the stopped save (reconcile: the engine checks the record is exactly as he names it)')
            pa.evaluate('() => __desk.sync()'); settle(pa)
            check(body_now() == 'A-while-held' and recs()[0]['revision'] == before['revision'] + 1, 'cleared: A’s change lands once, on the revision it came from (revision %s)' % recs()[0]['revision'])

            print('\n8. the claude.ai Desk (Sheets connector + mailbox)')
            practice('drain')   # the engine has drained the mailbox recently (its stamp), so the claude.ai Desk may use it
            C = b.new_context(viewport={'width': 390, 'height': 844})
            C.add_init_script("""window.claude = { use: async n => n !== 'mcp' ? null : { callTool: async (server, tool, input) => {
                if (server !== 'Google Sheets') throw new Error('not in this practice connector: ' + server);
                const r = await (await fetch('/__practice/desk/sheets', { method: 'POST', body: JSON.stringify({ tool, input }) })).json();
                if (r.error) throw new Error(r.error); return r; } } };""")
            pc = C.new_page(); pc.on('pageerror', lambda e: errs.append(str(e))); pc.goto('http://localhost:%d/app/' % PORT)
            pc.wait_for_function('() => window.__desk && __desk.status() && __desk.status().state !== "starting"', timeout=20000); settle(pc)
            check(pc.evaluate('__desk.route()') == 'mailbox' and seen(pc) == 'A-while-held' and pc.evaluate('__desk.status().id') == recs()[0]['id'], 'the claude.ai Desk reads the Sheet itself and opens the same Desk state (the right deal)')
            h = hold(); n_mb = len(mailbox_rows())
            pc.evaluate('v => __desk.change(v)', 'C-while-held'); settle(pc)
            check(pc.evaluate('__desk.status().state') == 'held' and pc.locator('.toast', has_text='stopped part way').count() >= 1, 'read through the connector, the record is held too, and the Desk says so')
            check(len(mailbox_rows()) == n_mb, 'nothing was put in the mailbox over the held record')
            check(release(h), 'Chris closes it')
            pc.evaluate('() => __desk.sync()'); pc.wait_for_timeout(200); practice('drain'); settle(pc)
            check(body_now() == 'C-while-held' and pc.evaluate('__desk.status().base') == recs()[0]['revision'] and pc.evaluate('__desk.status().state') == 'synced', 'cleared: it goes through the mailbox once and lands (revision %s)' % recs()[0]['revision'])

            print('\n9. a save lands while the claude.ai Desk is reading')
            r0 = recs()[0]; cur = json.loads(r0['fields']['body']); cur['settings']['practiceMark'] = 'B-mid-save'
            practice('midsave', {'mark': 'B-mid-save', 'steps': [{'entity': 'deskState', 'id': r0['id'], 'base': r0['revision'], 'changes': {'body': json.dumps(cur)}}]})
            pc.evaluate('() => __desk.sync()'); settle(pc); m = practice('midsave')
            check(m.get('fired') and m.get('half') and m.get('ok'), 'the records read was answered from the moment the save was half landed (new state in the row, journal still at intent)')
            check(m.get('savesReadsAfter', 0) >= 2, 'the journal changed under the read, so the Desk read again (%s journal reads after)' % m.get('savesReadsAfter'))
            check(seen(pc) == 'B-mid-save' and pc.evaluate('__desk.status().base') == recs()[0]['revision'] == r0['revision'] + 1, 'it opened only the committed state, with its own revision (%s)' % recs()[0]['revision'])
            check(pc.locator('#deskbar').count() == 0 and not pc.evaluate("() => Object.keys(localStorage).some(k => k.indexOf('lc.desk.backup.') === 0)"), 'no false conflict and no backup')
            print('\n10. the Desk link moves to the other listing')
            def set_desk(lid_, url):
                r = post({'type': 'save', 'key': KEY, 'action': 'read', 'entity': 'listing', 'id': lid_})['records'][0]
                return post({'type': 'save', 'key': KEY, 'action': 'save', 'op': 'oprehearserelink' + lid_[2:10] + str(len(url)), 'steps': [{'entity': 'listing', 'id': lid_, 'base': r['revision'], 'changes': {'desk': url}}]})['ok']
            before = recs()[0]
            check(set_desk(lid, '') and set_desk(other, DESK + '#desk'), 'the Desk link moves from the practice listing to the other one')
            pa.evaluate('v => __desk.change(v)', 'A-after-relink'); settle(pa)
            pc.evaluate('v => __desk.change(v)', 'C-after-relink'); settle(pc); practice('drain'); settle(pc)
            now = [r for r in recs() if r['links'].get('listing') == lid]
            check(len(now) == 1 and now[0]['revision'] == before['revision'] and not [r for r in recs() if r['links'].get('listing') == other], 'nothing more reaches the old listing, and nothing is moved to the new one on its own (revision stays %s)' % before['revision'])
            for name, pg, mk in (('office Desk', pa, 'A-after-relink'), ('claude.ai Desk', pc, 'C-after-relink')):
                check(pg.locator('#deskmoved').is_visible() and pg.locator('#deskfirst').is_visible() and pg.evaluate("m => Object.keys(localStorage).filter(k => k.indexOf('lc.desk.backup.') === 0).some(k => (JSON.parse(localStorage.getItem(k)).settings || {}).practiceMark === m)", mk),
                      'the %s backs up its work, says the link moved, and asks before saving to the new listing' % name)
            check(not errs, 'no page errors' + ('' if not errs else ': ' + errs[0][:200]))
            b.close()
    finally:
        srv.terminate()
        shutil.rmtree(t, ignore_errors=True)
    print('\n%d/%d checks passed' % (sum(results), len(results)))
    sys.exit(0 if all(results) else 1)

if __name__ == '__main__':
    main()
