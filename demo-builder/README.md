# demo-builder

Builds the two customer previews (interactive POS and online store) from a venue's menu import and its real till layout.
See the project skill `customer-demo-builder` for the full steps, and the personal skill `oolio-ui-match` for the exact styling values.

Files
- `build_menu.py`   : import CSV + modifier groups CSV -> menu.json
- `build_layout.py` : the venue's real till pages -> layout.json (worked example inside)
- `pos_template.html`   : the POS preview. Placeholders `__MENU__` and `__LAYOUT__`.
- `store_template.html` : the online store preview. Placeholders `__MENU__` and `__SECS__` (sections: [{"name","items":[product names]}]).

Assemble (replace `</` with `<\/` inside the JSON first, so no script tag can end early):
    html = template.replace("__MENU__", menu_json).replace("__LAYOUT__", layout_json)
Test from a throwaway folder served on 127.0.0.1, then publish (artifact) and/or copy into public/preview/<venue>-<random>/ (skill `private-preview-link`).
