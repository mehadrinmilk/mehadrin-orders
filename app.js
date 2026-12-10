(function () {
'use strict';

/* ---------- helpers ---------- */
function h(tag, props) {
  var e = document.createElement(tag), k, v; props = props || {};
  for (k in props) { v = props[k];
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k === 'value') e.value = v;
    else if (k === 'checked') e.checked = !!v;
    else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (var i = 2; i < arguments.length; i++) { var a = arguments[i];
    (Array.isArray(a) ? a : [a]).forEach(function (c) { if (c == null || c === false) return; e.append(c && c.nodeType ? c : document.createTextNode(String(c))); }); }
  return e;
}
function pad(n) { return String(n).padStart(2, '0'); }
function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function parseD(s) { var p = String(s).slice(0, 10).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
function fmtDate(s) { return s ? parseD(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : ''; }
function fmtLong(s) { return s ? parseD(s).toLocaleDateString('en-CA', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) : ''; }
function unitOpts(it) { return it && it.um === 'CS' ? ['CS', 'UN'] : [(it && it.um) || 'UN']; }
function unitOf(sku) { var o = unitOpts(bySku[sku]); return o.indexOf(umSel[sku]) >= 0 ? umSel[sku] : o[0]; }
function errMsg(e) { return (e && (e.message || e.error_description)) || String(e); }

var sb = window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey);
var app = document.getElementById('app'), nav = document.getElementById('nav');

var session = null, profile = null, loaded = false;
var CUSTS = [], ITEMS = [], CATS = [], bySku = {}, custById = {}, ORDERS = [];
var tab = 'new', step = 1, authMode = 'in';
var cart = {}, umSel = {}, cust = null, delDate = '', notes = '', po = '', editing = null, done = null, catSel = '', q = '', custQ = '', mineOnly = true;
var oOpen = {}, oFilter = { status: 'open', mine: false }, adminTab = 'users';

/* ---------- modal ---------- */
function modal(content) { var b = document.getElementById('mbox'); b.textContent = ''; b.append(content); document.getElementById('modal').style.display = 'flex'; }
function closeModal() { document.getElementById('modal').style.display = 'none'; }
function info(title, msg) { modal(h('div', {}, h('h3', {}, title), h('p', { style: 'white-space:pre-wrap' }, msg), h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:14px' }, h('button', { class: 'btn', onclick: closeModal }, 'OK')))); }
function ask(title, msg, okLabel, cb, bad) {
  modal(h('div', {}, h('h3', {}, title), h('p', { style: 'white-space:pre-wrap' }, msg), h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:14px' },
    h('button', { class: 'btn sec', onclick: closeModal }, 'Cancel'), h('button', { class: 'btn' + (bad ? ' bad' : ''), onclick: function () { closeModal(); cb(); } }, okLabel))));
}

/* ---------- loading screen ---------- */
var QUOTES = [
  'Every order is a promise. Let\'s keep it.',
  'Your next "yes" is one conversation away.',
  'Great service is the best sales pitch.',
  'Small orders add up to full trucks.',
  'Show up, follow up, and the orders follow.',
  'Customers remember how you made them feel.',
  'Today\'s effort is tomorrow\'s delivery.',
  'One more call could be the best order of the day.',
  'Consistency beats talent when talent isn\'t consistent.',
  'Fresh product, fresh start. Let\'s make it a great day!',
  'Listen first. The customer will tell you what to sell.',
  'Every route starts with a single order.'
];
var loaderShownAt = Date.now(), quoteTimer = null, qi = Math.floor(Math.random() * QUOTES.length);
function nextQuote() { var el = document.getElementById('quote'); if (!el) return; el.style.opacity = 0;
  setTimeout(function () { qi = (qi + 1 + Math.floor(Math.random() * (QUOTES.length - 1))) % QUOTES.length; el.textContent = QUOTES[qi]; el.append(h('small', {}, 'Mehadrin Order Desk')); el.style.opacity = 1; }, 400); }
function showLoader() { var l = document.getElementById('loader'); if (!l) return; if (l.classList.contains('out')) { l.classList.remove('out'); loaderShownAt = Date.now(); nextQuote(); }
  if (!quoteTimer) quoteTimer = setInterval(nextQuote, 3500); }
function hideLoader() { var wait = Math.max(0, 1800 - (Date.now() - loaderShownAt));
  setTimeout(function () { var l = document.getElementById('loader'); if (l) l.classList.add('out'); clearInterval(quoteTimer); quoteTimer = null; }, wait); }
(function () { var el = document.getElementById('quote'); if (el) { el.textContent = QUOTES[qi]; el.append(h('small', {}, 'Mehadrin Order Desk')); } showLoader(); })();

/* ---------- auth ---------- */
sb.auth.onAuthStateChange(function (ev, s) {
  var changed = (s && s.user && s.user.id) !== (session && session.user && session.user.id);
  session = s;
  if (changed || ev === 'SIGNED_OUT' || ev === 'INITIAL_SESSION') setTimeout(boot, 0);
});

function boot() {
  profile = null; loaded = false;
  if (!session) { renderAuth(); hideLoader(); return; }
  showLoader();
  app.textContent = ''; app.append(h('div', { class: 'empty' }, 'Loading…'));
  sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle().then(function (r) {
    if (r.error) { hideLoader(); app.textContent = ''; app.append(h('div', { class: 'banner bad' }, 'Could not load your account: ' + errMsg(r.error))); return; }
    profile = r.data;
    paintWho();
    if (!profile || profile.status !== 'approved') { renderPending(); hideLoader(); return; }
    mineOnly = !!profile.rep;
    loadData();
  });
}

function paintWho() {
  var b = document.getElementById('who');
  if (!session) { b.style.display = 'none'; return; }
  b.style.display = '';
  b.textContent = '👤 ' + ((profile && profile.full_name) || session.user.email) + ' ▾';
  b.onclick = function () {
    modal(h('div', {}, h('h3', {}, (profile && profile.full_name) || 'Account'), h('p', { class: 'note' }, session.user.email),
      h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:14px' },
        h('button', { class: 'btn sec', onclick: closeModal }, 'Close'),
        h('button', { class: 'btn bad', onclick: function () { closeModal(); sb.auth.signOut(); } }, 'Sign out'))));
  };
}

function renderAuth() {
  nav.textContent = ''; document.getElementById('cartbar').style.display = 'none'; paintWho();
  app.textContent = '';
  var name = h('input', { type: 'text', placeholder: 'Your full name', autocomplete: 'name' });
  var email = h('input', { type: 'email', placeholder: 'you@example.com', autocomplete: 'email' });
  var pw = h('input', { type: 'password', placeholder: authMode === 'in' ? 'Password' : 'At least 6 characters', autocomplete: authMode === 'in' ? 'current-password' : 'new-password' });
  var msg = h('div', {});
  var btn = h('button', { class: 'btn', style: 'width:100%;margin-top:16px' }, authMode === 'in' ? 'Sign in' : 'Request access');
  function go() {
    msg.textContent = '';
    var e = email.value.trim().toLowerCase(), p = pw.value;
    if (!e || !p || (authMode === 'up' && !name.value.trim())) { msg.append(h('div', { class: 'banner bad', style: 'margin-top:12px' }, 'Please fill in every field.')); return; }
    btn.disabled = true;
    var pr = authMode === 'in' ? sb.auth.signInWithPassword({ email: e, password: p })
      : sb.auth.signUp({ email: e, password: p, options: { data: { full_name: name.value.trim() } } });
    pr.then(function (r) {
      btn.disabled = false;
      if (r.error) { msg.append(h('div', { class: 'banner bad', style: 'margin-top:12px' }, errMsg(r.error))); return; }
      if (authMode === 'up' && !r.data.session) msg.append(h('div', { class: 'banner ok', style: 'margin-top:12px' }, 'Request sent. You can sign in once an admin approves you.'));
    });
  }
  pw.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') go(); });
  btn.onclick = go;
  app.append(h('div', { class: 'card auth' },
    h('div', { class: 'chips', style: 'margin-bottom:6px' },
      h('button', { class: 'chip' + (authMode === 'in' ? ' on' : ''), onclick: function () { authMode = 'in'; renderAuth(); } }, 'Sign in'),
      h('button', { class: 'chip' + (authMode === 'up' ? ' on' : ''), onclick: function () { authMode = 'up'; renderAuth(); } }, 'New here? Request access')),
    h('h2', {}, authMode === 'in' ? 'Sign in' : 'Request access'),
    authMode === 'up' ? h('p', { class: 'note' }, 'Create your login. An admin must approve you before you can enter orders.') : null,
    authMode === 'up' ? [h('label', { class: 'l' }, 'Full name'), name] : null,
    h('label', { class: 'l' }, 'Email'), email, h('label', { class: 'l' }, 'Password'), pw, btn, msg));
}

function renderPending() {
  nav.textContent = ''; app.textContent = '';
  var blocked = profile && profile.status === 'blocked';
  app.append(h('div', { class: 'card big' },
    h('div', { class: 'ck', style: 'background:var(--warnbg);color:var(--warn)' }, blocked ? '✕' : '⏳'),
    h('h2', {}, blocked ? 'Access not allowed' : 'Waiting for approval'),
    h('p', {}, blocked ? 'Your account has been blocked. Contact the office if this is a mistake.' : 'Your request was received. An admin needs to approve your account before you can enter orders.'),
    h('div', { class: 'row', style: 'justify-content:center;margin-top:12px' },
      blocked ? null : h('button', { class: 'btn', onclick: boot }, 'Check again'),
      h('button', { class: 'btn sec', onclick: function () { sb.auth.signOut(); } }, 'Sign out'))));
}

/* ---------- data ---------- */
function fetchAll(table, order) {
  var out = [], size = 1000;
  function page(from) {
    return sb.from(table).select('*').order(order).range(from, from + size - 1).then(function (r) {
      if (r.error) throw r.error;
      out = out.concat(r.data);
      return r.data.length === size ? page(from + size) : out;
    });
  }
  return page(0);
}
function loadData() {
  Promise.all([fetchAll('customers', 'name'), fetchAll('items', 'sort')]).then(function (r) {
    CUSTS = r[0]; custById = {}; CUSTS.forEach(function (c) { custById[c.id] = c; });
    ITEMS = r[1]; bySku = {}; CATS = [];
    ITEMS.forEach(function (it) { bySku[it.code] = it; if (it.active && it.category && CATS.indexOf(it.category) < 0) CATS.push(it.category); });
    loaded = true;
    return loadOrders();
  }).then(function () { render(); hideLoader(); }).catch(function (e) { hideLoader(); app.textContent = ''; app.append(h('div', { class: 'banner bad' }, 'Could not load data: ' + errMsg(e))); });
}
function loadOrders() {
  return sb.from('orders').select('*').order('created_at', { ascending: false }).limit(500).then(function (r) {
    if (r.error) throw r.error; ORDERS = r.data;
  });
}

/* ---------- nav ---------- */
function isAdmin() { return profile && profile.is_admin; }
function paintNav() {
  nav.textContent = '';
  [['new', 'New order'], ['orders', isAdmin() ? 'All orders' : 'My orders']].concat(isAdmin() ? [['admin', 'Admin']] : []).forEach(function (t) {
    nav.append(h('button', { class: tab === t[0] ? 'on' : '', onclick: function () { tab = t[0]; if (t[0] === 'orders') loadOrders().then(render); render(); } }, t[1]));
  });
}
var lastView = '';
function render() {
  if (!profile || profile.status !== 'approved') return;
  var view = tab + '|' + step + '|' + (done ? 'd' : '') + '|' + (tab === 'admin' ? adminTab : '');
  app.classList.toggle('anim', view !== lastView); lastView = view;
  paintNav(); app.textContent = ''; document.getElementById('cartbar').style.display = 'none';
  if (!loaded) { app.append(h('div', { class: 'empty' }, 'Loading…')); return; }
  if (tab === 'new') renderNew(); else if (tab === 'orders') renderOrders(); else renderAdmin();
}

/* ---------- NEW ORDER ---------- */
function stepper() { return h('div', { class: 'steps' }, ['1 Customer', '2 Items', '3 Review'].map(function (t, i) { var n = i + 1; return h('div', { class: 'step' + (step === n ? ' on' : (step > n ? ' done' : '')) }, t); })); }
function cartCount() { return Object.keys(cart).filter(function (k) { return cart[k] > 0; }).length; }
function resetOrder() { cart = {}; umSel = {}; cust = null; delDate = ''; notes = ''; po = ''; editing = null; step = 1; done = null; catSel = ''; q = ''; custQ = ''; }

function renderNew() {
  if (done) return renderDone();
  app.append(stepper());
  if (editing) app.append(h('div', { class: 'banner warn' }, 'Editing order ' + editing.so_number + '. Submit to save your changes.'));
  if (step === 1) stepCustomer(); else if (step === 2) stepItems(); else stepReview();
}
function renderDone() {
  var o = done;
  app.append(h('div', { class: 'card big' }, h('div', { class: 'ck' }, '✓'), h('h2', {}, 'Order submitted'),
    h('p', {}, o.customer_name + ' • delivery ' + fmtDate(o.delivery_date)), h('p', { class: 'note' }, 'Sales order ' + o.so_number + ' • ' + o.lines.length + ' items'),
    h('div', { class: 'row', style: 'justify-content:center;margin-top:12px' },
      h('button', { class: 'btn', onclick: function () { downloadPdf(o); } }, '⬇ Download PDF'),
      h('button', { class: 'btn ok', onclick: function (e) { emailOrder(o, e.target); } }, o.emailed_at ? '✉ Email again' : '✉ Send by email')),
    h('div', { class: 'row', style: 'justify-content:center;margin-top:10px' },
      h('button', { class: 'btn sec', onclick: function () { resetOrder(); render(); } }, 'Enter another order'),
      h('button', { class: 'btn sec', onclick: function () { resetOrder(); tab = 'orders'; render(); } }, 'See my orders'))));
}
function dateChips() {
  var out = [], d = new Date(); d.setHours(12);
  for (var i = 0; i < 9 && out.length < 6; i++) { var x = new Date(d.getTime() + i * 864e5); if (x.getDay() === 6) continue;
    var s = ymd(x), lab = i === 0 ? 'Today' : (i === 1 ? 'Tomorrow' : x.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }));
    out.push(h('button', { class: 'chip' + (delDate === s ? ' on' : ''), onclick: (function (v) { return function () { delDate = v; render(); }; })(s) }, lab)); }
  return out;
}
function stepCustomer() {
  var card = h('div', { class: 'card' }, h('h2', {}, 'Who is this order for?'));
  if (cust) {
    card.append(h('div', { class: 'cust', style: 'cursor:default;background:var(--sel);border-color:#7fb2e3' }, h('b', {}, cust.name), h('span', {}, [cust.id, cust.addr, cust.prov, cust.phone].filter(Boolean).join(' • '))),
      h('button', { class: 'btn sec sm', onclick: function () { cust = null; render(); } }, 'Change customer'));
    card.append(h('label', { class: 'l' }, 'Delivery date'), h('div', { class: 'chips' }, dateChips()),
      h('input', { type: 'date', value: delDate, min: ymd(new Date()), onchange: function (e) { delDate = e.target.value; render(); } }));
    card.append(h('label', { class: 'l' }, 'Customer PO # (optional)'), h('input', { type: 'text', value: po, maxlength: '30', placeholder: 'e.g. PO 12345', oninput: function (e) { po = e.target.value; } }));
    card.append(h('label', { class: 'l' }, 'Notes for the warehouse (optional)'), h('textarea', { rows: '2', placeholder: 'e.g. deliver before 8am', oninput: function (e) { notes = e.target.value; } }, notes));
    var last = ORDERS.filter(function (o) { return o.customer_id === cust.id && o.status !== 'cancelled' && (!editing || o.id !== editing.id); })[0];
    if (last) card.append(h('div', { class: 'banner ok', style: 'margin-top:14px' }, 'Last order: ' + fmtDate(last.delivery_date) + ' • ' + last.lines.length + ' items. ',
      h('button', { class: 'btn sm sec', style: 'margin-left:6px', onclick: function () { last.lines.forEach(function (l) { if (bySku[l.sku]) { cart[l.sku] = l.qty; umSel[l.sku] = String(l.um).toUpperCase(); } }); step = 2; render(); } }, 'Repeat last order')));
    card.append(h('div', { class: 'row', style: 'margin-top:16px;justify-content:flex-end' }, h('button', { class: 'btn', disabled: !delDate, onclick: function () { step = 2; render(); } }, delDate ? 'Continue to items →' : 'Pick a delivery date')));
  } else {
    var list = h('div', {});
    card.append(h('input', { type: 'search', id: 'custq', placeholder: 'Search customer name, code or city…', value: custQ, oninput: function (e) { custQ = e.target.value; fillCust(list); } }));
    if (profile.rep) card.append(h('div', { class: 'chips' }, h('button', { class: 'chip' + (mineOnly ? ' on' : ''), onclick: function () { mineOnly = true; render(); } }, 'My customers (' + profile.rep + ')'), h('button', { class: 'chip' + (!mineOnly ? ' on' : ''), onclick: function () { mineOnly = false; render(); } }, 'All customers')));
    card.append(h('div', { style: 'margin-top:8px' }, list)); fillCust(list);
    card.append(h('div', { style: 'margin-top:10px' }, h('button', { class: 'btn sec sm', onclick: newCustModal }, '+ Customer not in the list')));
  }
  app.append(card);
  if (!cust) setTimeout(function () { var i = document.getElementById('custq'); if (i && window.innerWidth > 700) i.focus(); }, 50);
}
function fillCust(list) {
  list.textContent = ''; var t = custQ.trim().toLowerCase(), n = 0;
  CUSTS.forEach(function (c) {
    if (n >= 300) return;
    if (mineOnly && profile.rep && c.rep !== profile.rep) return;
    if (t && t.split(/\s+/).some(function (w) { return (c.name + ' ' + c.id + ' ' + (c.addr || '') + ' ' + (c.prov || '')).toLowerCase().indexOf(w) < 0; })) return;
    n++; list.append(h('button', { class: 'cust', onclick: function () { cust = c; render(); } }, h('b', {}, c.name), h('span', {}, [c.id, c.addr, c.prov, c.rep ? 'rep ' + c.rep : ''].filter(Boolean).join(' • '))));
  });
  if (!n) list.append(h('div', { class: 'empty' }, t ? 'No match. Try fewer letters' + (mineOnly && profile.rep ? ', or tap "All customers".' : '.') : 'No customers.'));
}
function newCustModal() {
  var code = h('input', { type: 'text', maxlength: '25', placeholder: 'Customer code (if known)' }), name = h('input', { type: 'text', placeholder: 'Customer name' });
  modal(h('div', {}, h('h3', {}, 'Customer not in the list'), h('p', { class: 'note' }, 'Enter the customer name. Add the code if you know it.'),
    h('label', { class: 'l' }, 'Name'), name, h('label', { class: 'l' }, 'Customer code'), code,
    h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:14px' }, h('button', { class: 'btn sec', onclick: closeModal }, 'Cancel'),
      h('button', { class: 'btn', onclick: function () { var n = name.value.trim(), c = code.value.trim() || 'NEW'; if (!n) return; cust = { id: c, bill: c, name: n, addr: '', phone: '', manual: true }; closeModal(); render(); } }, 'Use this customer'))));
}
function usualFor(id) {
  var m = {}; ORDERS.forEach(function (o) { if (o.customer_id === id && o.status !== 'cancelled') o.lines.forEach(function (l) { m[l.sku] = (m[l.sku] || 0) + 1; }); });
  return Object.keys(m).sort(function (a, b) { return m[b] - m[a]; }).filter(function (s) { return bySku[s] && bySku[s].active; });
}
function quickMatches(t) {
  t = t.trim().toLowerCase(); if (!t) return [];
  var words = t.split(/\s+/), res = [];
  ITEMS.forEach(function (it) {
    if (!it.active) return;
    var code = it.code.toLowerCase(), name = it.name.toLowerCase(), sc = 0;
    if (code === t) sc = 100; else if (code.indexOf(t) === 0) sc = 80;
    else if (words.every(function (w) { return (name + ' ' + code).indexOf(w) >= 0; })) sc = name.indexOf(t) === 0 ? 60 : 40;
    if (sc) res.push([sc, it]);
  });
  res.sort(function (a, b) { return b[0] - a[0] || a[1].name.localeCompare(b[1].name); });
  return res.slice(0, 8).map(function (x) { return x[1]; });
}
function quickAdd(refresh) {
  var picked = null, matches = [], hi = 0;
  var inp = h('input', { type: 'text', id: 'qa', autocomplete: 'off', placeholder: 'Type an item code or name, then press Enter' });
  var list = h('div', { class: 'qalist' });
  var qname = h('b', { class: 'sp', style: 'min-width:160px' });
  var qty = h('input', { type: 'number', inputmode: 'numeric', min: '1', placeholder: 'Qty', class: 'qaqty' });
  var us = h('select', { class: 'umsel', 'aria-label': 'unit', style: 'width:70px' });
  var addBtn = h('button', { class: 'btn sm', type: 'button' }, 'Add');
  var qrow = h('div', { class: 'row', style: 'display:none;margin-top:8px' }, qname, qty, us, addBtn);
  var msg = h('div', { class: 'note', style: 'margin-top:6px;min-height:18px' });
  function paint() {
    list.textContent = '';
    matches.forEach(function (it, i) {
      list.append(h('button', { type: 'button', class: 'qaopt' + (i === hi ? ' on' : ''), onmousedown: function (e) { e.preventDefault(); choose(it); } },
        h('b', {}, it.code), ' – ', it.name, h('span', { class: 'note' }, it.pack ? '  ' + it.pack : '')));
    });
  }
  function choose(it) {
    picked = it; matches = []; list.textContent = ''; inp.value = ''; msg.textContent = '';
    qname.textContent = it.code + ' – ' + it.name;
    us.textContent = ''; unitOpts(it).forEach(function (u) { us.append(h('option', { value: u, selected: unitOf(it.code) === u }, u)); });
    us.disabled = unitOpts(it).length === 1;
    qty.value = ''; qrow.style.display = 'flex'; qty.focus();
  }
  function cancel() { picked = null; qrow.style.display = 'none'; inp.focus(); }
  function add() {
    if (!picked) return;
    var v = Math.floor(+qty.value || 0);
    if (v < 1) { msg.textContent = 'Enter a quantity of 1 or more.'; qty.focus(); return; }
    var sku = picked.code; umSel[sku] = us.value; setQty(sku, (cart[sku] || 0) + v);
    msg.textContent = '✓ Added ' + v + ' ' + us.value + ' × ' + picked.name + '. Total on order: ' + cart[sku] + ' ' + us.value + ' • ' + cartCount() + ' items in the order.';
    picked = null; qrow.style.display = 'none'; if (refresh) refresh(); inp.focus();
  }
  inp.addEventListener('input', function () { matches = quickMatches(inp.value); hi = 0; paint(); });
  inp.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (matches.length) { hi = (hi + 1) % matches.length; paint(); } }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (matches.length) { hi = (hi - 1 + matches.length) % matches.length; paint(); } }
    else if (e.key === 'Enter') { e.preventDefault(); if (matches.length) choose(matches[hi]); else if (inp.value.trim()) msg.textContent = 'No item matches "' + inp.value.trim() + '".'; }
    else if (e.key === 'Escape') { inp.value = ''; matches = []; list.textContent = ''; }
  });
  qty.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } else if (e.key === 'Escape') { e.preventDefault(); cancel(); } });
  us.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  addBtn.onclick = add;
  return h('div', { class: 'card quick' }, h('div', { class: 'note', style: 'margin-bottom:6px' }, '⚡ Quick add: code or name → Enter → quantity → Enter. Esc cancels.'), inp, list, qrow, msg);
}
function stepItems() {
  var usual = usualFor(cust.id);
  if (!catSel) catSel = usual.length ? '__usual' : CATS[0];
  app.append(h('div', { class: 'card', style: 'padding:10px 14px' }, h('div', { class: 'row' }, h('div', { class: 'sp' }, h('b', {}, cust.name), h('div', { class: 'note' }, 'Delivery ' + fmtDate(delDate))), h('button', { class: 'btn sec sm', onclick: function () { step = 1; render(); } }, '← Change'))));
  var list = h('div', {});
  app.append(quickAdd(function () { fillItems(list, usual); }));
  var search = h('input', { type: 'search', placeholder: '🔍 Search all products (name or code)…', value: q, oninput: function (e) { q = e.target.value; fillItems(list, usual); } });
  var bar = h('div', { class: 'catbar' });
  function chip(k, label) { return h('button', { class: 'chip' + (catSel === k && !q ? ' on' : ''), onclick: function () { catSel = k; q = ''; render(); } }, label); }
  if (usual.length) bar.append(chip('__usual', '★ Usual'));
  if (cartCount()) bar.append(chip('__cart', 'In order (' + cartCount() + ')'));
  bar.append(chip('__all', 'All items'));
  CATS.forEach(function (c) { bar.append(chip(c, c)); });
  app.append(h('div', { class: 'sticky' }, search, bar), list);
  fillItems(list, usual); updateCartBar();
  if (window.innerWidth > 700) setTimeout(function () { var a = document.activeElement; if (!(a && a.matches && a.matches('input,textarea,select'))) { var qa = document.getElementById('qa'); if (qa) qa.focus(); } }, 50);
}
function fillItems(list, usual) {
  list.textContent = ''; var t = q.trim().toLowerCase(), arr;
  if (t) { var words = t.split(/\s+/); arr = ITEMS.filter(function (it) { if (!it.active) return false; var s = (it.name + ' ' + it.code + ' ' + (it.category || '')).toLowerCase(); return words.every(function (w) { return s.indexOf(w) >= 0; }); }).slice(0, 150); }
  else if (catSel === '__usual') arr = usual.map(function (s) { return bySku[s]; });
  else if (catSel === '__cart') arr = Object.keys(cart).filter(function (k) { return cart[k] > 0; }).map(function (s) { return bySku[s]; }).filter(Boolean);
  else if (catSel === '__all') arr = ITEMS.filter(function (it) { return it.active; });
  else arr = ITEMS.filter(function (it) { return it.active && it.category === catSel; });
  if (!arr.length) list.append(h('div', { class: 'empty' }, t ? 'No product matches "' + q + '".' : 'Nothing here.'));
  arr.forEach(function (it) { list.append(itemRow(it)); });
}
function setQty(sku, v) { v = Math.max(0, Math.min(9999, Math.floor(+v || 0))); if (v) cart[sku] = v; else delete cart[sku]; updateCartBar(); }
function itemRow(it) {
  var sku = it.code, inp = h('input', { type: 'number', inputmode: 'numeric', min: '0', value: cart[sku] || '', placeholder: '0' }), row;
  function sync() { row.className = 'item' + (cart[sku] ? ' has' : ''); inp.value = cart[sku] || ''; inp.classList.remove('bump'); void inp.offsetWidth; inp.classList.add('bump'); }
  inp.addEventListener('input', function () { setQty(sku, inp.value); row.className = 'item' + (cart[sku] ? ' has' : ''); });
  inp.addEventListener('focus', function () { inp.select(); });
  row = h('div', { class: 'item' + (cart[sku] ? ' has' : '') },
    h('div', { class: 'nm' }, h('b', {}, it.name), h('span', {}, [sku, it.pack].filter(Boolean).join(' • '))),
    h('div', { class: 'qty' }, h('button', { 'aria-label': 'less', onclick: function () { setQty(sku, (cart[sku] || 0) - 1); sync(); } }, '−'), inp,
      h('button', { 'aria-label': 'more', onclick: function () { setQty(sku, (cart[sku] || 0) + 1); sync(); } }, '+'), unitPicker(it)));
  return row;
}
function unitPicker(it, after) {
  var opts = unitOpts(it);
  if (opts.length < 2) return h('span', { class: 'umfix' }, opts[0]);
  return h('select', { class: 'umsel', 'aria-label': 'unit', onchange: function (e) { umSel[it.code] = e.target.value; if (after) after(); } },
    opts.map(function (u) { return h('option', { value: u, selected: unitOf(it.code) === u }, u); }));
}
function updateCartBar() {
  var cb = document.getElementById('cartbar'), n = cartCount();
  if (tab !== 'new' || step !== 2 || done) { cb.style.display = 'none'; return; }
  cb.style.display = 'block';
  var units = Object.keys(cart).reduce(function (a, k) { return a + cart[k]; }, 0);
  var inf = document.getElementById('cartinfo'); inf.textContent = n ? (n + ' item' + (n > 1 ? 's' : '') + ' in order') : 'No items yet';
  inf.append(h('small', {}, n ? units + ' total quantity' : 'Tap + on a product to add it'));
  var b = document.getElementById('cartbtn'); b.textContent = 'Review order →'; b.disabled = !n; b.onclick = function () { step = 3; render(); window.scrollTo(0, 0); };
}
function cartLines() {
  return Object.keys(cart).filter(function (k) { return cart[k] > 0; }).map(function (s) {
    var it = bySku[s] || {}; return { sku: s, name: it.name || s, um: unitOf(s), qty: cart[s], pack: it.pack || '' };
  });
}
function stepReview() {
  var lines = cartLines();
  var c = h('div', { class: 'card' }, h('h2', {}, 'Review order'),
    h('div', { class: 'row' }, h('div', { class: 'sp' }, h('b', {}, cust.name), h('div', { class: 'note' }, cust.id + ' • delivery ' + fmtDate(delDate) + (po ? ' • ' + po : ''))), h('button', { class: 'btn sec sm', onclick: function () { step = 1; render(); } }, 'Edit details')));
  if (notes) c.append(h('div', { class: 'banner warn', style: 'margin-top:10px' }, 'Note: ' + notes));
  var tb = h('table', { style: 'margin-top:10px' }, h('tr', {}, h('th', {}, 'Product'), h('th', { style: 'text-align:right' }, 'Qty'), h('th', {})));
  lines.forEach(function (l) {
    var inp = h('input', { type: 'number', inputmode: 'numeric', min: '0', value: l.qty, style: 'width:70px;padding:7px;text-align:center', onchange: function (e) { setQty(l.sku, e.target.value); render(); } });
    tb.append(h('tr', {}, h('td', {}, h('b', {}, l.name), h('div', { class: 'note' }, [l.sku, l.pack].filter(Boolean).join(' • '))), h('td', { class: 'n' }, inp, ' ', bySku[l.sku] ? unitPicker(bySku[l.sku], render) : l.um),
      h('td', {}, h('button', { class: 'btn sec sm', 'aria-label': 'remove', onclick: function () { setQty(l.sku, 0); render(); } }, '✕'))));
  });
  c.append(tb);
  c.append(h('div', { class: 'row', style: 'margin-top:16px;justify-content:space-between' }, h('button', { class: 'btn sec', onclick: function () { step = 2; render(); } }, '← Add more items'),
    h('button', { class: 'btn ok', id: 'submitbtn', disabled: !lines.length, onclick: submitOrder }, editing ? 'Save changes' : 'Submit order')));
  app.append(c);
}
function submitOrder() {
  var lines = cartLines(); if (!lines.length || !cust || !delDate) return;
  var dup = ORDERS.filter(function (o) { return o.customer_id === cust.id && o.delivery_date === delDate && o.status !== 'cancelled' && (!editing || o.id !== editing.id); });
  function go() {
    var btn = document.getElementById('submitbtn'); if (btn) btn.disabled = true;
    var rec = { customer_id: cust.id, customer_name: cust.name, bill_to: cust.bill || cust.id, delivery_date: delDate, po: po.trim() || null, notes: notes.trim() || null, lines: lines, updated_at: new Date().toISOString() };
    var p = editing ? sb.from('orders').update(rec).eq('id', editing.id).select().single()
      : sb.from('orders').insert(Object.assign(rec, { user_email: session.user.email })).select().single();
    p.then(function (r) {
      if (r.error) { if (btn) btn.disabled = false; info('Could not save', 'The order was NOT saved: ' + errMsg(r.error) + '\nCheck your connection and try again.'); return; }
      done = r.data; editing = null; cart = {};
      loadOrders().then(render); render(); window.scrollTo(0, 0);
    });
  }
  if (dup.length) ask('Possible duplicate', cust.name + ' already has an order for ' + fmtDate(delDate) + ' (' + dup[0].so_number + '). Submit this one as well?', 'Submit anyway', go); else go();
}

