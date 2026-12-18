// Offline test: no Google tag or lead endpoint is contacted.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const source = fs.readFileSync(path.join(root, 'listing-analytics.js'), 'utf8');
assert.equal(source, fs.readFileSync(path.join(root, 'source/public-site/listing-analytics.js'), 'utf8'));
const tag = '<script src="/listing-analytics.js"></script>';
const keys = fs.readdirSync(path.join(root, 'source/listings')).filter(f => f.endsWith('.json'));
for (const file of keys) {
  const key = path.basename(file, '.json');
  const listing = JSON.parse(fs.readFileSync(path.join(root, 'source/listings', file)));
  const html = fs.readFileSync(path.join(root, key + '.html'), 'utf8');
  assert.equal(html.includes(tag), Boolean(listing.mls), key);
}
for (const file of ['buyers.html', 'sellers.html', 'welcome.html']) {
  assert.ok(!fs.readFileSync(path.join(root, file), 'utf8').includes(tag), file);
}
assert.ok(fs.readFileSync(path.join(root, '19917.html'), 'utf8').includes(tag));

const home = 'https://homes.ranchpnw.com';
function visit(url, referrer = '', noindex = false) {
  const window = {};
  const loads = [];
  const document = {
    referrer,
    querySelector: selector => selector.startsWith('link') ? {href: home + '/19917'} : noindex,
    createElement: () => ({}),
    head: {appendChild: script => loads.push(script)}
  };
  vm.runInNewContext(source, {window, document, location: new URL(url), URL, URLSearchParams});
  assert.equal(loads.length, window.dataLayer ? 1 : 0);
  if (!loads.length) return null;
  assert.equal(loads[0].referrerPolicy, 'no-referrer');
  const config = window.dataLayer[1];
  assert.equal(config[0], 'config');
  assert.equal(config[1], 'G-J34G4H3MCH');
  assert.equal(loads[0].src, 'https://www.googletagmanager.com/gtag/js?id=' + config[1]);
  return config[2];
}
const clean = visit(home + '/19917.html?utm_source=postcard&utm_medium=qr&utm_campaign=fox_island_2027_q1#photos',
  'https://www.google.com/search?q=private-value');
assert.equal(clean.page_location, home + '/19917');
assert.equal(clean.page_referrer, 'https://google.com/');
assert.equal(clean.page_title, 'Listing 19917');
assert.equal(clean.campaign_source, 'postcard');
assert.equal(clean.campaign_medium, 'qr');
assert.equal(clean.campaign_name, 'fox_island_2027_q1');
assert.equal(visit(home + '/19917', 'https://private.example/private-value').page_referrer, '');
for (const suffix of ['/buyers', '/sellers', '/preview/example', '/19917?for=private-value',
  '/19917?utm_source=private-value', '/19917?utm_term=private-value', '/19917#seller', '/19917#hb-private']) {
  assert.equal(visit(home + suffix), null, suffix);
}
assert.equal(visit(home + '/19917', '', true), null);
assert.equal(visit('https://preview.example/19917'), null);
console.log('Public listing GA4 scope, private routes, campaign and referral handling passed.');
