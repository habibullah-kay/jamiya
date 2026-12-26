// Scroll-reveal animation (own code): very light — each box fades in with
// a tiny rise, noticeable only if you look for it; scrolling stays fast.
(function () {
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Main paragraph boxes: tiny rise + fade.
  var mainSel = '.welcome,.admission,.demo-line,.section-title,.panel-card,' +
    '.year,.rules-title,footer,#notices>*';
  var items = Array.prototype.slice.call(document.querySelectorAll(mainSel));
  items.forEach(function (el) { el.classList.add('reveal'); });
  // Small boxes inside a main box: even tinier rise, almost no stagger.
  document.querySelectorAll('#sections .card,.month,.mini,.price div,.green-box')
    .forEach(function (el, i) {
      el.classList.add('reveal', 'reveal-sm');
      el.style.transitionDelay = ((i % 3) * 15) + 'ms';
      items.push(el);
    });
  if (reduced || !('IntersectionObserver' in window)) {
    items.forEach(function (el) { el.classList.add('in'); });
    return;
  }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) {
        e.target.classList.add('in');
      } else if (e.boundingClientRect.top > window.innerHeight) {
        // Box is back below the screen (scrolled up): reset it so the
        // light fade plays again next time it is scrolled into view.
        // Boxes already passed above the screen stay settled.
        e.target.classList.remove('in');
      }
    });
  }, { threshold: 0.02, rootMargin: '0px 0px 4% 0px' });
  items.forEach(function (el) { io.observe(el); });
})();
