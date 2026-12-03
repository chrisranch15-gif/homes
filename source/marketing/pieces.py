#!/usr/bin/env python3
"""Listing launch pieces, in all three looks.

    python3 source/marketing/pieces.py 19917          # every piece, every look
    python3 source/marketing/pieces.py 19917 lookbook  # one piece, every look

Looks (one choice per listing; the Desk toggle switches which one is active):
  editorial  Estate Editorial      dark, cinematic, serif   (pairs with the Noir signs)
  arch       Modern Architectural  white, bold sans         (pairs with the Daylight signs)
  heritage   Warm Heritage         forest, cream, gold      (pairs with the Heritage signs)

Pieces → marketing/<key>/<look>/
  print (Chris picks what to print):  postcard-listed.pdf · postcard-contract.pdf · postcard-sold.pdf ·
                                       preview-invite.pdf · lookbook.pdf · room-cards.pdf · talkers.pdf
  digital (made and ready):            agent-email.html (+ .png preview) · carousel-1..N.png

Facts come from source/marketing/pieces/<key>.json when it exists, else from source/listings/<key>.json.
Nothing here invents a fact: a piece whose facts are missing (a sale price, talkers) is skipped.
"""
import base64, html, io, json, os, sys, datetime
import segno

R = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SITE = 'https://homes.ranchpnw.com/'
FONTS = os.path.join(R, 'source', 'print', 'fonts')
AGENT = dict(name='Chris Ranch', phone='(253) 335-5630', sms='+12533355630', team='The Ranch Real Estate Group',
             brokerage='Keller Williams Realty Puget Sound', office='33434 8th Ave S, Suite 103, Federal Way, WA 98003',
             photo='photos/chris-ranch.jpg')
DISCLOSE = (f"{AGENT['brokerage']} · {AGENT['office']} · Each office independently owned and operated · "
            "Equal Housing Opportunity.")
NOSOLICIT = 'If your home is listed with a broker, this is not a solicitation.'

LOOKS = {
    'editorial': dict(name='Estate Editorial', dark='#1C1B19', paper='#F6F2EB', ink='#1C1B19', sub='#3A352F', muted='#6B6257',
                      accent='#8C6A43', onDark='#E8D9C3', onDarkSub='#D8D0C4', rule='#CFC5B7', head="'Cormorant Garamond', serif",
                      hw=500, hs=1, ls='0', frame=False),
    'arch':      dict(name='Modern Architectural', dark='#1A1A1A', paper='#FFFFFF', ink='#1A1A1A', sub='#2A2826', muted='#5F5B55',
                      accent='#8C6A43', onDark='#E8D9C3', onDarkSub='#D8D2C8', rule='#E2DED7', head="'Playfair Display', serif",
                      hw=400, hs=.92, ls='-.01em', frame=False, light=True),
    'heritage':  dict(name='Warm Heritage', dark='#1F2A24', paper='#F3EBDD', ink='#1F2A24', sub='#3B3A2B', muted='#5F5A48',
                      accent='#8A6A2F', onDark='#D9BC85', onDarkSub='#DDD3C2', rule='#CDBF9F', head="'Cormorant Garamond', serif",
                      hw=600, hs=1, ls='0', frame=True),
}

def esc(s): return html.escape(str(s or ''), quote=True)
def place(d, sep=' · '):  # 'Tehaleh · Bonney Lake', or just 'Edgewood' when area and city are the same
    return esc(d['area']) + (sep + esc(d['city']) if d.get('city') and d.get('city') != d.get('area') else '')

REVIEW = False   # --review: read source/marketing/pieces/review/<key>.json, write marketing/<key>/review/<look>/ (a change waiting for Chris's OK)
def load(key):
    p = os.path.join(R, 'source', 'marketing', 'pieces', 'review' if REVIEW else '', key + '.json')
    if os.path.exists(p):
        d = json.load(open(p))
    else:
        s = json.load(open(os.path.join(R, 'source', 'listings', key + '.json')))
        ph = lambda n: next((f'photos/{key}/{n}{x}' for x in ('.jpg', '.webp') if os.path.exists(os.path.join(R, 'photos', key, n + x))), '')
        feats = [dict(title=c, photo=ph(n), story='', note='') for c, n in s.get('features', [])]
        d = dict(key=key, address=s['address'], city=s.get('city', ''), area=(s.get('area') or s.get('city', '')).split(',')[0].strip(), price=s.get('price'),
                 beds=s.get('beds'), baths=s.get('baths'), sqft=None if s.get('sqft_note') else s.get('sqft'), status=s.get('status', 'Active'),
                 hero=ph(s.get('hero', '')), interior=feats[1]['photo'] if len(feats) > 1 else ph(s.get('hero', '')),
                 tagline='', pitch=s.get('lede', ''), rooms=feats, talkers=s.get('talkers', []), reasons=[],
                 credit=s.get('credit', ''), look=s.get('look', 'editorial'), print=s.get('print', []))
        pl = lambda n, w: f"{n} {w}" + ('' if str(n) in ('1', '1.0') else 's')
        d['facts_line'] = ' · '.join(x for x in (pl(d['beds'], 'bedroom') if d.get('beds') else '', pl(d['baths'], 'bath') if d.get('baths') else '',
                                                 f"{d['sqft']:,} sq ft" if d.get('sqft') else '') if x)  # sqft_note = disputed: stays off every piece
    d.setdefault('area', d.get('city', ''))
    # Pieces mention 'the film' only when the listing has one (a shot plan in source/video/shots/).
    d['film'] = any(f.startswith(key + '-') for f in os.listdir(os.path.join(R, 'source', 'video', 'shots')))
    return d

def photo(rel):  # absolute file URL for printing
    return 'file://' + os.path.join(R, rel) if rel else ''

def qr(data, dark='#1C1B19', light='#FFFFFF'):
    b = io.BytesIO(); segno.make(data, error='m').save(b, kind='svg', scale=10, border=2, dark=dark, light=light)
    return 'data:image/svg+xml;base64,' + base64.b64encode(b.getvalue()).decode()

def money(n): return f'${n:,.0f}' if isinstance(n, (int, float)) else str(n or '')

def css(L, w, h):
    f = lambda n, wt, st='normal': f"@font-face{{font-family:'Cormorant Garamond';font-style:{st};font-weight:{wt};src:url('file://{FONTS}/cormorant-garamond-latin-{wt}-{st}.woff2')}}"
    fonts = ''.join(f('x', wt, st) for wt in (400, 500, 600) for st in ('normal', 'italic')) + ''.join(
        f"@font-face{{font-family:'Playfair Display';font-style:{st};font-weight:400 700;src:url('file://{FONTS}/playfair-display-latin-400-{st}.woff2')}}" for st in ('normal', 'italic'))
    return f"""{fonts}
@page{{size:{w}in {h}in;margin:0}}
*{{box-sizing:border-box}}
html,body{{margin:0;padding:0}}
body{{font-family:Inter,sans-serif;color:{L['ink']};-webkit-print-color-adjust:exact;print-color-adjust:exact}}
.pg{{width:{w}in;height:{h}in;position:relative;overflow:hidden;page-break-after:always;break-after:page}}
.pg:last-child{{page-break-after:auto;break-after:auto}}
.flow{{width:{w}in;box-sizing:border-box}}
.h{{font-family:{L['head']};font-weight:{L['hw']};letter-spacing:{L['ls']};margin:0;line-height:1}}
.it{{font-family:'Cormorant Garamond',serif;font-style:italic;font-weight:400}}
.eye{{font-size:9pt;letter-spacing:.28em;text-transform:uppercase;margin:0}}
.fine{{font-size:6.5pt;line-height:1.45;color:{L['muted']};margin:0}}
.cover{{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}}
.frame{{position:absolute;inset:.17in;border:1px solid rgba(217,188,133,.8);pointer-events:none;z-index:3}}
"""

def doc(L, w, h, pages, extra=''):
    return f"<!doctype html><html lang=en><head><meta charset=utf-8><style>{css(L, w, h)}{extra}</style></head><body>{''.join(pages)}</body></html>"

def hs(L, px): return f'{px * L["hs"]:.0f}px'

def agent_block(L, on_dark=False, size=48):
    c = L['onDark'] if on_dark else L['ink']; s = L['onDarkSub'] if on_dark else L['sub']
    return f"""<div style="display:flex;gap:12px;align-items:center"><img src="{photo(AGENT['photo'])}" style="width:{size}px;height:{size}px;border-radius:50%;object-fit:cover">
<div><p class="h" style="font-size:{hs(L, 19)};color:{c}">{AGENT['name']}</p><p style="margin:3px 0 0;font-size:9.5pt;line-height:1.35;color:{s}">{AGENT['team']}<br>{AGENT['phone']}</p></div></div>"""

