#!/usr/bin/env python3
"""Copy checker: every client-facing word passes this before it reaches Chris.

    python3 source/checks/copy_check.py --kind portal "Your inspection period ends Tuesday, December 1."
    python3 source/checks/copy_check.py --kind client draft.txt
    echo "text" | python3 source/checks/copy_check.py --kind caption -
    python3 source/checks/copy_check.py --social              # every caption in source/marketing/social/*.json
    python3 source/checks/copy_check.py --story               # the story check (brain.md 6b) on every feed caption
    python3 source/checks/copy_check.py --kind caption --listing 19917 draft.txt   # with the claims Chris approved for that listing

Kinds: caption, client (emails/texts to clients), pro (title, escrow, lenders, agents), portal, print,
page (words kept in a guide, listing or answer JSON file: every print rule, except the brokerage disclosure,
which the page template adds; check the built page with --kind print when it's built).
Rules live in source/checks/copy_rules.json (the weekly review can add one, with Chris's approval).
Exit code 1 if anything at level "error" is found; warnings print but don't fail.
"""
import json, os, re, sys, glob

HERE = os.path.dirname(os.path.abspath(__file__))
RULES = json.load(open(os.path.join(HERE, 'copy_rules.json')))

KINDS = ('caption', 'client', 'pro', 'portal', 'print', 'page')

def check(text, kind, ok=()):
    """ok: words Chris approved for this listing ("approved_claims" in its facts file), which pass even when a rule would stop them."""
    out, ok = [], [w.lower() for w in ok]
    if kind not in KINDS:   # a misspelled kind would match no rules and pass everything
        return [('error', 'unknown-kind', kind, 'Use one of: ' + ', '.join(KINDS) + '.')]
    rk = 'print' if kind == 'page' else kind   # page words follow every print rule; only the template-supplied disclosure differs
    for r in RULES['rules']:
        if r.get('kinds') and rk not in r['kinds']: continue
        fl = re.I if 'i' in r.get('flags', '') else 0
        for m in re.finditer(r['pattern'], text, fl):
            hit = m.group(0)
            if any(a in text[max(0, m.start() - 2):m.end() + 2] or hit in a for a in r.get('allow', [])): continue
            if hit.lower() in ok: continue   # Chris said yes to these words for this listing (Dec 1, 2026)
            out.append((r['level'], r['id'], hit, r['why']))
    for r in RULES.get('require', []):
        if r.get('kinds') and rk not in r['kinds']: continue
        if kind == 'page' and r['id'] == 'kw-disclosure': continue   # the page template adds the disclosure
        if not re.search(r['pattern'], text):
            out.append((r['level'], r['id'], '(missing)', r['why'] + (' Page words from a JSON file whose template adds it: use --kind page.' if r['id'] == 'kw-disclosure' else '')))
    n = RULES.get('long_sentence_words', 38)
    for s in re.split(r'(?<=[.!?])\s+', text):
        if len(s.split()) > n: out.append(('warn', 'long-sentence', s[:60] + '…', f'Sentences over {n} words are hard to read.'))
    return out


SPEC = re.compile(r'\b(\w+|\d+) (bed(room)?s?|bath(room)?s?|full baths?)\b|\b\d[\d,]* (sq\.? ?ft|square feet)\b|^(for sale|just listed|new listing)\b', re.I)
SEND = re.compile(r'\b(who do you know|send this|tag (someone|a friend)|know someone|share this with)\b', re.I)
def story(caption, address=''):
    """The story check: warnings only. Feed captions (Instagram, Facebook); Google updates are search answers."""
    out, first = [], caption.strip().split('\n')[0]
    if SPEC.search(first): out.append(('warn', 'story-stop', first[:60], 'Opens with the spec sheet. Lead with a question, a life or a surprise; the specs come later.'))
    num = (re.match(r'\d+', address or '') or [None])[0]
    if num and num in first: out.append(('warn', 'story-stop', first[:60], 'Opens with the address: it reads like an ad.'))
    if len(first.split()) > 12: out.append(('warn', 'story-stay', first[:60], 'Hook is over 12 words; it has to land in a glance.'))
    if '?' not in caption and not SEND.search(caption): out.append(('warn', 'story-send', '(no question or send prompt)', 'Nothing opens a question or gives someone a reason to send it.'))
    return out

def approved(key):
    """Claims Chris approved for one listing, kept as "approved_claims" in its facts file, e.g. ["multiple offers"]."""
    out = []
    for f in (os.path.join(HERE, '..', 'marketing', 'pieces', key + '.json'), os.path.join(HERE, '..', 'listings', key + '.json')):
        try: out += json.load(open(f)).get('approved_claims', [])
        except Exception: pass
    return out

def report(label, items):
    for lvl, rid, hit, why in items: print(f'{lvl.upper():5} {label} · {rid}: "{hit}" · {why}')
    return any(l == 'error' for l, *_ in items)

def main(argv):
    if '--story' in argv:
        n = 0
        for f in sorted(glob.glob(os.path.join(HERE, '..', 'marketing', 'social', '*-*.json'))):
            d = json.load(open(f))
            for p in d.get('posts', []):
                if p.get('network') in ('instagram', 'facebook') and p.get('caption'):
                    items = story(p['caption'], d.get('address', '')); n += len(items); report(f"{os.path.basename(f)} · {p['id']}", items)
        print(f'story check: {n} note' + ('s' if n != 1 else '') + ' to look at' if n else 'story check: clean'); return 0
    if '--social' in argv:
        bad = False
        for f in sorted(glob.glob(os.path.join(HERE, '..', 'marketing', 'social', '*-*.json'))):
            d = json.load(open(f)); ok = approved(os.path.basename(f).split('-')[0])
            for p in d.get('posts', []):
                texts = [p.get('caption', '')] + [' '.join(str(s.get(k, '')) for k in ('eyebrow', 'head', 'line', 'line2')) + ' ' + ' '.join(s.get('lines', [])) + ' ' + ' '.join(a + ' ' + b for a, b in s.get('items', [])) for s in p.get('slides', [])]
                for t in texts:
                    bad |= report(f"{os.path.basename(f)} · {p['id']}", check(t, 'caption', ok))
        print('social copy: ' + ('needs fixes' if bad else 'clean')); return 1 if bad else 0
    kind = argv[argv.index('--kind') + 1] if '--kind' in argv else 'client'
    rest = [a for i, a in enumerate(argv) if a not in ('--kind', '--listing') and (i == 0 or argv[i - 1] not in ('--kind', '--listing'))]
    src = rest[0] if rest else '-'
    text = sys.stdin.read() if src == '-' else (open(src).read() if os.path.exists(src) else src)
    items = check(text, kind, approved(argv[argv.index('--listing') + 1]) if '--listing' in argv and argv.index('--listing') + 1 < len(argv) else ())
    bad = report(kind, items)
    if not items: print('clean')
    return 1 if bad else 0

if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
