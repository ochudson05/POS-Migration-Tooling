/* Menu Hauler: KDS routing (#routing). Replaces the read-only routing map.
   How Oolio routes to a Kitchen Display: every product carries one or more Printer Profiles (the import's
   "Printer Profiles" column, comma separated), and every KDS screen ticks the profiles it shows (Settings > Routing),
   as a Prep or Expo screen (help.oolio.com: Configure / Manage Kitchen Display). So there are two levels to drag:
     - products or whole categories between printer profiles (changes the import's Printer Profiles column);
     - printer profiles onto KDS screens (saved on the venue's KDS devices in the Setup Tracker, as device.kds={type,pp}).
   Screens come from the active venue's devices with role KDS, and adding, renaming or removing one here changes the
   Setup Tracker's device list too (two-way). With no venue picked, screens are kept in this browser (kr-screens).
   The uploaded import is kept as a draft per venue in this browser (kr-draft:<venue id>); nothing is uploaded.
   Gives: the import with the new Printer Profiles, and a KDS setup sheet (.xlsx) with build steps per screen.
   Drag with the mouse or a finger; or click an item and then click where it goes (Enter does the same from the keyboard).
   Hold Ctrl (or tick "Copy") to add a profile without taking it off where it came from.
   On the website, "Venue link" sends the screens and what shows on each to the venue's portal link (/api/intake/kds),
   where the venue can move dishes between screens and send their version back; the panel lists what they changed and
   applies it in one click (to the screens and the import draft). Applied send-backs are remembered in kr-applied:<venue>.
   Reads window.OolioVenues; build_apps.py puts it after venue-record.js. Ids and classes start kr-. */
(()=>{
const g=id=>document.getElementById(id),OV=window.OolioVenues||null,rv=g('lx-routing');if(!rv)return;
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean=s=>String(s==null?'':s).replace(/\s+/g,' ').trim();
const fold=s=>clean(s).toLowerCase();
const IC=n=>window.mhIcon?window.mhIcon(n):'';
const view=()=>location.hash.slice(1);
const go=v=>{if(view()===v)window.dispatchEvent(new HashChangeEvent('hashchange'));else location.hash=v};
const plural=(n,w,p)=>n+' '+(n===1?w:(p||w+'s'));
const enc=(...a)=>a.map(x=>encodeURIComponent(x==null?'':x)).join('|'),dec=s=>String(s).split('|').map(decodeURIComponent);
const split=s=>{const o=[];String(s||'').split(/\s*,\s*/).map(clean).filter(Boolean).forEach(x=>{if(!o.some(y=>fold(y)===fold(x)))o.push(x)});return o};
const has=(a,x)=>a.some(y=>fold(y)===fold(x)),without=(a,x)=>a.filter(y=>fold(y)!==fold(x));
const LS={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}},
  set(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){return false}}};
const venue=()=>OV&&OV.active?OV.active():null;

/* ---------- state ---------- */
let VID=null,F=null,X={extra:[]},LOCAL=[],UNDO=[],SEL=null,COPY=false,OPEN=new Set(),MSG='',DIRTY=false,MODE=LS.get('kr-view','prof'),FIND='',SHUT=new Set();
// F = the uploaded import: {name,ext,sheet,pre:[rows above the header],head:[...],rows:[[...]]}
const dkey=()=>'kr-draft:'+(VID||'_');
function load(){VID=(OV&&OV.activeId)||'';LINK=null;LINKFOR=null;const d=LS.get(dkey(),null);F=d&&d.F||null;X=d&&d.X||{extra:[]};if(!Array.isArray(X.extra))X.extra=[];
  LOCAL=LS.get('kr-screens',[]);UNDO=[];SEL=null;OPEN=new Set();MSG=''}
function persist(){if(!LS.set(dkey(),{F,X}))MSG='This import is too big to keep as a draft in this browser. Download it before you leave the page.'}

/* ---------- the import ---------- */
function col(head,...names){for(const n of names){const i=head.findIndex(h=>String(h||'').replace(/\*/g,'').trim().toLowerCase()===n.toLowerCase());if(i>=0)return i}return -1}
function cols(){const h=F.head;return{name:col(h,'Product Name'),type:col(h,'Product Type'),cat:col(h,'Category'),grp:col(h,'Product Group'),
  pp:col(h,'Printer Profiles','Printer Profile','Printers','Printer')}}
function readBook(buf,file){
  // a CSV without a BOM (the Products-app export) must be decoded as UTF-8 first, or "Rosé" turns into "RosÃ©"
  let wb;const csv=/\.csv$/i.test(file);
  if(csv){let t=new TextDecoder('utf-8').decode(buf);if((t.match(/�/g)||[]).length>2)t=new TextDecoder('windows-1252').decode(buf);wb=XLSX.read(t.replace(/^﻿/,''),{type:'string',raw:true})}
  else wb=XLSX.read(buf,{type:'array'});
  for(const sn of wb.SheetNames){const rows=XLSX.utils.sheet_to_json(wb.Sheets[sn],{header:1,defval:'',raw:false});
    const hr=rows.findIndex(r=>r.some(c=>/^product name\*?$/i.test(String(c).trim())));if(hr<0)continue;
    const head=rows[hr].map(x=>String(x));
    return{name:file,ext:csv?'csv':'xlsx',sheet:sn,pre:rows.slice(0,hr),head,rows:rows.slice(hr+1).filter(r=>r.some(c=>String(c).trim()!=='')).map(r=>{const o=r.map(x=>x==null?'':x);while(o.length<head.length)o.push('');return o})}}
  throw new Error('No “Product Name” column found. Upload an Oolio One product import or a Products-app export.')}
// products (modifiers skipped: they print with the product they're on). Size/variant rows of one product move together.
function items(){
  if(!F){const a=venue(),m=a&&a.menu;if(!m||!(m.cats||[]).length)return null;
    const list=(m.cats||[]).map(([c,n,pr])=>({k:'cat:'+fold(c),name:c||'(no category)',cat:c||'(no category)',n:+n||0,pp:split(pr).filter(p=>!/^auto/i.test(p)),ro:true}));
    return{list,map:new Map(list.map(x=>[x.k,x])),mods:0,ro:true}}
  const c=cols(),map=new Map(),list=[];let mods=0;
  F.rows.forEach((r,i)=>{const nm=clean(r[c.name]);if(!nm)return;if(/modifier/i.test(c.type>=0?r[c.type]:'')){mods++;return}
    const k=fold(nm);let it=map.get(k);
    if(!it){it={k,name:nm,cat:'',rows:[],pp:[],n:1};map.set(k,it);list.push(it)}
    it.rows.push(i);if(!it.cat)it.cat=clean(c.cat>=0?r[c.cat]:'')||clean(c.grp>=0?r[c.grp]:'');
    if(c.pp>=0)split(r[c.pp]).forEach(p=>{if(!has(it.pp,p))it.pp.push(p)})});
  list.forEach(it=>{if(!it.cat)it.cat='(no category)'});
  return{list,map,mods,ro:false}}
