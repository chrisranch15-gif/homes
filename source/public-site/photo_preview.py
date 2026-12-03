#!/usr/bin/env python3
"""Photo preview (older path): the page Chris sent his sellers when their photos came back, from photos in this repo.

    python3 source/public-site/photo_preview.py 13157 [--out DIR]

--out DIR writes DIR/preview/<key>-<token>.html instead (a check rebuilds the live page into a temp folder and compares).
A listing without a token gets none here when --out is given: the live link is never changed by a check.

Writes preview/<key>-<token>.html (unlisted, noindex, never in the sitemap). The token is kept in the listing's
facts file so the link never changes. No seller names go in the page: the Office adds the greeting to the link
(#for=Stephanie%20and%20Charles), and it is read in the browser only.
"""
import json, os, secrets, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from preview_page import render

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
key = sys.argv[1]
OUT = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else ROOT
fp = f'{ROOT}/source/listings/{key}.json'
L = json.load(open(fp))
if not L.get('preview_token'):
    if OUT != ROOT: sys.exit(f'{key} has no preview_token yet; a check never makes one')
    L['preview_token'] = secrets.token_hex(5)
    json.dump(L, open(fp, 'w'), indent=1, ensure_ascii=False); open(fp, 'a').write('\n')
idx = json.load(open(f'{ROOT}/photos/{key}/index.json'))
have = {p['slug']: p for p in idx['photos']}
cfg = L.get('preview', {})
B = f'/photos/{key}/'
page, total, groups = render(L, key, list(have), [s for s in have if 'floor' in s], B, og=f'https://homes.ranchpnw.com{B}' + ((L.get('preview', {}).get('hero') or L.get('hero') or '') + '.webp'))
os.makedirs(f'{OUT}/preview', exist_ok=True)
out = f'{OUT}/preview/{key}-{L["preview_token"]}.html'
open(out, 'w').write(page)
print(out.replace(OUT, 'https://homes.ranchpnw.com'))
