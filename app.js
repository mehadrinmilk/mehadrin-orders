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
function unitsOf(it) { var u = it && Array.isArray(it.units) && it.units.length ? it.units : [[(it && it.um) || 'CS', 1]]; return u.map(function (x) { return [String(x[0]).toUpperCase(), +x[1] || 1]; }); }
function unitOpts(it) { var o = unitsOf(it).map(function (x) { return x[0]; }); return (typeof custUser === 'function' && custUser() && o.indexOf('CS') >= 0 && !(it && it.cust_units)) ? ['CS'] : o; }
function defUnit(it) { var o = unitOpts(it), d = it && String(it.um || '').toUpperCase();
  if (typeof cust !== 'undefined' && cust && /^FB/i.test(String(cust.id || '')) && o.indexOf('UN') >= 0) return 'UN'; // food bank accounts order by unit
  return o.indexOf(d) >= 0 ? d : o[0]; }
function unitOf(sku) { var it = bySku[sku], o = unitOpts(it); return o.indexOf(umSel[sku]) >= 0 ? umSel[sku] : defUnit(it); }
var UNAMES = { CS: 'Case', UN: 'Unit', LB: 'Lb', KG: 'Kg', L: 'Liter', ML: 'ml', DZ: 'Dozen', GR: 'Gram' };
function unitLabel(it, u) { u = String(u || '').toUpperCase(); var f = 1; unitsOf(it).forEach(function (x) { if (x[0] === u) f = x[1]; });
  var n = UNAMES[u] || u; return (u === 'CS' || u === 'DZ') && f > 1 ? n + ' (' + f + ')' : n; }
function packFor(pack, um) { pack = String(pack || ''); return String(um).toUpperCase() === 'UN' && /^\s*\d+\s*[xX]\s*/.test(pack) ? pack.replace(/^\s*\d+\s*[xX]\s*/, '1 x ') : pack; }
function clean(v) { return String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F-\u009F\u00A0\u200B-\u200D\u2028\u2029\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim(); }
function todayStr() { return ymd(new Date()); }
function shortName(n) { return clean(n).replace(/[^A-Za-z0-9 ]/g, '').trim().split(/\s+/).slice(0, 2).join(' ').slice(0, 18); }
function fullRef(o) { return (o.so_number + ' ' + shortName(o.customer_name) + (o.po ? ' ' + clean(o.po) : '')).slice(0, 50); }
function errMsg(e) { return (e && (e.message || e.error_description)) || String(e); }

var sb = window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey);
var app = document.getElementById('app'), nav = document.getElementById('nav');

var session = null, profile = null, loaded = false;
var CUSTS = [], ITEMS = [], CATS = [], bySku = {}, bySkuU = {}, custById = {}, ORDERS = [];
var tab = 'new', step = 1, authMode = 'in';
var cart = {}, umSel = {}, cust = null, delDate = '', notes = '', po = '', editing = null, done = null, catSel = '', q = '', custQ = '', mineOnly = true;
var oOpen = {}, oSel = {}, oFilter = { status: 'open', mine: false, from: '', who: '', q: '', sort: 'date' }, adminTab = 'users', showTotals = false;
var USERS = {}, warned = {}, catQ = '', catCat = '';

/* ---------- modal ---------- */
function modal(content) { var b = document.getElementById('mbox'); b.textContent = ''; b.append(content); document.getElementById('modal').style.display = 'flex'; }
function closeModal() { document.getElementById('modal').style.display = 'none'; }
function info(title, msg) { modal(h('div', {}, h('h3', {}, title), h('p', { style: 'white-space:pre-wrap' }, msg), h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:14px' }, h('button', { class: 'btn', onclick: closeModal }, 'OK')))); }
function ask(title, msg, okLabel, cb, bad) {
  modal(h('div', {}, h('h3', {}, title), h('p', { style: 'white-space:pre-wrap' }, msg), h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:14px' },
    h('button', { class: 'btn sec', onclick: closeModal }, 'Cancel'), h('button', { class: 'btn' + (bad ? ' bad' : ''), onclick: function () { closeModal(); cb(); } }, okLabel))));
}

/* ---------- loading screen ---------- */
var APP_VERSION = '20261215-1044', APP_UPDATED = 'Dec 15, 2026 10:44 AM';
(function () {
  // The time only shows when index.html AND app.js are both the new version.
  var sm = document.querySelector('.brand small'), m = document.querySelector('meta[name="app-version"]'), pageV = m ? m.content : '';
  if (!sm) return;
  if (pageV === APP_VERSION) sm.innerHTML = '<span class="so">SALES ORDERS &middot; </span>Updated ' + APP_UPDATED;
  else { sm.innerHTML = '<span style="background:#ffd166;color:#3d2a00;border-radius:4px;padding:1px 6px;font-weight:800">⏳ Update still loading – refresh in a few minutes</span>'; }
})();
function setHeaderH() { var hd = document.querySelector('header'); if (hd) document.documentElement.style.setProperty('--hh', hd.offsetHeight + 'px'); }
window.addEventListener('resize', setHeaderH); setTimeout(setHeaderH, 0); setInterval(setHeaderH, 1500);
document.addEventListener('wheel', function (e) { var bar = e.target && e.target.closest && e.target.closest('.catbar'); if (!bar || !e.deltaY || bar.scrollWidth <= bar.clientWidth) return; bar.scrollLeft += e.deltaY; e.preventDefault(); }, { passive: false });
var loaderShownAt = Date.now();
function showLoader() { var l = document.getElementById('loader'); if (l && l.classList.contains('out')) { l.classList.remove('out'); loaderShownAt = Date.now(); } }
function hideLoader() { var wait = Math.max(0, 600 - (Date.now() - loaderShownAt));
  setTimeout(function () { var l = document.getElementById('loader'); if (l) l.classList.add('out'); }, wait); }
showLoader();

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
    checkSite().then(function (st) { if (!st.open) { renderClosed(st); hideLoader(); return; }
    mineOnly = !!profile.rep && !seesAll();
    loadData();
    });
  });
}

function paintWho() {
  var b = document.getElementById('who');
  if (!session) { b.style.display = 'none'; return; }
  b.style.display = '';
  var nm = (profile && profile.full_name) || session.user.email;
  var ini = (profile && profile.rep && profile.rep.length <= 3 ? profile.rep : nm.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0); }).join('')).toUpperCase();
  b.textContent = ''; b.title = nm;
  b.append(h('span', { class: 'whofull' }, '👤 ' + nm + ' ▾'), h('span', { class: 'whoini' }, ini || '?'));
  b.onclick = function () {
    modal(h('div', {}, h('h3', {}, (profile && profile.full_name) || 'Account'), h('p', { class: 'note' }, session.user.email),
      h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:14px' },
        h('button', { class: 'btn sec', onclick: closeModal }, 'Close'),
        h('button', { class: 'btn bad', onclick: function () { closeModal(); sb.auth.signOut(); } }, 'Sign out'))));
  };
}