def credit(d): return f" Photos: {esc(d['credit'])}." if d.get('credit') else ''

def mail_back(L, d, title, body, qr_url, qr_label, thumbs):
    th = ''.join(f'<img src="{photo(p)}" style="flex:1;min-width:0;height:96px;object-fit:cover">' for p in thumbs if p)
    return f"""<div class="pg" style="background:{L['paper']};padding:.45in .5in;display:grid;grid-template-columns:minmax(0,1fr) 3in;gap:.35in">
<div style="display:flex;flex-direction:column;gap:12px">{title}
<p style="margin:0;font-size:10.5pt;line-height:1.55;color:{L['sub']}">{body}</p>
{f'<div style="display:flex;gap:10px">{th}</div>' if th else ''}
<p class="fine" style="margin-top:auto">{DISCLOSE}{credit(d)} {NOSOLICIT}</p></div>
<div style="display:flex;flex-direction:column;gap:14px">
<div style="height:1.5in;border:1px dashed {L['rule']};display:flex;align-items:center;justify-content:center;font-size:8pt;letter-spacing:.12em;text-transform:uppercase;color:{L['muted']}">Postage · mailing address</div>
<div style="background:{L['dark']};color:{L['onDark']};padding:14px;display:flex;gap:12px;align-items:center">
<img src="{qr(qr_url, L['dark'])}" style="width:1in;height:1in;flex:none;background:#fff">
<p style="margin:0;font-size:10pt;line-height:1.4">{qr_label}</p></div>
<div style="margin-top:auto">{agent_block(L)}</div></div></div>"""

# ---------------- pieces ----------------

def light_front(L, d, eyebrow, title, line, img, size=54, extra=''):
    """Modern Architectural: white page, photo inset with a hairline frame, words set below in Playfair + Inter."""
    return f"""<div class="pg" style="background:{L['paper']};padding:.32in;display:grid;grid-template-columns:1.25fr 1fr;gap:.32in">
<div style="position:relative"><img src="{photo(img)}" style="width:100%;height:100%;object-fit:cover"><div style="position:absolute;inset:10px;border:1px solid rgba(255,255,255,.85)"></div></div>
<div style="display:flex;flex-direction:column;padding:.06in 0">
<p class="eye" style="font-size:8pt;font-weight:600;color:{L['accent']}">{eyebrow}</p>
<h1 class="h" style="font-size:{hs(L, size)};line-height:1.02;margin-top:14px;color:{L['ink']}">{title}</h1>
<div style="width:46px;height:1px;background:{L['accent']};margin:18px 0"></div>
<p style="margin:0;font-size:10.5pt;line-height:1.5;color:{L['sub']}">{line}</p>{extra}
<p style="margin:auto 0 0;font-size:8.5pt;letter-spacing:.14em;text-transform:uppercase;color:{L['ink']}">{AGENT['team']}</p></div></div>"""

def postcard_listed(L, d):
    fr = '<div class="frame"></div>' if L['frame'] else ''
    if L.get('light'):
        q = f'<div style="display:flex;gap:12px;align-items:center;margin-top:16px"><img src="{qr(SITE + d["key"], L["ink"])}" style="width:.9in;height:.9in"><p style="margin:0;font-size:9pt;line-height:1.4;color:{L["sub"]}">{'Every photo, the film and the price' if d.get('film') else 'Every photo and the price'}</p></div>'
        return [light_front(L, d, 'Just listed · ' + esc(d['area']), 'Now’s your chance to pick your neighbor.', f"{esc(d['address'])} · {esc(d['facts_line'])}", d['hero'], 44, q)] + postcard_listed_back(L, d)
    front = f"""<div class="pg" style="background:{L['dark']}"><img class="cover" src="{photo(d['hero'])}">{fr}
<div style="position:absolute;left:0;right:0;bottom:0;height:3.2in;background:linear-gradient(to top,{L['dark']}e6,{L['dark']}00)"></div>
<p class="h" style="position:absolute;top:.32in;left:.5in;font-size:{hs(L, 17)};color:{L['paper']}">{AGENT['team']}</p>
<div style="position:absolute;left:.5in;right:.5in;bottom:.45in;color:{L['paper']}">
<p class="eye" style="color:{L['onDark']}">Just listed · now’s your chance to pick your neighbor</p>
<h1 class="h" style="font-size:{hs(L, 58)};margin-top:10px">{esc(d['address'])}</h1>
<p style="margin:10px 0 0;font-size:12pt;color:{L['onDark']}">{esc(d['area'])} · {esc(d['facts_line'])}</p></div></div>"""
    return [front] + postcard_listed_back(L, d)

def postcard_listed_back(L, d):
    title = f"""<p class="eye" style="color:{L['accent']}">Dear neighbor</p>
<h2 class="h" style="font-size:{hs(L, 30)};line-height:1.08;color:{L['ink']}">A home on your street just came to market, and you get to help choose who moves in.</h2>"""
    body = esc(d['pitch']) + ' Know someone who has always wanted to live near you? Send them the link.'
    thumbs = [r.get('photo') for r in d['rooms'][:3]]
    return [mail_back(L, d, title, body, SITE + d['key'], ('Every photo, the film and the price.' if d.get('film') else 'Every photo and the price.'), thumbs)]

def postcard_contract(L, d):
    if not (d.get('listed') and d.get('contract')): return None
    days = (datetime.date.fromisoformat(d['contract']) - datetime.date.fromisoformat(d['listed'])).days
    fr = '<div class="frame"></div>' if L['frame'] else ''
    img = d.get('aerial') or d['hero']
    if L.get('light'):
        front = light_front(L, d, 'Under contract · ' + esc(d['address']), f"Under contract in {days} day{'s' if days != 1 else ''}.", 'Your neighborhood is in demand. Here’s what that means for you →', img, 50)
    else: front = f"""<div class="pg" style="background:{L['dark']}"><img class="cover" src="{photo(img)}">{fr}
<div style="position:absolute;inset:0;background:linear-gradient(to top,{L['dark']}ee,{L['dark']}10 70%)"></div>
<p class="h" style="position:absolute;top:.32in;left:.5in;font-size:{hs(L, 17)};color:{L['paper']}">{AGENT['team']}</p>
<div style="position:absolute;left:.5in;right:.5in;bottom:.45in;color:{L['paper']}">
<p class="eye" style="color:{L['onDark']}">Under contract · {esc(d['address'])}</p>
<h1 class="h" style="font-size:{hs(L, 66)};margin-top:10px">Under contract in {days} day{'s' if days != 1 else ''}.</h1>
<p style="margin:10px 0 0;font-size:13pt;color:{L['onDark']}">Your neighborhood is in demand. Here’s what that means for you →</p></div></div>"""
    fmt = lambda s: datetime.date.fromisoformat(s).strftime('%b %-d')
    title = f"""<p class="eye" style="color:{L['accent']}">Hi neighbor</p>
<h2 class="h" style="font-size:{hs(L, 30)};line-height:1.08;color:{L['ink']}">The home I listed on your street is already under contract.</h2>"""
    body = f"Listed {fmt(d['listed'])}, under contract {fmt(d['contract'])}. If you’ve wondered what your own home would sell for in this market, scan for a free, private estimate. No pressure."
    return [front, mail_back(L, d, title, body, value_url(d), 'What’s my home worth?', [])]

