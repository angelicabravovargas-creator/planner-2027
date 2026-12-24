// Planner 2027 · aplicación principal (Fase 0: base, agenda, escritura y respaldo).
import * as D from './dates.js';
import * as db from './db.js';
import { InkLayer } from './ink.js';
import {
  buildBackup, backupFileName, validateBackup, planMerge, planReplace, deliverFile,
} from './backup.js';

export const APP_VERSION = '0.1.0 · Fase 0';
const PAGE_W = 1000;
const PAGE_H = 1414;

// ---------- Iconos lineales ----------
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONS = {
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
};

const INK_COLORS = [['#4A3A35', 'Tinta mocha'], ['#80645B', 'Warm Mocha'], ['#BE9390', 'Dusty Rose'], ['#6F7F8C', 'Azul grisáceo'], ['#7F9A7C', 'Salvia']];
const HL_COLORS = [['#E0B6B7', 'Vanilla Blush'], ['#EBC98F', 'Vainilla'], ['#BCD3BC', 'Salvia'], ['#C9D6E3', 'Celeste']];
const SIZES = [1.6, 2.4, 3.6];

const SECTIONS = [
  ['Agenda mensual', 'ready', '#/mes/01'],
  ['Páginas diarias', 'ready', '#/hoy'],
  ['Respaldo y ajustes', 'ready', '#/ajustes'],
  ['Turnos 7x7', 'Fase 1'],
  ['Vistas anual, trimestral y semanal', 'Fase 1'],
  ['Visión 2027 y rueda de la vida', 'Fase 2'],
  ['Hábitos', 'Fase 2'],
  ['Tareas', 'Fase 2'],
  ['Metas', 'Fase 2'],
  ['Diario, gratitud y afirmaciones', 'Fase 2'],
  ['Cierres semanal y mensual', 'Fase 2'],
  ['Fitness y evolución corporal', 'Fase 3'],
  ['Finanzas', 'Fase 3'],
  ['Universidad', 'Fase 3'],
  ['Proyecto de título', 'Fase 3'],
  ['Desarrollo profesional', 'Fase 3'],
  ['Emprendimientos y proyectos', 'Fase 3'],
  ['Biblioteca', 'Fase 3'],
  ['Crecimiento personal', 'Fase 4'],
  ['Familia y pareja', 'Fase 4'],
  ['Hogar', 'Fase 4'],
  ['Experiencias y bucket list', 'Fase 4'],
  ['Vision board', 'Fase 4'],
  ['Cuadernos', 'Fase 4'],
  ['Informes y estadísticas', 'Fase 5'],
  ['Calendario (.ics)', 'Fase 5'],
  ['Exportación PDF para Goodnotes', 'Fase 5'],
  ['Cierres trimestral y anual', 'Fase 5'],
];

const isTouchDevice = navigator.maxTouchPoints > 0;
const state = {
  settings: { name: '', fingerDraws: !isTouchDevice },
  tools: { tool: 'pen', color: INK_COLORS[0][0], hl: HL_COLORS[0][0], size: 2.4, inkMode: true, zoom: 'width' },
  ink: null,
  pageId: null,
  fields: {},
  view: null,
  renderToken: 0,
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const pad2 = (n) => String(n).padStart(2, '0');
const nf = (digits = 1) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: digits, minimumFractionDigits: digits });

// ---------- Guardado automático ----------
const pending = new Map();

function setSave(status) {
  const el = $('#save-state');
  el.classList.toggle('err', status === 'error');
  el.textContent = { saving: 'Guardando…', saved: 'Guardado', error: 'Error al guardar', idle: '' }[status] || '';
}

function schedule(store, record, delay = 300) {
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

function flushAll() {
  return Promise.all([...pending.keys()].map(flushOne));
}

// Guarda de inmediato cuando la app pasa a segundo plano (iPadOS puede cerrarla después).
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushAll(); });
window.addEventListener('pagehide', () => flushAll());

// ---------- Diálogos ----------
function modal({ title, html, buttons }) {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><h3>${esc(title)}</h3>${html}
      <div class="row">${buttons.map((b, i) => `<button class="btn small ${b.cls || ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div></div>`;
    back.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-i]');
      if (b) { back.remove(); resolve(buttons[+b.dataset.i].value); }
    });
    document.body.appendChild(back);
  });
}

