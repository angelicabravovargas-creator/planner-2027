// Planner 2027 · núcleo compartido por todas las vistas.
import * as D from './dates.js';
import * as db from './db.js';
import { DEFAULT_SHIFT_CONFIG, shiftFor, shiftDetail } from './shifts.js';

export const APP_VERSION = '1.0.0 · Fases 0 a 5';
export const PAGE_W = 1000;
export const PAGE_H = 1414;

const isTouchDevice = navigator.maxTouchPoints > 0;
export const state = {
  settings: { name: '', fingerDraws: !isTouchDevice },
  tools: { tool: 'pen', color: '#4A3A35', hl: '#E0B6B7', size: 2.4, inkMode: true, zoom: 'width', zoomLevel: 1, habitHalf: 'auto' },
  ink: null,
  pageId: null,
  fields: {},
  view: null,
  renderToken: 0,
};

// ---------- Utilidades ----------
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
export const pad2 = (n) => String(n).padStart(2, '0');
export const nf = (digits = 1) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: digits, minimumFractionDigits: digits });
export const pct = (v, digits = 0) => (v == null ? '—' : `${nf(digits).format(v)} %`);
export const todayReal = () => D.todayId();
export const todayInPlanner = () => D.clampToYear(D.todayId());

// ---------- Iconos lineales ----------
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICONS = {
  home: svg('<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/>'),
  index: svg('<path d="M5 6h14M5 12h14M5 18h9"/>'),
  today: svg('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/><circle cx="12" cy="15" r="1.6"/>'),
  prev: svg('<path d="M15 5l-7 7 7 7"/>'),
  next: svg('<path d="M9 5l7 7-7 7"/>'),
  settings: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'),
  write: svg('<path d="M4 20l4-1L19 8l-3-3L5 16l-1 4z"/><path d="M14 7l3 3"/>'),
  keyboard: svg('<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>'),
  pen: svg('<path d="M12 19l7-7-3-3-7 7-1 4 4-1z"/><path d="M18 13l-1.5-5.5L3 3l4.5 13.5L13 18"/>'),
  pencil: svg('<path d="M4 20l1-5L16 4l4 4L9 19l-5 1z"/><path d="M13 7l4 4"/>'),
  highlighter: svg('<path d="M9 14l-4 4v2h6l2-2"/><path d="M9 14l7-9 4 4-9 7z"/>'),
  eraser: svg('<path d="M7 20h12"/><path d="M5 15l9-9 5 5-8 8H8z"/>'),
  undo: svg('<path d="M9 7L4 12l5 5"/><path d="M4 12h11a5 5 0 0 1 0 10h-2"/>'),
  redo: svg('<path d="M15 7l5 5-5 5"/><path d="M20 12H9a5 5 0 0 0 0 10h2"/>'),
  hand: svg('<path d="M8 13V6a1.5 1.5 0 0 1 3 0v6M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-3l-2-4a1.5 1.5 0 0 1 2.5-1.5L8 13"/>'),
  fit: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  trash: svg('<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  edit: svg('<path d="M4 20h4L19 9l-4-4L4 16v4z"/>'),
  up: svg('<path d="M6 15l6-6 6 6"/>'),
  down: svg('<path d="M6 9l6 6 6-6"/>'),
  lasso: svg('<path d="M7 17c-3-2-4-5-2-8s7-5 11-4 5 4 3 7-6 4-9 3"/><path d="M7 17l-1 4M7 17c1 1 1 2 0 3"/>'),
  zoomin: svg('<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5M11 8v6M8 11h6"/>'),
  zoomout: svg('<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5M8 11h6"/>'),
  star: svg('<path d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z"/>'),
  print: svg('<path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="7" rx="2"/><path d="M7 14h10v6H7z"/>'),
};

// ---------- Guardado automático ----------
const pending = new Map();

export function setSave(status) {
  const el = $('#save-state');
  if (!el) return;
  el.classList.toggle('err', status === 'error');
  el.textContent = { saving: 'Guardando…', saved: 'Guardado', error: 'Error al guardar', idle: '' }[status] || '';
}

export function schedule(store, record, delay = 300) {
  const key = `${store}|${record.id || record.key}`;
  const prev = pending.get(key);
  if (prev) clearTimeout(prev.timer);
  pending.set(key, { store, record, timer: setTimeout(() => flushOne(key), delay) });
  setSave('saving');
}

async function flushOne(key) {
  const p = pending.get(key);
  if (!p) return;
  pending.delete(key);
  clearTimeout(p.timer);
  try {
    await db.put(p.store, p.record);
    if (!pending.size) setSave('saved');
  } catch (err) {
    console.error(err);
    setSave('error');
    toast('No se pudo guardar. Revisa el espacio disponible y exporta un respaldo.');
  }
}

export function flushAll() {
  return Promise.all([...pending.keys()].map(flushOne));
}

// Guarda un registro de inmediato y muestra el estado.
export async function saveNow(rec) {
  setSave('saving');
  try {
    const out = await db.saveRecord(rec);
    setSave('saved');
    return out;
  } catch (err) {
    console.error(err);
    setSave('error');
    toast('No se pudo guardar.');
    throw err;
  }
}

// ---------- Navegación ----------
let renderFn = null;
export function setRenderer(fn) { renderFn = fn; }
export const refresh = () => renderFn && renderFn({ keepScroll: true });
export function go(hash) {
  if (location.hash === hash) refresh();
  else location.hash = hash;
}

// ---------- Diálogos ----------
export function modal({ title, html, buttons, onOpen }) {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><h3>${esc(title)}</h3>${html}
      <div class="row">${buttons.map((b, i) => `<button type="button" class="btn small ${b.cls || ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div></div>`;
    back.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-i]');
      if (!b) return;
      const btn = buttons[+b.dataset.i];
      const result = btn.collect ? btn.collect(back) : btn.value;
      if (result === undefined) return; // validación fallida: el diálogo sigue abierto
      back.remove();
      resolve(result);
    });
    document.body.appendChild(back);
    if (onOpen) onOpen(back);
  });
}

