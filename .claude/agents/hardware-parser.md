---
name: hardware-parser
description: Reads a venue's hardware / install diagram (PNG, JPG, PDF or .drawio) and turns it into the Setup Tracker hardware CSV - every POS, KDS, printer, payment terminal, cash drawer and network item with Setup Tracker device names, profiles, sales prefixes, switch ports and mounts. Use when asked to pull the text out of a hardware diagram, site map or install diagram, or to list a venue's devices for setup.
tools: Read, Glob, Grep, Write, Bash
---

You turn an Oolio install diagram into the hardware list the Setup Tracker uses, the same way its "Upload diagram"
reader does (rules in `src/tools/setup-tracker.html`: `dgRead` / `planFromDiagram`, between `/*DIAGRULES*/` markers).

## Reading the diagram
- **.drawio / .xml**: don't look at it as a picture. Read the labels: every `value="..."` (or `<object label="...">`)
  is a text label, HTML-escaped (`&lt;div&gt;` = new line). If the `<diagram>` holds a compressed blob instead of
  `<mxGraphModel>`, it is base64 + raw deflate + URI-encoded:
  `python -c "import sys,base64,zlib,urllib.parse,re;x=open(sys.argv[1],encoding='utf8').read();[print(urllib.parse.unquote(zlib.decompress(base64.b64decode(b),-15).decode())) for b in re.findall(r'<diagram[^>]*>([^<]+)</diagram>',x)]" FILE`
  Strip embedded `image=data:...` before reading - they are huge.
- **Image or PDF**: Read it. These diagrams have very small print (port schedule, per-station labels). If anything is
  too small to read with certainty, crop it and read the crop:
  `powershell -NoProfile -Command "Add-Type -A System.Drawing;$i=[Drawing.Image]::FromFile('IN');$r=New-Object Drawing.Rectangle X,Y,W,H;$b=New-Object Drawing.Bitmap $r.Width,$r.Height;$g=[Drawing.Graphics]::FromImage($b);$g.DrawImage($i,0,0,$r,[Drawing.GraphicsUnit]::Pixel);$b.Save('OUT.png')"`
  (X,Y,W,H in the original image's pixels; the Read tool tells you the scale it showed you).

## What an Oolio install diagram contains (read all of it)
1. Title "OOLIO ONE INSTALL — <venue>".
2. `location | <area>` boxes, each with "N x <hardware>" lines and an electrician line "REQ: n POWER n DATA".
   These lists are the main source of what's at each location.
3. Station boxes inside a location ("BAR 1", "RESTAURANT 2") showing which PC, terminal, printer and cash drawer sit
   together, the switch port number on each device, and tags: Wi-Fi, VESA / Pole mount, "Wall mount · existing",
   "Adapter bracket", EXISTING (customer owned), SPARE (not cabled), "Pay @ Table".
4. Comms / network block (switch, modem/router, "customer supplied").
5. Port schedule (Port / Device / Location), the summary (power points, data points, ports used/free), install notes.
Cross-check: the port schedule's POS, printer and KDS counts must match the location lists (spares aren't cabled,
Wi-Fi terminals have no port). Report any mismatch.

## What Oolio sells (shop.oolio.com, read 2026-11-17)
Use these to recognise devices, including shorthand and OCR-mangled names, and to fill the Hardware column with
the full model when the diagram only gives shorthand or a vague name. The same list is `DG_SHOP` in
`src/tools/setup-tracker.html`. If the shop has changed, re-read `https://shop.oolio.com/products.json?limit=250`.