let toastTimer = null;
function toast(text, action) {
  $('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `<span>${esc(text)}</span>${action ? `<button>${esc(action.label)}</button>` : ''}`;
  if (action) t.querySelector('button').addEventListener('click', () => { t.remove(); action.run(); });
  document.body.appendChild(t);
  clearTimeout(toastTimer);
  if (!action) toastTimer = setTimeout(() => t.remove(), 3800);
}

// ---------- Rutas ----------
function parseRoute() {
  const h = location.hash.replace(/^#\/?/, '');
  const [a, b] = h.split('/');
  if (a === 'indice') return { view: 'indice' };
  if (a === 'ajustes') return { view: 'ajustes' };
  if (a === 'hoy') return { view: 'hoy' };
  if (a === 'mes' && /^(0[1-9]|1[0-2])$/.test(b || '')) return { view: 'mes', m: +b };
  if (a === 'dia' && D.isInYear(b)) return { view: 'dia', id: b };
  return { view: 'portada' };
}

const todayInPlanner = () => D.clampToYear(D.todayId());
const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

// ---------- Vistas ----------
const VIEWS = {
  portada() {
    const today = D.todayId();
    let footer;
    if (today < `${D.YEAR}-01-01`) {
      const days = Math.round((Date.UTC(D.YEAR, 0, 1) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
      footer = `Faltan ${days} ${days === 1 ? 'día' : 'días'} para comenzar`;
    } else if (today > `${D.YEAR}-12-31`) {
      footer = 'Un año completo para mirar con perspectiva';
    } else {
      const pr = D.yearProgress(today);
      footer = `Día ${pr.day} de ${pr.total} · ${nf(1).format(pr.percent)} % del año`;
    }
    return {
      title: '', ink: false,
      html: `<div class="cover"><div class="cover-frame"></div>
        <div class="eyebrow">Planner</div>
        <div class="year">${D.YEAR}</div>
        ${state.settings.name ? `<div class="script name">${esc(state.settings.name)}</div>` : ''}
        <div class="rule"></div>
        <div class="quote">Un año para vivirlo con intención, registrarlo con cariño y mirarlo con perspectiva.</div>
        <div class="actions"><a class="btn" href="#/indice">Índice</a><a class="btn solid" href="#/hoy">Ir a hoy</a></div>
        <div class="muted" style="position:absolute;bottom:92px;font-size:14px;letter-spacing:.14em;text-transform:uppercase">${esc(footer)}</div>
      </div>`,
    };
  },

  async indice() {
    const last = await db.getMeta('lastBackup');
    const hasData = (await db.count('pages')) + (await db.count('ink')) > 0;
    const ageDays = last ? Math.floor((Date.now() - Date.parse(last)) / 86400000) : null;
    const notice = hasData && (ageDays === null || ageDays >= 7)
      ? `<div class="notice"><span>${ageDays === null ? 'Aún no has creado un respaldo de tus registros.' : `Tu último respaldo fue hace ${ageDays} días.`}</span><a class="btn small solid" href="#/ajustes">Crear respaldo</a></div>`
      : '';
    const cur = D.todayId();
    const months = D.MONTHS.map((m, i) => `<a class="idx-month ${cur.startsWith(`${D.YEAR}-${pad2(i + 1)}`) ? 'now' : ''}" href="#/mes/${pad2(i + 1)}"><b>${pad2(i + 1)}</b><span>${cap(m)}</span></a>`).join('');
    const items = SECTIONS.map(([name, st, href]) => `<div class="idx-item">${st === 'ready' ? `<a href="${href}">${esc(name)}</a><span class="chip ready">Disponible</span>` : `<span class="muted">${esc(name)}</span><span class="chip">${esc(st)}</span>`}</div>`).join('');
    return {
      title: 'Índice', ink: false,
      html: `<div class="p-pad">
        <div class="eyebrow">Planner ${D.YEAR}</div>
        <h1 class="h-serif" style="font-size:84px;margin:10px 0 34px">Índice</h1>
        ${notice}
        <div class="label">Meses</div>
        <div class="idx-months">${months}</div>
        <div class="label">Secciones</div>
        <div class="idx-list">${items}</div>
      </div>`,
    };
  },

  mes({ m }) {
    const today = D.todayId();
    const weeks = D.monthGrid(D.YEAR, m);
    const head = D.WEEKDAYS.map((w) => `<div class="wd">${w.slice(0, 3).toUpperCase()}</div>`).join('');
    const cells = weeks.flat().map((id) => {
      if (!id) return '<div class="cell out"></div>';
      const wd = D.weekdayIndex(id);
      const cls = ['cell', id === today ? 'today' : '', wd >= 5 ? 'weekend' : ''].join(' ');
      return `<div class="${cls}"><a href="#/dia/${id}" aria-label="${esc(D.formatLong(id))}">${D.parseId(id).d}</a></div>`;
    }).join('');
    return {
      title: `${cap(D.MONTHS[m - 1])} ${D.YEAR}`,
      pageId: `mes:${D.YEAR}-${pad2(m)}`,
      ink: true,
      month: m,
      prev: m > 1 ? `#/mes/${pad2(m - 1)}` : null,
      next: m < 12 ? `#/mes/${pad2(m + 1)}` : null,
      html: `<div class="p-pad">
        <div class="m-head"><div><div class="num">Mes ${pad2(m)}</div><h1 class="h-serif">${cap(D.MONTHS[m - 1])}</h1></div><div class="yr">${D.YEAR}</div></div>
        <div class="cal">${head}${cells}</div>
        <div class="m-foot">
          <div><div class="label">Metas del mes</div><textarea class="lined" data-field="metas" style="height:160px" placeholder="Escribe o usa el Pencil"></textarea></div>
          <div><div class="label">Fechas importantes</div><textarea class="lined" data-field="fechas" style="height:160px"></textarea></div>
        </div>
      </div>`,
    };
  },

  dia({ id }) {
    const p = D.parseId(id);
    const w = D.isoWeek(id);
    const pr = D.yearProgress(id);
    const weekLabel = w.year === D.YEAR ? `Semana ${w.week}` : `Semana ${w.week} de ${w.year}`;
    const prios = [1, 2, 3].map((n) => `<div class="prio" data-prio="${n}"><span class="num">${n}</span>
      <label class="check"><input type="checkbox" data-field="p${n}ok" aria-label="Prioridad ${n} completada"><span></span></label>
      <input class="lined" data-field="p${n}" aria-label="Prioridad ${n}"></div>`).join('');
    const hours = [];
    for (let h = 6; h <= 22; h++) hours.push(`<div class="hr"><b>${pad2(h)}:00</b><input class="lined" data-field="h${pad2(h)}" aria-label="${pad2(h)}:00"></div>`);
    return {
      title: cap(D.formatLong(id)),
      pageId: `dia:${id}`,
      ink: true,
      month: p.m,
      prev: id > `${D.YEAR}-01-01` ? `#/dia/${D.addDays(id, -1)}` : null,
      next: id < `${D.YEAR}-12-31` ? `#/dia/${D.addDays(id, 1)}` : null,
      html: `<div class="p-pad">
        <div class="d-head">
          <div style="display:flex;align-items:flex-end">
            <div class="big">${p.d}</div>
            <div class="when"><div class="wd">${D.WEEKDAYS[D.weekdayIndex(id)]}</div>
              <div class="mo"><a class="link eyebrow" href="#/mes/${pad2(p.m)}">${D.MONTHS[p.m - 1]} ${p.y}</a></div></div>
          </div>
          <div class="meta">${weekLabel}<br>Día ${pr.day} de ${pr.total}<br>${nf(1).format(pr.percent)} % del año</div>
        </div>
        <div class="d-cols">
          <div>
            <div class="block"><div class="label">Intención del día</div><textarea class="lined" data-field="intencion" style="height:80px" placeholder="Hoy elijo…"></textarea></div>
            <div class="block"><div class="label">Tres prioridades</div>${prios}</div>
            <div class="block hours"><div class="label">Agenda</div>${hours.join('')}</div>
          </div>
          <div>
            <div class="block"><div class="label">Algo que agradezco</div><textarea class="lined" data-field="agradezco" style="height:120px"></textarea></div>
            <div class="block"><div class="label">Algo que aprendí</div><textarea class="lined" data-field="aprendi" style="height:80px"></textarea></div>
            <div class="block"><div class="label">Reflexión nocturna</div><textarea class="lined" data-field="reflexion" style="height:200px"></textarea></div>
            <div class="block"><div class="label">Espacio libre</div><div class="free-space" style="height:540px"></div></div>
          </div>
        </div>
      </div>`,
    };
  },

  async ajustes() {
    return {
      title: 'Respaldo y ajustes', ink: false,
      html: `<div class="p-pad">
        <div class="eyebrow">Planner ${D.YEAR}</div>
        <h1 class="h-serif" style="font-size:72px;margin:10px 0 34px">Respaldo y ajustes</h1>

        <div class="label">Respaldo</div>
        <div class="set-row"><div>Último respaldo<div class="desc" id="st-last">—</div></div>
          <button class="btn small solid" id="btn-export">Exportar respaldo</button></div>
        <div class="set-row"><div>Restaurar desde un archivo<div class="desc">Combina el respaldo con lo actual sin duplicar, o reemplaza todo.</div></div>
          <label class="btn small" style="position:relative;overflow:hidden">Importar respaldo
            <input type="file" id="file-import" accept="application/json,.json" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label></div>
        <div class="set-row"><div><div class="desc" style="font-size:15px">En iPad, «Exportar respaldo» abre el menú Compartir: elige <b>Guardar en Archivos</b> y una carpeta de iCloud Drive o del iPad. Guarda un respaldo al menos una vez por semana.</div></div></div>

        <div class="label" style="margin-top:36px">Escritura</div>
        <div class="set-row"><div>Dibujar también con el dedo o el ratón<div class="desc">Desactivado: solo el Apple Pencil escribe y el dedo desplaza la página o toca casillas (evita trazos de la palma).</div></div>
          <label class="switch"><input type="checkbox" id="set-finger"><span></span></label></div>

        <div class="label" style="margin-top:36px">Personal</div>
        <div class="set-row"><div>Nombre en la portada<div class="desc">Se guarda solo en este dispositivo.</div></div><input class="text" id="set-name" maxlength="40" placeholder="Tu nombre"></div>

        <div class="label" style="margin-top:36px">Estado del almacenamiento</div>
        <div class="set-row"><div>Almacenamiento persistente<div class="desc" id="st-persist">Comprobando…</div></div></div>
        <div class="set-row"><div>Funcionamiento sin internet<div class="desc" id="st-offline">Comprobando…</div></div></div>
        <div class="set-row"><div>Instalada en la pantalla de inicio<div class="desc" id="st-standalone"></div></div></div>
        <div class="set-row"><div>Registros guardados<div class="desc" id="st-counts">—</div></div></div>
        <div class="set-row"><div>Versión<div class="desc">${esc(APP_VERSION)}</div></div></div>
      </div>`,
      after: bindSettings,
    };
  },
};

// ---------- Ajustes y respaldo ----------
async function bindSettings(sheet) {
  const last = await db.getMeta('lastBackup');
  $('#st-last', sheet).textContent = last
    ? new Date(last).toLocaleString('es-CL', { dateStyle: 'long', timeStyle: 'short' })
    : 'Nunca. Crea uno cuando hayas escrito tus primeras páginas.';

  const finger = $('#set-finger', sheet);
  finger.checked = state.settings.fingerDraws;
  finger.addEventListener('change', () => { state.settings.fingerDraws = finger.checked; saveSettings(); });

  const name = $('#set-name', sheet);
  name.value = state.settings.name;
  name.addEventListener('input', () => { state.settings.name = name.value.trim(); saveSettings(); });

  $('#btn-export', sheet).addEventListener('click', exportBackup);
  $('#file-import', sheet).addEventListener('change', (e) => importBackup(e.target));

  const st = await db.requestPersistence();
  const mb = (b) => `${nf(1).format(b / 1048576)} MB`;
  $('#st-persist', sheet).innerHTML = !st.supported
    ? '<span class="status-dot"></span>Este navegador no informa el estado.'
    : `<span class="status-dot ${st.persisted ? 'ok' : ''}"></span>${st.persisted ? 'Concedido: el sistema no borrará los datos por falta de espacio.' : 'No concedido todavía. En iPad se concede al usar la app desde la pantalla de inicio.'}${st.usage != null ? ` · En uso: ${mb(st.usage)}` : ''}`;
  const sw = 'serviceWorker' in navigator && navigator.serviceWorker.controller;
  $('#st-offline', sheet).innerHTML = sw
    ? '<span class="status-dot ok"></span>Lista: la app abre sin conexión.'
    : '<span class="status-dot"></span>Todavía no. Ábrela una vez con conexión y vuelve a entrar.';
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  $('#st-standalone', sheet).innerHTML = standalone
    ? '<span class="status-dot ok"></span>Sí. Safari no aplica el borrado por 7 días de inactividad.'
    : '<span class="status-dot"></span>No. En el iPad usa Compartir → «Añadir a pantalla de inicio» y abre la app desde ese ícono.';
  const [pages, inks] = await Promise.all([db.getAll('pages'), db.getAll('ink')]);
  const strokes = inks.reduce((n, r) => n + r.strokes.length, 0);
  $('#st-counts', sheet).textContent = `${pages.length} páginas con texto · ${inks.filter((r) => r.strokes.length).length} páginas con escritura a mano · ${strokes} trazos`;
}

function saveSettings() {
  schedule('meta', { key: 'settings', value: { ...state.settings }, updatedAt: Date.now() });
}
function saveTools() {
  schedule('meta', { key: 'tools', value: { ...state.tools }, updatedAt: Date.now() }, 800);
}

async function exportBackup() {
  try {
    await flushAll();
    const data = buildBackup(await db.readEverything(), { appVersion: APP_VERSION });
    const result = await deliverFile(JSON.stringify(data), backupFileName());
    if (result === 'cancelled') return;
    await db.setMeta('lastBackup', new Date().toISOString());
    toast(result === 'shared' ? 'Respaldo listo. Confirma dónde lo guardaste.' : 'Respaldo descargado.');
    if (state.view === 'ajustes') render();
  } catch (err) {
    console.error(err);
    toast('No se pudo crear el respaldo.');
  }
}

async function importBackup(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    await modal({ title: 'Archivo no válido', html: '<p>El archivo no se pudo leer como respaldo de Planner 2027.</p>', buttons: [{ label: 'Entendido', value: null }] });
    return;
  }
  const check = validateBackup(data);
  if (!check.ok) {
    await modal({ title: 'No se puede importar', html: `<p>${check.errors.slice(0, 5).map(esc).join('<br>')}</p>`, buttons: [{ label: 'Entendido', value: null }] });
    return;
  }
  const s = check.summary;
  const when = s.createdAt ? new Date(s.createdAt).toLocaleString('es-CL', { dateStyle: 'long', timeStyle: 'short' }) : 'fecha desconocida';
  const choice = await modal({
    title: 'Importar respaldo',
    html: `<p>Respaldo del <b>${esc(when)}</b>: ${s.pages} páginas con texto y ${s.strokes} trazos manuscritos.</p>
      <p><b>Combinar</b> conserva la versión más reciente de cada página y no duplica nada. <b>Reemplazar</b> borra lo actual de este dispositivo.</p>`,
    buttons: [
      { label: 'Cancelar', value: null },
      { label: 'Reemplazar todo', value: 'replace', cls: 'danger' },
      { label: 'Combinar', value: 'merge', cls: 'solid' },
    ],
  });
  if (!choice) return;
  if (choice === 'replace') {
    const sure = await modal({
      title: '¿Reemplazar todo?',
      html: '<p>Se borrarán los registros actuales de este dispositivo y se sustituirán por los del respaldo. Si tienes dudas, exporta antes un respaldo de lo actual.</p>',
      buttons: [{ label: 'Cancelar', value: false }, { label: 'Sí, reemplazar', value: true, cls: 'danger' }],
    });
    if (!sure) return;
  }
  try {
    await flushAll();
    const current = await db.readEverything();
    const plan = choice === 'merge' ? planMerge(current, data.stores) : planReplace(current, data.stores);
    await db.applyAtomically(plan.changes);
    await loadPreferences();
    toast(choice === 'merge'
      ? `Importado: ${plan.stats.added} nuevos, ${plan.stats.updated} actualizados, ${plan.stats.kept} sin cambios.`
      : 'Respaldo restaurado.');
    render();
  } catch (err) {
    console.error(err);
    toast('La importación falló y no se modificó nada.');
  }
}

// ---------- Barra de herramientas de escritura ----------
function renderTools(show) {
  const bar = $('#tools');
  document.body.classList.toggle('has-tools', show);
  bar.hidden = !show;
  if (!show) return;
  const t = state.tools;
  const isHL = t.tool === 'highlighter';
  const colors = (isHL ? HL_COLORS : INK_COLORS).map(([c, n]) => `<button class="swatch ${(isHL ? t.hl : t.color) === c ? 'on' : ''}" data-color="${c}" style="background:${c}" aria-label="${n}"></button>`).join('');
  const sizes = SIZES.map((s) => `<button class="size-dot ${t.size === s ? 'on' : ''}" data-size="${s}" aria-label="Grosor ${s}"><span style="width:${s * 3}px;height:${s * 3}px"></span></button>`).join('');
  const toolBtn = (k, label) => `<button class="ibtn ${t.tool === k && t.inkMode ? 'on' : ''}" data-tool="${k}" aria-label="${label}">${ICONS[k]}</button>`;
  bar.innerHTML = `
    <button class="ibtn ${t.inkMode ? 'on' : ''}" data-mode="ink" aria-label="Escritura a mano">${ICONS.write}<span class="lbl">Escritura</span></button>
    <button class="ibtn ${!t.inkMode ? 'on' : ''}" data-mode="type" aria-label="Teclado">${ICONS.keyboard}<span class="lbl">Teclado</span></button>
    <span class="sep"></span>
    ${toolBtn('pen', 'Bolígrafo')}${toolBtn('pencil', 'Lápiz')}${toolBtn('highlighter', 'Resaltador')}${toolBtn('eraser', 'Borrador')}
    <span class="sep"></span>${colors}<span class="sep"></span>${sizes}<span class="sep"></span>
    <button class="ibtn" data-act="undo" aria-label="Deshacer">${ICONS.undo}</button>
    <button class="ibtn" data-act="redo" aria-label="Rehacer">${ICONS.redo}</button>
    <span class="sep"></span>
    <button class="ibtn ${state.settings.fingerDraws ? 'on' : ''}" data-act="finger" aria-label="Dibujar con el dedo">${ICONS.hand}</button>
    <button class="ibtn ${t.zoom === 'page' ? 'on' : ''}" data-act="zoom" aria-label="Ver página completa">${ICONS.fit}</button>
    <button class="ibtn" data-act="clear" aria-label="Borrar escritura de la página">${ICONS.trash}</button>`;
  updateUndo();
}

function updateUndo() {
  const ink = state.ink;
  const u = $('#tools [data-act="undo"]'), r = $('#tools [data-act="redo"]');
  if (u) u.disabled = !ink || !ink.canUndo();
  if (r) r.disabled = !ink || !ink.canRedo();
}

function applyToolsToInk() {
  const ink = state.ink;
  if (!ink) return;
  const t = state.tools;
  ink.tool = t.tool;
  ink.color = t.tool === 'highlighter' ? t.hl : t.color;
  ink.size = t.size;
  ink.fingerDraws = state.settings.fingerDraws;
  ink.setInkMode(t.inkMode);
}

$('#tools').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const t = state.tools;
  if (b.dataset.mode) t.inkMode = b.dataset.mode === 'ink';
  else if (b.dataset.tool) { t.tool = b.dataset.tool; t.inkMode = true; }
  else if (b.dataset.color) { if (t.tool === 'highlighter') t.hl = b.dataset.color; else t.color = b.dataset.color; }
  else if (b.dataset.size) t.size = +b.dataset.size;
  else if (b.dataset.act === 'undo') state.ink?.undo();
  else if (b.dataset.act === 'redo') state.ink?.redo();
  else if (b.dataset.act === 'finger') { state.settings.fingerDraws = !state.settings.fingerDraws; saveSettings(); }
  else if (b.dataset.act === 'zoom') { t.zoom = t.zoom === 'page' ? 'width' : 'page'; layout(); }
  else if (b.dataset.act === 'clear') {
    if (!state.ink || !state.ink.strokes.length) return;
    const ok = await modal({ title: 'Borrar escritura', html: '<p>Se borrarán los trazos manuscritos de esta página. Puedes recuperarlos con «Deshacer» mientras sigas en ella.</p>', buttons: [{ label: 'Cancelar', value: false }, { label: 'Borrar', value: true, cls: 'danger' }] });
    if (ok) state.ink.clearPage();
  }
  saveTools();
  flushAll();
  applyToolsToInk();
  renderTools(true);
});

// Atajos de teclado en computador.
document.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
  if (e.target.closest('input, textarea')) return;
  e.preventDefault();
  if (e.shiftKey) state.ink?.redo(); else state.ink?.undo();
});

