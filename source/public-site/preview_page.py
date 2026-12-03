"""The sellers' photo preview page: one design, two homes for the photos.

render() is used by photo_preview.py (the older public-repo previews, photos under /photos/<key>/) and by drive_preview.py
(the private gallery built from a listing's Drive folder and published as a private claude.ai artifact; photos sit next to the page).
Held-back photos (the listing's preview "held": waiting on Chris) never reach the page: not in a room, the hero, the trio or the lightbox.
"""
import html, datetime

# The agent on the page comes from the listing's "agent" (rule 18: never hard-coded to one agent); these are the defaults.
AGENT = {'first': 'Chris', 'name': 'Chris Ranch', 'team': 'The Ranch Real Estate Group', 'brokerage': 'Keller Williams Realty Puget Sound',
         'phone': '(253) 335-5630', 'tel': '+12533355630',
         'signature': '/brand/chris-ranch-signature-v2.png'}   # Chris's own signature: only on notes he approves as coming directly from him
FRONT_WORDS = ('front', 'outside', 'exterior')


def opening(L, groups, have):
    """The opening photo (Chris, Dec 3, 2026): the front exterior by default (the first photo of the group titled Front, Outside or
    Exterior): the hero, and photo 1 in the full-screen viewer. preview.hero in the listing file is Chris's override."""
    cfg = L.get('preview', {})
    if cfg.get('hero') in have: return cfg['hero']
    front = next((ss[0] for t, ss in groups if ss and any(w in t.lower() for w in FRONT_WORDS)), None)
    if front: return front
    if L.get('hero') in have: return L['hero']
    return next(iter(have), '')


def held_slugs(cfg):
    """preview.held: [{"photo": slug, "why": "..."}] or plain slugs. Held back until Chris says so; separate from "skip"."""
    return {(h.get('photo') if isinstance(h, dict) else h) for h in (cfg.get('held') or [])}


def render(L, key, have, plans, B, og='', brand=''):
    """have: every delivered slug in order (photos and floor plans); plans: the floor-plan slugs; B: where the images live;
    brand: put before the signature's path when the page isn't served from the site root (a private review copy).
    Returns (page html, number of photos shown, groups)."""
    cfg = L.get('preview', {})
    held = held_slugs(cfg)
    have = {s: 1 for s in have if s not in held}
    plans = [s for s in plans if s in have]
    og_tag = f'<meta property="og:image" content="{og}">' if og else ''
    ag = L.get('agent') or {}
    A = dict(AGENT, **ag)
    if ag and 'signature' not in ag: A['signature'] = ''   # another agent's page never carries Chris's signature (rule 18)
    e = html.escape

    def img(slug, cls='', sizes='100vw', alt=''):
        return (f'<img class="{cls}" src="{B}{slug}-800.webp" srcset="{B}{slug}-800.webp 800w, {B}{slug}.webp 1200w" sizes="{sizes}" '
                f'alt="{e(alt)}" loading="lazy" decoding="async" data-full="{B}{slug}.webp">')

    # The rooms, in walk-through order: the listing's groups, plus any delivered photo not placed yet (so nothing is missed)
    groups = [[t, [s for s in ss if s in have]] for t, ss in (cfg.get('groups') or L.get('groups') or [])]
    placed = {s for _, ss in groups for s in ss}
    skip = set(cfg.get('skip', []))   # near-duplicates left out (held-back photos never reach `have` at all)
    rest = [s for s in have if s not in placed and s not in plans and s not in skip]
    if rest: groups.append(['More from the shoot', rest])
    total = sum(len(ss) for _, ss in groups) + len(plans)

    order_ = [s for s in have if s not in plans]
    hero = opening(L, groups, {s: 1 for s in order_})
    trio = [s for s in (cfg.get('trio') or [s for _, s in L.get('features', [])][:3]) if s in have] or [s for s in order_ if s != hero][:3]
    shot = datetime.date.fromisoformat(L['photo_day']).strftime('%A, %B %-d') if L.get('photo_day') else ''
    credit = L.get('credit') or 'Anthony Jones / Rainier Real Estate Photography'
    photographer = credit.split('/')[0].strip().split(' ')[0]
    note = cfg.get('note') or [
        'Here’s a first look at your home, room by room. Tap any photo to see it full size.']

    sections = ''.join(
        f'<section class="room" id="r{i}"><div class="rh"><h2>{e(t)}</h2><span>{len(ss)} photo{"s" if len(ss) > 1 else ""}</span></div>'
        f'<div class="grid">{"".join(f"<figure class=\"{"w" if j % 5 == 0 else ""}\" data-s=\"{s}\">{img(s, sizes="(min-width:900px) 50vw, 100vw", alt=t)}<button class=\"fav\" aria-label=\"Favorite\" data-s=\"{s}\">♡</button></figure>" for j, s in enumerate(ss))}</div></section>'
        for i, (t, ss) in enumerate(groups))
    plan_html = (f'<section class="room plans" id="plans"><div class="rh"><h2>Floor plans</h2><span>Measured on photo day</span></div><div class="pgrid">'
                 + ''.join(f'<figure data-s="{s}">{img(s, sizes="(min-width:900px) 33vw, 100vw", alt="Floor plan")}</figure>' for s in sorted(plans, key=lambda s: ('all' in s, s))) + '</div></section>') if plans else ''

    page = f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow,noarchive"><meta name="referrer" content="no-referrer">
