import hashlib, json, re, sys
# fills const SITES = __SITES__ in the Office from sites.json (built by source/marketing/build_assets.py)
s = open(sys.argv[1]).read().replace('__SITES__', json.dumps(json.load(open(sys.argv[2]))), 1)
import os
pj = os.path.join(os.path.dirname(sys.argv[2]), 'pending.json')
s = s.replace('__PENDING__', json.dumps(json.load(open(pj)) if os.path.exists(pj) else []), 1)
lj = os.path.join(os.path.dirname(sys.argv[2]), 'layout.json')
s = s.replace('__LAYOUT__', json.dumps(json.load(open(lj)) if os.path.exists(lj) else {}), 1)
sj = os.path.join(os.path.dirname(sys.argv[2]), 'social.json')
s = s.replace('__SOCIAL__', json.dumps(json.load(open(sj)) if os.path.exists(sj) else []), 1)
# The listing kit (read only): what each listing already has built in this repo, and how far along each piece is.
# Facts come from the listing file (source/listings/<key>.json), marketing/<key>/pieces.json and the built folders. Nothing is written.
# Sharing rule (Chris, Dec 4, 2026): an approved photo gallery may open without a sign-in, and sellers may forward it. So the gallery's
# unlisted file name goes into this (public) build only once the listing file records Chris's OK ("preview": {"approved": "<date>"}).
# A piece that announces a moment waits for that stage; the Office works out the stage from the Sheet when it opens (rule 23).
MOMENT = {'carousel-1': 'listed', 'agent-email': 'listed', 'postcard-listed': 'listed', 'just-listed': 'listed',
          'postcard-contract': 'contract', 'contract-post': 'contract', 'contract-square': 'contract', 'contract-story': 'contract',
          'postcard-sold': 'sold', 'sold-post': 'sold', 'sold-square': 'sold', 'sold-story': 'sold'}
SET_MOMENT = {'social-listed': 'listed', 'social-pending': 'contract', 'social-contract': 'contract', 'social-sold': 'sold'}
NEEDS_PRICE = {'agent-email', 'flyer'}
NEEDS_PITCH = {'flyer', 'postcard-listed', 'preview-invite'}
NAMES = {'postcard-listed': 'Just Listed postcard', 'postcard-contract': 'Under contract postcard', 'postcard-sold': 'Just sold postcard',
         'preview-invite': 'Neighbors’ preview invitation', 'lookbook': 'Lookbook', 'room-cards': 'Room story cards', 'talkers': 'Silent talkers',
         'shoes': 'Remove your shoes sign', 'bootie-card': 'Shoe covers card', 'sign-rider': 'QR sign rider', 'window-cling': 'Front window QR',
         'thanks-card': 'Thanks for touring card', 'showing-sheet': 'Showing instructions (agents)', 'offer-sheet': 'Offer instructions (agents)',
         'upgrades': 'Upgrades sheet', 'costs': 'Cost of ownership', 'rules': 'Home rules signs', 'flyer': 'Take-one flyer',
         'house-cards': 'House business cards', 'guide': 'Neighborhood guide booklet', 'agent-email': 'Agent email',
         'contract-post': 'Under contract post', 'contract-square': 'Under contract square', 'contract-story': 'Under contract story'}
def piece_name(stem):
    if stem.startswith('carousel-'): return 'Instagram carousel · slide ' + stem.split('-', 1)[1]
    return NAMES.get(stem, stem.replace('-', ' ').capitalize())
def piece_facts(stem, f):
    """What the piece is missing from its facts (f: the listing file, else the launch-piece facts). None: nothing to check against."""
    if not f: return 'No listing facts on file to check this against'
    if stem in NEEDS_PRICE and f.get('price') in (None, '', 0): return 'No price yet, so the price line is blank'
    if stem in NEEDS_PITCH and not str(f.get('lede') or f.get('pitch') or '').strip(): return 'No pitch line yet, so that space is blank'
    return ''
