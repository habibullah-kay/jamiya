// Scroll-reveal animation (own code): every paragraph box rises from below
// and settles in under the box above it, as if merging into the stack.
(function () {
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Main paragraph boxes: the whole box rises a long way up into place.
  var mainSel = '.welcome,.admission,.demo-line,.section-title,.panel-card,' +
    '.year,.rules-title,footer,#notices>*';
  var items = Array.prototype.slice.call(document.querySelectorAll(mainSel));
  items.forEach(function (el) { el.classList.add('reveal'); });
  // Small boxes inside a main box: rise a shorter way, one after another,
  // so they merge into their parent box instead of appearing all at once.
  document.querySelectorAll('#sections .card,.month,.mini,.price div,.green-box')
    .forEach(function (el, i) {
      el.classList.add('reveal', 'reveal-sm');
      el.style.transitionDelay = ((i % 3) * 90) + 'ms';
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
        // Box is back below the screen (scrolled up): reset it so it
        // rises and merges again the next time it is scrolled into view.
        // Boxes already passed above the screen stay settled.
        e.target.classList.remove('in');
      }
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });
  items.forEach(function (el) { io.observe(el); });
})();
