/* Menu Hauler: import an "Oolio Setup and Training Guide" (the HubSpot Breeze prompt's output, saved as .html) into a venue.
   The standard is the Glendon St Cafe guide of 30 Nov 2026: a title "<Venue> - Oolio Setup and Training Guide - <date>",
   sections 1-9 (ids glance, identity, scope, hardware, menu, diagrams, training, launch, sources) and the tables listed in SPEC.
   Every import first checks the file against SPEC:
   - errors (a section, table or key row missing, not a guide at all) stop the import, and say the Breeze prompt's output
     has changed shape, so either the prompt or this file needs updating;
   - warnings (an optional row missing, the venue name or postcode not matching) are shown on the review screen.
   Reading is rules only (no AI, no cost). Nothing is saved until the review screen's "Fill in" button: each change has its
   own tick box, values already on the venue are only replaced when ticked, notes are added to (an earlier guide's block is
   replaced), and no step is ever ticked done. The save goes through OolioVenues.save, so it is one timeline entry with Undo.
   Entry points: window.mhGuideImport(venueId?), dropping the .html on Home or the Setup Tracker, the venue record card and
   the tracker's "Import setup guide" button. window.GuideImport = {check, read, plan} for _test-guide.html.
   build_apps.py puts this after venue-record.js. Ids and classes start gi-. */
(()=>{
const g=id=>document.getElementById(id),OV=window.OolioVenues;
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean=s=>String(s==null?'':s).replace(/\u00a0/g,' ').replace(/\s+/g,' ').trim();
const IC=n=>window.mhIcon?window.mhIcon(n):'';
const STANDARD='Glendon St Cafe guide, 30 November 2026';
const MARK='From setup guide';
const MONTHS=['january','february','march','april','may','june','july','august','september','october','november','december'];
const cut=(s,n)=>{s=clean(s);return s.length>n?s.slice(0,n-1).replace(/\s+\S*$/,'')+'…':s};
const strip=s=>clean(s).replace(/^(?:(?:DR|QI|RS|SC|MI)(?:\/(?:DR|QI|RS|SC|MI))*:\s*)/,'');
function isoOf(s){const m=String(s||'').match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})\b/i);
  return m?m[3]+'-'+String(MONTHS.indexOf(m[2].toLowerCase())+1).padStart(2,'0')+'-'+m[1].padStart(2,'0'):''}
function abnOk(a){const d=String(a).replace(/\D/g,'');if(d.length!==11)return false;const w=[10,1,3,5,7,9,11,13,15,17,19];let s=0;for(let i=0;i<11;i++)s+=((+d[i])-(i===0?1:0))*w[i];return s%89===0}
const fold=s=>clean(s).toLowerCase().replace(/&/g,' and ').replace(/\bst\b\.?/g,'street').replace(/\bcafé\b/g,'cafe').replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
function sameName(a,b){a=fold(a);b=fold(b);if(!a||!b)return 0;if(a===b)return 1;const A=new Set(a.split(' ')),B=b.split(' ');const hit=B.filter(w=>A.has(w)).length;return hit/Math.max(A.size,B.length)}

/* ---------- the standard ---------- */
const SPEC=[
 {id:'glance',n:1,t:'At a glance',h:/at a glance/i,tables:[{key:'glance',head:/^question/i,what:'“Question | Answer” table',
   rows:{products:/oolio products/i,service:/service model|dine-in/i,online:/online store|\bqr\b/i,delivery:/delivery/i,pos:/fixed pos|tablets/i,pay:/payments|mpos/i,expect:/key expectation/i,stage:/implementation stage/i,dates:/important dates|next.*dates/i,block:/blockers/i},
   req:['products','service','pay','dates']}]},
 {id:'identity',n:2,t:'Venue identity and contacts',h:/venue identity|contacts/i,tables:[{key:'id',head:/^item/i,what:'“Item | Verified record” table',
   rows:{site:/trading name/i,legal:/legal entity|\babn\b/i,phone:/phone/i,owner:/^owner|decision/i,manager:/manager|champion/i,consultant:/consultant/i,oolio:/oolio responsib/i,opening:/opening|record dates/i,hours:/hours/i,logistics:/install and training|logistics/i,network:/network/i},
   req:['site','legal','phone','owner']}]},
 {id:'scope',n:3,t:'Customer expectations and scope',h:/expectations|scope/i,tables:[{key:'scope',head:/scope|lane/i,what:'“Scope lane” table',
   rows:{launch:/launch req/i,promises:/promise/i,menu:/menu prep/i,future:/future|optional/i,migration:/migration|multi-site/i},req:[]}]},
 {id:'hardware',n:4,t:'Hardware, payments and integrations',h:/hardware/i,tables:[
   {key:'hw',head:/area|item/i,head2:/qty|purpose/i,what:'“Area / item | Qty and purpose” hardware table',rows:{printer:/printer/i,eftpos:/eftpos|payment term/i,kds:/kds|kitchen display/i},req:['printer']},
   {key:'money',head:/^source/i,what:'commercial reconciliation table',rows:{},req:[],opt:true},
   {key:'paydec',head:/^topic/i,what:'“Topic | Recorded requirement” payments table',rows:{posp:/pos-initiated/i,tip:/tipping|moto|surcharge/i,rates:/rates/i,kyc:/kyc/i,xero:/xero/i,online:/online|\bqr\b|delivery/i,res:/reservation|inventory/i},req:['kyc']}]},
 {id:'menu',n:5,t:'Menu builder’s working brief',h:/menu builder/i,tables:[
   {key:'menu',head:/^area/i,what:'“Area | Customer examples | Suggested build check” menu table',rows:{blank:/blank/i},req:[]},
   {key:'route',head:/^issue/i,what:'“Issue | Evidence” routing and permissions table',rows:{profile:/profile|routing/i,courses:/course/i,users:/users|permission/i,hygiene:/hygiene/i,limits:/spreadsheet|limits/i},req:['users']}]},
 {id:'diagrams',n:6,t:'Simple visual diagrams',h:/diagram/i,opt:true,tables:[]},
 {id:'training',n:7,t:'Front-end and back-office training plan',h:/training plan/i,tables:[{key:'trn',head:/audience|topic/i,what:'“Audience / topic | Practical exercise” table',rows:{},req:[]}]},
 {id:'launch',n:8,t:'Launch readiness and handover',h:/launch readiness|handover/i,tables:[
   {key:'dates',head:/milestone/i,what:'“Milestone | State” dates table',rows:{},req:[]},
   {key:'gates',head:/gate|blocker/i,what:'“Gate / blocker | Owner” open decisions table',rows:{},req:[]}]},
 {id:'sources',n:9,t:'Sources and missing information',h:/sources/i,tables:[{key:'src',head:/^source/i,what:'“Source | Date” source register',rows:{},req:[]}]}];

