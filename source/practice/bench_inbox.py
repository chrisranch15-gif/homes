"""Inbox speed bench (practice only): how long from tapping the Inbox to a usable list, on a phone, with a pretend Gmail
that answers every request after a fixed wait. Two builds of the Office run side by side on the same practice mailbox,
taking turns run by run (A, B, A, B, ...) so both see the same conditions. Nothing here reaches Google, Gmail or Anthropic.

  python3 source/practice/bench_inbox.py --a OLD.html --b NEW.html [--runs 7] [--search-ms 1200] [--thread-ms 600] [--shots DIR] [--out results.json]

Either --a or --b may be left out (then only one build is measured). Each run starts with nothing cached (S.inbox empty, the
4-minute inbox cache cleared), the same state as the first open of the day, then taps the Inbox's Refresh button, which runs
the same loadInbox() the Inbox opens with. "Usable" = the first painted frame where inbox rows are on screen with a Read
button that can be tapped. Counters: every Gmail request (name, start, end) is logged in the page; model calls are counted
twice, in the page (caps.sample) and at the practice engine (its pretend AI logs every call)."""
import argparse, json, os, shutil, statistics, subprocess, sys, tempfile, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); R = os.path.dirname(os.path.dirname(HERE))
KEY = 'practice-office-key-0123456789abcdef'; ME = 'chris@practice.invalid'
HOME, OTHER = '4242 Practice Ln E', '77 Other Home Rd'