// ---------- Toques con el dedo en modo escritura ----------
// En modo escritura la capa de tinta cubre la página. Un toque breve con el dedo
// se reenvía al elemento de debajo (casillas, enlaces, campos de texto).
function forwardTap(x, y, canvas) {
  canvas.style.pointerEvents = 'none';
  const el = document.elementFromPoint(x, y);
  canvas.style.pointerEvents = '';
  if (!el) return;
  const action = el.closest('a, button, label, input[type="checkbox"]');
  if (action) { action.click(); return; }
  const field = el.closest('input, textarea');
  if (field) {
    field.focus();
    const len = field.value.length;
    try { field.setSelectionRange(len, len); } catch { /* sin soporte */ }
  }
}

// ---------- Escala y maquetación ----------
function layout() {
  const stage = $('#stage');
  const wrap = $('#sheet-wrap');
  const sheet = $('#sheet');
  if (!sheet) return;
  const phone = window.innerWidth <= 700;
  const tabsW = phone ? 0 : 66;
  const availW = stage.clientWidth - tabsW - (phone ? 16 : 56);
  let s = Math.min(availW / PAGE_W, 1.15);
  if (state.tools.zoom === 'page' && state.view !== 'portada') {
    s = Math.min(s, (stage.clientHeight - 60) / PAGE_H);
  }
  if (state.view === 'portada') s = Math.min(s, (stage.clientHeight - 60) / PAGE_H);
  s = Math.max(s, 0.2);
  wrap.style.width = `${PAGE_W * s}px`;
  wrap.style.height = `${PAGE_H * s}px`;
  wrap.style.left = `${-tabsW / 2}px`;
  sheet.style.transform = `scale(${s})`;
  state.ink?.resize();
}

