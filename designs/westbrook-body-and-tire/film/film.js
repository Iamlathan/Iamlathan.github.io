/* Scroll film: a frame sequence drawn on a canvas inside a pinned stage, played by the page scroll.
   Each <div class="film" data-film> holds a <script type="application/json" class="film-config"> with its settings
   (format in the notes at the end of this file). The same file serves every page; only the config changes. */
(function () {
  'use strict';
  var W = window, D = document;
  var nodes = [].slice.call(D.querySelectorAll('[data-film]'));
  if (!nodes.length) return;
  var RM = W.matchMedia ? W.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function pad(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }
  function el(tag, cls, parent) { var e = D.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; }
  function off(list) { list.forEach(function (f) { f.classList.add('film-off'); }); }
  /* tells the page that the film has added buttons (the bars that step aside watch every control) */
  function controls() { try { D.dispatchEvent(new CustomEvent('film:controls')); } catch (e) {} }

  var films = [];
  nodes.forEach(function (sec) {
    var c = sec.querySelector('script.film-config'), cfg;
    try { cfg = JSON.parse(c.textContent); } catch (e) { sec.classList.add('film-off'); return; }
    /* bases (optional): the film's folder per palette (the data-palette on <html>, "a" when there is none) */
    var pal = D.documentElement.getAttribute('data-palette') || 'a';
    if (cfg.bases && cfg.bases[pal]) cfg.base = cfg.bases[pal];
    /* stagesFrom (optional): the stage names and lines are read from a list in the page (li > b + span), so the
       words live once, in the HTML that also shows with scripts off: the number is the kicker, the name the stage
       line, the sentence a note under it */
    if (cfg.stagesFrom && cfg.stages) {
      var lis = sec.querySelectorAll(cfg.stagesFrom + ' li');
      cfg.stages.forEach(function (s, i) {
        var li = lis[i], b = li && li.querySelector('b'), sp = li && li.querySelector('span');
        if (!li) return;
        s.kicker = pad(i + 1, 2); s.line = b ? b.textContent : ''; s.note = sp ? sp.textContent : '';
      });
    }
    films.push({ sec: sec, cfg: cfg });
  });
  if (!films.length) return;

  /* a still for reduced motion (optional): built once, shown by CSS only under reduced motion */
  films.forEach(function (f) { if (f.cfg.reduced && f.cfg.reduced.still) buildStill(f); });
  function buildStill(f) {
    var r = f.cfg.reduced, base = f.cfg.base || '', fig = el('figure', 'film-still');
    var box = el('div', 'film-still-in ' + (f.cfg.linesWrap || ''), fig);
    var pic = el('picture', '', box), s = el('source', '', pic), img = el('img', '', pic);
    s.media = f.cfg.pick; s.srcset = base + r.still.port; img.src = base + r.still.land;
    if (r.w) { img.width = r.w; img.height = r.h; }
    img.alt = r.alt || ''; img.loading = 'lazy'; img.decoding = 'async';
    if (r.list && f.cfg.labels) {
      var ol = el('ol', 'film-still-list', box);
      f.cfg.labels.forEach(function (L) {
        var li = el('li', '', ol), b;
        if (f.cfg.cards) { b = el('button', 'pick-name', li); b.type = 'button'; b.setAttribute('data-part', L.key); b.setAttribute('aria-expanded', 'false'); }
        else b = el('b', '', li);
        b.textContent = L.name; el('span', '', li).textContent = L.fact;
      });
    }
    f.sec.appendChild(fig);
    if (f.cfg.cards) controls();
  }

  /* libraries load only when the film can play */
  function loadLibs(list, done) {
    var i = 0;
    (function next() {
      if (i >= list.length) return done(true);
      var s = D.createElement('script'); s.src = list[i++]; s.async = false;
      /* a library that fails to download is tried once more before the film gives up and the poster stays */
      var src = list[i - 1], tries = 0;
      s.onload = next;
      s.onerror = function () { if (tries++) return done(false); var r = D.createElement('script'); r.src = src; r.async = false; r.onload = next; r.onerror = function () { done(false); }; D.head.appendChild(r); };
      D.head.appendChild(s);
    }());
  }

  /* two small workers decode frame files into bitmaps and hand them over, so decoding never runs on the page's
     thread (Safari decodes createImageBitmap on the calling thread). Without workers, or if a worker cannot make
     bitmaps, frames are decoded on the page's thread instead. */
  /* WebKit (Safari, and every browser on an iPhone) takes another path: each frame is an image element drawn straight
     from its file, as an image element engine does. There, making bitmaps ahead floods the renderer during a fast flick
     (frame gaps, then the picture holds and jumps), while drawing an image element costs a few ms of the page's thread
     per new frame and keeps 60 fps. Picked by two features only WebKit has. */
  var imgPath = 'GestureEvent' in W || !!(W.CSS && CSS.supports && CSS.supports('font', '-apple-system-body'));
  var decWorkers = null, decTried = false, decId = 0, decWait = {};
  var DEC_SRC = 'onmessage=function(e){var i=e.data.i;if(typeof createImageBitmap!=="function"){postMessage({i:i,err:"none"});return;}' +
    'createImageBitmap(e.data.b).then(function(bm){postMessage({i:i,bm:bm},[bm]);},function(){postMessage({i:i,err:"decode"});});};';
  function decoder() {
    if (!decTried) {
      decTried = true;
      try {
        var u = URL.createObjectURL(new Blob([DEC_SRC], { type: 'text/javascript' }));
        decWorkers = [new Worker(u), new Worker(u)];
        decWorkers.forEach(function (w) {
          w.onmessage = function (e) {
            var d = e.data, cb = decWait[d.i]; delete decWait[d.i];
            if (d.err === 'none') stopDecoder();
            if (cb) cb(d); else if (d.bm) d.bm.close();
          };
          w.onerror = function () { stopDecoder(); };
        });
      } catch (e) { stopDecoder(); }
    }
    return decWorkers ? decWorkers[decId % decWorkers.length] : null;
  }
  /* stop the workers; anything still waiting is decoded on the page's thread */
  function stopDecoder() {
    if (decWorkers) decWorkers.forEach(function (w) { w.terminate(); });
    decWorkers = null;
    var w = decWait; decWait = {};
    Object.keys(w).forEach(function (k) { w[k]({ err: 'none' }); });
  }

  /* frame files wait for the visitor's first move (pointer, touch, wheel, key or scroll); with no move they start
     idleMs (6 s) after the page's own load, and at once when the page loads already scrolled. Until then only the
     poster (frame 1) is on the wire, so the first screen never competes with 330 frame downloads. */
  var armed = false, armList = [], ARM_EV = ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'keydown', 'scroll'], ARM_OPT = { passive: true, capture: true };
  function arm() {
    if (armed) return;
    armed = true;
    ARM_EV.forEach(function (ev) { W.removeEventListener(ev, arm, ARM_OPT); });
    var l = armList; armList = [];
    l.forEach(function (fn) { fn(); });
  }
  function scrolled() { return (W.pageYOffset || D.documentElement.scrollTop || 0) > 0; }
  ARM_EV.forEach(function (ev) { W.addEventListener(ev, arm, ARM_OPT); });
  function armAfterLoad() { if (scrolled()) arm(); else setTimeout(arm, (films[0] && films[0].cfg.idleMs) || 6000); }
  /* the page's loader sets __filmGo when it asks for this file on the visitor's first move or at its idle point */
  if (W.__filmGo || scrolled()) arm();
  if (D.readyState === 'complete') armAfterLoad(); else W.addEventListener('load', armAfterLoad, { once: true });

  var lenis = null, started = false;
  /* the page's loader sets __filmHold while the page scrolls smoothly to an anchor: the scroll library starting then
     would stop that scroll where it is, so the film waits for it to end */
  function whenStill(fn) { (function wait() { if (W.__filmHold) setTimeout(wait, 100); else fn(); })(); }
  function startAll() {
    if (started || RM.matches) return;
    if (W.__filmHold) { whenStill(startAll); return; }
    started = true;
    var c0 = films[0].cfg, base = c0.base || '';
    loadLibs((c0.libs || []).map(function (p) { return base + p; }), function (ok) { whenStill(function () {
      if (!ok || !W.gsap || !W.ScrollTrigger) { off(films.map(function (f) { return f.sec; })); return; }
      gsap.registerPlugin(ScrollTrigger);
      if (W.Lenis && c0.smooth) {
        lenis = new Lenis({ lerp: c0.smooth, smoothWheel: true, syncTouch: false, autoRaf: false });
        lenis.on('scroll', ScrollTrigger.update);
        gsap.ticker.add(function (t) { if (lenis) lenis.raf(t * 1000); });
        gsap.ticker.lagSmoothing(0);
        /* lets the page end a smooth scroll where it is (a picked part does, so its card is not closed by the glide) */
        W.__filmRest = function () { if (lenis) lenis.scrollTo(W.pageYOffset || 0, { immediate: true, force: true }); };
      }
      films.forEach(function (f) { f.film = new Film(f.sec, f.cfg); });
    }); });
  }
  function stopAll() {
    films.forEach(function (f) { if (f.film) { f.film.destroy(); f.film = null; } });
    if (lenis) { lenis.destroy(); lenis = null; }
    if (decWorkers) decWorkers.forEach(function (w) { w.terminate(); }); decWorkers = null; decTried = false; decWait = {};
    started = false;
  }
  if (RM.addEventListener) RM.addEventListener('change', function () { if (RM.matches) stopAll(); else startAll(); });
  startAll();

  function Film(sec, cfg) {
    var self = this, base = cfg.base || '';
    var stage = sec.querySelector('.film-stage'), posterImg = stage.querySelector('.film-poster img');
    var pickMq = W.matchMedia(cfg.pick || '(max-aspect-ratio: 1/1)');
    var story = cfg.sets[cfg.story || 'land'], storyN = story.frames;
    var run = cfg.run || 3, hold = cfg.hold || 0, endFade = cfg.endFade || 0, tau = cfg.catchUp || 0.09;
    sec.style.setProperty('--film-run', String(run + hold));

    var canvas = el('canvas', 'film-canvas'); canvas.setAttribute('aria-hidden', 'true');
    /* the canvas stays hidden while it would only show frame 1 drawn from the poster: the poster img is that same
       picture, and a browser scales an img slightly differently from a canvas, so taking over at once would change
       pixels on a first screen that should stand still. It shows for every other frame (see draw). */
    var held = true; canvas.style.visibility = 'hidden';
    stage.insertBefore(canvas, posterImg.closest('picture').nextSibling);
    var ctx = canvas.getContext('2d', { alpha: true });

    /* stage lines */
    var lines = null, lineEls = [], factEl = null;
    if (cfg.stages && cfg.stages.length || cfg.labels) {
      lines = el('div', 'film-lines', stage);
      var inner = el('div', 'film-in ' + (cfg.linesWrap || ''), lines);
      (cfg.stages || []).forEach(function (s) {
        var p = el('p', 'film-line', inner);
        if (s.kicker) el('span', 'film-kick', p).textContent = s.kicker;
        if (s.line) el('span', 'film-say', p).textContent = s.line;
        if (s.note) el('span', 'film-note', p).textContent = s.note;
        lineEls.push({ el: p, from: s.from, to: s.to === 'end' ? Infinity : s.to });
      });
      /* the phone fact line sits under the stage line, outside the stack of stage lines */
      if (cfg.labels && !cfg.dotsOnly) { factEl = el('p', 'film-fact ' + (cfg.linesWrap || ''), lines); factEl.setAttribute('aria-hidden', 'true'); }
    }
    var clearEls = [].concat(cfg.clearOf || []).map(function (q) { return D.querySelector(q); }).filter(Boolean);
    /* the box the visible stage line takes (its text), not the full width row */
    function lineBox(on) {
      if (!on) return null;
      var r = on.getBoundingClientRect(), f = factEl && factEl.classList.contains('on') ? factEl.getBoundingClientRect() : null;
      return f ? { top: Math.min(r.top, f.top), bottom: Math.max(r.bottom, f.bottom) } : r;
    }
    var bar = el('div', 'film-bar', stage); bar.setAttribute('aria-hidden', 'true'); var barFill = el('i', '', bar);

    /* labels (optional) */
    var labels = [], anchors = null, srList = null;
    if (cfg.labels && cfg.labels.length) {
      var layer = el('div', 'film-labels', stage), cards = !!cfg.cards;
      if (!cards) layer.setAttribute('aria-hidden', 'true');
      cfg.labels.forEach(function (L) {
        var w = el('div', 'film-label', layer), lead = el('i', 'film-lead', w), dot = el('i', 'film-dot', w), tag = el(cards ? 'button' : 'div', 'film-tag', w);
        var b = el('b', '', tag), n = el('span', '', b); n.textContent = L.n; b.appendChild(D.createTextNode(L.name));
        el('em', '', tag).textContent = L.fact;
        if (cards) {
          tag.type = 'button'; tag.setAttribute('data-part', L.key); dot.setAttribute('data-part', L.key);
          tag.setAttribute('aria-label', L.name + ', show details'); tag.setAttribute('aria-expanded', 'false');
          lead.setAttribute('aria-hidden', 'true'); dot.setAttribute('aria-hidden', 'true');
        }
        labels.push({ cfg: L, el: w, lead: lead, dot: dot, tag: tag, tw: 0, th: 0, on: false });
      });
      if (cards) controls();
      /* dotsOnly: the labels are marks on the picture only (their tags are hidden by the page), nothing is listed */
      if (!cfg.dotsOnly) {
        srList = el('ol', 'vh', stage);
        cfg.labels.forEach(function (L) { el('li', '', srList).textContent = L.name + ': ' + L.fact; });
      }
      /* the label points: tried twice, labels stay hidden without them */
      var getAnchors = function (left) { fetch(base + cfg.anchors).then(function (r) { if (!r.ok) throw r; return r.json(); }).then(function (j) { anchors = j; dirty = true; }).catch(function () { if (left) setTimeout(function () { getAnchors(left - 1); }, 800); }); };
      if (cfg.anchors) getAnchors(1);
    }

    /* frames. Only sharp frames are shown (the low quality set is not used): the poster is frame 1 and is on screen first.
       Each frame file is downloaded once and kept (the encoded file is small). It is decoded off the main thread
       (createImageBitmap) only while it sits in a window around the current frame, nearest first and more in the
       scroll direction; bitmaps that fall far outside the window are released, so phones keep a sane amount of memory.
       In WebKit (imgPath) each frame is an image element instead, ready to draw once it has loaded; it is decoded
       when it is drawn, and the engine keeps no decoded window.
       Frame states: 0 not asked, 1 downloading, 2 file kept, 3 decoding, 4 ready to draw, -1 given up. */
    var setName, set, N, F = [], gen = 0, busy = 0, decoding = 0, cur = 1, dc = 1, dir = 1, ahead = 24, behind = 12, posterOk = false;
    var lastPainted = 0, lastBlend = 0, lastT = -1, lastFit = '', fresh = false;
    var canBitmap = typeof W.createImageBitmap === 'function', SLACK = 4;
    function url(n) { return base + (n === 1 && set.poster ? set.poster : set.sharp.replace('{n}', pad(n, set.pad || 3))); }
    function release(im) { if (!im) return; if (im.close) im.close(); if (im.__u) URL.revokeObjectURL(im.__u); }
    function releaseAll() { for (var n = 1; n < F.length; n++) if (F[n] && F[n].bmp) { release(F[n].bmp); F[n].bmp = null; } }
    function chooseSet() {
      var name = pickMq.matches ? 'port' : 'land';
      if (!cfg.sets[name]) name = 'land';
      if (name === setName) return;
      setName = name; set = cfg.sets[name]; N = set.frames; gen++;
      releaseAll(); F = [null]; busy = 0; decoding = 0; lastPainted = 0; lastFit = ''; cur = dc = 1;
      for (var n = 1; n <= N; n++) F.push({ s: 0 });
      /* the decoded window: at most decodeMB of bitmaps (default 400 on the laptop set, 200 on the phone set), counting
         the release slack on both sides; 60% of the window lies ahead in the scroll direction */
      var per = set.w * set.h * 4, total = clamp(Math.floor((cfg.decodeMB || (name === 'port' ? 200 : 400)) * 1048576 / per), 12 + 2 * SLACK, 120) - 2 * SLACK;
      ahead = Math.round(total * 0.6); behind = total - ahead;
      sec.style.setProperty('--film-fx', (set.focus ? set.focus[0] * 100 : 50) + '%');
      sec.style.setProperty('--film-fy', (set.focus ? set.focus[1] * 100 : 50) + '%');
      /* the poster in the page is frame 1 when it shows this set's poster; otherwise frame 1 is downloaded like the rest */
      var src = posterImg.currentSrc || posterImg.src || '';
      posterOk = !!(set.poster && src.indexOf(set.poster) > -1);
      if (posterOk) {
        F[1].s = 5; posterImg.__n = 1;
        if (!(posterImg.complete && posterImg.naturalWidth)) { var g = gen; posterImg.addEventListener('load', function () { if (g === gen) fresh = true; }, { once: true }); }
      }
      pump(); dirty = true;
    }
    function ready(n) { var f = F[n]; return !!f && (f.s === 4 || (f.s === 5 && posterImg.complete && posterImg.naturalWidth > 0)); }
    function imgOf(n) { return F[n].s === 4 ? F[n].bmp : posterImg; }
    /* distance from frame c (downloads: the scroll spot; decodes: the frame being drawn), counted double behind the
       scroll direction */
    function score(n, c) { var d = (n - c) * dir; return d >= 0 ? d : -2 * d; }
    function inWin(n, m) { var d = (n - dc) * dir; return d <= ahead + m && d >= -(behind + m); }
    function decodeBlob(bl) {
      var w = decoder();
      if (w) return new Promise(function (ok, no) {
        var i = ++decId;
        decWait[i] = function (d) {
          if (d.bm) return ok(d.bm);
          if (d.err === 'decode') return no();
          decodeHere(bl).then(ok, no);   /* the worker cannot make bitmaps here: decode on this thread */
        };
        w.postMessage({ i: i, b: bl });
      });
      return decodeHere(bl);
    }
    function decodeHere(bl) {
      if (canBitmap) return W.createImageBitmap(bl);
      return new Promise(function (ok, no) {   /* older browsers: an image from the kept file, decoded before use */
        var im = new Image(), u = URL.createObjectURL(bl); im.__u = u;
        im.onload = function () { if (im.decode) im.decode().then(function () { ok(im); }, function () { ok(im); }); else ok(im); };
        im.onerror = function () { URL.revokeObjectURL(u); no(); };
        im.src = u;
      });
    }
    /* the sharp frames wait for the page's own load so they never hold it up, and for the visitor's first move (arm) */
    var pageLoaded = D.readyState === 'complete';
    if (!pageLoaded) W.addEventListener('load', function () { pageLoaded = true; pump(); }, { once: true });
    if (!armed) armList.push(function () { pump(); });
    /* near (optional, in screens): a film further down the page asks for no frame until the visitor is within that
       many screen heights of it; without it the film is near from the start, as a film at the top of the page is */
    var near = !(cfg.near > 0 && 'IntersectionObserver' in W), nearIo = null;
    if (!near) {
      nearIo = new IntersectionObserver(function (es) {
        if (!es[es.length - 1].isIntersecting) return;
        near = true; nearIo.disconnect(); nearIo = null; pump();
      }, { rootMargin: Math.round(cfg.near * 100) + '% 0px' });
      nearIo.observe(sec);
    }
    function retryLater(f, g) {
      /* a dropped download (or a file that will not decode) is tried again after 0.6 s and once more after 2 s */
      var k = f.retry || 0;
      if (k >= 2) { f.s = -1; return; }
      f.retry = k + 1; f.s = 1;
      setTimeout(function () { if (g === gen && f.s === 1) { f.s = 0; pump(); } }, k ? 2000 : 600);
    }
    function pump() {
      if (!pageLoaded || !armed || !set || !near) return;
      var g = gen, n, best, bs, sc;
      while (busy < (cfg.parallel || 6)) {
        best = 0; bs = Infinity;
        for (n = 1; n <= N; n++) if (F[n].s === 0 && (sc = score(n, cur)) < bs) { bs = sc; best = n; }
        if (!best) break;
        (function (n, f) {
          f.s = 1; busy++;
          if (imgPath) {
            var im = new Image();
            im.onload = function () { if (g !== gen) return; busy--; im.__n = n; f.bmp = im; f.s = 4; fresh = true; pump(); };
            im.onerror = function () { if (g !== gen) return; busy--; retryLater(f, g); pump(); };
            im.src = url(n);
            return;
          }
          fetch(url(n)).then(function (r) { if (!r.ok) throw r; return r.blob(); }).then(function (bl) {
            if (g !== gen) return;
            busy--; f.blob = bl; f.s = 2; pump();
          }, function () {
            if (g !== gen) return;
            busy--; retryLater(f, g); pump();
          });
        }(best, F[best]));
      }
      decodeMore();
    }
    function decodeMore() {
      var g = gen, n, best, bs, sc;
      if (imgPath) return;   /* image elements: nothing to decode ahead, nothing to release */
      /* near: the downloaded frame nearest the wanted one on the way back to the frame on screen, the one pick() shows
         once it is decoded. On a slow connection frames arrive after the window has moved past them; near is decoded
         first even then, and decoded frames on that way are kept until the picture moves past them, so the picture
         follows the frames as they arrive. */
      var near = 0, p = lastPainted, k, st;
      if (p && p !== dc) { st = p > dc ? 1 : -1; for (k = dc; k !== p; k += st) if (F[k].s >= 2) { near = k; break; } }
      while (decoding < (cfg.decodes || 4)) {
        best = 0; bs = Infinity;
        if (near && F[near].s === 2) best = near;
        else for (n = 1; n <= N; n++) if (F[n].s === 2 && inWin(n, 0) && (sc = score(n, dc)) < bs) { bs = sc; best = n; }
        if (!best) break;
        (function (n, f) {
          f.s = 3; decoding++;
          decodeBlob(f.blob).then(function (bm) {
            if (g !== gen) { release(bm); return; }
            /* the frame number and file name ride along on the bitmap, for testing */
            decoding--; bm.__n = n; if (canBitmap) bm.src = url(n); f.bmp = bm; f.s = 4; fresh = true; decodeMore();
          }, function () {
            if (g !== gen) return;
            decoding--; f.blob = null; retryLater(f, g); pump();
          });
        }(best, F[best]));
      }
      /* release bitmaps outside the window plus a few frames of slack, never the frame on screen or one on the way to it */
      var lo = p ? Math.min(p, dc) : 0, hi = p ? Math.max(p, dc) : -1;
      for (n = 1; n <= N; n++) if (F[n].s === 4 && n !== lastPainted && n !== lastBlend && (n < lo || n > hi) && !inWin(n, SLACK)) { release(F[n].bmp); F[n].bmp = null; F[n].s = 2; }
    }
    /* the frame to draw for frame n: n itself when it is ready, otherwise the nearest ready frame between n and the frame
       on screen, so the picture never runs past where it should be and steps back */
    function pick(n) {
      n = clamp(n, 1, N);
      if (ready(n)) return n;
      var p = lastPainted, d, a, b;
      if (p && ready(p)) {
        var s = p > n ? 1 : -1;
        for (d = 1; d <= Math.abs(p - n); d++) if (ready(n + s * d)) return n + s * d;
        return p;
      }
      for (d = 1; d < N; d++) { a = n - d; b = n + d; if (a >= 1 && ready(a)) return a; if (b <= N && ready(b)) return b; }
      return 0;
    }

    /* layout */
    var cw = 0, ch = 0, dpr = 1, runPx = 1, fit = { x: 0, y: 0, w: 0, h: 0 }, narrow = false, pw = 0, ph = 0;
    function sizes() {
      cw = stage.clientWidth; ch = stage.clientHeight;
      dpr = Math.min(W.devicePixelRatio || 1, cfg.dpr || 2);
      /* the canvas itself is resized in the next animation frame, right before it is drawn, so it never shows empty */
      pw = Math.round(cw * dpr); ph = Math.round(ch * dpr);
      runPx = Math.max(1, sec.offsetHeight - stage.offsetHeight);
      /* narrow: a small stage, or a set the config treats as narrow (the portrait frames on a tablet) */
      narrow = cw < (cfg.narrow || 640) || (cfg.narrowSets || []).indexOf(setName) > -1;
      sec.classList.toggle('is-narrow', narrow);
      /* on a short phone stage the tags shrink to their numbers; the bottom panel carries the name and the fact */
      sec.classList.toggle('is-short', narrow && ch < (cfg.short || 720));
      labels.forEach(function (L) { L.tw = L.tag.offsetWidth; L.th = L.tag.offsetHeight; });
      placePoster();
      dirty = true;
    }
    /* with a safe box or a width fit, the poster img takes the same box as the canvas, so nothing jumps when the canvas takes over */
    function placePoster() {
      if (!set || !(set.safe || set.fit === 'width') || !cw) { posterImg.style.cssText = ''; return; }
      cover();
      /* when the page's own CSS already shows the frame in this box (a plain cover, or the page's rule for the box),
         the img is left alone: restyling it counts as a layout shift even when the picture stays where it was */
      posterImg.style.cssText = '';
      var sr = stage.getBoundingClientRect(), ir = posterImg.getBoundingClientRect(), of = getComputedStyle(posterImg).objectFit;
      var k = of === 'cover' ? Math.max(ir.width / set.w, ir.height / set.h) : of === 'contain' ? Math.min(ir.width / set.w, ir.height / set.h) : 0;
      var sw = k ? set.w * k : ir.width, sh = k ? set.h * k : ir.height, fx = set.focus ? set.focus[0] : 0.5, fy = set.focus ? set.focus[1] : 0.5;
      var sx = ir.left - sr.left + (ir.width - sw) * fx, sy = ir.top - sr.top + (ir.height - sh) * fy;
      if (Math.abs(sx - fit.x) < 0.5 && Math.abs(sy - fit.y) < 0.5 && Math.abs(sw - fit.w) < 0.5 && Math.abs(sh - fit.h) < 0.5) return;
      posterImg.style.cssText = 'object-fit:fill;right:auto;bottom:auto;left:' + fit.x.toFixed(1) + 'px;top:' + fit.y.toFixed(1) + 'px;width:' + fit.w.toFixed(1) + 'px;height:' + fit.h.toFixed(1) + 'px';
    }
    function cover() {
      /* "cover" fills the stage; "width" fits the width: on a stage taller than the frame it leaves bands above and
         below (for frames whose top and bottom rows are the stage color), on a wider stage it crops like cover */
      var s = set.fit === 'width' ? cw / set.w : Math.max(cw / set.w, ch / set.h);
      var fx = set.focus ? set.focus[0] : 0.5, fy = set.focus ? set.focus[1] : 0.5;
      fit.w = set.w * s; fit.h = set.h * s; fit.x = (cw - fit.w) * fx; fit.y = (ch - fit.h) * fy;
      /* safe box: from the frames in safe.ease on, the scale may shrink so the box (0..1 of the frame) stays whole
         on stages narrower than the frame; the change runs across safe.ease so it can sit in a dark or quiet stretch */
      var sf = set.safe;
      if (!sf) return;
      var u = sf.ease ? clamp((drawn - sf.ease[0]) / Math.max(1, sf.ease[1] - sf.ease[0]), 0, 1) : 1;
      u = u * u * (3 - 2 * u);
      var b = sf.box, s2 = Math.min(s, cw / ((b[2] - b[0]) * set.w), ch / ((b[3] - b[1]) * set.h));
      if (u <= 0 || s2 >= s) return;
      var ss = lerp(s, s2, u), w2 = set.w * ss, h2 = set.h * ss, cx = (b[0] + b[2]) / 2;
      var x2 = lerp(fit.x + cx * fit.w, cw / 2, u) - cx * w2, y2 = (ch - h2) * fy;
      /* move the frame up or down only as far as needed to bring the box inside the stage */
      var bt = y2 + b[1] * h2, bb = y2 + b[3] * h2;
      if (bt < 0) y2 -= bt; else if (bb > ch) y2 -= bb - ch;
      if (w2 >= cw) x2 = clamp(x2, cw - w2, 0);
      if (h2 >= ch) y2 = clamp(y2, ch - h2, 0);
      fit.w = w2; fit.h = h2; fit.x = x2; fit.y = y2;
    }
    /* one frame into the fit box; with band "mirror" the strips above and below are the frame's own edge, mirrored */
    function paint(im, alpha) {
      ctx.globalAlpha = alpha;
      ctx.drawImage(im, fit.x, fit.y, fit.w, fit.h);
      if (set.band !== 'mirror') return;
      var nw = im.naturalWidth || im.width || set.w, nh = im.naturalHeight || im.height || set.h, k = nh / fit.h, top = fit.y, bot = ch - fit.y - fit.h;
      if (top > 0.5) { ctx.save(); ctx.translate(0, fit.y); ctx.scale(1, -1); ctx.drawImage(im, 0, 0, nw, Math.min(nh, top * k), fit.x, 0, fit.w, top); ctx.restore(); }
      if (bot > 0.5) { var sh = Math.min(nh, bot * k); ctx.save(); ctx.translate(0, fit.y + fit.h); ctx.scale(1, -1); ctx.drawImage(im, 0, nh - sh, nw, sh, fit.x, -bot, fit.w, bot); ctx.restore(); }
      /* at the sides (a safe box can leave the frame narrower than the stage) the frame's edge column is stretched:
         frames that darken toward their edges would show a fold line with a mirror */
      var lft = fit.x, rgt = cw - fit.x - fit.w, ec = Math.max(1, Math.round(nw / 450));
      if (lft > 0.5) ctx.drawImage(im, 0, 0, ec, nh, 0, fit.y, lft + 0.5, fit.h);
      if (rgt > 0.5) ctx.drawImage(im, nw - ec, 0, ec, nh, fit.x + fit.w - 0.5, fit.y, rgt + 0.5, fit.h);
    }

    /* drawing */
    var prog = { p: 0 }, target = 1, drawn = 1, shown = 1, last = -1, lastP = -1, dirty = true, visible = true, first = true, lastTarget = -1, movedAt = 0, prevTarget = 1, free = false;
    /* draws only inside the animation frame (tick), and only when the frame, the blend or the fit box changes;
       returns true when it painted */
    function draw(force) {
      /* with blend off the nearest whole frame shows; with blend on two neighbours mix only while the frame is moving
         (at rest drawn is a whole frame, see tick), so a still picture is never two frames laid over each other */
      var blend = cfg.blend !== false, i = blend ? Math.floor(drawn) : Math.round(drawn), t = blend ? drawn - i : 0;
      var want = clamp(i, 1, N);
      var n = pick(want);
      if (!n) return false;
      /* the blend partner only when the wanted frame itself and the next one are both ready */
      var m = blend && n === want && t > 0.004 && want < N && ready(want + 1) ? want + 1 : 0;
      if (!m) t = 0;
      cover();
      var fk = fit.x.toFixed(2) + ',' + fit.y.toFixed(2) + ',' + fit.w.toFixed(2) + ',' + fit.h.toFixed(2);
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; force = true; }
      if (!force && n === lastPainted && m === lastBlend && Math.abs(t - lastT) < 0.002 && fk === lastFit) return false;
      lastPainted = n; lastBlend = m; lastT = t; lastFit = fk;
      shown = blend && n === want ? drawn : n;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.globalAlpha = 1;
      if (fit.x > 0 || fit.y > 0 || fit.x + fit.w < cw || fit.y + fit.h < ch) { ctx.fillStyle = cfg.bg || '#0e0f10'; ctx.fillRect(0, 0, cw, ch); }
      paint(imgOf(n), 1);
      if (m) paint(imgOf(m), t);
      ctx.globalAlpha = 1;
      /* frame 1 alone is the poster img under the canvas, in the same box: the canvas steps aside for it, on open and
         every time the film comes back to the top, so the top always looks exactly like the first screen */
      var rest1 = n === 1 && !m && posterOk;
      if (held !== rest1) { held = rest1; canvas.style.visibility = held ? 'hidden' : ''; }
      if (sec.__onShown) sec.__onShown(n, N);   /* optional, set by the page: told which frame was just painted */
      return true;
    }
    /* stage lines and labels follow the frame on screen (with blend off: the frame of the image actually painted) */
    function storyPos() { return 1 + (shown - 1) * (storyN - 1) / Math.max(1, N - 1); }
    function overlay() {
      var sp = storyPos(), fp = (drawn - 1) / Math.max(1, N - 1), k, L, onEl = null, op = 1;
      for (k = 0; k < lineEls.length; k++) { L = lineEls[k]; L.want = sp >= L.from && sp < L.to; if (L.want) onEl = L.el; }
      /* reads first, before any write in this frame, so the browser never lays the page out twice in one frame */
      if (lines) {
        op = endFade ? clamp(runPx * (1 - prog.p) / endFade, 0, 1) : 1;
        /* clearOf: the stage lines wait while they overlap these elements (the hero text scrolling away) */
        if (clearEls.length && op > 0) {
          var lr = lineBox(onEl), t = Infinity, bt = -Infinity;
          clearEls.forEach(function (e) { var r = e.getBoundingClientRect(); if (r.height) { t = Math.min(t, r.top); bt = Math.max(bt, r.bottom); } });
          if (lr && bt > lr.top && t < lr.bottom) op = 0;
        }
      }
      /* then the writes */
      barFill.style.transform = 'scaleX(' + fp.toFixed(4) + ')';
      for (k = 0; k < lineEls.length; k++) { L = lineEls[k]; if (L.on !== L.want) { L.on = L.want; L.el.classList.toggle('on', L.on); } }
      if (lines) lines.style.opacity = String(op);
      /* the progress line leaves with the end fade too, so no red rule is left where the page continues */
      if (endFade) bar.style.opacity = String(clamp(runPx * (1 - prog.p) / endFade, 0, 1));
      if (labels.length) placeLabels(sp);
    }
    function placeLabels(sp) {
      var A = anchors && anchors[setName], newest = null, newestFrom = -1;
      labels.forEach(function (L) {
        var c = L.cfg, from = narrow && c.fromNarrow != null ? c.fromNarrow : c.from;
        var to = narrow && c.toNarrow != null ? c.toNarrow : c.to;   /* the narrow sets can end a label at their own frame */
        /* a frame whose anchor row is null (no parts on show, for example a dip) hides the label */
        var pts = A && A.pts, fi = pts ? clamp(shown, 1, pts.length) : 1, i0 = Math.floor(fi) - 1, i1 = pts ? Math.min(pts.length - 1, i0 + 1) : 0, t = fi - 1 - i0;
        var p0 = pts && pts[i0] && pts[i0][c.key], p1 = pts && pts[i1] && pts[i1][c.key];
        var on = !!(p0 && p1) && sp >= from && sp < to;
        if (on !== L.on) { L.on = on; L.el.classList.toggle('on', on); }
        if (!p0 || !p1) return;   /* off labels with a row keep following their part while they fade */
        /* the phone fact line shows the newest label; factFrom (optional) spaces the facts so each one stays readable */
        var ff = c.factFrom != null ? c.factFrom : c.from;
        if (on && sp >= ff && (!newest || ff >= newestFrom)) { newest = L; newestFrom = ff; }
        var x = fit.x + lerp(p0[0], p1[0], t) * fit.w, y = fit.y + lerp(p0[1], p1[1], t) * fit.h;
        var o = (narrow ? c.tagNarrow : cw < (cfg.mid || 1200) && c.tagMid ? c.tagMid : c.tag) || [24, -40], tw = L.tw, th = L.th, m = 12;
        /* offsets follow the picture: set.tagScale is the fit scale they were set at */
        var k = set.tagScale ? (fit.w / set.w) / set.tagScale : 1;
        o = [o[0] * k, o[1] * k, o[2]];
        /* o = [dx, dy] (dx > 0: tag starts right of the dot, dx < 0: tag ends left of it, flips at the stage edge),
           or [dx, dy, "c"]: the tag is centered on x + dx. dy moves the tag's middle. All clamped inside the stage. */
        var tx;
        if (o[2] === 'c') tx = x + o[0] - tw / 2;
        else {
          var flip = o[0] < 0;
          tx = flip ? x + o[0] - tw : x + o[0];
          /* at an edge the tag first slides in, staying on its side of the dot; it flips only when it cannot fit */
          if (!flip && tx + tw > cw - m) tx = x + 8 + tw <= cw - m ? cw - m - tw : x - Math.abs(o[0]) - tw;
          else if (flip && tx < m) tx = x - 8 - tw >= m ? m : x + Math.abs(o[0]);
        }
        tx = clamp(tx, m, Math.max(m, cw - tw - m));
        var ty = clamp(y + o[1] - th / 2, m, Math.max(m, ch - th - m));
        /* the lead line runs from the dot to the nearest point of the tag's edge */
        var ex = clamp(x, tx, tx + tw), ey = clamp(y, ty, ty + th);
        if (ex === x && ey === y) { ex = x; ey = ty; }
        var dx = ex - x, dy = ey - y;
        L.dot.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
        L.tag.style.transform = 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px)';
        L.lead.style.width = Math.sqrt(dx * dx + dy * dy).toFixed(1) + 'px';
        L.lead.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) rotate(' + Math.atan2(dy, dx).toFixed(4) + 'rad)';
      });
      if (factEl) {
        var txt = narrow && newest ? newest.cfg.n + ' ' + newest.cfg.name + ': ' + newest.cfg.fact : '';
        if (factEl.textContent !== txt) factEl.textContent = txt;
        factEl.classList.toggle('on', !!txt);
      }
    }
    function tick(time, dtMs) {
      /* off screen the picture waits on the exact frame, so it is right when the film comes back; the decode window
         moves there too, and the picture is painted again once that frame is ready (fresh) if it was not at first */
      if (!visible) {
        var ex = Math.round(1 + clamp(prog.p * (run + hold) / run, 0, 1) * (N - 1));
        if (ex !== dc) { dc = ex; decodeMore(); }
        if (drawn !== ex) { target = drawn = ex; last = drawn; fresh = false; draw(true); }
        else if (fresh && lastPainted !== ex) { fresh = false; draw(true); }
        return;
      }
      var fp = clamp(prog.p * (run + hold) / run, 0, 1);
      target = 1 + fp * (N - 1);
      /* a jump: the scroll frame moved more than jumpF frames in one animation frame (a link, the Home or End key, a
         restored position, a new size); a fling moves far less. After a jump the picture chases without the end brake */
      var jumped = Math.abs(target - prevTarget) > (cfg.jumpF || 60); prevTarget = target; if (jumped) free = true;
      /* the download queue follows the scroll spot and its direction */
      var c = clamp(Math.round(target), 1, N);
      if (c !== cur) { dir = c > cur ? 1 : -1; cur = c; pump(); }
      /* once the scroll has been still for a moment the film settles on the nearest whole frame */
      var now = (time || 0) * 1000;
      if (target !== lastTarget) { lastTarget = target; movedAt = now; }
      /* settled: the page has been still for restMs, or a smooth wheel scroll is in its last pixels (under restVel px a frame) */
      var tail = lenis && lenis.isScrolling === 'smooth' && Math.abs(lenis.velocity) < (cfg.restVel || 1.5);
      var aim = now - movedAt > (cfg.restMs || 120) ? Math.round(target) : target;
      if (tail && tween && tween.scrollTrigger) {
        /* in the last pixels of a smooth scroll, settle on the frame for where the scroll is headed, not where it is */
        var stt = tween.scrollTrigger, pd = clamp((lenis.targetScroll - stt.start) / Math.max(1, stt.end - stt.start), 0, 1);
        aim = Math.round(1 + clamp(pd * (run + hold) / run, 0, 1) * (N - 1));
      }
      /* the first paint (and the film coming back into view) shows the exact frame, and so does a jump to an end of the
         run; otherwise the picture eases into the end frame like anywhere else, so the stage leaving after a flick never
         makes it jump */
      if (first || (free && (prog.p <= 0 || prog.p >= 1))) { drawn = Math.round(target); first = false; free = false; }
      else {
        var dt = Math.min(0.1, (dtMs || 16.7) / 1000);
        var de = (aim - drawn) * (1 - Math.exp(-dt / tau));
        /* end brake (not after a jump): toward an end of the film the picture moves at most brakeMin frames plus 1/brakeK
           of the frames the scroll still has to that end, per animation frame and at most per 60 Hz frame (a long frame
           never allows more), so after a hard flick it is already slow when the scroll frame stops and rolls into the
           end frame instead of stepping; mid film the cap is far above any real step */
        if (!free) {
          var end = de > 0 ? N : 1, cap = ((cfg.brakeMin || 3) + Math.abs(end - target) / (cfg.brakeK || 4)) * Math.min(1, dt * 60);
          if (Math.abs(de) > cap) de = de > 0 ? cap : -cap;
        }
        drawn += de;
        if (Math.abs(aim - drawn) < 0.02) drawn = aim;
        /* once the picture has caught up after a jump, the brake is back */
        if (free && Math.abs(aim - drawn) < 1) free = false;
      }
      /* the decode window follows the frame being drawn (it trails the scroll spot while the page moves) */
      c = clamp(Math.round(drawn), 1, N);
      if (c !== dc) { dc = c; decodeMore(); }
      /* fresh: a frame finished decoding, so a closer frame may be ready for the spot on screen */
      var force = dirty, moved = drawn !== last, painted = false;
      if (moved || dirty || fresh) { dirty = false; fresh = false; last = drawn; painted = draw(force); }
      /* the overlay follows every change of the drawn position (the progress line), a new picture, and the scroll
         (the end fade moves during the hold, where the frame does not) */
      if (moved || painted || force || prog.p !== lastP) { lastP = prog.p; overlay(); }
    }

    /* wiring */
    chooseSet(); sizes();
    var tween = gsap.to(prog, {
      p: 1, ease: 'none',
      scrollTrigger: {
        trigger: sec, scrub: true, invalidateOnRefresh: true,
        start: function () { return 'top ' + (parseFloat(getComputedStyle(stage).top) || 0) + 'px'; },
        end: function () { return '+=' + runPx; }
      }
    });
    var onRefreshInit = function () { sizes(); };
    ScrollTrigger.addEventListener('refreshInit', onRefreshInit);
    gsap.ticker.add(tick);
    var io = 'IntersectionObserver' in W ? new IntersectionObserver(function (es) {
      var v = es[es.length - 1].isIntersecting;
      if (v && !visible) { first = true; dirty = true; }
      visible = v;
    }, { rootMargin: '100px 0px' }) : null;
    if (io) io.observe(sec);
    var ro = 'ResizeObserver' in W ? new ResizeObserver(function () { sizes(); }) : null;   /* redrawn in the next animation frame */
    if (ro) ro.observe(stage);
    var onPick = function () { chooseSet(); sizes(); };
    if (pickMq.addEventListener) pickMq.addEventListener('change', onPick);
    if (D.fonts && D.fonts.ready) D.fonts.ready.then(function () { sizes(); });
    W.addEventListener('load', function () { ScrollTrigger.refresh(); }, { once: true });
    ScrollTrigger.refresh();

    this.destroy = function () {
      gen++; releaseAll();
      gsap.ticker.remove(tick);
      ScrollTrigger.removeEventListener('refreshInit', onRefreshInit);
      if (tween.scrollTrigger) tween.scrollTrigger.kill(); tween.kill();
      if (io) io.disconnect(); if (ro) ro.disconnect(); if (nearIo) nearIo.disconnect();
      if (pickMq.removeEventListener) pickMq.removeEventListener('change', onPick);
      [canvas, lines, bar].concat(labels.length ? [labels[0].el.parentNode, srList] : []).forEach(function (n) { if (n && n.parentNode) n.parentNode.removeChild(n); });
      sec.classList.remove('is-narrow'); sec.classList.remove('is-short'); posterImg.style.cssText = '';
    };
  }
}());

