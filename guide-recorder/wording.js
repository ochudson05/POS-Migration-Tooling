// Plain-English wording for steps. Loaded into the recorded page (before content.js) and into the editor.
// humanize() turns whatever name a page gives a control (aria labels, field names, icon names, test ids)
// into words a person would say: "bk-button" -> "Back", "btnSaveProduct" -> "Save product", "more_vert" -> "More options".
globalThis.GuideWording = (() => {
  // short forms developers use, and words that only describe the control itself ('' = drop it)
  const ABBR = {
    bk: 'back', bck: 'back', prev: 'previous', nxt: 'next', fwd: 'forward', btn: '', button: '', ico: '', icon: '', icons: '',
    lnk: '', link: '', txt: '', input: '', field: '', inp: '', fld: '', wrapper: '', wrap: '', container: '', cont: '', el: '', elem: '',
    cta: '', action: '', trigger: '', toggle: '', item: '', label: '', lbl: '', control: '', ctrl: '', component: '', comp: '',
    mat: '', mui: '', ng: '', ant: '', chakra: '', css: '', js: '', v: '', mdc: '', bs: '', tw: '', ui: '',
    img: 'image', pic: 'picture', del: 'delete', rm: 'remove', rem: 'remove', nav: 'navigation', cfg: 'settings', config: 'settings',
    conf: 'settings', prefs: 'preferences', pref: 'preference', qty: 'quantity', prod: 'product', prods: 'products', cat: 'category',
    cats: 'categories', categ: 'category', desc: 'description', descr: 'description', addr: 'address', num: 'number', nbr: 'number',
    pwd: 'password', pw: 'password', passwd: 'password', pass: 'password', msg: 'message', msgs: 'messages', info: 'information',
    mgmt: 'management', mgr: 'manager', org: 'organisation', acct: 'account', acc: 'account', usr: 'user', cust: 'customer',
    inv: 'inventory', txn: 'transaction', txns: 'transactions', amt: 'amount', dt: 'date', tm: 'time', fname: 'first name',
    lname: 'last name', dob: 'date of birth', ph: 'phone', tel: 'phone', mob: 'mobile', sel: 'select', opt: 'option', opts: 'options',
    dl: 'download', ul: 'upload', tbl: 'table', col: 'column', cols: 'columns', hdr: 'header', ftr: 'footer', sidebar: 'side menu',
    dd: 'dropdown', ddl: 'dropdown', chk: 'tick box', cb: 'tick box', checkbox: 'tick box', hamburger: 'menu', kebab: 'more options',
    ellipsis: 'more options', caret: '', chevron: '', mod: 'modifier', mods: 'modifiers', grp: 'group', grps: 'groups', loc: 'location',
    dept: 'department', emp: 'employee', qr: 'QR', pos: 'POS', kds: 'KDS', gst: 'GST', sku: 'SKU', plu: 'PLU', id: 'ID', url: 'URL',
    api: 'API', pdf: 'PDF', csv: 'CSV', abn: 'ABN', eftpos: 'EFTPOS', moto: 'MOTO', ok: 'OK', faq: 'FAQ', vat: 'VAT', tax: 'tax',
    btnsave: 'save', btnback: 'back', btnclose: 'close', btndelete: 'delete', btnadd: 'add', btnedit: 'edit', btncancel: 'cancel'
  };
  const KEEP_UPPER = new Set(['POS', 'KDS', 'GST', 'SKU', 'PLU', 'ID', 'URL', 'API', 'PDF', 'CSV', 'ABN', 'EFTPOS', 'MOTO', 'QR', 'OK', 'FAQ', 'VAT', 'USB', 'IP', 'PIN', 'CEO', 'UK', 'US', 'AU', 'NZ']);

  // icon-font and SVG icon names -> what the icon means
  const ICONS = {
    arrow_back: 'Back', arrow_back_ios: 'Back', arrow_back_ios_new: 'Back', chevron_left: 'Back', navigate_before: 'Back', keyboard_backspace: 'Back',
    'arrow-left': 'Back', 'angle-left': 'Back', 'chevron-left': 'Back', 'caret-left': 'Back', 'arrow-left-long': 'Back', back: 'Back', 'left-arrow': 'Back',
    arrow_forward: 'Next', arrow_forward_ios: 'Next', chevron_right: 'Next', navigate_next: 'Next', 'arrow-right': 'Next', 'angle-right': 'Next', 'chevron-right': 'Next',
    close: 'Close', clear: 'Clear', cancel: 'Cancel', times: 'Close', xmark: 'Close', x: 'Close', 'x-lg': 'Close', 'close-circle': 'Close', 'times-circle': 'Close',
    add: 'Add', add_circle: 'Add', add_circle_outline: 'Add', add_box: 'Add', plus: 'Add', 'plus-circle': 'Add', 'circle-plus': 'Add', 'plus-lg': 'Add',
    remove: 'Remove', remove_circle: 'Remove', remove_circle_outline: 'Remove', minus: 'Remove', 'minus-circle': 'Remove',
    delete: 'Delete', delete_outline: 'Delete', delete_forever: 'Delete', trash: 'Delete', 'trash-alt': 'Delete', 'trash-can': 'Delete', trash2: 'Delete', bin: 'Delete',
    edit: 'Edit', create: 'Edit', mode_edit: 'Edit', edit_note: 'Edit', pencil: 'Edit', pen: 'Edit', 'pen-to-square': 'Edit', 'pencil-alt': 'Edit', 'edit-2': 'Edit', 'pencil-square': 'Edit',
    search: 'Search', 'magnifying-glass': 'Search', magnify: 'Search', 'search-alt': 'Search',
    menu: 'Menu', bars: 'Menu', 'list-ul': 'Menu', more_vert: 'More options', more_horiz: 'More options', 'ellipsis-v': 'More options', 'ellipsis-h': 'More options',
    'ellipsis-vertical': 'More options', 'three-dots': 'More options', 'three-dots-vertical': 'More options', 'more-vertical': 'More options', 'more-horizontal': 'More options', 'dots-vertical': 'More options',
    settings: 'Settings', cog: 'Settings', gear: 'Settings', 'gear-fill': 'Settings', tune: 'Settings',
    save: 'Save', 'floppy-disk': 'Save', 'content-save': 'Save', check: 'Confirm', done: 'Done', check_circle: 'Done', 'check-circle': 'Done',
    refresh: 'Refresh', sync: 'Refresh', autorenew: 'Refresh', rotate: 'Refresh', 'sync-alt': 'Refresh', 'rotate-right': 'Refresh', 'arrow-clockwise': 'Refresh', redo: 'Refresh',
    filter_list: 'Filter', filter: 'Filter', filter_alt: 'Filter', sort: 'Sort', swap_vert: 'Sort',
    download: 'Download', file_download: 'Download', upload: 'Upload', file_upload: 'Upload', cloud_upload: 'Upload', print: 'Print', printer: 'Print',
    home: 'Home', house: 'Home', expand_more: 'Expand', expand_less: 'Collapse', keyboard_arrow_down: 'Expand', keyboard_arrow_up: 'Collapse',
    'chevron-down': 'Expand', 'chevron-up': 'Collapse', 'angle-down': 'Expand', 'caret-down': 'Open list', arrow_drop_down: 'Open list',
    visibility: 'Show', visibility_off: 'Hide', eye: 'Show', 'eye-slash': 'Hide', content_copy: 'Copy', copy: 'Copy', 'clone': 'Copy',
    info: 'Information', info_outline: 'Information', 'info-circle': 'Information', help: 'Help', help_outline: 'Help', 'question-circle': 'Help',
    logout: 'Log out', exit_to_app: 'Log out', 'sign-out': 'Log out', 'sign-out-alt': 'Log out', 'right-from-bracket': 'Log out', login: 'Log in',
    account_circle: 'Account', person: 'Account', user: 'Account', 'user-circle': 'Account', calendar_today: 'Calendar', event: 'Calendar', calendar: 'Calendar',
    drag_indicator: 'Drag handle', drag_handle: 'Drag handle', 'grip-vertical': 'Drag handle', open_in_new: 'Open in a new tab', 'external-link': 'Open in a new tab',
    star: 'Favourite', favorite: 'Favourite', heart: 'Favourite', notifications: 'Notifications', bell: 'Notifications', shopping_cart: 'Cart', cart: 'Cart',
    list: 'List view', grid_view: 'Grid view', view_module: 'Grid view', fullscreen: 'Full screen', zoom_in: 'Zoom in', zoom_out: 'Zoom out',
    attach_file: 'Attach a file', paperclip: 'Attach a file', send: 'Send', share: 'Share', lock: 'Lock', lock_open: 'Unlock', mail: 'Email', email: 'Email', envelope: 'Email'
  };
  const GLYPHS = { '×': 'Close', '✕': 'Close', '✖': 'Close', '╳': 'Close', 'x': 'Close', 'X': 'Close', '⋮': 'More options', '⋯': 'More options', '…': 'More options', '...': 'More options',
    '☰': 'Menu', '≡': 'Menu', '+': 'Add', '＋': 'Add', '−': 'Remove', '-': 'Remove', '←': 'Back', '‹': 'Back', '<': 'Back', '«': 'Back', '→': 'Next', '›': 'Next', '>': 'Next', '»': 'Next',
    '⚙': 'Settings', '⚙️': 'Settings', '🔍': 'Search', '🔎': 'Search', '✎': 'Edit', '✏': 'Edit', '✏️': 'Edit', '🗑': 'Delete', '🗑️': 'Delete', '✓': 'Confirm', '✔': 'Confirm',
    '▾': 'Open list', '▼': 'Open list', '⌄': 'Open list', '↻': 'Refresh', '⟳': 'Refresh', '🖨': 'Print', '🖨️': 'Print', '?': 'Help', 'ⓘ': 'Information', 'ℹ': 'Information' };

  const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
  const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  const isJunkToken = t => /^\d+$/.test(t) || (t.length > 5 && /\d/.test(t) && /[a-z]/i.test(t) && !/^[a-z]+\d{1,2}$/i.test(t)) || /^[0-9a-f]{6,}$/i.test(t);

  // "bk-button" / "btnSaveProduct" / "product_name" -> words
  function fromCode(s) {
    const icon = ICONS[s.toLowerCase()];
    if (icon) return icon;
    const tokens = s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').split(/[\s\-_.:/#]+/).filter(Boolean);
    const words = [];
    for (const raw of tokens) {
      const t = raw.toLowerCase();
      if (isJunkToken(t)) continue;
      if (t in ABBR) { if (ABBR[t]) words.push(ABBR[t]); continue; }
      words.push(t);
    }
    if (!words.length) return '';
    const joined = words.join(' ');
    const asIcon = ICONS[words.join('_')] || ICONS[words.join('-')];
    if (asIcon) return asIcon;
    return cap(joined.split(' ').map(w => KEEP_UPPER.has(w.toUpperCase()) ? w.toUpperCase() : w).join(' '));
  }

  // anything a page calls a control -> plain words, or '' if it says nothing useful
  function humanize(raw) {
    let s = clean(raw).replace(/[:*]+$/, '').trim();
    if (!s) return '';
    if (GLYPHS[s]) return GLYPHS[s];
    if (!/[\p{L}\p{N}]/u.test(s)) return '';                       // only symbols we don't know
    const lower = s.toLowerCase();
    // looks like code: one "word" with dashes, underscores, dots or camelCase
    if (!/\s/.test(s) && (/[-_.]/.test(s) || /[a-z][A-Z]/.test(s))) return fromCode(s);
    if (/^(btn|button|icon|ico|link)$/i.test(s)) return '';
    // a lone short-form word like "Bk" or "Cfg"
    if (!/\s/.test(s) && lower in ABBR && ABBR[lower] !== undefined) return ABBR[lower] ? cap(ABBR[lower]) : '';
    // SHOUTING -> Sentence case, keeping GST, POS and friends
    if (s.length > 3 && s === s.toUpperCase() && /[A-Z]{2}/.test(s))
      s = cap(s.toLowerCase().split(' ').map(w => KEEP_UPPER.has(w.toUpperCase()) ? w.toUpperCase() : w).join(' '));
    // "Save button" / "Close icon" -> "Save" / "Close"
    s = s.replace(/\s+(button|btn|icon|link)$/i, '');
    return cap(s);
  }

  function shorten(s) {
    s = clean(s);
    if (s.length > 60) s = s.slice(0, 57).replace(/\s\S*$/, '') + '…';
    return s;
  }

  // "at the top right of the page" from a box given as 0-1 fractions
  function where(r) {
    if (!r) return '';
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    const v = cy < 0.25 ? 'top' : cy > 0.75 ? 'bottom' : '', h = cx < 0.3 ? 'left' : cx > 0.7 ? 'right' : '';
    if (v && h) return `at the ${v} ${h} of the page`;
    if (v) return `at the ${v} of the page`;
    if (h) return `on the ${h} of the page`;
    return 'in the middle of the page';
  }

  // Typed text and list choices, three ways:
  //  exact   "Click the Price field and type 5"                       - a guide for this one task
  //  example "Click the Price field and type what you need, for example 5"
  //  general "Click the Price field and type what you need"           - no value shown
  function valueText(s, mode) {
    const F = s.field ? `the **${s.field}**` : 'the';
    const v = shorten(s.value);
    if (s.vkind === 'choose') {
      if (mode === 'general') return `Choose the option you need from ${F} list`;
      if (mode === 'example') return `Choose the option you need from ${F} list, for example **${v}**`;
      return `Choose **${v}** from ${F} list`;
    }
    if (mode === 'general') return `Click ${F} field and type what you need`;
    if (mode === 'example') return `Click ${F} field and type what you need, for example **${v}**`;
    return `Click ${F} field and type **${v}**`;
  }

  return { humanize, shorten, where, valueText, ICONS };
})();
