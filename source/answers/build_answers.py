#!/usr/bin/env python3
"""Answer pages: source/answers/<slug>.json -> answers/<slug>.html + answers/index.html.

One page = one real question people ask ("Is Tehaleh a good place to live?", "Tehaleh or Bonney Lake: how to choose").
The first paragraph is the direct answer, so Google, AI Overviews, ChatGPT and Perplexity can quote it.

  python3 source/answers/build_answers.py                  # published pages -> answers/ (+ index)
  python3 source/answers/build_answers.py --drafts OUTDIR  # status "draft" -> OUTDIR/<slug>.html (noindex, for Chris's review)
  python3 source/answers/build_answers.py --check FILE     # validate one JSON (used by tests)

Same design as the town guides (build_guides.py). Schema: SCHEMA.md. Drafts never go into answers/, the sitemap or llms.txt.
"""
import json, os, sys, glob

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(REPO, 'source', 'guides'))
from build_guides import CSS, FONTS, FOOT, SITE, PHONE, TEL, AGENT, TEAM, e  # noqa: E402

EXTRA = """
.answer{font-family:var(--serif);font-size:clamp(22px,2.3vw,29px);line-height:1.45;margin:0;max-width:62ch}
.answer-box{border-left:2px solid var(--brass);padding:6px 0 6px clamp(18px,2.4vw,28px);margin-top:12px}
.related{display:flex;flex-wrap:wrap;gap:8px;margin-top:20px}
.related a{font-size:14px;text-decoration:none;color:var(--ink);border:1px solid var(--line);padding:8px 14px}
.qa{border-top:1px solid var(--line);padding:22px 0}.qa h3{margin:0 0 8px;font-size:clamp(20px,2vw,24px)}.qa p{margin:0}
"""
REQUIRED = ['slug', 'status', 'checked', 'place', 'question', 'answer', 'sources', 'sections', 'faq']


def check(d, name='?'):
    miss = [k for k in REQUIRED if k not in d]
    if miss:
        sys.exit(f'{name}: missing {miss}')
    if d['status'] not in ('draft', 'published'):
        sys.exit(f'{name}: status must be draft or published')
    words = len(str(d['answer']).split())
    if not 25 <= words <= 90:
        sys.exit(f'{name}: the direct answer is {words} words; keep it 25-90 so it can be quoted')
    keys, used = set(d['sources']), [x[2] for x in d['faq'] if len(x) > 2 and x[2]]
    for s in d['sections']:
        used += [x[2] for x in s['items'] if len(x) > 2 and x[2]]
    used += d.get('answer_sources', [])
    if sorted(set(used) - keys):
        sys.exit(f"{name}: source keys missing: {sorted(set(used) - keys)}")
    if not d['faq'] or len(d['faq']) > 10:
        sys.exit(f'{name}: 1-10 FAQs')
    return d


def load():
    return [check(json.load(open(f, encoding='utf-8')), os.path.basename(f)) for f in sorted(glob.glob(os.path.join(HERE, '*.json')))]


def src(d, k):
    if not k:
        return ''
    label, url = d['sources'][k]
    return f' <a class="src" href="{e(url)}" rel="noopener" target="_blank">{e(label.split(" · ")[0])}</a>'


