"""One-off: turns the two preview templates (data baked in as __MENU__ etc.) into the kit pages under kit/ that read their data
from a venue's link (?t=<token>) or from window.__PACK.  The kit pages are the source from now on; edit kit/*.html, not this file.
Usage: python -I demo-builder/make_kit.py"""
import pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parent / "kit"
OUT.mkdir(exist_ok=True)

KIT_JS = r'''
/* ---- kit: where the data comes from (the venue's link, or window.__PACK when a pack is baked into the page) ---- */
const KIT={base:null,edits:[],token:new URLSearchParams(location.search).get('t')||'',
 async load(){
  if(window.__PACK)return window.__PACK;
  if(!this.token)throw new Error('This preview needs its link. Open it from your Oolio page.');
  const r=await fetch('/api/public/intake/'+encodeURIComponent(this.token),{cache:'no-store'});const j=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(j.error||'This link isn’t right.');
  const pv=j.portal&&j.portal.preview;if(!pv)throw new Error('The preview is not ready yet. Ask your Oolio contact.');return pv},
 /* a copy of the pack with the venue's edits applied; hidden or unknown products are taken out of the sections and the till tiles */
 apply(edits){
  const pack=JSON.parse(JSON.stringify(this.base)),pm=pack.menu.products,byK=new Map(pm.map(p=>[p.name,p]));
  for(const e of edits||[]){const p=byK.get(e.k);if(!p)continue;
   if(e.hide)p.hide=true;if(e.desc!=null)p.desc=e.desc;if(e.price!=null)p.price=e.price;
   if(e.sizes)for(const s of p.sizes)if(e.sizes[s.n]!=null)s.p=e.sizes[s.n];
   if(e.name&&e.name!==p.name){const old=p.name;p.name=e.name;byK.delete(old);byK.set(e.name,p);
    for(const s of pack.secs||[])s.items=s.items.map(i=>i===old?e.name:i);
    for(const g of(pack.layout&&pack.layout.pages)||[])for(const c of g.cells)if(c&&c.t==='i'&&c.p===old){c.p=e.name;c.n=e.name.toUpperCase().slice(0,80)}}}
  const ok=n=>{const p=byK.get(n);return p&&!p.hide};
  pack.secs=(pack.secs||[]).map(s=>({name:s.name,items:s.items.filter(ok)})).filter(s=>s.items.length);
  for(const g of(pack.layout&&pack.layout.pages)||[])g.cells=g.cells.map(c=>c&&c.t==='i'&&!ok(c.p)?null:c);
  return pack},
 fail(msg){document.body.innerHTML='<div style="max-width:420px;margin:80px auto;padding:0 20px;font:500 14px/20px Inter,system-ui,sans-serif;color:#e5e5e5;text-align:center"><p style="font-size:16px;font-weight:600">Preview not available</p><p style="color:#a6a6a6">'+String(msg).replace(/</g,'&lt;')+'</p></div>'}};
window.addEventListener('message',e=>{if(e.origin!==location.origin)return;const d=e.data;if(d&&d.type==='mh-edits'&&Array.isArray(d.edits)){KIT.edits=d.edits;if(KIT.base)applyPack(KIT.apply(KIT.edits))}});
window.kitReady=(async()=>{try{KIT.base=await KIT.load();applyPack(KIT.apply(KIT.edits));try{parent.postMessage({type:'mh-kit-ready'},location.origin)}catch(e){}}catch(e){KIT.fail(e.message)}})();
'''


def read(name):
    return (HERE / name).read_text(encoding="utf-8")


def swap(s, old, new, label):
    if old not in s:
        sys.exit("make_kit: could not find " + label)
    return s.replace(old, new, 1)


# ---- till ----
p = read("pos_template.html")
p = swap(p, "const MENU=__MENU__;\nconst LAY=__LAYOUT__;\n", "<<PACKTAG>>let MENU={products:[],groups:[]},LAY={pages:[]};\n", "pos data lines")
p = swap(p, "const byName={};MENU.products.forEach((p,i)=>byName[p.name]=i);\nconst pageById={};LAY.pages.forEach(p=>pageById[p.id]=p);\nconst tabs=LAY.pages.filter(p=>!p.parent);\nlet page=tabs[0].id,",
         "let byName={},pageById={},tabs=[];\nlet page='',", "pos index lines")
p = swap(p, "fit();render();setInterval(render,60000);",
         "fit();\nfunction applyPack(pack){MENU=pack.menu;LAY=pack.layout||{pages:[]};byName={};MENU.products.forEach((p,i)=>byName[p.name]=i);pageById={};LAY.pages.forEach(g=>pageById[g.id]=g);tabs=LAY.pages.filter(g=>!g.parent);\n if(!tabs.length){KIT.fail('This venue has no till layout in its preview yet.');return}\n if(!pageById[page])page=tabs[0].id;sale=sale.filter(l=>byName[l.name]!=null);render()}\nsetInterval(()=>{if(tabs.length)render()},60000);\n" + KIT_JS, "pos boot")
p = p.replace("<<PACKTAG>>", "")
OUT.joinpath("pos.html").write_text(p.replace("\r\n", "\n"), encoding="utf-8")

# ---- online store ----
s = read("store_template.html")
s = swap(s, "const MENU=__MENU__;\nconst SECS=__SECS__;\n", "let MENU={products:[],groups:[]},SECS=[];\n", "store data lines")
s = swap(s, "const byName={};MENU.products.forEach((p,i)=>byName[p.name]=i);", "let byName={};", "store index line")
a = s.index('document.documentElement.style.setProperty("--primary",BRAND.primary);')
b = s.index('const ICON=')
brand_block = s[a:b]
s = s[:a] + s[b:]
tail_old = s[s.index("const hot=window.claude&&window.claude.hot;"):s.index("</script></body></html>")]
apply_fn = ("function applyBrand(){\n" + brand_block.replace("\n", "\n ") + "\n}\n"
            "function applyPack(pack){MENU=pack.menu;SECS=pack.secs||[];Object.assign(BRAND,Object.fromEntries(Object.entries(pack.brand||{}).filter(([k,v])=>v)));byName={};MENU.products.forEach((p,i)=>byName[p.name]=i);applyBrand();draw()}\n")
s = s.replace(tail_old, apply_fn + KIT_JS)
OUT.joinpath("store.html").write_text(s.replace("\r\n", "\n"), encoding="utf-8")
print("wrote", OUT / "pos.html", OUT / "store.html")