/* Config format (JSON inside <script type="application/json" class="film-config">):
   base      folder the paths below start from, relative to the page ("film/")
   libs      scripts to load in order before the film starts (gsap, ScrollTrigger, lenis)
   pick      media query that picks the "port" set; otherwise "land"
   story     the set whose frame numbers stages and labels use ("land"); other sets map by fraction
   sets      { land: {...}, port: {...} } each with frames, w, h, sharp ("land/f_{n}.webp"), lq and lqEvery (no longer
             used: only sharp frames are shown, frame 1 is the poster),
             poster (file name, also the <img> in the page), focus [x, y] (0..1, the cover crop anchor;
             keep it equal to the poster's object-position), pad (digits in {n}, default 3),
             fit ("cover" default, or "width": fit the stage width and fill above and below with bg; add the
             class film-fitw to the section so the poster letterboxes the same way)
             safe { box: [x0, y0, x1, y1] 0..1 of the frame, ease: [from, to] set frames } keeps the box whole on
             narrow stages by shrinking the scale across ease; band "mirror" fills any strip with the frame edge mirrored
   bg        stage color for the bands of a "width" fit (default #0e0f10)
   run       stage heights of scroll that play the whole film; hold: extra stage heights held on the last frame
   endFade   px before the end of the section over which the stage lines fade out
   clearOf   [selectors]: the stage lines stay hidden while they overlap these (the hero text on its way out)
   smooth    Lenis lerp (0.1); catchUp: seconds, time constant of the drawn frame chasing the scroll frame
             brakeMin, brakeK: end brake, toward an end the drawn frame moves at most brakeMin + (scroll frames left) / brakeK per animation frame, at most per 60 Hz frame (default 3, 4)
             jumpF: a scroll frame move over this many frames in one animation frame counts as a jump, which chases without the brake and snaps at the ends (default 60)
   blend     cross blend the two neighbouring frames while the film moves (default true; at rest one whole frame shows);
             restMs: how long the scroll stays still before the film settles on a whole frame (default 120); restVel: px a frame
             under which a smooth wheel scroll counts as settled (default 1.5); dpr: canvas pixel ratio cap (default 2)
   parallel  frame downloads at a time (default 6), nearest the scroll spot first; decodes: frames decoded at a time
             (default 4, shared by two decode workers; not used in WebKit, which draws image elements); decodeMB: memory for decoded frames around the scroll spot (default 400 on the land set,
             200 on the port set; 60% of the window lies ahead in the scroll direction)
             narrow: px below which tags show names only (default 640);
             narrowSets: sets that always use the narrow label layout (for example ["port"])
   stages    [{ from, to ("end" allowed), kicker, line }] in story frames; one shows at a time
   linesWrap extra class on the stage line box (the page's own container class, for alignment)
   labels    [{ key, n, name, fact, from, to, tag: [dx, dy], tagMid (optional, stages narrower than mid, default
             1200 px), tagNarrow: [dx, dy] (under narrow) }] in story frames; short (default 720): below this stage
             height on a narrow stage the tags show their numbers only;
             dx < 0 puts the tag left of the dot; tags flip at the stage edge; [dx, dy, "c"] centers the tag on
             x + dx; dy moves the tag's middle; offsets scale with the picture when the set has tagScale
             (the fit scale, stage px per frame px, at which the offsets were set); factFrom (optional, story frame):
             when the label's fact takes over the phone fact line (default: from); fromNarrow (optional): a later
             start for the tag on narrow stages, where the parts sit closer; toNarrow (optional): the label's end on
             narrow stages (the phone frames can move a part back at a different story frame than the laptop frames)
   anchors   JSON file: { land: { pts: [ { key: [x, y] }, ... one per frame ] }, port: {...} }, x and y 0..1 of the frame;
             a row may be null (no parts on show): labels hide on that frame
   cards     (optional) part cards: each label's tag becomes a button that brings its part forward with a card
             (film/parts.js reads the same config): { dir (folder of the pictures, from the page), pics { key: [file,
             width, height, alt] }, more { key: [extra lines] } }; without it tags are plain and the layer is hidden
             from screen readers, as before (the facts are always in the visually hidden list)
   bases     (optional) { a: folder, b: folder, c: folder }: the film's folder per palette (data-palette on <html>)
   stagesFrom (optional) a selector inside the film for a list (li > b + span): stage i takes its number as kicker,
             the b as its line and the span as a note under it (class film-note), so the words live once in the HTML
   dotsOnly  (optional) labels are dots on the picture only: no phone fact line and no hidden list (hide the tags in CSS)
   near      (optional, in screens) a film further down the page: no frame is asked for until the visitor is within
             this many screen heights of the film (and has made a first move, as always)
   idleMs    with no pointer, touch, wheel, key or scroll from the visitor, frame downloads start this long after the
             page's load (default 6000); any of those starts them at once, and so does a page that loads scrolled
   reduced   { still: { land, port }, alt, w, h, list: true } a still shown only under reduced motion, under the stage,
             with the labels as a numbered list (style .film-still, .film-still-in, .film-still-list in the page)
*/
