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
  overblik: { title: 'SG Seest', render: async () => '<div class="m-spinner"></div>' },
  sag: { title: 'Sag', render: async () => '<div class="m-spinner"></div>' },
  tid: { title: 'Registrér tid', render: async () => '<div class="m-spinner"></div>' },
  profil: { title: 'Min profil', render: async () => '<div class="m-spinner"></div>' },
};
export function registerView(name, def) { views[name] = def; }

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

// ---------- Net-status ----------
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
