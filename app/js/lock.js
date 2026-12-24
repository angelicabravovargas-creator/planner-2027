// Planner 2027 · bloqueo opcional con PIN.
// El PIN no se guarda: solo una huella PBKDF2-SHA-256 con sal aleatoria.
// Importante: es una pantalla de privacidad, no cifra los datos guardados en el dispositivo.
import * as db from './db.js';
import { esc } from './core.js';

const ITER = 150000;
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const randomHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));

export async function derive(secret, saltHex, iterations = ITER) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits']);
  const salt = new Uint8Array(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function recoveryCode() {
  const v = crypto.getRandomValues(new Uint8Array(12));
  const s = [...v].map((x) => ALPHA[x % ALPHA.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}
const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export const getLock = () => db.getMeta('lock');

export async function enableLock(pin, minutes = 5) {
  const salt = randomHex(16), rsalt = randomHex(16);
  const code = recoveryCode();
  const lock = { salt, hash: await derive(pin, salt), rsalt, rhash: await derive(normCode(code), rsalt), iterations: ITER, minutes };
  await db.setMeta('lock', lock);
  return code;
}

export const disableLock = () => db.put('meta', { key: 'lock', value: null, updatedAt: Date.now() });

export async function checkPin(pin, lock) {
  return (await derive(pin, lock.salt, lock.iterations)) === lock.hash;
}
export async function checkRecovery(code, lock) {
  return (await derive(normCode(code), lock.rsalt, lock.iterations)) === lock.rhash;
}

// Muestra la pantalla de bloqueo y espera el PIN correcto.
export function showLock(lock) {
  return new Promise((resolve) => {
    if (document.querySelector('.lock-screen')) return;
    const el = document.createElement('div');
    el.className = 'lock-screen';
    el.innerHTML = `<div class="lock-box"><div class="eyebrow">Planner 2027</div><div class="lock-title">Ingresa tu PIN</div>
      <div class="lock-dots"></div><div class="lock-err" hidden></div>
      <div class="lock-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map((k) => (k === '' ? '<span></span>' : `<button data-k="${k}">${k}</button>`)).join('')}</div>
      <button class="link lock-forgot">Olvidé mi PIN</button></div>`;
    document.body.appendChild(el);
    let pin = '';
    let busy = false;
    const dots = el.querySelector('.lock-dots');
    const err = el.querySelector('.lock-err');
    const paint = () => { dots.innerHTML = Array.from({ length: Math.max(4, pin.length) }, (_, i) => `<i class="${i < pin.length ? 'on' : ''}"></i>`).join(''); };
    paint();
    const tryPin = async () => {
      if (pin.length < 4 || busy) return;
      busy = true;
      const tried = pin;
      if (await checkPin(tried, lock)) { el.remove(); resolve(true); return; }
      busy = false;
      if (pin !== tried) { tryPin(); return; }
      if (pin.length >= 8) { err.hidden = false; err.textContent = 'PIN incorrecto.'; pin = ''; paint(); }
    };
    el.querySelector('.lock-pad').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      err.hidden = true;
      if (b.dataset.k === '⌫') pin = pin.slice(0, -1);
      else if (pin.length < 8) pin += b.dataset.k;
      paint();
      tryPin();
    });
    document.addEventListener('keydown', function onKey(e) {
      if (!document.body.contains(el)) { document.removeEventListener('keydown', onKey); return; }
      if (/^\d$/.test(e.key) && pin.length < 8) { pin += e.key; paint(); tryPin(); }
      else if (e.key === 'Backspace') { pin = pin.slice(0, -1); paint(); }
    });
    el.querySelector('.lock-forgot').addEventListener('click', () => {
      const box = el.querySelector('.lock-box');
      box.innerHTML = `<div class="lock-title">Código de recuperación</div><p>Escribe el código que guardaste al activar el PIN.</p>
        <input class="fm-in" id="lock-code" autocomplete="off" autocapitalize="characters" placeholder="XXXX-XXXX-XXXX">
        <div class="lock-err" hidden></div><div class="row" style="justify-content:center;margin-top:16px"><button class="btn small solid" id="lock-ok">Desbloquear y quitar el PIN</button></div>`;
      box.querySelector('#lock-ok').addEventListener('click', async () => {
        if (await checkRecovery(box.querySelector('#lock-code').value, lock)) {
          await disableLock();
          el.remove();
          resolve(true);
        } else {
          const e2 = box.querySelector('.lock-err');
          e2.hidden = false;
          e2.textContent = 'El código no coincide.';
        }
      });
    });
  });
}

export function recoveryHtml(code) {
  return `<p>Guarda este código de recuperación en un lugar seguro (por ejemplo, una nota protegida o papel). Es la única forma de entrar si olvidas el PIN:</p>
    <p class="lock-code">${esc(code)}</p>`;
}
