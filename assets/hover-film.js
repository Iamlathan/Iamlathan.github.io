/* Granite City Digital: the hover film. Loaded after nav.js on the pages that use it.
   A sample card or tile can carry a short silent clip of its own page: data-film (the file) on the element that holds
   its picture, and data-film-top (where the clip starts in the picture, as a percent of the picture's height).
   While a real mouse rests on the card, the clip plays once over the picture and then fades back to it. Leaving the
   card fades it out and rewinds it. The file is asked for once, on the first hover. Touch screens, reduce motion and
   no script keep the picture, and so does a file that fails to load. */
(function(){
  if(!window.matchMedia || !window.PointerEvent || !window.fetch || !window.URL || !URL.createObjectURL) return;
  var mouse = window.matchMedia('(hover:hover) and (pointer:fine)');
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  var FADE = 300, TRIES = 2;
  var films = {};   /* one clip per file, shared by every card that names it */
  var live = null;  /* the card under the mouse */

  function cardOf(t){
    var c = t && t.closest ? t.closest('.work-card, .show-tile') : null;
    return c && c.querySelector('[data-film]') ? c : null;
  }
  function filmOf(card){
    var box = card.querySelector('[data-film]');
    var src = box.getAttribute('data-film');
    var f = films[src];
    if(!f){
      var v = document.createElement('video');
      v.muted = true; v.defaultMuted = true; v.playsInline = true; v.preload = 'auto';
      v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
      v.setAttribute('aria-hidden', 'true'); v.setAttribute('tabindex', '-1');
      v.setAttribute('disablepictureinpicture', ''); v.setAttribute('disableremoteplayback', '');
      v.className = 'hover-film';
      v.style.cssText = 'position:absolute;display:block;height:auto;max-width:none;opacity:0;pointer-events:none;transition:opacity ' + FADE + 'ms ease';
      f = films[src] = { src: src, video: v, state: 'new', tries: 0, want: false, timer: 0 };
      v.addEventListener('playing', function(){ if(f.want) v.style.opacity = '1'; });
      v.addEventListener('ended', function(){ v.style.opacity = '0'; });
    }
    f.box = box;
    return f;
  }
  /* the clip sits over the picture: full width, from data-film-top down */
  function place(f){
    var box = f.box, v = f.video, img = box.querySelector('img');
    if(!img) return false;
    if(getComputedStyle(box).position === 'static') box.style.position = 'relative';
    if(v.parentNode !== box) box.appendChild(v);
    var b = box.getBoundingClientRect(), r = img.getBoundingClientRect();
    var top = parseFloat(box.getAttribute('data-film-top')) || 0;
    v.style.left = (r.left - b.left - box.clientLeft) + 'px';
    v.style.top = (r.top - b.top - box.clientTop + r.height * top / 100) + 'px';
    v.style.width = r.width + 'px';
    return true;
  }
  function load(f){
    f.state = 'loading'; f.tries++;
    fetch(f.src).then(function(r){
      if(!r.ok) throw new Error('film');
      return r.blob();
    }).then(function(blob){
      f.video.src = URL.createObjectURL(blob);
      f.state = 'ready';
      if(f.want) play(f);
    }).catch(function(){ f.state = f.tries < TRIES ? 'new' : 'failed'; });
  }
  function play(f){
    var v = f.video;
    try { v.pause(); v.currentTime = 0; } catch(err){}
    var p = v.play();
    if(p && p.catch) p.catch(function(){});
  }
  function start(card){
    var f = filmOf(card);
    clearTimeout(f.timer);
    if(f.state === 'failed' || !place(f)) return;
    f.want = true;
    if(f.state === 'new') load(f);
    else if(f.state === 'ready') play(f);
  }
  function stop(card){
    var f = filmOf(card), v = f.video;
    f.want = false;
    v.style.opacity = '0';
    clearTimeout(f.timer);
    f.timer = setTimeout(function(){ try { v.pause(); v.currentTime = 0; } catch(err){} }, FADE);
  }
  function leave(){ if(live){ stop(live); live = null; } }

  document.addEventListener('pointerover', function(e){
    if(e.pointerType !== 'mouse'){ leave(); return; }
    var c = mouse.matches && !calm.matches ? cardOf(e.target) : null;
    if(c === live) return;
    leave();
    if(c){ live = c; start(c); }
  });
  /* the mouse left the window */
  document.addEventListener('pointerout', function(e){ if(!e.relatedTarget) leave(); });
  document.addEventListener('visibilitychange', function(){ if(document.hidden) leave(); });
})();
