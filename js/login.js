// js/login.js
import { Auth } from './api.js';

// Mobil (under ca. 700 px eller installeret PWA): token i localStorage + mobil-app.
// Desktop beholder sessionStorage som hidtil.
function isMobileDevice() {
  return window.matchMedia('(max-width: 700px)').matches ||
    window.navigator.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches;
}
function storeSession(user, token) {
  if (isMobileDevice()) {
    try { localStorage.setItem('token', token); } catch (e) { /* privat tilstand: falder tilbage */ }
    sessionStorage.setItem('token', token);
    sessionStorage.setItem('currentUser', JSON.stringify(user));
    // "Vis fuld version"-valget fra mobilappen respekteres: ga til dashboard trods lille skærm
    let fuldVersion = false;
    try { fuldVersion = localStorage.getItem('visFuldVersion') === '1'; } catch (e) { /* ok */ }
    return fuldVersion ? 'dashboard.html' : 'mobile.html';
  }
  sessionStorage.setItem('token', token);
  sessionStorage.setItem('currentUser', JSON.stringify(user)); // Must be 'currentUser' for dashboard.js
  return 'dashboard.html';
}

const form = document.getElementById('loginForm');
const emailEl = document.getElementById('email');
const passEl = document.getElementById('password');
const msgEl = document.getElementById('message');

// Login formular
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  msgEl.textContent = 'Logger ind...';
  msgEl.className = 'message';
  msgEl.style.display = 'block';
  
  try {
    const { user, token } = await Auth.login(emailEl.value.trim(), passEl.value);
    const dest = storeSession(user, token);
    
    msgEl.textContent = 'Login succesfuldt! Omdirigerer...';
    msgEl.className = 'message success';
    
    setTimeout(() => {
      location.href = dest;
    }, 1000);
  } catch (err) {
    msgEl.textContent = err.message || 'Forkert email eller adgangskode';
    msgEl.className = 'message error';
  }
});

// Demo-bruger knap
const createDemoBtn = document.getElementById('createDemo');
if (createDemoBtn) {
  createDemoBtn.addEventListener('click', async () => {
    msgEl.textContent = 'Opretter demo-bruger...';
    msgEl.className = 'message';
    msgEl.style.display = 'block';
    
    try {
      await Auth.register('Admin', 'admin@demo.local', 'Password123!');
      emailEl.value = 'admin@demo.local';
      passEl.value = 'Password123!';
      msgEl.textContent = 'Demo-bruger klar! Tryk "Log ind" nu.';
      msgEl.className = 'message success';
    } catch (err) {
      // Hvis brugeren allerede findes, er det OK
      if (err.message.includes('already')) {
        emailEl.value = 'admin@demo.local';
        passEl.value = 'Password123!';
        msgEl.textContent = 'Demo-bruger findes allerede. Tryk "Log ind".';
        msgEl.className = 'message success';
      } else {
        msgEl.textContent = 'Fejl: ' + err.message + '\n\nBackend URL: ';
        msgEl.className = 'message error';
      }
    }
  });
}
