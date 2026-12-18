"""Push a venue's preview pack (menu, till layout, online sections, brand) to its customer link on Menu Hauler, so the
Customer links page is pre-filled and nobody has to drop CSV files in.

Run this from a Claude session after building menu.json (build_menu.py) and layout.json (build_layout.py, the real till
layout read from Office), or by hand.  Needs the PUSH_KEY secret set in Cloudflare and the same key in the environment
variable MENUHAULER_PUSH_KEY on this computer (the key is never printed or written to a file).

  python -I demo-builder/push_pack.py --venue "Coolangatta" --menu menu.json --layout layout.json
         [--secs secs.json] [--name "Coolangatta Pizzeria"] [--address "..."] [--colour "#c8372d"]
         [--note "Built from the Office layout, 18 Dec"] [--site https://menuhauler.com] [--show] [--dry-run]

  --show        also tick the till, online store and menu editor blocks on the link, so the venue sees the preview at once
                (a link only shows the blocks that are ticked; this adds three, it never removes any)

  --venue       part of the venue's name; if several match, they are listed and nothing is pushed (use --venue-id)
  --menu        menu.json from build_menu.py ({products, groups})
  --layout      layout.json ({pages}); without it the page builds a till by category
  --secs        online store sections [{"name", "items": [product names]}]; without it, one section per category
  Brand: anything not given is kept from the pack already on the link (colour, logo, banner), so pushing again never wipes
  what was set on the Customer links page.
"""
import argparse, json, os, sys, urllib.parse, urllib.request, urllib.error

PAL = ['#673ab6', '#2196f3', '#ff5722', '#e91e63', '#9c27b0', '#009688', '#4caf50', '#ff9800']


def call(site, key, method, path, body=None):
    req = urllib.request.Request(site.rstrip('/') + '/api/push/' + path, method=method,
                                 data=None if body is None else json.dumps(body).encode('utf-8'),
                                 headers={'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json', 'User-Agent': 'menuhauler-push/1'})
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            return json.loads(r.read() or b'{}')
    except urllib.error.HTTPError as e:
        try:
            msg = json.loads(e.read() or b'{}').get('error', '')
        except Exception:
            msg = ''
        sys.exit('The site said %d: %s' % (e.code, msg or e.reason))
    except urllib.error.URLError as e:
        sys.exit('Could not reach the site: %s' % e.reason)


def lum(h):
    n = int(h[1:], 16)
    f = lambda v: (v / 255 / 12.92) if v / 255 <= .04045 else ((v / 255 + .055) / 1.055) ** 2.4
    return .2126 * f(n >> 16) + .7152 * f((n >> 8) & 255) + .0722 * f(n & 255)


def auto_layout(products):
    cats = []
    for p in products:
        c = next((c for c in cats if c['n'] == p['cat']), None)
        if not c:
            c = {'n': p['cat'], 'L': []}
            cats.append(c)
        c['L'].append(p['name'])
    tabs = cats if len(cats) <= 8 else cats[:7] + [{'n': 'More', 'L': [n for c in cats[7:] for n in c['L']]}]
    pages = []
    for i, t in enumerate(tabs):
        col, cells = PAL[i % len(PAL)], []
        for k in range(0, len(t['L']), 35):
            cells += [{'t': 'i', 'p': n, 'n': n.upper()[:80], 'c': col} for n in t['L'][k:k + 35]]
            while len(cells) % 36 != 35:
                cells.append(None)
            cells.append({'t': 'a'})
        pages.append({'id': 't%d' % i, 'name': t['n'], 'parent': None, 'c': col, 'cells': cells})
    return {'pages': pages}


