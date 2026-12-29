// Staff Hello page (staff kit SK-1): lite mode before the first paint, so a phone on Save-Data or
// a slow connection never starts the animation (APR-3). Same test as BaseLayout.astro.
(function () {
  var c = navigator.connection;
  if (c && (c.saveData === true || c.effectiveType === 'slow-2g' || c.effectiveType === '2g'))
    document.documentElement.setAttribute('data-lite', '');
})();
