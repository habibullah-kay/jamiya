// Entrance intro (own code): three doors open one after another (CSS in
// css/home.css). Here we only lock scrolling while the doors open, let a
// tap skip straight in, and remove the overlay once it has faded out.
(function () {
  var intro = document.getElementById('doorIntro');
  if (!intro) return;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) { intro.remove(); return; }
  var root = document.documentElement;
  var prevOverflow = root.style.overflow;
  root.style.overflow = 'hidden';
  var done = false;
  function finish() {
    if (done) return;
    done = true;
    root.style.overflow = prevOverflow;
    intro.remove();
  }
  intro.addEventListener('click', finish);
  // CSS: last door finishes ~2.6s, overlay fade ends ~2.9s.
  setTimeout(finish, 2950);
})();

// Scroll-reveal animation (own code): very light — each box fades in with
// a tiny rise, noticeable only if you look for it; scrolling stays fast.
(function () {
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Main paragraph boxes: tiny rise + fade.
  var mainSel = '.intro,.welcome,.admission,.demo-line,.section-title,.panel-card,' +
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
  // Fast scroll: suppress the animation entirely while the page is moving
  // quickly, so boxes do not flicker/fade randomly mid-flick. They appear
  // settled at once; the light fade returns as soon as scrolling slows.
  var lastY = window.scrollY, lastT = performance.now(), fastTimer = 0;
  window.addEventListener('scroll', function () {
    var now = performance.now(), y = window.scrollY;
    var dt = now - lastT;
    if (dt > 0) {
      var speed = Math.abs(y - lastY) / dt; // px per ms
      if (speed > 1) { // faster than ~1000px/s: a flick, not reading pace
        document.documentElement.classList.add('fast-scroll');
        clearTimeout(fastTimer);
        fastTimer = setTimeout(function () {
          document.documentElement.classList.remove('fast-scroll');
        }, 160);
      }
    }
    lastY = y; lastT = now;
  }, { passive: true });
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) {
        e.target.classList.add('in');
      } else {
        // Box has left the screen (either direction): reset it so the
        // light fade plays again every time it is scrolled into view,
        // scrolling down or back up.
        e.target.classList.remove('in');
      }
    });
  }, { threshold: 0.02, rootMargin: '4% 0px 4% 0px' });
  items.forEach(function (el) { io.observe(el); });
})();
