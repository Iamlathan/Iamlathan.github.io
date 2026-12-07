/* Westbrook Body and Tire: the bars that step aside (phone bar, floating Contact tab) and the tread track.
   The page reads and works without this file. It is asked for on the visitor's first move, touch, wheel, key or scroll
   (at once when the page opens already scrolled), never on a timer. */
(function(){
  'use strict';
  function start(){
    /* The phone bar (640 px and down) and the floating Contact tab (641 px and up) step aside.
       Each has an observer whose box is that part's own spot on the screen, watching every link, button, field,
       form and the map frame. When one of them would sit under the part, the part goes away at once. The tab also
       stays away while the film, the board or the contact section is on screen. A part comes back only after its
       spot has been clear and the page still for half a second. Nothing is measured per frame. */
    (function(){
      if(!('IntersectionObserver' in window)||!window.matchMedia)return;
      var bar=document.querySelector('.bar'),fab=document.querySelector('.fab');
      if(!bar&&!fab)return;
      var wide=matchMedia('(min-width:641px)'),coarse=matchMedia('(pointer:coarse)'),
          press=[],
          zones=[].slice.call(document.querySelectorAll('[data-film],#request,#contact')),
          parts=[],moved=0,raf=0,STILL=500;
      if(bar)parts.push({el:bar,fab:false,key:'__underBar',zkey:'__zb',hits:0,zone:0,io:null,zio:null,timer:0,live:false});
      if(fab)parts.push({el:fab,fab:true,key:'__underTab',zkey:'__zt',hits:0,zone:0,io:null,zio:null,timer:0,live:false});
      function shown(p){return p.fab?p.el.classList.contains('on'):!p.el.classList.contains('off')}
      function show(p,yes){if(p.fab)p.el.classList.toggle('on',yes);else p.el.classList.toggle('off',!yes)}
      function later(p,ms){clearTimeout(p.timer);p.timer=setTimeout(function(){p.timer=0;tryShow(p)},ms)}
      function tryShow(p){
        if(!p.live||p.hits>0||p.zone>0)return;
        var quiet=Date.now()-moved;
        if(quiet<STILL){later(p,STILL-quiet+20);return}
        show(p,true);
      }
      function update(p){
        if(!p.live||p.hits>0||p.zone>0){clearTimeout(p.timer);p.timer=0;show(p,false);return}
        if(!shown(p)&&!p.timer)later(p,STILL);
      }
      function count(p,key,field){return function(es){
        es.forEach(function(e){var t=e.target;if(e.isIntersecting!==!!t[key]){t[key]=e.isIntersecting;p[field]+=e.isIntersecting?1:-1}});
        update(p);
      }}
      function px(v){return Math.round(-Math.max(0,v))+'px'}
      function build(){
        raf=0;
        /* every control on the page now (the film adds its buttons after this file starts, and says so) */
        press.forEach(function(t){parts.forEach(function(p){t[p.key]=false})});
        press=[].slice.call(document.querySelectorAll('a[href],button,input,select,textarea,iframe,form')).filter(function(e){return !(bar&&bar.contains(e))&&e!==fab});
        var vw=document.documentElement.clientWidth,vh=window.innerHeight;
        parts.forEach(function(p){
          if(p.io)p.io.disconnect();
          if(p.zio)p.zio.disconnect();
          p.io=p.zio=null;p.hits=0;p.zone=0;clearTimeout(p.timer);p.timer=0;
          press.forEach(function(t){t[p.key]=false});zones.forEach(function(z){z[p.zkey]=false});
          p.live=p.fab?wide.matches:!wide.matches;
          var w=p.el.offsetWidth,h=p.el.offsetHeight,margin;
          if(!p.live||!h){p.live=false;show(p,false);return}
          if(p.fab){
            /* the tab's spot: right edge, middle of the screen, plus its wider tap area on touch screens */
            var top=(vh-h)/2-8;
            margin=px(top)+' 0px '+px(top)+' '+px(vw-w-(coarse.matches?10:0)-8);
            p.zio=new IntersectionObserver(count(p,p.zkey,'zone'));
            zones.forEach(function(z){p.zio.observe(z)});
          }else{
            /* the bar's spot: the bottom strip */
            margin=px(vh-h-4)+' 0px 0px 0px';
          }
          p.io=new IntersectionObserver(count(p,p.key,'hits'),{rootMargin:margin});
          press.forEach(function(t){p.io.observe(t)});
        });
      }
      addEventListener('scroll',function(){moved=Date.now()},{passive:true});
      addEventListener('resize',function(){if(!raf)raf=requestAnimationFrame(build)});
      [wide,coarse].forEach(function(m){if(m.addEventListener)m.addEventListener('change',build)});
      document.addEventListener('film:controls',function(){if(!raf)raf=requestAnimationFrame(build)});
      build();
    }());

    /* tread track in the left gutter and the small drift of the proof parts (900 px and up).
       One passive scroll listener and one animation frame per scroll; transform only.
       With reduced motion the whole track shows at once, with no tire and no drift. */
    (function(){
      var main=document.getElementById('main'),track=document.querySelector('.track');
      if(!main||!track||!window.matchMedia||!window.requestAnimationFrame)return;
      var win=track.querySelector('.track-win'),print=track.querySelector('.track-print'),tire=track.querySelector('.track-tire'),wheel=tire.querySelector('svg'),
          first=main.querySelector('.tread'),lead=document.querySelector('#body .wrap')||document.getElementById('body'),
          bands=[].slice.call(main.querySelectorAll('.field,.deep')),parts=[].slice.call(main.querySelectorAll('.pf .part')),
          wide=matchMedia('(min-width:900px)'),calm=matchMedia('(prefers-reduced-motion: reduce)'),
          on=false,still=false,y0=0,H=0,tw=24,laid=0,vh=0,mainTop=0,spots=[],queued=false,again=false;
      function clamp(v,a,b){return v<a?a:v>b?b:v}
      function measure(){
        again=false;
        on=wide.matches&&!!first&&!!lead;still=calm.matches;
        track.classList.toggle('on',on);track.classList.toggle('still',on&&still);
        if(!on){parts.forEach(function(p){p.style.transform=''});return}
        var mr=main.getBoundingClientRect(),sy=window.pageYOffset||0,
            gut=lead.getBoundingClientRect().left+parseFloat(getComputedStyle(lead).paddingLeft||0);
        vh=window.innerHeight;mainTop=mr.top+sy;
        tw=Math.round(clamp(gut*0.6,18,34));
        y0=Math.round(first.getBoundingClientRect().bottom-mr.top+16);H=Math.max(0,Math.round(mr.height-16-y0));
        track.style.cssText='left:'+Math.round(gut/2-tw/2)+'px;top:'+y0+'px;height:'+H+'px;--tw:'+tw+'px;--pw:'+Math.round(tw*0.5)+'px';
        /* the print: the muted color on the dark floor, tire black across the bands, the pattern running on unbroken */
        var segs=[],cur=0;
        bands.forEach(function(b){var r=b.getBoundingClientRect(),a=clamp(r.top-mr.top-y0,0,H),z=clamp(r.bottom-mr.top-y0,0,H);if(z<=a)return;if(a>cur)segs.push([cur,a,0]);segs.push([a,z,1]);cur=z});
        if(cur<H)segs.push([cur,H,0]);
        print.textContent='';
        segs.forEach(function(g){var i=document.createElement('i');if(g[2])i.className='dk';i.style.cssText='top:'+g[0]+'px;height:'+(g[1]-g[0])+'px;--my:'+(-g[0])+'px';print.appendChild(i)});
        spots=parts.map(function(p){var r=p.parentNode.getBoundingClientRect();return r.top+sy+r.height/2});
        if(still){win.style.transform='';print.style.transform='';tire.style.transform='';parts.forEach(function(p){p.style.transform=''});return}
        move();
      }
      function move(){
        queued=false;
        if(!on||still)return;
        var sy=window.pageYOffset||0,y=clamp(sy+vh*0.62-mainTop-y0,0,Math.max(0,H-tw));
        if(y+tw/2>laid)laid=y+tw/2;
        if(laid>H)laid=H;
        win.style.transform='translate3d(0,'+(laid-H).toFixed(1)+'px,0)';
        print.style.transform='translate3d(0,'+(H-laid).toFixed(1)+'px,0)';
        tire.style.transform='translate3d(0,'+y.toFixed(1)+'px,0)';
        wheel.style.transform='rotate('+(y/(Math.PI*tw)*180).toFixed(1)+'deg)';
        for(var k=0;k<parts.length;k++)parts[k].style.transform='translate3d(0,'+clamp((spots[k]-sy-vh/2)*0.05,-12,12).toFixed(1)+'px,0)';
      }
      function later(){if(!again){again=true;requestAnimationFrame(measure)}}
      addEventListener('scroll',function(){if(on&&!still&&!queued){queued=true;requestAnimationFrame(move)}},{passive:true});
      addEventListener('resize',later);
      addEventListener('load',later);
      if(document.fonts&&document.fonts.ready)document.fonts.ready.then(later);
      if('ResizeObserver' in window)new ResizeObserver(later).observe(main);
      if(wide.addEventListener){wide.addEventListener('change',later);calm.addEventListener('change',later)}
      measure();
    }());
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
}());