function setPP(it,pp){let c=cols();
  if(c.pp<0){const at=col(F.head,'Kitchen Name');const i=at>=0?at+1:F.head.length;F.head.splice(i,0,'Printer Profiles');F.rows.forEach(r=>r.splice(i,0,''));F.pre.forEach(r=>{if(r.length>i)r.splice(i,0,'')});c=cols()}
  it.rows.forEach(ri=>{F.rows[ri][c.pp]=pp.join(', ')});it.pp=pp.slice()}

/* ---------- screens (KDS devices) ---------- */
function screens(){const a=venue();
  if(a)return(a.devices||[]).map((d,i)=>({d,i})).filter(x=>/kds/i.test(x.d.role||'')).map(({d,i})=>({i,name:d.name||'KDS',loc:d.loc||'',hw:d.hw||'',type:d.kds&&d.kds.type==='Expo'?'Expo':'Prep',pp:(d.kds&&d.kds.pp||[]).slice(),dev:true}));
  return LOCAL.map((s,i)=>({i,name:s.name||'KDS',loc:s.loc||'',hw:'',type:s.type==='Expo'?'Expo':'Prep',pp:(s.pp||[]).slice(),dev:false}))}
const readOnly=()=>!!(venue()&&OV.readOnly);
// fn gets the list to change (a copy of the venue's devices, or the local screens) and a way to reach one screen's routing
function changeScreens(fn){const a=venue();
  if(a){if(OV.readOnly){MSG='You can only view this venue, so screens can’t be changed.';draw();return}
    const devs=(a.devices||[]).map(d=>Object.assign({},d,d.kds?{kds:{type:d.kds.type||'Prep',pp:(d.kds.pp||[]).slice()}}:{}));
    fn(devs,i=>{const d=devs[i];if(!d)return null;if(!d.kds)d.kds={type:'Prep',pp:[]};return d.kds},true);
    OV.save(a.id,{devices:devs})}
  else{const l=LOCAL.map(s=>Object.assign({},s,{pp:(s.pp||[]).slice()}));fn(l,i=>l[i]||null,false);LOCAL=l;LS.set('kr-screens',LOCAL)}}
function addScreen(pp){const sc=screens(),n=sc.length+1;
  const name=prompt('Name for the new KDS screen (as it will be called in Back Office):','KDS '+n);if(name==null)return false;
  const loc=prompt('Where is it? (kitchen, bar, pass…)','')||'';
  snap();changeScreens((L,R,dev)=>{const base={name:clean(name)||'KDS '+n,loc:clean(loc)};
    if(dev)L.push(Object.assign({num:'',hw:'KDS screen',role:'KDS',profile:base.loc?base.loc+' KDS':'',prefix:'',serial:''},base,{kds:{type:'Prep',pp:pp||[]}}));
    else L.push(Object.assign(base,{type:'Prep',pp:pp||[]}))});return true}

/* ---------- profiles ---------- */
function profiles(I,sc){const m=new Map(),add=(n,src)=>{n=clean(n);if(!n)return;const k=fold(n);if(!m.has(k))m.set(k,{n,src:new Set(),items:[],count:0,screens:[]});m.get(k).src.add(src);return m.get(k)};
  const a=venue();(a&&a.printers||[]).forEach(p=>{const x=add(p.name,'printer');if(x)x.printer=p});
  X.extra.forEach(p=>add(p,'new'));
  sc.forEach(s=>s.pp.forEach(p=>{const x=add(p,'screen');if(x&&!x.screens.includes(s))x.screens.push(s)}));
  if(I)I.list.forEach(it=>it.pp.forEach(p=>{const x=add(p,'menu');x.items.push(it);x.count+=it.n}));
  return[...m.values()].sort((x,y)=>x.n.localeCompare(y.n))}

/* ---------- undo ---------- */
function snap(){const a=venue();UNDO.push({F:F?JSON.stringify(F):null,X:JSON.stringify(X),devs:a?JSON.stringify(a.devices||[]):null,vid:a?a.id:'',local:JSON.stringify(LOCAL)});if(UNDO.length>40)UNDO.shift()}
function undo(){const u=UNDO.pop();if(!u)return;F=u.F?JSON.parse(u.F):null;X=JSON.parse(u.X);persist();
  const a=venue();if(u.vid&&a&&a.id===u.vid&&u.devs!==JSON.stringify(a.devices||[])&&!OV.readOnly)OV.save(a.id,{devices:JSON.parse(u.devs)});
  if(!u.vid){LOCAL=JSON.parse(u.local);LS.set('kr-screens',LOCAL)}MSG='Undone.';draw()}

/* ---------- dropping ---------- */
function drop(src,dst,copy){const I=items(),[k,...a]=dec(src),[tk,...ta]=dec(dst);
  if(k==='pf'||k==='sp'){const name=k==='pf'?a[0]:a[1],from=k==='sp'?+a[0]:null;
    if(tk==='scr'){const to=+ta[0];if(from===to)return;snap();
      changeScreens((L,R)=>{const t=R(to);if(t&&!has(t.pp,name))t.pp.push(name);if(from!=null&&!copy){const f=R(from);if(f)f.pp=without(f.pp,name)}});
      MSG=(from!=null&&!copy?'Moved':'Added')+' “'+name+'” to the screen.'}
    else if(tk==='newscr'){if(addScreen([name])&&from!=null&&!copy)changeScreens((L,R)=>{const f=R(from);if(f)f.pp=without(f.pp,name)})}
    else if(k==='sp'&&(tk==='prof'||tk==='off')){snap();changeScreens((L,R)=>{const f=R(from);if(f)f.pp=without(f.pp,name)});MSG='Took “'+name+'” off the screen.'}
    draw();return}
  if(k==='ct'||k==='pr'){if(!I||I.ro){MSG='Upload the import file to move products between printer profiles.';draw();return}
    const from=a[0],its=k==='ct'?I.list.filter(it=>it.cat===a[1]&&(from?has(it.pp,from):!it.pp.length)):[I.map.get(a[1])].filter(Boolean);
    if(!its.length)return;let to=null,onto=null;
    if(tk==='prof')to=ta[0];
    else if(tk==='newprof'){const n=clean(prompt('Name of the new printer profile:',''));if(!n)return;to=n}
    else if(tk==='scr'){const s=screens().find(x=>x.i===+ta[0]);if(!s)return;
      if(s.pp.length===1)to=s.pp[0];
      else if(!s.pp.length){to=s.name;onto=s}// a screen with no profile yet gets one named after it
      else{MSG='“'+s.name+'” shows '+s.pp.length+' profiles. Drop onto one of its profile chips instead.';draw();return}}
    else if(tk==='off')to='';
    else return;
    if(to!==''&&from&&fold(from)===fold(to))return;
    snap();if(tk==='newprof'&&!has(X.extra,to))X.extra.push(to);
    if(onto)changeScreens((L,R)=>{const t=R(onto.i);if(t&&!has(t.pp,to))t.pp.push(to)});
    its.forEach(it=>{let np=it.pp.slice();if(from&&(!copy||to===''))np=without(np,from);if(to&&!has(np,to))np.push(to);setPP(it,np)});persist();
    const what=k==='ct'?plural(its.length,'product')+' in '+a[1]:'“'+its[0].name+'”';
    MSG=to?(from&&!copy?'Moved ':'Added ')+what+(from&&!copy?' from '+from:'')+' to '+to+'.':'Took '+what+' off '+from+'.';draw()}}