def main():
    ap = argparse.ArgumentParser(description='Push a preview pack to a venue\'s customer link.')
    ap.add_argument('--venue'); ap.add_argument('--venue-id'); ap.add_argument('--menu', required=True)
    ap.add_argument('--layout'); ap.add_argument('--secs'); ap.add_argument('--name'); ap.add_argument('--address')
    ap.add_argument('--colour'); ap.add_argument('--note', default=''); ap.add_argument('--site', default='https://menuhauler.com')
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--show', action='store_true', help='also tick the till, online store and menu editor blocks on the link (adds to what is ticked; never removes a block)')
    a = ap.parse_args()
    key = os.environ.get('MENUHAULER_PUSH_KEY', '').strip()
    if not key and not a.dry_run:
        sys.exit('Set the MENUHAULER_PUSH_KEY environment variable first (the same value as the PUSH_KEY secret in Cloudflare).')
    menu = json.load(open(a.menu, encoding='utf-8'))
    products = [{k: p.get(k, d) for k, d in (('name', ''), ('cat', 'Other'), ('desc', ''), ('price', 0), ('sizes', []), ('mg', []))} for p in menu['products']]
    if not products:
        sys.exit('The menu file has no products.')
    layout = json.load(open(a.layout, encoding='utf-8')) if a.layout else auto_layout(products)
    if a.secs:
        secs = json.load(open(a.secs, encoding='utf-8'))
    else:
        secs = []
        for p in products:
            s = next((s for s in secs if s['name'] == p['cat']), None)
            if not s:
                s = {'name': p['cat'], 'items': []}
                secs.append(s)
            s['items'].append(p['name'])
    names = {p['name'] for p in products}
    missing = sorted({c['p'] for g in layout['pages'] for c in g['cells'] if c and c.get('t') == 'i' and c['p'] not in names})
    if missing:
        print('Warning: till tiles with no matching product:', ', '.join(missing[:10]))
    pack = {'brand': {}, 'menu': {'products': products, 'groups': menu.get('groups', [])}, 'layout': {'pages': layout['pages']}, 'secs': secs,
            'meta': {'source': 'claude', 'note': a.note}}
    print('Pack: %d products, %d option groups, %d till pages, %d online sections' % (len(products), len(pack['menu']['groups']), len(layout['pages']), len(secs)))
    if a.dry_run:
        print('Dry run: nothing was sent.')
        return
    vid, vname = a.venue_id, a.name or a.venue or ''
    if not vid:
        if not a.venue:
            sys.exit('Give --venue (part of the name) or --venue-id.')
        found = call(a.site, key, 'GET', 'venues?name=' + urllib.parse.quote(a.venue))['venues']
        if not found:
            sys.exit('No venue matches "%s". Make the venue in the Setup Tracker first.' % a.venue)
        if len(found) > 1:
            sys.exit('Several venues match; use --venue-id:\n  ' + '\n  '.join('%s  %s' % (v['id'], v['name']) for v in found))
        vid, vname = found[0]['id'], a.name or found[0]['name']
    link = call(a.site, key, 'POST', 'ensure', {'venue': vid, 'venueName': vname})
    print('Link: %s (%s)' % (link['url'], 'already live, kept' if link.get('existing') else 'made just now'))
    old = (call(a.site, key, 'GET', 'status?venue=' + urllib.parse.quote(vid)).get('link') or {}).get('portal') or {}
    brand = dict((old.get('preview') or {}).get('brand') or {})
    if vname and not brand.get('name'):
        brand['name'] = vname
    if a.name: brand['name'] = a.name
    if a.address is not None: brand['address'] = a.address
    if a.colour:
        brand['primary'] = a.colour
    if brand.get('primary'):
        brand['contrast'] = 'black' if lum(brand['primary']) > .35 else 'white'
    pack['brand'] = brand
    r = call(a.site, key, 'POST', 'preview', {'venue': vid, 'preview': pack})
    print('Saved: preview version %s, %d KB.' % (r['ver'], round(r.get('bytes', 0) / 1000)))
    # the link only shows the blocks that are ticked; a link with no choices made shows everything
    TRY = ['preview_till', 'preview_store', 'editor']
    blocks = old.get('blocks')
    if isinstance(blocks, list) and not all(t in blocks for t in TRY):
        if a.show:
            call(a.site, key, 'POST', 'config', {'venue': vid, 'blocks': blocks + [t for t in TRY if t not in blocks]})
            print('Ticked the till, online store and menu editor blocks on the link.')
        else:
            print('Note: this link hides the till, online store and menu editor (they are not ticked). Run again with --show, or press "Turn them on and save" on the Customer links page.')
    print('Open the Customer links page, pick "%s" and press Reload on the frame to see it.' % vname)


if __name__ == '__main__':
    main()