def mailbox():
    """A made-up mailbox (every address .invalid): 8 deal threads, 1 lead, 27 everyday threads (one a promotion that says "offer"). Deterministic."""
    me = 'Chris Ranch <' + ME + '>'
    T = []
    def th(tid, msgs): T.append({'id': tid, 'messages': [dict(zip(('from', 'subject', 'body', 'daysAgo'), m), to=ME) for m in msgs]})
    # --- deal mail ---
    th('tdeal', [('Pat Agent <pat@buyeragent.invalid>', 'Inspection response - ' + HOME, 'Hi Chris, attached is the inspection response for ' + HOME + '. Buyers ask for a repair credit.', 2),
                 (me, 'Re: Inspection response - ' + HOME, 'Thanks Pat, I will review with my sellers.', 1.5),
                 ('Pat Agent <pat@buyeragent.invalid>', 'Re: Inspection response - ' + HOME, 'Any update? Our response deadline is Friday at 5.', 0.2)])
    th('tboth', [('Title Co <escrow@title.invalid>', 'Escrow numbers for ' + HOME + ' and ' + OTHER, 'Two files opened today.', 0.4)])
    # the second home is only named in an earlier message: the summary alone can't see it (needs the thread)
    th('thidden', [('Dana Agent <dana@otheragent.invalid>', 'Counteroffer terms', 'Our counteroffer for ' + HOME + ' is attached.', 1.2),
                   (me, 'Re: Counteroffer terms', 'Got it, reviewing tonight.', 1.0),
                   ('Dana Agent <dana@otheragent.invalid>', 'Re: Counteroffer terms', 'My buyers want the same terms on ' + OTHER + ' if this one falls through.', 0.9),
                   ('Dana Agent <dana@otheragent.invalid>', 'Re: Counteroffer terms', 'Can you confirm by noon?', 0.35)])
    # a deal thread whose newest message is an automated notice: the person waiting is only found by reading the thread
    th('tdocu', [(me, 'Addendum 2 for ' + HOME, 'Sending the addendum for signature.', 1.1),
                 ('Pat Agent <pat@buyeragent.invalid>', 'Re: Addendum 2 for ' + HOME, 'Signed on our side. Can you confirm the sellers signed?', 0.8),
                 ('eSign <notifications@esign.invalid>', 'Completed: Addendum 2 for ' + HOME, 'All parties have completed Addendum 2.', 0.25)])
    th('tappr', [('Lou Lender <lou@lender.invalid>', 'Appraisal came in for ' + HOME, 'Appraisal came in at value.', 1.3), (me, 'Re: Appraisal came in for ' + HOME, 'Great news, thank you.', 1.25)])
    th('tearn', [('Escrow Desk <desk@escrow.invalid>', 'Earnest money receipt', 'We received the earnest money.', 0.9)])
    th('trepair', [('Kim Buyeragent <kim@agent.invalid>', 'Repair addendum question', 'Can the sellers fix the gutter?', 1.6), (me, 'Re: Repair addendum question', 'Checking with them.', 1.5), ('Kim Buyeragent <kim@agent.invalid>', 'Re: Repair addendum question', 'Thanks, any word?', 0.7)])
    th('tclose', [('Title Co <escrow@title.invalid>', 'Closing date for ' + OTHER, 'Closing is set for the 18th.', 0.6)])
    th('tlead', [('Ranch Leads <leads@practice.invalid>', 'New lead: tour request for ' + OTHER, 'Name: Jordan Example. Wants to tour Saturday.', 0.1)])
    # --- everyday mail: people (some back-and-forth, some answered), newsletters and notices ---
    people = ['Avery', 'Blake', 'Casey', 'Drew', 'Emery', 'Finley', 'Gray', 'Harper', 'Indy', 'Jules', 'Kai', 'Logan', 'Morgan', 'Noel', 'Oakley', 'Parker']
    topics = ['Monday meeting', 'Lunch next week', 'School fundraiser', 'Golf on Saturday', 'Your recommendation', 'Coffee?', 'Dinner plans', 'Board meeting notes',
              'Book club', 'Neighborhood BBQ', 'Moving boxes', 'Car pool', 'Soccer schedule', 'Holiday party', 'Gym class', 'Painter contact']
    for i, (p, s) in enumerate(zip(people, topics)):
        a = '%s Example <%s@example.invalid>' % (p, p.lower()); d = 0.15 + i * 0.3
        if i % 4 == 0: th('tp%d' % i, [(a, s, 'Quick note about ' + s.lower() + '.', d)])                                                       # one message
        elif i % 4 == 1: th('tp%d' % i, [(a, s, 'Are you free?', d + 0.2), (me, 'Re: ' + s, 'Yes, works for me.', d + 0.1), (a, 'Re: ' + s, 'Great, see you then.', d)])   # they answered last
        elif i % 4 == 2: th('tp%d' % i, [(a, s, 'Can you help?', d + 0.1), (me, 'Re: ' + s, 'Happy to, sending it now.', d)])          # Chris answered last
        else: th('tp%d' % i, [(a, s, 'First thought.', d + 0.2), (a, 'Re: ' + s, 'One more thing.', d)])                                 # two from them
    for i, (w, s) in enumerate([('Market News <noreply@news.invalid>', 'Your weekly newsletter'), ('City Updates <no-reply@city.invalid>', 'Street sweeping this week'),
                                ('Bank <notifications@bank.invalid>', 'Your statement is ready'), ('Shop <do-not-reply@shop.invalid>', 'Your order has shipped'),
                                ('Webinar Host <noreply@webinar.invalid>', 'Webinar reminder'), ('Utility <bounce@utility.invalid>', 'Your bill is ready'),
                                ('Calendar <notifications@cal.invalid>', 'Updated invitation'), ('Gym <noreply@gym.invalid>', 'Class schedule'),
                                ('Podcast <noreply@pod.invalid>', 'New episode'), ('Airline <no-reply@air.invalid>', 'Trip reminder')]):
        th('tn%d' % i, [(w, s, 'Details inside. Unsubscribe here.', 0.3 + i * 0.45)])
    th('tpromo', [('Store <noreply@store.invalid>', 'Special offer: 20% off this weekend', 'Our best offer of the year. Unsubscribe here.', 0.05)])   # a deal word in a promotion
    return T


def build(html, root):
    os.makedirs(os.path.join(root, 'office'))
    subprocess.run([sys.executable, os.path.join(R, 'source/office/inject_sites.py'), html, os.path.join(R, 'source/office/sites.json'), os.path.join(root, 'office/index.html')], check=True, capture_output=True)
    p = os.path.join(root, 'office/index.html'); h = open(p).read().replace('__MY_EMAILS__', '[]'); open(p, 'w').write(h)


