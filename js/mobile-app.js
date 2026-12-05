// js/mobile-app.js - SG Seest mobil-app (PWA)
// Del 1: PWA-grundlag - auth-gate, routing, installation, logout-beskyttelse.
// Del 2-5 udvider med Overblik, Sagen, Tid og Billeder (views-objektet udfyldes).
import { Auth } from './api.js';
import { queueCount, cacheClear } from './offline-queue.js';

// Versionsangivelse - vises nederst i Min profil og logs i konsollen.
// Husk at holde den i synk med CACHE_NAME i service-worker.js.
export const APP_VERSION = '1.9-mobil (SW v201)';
try { console.log('SG Seest mobil-app v' + APP_VERSION); } catch (e) { /* ok */ }

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function refreshIcons() { if (window.lucide) window.lucide.createIcons(); }

// ---------- Token (localStorage paa mobil) ----------
export function getToken() {
  try { return localStorage.getItem('token') || sessionStorage.getItem('token') || ''; }
  catch (e) { return sessionStorage.getItem('token') || ''; }
}
export function setToken(token) {
  try { localStorage.setItem('token', token); } catch (e) { /* privat tilstand */ }
  sessionStorage.setItem('token', token);
}
export function clearToken() {
  try { localStorage.removeItem('token'); } catch (e) { /* ignoreres */ }
  sessionStorage.removeItem('token');
}

// ---------- Toast ----------
let toastTimer = null;
export function toast(msg, isError) {
  const el = $('mToast');
  el.textContent = msg;
  el.className = 'm-toast show' + (isError ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'm-toast'; }, 3500);
}

// ---------- Routing ----------
export const views = {
  overblik: { title: 'SG Seest', render: renderOverblik },
  sag: { title: 'Sag', render: renderSag },
  tid: { title: 'Registrér tid', render: renderTid },
  profil: { title: 'Min profil', render: renderProfil },
};
export function registerView(name, def) { views[name] = def; }

// ---------- Mobil-API (oekonomi-frie /api/mobile/* endpoints + cache) ----------
import { cacheGet, cachePut } from './offline-queue.js';

export async function mobileApi(path, opts = {}) {
  const token = getToken();
  try {
    const res = await fetch(path, {
      ...opts,
      headers: {
        'Content-Type': 'application/json',
        Authorization: token ? `Bearer ${token}` : '',
        ...(opts.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || 'Fejl');
      err.status = res.status; // 401 = log ud; 503/net = behold alt
      throw err;
    }
    return data;
  } catch (err) {
    if (err && err.status) throw err;
    const e = new Error('Ingen internetforbindelse');
    e.offline = true;
    throw e;
  }
}

// ---------- Overblik ----------
let overblikFilter = 'all';
let overblikSearch = '';
let overblikCache = null;

async function renderOverblik() {
  let orders = null;
  let fromCache = false;
  try {
    orders = await mobileApi('/api/mobile/orders');
    overblikCache = orders;
    try { await cachePut('mobile:orders', orders); } catch (e) { /* cache-fejl er ok */ }
  } catch (err) {
    if (err.status === 401) { onUnauthorized(); return '<div class="m-spinner"></div>'; }
    if (err.status && err.status !== 503) {
      return '<div class="m-card">' + esc(err.message) + '</div>';
    }
    // offline/net-fejl: vis seneste cache
    try { orders = await cacheGet('mobile:orders'); } catch (e) { /* ignoreres */ }
    fromCache = !!orders;
    if (!orders) return '<div class="m-empty">Ingen internetforbindelse og ingen gemte sager endnu.<br><br>Åbn appen med internet første gang.</div>';
  }
  return overblikHtml(orders, fromCache);
}

function overblikHtml(orders, fromCache) {
  const chips = [
    { key: 'all', label: 'Alle igangværende' },
    { key: 'mine', label: 'Mine sager' },
  ];
  let list = orders;
  if (overblikFilter === 'mine') list = list.filter(o => o.my_order);
  const q = overblikSearch.trim().toLowerCase();
  if (q) {
    list = list.filter(o =>
      String(o.order_number || '').toLowerCase().includes(q) ||
      String(o.title || '').toLowerCase().includes(q) ||
      String(o.customer_name || '').toLowerCase().includes(q) ||
      String(o.order_address || '').toLowerCase().includes(q) ||
      String(o.order_postal_code || '').toLowerCase().includes(q)
    );
  }
  const rows = list.length
    ? list.map(o =>
        '<button class="m-order-row" data-id="' + o.id + '">' +
          '<span><span class="m-order-num">Sag ' + esc(o.order_number) + '</span>' +
          '<div class="m-order-name">' + esc(o.title) + ' · ' + esc(o.customer_name) + '</div>' +
          (o.my_order ? '<div class="m-order-name" style="color:#16A34A;font-weight:600">Min sag</div>' : '') + '</span>' +
          '<span class="m-order-stage">Igang</span>' +
        '</button>').join('')
    : '<div class="m-empty">Ingen sager matcher.</div>';
  return '<div class="m-search-row"><input class="m-input" id="mSearch" type="search" placeholder="Søg sagsnummer, kunde, adresse…" value="' + esc(overblikSearch) + '"></div>' +
    '<div class="m-filters">' + chips.map(c =>
      '<button class="m-filter-chip' + (overblikFilter === c.key ? ' active' : '') + '" data-filter="' + c.key + '">' + esc(c.label) + '</button>').join('') + '</div>' +
    (fromCache ? '<div class="m-offline-note" style="display:block">Viser senest hentede sager (offline).</div>' : '') +
    rows;
}

// Delegeret event-handling for Overblik (binds once)
document.addEventListener('input', (e) => {
  if (e.target && e.target.id === 'mSearch') {
    overblikSearch = e.target.value;
    const input = e.target;
    const pos = input.selectionStart;
    const { name } = parseHash();
    if (name === 'overblik') {
      const orders = overblikCache;
      if (orders) $('mView').innerHTML = overblikHtml(orders, document.body.classList.contains('is-offline'));
      refreshIcons();
      const again = $('mSearch');
      if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (err) { /* ok */ } }
    }
  }
});
document.addEventListener('click', async (e) => {
  const chip = e.target.closest && e.target.closest('.m-filter-chip');
  if (chip) {
    overblikFilter = chip.dataset.filter;
    const orders = overblikCache || await cacheGet('mobile:orders').catch(() => null);
    if (orders) {
      $('mView').innerHTML = overblikHtml(orders, document.body.classList.contains('is-offline'));
      refreshIcons();
    }
    return;
  }
  const row = e.target.closest && e.target.closest('.m-order-row');
  if (row) {
    overblikSearch = ''; // nulstil soegning naar man gaar ind paa en sag
    navigate('#/sag/' + row.dataset.id);
  }
});

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '') || 'overblik';
  const parts = h.split('/');
  return { name: parts[0], param: parts.slice(1).join('/') };
}

