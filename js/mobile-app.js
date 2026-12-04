// js/mobile-app.js - SG Seest mobil-app (PWA)
// Del 1: PWA-grundlag - auth-gate, routing, installation, logout-beskyttelse.
// Del 2-5 udvider med Overblik, Sagen, Tid og Billeder (views-objektet udfyldes).
import { Auth } from './api.js';
import { queueCount, cacheClear } from './offline-queue.js';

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
  tid: { title: 'Registrér tid', render: async () => '<div class="m-spinner"></div>' }, // udfyldes i Del 4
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
    { icon: 'user', label: 'Min profil', hash: '#/profil' },
    'sep',
    { icon: 'download', label: 'Installér app', action: installApp, hideIfUnavailable: true },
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
    '<!-- Upload-knap tilfoejes i Del 5 -->';
}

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