APPROVED = re.compile(r'^\d{4}-\d{2}-\d{2}\b')   # Chris's OK is a date ("2026-12-04 Chris"); "no", "false" or anything else is not an OK
def listing_files(root):
    import glob
    keys, out = {}, {}
    for f in glob.glob(os.path.join(root, 'source', 'listings', '*.json')):
        try: d = json.load(open(f))
        except Exception: continue
        if isinstance(d, dict): keys[os.path.basename(f)[:-5]] = d
    for f in glob.glob(os.path.join(root, 'marketing', '*', 'pieces.json')):
        keys.setdefault(os.path.basename(os.path.dirname(f)), {})
    for f in glob.glob(os.path.join(root, '[0-9]*.html')):
        keys.setdefault(os.path.basename(f)[:-5], {})
    for k, d in sorted(keys.items()):
        pj = os.path.join(root, 'marketing', k, 'pieces.json')
        pieces = {}
        if os.path.exists(pj):
            try: pieces = json.load(open(pj))
            except Exception: pieces = {}
        if not isinstance(pieces, dict): pieces = {}
        def pieces_in(lk):   # the look folder's own files, plus each social set's folder inside it (social-listed/, social-pending/, ...)
            dd = os.path.join(root, 'marketing', k, lk) if lk else ''
            if not dd or not os.path.isdir(dd): return []
            fs = []
            for f in sorted(os.listdir(dd)):
                if os.path.isdir(os.path.join(dd, f)) and f.startswith('social-'): fs += [f + '/' + g for g in sorted(os.listdir(os.path.join(dd, f)))]
                elif os.path.isfile(os.path.join(dd, f)): fs.append(f)
            return [f for f in fs if f.endswith(('.pdf', '.jpg', '.png', '.mp4', '.html'))]
        looks = [lk for lk in ('editorial', 'arch', 'heritage') if pieces_in(lk)]
        look = pieces.get('look') or (looks[0] if looks else '')   # no pieces.json: the look that has pieces (editorial is pieces.py's default)
        files = pieces_in(look)
        pf = os.path.join(root, 'source', 'marketing', 'pieces', k + '.json'); facts = dict(d)
        if os.path.exists(pf):
            try: facts = dict(json.load(open(pf)), **{x: y for x, y in d.items() if y not in (None, '')})
            except Exception: pass
        RANK = {'html': 0, 'pdf': 1, 'mp4': 2, 'jpg': 3, 'png': 3}
        stems = {}
        for f in files:   # one entry per piece: the file to open is the best type (email page, PDF, video), any image is its preview
            stem = re.sub(r'\.\w+$', '', f.split('/')[-1]); grp = f.split('/')[0] if '/' in f else ''
            e = stems.setdefault((grp, stem), {'stem': stem, 'set': grp}); ext = f.rsplit('.', 1)[-1].lower()
            if 'file' not in e or RANK.get(ext, 9) < RANK.get(e['file'].rsplit('.', 1)[-1].lower(), 9): e['file'] = f
            if ext in ('jpg', 'png') and 'img' not in e: e['img'] = f
        lst = []
        for (grp, stem), e in stems.items():
            if stem.endswith('-thumb'): continue
            thumb = 'marketing/thumbs/%s-%s-%s.jpg' % (k, look, stem)
            fe = e['file'].rsplit('.', 1)[-1].lower()
            kind = 'print' if fe == 'pdf' else 'email' if fe == 'html' else 'social'
            lst.append({'id': (grp + '/' if grp else '') + stem, 'name': piece_name(stem) + (' · ' + grp.replace('social-', '').replace('-', ' ') if grp else ''),
                        'kind': kind, 'file': e['file'], 'img': e.get('img') or (thumb if os.path.exists(os.path.join(root, thumb)) else ''),
                        'moment': SET_MOMENT.get(grp, '') or MOMENT.get(stem, ''), 'gap': piece_facts(stem, facts)})
        everywhere = set()
        for lk in looks: everywhere |= {re.sub(r'\.\w+$', '', f.split('/')[-1]) for f in pieces_in(lk) if '/' not in f and not re.sub(r'\.\w+$', '', f).endswith('-thumb')}
        have = {x['id'] for x in lst}
        missing = sorted(piece_name(s) for s in everywhere - have)   # built in another look, not in the picked one
        pv = d.get('preview') if isinstance(d.get('preview'), dict) else {}
        tok = str(d.get('preview_token') or '')
        published = bool(tok) and os.path.exists(os.path.join(root, 'preview', k + '-' + tok + '.html'))
        # The gallery's version: which photos it shows, in what order, and what it says. An OK counts only for the version it was given for
        # (Chris, Dec 4: "use approvals I already gave for the exact gallery version"), recorded as preview.approved + preview.approved_version.
        ver = hashlib.sha256(json.dumps([{x: y for x, y in pv.items() if not x.startswith('approved')}, tok, d.get('address'), d.get('price'), d.get('pitch'), d.get('tagline')], sort_keys=True, default=str).encode()).hexdigest()[:8]
        approved = str(pv.get('approved') or '').strip(); approved = approved if APPROVED.match(approved) and str(pv.get('approved_version') or '') == ver else ''
        gal = 'approved' if published and approved else 'unapproved' if published else 'saved' if tok else 'none'
        n_shown = len({x for g in (pv.get('groups') or []) for x in (g[1] if isinstance(g, list) and len(g) > 1 else [])} - set(pv.get('skip') or []))
        partners = [x for x in (facts.get('partner_files') or []) if isinstance(x, dict) and x.get('name') and x.get('find')]
        pg = os.path.join(root, k + '.html'); soon = False
        if os.path.exists(pg):
            try: soon = 'noindex' in open(pg).read(4000)
            except Exception: soon = False
        out[k] = {'key': k, 'address': d.get('address') or pieces.get('address') or '', 'city': d.get('city') or '',
                  'page': os.path.exists(pg), 'soon': soon, 'gallery': gal, 'approved': approved,
                  'preview': k + '-' + tok + '.html' if gal == 'approved' else '',   # never the unlisted name unless Chris approved sharing it
                  'version': ver if tok else '', 'shown': n_shown, 'held': len(pv.get('skip') or []),
                  'partners': [{'id': str(x.get('id') or x['name']), 'name': x['name'], 'from': x.get('from', ''), 'received': x.get('received', ''),
                                'approved': x['approved'] if APPROVED.match(str(x.get('approved') or '')) else '', 'approved_by': x.get('approved_by', ''), 'find': x['find']} for x in partners],
                  'look': look, 'looks': looks, 'pieces': sorted(lst, key=lambda x: ({'social': 0, 'email': 1, 'print': 2}[x['kind']], x['id'])),
                  'missing': missing}
    return out
