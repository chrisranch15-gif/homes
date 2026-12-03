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
# The listing kit (read only): which built files each listing already has in this repo. Facts come from the listing file
# (source/listings/<key>.json: preview_token) and the built folders (<key>.html, preview/, marketing/<key>/<look>/). Nothing is written.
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
            d = os.path.join(root, 'marketing', k, lk) if lk else ''
            if not d or not os.path.isdir(d): return []
            out = []
            for f in sorted(os.listdir(d)):
                if os.path.isdir(os.path.join(d, f)) and f.startswith('social-'): out += [f + '/' + g for g in sorted(os.listdir(os.path.join(d, f)))]
                elif os.path.isfile(os.path.join(d, f)): out.append(f)
            return [f for f in out if f.endswith(('.pdf', '.jpg', '.png', '.mp4'))]
        built = lambda lk: bool(pieces_in(lk))
        look = pieces.get('look') or next((lk for lk in ('editorial', 'arch', 'heritage') if built(lk)), '')   # no pieces.json: the look that has pieces (editorial is pieces.py's default)
        tok = str(d.get('preview_token') or '')
        prev = k + '-' + tok + '.html' if tok else ''
        files = pieces_in(look)
        out[k] = {'key': k, 'address': d.get('address') or pieces.get('address') or '', 'page': os.path.exists(os.path.join(root, k + '.html')),
                  'token': bool(tok), 'preview': prev if prev and os.path.exists(os.path.join(root, 'preview', prev)) else '', 'look': look,
                  'print': [f for f in files if f.endswith('.pdf')],
                  'social': [f for f in files if not f.endswith('.pdf') and not f.startswith('agent-email')]}
    return out
s = s.replace('__LISTING_FILES__', json.dumps(listing_files(os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(sys.argv[2])), '..', '..')))), 1)
s = s.replace('/*__IMPROVE_UI__*/', open(os.path.join(os.path.dirname(sys.argv[2]), '..', 'app', 'src', 'improve.js')).read(), 1)
s = s.replace('/*__SOCIAL_UI__*/', open(os.path.join(os.path.dirname(sys.argv[2]), '..', 'app', 'src', 'social.js')).read(), 1)
open(sys.argv[3], 'w').write(s)