async function render() {
  if ($('mApp').style.display === 'none') return;
  const { name, param } = parseHash();
  const view = views[name] || views.overblik;
  $('mTitle').textContent = view.title;
  $('mBackBtn').style.display = (name === 'overblik') ? 'none' : 'flex';
  $('mMenuBtn').style.display = 'flex';
  try {
    $('mView').innerHTML = await view.render(param);
  } catch (err) {
    if (err && err.status === 401) { onUnauthorized(); return; }
    $('mView').innerHTML =
      '<div class="m-card"><p style="margin:0 0 10px">' + esc(err.message || 'Noget gik galt') + '</p>' +
      '<button class="m-btn m-btn-secondary" onclick="location.reload()">Prøv igen</button></div>';
  }
  refreshIcons();
}
export function navigate(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

// ---------- Auth-gate ----------
export function onUnauthorized() {
  // 401 raerer HVERKEN online-koen eller sags-cachen (som aftalt):
  // brugeren logges ud, men usendte data bevares til naeste login.
  clearToken();
  location.hash = '';
  showLogin();
}

async function checkAuth() {
  if (!getToken()) { showLogin(); return; }
  try {
    const { user } = await Auth.me();
    window.__currentUser = user;
    showApp();
  } catch (err) {
    if (err && err.status === 401) { onUnauthorized(); return; }
    // 503/netfejl: behold login og vis appen (data hentes naaar net findes)
    showApp();
  }
}

function showLogin() {
  $('mLoginView').style.display = 'block';
  $('mApp').style.display = 'none';
}
function showApp() {
  $('mLoginView').style.display = 'none';
  $('mApp').style.display = 'flex';
  render();
}

$('mLoginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msgEl = $('mLoginMsg');
  msgEl.className = 'm-login-msg';
  msgEl.textContent = 'Logger ind...';
  try {
    const { user, token } = await Auth.login($('mEmail').value.trim(), $('mPass').value);
    setToken(token);
    window.__currentUser = user;
    msgEl.textContent = '';
    showApp();
  } catch (err) {
    msgEl.className = 'm-login-msg error';
    msgEl.textContent = err.message || 'Forkert email eller adgangskode';
  }
});

// ---------- Burgermenu ----------
export function openMenu() {
  const menu = $('mMenu');
  const items = [
    { icon: 'layout-list', label: 'Overblik', hash: '#/overblik' },
    { icon: 'clock', label: 'Min tid', hash: '#/tid' },
    { icon: 'user', label: 'Min profil', hash: '#/profil' },
    'sep',
    { icon: 'download', label: 'Installér app', action: installApp, hideIfUnavailable: true },
    { icon: 'monitor', label: 'Vis fuld version', action: showFullVersion },
    { icon: 'log-out', label: 'Log ud', action: doLogout },
  ];
  menu.innerHTML = items.map((it, i) => {
    if (it === 'sep') return '<div class="m-menu-sep"></div>';
    if (it.hideIfUnavailable && !canInstall()) return '';
    return '<button class="m-menu-item" data-idx="' + i + '"><i data-lucide="' + it.icon + '"></i>' + esc(it.label) + '</button>';
  }).join('');
  $('mMenuOverlay').style.display = 'block';
  menu.style.display = 'flex';
  refreshIcons();
  menu.querySelectorAll('.m-menu-item').forEach(btn => {
    btn.addEventListener('click', async () => {
      const it = items[Number(btn.dataset.idx)];
      closeMenu();
      if (it.hash) navigate(it.hash);
      else if (it.action) await it.action();
    });
  });
}
function closeMenu() {
  $('mMenuOverlay').style.display = 'none';
  $('mMenu').style.display = 'none';
}
// "Vis fuld version": husk valget og ga til dashboard (virker til naeste login og direkte load)
function showFullVersion() {
  try { localStorage.setItem('visFuldVersion', '1'); } catch (e) { /* privat tilstand */ }
  window.location.href = 'dashboard.html';
}
$('mMenuBtn').addEventListener('click', openMenu);
$('mMenuOverlay').addEventListener('click', closeMenu);
$('mBackBtn').addEventListener('click', () => {
  if (history.length > 1) history.back();
  else navigate('#/overblik');
});

// ---------- Installation ----------
let iosBannerShown = false;
function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}
function canInstall() { return !!window.__deferredInstallPrompt; }
async function installApp() {
  const ok = await window.promptPwaInstall();
  if (!ok && isIos()) showIosBanner(true);
}
function showIosBanner(force) {
  if (iosBannerShown && !force) return;
  try {
    if (!force && localStorage.getItem('m-ios-install-seen')) return;
    localStorage.setItem('m-ios-install-seen', '1'); // vis kun EEN gang
  } catch (e) { /* localStorage utilgaengelig: vis bare banneret */ }
  if (!isIos() || isStandalone()) return;
  iosBannerShown = true;
  showBanner('Installér appen: Tryk på Del-knappen i Safari og vælg "Føj til hjemmeskærm".');
}
function showBanner(text) {
  if ($('mInstallBanner')) return;
  const b = document.createElement('div');
  b.className = 'm-banner';
  b.id = 'mInstallBanner';
  b.innerHTML = '<p>' + esc(text) + '</p><button class="m-banner-close" aria-label="Luk"><i data-lucide="x"></i></button>';
  document.body.appendChild(b);
  refreshIcons();
  b.querySelector('button').addEventListener('click', () => b.remove());
}
document.addEventListener('pwa-installable', () => {
  // Android: intet automatisk banner - knappen findes i menuen
});

// ---------- Logout ----------
export async function doLogout() {
  const queued = await queueCount();
  if (queued > 0) {
    const ok = confirm('Du har ' + queued + ' usendte registreringer i køen.\n\nDe forbliver gemt og sendes automatisk næste gang du er online. Vil du logge ud nu?');
    if (!ok) return;
  }
  // Bevidst logout: rydder sags-cache men ALDRIG koen
  try { await cacheClear(); } catch (e) { /* ignoreres */ }
  clearToken();
  location.hash = '';
  showLogin();
}

// ---------- Registrér tid (med offline-ko) ----------
import { queueAdd, queueList, queueRemove, cacheGet as qCacheGet, cachePut as qCachePut } from './offline-queue.js';
import { processQueue } from './mobile-sync.js';

// Tidstyper = eksisterende materiale-numre (samme som desktop Min Tid)
const TIME_TYPES = [
  { key: 'order', label: 'Ordre', matNum: '8000', entryType: 'order', cls: 'order' },
  { key: 'workshop', label: 'Værksted', matNum: '8000', entryType: 'workshop', cls: 'workshop' },
  { key: 'overtime', label: 'Overtid', matNum: '8001', entryType: 'order', cls: 'overtime' },
  { key: 'sick', label: 'Sygdom', matNum: '1', entryType: 'sick', cls: 'sick' },
];

function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function hoursBetween(start, end) {
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  return (eh * 60 + em - sh * 60 - sm) / 60;
}
async function getMaterialIds() {
  let materials = null;
  try {
    const res = await fetch('/api/materials', { headers: { Authorization: 'Bearer ' + getToken() } });
    if (res.ok) {
      materials = await res.json();
      try { await qCachePut('mobile:materials', materials); } catch (e) { /* ok */ }
    }
  } catch (e) { /* offline */ }
  if (!materials) {
    try { materials = await qCacheGet('mobile:materials'); } catch (e) { /* ignoreres */ }
  }
  const byNum = {};
  (materials || []).forEach(m => { byNum[String(m.material_number)] = m.id; });
  return byNum;
}

