// js/mobile-sync.js
// Sender offline-koen (tidsregistreringer + billeder) naar der er internet.
// Idempotens: hvert element har et client_id, saa gentagne uploads IKKE laver dubletter.
import { queueList, queueUpdate, queueRemove } from './offline-queue.js';
import { getToken } from './mobile-app.js';

let processing = false;

export async function processQueue() {
  if (processing || !navigator.onLine || !getToken()) return;
  processing = true;
  try {
    const items = await queueList();
    const pending = items.filter(i => i.status !== 'sending').sort((a, b) => a.id - b.id);
    for (const item of pending) {
      try {
        await queueUpdate(item.id, { status: 'sending' });
        const ok = await sendItem(item);
        if (ok) {
          await queueRemove(item.id);
          document.dispatchEvent(new CustomEvent('queue-updated', { detail: { removed: item.id } }));
        } else {
          await queueUpdate(item.id, { status: 'pending', error: 'Kunne ikke sendes - proeves igen' });
          break; // net problem: stop, proev igen senere
        }
      } catch (err) {
        if (err && err.status) {
          // Permanent serverafvisning: markeres med fejl, brugeren kan slette den
          await queueUpdate(item.id, { status: 'error', error: err.message || 'Afvoist af serveren' });
          document.dispatchEvent(new CustomEvent('queue-updated', { detail: { error: item.id } }));
        } else {
          // Net-fejl: behold i koen og stop
          await queueUpdate(item.id, { status: 'pending', error: null });
          break;
        }
      }
    }
  } finally {
    processing = false;
  }
}

async function sendItem(item) {
  if (item.kind === 'time') return sendTimeEntry(item);
  if (item.kind === 'photo') return sendPhoto(item);
  return true; // ukendt kind: ryd op
}

async function sendTimeEntry(item) {
  const p = item.payload;
  const res = await fetch('/api/time-entries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + getToken() },
    body: JSON.stringify({
      order_id: p.order_id,
      material_id: p.material_id,
      date: p.date,
      start_time: p.start_time,
      end_time: p.end_time,
      notes: p.notes,
      entry_type: p.entry_type,
      client_id: item.clientId,
    }),
  });
  if (res.ok) return true;
  if (res.status >= 500 || res.status === 503) return false; // midlertidig: proev igen
  // Permanent afvisning (400/403/404): kast saa elementet markeres med fejl
  const data = await res.json().catch(() => ({}));
  const err = new Error(data.error || 'Afvoist af serveren');
  err.status = res.status;
  throw err;
}

// Fotos sendes i Del 5 (upload + DB-raekke atomart)
async function sendPhoto(item) {
  return false;
}