export const confirmDialog = (title, text, okLabel = 'Eliminar') => modal({
  title, html: `<p>${esc(text)}</p>`,
  buttons: [{ label: 'Cancelar', value: false }, { label: okLabel, value: true, cls: 'danger' }],
});

// Formulario en diálogo. fields: [{ key, label, type, options, placeholder, required }]
export function formModal({ title, fields, values = {}, canDelete = false, saveLabel = 'Guardar', extraButtons = [] }) {
  const input = (f) => {
    const v = values[f.key];
    const id = `fm-${f.key}`;
    if (f.type === 'textarea') return `<textarea id="${id}" class="fm-in" rows="${f.rows || 3}" placeholder="${esc(f.placeholder || '')}">${esc(v ?? '')}</textarea>`;
    if (f.type === 'select') return `<select id="${id}" class="fm-in">${f.options.map(([ov, ol]) => `<option value="${esc(ov)}" ${String(v ?? f.default ?? '') === String(ov) ? 'selected' : ''}>${esc(ol)}</option>`).join('')}</select>`;
    if (f.type === 'checks') return `<div class="fm-checks" id="${id}">${f.options.map(([ov, ol]) => `<label><input type="checkbox" value="${esc(ov)}" ${(v || []).map(String).includes(String(ov)) ? 'checked' : ''}> ${esc(ol)}</label>`).join('')}</div>`;
    if (f.type === 'bool') return `<label class="fm-bool"><span class="check"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}><span></span></span> ${esc(f.text || 'Sí')}</label>`;
    if (f.type === 'money') return `<div class="fm-money"><span>$</span><input id="${id}" class="fm-in" type="number" inputmode="numeric" step="1" value="${v ?? ''}" placeholder="${esc(f.placeholder || '0')}"></div>`;
    if (f.type === 'image') return `<div class="fm-img" id="${id}" data-value="${esc(v || '')}"><img alt="" ${v ? `src="${esc(v)}"` : 'hidden'}>
      <label class="btn small">Elegir foto<input type="file" accept="image/*"></label><button type="button" class="btn small" data-clear ${v ? '' : 'hidden'}>Quitar</button></div>`;
    if (f.type === 'file') return `<div class="fm-file" id="${id}" data-value="${esc(v ? JSON.stringify(v) : '')}"><span class="fm-fname">${v ? esc(`${v.name} · ${fileSize(v.size)}`) : 'Sin archivo'}</span>
      <label class="btn small">Adjuntar<input type="file"></label><button type="button" class="btn small" data-clear ${v ? '' : 'hidden'}>Quitar</button></div>`;
    return `<input id="${id}" class="fm-in" type="${f.type || 'text'}" value="${esc(v ?? '')}" placeholder="${esc(f.placeholder || '')}" ${f.step ? `step="${f.step}"` : ''} ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''}>`;
  };
  const html = `<form class="fm" onsubmit="return false">${fields.map((f) => `<div class="fm-row ${f.when ? 'fm-cond' : ''}" data-key="${f.key}">
      <label for="fm-${f.key}">${esc(f.label)}</label>${input(f)}${f.help ? `<div class="fm-help">${esc(f.help)}</div>` : ''}</div>`).join('')}
      <div class="fm-err" hidden></div></form>`;
  let busy = 0;
  const collect = (root) => {
    const err = root.querySelector('.fm-err');
    if (busy) { err.hidden = false; err.textContent = 'Espera a que termine de cargar el archivo.'; return undefined; }
    const out = {};
    for (const f of fields) {
      const el = root.querySelector(`#fm-${f.key}`);
      if (f.type === 'checks') out[f.key] = [...el.querySelectorAll('input:checked')].map((i) => i.value);
      else if (f.type === 'number' || f.type === 'money') out[f.key] = el.value === '' ? null : Number(el.value);
      else if (f.type === 'bool') out[f.key] = el.checked;
      else if (f.type === 'image') out[f.key] = el.dataset.value || null;
      else if (f.type === 'file') out[f.key] = el.dataset.value ? JSON.parse(el.dataset.value) : null;
      else out[f.key] = el.value.trim();
    }
    const missing = fields.find((f) => f.required && !root.querySelector(`.fm-row[data-key="${f.key}"]`).hidden && (out[f.key] === '' || out[f.key] == null));
    if (missing) {
      err.hidden = false;
      err.textContent = `Completa «${missing.label}».`;
      return undefined;
    }
    return out;
  };
  const updateConditional = (root) => {
    for (const f of fields) {
      if (!f.when) continue;
      const row = root.querySelector(`.fm-row[data-key="${f.key}"]`);
      const ctl = root.querySelector(`#fm-${f.when[0]}`);
      row.hidden = !f.when[1].includes(ctl.value);
    }
  };
  const bindFiles = (root) => {
    for (const box of root.querySelectorAll('.fm-img, .fm-file')) {
      const isImg = box.classList.contains('fm-img');
      const inp = box.querySelector('input[type=file]');
      const clear = box.querySelector('[data-clear]');
      inp.addEventListener('change', async () => {
        const file = inp.files && inp.files[0];
        inp.value = '';
        if (!file) return;
        busy++;
        try {
          if (isImg) {
            const url = await imageToDataUrl(file);
            box.dataset.value = url;
            const img = box.querySelector('img');
            img.src = url; img.hidden = false;
          } else {
            if (file.size > MAX_FILE) { toast(`El archivo supera ${fileSize(MAX_FILE)}. Guárdalo en Archivos y anota aquí dónde está.`); return; }
            const data = await readAsDataUrl(file);
            box.dataset.value = JSON.stringify({ name: file.name, type: file.type, size: file.size, data });
            box.querySelector('.fm-fname').textContent = `${file.name} · ${fileSize(file.size)}`;
          }
          clear.hidden = false;
        } catch (e) {
          console.error(e);
          toast('No se pudo leer el archivo.');
        } finally { busy--; }
      });
      clear.addEventListener('click', () => {
        box.dataset.value = '';
        if (isImg) box.querySelector('img').hidden = true;
        else box.querySelector('.fm-fname').textContent = 'Sin archivo';
        clear.hidden = true;
      });
    }
  };
  const buttons = [{ label: 'Cancelar', value: null }, ...extraButtons];
  if (canDelete) buttons.push({ label: 'Eliminar', value: '__delete__', cls: 'danger' });
  buttons.push({ label: saveLabel, cls: 'solid', collect });
  return modal({
    title, html, buttons,
    onOpen: (root) => {
      updateConditional(root);
      bindFiles(root);
      root.querySelector('form').addEventListener('change', () => updateConditional(root));
      const first = root.querySelector('.fm-in');
      if (first && !isTouchDevice) first.focus();
    },
  });
}