let tidState = { orderId: null, type: 'order', date: todayStr(), start: '07:00', end: '16:00', notes: '', dayOpen: false, weekAnchor: todayStr() };

// Uge-hjaelpere (uge = mandag-sondag)
const DAY_SHORT = ['Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lor', 'Son'];
function dateStrOf(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function mondayOf(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dateStrOf(d);
}
function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return dateStrOf(d);
}
function fmtDayNo(dateStr) {
  const [, m, dd] = dateStr.split('-');
  return Number(dd) + '/' + Number(m);
}
function hoursLabel(entries) {
  const t = entries.reduce((s, en) => s + (Number(en.duration_hours) || 0), 0);
  return t ? String(Math.round(t * 100) / 100).replace('.', ',') : '–';
}

async function renderTid(orderId) {
  tidState.orderId = orderId || null;
  if (orderId) tidState.dayOpen = true; // kom fra en sag: vis formen direkte
  const matIds = await getMaterialIds();
  window.__matIds = matIds;

  // Cachede sager til ordrenummer-vaelger (naar "Ordre" vaelges uden for en sag)
  let sagOptions = [];
  try {
    const o = await cacheGet('mobile:orders');
    if (Array.isArray(o)) sagOptions = o;
  } catch (e) { /* ignoreres */ }

  // Sagens titel (hvis koblet til en sag)
  let sagLine = '';
  if (orderId) {
    try {
      const cached = await cacheGet('mobile:order:' + orderId);
      if (cached && cached.order) sagLine = 'Sag ' + cached.order.order_number + ' · ' + cached.order.title;
    } catch (e) { /* ignoreres */ }
  }

  // Ugens registreringer (egne) - bruges baade til uge-gitteret og dags-detaljerne
  const weekStart = mondayOf(tidState.weekAnchor);
  const weekEnd = addDays(weekStart, 6);
  let weekEntries = [];
  try {
    const res = await fetch('/api/time-entries?start_date=' + weekStart + '&end_date=' + weekEnd, { headers: { Authorization: 'Bearer ' + getToken() } });
    if (res.ok) weekEntries = await res.json();
  } catch (e) { /* offline: vis hvad vi har */ }
  const entriesOn = (ds) => weekEntries.filter(en => en.date === ds);

  // Offline-ko: taeller ko-elementer med paa deres dag
  let queued = [];
  try { queued = await queueList(); } catch (e) { /* ignoreres */ }
  // Uge-strimmel (dag-vaelger) + dags-tidslinje med blokke i hojde efter antal timer
  const today = todayStr();
  const DAY_LONG = ['Søndag', 'Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag'];
  const qOnDay = queued.filter(it => it.kind === 'time' && it.payload && it.payload.date === tidState.date);
  const dayEns = entriesOn(tidState.date);
  const SCALE_START = 5, SCALE_END = 22, PX_PER_H = 56;

  const toMin = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  // Laanes-inddeling saa overlappende blokke laegger sig side om side
  const sorted = dayEns.slice().sort((a, b) => toMin(a.start_time) - toMin(b.start_time));
  const laneEnd = [];
  sorted.forEach(en => {
    let lane = laneEnd.findIndex(end => toMin(en.start_time) >= end);
    if (lane === -1) { lane = laneEnd.length; laneEnd.push(0); }
    en.__lane = lane;
    laneEnd[lane] = toMin(en.end_time);
  });
  const laneCount = Math.max(1, laneEnd.length);
  const totalMin = (SCALE_END - SCALE_START) * 60;
  const topOf = (en) => Math.max(0, (toMin(en.start_time) - SCALE_START * 60) / totalMin * 100);
  const heightPct = (en) => {
    const dur = Math.max(30, toMin(en.end_time) - toMin(en.start_time));
    return Math.min(100 - topOf(en), dur / totalMin * 100);
  };
  const blockCls = (en) => en.entry_type === 'sick' ? 'sick' : en.entry_type === 'workshop' ? 'workshop' : ((String(en.material_number) === '8001') ? 'overtime' : 'order');
  const blockLbl = (en) => en.entry_type === 'sick' ? 'Sygdom' : en.entry_type === 'workshop' ? 'Værksted' : (String(en.material_number) === '8001' ? 'Overtid' : (en.order_number ? en.order_number : 'Ordre'));

  let scaleHtml = '';
  for (let h = SCALE_START; h <= SCALE_END; h++) {
    scaleHtml += '<button class="m-tl-hour" style="top:calc(' + ((h - SCALE_START) * PX_PER_H) + 'px - 1px)" data-tidslot="' + h + '" aria-label="Registrer fra ' + h + ':00"><span>' + String(h).padStart(2, '0') + '</span></button>';
  }
  const blocksHtml = sorted.map(en =>
    '<button class="m-tl-block ' + blockCls(en) + '" style="top:' + topOf(en) + '%;height:calc(' + heightPct(en) + '% - 4px);left:calc(' + (en.__lane * 100 / laneCount) + '% + 3px);width:calc(' + (100 / laneCount) + '% - 6px)" data-tidentry="' + esc(String(en.id)) + '">' +
      '<b>(' + esc(String(en.duration_hours)) + ')</b> ' + esc(en.start_time || '') + '-' + esc(en.end_time || '') + '<br>' + esc(blockLbl(en)) +
      (en.notes ? '<br><span class="m-tl-notes">' + esc(en.notes) + '</span>' : '') +
    '</button>').join('') +
    qOnDay.map((it) => {
      const p = it.payload || {};
      return '<button class="m-tl-block workshop queued" style="top:' + topOf(p) + '%;height:calc(' + heightPct(p) + '% - 4px);left:3px;width:calc(100% - 6px)" data-tidq="' + esc(String(it.id)) + '">Venter i køen… ' + esc((p.start_time || '').slice(0, 5)) + '-' + esc((p.end_time || '').slice(0, 5)) + '</button>';
    }).join('');
  // id -> entry til redigering/sletning
  tidState._entriesById = {};
  sorted.forEach(en => { tidState._entriesById[String(en.id)] = en; });

  const selD = new Date(tidState.date + 'T12:00:00');
  const dayTitle = DAY_LONG[selD.getDay()] + '<br><span style="font-weight:400;font-size:12px;color:var(--m-muted)">' + fmtDayNo(tidState.date) + ' · Timer: ' + hoursLabel(dayEns) + ' t</span>';

  // Tynd dag-strimmel til hurtigt dags-hop (mandag-sondag i den valgte uge)
  const weekDaysHtml = [];
  for (let i = 0; i < 7; i++) {
    const ds = addDays(weekStart, i);
    const cls = ['m-day-col'];
    if (ds === today) cls.push('today');
    if (ds === tidState.date) cls.push('selected');
    weekDaysHtml.push('<button class="' + cls.join(' ') + '" data-tidday="' + ds + '">' +
      '<span class="m-day-name">' + DAY_SHORT[i] + '</span>' +
      '<span class="m-day-date">' + fmtDayNo(ds) + '</span>' +
      '<span class="m-day-hours">Timer: ' + hoursLabel(entriesOn(ds)) + '</span>' +
      '</button>');
  }

  const queueHtml = queued.length
    ? '<div class="m-card"><h2><i data-lucide="cloud-upload"></i>Venter på at blive sendt (' + queued.length + ')</h2>' +
      queued.map(it => {
        const p = it.payload || {};
        const tDef = TIME_TYPES.find(t => t.key === p.entry_type) || {};
        const label = it.kind === 'photo' ? 'Billede' : (tDef.label || p.entry_type);
        const cls = it.kind === 'photo' ? 'workshop' : (tDef.cls || 'order');
        const status = it.status === 'error' ? '<span style="color:var(--m-danger);font-size:13px">' + esc(it.error || 'Fejl') + '</span>' : '<span style="color:var(--m-muted);font-size:13px">Venter…</span>';
        return '<div class="m-entry-row"><span class="m-entry-type ' + cls + '">' + esc(label) + '</span>' +
          '<span class="m-entry-meta">' + esc(p.date || '') + (p.start_time ? ' ' + esc(p.start_time) + '–' + esc(p.end_time) : '') + '<br>' + status + '</span>' +
          '<button class="m-header-btn" data-del-queue="' + it.id + '" style="color:var(--m-muted)" aria-label="Slet fra kø"><i data-lucide="trash-2"></i></button></div>';
      }).join('') + '</div>'
    : '';

  // Dags-detaljer + formular (vises naar man trykker paa en dag eller kommer fra en sag)
  const existingToday = tidState.dayOpen ? entriesOn(tidState.date) : [];
  let formHtml = '';
  if (tidState.dayOpen) {
    const orderLabel = tidState.orderId ? (sagLine || 'Sag #' + tidState.orderId) : 'Ingen sag valgt (Værksted/Overtid/Sygdom)';
    formHtml = '<div class="m-modal-overlay" id="mTidModal"><div class="m-modal-card"><div class="m-card" style="margin:0"><h2><i data-lucide="' + ((tidState.editId || tidState.qEditId) ? 'pencil' : 'clock') + '"></i>' + ((tidState.editId || tidState.qEditId) ? 'Rediger registrering' : 'Ny registrering ' + esc(fmtDayNo(tidState.date))) + '</h2>' +
      '<div class="m-addr-label">Sag</div><div class="m-addr" style="margin-bottom:4px">' + esc(orderLabel) + '</div>' +
      '<label class="m-label" for="mTidDate">Dato</label><input class="m-input" type="date" id="mTidDate" value="' + tidState.date + '">' +
      '<label class="m-label" for="mTidType">Type</label><select class="m-select" id="mTidType">' +
        TIME_TYPES.map(t => '<option value="' + t.key + '"' + (tidState.type === t.key ? ' selected' : '') + '>' + t.label + '</option>').join('') + '</select>' +
      (tidState.type === 'order' && !tidState.orderId
        ? '<label class="m-label" for="mTidOrder">Ordrenummer (vælg sagen)</label><select class="m-select" id="mTidOrder">' +
          '<option value="">— vælg sag —</option>' +
          sagOptions.map(o => '<option value="' + esc(String(o.id)) + '"' + (String(tidState.selOrderId) === String(o.id) ? ' selected' : '') + '>' + esc(String(o.order_number || o.id)) + (o.title ? ' – ' + esc(o.title) : '') + '</option>').join('') +
          '</select>'
        : '') +
      '<div style="display:flex;gap:10px">' +
        '<div style="flex:1"><label class="m-label" for="mTidStart">Fra (fx 07:30)</label><input class="m-input" type="text" id="mTidStart" inputmode="numeric" maxlength="5" placeholder="07:30" value="' + esc(tidState.start) + '"></div>' +
        '<div style="flex:1"><label class="m-label" for="mTidEnd">Til (fx 15:00)</label><input class="m-input" type="text" id="mTidEnd" inputmode="numeric" maxlength="5" placeholder="15:00" value="' + esc(tidState.end) + '"></div>' +
      '</div>' +
      '<label class="m-label" for="mTidNotes">Bemærkning (valgfri)</label><textarea class="m-textarea" id="mTidNotes" rows="2"></textarea>' +
      '<button class="m-btn m-btn-block" id="mTidSave" style="margin-top:14px"><i data-lucide="check"></i>' + ((tidState.editId || tidState.qEditId) ? 'Opdater' : 'Gem registrering') + '</button>' +
      (tidState.editId ? '<button class="m-btn m-btn-danger m-btn-block" id="mTidDelete" data-tiddel="' + esc(String(tidState.editId)) + '" style="margin-top:8px"><i data-lucide="trash-2"></i>Slet registrering</button>' : '') +
      (tidState.qEditId ? '<button class="m-btn m-btn-danger m-btn-block" data-tidqdel="' + esc(String(tidState.qEditId)) + '" style="margin-top:8px"><i data-lucide="trash-2"></i>Slet (fjern fra køen)</button>' : '') +
      '<button class="m-btn m-btn-secondary m-btn-block" id="mTidClose" style="margin-top:8px"><i data-lucide="x"></i>Luk</button>' +
      (tidState.orderId ? '<button class="m-btn m-btn-secondary m-btn-block" id="mTidGoSag" style="margin-top:8px"><i data-lucide="undo-2"></i>Tilbage til sagen</button>' : '') +
      '</div>' +
      (existingToday.length ? '<div class="m-card" style="margin:10px 0 0"><h2><i data-lucide="list"></i>Registreret ' + esc(fmtDayNo(tidState.date)) + '</h2>' +
        existingToday.map(en => {
          const cls = en.entry_type === 'sick' ? 'sick' : en.entry_type === 'workshop' ? 'workshop' : ((String(en.material_number) === '8001') ? 'overtime' : 'order');
          const lbl = en.entry_type === 'sick' ? 'Sygdom' : en.entry_type === 'workshop' ? 'Værksted' : (String(en.material_number) === '8001' ? 'Overtid' : 'Ordre');
          return '<div class="m-entry-row"><span class="m-entry-type ' + cls + '">' + lbl + '</span>' +
            '<span class="m-entry-meta">' + esc(en.start_time || '') + '–' + esc(en.end_time || '') + '</span><span class="m-entry-hours">' + esc(String(en.duration_hours)) + ' t</span></div>';
        }).join('') + '</div>' : '') +
      '</div></div>';
  }

  return '<div class="m-card"><h2><i data-lucide="calendar-days"></i>Min tid</h2>' +
    '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">' +
      '<button class="m-header-btn" data-tidday-shift="-1" aria-label="Forrige dag"><i data-lucide="chevron-left"></i></button>' +
      '<span style="font-weight:700;font-size:14px;text-align:center;line-height:1.3">' + dayTitle + '</span>' +
      '<button class="m-header-btn" data-tidday-shift="1" aria-label="Næste dag"><i data-lucide="chevron-right"></i></button>' +
    '</div>' +
    '<div class="m-week-grid">' +
      weekDaysHtml.join('') +
    '</div>' +
    (tidState.date !== today ? '<button class="m-btn m-btn-secondary m-btn-block" data-tidday="' + today + '" style="margin-top:10px"><i data-lucide="calendar-check"></i>I dag</button>' : '') +
    '<div class="m-timeline" style="--pxh:' + PX_PER_H + 'px;height:' + ((SCALE_END - SCALE_START) * PX_PER_H) + 'px">' +
      scaleHtml + blocksHtml +
    '</div>' +
    '<button class="m-btn m-btn-block" id="mTidOpen" style="margin-top:12px"><i data-lucide="plus"></i>Registrér tid</button>' +
    '<p style="margin:10px 0 0;font-size:13px;color:var(--m-muted)">Swipe venstre/højre for at skifte dag.</p>' +
    '</div>' +
    formHtml +
    queueHtml;
}

