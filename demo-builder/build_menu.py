"""Builds menu.json (products, sizes, option groups) from a venue's Oolio One import.
Usage: python -I build_menu.py <folder> "<combined import>.csv" "<modifier groups>.csv" [out.json]
Both CSVs are read as UTF-8 with BOM; a bad character in a name (for example Ros\ufffd) is repaired in fix().
"""
import csv, json, sys
D = sys.argv[1].rstrip("/\\") + "/"
IMPORT, GROUPS = sys.argv[2], sys.argv[3]
OUT = sys.argv[4] if len(sys.argv) > 4 else "menu.json"
fix = lambda s: s.replace("Ros\ufffd", "Rosé").replace("\ufffd", "")
rows = list(csv.DictReader(open(D+IMPORT, encoding="utf-8-sig", errors="replace")))
prods, order = {}, []
for r in rows:
    if r["Product Type*"] == "Modifier": continue
    n = fix(r["Product Name*"]); cat = r["Category*"]
    if r["Product Type*"] == "Variant": continue
    if n not in prods:
        if cat == "Pizza" and "Vegan" in n: cat = "Vegan Pizza"
        prods[n] = {"name": n, "cat": cat, "desc": fix(r["Description"]), "price": 0, "sizes": [], "printer": r["Printer Profiles"]}
        order.append(n)
    p = prods[n]
    price = float(r["Sell Price*"] or 0)
    if r["Variant Name"]: p["sizes"].append({"n": fix(r["Variant Name"]), "p": price})
    else: p["price"] = price
cats = []
for n in order:
    if prods[n]["cat"] not in cats: cats.append(prods[n]["cat"])
# put Vegan Pizza right after Pizza
if "Vegan Pizza" in cats:
    cats.remove("Vegan Pizza"); cats.insert(cats.index("Pizza")+1, "Vegan Pizza")
def split_links(text):
    """Product names can contain ", ", so take the longest run of pieces that names a product."""
    parts, out, i = [fix(x.strip()) for x in text.split(", ")] if text else [], [], 0
    while i < len(parts):
        j = next((j for j in range(len(parts), i, -1) if ", ".join(parts[i:j]) in prods), i + 1)
        out.append(", ".join(parts[i:j])); i = j
    return out
g = list(csv.DictReader(open(D+GROUPS, encoding="utf-8-sig", errors="replace")))
groups, cur = [], None
pizza_over = {"Hot Honey": 3, "Anchovies": 3, "House Cooked Chicken": 4, "Vegan Pepperoni": 4, "Extra Virgin Olive Oil": 2}
for r in g:
    if cur is None or r["Modifier Group"] != cur["name"]:
        links = split_links(r["Linked Product(s)"])
        if r["Modifier Group"] == "Vegan Pasta Extras" and not links: links = ["Nonna's Sugo Pomodoro", "Vegetariana"]
        cur = {"name": r["Modifier Group"], "req": r["Required?"].strip().lower() == "yes", "max": int(r["Maximum"]) if r["Maximum"].strip().isdigit() else 0, "links": links, "mods": []}
        groups.append(cur)
    price = float(r["Price"] or 0); nm = fix(r["Modifier"])
    if cur["name"].startswith(("Pizza", "Vegan Pizza")) and nm in pizza_over: price = pizza_over[nm]
    cur["mods"].append({"n": nm, "p": price})
# link names may contain commas e.g. "Smokey BBQ Beef Ribz & Wingz" fine; verify they exist
missing = {l for gr in groups for l in gr["links"] if l not in prods}
print("unmatched links:", missing, file=sys.stderr)
for p in prods.values():
    p["mg"] = [i for i, gr in enumerate(groups) if p["name"] in gr["links"]]
menu = {"cats": cats, "products": [prods[n] for n in order], "groups": [{k: v for k, v in gr.items() if k != "links"} for gr in groups]}
open(OUT, "w", encoding="utf-8").write(json.dumps(menu, ensure_ascii=False, separators=(",", ":")))
print(len(order), "products", len(groups), "groups", cats, file=sys.stderr)