/* ---------- checks ---------- */
function checks(I,P,sc){const out=[];if(!I)return out;
  const none=I.list.filter(it=>!it.pp.length);
  if(none.length)out.push(['bad',plural(none.length,'product')+' with no printer profile','They don’t print or show on any screen. Drag them onto a profile.',none.map(x=>x.name)]);
  const empty=sc.filter(s=>!s.pp.length);
  if(empty.length)out.push(['bad',plural(empty.length,'screen')+' with no printer profile','Oolio needs at least one profile ticked on every KDS screen.',empty.map(s=>s.name)]);
  const lost=P.filter(p=>p.count&&!p.screens.length&&!p.printer);
  if(lost.length)out.push(['warn',plural(lost.length,'profile')+' that go nowhere','Products use them, but no KDS screen shows them and no printer in the Setup Tracker has that name.',lost.map(p=>p.n)]);
  const scrOnly=new Set(sc.flatMap(s=>s.pp.map(fold))),off=I.list.filter(it=>it.pp.length&&!it.pp.some(p=>scrOnly.has(fold(p))));
  if(sc.length&&off.length)out.push(['info',plural(off.length,'product')+' on no KDS screen','Fine if they only print a docket (bar, receipt). Otherwise add one of their profiles to a screen.',off.map(x=>x.name)]);
  const unused=P.filter(p=>!p.count&&!I.ro);if(unused.length)out.push(['info',plural(unused.length,'profile')+' with no products','Spare, or still to fill: drag a category onto it.',unused.map(p=>p.n)]);
  const prep=sc.filter(s=>s.type==='Prep').length;if(prep>1&&!sc.some(s=>s.type==='Expo'))out.push(['info','No Expo screen','With '+prep+' prep screens, an Expo (pass) screen keeps each docket visible after the stations bump their part.',[]]);
  return out}

/* ---------- the venue link (website only) ---------- */
let LINK=null,LINKFOR=null,LINKBUSY=false;
const hosted=()=>!!window.OOLIO_HOSTED;
async function loadLink(force){const a=venue();if(!hosted()||!a)return;if(LINKFOR===a.id&&!force)return;LINKFOR=a.id;
  try{const r=await fetch('/api/intake/status?venue='+encodeURIComponent(a.id),{credentials:'same-origin'}),j=await r.json();if(LINKFOR===a.id){LINK=j.link||null;draw()}}catch(e){}}
const sid=s=>'d'+s.i;// a screen's id on the link: its place in the venue's devices (checked against the name when applying)
function linkBody(I,sc){return{screens:sc.map(s=>({id:sid(s),name:s.name,loc:s.loc,type:s.type,pp:s.pp})),
  items:(I?I.list:[]).map(it=>({k:it.k,n:it.ro?it.cat:it.name,cat:it.cat,c:it.n||1,pp:it.pp}))}}
async function sendLink(){const a=venue(),I=items(),sc=screens();if(!a)return;
  if(!sc.length){MSG='Add at least one KDS screen first.';draw();return}
  LINKBUSY=true;MSG='Sending to the venue link…';draw();
  try{const r=await fetch('/api/intake/kds',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({venue:a.id,kds:linkBody(I,sc)})}),j=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(j.error||'The link didn’t take it ('+r.status+').');MSG='Sent to the venue link (version '+j.ver+').';LINKBUSY=false;await loadLink(true)}
  catch(e){MSG=e.message;LINKBUSY=false}draw()}
const sameSet=(a,b)=>a.length===b.length&&a.every(x=>has(b,x));
// what the venue's send-back changes, against what's here now: dishes whose screens changed, and screens' profiles
function revDiff(rev,I,sc){const K=rev.kds,onS=pp=>K.screens.filter(s=>pp.some(p=>has(s.pp,p))).map(s=>s.name);
  const match=r=>sc.find(s=>sid(s)===r.id&&fold(s.name)===fold(r.name))||sc.find(s=>fold(s.name)===fold(r.name))||null;
  const items=[],scr=[];
  K.items.forEach(x=>{const it=I&&I.map.get(x.k);if(!it||sameSet(it.pp,x.pp))return;const was=onS(it.pp),now=onS(x.pp);
    items.push({it,pp:x.pp,t:(x.c>1&&it.ro?x.n+' ('+x.c+' products)':x.n)+': '+(was.join(', ')||'no screen')+' → '+(now.join(', ')||'no screen')})});
  K.screens.forEach(r=>{const s=match(r);if(s&&!sameSet(s.pp,r.pp))scr.push({s,pp:r.pp,t:s.name+' shows '+(r.pp.join(', ')||'nothing')+(s.pp.length?' (was '+s.pp.join(', ')+')':'')})});
  return{items,scr}}
function applyRev(rev){const I=items(),sc=screens(),d=revDiff(rev,I,sc),a=venue();
  if(d.items.length&&I.ro){MSG='Upload the import first: their changes move products between printer profiles.';draw();return}
  snap();d.items.forEach(x=>setPP(x.it,x.pp));if(d.items.length)persist();
  const newP=d.items.flatMap(x=>x.pp).filter(p=>!profiles(I,sc).some(q=>fold(q.n)===fold(p)));newP.forEach(p=>{if(!has(X.extra,p))X.extra.push(p)});if(newP.length)persist();
  if(d.scr.length)changeScreens((L,R)=>d.scr.forEach(x=>{const t=R(x.s.i);if(t)t.pp=x.pp.slice()}));
  if(a)LS.set('kr-applied:'+a.id,rev.at);MSG='Applied '+rev.name+'’s changes: '+plural(d.items.length,'product')+', '+plural(d.scr.length,'screen')+'. Download the import again.';draw()}
