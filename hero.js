// The crowd that rises with the page, the film and the menu. No libraries, nothing is saved, nothing is sent.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // ---------------------------------------------------------------- the crowd at the foot of the window
  const swell = document.querySelector('.swell'), foot = document.querySelector('footer');
  let asked = false;
  const rise = () => {
    asked = false; if (!swell) return;
    const h = innerHeight, all = document.documentElement.scrollHeight - h, y = scrollY, tall = swell.offsetHeight;
    const up = clamp((y - h * .55) / Math.max(all - h * .9, 1), 0, 1), arrived = foot.getBoundingClientRect().top < h - tall * .45;
    swell.classList.toggle('home', arrived);      // at the end it stays there, over the footer
    if (arrived) { swell.style.setProperty('--foot', foot.offsetHeight - tall * .46 + 'px'); swell.style.setProperty('--t', '0px'); }
    else swell.style.setProperty('--t', y < h * .5 ? '110%' : 100 - (30 + up * 20) + '%');
    swell.style.setProperty('--x', (still.matches ? 0 : -y * .12) + 'px');
  };
  document.body.style.position = 'relative';
  const ask = () => { if (!asked) { asked = true; requestAnimationFrame(rise); } };
  if (swell) { addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); rise(); }

  // ---------------------------------------------------------------- the film: silent, and only while it is in sight. Whoever stops it, stops it for good
  const film = document.querySelector('.film video');
  if (film && !still.matches && !navigator.connection?.saveData) {
    let ours = false, theirs = false;
    film.addEventListener('pause', () => { if (!ours && !film.ended) theirs = true; ours = false; });
    film.addEventListener('play', () => { theirs = false; });
    new IntersectionObserver(e => {
      if (e[0].isIntersecting) { if (!theirs && film.paused) film.play().catch(() => {}); }
      else if (!film.paused) { ours = true; film.pause(); }
    }, { threshold: .35 }).observe(film);
  }

  // ---------------------------------------------------------------- the menu of languages
  const menu = document.querySelector('.tongues');
  if (menu) { addEventListener('click', e => { if (!menu.contains(e.target)) menu.open = false; }); addEventListener('keydown', e => { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.firstElementChild.focus(); } }); }
})();
