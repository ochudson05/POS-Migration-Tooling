/* Menu Hauler festive touches for the pages that don't load shell.js (sign-in, admin, planner, intake, knowledge, policies).
   String lights along the top edge and falling snow, on by itself 1 Dec to 6 Jan. Same device setting as the launcher:
   localStorage "mh.settings".festive = 'on' | 'off' (anything else = automatic). build_apps.py puts this before </body>. */
(()=>{let s={};try{s=JSON.parse(localStorage.getItem('mh.settings')||'{}')||{}}catch(e){}
const d=new Date(),m=d.getMonth();
if(!(s.festive==='on'||(s.festive!=='off'&&(m===11||(m===0&&d.getDate()<=6)))))return;
const still=s.motion==='reduce'||matchMedia('(prefers-reduced-motion: reduce)').matches;
const st=document.createElement('style');
st.textContent='.mhx-lights{position:fixed;left:0;right:0;top:0;height:14px;z-index:60;pointer-events:none}'+
'.mhx-lights i{position:absolute;inset:0}'+
'.mhx-lights .a{background:radial-gradient(circle at 8px 6px,#e53935 0 3.5px,transparent 4.5px) 0 0/72px 14px repeat-x,radial-gradient(circle at 44px 6px,#1e88e5 0 3.5px,transparent 4.5px) 0 0/72px 14px repeat-x,linear-gradient(rgba(120,120,120,.45),rgba(120,120,120,.45)) 0 0/100% 1px no-repeat;filter:drop-shadow(0 0 3px rgba(255,120,120,.6))}'+
'.mhx-lights .b{background:radial-gradient(circle at 26px 6px,#43a047 0 3.5px,transparent 4.5px) 0 0/72px 14px repeat-x,radial-gradient(circle at 62px 6px,#fbc02d 0 3.5px,transparent 4.5px) 0 0/72px 14px repeat-x;filter:drop-shadow(0 0 3px rgba(255,220,120,.6))}'+
(still?'':'.mhx-lights .a{animation:mhx-t 2.4s ease-in-out infinite}.mhx-lights .b{animation:mhx-t 2.4s ease-in-out -1.2s infinite}@keyframes mhx-t{0%,100%{opacity:1}50%{opacity:.35}}'+
'.mhx-snow{position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:55}.mhx-snow i{position:absolute;top:-12px;border-radius:50%;background:#fff;box-shadow:0 0 4px rgba(120,160,220,.7),0 0 0 .5px rgba(120,160,220,.35);animation:mhx-f linear infinite}@keyframes mhx-f{to{transform:translate(var(--dx,0),calc(100vh + 24px))}}')+
'@media print{.mhx-lights,.mhx-snow{display:none}}';
document.head.appendChild(st);
const L=document.createElement('div');L.className='mhx-lights';L.setAttribute('aria-hidden','true');L.innerHTML='<i class="a"></i><i class="b"></i>';document.body.appendChild(L);
if(still)return;
const S=document.createElement('div');S.className='mhx-snow';S.setAttribute('aria-hidden','true');
const n=innerWidth<700?18:34;let h='';
for(let i=0;i<n;i++){const z=3+Math.random()*5,dur=9+Math.random()*10;
  h+='<i style="left:'+(Math.random()*100).toFixed(1)+'%;width:'+z.toFixed(1)+'px;height:'+z.toFixed(1)+'px;opacity:'+(.45+Math.random()*.5).toFixed(2)+';animation-duration:'+dur.toFixed(1)+'s;animation-delay:'+(-Math.random()*dur).toFixed(1)+'s;--dx:'+(Math.random()*60-30).toFixed(0)+'px"></i>'}
S.innerHTML=h;document.body.appendChild(S)})();