def postcard_sold(L, d):
    if not (d.get('sold_price') and d.get('sold')): return None   # only after closing, with the sellers' OK
    fr = '<div class="frame"></div>' if L['frame'] else ''
    stats = [(money(d['sold_price']), 'sold price')] + ([(d['pct_of_list'], 'of list price')] if d.get('pct_of_list') else [])
    front = f"""<div class="pg" style="background:{L['dark']};display:grid;grid-template-columns:1fr 1fr">
<img src="{photo(d['hero'])}" style="width:100%;height:100%;object-fit:cover">{fr}
<div style="padding:.45in .42in;display:flex;flex-direction:column;color:{L['paper']}">
<p class="h" style="font-size:{hs(L, 16)};color:{L['onDark']}">{AGENT['team']}</p>
<p class="eye" style="margin-top:auto;color:{L['onDark']}">Just sold</p>
<h1 class="h" style="font-size:{hs(L, 44)};margin-top:10px">{esc(d['address'])}</h1>
<div style="margin-top:20px;border-top:1px solid {L['onDark']}55;display:flex;gap:28px;padding-top:14px">{''.join(f'<div><p class="h" style="font-size:{hs(L, 30)}">{esc(v)}</p><p style="margin:4px 0 0;font-size:9pt;color:{L["onDarkSub"]}">{esc(k)}</p></div>' for v, k in stats)}</div></div></div>"""
    title = f"""<p class="eye" style="color:{L['accent']}">Hi neighbor</p>
<h2 class="h" style="font-size:{hs(L, 30)};line-height:1.08;color:{L['ink']}">Thank you for welcoming your new neighbors.</h2>"""
    body = 'This sale is now the newest comparable for homes on your street, which means appraisers and buyers will use it to value yours. Scan to see where your home stands today.'
    return [front, mail_back(L, d, title, body, value_url(d), 'What’s my home worth now?', [])]

def value_url(d): return SITE + 'welcome' + ('' if d['key'] == '19917' else '?home=' + d['key']) + '#value'

def preview_invite(L, d):
    fr = '<div class="frame"></div>' if L['frame'] else ''
    front = f"""<div class="pg" style="background:{L['dark']};color:{L['paper']};padding:.42in;display:flex;flex-direction:column">{fr}
<p class="h" style="font-size:{hs(L, 15)};color:{L['onDark']}">{AGENT['team']}</p>
<img src="{photo(d.get('interior') or d['hero'])}" style="width:100%;height:2.85in;object-fit:cover;margin-top:.28in">
<p class="eye" style="margin-top:.3in;color:{L['onDark']}">You’re invited</p>
<h1 class="h" style="font-size:{hs(L, 40)};line-height:1.02;margin-top:8px">A private preview, for neighbors first</h1>
<p class="it" style="margin:12px 0 0;font-size:18px;color:{L['onDark']}">Before anyone else sees it.</p>
<p style="margin:auto 0 0;font-size:10pt;letter-spacing:.08em">{esc(d['address'])} · {esc(d['area'])}</p></div>"""
    if L.get('light'):
        front = f"""<div class="pg" style="background:{L['paper']};padding:.22in"><div style="height:100%;border:1px solid {L['accent']};outline:1px solid {L['accent']};outline-offset:-6px;padding:.4in .34in;display:flex;flex-direction:column;align-items:center;text-align:center">
<p class="eye" style="font-size:7.5pt;font-weight:600;color:{L['accent']}">{AGENT['team']}</p>
<p class="it" style="margin:.3in 0 0;font-size:22px;color:{L['muted']}">The pleasure of your company</p>
<h1 class="h" style="font-size:{hs(L, 40)};line-height:1.02;margin-top:10px;color:{L['ink']}">A neighbors’ first look</h1>
<div style="width:46px;height:1px;background:{L['accent']};margin:.22in 0"></div>
<img src="{photo(d.get('interior') or d['hero'])}" style="width:3.2in;height:2.1in;object-fit:cover">
<p style="margin:.22in 0 0;font-size:10.5pt;line-height:1.5;color:{L['sub']}">{esc(d['address'])}<br>[DAY, DATE] · [TIME]</p>
<p style="margin:auto 0 0;font-size:8pt;letter-spacing:.2em;text-transform:uppercase;color:{L['muted']}">Before it opens to the public</p></div></div>"""
    rsvp = f"sms:{AGENT['sms']}?&body=" + f"RSVP for the neighbors’ preview at {d['address']}"
    back = f"""<div class="pg" style="background:{L['paper']};padding:.42in;display:flex;flex-direction:column;gap:14px">
<p class="eye" style="color:{L['accent']}">Neighbors’ preview</p>
<h2 class="h" style="font-size:{hs(L, 28)};line-height:1.1;color:{L['ink']}">Come see it before it goes public, and help choose your next neighbor.</h2>
<div style="border-top:1px solid {L['rule']};border-bottom:1px solid {L['rule']};padding:12px 0;display:grid;grid-template-columns:.8in 1fr;row-gap:6px;font-size:10.5pt;color:{L['ink']}">
<span style="color:{L['muted']}">When</span><span>[DAY, DATE] · [TIME]</span>
<span style="color:{L['muted']}">Where</span><span>{esc(d['address'])}</span>
<span style="color:{L['muted']}">Bring</span><span>Anyone who’s wanted to live near you</span></div>
<p style="margin:0;font-size:10pt;line-height:1.55;color:{L['sub']}">{esc(d['pitch'])}</p>
<div style="margin-top:auto;display:flex;gap:12px;align-items:center;justify-content:space-between">{agent_block(L, size=44)}
<img src="{qr(rsvp, L['ink'])}" style="width:.85in;height:.85in"></div>
<p class="fine">RSVP: scan or text {AGENT['phone']}. {DISCLOSE}{credit(d)} {NOSOLICIT}</p></div>"""
    return [front, back]

def lookbook(L, d):
    fr = '<div class="frame"></div>' if L['frame'] else ''
    cover = f"""<div class="pg" style="background:{L['dark']}"><img class="cover" src="{photo(d['hero'])}">{fr}
<div style="position:absolute;inset:0;background:linear-gradient(to right,{L['dark']}dd 0%,{L['dark']}55 46%,{L['dark']}00 72%)"></div>
<div style="position:absolute;left:.65in;top:.65in;bottom:.65in;width:4.6in;display:flex;flex-direction:column;color:{L['paper']}">
<p class="h" style="font-size:{hs(L, 18)};color:{L['onDark']}">{AGENT['team']}</p>
<p class="eye" style="margin-top:auto;color:{L['onDark']}">{place(d)}</p>
<h1 class="h" style="font-size:{hs(L, 68)};line-height:.98;margin-top:12px">{esc(d['address'])}</h1>
{f'<p class="it" style="margin:14px 0 0;font-size:24px;color:{L["onDark"]}">{esc(d["tagline"])}</p>' if d.get('tagline') else ''}
<p style="margin:22px 0 0;font-size:10.5pt;letter-spacing:.1em;text-transform:uppercase">{esc(d['facts_line'])}</p></div></div>"""
    if L.get('light'):
        cover = f"""<div class="pg" style="background:{L['paper']};padding:.55in;display:flex;flex-direction:column">
<div style="display:flex;justify-content:space-between;font-size:8.5pt;font-weight:600;letter-spacing:.26em;text-transform:uppercase"><span>{AGENT['team']}</span><span style="color:{L['accent']}">{place(d)}</span></div>
<div style="position:relative;margin-top:.3in;height:4.7in"><img src="{photo(d['hero'])}" style="width:100%;height:100%;object-fit:cover"><div style="position:absolute;inset:12px;border:1px solid rgba(255,255,255,.85)"></div></div>
<div style="margin-top:.32in;display:flex;justify-content:space-between;align-items:flex-end;gap:.4in">
<h1 class="h" style="font-size:{hs(L, 60)};line-height:.98;white-space:nowrap;color:{L['ink']}">{esc(d['address'])}</h1>
<div style="text-align:right;min-width:0">{f'<p class="it" style="margin:0;font-size:22px;color:{L["muted"]}">{esc(d["tagline"])}</p>' if d.get('tagline') else ''}
<p style="margin:8px 0 0;font-size:9.5pt;letter-spacing:.12em;text-transform:uppercase;color:{L['ink']}">{esc(d['facts_line'])}</p></div></div></div>"""
    pages = [cover]
    for i, r in enumerate(d['rooms']):
        if not r.get('photo'): continue
        side = f'<img src="{photo(r["photo2"])}" style="width:100%;height:2.2in;object-fit:cover">' if r.get('photo2') else ''
        pages.append(f"""<div class="pg" style="background:{L['paper']};padding:.5in;display:grid;grid-template-columns:1.55fr 1fr;gap:.38in">
<img src="{photo(r['photo'])}" style="width:100%;height:100%;object-fit:cover">
<div style="display:flex;flex-direction:column;gap:14px">
<p class="eye" style="color:{L['accent']}">{i + 1:02d} · {esc(r['title'])}</p>
<h2 class="h" style="font-size:{hs(L, 40)};line-height:1.02;color:{L['ink']}">{esc(r['title'])}</h2>
{f'<p style="margin:0;font-size:11pt;line-height:1.6;color:{L["sub"]}">{esc(r["story"])}</p>' if r.get('story') else ''}
{side}
<p class="fine" style="margin-top:auto">{esc(d['address'])} · {AGENT['name']} · {AGENT['phone']}</p></div></div>""")
    pages.append(f"""<div class="pg" style="background:{L['dark']};color:{L['paper']};padding:.8in;display:flex;flex-direction:column;align-items:flex-start">{fr}
<p class="eye" style="color:{L['onDark']}">{'See every room, the film and the floor plans' if d.get('film') else 'See every room and the floor plans'}</p>
<h2 class="h" style="font-size:{hs(L, 48)};margin-top:14px;max-width:6.5in;line-height:1.02">{esc(d['address'])}</h2>
<div style="margin-top:.4in;display:flex;gap:.4in;align-items:center"><img src="{qr(SITE + d['key'], L['dark'])}" style="width:1.4in;height:1.4in;background:#fff">
<div>{agent_block(L, True, 56)}</div></div>
<p class="fine" style="margin-top:auto;color:{L['onDarkSub']}">{DISCLOSE}{credit(d)} Information deemed reliable but not guaranteed.</p></div>""")
    return pages

