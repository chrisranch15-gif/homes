/* Only published listing templates load this file. The GA4 stream uses page views only. */
(() => {
  const origin = 'https://homes.ranchpnw.com';
  const canonical = document.querySelector('link[rel="canonical"]');
  if (location.origin !== origin || !canonical || document.querySelector('meta[name="robots"][content*="noindex" i]')) return;
  const page = new URL(canonical.href);
  if (page.origin !== origin || !/^\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(page.pathname)) return;
  if (location.pathname.replace(/\.html$|\/$/, '') !== page.pathname) return;
  if (!['', '#story', '#photos', '#tour'].includes(location.hash)) return;

  // Never initialize Google on a personal link. Only fixed, public marketing codes qualify.
  const allowed = {
    utm_source: /^(postcard|direct_mail|newsletter|google|instagram|facebook|chatgpt)$/,
    utm_medium: /^(print|qr|direct_mail|email|organic|social|referral)$/,
    utm_campaign: /^(fox_island|gig_harbor|listing|open_house)(?:_20\d{2}_q[1-4])?$/
  };
  const campaign = {};
  for (const [key, value] of new URLSearchParams(location.search)) {
    if (!Object.hasOwn(allowed, key) || !allowed[key].test(value)) return;
    campaign[{utm_source: 'campaign_source', utm_medium: 'campaign_medium', utm_campaign: 'campaign_name'}[key]] = value;
  }

  // Known referral hosts keep source attribution. Drop paths, parameters, private hosts and fragments.
  const hosts = ['google.com', 'bing.com', 'duckduckgo.com', 'chatgpt.com', 'perplexity.ai',
    'facebook.com', 'instagram.com', 'myfoxisland.com', 'ranchpnw.com', 'homes.ranchpnw.com'];
  let referrer = '';
  if (document.referrer) {
    const host = new URL(document.referrer).hostname.replace(/^www\./, '');
    if (hosts.includes(host)) referrer = 'https://' + host + '/';
  }

  const id = 'G-J34G4H3MCH';
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  gtag('js', new Date());
  gtag('config', id, {
    page_location: origin + page.pathname,
    page_title: 'Listing ' + page.pathname.slice(1),
    page_referrer: referrer,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    ...campaign
  });
  const tag = document.createElement('script');
  tag.async = true;
  tag.referrerPolicy = 'no-referrer';
  tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + id;
  document.head.appendChild(tag);
})();
