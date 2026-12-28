/* Menu Hauler: Pricing (#pricing, the second item under the Venues tab).
   A rough monthly Oolio cost for a venue, from the printed Oolio Pricing sheet (Core $80, Full Service $150 a month,
   add-ons, devices). Prices are flexible and set-up and payment fees are extra, so this is a tool for estimating
   what a restaurant will spend, never a quote.
   Where the numbers come from, in this order, for the venue picked in the header:
     1. o.pricing from the HubSpot setup guide (section 10 of the Breeze prompt, read by guide-import.js: the quoted plan,
        venues, discount, set-up fee, add-ons and device counts) or from an earlier "Save to venue" here;
     2. otherwise the venue's devices in the Setup Tracker (POS, mPOS, KDS and kiosk counts);
     3. otherwise blank, so it also works as a plain calculator with no venue.
   Edits stay in this browser until "Save to venue", which stores o.pricing on the venue (one timeline entry, with Undo).
   quote(state) is a pure function, tested in _test-pricing.html. PRICES is the one place to change when the sheet changes.
   Reads window.OolioVenues; build_apps.py puts this after kds-router.js. Ids and classes start pc-. */
(()=>{
const g=id=>document.getElementById(id),root=g('pc-root'),OV=window.OolioVenues||null;if(!root)return;
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const IC=n=>window.mhIcon?window.mhIcon(n):'';
const view=()=>location.hash.slice(1);

/* ---------- the price sheet (read from a photo of the printed sheet, 17 Dec 2026; all per month, unconfirmed for add-ons and devices) ---------- */
const PRICES={
  plan:{core:80,full:150},
  features:[{k:'table',n:'Table Mode'},{k:'courses',n:'Courses and covers'},{k:'print',n:'Advanced Printing'}], // Full Service only
  addons:[{k:'wait',n:'Waitlist',p:10},{k:'inv',n:'Inventory (coming soon)',p:20},{k:'acc',n:'Accounting and Rostering',p:20},
    {k:'res',n:'Reservation',p:20},{k:'tpo',n:'Third-party online ordering (Uber Eats, DoorDash)',p:20}], // extra on Core, included in Full
  devices:[{k:'pos',n:'Additional Oolio POS',p:30},{k:'mpos',n:'Oolio mPOS',p:20},{k:'kiosk',n:'Oolio Kiosk',p:30},
    {k:'kds',n:'Kitchen display screen (KDS)',p:20},{k:'menu',n:'Menu board',p:10}]};
const PLAN_NAME={core:'Oolio Core',full:'Oolio Full Service'};

/* ---------- the maths (pure) ----------
   s = {venues, disc, setup, mode:'auto'|'core'|'full', features:{table,courses,print}, addons:{wait,...}, dev:{pos,...}} */
function quote(s){
  const v=Math.max(1,Math.floor(s.venues)||1),F=s.features||{},A=s.addons||{},D=s.dev||{};
  const needsFull=!!(F.table||F.courses||F.print);
  let addonCore=0;const addonLines=[];
  PRICES.addons.forEach(a=>{if(A[a.k]){addonCore+=a.p*v;addonLines.push({name:a.n,amt:a.p*v})}});
  let dev=0;const devLines=[];
  PRICES.devices.forEach(d=>{const n=Math.max(0,Math.floor(D[d.k])||0);if(n){dev+=n*d.p;devLines.push({name:n+' × '+d.n,amt:n*d.p})}});
  const core=needsFull?null:PRICES.plan.core*v+addonCore+dev,full=PRICES.plan.full*v+dev;
  const mode=s.mode||'auto';
  let pick=needsFull?'full':mode==='core'?'core':mode==='full'?'full':(core<=full?'core':'full');
  const gross=pick==='core'?core:full,disc=Math.min(100,Math.max(0,Number(s.disc)||0)),net=gross*(1-disc/100);
  return{venues:v,needsFull,core,full,pick,gross,disc,net,planAmt:PRICES.plan[pick]*v,listPlan:PRICES.plan[pick]*v,
    addonLines:pick==='core'?addonLines:[],devLines,addonCore,year:net*12+(Number(s.setup)||0),day:net*12/365,
    forcedFull:needsFull&&mode==='core',coreCheaper:!needsFull&&core!=null&&core<=full}}
window.PricingCalc={quote,PRICES};

/* ---------- state per venue ---------- */
const MEM={},SAVED={};
const blank=()=>({venues:1,disc:0,setup:0,mode:'auto',features:{},addons:{},dev:{},src:'blank',srcAt:0});
function fromDevices(o){const d={pos:0,mpos:0,kiosk:0,kds:0,menu:0};
  (o&&o.devices||[]).forEach(x=>{const t=((x.role||'')+' '+(x.name||'')+' '+(x.hw||'')).toLowerCase();
    if(/menu board/.test(t))d.menu++;else if(/kiosk/.test(t))d.kiosk++;else if(/kds|kitchen display/.test(t)||x.role==='KDS')d.kds++;
    else if(x.role==='MPOS')d.mpos++;else if(x.role==='POS')d.pos++});
  d.pos=Math.max(0,d.pos-1); // the plan covers the first POS (unconfirmed: the sheet only says "Additional Oolio POS")
  return d}
function stateFor(o){const id=o&&o.id||'_';const p=o&&o.pricing||null,key=id+'|'+(p?p.at:0);
  if(MEM[id]&&MEM[id].key===key)return MEM[id].s;
  const s=blank();
  if(p){s.src=p.from==='calculator'?'saved':'guide';s.srcAt=p.at||0;s.venues=p.venues||1;s.disc=p.disc||0;s.setup=p.setup||0;s.mode=p.mode||(p.plan==='core'||p.plan==='full'?p.plan:'auto');
    s.features=Object.assign({},p.features);s.addons=Object.assign({},p.addons);s.dev=Object.assign({},p.dev);
    if(!Object.values(s.dev).some(Boolean)&&o&&o.devices){s.dev=fromDevices(o);s.devFrom='devices'}}
  else if(o&&(o.devices||[]).length){s.dev=fromDevices(o);s.src='devices'}
  MEM[id]={key,s};return s}
const venue=()=>OV&&OV.active?OV.active():null;
let LASTSIG='',MSG='';

/* ---------- drawing ---------- */
const money=n=>{n=Math.round(n*100)/100;return'$'+n.toLocaleString('en-AU',{minimumFractionDigits:n%1?2:0,maximumFractionDigits:2})};
function build(){
  const o=venue(),s=stateFor(o),p=o&&o.pricing||null,ro=!!(OV&&OV.readOnly);
  LASTSIG=(o?o.id:'_')+'|'+(p?p.at:0);
  const srcNote=!o?'No venue picked: this works as a plain calculator. Pick a venue in the header to start from its HubSpot quote and devices.'
    :s.src==='guide'?'Filled from the HubSpot setup guide'+(p&&p.date?' of '+esc(new Date(p.date+'T00:00').toLocaleDateString('en-AU',{day:'numeric',month:'short',year:'numeric'})):'')+'. Change anything below to see the effect.'
    :s.src==='saved'?'Your saved estimate for this venue'+(p&&p.at?' ('+esc(new Date(p.at).toLocaleDateString('en-AU'))+')':'')+'.'
    :s.src==='devices'?'Devices counted from the Setup Tracker. No quote has been read from HubSpot yet: run the setup guide prompt (it now has a “Quote and pricing” section) and import it on the venue record.'
    :'Nothing recorded for this venue yet. Run the HubSpot setup guide prompt (with its “Quote and pricing” section) and import it, or fill this in by hand.';
  const row=(label,small,ctl)=>'<div class="pc-row"><label>'+label+(small?'<small>'+small+'</small>':'')+'</label>'+ctl+'</div>';
  const chk=(grp,k)=>'<input type="checkbox" data-pc="'+grp+'" data-k="'+k+'"'+((s[grp]||{})[k]?' checked':'')+'>';
  const step=k=>'<div class="pc-step"><button type="button" data-pcd="'+k+'" data-n="-1" aria-label="One fewer">−</button><span id="pc-n-'+k+'">'+(+s.dev[k]||0)+'</span><button type="button" data-pcd="'+k+'" data-n="1" aria-label="One more">+</button></div>';
  const posHint=o&&(o.devices||[]).filter(x=>x.role==='POS').length;
  root.innerHTML='<h1>Pricing</h1><p class="pc-sub">A rough monthly Oolio cost for a restaurant. Prices are flexible and there are set-up fees, so this is a guide for planning spend, not a quote.</p>'
  +'<div class="pc-wrap"><div>'
  +'<section class="pc-card"><h2>Where these numbers come from</h2><p class="pc-note">'+srcNote+'</p>'+quotedPanel(p)+'</section>'
  +'<section class="pc-card"><h2>Venue</h2>'
    +row('Number of venues','The plan and the integrations are priced per venue','<input type="number" min="1" data-pcv="venues" value="'+s.venues+'">')
    +row('Plan','Auto picks the cheaper one that fits','<select data-pcv="mode"><option value="auto">Auto (cheapest)</option><option value="core">Oolio Core</option><option value="full">Oolio Full Service</option></select>')
    +row('Discount on the subscription (%)','Prices are flexible: type the discount you expect','<input type="number" min="0" max="100" data-pcv="disc" value="'+s.disc+'">')
    +'</section>'
  +'<section class="pc-card"><h2>Needs Full Service</h2>'+PRICES.features.map(f=>row(f.n,'Not available on Core',chk('features',f.k))).join('')+'</section>'
  +'<section class="pc-card"><h2>Add-ons <span class="pc-note">(extra on Core, included in Full Service)</span></h2>'+PRICES.addons.map(a=>row(esc(a.n),money(a.p)+' per venue on Core',chk('addons',a.k))).join('')+'</section>'
  +'<section class="pc-card"><h2>Devices <span class="pc-note">(same price on both plans)</span></h2>'
    +PRICES.devices.map(d=>row(esc(d.n),money(d.p)+' each'+(d.k==='pos'&&posHint?' · the Setup Tracker lists '+posHint+' POS ('+Math.max(0,posHint-1)+' after the first)':''),step(d.k))).join('')+'</section>'
  +'<section class="pc-card"><h2>One-off (not in the monthly total)</h2>'+row('Set-up fee ($)','Type what was quoted; it only shows in the first-year figure','<input type="number" min="0" data-pcv="setup" value="'+s.setup+'">')+'</section>'
  +'</div><aside class="pc-side"><section class="pc-card" id="pc-est"></section></aside></div>';
  root.querySelector('[data-pcv="mode"]').value=s.mode;
  est();
}
// what the HubSpot guide said, word for word, beside the calculator's own figures
function quotedPanel(p){if(!p||p.from==='calculator'&&!p.text)return'';const t=p.text||{};
  const L=[['Plan quoted',t.plan],['Plan price quoted',t.planPrice],['Discount or special pricing',t.discount],['Set-up fee',t.setup],['Billing and term',t.billing],['Quote source',t.source]].filter(x=>x[1]);
  return L.length?'<dl class="pc-quoted">'+L.map(([a,b])=>'<dt>'+esc(a)+'</dt><dd>'+esc(b)+'</dd>').join('')+'</dl>':''}
function est(){const el=g('pc-est');if(!el)return;const o=venue(),s=stateFor(o),q=quote(s),p=o&&o.pricing||null;
  let w='';
  if(q.forcedFull)w+='<div class="pc-warn">A feature you ticked is only in Full Service, so Core isn’t possible. Showing Full Service.</div>';
  else if(q.needsFull)w+='<div class="pc-warn">A feature you ticked is only in Full Service.</div>';
  else if(s.mode==='auto'&&q.pick==='full')w+='<div class="pc-warn">Full Service is cheaper here: the Core add-ons come to '+money(q.addonCore)+', more than the $70 per venue gap.</div>';
  if(p&&p.monthly!=null){const per=q.venues>1?' per venue':'';const gap=Math.round((p.monthly-PRICES.plan[q.pick])*100)/100;
    w+='<div class="pc-cmp">HubSpot quote: '+money(p.monthly)+' a month'+esc(per)+' for the plan. List price for '+PLAN_NAME[q.pick]+' is '+money(PRICES.plan[q.pick])+(gap?' ('+(gap>0?'quote is '+money(gap)+' higher':'quote is '+money(-gap)+' lower, so a discount')+')':' (same)')+'.</div>'}
  let t='<tr><td>'+PLAN_NAME[q.pick]+(q.venues>1?' × '+q.venues+' venues':'')+'</td><td>'+money(q.planAmt)+'</td></tr>';
  q.addonLines.concat(q.devLines).forEach(l=>{t+='<tr><td>'+esc(l.name)+'</td><td>'+money(l.amt)+'</td></tr>'});
  if(q.disc)t+='<tr><td>Discount '+q.disc+'%</td><td>−'+money(q.gross-q.net)+'</td></tr>';
  t+='<tr class="pc-t"><td>Monthly</td><td>'+money(q.net)+'</td></tr>';
  el.innerHTML='<h2>Estimate</h2><div class="pc-total">'+money(q.net)+' <span>a month</span></div>'
    +'<div class="pc-note">'+money(q.day)+' a day · '+money(q.net*12)+' a year'+(q.disc?' after '+q.disc+'% off':'')+'</div>'
    +'<span class="pc-tag">'+PLAN_NAME[q.pick]+'</span>'+w
    +'<div class="pc-cmpgrid"><div class="'+(q.pick==='core'?'pc-pick':'')+'">Core<b>'+(q.core==null?'n/a':money(q.core))+'</b></div><div class="'+(q.pick==='full'?'pc-pick':'')+'">Full Service<b>'+money(q.full)+'</b></div></div>'
    +'<table class="pc-lines">'+t+'</table>'
    +'<p class="pc-note">First year with the set-up fee: '+money(q.year)+'. Excludes payment fees, terminal rental, hardware and e-commerce fees.</p>'
    +'<div class="pc-acts"><button type="button" class="pc-btn" data-pca="copy">'+IC('copy')+'Copy summary</button>'
    +(o?'<button type="button" class="pc-btn pc-main" data-pca="save"'+(OV&&OV.readOnly?' disabled title="View-only access"':'')+'>Save to venue</button>':'')
    +(o&&o.pricing&&MEM[o.id]?'<button type="button" class="pc-btn" data-pca="reset">Reset</button>':'')+'</div>'
    +(MSG?'<p class="pc-note" role="status">'+esc(MSG)+'</p>':'')}

/* ---------- actions ---------- */
function summary(){const o=venue(),s=stateFor(o),q=quote(s),L=['Oolio estimate'+(o&&o.name?' for '+o.name:'')+': '+money(q.net)+' a month ('+PLAN_NAME[q.pick]+', '+q.venues+' venue'+(q.venues>1?'s':'')+')'];
  L.push('- '+PLAN_NAME[q.pick]+' '+money(q.planAmt));q.addonLines.concat(q.devLines).forEach(l=>L.push('- '+l.name+' '+money(l.amt)));
  if(q.disc)L.push('- Discount '+q.disc+'%');L.push('Excludes set-up, payment fees, terminal rental and hardware. Rough guide only.');return L.join('\n')}
async function copy(){const t=summary();try{await navigator.clipboard.writeText(t);MSG='Summary copied.'}catch(e){MSG='Couldn’t copy: select the figures instead.'}est()}
function save(){const o=venue();if(!o||!OV||OV.readOnly)return;const s=stateFor(o),q=quote(s),old=o.pricing||{};
  const pr={plan:q.pick,mode:s.mode,venues:q.venues,disc:q.disc,setup:Number(s.setup)||0,features:s.features,addons:s.addons,dev:s.dev,
    text:old.text||null,monthly:old.monthly==null?null:old.monthly,estimate:Math.round(q.net*100)/100,at:Date.now(),from:'calculator',by:OV.me?OV.me():'',date:old.date||''};
  OV.save(o.id,{pricing:pr},'Pricing estimate: '+money(q.net)+' a month');MSG='Saved on '+(o.name||'the venue')+'.'}
function reset(){const o=venue();if(!o)return;delete MEM[o.id];MSG='';build()}

root.addEventListener('input',e=>{const t=e.target,o=venue(),s=stateFor(o);
  if(t.dataset.pcv){s[t.dataset.pcv]=t.type==='number'?(t.value===''?0:+t.value):t.value;MSG='';est()}});
root.addEventListener('change',e=>{const t=e.target,o=venue(),s=stateFor(o);
  if(t.dataset.pc){(s[t.dataset.pc]=s[t.dataset.pc]||{})[t.dataset.k]=t.checked;MSG='';est()}
  else if(t.dataset.pcv==='mode'){s.mode=t.value;MSG='';est()}});
root.addEventListener('click',e=>{const d=e.target.closest('[data-pcd]'),a=e.target.closest('[data-pca]');
  if(d){const o=venue(),s=stateFor(o),k=d.dataset.pcd;s.dev[k]=Math.max(0,(+s.dev[k]||0)+ +d.dataset.n);const n=g('pc-n-'+k);if(n)n.textContent=s.dev[k];MSG='';est()}
  else if(a){const k=a.dataset.pca;if(k==='copy')copy();else if(k==='save'){save();est()}else if(k==='reset')reset()}});

function draw(){if(view()!=='pricing')return;const o=venue(),sig=(o?o.id:'_')+'|'+(o&&o.pricing?o.pricing.at:0);
  if(!root.firstChild||sig!==LASTSIG)build();else est()}
if(OV&&OV.on)OV.on(()=>{if(view()==='pricing')draw()});
window.addEventListener('hashchange',()=>{MSG='';draw()});
draw();
window.__pcTest={quote,fromDevices,stateFor,PRICES,MEM};
})();