/* ---------- reading the file ---------- */
async function textOf(file){const buf=await file.arrayBuffer();let t=new TextDecoder('utf-8').decode(buf);
  // Breeze's download is sometimes Windows-1252 (bullets and curly quotes turn into U+FFFD as UTF-8)
  if((t.match(/\uFFFD/g)||[]).length>3){try{t=new TextDecoder('windows-1252').decode(buf)}catch(e){}}
  return t.replace(/\uFFFD/g,'')}
const T=el=>el?clean(el.textContent):'';
function tablesOf(sec){return[...sec.querySelectorAll('table')].map(tb=>{const rows=[...tb.querySelectorAll('tr')];
  const head=rows.length&&rows[0].querySelector('th')?[...rows[0].children].map(T):[];
  const body=rows.slice(head.length?1:0).map(r=>({cells:[...r.children].map(T),el:[...r.children]})).filter(r=>r.cells.some(Boolean));
  let h3=tb.previousElementSibling;while(h3&&!/^H[23]$/.test(h3.tagName))h3=h3.previousElementSibling;
  return{el:tb,head,rows:body,h3:h3&&h3.tagName==='H3'?T(h3):''}})}
function sectionOf(doc,s){let el=doc.getElementById(s.id);if(el&&el.tagName!=='SECTION')el=el.closest('section')||el;
  if(!el){const h=[...doc.querySelectorAll('h2')].find(x=>new RegExp('^\\s*'+s.n+'\\.').test(T(x))&&s.h.test(T(x)))||[...doc.querySelectorAll('h2')].find(x=>s.h.test(T(x)));
    if(h)el=h.closest('section')||(()=>{const w=doc.createElement('section');let n=h.nextElementSibling;while(n&&n.tagName!=='H2'){const nx=n.nextElementSibling;w.appendChild(n.cloneNode(true));n=nx}return w})()}
  return el}
function check(html){const doc=new DOMParser().parseFromString(html,'text/html'),errors=[],warnings=[],R={doc,sec:{},tab:{},row:{}};let found={sec:0,tab:0,row:0},want={sec:0,tab:0,row:0};
  const title=clean((doc.querySelector('h1')||{}).textContent||doc.title),tm=title.match(/^(.+?)\s+[-–—]\s+Oolio Setup and Training Guide\s+[-–—]\s+(.+)$/i);
  if(!tm){errors.push('The title isn’t “<Venue> - Oolio Setup and Training Guide - <date>”'+(title?' (it says “'+cut(title,80)+'”)':'')+'. This doesn’t look like a setup guide from the Breeze prompt.');return{ok:false,errors,warnings,R,found,want}}
  R.name=clean(tm[1]);R.dateText=clean(tm[2]);R.date=isoOf(R.dateText);if(!R.date)warnings.push('The date in the title (“'+R.dateText+'”) couldn’t be read.');
  SPEC.forEach(s=>{want.sec++;const el=sectionOf(doc,s);if(!el){(s.opt?warnings:errors).push('Section '+s.n+' (“'+s.t+'”) is missing.');s.tables.forEach(t=>{want.tab++;want.row+=t.req.length});return}
    found.sec++;R.sec[s.id]=el;const TB=tablesOf(el);
    s.tables.forEach(t=>{want.tab++;const tb=TB.find(x=>x.head.length&&t.head.test(x.head[0])&&(!t.head2||t.head2.test(x.head[1]||'')));
      if(!tb){(t.opt?warnings:errors).push('Section '+s.n+' (“'+s.t+'”) has no '+t.what+'.');return}
      if(tb.head.length<2)errors.push('Section '+s.n+': the '+t.what+' has only one column.');
      found.tab++;R.tab[t.key]=tb;R.row[t.key]={};
      if(!tb.rows.length)warnings.push('Section '+s.n+': the '+t.what+' has no rows.');
      Object.entries(t.rows).forEach(([k,re])=>{const req=t.req.includes(k);if(req)want.row++;const r=tb.rows.find(x=>re.test(x.cells[0]||''));
        if(r){R.row[t.key][k]=r;if(req)found.row++}else (req?errors:warnings).push('Section '+s.n+': row “'+(re.source.replace(/\\b|\^|\\/g,'').split('|')[0])+'” '+(req?'is missing from':'wasn’t found in')+' the '+t.what+'.')})})});
  return{ok:!errors.length,errors,warnings,R,found,want}}