/* ---------- ORDERS ---------- */
function renderOrders() {
  var list = ORDERS.filter(function (o) {
    if (oFilter.status === 'open' && o.status === 'cancelled') return false;
    if (oFilter.status === 'cancelled' && o.status !== 'cancelled') return false;
    if (oFilter.mine && o.user_id !== session.user.id) return false;
    return true;
  });
  app.append(h('div', { class: 'card' }, h('div', { class: 'row' },
    h('div', { style: 'min-width:180px' }, h('select', { onchange: function (e) { oFilter.status = e.target.value; render(); } },
      [['open', 'Active orders'], ['cancelled', 'Cancelled'], ['all', 'Everything']].map(function (x) { return h('option', { value: x[0], selected: oFilter.status === x[0] }, x[1]); }))),
    isAdmin() ? h('label', { style: 'display:flex;gap:8px;align-items:center' }, h('input', { type: 'checkbox', checked: oFilter.mine, onchange: function (e) { oFilter.mine = e.target.checked; render(); } }), 'Only mine') : null,
    h('div', { class: 'sp' }), h('button', { class: 'btn sec sm', onclick: function () { loadOrders().then(render); } }, '↻ Refresh'))));
  if (!list.length) { app.append(h('div', { class: 'empty' }, 'No orders here yet.')); return; }
  var lastD = '';
  list.slice().sort(function (a, b) { return a.delivery_date < b.delivery_date ? 1 : a.delivery_date > b.delivery_date ? -1 : (a.created_at < b.created_at ? 1 : -1); }).forEach(function (o) {
    if (o.delivery_date !== lastD) { lastD = o.delivery_date; app.append(h('div', { class: 'dh' }, 'Delivery ' + fmtDate(lastD))); }
    app.append(orderCard(o));
  });
}
function orderCard(o) {
  var open = !!oOpen[o.id];
  var tag = o.status === 'cancelled' ? h('span', { class: 'tag can' }, 'CANCELLED') : o.emailed_at ? h('span', { class: 'tag exp' }, 'EMAILED') : h('span', { class: 'tag new' }, 'NOT EMAILED');
  var card = h('div', { class: 'ord' + (o.status === 'cancelled' ? ' cx' : '') },
    h('div', { class: 'top', onclick: function () { oOpen[o.id] = !open; render(); } },
      h('div', { class: 't' }, h('b', {}, o.customer_name), h('span', {}, o.so_number + ' • ' + o.lines.length + ' items' + (isAdmin() ? ' • ' + (o.user_email || '') : '') + (o.po ? ' • ' + o.po : ''))), tag));
  if (open) {
    var tb = h('table', {}, h('tr', {}, h('th', {}, 'Product'), h('th', { style: 'text-align:right' }, 'Qty')));
    o.lines.forEach(function (l) { tb.append(h('tr', {}, h('td', {}, l.name, h('div', { class: 'note' }, l.sku)), h('td', { class: 'n' }, l.qty + ' ' + String(l.um).toLowerCase()))); });
    var mine = o.user_id === session.user.id;
    card.append(h('div', { class: 'body' }, o.notes ? h('div', { class: 'banner warn' }, 'Note: ' + o.notes) : null, tb,
      h('div', { class: 'note', style: 'margin-top:8px' }, 'Entered ' + new Date(o.created_at).toLocaleString() + (o.emailed_at ? ' • emailed ' + new Date(o.emailed_at).toLocaleString() : '')),
      h('div', { class: 'row', style: 'margin-top:10px' },
        h('button', { class: 'btn sec sm', onclick: function () { downloadPdf(o); } }, '⬇ PDF'),
        o.status !== 'cancelled' ? h('button', { class: 'btn sec sm', onclick: function (e) { emailOrder(o, e.target); } }, o.emailed_at ? '✉ Email again' : '✉ Email') : null,
        o.status !== 'cancelled' && (mine || isAdmin()) ? h('button', { class: 'btn sec sm', onclick: function () { loadEdit(o); } }, '✎ Edit') : null,
        (mine || isAdmin()) ? (o.status !== 'cancelled'
          ? h('button', { class: 'btn sec sm', onclick: function () { ask('Cancel this order?', o.customer_name + ' • ' + o.so_number + (o.emailed_at ? '\n\nIt was already emailed, so let the office know it is cancelled.' : ''), 'Cancel order', function () { setStatus(o, 'cancelled'); }, true); } }, 'Cancel order')
          : h('button', { class: 'btn sec sm', onclick: function () { setStatus(o, 'new'); } }, 'Restore')) : null)));
  }
  return card;
}
function setStatus(o, s) {
  sb.from('orders').update({ status: s, updated_at: new Date().toISOString() }).eq('id', o.id).then(function (r) {
    if (r.error) info('Could not update', errMsg(r.error)); else loadOrders().then(render);
  });
}
function loadEdit(o) {
  if (o.emailed_at) { ask('Already emailed', 'This order was already emailed. After saving your changes, email it again so the office gets the new version.', 'Edit anyway', function () { doEdit(o); }); return; }
  doEdit(o);
}
function doEdit(o) {
  var c = custById[o.customer_id] || { id: o.customer_id, bill: o.bill_to, name: o.customer_name, manual: true };
  resetOrder(); cust = c; delDate = String(o.delivery_date).slice(0, 10); notes = o.notes || ''; po = o.po || '';
  o.lines.forEach(function (l) { cart[l.sku] = l.qty; umSel[l.sku] = String(l.um).toUpperCase(); }); editing = o; tab = 'new'; step = 3; render(); window.scrollTo(0, 0);
}

