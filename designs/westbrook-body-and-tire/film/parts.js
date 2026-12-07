/* Part cards for the scroll film. Each labeled part can be picked: a click, tap or Enter on its tag (or its dot)
   brings the part forward from its dot to the middle of the stage, with a card beside it (under it on phones).
   Click the veil, the close button or press Esc and it goes back; scrolling closes it at once, so the film is never
   held. One part is out at a time. With reduced motion the film is a still with a parts list: there each name opens
   the same picture and lines in place, with no travel.
   Reads the film's own config ("cards": dir, pics, more). Asked for on the visitor's first move, with the film;
   a part's picture is fetched when its tag is pointed at, focused or picked, never before. */
(function () {
  'use strict';
  var W = window, D = document;
  function el(tag, cls, parent) { var e = D.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; }
  function svg(id) {
    var NS = 'http://www.w3.org/2000/svg', s = D.createElementNS(NS, 'svg'), u = D.createElementNS(NS, 'use');
    s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false'); u.setAttribute('href', '#' + id); s.appendChild(u); return s;
  }
  [].slice.call(D.querySelectorAll('[data-film]')).forEach(function (sec, idx) {
    var c = sec.querySelector('script.film-config'), cfg;
    try { cfg = JSON.parse(c.textContent); } catch (e) { return; }
    if (cfg.cards && cfg.labels && cfg.labels.length) init(sec, cfg, idx + 1);
  });

  function init(sec, cfg, num) {
    var stage = sec.querySelector('.film-stage'), cards = cfg.cards, by = {}, seen = {};
    if (!stage) return;
    cfg.labels.forEach(function (L) { by[L.key] = L; });
    var id = 'part-card-' + num;
    function pic(key) { return cards.pics && cards.pics[key]; }
    function src(key) { return (cards.dir || '') + pic(key)[0]; }
    function warm(key) { if (!pic(key) || seen[key]) return; seen[key] = new Image(); seen[key].src = src(key); }
    function two(n) { n = String(n); return n.length < 2 ? '0' + n : n; }

    /* the card, built once and kept in the stage (hidden until a part is picked) */
    var root = el('div', 'pick'), veil = el('div', 'pick-veil', root), fig = el('div', 'pick-fig', root), img = el('img', 'pick-img', fig);
    var card = el('section', 'pick-card', root), no = el('p', 'pick-no', card), h = el('h2', 'pick-h', card);
    var fact = el('p', 'pick-fact', card), more = el('ul', 'pick-more', card), x = el('button', 'pick-x', card);
    card.id = id; card.tabIndex = -1; h.id = id + '-h'; card.setAttribute('aria-labelledby', h.id);
    no.setAttribute('aria-hidden', 'true'); img.alt = ''; img.decoding = 'async';
    x.type = 'button'; x.appendChild(svg('i-x'));
    root.hidden = true;                              /* closed: no box at all, so nothing treats its button as on screen */
    stage.appendChild(root);
    function name() { [].forEach.call(sec.querySelectorAll('button.film-tag[data-part]'), function (b) { b.setAttribute('aria-controls', id); }); }
    name(); D.addEventListener('film:controls', name);

    var openKey = null, opener = null, y0 = 0, hideT = 0;
    function layer() { return stage.querySelector('.film-labels'); }
    function shown(e) { return !!e && getComputedStyle(e).visibility !== 'hidden' && e.getClientRects().length > 0; }
    /* the picture takes the largest size that fits its box, never larger than the file */
    function size() {
      var p = pic(openKey); if (!p) return;
      var r = fig.getBoundingClientRect(), k = Math.min(r.width / p[1], Math.min(r.height, W.innerHeight * 0.7) / p[2], 1);
      img.style.width = Math.round(p[1] * k) + 'px'; img.style.height = Math.round(p[2] * k) + 'px';
    }
    function open(key, from) {
      var L = by[key], p = pic(key);
      if (!L || !p) return;
      opener = from && from.tagName === 'BUTTON' ? from : sec.querySelector('button.film-tag[data-part="' + key + '"]');
      openKey = key;
      clearTimeout(hideT); root.hidden = false;
      no.textContent = two(L.n); h.textContent = L.name; fact.textContent = L.fact;
      more.textContent = '';
      ((cards.more && cards.more[key]) || []).forEach(function (t) { el('li', '', more).textContent = t; });
      more.hidden = !more.children.length;
      x.setAttribute('aria-label', 'Close ' + L.name + ' details');
      warm(key); img.width = p[1]; img.height = p[2]; img.alt = p[3] || ''; img.src = src(key);
      /* where it starts: its own dot. Measured with the picture at rest in its final spot */
      root.classList.add('sizing'); size();
      var dot = sec.querySelector('.film-dot[data-part="' + key + '"]'), a = img.getBoundingClientRect(), b = dot && shown(dot) ? dot.getBoundingClientRect() : null;
      root.style.setProperty('--ox', b ? (b.left + b.width / 2 - (a.left + a.width / 2)).toFixed(1) + 'px' : '0px');
      root.style.setProperty('--oy', b ? (b.top + b.height / 2 - (a.top + a.height / 2)).toFixed(1) + 'px' : '0px');
      root.classList.remove('sizing'); root.classList.add('ready');
      void root.offsetWidth;                         /* the picture stands at its dot, small, before the move begins */
      root.classList.remove('ready');
      root.classList.add('on'); stage.classList.add('picked');
      if (opener) opener.setAttribute('aria-expanded', 'true');
      var l = layer(); if (l) l.inert = true;         /* the tags lie under the veil: out of reach until it closes */
      if (W.__filmRest) W.__filmRest();               /* a smooth scroll still gliding ends here */
      y0 = W.pageYOffset || 0;
      W.addEventListener('scroll', onScroll, { passive: true });
      W.addEventListener('resize', size);
      D.addEventListener('keydown', onKey);
      try { card.focus({ preventScroll: true }); } catch (e) { card.focus(); }
    }
    function close(back) {
      if (!openKey) return;
      var o = opener, l = layer();
      root.classList.remove('on'); stage.classList.remove('picked');
      if (o) o.setAttribute('aria-expanded', 'false');
      if (l) l.inert = false;
      openKey = null; opener = null;
      hideT = setTimeout(function () { if (!openKey) root.hidden = true; }, 340);   /* after the way back (300 ms) */
      W.removeEventListener('scroll', onScroll, { passive: true });
      W.removeEventListener('resize', size);
      D.removeEventListener('keydown', onKey);
      if (back && shown(o)) { try { o.focus({ preventScroll: true }); } catch (e) { o.focus(); } }
      else if (root.contains(D.activeElement)) D.activeElement.blur();
    }
    /* the page moved (wheel, swipe, keys, a link): the card steps away and the film plays on */
    function onScroll() { if (Math.abs((W.pageYOffset || 0) - y0) > 4) close(false); }
    function onKey(e) { if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); close(true); } }
    veil.addEventListener('click', function () { close(true); });
    x.addEventListener('click', function () { close(true); });
    /* a second click on the label closes its part. The tags lie under the veil, and where the card itself lies over
       the spot of the tag (or the dot) that opened it, the click lands on the card: there it closes too, when the
       press and the release are both on that spot. A drag across the card's text, a click that ends a text
       selection, and the rest of the card do nothing */
    var downOnSpot = false;
    function onSpot(e, r, pad) { return !!r && r.width > 0 && e.clientX >= r.left - pad && e.clientX <= r.right + pad && e.clientY >= r.top - pad && e.clientY <= r.bottom + pad; }
    function spot(e) {
      if (!openKey || !opener || (e.target.closest && e.target.closest('.pick-x'))) return false;
      var dot = sec.querySelector('.film-dot[data-part="' + openKey + '"]');
      return onSpot(e, opener.getBoundingClientRect(), 0) || onSpot(e, dot && dot.getBoundingClientRect(), 9);
    }
    function onDown(e) { downOnSpot = spot(e); }
    card.addEventListener('pointerdown', onDown);
    card.addEventListener('mousedown', onDown);
    card.addEventListener('click', function (e) {
      var was = downOnSpot, sel = W.getSelection ? W.getSelection() : null; downOnSpot = false;
      if (!was || (sel && !sel.isCollapsed)) return;
      if (spot(e)) close(true);
    });

    /* reduced motion: the parts list. A name opens its picture and lines right under it; one at a time */
    function inline(btn) {
      var key = btn.getAttribute('data-part'), L = by[key], p = pic(key), li = btn.parentNode;
      if (!L || !p || !li) return;
      var box = li.querySelector('.pick-inline'), was = btn.getAttribute('aria-expanded') === 'true';
      [].forEach.call(sec.querySelectorAll('.pick-name[aria-expanded="true"]'), function (b) {
        b.setAttribute('aria-expanded', 'false'); var o = b.parentNode.querySelector('.pick-inline'); if (o) o.hidden = true;
      });
      if (was) return;
      if (!box) {
        box = el('div', 'pick-inline', li); box.id = id + '-' + key; btn.setAttribute('aria-controls', box.id);
        var im = el('img', '', box); im.width = p[1]; im.height = p[2]; im.alt = p[3] || ''; im.decoding = 'async'; im.src = src(key);
        var lines = (cards.more && cards.more[key]) || [];
        if (lines.length) { var ul = el('ul', '', box); lines.forEach(function (t) { el('li', '', ul).textContent = t; }); }
        else box.classList.add('solo');
      }
      box.hidden = false; btn.setAttribute('aria-expanded', 'true');
    }

    sec.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-part]') : null;
      if (!t || !sec.contains(t)) return;
      if (t.classList.contains('pick-name')) { inline(t); return; }
      var key = t.getAttribute('data-part');
      if (openKey === key) close(true); else { if (openKey) close(false); open(key, t); }
    });
    sec.addEventListener('keydown', function (e) {
      if ((e.key === 'Escape' || e.key === 'Esc') && e.target.closest && e.target.closest('.film-still-list')) {
        var b = sec.querySelector('.pick-name[aria-expanded="true"]');
        if (b) { inline(b); b.focus(); }
      }
    });
    /* a part's picture is asked for when its tag is focused or pointed at for a moment (not when a tag only passes
       under the pointer during a scroll), so the pick itself has nothing to wait for */
    var hintT = 0;
    function part(e) { var t = e.target.closest ? e.target.closest('[data-part]') : null; return t && sec.contains(t) && !t.classList.contains('pick-name') ? t.getAttribute('data-part') : null; }
    sec.addEventListener('pointerover', function (e) { var k = part(e); clearTimeout(hintT); if (k) hintT = setTimeout(function () { warm(k); }, 140); });
    sec.addEventListener('pointerout', function () { clearTimeout(hintT); });
    sec.addEventListener('focusin', function (e) { var k = part(e); if (k) warm(k); });
  }
}());