def room_cards(L, d):
    out = []
    for r in d['rooms']:
        if not r.get('photo'): continue
        out.append(f"""<div class="pg" style="background:{L['paper']};display:flex;flex-direction:column">
<img src="{photo(r['photo'])}" style="width:100%;height:2.45in;object-fit:cover">
<div style="padding:.24in .28in .2in;display:flex;flex-direction:column;gap:8px;flex:1">
<p class="eye" style="font-size:7.5pt;color:{L['accent']}">You’re standing in</p>
<h2 class="h" style="font-size:{hs(L, 30)};color:{L['ink']}">{esc(r['title'])}</h2>
{f'<p style="margin:0;font-size:10pt;line-height:1.5;color:{L["sub"]}">{esc(r["story"])}</p>' if r.get('story') else ''}
{f'<p class="it" style="margin:0;font-size:15px;color:{L["accent"]}">{esc(r["note"])}</p>' if r.get('note') else ''}
<div style="margin-top:auto;padding-top:8px;border-top:1px solid {L['rule']};display:flex;align-items:center;gap:10px">
<img src="{qr(SITE + d['key'], L['ink'])}" style="width:.5in;height:.5in"><p style="margin:0;font-size:8pt;line-height:1.35;color:{L['sub']}">{'Every room, the film and floor plans' if d.get('film') else 'Every room and the floor plans'}<br>{AGENT['name']} · {AGENT['phone']}</p></div></div></div>""")
    return out or None

def talkers(L, d):
    out = []
    for t in d.get('talkers') or []:
        txt = f"""<p class="eye" style="font-size:7pt;color:{L['onDark'] if L is not None and False else L['accent']}">{esc(t['eye'])}</p>
<h2 class="h" style="font-size:{hs(L, 26 if t.get('photo') else 30)};line-height:1.02;margin-top:6px;color:{L['ink']}">{esc(t['title'])}</h2>
<p style="margin:8px 0 0;font-size:{'9' if t.get('photo') else '10'}pt;line-height:1.45;color:{L['sub']}">{esc(t['line'])}</p>
<p style="margin:auto 0 0;padding-top:6px;border-top:1px solid {L['rule']};font-size:7pt;color:{L['muted']}">{esc(d['address'])} · {AGENT['name']} · {AGENT['phone']}</p>"""
        fr = f'<div style="position:absolute;inset:.1in;border:1px solid {L["accent"]};pointer-events:none"></div>' if L['frame'] else ''
        if t.get('photo'):
            out.append(f"""<div class="pg" style="background:{L['paper']};display:grid;grid-template-columns:2.05in 1fr">{fr}<img src="{photo(t['photo'])}" style="width:100%;height:100%;object-fit:cover">
<div style="padding:.22in .24in .16in;display:flex;flex-direction:column">{txt}</div></div>""")
        else:
            out.append(f"""<div class="pg" style="background:{L['paper']};padding:.28in .32in .18in;display:flex;flex-direction:column">{fr}{txt}</div>""")
    return out or None

def carousel_slides(L, d):
    fr = '<div class="frame" style="inset:28px"></div>' if L['frame'] else ''
    if L.get('light'):
        s = [f"""<div class="pg" style="background:{L['paper']};padding:60px;display:flex;flex-direction:column">
<div style="position:relative;height:760px"><img src="{photo(d['hero'])}" style="width:100%;height:100%;object-fit:cover"><div style="position:absolute;inset:16px;border:2px solid rgba(255,255,255,.85)"></div></div>
<p class="eye" style="font-size:24px;font-weight:600;margin-top:54px;color:{L['accent']}">Just listed · {esc(d['area'])}</p>
<h1 class="h" style="font-size:{hs(L, 104)};line-height:1;margin-top:18px;color:{L['ink']}">{esc(d.get('tagline') or d['address'])}</h1>
<p style="margin:auto 0 0;font-size:30px;color:{L['sub']}">Swipe for the rooms that make it →</p></div>"""]
    else: s = [f"""<div class="pg" style="background:{L['dark']}"><img class="cover" src="{photo(d['hero'])}">{fr}
<div style="position:absolute;inset:0;background:linear-gradient(to top,{L['dark']}e0,{L['dark']}05 60%)"></div>
<div style="position:absolute;left:80px;right:80px;bottom:90px;color:{L['paper']}">
<p class="eye" style="font-size:26px;color:{L['onDark']}">Just listed · {esc(d['area'])}</p>
<h1 class="h" style="font-size:{hs(L, 118)};line-height:1;margin-top:20px">{esc(d.get('tagline') or d['address'])}</h1>
<p style="margin:30px 0 0;font-size:32px;color:{L['onDark']}">Swipe for the rooms that make it →</p></div></div>"""]
    for i, r in enumerate([r for r in d['rooms'] if r.get('photo')][:5]):
        s.append(f"""<div class="pg" style="background:{L['paper']};display:flex;flex-direction:column">
<img src="{photo(r['photo'])}" style="width:1080px;height:830px;object-fit:cover">
<div style="padding:54px 70px">
<p class="eye" style="font-size:24px;color:{L['accent']}">{i + 1:02d} · {esc(r['title'])}</p>
<h2 class="h" style="font-size:{hs(L, 76)};line-height:1.02;margin-top:18px;color:{L['ink']}">{esc(r.get('note') or r['title'])}</h2>
{f'<p style="margin:20px 0 0;font-size:30px;line-height:1.45;color:{L["sub"]}">{esc(r["story"][:140])}{"…" if len(r["story"]) > 140 else ""}</p>' if r.get('story') else ''}</div></div>""")
    s.append(f"""<div class="pg" style="background:{L['dark']};color:{L['paper']};padding:80px;display:flex;flex-direction:column">{fr}
<img src="{photo(d['rooms'][-1]['photo'] if d['rooms'] and d['rooms'][-1].get('photo') else d['hero'])}" style="width:100%;height:620px;object-fit:cover">
<p class="eye" style="font-size:24px;margin-top:50px;color:{L['onDark']}">Last slide</p>
<h2 class="h" style="font-size:{hs(L, 84)};margin-top:16px;line-height:1.02">{'See every room, and the film' if d.get('film') else 'See every room'}</h2>
<p style="margin:26px 0 0;font-size:32px;color:{L['onDark']}">Link in bio · or DM me “{esc(d['key'])}”</p>
<p style="margin:auto 0 0;font-size:22px;color:{L['onDarkSub']}">{AGENT['name']} · {AGENT['team']} · {AGENT['brokerage']} · {AGENT['phone']}</p></div>""")
    return s

