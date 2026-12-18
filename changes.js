/* How a venue's menu-editor changes are shown to the team. Shared by Customer links (links.html) and the Setup Tracker's
   intake answers page (setup-tracker.html); build_apps.py inlines this file into both. A change (revision) is
   {name, note, at, edits:[{k,name,desc,price,sizes,hide}], layout:[pages], secs:[{name,items}], applied, dismissed}
   and the pack is the venue's preview pack ({menu:{products}, layout:{pages}, secs}). Pure functions plus a bit of CSS. */
(function(){
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const money=v=>'$'+(Math.round(v*100)/100).toFixed(Math.round(v*100)%100?2:0);
const CX={small:'small',muted:'muted'};   // class names for small and muted text; the Setup Tracker passes its own (st-small, st-muted)
// tiles in a new place or colour, products put on or taken off, comparing the venue's pages with the pack's current ones
function layDiff(base,pages){const flat=ps=>{const m=new Map(),all=[];(ps||[]).forEach(g=>g.cells.forEach((c,i)=>{if(c&&c.t==='i'){m.set(g.id+':'+i,c);all.push(c.p)}}));return{m,all}};
  const a=flat(base&&base.pages),b=flat(pages),sa=new Set(a.all),sb=new Set(b.all);let moved=0,colours=0;
  for(const[k,c]of b.m){const o=a.m.get(k);if(!o||o.p!==c.p){if(sa.has(c.p))moved++}else if(String(o.c).toLowerCase()!==String(c.c).toLowerCase())colours++}
  return{moved,colours,added:[...sb].filter(x=>!sa.has(x)),removed:[...sa].filter(x=>!sb.has(x))}}
// items in another section, put on or taken off, sections added or removed, or just a new order
function secDiff(base,secs){const flat=a=>{const m=new Map();(a||[]).forEach(x=>x.items.forEach(i=>m.set(i,x.name)));return m},a=flat(base),b=flat(secs);let moved=0;for(const[i,n]of b)if(a.has(i)&&a.get(i)!==n)moved++;
  const nm=x=>(x||[]).map(y=>y.name),sa=new Set(nm(base)),sb=new Set(nm(secs));
  return{moved,added:[...b.keys()].filter(i=>!a.has(i)),removed:[...a.keys()].filter(i=>!b.has(i)),newSecs:nm(secs).filter(n=>!sa.has(n)),goneSecs:nm(base).filter(n=>!sb.has(n)),same:JSON.stringify(base||[])===JSON.stringify(secs||[])}}
const plural=(n,w)=>n+' '+w+(n===1?'':'s');
function layLines(l){return'<p style="margin:0"><b>Till layout:</b> '+(l.moved?plural(l.moved,'tile')+' in a new place. ':'')+(l.colours?plural(l.colours,'tile')+' in a new colour. ':'')+(l.added.length?'Put on the till: '+esc(l.added.join(', '))+'. ':'')+(l.removed.length?'Taken off the till: '+esc(l.removed.join(', '))+'. ':'')+(!l.moved&&!l.colours&&!l.added.length&&!l.removed.length?'Same as the current layout. ':'')+'</p>'}
function secLines(s){return'<p style="margin:0"><b>Online menu:</b> '+(s.moved?plural(s.moved,'item')+' in another section. ':'')+(s.added.length?'Put on: '+esc(s.added.join(', '))+'. ':'')+(s.removed.length?'Taken off: '+esc(s.removed.join(', '))+'. ':'')+(s.newSecs.length?'New sections: '+esc(s.newSecs.join(', '))+'. ':'')+(s.goneSecs.length?'Sections gone or renamed: '+esc(s.goneSecs.join(', '))+'. ':'')+(s.same?'Same as the current menu. ':!s.moved&&!s.added.length&&!s.removed.length&&!s.newSecs.length&&!s.goneSecs.length?'Items or sections in a new order. ':'')+'</p>'}
// the till pages the venue changed, drawn as mini tills: before and after, the slots that differ outlined
function layVisual(base,pages,cx){cx=cx||CX;css();const bm=new Map(((base&&base.pages)||[]).map(g=>[g.id,g])),out=[];
  const key=c=>c&&c.t==='i'?c.p+'|'+String(c.c).toLowerCase():'';
  const cell=(c,hl)=>{const it=c&&c.t==='i';return'<i class="'+(it?'':'e ')+(c&&c.t==='a'?'ar ':'')+(hl?'hl':'')+'"'+(it?' style="--c:'+esc(c.c||'#673ab6')+'" title="'+esc(c.p)+'"':'')+'>'+(it?esc(c.n||c.p):c&&c.t==='a'?'›':'')+'</i>'};
  for(const g of pages||[]){const o=bm.get(g.id),n=Math.max(g.cells.length,o?o.cells.length:0),diff=new Set();
    for(let i=0;i<n;i++)if(key(o&&o.cells[i])!==key(g.cells[i]))diff.add(i);
    if(!diff.size)continue;const row=(pg,label)=>{const cs=[];for(let i=0;i<n;i++)cs.push(cell(pg&&pg.cells[i],diff.has(i)));return'<div><p class="'+cx.small+' '+cx.muted+'" style="margin:0 0 4px"><b>'+label+'</b></p><div class="lvg">'+cs.join('')+'</div></div>'};
    out.push('<div style="display:grid;gap:6px"><span><b>'+esc(g.name)+'</b> <span class="'+cx.muted+' '+cx.small+'">'+plural(diff.size,'slot')+' changed (outlined)</span></span><div class="lv2">'+(o?row(o,'Before'):'')+row(g,'After')+'</div></div>')}
  return out.length?'<details open><summary class="'+cx.small+'" style="cursor:pointer;font-weight:600">Show the till changes</summary><div style="display:grid;gap:14px;margin-top:8px">'+out.join('')+'</div></details>':''}
// the item edits as rows: [{item, cat, field, old, nu}] against the pack's current products
function editRows(pack,rev){const rows=[],by=new Map(((pack&&pack.menu&&pack.menu.products)||[]).map(p=>[p.name,p]));
  (rev.edits||[]).forEach(e=>{const p=by.get(e.k);if(!p){rows.push({item:e.k,cat:'',field:'Item',old:'(not found)',nu:''});return}
    if(e.name&&e.name!==p.name)rows.push({item:p.name,cat:p.cat,field:'Name',old:p.name,nu:e.name});
    if(e.price!=null&&e.price!==p.price)rows.push({item:p.name,cat:p.cat,field:'Price',old:money(p.price),nu:money(e.price)});
    if(e.sizes)Object.entries(e.sizes).forEach(([l,v])=>{const z=p.sizes.find(x=>x.n===l);rows.push({item:p.name,cat:p.cat,field:'Price ('+l+')',old:z?money(z.p):'(no such size)',nu:money(v)})});
    if(e.desc!=null&&e.desc!==(p.desc||''))rows.push({item:p.name,cat:p.cat,field:'Description',old:p.desc||'',nu:e.desc});
    if(e.hide)rows.push({item:p.name,cat:p.cat,field:'Shown',old:'Yes',nu:'Hidden'})});return rows}
// everything a change contains, as html: the venue's note, item edits, the till before and after, the online menu. cx: class names for small/muted text and the table.
function revHtml(rev,pack,cx){cx=cx||CX;const tbl=cx.table||'tbl',wrap=cx.wrap||'';let h='';
  if(rev.note)h+='<p style="margin:0">“'+esc(rev.note)+'”</p>';
  const rows=pack?editRows(pack,rev):[];
  if(rows.length)h+='<div class="'+wrap+'" style="overflow:auto"><table class="'+tbl+'"><thead><tr><th>Item</th><th>What</th><th>Now</th><th>Venue wants</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+esc(x.item)+(x.cat?'<br><span class="'+cx.muted+' '+cx.small+'">'+esc(x.cat)+'</span>':'')+'</td><td>'+esc(x.field)+'</td><td>'+esc(x.old)+'</td><td><b>'+esc(x.nu)+'</b></td></tr>').join('')+'</tbody></table></div>';
  if(pack&&rev.layout)h+=layLines(layDiff(pack.layout,rev.layout))+layVisual(pack.layout,rev.layout,cx);
  if(pack&&rev.secs)h+=secLines(secDiff(pack.secs,rev.secs));
  return h}
let styled=false;function css(){if(styled||typeof document==='undefined')return;styled=true;const s=document.createElement('style');
  s.textContent='.lv2{display:grid;grid-template-columns:1fr 1fr;gap:14px}@media(max-width:800px){.lv2{grid-template-columns:1fr}}'+
  '.lvg{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:2px}.lvg i{display:grid;place-items:center;min-height:26px;padding:1px;border-radius:3px;font-style:normal;font-size:.5rem;font-weight:700;line-height:1.1;text-transform:uppercase;text-align:center;overflow:hidden;background:var(--c,transparent);color:#fff;border:1px dashed rgba(136,136,136,.35)}'+
  '.lvg i:not(.e){border-style:solid;border-color:transparent}.lvg i.ar{color:#888}.lvg i.hl{outline:2px solid #f59e0b;outline-offset:-1px}';
  document.head.appendChild(s)}
window.MHChanges={esc,money,layDiff,secDiff,layLines,secLines,layVisual,editRows,revHtml};
})();