function renderAuth() {
  checkSite();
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

/* ---------- site on/off ---------- */
var siteTimer = null, siteClosed = false;
function checkSite() {
  return sb.rpc('site_status').then(function (r) { var st = (r && !r.error && r.data && typeof r.data === 'object' && !Array.isArray(r.data)) ? r.data : { open: true }; paintSysBanner(st); return st; }, function () { return { open: true }; });
}
function fmtAt(t) { var d = new Date(t); if (isNaN(d)) return ''; return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + ' at ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
function sysState(st) {
  if (!st || !st.enabled) return null;
  var now = Date.now(), f = st.from ? Date.parse(st.from) : null, u = st.until ? Date.parse(st.until) : null;
  if (u && now >= u) return null;
  if (f && now < f) return 'upcoming';
  return 'down';
}
function sysText(st) {
  var k = sysState(st); if (!k) return '';
  if (k === 'upcoming') return '⚠️ PLANNED MAINTENANCE:  Order Desk will be offline from ' + fmtAt(st.from) + (st.until ? ' until ' + fmtAt(st.until) + '.' : ' until further notice.') + ' Please submit your orders before then.';
  var since = st.from ? ' since ' + fmtAt(st.from) : '';
  return st.until ? '⚠️ SYSTEM OFFLINE: Order Desk has been offline' + since + '. Service will resume ' + fmtAt(st.until) + '. Thank you for your patience.'
    : '⚠️ SYSTEM OFFLINE: Order Desk is temporarily offline' + since + '. We\'ll be back shortly. Thank you for your patience.';
}
function paintSysBanner(st) {
  var hd = document.querySelector('header'), b = document.getElementById('sysbanner'), t = sysText(st);
  // only admins and people who are (or will be) locked out see it; allowed people and the sign-in page don't
  if (st && 'exempt' in st && !st.admin && (st.exempt || !st.signed)) t = '';
  if (!t) { if (b) b.remove(); setHeaderH(); return; }
  if (!b) { b = h('div', { id: 'sysbanner' }); hd.append(b); }
  b.className = sysState(st); b.textContent = t; setHeaderH();
}
function refreshSysBanner() { return checkSite().then(function (st) { paintSysBanner(st); return st; }); }
function fmtWhen(t) { var d = new Date(t); return isNaN(d) ? '' : d.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
function renderClosed(st) {
  siteClosed = true; nav.textContent = ''; app.textContent = ''; document.getElementById('cartbar').style.display = 'none';
  app.append(h('div', { class: 'card big' },
    h('div', { class: 'ck', style: 'background:var(--redtint);color:var(--red2)' }, '⏸'),
    h('h2', {}, 'The order site is closed right now'),
    st.message ? h('p', { style: 'white-space:pre-wrap' }, st.message) : null,
    h('p', { class: 'note' }, sysText(st) || (st.until ? 'Service will resume ' + fmtAt(st.until) + '.' : 'We\'ll be back shortly. Thank you for your patience.')),
    h('p', { class: 'note' }, 'Anything you were typing is kept on this device and comes back when the site reopens.'),
    h('div', { class: 'row', style: 'justify-content:center;margin-top:12px' },
      h('button', { class: 'btn', onclick: function () { siteClosed = false; boot(); } }, 'Check again'),
      h('button', { class: 'btn sec', onclick: function () { sb.auth.signOut(); } }, 'Sign out'))));
}
function watchSite() {
  clearInterval(siteTimer);
  siteTimer = setInterval(function () {
    if (!session || !profile || profile.status !== 'approved' || profile.is_admin) { checkSite(); return; }
    checkSite().then(function (st) {
      if (!st.open && !siteClosed) renderClosed(st);
      else if (st.open && siteClosed) { siteClosed = false; boot(); }
    });
  }, 60000);
}
watchSite();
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
function isAdmin() { return !!(profile && profile.is_admin); }
function storesOf(u) { return (u && Array.isArray(u.customer_ids) && u.customer_ids.length) ? u.customer_ids : (u && u.customer_id ? [u.customer_id] : []); }
function custUser() { return !!(profile && !profile.is_admin && storesOf(profile).length); }
function perm(p) { return isAdmin() || !!(profile && profile.perms && profile.perms[p] === true); }
function seesAll() { return perm('all_customers') || ['YF', 'OFFICE'].indexOf(String(profile && profile.rep || '').toUpperCase()) >= 0; }
function canAdminTab() { return perm('manage_users') || perm('manage_settings') || isAdmin(); }
function canPdf() { return perm('download_pdf') || perm('export'); }
function canSelect() { return perm('export') || perm('delete_orders'); }
var PERMS = [
  ['see_all_orders', 'See everyone\'s orders', 'Otherwise they only see orders they entered.'],
  ['edit_all_orders', 'Edit / cancel anyone\'s orders', ''],
  ['delete_orders', 'Delete orders', 'Permanently removes orders (for test or wrong orders).'],
  ['download_pdf', 'Download order PDFs', 'Without this, reps can only send their order by email.'],
  ['export', 'Export for Fidelio & download many PDFs', ''],
  ['all_customers', 'See all customers', 'Otherwise "My customers" (their rep code) is shown first.'],
  ['manage_users', 'Approve / block users and set rep codes', ''],
  ['manage_settings', 'Change who receives order emails', '']
];
var ROLES = {
  rep: ['Rep', []],
  office: ['Office', ['see_all_orders', 'edit_all_orders', 'download_pdf', 'export', 'all_customers']],
  manager: ['Manager', ['see_all_orders', 'edit_all_orders', 'delete_orders', 'download_pdf', 'export', 'all_customers', 'manage_users', 'manage_settings']]
};
function roleOf(u) {
  if (u.is_admin) return 'admin';
  if (storesOf(u).length) return 'customer';
  var on = PERMS.map(function (p) { return p[0]; }).filter(function (k) { return u.perms && u.perms[k] === true; }).sort().join(',');
  for (var r in ROLES) if (ROLES[r][1].slice().sort().join(',') === on) return r;
  return 'custom';
}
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
  Promise.all([fetchAll('customers', 'name'), fetchAll('items', 'sort'), loadUsers()]).then(function (r) {
    CUSTS = r[0]; custById = {}; CUSTS.forEach(function (c) { custById[c.id] = c; });
    setItems(r[1]);
    loaded = true;
    return loadOrders();
  }).then(function () { return loadStock(); }).then(function () { restoreLocal(); render(); hideLoader(); startAutosave(); loadImages(); }).catch(function (e) { hideLoader(); app.textContent = ''; app.append(h('div', { class: 'banner bad' }, 'Could not load data: ' + errMsg(e))); });
}
function setItems(list) {
  ITEMS = list.slice().sort(function (a, b) { return (+a.sort || 0) - (+b.sort || 0); }); bySku = {}; bySkuU = {}; CATS = [];
  ITEMS.forEach(function (it) { bySku[it.code] = it; bySkuU[it.code.toUpperCase()] = it; if (it.active && it.category && CATS.indexOf(it.category) < 0) CATS.push(it.category); });
}
function reloadItems() { return fetchAll('items', 'sort').then(setItems); }
function loadUsers() {
  return sb.from('profiles').select('id,full_name,email,rep,is_admin').then(function (r) {
    USERS = {}; (r.data || []).forEach(function (u) { USERS[u.id] = u; });
  });
}
function loadOrders() {
  return sb.from('orders').select('*').order('created_at', { ascending: false }).limit(1000).then(function (r) {
    if (r.error) throw r.error;
    var me = session && session.user.id;
    DRAFTS = r.data.filter(function (o) { return o.status === 'draft' && o.user_id === me; });
    ORDERS = r.data.filter(function (o) { return o.status !== 'draft'; });
  });
}
var DRAFTS = [], draftId = null;
function toast(msg) {
  var t = document.getElementById('toast'); if (!t) { t = h('div', { id: 'toast' }); document.body.append(t); }
  t.textContent = msg; t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('show'); }, 2600);
}
function draftRec() {
  return { customer_id: clean(cust.id), customer_name: clean(cust.name), bill_to: clean(cust.bill || cust.id), delivery_date: delDate || null,
    po: clean(po) || null, notes: clean(notes) || null, lines: cartLines(), status: 'draft', updated_at: new Date().toISOString() };
}
function saveDraft(btn) {
  if (!cust) { info('Pick a customer first', 'A draft needs a customer. Choose the customer, then save the draft.'); return; }
  if (btn) btn.disabled = true;
  var rec = draftRec();
  var fn = draftId ? function () { return sb.from('orders').update(rec).eq('id', draftId).select().single(); }
    : function () { return sb.from('orders').insert(Object.assign({}, rec, { user_email: session.user.email })).select().single(); };
  saveWithRetry(fn).then(function (r) {
    if (btn) btn.disabled = false;
    if (r.error) { info('Draft not saved', 'Error ' + (r.error.code || '') + ': ' + errMsg(r.error)); return; }
    var nm = cust.name; resetOrder(); tab = 'new';
    loadOrders().then(render); render(); window.scrollTo(0, 0);
    toast('💾 Draft for ' + nm + ' saved. Open it any time from the Drafts tab.');
  });
}
function cancelMaking() {
  var wasEditing = !!editing;
  var title = editing ? 'Stop editing?' : draftId ? 'Close this draft?' : 'Cancel this order?';
  var msg = editing ? 'Your changes will not be saved. The order stays as it was.'
    : draftId ? 'Changes since your last "Save draft" will be lost. The saved draft stays in the Drafts tab.'
    : 'Everything you entered for this order will be discarded. This cannot be undone.';
  ask(title, msg, editing ? 'Yes, stop editing' : draftId ? 'Yes, close draft' : 'Yes, cancel it', function () { resetOrder(); if (wasEditing) tab = 'orders'; render(); window.scrollTo(0, 0); }, true);
}
function inProgress() { return !done && !editing && (cust || cartCount()); }
function leaveCurrent(go) {
  if (!inProgress()) { go(); return; }
  modal(h('div', {}, h('h3', {}, 'You have an order in progress'),
    h('p', {}, (cust ? cust.name : 'An order') + (cartCount() ? ' • ' + cartCount() + ' items' : '') + '. What should happen to it?'),
    h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:14px' },
      h('button', { class: 'btn sec', onclick: closeModal }, 'Go back to it'),
      h('button', { class: 'btn sec', style: 'color:var(--red2)', onclick: function () { closeModal(); resetOrder(); go(); } }, 'Discard it'),
      cust ? h('button', { class: 'btn', onclick: function (e) {
        e.target.disabled = true; var rec = draftRec();
        var fn = draftId ? function () { return sb.from('orders').update(rec).eq('id', draftId).select().single(); } : function () { return sb.from('orders').insert(Object.assign({}, rec, { user_email: session.user.email })).select().single(); };
        saveWithRetry(fn).then(function (r) { closeModal(); if (r.error) { info('Draft not saved', errMsg(r.error)); return; } toast('💾 Saved as a draft.'); resetOrder(); loadOrders().then(function () { go(); }); });
      } }, 'Save it as a draft') : null)));
}
function loadDraft(d) {
  resetOrder(); tab = 'new';
  cust = custById[d.customer_id] || { id: d.customer_id, bill: d.bill_to, name: d.customer_name, manual: true };
  delDate = d.delivery_date ? String(d.delivery_date).slice(0, 10) : ''; notes = d.notes || ''; po = d.po || '';
  (d.lines || []).forEach(function (l) { var it = itemFor(l.sku); if (it) { cart[it.code] = l.qty; umSel[it.code] = String(l.um).toUpperCase(); } });
  draftId = d.id; warned[d.customer_id + '|' + delDate] = true; step = delDate ? 2 : 1; render(); window.scrollTo(0, 0);
}
function deleteDraft(d) {
  ask('Delete this draft?', d.customer_name + ' • ' + (d.lines || []).length + ' lines', 'Delete draft', function () {
    sb.from('orders').delete().eq('id', d.id).then(function (r) { if (r.error) info('Could not delete', errMsg(r.error)); else { if (draftId === d.id) draftId = null; loadOrders().then(render); } });
  }, true);
}
function renderDrafts() {
  if (inProgress()) app.append(h('div', { class: 'banner warn' }, 'You have an order in progress' + (cust ? ' for ' + cust.name : '') + '. ', h('button', { class: 'btn sec sm', style: 'margin-left:6px', onclick: function () { tab = 'new'; render(); } }, 'Back to it')));
  var c = draftsCard();
  app.append(c || h('div', { class: 'card empty' }, 'No drafts. While entering an order, tap "💾 Save draft" to park it here and start another one.'));
}
function draftsCard() {
  if (!DRAFTS.length) return null;
  return h('div', { class: 'card', style: 'border-left:4px solid var(--blue)' }, h('h2', { style: 'font-size:17px' }, '💾 Your drafts (' + DRAFTS.length + ')'),
    DRAFTS.map(function (d) {
      return h('div', { class: 'row', style: 'padding:8px 0;border-top:1px solid var(--line)' },
        h('div', { class: 'sp' }, h('b', {}, d.customer_name), h('div', { class: 'note' }, (d.lines || []).length + ' lines' + (d.delivery_date ? ' • delivery ' + fmtDate(d.delivery_date) : ' • no date yet') + ' • saved ' + new Date(d.updated_at || d.created_at).toLocaleString())),
        h('button', { class: 'btn sm', onclick: function () { if (draftId === d.id && !done) { tab = 'new'; render(); return; } leaveCurrent(function () { var fresh = DRAFTS.filter(function (x) { return x.id === d.id; })[0] || d; loadDraft(fresh); }); } }, draftId === d.id ? 'Open (in progress)' : 'Continue'),
        h('button', { class: 'btn sec sm', onclick: function () { deleteDraft(d); } }, 'Delete'));
    }));
}
function shortWhen(t) { if (!t) return '?'; var d = new Date(t); return isNaN(d) ? '?' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
function whoName(o) { var u = USERS[o.user_id]; return (u && (u.full_name || u.email)) || o.user_email || '?'; }
function whoLabel(o) { var rep = o.rep || (USERS[o.user_id] && USERS[o.user_id].rep); return whoName(o) + (rep ? ' (' + rep + ')' : ''); }
function lineSortKey(l) { var it = itemFor(l.sku); return it && it.sort != null ? +it.sort : 1e12; }
function sortedLines(lines) { return (lines || []).map(function (l, i) { return [l, i]; }).sort(function (a, b) { return (lineSortKey(a[0]) - lineSortKey(b[0])) || (a[1] - b[1]); }).map(function (x) { return x[0]; }); }
function itemFor(sku) { return bySku[sku] || bySkuU[String(sku || '').toUpperCase()]; }

/* ---------- unfinished order kept in this browser ---------- */
var restored = false, lastSnap = null, autoTimer = null;
function lsKey() { return 'mod_draft_' + (session ? session.user.id : ''); }
function snapshot() {
  if (done || editing || !(cust || cartCount())) return '';
  return JSON.stringify({ cust: cust, delDate: delDate, po: po, notes: notes, cart: cart, umSel: umSel, step: step, draftId: draftId, addSeq: addSeq, seqN: seqN });
}
function restoreLocal() {
  var raw = null; try { raw = localStorage.getItem(lsKey()); } catch (e) {}
  if (!raw) return;
  try {
    var d = JSON.parse(raw); if (!d || !(d.cust || (d.cart && Object.keys(d.cart).length))) return;
    cust = d.cust && (custById[d.cust.id] || d.cust); delDate = d.delDate || ''; po = d.po || ''; notes = d.notes || '';
    cart = {}; Object.keys(d.cart || {}).forEach(function (k) { if (bySku[k] && d.cart[k] > 0) cart[k] = d.cart[k]; });
    umSel = d.umSel || {}; addSeq = d.addSeq || {}; seqN = d.seqN || 0; draftId = d.draftId || null;
    step = cust ? Math.min(Math.max(+d.step || 1, 1), delDate ? 3 : 1) : 1; tab = 'new'; restored = true;
    if (cust && delDate) warned[cust.id + '|' + delDate] = true;
  } catch (e) {}
}
function startAutosave() {
  lastSnap = snapshot();
  clearInterval(autoTimer);
  autoTimer = setInterval(function () {
    var s = snapshot(); if (s === lastSnap) return; lastSnap = s;
    try { if (s) localStorage.setItem(lsKey(), s); else localStorage.removeItem(lsKey()); } catch (e) {}
  }, 700);
}

/* ---------- nav ---------- */
function paintNav() {
  nav.textContent = '';
  (custUser() ? [['new', 'New order'], ['drafts', 'Drafts' + (DRAFTS.length ? ' (' + DRAFTS.length + ')' : '')], ['orders', 'Our orders'], ['catalog', 'Catalog']]
    : [['new', 'New order'], ['drafts', 'Drafts' + (DRAFTS.length ? ' (' + DRAFTS.length + ')' : '')], ['orders', perm('see_all_orders') ? 'All orders' : 'My orders'], ['customers', 'Customers'], ['catalog', 'Catalog']].concat(canAdminTab() ? [['admin', 'Admin']] : [])).forEach(function (t) {
    nav.append(h('button', { class: tab === t[0] ? 'on' : '', onclick: function () { tab = t[0]; if (t[0] === 'orders' || t[0] === 'drafts') loadOrders().then(render); render(); } }, t[1]));
  });
}
var lastView = '';
function render() {
  if (!profile || profile.status !== 'approved' || siteClosed) return;
  var view = tab + '|' + step + '|' + (done ? 'd' : '') + '|' + (tab === 'admin' ? adminTab : '');
  app.classList.toggle('anim', view !== lastView); lastView = view;
  soFarPaint = null; itemsRefresh = null;
  paintNav(); app.textContent = ''; document.getElementById('cartbar').style.display = 'none';
  if (!loaded) { app.append(h('div', { class: 'empty' }, 'Loading…')); return; }
  if (tab === 'new') renderNew(); else if (tab === 'orders') renderOrders(); else if (tab === 'catalog') renderCatalog(); else if (tab === 'drafts') renderDrafts(); else if (tab === 'customers' && !custUser()) renderCustomers(); else renderAdmin();
}

/* ---------- NEW ORDER ---------- */
function stepper() { return h('div', { class: 'steps' }, ['1 Customer', '2 Items', '3 Review'].map(function (t, i) { var n = i + 1; return h('div', { class: 'step' + (step === n ? ' on' : (step > n ? ' done' : '')) }, t); })); }
function cartCount() { return Object.keys(cart).filter(function (k) { return cart[k] > 0; }).length; }
function resetOrder() { restored = false; addSeq = {}; draftId = null; cart = {}; umSel = {}; cust = null; delDate = ''; notes = ''; po = ''; editing = null; step = 1; done = null; catSel = ''; q = ''; custQ = ''; }

function renderNew() {
  if (done) return renderDone();
  app.append(stepper());
  if (editing) app.append(h('div', { class: 'banner warn' }, 'Editing order ' + editing.so_number + '. Submit to save your changes.'));
  if (draftId && !editing) app.append(h('div', { class: 'banner ok' }, '💾 Working on a saved draft. Submit it when it\'s ready.'));
  if (cust || cartCount()) app.append(h('div', { class: 'row', style: 'justify-content:flex-end;margin:-4px 0 10px' },
    editing ? null : h('button', { class: 'btn sec sm', onclick: function (e) { saveDraft(e.target); } }, '💾 Save draft'),
    step === 1 ? h('button', { class: 'btn sec sm', style: 'color:var(--red2);border-color:#f3c4c8', onclick: cancelMaking }, editing ? '✕ Stop editing' : '✕ Cancel order') : null));
  if (restored && inProgress()) app.append(h('div', { class: 'banner ok' }, '↺ Your unfinished order was restored (' + (cust ? cust.name : 'no customer yet') + ', ' + cartCount() + ' items). ',
    h('button', { class: 'btn sec sm', style: 'margin-left:6px', onclick: function () { resetOrder(); render(); window.scrollTo(0, 0); } }, 'Discard it and start over')));
  if (step === 1 && !cust && !editing && DRAFTS.length) app.append(h('div', { class: 'banner ok' }, '💾 You have ' + DRAFTS.length + ' saved draft' + (DRAFTS.length === 1 ? '' : 's') + '. ', h('button', { class: 'btn sec sm', style: 'margin-left:6px', onclick: function () { tab = 'drafts'; render(); } }, 'Open Drafts')));
  if (step === 1) stepCustomer(); else if (step === 2) stepItems(); else stepReview();
}
function renderDone() {
  var o = done;
  app.append(h('div', { class: 'card big' }, h('div', { class: 'ck' }, '✓'), h('h2', {}, 'Order submitted'),
    h('p', {}, o.customer_name + ' • delivery ' + fmtDate(o.delivery_date)), h('p', { class: 'note' }, 'Order ' + o.so_number + ' • ' + o.lines.length + ' lines'),
    h('div', { class: 'row', style: 'justify-content:center;margin-top:12px' },
      canPdf() ? h('button', { class: 'btn', onclick: function () { downloadPdf([o]); } }, '⬇ Download PDF') : null,
      h('button', { class: 'btn ok', onclick: function (e) { emailOrder(o, e.target); } }, o.emailed_at ? '✉ Email again' : '✉ Send by email')),
    h('div', { class: 'row', style: 'justify-content:center;margin-top:10px' },
      h('button', { class: 'btn sec', onclick: function () { resetOrder(); render(); } }, 'Enter another order'),
      h('button', { class: 'btn sec', onclick: function () { resetOrder(); tab = 'orders'; render(); } }, perm('see_all_orders') ? 'See all orders' : 'See my orders'))));
}
function dateChips() {
  var out = [], d = new Date(); d.setHours(12);
  for (var i = 0; i < 9 && out.length < 6; i++) { var x = new Date(d.getTime() + i * 864e5); if (x.getDay() === 6) continue;
    var s = ymd(x), lab = i === 0 ? 'Today' : (i === 1 ? 'Tomorrow' : x.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }));
    out.push(h('button', { class: 'chip' + (delDate === s ? ' on' : ''), onclick: (function (v) { return function () { delDate = v; render(); }; })(s) }, lab)); }
  return out;
}
function upcomingFor(id) {
  var t = todayStr();
  return ORDERS.filter(function (o) { return o.customer_id === id && o.status !== 'cancelled' && String(o.delivery_date) >= t && (!editing || o.id !== editing.id); });
}
function checkExisting(cb) {
  var key = cust.id + '|' + delDate, list = upcomingFor(cust.id);
  if (editing || warned[key] || !list.length) { cb(); return; }
  modal(h('div', {}, h('h3', {}, 'This customer already has an order'),
    h('p', { class: 'note' }, cust.name + ' already has ' + (list.length === 1 ? 'an order' : list.length + ' orders') + ' coming up:'),
    list.map(function (o) {
      return h('div', { class: 'card', style: 'padding:10px 12px;margin-bottom:8px;box-shadow:none' },
        h('b', {}, o.so_number), ' • delivery ', h('b', {}, fmtDate(o.delivery_date)),
        h('div', { class: 'note' }, o.lines.length + ' lines • by ' + whoLabel(o) + ' • ' + new Date(o.created_at).toLocaleString() + ' • ' + (o.status === 'exported' ? 'exported' : 'not exported') + (o.po ? ' • PO ' + o.po : '')));
    }),
    h('p', {}, 'Do you want to enter another order?'),
    h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:10px' },
      h('button', { class: 'btn sec', onclick: closeModal }, 'No, go back'),
      h('button', { class: 'btn', onclick: function () { warned[key] = true; closeModal(); cb(); } }, 'Yes, enter another order'))));
}
var firstCust = null;
function stepCustomer() {
  if (custUser() && !cust && storesOf(profile).length === 1) { var sid = storesOf(profile)[0]; cust = custById[sid] || { id: sid, bill: sid, name: sid }; }
  var card = h('div', { class: 'card' }, h('h2', {}, custUser() ? (storesOf(profile).length > 1 && !cust ? 'Which store is this order for?' : 'Your order') : 'Who is this order for?'));
  if (cust) {
    card.append(h('div', { class: 'cust', style: 'cursor:default;background:var(--sel);border-color:#7fb2e3' }, h('b', {}, cust.name), h('span', {}, [cust.id, cust.addr, cust.prov, cust.phone].filter(Boolean).join(' • '))),
      (custUser() && storesOf(profile).length < 2) ? '' : h('button', { class: 'btn sec sm', onclick: function () { cust = null; render(); } }, custUser() ? 'Change store' : 'Change customer'));
    card.append(h('label', { class: 'l' }, 'Delivery date'), h('div', { class: 'chips' }, dateChips()),
      h('input', { type: 'date', value: delDate, min: todayStr(), onchange: function (e) { delDate = e.target.value; render(); } }));
    card.append(h('label', { class: 'l' }, 'Customer PO # (optional)'), h('input', { type: 'text', value: po, maxlength: '30', placeholder: 'e.g. PO 12345', oninput: function (e) { po = e.target.value; } }));
    card.append(h('label', { class: 'l' }, 'Notes for the warehouse (optional)'), h('textarea', { rows: '2', placeholder: 'e.g. deliver before 8am', oninput: function (e) { notes = e.target.value; } }, notes));
    var last = ORDERS.filter(function (o) { return o.customer_id === cust.id && o.status !== 'cancelled' && (!editing || o.id !== editing.id); })[0];
    if (last) card.append(h('div', { class: 'banner ok', style: 'margin-top:14px' }, 'Last order: ' + fmtDate(last.delivery_date) + ' • ' + last.lines.length + ' lines. ',
      h('button', { class: 'btn sm sec', style: 'margin-left:6px', disabled: !delDate, onclick: function () { checkExisting(function () { cart = {}; umSel = {}; var skipped = 0; last.lines.forEach(function (l) { var it = itemFor(l.sku), um = String(l.um).toUpperCase(); if (!it) return; if (unitOpts(it).indexOf(um) < 0) { skipped++; return; } cart[it.code] = l.qty; umSel[it.code] = um; }); step = 2; render(); if (skipped) toast(skipped + ' line' + (skipped === 1 ? ' was' : 's were') + ' ordered by unit last time and left out. Add them again by the case.'); }); } }, delDate ? 'Repeat last order' : 'Pick a date to repeat')));
    card.append(h('div', { class: 'row', style: 'margin-top:16px;justify-content:flex-end' }, h('button', { class: 'btn', disabled: !delDate, onclick: function () { checkExisting(function () { step = 2; render(); }); } }, delDate ? 'Continue to items →' : 'Pick a delivery date')));
  } else {
    var list = h('div', {});
    card.append(h('input', { type: 'search', id: 'custq', placeholder: 'Search customer name, code or city… (Enter picks the first)', value: custQ,
      oninput: function (e) { custQ = e.target.value; fillCust(list); },
      onkeydown: function (e) { if (e.key === 'Enter' && firstCust) { e.preventDefault(); cust = firstCust; render(); } } }));
    if (profile.rep && !seesAll()) card.append(h('div', { class: 'chips' }, h('button', { class: 'chip' + (mineOnly ? ' on' : ''), onclick: function () { mineOnly = true; render(); } }, 'My customers (' + profile.rep + ')'), h('button', { class: 'chip' + (!mineOnly ? ' on' : ''), onclick: function () { mineOnly = false; render(); } }, 'All customers')));
    card.append(h('div', { style: 'margin-top:8px' }, list)); fillCust(list);
    if (!custUser()) card.append(h('div', { style: 'margin-top:10px' }, h('button', { class: 'btn sec sm', onclick: newCustModal }, '+ Customer not in the list')));
  }
  app.append(card);
  if (!cust) setTimeout(function () { var i = document.getElementById('custq'); if (i && window.innerWidth > 700) i.focus(); }, 50);
}
function fillCust(list) {
  list.textContent = ''; firstCust = null; var t = custQ.trim().toLowerCase(), n = 0, mine = mineOnly && profile.rep && !seesAll();
  CUSTS.forEach(function (c) {
    if (n >= 300) return;
    if (mine && c.rep !== profile.rep) return;
    if (t && t.split(/\s+/).some(function (w) { return (c.name + ' ' + c.id + ' ' + (c.addr || '') + ' ' + (c.prov || '')).toLowerCase().indexOf(w) < 0; })) return;
    if (!firstCust) firstCust = c;
    n++; list.append(h('button', { class: 'cust', onclick: function () { cust = c; render(); } }, h('b', {}, c.name), h('span', {}, [c.id, c.addr, c.prov, c.rep ? 'rep ' + c.rep : ''].filter(Boolean).join(' • '))));
  });
  if (!n) list.append(h('div', { class: 'empty' }, t ? 'No match. Try fewer letters' + (mine ? ', or tap "All customers".' : '.') : 'No customers.'));
}
function newCustModal() {
  var code = h('input', { type: 'text', maxlength: '25', placeholder: 'Fidelio customer code' }), name = h('input', { type: 'text', placeholder: 'Customer name' });
  modal(h('div', {}, h('h3', {}, 'Customer not in the list'), h('p', { class: 'note' }, 'Enter the exact Fidelio customer code, otherwise the Fidelio import will reject this order.'),
    h('label', { class: 'l' }, 'Fidelio customer code'), code, h('label', { class: 'l' }, 'Name'), name,
    h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:14px' }, h('button', { class: 'btn sec', onclick: closeModal }, 'Cancel'),
      h('button', { class: 'btn', onclick: function () { var c = clean(code.value), n = clean(name.value); if (!c || !n) return; cust = { id: c, bill: c, name: n, addr: '', phone: '', manual: true }; closeModal(); render(); } }, 'Use this customer'))));
}
function usualFor(id) {
  var m = {}; ORDERS.forEach(function (o) { if (o.customer_id === id && o.status !== 'cancelled') o.lines.forEach(function (l) { var it = itemFor(l.sku); if (it) m[it.code] = (m[it.code] || 0) + 1; }); });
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
function noteTag(it) { return it && it.note ? h('span', { class: 'inote' }, '⚠ ' + it.note) : null; }
function quickAdd(refresh) {
  var picked = null, matches = [], hi = 0;
  var inp = h('input', { type: 'text', id: 'qa', autocomplete: 'off', placeholder: 'Type an item code or name, then press Enter' });
  var list = h('div', { class: 'qalist' });
  var qname = h('b', { class: 'sp', style: 'min-width:160px' });
  var qty = h('input', { type: 'number', inputmode: 'numeric', min: '1', placeholder: 'Qty', class: 'qaqty' });
  var us = h('select', { class: 'umsel', 'aria-label': 'unit', style: 'width:auto;min-width:80px' });
  var addBtn = h('button', { class: 'btn sm', type: 'button' }, 'Add');
  var qrow = h('div', { class: 'row', style: 'display:none;margin-top:8px' }, qname, qty, us, addBtn);
  var msg = h('div', { class: 'note', style: 'margin-top:6px;min-height:18px' });
  function paint() {
    list.textContent = '';
    matches.forEach(function (it, i) {
      list.append(h('button', { type: 'button', class: 'qaopt' + (i === hi ? ' on' : ''), onmousedown: function (e) { e.preventDefault(); choose(it); } },
        thumb(it, 'sm'), h('b', {}, it.code), ' – ', it.name, ' ', stockTag(it), h('span', { class: 'note' }, it.pack ? '  ' + it.pack : ''), it.note ? h('span', { class: 'inote' }, ' ⚠ ' + it.note) : null));
    });
  }
  function choose(it, sure) {
    if (!sure && cart[it.code] > 0) {
      matches = []; list.textContent = ''; inp.value = '';
      modal(h('div', {}, h('h3', {}, 'Already on this order'),
        h('p', {}, it.name + ' (' + it.code + ') is already on this order: ' + cart[it.code] + ' ' + unitLabel(it, unitOf(it.code)) + '.'), h('p', {}, 'Do you want to add more?'),
        h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:12px' },
          h('button', { class: 'btn sec', onclick: function () { closeModal(); inp.focus(); } }, 'No, go back'),
          h('button', { class: 'btn', onclick: function () { closeModal(); choose(it, true); } }, 'Yes, add more'))));
      return;
    }
    picked = it; matches = []; list.textContent = ''; inp.value = ''; msg.textContent = '';
    qname.textContent = it.code + ' – ' + it.name + (it.note ? '  ⚠ ' + it.note : '');
    us.textContent = ''; unitOpts(it).forEach(function (u) { us.append(h('option', { value: u, selected: unitOf(it.code) === u }, unitLabel(it, u))); });
    us.disabled = unitOpts(it).length === 1;
    qty.value = '1'; qrow.style.display = 'flex'; qty.focus(); qty.select();
  }
  function cancel() { picked = null; qrow.style.display = 'none'; inp.focus(); }
  function add() {
    if (!picked) return;
    var v = Math.floor(+qty.value || 0);
    if (v < 1) { msg.textContent = 'Enter a quantity of 1 or more.'; qty.focus(); return; }
    var sku = picked.code; umSel[sku] = us.value; setQty(sku, (cart[sku] || 0) + v);
    msg.textContent = '✓ Added ' + v + ' x ' + picked.name + ' (' + unitLabel(picked, us.value) + '). Total on order: ' + cart[sku] + ' • ' + cartCount() + ' items in the order.';
    picked = null; qrow.style.display = 'none'; if (refresh) refresh(); inp.focus();
  }
  inp.addEventListener('input', function () { matches = quickMatches(inp.value); hi = 0; paint(); });
  inp.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (matches.length) { hi = (hi + 1) % matches.length; paint(); } }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (matches.length) { hi = (hi - 1 + matches.length) % matches.length; paint(); } }
    else if (e.key === 'Enter') { e.preventDefault(); if (matches.length) choose(matches[hi]); else if (inp.value.trim()) { var bad = inp.value.trim();
      modal(h('div', {}, h('h3', {}, 'Item not found'), h('p', {}, 'There is no product with the code or name "' + bad + '". Check the code and try again.'),
        h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:12px' }, h('button', { class: 'btn', onclick: function () { closeModal(); inp.focus(); inp.select(); } }, 'OK')))); } }
    else if (e.key === 'Escape') { inp.value = ''; matches = []; list.textContent = ''; }
  });
  qty.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } else if (e.key === 'Escape') { e.preventDefault(); cancel(); } });
  us.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  addBtn.onclick = add;
  var sfHead = h('div', { class: 'row', style: 'margin-bottom:4px' }, h('b', { class: 'sp' }, 'Order so far'), h('span', { class: 'note' }));
  var sfList = h('div', { class: 'sflist' }), sf = h('div', { class: 'sofar' }, sfHead, sfList);
  soFarPaint = function () {
    var keys = Object.keys(cart).filter(function (k) { return cart[k] > 0; }).sort(function (a, b) { return (addSeq[b] || 0) - (addSeq[a] || 0); });
    var tq = keys.reduce(function (a, k) { return a + cart[k]; }, 0);
    sfHead.lastChild.textContent = keys.length + ' item' + (keys.length === 1 ? '' : 's') + ' • ' + tq + ' total quantity';
    sfList.textContent = '';
    if (!keys.length) { sfList.append(h('div', { class: 'note', style: 'padding:6px 2px' }, 'Nothing added yet.')); return; }
    keys.forEach(function (k, i) {
      var it = bySku[k] || { name: k };
      sfList.append(h('div', { class: 'sfrow' + (i === 0 ? ' newest' : '') }, h('b', { class: 'sfq' }, cart[k]), h('span', { class: 'sfu' }, unitOf(k)),
        h('span', { class: 'sp' }, it.name, h('small', { class: 'note' }, '  ' + k), ' ', stockTag(it)),
        h('button', { class: 'sfx', title: 'Remove', onclick: function () { setQty(k, 0); if (itemsRefresh) itemsRefresh(); } }, '✕')));
    });
  };
  soFarPaint();
  return h('div', { class: 'card quick' }, h('div', { class: 'note', style: 'margin-bottom:6px' }, '⚡ Quick add: code or name → Enter → quantity (1 is filled in) → Enter. Esc cancels.'), inp, list, qrow, msg, sf);
}
function stepItems() {
  var usual = usualFor(cust.id);
  if (!catSel) catSel = usual.length ? '__usual' : CATS[0];
  app.append(h('div', { class: 'card', style: 'padding:10px 14px' }, h('div', { class: 'row' }, h('div', { class: 'sp' }, h('b', {}, cust.name), h('div', { class: 'note' }, 'Delivery ' + fmtDate(delDate))), h('button', { class: 'btn sec sm', onclick: function () { step = 1; render(); } }, '← Change'), h('button', { class: 'btn sec sm', style: 'color:var(--red2);border-color:#f3c4c8', onclick: cancelMaking }, editing ? '✕ Stop editing' : '✕ Cancel order'))));
  var list = h('div', {});
  app.append(quickAdd(function () { fillItems(list, usual); }));
  var search = h('input', { type: 'search', placeholder: '🔍 Search all products (name or code)…', value: q, oninput: function (e) { q = e.target.value; fillItems(list, usual); } });
  var bar = h('div', { class: 'catbar' }), side = h('div', { class: 'catside' });
  var counts = {}; ITEMS.forEach(function (it) { if (it.active) counts[it.category] = (counts[it.category] || 0) + 1; });
  function pick(k) { catSel = k; q = ''; render(); }
  function chip(k, label) { return h('button', { class: 'chip' + (catSel === k && !q ? ' on' : ''), onclick: function () { pick(k); } }, label); }
  function srow(k, label, n) { return h('button', { class: 'catrow' + (catSel === k && !q ? ' on' : ''), onclick: function () { pick(k); } }, h('span', {}, label), n != null ? h('small', {}, n) : null); }
  var all = ITEMS.filter(function (it) { return it.active; }).length;
  if (usual.length) { bar.append(chip('__usual', '★ Usual')); side.append(srow('__usual', '★ Usual', usual.length)); }
  if (cartCount()) { bar.append(chip('__cart', 'In order (' + cartCount() + ')')); side.append(srow('__cart', 'In order', cartCount())); }
  bar.append(chip('__all', 'All items')); side.append(srow('__all', 'All items', all));
  CATS.forEach(function (c) { bar.append(chip(c, c)); side.append(srow(c, c, counts[c] || 0)); });
  itemsRefresh = function () { fillItems(list, usual); };
  app.append(h('div', { class: 'itemsgrid' }, side, h('div', { class: 'itemsmain' }, h('div', { class: 'sticky' }, search, bar), list)));
  fillItems(list, usual); updateCartBar();
  setTimeout(function () { var on = side.querySelector('.catrow.on'); if (on && on.scrollIntoView) { var top = on.offsetTop - side.clientHeight / 2; side.scrollTop = Math.max(0, top); } }, 0);
  if (window.innerWidth > 700) setTimeout(function () { var a = document.activeElement; if (!(a && a.matches && a.matches('input,textarea,select'))) { var qa = document.getElementById('qa'); if (qa) qa.focus(); } }, 50);
}
function fillItems(list, usual) {
  list.textContent = ''; var t = q.trim().toLowerCase(), arr;
  if (t) { var words = t.split(/\s+/); arr = ITEMS.filter(function (it) { if (!it.active) return false; var s = (it.name + ' ' + it.code + ' ' + (it.category || '')).toLowerCase(); return words.every(function (w) { return s.indexOf(w) >= 0; }); }); }
  else if (catSel === '__usual') arr = usual.map(function (s) { return bySku[s]; });
  else if (catSel === '__cart') arr = Object.keys(cart).filter(function (k) { return cart[k] > 0; }).map(function (s) { return bySku[s]; }).filter(Boolean);
  else if (catSel === '__all') arr = ITEMS.filter(function (it) { return it.active; });
  else arr = ITEMS.filter(function (it) { return it.active && it.category === catSel; });
  if (!arr.length) list.append(h('div', { class: 'empty' }, t ? 'No product matches "' + q + '".' : 'Nothing here.'));
  arr.slice(0, 600).forEach(function (it) { list.append(itemRow(it)); });
  if (arr.length > 600) list.append(h('div', { class: 'empty' }, 'Showing the first 600 of ' + arr.length + '. Search or pick a category to narrow it down.'));
}
var addSeq = {}, seqN = 0, itemsRefresh = null, soFarPaint = null;
function setQty(sku, v) { v = Math.max(0, Math.min(9999, Math.floor(+v || 0))); if (v) { if (!cart[sku]) addSeq[sku] = ++seqN; cart[sku] = v; } else { delete cart[sku]; delete addSeq[sku]; } updateCartBar(); if (soFarPaint) soFarPaint(); }
function unitPicker(it, after) {
  var opts = unitOpts(it);
  if (opts.length < 2) return h('span', { class: 'umfix' }, unitLabel(it, opts[0]));
  return h('select', { class: 'umsel', 'aria-label': 'unit', onchange: function (e) { umSel[it.code] = e.target.value; if (soFarPaint) soFarPaint(); if (after) after(); } },
    opts.map(function (u) { return h('option', { value: u, selected: unitOf(it.code) === u }, unitLabel(it, u)); }));
}
/* ---------- product pictures (product-images-1..4.json next to index.html) ---------- */
var IMGS = {}, imgsLoaded = false;
function loadImages() {
  if (imgsLoaded) return; imgsLoaded = true;
  [1, 2, 3, 4].forEach(function (n) {
    fetch('product-images-' + n + '.json?v=' + APP_VERSION).then(function (r) { return r.ok ? r.json() : {}; }).then(function (m) {
      Object.keys(m || {}).forEach(function (k) { if (/^data:image\/(jpeg|png|webp);base64,/.test(m[k])) IMGS[k.toUpperCase()] = m[k]; });
      var a = document.activeElement, typing = a && a.matches && a.matches('input,textarea,select');
      if (itemsRefresh) itemsRefresh(); else if (tab === 'catalog' && !typing) render();
    }).catch(function () {});
  });
}
var STOCK = { t: null, s: {} };
function loadStock() { return sb.from('settings').select('value').eq('key', 'stock').maybeSingle().then(function (r) { var v = r && r.data && r.data.value; if (v && v.s) STOCK = { t: v.t || null, s: v.s }; }, function () {}); }
function showStock() { return !custUser() && STOCK.t; }
function stockOf(it) { var x = it && (STOCK.s[it.code] || STOCK.s[String(it.code).toUpperCase()]); return x ? { um: String(x[0] || '').toUpperCase(), q: +x[1] } : null; }
function fmtQty(n) { return (Math.round(n * 100) / 100).toString(); }
function stockTag(it, big) {
  if (!showStock()) return null; var x = stockOf(it);
  if (!x) return h('span', { class: 'stk none' }, 'Stock: –');
  return h('span', { class: 'stk ' + (x.q > 0 ? 'ok' : 'out') + (big ? ' big' : '') }, (x.q > 0 ? 'In stock: ' : 'Out of stock: ') + fmtQty(x.q) + ' ' + x.um);
}
function stockWhen() { return STOCK.t ? new Date(STOCK.t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''; }
function imgOf(it) { return it && IMGS[String(it.code).toUpperCase()]; }
function thumb(it, cls) {
  var src = imgOf(it);
  return h('div', { class: 'thumb' + (cls ? ' ' + cls : '') + (src ? '' : ' none'), onclick: function (e) { e.stopPropagation(); itemInfo(it); } },
    src ? h('img', { src: src, alt: '', loading: 'lazy' }) : h('span', {}, '📦'));
}
function itemInfo(it) {
  var rows = [['Item code', it.code], ['Category', it.category || '-'], ['Pack size', it.pack || '-'],
    ['Units', unitOpts(it).map(function (u) { return unitLabel(it, u) + (u === defUnit(it) ? ' (default)' : ''); }).join('  •  ')], ['Unit UPC', it.unit_upc || '-'], ['Case UPC', it.case_upc || '-']];
  if (showStock()) { var sx = stockOf(it); rows.push(['Stock', sx ? fmtQty(sx.q) + ' ' + sx.um + ' available (as of ' + stockWhen() + ')' : 'Not in the stock list (as of ' + stockWhen() + ')']); }
  modal(h('div', {}, imgOf(it) ? h('div', { class: 'bigpic' }, h('img', { src: imgOf(it), alt: it.name })) : null, h('h3', { style: 'margin-bottom:10px' }, it.name),
    h('table', {}, rows.map(function (r) { return h('tr', {}, h('td', { style: 'color:var(--mut);width:92px;vertical-align:top' }, r[0]), h('td', { style: 'font-weight:600;word-break:break-word' }, r[1])); })),
    it.note ? h('div', { class: 'banner bad', style: 'margin-top:10px' }, '⚠ ' + it.note) : null,
    h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:12px' }, h('button', { class: 'btn', onclick: closeModal }, 'Close'))));
}
function itemRow(it) {
  var sku = it.code, inp = h('input', { type: 'number', inputmode: 'numeric', min: '0', value: cart[sku] || '', placeholder: '0' }), row;
  function sync() { row.className = 'item' + (cart[sku] ? ' has' : ''); inp.value = cart[sku] || ''; inp.classList.remove('bump'); void inp.offsetWidth; inp.classList.add('bump'); }
  inp.addEventListener('input', function () { setQty(sku, inp.value); row.className = 'item' + (cart[sku] ? ' has' : ''); });
  inp.addEventListener('focus', function () { inp.select(); });
  row = h('div', { class: 'item' + (cart[sku] ? ' has' : '') }, thumb(it),
    h('div', { class: 'nm', title: 'Tap for details', onclick: function () { itemInfo(it); } }, h('b', {}, it.name), h('span', {}, [sku, it.pack].filter(Boolean).join(' • ')), stockTag(it), noteTag(it)),
    h('div', { class: 'qty' }, h('button', { 'aria-label': 'less', onclick: function () { setQty(sku, (cart[sku] || 0) - 1); sync(); } }, '−'), inp,
      h('button', { 'aria-label': 'more', onclick: function () { setQty(sku, (cart[sku] || 0) + 1); sync(); } }, '+'),
      h('div', { class: 'stp' }, h('button', { type: 'button', 'aria-label': 'more', onclick: function () { setQty(sku, (cart[sku] || 0) + 1); sync(); } }, '▲'),
        h('button', { type: 'button', 'aria-label': 'less', onclick: function () { setQty(sku, (cart[sku] || 0) - 1); sync(); } }, '▼')), unitPicker(it)));
  return row;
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
  return sortedLines(Object.keys(cart).filter(function (k) { return cart[k] > 0; }).map(function (s) {
    var it = bySku[s] || {}; return { sku: clean(s), name: clean(it.name || s), um: clean(unitOf(s)), qty: Math.max(1, Math.floor(+cart[s] || 0)), pack: clean(it.pack || '') };
  }));
}
function stepReview() {
  var lines = cartLines();
  var c = h('div', { class: 'card' }, h('h2', {}, 'Review order'),
    h('div', { class: 'row' }, h('div', { class: 'sp' }, h('b', {}, cust.name), h('div', { class: 'note' }, cust.id + ' • delivery ' + fmtDate(delDate) + (po ? ' • ' + po : ''))), h('button', { class: 'btn sec sm', onclick: function () { step = 1; render(); } }, 'Edit details')));
  if (notes) c.append(h('div', { class: 'banner warn', style: 'margin-top:10px' }, 'Note: ' + notes));
  var tb = h('table', { style: 'margin-top:10px' }, h('tr', {}, h('th', {}, 'Product'), h('th', { style: 'text-align:right' }, 'Qty'), h('th', {})));
  lines.forEach(function (l) {
    var it = bySku[l.sku];
    var inp = h('input', { type: 'number', inputmode: 'numeric', min: '0', value: l.qty, style: 'width:70px;padding:7px;text-align:center', onchange: function (e) { setQty(l.sku, e.target.value); render(); } });
    tb.append(h('tr', {}, h('td', {}, h('b', {}, l.name), h('div', { class: 'note' }, [l.sku, packFor(l.pack, l.um)].filter(Boolean).join(' • ')), stockTag(it), noteTag(it)), h('td', { class: 'n' }, inp, ' ', it ? unitPicker(it, render) : l.um),
      h('td', {}, h('button', { class: 'btn sec sm', 'aria-label': 'remove', onclick: function () { setQty(l.sku, 0); render(); } }, '✕'))));
  });
  c.append(tb);
  c.append(h('div', { class: 'row', style: 'margin-top:16px;justify-content:space-between' }, h('button', { class: 'btn sec', onclick: function () { step = 2; render(); } }, '← Add more items'),
    h('div', { class: 'sp' }), h('button', { class: 'btn sec', style: 'color:var(--red2);border-color:#f3c4c8', onclick: cancelMaking }, editing ? '✕ Stop editing' : '✕ Cancel order'),
    h('button', { class: 'btn ok', id: 'submitbtn', disabled: !lines.length, onclick: submitOrder }, editing ? 'Save changes' : 'Submit order')));
  app.append(c);
}
function saveWithRetry(fn) {
  return fn().then(function (r) {
    if (!r.error) return r;
    return new Promise(function (res) { setTimeout(res, 1500); }).then(fn);
  });
}
function submitOrder() {
  var lines = cartLines(); if (!lines.length || !cust || !delDate) return;
  var dup = ORDERS.filter(function (o) { return o.customer_id === cust.id && String(o.delivery_date) === delDate && o.status !== 'cancelled' && (!editing || o.id !== editing.id); });
  function go() {
    var btn = document.getElementById('submitbtn'); if (btn) btn.disabled = true;
    var now = new Date().toISOString();
    var rec = { customer_id: clean(cust.id), customer_name: clean(cust.name), bill_to: clean(cust.bill || cust.id), delivery_date: delDate, po: clean(po) || null, notes: clean(notes) || null, lines: lines, updated_at: now };
    if (editing) rec.edited_at = now;
    if (draftId && !editing) { rec.status = 'new'; rec.created_at = now; }
    var fn = editing ? function () { return sb.from('orders').update(rec).eq('id', editing.id).select().single(); }
      : draftId ? function () { return sb.from('orders').update(rec).eq('id', draftId).select().single(); }
      : function () { return sb.from('orders').insert(Object.assign({}, rec, { user_email: session.user.email })).select().single(); };
    saveWithRetry(fn).then(function (r) {
      if (r.error) { if (btn) btn.disabled = false; info('Could not save', 'The order was NOT saved.\n\nError ' + (r.error.code || '') + ': ' + errMsg(r.error) + '\n\nCheck your connection and try again.'); return; }
      done = r.data; editing = null; draftId = null; cart = {}; umSel = {};
      loadOrders().then(render); render(); window.scrollTo(0, 0);
    });
  }
  if (dup.length) ask('Possible duplicate', cust.name + ' already has an order for ' + fmtDate(delDate) + ' (' + dup[0].so_number + '). Submit this one as well?', 'Submit anyway', go); else go();
}

/* ---------- ORDERS ---------- */
function pdfState(o) { if (!o.pdf_at) return 'none'; if (o.edited_at && o.edited_at > o.pdf_at) return 'old'; return 'ok'; }
function orderText(o) {
  return [o.customer_name, o.customer_id, o.so_number, o.po, o.rep, whoName(o), o.delivery_date, fmtDate(o.delivery_date), o.status]
    .concat(o.lines.map(function (l) { return l.sku + ' ' + l.name; })).join(' ').toLowerCase();
}
function visibleOrders() {
  var t = oFilter.q.trim().toLowerCase(), words = t ? t.split(/\s+/) : [];
  var list = ORDERS.filter(function (o) {
    var st = oFilter.status;
    if (st === 'open' && o.status === 'cancelled') return false;
    if (st === 'nopdf' && (o.status === 'cancelled' || pdfState(o) === 'ok')) return false;
    if (st === 'pdf' && (o.status === 'cancelled' || pdfState(o) !== 'ok')) return false;
    if (st === 'new' && o.status !== 'new') return false;
    if (st === 'cancelled' && o.status !== 'cancelled') return false;
    if (oFilter.from && String(o.delivery_date) < oFilter.from) return false;
    if (oFilter.mine && o.user_id !== session.user.id) return false;
    if (oFilter.who && o.user_id !== oFilter.who) return false;
    if (words.length) { var s = orderText(o); if (!words.every(function (w) { return s.indexOf(w) >= 0; })) return false; }
    return true;
  });
  var srt = oFilter.sort;
  list.sort(function (a, b) {
    if (srt === 'az') return a.customer_name.localeCompare(b.customer_name);
    if (srt === 'za') return b.customer_name.localeCompare(a.customer_name);
    if (srt === 'new') return a.created_at < b.created_at ? 1 : -1;
    if (srt === 'old') return a.created_at < b.created_at ? -1 : 1;
    return String(a.delivery_date) < String(b.delivery_date) ? -1 : String(a.delivery_date) > String(b.delivery_date) ? 1 : (a.created_at < b.created_at ? -1 : 1);
  });
  return list;
}
function renderOrders() {
  var list = visibleOrders();
  var sel = list.filter(function (o) { return oSel[o.id] && o.status !== 'cancelled'; }), selAny = list.filter(function (o) { return oSel[o.id]; });
  var search = h('input', { type: 'search', placeholder: '🔍 Search customer, order #, PO, rep, person, date or item…', value: oFilter.q,
    oninput: function (e) { oFilter.q = e.target.value; clearTimeout(window.__oq); window.__oq = setTimeout(function () { render(); var s = document.getElementById('oq'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }, 250); } });
  search.id = 'oq';
  function sel_(label, key, opts) { return h('div', { style: 'min-width:150px;flex:1' }, h('label', { class: 'l', style: 'margin:0 0 4px' }, label), h('select', { onchange: function (e) { oFilter[key] = e.target.value; render(); } }, opts.map(function (x) { return h('option', { value: x[0], selected: oFilter[key] === x[0] }, x[1]); }))); }
  var people = {}; ORDERS.forEach(function (o) { people[o.user_id] = whoLabel(o); });
  app.append(h('div', { class: 'card' }, search,
    h('div', { class: 'row', style: 'margin-top:8px;align-items:flex-end' },
      h('div', { style: 'min-width:150px;flex:1' }, h('label', { class: 'l', style: 'margin:0 0 4px' }, 'Delivery from'), h('input', { type: 'date', value: oFilter.from, onchange: function (e) { oFilter.from = e.target.value; render(); } })),
      sel_('Show', 'status', [['open', 'All active'], ['nopdf', 'PDF not downloaded yet'], ['pdf', 'PDF already downloaded'], ['new', 'Not yet exported'], ['cancelled', 'Cancelled'], ['all', 'Everything']]),
      sel_('Sort by', 'sort', [['date', 'Delivery date'], ['az', 'Customer A→Z'], ['za', 'Customer Z→A'], ['new', 'Order # high→low (last entered on top)'], ['old', 'Order # low→high (first entered on top)']]),
      perm('see_all_orders') ? sel_('Entered by', 'who', [['', 'Everyone']].concat(Object.keys(people).map(function (k) { return [k, people[k]]; }).sort(function (a, b) { return a[1].localeCompare(b[1]); }))) : null,
      perm('see_all_orders') ? h('label', { style: 'display:flex;gap:8px;align-items:center;padding-bottom:10px' }, h('input', { type: 'checkbox', checked: oFilter.mine, onchange: function (e) { oFilter.mine = e.target.checked; render(); } }), 'Only mine') : null)));
  var noPdf = list.filter(function (o) { return o.status !== 'cancelled' && pdfState(o) !== 'ok'; }).length;
  app.append(h('div', { class: 'row', style: 'margin-bottom:10px' },
    h('b', { class: 'sp' }, list.length + ' order' + (list.length === 1 ? '' : 's') + ' · ' + noPdf + ' without PDF' + (canSelect() ? ' · ' + selAny.length + ' selected' : '')),
    h('button', { class: 'btn sec sm', onclick: function () { loadOrders().then(render); } }, '↻ Refresh'),
    h('button', { class: 'btn sec sm', onclick: function () { showTotals = !showTotals; render(); } }, showTotals ? 'Hide totals' : 'Totals by item')));
  if (canSelect()) app.append(h('div', { class: 'row', style: 'margin-bottom:10px' },
    h('button', { class: 'btn sec sm', onclick: function () { list.forEach(function (o) { oSel[o.id] = true; }); render(); } }, 'Select all shown'),
    h('button', { class: 'btn sec sm', onclick: function () { list.forEach(function (o) { if (o.status === 'new') oSel[o.id] = true; }); render(); } }, 'Select all new'),
    h('button', { class: 'btn sec sm', onclick: function () { list.forEach(function (o) { if (o.status !== 'cancelled' && pdfState(o) !== 'ok') oSel[o.id] = true; }); render(); } }, 'Select no-PDF'),
    h('button', { class: 'btn sec sm', onclick: function () { oSel = {}; render(); } }, 'Clear'),
    h('div', { class: 'sp' }),
    perm('export') ? h('button', { class: 'btn sm', disabled: !sel.length, onclick: function () { downloadPdf(sel); } }, '⬇ PDFs (' + sel.length + ')') : null,
    perm('export') ? h('button', { class: 'btn sm', disabled: !sel.length, onclick: function () { exportOrders(sel); } }, '⬇ Export for Fidelio') : null,
    perm('delete_orders') ? h('button', { class: 'btn bad sm', disabled: !selAny.length, onclick: function () { deleteOrders(selAny); } }, '🗑 Delete (' + selAny.length + ')') : null));
  if (showTotals) app.append(totalsCard(sel.length ? sel : list.filter(function (o) { return o.status !== 'cancelled'; })));
  if (!list.length) { app.append(h('div', { class: 'empty' }, 'No orders here.')); return; }
  var lastD = null;
  list.forEach(function (o) {
    if (oFilter.sort === 'date' && String(o.delivery_date) !== lastD) {
      lastD = String(o.delivery_date);
      var n = list.filter(function (x) { return String(x.delivery_date) === lastD; }).length;
      app.append(h('div', { class: 'dh' }, 'Delivery ' + fmtDate(lastD) + ' • ' + n + ' order' + (n === 1 ? '' : 's')));
    }
    app.append(orderCard(o));
  });
}
function totalsCard(list) {
  var m = {}; list.forEach(function (o) { o.lines.forEach(function (l) { var k = l.sku + '|' + l.um; m[k] = m[k] || { sku: l.sku, name: l.name, um: l.um, q: 0 }; m[k].q += +l.qty || 0; }); });
  var arr = Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return a.name.localeCompare(b.name); });
  var tb = h('table', {}, h('tr', {}, h('th', {}, 'Product'), h('th', { style: 'text-align:right' }, 'Total')));
  arr.forEach(function (x) { tb.append(h('tr', {}, h('td', {}, x.name, h('div', { class: 'note' }, x.sku)), h('td', { class: 'n' }, x.q + ' ' + unitLabel(itemFor(x.sku), x.um)))); });
  return h('div', { class: 'card' }, h('b', {}, 'Totals by item for ' + list.length + ' order' + (list.length === 1 ? '' : 's')), arr.length ? tb : h('div', { class: 'empty' }, 'Nothing to total.'));
}
function orderCard(o) {
  var open = !!oOpen[o.id], ps = pdfState(o), mine = o.user_id === session.user.id, can = mine || perm('edit_all_orders');
  var st = o.status === 'cancelled' ? h('span', { class: 'tag can' }, 'CANCELLED') : o.status === 'exported' ? h('span', { class: 'tag exp' }, 'EXPORTED') : h('span', { class: 'tag new' }, 'NEW');
  var pt = (o.status === 'cancelled' || !canPdf()) ? null : ps === 'ok' ? h('span', { class: 'tag pdfok' }, 'PDF ✓') : ps === 'old' ? h('span', { class: 'tag pdfold' }, 'PDF outdated') : h('span', { class: 'tag pdfno' }, 'No PDF yet');
  var cb = (!canSelect() || (o.status === 'cancelled' && !perm('delete_orders'))) ? null : h('input', { type: 'checkbox', checked: !!oSel[o.id], onclick: function (e) { e.stopPropagation(); }, onchange: function (e) { if (e.target.checked) oSel[o.id] = true; else delete oSel[o.id]; render(); } });
  var card = h('div', { class: 'ord' + (o.status === 'cancelled' ? ' cx' : '') },
    h('div', { class: 'top', onclick: function () { oOpen[o.id] = !open; render(); } }, cb,
      h('div', { class: 't' }, h('b', {}, o.customer_name), h('span', {}, o.so_number + ' • ' + o.lines.length + ' items • by ' + whoLabel(o) + (o.po ? ' • PO ' + o.po : '') + ' • entered ' + shortWhen(o.created_at) + (oFilter.sort !== 'date' ? ' • delivery ' + fmtDate(o.delivery_date) : ''))),
      h('div', { class: 'tags' }, st, pt, o.emailed_at ? h('span', { class: 'tag' }, '✉ EMAILED') : null)));
  if (open) {
    var tq = o.lines.reduce(function (a, l) { return a + (+l.qty || 0); }, 0);
    var tb = h('table', {}, h('tr', {}, h('th', {}, 'Product'), h('th', { style: 'text-align:right' }, 'Qty')));
    sortedLines(o.lines).forEach(function (l) { tb.append(h('tr', {}, h('td', {}, l.name, h('div', { class: 'note' }, l.sku + (l.pack ? ' • ' + packFor(l.pack, l.um) : ''))), h('td', { class: 'n' }, l.qty + ' ' + unitLabel(itemFor(l.sku), l.um)))); });
    card.append(h('div', { class: 'body' },
      h('div', { class: 'row oacts' },
        canPdf() ? h('button', { class: 'btn sec sm', onclick: function () { downloadPdf([o]); } }, '⬇ PDF') : null,
        o.status !== 'cancelled' ? h('button', { class: 'btn sec sm', onclick: function (e) { emailOrder(o, e.target); } }, o.emailed_at ? '✉ Email again' : '✉ Email') : null,
        o.status !== 'cancelled' && can ? h('button', { class: 'btn sec sm', onclick: function () { loadEdit(o); } }, '✎ Edit') : null,
        can ? (o.status !== 'cancelled'
          ? h('button', { class: 'btn sec sm', onclick: function () { ask('Cancel this order?', o.customer_name + ' • ' + o.so_number + (o.status === 'exported' ? '\n\nIt was already exported, so it must also be removed from Fidelio by hand.' : '') + (o.emailed_at ? '\n\nIt was already emailed, so let the office know.' : ''), 'Cancel order', function () { setStatus(o, 'cancelled'); }, true); } }, 'Cancel order')
          : h('button', { class: 'btn sec sm', onclick: function () { setStatus(o, 'new'); } }, 'Restore')) : null,
        perm('delete_orders') ? h('button', { class: 'btn bad sm', onclick: function () { deleteOrders([o]); } }, '🗑 Delete') : null),
      h('div', { class: 'note', style: 'margin:8px 0' }, o.lines.length + ' lines • ' + tq + ' total quantity • entered ' + new Date(o.created_at).toLocaleString() +
        (o.pdf_at ? ' • PDF ' + new Date(o.pdf_at).toLocaleString() : '') + (o.exported_at ? ' • exported ' + new Date(o.exported_at).toLocaleString() : '') + (o.emailed_at ? ' • emailed ' + new Date(o.emailed_at).toLocaleString() : '')),
      o.notes ? h('div', { class: 'banner warn' }, 'Note: ' + o.notes) : null, tb));
  }
  return card;
}
function deleteOrders(list) {
  if (!list.length) return;
  var exp = list.filter(function (o) { return o.status === 'exported'; }).length;
  var names = list.slice(0, 8).map(function (o) { return '• ' + o.so_number + ' – ' + o.customer_name; }).join('\n') + (list.length > 8 ? '\n…and ' + (list.length - 8) + ' more' : '');
  ask('Delete ' + list.length + ' order' + (list.length === 1 ? '' : 's') + ' for good?', names + '\n\nThis cannot be undone.' + (exp ? '\n\n' + exp + ' of them were already exported to Fidelio; deleting here does not remove them from Fidelio.' : ''),
    'Delete permanently', function () {
      var ids = list.map(function (o) { return o.id; });
      sb.from('orders').delete().in('id', ids).select('id').then(function (r) {
        if (r.error) { info('Could not delete', errMsg(r.error)); return; }
        var n = (r.data || []).length; oSel = {}; loadOrders().then(render);
        info('Deleted', n + ' order' + (n === 1 ? ' was' : 's were') + ' deleted.' + (n < ids.length ? '\n' + (ids.length - n) + ' could not be deleted (no permission).' : ''));
      });
    }, true);
}
function setStatus(o, s) {
  var p = { status: s, updated_at: new Date().toISOString() }; if (s === 'new') p.exported_at = null;
  sb.from('orders').update(p).eq('id', o.id).then(function (r) { if (r.error) info('Could not update', errMsg(r.error)); else loadOrders().then(render); });
}
function loadEdit(o) {
  var warns = [];
  if (o.status === 'exported') warns.push('This order was already exported for Fidelio. Edits here will NOT change Fidelio; you would have to update it there too.');
  if (o.emailed_at) warns.push('It was already emailed. After saving, email it again so the office gets the new version.');
  if (warns.length) { ask('Edit this order?', warns.join('\n\n'), 'Edit anyway', function () { doEdit(o); }); return; }
  doEdit(o);
}
function doEdit(o) {
  var c = custById[o.customer_id] || { id: o.customer_id, bill: o.bill_to, name: o.customer_name, manual: true };
  resetOrder(); cust = c; delDate = String(o.delivery_date).slice(0, 10); notes = o.notes || ''; po = o.po || '';
  o.lines.forEach(function (l) { var it = itemFor(l.sku), k = it ? it.code : l.sku; cart[k] = l.qty; umSel[k] = String(l.um).toUpperCase(); });
  editing = o; tab = 'new'; step = 3; render(); window.scrollTo(0, 0);
}

/* ---------- FIDELIO EXPORT ---------- */
function capUm(u) { u = String(u || '').toLowerCase(); return u.charAt(0).toUpperCase() + u.slice(1); }
function fidelioBook(list) {
  var rows = [['Reference', 'Customer (delivery)', 'Customer (invoicing)', 'Department code', 'Delivery date', 'Product code', 'UM code', 'Quantity', 'Price', 'Localisation code', 'Variable UM', 'Variable quantity'],
    ['VarChar(50)', 'VarChar(25)', 'VarChar(25)', 'VarChar(25)', 'Char(8)', 'VarChar(250)', 'VarChar(25)', 'Float', 'Float', 'VarChar(50)', 'VarChar(25)', 'Float']];
  list.forEach(function (o) { var d = String(o.delivery_date).replace(/-/g, '').slice(0, 8);
    sortedLines(o.lines).forEach(function (l) { var it = itemFor(l.sku); rows.push([fullRef(o), o.customer_id, o.bill_to || o.customer_id, 'MEHADRIN', d, it ? it.code : l.sku, capUm(l.um), +l.qty, null, 'WAREHOUSE', null, null]); }); });
  var ws = XLSX.utils.aoa_to_sheet(rows);
  for (var r = 2; r < rows.length; r++) { var c = ws[XLSX.utils.encode_cell({ r: r, c: 4 })]; if (c) { c.t = 's'; c.z = '@'; } }
  ws['!cols'] = [{ wch: 36 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 16 }, { wch: 8 }, { wch: 9 }, { wch: 8 }, { wch: 16 }, { wch: 11 }, { wch: 16 }];
  var wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Workbook1');
  return { rows: rows, wb: wb };
}
function exportOrders(list) {
  list = list.filter(function (o) { return o.status !== 'cancelled'; }); if (!list.length) return;
  if (!window.XLSX) { info('Excel tool not loaded', 'Check your internet connection and reload the page.'); return; }
  var fw = fidelioBook(list), rows = fw.rows, wb = fw.wb;
  var d = new Date(), name = 'ORDER IMPORT ' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.xlsx';
  XLSX.writeFile(wb, name);
  var now = new Date().toISOString();
  Promise.all(list.map(function (o) { return sb.from('orders').update({ status: 'exported', exported_at: now }).eq('id', o.id); })).then(function (rs) {
    var bad = rs.filter(function (x) { return x.error; });
    oSel = {}; loadOrders().then(render);
    info('Exported', 'Saved ' + name + ' with ' + list.length + ' order' + (list.length === 1 ? '' : 's') + ' (' + (rows.length - 2) + ' lines). They are now marked EXPORTED.' + (bad.length ? '\n\n' + bad.length + ' could not be marked: ' + errMsg(bad[0].error) : ''));
  });
}

/* ---------- PDF ---------- */
function pdfName(list) {
  if (list.length > 1) { var d = new Date(); return 'Orders ' + list.length + ' ' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.pdf'; }
  var o = list[0]; return ('Order ' + o.so_number + ' ' + o.customer_name).replace(/[^A-Za-z0-9 _-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) + '.pdf';
}
function makePdf(list) {
  var J = window.jspdf; if (!J || !J.jsPDF) throw new Error('The PDF tool did not load. Check your internet connection and reload the page.');
  var doc = new J.jsPDF({ unit: 'pt', format: 'letter' }), W = 612, H = 792, M = 30, ROW = 17, IW = W - 2 * M;
  var cols = [['Picked / comments', 74, 'c'], ['Qty', 32, 'c'], ['Unit', 32, 'c'], ['Description', 0, 'l'], ['Pack size', 78, 'l'], ['Item code', 78, 'l']];
  cols[3][1] = IW - cols.reduce(function (a, x) { return a + x[1]; }, 0);
  function font(style, size, g) { doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(g, g, g); }
  function fit(t, w) { t = String(t || ''); while (t.length > 1 && doc.getTextWidth(t) > w) t = t.slice(0, -1); return t; }
  var ranges = [];
  list.forEach(function (o, oi) {
    if (oi > 0) doc.addPage();
    var startPage = doc.internal.getNumberOfPages();
    var c = custById[o.customer_id] || {};
    var entered = new Date(o.created_at || Date.now());
    var enteredTxt = entered.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' }) + '  ' + entered.toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });
    var deliv = fmtLong(o.delivery_date), who = whoLabel(o), rep = o.rep || (USERS[o.user_id] && USERS[o.user_id].rep) || '';
    function firstHeader() {
      font('bold', 20, 0); doc.text('Sales Order', M, M + 22);
      font('bold', 16, 0); doc.text(String(o.so_number), W - M, M + 22, { align: 'right' });
      font('normal', 9.5, 40); doc.text((CONFIG.company || '') + ' - entered in Order Desk', M, M + 38); doc.text('Entered ' + enteredTxt, W - M, M + 38, { align: 'right' });
      doc.setDrawColor(0, 0, 0); doc.setLineWidth(1.2); doc.line(M, M + 48, W - M, M + 48); doc.setLineWidth(0.5);
      var y = M + 58, bw = (IW - 10) / 2, bh = 66;
      [[M, 'CUSTOMER', o.customer_name, ['Fidelio code ' + o.customer_id + (o.bill_to && o.bill_to !== o.customer_id ? ' (bill to ' + o.bill_to + ')' : ''), [c.addr, c.prov].filter(Boolean).join(', '), [c.phone, c.contact].filter(Boolean).join(' • ')]],
       [M + bw + 10, 'DELIVERY DATE', deliv, ['Entered by: ' + who, o.po ? 'Customer PO: ' + o.po : '', 'Order ref: ' + fullRef(o)]]].forEach(function (b) {
        doc.setFillColor(255, 255, 255); doc.setDrawColor(120, 120, 120); doc.roundedRect(b[0], y, bw, bh, 4, 4, 'FD');
        font('bold', 7, 70); doc.text(b[1], b[0] + 9, y + 12);
        font('bold', 11, 0); doc.text(fit(b[2], bw - 18), b[0] + 9, y + 26);
        font('normal', 8.5, 30); var yy = y + 38; b[3].filter(Boolean).forEach(function (s) { doc.text(fit(s, bw - 18), b[0] + 9, yy); yy += 10; });
      });
      y += bh + 8;
      if (o.notes) {
        font('bold', 9.5, 0); var nl = doc.splitTextToSize('Note: ' + o.notes, IW - 20), nh = nl.length * 12 + 7;
        doc.setFillColor(230, 230, 230); doc.rect(M, y, IW, nh, 'F'); doc.setFillColor(0, 0, 0); doc.rect(M, y, 3, nh, 'F');
        doc.text(nl, M + 10, y + 12.5); y += nh + 8;
      }
      return y;
    }
    function contHeader() {
      font('bold', 10, 0); doc.text(fit(o.customer_name + '  (' + o.customer_id + ')', IW * 0.62), M, M + 12);
      doc.text('Order ' + o.so_number, W - M, M + 12, { align: 'right' });
      font('normal', 8.5, 30); doc.text(['Delivery ' + deliv, rep ? 'Rep ' + rep : '', o.po ? 'PO ' + o.po : '', '(continued)'].filter(Boolean).join('   •   '), M, M + 25);
      doc.setDrawColor(0, 0, 0); doc.setLineWidth(1); doc.line(M, M + 31, W - M, M + 31); doc.setLineWidth(0.5);
      return M + 38;
    }
    function tableHead(y) {
      doc.setFillColor(200, 200, 200); doc.rect(M, y, IW, 16, 'F'); font('bold', 8.5, 0);
      var x = M; cols.forEach(function (cl) { if (cl[2] === 'c') doc.text(cl[0], x + cl[1] / 2, y + 11, { align: 'center' }); else doc.text(cl[0], x + 5, y + 11); x += cl[1]; });
      return y + 16;
    }
    var bottom = H - M - 30, y = tableHead(firstHeader());
    sortedLines(o.lines).forEach(function (l, i) {
      if (y + ROW > bottom) { doc.addPage(); y = tableHead(contHeader()); }
      if (i % 2) { doc.setFillColor(225, 225, 225); doc.rect(M, y, IW, ROW, 'F'); }
      doc.setDrawColor(170, 170, 170); doc.setLineWidth(0.5); doc.line(M, y + ROW, W - M, y + ROW);
      var it = itemFor(l.sku), pack = l.pack || (it && it.pack) || '';
      var mid = y + ROW / 2, x = M, vals = ['', String(l.qty), String(l.um || '').toUpperCase(), l.name, packFor(pack, l.um), it ? it.code : l.sku];
      cols.forEach(function (cl, k) {
        if (k === 0) { doc.setDrawColor(0, 0, 0); doc.setLineWidth(0.7); doc.line(x + 6, y + ROW - 3.5, x + cl[1] - 6, y + ROW - 3.5); doc.setLineWidth(0.5); }
        else {
          if (k === 1) font('bold', 11, 0); else if (k === 2 || k === 5) font('bold', k === 2 ? 9 : 8.5, 0); else font('normal', 9, 0);
          var v = fit(vals[k], cl[1] - 8);
          if (cl[2] === 'c') doc.text(v, x + cl[1] / 2, mid + 3.5, { align: 'center' }); else doc.text(v, x + 5, mid + 3.5);
        }
        x += cl[1];
      });
      y += ROW;
    });
    var tq = o.lines.reduce(function (a, l) { return a + (+l.qty || 0); }, 0);
    if (y + 60 > bottom) { doc.addPage(); y = contHeader(); }
    font('bold', 10, 0); doc.text(o.lines.length + ' lines    ' + tq + ' total quantity', W - M, y + 16, { align: 'right' });
    doc.text('Order prepared by:', M, y + 44); doc.setDrawColor(0, 0, 0); doc.setLineWidth(0.8); doc.line(M + 100, y + 46, M + 320, y + 46); doc.setLineWidth(0.5);
    ranges.push([startPage, doc.internal.getNumberOfPages(), o]);
  });
  ranges.forEach(function (r) {
    var n = r[1] - r[0] + 1;
    for (var p = r[0]; p <= r[1]; p++) { doc.setPage(p); doc.setDrawColor(150, 150, 150); doc.setLineWidth(0.5); doc.line(M, H - M - 12, W - M, H - M - 12);
      font('normal', 7.5, 60); doc.text('Generated by Mehadrin Order Desk. Prices not shown; Fidelio prices the order on import.' + (list.length > 1 ? '   Order ' + r[2].so_number : ''), M, H - M);
      doc.text('Page ' + (p - r[0] + 1) + ' of ' + n, W - M, H - M, { align: 'right' }); }
  });
  return doc;
}
function downloadPdf(list) {
  try { makePdf(list).save(pdfName(list)); } catch (e) { info('PDF problem', errMsg(e)); return; }
  var now = new Date().toISOString();
  Promise.all(list.map(function (o) { o.pdf_at = now; return sb.from('orders').update({ pdf_at: now }).eq('id', o.id); })).then(function () { if (tab === 'orders') { oSel = {}; loadOrders().then(render); } });
}

/* ---------- EMAIL ---------- */
function emailOrder(o, btn) {
  var doc; try { doc = makePdf([o]); } catch (e) { info('PDF problem', errMsg(e)); return; }
  var b64 = doc.output('datauristring').split(',')[1], xb64 = null;
  try { if (window.XLSX) xb64 = XLSX.write(fidelioBook([o]).wb, { bookType: 'xlsx', type: 'base64' }); } catch (e) { xb64 = null; }
  var old = btn ? btn.textContent : ''; if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
  sb.functions.invoke('send-order', { body: { order_id: o.id, filename: pdfName([o]), pdf_base64: b64, xlsx_base64: xb64, xlsx_name: 'ORDER IMPORT ' + o.so_number + '.xlsx' } }).then(function (r) {
    if (btn) { btn.disabled = false; btn.textContent = old; }
    if (r.error) {
      var p = r.error.context && r.error.context.json ? r.error.context.json() : Promise.resolve(null);
      p.catch(function () { return null; }).then(function (j) { info('Email not sent', (j && j.error) || errMsg(r.error)); });
      return;
    }
    o.emailed_at = new Date().toISOString(); if (done && done.id === o.id) done.emailed_at = o.emailed_at;
    var dd = r.data || {}; info('Email sent', 'Order ' + o.so_number + ' was emailed.' + (dd.office && dd.office.length ? '\n\nOffice (PDF + Fidelio Excel): ' + dd.office.join(', ') : '') + (dd.you ? '\n\nYour copy (PDF): ' + dd.you : '') + (!dd.office && dd.to ? '\n\nTo: ' + dd.to.join(', ') : ''));
    loadOrders().then(render); render();
  });
}

/* ---------- CUSTOMERS ---------- */
var cuQ = '', cuMine = null;
function renderCustomers() {
  if (cuMine === null) cuMine = !!profile.rep && !seesAll();
  var list = h('div', {}), count = h('b', {});
  var s = h('input', { type: 'search', placeholder: '🔍 Search name, code, address, province, phone or rep…', value: cuQ, oninput: function (e) { cuQ = e.target.value; fill(); } });
  app.append(h('div', { class: 'sticky' }, s,
    profile.rep && !seesAll() ? h('div', { class: 'chips' }, h('button', { class: 'chip' + (cuMine ? ' on' : ''), onclick: function () { cuMine = true; render(); } }, 'My customers (' + profile.rep + ')'), h('button', { class: 'chip' + (!cuMine ? ' on' : ''), onclick: function () { cuMine = false; render(); } }, 'All customers')) : null),
    h('div', { class: 'row', style: 'margin:4px 2px 8px' }, count), list);
  function fill() {
    list.textContent = ''; var t = cuQ.trim().toLowerCase(), words = t ? t.split(/\s+/) : [];
    var arr = CUSTS.filter(function (c) {
      if (cuMine && profile.rep && !seesAll() && c.rep !== profile.rep) return false;
      if (!words.length) return true;
      var x = [c.name, c.id, c.bill, c.addr, c.prov, c.phone, c.contact, c.rep].join(' ').toLowerCase();
      return words.every(function (w) { return x.indexOf(w) >= 0; });
    });
    count.textContent = arr.length + ' customer' + (arr.length === 1 ? '' : 's') + (arr.length > 400 ? ' (showing the first 400)' : '');
    arr.slice(0, 400).forEach(function (c) {
      var mine = ORDERS.filter(function (o) { return o.customer_id === c.id && o.status !== 'cancelled'; });
      var last = mine[0];
      list.append(h('div', { class: 'item', style: 'flex-wrap:wrap' },
        h('div', { class: 'nm', style: 'min-width:220px' }, h('b', {}, c.name),
          h('span', {}, ['Code ' + c.id, c.bill && c.bill !== c.id ? 'bill to ' + c.bill : '', c.rep ? 'rep ' + c.rep : ''].filter(Boolean).join(' • ')),
          h('span', {}, [c.addr, c.prov].filter(Boolean).join(', ') || 'No address'),
          (c.phone || c.contact) ? h('span', {}, [c.contact, c.phone].filter(Boolean).join(' • ')) : null,
          last ? h('span', { class: 'note' }, mine.length + ' order' + (mine.length === 1 ? '' : 's') + ' you can see • last delivery ' + fmtDate(last.delivery_date)) : null),
        h('button', { class: 'btn sm', onclick: function () { leaveCurrent(function () { resetOrder(); cust = c; tab = 'new'; step = 1; render(); window.scrollTo(0, 0); }); } }, '+ New order')));
    });
    if (!arr.length) list.append(h('div', { class: 'empty' }, 'No customers match.'));
  }
  fill();
}

/* ---------- CATALOG ---------- */
function renderCatalog() {
  var list = h('div', {}), count = h('b', {});
  var s = h('input', { type: 'search', placeholder: '🔍 Search code, name, pack size, category or UPC…', value: catQ, oninput: function (e) { catQ = e.target.value; fill(); } });
  var bar = h('div', { class: 'catbar' }), side = h('div', { class: 'catside' });
  var counts = {}, all = 0; ITEMS.forEach(function (it) { if (it.active) { counts[it.category] = (counts[it.category] || 0) + 1; all++; } });
  function pick(k) { catCat = k; render(); window.scrollTo(0, 0); }
  function chip(k, label) { return h('button', { class: 'chip' + (catCat === k ? ' on' : ''), onclick: function () { pick(k); } }, label); }
  function srow(k, label, n) { return h('button', { class: 'catrow' + (catCat === k ? ' on' : ''), onclick: function () { pick(k); } }, h('span', {}, label), h('small', {}, n)); }
  bar.append(chip('', 'All')); side.append(srow('', 'All items', all));
  CATS.forEach(function (c) { bar.append(chip(c, c)); side.append(srow(c, c, counts[c] || 0)); });
  app.append(h('div', { class: 'itemsgrid' }, side, h('div', { class: 'itemsmain' }, h('div', { class: 'sticky' }, s, bar), h('div', { class: 'row', style: 'margin:4px 2px 8px' }, count), list)));
  setTimeout(function () { var on = side.querySelector('.catrow.on'); if (on) side.scrollTop = Math.max(0, on.offsetTop - side.clientHeight / 2); }, 0);
  function fill() {
    list.textContent = ''; var t = catQ.trim().toLowerCase(), words = t ? t.split(/\s+/) : [];
    var arr = ITEMS.filter(function (it) {
      if (!it.active) return false; if (catCat && it.category !== catCat) return false;
      if (!words.length) return true; var x = (it.code + ' ' + it.name + ' ' + (it.pack || '') + ' ' + (it.category || '') + ' ' + (it.unit_upc || '') + ' ' + (it.case_upc || '')).toLowerCase();
      return words.every(function (w) { return x.indexOf(w) >= 0; });
    });
    count.textContent = arr.length + ' item' + (arr.length === 1 ? '' : 's') + (arr.length > 400 ? ' (showing the first 400)' : '');
    arr.slice(0, 400).forEach(function (it) {
      list.append(h('div', { class: 'item' }, thumb(it, 'lg'), h('div', { class: 'nm', onclick: function () { itemInfo(it); } }, h('b', {}, it.name),
        h('span', {}, [it.code, it.pack, it.category].filter(Boolean).join(' • ')),
        stockTag(it),
        h('span', {}, 'Units: ' + unitOpts(it).map(function (u) { return unitLabel(it, u) + (u === defUnit(it) ? ' (default)' : ''); }).join(', ')),
        h('span', { class: 'upcs' }, 'Unit UPC: ' + (it.unit_upc || '—') + '   •   Case UPC: ' + (it.case_upc || '—')), noteTag(it))));
    });
    if (!arr.length) list.append(h('div', { class: 'empty' }, 'No items match.'));
  }
  fill();
}

/* ---------- ADMIN ---------- */
function renderAdmin() {
  var tabs = [['users', 'Users & permissions', 'manage_users'], ['emails', 'Order emails', 'manage_settings'], ['products', 'Products', 'admin_only'], ['stock', 'Inventory', 'admin_only'], ['site', 'Site on / off', 'admin_only']].filter(function (t) { return t[2] === 'admin_only' ? isAdmin() : perm(t[2]); });
  if (!tabs.some(function (t) { return t[0] === adminTab; })) adminTab = tabs.length ? tabs[0][0] : '';
  app.append(h('div', { class: 'chips', style: 'margin-bottom:10px' }, tabs.map(function (t) {
    return h('button', { class: 'chip' + (adminTab === t[0] ? ' on' : ''), onclick: function () { adminTab = t[0]; render(); } }, t[1]); })));
  var box = h('div', {}); app.append(box);
  if (adminTab === 'users') adminUsers(box); else if (adminTab === 'emails') adminEmails(box); else if (adminTab === 'products') adminProducts(box); else if (adminTab === 'site') adminSite(box); else if (adminTab === 'stock') adminStock(box);
}
function toLocalInput(t) { if (!t) return ''; var d = new Date(t); if (isNaN(d)) return ''; return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function adminStock(box) {
  var n = Object.keys(STOCK.s || {}).length, inS = 0; Object.keys(STOCK.s || {}).forEach(function (k) { if (+STOCK.s[k][1] > 0) inS++; });
  var msg = h('div', {});
  var file = h('input', { type: 'file', accept: '.json,application/json', onchange: function (e) {
    msg.textContent = ''; var f = e.target.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      var v; try { v = JSON.parse(rd.result); } catch (er) { msg.append(h('div', { class: 'banner bad' }, 'This is not a stock file (could not read it).')); return; }
      if (!v || typeof v !== 'object' || !v.s || typeof v.s !== 'object') { msg.append(h('div', { class: 'banner bad' }, 'This is not a stock file. It should look like {"t": time, "s": {code: [unit, quantity]}}.')); return; }
      var clean_ = {}, cnt = 0; Object.keys(v.s).forEach(function (k) { var x = v.s[k]; if (Array.isArray(x) && x.length >= 2 && isFinite(+x[1])) { clean_[String(k).slice(0, 40)] = [String(x[0] || '').slice(0, 6), +x[1]]; cnt++; } });
      if (!cnt) { msg.append(h('div', { class: 'banner bad' }, 'The file has no stock lines.')); return; }
      var val = { t: v.t || new Date().toISOString(), s: clean_ };
      sb.from('settings').upsert({ key: 'stock', value: val }).then(function (r) {
        if (r.error) { msg.append(h('div', { class: 'banner bad' }, 'Not saved: ' + errMsg(r.error))); return; }
        STOCK = val; toast('Inventory updated: ' + cnt + ' products'); render();
      });
    };
    rd.readAsText(f);
  } });
  box.append(h('div', { class: 'card' }, h('h2', {}, 'Inventory'),
    h('div', { class: 'banner ' + (STOCK.t ? 'ok' : 'warn') }, STOCK.t ? 'Stock as of ' + stockWhen() + ' • ' + n + ' products • ' + inS + ' in stock, ' + (n - inS) + ' out of stock.' : 'No stock loaded yet.'),
    h('p', { class: 'note' }, 'Stock shows to staff in the product lists, Quick add, Order so far, Review, product details and the Catalog. Store (customer) accounts do not see it.'),
    h('label', { class: 'l' }, 'Upload a new stock file (stock.json from Fidelio / the refresh-stock command)'), file, msg));
}
var siteGrpOpen = {};
function adminSite(box) {
  box.append(h('div', { class: 'empty' }, 'Loading…'));
  Promise.all([sb.from('settings').select('value').eq('key', 'shutdown').maybeSingle(), sb.from('profiles').select('*').order('full_name')]).then(function (rs) {
    box.textContent = '';
    var v = (rs[0].data && rs[0].data.value) || {}, users = (rs[1].data || []).filter(function (u) { return u.status === 'approved'; });
    var allowed = {}; (v.allowed || []).forEach(function (id) { allowed[id] = true; });
    var on = h('input', { type: 'checkbox', checked: !!v.enabled });
    var startNow = h('input', { type: 'radio', name: 'sstart', checked: !v.from }), startAt = h('input', { type: 'radio', name: 'sstart', checked: !!v.from });
    var from = h('input', { type: 'datetime-local', value: toLocalInput(v.from), style: 'max-width:260px', onfocus: function () { startAt.checked = true; } });
    var endNever = h('input', { type: 'radio', name: 'send', checked: !v.until }), endAt = h('input', { type: 'radio', name: 'send', checked: !!v.until });
    var until = h('input', { type: 'datetime-local', value: toLocalInput(v.until), style: 'max-width:260px', onfocus: function () { endAt.checked = true; } });
    var msgIn = h('textarea', { rows: '2', placeholder: 'e.g. Ordering is closed for today. Call the office for anything urgent.' }, v.message || '');
    var now = Date.now(), f = v.from ? Date.parse(v.from) : null, u = v.until ? Date.parse(v.until) : null;
    var state = !v.enabled ? ['ok', '🟢 The site is ON for everyone.']
      : (f && now < f) ? ['warn', '🕒 Scheduled: closes ' + fmtWhen(v.from) + (u ? ', back on ' + fmtWhen(v.until) : ', until you turn it back on') + '.']
      : (u && now >= u) ? ['ok', '🟢 The site is ON (the closing time is over: it reopened ' + fmtWhen(v.until) + ').']
      : ['bad', '⏸ The site is CLOSED now' + (u ? ' until ' + fmtWhen(v.until) : ' until further notice') + ' for everyone except admins and the people ticked below.'];
    var ulist = h('div', {});
    var GROUPS = [['customer', '🏪 Store accounts (customers)'], ['rep', '🧑‍💼 Reps'], ['office', '🏢 Office'], ['manager', '⭐ Managers'], ['custom', '⚙️ Custom'], ['admin', '🔑 Admins (always allowed)']];
    GROUPS.forEach(function (g) {
      var members = users.filter(function (x) { return roleOf(x) === g[0]; });
      if (!members.length) return;
      var isAdm = g[0] === 'admin', open = !!siteGrpOpen[g[0]];
      var gcb = h('input', { type: 'checkbox', disabled: isAdm });
      var count = h('span', { class: 'note' });
      var body = h('div', { class: 'grpbody', style: 'display:' + (open ? 'block' : 'none') });
      var tog = h('button', { class: 'btn sec sm', type: 'button', onclick: function () { open = !open; siteGrpOpen[g[0]] = open; body.style.display = open ? 'block' : 'none'; tog.textContent = open ? '▾ Hide people' : '▸ Pick people'; } }, open ? '▾ Hide people' : '▸ Pick people');
      var cbs = [];
      function sync() {
        var n = isAdm ? members.length : members.filter(function (x) { return allowed[x.id]; }).length;
        gcb.checked = n === members.length; gcb.indeterminate = n > 0 && n < members.length;
        count.textContent = '  ' + n + ' of ' + members.length + ' can still use it';
      }
      members.forEach(function (x) {
        var cb = h('input', { type: 'checkbox', checked: isAdm || !!allowed[x.id], disabled: isAdm, onchange: function (e) { if (e.target.checked) allowed[x.id] = true; else delete allowed[x.id]; sync(); } });
        cbs.push(cb);
        var stores = storesOf(x).map(function (id) { var c = custById[id]; return c ? c.name : id; }).join(', ');
        body.append(h('label', { class: 'permrow', style: 'padding-left:28px' }, cb, h('span', {}, h('b', {}, x.full_name || x.email), h('span', { class: 'note' }, '  ' + x.email + (x.rep ? ' • ' + x.rep : '') + (stores ? ' • ' + stores : '')))));
      });
      gcb.onchange = function () { var on = gcb.checked; members.forEach(function (x, i) { if (on) allowed[x.id] = true; else delete allowed[x.id]; cbs[i].checked = on; }); sync(); };
      ulist.append(h('div', { class: 'grp' }, h('div', { class: 'row', style: 'padding:8px 0' }, h('label', { style: 'display:flex;gap:10px;align-items:center;flex:1;cursor:pointer' }, gcb, h('span', {}, h('b', {}, g[1]), count)), tog), body));
      sync();
    });
    var msg = h('div', {});
    function save(next) {
      msg.textContent = '';
      var val = { enabled: next.enabled, from: null, until: null, message: clean(msgIn.value) || null, allowed: Object.keys(allowed) };
      if (startAt.checked && from.value) val.from = new Date(from.value).toISOString();
      if (next.enabled && startNow.checked) val.from = (v.enabled && v.from && Date.parse(v.from) <= Date.now()) ? v.from : new Date().toISOString();
      if (endAt.checked && until.value) val.until = new Date(until.value).toISOString();
      if (next.enabled && startAt.checked) { if (!from.value) { msg.append(h('div', { class: 'banner bad' }, 'Pick the date and time it should close.')); return; } val.from = new Date(from.value).toISOString(); }
      if (next.enabled && endAt.checked) { if (!until.value) { msg.append(h('div', { class: 'banner bad' }, 'Pick the date and time it should open again.')); return; } val.until = new Date(until.value).toISOString(); }
      if (next.enabled && val.from && val.until && val.until <= val.from) { msg.append(h('div', { class: 'banner bad' }, 'The "back on" time must be after the closing time.')); return; }
      sb.from('settings').upsert({ key: 'shutdown', value: val }).then(function (r) {
        if (r.error) { msg.append(h('div', { class: 'banner bad' }, 'Not saved: ' + errMsg(r.error))); return; }
        toast(val.enabled ? 'Saved. The closing schedule is set.' : 'Saved. The site is on for everyone.'); render();
      });
    }
    box.append(h('div', { class: 'card' }, h('h2', {}, 'Site on / off'),
      h('div', { class: 'banner ' + state[0] }, state[1]),
      h('label', { class: 'permrow' }, on, h('span', {}, h('b', {}, 'Turn the site off for users'), h('span', { class: 'note' }, ' – admins can always use it'))),
      h('label', { class: 'l' }, 'When should it close?'),
      h('label', { class: 'permrow', style: 'border:0;padding:4px 0' }, startNow, h('span', {}, 'Right away')),
      h('div', { class: 'row', style: 'padding:4px 0' }, h('label', { style: 'display:flex;gap:10px;align-items:center' }, startAt, h('span', {}, 'At this date and time:')), from),
      h('label', { class: 'l' }, 'When should it open again?'),
      h('label', { class: 'permrow', style: 'border:0;padding:4px 0' }, endNever, h('span', {}, 'Until I turn it back on (until further notice)')),
      h('div', { class: 'row', style: 'padding:4px 0' }, h('label', { style: 'display:flex;gap:10px;align-items:center' }, endAt, h('span', {}, 'Back on at this date and time:')), until),
      h('label', { class: 'l' }, 'Message users see while it is closed (optional)'), msgIn,
      h('label', { class: 'l' }, 'Who can still use it while it is closed?'),
      h('p', { class: 'note', style: 'margin:0 0 4px' }, 'Tick a whole group to let everyone in it keep working, or open the group with "Pick people" and tick just some of them. Everyone not ticked is locked out during the closed time. Someone approved later is not included until you tick them.'),
      ulist, msg,
      h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:14px' },
        v.enabled ? h('button', { class: 'btn sec', onclick: function () { save({ enabled: false }); } }, '🟢 Turn the site back on now') : null,
        h('button', { class: 'btn', onclick: function () { save({ enabled: on.checked }); } }, 'Save'))));
  });
}
function pickStores(u, cb) {
  var sel = storesOf(u).slice(), q2 = '', list = h('div', { style: 'max-height:42vh;overflow:auto;margin-top:8px' }), chosen = h('div', { class: 'chips' }), saveBtn;
  function paintChosen() {
    chosen.textContent = '';
    if (!sel.length) chosen.append(h('span', { class: 'note' }, 'No store picked yet.'));
    sel.forEach(function (id) { var c = custById[id]; chosen.append(h('button', { class: 'chip on', title: 'Remove', onclick: function () { sel = sel.filter(function (x) { return x !== id; }); paintChosen(); fill(); } }, (c ? c.name : id) + '  ✕')); });
    saveBtn.disabled = !sel.length; saveBtn.textContent = 'Save ' + sel.length + ' store' + (sel.length === 1 ? '' : 's');
  }
  function fill() {
    list.textContent = ''; var t = q2.trim().toLowerCase(), n = 0;
    CUSTS.forEach(function (c) { if (n >= 100) return; if (t && (c.name + ' ' + c.id + ' ' + (c.addr || '')).toLowerCase().indexOf(t) < 0) return; n++;
      var on = sel.indexOf(c.id) >= 0;
      list.append(h('label', { class: 'permrow' }, h('input', { type: 'checkbox', checked: on, onchange: function (e) { if (e.target.checked) { if (sel.indexOf(c.id) < 0) sel.push(c.id); } else sel = sel.filter(function (x) { return x !== c.id; }); paintChosen(); } }),
        h('span', {}, h('b', {}, c.name), h('span', { class: 'note' }, '  ' + [c.id, c.addr, c.prov].filter(Boolean).join(' • '))))); });
    if (!n) list.append(h('div', { class: 'empty' }, 'No match.'));
  }
  var inp = h('input', { type: 'search', placeholder: 'Search store name, code or address…', oninput: function (e) { q2 = e.target.value; fill(); } });
  saveBtn = h('button', { class: 'btn', onclick: function () { closeModal(); cb(sel.slice()); } }, 'Save');
  modal(h('div', {}, h('h3', {}, 'Which store' + '(s) does ' + (u.full_name || u.email) + ' order for?'),
    h('p', { class: 'note' }, 'Tick one store, or several if this customer has more than one. They will only see these stores and their orders. With one store it is filled in automatically; with several they pick which store each order is for.'),
    chosen, inp, list,
    h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:12px' }, h('button', { class: 'btn sec', onclick: closeModal }, 'Cancel'), saveBtn)));
  document.getElementById('mbox').style.maxWidth = '560px';
  paintChosen(); fill(); setTimeout(function () { inp.focus(); }, 50);
}
var permOpen = {};
function adminUsers(box) {
  box.append(h('div', { class: 'empty' }, 'Loading users…'));
  sb.from('profiles').select('*').order('created_at', { ascending: false }).then(function (r) {
    box.textContent = '';
    if (r.error) { box.append(h('div', { class: 'banner bad' }, errMsg(r.error))); return; }
    var rows = r.data.sort(function (a, b) { return (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1); });
    var pend = rows.filter(function (x) { return x.status === 'pending'; }).length;
    box.append(h('div', { class: 'banner ' + (pend ? 'warn' : 'ok') }, pend ? pend + ' user' + (pend > 1 ? 's are' : ' is') + ' waiting for approval.' : 'No one is waiting for approval.'));
    if (isAdmin()) box.append(h('div', { class: 'card', style: 'font-size:14px' }, h('b', {}, 'Ranks'),
      h('div', { class: 'note', style: 'margin-top:4px' }, 'Rep: enters orders, sees only their own, sends them by email (no PDF download). • Office: sees and edits everyone\'s orders, downloads PDFs, exports to Fidelio, sees all customers. • Manager: Office + delete orders, approve users, order emails. • Admin: everything, including products and giving ranks and permissions. • Custom: pick the exact permissions with the boxes. • Customer (store account): a customer with no rep, linked to one or more of their stores; sees only those stores and their orders, orders and sends by email.')));
    rows.forEach(function (u) {
      function upd(p, done_) { sb.from('profiles').update(p).eq('id', u.id).then(function (x) { if (x.error) info('Could not update', errMsg(x.error)); else { Object.assign(u, p); if (USERS[u.id]) Object.assign(USERS[u.id], p); if (done_) done_(); else render(); } }); }
      var self = u.id === session.user.id, role = roleOf(u);
      var rep = h('input', { type: 'text', value: u.rep || '', placeholder: 'Rep code', style: 'width:110px;padding:7px' });
      var head = h('div', { class: 'row' },
        h('div', { class: 'sp' }, h('b', {}, u.full_name || '(no name)'), ' ',
          h('span', { class: 'tag ' + (u.status === 'approved' ? 'exp' : u.status === 'pending' ? 'new' : 'can') }, u.status.toUpperCase()), ' ',
          u.status === 'approved' ? h('span', { class: 'tag', style: u.is_admin ? 'background:#fdeef0;color:#c9141f' : '' }, (role === 'admin' ? 'ADMIN' : role === 'custom' ? 'CUSTOM' : role === 'customer' ? 'CUSTOMER' : ROLES[role][0].toUpperCase())) : null,
          h('div', { class: 'note' }, u.email + ' • joined ' + new Date(u.created_at).toLocaleDateString())),
        u.status !== 'approved' ? h('button', { class: 'btn ok sm', onclick: function () { upd({ status: 'approved' }); } }, 'Approve') : null,
        u.status !== 'blocked' && !self ? h('button', { class: 'btn sec sm', onclick: function () { ask('Block ' + (u.full_name || u.email) + '?', 'They will no longer be able to see customers or enter orders.', 'Block', function () { upd({ status: 'blocked', is_admin: false }); }, true); } }, u.status === 'pending' ? 'Reject' : 'Block') : null);
      var card = h('div', { class: 'card' }, head,
        h('div', { class: 'row', style: 'margin-top:8px' }, h('span', { class: 'note' }, 'Rep code:'), rep, h('button', { class: 'btn sec sm', onclick: function () { upd({ rep: clean(rep.value).toUpperCase() || null }); } }, 'Save')));
      if (u.status === 'approved' && isAdmin() && !self) {
        var rs = h('select', { style: 'width:auto;padding:8px', onchange: function (e) {
          var v = e.target.value, nm = u.full_name || u.email;
          if (v === 'custom') { role = 'custom'; permOpen[u.id] = true; paintPerms(true); return; }
          if (v === 'admin') { ask('Make ' + nm + ' an admin?', 'They will be able to do everything, including giving ranks and permissions to others.', 'Make admin', function () { upd({ is_admin: true, customer_id: null, customer_ids: null }); }, false); e.target.value = role; return; }
          if (v === 'customer') { e.target.value = role; pickStores(u, function (ids) { upd({ is_admin: false, perms: {}, customer_id: null, customer_ids: ids }); }); return; }
          var p = {}; ROLES[v][1].forEach(function (k) { p[k] = true; });
          upd({ is_admin: false, perms: p, customer_id: null, customer_ids: null });
        } }, [['rep', 'Rep'], ['office', 'Office'], ['manager', 'Manager'], ['admin', 'Admin'], ['custom', 'Custom'], ['customer', 'Customer (store account)']].map(function (x) { return h('option', { value: x[0], selected: role === x[0] }, x[1]); }));
        var permBox = h('div', {});
        function paintPerms(show) {
          permBox.textContent = '';
          if (u.is_admin) { permBox.append(h('div', { class: 'note', style: 'margin-top:6px' }, 'Admins have every permission.')); return; }
          if (storesOf(u).length) { var ids = storesOf(u); permBox.append(h('div', { class: 'banner ok', style: 'margin-top:8px' }, h('b', {}, '🏪 Customer account – ' + ids.length + ' store' + (ids.length === 1 ? '' : 's') + ': '),
            ids.map(function (id) { var c = custById[id]; return (c ? c.name : id) + ' (' + id + ')'; }).join(' • '), ' ',
            h('button', { class: 'btn sec sm', style: 'margin-left:6px', onclick: function () { pickStores(u, function (ids2) { upd({ customer_id: null, customer_ids: ids2 }); }); } }, 'Change stores'))); return; }
          permOpen[u.id] = !!show;
          if (!show) { permBox.append(h('button', { class: 'btn sec sm', style: 'margin-top:8px', onclick: function () { paintPerms(true); } }, '▸ Show permissions')); return; }
          permBox.append(h('button', { class: 'btn sec sm', style: 'margin:8px 0 4px', onclick: function () { paintPerms(false); } }, '▾ Hide permissions'));
          PERMS.forEach(function (p) {
            var cb = h('input', { type: 'checkbox', checked: !!(u.perms && u.perms[p[0]] === true), onchange: function (e) {
              var np = Object.assign({}, u.perms || {}); if (e.target.checked) np[p[0]] = true; else delete np[p[0]];
              upd({ perms: np }, function () { render(); });
            } });
            permBox.append(h('label', { class: 'permrow' }, cb, h('span', {}, h('b', {}, p[1]), p[2] ? h('span', { class: 'note' }, ' – ' + p[2]) : null)));
          });
        }
        card.append(h('div', { class: 'row', style: 'margin-top:8px' }, h('span', { class: 'note' }, 'Rank:'), rs), permBox);
        paintPerms(!!permOpen[u.id] || storesOf(u).length > 0);
      } else if (u.status === 'approved' && !isAdmin()) {
        card.append(h('div', { class: 'note', style: 'margin-top:6px' }, 'Only admins can change ranks and permissions.'));
      }
      box.append(card);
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

var pq = '', pcat = '';
function allCats() { var c = []; ITEMS.forEach(function (it) { if (it.category && c.indexOf(it.category) < 0) c.push(it.category); }); return c; }
function sortBetween(prev, next) {
  if (prev == null && next == null) return 0;
  if (prev == null) return next - 1000;
  if (next == null) return prev + 1000;
  return (prev + next) / 2;
}
function nextAfter(sortVal, skip) { for (var i = 0; i < ITEMS.length; i++) { var it = ITEMS[i]; if (it !== skip && +it.sort > sortVal) return +it.sort; } return null; }
function prevBefore(sortVal, skip) { var p = null; ITEMS.forEach(function (it) { if (it !== skip && +it.sort < sortVal) p = +it.sort; }); return p; }
var UNIT_CHOICES = [['CS', 'Case'], ['UN', 'Unit'], ['LB', 'Lb'], ['KG', 'Kg'], ['L', 'Liter'], ['DZ', 'Dozen']];
function productForm(it) {
  var isNew = !it; it = it || { active: true, units: [['CS', ''], ['UN', 1]], um: 'CS' };
  var cats = allCats(), units = unitsOf(it);
  var code = h('input', { type: 'text', value: it.code || '', placeholder: 'Exact Fidelio item code', disabled: !isNew });
  var name = h('input', { type: 'text', value: it.name || '', placeholder: 'e.g. Golden Flow Almond Milk Original (1.89 Lt.)' });
  var cat = h('select', {}, cats.map(function (c) { return h('option', { value: c, selected: (it.category || pcat || cats[0]) === c }, c); }).concat([h('option', { value: '__new' }, '+ New category…')]));
  var newCat = h('input', { type: 'text', placeholder: 'New category name', style: 'display:none;margin-top:6px' });
  var pos = h('select', {});
  var pack = h('input', { type: 'text', value: it.pack || '', placeholder: 'e.g. 6x 1.89 Lt.' });
  var uupc = h('input', { type: 'text', value: it.unit_upc || '', placeholder: 'Unit UPC' });
  var cupc = h('input', { type: 'text', value: it.case_upc || '', placeholder: 'Case UPC' });
  var note = h('input', { type: 'text', value: it.note || '', placeholder: 'Optional warning, e.g. Discontinued' });
  var act = h('input', { type: 'checkbox', checked: it.active !== false });
  var custU = h('input', { type: 'checkbox', checked: !!it.cust_units });
  var urows = UNIT_CHOICES.map(function (u) {
    var has = units.filter(function (x) { return x[0] === u[0]; })[0];
    var cb = h('input', { type: 'checkbox', checked: !!has, onchange: paintDef });
    var f = h('input', { type: 'number', min: '1', placeholder: 'e.g. 12', value: has ? has[1] : '', style: 'width:70px;padding:6px;display:' + (u[0] === 'CS' || u[0] === 'DZ' ? 'inline-block' : 'none') });
    return { code: u[0], cb: cb, f: f, el: h('label', { class: 'permrow', style: 'align-items:center' }, cb, h('span', { style: 'min-width:60px' }, u[1]), (u[0] === 'CS' || u[0] === 'DZ') ? [h('span', { class: 'note' }, 'units in it:'), f] : null) };
  });
  var def = h('select', { style: 'width:auto' });
  function paintDef() {
    var cur = def.value || it.um; def.textContent = '';
    urows.filter(function (r) { return r.cb.checked; }).forEach(function (r) { def.append(h('option', { value: r.code, selected: r.code === cur }, r.code)); });
  }
  function paintPos() {
    pos.textContent = '';
    if (cat.value === '__new') {
      newCat.style.display = 'block';
      pos.append(h('option', { value: 'catend' }, 'Category at the very end of the list'));
      cats.forEach(function (c) { pos.append(h('option', { value: 'aftercat:' + c }, 'Category after: ' + c)); });
      return;
    }
    newCat.style.display = 'none';
    var inCat = ITEMS.filter(function (x) { return x.category === cat.value && x !== it; });
    if (!isNew && it.category === cat.value) pos.append(h('option', { value: 'keep' }, 'Keep its current place'));
    pos.append(h('option', { value: 'end' }, 'At the end of ' + cat.value), h('option', { value: 'start' }, 'At the start of ' + cat.value));
    inCat.forEach(function (x) { pos.append(h('option', { value: 'after:' + x.code }, 'After: ' + x.name + ' (' + x.code + ')')); });
  }
  cat.onchange = paintPos; paintPos(); paintDef();
  var msg = h('div', {});
  function lab(t, el) { return [h('label', { class: 'l' }, t), el]; }
  function save(btn) {
    msg.textContent = '';
    var c = clean(code.value), n = clean(name.value), category = cat.value === '__new' ? clean(newCat.value) : cat.value;
    var us = urows.filter(function (r) { return r.cb.checked; }).map(function (r) { return [r.code, (r.code === 'CS' || r.code === 'DZ') ? Math.max(1, Math.floor(+r.f.value || 1)) : 1]; });
    var csRow = urows.filter(function (r) { return r.code === 'CS' && r.cb.checked; })[0];
    var bad = (csRow && !(+csRow.f.value >= 1)) ? 'Enter how many units are in a case.' : !c ? 'Enter the item code.' : !n ? 'Enter the product name.' : !category ? 'Enter the category name.' : !us.length ? 'Tick at least one unit.' : (isNew && bySkuU[c.toUpperCase()]) ? 'Item code ' + c + ' already exists.' : '';
    if (bad) { msg.append(h('div', { class: 'banner bad', style: 'margin-top:10px' }, bad)); return; }
    var p = pos.value, sortVal;
    if (p === 'keep') sortVal = +it.sort;
    else if (p === 'catend') { var mx = null; ITEMS.forEach(function (x) { if (mx == null || +x.sort > mx) mx = +x.sort; }); sortVal = (mx || 0) + 10000; }
    else if (p.indexOf('aftercat:') === 0) { var cc = p.slice(9), lastC = null; ITEMS.forEach(function (x) { if (x.category === cc && x !== it) lastC = +x.sort; }); sortVal = sortBetween(lastC, nextAfter(lastC, it)); }
    else {
      var inCat = ITEMS.filter(function (x) { return x.category === category && x !== it; });
      if (!inCat.length) { var mx2 = null; ITEMS.forEach(function (x) { if (mx2 == null || +x.sort > mx2) mx2 = +x.sort; }); sortVal = (mx2 || 0) + 10000; }
      else if (p === 'start') sortVal = sortBetween(prevBefore(+inCat[0].sort, it), +inCat[0].sort);
      else if (p === 'end') { var last = +inCat[inCat.length - 1].sort; sortVal = sortBetween(last, nextAfter(last, it)); }
      else { var after = bySku[p.slice(6)]; sortVal = sortBetween(+after.sort, nextAfter(+after.sort, it)); }
    }
    var rec = { name: n, category: category, um: def.value || us[0][0], units: us, pack: clean(pack.value) || null, unit_upc: clean(uupc.value) || null, case_upc: clean(cupc.value) || null, note: clean(note.value) || null, active: act.checked, cust_units: custU.checked, sort: sortVal };
    btn.disabled = true;
    var q = isNew ? sb.from('items').insert(Object.assign({ code: c }, rec)) : sb.from('items').update(rec).eq('code', it.code);
    q.then(function (r) {
      btn.disabled = false;
      if (r.error) { msg.append(h('div', { class: 'banner bad', style: 'margin-top:10px' }, 'Not saved: ' + errMsg(r.error) + (/integer/i.test(errMsg(r.error)) ? '\n(Run the products SQL update first.)' : ''))); return; }
      closeModal(); pcat = category; reloadItems().then(function () { render(); toast((isNew ? 'Added ' : 'Saved ') + n); });
    });
  }
  var saveBtn = h('button', { class: 'btn', onclick: function () { save(saveBtn); } }, isNew ? 'Add product' : 'Save changes');
  modal(h('div', {}, h('h3', {}, isNew ? 'Add a product' : 'Edit product'),
    lab('Item code (must match Fidelio)', code), lab('Product name', name), lab('Category', cat), newCat, lab('Place in the list', pos),
    lab('Pack size', pack), h('label', { class: 'l' }, 'Units sellers can choose'), urows.map(function (r) { return r.el; }),
    h('div', { class: 'row', style: 'margin-top:8px' }, h('span', { class: 'note' }, 'Default unit:'), def),
    lab('Unit UPC', uupc), lab('Case UPC', cupc), lab('Note (shown in red to sellers)', note),
    h('label', { class: 'permrow' }, act, h('span', {}, 'Show this product to sellers')),
    h('label', { class: 'permrow' }, custU, h('span', {}, h('b', {}, 'Store accounts may also order this by the unit'), h('span', { class: 'note' }, ' – otherwise store (customer) logins can only order it by the case'))),
    msg, h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:14px' }, h('button', { class: 'btn sec', onclick: closeModal }, 'Cancel'), saveBtn)));
  document.getElementById('mbox').style.maxWidth = '560px';
}
function moveItem(it, dir) {
  var inCat = ITEMS.filter(function (x) { return x.category === it.category; }), i = inCat.indexOf(it), j = i + dir;
  if (j < 0 || j >= inCat.length) return;
  var other = inCat[j], a = +it.sort, b = +other.sort;
  Promise.all([sb.from('items').update({ sort: b }).eq('code', it.code), sb.from('items').update({ sort: a }).eq('code', other.code)]).then(function (rs) {
    var e = rs.filter(function (x) { return x.error; })[0];
    if (e) { info('Could not move', errMsg(e.error)); return; }
    it.sort = b; other.sort = a; setItems(ITEMS); render();
  });
}
function adminProducts(box) {
  var cats = allCats(); if (!pcat || cats.indexOf(pcat) < 0) pcat = cats[0] || '';
  var list = h('div', {});
  box.append(h('div', { class: 'card' }, h('div', { class: 'row' }, h('h2', { class: 'sp', style: 'margin:0' }, 'Products'), h('button', { class: 'btn', onclick: function () { productForm(null); } }, '+ Add product')),
    h('p', { class: 'note' }, 'The order here is the order on PDFs, picking slips and the Fidelio export. Use ▲ ▼ to move a product within its category, or Edit to change its details or category. Store (customer) logins order by the case only, unless you tick "🏪 Stores by unit" on a product.'),
    h('div', { class: 'row' }, h('select', { style: 'flex:1;min-width:180px', onchange: function (e) { pcat = e.target.value; pq = ''; render(); } }, cats.map(function (c) { return h('option', { value: c, selected: c === pcat }, c); })),
      h('input', { type: 'search', style: 'flex:2;min-width:180px', placeholder: 'Or search all products…', value: pq, oninput: function (e) { pq = e.target.value; fill(); } }))), list);
  function fill() {
    list.textContent = ''; var t = pq.trim().toLowerCase();
    var arr = t ? ITEMS.filter(function (it) { return (it.name + ' ' + it.code).toLowerCase().indexOf(t) >= 0; }).slice(0, 80) : ITEMS.filter(function (it) { return it.category === pcat; });
    arr.forEach(function (it, i) {
      var inCat = ITEMS.filter(function (x) { return x.category === it.category; }), k = inCat.indexOf(it);
      list.append(h('div', { class: 'item', style: 'flex-wrap:wrap' + (it.active ? '' : ';opacity:.55') },
        h('div', { style: 'display:flex;flex-direction:column;gap:2px' }, h('button', { class: 'btn sec sm', style: 'padding:2px 8px', disabled: k === 0, title: 'Move up', onclick: function () { moveItem(it, -1); } }, '▲'), h('button', { class: 'btn sec sm', style: 'padding:2px 8px', disabled: k === inCat.length - 1, title: 'Move down', onclick: function () { moveItem(it, 1); } }, '▼')),
        h('div', { class: 'nm', style: 'min-width:200px' }, h('b', {}, (t ? '' : (k + 1) + '. ') + it.name), h('span', {}, [it.code, it.pack, t ? it.category : '', unitOpts(it).join('/') + ' (default ' + defUnit(it) + ')'].filter(Boolean).join(' • ')), it.active ? null : h('span', { class: 'note' }, 'Hidden from sellers'), it.cust_units ? h('span', { class: 'note', style: 'color:var(--blue);font-weight:700' }, '🏪 Stores may order by unit too') : null, noteTag(it)),
        unitsOf(it).some(function (x) { return x[0] === 'CS'; }) && unitsOf(it).length > 1 ? h('label', { class: 'note', style: 'display:flex;gap:6px;align-items:center', title: 'Let store accounts order this by the unit' }, h('input', { type: 'checkbox', checked: !!it.cust_units, onchange: function (e) { var v = e.target.checked; sb.from('items').update({ cust_units: v }).eq('code', it.code).then(function (r) { if (r.error) { info('Not saved', errMsg(r.error)); e.target.checked = !v; return; } it.cust_units = v; toast(v ? 'Stores can now order ' + it.name + ' by the unit' : 'Stores: case only for ' + it.name); render(); }); } }), '🏪 Stores by unit') : null,
        h('button', { class: 'btn sec sm', onclick: function () { productForm(it); } }, '✎ Edit')));
    });
    if (!arr.length) list.append(h('div', { class: 'empty' }, 'No products here.'));
  }
  fill();
}
})();