s = s.replace('__LISTING_FILES__', json.dumps(listing_files(os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(sys.argv[2])), '..', '..')))), 1)
HOMES_ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(sys.argv[2])), '..', '..'))
vp, rp = os.path.join(HOMES_ROOT, 'source', 'voice.md'), os.path.join(HOMES_ROOT, 'source', 'checks', 'copy_rules.json')
s = s.replace("/*__VOICE__*/''", json.dumps(open(vp).read() if os.path.exists(vp) else ''), 1)   # Write with me follows Chris's voice guide
s = s.replace('/*__COPY_RULES__*/{ rules: [] }', json.dumps(json.load(open(rp)) if os.path.exists(rp) else {'rules': []}), 1)   # and the copy checker's rules
s = s.replace('/*__RECORDS__*/', open(os.path.join(os.path.dirname(sys.argv[2]), '..', 'app', 'src', 'records.js')).read(), 1)   # R6: one record op for the Office and the Desk
s = s.replace('/*__IMPROVE_UI__*/', open(os.path.join(os.path.dirname(sys.argv[2]), '..', 'app', 'src', 'improve.js')).read(), 1)
s = s.replace('/*__SOCIAL_UI__*/', open(os.path.join(os.path.dirname(sys.argv[2]), '..', 'app', 'src', 'social.js')).read(), 1)
open(sys.argv[3], 'w').write(s)
