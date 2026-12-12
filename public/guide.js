/* Loads photos from Wikipedia for elements with data-photo (Atlas guide pages). */
(function(){
  function wiki(q,size){
    var u='https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=1&prop=pageimages|info&inprop=url&piprop=thumbnail&pithumbsize='+size+'&gsrsearch='+encodeURIComponent(q);
    return fetch(u).then(function(r){return r.json()}).then(function(j){
      var pages=j.query&&j.query.pages;if(!pages)return null;var pg=pages[Object.keys(pages)[0]];
      if(!pg||!pg.thumbnail||!/^https:\/\//.test(pg.thumbnail.source))return null;
      return {src:pg.thumbnail.source,url:pg.fullurl};
    }).catch(function(){return null});
  }
  function load(el){
    wiki(el.getAttribute('data-photo'),+el.getAttribute('data-size')||640).then(function(r){
      if(!r)return;var img=document.createElement('img');img.alt=el.getAttribute('data-alt')||'';img.decoding='async';
      img.onload=function(){img.classList.add('in')};img.onerror=function(){img.remove()};
      var a=document.createElement('a');a.href=r.url;a.target='_blank';a.rel='noopener';a.title='Photo source and licence';
      img.src=r.src;el.insertBefore(img,el.firstChild);
      if(!el.closest('a')){a.style.cssText='position:absolute;inset:0;z-index:0';el.appendChild(a)}
    });
  }
  var els=document.querySelectorAll('[data-photo]');
  if('IntersectionObserver' in window){
    var io=new IntersectionObserver(function(es){es.forEach(function(x){if(x.isIntersecting){io.unobserve(x.target);load(x.target)}})},{rootMargin:'400px'});
    els.forEach(function(el){io.observe(el)});
  }else els.forEach(load);
})();
