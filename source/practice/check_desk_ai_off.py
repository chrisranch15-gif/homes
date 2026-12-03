"""Desk with AI off on open (practice only): builds the Desk (source/app) into a temporary folder and opens it in a real browser
with a pretend claude.ai connection whose model and connector calls are counted, never answered by a real model or account.
Proves the Desk makes 0 model calls and starts 0 AI sessions while it opens and then runs 16 minutes on a fast clock (past its
1-minute tick and its 5- and 15-minute timers), and never sends mail (CLAUDE.md rule 19: the Office's inbox fix must hold for the
Desk too). Run twice: a fresh Desk, and one whose saved settings have "Gmail drafts on" with a seller message waiting, where the
only Gmail write allowed is that setting's own draft to the seller (a draft, never a send; rule 1). The counter is shown to work:
one tap on "Think it through" is exactly one model call.
Run: python3 source/practice/check_desk_ai_off.py"""
import os, shutil, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); R = os.path.dirname(os.path.dirname(HERE))
results = []
def check(ok, what):
    print(('ok   ' if ok else 'FAIL ') + what); results.append(ok)

STUB = """
window.__calls = { use: [], sample: 0, tools: [] };
const sample = async () => { window.__calls.sample++; return '[]'; }; sample.json = async () => { window.__calls.sample++; return []; };
const saved = () => {   // the Desk's saved state, as claude.ai would hand it back
  if (!window.__draftsOn) return { exists: false };
  const d = LC.seed(); d.settings = { gmail: 'drafts', gmailSince: 0 };
  Object.values(d.tenants).forEach(t => Object.values(t.listings).forEach(l => { if (l.sellers && l.sellers[0]) l.sellers[0].email = 'seller@practice.invalid';
    l.outbox = l.outbox || []; l.outbox.unshift({ at: Date.now(), to: 'Seller', kind: 'send.seller_report', channel: 'email', subject: 'Practice update', body: 'Practice.', status: 'queued' }); }));
  return { exists: true, metadata: { hasPendingWrites: false }, data: () => ({ json: JSON.stringify(d), rev: 1 }) };
};
const doc = () => ({ set: async () => {}, onSnapshot: (ok) => { setTimeout(() => ok(saved()), 50); return () => {}; } });
window.claude = { use: async n => { window.__calls.use.push(n); return {
  sample, mcp: { callTool: async (s, t, x) => { window.__calls.tools.push({ s, t, to: (x && x.to) || null }); return { content: [{ type: 'text', text: '{}' }] }; } },
  db: { doc }, user: { isOwner: () => true, canEdit: () => true, name: 'Practice' }, downloads: { save: async () => {} } }[n]; } };
"""

def visit(b, app, drafts_on):
    pg = b.new_page(viewport={'width': 390, 'height': 844}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.clock.install()
    pg.add_init_script(('window.__draftsOn = true;' if drafts_on else '') + STUB)
    pg.goto('file://' + os.path.join(app, 'index.html')); pg.clock.run_for(4000); pg.wait_for_timeout(1500)
    pg.evaluate("location.hash = 'desk'"); pg.clock.run_for(3000); pg.wait_for_timeout(500)   # the agent's own screen: Overview, with its AI buttons
    for _ in range(16): pg.clock.run_for(60_000); pg.wait_for_timeout(100)                    # 16 minutes: every tick and timer fires
    return pg, errs, pg.evaluate('window.__calls')

def main():
    from playwright.sync_api import sync_playwright
    t = tempfile.mkdtemp(prefix='desk-ai-off-'); app = os.path.join(t, 'app')
    try:
        shutil.copytree(os.path.join(R, 'source/app'), app, ignore=shutil.ignore_patterns('index.html', 'photos', 'thumbs'))
        subprocess.run([sys.executable, 'build.py', 'https://claude.ai/artifact/practice'], cwd=app, check=True, capture_output=True)
        with sync_playwright() as p:
            chrome = shutil.which('google-chrome') or shutil.which('chromium')
            b = p.chromium.launch(**({'executable_path': chrome} if chrome else {}))
            for drafts_on in (False, True):
                print('\nThe Desk opens on claude.ai (pretend connection), ' + ('with Gmail drafts on and a seller message waiting' if drafts_on else 'fresh'))
                pg, errs, c = visit(b, app, drafts_on)
                ai = [x['s'] + '.' + x['t'] for x in c['tools'] if x['s'] == 'Claude Code Remote']
                gw = [x for x in c['tools'] if x['s'] == 'Gmail' and not x['t'].startswith(('search', 'get', 'list'))]
                check(not errs, 'it opens without script errors' + ('' if not errs else ': ' + errs[0][:200]))
                check('sample' in c['use'] and 'mcp' in c['use'], 'it asked for the model and the connectors, as on claude.ai (so a call would be counted)')
                check(c['sample'] == 0 and not ai, 'opening it and its Overview, then 16 minutes of its timers, made 0 model calls and started 0 AI sessions (%d, %s)' % (c['sample'], ', '.join(ai) or 'none'))
                if not drafts_on: check(not gw, 'and no Gmail writes (%s)' % (', '.join(x['t'] for x in gw) or 'none'))
                else:
                    check(all(x['t'] == 'create_draft' and x['to'] == ['seller@practice.invalid'] for x in gw) and len(gw) <= 3,
                          'Gmail: only the "drafts on" setting\'s own draft to the seller, never a send (%s)' % (', '.join(x['t'] for x in gw) or 'none'))
                if not drafts_on:
                    pg.locator('[data-act="suggest"]').first.click(); pg.clock.run_for(1000); pg.wait_for_timeout(300)
                    check(pg.evaluate('window.__calls.sample') == 1, 'the counter works: one tap on "Think it through" is exactly one model call')
                pg.close()
            b.close()
    finally:
        shutil.rmtree(t, ignore_errors=True)
    bad = results.count(False)
    print('\nRESULT: %d checks, %d failed' % (len(results), bad)); sys.exit(1 if bad else 0)

main()