function linkHtml(I,sc){const a=venue();if(!hosted()||!a)return'';loadLink();
  if(!LINK)return'<section class="kr-vl"><h2>'+IC('send')+'Venue link</h2><p class="kr-muted">'+(LINKFOR===a.id?'This venue has no venue link yet. Make one in the Setup Tracker (Intake link), then send the screens here.':'Checking the venue link…')+'</p></section>';
  const P=LINK.portal||{},part=P.kds,ap=(LINK.approvals||{}).kds,revs=LINK.kdsRevisions||[],rev=revs[revs.length-1],done=+LS.get('kr-applied:'+a.id,0)||0;
  const when=t=>new Date(t).toLocaleDateString('en-AU',{day:'numeric',month:'short'});
  let st=!part?'<span class="kr-tag">Not sent yet</span>':!ap?'<span class="kr-tag">Sent '+when(part.at)+', waiting for the venue</span>':
    ap.decision==='approve'?(ap.ver===part.ver?'<span class="kr-tag ok">Approved by '+esc(ap.name)+' '+when(ap.at)+'</span>':'<span class="kr-tag warn">'+esc(ap.name)+' approved an older version</span>'):
    '<span class="kr-tag warn">'+esc(ap.name)+' asked for changes '+when(ap.at)+'</span>'+(ap.note?' <span class="kr-muted">“'+esc(ap.note)+'”</span>':'');
  let rv='';
  if(rev&&part&&rev.ver===part.ver&&rev.at>done){const d=revDiff(rev,I,sc),n=d.items.length+d.scr.length;
    rv='<div class="kr-rev"><p><b>'+esc(rev.name)+' sent back changed screens</b> '+when(rev.at)+(rev.note?': “'+esc(rev.note)+'”':'')+'</p>'+
      (n?'<ul>'+d.items.concat(d.scr).slice(0,80).map(x=>'<li>'+esc(x.t)+'</li>').join('')+(n>80?'<li>… and '+(n-80)+' more</li>':'')+'</ul>':'<p class="kr-muted">Nothing differs from what’s here now.</p>')+
      '<div class="lx-row"><button type="button" data-k="apply"'+(n?'':' disabled')+'>'+IC('check')+'Apply their changes</button><button type="button" class="lx-sec" data-k="dismiss">Not now</button></div></div>'}
  return'<section class="kr-vl"><h2>'+IC('send')+'Venue link</h2><p>'+st+'</p><p class="kr-muted">The venue sees each screen and the dishes on it, can move dishes between screens and send their version back, or approve it.</p>'+rv+
    '<div class="lx-row"><button type="button" class="lx-sec" data-k="send"'+(LINK.live&&sc.length&&!LINKBUSY?'':' disabled')+'>'+IC('send')+(part?'Send again':'Send to venue link')+'</button>'+
    '<button type="button" class="lx-sec" data-k="relink">'+IC('rotate-ccw')+'Check for replies</button>'+(LINK.live?'':'<span class="kr-muted">The link is '+(LINK.revoked?'turned off':'expired')+'. Turn it back on in the Setup Tracker.</span>')+'</div></section>'}

/* ---------- drawing ---------- */
const catsOf=list=>{const m=new Map();list.forEach(it=>{(m.get(it.cat)||m.set(it.cat,[]).get(it.cat)).push(it)});return[...m].sort((a,b)=>a[0].localeCompare(b[0]))};
const selAttr=id=>' data-drag="'+esc(id)+'" tabindex="0" role="button" aria-pressed="'+(SEL===id)+'"'+(SEL===id?' data-sel=""':'');
function itemList(list,prof,ro){return catsOf(list).map(([cat,its])=>{const ok='c|'+prof+'|'+cat,open=OPEN.has(ok),n=its.reduce((s,x)=>s+x.n,0),multi=prof?its.filter(x=>x.pp.length>1).length:0;
  return'<li class="kr-cat"><div class="kr-catrow"><button type="button" class="kr-tw" data-open="'+esc(ok)+'" aria-expanded="'+open+'" aria-label="Show products in '+esc(cat)+'">'+IC('chevron-right')+'</button>'+
    '<span class="kr-chip kr-catchip"'+(ro?'':selAttr(enc('ct',prof,cat)))+'>'+esc(cat)+' <small>'+n+'</small></span>'+(multi?'<small class="kr-muted kr-multi" title="Products here that also go to another printer profile">'+multi+' also elsewhere</small>':'')+'</div>'+
    (open?'<ul class="kr-prods">'+its.map(it=>'<li><span class="kr-chip kr-prod"'+(ro?'':selAttr(enc('pr',prof,it.k)))+' title="'+esc(it.pp.join(', ')||'no printer profile')+'">'+esc(it.name)+(it.pp.length>1?' <small class="kr-also">+ '+esc(it.pp.filter(x=>fold(x)!==fold(prof)).join(', '))+'</small>':'')+'</span></li>').join('')+'</ul>':'')+'</li>'}).join('')}