def page(d, draft):
    slug, url = d['slug'], f"{SITE}/answers/{d['slug']}"
    w = str(d['answer']).split()
    desc = ' '.join(w[:30]) + ('…' if len(w) > 30 else '')
    pub_day = d.get('published') or d['checked']
    secs = ''
    for i, s in enumerate(d['sections']):
        items = ''.join(f'<div class="item"><h3>{e(h)}</h3><p>{e(t)}{src(d, k if len(x) > 2 else "")}</p></div>'
                        for x in s['items'] for h, t, k in [(x[0], x[1], x[2] if len(x) > 2 else '')])
        secs += (f'<section class="ch{" stone" if i % 2 else ""}"><div class="wrap"><div class="head"><span class="n">{i + 1:02d}</span><h2>{e(s["title"])}</h2></div>'
                 f'{"<p class=intro>" + e(s["intro"]) + "</p>" if s.get("intro") else ""}<div class="items">{items}</div></div></section>')
    chris = d.get('chris')
    if chris:
        secs += f'<section class="ch dark"><div class="wrap narrow"><p class="eyebrow">From Chris</p><p class="intro">{e(chris)}</p><p class="sig">Chris Ranch</p></div></section>'
    faq = ''.join(f'<div class="qa"><h3>{e(q)}</h3><p>{e(a)}{src(d, k)}</p></div>' for q, a, k in [(x[0], x[1], x[2] if len(x) > 2 else '') for x in d['faq']])
    rel = ''.join(f'<a href="{e(u)}">{e(t)}</a>' for t, u in d.get('related', []))
    srcs = ''.join(f'<li><a href="{e(u)}" rel="noopener" target="_blank">{e(l)}</a></li>' for l, u in d['sources'].values())
    org = {'@type': 'RealEstateAgent', '@id': 'https://www.ranchpnw.com/#org', 'name': TEAM, 'url': 'https://www.ranchpnw.com', 'telephone': '+1-253-335-5630'}
    ld = {'@context': 'https://schema.org', '@graph': [
        {'@type': 'Article', '@id': url + '#article', 'headline': d['question'], 'description': desc, 'url': url, 'inLanguage': 'en-US',
         'datePublished': pub_day, 'dateModified': d['checked'], 'mainEntityOfPage': url,
         'author': {'@type': 'Person', 'name': AGENT, 'url': SITE + '/', 'jobTitle': 'Real estate broker', 'worksFor': {'@id': org['@id']}},
         'publisher': org, 'about': {'@type': 'Place', 'name': d['place'] + ', Washington'}, 'citation': [u for _, u in d['sources'].values()]},
        {'@type': 'FAQPage', '@id': url + '#faq', 'mainEntity': [{'@type': 'Question', 'name': d['question'], 'acceptedAnswer': {'@type': 'Answer', 'text': d['answer']}}]
         + [{'@type': 'Question', 'name': x[0], 'acceptedAnswer': {'@type': 'Answer', 'text': x[1]}} for x in d['faq']]},
        {'@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': TEAM, 'item': SITE + '/'},
            {'@type': 'ListItem', 'position': 2, 'name': 'Answers', 'item': SITE + '/answers/'},
            {'@type': 'ListItem', 'position': 3, 'name': d['question'], 'item': url}]}]}
    robots = '<meta name="robots" content="noindex, nofollow">' if draft else '<meta name="robots" content="index, follow, max-image-preview:large">'
    bar = f'<div class="draftbar">Private draft for Chris’s review · not published · approve “{e(slug)}” to publish</div>' if draft else ''
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{e(d['question'])} · {AGENT}, {TEAM}</title>
<meta name="description" content="{e(desc)}">{robots}
<link rel="canonical" href="{url}">{FONTS}<style>{CSS}{EXTRA}</style>
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False).replace('</', '<\\/')}</script></head>
<body>{bar}<header class="hero"><div class="top"><a class="mark" href="{SITE}/">{TEAM}</a><a class="cta" href="tel:{TEL}">Call or text {PHONE}</a></div>
<div class="wrap c"><p class="badge">{e(d['place'])}, Washington</p><h1>{e(d['question'])}</h1><p class="by">By {AGENT}, {TEAM} · checked {e(d['checked'])}</p></div></header>
<main><section class="lede"><div class="wrap narrow"><p class="eyebrow">The short answer</p><div class="answer-box"><p class="answer">{e(d['answer'])}{''.join(src(d, k) for k in d.get('answer_sources', []))}</p></div>
{'<div class="related">' + rel + '</div>' if rel else ''}</div></section>
{secs}
<section class="ch"><div class="wrap narrow"><p class="eyebrow">Questions people ask</p>{faq}</div></section>
<section class="ch stone"><div class="wrap narrow"><p class="eyebrow">Sources</p><ol class="notes">{srcs}</ol>
<p class="notes">Want the version for your situation? Call or text {AGENT} at <a href="tel:{TEL}">{PHONE}</a>.</p></div></section></main>
{FOOT}<script src="/visits.js" data-page="{("answer-" + slug)[:30].rstrip("-")}" defer></script></body></html>
"""


def index_page(pub):
    cards = ''.join(f'<a href="/answers/{e(d["slug"])}"><span class="eyebrow">{e(d["place"])}</span><h3>{e(d["question"])}</h3></a>' for d in pub)
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Answers · Puget Sound real estate · {AGENT}, {TEAM}</title>
<meta name="description" content="Straight answers to the questions people ask about living, buying and selling around Puget Sound, from {AGENT} and {TEAM}.">
<link rel="canonical" href="{SITE}/answers/">{FONTS}<style>{CSS}{EXTRA}</style></head>
<body><header class="hero"><div class="top"><a class="mark" href="{SITE}/">{TEAM}</a><a class="cta" href="tel:{TEL}">Call or text {PHONE}</a></div>
<div class="wrap c"><p class="badge">Puget Sound, Washington</p><h1>Answers</h1><p class="sub">Straight answers, with sources.</p></div></header>
<main><section class="ch"><div class="wrap"><div class="list">{cards}</div></div></section></main>
{FOOT}<script src="/visits.js" data-page="answers" defer></script></body></html>
"""


def main():
    a = sys.argv[1:]
    if a[:1] == ['--check'] and len(a) > 1:
        check(json.load(open(a[1], encoding='utf-8')), a[1]); print('ok', a[1]); return
    pages = load()
    if a[:1] == ['--drafts'] and len(a) > 1:
        os.makedirs(a[1], exist_ok=True)
        for d in pages:
            if d['status'] == 'draft':
                open(os.path.join(a[1], d['slug'] + '.html'), 'w', encoding='utf-8').write(page(d, True)); print('draft', d['slug'])
        return
    pub = [d for d in pages if d['status'] == 'published']
    if not pub:
        print('no published answers yet; nothing written to answers/'); return
    out = os.path.join(REPO, 'answers'); os.makedirs(out, exist_ok=True)
    keep = {d['slug'] + '.html' for d in pub} | {'index.html'}
    for f in os.listdir(out):   # a page taken back to draft or deleted comes down too
        if f.endswith('.html') and f not in keep:
            os.remove(os.path.join(out, f)); print('removed', f)
    for d in pub:
        open(os.path.join(out, d['slug'] + '.html'), 'w', encoding='utf-8').write(page(d, False)); print('published', d['slug'])
    open(os.path.join(out, 'index.html'), 'w', encoding='utf-8').write(index_page(pub))


if __name__ == '__main__':
    main()
