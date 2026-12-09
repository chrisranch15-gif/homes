/* Counts a visit to this page (Activity tab in the Sheet). Each public page that doesn't already count its own visits loads this:
   <script src="/visits.js" data-page="retreat" defer></script>
   A personal link (?for=Jeri) is counted as "link for Jeri"; a shared one (?ref=Jeri) as "shared by Jeri". Never reads the #part of the address. */
(function () {
  try {
    var me = document.currentScript, page = me && me.getAttribute('data-page');
    if (!page || navigator.webdriver || location.hostname !== 'homes.ranchpnw.com') return;   // real visitors only: not our own browser tests
    var q = new URLSearchParams(location.search);   // never the #part: portal codes and sellers' names live there and stay in the browser
    var name = function (k) { var n = (q.get(k) || '').trim(); return /^[A-Za-z][A-Za-z' .-]{0,23}$/.test(n) ? n : ''; };
    var who = name('for'), ref = name('ref'), from = document.referrer ? new URL(document.referrer).hostname : '';
    var src = who ? 'link for ' + who : ref ? 'shared by ' + ref : (q.get('src') || (from !== location.hostname && from) || 'direct');
    var v = '';
    try { v = localStorage.getItem('rv') || ''; if (!v) { v = Math.random().toString(36).slice(2, 10); localStorage.setItem('rv', v); } } catch (e) { v = Math.random().toString(36).slice(2, 10); }
    fetch('https://script.google.com/macros/s/AKfycbz0ALnuwyuwKaRkr2sGS7N_TPJ3DIXYYRiLP7RiNlBvv5HfQMxfy82jS88ihRab7Duu/exec', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ type: 'visit', view: 'page', page: page, source: String(src).slice(0, 40), visitor: v }) }).catch(function () {});
  } catch (e) {}
})();
