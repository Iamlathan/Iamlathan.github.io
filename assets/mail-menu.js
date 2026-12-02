/* Granite City Digital: the email menu. touches.js fetches this file and mail-menu.css once a visitor heads for an Email link.
   The Email chip on the reach card and the Email us card on /contact/ open a small list instead of starting the mail
   app straight away: Gmail, Outlook and Yahoo Mail (each in a new tab), the mail app (the plain mailto link) and Copy
   address. Without scripts they stay plain mailto links. Each link is swapped for a button with the same look, words and
   name, plus aria-expanded (a disclosure, not an application menu). Escape closes the list and gives focus back to the
   button, a press outside or Tab out of it closes it, picking a link closes it, and Up and Down move between the rows.
   One list is open at a time, and it opens upward when there is no room below. Copy address is handled by the copy code
   in touches.js; its note shows in the list, which stays open while the note shows. Opening and closing send a toggle
   event, so the floating bar and the corner button look again at what is under them. */
(function(){
  if(!document.querySelectorAll || !document.documentElement.closest){ tell(document, 'gcd-mail-menu', 'off'); return; }
  var links = document.querySelectorAll('.reach-li-mail .reach-acts a[href^="mailto:"], a.contact-way.contact-email[href^="mailto:"]');
  if(!links.length){ tell(document, 'gcd-mail-menu', 'off'); return; }
  var es = /^es/i.test(document.documentElement.lang || '');
  var T = es ? { app: 'App de correo', copy: 'Copiar dirección', tab: ' (se abre en una pestaña nueva)' }
             : { app: 'Mail app', copy: 'Copy address', tab: ' (opens in a new tab)' };
  var menus = [];

  function ping(el){
    try { el.dispatchEvent(new Event('toggle')); } catch(err){}
  }
  function tell(el, name, detail){
    try { el.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: detail })); } catch(err){}
  }
  function inside(m, n){ return !!n && !!m.btn && (m.btn.contains(n) || m.menu.contains(n)); }
  function rows(m){ return Array.prototype.slice.call(m.menu.querySelectorAll('.mail-opt')); }
  /* the room is the screen under the top bar, cut by any parent that clips up and down (main clips only sideways). It
     opens downward when it fits there, else upward when it fits there, else on the roomier side. */
  function place(m){
    m.menu.classList.remove('is-up');
    var r = m.anchor.getBoundingClientRect();
    var hd = document.querySelector('.site-header');
    var top = hd ? Math.max(0, hd.getBoundingClientRect().bottom) : 0, bot = window.innerHeight;
    for(var a = m.anchor; a && a !== document.documentElement; a = a.parentElement){
      var cs = getComputedStyle(a);
      if(cs.overflowY !== 'visible'){
        var q = a.getBoundingClientRect();
        top = Math.max(top, q.top); bot = Math.min(bot, q.bottom);
      }
      if(cs.position === 'fixed') break;
    }
    var need = m.menu.offsetHeight + 16;
    var below = bot - r.bottom, above = r.top - top;
    var up = below < need && (above >= need || above > below);
    if(up) m.menu.classList.add('is-up');
    /* /contact/: upward, the list is lifted past the card from its natural spot under it (mail-menu.css .mail-pop) */
    if(m.anchor.classList.contains('mail-pop')) m.menu.style.setProperty('--mail-lift', (m.btn.offsetHeight + 8) + 'px');
    /* it grows from the button it belongs to */
    var ox = m.btn.offsetLeft + m.btn.offsetWidth / 2 - m.menu.offsetLeft;
    m.menu.style.transformOrigin = Math.round(ox) + 'px ' + (up ? '100%' : '0');
  }
  function setOpen(m, open){
    if(m.open === open) return;
    m.open = open;
    if(open){
      menus.forEach(function(o){ if(o !== m) setOpen(o, false); });
      place(m);
    }
    m.btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    m.menu.classList.toggle('is-open', open);
    m.lift.classList.toggle('is-menu-open', open);
    ping(m.menu);
    /* once the closing fade is over, look again */
    if(!open) setTimeout(function(){ ping(m.menu); }, 200);
  }
  function back(m){ try { m.btn.focus({ preventScroll: true }); } catch(err){ m.btn.focus(); } }

  /* every list is built hidden next to its link first (so the copy code below finds its Copy button), and the links are
     swapped for buttons only once the style sheet has reached the list: an old cached style sheet, or none, leaves the
     plain mailto links working and nothing of the list on show */
  Array.prototype.forEach.call(links, function(link, n){
    var addr = (link.getAttribute('href') || '').slice(7).split('?')[0];
    if(!addr) return;
    var card = link.closest('[data-copy-box]');
    /* the card's own Copy chip lends its words for the note and the address to select if copying fails */
    var src = card ? card.querySelector('[data-copy]') : null;
    if(!src && link.parentNode) src = link.parentNode.querySelector('.copy-row [data-copy]');

    var menu = document.createElement('div');
    menu.className = 'mail-menu';
    menu.id = 'mail-menu-' + (n + 1);
    menu.hidden = true;
    var box = document.createElement('div');
    box.setAttribute('data-copy-box', '');
    var list = document.createElement('ul');
    list.className = 'mail-list';
    [
      ['Gmail', 'https://mail.google.com/mail/?view=cm&fs=1&to=' + addr],
      ['Outlook', 'https://outlook.live.com/mail/0/deeplink/compose?to=' + addr],
      ['Yahoo Mail', 'https://compose.mail.yahoo.com/?to=' + addr],
      [T.app, 'mailto:' + addr]
    ].forEach(function(it, i){
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.className = 'mail-opt';
      a.href = it[1];
      a.textContent = it[0];
      if(i < 3){
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        var sr = document.createElement('span');
        sr.className = 'sr-only';
        sr.textContent = T.tab;
        a.appendChild(sr);
      } else li.className = 'mail-sep';
      li.appendChild(a);
      list.appendChild(li);
    });
    var cli = document.createElement('li');
    var cb = document.createElement('button');
    cb.type = 'button';
    cb.className = 'mail-opt';
    cb.textContent = T.copy;
    cb.setAttribute('data-copy', addr);
    ['data-copy-for', 'data-copied', 'data-copy-fail'].forEach(function(k){
      if(src && src.hasAttribute(k)) cb.setAttribute(k, src.getAttribute(k));
    });
    cli.appendChild(cb);
    list.appendChild(cli);
    var note = document.createElement('span');
    note.className = 'copy-note';
    note.setAttribute('role', 'status');
    box.appendChild(list);
    box.appendChild(note);
    menu.appendChild(box);
    link.parentNode.insertBefore(menu, link.nextSibling);
    tell(cb, 'gcd-copy');
    menus.push({ link: link, menu: menu, open: false });
  });
  if(!menus.length){ tell(document, 'gcd-mail-menu', 'off'); return; }

  function live(m){
    var link = m.link, menu = m.menu;
    /* a link with focus (a visitor tabbed onto it while this file was on its way) hands its focus to the button */
    var had = document.activeElement === link;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = link.className;
    if(link.hasAttribute('aria-label')) btn.setAttribute('aria-label', link.getAttribute('aria-label'));
    while(link.firstChild) btn.appendChild(link.firstChild);
    /* the chip sits in .reach-acts, which holds the list too; the card on /contact/ gets a small holder of its own */
    var anchor = link.parentNode, lift;
    if(anchor.classList.contains('reach-acts')){
      anchor.replaceChild(btn, link);
      lift = anchor.closest('li') || anchor;
    } else {
      anchor = document.createElement('div');
      anchor.className = 'mail-pop';
      link.parentNode.replaceChild(anchor, link);
      anchor.appendChild(btn);
      anchor.appendChild(menu);
      lift = anchor;
    }
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', menu.id);
    m.btn = btn; m.anchor = anchor; m.lift = lift; m.link = null;
    if(had) back(m);
    menu.hidden = false;
    m.held = link.hasAttribute('data-mail-held');

    btn.addEventListener('click', function(){ setOpen(m, !m.open); });
    btn.addEventListener('keydown', function(e){
      var r;
      if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){
        e.preventDefault();
        setOpen(m, true);
        r = rows(m);
        if(r.length) r[e.key === 'ArrowDown' ? 0 : r.length - 1].focus();
      } else if(e.key === 'Escape' && m.open){
        e.preventDefault();
        setOpen(m, false);
      }
    });
    menu.addEventListener('keydown', function(e){
      var r = rows(m), i = r.indexOf(document.activeElement);
      if(e.key === 'Escape'){ e.preventDefault(); setOpen(m, false); back(m); return; }
      if(i < 0) return;
      if(e.key === 'ArrowDown'){ e.preventDefault(); r[(i + 1) % r.length].focus(); }
      else if(e.key === 'ArrowUp'){ e.preventDefault(); if(i === 0) back(m); else r[i - 1].focus(); }
      else if(e.key === 'Home'){ e.preventDefault(); r[0].focus(); }
      else if(e.key === 'End'){ e.preventDefault(); r[r.length - 1].focus(); }
    });
    /* a picked link closes the list; Copy address keeps it open so its note can be seen */
    menu.addEventListener('click', function(e){
      var a = e.target.closest ? e.target.closest('a') : null;
      if(a && menu.contains(a)){ setOpen(m, false); back(m); }
    });
    /* Tab out closes it. Looked at once focus has landed: the copy fallback lends focus to a hidden text box for a moment,
       and a click that puts focus nowhere is left to the press outside check below */
    function left(e){
      if(!m.open || !e.relatedTarget || inside(m, e.relatedTarget)) return;
      setTimeout(function(){
        var a = document.activeElement;
        if(m.open && a && a !== document.body && !inside(m, a)) setOpen(m, false);
      }, 0);
    }
    btn.addEventListener('focusout', left);
    menu.addEventListener('focusout', left);
  }
  /* the style sheet can arrive after this file (and Safari can run a file before its style sheet applies): look again
     on later frames for up to 4 seconds by the clock, the same give-up as the held press in touches.js */
  var until = Date.now() + 4000;
  (function wait(){
    if(getComputedStyle(menus[0].menu).position === 'absolute'){
      menus.forEach(live);
      tell(document, 'gcd-mail-menu', 'ready');
      menus.forEach(function(m){ if(m.held){ m.held = false; setOpen(m, true); back(m); } });
      return;
    }
    if(Date.now() < until && window.requestAnimationFrame) requestAnimationFrame(wait);
    else tell(document, 'gcd-mail-menu', 'off');
  })();

  /* Escape closes the open list wherever focus is (Safari does not focus a button on click, so after a mouse press the
     key arrives at the page, not the button) and gives focus to its button */
  document.addEventListener('keydown', function(e){
    if(e.key !== 'Escape' && e.key !== 'Esc') return;
    menus.forEach(function(m){ if(m.open){ setOpen(m, false); back(m); } });
  });
  /* a press anywhere else closes the open list (pointerdown, since a tap on plain text sends no click in some phones) */
  document.addEventListener('pointerdown', function(e){
    menus.forEach(function(m){ if(m.open && !inside(m, e.target)) setOpen(m, false); });
  }, true);
  window.addEventListener('resize', function(){
    menus.forEach(function(m){ if(m.open) place(m); });
  }, { passive: true });
})();