// Tid: form-state + gem (delegeret handlers)
document.addEventListener('change', (e) => {
  const map = { mTidDate: 'date', mTidStart: 'start', mTidEnd: 'end' };
  if (map[e.target.id]) tidState[map[e.target.id]] = e.target.value;
  if (e.target.id === 'mTidType') { tidState.type = e.target.value; render(); }
  if (e.target.id === 'mTidOrder') tidState.selOrderId = e.target.value;
});
// Fra/Til: mask HH:MM – kolon kan ikke slettes, der kan kun tastes tal
document.addEventListener('input', (e) => {
  if (e.target.id !== 'mTidStart' && e.target.id !== 'mTidEnd') return;
  const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
  const v = digits.length === 0 ? '' : (digits.length <= 2 ? digits + ':' : digits.slice(0, 2) + ':' + digits.slice(2));
  e.target.value = v;
  tidState[e.target.id === 'mTidStart' ? 'start' : 'end'] = v;
});
document.addEventListener('click', async (e) => {
  const delBtn = e.target.closest && e.target.closest('[data-del-queue]');
  if (delBtn) {
    await queueRemove(Number(delBtn.dataset.delQueue));
    render();
    return;
  }
  if (e.target.closest && e.target.closest('#mTidGoSag')) {
    navigate('#/sag/' + tidState.orderId);
    return;
  }
  const weekBtn = e.target.closest && e.target.closest('[data-tidday-shift]');
  if (weekBtn) {
    const off = Number(weekBtn.dataset.tiddayShift);
    tidState.date = off === 0 ? todayStr() : addDays(tidState.date, off);
    tidState.weekAnchor = tidState.date;
    tidState.dayOpen = false;
    render();
    return;
  }
  const entBtn = e.target.closest && e.target.closest('[data-tidentry]');
  if (entBtn) {
    const en = (tidState._entriesById || {})[entBtn.dataset.tidentry];
    if (en) {
      tidState.qEditId = null;
      tidState.editId = en.id;
      tidState.date = en.date;
      tidState.weekAnchor = en.date;
      tidState.type = en.entry_type === 'sick' ? 'sick' : en.entry_type === 'workshop' ? 'workshop' : ((String(en.material_number) === '8001') ? 'overtime' : 'order');
      tidState.selOrderId = en.order_id ? String(en.order_id) : '';
      tidState.start = en.start_time || '07:00';
      tidState.end = en.end_time || '16:00';
      tidState.notes = en.notes || '';
      tidState.dayOpen = true;
      render();
    }
    return;
  }
  const qBtn = e.target.closest && e.target.closest('[data-tidq]');
  if (qBtn) {
    let it = null;
    try {
      const items = await queueList();
      it = items.find(x => String(x.id) === qBtn.dataset.tidq);
    } catch (err) { /* ignoreres */ }
    if (it && it.payload) {
      const p = it.payload;
      tidState.editId = null;
      tidState.qEditId = it.id;
      tidState.date = p.date || tidState.date;
      tidState.weekAnchor = tidState.date;
      const pMat = String(p.material_number || p.material_id || '');
      tidState.type = p.entry_type === 'sick' ? 'sick' : p.entry_type === 'workshop' ? 'workshop' : (pMat === '8001' ? 'overtime' : 'order');
      tidState.selOrderId = p.order_id ? String(p.order_id) : '';
      tidState.start = (p.start_time || '07:00').slice(0, 5);
      tidState.end = (p.end_time || '16:00').slice(0, 5);
      tidState.notes = p.notes || '';
      tidState.dayOpen = true;
      render();
    } else { toast('Kunne ikke finde kø-elementet', true); }
    return;
  }
  const qDelBtn = e.target.closest && e.target.closest('[data-tidqdel]');
  if (qDelBtn) {
    if (!confirm('Slet denne registrering (fjern fra køen)?')) return;
    await queueRemove(Number(qDelBtn.dataset.tidqdel));
    toast('Registrering slettet');
    tidState.dayOpen = false;
    tidState.qEditId = null;
    render();
    return;
  }
  const slotBtn = e.target.closest && e.target.closest('[data-tidslot]');
  if (slotBtn) {
    const h = Number(slotBtn.dataset.tidslot);
    tidState.editId = null;
    tidState.qEditId = null;
    tidState.dayOpen = true;
    tidState.start = String(h).padStart(2, '0') + ':00';
    tidState.end = String(Math.min(h + 1, 23)).padStart(2, '0') + ':00';
    render();
    return;
  }
  if (e.target.id === 'mTidModal') {
    tidState.dayOpen = false;
    tidState.editId = null;
    tidState.qEditId = null;
    render();
    return;
  }
  const delTimeBtn = e.target.closest && e.target.closest('[data-tiddel]');
  if (delTimeBtn) {
    if (!confirm('Slet denne registrering?')) return;
    if (!navigator.onLine) { toast('Sletning kræver internet', true); return; }
    try {
      const res = await fetch('/api/time-entries/' + delTimeBtn.dataset.tiddel, { method: 'DELETE', headers: { Authorization: 'Bearer ' + getToken() } });
      if (res.status === 401) { onUnauthorized(); return; }
      if (!res.ok) throw new Error('Kunne ikke slette');
      toast('Registrering slettet');
      tidState.dayOpen = false;
      tidState.editId = null;
      tidState.qEditId = null;
      render();
    } catch (err) { toast(err.message || 'Kunne ikke slette', true); }
    return;
  }
  const openBtn = e.target.closest && e.target.closest('#mTidOpen');
  if (openBtn) {
    tidState.editId = null;
    tidState.qEditId = null;
    tidState.dayOpen = true;
    tidState.start = '07:00';
    tidState.end = '16:00';
    render();
    return;
  }
  const dayBtn = e.target.closest && e.target.closest('[data-tidday]');
  if (dayBtn) {
    tidState.date = dayBtn.dataset.tidday;
    tidState.weekAnchor = tidState.date;
    tidState.dayOpen = false;
    tidState.notes = '';
    render();
    return;
  }
  if (e.target.closest && e.target.closest('#mTidClose')) {
    tidState.dayOpen = false;
    render();
    return;
  }
  if (!e.target.closest || !e.target.closest('#mTidSave')) return;
  await saveTimeEntry();
});