# In the page (--no-count also drops each summary's message count, as a connector might): Gmail answers after a fixed wait per request kind, and every request and model call is logged.
WRAP = """([searchMs, threadMs, noCount]) => { const real = caps.mcp.callTool.bind(caps.mcp); const wait = ms => new Promise(r => setTimeout(r, ms));
  window.__gm = []; window.__ai = 0; window.__wait = { search_threads: searchMs, get_thread: threadMs };
  caps.mcp.callTool = async (s, n, x) => { if (s !== 'Gmail') return real(s, n, x);
    const e = { n, f: (x && x.messageFormat) || (x && x.view) || '', t0: performance.now(), t1: 0 }; window.__gm.push(e);
    try { await wait(window.__wait[n] || threadMs); const r = await real(s, n, x);
      if (noCount && n === 'search_threads') ((r && r.threads) || []).forEach(t => { delete t.messageCount; }); return r; } finally { e.t1 = performance.now(); } };
  if (caps.sample) { const rs = caps.sample.json.bind(caps.sample); caps.sample.json = (...a) => { window.__ai++; return rs(...a); }; } }"""
# Start one run: nothing cached, then the tap. A frame loop records the first painted frame with a tappable Read button.
ARM = """() => { S.inbox = null; store('inbox', ''); S.err.inbox = ''; render(); window.__gm = []; window.__t = { tap: 0, usable: 0 };
  const b = document.querySelector('#inbox [data-act="inbox"]');
  b.addEventListener('click', () => { window.__t.tap = performance.now();
    const look = () => { const r = document.querySelector('#inbox .row [data-act="readmail"]');
      if (r && !r.disabled && r.offsetParent) { window.__t.usable = performance.now(); window.__t.rows = document.querySelectorAll('#inbox .row').length; window.__t.firstMain = [...document.querySelectorAll('#inbox .row [data-act=readmail]')].map(b => b.dataset.id);
        window.__t.first = (S.inbox || []).map(m => [m.id, m.kind, m.urgency, m.why, m.deal || '', !!m.replied, !!m.checking]); return; }
      requestAnimationFrame(look); };
    requestAnimationFrame(look); }, { capture: true, once: true }); }"""
SNAP = "() => (S.inbox || []).map(m => [m.id, m.kind, m.urgency, m.why, m.deal || '', !!m.replied, !!m.checking])"
TOP = "() => { const e = document.getElementById('inbox'); window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 8); }"
MAINROWS = "() => [...document.querySelectorAll('#inbox .row [data-act=readmail]')].map(b => b.dataset.id)"


