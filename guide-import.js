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
const STANDARD='the 9 numbered sections of the Breeze setup guide, plus the optional section 10 Quote and pricing (tested on Glendon St Cafe 30 Nov and Baaia 1 Dec 2026)';
const MARK='From setup guide';
const MONTHS=['january','february','march','april','may','june','july','august','september','october','november','december'];
const cut=(s,n)=>{s=clean(s);return s.length>n?s.slice(0,n-1).replace(/\s+\S*$/,'')+'…':s};
const strip=s=>clean(s).replace(/^(?:(?:DR|QI|RS|SC|MI)(?:\s*[\/,]\s*(?:DR|QI|RS|SC|MI))*\s*:?\s*)/,'');
// "7 December 2026", "Mon 7 Dec", "7/8 Dec", "14–18 Dec 2026", "2026-12-07"; a date with no year takes the guide's year (next year if the month is well before it)
const DRE=/\b(\d{1,2})(?:st|nd|rd|th)?(?:\s*[\/–-]\s*\d{1,2}(?:st|nd|rd|th)?)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:,?\s+(\d{4}))?/i;
function isoOf(s,ref,needYear){s=String(s||'');let m=s.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);if(m)return m[0];
  const re=new RegExp(DRE.source,'ig');let x;while((x=re.exec(s))){if(needYear&&!x[3])continue;const mo=MONTHS.findIndex(k=>k.startsWith(x[2].toLowerCase()))+1;let y=x[3]?+x[3]:0;
    if(!y){const r=ref?new Date(ref+'T00:00'):new Date();y=r.getFullYear();if(mo<r.getMonth()-1)y++}
    return y+'-'+String(mo).padStart(2,'0')+'-'+x[1].padStart(2,'0')}return''}
function dateIn(cells,ref){for(const c of cells){const d=isoOf(c,ref,true);if(d)return d}for(const c of cells){const d=isoOf(c,ref);if(d)return d}return''}
function abnOk(a){const d=String(a).replace(/\D/g,'');if(d.length!==11)return false;const w=[10,1,3,5,7,9,11,13,15,17,19];let s=0;for(let i=0;i<11;i++)s+=((+d[i])-(i===0?1:0))*w[i];return s%89===0}
const fold=s=>clean(s).toLowerCase().replace(/&/g,' and ').replace(/\bst\b\.?/g,'street').replace(/\bcafé\b/g,'cafe').replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
function sameName(a,b){a=fold(a);b=fold(b);if(!a||!b)return 0;if(a===b)return 1;const A=new Set(a.split(' ')),B=b.split(' ');const hit=B.filter(w=>A.has(w)).length;return hit/Math.max(A.size,B.length)}

/* ---------- the standard ----------
   Breeze keeps the 9 numbered sections but words its tables differently each run (Glendon: "Item | Verified record";
   Baaia: "Identity or logistics | Recorded detail" plus a people table). So the sections are fixed, and inside each section
   details are found by what a row is about (its first cell), in any table. A missing section stops the import; so does
   finding fewer than 60% of the key details (KEYS). Anything else missing is a warning naming what will stay blank. */
const SECTIONS_=[
 {id:'glance',n:1,t:'At a glance',h:/at a glance/i},
 {id:'identity',n:2,t:'Venue identity and contacts',h:/identity|contacts/i},
 {id:'scope',n:3,t:'Customer expectations and scope',h:/expectations|scope/i},
 {id:'hardware',n:4,t:'Hardware, payments and integrations',h:/hardware/i},
 {id:'menu',n:5,t:'Menu builder’s working brief',h:/menu/i},
 {id:'diagrams',n:6,t:'Simple visual diagrams',h:/diagram/i,opt:true},
 {id:'training',n:7,t:'Front-end and back-office training plan',h:/training/i},
 {id:'launch',n:8,t:'Launch readiness and handover',h:/launch|readiness|handover/i,alt:['readiness','handover']},
 {id:'sources',n:9,t:'Sources and missing information',h:/sources/i},
 // section 10 was added to the Breeze prompt on 17 Dec 2026 (quoted plan, add-ons and devices); older guides don't have it, so it's optional
 {id:'pricing',n:10,t:'Quote and pricing',h:/quote and pricing|pricing/i,opt:true,quiet:true}];
// what each row is about, by section (matched against the row's first cell)
const ROWS={
 glance:{products:/oolio products|which oolio|products/i,service:/service model|ordering channels|order types|channels|dine-in/i,online:/online store|\bqr\b/i,delivery:/^delivery/i,pos:/fixed pos|tablets/i,pay:/payments|mpos/i,expect:/expectation/i,stage:/stage/i,dates:/dates/i,block:/blockers/i},
 identity:{site:/trading name|^trading|site address|^address/i,legal:/legal/i,abnr:/\babn\b/i,phone:/phone/i,owner:/^owner|decision|venue contact|main contact|primary contact/i,email:/e-?mail/i,manager:/manager|champion/i,consultant:/consultant/i,oolio:/oolio responsib/i,opening:/opening|record dates/i,hours:/hours/i,logistics:/install|logistics/i,network:/network/i,access:/access|parking/i},
 scope:{launch:/^launch/i,promises:/promise|reliability/i,future:/future|optional/i,migration:/migration/i},
 hardware:{posp:/pos-initiated/i,tip:/tipping|moto/i,rates:/rates/i,kyc:/kyc/i,xero:/xero/i,online:/online|\bqr\b|delivery/i,res:/reservation|inventory/i,surcharge:/surcharge/i},
 menu:{blank:/blank/i,profile:/profile|routing/i,courses:/course/i,users:/users|permission/i,hygiene:/hygiene|import risk/i,limits:/spreadsheet|limits/i,dupes:/duplicate|spelling/i}};
const KEYS=[
 ['the Oolio products row (section 1)',R=>!!row(R,'glance','products'),'what was sold left unticked'],
 ['the service / ordering channels row (section 1)',R=>!!row(R,'glance','service'),'order type note left blank'],
 ['the payments / MPOS row (section 1)',R=>!!row(R,'glance','pay'),'MPOS left unticked'],
 ['the venue address (section 2)',R=>!!addressOf(R),'address left blank'],
 ['the ABN (section 2)',R=>!!abnOf(R),'ABN left blank'],
 ['the venue phone row (section 2)',R=>!!row(R,'identity','phone'),'phone and website left blank'],
 ['the owner (section 2)',R=>!!peopleOf(R).find(p=>p.owner),'owner, contact and staff left blank'],
 ['the hardware table (section 4)',R=>!!R.tab.hw,'devices and printers left blank'],
 ['a printer row (section 4)',R=>!!(R.tab.hw&&R.tab.hw.rows.find(r=>/printer/i.test(r.cells[0]))),'printers left blank'],
 ['the KYC row (section 4)',R=>!!row(R,'hardware','kyc'),'KYC status left blank'],
 ['users and permissions (section 5)',R=>!!row(R,'menu','users'),'roles note left blank'],
 ['the training plan table (section 7)',R=>!!R.tab.trn,'run-sheet notes left blank'],
 ['the dates table (section 8)',R=>!!R.tab.dates,'training and go-live dates left blank'],
 ['the open decisions / blockers table (section 8)',R=>!!R.tab.gates,'action items left blank'],
 ['source links (section 9)',R=>!!(R.sec.sources&&R.sec.sources.querySelector('a[href^="http"]')),'HubSpot links left blank']];