/* ---------- PDF ---------- */
function pdfName(o) { return ('Sales Order ' + o.so_number + ' ' + o.customer_name).replace(/[^A-Za-z0-9 _-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) + '.pdf'; }
function makePdf(o) {
  var J = window.jspdf; if (!J || !J.jsPDF) throw new Error('The PDF tool did not load. Check your internet connection and reload the page.');
  var doc = new J.jsPDF({ unit: 'pt', format: 'letter' }), W = 612, H = 792, M = 30, ROW = 17, IW = W - 2 * M;
  var c = custById[o.customer_id] || {};
  var cols = [['Picked', 58, 'c'], ['Qty', 34, 'c'], ['Unit', 32, 'c'], ['Product description', 0, 'l'], ['Item code', 80, 'l'], ['Pack', 80, 'l']];
  cols[3][1] = IW - cols.reduce(function (a, x) { return a + x[1]; }, 0);
  var entered = new Date(o.created_at || Date.now());
  var enteredTxt = entered.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' }) + '  ' + entered.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });
  var deliv = fmtLong(o.delivery_date);
  function font(style, size, rgb) { doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(rgb[0], rgb[1], rgb[2]); }
  function fit(t, w) { t = String(t || ''); while (t.length > 1 && doc.getTextWidth(t) > w) t = t.slice(0, -1); return t; }

  function firstHeader() {
    font('bold', 20, [0, 0, 0]); doc.text('Sales Order', M, M + 22);
    font('bold', 16, [0, 0, 0]); doc.text(String(o.so_number), W - M, M + 22, { align: 'right' });
    font('normal', 9.5, [40, 40, 40]); doc.text(CONFIG.company || '', M, M + 38); doc.text('Entered ' + enteredTxt, W - M, M + 38, { align: 'right' });
    doc.setDrawColor(0, 0, 0); doc.setLineWidth(1.2); doc.line(M, M + 48, W - M, M + 48); doc.setLineWidth(0.5);
    var y = M + 58, bw = (IW - 10) / 2, bh = 66;
    [[M, [255, 255, 255], 'CUSTOMER', o.customer_name, ['Code ' + o.customer_id + (o.bill_to && o.bill_to !== o.customer_id ? ' (bill to ' + o.bill_to + ')' : ''), [c.addr, c.prov].filter(Boolean).join(', '), [c.phone, c.contact].filter(Boolean).join(' • ')]],
     [M + bw + 10, [255, 255, 255], 'DELIVERY DATE', deliv, ['Entered by: ' + (o.user_email || ''), o.po ? 'Customer PO: ' + o.po : '', 'Sales order: ' + o.so_number]]].forEach(function (b) {
      doc.setFillColor(b[1][0], b[1][1], b[1][2]); doc.setDrawColor(120, 120, 120); doc.roundedRect(b[0], y, bw, bh, 4, 4, 'FD');
      font('bold', 7, [70, 70, 70]); doc.text(b[2], b[0] + 9, y + 12);
      font('bold', 11, [0, 0, 0]); doc.text(fit(b[3], bw - 18), b[0] + 9, y + 26);
      font('normal', 8.5, [30, 30, 30]); var yy = y + 38; b[4].filter(Boolean).forEach(function (s) { doc.text(fit(s, bw - 18), b[0] + 9, yy); yy += 10; });
    });
    y += bh + 8;
    if (o.notes) {
      font('bold', 9.5, [0, 0, 0]); var nl = doc.splitTextToSize('Note: ' + o.notes, IW - 20), nh = nl.length * 12 + 7;
      doc.setFillColor(230, 230, 230); doc.rect(M, y, IW, nh, 'F'); doc.setFillColor(0, 0, 0); doc.rect(M, y, 3, nh, 'F');
      doc.text(nl, M + 10, y + 12.5); y += nh + 8;
    }
    return y;
  }
  function contHeader() {
    font('bold', 10, [0, 0, 0]);
    doc.text(fit(o.customer_name, IW / 2 - 40), M + 10, M + 14);
    doc.text('Delivery ' + deliv, W / 2 + 40, M + 14, { align: 'center' });
    doc.text('SO ' + o.so_number, W - M - 10, M + 14, { align: 'right' });
    doc.setDrawColor(0, 0, 0); doc.setLineWidth(1); doc.line(M, M + 20, W - M, M + 20); doc.setLineWidth(0.5);
    return M + 28;
  }
  function tableHead(y) {
    doc.setFillColor(200, 200, 200); doc.rect(M, y, IW, 16, 'F'); font('bold', 8.5, [0, 0, 0]);
    var x = M; cols.forEach(function (cl) { if (cl[2] === 'c') doc.text(cl[0], x + cl[1] / 2, y + 11, { align: 'center' }); else doc.text(cl[0], x + 5, y + 11); x += cl[1]; });
    return y + 16;
  }
  var bottom = H - M - 30, y = tableHead(firstHeader());
  o.lines.forEach(function (l, i) {
    if (y + ROW > bottom) { doc.addPage(); y = tableHead(contHeader()); }
    if (i % 2) { doc.setFillColor(225, 225, 225); doc.rect(M, y, IW, ROW, 'F'); }
    doc.setDrawColor(170, 170, 170); doc.setLineWidth(0.5); doc.line(M, y + ROW, W - M, y + ROW);
    var mid = y + ROW / 2, x = M, vals = ['', String(l.qty), String(l.um || '').toUpperCase(), l.name, l.sku, l.pack || ''];
    cols.forEach(function (cl, k) {
      if (k === 0) { doc.setDrawColor(0, 0, 0); doc.setLineWidth(0.7); doc.line(x + 6, y + ROW - 3.5, x + cl[1] - 6, y + ROW - 3.5); doc.setLineWidth(0.5); }
      else {
        if (k === 1 || k === 2) font('bold', k === 1 ? 11 : 9, [0, 0, 0]); else if (k === 4) font('bold', 8.5, [0, 0, 0]); else font('normal', 9, [0, 0, 0]);
        var v = fit(vals[k], cl[1] - 8);
        if (cl[2] === 'c') doc.text(v, x + cl[1] / 2, mid + 3.5, { align: 'center' }); else doc.text(v, x + 5, mid + 3.5);
      }
      x += cl[1];
    });
    y += ROW;
  });
  var tq = o.lines.reduce(function (a, l) { return a + (+l.qty || 0); }, 0);
  if (y + 60 > bottom) { doc.addPage(); y = contHeader(); }
  font('bold', 10, [0, 0, 0]); doc.text(o.lines.length + ' lines    ' + tq + ' total quantity', W - M, y + 16, { align: 'right' });
  doc.text('Order prepared by:', M, y + 44); doc.setDrawColor(0, 0, 0); doc.setLineWidth(0.8); doc.line(M + 100, y + 46, M + 320, y + 46);
  var n = doc.internal.getNumberOfPages();
  for (var p = 1; p <= n; p++) { doc.setPage(p); doc.setDrawColor(150, 150, 150); doc.setLineWidth(0.5); doc.line(M, H - M - 12, W - M, H - M - 12);
    font('normal', 8, [60, 60, 60]); doc.text(o.so_number + ' • ' + o.customer_name, M, H - M); doc.text('Page ' + p + ' of ' + n, W - M, H - M, { align: 'right' }); }
  return doc;
}
function downloadPdf(o) { try { makePdf(o).save(pdfName(o)); } catch (e) { info('PDF problem', errMsg(e)); } }

/* ---------- EMAIL ---------- */
function emailOrder(o, btn) {
  var doc; try { doc = makePdf(o); } catch (e) { info('PDF problem', errMsg(e)); return; }
  var b64 = doc.output('datauristring').split(',')[1];
  var old = btn ? btn.textContent : ''; if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
  sb.functions.invoke('send-order', { body: { order_id: o.id, filename: pdfName(o), pdf_base64: b64 } }).then(function (r) {
    if (btn) { btn.disabled = false; btn.textContent = old; }
    if (r.error) {
      var p = r.error.context && r.error.context.json ? r.error.context.json() : Promise.resolve(null);
      p.catch(function () { return null; }).then(function (j) { info('Email not sent', (j && j.error) || errMsg(r.error)); });
      return;
    }
    o.emailed_at = new Date().toISOString(); if (done && done.id === o.id) done.emailed_at = o.emailed_at;
    info('Email sent', 'Sales order ' + o.so_number + ' was emailed to: ' + ((r.data && r.data.to) || []).join(', '));
    loadOrders().then(render); render();
  });
}

/* ---------- ADMIN ---------- */
function renderAdmin() {
  app.append(h('div', { class: 'chips', style: 'margin-bottom:10px' }, [['users', 'Users'], ['emails', 'Order emails'], ['products', 'Products']].map(function (t) {
    return h('button', { class: 'chip' + (adminTab === t[0] ? ' on' : ''), onclick: function () { adminTab = t[0]; render(); } }, t[1]); })));
  var box = h('div', {}); app.append(box);
  if (adminTab === 'users') adminUsers(box); else if (adminTab === 'emails') adminEmails(box); else adminProducts(box);
}
function adminUsers(box) {
  box.append(h('div', { class: 'empty' }, 'Loading users…'));
  sb.from('profiles').select('*').order('created_at', { ascending: false }).then(function (r) {
    box.textContent = '';
    if (r.error) { box.append(h('div', { class: 'banner bad' }, errMsg(r.error))); return; }
    var rows = r.data.sort(function (a, b) { return (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1); });
    var pend = rows.filter(function (x) { return x.status === 'pending'; }).length;
    box.append(h('div', { class: 'banner ' + (pend ? 'warn' : 'ok') }, pend ? pend + ' user' + (pend > 1 ? 's are' : ' is') + ' waiting for approval.' : 'No one is waiting for approval.'));
    rows.forEach(function (u) {
      function upd(p) { sb.from('profiles').update(p).eq('id', u.id).then(function (x) { if (x.error) info('Could not update', errMsg(x.error)); else render(); }); }
      var rep = h('input', { type: 'text', value: u.rep || '', placeholder: 'Rep code', style: 'width:110px;padding:7px' });
      var self = u.id === session.user.id;
      box.append(h('div', { class: 'card' }, h('div', { class: 'row' },
        h('div', { class: 'sp' }, h('b', {}, u.full_name || '(no name)'), ' ', h('span', { class: 'tag ' + (u.status === 'approved' ? 'exp' : u.status === 'pending' ? 'new' : 'can') }, u.status.toUpperCase()), u.is_admin ? h('span', { class: 'tag', style: 'margin-left:4px' }, 'ADMIN') : null,
          h('div', { class: 'note' }, u.email + ' • joined ' + new Date(u.created_at).toLocaleDateString())),
        u.status !== 'approved' ? h('button', { class: 'btn ok sm', onclick: function () { upd({ status: 'approved' }); } }, 'Approve') : null,
        u.status !== 'blocked' && !self ? h('button', { class: 'btn sec sm', onclick: function () { ask('Block ' + (u.full_name || u.email) + '?', 'They will no longer be able to see customers or enter orders.', 'Block', function () { upd({ status: 'blocked', is_admin: false }); }, true); } }, u.status === 'pending' ? 'Reject' : 'Block') : null,
        u.status === 'approved' && !self ? h('button', { class: 'btn sec sm', onclick: function () { var nm = u.full_name || u.email; if (u.is_admin) ask('Remove admin rights?', nm + ' will go back to a regular seller and only see their own orders.', 'Remove admin', function () { upd({ is_admin: false }); }, true); else ask('Make ' + nm + ' an admin?', 'They will see all orders and be able to approve users, give admin rights, change the order email list and edit products.', 'Make admin', function () { upd({ is_admin: true }); }); } }, u.is_admin ? 'Remove admin' : 'Make admin') : null),
        h('div', { class: 'row', style: 'margin-top:8px' }, h('span', { class: 'note' }, 'Rep code (shows "My customers"):'), rep, h('button', { class: 'btn sec sm', onclick: function () { upd({ rep: rep.value.trim().toUpperCase() || null }); } }, 'Save'))));
    });
  });
}
function adminEmails(box) {
  sb.from('settings').select('value').eq('key', 'order_emails').maybeSingle().then(function (r) {
    var cur = (r.data && Array.isArray(r.data.value)) ? r.data.value : [];
    var ta = h('textarea', { rows: '5', placeholder: 'orders@example.com\nwarehouse@example.com' }, cur.join('\n'));
    var msg = h('div', {});
    box.append(h('div', { class: 'card' }, h('h2', {}, 'Who receives order emails'), h('p', { class: 'note' }, 'One email address per line. When a seller taps "Send by email", the order PDF goes to all of these addresses. Replies go to the seller.'), ta,
      h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:12px' }, h('button', { class: 'btn', onclick: function () {
        var list = ta.value.split(/[\s,;]+/).map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
        var bad = list.filter(function (s) { return !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s); });
        msg.textContent = '';
        if (bad.length) { msg.append(h('div', { class: 'banner bad', style: 'margin-top:10px' }, 'Not a valid email: ' + bad.join(', '))); return; }
        sb.from('settings').upsert({ key: 'order_emails', value: list }).then(function (x) {
          msg.append(h('div', { class: 'banner ' + (x.error ? 'bad' : 'ok'), style: 'margin-top:10px' }, x.error ? errMsg(x.error) : 'Saved ' + list.length + ' address' + (list.length === 1 ? '' : 'es') + '.'));
        });
      } }, 'Save')), msg));
  });
}
var pq = '';
function adminProducts(box) {
  var list = h('div', {});
  box.append(h('div', { class: 'card' }, h('h2', {}, 'Products'), h('p', { class: 'note' }, 'Fix the unit or pack size, or hide a product from sellers. Unit CS lets sellers choose CS or UN (CS first); any other unit is the only choice. Changes apply to new orders.'),
    h('input', { type: 'search', placeholder: 'Search products…', value: pq, oninput: function (e) { pq = e.target.value; fill(); } })), list);
  function fill() {
    list.textContent = ''; var t = pq.trim().toLowerCase(), n = 0;
    ITEMS.forEach(function (it) {
      if (n >= 60) return; if (t && (it.name + ' ' + it.code).toLowerCase().indexOf(t) < 0) return; n++;
      var um = h('select', { style: 'width:80px;padding:8px' }, ['CS', 'UN', 'DZ', 'LB', 'KG', 'L'].map(function (u) { return h('option', { value: u, selected: it.um === u }, u); }));
      var pk = h('input', { type: 'text', value: it.pack || '', placeholder: 'Pack', style: 'width:100px;padding:8px' });
      var act = h('input', { type: 'checkbox', checked: it.active });
      var st = h('span', { class: 'note' });
      list.append(h('div', { class: 'item', style: 'flex-wrap:wrap' }, h('div', { class: 'nm', style: 'min-width:200px' }, h('b', {}, it.name), h('span', {}, it.code + ' • ' + (it.category || ''))),
        um, pk, h('label', { class: 'note', style: 'display:flex;gap:6px;align-items:center' }, act, 'Show'),
        h('button', { class: 'btn sec sm', onclick: function () {
          var p = { um: um.value, pack: pk.value.trim() || null, active: act.checked };
          sb.from('items').update(p).eq('code', it.code).then(function (x) { if (x.error) { st.textContent = errMsg(x.error); return; } Object.assign(it, p); st.textContent = 'Saved ✓'; });
        } }, 'Save'), st));
    });
    if (!n) list.append(h('div', { class: 'empty' }, 'No products match.'));
  }
  fill();
}
})();