class Build:
    def __init__(self, name, html, port, mail, tmp):
        self.name, self.port = name, port; self.root = os.path.join(tmp, name); self.state = os.path.join(self.root, 'sheet.json')
        build(html, self.root)
        d = json.loads(subprocess.run(['node', '-e', "const F=require('%s/fixture.js');const d=F.data();d.Listings[1][3]='Pending';console.log(JSON.stringify(d))" % HERE], capture_output=True, text=True, check=True).stdout)
        json.dump(d, open(self.state, 'w'))
        json.dump({'SHEET_ID': 'P', 'OFFICE_KEY': KEY, 'ANTHROPIC_API_KEY': 'practice-not-a-real-key'}, open(self.state + '.props', 'w'))   # AI is available, so a call would be counted
        self.srv = subprocess.Popen(['node', os.path.join(HERE, 'server.js'), '--root', self.root, '--state', self.state, '--port', str(port), '--mail', mail, '--me', ME], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        for _ in range(60):
            try: self.log(); break
            except Exception: time.sleep(0.1)
        else: raise SystemExit('practice server for build %s did not start on port %d: %s' % (name, port, self.srv.stdout.read(2000) if self.srv.poll() is not None else 'no answer'))
        self.runs = []

    def log(self): return json.loads(urllib.request.urlopen('http://localhost:%d/__practice/log' % self.port, timeout=10).read())

    def open(self, browser, a):
        self.ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = self.pg = self.ctx.new_page(); self.errs = []
        pg.on('pageerror', lambda e: self.errs.append(str(e)))
        pg.goto('http://localhost:%d/office/' % self.port); pg.wait_for_timeout(1200)
        pg.fill('#keyf [name=k]', KEY); pg.locator('#keyf').evaluate('f => f.requestSubmit()')
        pg.wait_for_function('() => S.inbox != null && !S.busy.inbox', timeout=30000)
        pg.evaluate(WRAP, [a.search_ms, a.thread_ms, a.no_count])
        self.quiet()

    def quiet(self, ms=1500):   # no Gmail request in flight for ms (the background checks, if any, are done)
        self.pg.wait_for_function("ms => (window.__gm || []).every(e => e.t1) && performance.now() - Math.max(0, ...(window.__gm || []).map(e => e.t1)) > ms && !S.busy.inbox", arg=ms, timeout=60000, polling=100)

    def run(self, shots=None, i=0):
        pg = self.pg; ai0 = self.log(); pg.evaluate(ARM)
        pg.locator('#inbox [data-act="inbox"]').scroll_into_view_if_needed()
        pg.locator('#inbox [data-act="inbox"]').click()
        if shots: pg.wait_for_timeout(1300); pg.evaluate(TOP); pg.screenshot(path=os.path.join(shots, '%s-at-1.3s.png' % self.name))
        pg.wait_for_function('() => window.__t.usable > 0', timeout=60000, polling=50)
        if shots: pg.evaluate(TOP); pg.screenshot(path=os.path.join(shots, '%s-first-usable.png' % self.name))
        self.quiet()
        t, gm = pg.evaluate('() => window.__t'), pg.evaluate('() => window.__gm')
        if shots: pg.evaluate(TOP); pg.screenshot(path=os.path.join(shots, '%s-settled.png' % self.name))
        ai1 = self.log()
        waited = [e for e in gm if e['t1'] and e['t1'] <= t['usable']]
        r = {'usable_ms': round(t['usable'] - t['tap']), 'settled_ms': round(max([e['t1'] for e in gm] + [t['usable']]) - t['tap']),
             'requests_waited': len(waited), 'requests_total': len(gm), 'rows': t.get('rows', 0),
             'by_kind': {k: sum(1 for e in gm if e['n'] + ':' + e['f'] == k) for k in sorted(set(e['n'] + ':' + e['f'] for e in gm))},
             'rounds_waited': rounds(waited, t['tap']),
             'ai_page': pg.evaluate('() => window.__ai'), 'ai_engine': len(ai1['ai']) - len(ai0['ai']), 'ai_engine_ops': ai1['ops'].get('ai', 0) - ai0['ops'].get('ai', 0),
             'first': t.get('first'), 'first_main_ids': t.get('firstMain'), 'final': pg.evaluate(SNAP), 'main_ids': pg.evaluate(MAINROWS)}
        self.runs.append(r); return r

    def close(self):
        try: self.ctx.close()
        except Exception: pass
        self.srv.terminate()
        try: self.srv.wait(5)
        except subprocess.TimeoutExpired: self.srv.kill()


def rounds(calls, t0):   # how many waits in a row the first screen sat through (requests that overlap count as one)
    n, end = 0, t0
    for e in sorted(calls, key=lambda e: e['t0']):
        if e['t0'] >= end - 1: n += 1; end = e['t1']
        else: end = max(end, e['t1'])
    return n


def summary(rs):
    u = [r['usable_ms'] for r in rs]; s = [r['settled_ms'] for r in rs]
    return {'runs': len(rs), 'usable_median_ms': statistics.median(u), 'usable_min_ms': min(u), 'usable_max_ms': max(u),
            'settled_median_ms': statistics.median(s), 'settled_min_ms': min(s), 'settled_max_ms': max(s),
            'requests_waited': sorted(set(r['requests_waited'] for r in rs)), 'requests_total': sorted(set(r['requests_total'] for r in rs)),
            'rounds_waited': sorted(set(r['rounds_waited'] for r in rs)), 'ai_calls': sum(r['ai_page'] + r['ai_engine'] + r['ai_engine_ops'] for r in rs)}


AMB = 'Mentions more than one of your homes'
def verify(name, rs, no_count=False):   # what must hold on every run, on the first screen and once the checks are done
    bad = []
    for i, r in enumerate(rs, 1):
        first, final = {x[0]: x for x in r['first']}, {x[0]: x for x in r['final']}
        def need(ok, what):
            if not ok: bad.append('run %d: %s' % (i, what))
        for k in ('tdeal', 'tboth', 'thidden', 'tdocu', 'tclose', 'tlead'):
            if not (no_count and k == 'tdocu'): need(k in r['first_main_ids'], k + ' is on the first screen (not folded away)')
            need(k in r['main_ids'], k + ' is on the settled screen')
        need(final['tdeal'][1:4] == ['deal', 'now', 'About ' + HOME], 'the inspection thread is a deal about ' + HOME)
        need(first['tboth'][3] == AMB and final['tboth'][3] == AMB and not final['tboth'][4], 'two homes in the subject: flagged on the first screen and after, no home guessed')
        need(final['thidden'][3] == AMB and not final['thidden'][4], 'two homes only in earlier messages: flagged once the thread is read, no home guessed')
        need(first['thidden'][3] == AMB or first['thidden'][6], 'two homes only in earlier messages: until read, the row says it is still being checked')
        need(final['tdocu'][1:3] == ['deal', 'now'], 'a deal thread whose newest message is automated still surfaces as a deal')
        need(first['tdocu'][1] == 'deal' or first['tdocu'][6], 'that thread, until read, is shown as still being checked' + (' (with no message count it may wait in the fold until read)' if no_count else ''))
        need(not any(x[6] for x in r['final']), 'no row is left saying it is being checked')
        need('tpromo' not in r['first_main_ids'] and 'tpromo' not in r['main_ids'], 'a promotion that says "offer" stays folded under FYI')
        need(r['ai_page'] + r['ai_engine'] + r['ai_engine_ops'] == 0, 'opening made 0 model calls')
    print('%s verify: %s' % (name, 'ok (%d runs)' % len(rs) if not bad else 'FAIL\n  ' + '\n  '.join(bad[:12])))
    return not bad


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--a'); ap.add_argument('--b'); ap.add_argument('--runs', type=int, default=7)
    ap.add_argument('--search-ms', type=int, default=1200); ap.add_argument('--thread-ms', type=int, default=600)
    ap.add_argument('--no-count', action='store_true', help='Gmail summaries without a message count (as some connectors send)'); ap.add_argument('--shots'); ap.add_argument('--out'); a = ap.parse_args()
    from playwright.sync_api import sync_playwright
    tmp = tempfile.mkdtemp(prefix='inbox-bench-'); mail = os.path.join(tmp, 'mail.json'); json.dump(mailbox(), open(mail, 'w'))
    builds = []
    if a.shots: os.makedirs(a.shots, exist_ok=True)
    try:
        for n, h, port in (('A', a.a, 8781), ('B', a.b, 8782)):
            if h: builds.append(Build(n, h, port, mail, tmp))
        with sync_playwright() as p:
            chrome = shutil.which('google-chrome') or shutil.which('chromium')
            br = p.chromium.launch(**({'executable_path': chrome} if chrome else {}))
            for b in builds: b.open(br, a)
            for i in range(a.runs + 1):   # run 0 warms up each page and takes the screenshots (not counted); then the builds take turns
                for b in (builds if i % 2 else builds[::-1]):
                    r = b.run(a.shots if (a.shots and i == 0) else None, i)
                    if i: print('%s run %d: usable %5d ms · settled %5d ms · waited on %2d of %2d Gmail requests (%d rounds) · AI %d' % (b.name, i, r['usable_ms'], r['settled_ms'], r['requests_waited'], r['requests_total'], r['rounds_waited'], r['ai_page'] + r['ai_engine'] + r['ai_engine_ops']))
                    else: b.runs.pop()
            for b in builds:
                if b.errs: print('%s script errors: %s' % (b.name, b.errs[:3]))
            br.close()
    finally:
        for b in builds: b.close()
        shutil.rmtree(tmp, ignore_errors=True)
    out = {'latency': {'search_threads_ms': a.search_ms, 'get_thread_ms': a.thread_ms}, 'builds': {b.name: {'html': (a.a if b.name == 'A' else a.b), 'summary': summary(b.runs), 'runs': b.runs, 'errors': b.errs} for b in builds}}
    for b in builds: print(b.name, json.dumps(out['builds'][b.name]['summary']))
    ok = all([verify(b.name, b.runs, a.no_count) for b in builds])
    if a.out: json.dump(out, open(a.out, 'w'), indent=1)
    sys.exit(0 if ok else 1)


main()
