/* Menu Hauler: Guides. Step-by-step help guides recorded with the Guide Recorder Chrome extension (guide-recorder/).
   Export a guide from the extension as a web page and drop the file here: this page reads it in the browser, shrinks
   each picture and keeps the guide on the website (relay-worker.js, /api/guides/*, D1 tables guides and guide_imgs).
   A guide can be attached to venues and to Setup Tracker and Training Session steps (it shows under the step's
   help.oolio.com links), shown on venue links (/intake/<token>, intake.html), and copied into the knowledge vault.
   Website only: on claude.ai the tab says so.
   Other tools show guides by leaving an empty <div class="gd-slot" data-gd-step="<step id>"> (or data-gd-venue="<venue
   id>", with data-gd-empty="text when there are none"); this file fills every slot it finds, and a guide opens in a dialog.
   window.OolioGuides: {load, list, forStep, forVenue, open, isExport, importFiles}.
   build_apps.py puts it after venue-link.js and before venue-record.js. Ids and classes start gd-. */
(()=>{
const g=id=>document.getElementById(id),root=g('gd-root');
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean=s=>String(s==null?'':s).replace(/\s+/g,' ').trim();
const IC=n=>window.mhIcon?window.mhIcon(n):'';
const HOSTED=!!window.OOLIO_HOSTED,OV=()=>window.OolioVenues;
const toast=(t,k)=>{if(window.mhToast)window.mhToast(t,k);else alert(t)};
// the extension's Chrome Web Store page, once it's published there (see guide-recorder/README.md); until then the how-to
// says to load it unpacked
const STORE='';
// step text: **bold** and line breaks, as the extension writes it
const md=t=>esc(t).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/\n/g,'<br>');
const IMG=id=>'/api/guides/img?id='+encodeURIComponent(id);
const day=t=>t?new Date(t).toLocaleDateString('en-AU',{day:'numeric',month:'short',year:'numeric'}):'';
const plural=(n,w)=>n+' '+w+(n===1?'':'s');
const nameOf=e=>String(e||'').split('@')[0].split(/[._-]+/).filter(Boolean).map(w=>w[0].toUpperCase()+w.slice(1)).join(' ');
const allowed=()=>{const m=window.MH_ME;return!(m&&m.tools&&!m.tools.includes('guides'))};

/* ---------- the website ---------- */
async function call(path,body){
  let r;try{r=await fetch('/api/guides/'+path,body===undefined?{credentials:'same-origin'}:{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify(body)})}
  catch(e){throw new Error('The website couldn’t be reached. Check the connection.')}
  let j={};try{j=await r.json()}catch(e){}
  if(!r.ok)throw new Error(j.error||('The website answered '+r.status+'.'));return j}
let G=null,CAN=false,CANKG=false,LOADING=null,VER=0,SEL='',CUR=null,EDIT=null,Q='',BUSY=null,ERR='',FETCHING='';
function load(force){
  if(!HOSTED)return Promise.resolve([]);
  if(LOADING&&!force)return LOADING;
  LOADING=call('list').then(j=>{G=j.guides||[];CAN=!!j.canEdit;CANKG=!!j.canKg;ERR='';VER++;fill();draw();return G})
    .catch(e=>{G=G||[];ERR=e.message;VER++;draw();throw e});
  return LOADING}
// keep the list fresh while the page is open (other people add guides too)
setInterval(()=>{if(HOSTED&&G&&!document.hidden&&!BUSY&&!EDIT)load(true).catch(()=>{})},300000);

/* ---------- steps a guide can be attached to ---------- */
function catalogue(){const out=[];
  try{(window.OolioSetupSteps?window.OolioSetupSteps():[]).forEach(s=>out.push({tool:'Setup Tracker',sec:s.t,steps:s.steps}))}catch(e){}
  try{(window.OolioTraining&&window.OolioTraining.steps?window.OolioTraining.steps():[]).forEach(s=>out.push({tool:'Training Session',sec:s.t,steps:(s.steps||[]).map(x=>({id:x.id,t:x.t}))}))}catch(e){}
  return out}
function stepName(id){for(const c of catalogue()){const x=c.steps.find(s=>s.id===id);if(x)return c.tool+': '+x.t}return id}
function venueName(id){const o=OV()&&OV().get?OV().get(id):null;return o?(o.name||'Untitled venue'):'A deleted venue'}

/* ---------- slots in other tools ---------- */
const forStep=id=>(G||[]).filter(x=>(x.tags||[]).includes(id));
const forVenue=id=>(G||[]).filter(x=>(x.venues||[]).includes(id));
function chips(L,empty){
  if(!L.length)return empty?'<p class="gd-muted">'+esc(empty)+'</p>':'';
  return'<div class="gd-chips">'+L.map(x=>'<button type="button" class="gd-chip" data-gd-open="'+esc(x.id)+'" title="Open this guide">'+IC('book-open')+
    '<span><b>'+esc(x.title)+'</b><small>Our guide · '+plural(x.count,'step')+(x.shared?' · on the venue link':'')+'</small></span></button>').join('')+'</div>'}
function fill(){const slots=document.querySelectorAll('.gd-slot:not([data-gd-v="'+VER+'"])');if(!slots.length||!HOSTED)return;
  if(!G){load().catch(()=>{});return}
  slots.forEach(el=>{const st=el.dataset.gdStep,v=el.dataset.gdVenue;el.innerHTML=chips(st?forStep(st):v?forVenue(v):[],el.dataset.gdEmpty);el.dataset.gdV=VER})}
if(HOSTED){let q=false;new MutationObserver(()=>{if(!q){q=true;requestAnimationFrame(()=>{q=false;fill()})}}).observe(document.body,{childList:true,subtree:true});fill()}

/* ---------- a guide, read-only (the main view and the dialog) ---------- */
function body(x){return(x.intro?'<p class="gd-intro">'+md(x.intro)+'</p>':'')+'<ol class="gd-steps">'+(x.steps||[]).map((s,i)=>'<li class="gd-step"><span class="gd-n">'+(i+1)+'</span><div class="gd-sb">'+
  (s.img?'<img loading="lazy" src="'+IMG(s.img)+'" alt="Step '+(i+1)+'">':'')+'<p>'+md(s.t)+'</p></div></li>').join('')+'</ol>'}
let DLG=null;
async function open(id){
  if(!DLG){DLG=document.createElement('dialog');DLG.className='lx-dlg gd-dlg';document.body.append(DLG);
    DLG.addEventListener('click',e=>{if(e.target===DLG||e.target.closest('[data-gd-close]')){DLG.close();return}
      const t=e.target.closest('[data-gd-tab]');if(t){DLG.close();SEL=t.dataset.gdTab;CUR=null;EDIT=null;if(location.hash.slice(1)==='guides')draw();else location.hash='guides'}})}
  DLG.innerHTML='<p class="gd-muted">Loading the guide…</p>';if(!DLG.open)DLG.showModal();
  try{const x=(await call('get?id='+encodeURIComponent(id))).guide;
    DLG.innerHTML='<div class="gd-dh"><h2>'+esc(x.title)+'</h2><button type="button" class="gd-x" data-gd-close aria-label="Close">'+IC('x')+'</button></div>'+body(x)+
      '<div class="gd-acts">'+(allowed()?'<button type="button" class="lx-sec" data-gd-tab="'+esc(x.id)+'">Open in Guides</button>':'')+'<button type="button" data-gd-close>Close</button></div>'}
  catch(e){DLG.innerHTML='<p>'+esc(e.message)+'</p><div class="gd-acts"><button type="button" data-gd-close>Close</button></div>'}}
document.addEventListener('click',e=>{const b=e.target.closest('[data-gd-open]');if(b){e.preventDefault();open(b.dataset.gdOpen)}});

/* ---------- reading a Guide Recorder export ---------- */
// the extension's "Web page" export: <main><h1>title</h1><p class="intro">…</p><section class="step"><h2>…</h2><img src="data:…"><p>text</p></section>…
const isExport=html=>/<section class="step">/.test(html)&&/<img src="data:image\//.test(html);
function toMd(el){let out='';el.childNodes.forEach(n=>{if(n.nodeType===3)out+=n.nodeValue;else if(n.nodeName==='BR')out+='\n';else if(/^(B|STRONG)$/.test(n.nodeName))out+='**'+n.textContent+'**';else if(n.nodeType===1)out+=toMd(n)});return out}
function parse(html){const d=new DOMParser().parseFromString(html,'text/html'),h=d.querySelector('main h1')||d.querySelector('h1'),ie=d.querySelector('.intro');
  const steps=[...d.querySelectorAll('section.step')].map(s=>{const im=s.querySelector('img'),p=s.querySelector('p'),src=im?im.getAttribute('src')||'':'';
    return{src:/^data:image\/(png|jpeg|webp);base64,/.test(src)?src:null,t:p?toMd(p).replace(/[ \t]+/g,' ').trim():''}}).filter(s=>s.src||s.t);
  return{title:clean(h?h.textContent:d.title)||'Untitled guide',intro:ie?toMd(ie).trim():'',steps}}
// each picture as WebP (JPEG where the browser can't make WebP), at most 1600 wide and under 1.7 MB
async function shrink(src){const im=new Image();im.src=src;await im.decode();
  let w=Math.min(1600,im.naturalWidth,Math.round(im.naturalWidth*5000/im.naturalHeight));
  for(let k=0;k<5;k++){const h=Math.max(1,Math.round(im.naturalHeight*w/im.naturalWidth)),c=document.createElement('canvas');c.width=w;c.height=h;
    const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(im,0,0,w,h);
    for(const q of[.86,.72]){let b=await new Promise(r=>c.toBlob(r,'image/webp',q));if(!b||b.type!=='image/webp')b=await new Promise(r=>c.toBlob(r,'image/jpeg',q));if(b&&b.size<1.7e6)return b}
    w=Math.round(w*.75)}
  throw new Error('A picture is too big to upload.')}
async function importOne(file){
  if(!/\.html?$/i.test(file.name)&&file.type!=='text/html')throw new Error('Pick the web page (.html) the Guide Recorder exported.');
  const text=await file.text();if(!isExport(text))throw new Error('This isn’t a Guide Recorder export. In the extension, open the guide and choose “Web page”.');
  const P=parse(text);if(!P.steps.length)throw new Error('No steps found in it.');
  if((G||[]).some(x=>x.title.toLowerCase()===P.title.toLowerCase())&&!confirm('There’s already a guide called “'+P.title+'”. Add this one as well?'))return null;
  BUSY={name:P.title,done:0,total:P.steps.filter(s=>s.src).length};drawBusy();
  const id=(await call('create',{title:P.title})).id;
  try{const steps=[];
    for(const s of P.steps){let img=null;
      if(s.src){const blob=await shrink(s.src);let r;
        try{r=await fetch('/api/guides/upload?guide='+encodeURIComponent(id),{method:'POST',credentials:'same-origin',headers:{'content-type':blob.type},body:blob})}catch(e){throw new Error('A picture couldn’t be uploaded. Check the connection.')}
        const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'A picture couldn’t be uploaded.');img=j.id;BUSY.done++;drawBusy()}
      steps.push({t:s.t,img})}
    const x=(await call('save',{id,title:P.title,intro:P.intro,steps})).guide;
    BUSY=null;SEL=x.id;CUR=x;EDIT=null;await load(true);return x}
  catch(e){BUSY=null;drawBusy();call('delete',{id}).catch(()=>{});throw e}}