async function saveTimeEntry() {
  const date = $('mTidDate') ? $('mTidDate').value : tidState.date;
  const start = $('mTidStart') ? $('mTidStart').value : tidState.start;
  const end = $('mTidEnd') ? $('mTidEnd').value : tidState.end;
  const notesEl = $('mTidNotes');
  const notes = notesEl ? notesEl.value : '';
  tidState.date = date; tidState.start = start; tidState.end = end; tidState.notes = notes;

  if (!date || !start || !end) { toast('Udfyld dato, fra og til', true); return; }
  const timeRe = /^([01]?\d|2[0-3]):[0-5]\d$/;
  if (!timeRe.test(start) || !timeRe.test(end)) { toast('Skriv tid som HH:MM (fx 07:30 og 15:00)', true); return; }
  const hours = hoursBetween(start, end);
  if (hours <= 0) { toast('Sluttid skal være efter starttid', true); return; }
  if (hours > 16 && !confirm('Du registrerer ' + hours.toFixed(1) + ' timer. Er det korrekt?')) return;

  const typeDef = TIME_TYPES.find(t => t.key === tidState.type);
  // Ordre kraever en valgt sag: fra sagsskærmen (orderId) eller ordrenummer-vaelgeren
  if (typeDef.key === 'order' && !tidState.orderId) {
    const sel = $('mTidOrder');
    const chosen = sel && sel.value ? Number(sel.value) : (tidState.selOrderId ? Number(tidState.selOrderId) : null);
    if (!chosen) { toast('Vælg sag / ordrenummer i listen', true); return; }
    tidState.selOrderId = chosen;
  }
  const effectiveOrderId = tidState.orderId || (typeDef.key === 'order' && tidState.selOrderId ? Number(tidState.selOrderId) : null);
  const matId = (window.__matIds || {})[typeDef.matNum];
  if (!matId) { toast('Tidstypens materiale (' + typeDef.matNum + ') findes ikke – opret det under Materialer', true); return; }

  // Overlap-advarsel (kun online)
  if (navigator.onLine) {
    try {
      const res = await fetch('/api/time-entries?start_date=' + date + '&end_date=' + date, { headers: { Authorization: 'Bearer ' + getToken() } });
      if (res.ok) {
        const entries = await res.json();
        // Den post der redigeres taelles ikke med som overlap med sig selv
        const others = entries.filter(en => String(en.id) !== String(tidState.editId));
        const overlap = others.some(en => hoursBetween(start, en.end_time) > 0 && hoursBetween(en.start_time, end) > 0);
        if (overlap && !confirm('Registreringen overlapper med en anden registrering samme dag. Gem alligevel?')) return;
      }
    } catch (err) { /* offline: ingen overlap-tjek */ }
  }

  const payload = {
    order_id: (typeDef.key === 'order' || typeDef.key === 'overtime') ? effectiveOrderId : null,
    material_id: matId,
    date, start_time: start, end_time: end, notes,
    entry_type: typeDef.entryType,
  };
  const clientId = 't-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);

  // Redigering af element i offline-koen: opdater koen lokalt
  if (tidState.qEditId) {
    const oldQId = tidState.qEditId;
    tidState.qEditId = null;
    tidState.dayOpen = false;
    await queueRemove(Number(oldQId));
    await queueAdd({ kind: 'time', orderId: tidState.orderId, clientId, payload, blobBytes: 0, status: 'pending', createdAt: Date.now() });
    toast('Opdateret – sendes når du er online');
    render();
    return;
  }

  // Redigering: PUT (kraever internet)
  if (tidState.editId) {
    if (!navigator.onLine) { toast('Redigering kræver internet', true); return; }
    try {
      const res = await fetch('/api/time-entries/' + tidState.editId, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + getToken() },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) { onUnauthorized(); return; }
      if (!res.ok) throw new Error(data.error || 'Kunne ikke opdatere');
      toast('Registrering opdateret');
      tidState.editId = null;
      tidState.dayOpen = false;
      render();
      return;
    } catch (err) {
      toast(err.message || 'Kunne ikke opdatere', true);
      return;
    }
  }

  if (navigator.onLine) {
    try {
      const res = await fetch('/api/time-entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + getToken() },
        body: JSON.stringify({ ...payload, client_id: clientId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Kunne ikke gemme');
      toast(data.duplicate ? 'Allerede registreret' : 'Registrering gemt');
      tidState.notes = '';
      render();
      return;
    } catch (err) {
      if (err.status === 401) { onUnauthorized(); return; }
      if (err.status && err.status < 500 && err.status !== 503) {
        toast(err.message, true);
        return;
      }
      // net/503: laeg i koen i stedet (fortsaetter nedenfor)
    }
  }

  // Offline (eller net fejlede): laeg i koen
  try {
    await queueAdd({ kind: 'time', orderId: tidState.orderId, clientId, payload, blobBytes: 0, status: 'pending', createdAt: Date.now() });
    toast('Gemt offline – sendes automatisk når der er internet');
    tidState.notes = '';
    render();
  } catch (err) {
    toast(err.message, true);
  }
}

// Ko-opdateringer: genrender tid/profil naar noget er sendt
document.addEventListener('queue-updated', () => {
  const { name } = parseHash();
  if (name === 'tid' || name === 'profil') render();
});

// ---------- Sagen ----------
let sagData = null;

async function renderSag(id) {
  let data = null;
  let fromCache = false;
  try {
    data = await mobileApi('/api/mobile/orders/' + id);
    sagData = data;
    try { await cachePut('mobile:order:' + id, data); } catch (e) { /* ok */ }
  } catch (err) {
    if (err.status === 401) { onUnauthorized(); return '<div class="m-spinner"></div>'; }
    if (err.status && err.status !== 503) return '<div class="m-empty">' + esc(err.message) + '</div>';
    try { data = await cacheGet('mobile:order:' + id); } catch (e) { /* ignoreres */ }
    fromCache = !!data;
    if (!data) return '<div class="m-empty">Ingen internetforbindelse og sagen er ikke gemt offline endnu.</div>';
  }
  const o = data.order;
  const addr = [o.order_address, [o.order_postal_code, o.order_city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const mapUrl = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    ? 'https://maps.apple.com/?q=' + encodeURIComponent(addr)                                   // iOS: Apple Kort
    : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(addr);             // Android/others: Google Maps
  const tel = data.contact && data.contact.contact_phone
    ? 'tel:' + String(data.contact.contact_phone).replace(/[\s()\-.]/g, '')
    : null;

  const photosHtml = data.photos.length
    ? '<div class="m-photos">' + data.photos.map(p =>
        '<button class="m-photo" data-doc="' + p.id + '" data-order="' + o.id + '" aria-label="' + esc(p.original_name) + '"><img src="' + p.file_path + '" alt="' + esc(p.original_name) + '" loading="lazy" onerror="window.__photoFallback(this,\'' + o.id + '\',\'' + p.id + '\')"></button>').join('') + '</div>'
    : '<div class="m-empty" style="padding:16px">Ingen billeder endnu.</div>';
  const docsHtml = data.documents.length
    ? data.documents.map(d =>
        '<button class="m-menu-item" data-doc="' + d.id + '" data-order="' + o.id + '"><i data-lucide="file-text"></i><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(d.original_name) + '</span><i data-lucide="chevron-right" style="width:16px;height:16px"></i></button>').join('')
    : '<div class="m-empty" style="padding:16px">Ingen dokumenter.</div>';

  return (fromCache ? '<div class="m-offline-note" style="display:block">Viser sagen fra offline-lager.</div>' : '') +
    '<div class="m-card">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
        '<h2 style="margin:0">Sag ' + esc(o.order_number) + '</h2>' +
        '<span class="m-order-stage">Igang</span>' +
      '</div>' +
      '<div style="font-weight:700;font-size:17px;margin-top:8px">' + esc(o.title) + '</div>' +
      '<div class="m-order-name">' + esc(o.customer_name) + '</div>' +
    '</div>' +
    (addr ? '<div class="m-card"><h2><i data-lucide="map-pin"></i>Adresse</h2><div class="m-addr">' + esc(addr) + '</div>' +
      '<div class="m-action-row" style="margin-top:12px">' +
        '<a class="m-action-btn" href="' + esc(mapUrl) + '" target="_blank" rel="noopener"><i data-lucide="map"></i>Åbn i kort</a>' +
        (tel ? '<a class="m-action-btn" href="' + esc(tel) + '"><i data-lucide="phone"></i>Ring</a>' : '') +
      '</div>' +
      (data.contact && data.contact.contact_name ? '<div style="margin-top:10px;font-size:14px;color:var(--m-muted)">Kontakt: ' + esc(data.contact.contact_name) + (data.contact.contact_phone ? ' · ' + esc(data.contact.contact_phone) : '') + '</div>' : '') +
    '</div>' : '') +
    (o.notes ? '<div class="m-card"><h2><i data-lucide="align-left"></i>Beskrivelse</h2><div style="font-size:15px;line-height:1.55;white-space:pre-wrap">' + esc(o.notes) + '</div></div>' : '') +
    '<div class="m-card"><h2><i data-lucide="image"></i>Billeder</h2>' + photosHtml + '</div>' +
    '<div class="m-card"><h2><i data-lucide="folder"></i>Dokumenter</h2>' + docsHtml + '</div>' +
    '<button class="m-btn m-btn-block" id="mRegisterTime" data-order="' + o.id + '" style="margin-top:4px"><i data-lucide="clock"></i>Registrér tid på sagen</button>' +
    '<input type="file" id="mPhotoInput" accept="image/*" capture="environment" multiple style="display:none">' +
    '<input type="file" id="mGalleryInput" accept="image/*" multiple style="display:none">' +
    '<div style="display:flex;gap:10px;margin-top:8px">' +
      '<button class="m-btn m-btn-secondary" id="mUploadPhoto" style="flex:1"><i data-lucide="camera"></i>Tag billede</button>' +
      '<button class="m-btn m-btn-secondary" id="mUploadGallery" style="flex:1"><i data-lucide="image-plus"></i>Vælg fra galleri</button>' +
    '</div>' +
    '<div id="mUploadStatus" style="margin-top:8px;font-size:13px;color:var(--m-muted);display:none"></div>';
}

// Foto-upload: formindskes til max 1600px / JPEG 0.8 foer sending eller ko-laeggning.
// HEIC (iPhone) kan ikke dekodes af canvas - gives en klar fejlbesked.
async function downscaleImage(file) {
  const isHeic = /\.hei[cf]$/i.test(file.name || '') || /hei[cf]/i.test(file.type || '');
  if (isHeic) throw new Error('iPhone-billeder i HEIC-format kan ikke uploades her. Indstillinger → Kamera → Formater → "Mest kompatible", eller del billedet som JPEG.');
  if (!file.type || !file.type.startsWith('image/')) throw new Error('Kun billeder kan uploades');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.8));
  if (!blob) throw new Error('Kunne ikke behandle billedet');
  return blob;
}

document.addEventListener('click', async (e) => {
  const photoBtn = e.target.closest && e.target.closest('#mUploadPhoto');
  if (photoBtn) {
    const input = $('mPhotoInput');
    if (input) input.click();
    return;
  }
  const galleryBtn = e.target.closest && e.target.closest('#mUploadGallery');
  if (galleryBtn) {
    const input = $('mGalleryInput');
    if (input) input.click();
    return;
  }
  if (e.target.closest && e.target.closest('#mRegisterTime')) { /* haandteres af eerste listener */ }
});

document.addEventListener('change', async (e) => {
  if ((e.target.id !== 'mPhotoInput' && e.target.id !== 'mGalleryInput') || !e.target.files || !e.target.files.length) return;
  const orderId = (parseHash().name === 'sag') ? Number(parseHash().param) : (sagData && sagData.order ? sagData.order.id : null);
  if (!orderId) return;
  const statusEl = $('mUploadStatus');
  const show = (msg, bad) => {
    if (!statusEl) { toast(msg, bad); return; }
    statusEl.style.display = 'block';
    statusEl.style.color = bad ? 'var(--m-danger)' : 'var(--m-muted)';
    statusEl.textContent = msg;
  };
  let queuedCount = 0, sentCount = 0, failMsg = null;
  for (const file of Array.from(e.target.files)) {
    let blob;
    try { blob = await downscaleImage(file); }
    catch (err) { failMsg = err.message; continue; }
    const clientId = 'p-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
    const payload = { orderId, filename: 'billede-' + clientId.slice(2, 12) + '.jpg' };
    if (navigator.onLine) {
      try {
        const fd = new FormData();
        fd.append('file', blob, payload.filename);
        fd.append('document_type', 'photo');
        fd.append('client_id', clientId);
        const res = await fetch('/api/orders/' + orderId + '/documents', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + getToken() },
          body: fd,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Upload fejlede');
        sentCount++;
        continue;
      } catch (err) {
        if (err.status === 401) { onUnauthorized(); return; }
        if (err.status && err.status < 500 && err.status !== 503) { failMsg = err.message; continue; }
        // net/503: falder gennem til koen
      }
    }
    try {
      await queueAdd({ kind: 'photo', orderId, clientId, payload, blob, blobBytes: blob.size, status: 'pending', createdAt: Date.now() });
      queuedCount++;
    } catch (err) {
      failMsg = err.message;
    }
  }
  e.target.value = '';
  const parts = [];
  if (sentCount) parts.push(sentCount + ' uploadet');
  if (queuedCount) parts.push(queuedCount + ' gemt offline');
  if (failMsg) show(failMsg, true);
  else if (parts.length) show(parts.join(' · '));
  if (sentCount || queuedCount) render();
});

// Klik: dokument/billede aabnes via auth-fetch (token i header), tid-knap gaar til tid-view
document.addEventListener('click', async (e) => {
  const timeBtn = e.target.closest && e.target.closest('#mRegisterTime');
  if (timeBtn) { navigate('#/tid/' + timeBtn.dataset.order); return; }
  const docBtn = e.target.closest && e.target.closest('[data-doc]');
  if (docBtn) {
    const url = '/api/orders/' + docBtn.dataset.order + '/documents/' + docBtn.dataset.doc + '/content';
    try {
      const token = getToken();
      const res = await fetch(url, { headers: { Authorization: token ? 'Bearer ' + token : '' } });
      if (!res.ok) throw new Error('Kunne ikke hente fil');
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      window.open(objUrl, '_blank');
      setTimeout(() => URL.revokeObjectURL(objUrl), 60000);
    } catch (err) {
      toast(err.message || 'Kunne ikke åbne filen', true);
    }
  }
});

// Fallback: hent billede via auth-fetch (R2-lagrede filer kan ikke ses direkte via /uploads/)
window.__photoFallback = async function (imgEl, orderId, docId) {
  try {
    const token = getToken();
    const res = await fetch('/api/orders/' + orderId + '/documents/' + docId + '/content', { headers: { Authorization: token ? 'Bearer ' + token : '' } });
    if (!res.ok) throw new Error('ikke fundet');
    const blob = await res.blob();
    imgEl.src = URL.createObjectURL(blob);
  } catch (e) {
    imgEl.parentNode.style.display = 'none';
  }
};

// Swipe hojre/venstre paa tidslinjen = forrige/naeste dag
(function () {
  let sx = 0, sy = 0, onTl = false;
  document.addEventListener('touchstart', (e) => {
    const tl = e.target.closest && e.target.closest('.m-timeline');
    onTl = !!tl;
    if (onTl) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!onTl) return;
    onTl = false;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy)) return;
    tidState.date = addDays(tidState.date, dx < 0 ? 1 : -1);
    tidState.weekAnchor = tidState.date;
    tidState.dayOpen = false;
    render();
  });
})();