function draw(){if(view()!=='routing')return;const el=g('vr-routing');if(!el)return;
  if(OV&&(OV.activeId||'')!==VID)load();
  // don't redraw under someone typing (a tick box or button is fine: the grid puts the focus back)
  const ae=document.activeElement;if(ae&&el.contains(ae)&&ae.matches('input:not([type=checkbox]),select,textarea')){DIRTY=true;return}DIRTY=false;
  const refocus=ae&&el.contains(ae)&&ae.dataset.gk?ae.dataset.gk:'';
  const a=venue(),I=items(),sc=screens(),P=profiles(I,sc),ch=checks(I,P,sc),ro=readOnly(),nopp=I?I.list.filter(it=>!it.pp.length):[];
  const head='<div class="kr-head"><div><h1>KDS routing'+(a?': '+esc(a.name):'')+'</h1><p class="vs-sub">Drag products and categories between <b>printer profiles</b>, and drag profiles onto <b>KDS screens</b>. '+
    'Each screen shows every product that carries one of its profiles. '+(a?'Screens are the venue’s KDS devices in the Setup Tracker; changes here save there too.':'No venue picked, so screens are kept in this browser only.')+'</p></div></div>';
  const file='<div class="kr-bar">'+
    '<label class="kr-up lx-sec" tabindex="0">'+IC('file-spreadsheet')+(F?'Replace import':'Upload import')+'<input type="file" id="kr-file" accept=".csv,.xlsx,.xls" hidden></label>'+
    (F?'<span class="kr-file" title="'+esc(F.name)+'">'+esc(F.name)+' · '+plural(I.list.length,'product')+(I.mods?' · '+plural(I.mods,'modifier')+' skipped':'')+'</span><button type="button" class="lx-sec" data-k="clear" title="Forget this import">'+IC('x')+'</button>':
      I?'<span class="kr-file kr-muted">Showing categories from the converter’s last menu. Upload the import to move products.</span>':'<span class="kr-file kr-muted">Upload the Oolio One import (or a Products-app export). Or drop the file anywhere here.</span>')+
    '<span class="kr-sp"></span>'+
    (I&&!I.ro?'<div class="kr-seg kr-mode" role="group" aria-label="View">'+[['prof','By profile'],['grid','Product grid']].map(([k,t])=>'<button type="button" data-k="mode" data-m="'+k+'" aria-pressed="'+(MODE===k)+'">'+t+'</button>').join('')+'</div>':'')+
    '<label class="kr-copy" title="On: dropping adds a profile and keeps the old one. Ctrl while dropping does the same."><input type="checkbox" id="kr-copy"'+(COPY?' checked':'')+'> Copy, don’t move</label>'+
    '<button type="button" class="lx-sec" data-k="undo"'+(UNDO.length?'':' disabled')+'>'+IC('undo-2')+'Undo</button>'+
    '<button type="button" data-k="dlimp"'+(F?'':' disabled')+'>'+IC('file-check')+'Download import</button>'+
    '<button type="button" class="lx-sec" data-k="dlsheet"'+(sc.length||I?'':' disabled')+'>'+IC('file-spreadsheet')+'KDS setup sheet</button></div>'+
    (MSG?'<p class="kr-msg" role="status">'+esc(MSG)+'</p>':'');
  const chk=ch.length?'<div class="kr-checks">'+ch.map(([lv,t,h,l])=>'<details class="kr-check kr-'+lv+'"><summary>'+IC(lv==='info'?'info':'triangle-alert')+'<b>'+esc(t)+'</b></summary><p>'+esc(h)+'</p>'+(l.length?'<p class="kr-muted">'+l.slice(0,60).map(esc).join(', ')+(l.length>60?' … and '+(l.length-60)+' more':'')+'</p>':'')+'</details>').join('')+'</div>':
    (I&&sc.length?'<p class="vr-okline">'+IC('circle-check')+'Every product has a printer profile and every screen has at least one.</p>':'');
  // profiles column
  const pcards=P.map(p=>{const where=[p.printer?IC('printer')+esc(p.printer.loc||p.printer.kind||'printer'):'',p.screens.length?IC('monitor')+p.screens.map(s=>esc(s.name)).join(', '):''].filter(Boolean).join(' · ');
    return'<li class="kr-pcard'+(SEL&&dec(SEL)[0]==='pf'&&fold(dec(SEL)[1])===p.n.toLowerCase()?' kr-hl':'')+'" data-drop="'+esc(enc('prof',p.n))+'" tabindex="-1"><div class="kr-ph">'+
      '<span class="kr-chip kr-pchip"'+selAttr(enc('pf',p.n))+'>'+IC('printer')+esc(p.n)+'</span><small class="kr-muted">'+plural(p.count,'product')+'</small><span class="kr-sp"></span>'+
      '<button type="button" class="kr-ib" data-k="ren" data-p="'+esc(p.n)+'" title="Rename '+esc(p.n)+'" aria-label="Rename '+esc(p.n)+'">'+IC('pencil')+'</button>'+
      '<button type="button" class="kr-ib" data-k="del" data-p="'+esc(p.n)+'" title="Delete '+esc(p.n)+'" aria-label="Delete '+esc(p.n)+'">'+IC('trash-2')+'</button></div>'+
      (where?'<p class="kr-where">'+where+'</p>':'<p class="kr-where kr-muted">Not on a screen yet. Drag the profile onto one.</p>')+
      (p.items.length?'<ul class="kr-cats">'+itemList(p.items,p.n,I&&I.ro)+'</ul>':'<p class="kr-empty">Drop products or categories here</p>')+'</li>'}).join('');
  const unrouted=I&&!I.ro?'<li class="kr-pcard kr-none" data-drop="'+esc(enc('off'))+'" tabindex="-1"><div class="kr-ph"><b>No printer profile</b><small class="kr-muted">'+plural(nopp.length,'product')+'</small></div>'+
    (nopp.length?'<ul class="kr-cats">'+itemList(nopp,'',false)+'</ul>':'<p class="kr-empty">Drop here to take a product off the profile it was dragged from</p>')+'</li>':'';
  const left='<section class="kr-col" aria-label="Printer profiles"><h2>Printer profiles <small class="kr-muted">'+P.length+'</small></h2><ul class="kr-plist">'+pcards+unrouted+
    '<li class="kr-add" data-drop="'+esc(enc('newprof'))+'" tabindex="-1"><button type="button" class="lx-sec" data-k="addprof">'+IC('plus')+'New profile</button><small class="kr-muted">or drop products here to make one</small></li></ul></section>';
  // screens column
  const scards=sc.map(s=>{const its=I?I.list.filter(it=>it.pp.some(p=>has(s.pp,p))):[],n=its.reduce((t,x)=>t+x.n,0),ok='s|'+s.i,open=OPEN.has(ok);
    return'<li class="kr-scard'+(s.type==='Expo'?' kr-expo':'')+(!s.pp.length?' kr-bad':'')+(SEL&&dec(SEL)[0]==='pf'&&has(s.pp,dec(SEL)[1])?' kr-hl':'')+'" data-drop="'+esc(enc('scr',s.i))+'" tabindex="-1">'+
      '<div class="kr-sh">'+IC('monitor')+'<input class="kr-name" data-f="name" data-i="'+s.i+'" value="'+esc(s.name)+'" aria-label="Screen name"'+(ro?' disabled':'')+'>'+
      '<button type="button" class="kr-ib" data-k="rmscr" data-i="'+s.i+'" title="Remove this screen" aria-label="Remove '+esc(s.name)+'"'+(ro?' disabled':'')+'>'+IC('trash-2')+'</button></div>'+
      '<div class="kr-sm"><input class="kr-loc" data-f="loc" data-i="'+s.i+'" value="'+esc(s.loc)+'" placeholder="Location" aria-label="Location"'+(ro?' disabled':'')+'>'+
      '<div class="kr-seg" role="group" aria-label="Display type">'+['Prep','Expo'].map(t=>'<button type="button" data-k="type" data-i="'+s.i+'" data-t="'+t+'" aria-pressed="'+(s.type===t)+'"'+(ro?' disabled':'')+'>'+t+'</button>').join('')+'</div></div>'+
      '<div class="kr-spp">'+(s.pp.length?s.pp.map(p=>'<span class="kr-chip kr-pchip" data-drop="'+esc(enc('prof',p))+'"'+selAttr(enc('sp',s.i,p))+'>'+IC('printer')+esc(p)+'<button type="button" class="kr-x" data-k="unpp" data-i="'+s.i+'" data-p="'+esc(p)+'" aria-label="Take '+esc(p)+' off this screen">'+IC('x')+'</button></span>').join(''):'<span class="kr-empty">Drop printer profiles here</span>')+'</div>'+
      (I?'<button type="button" class="kr-shows" data-open="'+esc(ok)+'" aria-expanded="'+open+'">'+IC('chevron-right')+'Shows '+plural(n,'product')+(its.length&&!I.ro?' in '+plural(new Set(its.map(x=>x.cat)).size,'category','categories'):'')+'</button>'+
        (open?'<ul class="kr-sl">'+catsOf(its).map(([c,l])=>'<li><b>'+esc(c)+'</b> '+esc(l.map(x=>x.ro?x.n+' products':x.name).join(', '))+'</li>').join('')+'</ul>':''):'')+'</li>'}).join('');
  const right='<section class="kr-col kr-scol" aria-label="KDS screens"><h2>KDS screens <small class="kr-muted">'+sc.length+(a?' in the Setup Tracker':'')+'</small></h2><ul class="kr-slist">'+scards+
    '<li class="kr-add kr-addscr" data-drop="'+esc(enc('newscr'))+'" tabindex="-1"><button type="button" class="lx-sec" data-k="addscr"'+(ro?' disabled':'')+'>'+IC('plus')+'Add KDS screen</button><small class="kr-muted">or drop a profile here</small></li></ul>'+
    (a?'<p class="kr-muted kr-foot">'+IC('info')+'Screen names, locations and removals also change the venue’s devices. <button type="button" class="kr-link" data-k="hw">Open devices in the Setup Tracker</button></p>':'')+'</section>';
  const bar=document.querySelector('.lx-bar');rv.style.setProperty('--kr-top',((bar&&getComputedStyle(bar).position==='sticky'?bar.offsetHeight:0)+8)+'px');
  const grid=MODE==='grid'&&I&&!I.ro;
  el.innerHTML=head+file+chk+linkHtml(I,sc)+(grid?'<div class="kr-grid kr-gmode">'+gridHtml(I,P,sc)+right+'</div>':'<div class="kr-grid">'+left+right+'</div>')+(SEL?'<p class="kr-selbar" role="status">Picked up '+esc(dec(SEL).slice(-1)[0])+'. Click where it goes, or press Esc.</p>':'');
  if(grid){el.querySelectorAll('input[data-mixed]').forEach(x=>{x.indeterminate=true});if(refocus){const f=el.querySelector('[data-gk="'+CSS.escape(refocus)+'"]');if(f)f.focus()}}}
