/* New builds reach the phone by themselves. When the app opens or comes back to the front, and every 5 minutes,
   it asks version.json (never cached) for the current build; if it changed, the app reopens itself once at
   index.html?v=<build>, which loads every file fresh. It never reopens twice for the same build, so it can't loop.
   It also starts the offline helper (sw.js), so App Angel opens with no signal, from what it last saw.
   With each new build: change data-build and every ?v= in index.html, and version.json, all to the same value. */
(function () {
  'use strict';
  var BUILD = document.documentElement.getAttribute('data-build');
  function check() {
    fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      var v = d && d.build != null ? String(d.build) : '';
      if (!v || v === BUILD) return;
      var m = /[?&]v=([^&#]*)/.exec(location.search);
      if (m && decodeURIComponent(m[1]) === v) return;
      var q = location.search.replace(/^\?/, '').split('&').filter(function (p) { return p && !/^v=/.test(p); });
      q.push('v=' + encodeURIComponent(v));
      location.replace(location.pathname + '?' + q.join('&'));
    }).catch(function () {});
  }
  check();
  setInterval(check, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
})();