(function () {
  let startY = 0, pulling = false, dist = 0;
  const THRESHOLD = 80;
  let el = document.getElementById('mPullRefresh');
  if (!el) {
    el = document.createElement('div');
    el.id = 'mPullRefresh';
    el.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 15.3-6.4L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.3 6.4L3 16"/><path d="M3 21v-5h5"/></svg>';
    document.body.appendChild(el);
  }
  const scrollRoot = () => window.scrollY || document.documentElement.scrollTop || 0;
  document.addEventListener('touchstart', (e) => {
    if (scrollRoot() > 0) { pulling = false; return; }
    startY = e.touches[0].clientY;
    pulling = true;
    dist = 0;
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!pulling) return;
    dist = e.touches[0].clientY - startY;
    if (dist <= 0) { el.classList.remove('visible', 'ready'); return; }
    if (scrollRoot() > 0) { pulling = false; el.classList.remove('visible', 'ready'); return; }
    const shown = Math.min(dist * 0.5, THRESHOLD);
    el.style.transform = 'translateY(' + shown + 'px)';
    el.classList.add('visible');
    el.classList.toggle('ready', dist >= THRESHOLD);
  }, { passive: true });
  document.addEventListener('touchend', async () => {
    if (!pulling) return;
    pulling = false;
    const ready = dist >= THRESHOLD;
    el.classList.remove('ready');
    if (ready) {
      el.classList.add('spinning');
      el.style.transform = 'translateY(56px)';
      try { await processQueue(); } catch (err) { /* koen proever igen senere */ }
      await render();
      toast('Opdateret');
      setTimeout(() => {
        el.classList.remove('visible', 'spinning');
        el.style.transform = '';
      }, 600);
    } else {
      el.classList.remove('visible');
      el.style.transform = '';
    }
  });
})();


