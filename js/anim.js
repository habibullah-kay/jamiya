// Scroll-reveal animation (own code): fade + rise when a block enters view.
(function () {
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var sel = '.welcome,.admission,.section-title,.panel-card,.year,.rules-title,footer';
  var items = Array.prototype.slice.call(document.querySelectorAll(sel));
  // Stagger cards inside grids a little.
  document.querySelectorAll('#sections .card,.month,.mini,.price div').forEach(function (el, i) {
    el.classList.add('reveal');
    el.style.transitionDelay = ((i % 3) * 70) + 'ms';
    items.push(el);
  });
  items.forEach(function (el) { el.classList.add('reveal'); });
  if (reduced || !('IntersectionObserver' in window)) {
    items.forEach(function (el) { el.classList.add('in'); });
    return;
  }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -24px 0px' });
  items.forEach(function (el) { io.observe(el); });
})();
