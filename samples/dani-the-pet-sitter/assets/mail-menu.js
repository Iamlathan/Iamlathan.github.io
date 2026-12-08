/* The email menu on Dani's page. The page fetches this file and mail-menu.css only once a visitor reaches for an
   email link: one of the three "Email Dani" buttons, or an email link inside a sentence ("email her", "email Dani").
   Each then opens a small list instead of starting the mail app straight away: Gmail, Outlook and Yahoo Mail (each in
   a new tab), the mail app (the link's own email address) and Copy address. The address and the subject are read from
   the link itself, so they are written nowhere but in the page. Without scripts every one stays a plain email link.
   Each "Email Dani" button link is swapped for a button with the same look and words. A link inside a sentence is not
   swapped: it stays the link it is and is told to act as a button, so its sentence keeps every line where it was. Both
   get aria-expanded (a disclosure, not an application menu). Escape closes the list and gives focus back to its
   opener, a press outside or Tab out of it closes it, picking a link closes it, and Up, Down, Home and End move
   between the rows. One list is open at a time, and it opens upward when there is no room below. Copy address keeps
   the list open and says what happened in the note at its foot. */
(function(){
  var d = document, root = d.documentElement;
  var GAP = 8, EDGE = 16, NOTE = 48;

  function tell(el, name, detail){
    try { el.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: detail })); } catch(err){}
  }
  /* 'ready' once the lists are live, 'off' when they cannot be: the page then leaves the plain email links alone */
  function state(v){ root.setAttribute('data-mail-menu', v); tell(d, 'mail-menu', v); }

  if(!d.querySelectorAll || !root.closest){ state('off'); return; }
  /* the same list as SEL in the page */
  var links = d.querySelectorAll('a.btn[href^="mailto:"],a.txt-link[href^="mailto:"]');
  if(!links.length){ state('off'); return; }
  var TAB = ' (opens in a new tab)';
  var menus = [];

  function inside(m, n){ return !!n && !!m.btn && (m.btn.contains(n) || m.menu.contains(n)); }
  function rows(m){ return Array.prototype.slice.call(m.menu.querySelectorAll('.mail-opt')); }
  function back(m){ try { m.btn.focus({ preventScroll: true }); } catch(err){ m.btn.focus(); } }

  /* the note at the foot of the list: a fresh text each time, so a second press is announced again */
  function say(m, msg, ms){
    clearTimeout(m.t1); clearTimeout(m.t2);
    m.note.textContent = '';
    if(!msg) return;
    m.t1 = setTimeout(function(){ m.note.textContent = msg; }, 30);
    m.t2 = setTimeout(function(){ m.note.textContent = ''; }, ms + 30);
  }

  /* The list hangs 8 px from its button, inside the row the button sits in. The button's box is taken from the layout,
     so its press and hover moves do not shift the list. It opens downward when it fits under the button (with room
     for the note), else upward when it fits there, else on the roomier side; the room above stops at the top bar
     when the bar stays on screen. Sideways it lines up with the button's near edge and keeps 16 px from the screen
     edges. It grows from the button it belongs to. */
  function place(m){
    var menu = m.menu, btn = m.btn, row = m.row;
    var q = row.getBoundingClientRect();
    var vw = root.clientWidth, vh = window.innerHeight;
    var w = menu.offsetWidth, h = menu.offsetHeight;
    /* the opener's box inside its row; a link in a sentence gives the box of its words, first line and last line */
    var a = m.text ? words(btn, q, 0) : { l: btn.offsetLeft, t: btn.offsetTop, w: btn.offsetWidth, h: btn.offsetHeight };
    var z = m.text ? words(btn, q, 1) : a;
    var bar = d.querySelector('.top'), top = 0;
    if(bar && !bar.contains(btn) && getComputedStyle(bar).position === 'sticky') top = Math.max(0, bar.getBoundingClientRect().bottom);
    var need = h + GAP + EDGE + NOTE;
    var below = vh - (q.top + z.t + z.h), above = q.top + a.t - top;
    var up = below < need && (above >= need || above > below);
    /* downward it hangs under the last line of the link, upward it sits over the first */
    var b = up ? a : z, bl = q.left + b.l;
    var x = bl + b.w / 2 > vw / 2 ? bl + b.w - w : bl;
    x = Math.max(EDGE, Math.min(x, vw - EDGE - w));
    menu.classList.toggle('is-up', up);
    menu.style.right = 'auto';
    menu.style.left = (x - q.left) + 'px';
    if(up){
      menu.style.top = 'auto';
      /* a sentence can be a part of a pixel tall, so its own height is used, not the rounded one */
      menu.style.bottom = ((m.text ? q.height : row.clientHeight) - b.t + GAP) + 'px';
    } else {
      menu.style.bottom = 'auto';
      menu.style.top = (b.t + b.h + GAP) + 'px';
    }
    menu.style.transformOrigin = Math.round(bl + b.w / 2 - x) + 'px ' + (up ? '100%' : '0');
  }
  /* The words of a link inside a sentence, as a box inside its row q. The link is 12 px taller above and below than
     its words (room for a finger), and that room is left out here, so the list hangs 8 px from the words. A link
     that runs over two lines has one box per line. */
  function words(link, q, last){
    var rs = link.getClientRects(), r = rs[last ? rs.length - 1 : 0] || link.getBoundingClientRect();
    var pad = parseFloat(getComputedStyle(link).paddingTop) || 0;
    return { l: r.left - q.left, t: r.top + pad - q.top, w: r.width, h: r.height - 2 * pad };
  }
  function setOpen(m, open){
    if(m.open === open) return;
    m.open = open;
    if(open) menus.forEach(function(o){ if(o !== m) setOpen(o, false); });
    else say(m, '');
    m.btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    m.menu.classList.toggle('is-open', open);
    if(open){
      place(m);
      /* the phone menu hangs from the same bar: it closes when a list opens */
      tell(d, 'mail-menu', 'open');
    }
  }

  /* Copy address: the clipboard first, then a hidden text box with the copy command. The address only, no subject. */
  function copy(m){
    function done(){ say(m, 'Copied', 2000); tell(m.copy, 'mail-copy', 'copied'); }
    function fail(){ say(m, 'Copy did not work. Her address is in the footer.', 8000); tell(m.copy, 'mail-copy', 'failed'); }
    function old(){
      var ok = false, ta;
      try {
        ta = d.createElement('textarea');
        ta.value = m.addr;
        ta.setAttribute('readonly', '');
        ta.setAttribute('aria-hidden', 'true');
        ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;font-size:16px;opacity:0;pointer-events:none';
        d.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, m.addr.length);
        ok = d.execCommand('copy');
      } catch(err){ ok = false; }
      if(ta && ta.parentNode) ta.parentNode.removeChild(ta);
      /* the text box took the focus: give it back to the row */
      try { m.copy.focus({ preventScroll: true }); } catch(err){ m.copy.focus(); }
      if(ok) done(); else fail();
    }
    if(navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext){
      navigator.clipboard.writeText(m.addr).then(done, old);
    } else old();
  }

  /* every list is built hidden next to its link first, and the links are made to open them (the button links swapped
     for buttons, the links in sentences given the button role) only once the style sheet has reached the list: an old
     cached style sheet, or none, leaves the plain email links working and nothing of the list on show */
  Array.prototype.forEach.call(links, function(link, n){
    var href = link.getAttribute('href') || '';
    var rest = href.slice(7), cut = rest.indexOf('?');
    var addr = cut < 0 ? rest : rest.slice(0, cut);
    if(!addr) return;
    var subj = '', found = /[?&]subject=([^&]*)/i.exec(rest);
    if(found){ try { subj = encodeURIComponent(decodeURIComponent(found[1])); } catch(err){ subj = found[1]; } }

    var menu = d.createElement('div');
    menu.className = 'mail-menu';
    menu.id = 'mail-menu-' + (n + 1);
    menu.hidden = true;
    var list = d.createElement('ul');
    list.className = 'mail-list';
    list.setAttribute('role', 'list');
    [
      ['Gmail', 'https://mail.google.com/mail/?view=cm&fs=1&to=' + addr + (subj ? '&su=' + subj : '')],
      ['Outlook', 'https://outlook.live.com/mail/0/deeplink/compose?to=' + addr + (subj ? '&subject=' + subj : '')],
      ['Yahoo Mail', 'https://compose.mail.yahoo.com/?to=' + addr + (subj ? '&subject=' + subj : '')],
      ['Mail app', href]
    ].forEach(function(it, i){
      var li = d.createElement('li');
      var a = d.createElement('a');
      a.className = 'mail-opt';
      a.href = it[1];
      a.textContent = it[0];
      if(i < 3){
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        var sr = d.createElement('span');
        sr.className = 'vh';
        sr.textContent = TAB;
        a.appendChild(sr);
      } else li.className = 'mail-sep';
      li.appendChild(a);
      list.appendChild(li);
    });
    var cli = d.createElement('li');
    var cb = d.createElement('button');
    cb.type = 'button';
    cb.className = 'mail-opt';
    cb.textContent = 'Copy address';
    cli.appendChild(cb);
    list.appendChild(cli);
    var note = d.createElement('p');
    note.className = 'copy-note';
    note.setAttribute('role', 'status');
    menu.appendChild(list);
    menu.appendChild(note);
    link.parentNode.insertBefore(menu, link.nextSibling);
    menus.push({ link: link, menu: menu, note: note, copy: cb, addr: addr, open: false });
  });
  if(!menus.length){ state('off'); return; }

  function live(m){
    var link = m.link, menu = m.menu, row = link.parentNode, btn, had = false;
    m.held = link.hasAttribute('data-mail-held');
    m.text = !link.classList.contains('btn');
    row.classList.add('mail-row');
    if(m.text){
      /* a link inside a sentence stays the same element, so nothing in its sentence moves: only its role changes */
      btn = link;
      btn.setAttribute('role', 'button');
      btn.removeAttribute('data-mail-held');
    } else {
      /* a link with focus (a visitor tabbed onto it while this file was on its way) hands its focus to the button */
      had = d.activeElement === link;
      btn = d.createElement('button');
      btn.type = 'button';
      btn.className = link.className;
      while(link.firstChild) btn.appendChild(link.firstChild);
      /* the button takes the link's place in its row, and the list hangs from that row */
      row.replaceChild(btn, link);
    }
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', menu.id);
    m.btn = btn; m.row = row; m.link = null;
    if(had) back(m);
    menu.hidden = false;

    btn.addEventListener('click', function(e){
      if(m.text){
        /* a press with a key held, or not with the main button, is left to the browser as on any link */
        if(e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
      }
      setOpen(m, !m.open);
    });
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
      } else if(m.text && (e.key === ' ' || e.key === 'Spacebar')){
        /* Enter already presses a link; Space is added, as on a button */
        e.preventDefault();
        setOpen(m, !m.open);
      }
    });
    menu.addEventListener('keydown', function(e){
      var r = rows(m), i = r.indexOf(d.activeElement);
      if(e.key === 'Escape'){ e.preventDefault(); setOpen(m, false); back(m); return; }
      if(i < 0) return;
      if(e.key === 'ArrowDown'){ e.preventDefault(); r[(i + 1) % r.length].focus(); }
      else if(e.key === 'ArrowUp'){ e.preventDefault(); if(i === 0) back(m); else r[i - 1].focus(); }
      else if(e.key === 'Home'){ e.preventDefault(); r[0].focus(); }
      else if(e.key === 'End'){ e.preventDefault(); r[r.length - 1].focus(); }
    });
    /* a picked link closes the list; Copy address keeps it open so its note can be seen */
    menu.addEventListener('click', function(e){
      var t = e.target.closest ? e.target.closest('.mail-opt') : null;
      if(!t || !menu.contains(t)) return;
      if(t === m.copy) copy(m);
      else { setOpen(m, false); back(m); }
    });
    /* Tab out closes it. Looked at once focus has landed: the copy fallback lends focus to a hidden text box for a
       moment, and a click that puts focus nowhere is left to the press outside check below */
    function left(e){
      if(!m.open || !e.relatedTarget || inside(m, e.relatedTarget)) return;
      setTimeout(function(){
        var a = d.activeElement;
        if(m.open && a && a !== d.body && !inside(m, a)) setOpen(m, false);
      }, 0);
    }
    btn.addEventListener('focusout', left);
    menu.addEventListener('focusout', left);
  }
  /* the style sheet can arrive after this file (and Safari can run a file before its style sheet applies): look again
     on later frames for up to 4 seconds by the clock, the same give-up as the held press in the page */
  var until = Date.now() + 4000;
  (function wait(){
    if(getComputedStyle(menus[0].menu).position === 'absolute'){
      menus.forEach(live);
      state('ready');
      /* a press that came before the lists were live opens its list now */
      menus.forEach(function(m){ if(m.held){ m.held = false; setOpen(m, true); back(m); } });
      return;
    }
    if(Date.now() < until && window.requestAnimationFrame) requestAnimationFrame(wait);
    else state('off');
  })();

  /* Escape closes the open list wherever focus is (Safari does not focus a button on click, so after a mouse press the
     key arrives at the page, not the button) and gives focus to its button */
  d.addEventListener('keydown', function(e){
    if(e.key !== 'Escape' && e.key !== 'Esc') return;
    menus.forEach(function(m){ if(m.open){ setOpen(m, false); back(m); } });
  });
  /* a press anywhere else closes the open list (pointerdown, since a tap on plain text sends no click in some phones) */
  d.addEventListener('pointerdown', function(e){
    menus.forEach(function(m){ if(m.open && !inside(m, e.target)) setOpen(m, false); });
  }, true);
  /* the phone menu opened: the open list closes */
  d.addEventListener('nav-menu', function(){
    menus.forEach(function(m){ if(m.open) setOpen(m, false); });
  });
  window.addEventListener('resize', function(){
    menus.forEach(function(m){ if(m.open) place(m); });
  }, { passive: true });
})();