// ---------- Min profil ----------
async function renderProfil() {
  let user = window.__currentUser || null;
  try {
    const r = await mobileApi('/api/users/me');
    user = r.user;
    window.__currentUser = user;
  } catch (err) {
    if (err.status === 401) { onUnauthorized(); return '<div class="m-spinner"></div>'; }
    if (!user) return '<div class="m-empty">Kunne ikke hente profil (' + esc(err.message) + ')</div>';
  }
  const initials = (user.name || '').split(/\s+/).map(s => s[0]).join('').slice(0, 2).toUpperCase();
  const queued = await queueCount();
  return '<div class="m-card" style="text-align:center">' +
    '<div style="width:64px;height:64px;border-radius:50%;background:#2D3139;color:#fff;font-weight:700;font-size:22px;display:flex;align-items:center;justify-content:center;margin:0 auto 10px">' + esc(initials) + '</div>' +
    '<div style="font-weight:700;font-size:17px">' + esc(user.name) + '</div>' +
    '<div style="color:var(--m-muted);font-size:14px;margin-top:2px">' + esc(user.email) + '</div>' +
    (user.position ? '<div style="color:var(--m-muted);font-size:14px">' + esc(user.position) + (user.department ? ' · ' + esc(user.department) : '') + '</div>' : '') +
    '</div>' +
    '<div style="text-align:center;color:var(--m-muted);font-size:12px;margin:2px 0 10px">App v' + esc(APP_VERSION) + '</div>' +
    '<div class="m-card"><h2><i data-lucide="package"></i>Offline-kø</h2>' +
    '<p style="margin:0;font-size:15px">' + (queued > 0 ? queued + ' element(er) venter på at blive sendt. De sendes automatisk når der er internet.' : 'Køen er tom – alt er sendt.') + '</p></div>' +
    '<div class="m-card"><h2><i data-lucide="shield"></i>Sikkerhed</h2>' +
    '<p style="margin:0 0 10px;font-size:14px;color:var(--m-muted)">Logger ud på ALLE enheder (telefon, tablet, pc). Alle skal logge ind igen.</p>' +
    '<button class="m-btn m-btn-danger m-btn-block" id="mLogoutAll"><i data-lucide="log-out"></i>Log ud fra alle enheder</button></div>';
}