async function importFiles(files){
  if(!HOSTED){toast('Guides are kept on the Menu Hauler website. Upload it there.','err');return}
  if(!G)await load().catch(()=>{});
  if(!CAN){toast(allowed()?'Your access is view-only, so you can’t add guides.':'Guides aren’t turned on for your account. Ask an admin.','err');return}
  for(const f of files){try{const x=await importOne(f);if(x)toast('Added “'+x.title+'”')}catch(e){toast(f.name+': '+e.message,'err')}}}

/* ---------- download a guide again as a web page (the same layout the extension exports, so it can be re-uploaded) ---------- */
const dataUrl=b=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(r.error);r.readAsDataURL(b)});
async function download(x){let parts='';
  for(const[i,s]of(x.steps||[]).entries()){let img='';
    if(s.img){const r=await fetch(IMG(s.img),{credentials:'same-origin'});if(r.ok)img='<img src="'+await dataUrl(await r.blob())+'" alt="Step '+(i+1)+'">'}
    parts+='<section class="step"><h2><span>'+(i+1)+'</span>Step '+(i+1)+'</h2>'+img+'<p>'+md(s.t)+'</p></section>\n'}
  const html='<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(x.title)+'</title><style>'+
    'body{font:16px/1.55 system-ui,-apple-system,Segoe UI,sans-serif;color:#1d1d1f;background:#f6f6f7;margin:0}main{max-width:900px;margin:0 auto;padding:40px 24px 80px}'+
    'h1{font-size:30px;margin:0 0 8px}.intro{font-size:17px;color:#444;white-space:pre-wrap;margin:0 0 28px}.step{background:#fff;border:1px solid #e4e4e7;border-radius:12px;padding:20px 22px;margin:0 0 20px;break-inside:avoid}'+
    '.step h2{font-size:15px;text-transform:uppercase;letter-spacing:.04em;color:#666;margin:0 0 12px;display:flex;align-items:center;gap:10px}.step h2 span{width:28px;height:28px;border-radius:50%;background:#e11d2e;color:#fff;display:grid;place-items:center;font-size:14px;letter-spacing:0}'+
    '.step img{display:block;max-width:100%;border:1px solid #e4e4e7;border-radius:8px}.step p{font-size:18px;margin:14px 0 0}.step p b{color:#000}'+
    '@media print{body{background:#fff}main{padding:0}.step{border:0;padding:0 0 18px;border-bottom:1px solid #ddd;border-radius:0}}</style></head><body><main><h1>'+esc(x.title)+'</h1>'+
    (x.intro?'<p class="intro">'+md(x.intro)+'</p>':'')+'\n'+parts+'</main></body></html>';
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([html],{type:'text/html'}));a.download=(clean(x.title).replace(/[\\/:*?"<>|]+/g,' ').trim()||'Guide')+'.html';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),10000)}

/* ---------- the Guides tab ---------- */
const HOWTO='<details class="gd-how"'+(HOSTED?'':' open')+'><summary>How to make a guide</summary><ol>'+
  '<li>'+(STORE?'Add the <a href="'+esc(STORE)+'" target="_blank" rel="noopener">Guide Recorder</a> extension to Chrome.':'Add the Guide Recorder extension to Chrome. It isn’t on the Chrome Web Store yet: ask an admin for the <b>guide-recorder</b> folder, open <b>chrome://extensions</b>, turn on <b>Developer mode</b> and choose <b>Load unpacked</b>.')+'</li>'+
  '<li>Open the page you want to explain, click the extension’s icon, name the guide and press <b>Start</b> (or <b>Alt+Shift+1</b>).</li>'+
  '<li>Do the task. Every click is a step: a picture with a red box round what you pressed, and the words for it.</li>'+
  '<li>Stop, then tidy it in <b>Open my guides</b>: fix wording, move boxes, delete stray steps.</li>'+
  '<li>Choose <b>Web page</b> to save it, then drop that file here.</li></ol></details>';
function drawBusy(){const el=g('gd-busy');if(!el)return;
  el.hidden=!BUSY;if(BUSY)el.innerHTML='<span>Uploading “'+esc(BUSY.name)+'”: '+BUSY.done+' of '+BUSY.total+' pictures</span><span class="gd-bar"><i style="width:'+Math.round(BUSY.total?BUSY.done/BUSY.total*100:0)+'%"></i></span>'}
const match=x=>!Q||(x.title+' '+x.intro+' '+(x.venues||[]).map(venueName).join(' ')+' '+(x.tags||[]).map(stepName).join(' ')).toLowerCase().includes(Q.toLowerCase());
function listHtml(){const L=(G||[]).filter(match);
  if(!L.length)return'<p class="gd-muted">'+(G&&G.length?'No guides match “'+esc(Q)+'”.':'No guides yet.')+'</p>';
  return'<ul class="gd-list">'+L.map(x=>'<li><button type="button" data-gd-sel="'+esc(x.id)+'"'+(x.id===SEL?' aria-current="true"':'')+'>'+(x.cover?'<img src="'+IMG(x.cover)+'" alt="" loading="lazy">':'<span class="gd-noimg"></span>')+
    '<span><b>'+esc(x.title)+'</b><small>'+plural(x.count,'step')+' · '+esc(day(x.updatedAt))+(x.shared?' · venue link':'')+(x.venues&&x.venues.length?' · '+plural(x.venues.length,'venue'):'')+'</small></span></button></li>').join('')+'</ul>'}
function whereHtml(x){const ed=CAN,vs=OV()&&OV().list?OV().list():[],cat=catalogue();
  const tag=(t,k,v)=>'<span class="gd-tag">'+esc(t)+(ed?'<button type="button" data-gd-rm="'+k+'" data-v="'+esc(v)+'" aria-label="Take off '+esc(t)+'">'+IC('x')+'</button>':'')+'</span>';
  const vsel=ed?'<select data-gd-add="venues" aria-label="Attach to a venue"><option value="">Attach to a venue…</option>'+vs.filter(o=>!x.venues.includes(o.id)).sort((a,b)=>(a.name||'').localeCompare(b.name||'')).map(o=>'<option value="'+esc(o.id)+'">'+esc(o.name||'Untitled venue')+'</option>').join('')+'</select>':'';
  const ssel=ed&&cat.length?'<select data-gd-add="tags" aria-label="Attach to a step"><option value="">Attach to a step…</option>'+cat.map(c=>'<optgroup label="'+esc(c.tool+': '+c.sec)+'">'+c.steps.filter(s=>!x.tags.includes(s.id)).map(s=>'<option value="'+esc(s.id)+'">'+esc(s.t)+'</option>').join('')+'</optgroup>').join('')+'</select>':'';
  return'<section class="gd-where"><h3>Where it shows</h3>'+
    '<div><span class="gd-lbl">Venues</span><div class="gd-row">'+(x.venues.length?x.venues.map(v=>tag(venueName(v),'venues',v)).join(''):'<span class="gd-muted">None yet</span>')+vsel+'</div></div>'+
    '<div><span class="gd-lbl">Setup Tracker and Training Session steps</span><div class="gd-row">'+(x.tags.length?x.tags.map(s=>tag(stepName(s),'tags',s)).join(''):'<span class="gd-muted">None yet</span>')+ssel+'</div></div>'+
    '<label class="gd-check"><input type="checkbox" data-gd-flag="shared"'+(x.shared?' checked':'')+(ed?'':' disabled')+'><span><b>Show it on the venue link</b> of the venues above, so the venue’s staff can follow it without signing in</span></label>'+
    '<label class="gd-check gd-sub"><input type="checkbox" data-gd-flag="everyone"'+(x.everyone?' checked':'')+(ed&&x.shared?'':' disabled')+'><span>Show it on <b>every</b> venue’s link</span></label>'+
    (CANKG||x.kg?'<label class="gd-check"><input type="checkbox" data-gd-flag="kg"'+(x.kg?' checked':'')+(ed&&CANKG?'':' disabled')+'><span>Keep a copy of the steps in the <b>knowledge vault</b> (Menu Hauler/Guides)</span></label>':'')+'</section>'}
function editHtml(){const E=EDIT;
  return'<div class="gd-card"><label class="gd-f">Title<input data-gd-e="title" value="'+esc(E.title)+'" maxlength="200"></label><label class="gd-f">Introduction<textarea data-gd-e="intro" rows="3" maxlength="3000">'+esc(E.intro)+'</textarea></label>'+
    '<p class="gd-muted">Put ** round words to make them bold, like **Save**.</p><ol class="gd-steps">'+E.steps.map((s,i)=>'<li class="gd-step"><span class="gd-n">'+(i+1)+'</span><div class="gd-sb">'+(s.img?'<img loading="lazy" src="'+IMG(s.img)+'" alt="Step '+(i+1)+'">':'')+
      '<textarea data-gd-e="t" data-i="'+i+'" rows="2" aria-label="Step '+(i+1)+' text">'+esc(s.t)+'</textarea><div class="gd-acts"><button type="button" class="lx-sec" data-gd-ea="up" data-i="'+i+'"'+(i?'':' disabled')+'>Move up</button>'+
      '<button type="button" class="lx-sec" data-gd-ea="down" data-i="'+i+'"'+(i<E.steps.length-1?'':' disabled')+'>Move down</button><button type="button" class="lx-sec" data-gd-ea="del" data-i="'+i+'"'+(E.steps.length>1?'':' disabled')+'>Remove step</button></div></div></li>').join('')+'</ol>'+
    '<div class="gd-acts"><button type="button" data-gd-a="save">'+IC('check')+'Save changes</button><button type="button" class="lx-sec" data-gd-a="cancel">Cancel</button></div></div>'}
function detailHtml(){
  if(!SEL)return'<div class="gd-empty">'+IC('book-open')+'<p>'+(G&&G.length?'Pick a guide to read it, attach it to venues and steps, or share it.':'No guides yet.')+(CAN?' Drop a Guide Recorder web page here, or use <b>Upload a guide</b>.':'')+'</p></div>';
  if(!CUR||CUR.id!==SEL){if(FETCHING!==SEL){const id=FETCHING=SEL;call('get?id='+encodeURIComponent(id)).then(j=>{FETCHING='';if(id===SEL){CUR=j.guide;draw()}}).catch(e=>{FETCHING='';toast(e.message,'err');if(id===SEL){SEL='';draw()}})}
    return'<p class="gd-muted">Loading the guide…</p>'}
  if(EDIT)return editHtml();
  const x=CUR;
  return'<div class="gd-card"><div class="gd-dh"><div><h2>'+esc(x.title)+'</h2><p class="gd-muted">'+plural((x.steps||[]).length,'step')+' · added by '+esc(nameOf(x.createdBy))+' '+esc(day(x.createdAt))+(x.updatedAt!==x.createdAt?' · changed by '+esc(nameOf(x.updatedBy))+' '+esc(day(x.updatedAt)):'')+'</p></div>'+
    '<div class="gd-acts">'+(CAN?'<button type="button" class="lx-sec" data-gd-a="edit">'+IC('pencil')+'Edit</button>':'')+'<button type="button" class="lx-sec" data-gd-a="download">'+IC('external-link')+'Web page</button>'+(CAN?'<button type="button" class="lx-sec" data-gd-a="delete">'+IC('trash-2')+'Delete</button>':'')+'</div></div>'+
    whereHtml(x)+body(x)+'</div>'}
function draw(){if(!root||location.hash.slice(1)!=='guides')return;
  if(!HOSTED){root.innerHTML='<h1>Guides</h1><p class="vs-sub">Step-by-step guides recorded with the Guide Recorder Chrome extension. They’re kept on the Menu Hauler website (menuhauler.com), so they can be shared with the team, attached to setup steps and shown to venues. Open the website to upload and read them.</p>'+HOWTO;return}
  if(!G){root.innerHTML='<h1>Guides</h1><p class="gd-muted">Loading guides…</p>';load().catch(()=>{});return}
  const keep=document.activeElement&&document.activeElement.id==='gd-q';
  root.innerHTML='<h1>Guides</h1><p class="vs-sub">Step-by-step guides recorded with the Guide Recorder Chrome extension: a picture of each click with a red box, and what to do. Attach them to venues and to Setup Tracker and Training Session steps, and show them on a venue’s link.</p>'+
    (ERR?'<p class="gd-err">'+esc(ERR)+'</p>':'')+
    '<div class="gd-tools"><input type="search" id="gd-q" placeholder="Search guides, venues and steps" value="'+esc(Q)+'" aria-label="Search guides">'+
    (CAN?'<button type="button" data-gd-a="upload">'+IC('plus')+'Upload a guide</button><input type="file" id="gd-file" accept=".html,.htm,text/html" multiple hidden>':'')+'</div>'+
    '<div class="gd-busy" id="gd-busy" role="status" aria-live="polite" hidden></div>'+HOWTO+
    '<div class="gd-layout"><div id="gd-listw">'+listHtml()+'</div><div id="gd-detail">'+detailHtml()+'</div></div>';
  drawBusy();if(keep){const q=g('gd-q');q.focus();q.setSelectionRange(q.value.length,q.value.length)}}
async function save(fields,quiet){const id=CUR.id;
  try{const x=(await call('save',Object.assign({id},fields))).guide;if(CUR&&CUR.id===id)CUR=x;
    G=(G||[]).map(y=>y.id===id?Object.assign({},x,{steps:undefined}):y);VER++;fill();draw();if(!quiet)toast('Saved')}
  catch(e){toast(e.message,'err');draw()}}
if(root){
  root.addEventListener('click',async e=>{
    const s=e.target.closest('[data-gd-sel]');if(s){if(EDIT&&!confirm('Leave without saving your changes?'))return;SEL=s.dataset.gdSel;CUR=null;EDIT=null;draw();g('gd-detail')&&g('gd-detail').scrollIntoView({block:'nearest'});return}
    const rm=e.target.closest('[data-gd-rm]');if(rm&&CUR){const k=rm.dataset.gdRm;save({[k]:CUR[k].filter(v=>v!==rm.dataset.v)},true);return}
    const ea=e.target.closest('[data-gd-ea]');if(ea&&EDIT){const i=+ea.dataset.i,S=EDIT.steps;
      if(ea.dataset.gdEa==='up'&&i>0)[S[i-1],S[i]]=[S[i],S[i-1]];else if(ea.dataset.gdEa==='down'&&i<S.length-1)[S[i+1],S[i]]=[S[i],S[i+1]];else if(ea.dataset.gdEa==='del'&&S.length>1)S.splice(i,1);draw();return}
    const a=e.target.closest('[data-gd-a]');if(!a)return;const k=a.dataset.gdA;
    if(k==='upload'){g('gd-file').click();return}
    if(!CUR)return;
    if(k==='edit'){EDIT={title:CUR.title,intro:CUR.intro||'',steps:(CUR.steps||[]).map(s=>({t:s.t,img:s.img}))};draw();return}
    if(k==='cancel'){EDIT=null;draw();return}
    if(k==='save'){const E=EDIT;if(!E.steps.some(s=>clean(s.t)||s.img)){toast('A guide needs at least one step.','err');return}
      a.disabled=true;EDIT=null;await save({title:clean(E.title)||'Untitled guide',intro:E.intro,steps:E.steps});return}
    if(k==='download'){a.disabled=true;try{await download(CUR)}catch(err){toast('The web page couldn’t be made: '+err.message,'err')}a.disabled=false;return}
    if(k==='delete'){if(!confirm('Delete “'+CUR.title+'”? It goes from every venue, step and venue link'+(CUR.kg?', and from the knowledge vault':'')+'. This can’t be undone.'))return;
      try{await call('delete',{id:CUR.id});G=G.filter(x=>x.id!==CUR.id);toast('Deleted “'+CUR.title+'”');SEL='';CUR=null;VER++;fill();draw()}catch(err){toast(err.message,'err')}}});
  root.addEventListener('change',e=>{const t=e.target;
    if(t.id==='gd-file'){const f=[...t.files];t.value='';importFiles(f);return}
    if(!CUR)return;
    if(t.dataset.gdAdd&&t.value){const k=t.dataset.gdAdd;save({[k]:CUR[k].concat([t.value])},true);return}
    if(t.dataset.gdFlag){const k=t.dataset.gdFlag,f={[k]:t.checked};if(k==='shared'&&!t.checked)f.everyone=false;save(f,true)}});
  root.addEventListener('input',e=>{const t=e.target;
    if(t.id==='gd-q'){Q=t.value;const w=g('gd-listw');if(w)w.innerHTML=listHtml();return}
    if(EDIT&&t.dataset.gdE){if(t.dataset.gdE==='t')EDIT.steps[+t.dataset.i].t=t.value;else EDIT[t.dataset.gdE]=t.value}});
}
// drop Guide Recorder web pages anywhere on the Guides tab
const hasFiles=e=>e.dataTransfer&&[...(e.dataTransfer.types||[])].includes('Files');
document.addEventListener('dragover',e=>{if(location.hash.slice(1)!=='guides'||!hasFiles(e))return;e.preventDefault();document.body.classList.add('gd-drag')});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('gd-drag')});
document.addEventListener('drop',e=>{document.body.classList.remove('gd-drag');if(location.hash.slice(1)!=='guides'||!hasFiles(e))return;e.preventDefault();
  const f=[...e.dataTransfer.files].filter(x=>/\.html?$/i.test(x.name)||x.type==='text/html');if(f.length)importFiles(f);else toast('Drop the web page (.html) the Guide Recorder exported.','err')});
window.addEventListener('hashchange',draw);
window.addEventListener('beforeunload',e=>{if(BUSY||EDIT){e.preventDefault();e.returnValue=''}});
window.OolioGuides={load,list:()=>G||[],forStep,forVenue,open,isExport,importFiles};
draw();
})();