let resizeTimer = null;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(layout, 120); });

function tabsHtml(activeMonth) {
  const months = D.MONTHS_SHORT.map((m, i) => `<a class="tab ${activeMonth === i + 1 ? 'on' : ''}" href="#/mes/${pad2(i + 1)}">${m}</a>`).join('');
  return `<nav class="tabs" aria-label="Meses">${months}<span class="gap"></span>
    <a class="tab alt" href="#/hoy">HOY</a><a class="tab alt" href="#/indice">ÍNDICE</a></nav>`;
}

// ---------- Render principal ----------
async function render() {
  const token = ++state.renderToken;
  await flushAll();
  const route = parseRoute();
  if (route.view === 'hoy') { location.replace(`#/dia/${todayInPlanner()}`); return; }

  const view = await VIEWS[route.view](route);
  if (token !== state.renderToken) return;

  let rec = null, inkRec = null;
  if (view.pageId) {
    [rec, inkRec] = await Promise.all([db.get('pages', view.pageId), view.ink ? db.get('ink', view.pageId) : null]);
    if (token !== state.renderToken) return;
  }

  state.view = route.view;
  state.pageId = view.pageId || null;
  state.fields = rec ? { ...rec.fields } : {};
  state.ink = null;

  $('#page-title').textContent = view.title || '';
  document.title = view.title ? `${view.title} · Planner 2027` : 'Planner 2027';
  $('#btn-prev').disabled = !view.prev;
  $('#btn-next').disabled = !view.next;
  $('#btn-prev').dataset.href = view.prev || '';
  $('#btn-next').dataset.href = view.next || '';

  const wrap = $('#sheet-wrap');
  wrap.innerHTML = `<div class="sheet" id="sheet">${view.html}</div>${tabsHtml(view.month || null)}`;
  const sheet = $('#sheet');
  renderTools(!!view.ink);
  layout();

  // Campos de texto y casillas
  for (const el of $$('[data-field]', sheet)) {
    const k = el.dataset.field;
    if (el.type === 'checkbox') el.checked = !!state.fields[k];
    else el.value = state.fields[k] || '';
    const sync = () => {
      state.fields[k] = el.type === 'checkbox' ? el.checked : el.value;
      el.closest('.prio')?.classList.toggle('done', el.type === 'checkbox' && el.checked);
      schedule('pages', { id: state.pageId, kind: route.view, fields: { ...state.fields }, updatedAt: Date.now() });
    };
    el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', sync);
    // Al salir del campo se guarda de inmediato, sin esperar.
    if (el.type !== 'checkbox') el.addEventListener('blur', () => flushAll());
    if (el.type === 'checkbox') el.closest('.prio')?.classList.toggle('done', el.checked);
  }

  if (view.ink) {
    const pageId = view.pageId;
    state.ink = new InkLayer({
      host: sheet, width: PAGE_W, height: PAGE_H, scroller: $('#stage'),
      onTap: forwardTap,
      onChange: (strokes) => {
        schedule('ink', { id: pageId, strokes: strokes.slice(), updatedAt: Date.now() }, 300);
        updateUndo();
      },
    });
    state.ink.load(inkRec ? inkRec.strokes : []);
    applyToolsToInk();
    updateUndo();
  }

  if (view.after) await view.after(sheet);
  $('#stage').scrollTop = 0;
  $('#stage').scrollLeft = 0;
}