/* ---------- turning the guide into venue values ---------- */
const cell=(R,t,k,i)=>{const r=R.row[t]&&R.row[t][k];return r?(r.cells[i==null?1:i]||''):''};
const rowsOf=(R,t)=>R.tab[t]?R.tab[t].rows:[];
function linksIn(el){return el?[...el.querySelectorAll('a[href]')].map(a=>[T(a),a.getAttribute('href')]):[]}
const STATES='NSW|VIC|QLD|SA|WA|TAS|ACT|NT';
function read(R){const V={name:R.name,date:R.date,dateText:R.dateText,steps:{},notes:{},flags:{},trsNotes:{},actions:[],sources:[],group:{},people:[]};
  const note=(step,label,txt)=>{txt=strip(txt);if(!txt)return;(V.notes[step]=V.notes[step]||[]).push((label?label+': ':'')+txt)};
  /* 2. identity */
  const site=R.row.id.site;if(site){const a=site.cells[1].match(new RegExp(',\\s*([^.]*?\\b(?:'+STATES+')\\s+\\d{4})'));if(a)V.address=clean(a[1]);
    const co=linksIn(site.el[1]).find(([,u])=>/hubspot\.com/.test(u));if(co)V.group.hubspot=co[1]}
  const legal=cell(R,'id','legal'),abn=(legal.match(/\b\d{2}\s?\d{3}\s?\d{3}\s?\d{3}\b/)||[])[0];
  if(abn){V.abn=abn.replace(/\s/g,'').replace(/(\d{2})(\d{3})(\d{3})(\d{3})/,'$1 $2 $3 $4');V.abnOk=abnOk(abn)}
  const ln=legal.match(/legal (?:entity )?name(?: is| recorded as|:)?\s+[“"]?([A-Z][^.;“”"]*?(?:Pty\.? Ltd\.?|Limited|Ltd|Trust|Partnership))/i);if(ln)V.legal=clean(ln[1]);
  if(legal)note('biz-abn','',legal);
  const ph=R.row.id.phone;if(ph){const L=linksIn(ph.el[1]);const tel=L.find(([,u])=>/^tel:/.test(u));if(tel)V.phone=tel[0];
    const web=L.find(([,u])=>/^https?:/.test(u)&&!/hubspot\.com/.test(u));if(web)V.website=web[1];note('biz-contact','Phone and website',ph.cells[1])}
  const ow=R.row.id.owner;if(ow){const L=linksIn(ow.el[1]),c=ow.cells[1];const nm=(L.find(([,u])=>/hubspot\.com/.test(u))||[])[0]||clean(c.split(/,|\(| - /)[0]);
    const em=(L.find(([,u])=>/^mailto:/.test(u))||[])[0]||(c.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)||[])[0]||'';V.owner={name:nm,email:em,role:'Owner',text:c};
    if(/text/i.test(c)&&/prefer/i.test(c))V.owner.prefers='prefers text';V.people.push(nm)}
  const mg=R.row.id.manager;if(mg){const c=mg.cells[1],nm=clean(c.split(/,|\(| - /)[0]);if(nm&&nm.length<40){V.manager={name:nm,role:/champion/i.test(c)?'Manager / POS champion':'Manager',text:c};V.people.push(nm)}}
  const cons=cell(R,'id','consultant'),olo=cell(R,'id','oolio'),opening=cell(R,'id','opening');
  V.groupNotes=[V.owner&&'Owner: '+V.owner.name,V.manager&&'Manager: '+V.manager.name,cons&&'Menu consultant: '+cons,olo&&'Oolio: '+olo,opening&&'Dates on record: '+opening].filter(Boolean).map(x=>cut(x,400)).join('\n');
  note('prep-gmb','Hours',cell(R,'id','hours'));note('prep-hw','Network',cell(R,'id','network'));
  const logi=cell(R,'id','logistics');
  /* 1. at a glance + scope */
  const gl=k=>cell(R,'glance',k);
  note('prep-csp','Products',gl('products'));note('prep-csp','Stage',gl('stage'));note('prep-csp','Blockers',gl('block'));
  note('prep-csp','Launch scope',cell(R,'scope','launch'));note('prep-csp','Later / optional',cell(R,'scope','future'));note('prep-csp','Sales promises',cell(R,'scope','promises'));
  note('pos-orders','',gl('service'));note('ecom-confirm','Online / QR',gl('online'));note('ecom-confirm','Delivery',gl('delivery'));
  const all=(gl('products')+' '+gl('pay')+' '+cell(R,'paydec','tip')+' '+cell(R,'paydec','xero')+' '+gl('online'));
  if(/loyalty/i.test(gl('products')))V.flags.loyalty=true;
  if(gl('online')&&/online (?:store|ordering|ticket)|oolio online/i.test(gl('online'))&&!/^MI:\s*no\b/i.test(gl('online')))V.flags.ecom=true;
  const mpos=gl('pay').match(/MPOS[^.]{0,40}/i);if(mpos)V.flags.mpos=!/n\/a|not|\bno\b|none/i.test(mpos[0]);
  const moto=all.match(/MOTO[^.;]{0,12}/i);if(moto)V.flags.moto=!/\bno\b|n\/a|not/i.test(moto[0]);
  if((R.row.paydec&&R.row.paydec.xero)||/xero|sevenrooms|nowbookit|deputy/i.test(gl('products')))V.flags.integ=true;
  /* 4. hardware */
  const hw=rowsOf(R,'hw'),devs=[];let pos=0;
  const hwOf=s=>/ipad/i.test(s)?'iPad':/15\.6|touch pc/i.test(s)?'Oolio 15.6" Touch PC':/sunmi/i.test(s)?(/8\.7/.test(s)?'Sunmi 8.7" NFC (roaming)':'Sunmi 15.6"'):/l3|handheld/i.test(s)?'L3 handheld':/android/i.test(s)?'11" Android tablet':/windows/i.test(s)?'Windows':'Other';
  const title=s=>clean(s).split(' ').map(w=>/^ipad$/i.test(w)?'iPad':w.charAt(0).toUpperCase()+w.slice(1)).join(' ');
  hw.forEach(r=>{const[lab,qty='',ev='']=r.cells,txt=lab+' '+qty,none=/not established|^none|^0\b|not (?:purchased|quoted|included)/i.test(qty);
    if(/printer/i.test(lab)||/network|switch|access point/i.test(lab)){note(/printer/i.test(lab)?'prn-list':'prep-hw',lab,qty+'. '+ev);return}
    if(/eftpos|payment term|terminal/i.test(lab)){note('dev-term',lab,qty+'. '+ev);return}
    if(/scanner|drawer|cash/i.test(lab)){note('dev-list',lab,qty+'. '+ev);return}
    if(none){note('dev-list',lab,qty+(ev?'. '+ev:''));return}
    const n=Math.max(1,parseInt((qty.match(/^\s*(\d+)/)||[])[1]||'1',10));
    if(/customer display|cfd|display tablet/i.test(txt)){devs.push({num:'',name:'Customer Display'+(/8\.7/.test(txt)?' - 8.7in':''),loc:clean(lab.replace(/customer display/i,''))||'Counter',hw:hwOf(txt),role:'Customer display',profile:'Customer display',prefix:'',serial:''});note('dev-list',lab,qty+'. '+ev);return}
    if(/\bkds\b|kitchen display/i.test(txt)){for(let i=0;i<n;i++)devs.push({num:'',name:'KDS '+title(lab.replace(/kds|kitchen display/ig,''))+(n>1?' '+(i+1):''),loc:clean(lab),hw:hwOf(txt),role:'KDS',profile:'KDS',prefix:'',serial:''});V.flags.kds=true;note('dev-list',lab,qty+'. '+ev);return}
    if(/kiosk/i.test(txt)){for(let i=0;i<n;i++)devs.push({num:'',name:'Kiosk'+(n>1?' '+(i+1):''),loc:clean(lab),hw:hwOf(txt),role:'Kiosk',profile:'Kiosk',prefix:'',serial:''});note('dev-list',lab,qty+'. '+ev);return}
    if(/ipad|tablet|pos|till|touch|terminal pc|handheld|sunmi/i.test(txt)){for(let i=0;i<n;i++){pos++;const nm=title(lab.replace(/\s*\/\s*/g,' ').replace(/\s+/g,' '));
        devs.push({num:String(pos),name:'POS '+pos+' - '+nm+(n>1?' '+(i+1):''),loc:clean(lab.replace(/ipad|tablet|pos|till/ig,''))||clean(lab),hw:hwOf(txt),role:'POS',profile:'POS default',prefix:String(pos),serial:''})}
      note('dev-list',lab,qty+'. '+ev);return}
    note('dev-list',lab,qty+'. '+ev)});
  if(R.row.hw.kds&&/not established|none/i.test(R.row.hw.kds.cells[1]||''))V.flags.kds=false;
  if(devs.length){devs.push({num:'',name:'OOLIO SUPPORT DEVICE',loc:'',hw:'',role:'POS',profile:'OOLIO SUPPORT PROFILE',prefix:'',serial:''});V.devices=devs;
    V.profiles=[...new Set(devs.map(d=>d.profile))].concat(V.flags.ecom?['Online']:[]).join(', ')}
  // printers: "<n> physical printer(s); <m> planned docket profiles" and the docket names ("Coffee / Sandwich Press / Kitchen")
  const pq=cell(R,'hw','printer',1),pe=cell(R,'hw','printer',2),phys=parseInt((pq.match(/(\d+)\s*(?:physical )?printers?/i)||[])[1]||'0',10);
  const txtAll=T(R.sec.menu)+' '+T(R.sec.scope)+' '+T(R.sec.hardware);
  const dk=txtAll.match(/((?:[A-Z][A-Za-z]+(?: [A-Z][a-z]+)*)(?:\s*\/\s*[A-Z][A-Za-z]+(?: [A-Z][a-z]+)*)+)\s+as\s+(?:\w+\s+)?separate dockets/)||txtAll.match(/dockets?\s*\(((?:[A-Z][\w ]+)(?:\s*\/\s*[A-Z][\w ]+)+)\)/);
  const dockets=dk?dk[1].split(/\s*\/\s*/).map(clean).filter(Boolean):[];
  const kind=/impact|u220/i.test(pq+pe)?'Impact':'Thermal';
  if(dockets.length&&(phys===1||!phys)){V.printers=dockets.map((n,i)=>({name:n,kind,ip:'1.1.1.1',fb:'',loc:'Counter · '+(i?'same physical printer':'one physical printer')+(i===dockets.length-1?', also receipts':''),use:i===dockets.length-1?'':'Dockets'}))}
  else if(phys>0){V.printers=Array.from({length:phys},(_,i)=>({name:phys>1?'Kitchen '+(i+1):'Kitchen',kind,ip:'1.1.1.1',fb:phys>1?(i%2?'Kitchen '+i:'Kitchen '+(i+2<=phys?i+2:i)):'',loc:'',use:''}))}
  if(dockets.length){const dr=dockets.filter(n=>/coffee|bar|barista|drink|bev/i.test(n)),fd=dockets.filter(n=>!dr.includes(n));V.workflow={drinks:dr.join(', '),food:fd.join(', ')}}
  const prof=cell(R,'route','profile');if(prof)V.workflow=Object.assign(V.workflow||{},{confirm:cut(strip(prof),300)});
  rowsOf(R,'money').forEach(r=>note('prep-hubspot',r.cells[0],r.cells[1]+(r.cells[2]?' ('+strip(r.cells[2])+')':'')));
  const pd=k=>cell(R,'paydec',k);note('pay-merchant','Rates',pd('rates'));note('pay-merchant','Tipping / MOTO / surcharge',pd('tip'));note('dev-term','Pairing',pd('posp'));
  const kyc=pd('kyc');if(kyc){V.kyc=/\bapproved\b/i.test(kyc)&&!/not (?:yet )?approved/i.test(kyc)?'Approved':/not started/i.test(kyc)?'Not started':'Pending';note('ecom-kyc','',kyc)}
  note('ecom-confirm','Channels',pd('online'));note('prep-csp','Xero / other',pd('xero'));note('prep-csp','Reservations / inventory',pd('res'));
  /* 5. menu */
  const blank=R.row.menu&&R.row.menu.blank;if(blank)note('menu-import','Blank prices',blank.cells[1]+' '+(blank.cells[2]||''));
  rowsOf(R,'menu').filter(r=>r!==blank&&/\bMI:/.test(r.cells.slice(1).join(' '))).forEach(r=>{const mi=r.cells.slice(1).map(c=>(c.match(/MI:\s*([^]*?)(?=\b(?:SC|DR|QI|RS):|$)/)||[])[1]).filter(Boolean).join(' ');note('menu-import',r.cells[0],cut(mi,260))});
  note('menu-import','Import hygiene',cut(cell(R,'route','hygiene'),300));note('menu-import','Spreadsheet limits',cut(cell(R,'route','limits'),300));
  const chk=R.sec.menu?[...R.sec.menu.querySelectorAll('ul li')].map(T).filter(Boolean):[];if(chk.length)note('menu-import','Before import',chk.join(' / '));
  note('menu-roles','',cell(R,'route','users'));note('pos-courses','',cell(R,'route','courses'));
  /* 7. training */
  const trnP=R.sec.training?[...R.sec.training.querySelectorAll(':scope > p')].map(T).filter(Boolean):[];
  V.trsNote=[...trnP.filter(p=>/^recorded|^suggested sign-off|^missing/i.test(p)),logi&&'Logistics: '+logi].filter(Boolean).map(x=>cut(x,500)).join('\n');
  const TMAP=[[/loyalty/i,'tro-loyalty'],[/retail|scann|barcode/i,'tro-prod'],[/payment/i,'trp-pay'],[/correction|refund|void/i,'trp-nav'],[/back-office menu|menu change|price change/i,'tro-prod'],[/online/i,'tro-ecom'],[/report|close|end of day|end-of-day/i,'trr-sales'],[/opening|resilien|startup|incident/i,'trp-fix'],[/mixed|kitchen|docket|routing/i,'trw-print'],[/delivery|channel/i,'tro-integ'],[/size|extra|modifier|choice|sandwich/i,'trp-order'],[/service basics|dine-in|takeaway|basics/i,'trp-order']];
  rowsOf(R,'trn').forEach(r=>{const[who,ex,res,dep]=r.cells,hay=who+' '+ex,m=TMAP.find(([re])=>re.test(hay));const step=m?m[1]:'trw-other';
    const t=cut(who,60)+': '+cut(ex,260)+(res?' Expect: '+cut(res,160):'')+(dep?' Check first: '+cut(dep,160):'');V.trsNotes[step]=(V.trsNotes[step]?V.trsNotes[step]+'\n':'')+t});
  /* 8. launch */
  rowsOf(R,'dates').forEach(r=>{const[lab,state='',ev='']=r.cells,d=isoOf(lab)||isoOf(ev)||isoOf(state),prop=/propos|likely|unconfirmed|not booked|expect/i.test(state+' '+ev)&&!/\bbooked\b(?! ?\/)/i.test(state);
    const tag=d?{date:d,state:cut(state,80),proposed:prop||/original/i.test(state),text:cut(lab+': '+state+'. '+ev,300)}:null;
    if(/training/i.test(lab)&&tag&&!V.training)V.training=tag;
    else if(/install/i.test(lab)&&tag)V.install=tag;
    else if(/go-?live/i.test(lab)&&tag)V.golivePlan=tag;
    note('trn-ready','Dates',lab+': '+state+(ev?'. '+ev:''))});
  V.golive=V.golivePlan&&!/original/i.test(V.golivePlan.state)?V.golivePlan:V.install||V.golivePlan||null;
  const cust=[V.owner&&V.owner.name,V.manager&&V.manager.name,(cons.match(/^([A-Z][a-z]+)/)||[])[1]].filter(Boolean).map(n=>n.split(' ')[0].toLowerCase());
  const AMAP=[[/price|menu|choice|barcode|product/i,'trb-menu'],[/printer|routing|docket/i,'trw-print'],[/kyc|legal|abn|settlement|payment/i,'trp-pay'],[/permission|role|refund|loyalty/i,'tro-users'],[/booking|\bbook|trainer|installer|\bdates?\b/i,'trc-install'],[/internet|network|router|coverage/i,'trc-install'],[/ipad|model|licence|entitlement/i,'trw-modules'],[/online|xero|delivery|qr|integration/i,'tro-integ'],[/commercial|total|travel/i,'trc-qs']];
  rowsOf(R,'gates').forEach((r,i)=>{const[gate,own='',before='']=r.cells;if(!gate)return;const lo=own.toLowerCase();
    const who=cust.some(n=>n&&lo.includes(n))?'Customer':/internet|network|router|install/i.test(gate)&&/to confirm/i.test(own)?'Install team':'Oolio';
    const m=AMAP.find(([re])=>re.test(gate));V.actions.push({t:cut(gate,180)+(own&&!/^owner to confirm$/i.test(own)?' ('+cut(own,90)+')':'')+(before?' · before '+cut(before,60):''),who,step:m?m[1]:'trc-qs'})});
  const tests=R.sec.launch?[...R.sec.launch.querySelectorAll('ul li')].map(T).filter(Boolean):[];if(tests.length)note('trn-ready','Sign-off checklist',tests.join(' / '));
  const def=R.sec.launch?[...R.sec.launch.querySelectorAll('p')].map(T).find(p=>/^deferred/i.test(p)):'';if(def)note('fu-recap','',def);
  /* 9. sources */
  if(R.tab.src)R.tab.src.rows.forEach(r=>linksIn(r.el[0]).forEach(([t,u])=>{if(/^https?:/.test(u))V.sources.push([t||r.cells[0],u])}));
  const tk=V.sources.find(([t])=>/ticket/i.test(t)&&/pos|implementation/i.test(t));if(tk)V.group.csp=tk[1];
  const co=V.sources.find(([t])=>/^company/i.test(t));if(co)V.group.hubspot=co[1];
  const lim=R.sec.sources?[...R.sec.sources.querySelectorAll('ul li')].map(T).filter(Boolean):[];if(lim.length)note('prep-csp','Gaps in the guide',lim.slice(0,4).map(x=>cut(x,220)).join(' / '));
  return V}