/* the product grid: one row per product, a tick box per printer profile, so a product can have as many as it needs.
   A category row's tick box sets or clears that profile for every product in it (a dash = some of them). */
function gridHtml(I,P,sc){const q=fold(FIND),list=q?I.list.filter(it=>fold(it.name).includes(q)||fold(it.cat).includes(q)||it.pp.some(p=>fold(p).includes(q))):I.list;
  const onScr=pp=>sc.filter(s=>pp.some(p=>has(s.pp,p))).map(s=>s.name);
  const head='<thead><tr><th scope="col" class="kr-gp">Product</th>'+P.map(p=>'<th scope="col"><span class="kr-gh">'+esc(p.n)+'</span><small>'+(p.screens.length?esc(p.screens.map(s=>s.name).join(', ')):'no screen')+'</small></th>').join('')+'<th scope="col" class="kr-gs">Shows on</th></tr></thead>';
  const body=catsOf(list).map(([cat,its])=>{const shut=SHUT.has(cat)&&!q;
    const crow='<tr class="kr-gc"><th scope="rowgroup"><button type="button" class="kr-tw" data-k="shut" data-c="'+esc(cat)+'" aria-expanded="'+!shut+'">'+IC('chevron-right')+'</button>'+esc(cat)+' <small class="kr-muted">'+its.length+'</small></th>'+
      P.map(p=>{const n=its.filter(it=>has(it.pp,p.n)).length;return'<td><input type="checkbox" data-gk="'+esc(enc('gc',cat,p.n))+'" aria-label="'+esc(p.n)+' for every product in '+esc(cat)+'"'+(n===its.length?' checked':'')+(n&&n<its.length?' data-mixed=""':'')+'></td>'}).join('')+'<td></td></tr>';
    return'<tbody>'+crow+(shut?'':its.map(it=>'<tr class="'+(it.pp.length>1?'kr-gm':'')+(it.pp.length?'':' kr-g0')+'"><th scope="row">'+esc(it.name)+(it.pp.length>1?' <small class="kr-also">'+it.pp.length+' profiles</small>':'')+'</th>'+
      P.map(p=>'<td><input type="checkbox" data-gk="'+esc(enc('gi',it.k,p.n))+'" aria-label="'+esc(p.n)+' for '+esc(it.name)+'"'+(has(it.pp,p.n)?' checked':'')+'></td>').join('')+
      '<td class="kr-gs">'+(it.pp.length?esc(onScr(it.pp).join(', ')||'no screen'):'<span class="kr-bad-t">nothing</span>')+'</td></tr>').join(''))+'</tbody>'}).join('');
  return'<section class="kr-col kr-gcol" aria-label="Product grid"><div class="kr-gtop"><h2>Products and printer profiles</h2>'+
    '<input type="search" id="kr-find" value="'+esc(FIND)+'" placeholder="Find a product, category or profile" aria-label="Find a product">'+
    '<button type="button" class="lx-sec" data-k="addprof">'+IC('plus')+'New profile</button></div>'+
    '<p class="kr-muted kr-ghelp">Tick every printer profile a product prints to. Ticking two sends it to both, for example a prep station and the pass. A category’s tick box does the whole category.</p>'+
    (list.length?'<div class="kr-gwrap"><table class="kr-gt">'+head+body+'</table></div>':'<p class="kr-empty">No products match.</p>')+'</section>'}

/* ---------- events ---------- */
rv.addEventListener('click',async e=>{if(Date.now()<NOCLICK){e.preventDefault();e.stopPropagation();return}
  const b=e.target.closest('button[data-k],button[data-open]');
  if(b){const k=b.dataset.k,i=+b.dataset.i,p=b.dataset.p;e.stopPropagation();
    if(b.dataset.open){const o=b.dataset.open;OPEN.has(o)?OPEN.delete(o):OPEN.add(o);draw();return}
    if(k==='undo')undo();
    else if(k==='clear'){if(confirm('Forget the uploaded import? Download it first if you changed it.')){snap();F=null;persist();MSG='';draw()}}
    else if(k==='dlimp')dlImport();
    else if(k==='dlsheet')dlSheet();
    else if(k==='hw'){const a=venue();if(a){go('setup');OV.open(a.id)}}
    else if(k==='addscr'){addScreen([]);draw()}
    else if(k==='rmscr'){const s=screens().find(x=>x.i===i);if(s&&confirm('Remove “'+s.name+'”?'+(s.dev?' It is also taken off the venue’s devices in the Setup Tracker.':'')+' (Undo puts it back.)')){snap();changeScreens(L=>{L.splice(i,1)});MSG='Removed “'+s.name+'”.';draw()}}
    else if(k==='type'){snap();changeScreens((L,R)=>{const t=R(i);if(t)t.type=b.dataset.t});draw()}
    else if(k==='unpp'){snap();changeScreens((L,R)=>{const t=R(i);if(t)t.pp=without(t.pp,p)});draw()}
    else if(k==='addprof'){const n=clean(prompt('Name of the new printer profile (as in Back Office, Settings > Hardware > Printing):',''));if(n){snap();if(!has(X.extra,n))X.extra.push(n);persist();draw()}}
    else if(k==='ren')renameProfile(p);
    else if(k==='send')sendLink();
    else if(k==='mode'){MODE=b.dataset.m;LS.set('kr-view',MODE);SEL=null;draw()}
    else if(k==='shut'){const c=b.dataset.c;SHUT.has(c)?SHUT.delete(c):SHUT.add(c);draw()}
    else if(k==='relink'){MSG='';loadLink(true)}
    else if(k==='apply'){const r=LINK&&LINK.kdsRevisions;if(r&&r.length)applyRev(r[r.length-1])}
    else if(k==='dismiss'){const r=LINK&&LINK.kdsRevisions,a=venue();if(r&&r.length&&a){LS.set('kr-applied:'+a.id,r[r.length-1].at);draw()}}
    else if(k==='del')deleteProfile(p);
    return}
  // click-to-pick, click-to-drop
  const dz=e.target.closest('[data-drag]');
  if(SEL&&!(dz&&dz.dataset.drag===SEL)){const sk=dec(SEL)[0],dk=dz?dec(dz.dataset.drag)[0]:'';
    // a product or category picked up, then a profile's chip clicked: that's "put it in this profile"
    let t=dz&&!dz.dataset.drop&&!((sk==='ct'||sk==='pr')&&dk==='pf')?null:resolve(e.target.closest('[data-drop]'),sk);
    if(t){const s=SEL;SEL=null;drop(s,t.dataset.drop,e.ctrlKey||e.metaKey||COPY);return}}
  if(dz){SEL=SEL===dz.dataset.drag?null:dz.dataset.drag;draw();return}
  if(SEL&&!e.target.closest('input,label')){SEL=null;draw()}});