// ---------- Navegación de la barra ----------
function bindBar() {
  $('#btn-index').innerHTML = `${ICONS.index}<span class="lbl">Índice</span>`;
  $('#btn-today').innerHTML = `${ICONS.today}<span class="lbl">Hoy</span>`;
  $('#btn-prev').innerHTML = ICONS.prev;
  $('#btn-next').innerHTML = ICONS.next;
  $('#btn-settings').innerHTML = ICONS.settings;
  $('#btn-home').addEventListener('click', () => go('#/'));
  $('#btn-index').addEventListener('click', () => go('#/indice'));
  $('#btn-today').addEventListener('click', () => go(`#/dia/${todayInPlanner()}`));
  $('#btn-settings').addEventListener('click', () => go('#/ajustes'));
  $('#btn-prev').addEventListener('click', (e) => { const h = e.currentTarget.dataset.href; if (h) go(h); });
  $('#btn-next').addEventListener('click', (e) => { const h = e.currentTarget.dataset.href; if (h) go(h); });
}

async function loadPreferences() {
  const [settings, tools] = await Promise.all([db.getMeta('settings'), db.getMeta('tools')]);
  if (settings) Object.assign(state.settings, settings);
  if (tools) Object.assign(state.tools, tools);
}

// ---------- Funcionamiento sin conexión ----------
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const secure = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!secure) return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const offer = (worker) => toast('Hay una nueva versión del planner.', {
      label: 'Actualizar',
      run: async () => { await flushAll(); worker.postMessage('skipWaiting'); },
    });
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
      });
    });
  }).catch((err) => console.warn('Service worker no registrado', err));
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });
}

async function start() {
  bindBar();
  try {
    await db.openDb();
    await loadPreferences();
  } catch (err) {
    console.error(err);
    document.body.innerHTML = '<p style="padding:40px;font:18px DM Sans, sans-serif">No se pudo abrir el almacenamiento local de este navegador. Si estás en modo privado, abre el planner en una ventana normal.</p>';
    return;
  }
  db.requestPersistence();
  window.addEventListener('hashchange', render);
  await render();
  registerServiceWorker();
}

start();
