/* The paint picker of the door film (section 01). Six swatches in a real radio group: picking one repaints the
   finished door with that color's own render (a soft edged pass across the stage, 230 ms, started in the frame of the
   click; an instant swap under reduced motion) and eases the page accent to match. In the film the picker shows on the last frame, held for most
   of a screen of scroll; scrolling back up passes the door back to the film's own color before the frames move
   again, and scrolling down again brings the picked color back. With reduced motion or without the film it sits in
   the page under the two stills and swaps the After picture.
   Reads the door film's config ("picker": dir, film color and own accent per palette, swatches). Asked for on the
   visitor's first move; a color's picture is fetched when the film nears its end or a swatch is pointed at, focused
   or picked, never before. Nothing is stored between visits.
   A color's picture lies over the film only while the film's last frame is the frame painted: film.js reports each
   new picture it paints (sec.__onShown), and a frame below the last takes the picture away in that same draw. */
(function () {
  'use strict';
  var W = window, D = document, H = D.documentElement, sec = D.getElementById('door');
  if (!sec || !W.matchMedia) return;
  var cfg; try { cfg = JSON.parse(sec.querySelector('script.film-config').textContent); } catch (e) { return; }
  var P = cfg.picker, stage = sec.querySelector('.film-stage'), pick = sec.querySelector('.door-pick'), home = pick && pick.parentNode;
  if (!P || !stage || !pick) return;
  var pal = H.getAttribute('data-palette') || 'a';
  var filmColor = (P.film && P.film[pal]) || 'red', own = (P.own && P.own[pal]) || 'red';
  var by = {}; P.swatches.forEach(function (s) { by[s.id] = s; });
  var btns = [].slice.call(pick.querySelectorAll('[role="radio"]')), nowEl = pick.querySelector('.door-now b'), after = sec.querySelector('.door-after');
  var RM = W.matchMedia('(prefers-reduced-motion: reduce)'), portMq = W.matchMedia(cfg.pick || '(max-aspect-ratio: 1/1)');
  var run = cfg.run || 3, hold = cfg.hold || 0;
  var current = filmColor;        /* the picked color */
  var shown = null;               /* the color whose picture lies over the film's last frame (null: the film itself) */
  var want = null, timer = 0, raf = 0, warmed = false, inZone = false, atEnd = false, placed = null, pics = {};
  var frame = 0, lastN = 0;       /* the frame the film painted last, and the number of its last frame */
  var WIPE = 230;                 /* ms, the same as the pass in the page's CSS (.door-paint.top.go) */

  function url(id, land) { return P.dir + id + (land || !portMq.matches ? '-land' : '-port') + '.webp'; }
  /* a color's picture, fetched once per shape and decoded before it is shown */
  function load(id, cb) {
    var u = url(id), p = pics[u];
    if (p && p.ok) { if (cb) cb(u); return; }
    if (!p) {
      p = pics[u] = { ok: false, wait: [], img: new Image() };
      p.img.onload = function () {
        var done = function () { p.ok = true; var w = p.wait; p.wait = []; w.forEach(function (f) { f(u); }); };
        if (p.img.decode) p.img.decode().then(done, done); else done();
      };
      p.img.onerror = function () { delete pics[u]; };
      p.img.src = u;
    }
    if (cb) p.wait.push(cb);
  }
  function warm() { if (warmed) return; warmed = true; P.swatches.forEach(function (s) { if (s.id !== filmColor) load(s.id); }); }
  function filmOn() { return !RM.matches && !sec.classList.contains('film-off') && H.classList.contains('js'); }

  /* the two picture layers over the canvas */
  var under = D.createElement('img'), top = D.createElement('img');
  [under, top].forEach(function (i) { i.className = 'door-paint'; i.alt = ''; i.setAttribute('aria-hidden', 'true'); i.decoding = 'sync'; });
  top.className += ' top';
  function settle() {                                  /* end a pass at once, in its final state */
    if (!timer) return;
    clearTimeout(timer); timer = 0;
    if (want === filmColor) { under.style.opacity = '0'; shown = null; }
    else { under.src = top.src; under.style.opacity = '1'; shown = want; }
    top.style.opacity = '0'; top.classList.remove('go');
  }
  function clear() { settle(); clearTimeout(timer); timer = 0; under.style.opacity = '0'; top.style.opacity = '0'; top.classList.remove('go'); shown = null; want = null; }
  /* pass the door to a color: its picture is revealed over what shows now */
  function passTo(id) {
    if ((shown || filmColor) === id && !timer) return;
    if (want === id && timer) return;
    settle();
    if ((shown || filmColor) === id) return;
    want = id;
    var b = btnOf(current), busy = setTimeout(function () { if (b) b.setAttribute('aria-busy', 'true'); }, 120);
    load(id, function (u) {
      clearTimeout(busy); btns.forEach(function (x) { x.removeAttribute('aria-busy'); });
      if (want !== id || !atEnd) return;
      top.classList.remove('go'); top.src = u; top.style.opacity = '1';
      void top.offsetWidth;
      top.classList.add('go');
      /* the pass ends on its own transition; the timer only stands in where that event never comes */
      timer = setTimeout(function () { timer = 1; settle(); }, RM.matches ? 0 : WIPE + 40);
    });
  }
  top.addEventListener('transitionend', function (e) { if (e.propertyName === '--wipe' && timer && top.classList.contains('go')) settle(); });
  /* film.js calls this in the draw that paints a new picture (n of N). Below the last frame only the film shows, from
     that very draw, so a picked color never lies over a film that is moving or still catching up with the scroll */
  sec.__onShown = function (n, N) {
    frame = n; lastN = N;
    if (n < N) { atEnd = false; if (shown || timer) clear(); }
    else onScroll();
  };

  /* where the film stands: the picker shows on the last frame once the scroll is a third into the hold */
  var geo = { st: 0, runPx: 1 };
  function measure() { geo.st = parseFloat(getComputedStyle(stage).top) || 0; geo.runPx = Math.max(1, sec.offsetHeight - stage.offsetHeight); }
  function tick() {
    raf = 0;
    if (!filmOn()) return;
    var p = (geo.st - sec.getBoundingClientRect().top) / geo.runPx, fp = p * (run + hold) / run;
    var h = hold ? (p - run / (run + hold)) / (hold / (run + hold)) : (fp >= 1 ? 1 : 0);
    if (fp > 0.8) warm();
    var was = inZone;
    inZone = inZone ? h >= 0.26 : h >= 0.34;
    if (inZone !== was) pick.classList.toggle('on', inZone);
    atEnd = fp >= 0.995 && frame > 0 && frame >= lastN;
    if (!atEnd) { if (shown || timer) clear(); return; }          /* the frames are moving: only the film shows */
    if (inZone) { if (current !== (shown || filmColor) || (timer && want !== current)) passTo(current); }
    else if (shown || (timer && want !== filmColor)) passTo(filmColor);   /* on the way back up: the film's own color first */
  }
  function onScroll() { if (!raf) raf = W.requestAnimationFrame(tick); }

  function btnOf(id) { for (var i = 0; i < btns.length; i++) if (btns[i].getAttribute('data-color') === id) return btns[i]; return null; }
  function mark(id) {
    btns.forEach(function (b) { var on = b.getAttribute('data-color') === id; b.setAttribute('aria-checked', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; });
    if (nowEl && nowEl.textContent !== by[id].name) nowEl.textContent = by[id].name;
  }
  /* the page accent follows the pick (it eases in the page's own CSS); the palette's own color takes the palette back */
  function accent(id) {
    var s = by[id], st = H.style;
    if (id === own) { ['--accent', '--accent-hover', '--accent-ink', '--accent-field'].forEach(function (k) { st.removeProperty(k); }); return; }
    st.setProperty('--accent', s.accent); st.setProperty('--accent-hover', s.hover); st.setProperty('--accent-ink', s.ink);
    /* on a light field the swatch's darker tone; on a deep field (cobalt, plum) the field's own ink */
    st.setProperty('--accent-field', pal === 'a' ? s.onLight : 'var(--field-ink)');
  }
  function choose(id) {
    if (!by[id]) return;
    current = id; mark(id); accent(id);
    if (filmOn()) { if (id !== filmColor) load(filmColor); if (atEnd) passTo(id); }
    else if (after) { after.src = url(id, true); after.alt = 'The same door after the repair, smooth and glossy, painted ' + by[id].name.toLowerCase(); }
  }

  /* the picker lives in the stage while the film runs, and in the page (under the stills) when it does not */
  function place() {
    var on = filmOn();
    if (on && pick.parentNode !== stage) { stage.appendChild(under); stage.appendChild(top); stage.appendChild(pick); }
    if (!on && pick.parentNode !== home) { clear(); pick.classList.remove('on'); inZone = false; atEnd = false; home.appendChild(pick); if (after && current !== filmColor) after.src = url(current, true); }
    measure(); onScroll();
    if (placed !== on) { placed = on; try { D.dispatchEvent(new CustomEvent('film:controls')); } catch (e) {} }
  }

  pick.addEventListener('click', function (e) { var b = e.target.closest ? e.target.closest('[role="radio"]') : null; if (b) choose(b.getAttribute('data-color')); });
  pick.addEventListener('keydown', function (e) {
    var i = btns.indexOf(D.activeElement), k = e.key, n = -1;
    if (i < 0) return;
    if (k === 'ArrowRight' || k === 'ArrowDown') n = (i + 1) % btns.length;
    else if (k === 'ArrowLeft' || k === 'ArrowUp') n = (i + btns.length - 1) % btns.length;
    else if (k === 'Home') n = 0; else if (k === 'End') n = btns.length - 1;
    if (n < 0) return;
    e.preventDefault(); btns[n].focus();                /* arrows move; Space or Enter picks (the button's own click) */
  });
  var hintT = 0;
  pick.addEventListener('pointerover', function (e) { var b = e.target.closest ? e.target.closest('[role="radio"]') : null; clearTimeout(hintT); if (b) hintT = setTimeout(warm, 120); });
  pick.addEventListener('focusin', warm);

  mark(filmColor);
  W.addEventListener('scroll', onScroll, { passive: true });
  W.addEventListener('resize', function () { measure(); onScroll(); });
  W.addEventListener('load', function () { measure(); onScroll(); });
  if (RM.addEventListener) RM.addEventListener('change', place);
  if (portMq.addEventListener) portMq.addEventListener('change', function () { clear(); measure(); onScroll(); });
  if ('MutationObserver' in W) new MutationObserver(place).observe(sec, { attributes: true, attributeFilter: ['class'] });
  if ('ResizeObserver' in W) new ResizeObserver(function () { measure(); onScroll(); }).observe(sec);
  place();
}());