// Log ud fra alle enheder (taeller users.token_version op server-side)
document.addEventListener('click', async (e) => {
  if (!e.target.closest || !e.target.closest('#mLogoutAll')) return;
  const queued = await queueCount();
  if (queued > 0 && !confirm('Du har ' + queued + ' usendte elementer i køen. "Log ud fra alle enheder" sletter IKKE køen – den sendes ved næste login. Fortsæt?')) return;
  try {
    await mobileApi('/api/auth/logout-all', { method: 'POST' });
    toast('Du er nu logget ud på alle enheder');
  } catch (err) {
    if (err.status === 401) { /* allerede ugyldigt - fortsæt til lokal logout */ }
    else { toast(err.message, true); return; }
  }
  try { await cacheClear(); } catch (err2) { /* ignoreres */ }
  clearToken();
  location.hash = '';
  showLogin();
});

function updateOnline() {
  document.body.classList.toggle('is-offline', !navigator.onLine);
  if (navigator.onLine) {
    import('./mobile-sync.js').then(m => { if (m.processQueue) m.processQueue(); }).catch(() => { /* kommer i Del 4-5 */ });
  }
}
window.addEventListener('online', updateOnline);
window.addEventListener('offline', updateOnline);

// ---------- Boot ----------
window.addEventListener('hashchange', render);
updateOnline();
checkAuth();
