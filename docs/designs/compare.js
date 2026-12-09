const labels={a:'A　GALLERY — 余白に、音を置く。',b:'B　INSTRUMENT — 一台の、音響装置。',c:'C　EDITORIAL — 不思議を、編集する。'};
const names={a:'A案 ギャラリー',b:'B案 インストゥルメント',c:'C案 エディトリアル'};
const tabs=[...document.querySelectorAll('[data-preview]')];
let selected='a';
function choose(id){
  if(!labels[id])return;
  const changed=selected!==id;
  selected=id;
  tabs.forEach(tab=>{const active=tab.dataset.preview===id;tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;});
  document.querySelector('#viewer').setAttribute('aria-labelledby',`preview-tab-${id}`);
  const frame=document.querySelector('#live-frame');
  if(changed)frame.src=`./${id}.html?preview=1`;
  frame.title=`${names[id]}の操作できるプレビュー`;
  document.querySelector('#viewer-description').textContent=labels[id];
  document.querySelector('#open-current').href=`./${id}.html`;
}
tabs.forEach((tab,index)=>{
  tab.addEventListener('click',()=>choose(tab.dataset.preview));
  tab.addEventListener('keydown',event=>{
    const i=event.key==='ArrowRight'?(index+1)%3:event.key==='ArrowLeft'?(index+2)%3:event.key==='Home'?0:event.key==='End'?2:null;
    if(i!==null){event.preventDefault();tabs[i].focus();choose(tabs[i].dataset.preview);}
  });
});
document.querySelectorAll('[data-enlarge]').forEach(button=>button.addEventListener('click',()=>{
  choose(button.dataset.enlarge);
  document.querySelector('#live').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
  tabs.find(tab=>tab.dataset.preview===selected).focus({preventScroll:true});
}));
document.querySelectorAll('[data-device]').forEach(button=>button.addEventListener('click',()=>{
  document.querySelector('#viewer-canvas').classList.toggle('mobile',button.dataset.device==='mobile');
  document.querySelectorAll('[data-device]').forEach(other=>other.setAttribute('aria-pressed',String(other===button)));
}));
const observer=new ResizeObserver(entries=>{
  entries.forEach(entry=>entry.target.style.setProperty('--frame-scale',entry.contentRect.width/1280));
});
document.querySelectorAll('.preview-screen').forEach(screen=>observer.observe(screen));
