// Robots For All revamp: header shrink and the staircase trigger. No libraries.
(function () {
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Header: mini after 48 px of scroll
  document.querySelectorAll('.rfa-header:not([data-rfa-demo])').forEach(function (h) {
    var f = function () { h.classList.toggle('is-mini', window.scrollY > 48); };
    addEventListener('scroll', f, { passive: true }); f();
  });
  // Staircase: plays once when 40% in view; finished picture under reduce motion
  document.querySelectorAll('[data-rfa-stairs]').forEach(function (s) {
    if (reduce || !('IntersectionObserver' in window)) return;
    s.classList.add('is-waiting');
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.intersectionRatio >= .4) { s.classList.remove('is-waiting'); s.classList.add('is-playing'); io.disconnect(); } });
    }, { threshold: [.4] });
    io.observe(s);
  });
})();
