import json, sys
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
WAITS_LIVE = {'agent-email': 'Says “Just listed”, so it waits for go-live', 'carousel-1': 'Says “Just listed”, so it waits for go-live',
              'postcard-listed': 'Says “Just listed”, so it waits for go-live'}
NEEDS_PRICE = {'agent-email', 'flyer'}
NEEDS_PITCH = {'flyer', 'postcard-listed', 'preview-invite'}
NAMES = {'postcard-listed': 'Just Listed postcard', 'postcard-contract': 'Under contract postcard', 'postcard-sold': 'Just sold postcard',
         'preview-invite': 'Neighbors’ preview invitation', 'lookbook': 'Lookbook', 'room-cards': 'Room story cards', 'talkers': 'Silent talkers',
         'shoes': 'Remove your shoes sign', 'bootie-card': 'Shoe covers card', 'sign-rider': 'QR sign rider', 'window-cling': 'Front window QR',
         'thanks-card': 'Thanks for touring card', 'showing-sheet': 'Showing instructions (agents)', 'offer-sheet': 'Offer instructions (agents)',
         'upgrades': 'Upgrades sheet', 'costs': 'Cost of ownership', 'rules': 'Home rules signs', 'flyer': 'Take-one flyer',
         'house-cards': 'House business cards', 'guide': 'Neighborhood guide booklet', 'agent-email': 'Agent email'}
def piece_name(stem):
    if stem.startswith('carousel-'): return 'Instagram carousel · slide ' + stem.split('-', 1)[1]
    return NAMES.get(stem, stem.replace('-', ' ').capitalize())
def piece_state(stem, d, live):
    """ready / waits / draft, with the plain reason. d is the listing file; live is True once the listing is Active."""
    if not d: return 'draft', 'No listing file to check its facts against'
    if stem in WAITS_LIVE and not live: return 'waits', WAITS_LIVE[stem]
    if stem in NEEDS_PRICE and d.get('price') in (None, '', 0): return 'draft', 'No price yet, so the price line is blank'
    if stem in NEEDS_PITCH and not str(d.get('lede') or '').strip(): return 'draft', 'No pitch line yet, so that space is blank'
    return 'ready', ''
def listing_files(root):
    import glob, re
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
        status = str(d.get('status') or pieces.get('status') or '')
        live = status.lower() in ('active', 'pending', 'sold', 'closed')   # Preparing / Coming soon: not live yet
        files = pieces_in(look)
        stems = {}
        for f in files:   # one entry per piece: the agent email's .html is the piece, its .jpg the preview
            stem = re.sub(r'\.\w+$', '', f.split('/')[-1]); grp = f.split('/')[0] if '/' in f else ''
            e = stems.setdefault((grp, stem), {'stem': stem, 'set': grp})
            ext = f.rsplit('.', 1)[-1]
            if ext == 'html' or 'file' not in e or (ext == 'pdf'): e['file'] = f
            if ext in ('jpg', 'png'): e['img'] = f
        lst = []
        for (grp, stem), e in stems.items():
            if stem.endswith('-thumb'): continue
            st, why = piece_state(stem, d, live)
            thumb = 'marketing/thumbs/%s-%s-%s.jpg' % (k, look, stem)
            kind = 'print' if e['file'].endswith('.pdf') else 'email' if e['file'].endswith('.html') else 'social'
            lst.append({'id': (grp + '/' if grp else '') + stem, 'name': piece_name(stem) + (' · ' + grp.replace('social-', '').replace('-', ' ') if grp else ''),
                        'kind': kind, 'file': e['file'], 'img': e.get('img') or (thumb if os.path.exists(os.path.join(root, thumb)) else ''),
                        'state': st, 'why': why})
        everywhere = set()
        for lk in looks: everywhere |= {re.sub(r'\.\w+$', '', f.split('/')[-1]) for f in pieces_in(lk) if '/' not in f}
        have = {x['id'] for x in lst}
        missing = sorted(piece_name(s) for s in everywhere - have)   # built in another look, not in the picked one
        pv = d.get('preview') if isinstance(d.get('preview'), dict) else {}
        tok = str(d.get('preview_token') or '')
        published = bool(tok) and os.path.exists(os.path.join(root, 'preview', k + '-' + tok + '.html'))
        approved = str(pv.get('approved') or '')
        gal = 'approved' if published and approved else 'unapproved' if published else 'saved' if tok else 'none'
        pg = os.path.join(root, k + '.html'); soon = False
        if os.path.exists(pg):
            try: soon = 'noindex' in open(pg).read(4000)
            except Exception: soon = False
        out[k] = {'key': k, 'address': d.get('address') or pieces.get('address') or '', 'city': d.get('city') or '',
                  'page': os.path.exists(pg), 'soon': soon, 'gallery': gal, 'approved': approved,
                  'preview': k + '-' + tok + '.html' if gal == 'approved' else '',   # never the unlisted name unless Chris approved sharing it
                  'look': look, 'looks': looks, 'pieces': sorted(lst, key=lambda x: ({'social': 0, 'email': 1, 'print': 2}[x['kind']], x['id'])),
                  'missing': missing}
    return out
s = s.replace('__LISTING_FILES__', json.dumps(listing_files(os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(sys.argv[2])), '..', '..')))), 1)
s = s.replace('/*__IMPROVE_UI__*/', open(os.path.join(os.path.dirname(sys.argv[2]), '..', 'app', 'src', 'improve.js')).read(), 1)
s = s.replace('/*__SOCIAL_UI__*/', open(os.path.join(os.path.dirname(sys.argv[2]), '..', 'app', 'src', 'social.js')).read(), 1)
open(sys.argv[3], 'w').write(s)