const SPEC={SECTIONS:SECTIONS_,ROWS,KEYS:KEYS.map(k=>k[0])};

/* ---------- reading the file ---------- */
async function textOf(file){const buf=await file.arrayBuffer();let t=new TextDecoder('utf-8').decode(buf);
  // Breeze's download is sometimes Windows-1252 (bullets and curly quotes turn into U+FFFD as UTF-8)
  if((t.match(/\uFFFD/g)||[]).length>3){try{t=new TextDecoder('windows-1252').decode(buf)}catch(e){}}
  t=t.replace(/\uFFFD/g,'');
  // Breeze sometimes downloads the guide as Markdown (.md, Coolangatta Pizzeria 3 Dec 2026): turn it into the same HTML shape
  if(/\.(md|markdown|txt)$/i.test(file.name||'')||(!/<(html|body|h1|table)\b/i.test(t)&&/^\s*#\s+\S/.test(t)))t=mdToHtml(t);
  return t.replace(/<br\s*\/?>/gi,' <br>')}
/* Markdown -> HTML, enough for the guide: headings, pipe tables, lists (incl. "- [ ]" checklists), quotes, code fences
   (mermaid diagrams kept as <pre>), paragraphs, links, bold and italics. Raw text is escaped first. */
function mdToHtml(md){const L=md.replace(/\r\n?/g,'\n').split('\n'),out=[];let i=0;
  const inl=s=>{const keep=[];s=esc(s).replace(/`([^`]+)`/g,(m,c)=>{keep.push('<code>'+c+'</code>');return'\u0000'+(keep.length-1)+'\u0000'});
    s=s.replace(/\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g,(m,tx,u)=>'<a href="'+u.replace(/&amp;/g,'&').replace(/"/g,'%22')+'">'+tx+'</a>')
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g,'$1<a href="$2">$2</a>')
      .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g,(m,a,b)=>'<strong>'+(a||b)+'</strong>').replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\*)/g,'$1<em>$2</em>');
    return s.replace(/\u0000(\d+)\u0000/g,(m,k)=>keep[+k])};
  const cells=s=>{s=s.trim().replace(/^\|/,'').replace(/\|$/,'');const c=[];let cur='',lk=0;for(const ch of s){if(ch==='['||ch==='(')lk++;if(ch===']'||ch===')')lk=Math.max(0,lk-1);
    if(ch==='|'&&!lk&&!/\\$/.test(cur)){c.push(cur.trim());cur=''}else cur+=ch}c.push(cur.trim());return c.map(x=>x.replace(/\\\|/g,'|'))};
  const isSep=s=>/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(s);
  while(i<L.length){const l=L[i];
    if(/^\s*```/.test(l)){const buf=[];i++;while(i<L.length&&!/^\s*```/.test(L[i]))buf.push(L[i++]);i++;out.push('<pre>'+esc(buf.join('\n'))+'</pre>');continue}
    let m=l.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);if(m){out.push('<h'+m[1].length+'>'+inl(m[2])+'</h'+m[1].length+'>');i++;continue}
    if(/^\s*\|/.test(l)&&i+1<L.length&&isSep(L[i+1])){const head=cells(l);i+=2;const rows=[];while(i<L.length&&/^\s*\|/.test(L[i]))rows.push(cells(L[i++]));
      out.push('<table><thead><tr>'+head.map(c=>'<th>'+inl(c)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+inl(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table>');continue}
    if(/^\s*>/.test(l)){const buf=[];while(i<L.length&&/^\s*>/.test(L[i]))buf.push(L[i++].replace(/^\s*>\s?/,''));out.push('<blockquote><p>'+inl(buf.join(' '))+'</p></blockquote>');continue}
    if(/^\s*(?:[-*+]|\d+[.)])\s+/.test(l)){const ol=/^\s*\d/.test(l),buf=[];while(i<L.length&&/^\s*(?:[-*+]|\d+[.)])\s+/.test(L[i])){let s=L[i++].replace(/^\s*(?:[-*+]|\d+[.)])\s+/,'');
        while(i<L.length&&/^\s{2,}\S/.test(L[i])&&!/^\s*(?:[-*+]|\d+[.)])\s+/.test(L[i]))s+=' '+L[i++].trim();buf.push(inl(s.replace(/^\[[ xX]\]\s*/,'')))}
      out.push('<'+(ol?'ol':'ul')+'>'+buf.map(x=>'<li>'+x+'</li>').join('')+'</'+(ol?'ol':'ul')+'>');continue}
    if(!l.trim()||/^\s*(?:-{3,}|\*{3,})\s*$/.test(l)){i++;continue}
    const buf=[];while(i<L.length&&L[i].trim()&&!/^\s*(#|```|>|\||(?:[-*+]|\d+[.)])\s)/.test(L[i]))buf.push(L[i++].trim());out.push('<p>'+inl(buf.join(' '))+'</p>')}
  const h1=(md.match(/^#\s+(.+)$/m)||[])[1]||'';
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>'+esc(h1.trim())+'</title></head><body>'+out.join('\n')+'</body></html>'}
const T=el=>el?clean(el.textContent):'';
function tablesOf(sec){return[...sec.querySelectorAll('table')].map(tb=>{const rows=[...tb.querySelectorAll('tr')];
  const head=rows.length&&rows[0].querySelector('th')?[...rows[0].children].map(T):[];
  const body=rows.slice(head.length?1:0).map(r=>({cells:[...r.children].map(T),el:[...r.children]})).filter(r=>r.cells.some(Boolean));
  return{el:tb,head,rows:body}})}
const col=(tb,re)=>tb.head.findIndex(h=>re.test(h));
function sectionOf(doc,s){let el=[s.id].concat(s.alt||[]).map(i=>doc.getElementById(i)).find(Boolean);if(el&&el.tagName!=='SECTION')el=el.closest('section')||el;
  if(!el){const H=[...doc.querySelectorAll('h2')],h=H.find(x=>new RegExp('^\\s*'+s.n+'\\s*[.)]').test(T(x)))||H.find(x=>s.h.test(T(x)));
    if(h)el=h.closest('section')||(()=>{const w=doc.createElement('section');let n=h.nextElementSibling;while(n&&n.tagName!=='H2'){const nx=n.nextElementSibling;w.appendChild(n.cloneNode(true));n=nx}return w})()}
  return el}
// a row in a section's tables by what it's about: {label, val (the other cells), cells, el}
function row(R,sec,k){const re=(ROWS[sec]||{})[k];if(!re||!R.rows[sec])return null;return R.rows[sec].find(r=>re.test(r.label))||null}
const val=(R,sec,k)=>{const r=row(R,sec,k);return r?r.val:''};
const STATES='NSW|VIC|QLD|SA|WA|TAS|ACT|NT';
const ADDR=new RegExp("\\b((?:(?:Shop|Suite|Level|Unit|Lot)\\s+)?\\d+[A-Za-z]?(?:\\/\\d+[A-Za-z]?)?\\s+[A-Z][A-Za-z' ]+?(?:,\\s*[A-Z][A-Za-z' ]+?)*,?\\s+(?:"+STATES+")\\s+\\d{4})\\b");
function addressOf(R){const s=row(R,'identity','site'),m=(s&&s.val.match(ADDR))||T(R.sec.identity).match(ADDR);return m?clean(m[1]):''}
function abnOf(R){const src=[row(R,'identity','abnr'),row(R,'identity','legal')].filter(Boolean).map(r=>r.val).join(' ')+' '+T(R.sec.identity);
  const m=src.match(/ABN[^0-9]{0,40}(\d{2}\s?\d{3}\s?\d{3}\s?\d{3})\b/i)||src.match(/\b(\d{2}\s\d{3}\s\d{3}\s\d{3})\b/);return m?m[1]:''}
const linksIn=el=>el?[...el.querySelectorAll('a[href]')].map(a=>[T(a),a.getAttribute('href')]):[];
const PHONE=/(?:\+61\s?\d|\(0\d\)|\b0\d)[\d ]{7,12}\d/;
// the venue's people: from a people table (name | contact | responsibility) and/or owner / manager rows
function peopleOf(R){if(R._people)return R._people;const P=[];
  (R.tabs.identity||[]).filter(tb=>tb.head.length&&/person|name|people|who|role/i.test(tb.head[0])).forEach(tb=>tb.rows.forEach(r=>{
    const L=r.el.flatMap(linksIn),txt=r.cells.slice(1).join(' '),tel=(L.find(([,u])=>/^tel:/.test(u))||[])[0]||(txt.match(PHONE)||[])[0]||'',em=(L.find(([,u])=>/^mailto:/.test(u))||[])[0]||(txt.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)||[])[0]||'';
    const name=clean(((L.find(([,u])=>/hubspot\.com/.test(u))||[])[0])||r.cells[0]).replace(/\s*\/.*$/,''),resp=strip(r.cells.slice(2).join(' ')||txt);
    if(!name||name.length>50)return;P.push({name,phone:tel,email:em,resp,customer:!!(tel||em),owner:/\bowner|director|decision-maker/i.test(resp)&&!!(tel||em),manager:/manager|champion/i.test(resp)})}));
  const ow=row(R,'identity','owner');if(ow&&!P.find(p=>p.owner)){const L=linksIn(ow.el[1]),c=ow.val;
    P.unshift({name:(L.find(([,u])=>/hubspot\.com/.test(u))||[])[0]||clean(c.split(/,|\(| - /)[0]),email:(L.find(([,u])=>/^mailto:/.test(u))||[])[0]||(c.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)||[])[0]||'',phone:(c.match(PHONE)||[])[0]||'',resp:c,customer:true,owner:true,manager:false})}
  const mg=row(R,'identity','manager');if(mg&&!P.find(p=>p.manager&&!p.owner)){const nm=clean(strip(mg.val).split(/,|\(| - /)[0]);if(nm&&nm.length<40)P.push({name:nm,phone:(mg.val.match(PHONE)||[])[0]||'',email:'',resp:mg.val,customer:true,owner:false,manager:true})}
  P.forEach(p=>{if(/prefer\w*\s+(?:contact\s+)?(?:method\s+)?(?:is\s+)?text|text is the (?:documented )?preferred/i.test(p.resp))p.prefers='prefers text'});
  return R._people=P}
function check(html){const doc=new DOMParser().parseFromString(html,'text/html'),errors=[],warnings=[],R={doc,sec:{},tabs:{},rows:{},tab:{}};
  const found={sec:0,keys:0},want={sec:0,keys:KEYS.length};
  const title=clean((doc.querySelector('h1')||{}).textContent||doc.title),tm=title.match(/^(.+?)\s+[-–—]\s+Oolio Setup and Training Guide\s+[-–—]\s+(.+)$/i);
  if(!tm){errors.push('The title isn’t “<Venue> - Oolio Setup and Training Guide - <date>”'+(title?' (it says “'+cut(title,80)+'”)':'')+'. This doesn’t look like a setup guide from the Breeze prompt.');return{ok:false,errors,warnings,R,found,want}}
  R.name=clean(tm[1]);R.dateText=clean(tm[2]);R.date=isoOf(R.dateText);if(!R.date)warnings.push('The date in the title (“'+R.dateText+'”) couldn’t be read.');
  SECTIONS_.forEach(s=>{if(!s.opt)want.sec++;const el=sectionOf(doc,s);if(!el){if(s.quiet)return;(s.opt?warnings:errors).push('Section '+s.n+' (“'+s.t+'”) is missing.');return}
    if(!s.opt)found.sec++;R.sec[s.id]=el;const TB=R.tabs[s.id]=tablesOf(el);
    R.rows[s.id]=TB.flatMap(tb=>tb.rows.map(r=>({label:r.cells[0]||'',val:r.cells.slice(1).join(' '),cells:r.cells,el:r.el,tb})))});
  const H=R.tabs.hardware||[],L=R.tabs.launch||[],Tn=R.tabs.training||[];
  R.tab.hw=H.find(tb=>tb.head.length&&/area|device|item|equipment|hardware/i.test(tb.head[0])&&!/recorded value/i.test(tb.head[1]||''))||H.find(tb=>tb.rows.some(r=>/ipad|tablet|printer|pos\b/i.test(r.cells[0])))||null;
  R.tab.money=H.find(tb=>tb.head.length&&/^source/i.test(tb.head[0]))||null;
  R.tab.trn=Tn.find(tb=>tb.head.length&&(/audience|topic/i.test(tb.head[0])||/exercise/i.test(tb.head.join(' '))))||null;
  R.tab.dates=L.find(tb=>tb.head.length&&/milestone|date/i.test(tb.head[0]))||null;
  R.tab.gates=L.find(tb=>tb!==R.tab.dates&&tb.head.some(h=>/owner/i.test(h)))||null;
  if(!errors.length){const miss=[];KEYS.forEach(([what,test,lose])=>{let ok=false;try{ok=test(R)}catch(e){}if(ok)found.keys++;else miss.push([what,lose])});
    if(found.keys<Math.ceil(KEYS.length*.6))errors.push('Only '+found.keys+' of '+KEYS.length+' key details could be found. Missing: '+miss.map(m=>m[0]).join('; ')+'.');
    else miss.forEach(([what,lose])=>warnings.push('Couldn’t find '+what+': '+lose+'.'));
    if(R.sec.pricing&&!pricingOf(R))warnings.push('Section 10 (Quote and pricing) is there but no quoted figures could be read from it: the Pricing calculator won’t be filled.')}
  return{ok:!errors.length,errors,warnings,R,found,want}}

/* ---------- 10. quote and pricing (feeds the Pricing calculator under Venues) ----------
   Three tables, found by their row labels: plan details (Plan, Quoted plan price, Venues on the quote, Discounts, Set-up fee,
   Billing), add-ons (Item | Quoted? | Quoted price) and devices (Item | Quantity | Quoted price each). Amounts are only read
   when written with a $; "Not quoted" stays blank, never zero. Returns null when the guide has no pricing section. */
const moneyIn=s=>{const m=String(s||'').match(/\$\s?(\d[\d,]*(?:\.\d+)?)/);return m?+m[1].replace(/,/g,''):null};
const PRC_ADD={wait:/wait ?list/i,inv:/inventory/i,acc:/accounting|rostering/i,res:/reservation|booking/i,tpo:/third[- ]party|uber|doordash/i,table:/table mode/i,courses:/courses|covers/i,print:/advanced print/i};
const PRC_DEV={mpos:/mpos/i,kiosk:/kiosk/i,kds:/kds|kitchen display/i,menu:/menu board/i,pos:/pos\b/i};
const quotedYes=s=>/^\s*(yes|quoted|included|y\b|\$)/i.test(s)&&!/not (quoted|mentioned|in the)/i.test(s);
function pricingOf(R){const rows=R.rows&&R.rows.pricing;if(!rows||!rows.length)return null;
  const P={plan:'',venues:0,disc:0,setup:0,features:{},addons:{},dev:{},text:{},monthly:null};let hit=0;
  const by=re=>rows.find(r=>re.test(r.label));
  const pl=by(/^(oolio )?(plan|package)\b/i);if(pl){P.plan=/full/i.test(pl.val)?'full':/core/i.test(pl.val)?'core':'';P.text.plan=cut(pl.val,120);hit++}
  const pr=rows.find(r=>/plan/i.test(r.label)&&/price|cost|fee/i.test(r.label));
  if(pr){P.text.planPrice=cut(pr.val,160);const a=moneyIn(pr.val);if(a!=null){P.monthly=/day/i.test(pr.val)?Math.round(a*30.4*100)/100:/year|annual/i.test(pr.val)?Math.round(a/12*100)/100:a;hit++}}
  const vn=by(/\bvenues?\b/i);if(vn){const m=vn.val.match(/\d+/);if(m)P.venues=+m[0]}
  const dc=by(/discount|special/i);if(dc){P.text.discount=cut(dc.val,200);const m=dc.val.match(/(\d+(?:\.\d+)?)\s*%/);if(m&&!/not (quoted|in)/i.test(dc.val))P.disc=+m[1]}
  const su=by(/set-?up/i);if(su){P.text.setup=cut(su.val,160);const a=moneyIn(su.val);if(a!=null)P.setup=a}
  const bl=by(/billing|term/i);if(bl)P.text.billing=cut(bl.val,200);
  const sr=by(/quote source|source/i);if(sr)P.text.source=cut(sr.val,200);
  rows.forEach(r=>{const lab=r.label,c1=r.cells[1]||'',c2=r.cells[2]||'';
    if(/^(plan|oolio plan|package)\b/i.test(lab)||/plan.*(price|cost|fee)|venues?\b|discount|special|set-?up|billing|term|source/i.test(lab))return;
    const ak=Object.keys(PRC_ADD).find(k=>PRC_ADD[k].test(lab));
    if(ak){const on=quotedYes(c1);if(/^(table|courses|print)$/.test(ak))P.features[ak]=on;else P.addons[ak]=on;if(on)hit++;if(c2)(P.text.addonPrice=P.text.addonPrice||{})[ak]=cut(c2,60);return}
    const dk=Object.keys(PRC_DEV).find(k=>PRC_DEV[k].test(lab));
    if(dk&&!/other/i.test(lab)){const m=c1.match(/\d+/);if(m){P.dev[dk]=(P.dev[dk]||0)+ +m[0];hit++}}});
  return hit?P:null}
const PRC_NAME={core:'Oolio Core',full:'Oolio Full Service'};
const prcSummary=p=>!p?'':[PRC_NAME[p.plan]||'plan not stated',p.venues>1?p.venues+' venues':'',p.monthly!=null?'$'+p.monthly+'/month quoted':'',
  (n=>n?n+' add-on'+(n>1?'s':''):'')(Object.values(p.addons||{}).filter(Boolean).length+Object.values(p.features||{}).filter(Boolean).length),
  (n=>n?n+' device'+(n>1?'s':''):'')(Object.values(p.dev||{}).reduce((a,b)=>a+b,0))].filter(Boolean).join(', ');

/* ---------- turning the guide into venue values ---------- */
function read(R){const V={name:R.name,date:R.date,dateText:R.dateText,steps:{},notes:{},flags:{},trsNotes:{},actions:[],sources:[],group:{},people:[],staff:[]};
  const note=(step,label,txt)=>{txt=strip(txt);if(!txt)return;(V.notes[step]=V.notes[step]||[]).push((label?cut(label,50)+': ':'')+txt)};
  const ref=R.date;
  /* 2. identity */
  V.address=addressOf(R);
  const co=[...(R.sec.identity?linksIn(R.sec.identity):[]),...(R.sec.sources?linksIn(R.sec.sources):[])].find(([,u])=>/hubspot\.com\/go-to\/\d+\/0-2\/\d+$/.test(u));if(co)V.group.hubspot=co[1];
  const abn=abnOf(R);if(abn){V.abn=abn.replace(/\s/g,'').replace(/(\d{2})(\d{3})(\d{3})(\d{3})/,'$1 $2 $3 $4');V.abnOk=abnOk(abn)}
  const legalTxt=[row(R,'identity','legal'),row(R,'identity','site'),row(R,'identity','abnr')].filter(Boolean).map(r=>r.val).join(' ');
  const ln=legalTxt.match(/legal (?:entity )?name(?: is| recorded as|:)?\s+[“"]?([A-Z][^.;“”"]*?(?:Pty\.? Ltd\.?|Limited|Trust))/i);
  if(ln)V.legal=clean(ln[1]);else{const sent=legalTxt.split(/(?<=[.;])\s+/).filter(x=>!/supplier|belongs to|sales order|not the (?:venue|cafe|café)/i.test(x));
    const m=sent.join(' ').match(/([A-Z][\w&'’.-]*(?:\s+[A-Z][\w&'’.-]*)*\s+(?:Pty\.?\s+Ltd\.?|Limited))/);if(m)V.legal=clean(m[1])}
  const legal=val(R,'identity','legal'),abnRow=row(R,'identity','abnr');note('biz-abn','',legal||(abnRow?abnRow.val:''));
  const ph=row(R,'identity','phone');if(ph){const L=ph.el.slice(1).flatMap(linksIn);V.phone=(L.find(([,u])=>/^tel:/.test(u))||[])[0]||(ph.val.match(PHONE)||[])[0]||'';
    const web=L.find(([,u])=>/^https?:/.test(u)&&!/hubspot\.com/.test(u));if(web)V.website=web[1];const em=L.find(([,u])=>/^mailto:/.test(u));if(em)V.email=em[0];note('biz-contact','Phone, email and website',ph.val)}
  // a separate email row (Coolangatta: "Venue / shared email")
  const emr=row(R,'identity','email');if(emr){if(!V.email){const L=emr.el.slice(1).flatMap(linksIn);V.email=(L.find(([,u])=>/^mailto:/.test(u))||[])[0]||(emr.val.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)||[])[0]||''}if(!ph||!ph.val.includes(emr.val))note('biz-contact','Email',emr.val)}
  const P=peopleOf(R);V.owner=P.find(p=>p.owner)||null;V.manager=P.find(p=>p.manager&&p!==V.owner&&p.customer)||null;
  if(V.owner){V.owner.role='Owner';if(!V.owner.phone)V.owner.phone=V.phone}
  if(V.manager)V.manager.role=/champion/i.test(V.manager.resp)?'Manager / POS champion':'Manager';
  P.filter(p=>p.customer).forEach(p=>{V.people.push(p.name);V.staff.push({name:p.name,role:p===V.owner?'Owner (decision-maker)':p===V.manager?p.role:cut(p.resp.split(/[.;]/)[0],60),contact:[p.phone,p.prefers&&'('+p.prefers+')',p.email].filter(Boolean).join(' · '),done:false})});
  const cons=val(R,'identity','consultant'),olo=val(R,'identity','oolio'),opening=val(R,'identity','opening');
  V.groupNotes=[...P.filter(p=>p.customer).map(p=>p.name+': '+cut(p.resp,160)),cons&&'Menu consultant: '+cons,olo&&'Oolio: '+olo,...P.filter(p=>!p.customer).map(p=>'Oolio / other: '+p.name+' – '+cut(p.resp,140)),opening&&'Dates on record: '+opening].filter(Boolean).map(x=>cut(x,400)).join('\n');
  note('prep-gmb','Hours',val(R,'identity','hours'));note('prep-hw','Network',val(R,'identity','network'));note('prep-hw','Access / parking',val(R,'identity','access'));
  const logi=val(R,'identity','logistics');
  /* 1. at a glance + 3. scope */
  const gl=k=>val(R,'glance',k);
  note('prep-csp','Products',gl('products'));note('prep-csp','Stage',gl('stage'));note('prep-csp','Blockers',gl('block'));note('prep-csp','Key expectation',gl('expect'));
  (R.rows.scope||[]).forEach(r=>note('prep-csp',r.label,r.val));
  note('pos-orders','',gl('service'));note('ecom-confirm','Online / QR',gl('online'));note('ecom-confirm','Delivery',gl('delivery'));
  const payTxt=gl('pay')+' '+val(R,'hardware','posp'),tipTxt=(R.rows.hardware||[]).filter(r=>/tipping|moto/i.test(r.label)).map(r=>(/^\W*moto\W*$/i.test(r.label)?'MOTO ':'')+r.val).join('. ')+' '+gl('pay');
  if(/loyalty/i.test(gl('products')))V.flags.loyalty=true;
  const onl=strip(gl('online'));if(onl&&/oolio online|online (?:store|ordering)\b[^.]*\b(?:ticket|sold|quoted|included|signed)/i.test(onl)&&!/^no\b/i.test(onl))V.flags.ecom=true;
  if(/(?:requirement|quoted inclusion|sold|included)[^.]{0,40}\boolio online (?:ordering|store)/i.test(strip(gl('products'))))V.flags.ecom=true;
  // an MPOS row that says it's in conflict / unverified leaves the box for a person to decide
  const mrow=(R.rows.glance||[]).find(r=>/mpos/i.test(r.label)),mposOpen=mrow&&/conflict|not verified|unverified/i.test(mrow.val);
  const mpos=!mposOpen&&payTxt.match(/MPOS[^.;]{0,40}/i);if(mpos)V.flags.mpos=!/=\s*0|\bzero\b|n\/a|\bno\b|not|none/i.test(mpos[0]);
  const moto=tipTxt.match(/MOTO[^.;]{0,14}/i);if(moto)V.flags.moto=!/\bno\b|n\/a|not\b/i.test(moto[0]);
  if(row(R,'hardware','xero')||/xero|sevenrooms|nowbookit|deputy/i.test(gl('products')))V.flags.integ=true;
  /* 4. hardware */
  const devs=[];let pos=0;const prn=[];
  const hwOf=s=>/ipad/i.test(s)?'iPad':/15\.6|touch pc/i.test(s)?'Oolio 15.6" Touch PC':/\bl3\b/i.test(s)?'L3 handheld':/\bd ?3 ?pro\b/i.test(s)?'Sunmi D3 Pro 15.6" (trial)':/\bd ?3\b|d ?3 ?mini/i.test(s)?'Sunmi D3 Mini 10.1" (trial)':/sunmi|c ?pad/i.test(s)?(/8\.7/.test(s)?'Sunmi CPad 8.7" NFC (roaming)':/\b11\b|c ?pad/i.test(s)?'Sunmi CPad 11" NFC':'Sunmi 15.6"'):/l3|handheld/i.test(s)?'L3 handheld':/android|lenovo|galaxy tab|tab p\d/i.test(s)?'11" Android tablet':/windows/i.test(s)?'Windows':'Other';
  const title=s=>clean(s).split(' ').filter(Boolean).map(w=>/^ipad$/i.test(w)?'iPad':/^(kds|pos)$/i.test(w)?w.toUpperCase():w.charAt(0).toUpperCase()+w.slice(1)).join(' ');
  const txtAll=T(R.sec.menu)+' '+T(R.sec.scope)+' '+T(R.sec.hardware);
  const dk=txtAll.match(/((?:[A-Z][A-Za-z]+(?: [A-Z][a-z]+)*)(?:\s*\/\s*[A-Z][A-Za-z]+(?: [A-Z][a-z]+)*)+)\s+as\s+(?:\w+\s+)?separate dockets/)||txtAll.match(/dockets?\s*\(((?:[A-Z][\w ]+)(?:\s*\/\s*[A-Z][\w ]+)+)\)/);
  const dockets=dk?dk[1].split(/\s*\/\s*/).map(clean).filter(Boolean):[];
  (R.tab.hw?R.tab.hw.rows:[]).forEach(r=>{const lab=r.cells[0]||'',qty=strip(r.cells[1]||''),ev=r.cells.slice(2).join(' '),txt=lab+' '+qty,n=Math.max(1,parseInt((qty.match(/^\s*(\d+)/)||[])[1]||'1',10));
    const none=/^(?:no|none|not)\b|not established|^0\b|not (?:purchased|quoted|included)/i.test(qty);
    if(/printer/i.test(lab)||(/\bprinters?\b/i.test(qty)&&!/kds|display/i.test(lab))){note('prn-list',lab,qty+(ev?'. '+ev:''));if(none)return;const n0=prn.length;
      const re=/(\d+)\s+(?:existing\s+|new\s+|physical\s+)*(?:(thermal|impact)\s+)?(?:([a-z]+)\s+)?printers?(?:\s+(?:at|in|near)\s+(?:the\s+)?([a-z ]+?))?(?=[;,.]|$|\s+and\b)/gi;let m;
      while((m=re.exec(qty))){const k=+m[1],kind=/impact/i.test(m[2]||'')?'Impact':'Thermal',what=(m[3]||'').toLowerCase(),where=clean(m[4]||'');
        for(let i=0;i<k;i++)prn.push({kind,what,where,phys:what==='physical'||!what})}
      if(!prn.length&&/(\d+)\s+physical/i.test(qty))prn.push({kind:'Thermal',what:'',where:'',phys:true});
      // "1 customer-owned Epson thermal printer" under an area label (Coolangatta)
      const pm=prn.length===n0&&qty.match(/^\s*(\d+)\b[^.;]*?\bprinters?\b/i);if(pm){const wh=clean(lab.split(/\s*\/\s*/)[0]);for(let i=0;i<+pm[1];i++)prn.push({kind:/impact/i.test(qty)?'Impact':'Thermal',what:/receipt/i.test(qty)?'receipt':'',where:/printer/i.test(wh)?'':wh,phys:true})}return}
    if(/network|switch|access point|\bwap/i.test(lab)){note('prep-hw',lab,qty+(ev?'. '+ev:''));return}
    if(/eftpos|payment|terminal|pin ?pad/i.test(lab)||/^\s*\d+\s+(?:[\w-]+\s+){0,2}(?:s1f2|eftpos|payment terminal|pin ?pad)/i.test(qty)){note('dev-term',lab,qty+(ev?'. '+ev:''));return}
    if(/scanner|drawer|cash/i.test(lab)&&!/pos|ipad|tablet/i.test(lab)){note('dev-list',lab,qty+(ev?'. '+ev:''));return}
    note('dev-list',lab,qty+(ev?'. '+ev:''));if(none)return;
    if(/customer display|cfd|display tablet|customer-facing/i.test(txt)){devs.push({num:'',name:'Customer Display'+(/8\.7/.test(txt)?' - 8.7in':''),loc:clean(lab.replace(/customer displays?/i,''))||'Counter',hw:hwOf(txt),role:'Customer display',profile:'Customer display',prefix:'',serial:''});return}
    if(/\bkds\b|kitchen display|prep display|bump/i.test(txt)){const roles=(qty.match(/roles?:\s*([^.;]+)/i)||[])[1],names=roles?roles.split(/\s*,\s*|\s+and\s+/).map(clean).filter(Boolean):[];
      for(let i=0;i<n;i++)devs.push({num:'',name:'KDS '+(names.length===n?title(names[i]):title(lab.replace(/kds|kitchen displays?|prep displays?/ig,''))+(n>1?' '+(i+1):'')).trim(),loc:names.length===n?title(names[i]):clean(lab),hw:hwOf(txt),role:'KDS',profile:'KDS',prefix:'',serial:''});V.flags.kds=true;return}
    if(/kiosk/i.test(txt)){for(let i=0;i<n;i++)devs.push({num:'',name:'Kiosk'+(n>1?' '+(i+1):''),loc:clean(lab),hw:hwOf(txt),role:'Kiosk',profile:'Kiosk',prefix:'',serial:''});return}
    if(/ipad|tablet|\bpos\b|till|touch|handheld|sunmi|lenovo/i.test(txt)){const nm=title(lab.replace(/\s*\/\s*/g,' ').replace(/\b(pos|till)\b/ig,''))||'Counter';
      for(let i=0;i<n;i++){pos++;devs.push({num:String(pos),name:'POS '+pos+' - '+nm+(n>1?' '+(i+1):''),loc:clean(lab.replace(/ipad|tablet|\bpos\b|till/ig,''))||clean(lab),hw:hwOf(txt),role:'POS',profile:'POS default',prefix:String(pos),serial:''})}}});
  const kdsRow=(R.tab.hw?R.tab.hw.rows:[]).find(r=>/kds|kitchen display/i.test(r.cells[0]));if(kdsRow&&!devs.some(d=>d.role==='KDS')&&/not established|none|^no\b/i.test(strip(kdsRow.cells[1]||'')))V.flags.kds=false;
  if(devs.length){devs.push({num:'',name:'OOLIO SUPPORT DEVICE',loc:'',hw:'',role:'POS',profile:'OOLIO SUPPORT PROFILE',prefix:'',serial:''});V.devices=devs;
    V.profiles=[...new Set(devs.map(d=>d.profile))].concat(V.flags.ecom?['Online']:[]).join(', ')}
  // printers: one physical printer with named dockets ("Coffee / Sandwich Press / Kitchen as separate dockets"), or the printers listed
  const kind0=(prn[0]||{}).kind||'Thermal';
  if(dockets.length&&prn.length<=1){V.printers=dockets.map((n,i)=>({name:n,kind:kind0,ip:'1.1.1.1',fb:'',loc:'Counter · '+(i?'same physical printer':'one physical printer')+(i===dockets.length-1?', also receipts':''),use:i===dockets.length-1?'':'Dockets'}))}
  else if(prn.length){const cnt={};V.printers=prn.map(p=>{const base=/receipt/.test(p.what)?'Receipt':p.what&&p.what!=='physical'?title(p.what):p.where?title(p.where):'Kitchen';cnt[base]=(cnt[base]||0)+1;return{base,p}})
      .map(({base,p},i,A)=>{const k=A.filter(x=>x.base===base).length,idx=A.slice(0,i+1).filter(x=>x.base===base).length;return{name:k>1?base+' '+idx:base,kind:p.kind,ip:'1.1.1.1',fb:'',loc:p.where?title(p.where):'',use:base==='Receipt'?'Receipts':''}});
    const dk2=V.printers.filter(p=>p.use!=='Receipts');if(dk2.length===2&&/^(.+) [12]$/.test(dk2[0].name)){dk2[0].fb=dk2[1].name;dk2[1].fb=dk2[0].name}}
  if(dockets.length){const dr=dockets.filter(n=>/coffee|bar|barista|drink|bev/i.test(n)),fd=dockets.filter(n=>!dr.includes(n));V.workflow={drinks:dr.join(', '),food:fd.join(', ')}}
  const prof=val(R,'menu','profile');if(prof)V.workflow=Object.assign(V.workflow||{},{confirm:cut(strip(prof),300)});
  (R.tab.money?R.tab.money.rows:[]).forEach(r=>note('prep-hubspot',r.cells[0],r.cells[1]+(r.cells[2]?' ('+strip(r.cells[2])+')':'')));
  const hv=k=>val(R,'hardware',k);note('pay-merchant','Rates',hv('rates'));note('pay-merchant','Tipping / MOTO',hv('tip'));note('pay-merchant','Surcharges',hv('surcharge'));note('dev-term','Pairing',hv('posp'));
  const kyc=hv('kyc');if(kyc){V.kyc=/\bapproved\b/i.test(kyc)&&!/not (?:yet )?approved|approval (?:is )?not|not established|to confirm/i.test(kyc)?'Approved':/not started/i.test(kyc)?'Not started':'Pending';note('ecom-kyc','',kyc)}
  (R.rows.hardware||[]).filter(r=>r.tb!==R.tab.hw&&r.tb!==R.tab.money&&/online|\bqr\b|delivery|uber|doordash/i.test(r.label)).forEach(r=>note('ecom-confirm',r.label,r.val));
  (R.rows.hardware||[]).filter(r=>r.tb!==R.tab.hw&&/xero|reservation|inventory|integration/i.test(r.label)).forEach(r=>note('prep-csp',r.label,r.val));
  /* 5. menu */
  const blank=row(R,'menu','blank');if(blank)note('menu-import','Blank prices',blank.val);
  const used=new Set([blank,row(R,'menu','users'),row(R,'menu','profile'),row(R,'menu','courses')].filter(Boolean));
  (R.rows.menu||[]).filter(r=>!used.has(r)&&/\bMI:/.test(r.val)).forEach(r=>{const mi=r.cells.slice(1).map(c=>(c.match(/MI:\s*([^]*?)(?=\b(?:SC|DR|QI|RS):|$)/)||[])[1]).filter(Boolean).join(' ');note('menu-import',strip(r.label),cut(mi,260))});
  ['hygiene','limits','dupes'].forEach(k=>{const r=row(R,'menu',k);if(r)note('menu-import',r.label,cut(r.val,300))});
  const chk=R.sec.menu?[...R.sec.menu.querySelectorAll('ul li, ol li')].map(T).filter(Boolean):[];if(chk.length)note('menu-import','Before import',chk.map(x=>cut(x,160)).join(' / '));
  note('menu-roles','',val(R,'menu','users'));note('pos-courses','',val(R,'menu','courses'));
  /* 7. training */
  const trnP=R.sec.training?[...R.sec.training.querySelectorAll('p')].map(T).filter(Boolean):[];
  const trnL=R.sec.training?[...R.sec.training.querySelectorAll('ul li')].map(T).filter(Boolean):[];
  V.trsNote=[...trnP.filter(p=>!/^all exercises/i.test(p)).slice(0,4),trnL.length&&'Prerequisites and sign-off: '+trnL.map(x=>cut(x,140)).join(' / '),logi&&'Logistics: '+logi].filter(Boolean).map(x=>cut(x,600)).join('\n');
  const TMAP=[[/loyalty|stored value|gift/i,'tro-loyalty'],[/users|permission/i,'tro-users'],[/xero|reporting|report|close|closing|end of day|end-of-day/i,'trr-sales'],[/retail|scann|barcode/i,'tro-prod'],[/payment|tip/i,'trp-pay'],[/correction|refund|void/i,'trp-nav'],[/product|price upkeep|back-office menu|menu change|price change/i,'tro-prod'],[/availability|publishing|online/i,'tro-ecom'],[/opening|resilien|startup|incident/i,'trp-fix'],[/mixed|routing|docket|prep team/i,'trw-print'],[/delivery|channel|repeat ordering/i,'tro-integ'],[/size|extra|modifier|choice|sandwich|variant|food option/i,'trp-order'],[/service basics|service type|dine-in|takeaway|basics/i,'trp-order']];
  (R.tab.trn?R.tab.trn.rows:[]).forEach(r=>{const[who='',ex='',res='',dep='']=r.cells,m=TMAP.find(([re])=>re.test(who))||TMAP.find(([re])=>re.test(ex)),step=m?m[1]:'trw-other';
    const t=cut(who,60)+': '+cut(ex,260)+(res?' Expect: '+cut(res,160):'')+(dep?' Check first: '+cut(dep,160):'');V.trsNotes[step]=(V.trsNotes[step]?V.trsNotes[step]+'\n':'')+t});
  /* 8. launch */
  (R.tab.dates?R.tab.dates.rows:[]).forEach(r=>{const[lab='',state='',ev='']=r.cells,d=dateIn([lab,state,ev],ref),all=state+' '+ev;
    const prop=/propos|likely|unconfirmed|not booked|expect|tentative|implies|preferr|prefer|target/i.test(all)&&!/\bbooked for\b|\bconfirmed for\b/i.test(all);
    const tag=d?{date:d,state:cut(strip(state),80),proposed:prop||/original/i.test(state),text:cut(lab+': '+state+'. '+ev,300)}:null;
    if(/^training|\btraining\b/i.test(lab)&&!/completed/i.test(lab)&&tag&&!V.training)V.training=tag;
    else if(/install/i.test(lab)&&!/completed/i.test(lab)&&tag&&!V.install)V.install=tag;
    else if(/go-?live/i.test(lab)&&!/completed/i.test(lab)&&tag&&!V.golivePlan)V.golivePlan=tag;
    note('trn-ready','Dates',lab+': '+strip(state)+(ev?'. '+ev:''))});
  V.golive=V.golivePlan&&!/original/i.test(V.golivePlan.state)?V.golivePlan:V.install||V.golivePlan||null;
  const cust=[...P.filter(p=>p.customer).flatMap(p=>[p.name,...(p.name.match(/[“"]([^”"]+)[”"]/)||[]).slice(1)]),...(cons.match(/^([A-Z][a-z]+)/)||[]).slice(1)].map(n=>clean(n).split(/[\s“"]/)[0].toLowerCase()).filter(n=>n&&n.length>2);
  const AMAP=[[/price|menu|choice|barcode|product/i,'trb-menu'],[/printer|routing|docket|kds/i,'trw-print'],[/kyc|legal|abn|settlement|payment|moto/i,'trp-pay'],[/permission|role|refund|staff rights/i,'tro-users'],[/loyalty|gift|xero|tax|reporting/i,'tro-loyalty'],[/booking|\bbook|trainer|installer|\bdates?\b|allocation/i,'trc-install'],[/internet|network|router|coverage|wap|modem/i,'trc-install'],[/hardware|dispatch|staging|ipad|model|licence|entitlement/i,'trw-modules'],[/online|delivery|\bqr\b|integration/i,'tro-integ'],[/commercial|total|travel|billing|commencement/i,'trc-qs']];
  if(R.tab.gates){const tb=R.tab.gates,ci=col(tb,/issue|decision|blocker/i),gi=ci>=0?ci:Math.max(0,col(tb,/gate/i)),oi=col(tb,/owner/i),bi=tb.head.findIndex((h,k)=>k!==gi&&/^(?:before|gate|when|needed by)/i.test(h));
    tb.rows.forEach(r=>{const gate=r.cells[gi]||'',own=oi>=0?r.cells[oi]||'':'',before=bi>=0?r.cells[bi]||'':'';if(!gate)return;const lo=own.toLowerCase();
      const who=cust.some(n=>lo.includes(n))?'Customer':/internet|network|router|install|wap|modem|coverage|hardware|dispatch/i.test(gate)&&/to confirm|technical|install/i.test(own)?'Install team':'Oolio';
      const m=AMAP.find(([re])=>re.test(gate));V.actions.push({t:cut(gate,180)+(own&&!/^owner to confirm\.?$/i.test(own)?' ('+cut(own,90)+')':'')+(before?' · before '+cut(before.replace(/^before\s+/i,''),60):''),who,step:m?m[1]:'trc-qs'})})}
  const tests=R.sec.launch?[...R.sec.launch.querySelectorAll('ul li, ol li')].map(T).filter(Boolean):[];if(tests.length)note('trn-ready','Test and sign-off checklist',tests.map(x=>cut(x,160)).join(' / '));
  const def=R.sec.launch?[...R.sec.launch.querySelectorAll('p')].map(T).find(p=>/^deferred|follow-up/i.test(p)):'';if(def)note('fu-recap','',def);
  /* 10. quote and pricing */
  V.pricing=pricingOf(R);
  /* 9. sources */
  if(R.sec.sources)linksIn(R.sec.sources).forEach(([t,u])=>{if(/^https?:/.test(u)&&!V.sources.some(x=>x[1]===u))V.sources.push([t||u,u])});
  const tk=V.sources.find(([t,u])=>/\/0-5\/\d+$/.test(u)&&!/kyc|payment|online/i.test(t))||V.sources.find(([t,u])=>/\/0-5\/\d+$/.test(u));if(tk)V.group.csp=tk[1];
  if(!V.group.hubspot){const c2=V.sources.find(([,u])=>/\/0-2\/\d+$/.test(u));if(c2)V.group.hubspot=c2[1]}
  const lim=R.sec.sources?[...R.sec.sources.querySelectorAll('ul li')].map(T).filter(Boolean):[];if(lim.length)note('prep-csp','Gaps in the guide',lim.slice(0,5).map(x=>cut(x,220)).join(' / '));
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
  if(V.email)F('biz-contact','email','Venue email',V.email);else if(V.owner&&V.owner.email)F('biz-contact','email','Venue email (owner’s: no venue mailbox in the guide)',V.owner.email);
  if(V.phone)F('biz-contact','phone','Venue phone',V.phone);
  const contact=V.owner?[V.owner.name+' (owner)',V.owner.phone||V.phone,V.owner.prefers].filter(Boolean).join(', '):'';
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
  const staff=V.staff||[];
  const have=new Set((o.staff||[]).map(x=>fold(x.name))),newS=staff.filter(x=>!have.has(fold(x.name)));
  if(newS.length)add('Setup Tracker','Staff list (adds '+newS.length+')',(o.staff||[]).map(x=>x.name).join(', '),(o.staff||[]).concat(newS).map(x=>x.name).join(', '),P=>{P.staff=(o.staff||[]).concat(newS)},{on:true});
  const STEPT=s=>(OV&&OV.steps&&o.id?(OV.steps(o.id).find(x=>x.id===s)||{}).t:'')||s;
  Object.entries(V.notes).forEach(([s,L])=>{const txt=L.join('\n'),old=((o.steps||{})[s]||{}).note||'',nx=mergeNote(old,txt,D);
    add('Notes','Note on “'+STEPT(s)+'”',old?'(adds to the note)':'',txt,P=>{(P.steps[s]=P.steps[s]||{}).note=nx},{on:true,note:1,key:'note:'+s})});
  const trs=o.trs||{};
  if(V.training)add('Training Session','Session date',trs.date||'',V.training.date,P=>{(P.trs=P.trs||{}).date=V.training.date});
  const att=(V.staff||[]).map(x=>x.name+(x.role?' ('+x.role.split(/[;,(]/)[0].trim().toLowerCase()+')':'')).join(', ');
  if(att)add('Training Session','Attendees',trs.people||'',att,P=>{(P.trs=P.trs||{}).people=att});
  if(V.trsNote)add('Training Session','Session plan note',trs.gnote?'(adds to the note)':'',V.trsNote,P=>{(P.trs=P.trs||{}).gnote=mergeNote(trs.gnote,V.trsNote,D)},{on:true,note:1});
  Object.entries(V.trsNotes).forEach(([s,txt])=>{const old=(trs.notes||{})[s]||'';add('Training Session','Run-sheet note: '+s,old?'(adds to the note)':'',txt,P=>{const T2=(P.trs=P.trs||{});(T2.notes=T2.notes||{})[s]=mergeNote(old,txt,D)},{on:true,note:1})});
  const haveA=new Set((trs.actions||[]).map(a=>fold(a.t))),newA=V.actions.filter(a=>!haveA.has(fold(a.t)));
  if(newA.length)add('Training Session','Action items (adds '+newA.length+')',(trs.actions||[]).length?(trs.actions.length+' already'):'',newA.map(a=>'['+a.who+'] '+a.t).join('\n'),P=>{const now=Date.now(),me=OV&&OV.me?OV.me():'';
    (P.trs=P.trs||{}).actions=(trs.actions||[]).concat(newA.map((a,i)=>({id:'a'+now.toString(36)+i+Math.random().toString(36).slice(2,4),t:a.t,who:a.who,due:'',step:a.step,done:0,at:now,by:me})))},{on:true,note:1});
  if(G){if(V.owner)add('Organisation','Organisation contact',G.contact||'',contact,(P,GP)=>{if(GP)GP.contact=contact});
    if(V.groupNotes)add('Organisation','Organisation notes (who’s who)',G.notes?'(adds to the note)':'',V.groupNotes,(P,GP)=>{if(GP)GP.notes=mergeNote(G.notes,V.groupNotes,D)},{on:true,note:1})}
  if(V.pricing)add('Pricing','Quoted pricing (feeds the Pricing calculator)',prcSummary(o.pricing),prcSummary(V.pricing),P=>{P.pricing=Object.assign({},V.pricing,{at:Date.now(),from:'guide',date:V.date})});
  add('Venue record','Guide on file',o.guide?(o.guide.title||'')+' (imported '+new Date(o.guide.at).toLocaleDateString('en-AU')+')':'',V.name+' – '+V.dateText+(V.sources.length?' · '+V.sources.length+' source links':''),P=>{P.guide={at:Date.now(),title:V.name+' - Oolio Setup and Training Guide - '+V.dateText,date:V.date,file:V.file||'',sources:V.sources.slice(0,30),standard:STANDARD}},{on:true});
  return items}

/* ---------- the dialog ---------- */
function dlg(){return g('lx-dlg')}
function pick(){const i=document.createElement('input');i.type='file';i.accept='.html,.htm,.md,.markdown,text/html,text/markdown';i.onchange=()=>{if(i.files[0])start(i.files[0],PICKFOR)};i.click()}
let PICKFOR='';
async function start(file,venueId){const d=dlg();if(!d||!OV)return;let html='';
  try{html=await textOf(file)}catch(e){return show('<p class="lx-bad">That file couldn’t be read.</p>')}
  const C=check(html);
  const head='<h2>'+IC('file-check')+'Import setup guide</h2><p class="lx-cn">'+esc(file.name)+' · checked against '+esc(STANDARD)+': '+C.found.sec+' of '+C.want.sec+' sections, '+C.found.keys+' of '+C.want.keys+' key details found.</p>';
  if(!C.ok)return show(head+'<div class="gi-err" role="alert"><b>This file doesn’t match the standard, so nothing was imported.</b><ul>'+C.errors.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>'+
    '<p>Either the Breeze prompt’s output has changed shape (rewrite the prompt so it keeps the 9 numbered sections, with a hardware table, a dates table and an open decisions table), or the importer needs updating to the new layout (guide-import.js, ROWS and KEYS).</p></div>'+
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
  const f=[...e.dataTransfer.files].find(x=>/\.(html?|md|markdown)$/i.test(x.name)||x.type==='text/html'||x.type==='text/markdown');if(!f)return;e.preventDefault();if(OV.readOnly)return;
  const tracker=location.hash.slice(1)==='setup'&&document.querySelector('#st-name'),venue=tracker&&OV.activeId?OV.activeId:'';
  // a Guide Recorder export (a recorded how-to guide, not a setup guide) goes to the Guides tab instead (guides.js)
  const GD=window.OolioGuides;if(!GD||!window.OOLIO_HOSTED||!/\.html?$/i.test(f.name)){start(f,venue);return}
  f.text().then(t=>{if(GD.isExport(t)){location.hash='guides';GD.importFiles([f])}else start(f,venue)},()=>start(f,venue))});
})();
