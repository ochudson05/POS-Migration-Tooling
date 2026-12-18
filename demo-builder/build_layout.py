"""Turns the venue's REAL till layout (typed in from Office > Items > Menus > Layouts) into layout.json.
The `pages` list below is the worked example (Coolangatta Pizzeria, read 2026-12-18): replace it with the venue's own tiles.
Cell = (product name, colour key) | None (empty slot) | 'ARROWS' (slot 36 of a screen) | 'BACK' | 'LINK:<page id>:<label>'.
Every 36 cells is one screen (6 x 6). Run after build_menu.py; it prints unmatched tiles and products not on the layout.
"""
import json,re
m=json.load(open('menu.json',encoding='utf-8'))
norm=lambda s:re.sub(r'[^a-z0-9]','',s.lower().replace('é','e').replace('&','and'))
idx={norm(p['name']):p['name'] for p in m['products']}
C=dict(pu='#673ab6',or_='#ff5722',te='#009688',ma='#9c27b0',gr='#4caf50',pk='#e91e63',ye='#ffeb3b',lg='#8bc24b',cy='#00bcd4',bl='#2196f3')
_=None
def pg(rows): # rows: list of 6 lists of 6 (name,colour) or None ; arrows implied at slot 36 of each screen
    out=[]
    for r in rows:
        for c in r: out.append(c)
    return out
P,O,T,M,G,K,Y,L='pu','or_','te','ma','gr','pk','ye','lg'
pages=[
 {"id":"pizza","name":"Pizza & Vg Pizza","c":C['cy'],"cells":[
  ("Aussie",P),("BBQ Beef & Rashers",P),("BBQ Chicken",P),_,_,("Dipping Sauce",M),
  ("Capricciosa",P),("Classic Pepperoni",P),_,("Garlic Prawn",P),_,_,
  ("Hawaiian",P),("Hot Honey Pepperoni",P),("Italiano",P),("La Regina (The Queen)",P),("Marinara",P),("Meat Deluxe",P),
  ("Moroccan Lamb",P),("Truffled Wagyu",P),("Supreme",P),_,_,_,
  ("Pesto Chicken",P),("Souvlaki Lamb",P),("Southern Chicken Club",P),("Peri-Peri Chicken",P),("Prosciutto",P),_,
  ("Classic Cheese",O),("Margherita",O),("Sicilian Eggplant",O),("Simply Cheese",O),("Smokey BBQ Jackfruit",O),"ARROWS",
  ("Truffle Mushroom",O),("Wagyu Prawn",P),("Veggie Supreme",P)]},
 {"id":"pasta","name":"Pasta and Vegan Pizza","c":C['bl'],"cells":[
  ("Basil Pesto",P),("Bolognese",P),("Boscaiola",P),("Carbonara",P),("Creamy Avocado",P),_,
  ("Gamberi",P),_,("Pollo",P),("Truffle (VG)",P),("Vegetariana (VG)",P),_,
  _,_,_,_,_,_,_,_,_,_,_,_,
  ("Vegan Classic Cheese",T),("Vegan Margherita",T),("Vegan Sicilian Eggplant",T),("Vegan Simply Cheese",T),("Vegan Smokey BBQ Jackfruit",T),("Vegan Truffle Mushroom",T),
  ("Vegan Veggie Supreme",T),_,_,("Classic Vegan Pepperoni",P),_,"ARROWS"]},
 {"id":"bev","name":"Beverages","c":C['or_'],"cells":[
  ("Asahi Super Dry",P),("Balter XPA",P),("Black Hops Goat Hazy IPA",P),("Corona",P),("Great Northern Original",P),("Peroni Red",P),
  ("Somersby Apple Cider",P),("Stone & Wood",P),("XXXX Gold",P),_,_,_,
  ("Apple Juice",P),("Cascade Ginger Beer",P),("Cascade Lemon, Lime & Bitters",P),("Coke",P),("Coke No Sugar",P),("Fanta",P),
  ("NU Spring Water 600ml",P),("Orange Juice",P),("San Pellegrino Sparkling Water",P),("Sprite",P),_,("LINK:wine:Wine",T),
  ("Canadian Club Dry",P),("Gordon's Pink Gin & Soda",P),("Jack Daniel's & Cola",P),("Vodka Cruiser",P),_,_,
  _,_,_,_,_,"ARROWS"]},
 {"id":"wine","name":"Wine","parent":"bev","c":C['or_'],"cells":[
  ("Corte Giara Pinot Grigio",Y),("Haha Sauvignon Blanc",Y),_,_,_,_,
  ("Fantini Cerasuolo Rosé",K),_,_,_,_,_,
  ("Riva Dei Frati Prosecco",L),_,_,_,_,_,
  ("Redbank Sangiovese",O),("West Cape Howe Pinot Noir",O),("Sister's Run Epiphany Shiraz",O),_,_,_,
  _,_,_,_,_,_,_,_,_,_,"BACK","ARROWS"][:36]},
 {"id":"salad","name":"Salads, Starters & Wings","c":C['pk'],"cells":[
  ("Caprese (VG)",G),("Italian Salad (V)",G),("Rocket Salad (VG)",G),_,_,_,
  _,_,_,_,_,_,
  ("Cheesy Garlic Squares (VG)",P),("Cheesy Hot Honey Squares (VG)",P),("Garlic Bread (VG)",P),("Mozzarella Sticks (6)",P),("Waffle Fries",P),_,
  _,_,_,_,_,_,
  ("Smokey BBQ Beef Ribz",K),("Smokey BBQ Beef Ribz & Wingz",K),("Wingz",K),_,_,_,
  _,_,_,_,_,"ARROWS"]},
 {"id":"des","name":"Desert","c":C['ma'],"cells":[
  ("Biscoff Apple Pie Calzone (VG)",P),("Dubai Chocolate Calzone (VG)",P),("Mini Spanish Churros (VG)",P)]},
]
miss=[]
out=[]
for p in pages:
    cells=[]
    for c in p['cells']:
        if c is None: cells.append(None)
        elif c=="ARROWS": cells.append({"t":"a"})
        elif c=="BACK": cells.append({"t":"b"})
        else:
            n,col=c
            if n.startswith("LINK:"):
                _,to,label=n.split(":"); cells.append({"t":"l","to":to,"n":label,"c":C.get(col,col) if col in C else {'pu':C['pu'],'or_':C['or_'],'te':C['te'],'ma':C['ma'],'gr':C['gr'],'pk':C['pk'],'ye':C['ye'],'lg':C['lg']}[col]}); continue
            colhex={'pu':C['pu'],'or_':C['or_'],'te':C['te'],'ma':C['ma'],'gr':C['gr'],'pk':C['pk'],'ye':C['ye'],'lg':C['lg']}[col]
            k=norm(n); real=idx.get(k)
            if not real:
                cand=[v for kk,v in idx.items() if kk.startswith(k) or k.startswith(kk) or (len(k)>6 and k[:12] in kk)]
                real=cand[0] if len(cand)==1 else None
            if not real: miss.append(n)
            cells.append({"t":"i","p":real,"n":n,"c":colhex})
    out.append({"id":p['id'],"name":p['name'],"parent":p.get('parent'),"c":p['c'],"cells":cells})