/* ---------- what would change on the venue ---------- */
function mergeNote(old,add,date){old=String(old||'');const i=old.indexOf(MARK);const keep=(i>=0?old.slice(0,i):old).replace(/\s+$/,'');
  return (keep?keep+'\n\n':'')+MARK+' '+date+':\n'+add}
function plan(o,V,G){const items=[],D=V.date?new Date(V.date+'T00:00').toLocaleDateString('en-AU',{day:'numeric',month:'short',year:'numeric'}):V.dateText;
  const stepV=(s,k)=>clean((((o.steps||{})[s]||{}).v||{})[k]||''),sh=(s,k)=>clean(OV&&OV.field&&o.id?OV.field(o.id,s,k):stepV(s,k));
  const add=(area,label,now,next,apply,opts)=>{if(next==null||next===''||(Array.isArray(next)&&!next.length))return;const same=JSON.stringify(now)===JSON.stringify(next);if(same)return;
    const empty=now==null||now===''||(Array.isArray(now)&&!now.length);items.push(Object.assign({area,label,now,next,apply,on:empty,key:area+'|'+label.replace(/ \(.*$/,'')},opts||{}))};
  const F=(s,k,label,val,area)=>add(area||'Setup Tracker',label,stepV(s,k),val,P=>{((P.steps[s]=P.steps[s]||{}).v=P.steps[s].v||{})[k]=val});
  const S=(s,k,label,val,area)=>add(area||'Organisation',label,sh(s,k),val,(P,GP)=>{((P.steps[s]=P.steps[s]||{}).v=P.steps[s].v||{})[k]=val;if(GP)(GP.biz=GP.biz||{})[k]=val});
  S('biz-abn','abn','ABN'+(V.abn&&!V.abnOk?' (fails the checksum)':''),V.abn);S('biz-abn','legal','Legal entity name',V.legal);
  S('prep-csp','csp','Implementation ticket link',V.group.csp);S('prep-hubspot','hubspot','HubSpot company link',V.group.hubspot);
  F('biz-address','address','Address',V.address);F('prep-gmb','website','Website',V.website);
  if(V.owner&&V.owner.email)F('biz-contact','email','Venue email (owner’s: no venue mailbox in the guide)',V.owner.email);
  const contact=V.owner?[V.owner.name+' (owner)',V.phone,V.owner.prefers].filter(Boolean).join(', '):'';
  add('Venue','Training contact',o.contact||'',contact,P=>{P.contact=contact});
  if(V.training)add('Venue','Training date'+(V.training.proposed?' (proposed, not booked)':''),o.training||'',V.training.date,P=>{P.training=V.training.date});
  if(V.golive)add('Venue','Go-live date'+(V.golive===V.install?' (the install date)':'')+(V.golive.proposed?' (proposed)':''),o.golive||'',V.golive.date,P=>{P.golive=V.golive.date});
  const fl=o.flags||{},FN=OV&&OV.flags?Object.fromEntries(OV.flags()):{};
  Object.entries(V.flags).forEach(([k,v])=>{if(!!fl[k]===v&&k in fl)return;add('What was sold',FN[k]||k,k in fl?(fl[k]?'Yes':'No'):'',v?'Yes':'No',P=>{(P.flags=P.flags||{})[k]=v},{on:!(k in fl)||!fl[k]})});
  if(V.kyc)F('ecom-kyc','kyc','KYC status',V.kyc);
  if(V.workflow){if(V.workflow.drinks)F('prn-workflow','drinks','Drinks print to',V.workflow.drinks);if(V.workflow.food)F('prn-workflow','food','Food prints to',V.workflow.food);if(V.workflow.confirm)F('prn-workflow','confirm','Printing still to confirm',V.workflow.confirm)}
  if(V.profiles)F('prof-split','list','Device profiles',V.profiles);
  const sumD=L=>(L||[]).map(d=>d.name).join(', '),sumP=L=>(L||[]).map(p=>p.name+(p.use?' ('+p.use+')':'')).join(', ');
  if(V.devices)add('Hardware','Devices'+((o.devices||[]).length?' (replaces '+o.devices.length+')':''),sumD(o.devices),sumD(V.devices),P=>{P.devices=V.devices});
  if(V.printers)add('Hardware','Printers'+((o.printers||[]).length?' (replaces '+o.printers.length+')':''),sumP(o.printers),sumP(V.printers),P=>{P.printers=V.printers});
  const staff=[V.owner&&{name:V.owner.name,role:V.owner.role+' (decision-maker)',contact:[V.phone,V.owner.prefers&&'('+V.owner.prefers+')',V.owner.email].filter(Boolean).join(' '),done:false},V.manager&&{name:V.manager.name,role:V.manager.role,contact:'',done:false}].filter(Boolean);
  const have=new Set((o.staff||[]).map(x=>fold(x.name))),newS=staff.filter(x=>!have.has(fold(x.name)));
  if(newS.length)add('Setup Tracker','Staff list (adds '+newS.length+')',(o.staff||[]).map(x=>x.name).join(', '),(o.staff||[]).concat(newS).map(x=>x.name).join(', '),P=>{P.staff=(o.staff||[]).concat(newS)},{on:true});
  const STEPT=s=>(OV&&OV.steps&&o.id?(OV.steps(o.id).find(x=>x.id===s)||{}).t:'')||s;
  Object.entries(V.notes).forEach(([s,L])=>{const txt=L.join('\n'),old=((o.steps||{})[s]||{}).note||'',nx=mergeNote(old,txt,D);
    add('Notes','Note on “'+STEPT(s)+'”',old?'(adds to the note)':'',txt,P=>{(P.steps[s]=P.steps[s]||{}).note=nx},{on:true,note:1,key:'note:'+s})});
  const trs=o.trs||{};
  if(V.training)add('Training Session','Session date',trs.date||'',V.training.date,P=>{(P.trs=P.trs||{}).date=V.training.date});
  if(V.people.length)add('Training Session','Attendees',trs.people||'',V.people.join(', ')+(V.manager&&V.owner?'':''),P=>{(P.trs=P.trs||{}).people=V.people.map((n,i)=>n+(i===0&&V.owner?' (owner)':V.manager&&n===V.manager.name?' ('+V.manager.role.toLowerCase()+')':'')).join(', ')});
  if(V.trsNote)add('Training Session','Session plan note',trs.gnote?'(adds to the note)':'',V.trsNote,P=>{(P.trs=P.trs||{}).gnote=mergeNote(trs.gnote,V.trsNote,D)},{on:true,note:1});
  Object.entries(V.trsNotes).forEach(([s,txt])=>{const old=(trs.notes||{})[s]||'';add('Training Session','Run-sheet note: '+s,old?'(adds to the note)':'',txt,P=>{const T2=(P.trs=P.trs||{});(T2.notes=T2.notes||{})[s]=mergeNote(old,txt,D)},{on:true,note:1})});
  const haveA=new Set((trs.actions||[]).map(a=>fold(a.t))),newA=V.actions.filter(a=>!haveA.has(fold(a.t)));
  if(newA.length)add('Training Session','Action items (adds '+newA.length+')',(trs.actions||[]).length?(trs.actions.length+' already'):'',newA.map(a=>'['+a.who+'] '+a.t).join('\n'),P=>{const now=Date.now(),me=OV&&OV.me?OV.me():'';
    (P.trs=P.trs||{}).actions=(trs.actions||[]).concat(newA.map((a,i)=>({id:'a'+now.toString(36)+i+Math.random().toString(36).slice(2,4),t:a.t,who:a.who,due:'',step:a.step,done:0,at:now,by:me})))},{on:true,note:1});
  if(G){if(V.owner)add('Organisation','Organisation contact',G.contact||'',contact,(P,GP)=>{if(GP)GP.contact=contact});
    if(V.groupNotes)add('Organisation','Organisation notes (who’s who)',G.notes?'(adds to the note)':'',V.groupNotes,(P,GP)=>{if(GP)GP.notes=mergeNote(G.notes,V.groupNotes,D)},{on:true,note:1})}
  add('Venue record','Guide on file',o.guide?(o.guide.title||'')+' (imported '+new Date(o.guide.at).toLocaleDateString('en-AU')+')':'',V.name+' – '+V.dateText+(V.sources.length?' · '+V.sources.length+' source links':''),P=>{P.guide={at:Date.now(),title:V.name+' - Oolio Setup and Training Guide - '+V.dateText,date:V.date,file:V.file||'',sources:V.sources.slice(0,30),standard:STANDARD}},{on:true});
  return items}

/* ---------- the dialog ---------- */
function dlg(){return g('lx-dlg')}
function pick(){const i=document.createElement('input');i.type='file';i.accept='.html,.htm,text/html';i.onchange=()=>{if(i.files[0])start(i.files[0],PICKFOR)};i.click()}
let PICKFOR='';
async function start(file,venueId){const d=dlg();if(!d||!OV)return;let html='';
  try{html=await textOf(file)}catch(e){return show('<p class="lx-bad">That file couldn’t be read.</p>')}
  const C=check(html);
  const head='<h2>'+IC('file-check')+'Import setup guide</h2><p class="lx-cn">'+esc(file.name)+' · checked against the standard ('+esc(STANDARD)+'): '+C.found.sec+' of '+C.want.sec+' sections, '+C.found.tab+' of '+C.want.tab+' tables, '+C.found.row+' of '+C.want.row+' key rows.</p>';
  if(!C.ok)return show(head+'<div class="gi-err" role="alert"><b>This file doesn’t match the standard, so nothing was imported.</b><ul>'+C.errors.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>'+
    '<p>Either the Breeze prompt’s output has changed shape (rewrite the prompt so it keeps the 9 numbered sections and their tables), or the importer needs updating to the new layout (guide-import.js, SPEC).</p></div>'+
    (C.warnings.length?'<details><summary>'+C.warnings.length+' other thing'+(C.warnings.length>1?'s':'')+' noticed</summary><ul class="gi-warn">'+C.warnings.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></details>':''));
  const V=read(C.R);V.file=file.name;
  // which venue: the one asked for, else the best name match, else a new one
  const L=OV.list(),scored=L.map(o=>[o,sameName(o.name,V.name)]).sort((a,b)=>b[1]-a[1]);
  let target=venueId&&OV.get(venueId)?venueId:(scored[0]&&scored[0][1]>=.6?scored[0][0].id:(OV.activeId&&sameName((OV.active()||{}).name,V.name)>=.6?OV.activeId:''));
  const draw=()=>{const o=target?OV.get(target):{name:V.name,steps:{},flags:{}},G=target&&OV.groupOf?OV.groupOf(target):null,items=plan(o,V,G),W=C.warnings.slice();
    if(target){const sc=sameName(o.name,V.name);if(sc<.6)W.unshift('The guide is for “'+V.name+'” but the venue is “'+(o.name||'Untitled')+'”. Check you picked the right venue.');
      const pa=(OV.address(target).match(/\b(\d{4})\b(?!.*\d{4})/)||[])[1],pg=(String(V.address||'').match(/\b(\d{4})\b(?!.*\d{4})/)||[])[1];if(pa&&pg&&pa!==pg)W.unshift('The guide’s postcode ('+pg+') differs from the venue’s ('+pa+').')}
    if(V.abn&&!V.abnOk)W.push('The ABN in the guide ('+V.abn+') fails the checksum.');
    if(V.training&&V.training.proposed)W.push('The training date ('+V.training.date+') is proposed, not booked.');
    const areas=[...new Set(items.map(x=>x.area))];
    show(head+(W.length?'<ul class="gi-warn">'+W.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'<p class="gi-ok">'+IC('check')+'The file matches the standard.</p>')+
      '<label class="gi-tg">Fill in<select id="gi-v">'+(target?'':'<option value="" selected>A new venue: '+esc(V.name)+'</option>')+L.slice().sort((a,b)=>(a.name||'').localeCompare(b.name||'')).map(x=>'<option value="'+esc(x.id)+'"'+(x.id===target?' selected':'')+'>'+esc(x.name||'Untitled')+'</option>').join('')+(target?'<option value="">A new venue: '+esc(V.name)+'</option>':'')+'</select></label>'+
      '<p class="lx-cn">Ticked rows are saved. Values already on the venue are only replaced if you tick them; notes are added to, not replaced. No step is ticked done. It’s one change on the venue’s timeline, so Undo puts it all back.</p>'+
      '<div class="gi-list">'+areas.map(a=>'<fieldset><legend>'+esc(a)+'</legend>'+items.map((x,i)=>x.area!==a?'':'<label class="gi-it'+(x.note?' gi-note':'')+'"><input type="checkbox" data-gi="'+i+'"'+(x.on?' checked':'')+'><span><b>'+esc(x.label)+'</b>'+
        (x.now&&!x.note?'<s>'+esc(cut(x.now,140))+'</s>':x.now?'<i>'+esc(x.now)+'</i>':'')+'<em>'+esc(cut(x.next,x.note?420:220))+'</em></span></label>').join('')+'</fieldset>').join('')+'</div>'+
      '<div class="lx-row"><button type="button" id="gi-ok">'+IC('check')+'Fill in <span id="gi-n"></span></button><button type="button" class="lx-sec" id="gi-all">Tick all</button><button value="cancel" class="lx-sec">Cancel</button></div><p class="lx-cn lx-bad" id="gi-err" hidden></p>');
    const cnt=()=>{g('gi-n').textContent='('+d.querySelectorAll('[data-gi]:checked').length+')'};cnt();
    d.querySelectorAll('[data-gi]').forEach(c=>c.onchange=cnt);
    g('gi-all').onclick=()=>{d.querySelectorAll('[data-gi]').forEach(c=>c.checked=true);cnt()};
    g('gi-v').onchange=e=>{target=e.target.value;draw()};
    g('gi-ok').onclick=async()=>{const on=[...d.querySelectorAll('[data-gi]:checked')].map(c=>items[+c.dataset.gi]);if(!on.length)return;g('gi-ok').disabled=true;
      try{let id=target;if(!id){id=await OV.create({name:V.name,stage:'pre',vtype:/cafe|café|coffee|bakery/i.test(V.name)?'cafe':''});
          for(let t=0;t<30&&!(OV.groupOf&&OV.groupOf(id));t++)await new Promise(r=>setTimeout(r,100))}
        const o=OV.get(id),G2=OV.groupOf?OV.groupOf(id):null,P={steps:{}},GP=G2?{}:null;
        // re-plan against the venue as it is now (a new venue has nothing to replace)
        const fresh=plan(o,V,G2),keys=new Set(on.map(x=>x.key)),shown=new Set(items.map(x=>x.key));
        fresh.filter(x=>keys.has(x.key)||(!shown.has(x.key)&&x.on&&x.area==='Organisation')).forEach(x=>x.apply(P,GP));
        if(!Object.keys(P.steps).length)delete P.steps;
        OV.save(id,P,{text:'Imported the setup guide ('+(V.dateText||'')+')'});
        if(GP&&Object.keys(GP).length&&OV.saveGroup)OV.saveGroup(G2.id,GP);
        OV.setActive(id);show('<h2>'+IC('check')+'Setup guide imported</h2><p>'+on.length+' change'+(on.length>1?'s':'')+' saved to <b>'+esc(o.name||V.name)+'</b>. The venue’s timeline has one entry for it, with Undo.</p>'+
          '<div class="lx-row"><button type="button" id="gi-open">Open the checklist</button><button value="cancel" class="lx-sec">Close</button></div>');
        g('gi-open').onclick=()=>{d.close();location.hash='setup';setTimeout(()=>OV.open(id),50)}}
      catch(e){g('gi-ok').disabled=false;const er=g('gi-err');er.hidden=false;er.textContent='Couldn’t save: '+(e&&e.message||e)}}};
  draw()}
function show(inner){const d=dlg();d.classList.add('gi-wide');d.innerHTML='<form method="dialog" class="lx-form gi">'+inner+(/value="cancel"/.test(inner)?'':'<div class="lx-row"><button value="cancel" class="lx-sec">Close</button></div>')+'</form>';
  if(!d.open){d.showModal();d.addEventListener('close',()=>d.classList.remove('gi-wide'),{once:true})}}
window.mhGuideImport=(venueId,file)=>{if(OV&&OV.readOnly)return;PICKFOR=venueId||'';if(file)start(file,PICKFOR);else pick()};
window.GuideImport={check,read,plan,textOf,STANDARD,SPEC};

/* ---------- drop a guide on Home or the Setup Tracker ---------- */
const DROPVIEWS=new Set(['','setup']);
const hasFiles=e=>e.dataTransfer&&[...(e.dataTransfer.types||[])].includes('Files');
document.addEventListener('dragover',e=>{if(!OV||!DROPVIEWS.has(location.hash.slice(1))||!hasFiles(e))return;e.preventDefault();document.body.classList.add('gi-drag')});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('gi-drag')});
document.addEventListener('drop',e=>{document.body.classList.remove('gi-drag');if(!OV||!DROPVIEWS.has(location.hash.slice(1))||!hasFiles(e))return;
  const f=[...e.dataTransfer.files].find(x=>/\.html?$/i.test(x.name)||x.type==='text/html');if(!f)return;e.preventDefault();if(OV.readOnly)return;
  const tracker=location.hash.slice(1)==='setup'&&document.querySelector('#st-name');start(f,tracker&&OV.activeId?OV.activeId:'')});
})();