rv.addEventListener('keydown',e=>{if(view()!=='routing')return;
  if(e.key==='Escape'&&SEL){SEL=null;draw();return}
  if((e.key==='Enter'||e.key===' ')&&!/^(INPUT|BUTTON|SELECT|TEXTAREA)$/.test(e.target.tagName)){const t=e.target.closest('[data-drag],[data-drop]');if(t){e.preventDefault();t.click()}}
  if(e.key==='Enter'&&e.target.matches('input[data-f]'))e.target.blur()});
rv.addEventListener('change',async e=>{const t=e.target;
  if(t.id==='kr-copy'){COPY=t.checked;return}
  if(t.dataset.gk){const [k,a1,p]=dec(t.dataset.gk),I=items();if(!I||I.ro)return;
    const its=k==='gc'?I.list.filter(it=>it.cat===a1):[I.map.get(a1)].filter(Boolean);if(!its.length)return;snap();
    its.forEach(it=>{if(t.checked){if(!has(it.pp,p))setPP(it,it.pp.concat([p]))}else if(has(it.pp,p))setPP(it,without(it.pp,p))});persist();
    MSG=(t.checked?'Added ':'Took ')+(k==='gc'?plural(its.length,'product')+' in '+a1:'“'+its[0].name+'”')+(t.checked?' to ':' off ')+p+'.';draw();return}
  if(t.id==='kr-file'&&t.files[0]){await upload(t.files[0]);t.value='';return}
  if(t.dataset.f){const i=+t.dataset.i,f=t.dataset.f,v=clean(t.value);snap();changeScreens(L=>{if(L[i])L[i][f]=v});}});
rv.addEventListener('input',e=>{if(e.target.id!=='kr-find')return;FIND=e.target.value;clearTimeout(rv._ft);rv._ft=setTimeout(()=>{const pos=e.target.selectionStart;const t=document.activeElement;t.blur();draw();const f=g('kr-find');if(f){f.focus();try{f.setSelectionRange(pos,pos)}catch(x){}}},250)});
rv.addEventListener('focusout',()=>{if(DIRTY)setTimeout(()=>{const ae=document.activeElement;if(!(ae&&rv.contains(ae)&&/^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName)))draw()},0)});
// a file dropped anywhere on the view
rv.addEventListener('dragover',e=>{if(view()==='routing'&&[...(e.dataTransfer&&e.dataTransfer.types||[])].includes('Files')){e.preventDefault();rv.classList.add('kr-filedrop')}});
rv.addEventListener('dragleave',e=>{if(!rv.contains(e.relatedTarget))rv.classList.remove('kr-filedrop')});
rv.addEventListener('drop',e=>{rv.classList.remove('kr-filedrop');const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];if(f){e.preventDefault();upload(f)}});
async function upload(file){try{const nf=readBook(new Uint8Array(await file.arrayBuffer()),file.name);snap();F=nf;persist();
    const I=items();MSG='Read '+plural(I.list.length,'product')+' from “'+file.name+'”'+(I.mods?' ('+plural(I.mods,'modifier')+' left as they are)':'')+'.';OPEN=new Set()}
  catch(err){MSG=err.message||String(err)}draw()}

/* pointer drag: mouse, pen and touch; a ghost follows the pointer and the drop target under it lights up */
let D=null,NOCLICK=0;
// a profile chip on a screen is a drop target for products (put them in that profile); for a dragged profile it's the screen
function resolve(t,kind){if(t&&(kind==='pf'||kind==='sp')&&t.dataset.drag)t=t.parentElement.closest('[data-drop]');return t||null}
rv.addEventListener('pointerdown',e=>{if(e.button)return;const s=e.target.closest('[data-drag]');if(!s||e.target.closest('button,input,a'))return;
  D={s,id:s.dataset.drag,x:e.clientX,y:e.clientY,on:false,over:null,gh:null}});
window.addEventListener('pointermove',e=>{if(!D)return;
  if(!D.on){if(Math.hypot(e.clientX-D.x,e.clientY-D.y)<6)return;D.on=true;const r=D.s.getBoundingClientRect(),gh=D.s.cloneNode(true);
    gh.className+=' kr-ghost';gh.removeAttribute('data-drop');gh.style.width=Math.min(r.width,280)+'px';document.body.appendChild(gh);D.gh=gh;D.dx=e.clientX-r.left;D.dy=e.clientY-r.top;
    document.body.classList.add('kr-dragging');rv.dataset.dragk=dec(D.id)[0]}
  e.preventDefault();D.gh.style.transform='translate('+(e.clientX-D.dx)+'px,'+(e.clientY-D.dy)+'px)';
  D.gh.hidden=true;let t=document.elementFromPoint(e.clientX,e.clientY);D.gh.hidden=false;t=resolve(t&&t.closest('#lx-routing [data-drop]'),dec(D.id)[0]);
  if(t&&t.contains(D.s)&&dec(D.id)[0]==='sp')t=null;
  if(t!==D.over){if(D.over)D.over.classList.remove('kr-over');D.over=t;if(t)t.classList.add('kr-over')}
  D.copy=e.ctrlKey||e.metaKey||COPY;D.gh.dataset.copy=D.copy?'1':'';
  const m=40;if(e.clientY<m)window.scrollBy(0,-12);else if(e.clientY>innerHeight-m)window.scrollBy(0,12)},{passive:false});
function endDrag(e,ok){if(!D)return;const d=D;D=null;if(!d.on)return;
  d.gh.remove();document.body.classList.remove('kr-dragging');delete rv.dataset.dragk;if(d.over)d.over.classList.remove('kr-over');NOCLICK=Date.now()+250;
  if(ok&&d.over){SEL=null;drop(d.id,d.over.dataset.drop,e.ctrlKey||e.metaKey||COPY)}}
window.addEventListener('pointerup',e=>endDrag(e,true));window.addEventListener('pointercancel',e=>endDrag(e,false));
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&D&&D.on)endDrag(e,false)});

/* ---------- renaming and deleting profiles (in products, screens and new profiles alike) ---------- */
function renameProfile(p){const n=clean(prompt('Rename printer profile “'+p+'” to:',p));if(!n||n===p)return;snap();
  const I=items();if(I&&!I.ro)I.list.filter(it=>has(it.pp,p)).forEach(it=>setPP(it,it.pp.map(x=>fold(x)===fold(p)?n:x).filter((x,i,a)=>a.findIndex(y=>fold(y)===fold(x))===i)));
  X.extra=X.extra.map(x=>fold(x)===fold(p)?n:x);persist();
  changeScreens(L=>L.forEach((d,i)=>{const t=d.kds||(d.role?null:d);if(t&&t.pp&&has(t.pp,p))t.pp=without(t.pp,n).map(x=>fold(x)===fold(p)?n:x)}));
  const a=venue();MSG='Renamed “'+p+'” to “'+n+'”.'+(a&&(a.printers||[]).some(x=>fold(x.name)===fold(p))?' The Setup Tracker’s printer is still called “'+p+'”; rename it there if it’s the same thing.':'');draw()}