print("unmatched:",miss)
placed={c['p'] for p in out for c in p['cells'] if c and c['t']=='i' and c['p']}
print("not on layout:",[p['name'] for p in m['products'] if p['name'] not in placed])
# online store
secs=[("Pizza",[ "Aussie","BBQ Beef & Rashers","BBQ Chicken","Capricciosa","Classic Pepperoni","Garlic Prawn","Hawaiian","Hot Honey Pepperoni","Italiano","La Regina (The Queen)","Marinara","Meat Deluxe","Moroccan Lamb","Peri-Peri Chicken","Pesto Chicken","Prosciutto","Southern Chicken Club","Souvlaki Lamb","Supreme","Truffled Wagyu","Wagyu Prawn"]),
 ("Vegetarian and Vegan Pizza",["Classic Cheese","Margherita","Sicilian Eggplant","Simply Cheese","Smokey BBQ Jackfruit","Truffle Mushroom","Veggie Supreme","Classic Vegan Pepperoni","Vegan Classic Cheese","Vegan Margherita","Vegan Sicilian Eggplant","Vegan Simply Cheese","Vegan Smokey BBQ Jackfruit","Vegan Truffle Mushroom","Vegan Veggie Supreme"]),
 ("Pasta",["Nonna's Sugo Pomodoro (Vg)","Basil Pesto","Bolognese","Boscaiola","Carbonara","Creamy Avocado","Gamberi","Pollo","Truffle (Vg)","Vegetariana (Vg)"])]
cats={}
for p in m['products']: cats.setdefault(p['cat'],[]).append(p['name'])
print({k:len(v) for k,v in cats.items()})
print([n for n in cats['Pasta']])
json.dump({"pages":out},open('layout.json','w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