<title>Your photos · {e(L["address"])}</title>
<meta property="og:title" content="Your photos are in">{og_tag}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,500;1,400&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
:root{{--night:#16191B;--paper:#F7F5F1;--stone:#ECE7DF;--gold:#C9A877;--brass:#7A5C38;--muted:#5F5950;--line:#DCD4C8;--serif:'Playfair Display',Georgia,serif;--sans:Inter,system-ui,sans-serif}}
*{{box-sizing:border-box}}html{{scroll-behavior:smooth}}body{{margin:0;background:var(--paper);color:var(--night);font:16px/1.65 var(--sans);-webkit-font-smoothing:antialiased}}
img{{display:block;width:100%;height:100%;object-fit:cover}}
.hero{{position:relative;height:100svh;min-height:560px;overflow:hidden;background:var(--night)}}
.hero img{{animation:drift 22s ease-out both}}@keyframes drift{{from{{transform:scale(1.08)}}to{{transform:scale(1)}}}}
.hero::after{{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(15,17,18,.35) 0,rgba(15,17,18,0) 30%,rgba(15,17,18,.05) 40%,rgba(15,17,18,.82) 100%),linear-gradient(90deg,rgba(15,17,18,.45) 0,rgba(15,17,18,0) 60%)}}
.top{{position:absolute;z-index:2;top:0;left:0;right:0;padding:22px clamp(20px,5vw,56px);display:flex;justify-content:space-between;color:#fff;font-size:11px;letter-spacing:.24em;text-transform:uppercase}}
.cap{{position:absolute;z-index:2;left:0;right:0;bottom:0;padding:0 clamp(20px,5vw,56px) clamp(36px,7vh,72px);color:#fff;max-width:980px}}
.eyebrow{{font-size:11px;letter-spacing:.26em;text-transform:uppercase;color:var(--gold);margin:0 0 14px}}
h1{{font:400 clamp(44px,8vw,96px)/1.02 var(--serif);margin:0;letter-spacing:-.01em}}h1 em{{font-style:italic;color:#f3e6cf}}
.cap .eyebrow{{color:#f3e6cf;text-shadow:0 1px 12px rgba(0,0,0,.5)}}.cap p{{margin:18px 0 0;font-size:15px;opacity:.88}}
.cue{{position:absolute;z-index:2;right:clamp(20px,5vw,56px);bottom:clamp(36px,7vh,72px);color:#fff;font-size:11px;letter-spacing:.24em;text-transform:uppercase;text-decoration:none;opacity:.85}}
.wrap{{max-width:1180px;margin:0 auto;padding:0 clamp(20px,5vw,56px)}}
.letter{{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.35fr);gap:clamp(28px,6vw,90px);padding:clamp(64px,11vw,130px) 0 clamp(48px,8vw,90px);align-items:start}}
.letter h2{{font:400 clamp(30px,4vw,46px)/1.15 var(--serif);margin:0}}.letter h2 em{{color:var(--brass)}}
.letter .body p{{margin:0 0 16px;font-size:17px;color:#2b2925}}.sig{{margin-top:22px}}.sig img{{display:block;width:190px;height:auto;margin:0 0 6px -6px}}.sig small{{display:block;font:500 11px/1.6 var(--sans);letter-spacing:.2em;text-transform:uppercase;color:var(--muted);margin-top:10px;font-style:normal}}
.stats{{display:flex;gap:clamp(22px,5vw,60px);border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:22px 0;margin-bottom:clamp(48px,8vw,90px)}}
.stats div{{font:400 clamp(28px,4vw,40px)/1 var(--serif)}}.stats span{{display:block;font:500 11px/1.4 var(--sans);letter-spacing:.2em;text-transform:uppercase;color:var(--muted);margin-top:10px}}
.trio{{display:grid;grid-template-columns:1.4fr 1fr;grid-template-rows:1fr 1fr;gap:10px;height:min(78vw,720px);margin-bottom:clamp(70px,11vw,130px)}}
.trio figure:first-child{{grid-row:1/3}}
figure{{margin:0;position:relative;overflow:hidden;background:var(--stone);cursor:zoom-in}}
figure img{{transition:transform 1.2s cubic-bezier(.2,.7,.2,1)}}figure:hover img{{transform:scale(1.03)}}
.room{{margin-bottom:clamp(60px,10vw,110px)}}
.rh{{display:flex;align-items:baseline;justify-content:space-between;border-bottom:1px solid var(--line);padding-bottom:14px;margin-bottom:18px}}
.rh h2{{font:400 clamp(26px,3.4vw,38px)/1.1 var(--serif);margin:0}}.rh span{{font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:var(--muted)}}
.grid{{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}}.grid figure{{aspect-ratio:4/3}}.grid figure.w{{grid-column:1/-1;aspect-ratio:16/9}}
.pgrid{{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}}.pgrid figure{{aspect-ratio:4/3;background:#fff;border:1px solid var(--line)}}.pgrid img{{object-fit:contain;padding:12px}}
.fav{{position:absolute;top:10px;right:10px;width:42px;height:42px;border-radius:50%;border:0;background:rgba(255,255,255,.88);color:var(--night);font-size:20px;line-height:42px;cursor:pointer;backdrop-filter:blur(6px);transition:transform .2s}}
.fav.on{{background:var(--night);color:#f3d9a8}}.fav:active{{transform:scale(.9)}}
.tray{{position:fixed;z-index:20;left:50%;bottom:18px;transform:translate(-50%,140%);transition:transform .45s cubic-bezier(.2,.8,.2,1);background:var(--night);color:#fff;border-radius:999px;padding:8px 8px 8px 22px;display:flex;gap:14px;align-items:center;box-shadow:0 18px 50px rgba(0,0,0,.3);font-size:14px;white-space:nowrap}}
.tray.show{{transform:translate(-50%,0)}}.tray a{{background:var(--gold);color:var(--night);text-decoration:none;font-weight:600;border-radius:999px;padding:11px 18px}}
.next{{background:var(--night);color:#efe9df;padding:clamp(70px,11vw,130px) 0}}
.next h2{{font:400 clamp(32px,4.4vw,52px)/1.1 var(--serif);margin:0 0 40px;color:#fff}}
.steps{{display:grid;grid-template-columns:repeat(3,1fr);gap:clamp(20px,4vw,48px)}}.steps b{{display:block;font:400 34px/1 var(--serif);color:var(--gold);margin-bottom:14px}}.steps p{{margin:0;color:#cfc8bd}}
.contact{{margin-top:8px;display:flex;flex-wrap:wrap;gap:12px}}.contact a{{color:var(--night);background:#f3ede4;text-decoration:none;border-radius:999px;padding:13px 22px;font-weight:600;font-size:15px}}.contact a.ghost{{background:none;color:#fff;border:1px solid rgba(255,255,255,.35)}}
footer{{background:var(--night);color:#8f887d;font-size:12px;padding:0 0 110px}}footer .wrap{{border-top:1px solid rgba(255,255,255,.12);padding-top:24px;display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px}}
.lb{{position:fixed;inset:0;z-index:30;background:rgba(12,13,14,.96);display:none;align-items:center;justify-content:center}}.lb.on{{display:flex}}
.lb img{{width:auto;height:auto;max-width:94vw;max-height:84vh;object-fit:contain}}
.lb button{{position:absolute;background:none;border:0;color:#fff;font-size:30px;cursor:pointer;padding:16px}}.lb .x{{top:8px;right:8px}}.lb .p{{left:4px;top:50%;transform:translateY(-50%)}}.lb .n{{right:4px;top:50%;transform:translateY(-50%)}}
.lb .c{{position:absolute;bottom:18px;left:0;right:0;text-align:center;color:#bdb5a9;font-size:12px;letter-spacing:.2em;text-transform:uppercase}}
.reveal{{opacity:0;transform:translateY(24px);transition:opacity 1s ease,transform 1s ease}}.reveal.in{{opacity:1;transform:none}}
@media (max-width:760px){{.letter{{grid-template-columns:1fr}}.trio{{grid-template-columns:1fr;grid-template-rows:1.3fr 1fr 1fr;height:150vw}}.trio figure:first-child{{grid-row:auto}}.steps{{grid-template-columns:1fr}}.pgrid{{grid-template-columns:1fr}}.cue{{display:none}}}}
@media (prefers-reduced-motion:reduce){{.hero img{{animation:none}}.reveal{{opacity:1;transform:none}}}}
</style></head><body>
<header class="hero" data-open="{hero}" style="cursor:zoom-in"><img src="{B}{hero}.webp" alt="{e(L["address"])}" fetchpriority="high">
<div class="top"><span>{e(A["team"])}</span><span>Private preview</span></div>
<div class="cap"><p class="eyebrow" id="hi">Your sneak peek</p><h1>{e(L["address"].split(" #")[0])},<br><em>photographed.</em></h1><p>{(e(L["community"]) + " · ") if L.get("community") else ""}{e(L["city"])}, {e(L["state"])}</p></div>
<a class="cue" href="#letter">Scroll ↓</a></header>
<main>
<div class="wrap">
<section class="letter reveal" id="letter"><h2>We have your photos. <em>They look amazing.</em></h2>
<div class="body">{"".join(f"<p>{e(p)}</p>" for p in note)}<div class="sig">{f'<img src="{e(brand + A["signature"])}" alt="{e(A["first"])}" width="190" height="63">' if A.get("signature") else f'<span style="font:italic 400 26px/1 var(--serif)">{e(A["first"])}</span>'}<small>{e(A["name"])} · {e(A["team"])}</small></div></div></section>
<div class="stats reveal"><div>{total}<span>Photos</span></div><div>{len(groups)}<span>Rooms &amp; views</span></div>{f"<div>{len(plans)}<span>Floor plans</span></div>" if plans else ""}</div>
<div class="trio reveal">{"".join(f"<figure data-s=\"{s}\">{img(s, sizes='(min-width:900px) 60vw, 100vw', alt='')}<button class=\"fav\" aria-label=\"Favorite\" data-s=\"{s}\">♡</button></figure>" for s in trio)}</div>
{sections}{plan_html}
</div>
<section class="next"><div class="wrap"><h2>We’re so excited to get your home <em style="color:var(--gold)">live and on the market.</em></h2><div class="contact"><a href="sms:{e(A["tel"])}">Text me</a><a class="ghost" href="tel:{e(A["tel"])}">Call {e(A["phone"])}</a></div></div></section>
</main>
<footer><div class="wrap"><span>{e(A["name"])} · {e(A["team"])} · {e(A["brokerage"])}</span><span>Photography: {e(credit)}</span></div></footer>
<div class="lb" id="lb" role="dialog" aria-label="Photo"><img alt=""><button class="x" aria-label="Close">×</button><button class="p" aria-label="Previous">‹</button><button class="n" aria-label="Next">›</button><div class="c"></div></div>
<script>
(function(){{
  var K='fav-{key}',favs=[];try{{favs=JSON.parse(localStorage.getItem(K)||'[]')}}catch(e){{}}
  var who=decodeURIComponent((location.hash.match(/for=([^&]+)/)||[])[1]||'').replace(/[<>]/g,'');
  if(who)document.getElementById('hi').textContent=who+', here’s your sneak peek';
  var all=[].slice.call(document.querySelectorAll('figure[data-s]')),order=['{hero}'],seen={{'{hero}':1}};all.forEach(function(f){{if(!seen[f.dataset.s]){{seen[f.dataset.s]=1;order.push(f.dataset.s)}}}});
  function num(s){{return order.indexOf(s)+1}}
  function paint(){{document.querySelectorAll('.fav').forEach(function(b){{var on=favs.indexOf(b.dataset.s)>=0;b.classList.toggle('on',on);b.textContent=on?'♥':'♡'}});
    try{{localStorage.setItem(K,JSON.stringify(favs))}}catch(e){{}}}}
  document.addEventListener('click',function(ev){{var b=ev.target.closest('.fav');if(b){{ev.stopPropagation();var i=favs.indexOf(b.dataset.s);i<0?favs.push(b.dataset.s):favs.splice(i,1);paint();return}}
    var f=ev.target.closest('figure[data-s]');if(f)open(order.indexOf(f.dataset.s));else if(ev.target.closest('header.hero')&&!ev.target.closest('a'))open(0)}});
  var lb=document.getElementById('lb'),li=lb.querySelector('img'),cur=0;
  function open(i){{cur=(i+order.length)%order.length;li.src='{B}'+order[cur]+'.webp';lb.querySelector('.c').textContent='Photo '+(cur+1)+' of '+order.length;lb.classList.add('on');document.body.style.overflow='hidden'}}
  function shut(){{lb.classList.remove('on');document.body.style.overflow=''}}
  lb.addEventListener('click',function(ev){{if(ev.target.classList.contains('p'))open(cur-1);else if(ev.target.classList.contains('n'))open(cur+1);else if(ev.target!==li)shut()}});
  document.addEventListener('keydown',function(e){{if(!lb.classList.contains('on'))return;if(e.key==='Escape')shut();if(e.key==='ArrowLeft')open(cur-1);if(e.key==='ArrowRight')open(cur+1)}});
  var x0=null;lb.addEventListener('touchstart',function(e){{x0=e.touches[0].clientX}},{{passive:true}});lb.addEventListener('touchend',function(e){{if(x0===null)return;var d=e.changedTouches[0].clientX-x0;if(Math.abs(d)>50)open(cur+(d<0?1:-1));x0=null}});
  if('IntersectionObserver' in window){{var io=new IntersectionObserver(function(es){{es.forEach(function(en){{if(en.isIntersecting){{en.target.classList.add('in');io.unobserve(en.target)}}}})}},{{threshold:.12}});document.querySelectorAll('.reveal,.room').forEach(function(el){{el.classList.add('reveal');io.observe(el)}})}}
  paint();
}})();
</script></body></html>'''
    return page, total, groups