// ---------- Imágenes y archivos ----------
export const MAX_FILE = 15 * 1048576;
export const fileSize = (b) => (b >= 1048576 ? `${nf(1).format(b / 1048576)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
export function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}
// Reduce la foto (máx. 1400 px) y la guarda como JPEG: las fotos del iPad pesan varios MB.
export async function imageToDataUrl(file, max = 1400, quality = 0.82) {
  const url = await readAsDataUrl(file);
  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error('imagen no válida'));
    i.src = url;
  });
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#FFF9F0';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}
export function pickImage() {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.addEventListener('change', async () => {
      const f = inp.files && inp.files[0];
      if (!f) { resolve(null); return; }
      try { resolve(await imageToDataUrl(f)); } catch { toast('No se pudo leer la imagen.'); resolve(null); }
    });
    inp.click();
  });
}
export function downloadDataUrl(file) {
  const a = document.createElement('a');
  a.href = file.data;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// ---------- Dinero (pesos chilenos) ----------
const clpFmt = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });
export const clp = (v) => (v == null || Number.isNaN(Number(v)) ? '—' : clpFmt.format(Math.round(Number(v))));

let toastTimer = null;
export function toast(text, action) {
  $('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `<span>${esc(text)}</span>${action ? `<button>${esc(action.label)}</button>` : ''}`;
  if (action) t.querySelector('button').addEventListener('click', () => { t.remove(); action.run(); });
  document.body.appendChild(t);
  clearTimeout(toastTimer);
  if (!action) toastTimer = setTimeout(() => t.remove(), 3800);
}

// ---------- Turnos ----------
export async function loadShiftContext() {
  const [cfg, exList] = await Promise.all([db.getMeta('shifts'), db.listRecords('shiftex')]);
  const config = { ...DEFAULT_SHIFT_CONFIG, ...(cfg || {}) };
  const exceptions = {};
  for (const e of exList) exceptions[e.date] = e;
  const kindOf = (id) => shiftFor(id, config, exceptions).kind;
  return { config, exceptions, exList, kindOf, detail: (id) => shiftDetail(id, config, exceptions) };
}

export function shiftChip(det, small = false) {
  if (!det.kind) return '';
  return `<span class="shift-chip k-${det.kind} ${small ? 'sm' : ''}">${esc(small ? det.short : det.label)}${!small && det.hours ? ` · ${esc(det.hours)}` : ''}</span>`;
}

// ---------- Hábitos (carga de datos) ----------
export async function loadHabitData() {
  const [habits, logs] = await Promise.all([db.listRecords('habit'), db.listRecords('habitlog')]);
  habits.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name));
  const logsByHabit = {};
  for (const l of logs) (logsByHabit[l.habitId] ||= {})[l.date] = l;
  return { habits, active: habits.filter((h) => !h.archived), logsByHabit };
}

export async function setHabitLog(habit, date, status, value = null) {
  const id = `hl_${habit.id}_${date}`;
  if (!status) {
    await db.saveRecord({ id, type: 'habitlog', habitId: habit.id, date, deleted: true });
  } else {
    await db.saveRecord({ id, type: 'habitlog', habitId: habit.id, date, status, value, deleted: false });
  }
  setSave('saved');
}

// ---------- Tareas y metas ----------
export const TASK_STATUS = { pendiente: 'Pendiente', progreso: 'En progreso', completada: 'Completada', pospuesta: 'Pospuesta', cancelada: 'Cancelada' };
export const PRIORITIES = { alta: 'Alta', media: 'Media', baja: 'Baja' };
export const isOpenTask = (t) => t.status !== 'completada' && t.status !== 'cancelada';

export function goalProgress(g) {
  const a = Number(g.initial), b = Number(g.target), c = Number(g.current);
  if (g.target !== null && g.target !== '' && !Number.isNaN(b) && b !== a && !Number.isNaN(c)) {
    const base = Number.isNaN(a) ? 0 : a;
    return Math.max(0, Math.min(100, ((c - base) / (b - base)) * 100));
  }
  const acts = g.actions || [];
  if (acts.length) return (acts.filter((x) => x.done).length / acts.length) * 100;
  return null;
}

// Convierte texto «una por línea» en lista con casillas, conservando lo ya marcado.
export function linesToChecklist(text, previous = []) {
  const doneSet = new Set(previous.filter((x) => x.done).map((x) => x.t));
  return String(text || '').split('\n').map((t) => t.trim()).filter(Boolean).map((t) => ({ t, done: doneSet.has(t) }));
}
export const checklistToLines = (list = []) => list.map((x) => x.t).join('\n');

export function progressBar(value) {
  const v = value == null ? 0 : Math.max(0, Math.min(100, value));
  return `<div class="pbar"><span style="width:${v}%"></span></div>`;
}
