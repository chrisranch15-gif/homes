#!/usr/bin/env python3
"""Photo preview (older path): the page Chris sent his sellers when their photos came back, from photos in this repo.

    python3 source/public-site/photo_preview.py 13157

Writes preview/<key>-<token>.html (unlisted, noindex, never in the sitemap). The token is kept in the listing's
facts file so the link never changes. No seller names go in the page: the Office adds the greeting to the link
(#for=Stephanie%20and%20Charles), and it is read in the browser only.
"""
import json, os, secrets, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from preview_page import render

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
key = sys.argv[1]
fp = f'{ROOT}/source/listings/{key}.json'
L = json.load(open(fp))
if not L.get('preview_token'):
    L['preview_token'] = secrets.token_hex(5)
    json.dump(L, open(fp, 'w'), indent=1, ensure_ascii=False); open(fp, 'a').write('\n')
idx = json.load(open(f'{ROOT}/photos/{key}/index.json'))
have = {p['slug']: p for p in idx['photos']}
cfg = L.get('preview', {})
B = f'/photos/{key}/'
page, total, groups = render(L, key, list(have), [s for s in have if 'floor' in s], B, og=f'https://homes.ranchpnw.com{B}' + ((L.get('preview', {}).get('hero') or L.get('hero') or '') + '.webp'))
os.makedirs(f'{ROOT}/preview', exist_ok=True)
out = f'{ROOT}/preview/{key}-{L["preview_token"]}.html'
open(out, 'w').write(page)
print(out.replace(ROOT, 'https://homes.ranchpnw.com'))