function deleteProfile(p){const I=items(),n=I&&!I.ro?I.list.filter(it=>has(it.pp,p)).length:0,s=screens().filter(x=>has(x.pp,p)).length;
  if(!confirm('Delete printer profile “'+p+'”? It comes off '+plural(n,'product')+' and '+plural(s,'screen')+'.'))return;snap();
  if(I&&!I.ro)I.list.filter(it=>has(it.pp,p)).forEach(it=>setPP(it,without(it.pp,p)));X.extra=without(X.extra,p);persist();
  if(s)changeScreens(L=>L.forEach(d=>{const t=d.kds||(d.role?null:d);if(t&&t.pp)t.pp=without(t.pp,p)}));
  const a=venue();MSG='Deleted “'+p+'”.'+(a&&(a.printers||[]).some(x=>fold(x.name)===fold(p))?' It is still a printer in the Setup Tracker.':'');draw()}

/* ---------- downloads ---------- */
async function saveBlob(blob,fn){let dl=null;try{dl=window.claude&&window.claude.use?await window.claude.use('downloads'):null}catch(e){}
  if(dl){try{await dl.save({filename:fn,data:blob});return true}catch(e){return false}}
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=fn;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);return true}
const base=()=>{const a=venue();return(a?a.name:F?F.name.replace(/\.[^.]+$/,''):'Venue').replace(/[\\/:*?"<>|]+/g,'').trim()};
const csvCell=v=>{v=v==null?'':String(v);return/[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
async function dlImport(){if(!F)return;const aoa=F.pre.concat([F.head],F.rows),stem=F.name.replace(/\.[^.]+$/,'').replace(/ - KDS routed$/,'')+' - KDS routed';
  if(F.ext==='csv'){const t='﻿'+aoa.map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n';if(await saveBlob(new Blob([t],{type:'text/csv;charset=utf-8'}),stem+'.csv'))MSG='Saved “'+stem+'.csv”.'}
  else{const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(aoa),(F.sheet||'Products').slice(0,31));
    if(await saveBlob(new Blob([XLSX.write(wb,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),stem+'.xlsx'))MSG='Saved “'+stem+'.xlsx”.'}
  draw()}
async function dlSheet(){const a=venue(),I=items(),sc=screens(),P=profiles(I,sc),ch=checks(I,P,sc),wb=XLSX.utils.book_new();
  const sheet=(name,aoa,w)=>{const ws=XLSX.utils.aoa_to_sheet(aoa);ws['!cols']=w.map(x=>({wch:x}));XLSX.utils.book_append_sheet(wb,ws,name)};
  const its=s=>I?I.list.filter(it=>it.pp.some(p=>has(s.pp,p))):[];
  const steps=[['KDS setup: '+(a?a.name:base()),'',''],['Made '+new Date().toLocaleDateString('en-AU',{day:'numeric',month:'short',year:'numeric'})+' with Menu Hauler · KDS routing','',''],['','',''],['Done?','Where','Step'],
    ['☐','Back Office','Import the product file “'+(F?F.name.replace(/\.[^.]+$/,'')+' - KDS routed':'(the venue’s import)')+'” so every product carries its printer profiles.'],
    ['☐','Back Office · Settings > Hardware > Printing','Check these printer profiles exist: '+(P.map(p=>p.n).join(', ')||'(none yet)')+'.'],
    ['☐','Back Office · Settings > Features > Kitchen Display','Select Enable.']];
  sc.forEach(s=>{steps.push(['','',''],['☐','Back Office · Settings > Locations > '+(s.loc||'(location)')+' > Kitchen Displays','Create “'+s.name+'”, Display Type '+s.type+', Save.'],
    ['☐','On the screen','Open the Oolio KDS app or kds.oolio.io, scan the QR code with a phone and confirm the 8-digit code.'],
    ['☐','On the screen','Pick the location, then the device “'+s.name+'”, then tick printer profiles: '+(s.pp.join(', ')||'NONE YET (needs at least one)')+'.'],
    ['☐','On the screen · Settings > General','Check Display Type is '+s.type+'.'],
    ['☐','Test','Ring up '+(its(s).slice(0,3).map(x=>x.ro?x.cat:x.name).join(', ')||'an item')+' on a POS and check it lands on “'+s.name+'”.'])});
  sheet('Build steps',steps,[7,52,90]);
  sheet('Screens',[['Screen','Location','Display type','Printer profiles','Products shown','Categories']].concat(sc.map(s=>{const l=its(s);return[s.name,s.loc,s.type,s.pp.join(', '),l.reduce((t,x)=>t+x.n,0),[...new Set(l.map(x=>x.cat))].join(', ')]})),[24,16,12,40,14,70]);
  const rows=[['Screen','Display type','Printer profile','Category','Product']];
  sc.forEach(s=>s.pp.forEach(p=>{const l=I?I.list.filter(it=>has(it.pp,p)):[];if(!l.length)rows.push([s.name,s.type,p,'','(no products yet)']);
    catsOf(l).forEach(([c,xs])=>xs.forEach(x=>rows.push([s.name,s.type,p,c,x.ro?x.n+' products':x.name])))}));
  sheet('What each screen shows',rows,[24,12,24,24,40]);
  sheet('Printer profiles',[['Printer profile','KDS screens','Printer (Setup Tracker)','Products','Categories']].concat(P.map(p=>[p.n,p.screens.map(s=>s.name).join(', '),p.printer?[p.printer.name,p.printer.loc,p.printer.ip&&p.printer.ip!=='1.1.1.1'?'IP '+p.printer.ip:''].filter(Boolean).join(' · '):'',p.count,[...new Set(p.items.map(x=>x.cat))].join(', ')])),[26,36,36,10,70]);
  if(I&&!I.ro)sheet('Products',[['Product','Category','Printer profiles','KDS screens']].concat(I.list.map(it=>[it.name,it.cat,it.pp.join(', '),sc.filter(s=>it.pp.some(p=>has(s.pp,p))).map(s=>s.name).join(', ')])),[36,24,36,36]);
  sheet('Checks',[['Level','Check','What to do','Which']].concat(ch.length?ch.map(([l,t,h,x])=>[l==='bad'?'Fix':l==='warn'?'Check':'Note',t,h,x.join(', ')]):[['OK','No problems found','','']]),[8,40,70,80]);
  const fn=base()+' - KDS setup sheet.xlsx';
  if(await saveBlob(new Blob([XLSX.write(wb,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),fn))MSG='Saved “'+fn+'”.';draw()}

if(OV&&OV.on)OV.on(()=>draw());
// "Open KDS routing" in the Setup Tracker's checklist: make that venue the active one first
document.addEventListener('click',e=>{const a=e.target.closest('a[data-kr-venue]');if(a&&OV&&a.dataset.krVenue&&OV.activeId!==a.dataset.krVenue)OV.setActive(a.dataset.krVenue)},true);
window.addEventListener('hashchange',()=>{MSG='';draw()});
draw();
window.__krTest={items,screens,profiles,drop,load,linkBody,revDiff,applyRev,set LINK(v){LINK=v;LINKFOR=(OV&&OV.activeId)||''},get F(){return F},set F(v){F=v},readBook};
})();