def contract_social(L, d):
    """Pending package: under-contract graphics for Instagram/Facebook (post 4:5, story 9:16, square)."""
    if not d.get('contract'): return []
    days = (datetime.date.fromisoformat(d['contract']) - datetime.date.fromisoformat(d['listed'])).days if d.get('listed') else None
    dtxt = (f'in {days} day' + ('s' if days != 1 else '')) if days is not None else ''
    fr = '<div class="frame" style="inset:30px"></div>' if L['frame'] else ''
    def card(w, h, big, img):
        if L.get('light'):
            ph = int(h * .56)
            return (w, h, f"""<div class="pg" style="background:{L['paper']};padding:60px;display:flex;flex-direction:column">
<div style="position:relative;height:{ph}px"><img src="{photo(img)}" style="width:100%;height:100%;object-fit:cover"><div style="position:absolute;inset:16px;border:2px solid rgba(255,255,255,.85)"></div></div>
<p class="eye" style="font-size:24px;font-weight:600;margin-top:46px;color:{L['accent']}">Under contract · {esc(d['area'])}</p>
<h1 class="h" style="font-size:{hs(L, int(big * .82))};line-height:1;margin-top:16px;color:{L['ink']}">Under contract{' ' + dtxt if dtxt else ''}.</h1>
<p style="margin:22px 0 0;font-size:32px;color:{L['sub']}">{esc(d['address'])}</p>
<p style="margin:auto 0 0;font-size:24px;color:{L['muted']}">{AGENT['name']} · {AGENT['team']} · {AGENT['phone']}</p></div>""")
        return (w, h, f"""<div class="pg" style="background:{L['dark']}"><img class="cover" src="{photo(img)}">{fr}
<div style="position:absolute;inset:0;background:linear-gradient(to top,{L['dark']}f0,{L['dark']}20 62%)"></div>
<p class="h" style="position:absolute;top:70px;left:80px;font-size:{hs(L, 34)};color:{L['paper']}">{AGENT['team']}</p>
<div style="position:absolute;left:80px;right:80px;bottom:{int(h * .09)}px;color:{L['paper']}">
<p class="eye" style="font-size:26px;color:{L['onDark']}">Under contract · {esc(d['area'])}</p>
<h1 class="h" style="font-size:{hs(L, big)};line-height:.98;margin-top:22px">Under contract{' ' + dtxt if dtxt else ''}.</h1>
<p style="margin:26px 0 0;font-size:34px;color:{L['onDark']}">{esc(d['address'])}</p>
<p style="margin:18px 0 0;font-size:26px;color:{L['onDarkSub']}">Thinking about selling? Let’s talk. {AGENT['phone']}</p></div></div>""")
    return [('contract-post', *card(1080, 1350, 128, d['hero'])), ('contract-story', *card(1080, 1920, 140, d.get('aerial') or d['hero'])),
            ('contract-square', *card(1080, 1080, 112, d.get('interior') or d['hero']))]

def agent_email(L, d):
    """Email-safe HTML (tables, inline styles, absolute image URLs) Chris pastes into a draft and sends himself."""
    u = lambda rel: SITE + rel
    hf = "Georgia,'Times New Roman',serif" if 'Cormorant' in L['head'] else 'Arial,Helvetica,sans-serif'
    reasons = ''.join(f'<li style="margin:0 0 6px">{esc(a)} {esc(b)}</li>' for a, b in d.get('reasons', [])) or ''.join(
        f'<li style="margin:0 0 6px">{esc(r["title"])}: {esc(r.get("story", ""))}</li>' for r in d['rooms'][:4] if r.get('story'))
    grid = ''.join(f'<td width="50%" style="padding:4px"><img src="{u(r["photo"])}" width="282" style="display:block;width:100%;height:auto"></td>' + ('</tr><tr>' if i % 2 else '')
                   for i, r in enumerate([r for r in d['rooms'] if r.get('photo')][:4]))
    return f"""<!doctype html><html lang=en><head><meta charset=utf-8><title>{esc(d['address'])} · for agents</title></head>
<body style="margin:0;background:#f1efeb"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1efeb"><tr><td align="center" style="padding:20px 10px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:{L['ink']}">
<tr><td style="background:{L['dark']};padding:16px 24px;color:{L['onDark']};font-family:{hf};font-size:18px">{AGENT['team']}<span style="float:right;font-family:Arial;font-size:11px;letter-spacing:3px;padding-top:4px">FOR AGENTS</span></td></tr>
<tr><td><img src="{u(d['hero'])}" width="600" style="display:block;width:100%;height:auto" alt="{esc(d['address'])}"></td></tr>
<tr><td style="padding:26px 24px 6px"><p style="margin:0;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:{L['accent']}">New to market · {place(d, ', ')}</p>
<h1 style="margin:10px 0 0;font-family:{hf};font-weight:normal;font-size:34px;line-height:1.1">{esc(d['address'])}</h1>
<p style="margin:8px 0 0;font-size:22px;font-weight:bold">{money(d.get('price'))}</p>
<p style="margin:8px 0 0;font-size:14px;color:{L['muted']}">{esc(d['facts_line'])}</p>
<h2 style="margin:22px 0 10px;font-family:{hf};font-weight:normal;font-size:22px">Why your buyers will love it</h2>
<ul style="margin:0;padding-left:20px;font-size:15px;line-height:1.55;color:{L['sub']}">{reasons}</ul></td></tr>
<tr><td style="padding:16px 20px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>{grid}</tr></table></td></tr>
<tr><td style="padding:20px 24px 0"><a href="{SITE}{d['key']}" style="display:block;background:{L['dark']};color:#ffffff;text-decoration:none;text-align:center;padding:15px;font-size:15px;font-weight:bold">{'Photos, film &amp; details' if d.get('film') else 'Photos &amp; details'}</a></td></tr>
{f'<tr><td style="padding:18px 24px 0"><p style="margin:0;padding:14px 16px;background:{L["paper"]};font-size:14px;line-height:1.55;color:{L["sub"]}"><b>Agent notes:</b> {esc(d["agent_notes"])}</p></td></tr>' if d.get('agent_notes') else ''}
<tr><td style="padding:22px 24px"><p style="margin:0;font-size:15px;line-height:1.5"><b>{AGENT['name']}</b> · {AGENT['phone']}<br><span style="color:{L['muted']};font-size:13px">{AGENT['team']} · {AGENT['brokerage']}</span></p></td></tr>
<tr><td style="padding:12px 24px 20px;border-top:1px solid {L['rule']};font-size:11px;line-height:1.5;color:{L['muted']}">{credit(d).strip()} Each office independently owned and operated. Equal Housing Opportunity. Information deemed reliable but not guaranteed.</td></tr>
</table></td></tr></table></body></html>"""


# ---------------- launch-day kit: what goes in and around the home on day one ----------------
def welcome_url(d): return SITE + 'welcome' + ('' if d['key'] == '19917' else '?home=' + d['key'])
def short_url(d): return 'homes.ranchpnw.com/' + d['key']

def foot(L, d, extra=''):
    # every printed sheet names the brokerage (CLAUDE.md rule 7; papercut 2026-12-02, tested by source/checks/test_print_pieces.py)
    return f'<p class="fine" style="margin-top:auto">{esc(d["address"])} · {AGENT["name"]}, {AGENT["team"]} · {AGENT["brokerage"]} · {AGENT["phone"]}{extra}</p>'

def sign_page(L, d, title, sub, img=None, eyebrow=''):
    """Letter-size sign: photo on top, one big line, one small line."""
    top = (f'<div style="position:relative;height:5.6in"><img src="{photo(img)}" style="width:100%;height:100%;object-fit:cover">'
           + ('<div class="frame"></div>' if L['frame'] else '') + '</div>') if img else ''
    return f"""<div class="pg" style="background:{L['paper']};display:flex;flex-direction:column">{top}
<div style="flex:1;padding:.55in .6in .45in;display:flex;flex-direction:column">{'' if img else '<div style="flex:1"></div>'}
{f'<p class="eye" style="color:{L["accent"]}">{eyebrow}</p>' if eyebrow else ''}
<h1 class="h" style="font-size:{hs(L, 64 if img else 84)};line-height:1;margin-top:12px;color:{L['ink']}">{title}</h1>
<p style="margin:18px 0 0;font-size:16pt;line-height:1.4;color:{L['sub']}">{sub}</p>
<p style="margin:auto 0 0;font-size:9pt;letter-spacing:.16em;text-transform:uppercase;color:{L['muted']}">{AGENT['team']}</p></div></div>"""

def shoes(L, d):
    return [sign_page(L, d, 'Please remove your shoes.', 'Thank you for helping keep this home beautiful for its next owners.', d['hero'], 'Welcome to ' + esc(d['address']))]

def bootie_card(L, d):
    return [f"""<div class="pg" style="background:{L['dark']};color:{L['paper']};padding:.3in .36in;display:flex;flex-direction:column">
<p class="eye" style="font-size:7.5pt;color:{L['onDark']}">Welcome</p>
<h1 class="h" style="font-size:{hs(L, 34)};margin-top:8px">Shoe covers here</h1>
<p style="margin:8px 0 0;font-size:11pt;color:{L['onDarkSub']}">Please slip a pair on, or leave your shoes by the door. Thank you.</p>
<p style="margin:auto 0 0;font-size:7.5pt;letter-spacing:.14em;text-transform:uppercase;color:{L['onDark']}">{AGENT['team']}</p></div>"""]