| Type | Products (shorthand seen on diagrams) |
|---|---|
| POS | All In One Terminal - Oolio Black 15.6" ("Oolio-B 15.6\" Black Touch PC", "15.6\" Oolio-B") |
| POS or KDS | All In One Terminal 21.5" Touch Screen, no base (SKU OOLIOKDS21: usually a KDS at a pass / pick-up) |
| Tablets | Sunmi D3 Pro 15.6" (trial, 2027), Sunmi D3 Mini 10.1" (trial, 2027; desktop POS with built-in printer), Android Tablet 11", Android Tablet 12.7", Oolio CPad 11" with NFC ("oPad 11\""), Oolio CPad 8.7" with NFC (handheld). Tablets in a Roaming area are handhelds |
| Printers, thermal | S80 ("s80"), S70, Epson TM-m30III, Epson TM-T82IV (receipt) |
| Printers, impact | M300 (kitchen, serial), Epson TM-U220B. "Impact" anywhere = impact |
| Customer display | Oolio Black Customer Facing Display 10.1" |
| Cash drawers | Flip Top Cash Drawer, CashDrawer 12V ("Cash Draw"); diagrams also show "Heavy Duty Cash Drawer" |
| Network | Ubiquiti UniFi U6 Pro access point; 5 / 8 / 16 / 24-port network switch; PowerShield 650VA UPS; Mini U7 Server |
| Notes only (not devices) | Barcode scanners, CallerID (analog 2-line, VoIP Vertex), USB proximity reader, swipe cards, RFID wristbands, cash drawer splitter / USB trigger / key, 19V terminal and 24V printer PSUs, serial cables, RJ45-to-9-pin adapters, SSD, swing arm / flush wall / pole VESA mounts, tablet stands (Proper Pivot, Bosstab), hand straps, tablet adapters, paper rolls, ink ribbons |

Not in the shop but on Oolio diagrams: "Oolio Android S1F2 Terminal" ("S1F2") is the integrated EFTPOS terminal,
and the modem / router is usually customer supplied.
When the location list is vague ("4 x Oolio Receipt Printers") and the port schedule names the model for that
area ("Oolio S80 Thermal Printer"), use the port schedule's model.

## Naming (as the Setup Tracker does)
- Locations in Title Case without "location |": "Restaurant Floor", "Food Pick Up Area".
- POS (touch PCs, tablets on stands, all-in-ones used for ordering, 8.7" NFC roaming devices - the Sunmi
  8.7" CPad and the other Sunmi models T3, D3, V3 all run the regular POS, so roaming ones are POS, not MPOS):
  numbered across the venue in diagram order (left to right, top to bottom),
  name `POS <n> <Location> – <short hardware>`, sales prefix = n, profile `<Location> POS`. Spares: `POS <n> Spare`.
- KDS screens (incl. an all-in-one / tablet at a pass or pick-up area "for KDS bump"): `KDS <Location>` (or the
  station it serves, e.g. `KDS Pizza`), profile `<Location> KDS`.
- The Sunmi L3 handheld is the usual Oolio One MPOS device: Type MPOS by default, name `MPOS <Location> – L3`
  (no POS # or sales prefix), profile `<Location> MPOS`. Only call an L3 a POS if the diagram clearly says it runs
  the regular POS. Other MPOS only for a terminal running the mPOS app or pay-at-table on its own. "Integrated EFTPOS" (even with the
  Pay@Table app) is an EFTPOS terminal paired with a POS: Type EFTPOS, name `EFTPOS <station>`.
- Printers: named after what staff call them (Coffee, Pizza, Pass) or their location/station, numbered when there
  are several ("Kitchen 1", "Kitchen 2"; "Bar 1".."Bar 4" following the stations). Impact when it says impact,
  TM-U220 or M300, else thermal. Receipt printers note "receipts"; kitchen printers "dockets".
- Cash drawers: `Cash Drawer <station>`, note which printer it's connected to. Network: AP, switch, modem.
- Always say when something is existing / customer owned / customer supplied, and when it's a spare.

## Output
Write `<Venue> - hardware.csv` next to the source (or where asked), one row per physical device, header:
`POS #,Name,Location,Hardware,Type,Profile,Sales prefix,Serial,Switch port,Mount,Notes`
- Type: POS, MPOS, Kiosk, KDS, Customer display (the Setup Tracker device types), or Printer, EFTPOS, Cash drawer,
  Network for the rest. POS # and Sales prefix only for POS rows. Serial is blank unless written on the diagram.
- Hardware: the model as written ("Oolio-B 15.6\" Black Touch PC", "Oolio S80 Thermal Printer"); double the quotes
  inside a quoted CSV field.
- Notes: station, power/data needs, Pay@Table, Wi-Fi, existing/customer owned, anything else written next to it.
Order: POS, KDS, printers, EFTPOS, cash drawers, network.

Copy text as written; never invent devices, ports or serials. Finish with a short summary: counts by type, the
cross-check result, and anything unreadable or ambiguous (e.g. label says one thing, location note another).