def sign_rider(L, d):
    dark = not L.get('light')
    bg, fg, sub = (L['dark'], L['paper'], L['onDark']) if dark else (L['paper'], L['ink'], L['accent'])
    return [f"""<div class="pg" style="background:{bg};color:{fg};display:flex;align-items:center;gap:.5in;padding:0 .55in">
<img src="{qr(SITE + d['key'] + '?src=rider', '#000000')}" style="width:4.9in;height:4.9in;background:#fff;padding:.08in">
<div style="flex:1"><p style="margin:0;font-family:{L['head']};font-weight:{L['hw']};font-size:{hs(L, 150)};line-height:1;letter-spacing:{L['ls']}">{'Scan for photos, film &amp; price' if d.get('film') else 'Scan for photos &amp; price'}</p>
<p style="margin:.22in 0 0;font-size:64px;font-weight:600;letter-spacing:.02em;color:{sub}">{short_url(d)}</p></div></div>"""]

def window_cling(L, d):
    return [f"""<div class="pg" style="background:{L['paper']};padding:.5in;display:flex;flex-direction:column;align-items:center;text-align:center">
<p class="eye" style="color:{L['accent']}">{esc(d['address'])}</p>
<h1 class="h" style="font-size:{hs(L, 46)};margin-top:10px;color:{L['ink']}">See inside</h1>
<img src="{qr(SITE + d['key'] + '?src=window', L['ink'])}" style="width:4.4in;height:4.4in;margin-top:.25in">
<p style="margin:.2in 0 0;font-size:15pt;font-weight:600;color:{L['ink']}">{short_url(d)}</p>
<p style="margin:auto 0 0;font-size:10pt;color:{L['sub']}">{AGENT['name']} · {AGENT['phone']}</p></div>"""]

def thanks_card(L, d):
    return [f"""<div class="pg" style="background:{L['paper']};padding:.28in .32in;display:grid;grid-template-columns:1fr 1.45in;gap:.22in;align-items:center">
<div><p class="eye" style="font-size:7.5pt;color:{L['accent']}">Thanks for touring</p>
<h1 class="h" style="font-size:{hs(L, 28)};line-height:1.05;margin-top:8px;color:{L['ink']}">What did you think?</h1>
<p style="margin:8px 0 0;font-size:9.5pt;line-height:1.45;color:{L['sub']}">Scan to share a few words. It takes 30 seconds and helps the sellers a lot.</p>
<p style="margin:10px 0 0;font-size:8pt;color:{L['muted']}">{esc(d['address'])} · {AGENT['name']} · {AGENT['phone']}</p></div>
<img src="{qr(welcome_url(d), L['ink'])}" style="width:1.45in;height:1.45in"></div>"""]

def sheet(L, d, eyebrow, title, rows, note='', two=False):
    """Letter-size information sheet: a heading and a clean list."""
    li = ''.join(f'<li style="padding:10px 0;border-bottom:1px solid {L["rule"]};display:flex;gap:18px;justify-content:space-between"><span>{a}</span>' + (f'<span style="color:{L["muted"]};white-space:nowrap">{b}</span>' if b else '') + '</li>' for a, b in rows)
    return f"""<div class="pg" style="background:{L['paper']};padding:.65in .7in .5in;display:flex;flex-direction:column">
<div style="display:flex;justify-content:space-between;font-size:8.5pt;letter-spacing:.24em;text-transform:uppercase"><span style="color:{L['accent']};font-weight:600">{eyebrow}</span><span style="color:{L['muted']}">{AGENT['team']}</span></div>
<h1 class="h" style="font-size:{hs(L, 46)};line-height:1.02;margin-top:.3in;color:{L['ink']}">{title}</h1>
<p style="margin:10px 0 0;font-size:12pt;color:{L['sub']}">{esc(d['address'])}</p>
<ul style="list-style:none;margin:.3in 0 0;padding:0;font-size:12pt;line-height:1.4;color:{L['ink']};{'columns:2;column-gap:.5in' if two else ''}">{li}</ul>
{f'<p style="margin:.25in 0 0;font-size:10.5pt;line-height:1.5;color:{L["sub"]}">{note}</p>' if note else ''}
{foot(L, d)}</div>"""

def upgrades_sheet(L, d):
    ups = d.get('upgrades') or []
    if not ups: return None
    return [sheet(L, d, 'What the sellers have done', 'Upgrades and improvements', [(esc(u[0]), esc(u[1]) if len(u) > 1 and u[1] else '') for u in ups],
                  'From the sellers and our listing records. Ask your agent for receipts or warranties where available.')]

def costs_sheet(L, d):
    c = d.get('costs') or []
    if not c: return None   # only what the sellers or county records confirm
    return [sheet(L, d, 'Cost of ownership', 'What it costs to live here', [(esc(a), esc(b)) for a, b, *_ in c],
                  'Utility amounts are the sellers’ recent averages; yours will vary. Taxes are from the county assessor. Confirm details with your lender and agent.')]

def showing_sheet(L, d):
    rows = [(esc(x), '') for x in (d.get('showing') or [])] + [(x, '') for x in [
        'Please leave lights as you found them and turn off any you turned on.',
        'Lock every door you opened, including the slider and the garage entry.',
        'Close interior and exterior gates behind you.',
        'Please don’t adjust the thermostat.',
        'Questions on the home, HOA or disclosures: call or text me any time.']]
    return [sheet(L, d, 'For agents', 'Showing this home', rows, f'Thank you for showing {esc(d["address"])}. Feedback helps the sellers: scan the card by the door, or text me.')]

def offer_sheet(L, d):
    rows = [(esc(x), '') for x in (d.get('offers') or [])] + [(x, '') for x in [
        'Please call or text me before you write, so I can tell you where things stand.',
        'Include your buyer’s pre-approval or proof of funds with the offer.',
        'Include the seller disclosure (Form 17) receipt and any addenda your buyer needs.',
        'I’ll confirm receipt and keep you posted on timing.']]
    return [sheet(L, d, 'For agents', 'Writing an offer', rows, f'{AGENT["name"]} · {AGENT["team"]} · {AGENT["phone"]}')]

def rules_signs(L, d):
    out = []
    if d.get('fenced', True): out.append(sign_page(L, d, 'Please keep the gate closed.', 'Thank you for latching it behind you.'))
    if d.get('pets'): out.append(sign_page(L, d, 'Pets inside.', 'Please don’t open interior doors marked with this sign, and don’t let them out.'))
    if d.get('cameras'): out.append(sign_page(L, d, 'Video recording may be in use.', 'This home may have security cameras. Please keep conversations about the home for after your visit.'))
    out.append(sign_page(L, d, 'Thank you for visiting.', 'Please turn off any lights you turned on and lock the doors you opened.'))
    return out

def flyer(L, d):
    rooms = [r for r in d['rooms'] if r.get('photo')][:3]
    th = ''.join(f'<img src="{photo(r["photo"])}" style="flex:1;min-width:0;height:1.7in;object-fit:cover">' for r in rooms)
    return [f"""<div class="pg" style="background:{L['paper']};display:flex;flex-direction:column">
<div style="position:relative;height:4.6in"><img src="{photo(d['hero'])}" style="width:100%;height:100%;object-fit:cover">{'<div class="frame"></div>' if L['frame'] else ''}</div>
<div style="padding:.4in .55in .35in;display:flex;flex-direction:column;flex:1">
<p class="eye" style="color:{L['accent']}">{place(d)}</p>
<div style="display:flex;justify-content:space-between;align-items:baseline;gap:.3in;margin-top:8px"><h1 class="h" style="font-size:{hs(L, 44)};color:{L['ink']}">{esc(d['address'])}</h1>
{f'<p class="h" style="font-size:{hs(L, 34)};color:{L["ink"]};white-space:nowrap">{money(d["price"])}</p>' if d.get('price') and d.get('status', 'Active') in ('Active', 'Coming soon') else ''}</div>
<p style="margin:8px 0 0;font-size:11.5pt;color:{L['sub']}">{esc(d['facts_line'])}</p>
<p style="margin:14px 0 0;font-size:11pt;line-height:1.55;color:{L['sub']}">{esc(d['pitch'])}</p>
<div style="display:flex;gap:10px;margin-top:.22in">{th}</div>
<div style="margin-top:auto;display:flex;justify-content:space-between;align-items:center;padding-top:.2in">{agent_block(L)}
<div style="display:flex;gap:10px;align-items:center"><p style="margin:0;font-size:9pt;text-align:right;color:{L['sub']}">{'Every photo<br>and the film' if d.get('film') else 'Every photo<br>and the price'}</p><img src="{qr(SITE + d['key'] + '?src=flyer', L['ink'])}" style="width:.95in;height:.95in"></div></div>
<p class="fine" style="margin-top:8px">{DISCLOSE}{credit(d)} Information deemed reliable but not guaranteed.</p></div></div>"""]

def guide_booklet(L, d):
    """The town guide as a take-home booklet (5.5×8.5), left on the counter for the whole listing."""
    slug = d.get('guide')
    p = os.path.join(R, 'source', 'guides', f'{slug}.json') if slug else ''
    if not slug or not os.path.exists(p): return None
    g = json.load(open(p)); draft = g.get('status') != 'published'
    src = g.get('sources', {}); S = lambda k: esc(src.get(k, ['', ''])[0]) if k else ''
    stamp = f'<div style="position:absolute;top:.25in;right:.25in;background:#B3261E;color:#fff;font-size:8pt;font-weight:700;letter-spacing:.12em;padding:5px 9px;z-index:4">DRAFT · APPROVE THE {esc(g["name"]).upper()} GUIDE BEFORE PRINTING</div>' if draft else ''
    pages = [f"""<div class="pg" style="background:{L['dark']};color:{L['paper']}">{stamp}<img class="cover" src="{photo(d['hero'])}" style="opacity:.55">{'<div class="frame"></div>' if L['frame'] else ''}
<div style="position:absolute;left:.45in;right:.45in;bottom:.55in"><p class="eye" style="color:{L['onDark']}">A local’s guide</p>
<h1 class="h" style="font-size:{hs(L, 54)};line-height:1;margin-top:10px">{esc(g['name'])}</h1>
<p class="it" style="margin:12px 0 0;font-size:20px;color:{L['onDark']}">{esc(g.get('headline', ''))}</p>
<p style="margin:18px 0 0;font-size:9pt;letter-spacing:.14em;text-transform:uppercase">Left for you at {esc(d['address'])}</p></div></div>"""]
    flow = f"""<div class="flow" style="padding:.5in .5in;color:{L['ink']}">
<p style="font-size:11pt;line-height:1.6;color:{L['sub']};margin:0 0 .2in">{esc(g.get('lede', ''))}</p>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:.25in">{''.join(f'<div style="border-top:1px solid {L["rule"]};padding-top:8px"><p class="h" style="font-size:{hs(L, 26)}">{esc(v)}</p><p style="margin:3px 0 0;font-size:8.5pt;color:{L["muted"]}">{esc(t)}</p></div>' for v, t, *_ in g.get('stats', []))}</div>
<h2 class="h" style="font-size:{hs(L, 24)};margin:0 0 8px">At a glance</h2>
<table style="width:100%;border-collapse:collapse;font-size:9.5pt;line-height:1.4">{''.join(f'<tr><td style="padding:6px 10px 6px 0;border-top:1px solid {L["rule"]};color:{L["muted"]};vertical-align:top;width:34%">{esc(a)}</td><td style="padding:6px 0;border-top:1px solid {L["rule"]}">{esc(b)}</td></tr>' for a, b, *_ in g.get('glance', []))}</table>"""
    for ch in g.get('chapters', []):
        flow += f"""<div style="break-before:page;page-break-before:always"><p class="eye" style="color:{L['accent']}">{esc(g['name'])}</p><h2 class="h" style="font-size:{hs(L, 30)};margin:8px 0 10px">{esc(ch.get('title', ''))}</h2>
{f'<p style="margin:0 0 12px;font-size:10.5pt;line-height:1.55;color:{L["sub"]}">{esc(ch.get("intro", ""))}</p>' if ch.get('intro') else ''}
{''.join(f'<div style="padding:8px 0;border-top:1px solid {L["rule"]};break-inside:avoid"><p style="margin:0;font-size:10.5pt;font-weight:600">{esc(it[0])}</p><p style="margin:3px 0 0;font-size:9.5pt;line-height:1.5;color:{L["sub"]}">{esc(it[1]) if len(it) > 1 else ""}</p></div>' for it in ch.get('items', []))}</div>"""
    faq = g.get('faq', [])[:6]
    if faq:
        flow += f"""<div style="break-before:page;page-break-before:always"><h2 class="h" style="font-size:{hs(L, 30)};margin:0 0 10px">Good questions</h2>{''.join(f'<div style="padding:8px 0;border-top:1px solid {L["rule"]};break-inside:avoid"><p style="margin:0;font-size:10.5pt;font-weight:600">{esc(q)}</p><p style="margin:3px 0 0;font-size:9.5pt;line-height:1.5;color:{L["sub"]}">{esc(a)}</p></div>' for q, a, *_ in faq)}</div>"""
    flow += f"""<div style="break-before:page;page-break-before:always"><h2 class="h" style="font-size:{hs(L, 22)};margin:0 0 8px">Sources</h2>
<p style="font-size:7.5pt;line-height:1.5;color:{L['muted']}">{' · '.join(esc(v[0]) for v in src.values())}. Checked {esc(g.get('checked', ''))}. {esc(g.get('fine', ''))}</p>
<div style="margin-top:.4in;display:flex;gap:16px;align-items:center"><img src="{qr(SITE + 'guides/' + slug, L['ink'])}" style="width:1.1in;height:1.1in"><p style="margin:0;font-size:10pt;line-height:1.45">The full guide, with maps and links:<br><b>homes.ranchpnw.com/guides/{esc(slug)}</b></p></div>
<div style="margin-top:.35in">{agent_block(L)}</div><p class="fine" style="margin-top:.2in">{DISCLOSE}</p></div></div>"""
    return pages + [flow]

def house_cards(L, d):
    """Business cards for the house (3.5×2): sellers hand them to friends, coworkers, the barista."""
    fr = '<div style="position:absolute;inset:6px;border:1px solid rgba(217,188,133,.8)"></div>' if L['frame'] else ''
    hi = (d.get('reasons') or [[r['title'], ''] for r in d['rooms'][:3]])[:2]
    if L.get('light'):
        front = f"""<div class="pg" style="background:{L['paper']};padding:.1in;display:grid;grid-template-columns:1.6in 1fr;gap:.12in">
<img src="{photo(d['hero'])}" style="width:100%;height:100%;object-fit:cover">
<div style="display:flex;flex-direction:column;padding:.04in 0"><p class="eye" style="font-size:5.5pt;font-weight:600;color:{L['accent']}">For sale · {esc(d['area'])}</p>
<p class="h" style="font-size:{hs(L, 17)};line-height:1.05;margin-top:5px;color:{L['ink']}">{esc(d['address'])}</p>
<p style="margin:4px 0 0;font-size:6pt;line-height:1.35;color:{L['sub']}">{esc(d['facts_line'])}</p>
<p style="margin:auto 0 0;font-size:6pt;font-weight:600;color:{L['accent']}">Pass it on: someone you know may be looking.</p></div></div>"""
    else:
        front = f"""<div class="pg" style="background:{L['dark']}"><img class="cover" src="{photo(d['hero'])}">{fr}
<div style="position:absolute;inset:0;background:linear-gradient(to top,{L['dark']}ee,{L['dark']}00 70%)"></div>
<div style="position:absolute;left:.16in;right:.16in;bottom:.13in;color:{L['paper']}"><p class="eye" style="font-size:5.5pt;color:{L['onDark']}">For sale · {esc(d['area'])}</p>
<p class="h" style="font-size:{hs(L, 19)};margin-top:4px">{esc(d['address'])}</p>
<p style="margin:3px 0 0;font-size:6pt;color:{L['onDark']}">{esc(d['facts_line'])}</p><p style="margin:5px 0 0;font-size:6pt;font-weight:600;letter-spacing:.06em;color:{L['paper']}">Pass it on: someone you know may be looking.</p></div></div>"""
    back = f"""<div class="pg" style="background:{L['paper']};padding:.13in .15in;display:grid;grid-template-columns:1fr .95in;gap:.1in">
<div style="display:flex;flex-direction:column"><p class="h" style="font-size:{hs(L, 12.5)};line-height:1.1;color:{L['ink']}">Know someone who’d love it here?</p><p style="margin:2px 0 0;font-size:6.2pt;color:{L['accent']}">Hand them this card, or send them the link.</p>
<ul style="margin:5px 0 0;padding-left:10px;font-size:6.1pt;line-height:1.33;color:{L['sub']}">{''.join(f'<li>{esc(a)}{(" " + esc(b)) if b else ""}</li>' for a, b in hi)}</ul>
<p style="margin:auto 0 0;font-size:6.5pt;line-height:1.3;color:{L['ink']}"><b>{AGENT['name']}</b> · {AGENT['phone']}<br><span style="color:{L['muted']}">{AGENT['team']} · {AGENT['brokerage']}</span></p></div>
<div style="display:flex;flex-direction:column;align-items:center;justify-content:center"><img src="{qr(SITE + d['key'] + '?src=card', L['ink'])}" style="width:.9in;height:.9in">
<p style="margin:3px 0 0;font-size:5pt;text-align:center;color:{L['sub']}">{short_url(d)}</p></div></div>"""
    return [front, back]

PRINT = [('postcard-listed', 'Just Listed postcard', postcard_listed, 9, 6), ('postcard-contract', 'Under contract postcard', postcard_contract, 9, 6),
         ('postcard-sold', 'Just sold postcard', postcard_sold, 9, 6), ('preview-invite', 'Neighbors’ preview invitation', preview_invite, 5, 7),
         ('lookbook', 'Lookbook', lookbook, 11, 8.5), ('room-cards', 'Room story cards', room_cards, 4, 6), ('talkers', 'Silent talkers', talkers, 5, 3),
         ('shoes', 'Please remove your shoes sign', shoes, 8.5, 11), ('bootie-card', 'Shoe covers card', bootie_card, 5, 3),
         ('sign-rider', 'QR sign rider (24×6)', sign_rider, 24, 6), ('window-cling', 'Front window QR (8×10)', window_cling, 8, 10),
         ('thanks-card', 'Thanks for touring card', thanks_card, 5, 3), ('showing-sheet', 'Showing instructions (agents)', showing_sheet, 8.5, 11),
         ('offer-sheet', 'Offer instructions (agents)', offer_sheet, 8.5, 11), ('upgrades', 'Upgrades sheet', upgrades_sheet, 8.5, 11),
         ('costs', 'Cost of ownership', costs_sheet, 8.5, 11), ('rules', 'Home rules signs', rules_signs, 8.5, 11),
         ('flyer', 'Take-one flyer', flyer, 8.5, 11), ('house-cards', 'House business cards (3.5×2)', house_cards, 3.5, 2), ('guide', 'Neighborhood guide booklet', guide_booklet, 5.5, 8.5)]
LABEL = {k: t for k, t, *_ in PRINT} | {'agent-email': 'Agent email', 'carousel': 'Instagram carousel'}

def og_card(d):
    """Link preview (1200×630): what shows when the listing link is texted or posted. Same design as 19917's."""
    L = LOOKS['arch']; st = d.get('status', 'Active')
    eyebrow = {'Pending': 'Under contract', 'Sold': 'Sold', 'Closed': 'Sold', 'Coming soon': 'Coming soon', 'Preparing': 'Coming soon'}.get(st, 'For sale')
    return f"""<div class="pg" style="background:#16191B"><img class="cover" src="{photo(d.get('interior') or d['hero'])}">
<div style="position:absolute;inset:0;background:linear-gradient(to top,rgba(14,16,18,.86),rgba(14,16,18,.15) 58%,rgba(14,16,18,.35))"></div>
<div style="position:absolute;top:44px;right:64px;text-align:right;color:#F6F2EB"><p style="margin:0;font-family:'Playfair Display',serif;font-size:21px;letter-spacing:.14em;text-transform:uppercase">{AGENT['team']}</p><p style="margin:4px 0 0;font-size:16px;opacity:.85">Keller Williams Puget Sound</p></div>
<div style="position:absolute;left:64px;right:64px;bottom:52px;color:#F6F2EB"><p style="margin:0;font-size:20px;letter-spacing:.2em;text-transform:uppercase">{eyebrow} · {esc(d['area'])}{(', ' + esc(d['city'])) if d.get('city') and d.get('city') != d.get('area') else ''}</p>
<p style="margin:14px 0 0;font-family:'Playfair Display',serif;font-size:76px;line-height:1">{esc(d['address'])}</p>
<p style="margin:16px 0 0;font-size:24px">{esc(d['facts_line'])}</p></div></div>"""

TMP = '/tmp/ranch-pieces.html'
def show(pg, html_text):   # load from a file:// page so local photos and fonts are allowed
    open(TMP, 'w').write(html_text); pg.goto('file://' + TMP, wait_until='load')
    pg.evaluate('document.fonts.ready'); pg.wait_for_timeout(100)

def build(key, only=None):
    from playwright.sync_api import sync_playwright
    d = load(key); made = []
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page()
        for look, L in LOOKS.items():
            out = os.path.join(R, 'marketing', key, 'review', look) if REVIEW else os.path.join(R, 'marketing', key, look); os.makedirs(out, exist_ok=True)
            for k, _, fn, w, h in PRINT:
                if only and only != k: continue
                pages = fn(L, d); f = os.path.join(out, k + '.pdf')
                if not pages:
                    if os.path.exists(f): os.remove(f)
                    continue
                show(pg, doc(L, w, h, pages, '@page{margin:.5in .45in}@page :first{margin:0}.flow{width:auto;padding:0!important}' if k == 'guide' else ''))
                pg.pdf(path=f, width=f'{w}in', height=f'{h}in', print_background=True, prefer_css_page_size=True); made.append(f)
            if not only or only == 'carousel':
                for old in [x for x in os.listdir(out) if x.startswith('carousel-')]: os.remove(os.path.join(out, old))
                pg.set_viewport_size({'width': 1080, 'height': 1350})
                for i, sl in enumerate(carousel_slides(L, d), 1):
                    show(pg, doc(L, 11.25, 14.0625, [sl], '.pg{width:1080px;height:1350px}'))
                    f = os.path.join(out, f'carousel-{i}.jpg'); pg.screenshot(path=f, type='jpeg', quality=86, clip=dict(x=0, y=0, width=1080, height=1350)); made.append(f)
            if not only or only == 'pending':
                for old in [x for x in os.listdir(out) if x.startswith('contract-') and x.endswith('.jpg')]: os.remove(os.path.join(out, old))
                for name, w, h, sl in contract_social(L, d):
                    pg.set_viewport_size({'width': w, 'height': h})
                    show(pg, doc(L, w / 96, h / 96, [sl], f'.pg{{width:{w}px;height:{h}px}}'))
                    f = os.path.join(out, name + '.jpg'); pg.screenshot(path=f, type='jpeg', quality=86, clip=dict(x=0, y=0, width=w, height=h)); made.append(f)
            if not only or only == 'agent-email':
                f = os.path.join(out, 'agent-email.html'); open(f, 'w').write(agent_email(L, d)); made.append(f)
                pg.set_viewport_size({'width': 640, 'height': 900}); show(pg, agent_email(L, d).replace('src="' + SITE, 'src="file://' + R + '/'))
                pg.screenshot(path=f[:-5] + '.jpg', type='jpeg', quality=80, full_page=True)
        b.close()
    if REVIEW: return made
    json.dump({'look': d.get('look', 'editorial'), 'print': d.get('print', []), 'address': d['address'], 'status': d.get('status', ''), 'contract': d.get('contract', '')}, open(os.path.join(R, 'marketing', key, 'pieces.json'), 'w'))
    return made

def build_og(key, force=False):
    out = os.path.join(R, 'photos', f'og-{key}.jpg')
    if os.path.exists(out) and not force: return None
    from playwright.sync_api import sync_playwright
    d = load(key)
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1200, 'height': 630})
        show(pg, doc(LOOKS['arch'], 12.5, 6.5625, [og_card(d)], '.pg{width:1200px;height:630px}'))
        pg.screenshot(path=out, type='jpeg', quality=86, clip=dict(x=0, y=0, width=1200, height=630)); b.close()
    return out

if __name__ == '__main__':
    if len(sys.argv) > 2 and sys.argv[2] == 'og':
        print(build_og(sys.argv[1], '--force' in sys.argv) or 'og exists'); sys.exit(0)
    args = [a for a in sys.argv[1:] if a != '--review']; REVIEW = '--review' in sys.argv
    key = args[0] if args else '19917'
    m = build(key, args[1] if len(args) > 1 else None)
    print(f'{key}: {len(m)} files in marketing/{key}/')
