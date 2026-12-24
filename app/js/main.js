// Planner 2027 · armazón: rutas, renderizado, escala, herramientas de escritura.
import * as D from './dates.js';
import * as db from './db.js';
import { InkLayer } from './ink.js';
import {
  state, $, $$, ICONS, PAGE_W, PAGE_H, schedule, flushAll, setRenderer, go, refresh, toast, modal,
  todayInPlanner, pad2,
} from './core.js';
import { VIEWS as AGENDA } from './views-agenda.js';
import { VIEWS as MODULES, saveSettings } from './views-modules.js';
import { VIEWS as LIFE } from './views-life.js';
import { VIEWS as GROWTH } from './views-growth.js';
import { VIEWS as TOOLS } from './views-tools.js';
import { listView, ENT } from './entities.js';
import { autoSync } from './links.js';
import { getLock, showLock } from './lock.js';

const VIEWS = { ...AGENDA, ...MODULES, ...LIFE, ...GROWTH, ...TOOLS, lista: listView };
const ZOOMS = [1, 1.5, 2, 3];

const INK_COLORS = [['#4A3A35', 'Tinta mocha'], ['#80645B', 'Warm Mocha'], ['#BE9390', 'Dusty Rose'], ['#6F7F8C', 'Azul grisáceo'], ['#7F9A7C', 'Salvia']];
const HL_COLORS = [['#E0B6B7', 'Vanilla Blush'], ['#EBC98F', 'Vainilla'], ['#BCD3BC', 'Salvia'], ['#C9D6E3', 'Celeste']];
const SIZES = [1.6, 2.4, 3.6];

// Guarda de inmediato cuando la app pasa a segundo plano (iPadOS puede cerrarla después).
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushAll(); });
window.addEventListener('pagehide', () => flushAll());

// ---------- Rutas ----------
const MM = /^(0[1-9]|1[0-2])$/;
function parseRoute() {
  const [a, b, c] = location.hash.replace(/^#\/?/, '').split('/');
  const cur = todayInPlanner().slice(5, 7);
  switch (a) {
    case 'inicio': case 'indice': case 'anual': case 'turnos': case 'ajustes': case 'habitos-config': case 'hoy':
    case 'fitness': case 'universidad': case 'tesis': case 'proyectos': case 'biblioteca': case 'crecimiento': case 'emociones':
    case 'familia': case 'hogar': case 'experiencias': case 'visionboard': case 'cuadernos': case 'calendario': case 'exportar': case 'cierre-anual':
      return { view: a };
    case 'finanzas': case 'carrera': case 'recuerdos': return { view: a, m: MM.test(b || '') ? +b : +cur };
    case 'proyecto': return b ? { view: 'proyecto', id: b } : null;
    case 'lista': return ENT[b] ? { view: 'lista', key: b, filter: c } : null;
    case 'respuesta': return /^\d+$/.test(b || '') && /^\d+$/.test(c || '') ? { view: 'respuesta', t: +b, i: +c } : null;
    case 'cuaderno': return b ? { view: 'cuaderno', id: b, n: /^\d+$/.test(c || '') && +c >= 1 ? +c : 1 } : null;
    case 'informes': return { view: 'informes', range: b || '', shift: ['todos', 'trabajo', 'descanso', 'dia', 'noche'].includes(c) ? c : 'todos' };
    case 'imprimir': return { view: 'imprimir', kind: b, param: c };
    case 'cierre-trimestre': return { view: 'cierre-trimestre', q: /^[1-4]$/.test(b || '') ? +b : D.quarterOf(+cur) };
    case 'trimestre': return /^[1-4]$/.test(b || '') ? { view: 'trimestre', q: +b } : { view: 'trimestre', q: D.quarterOf(+cur) };
    case 'mes': return MM.test(b || '') ? { view: 'mes', m: +b } : null;
    case 'semana': {
      const weeks = D.weeksOfYear();
      const mon = D.parseId(b) ? D.weekStart(b) : D.weekStart(todayInPlanner());
      return { view: 'semana', id: weeks.includes(mon) ? mon : weeks[0] };
    }
    case 'cierre-semana': {
      const weeks = D.weeksOfYear();
      const mon = D.parseId(b) ? D.weekStart(b) : D.weekStart(todayInPlanner());
      return { view: 'cierre-semana', id: weeks.includes(mon) ? mon : weeks[0] };
    }
    case 'dia': return D.isInYear(b) ? { view: 'dia', id: b } : null;
    case 'diario': return { view: 'diario', id: D.isInYear(b) ? b : todayInPlanner() };
    case 'habitos': return { view: 'habitos', m: MM.test(b || '') ? +b : +cur };
    case 'cierre-mes': return { view: 'cierre-mes', m: MM.test(b || '') ? +b : +cur };
    case 'tareas': return { view: 'tareas', filter: b || 'hoy' };
    case 'metas': return { view: 'metas', filter: b || 'activa' };
    case 'hojas': return { view: 'hojas', col: b };
    case 'hoja': return /^\d+$/.test(c || '') && +c >= 1 ? { view: 'hoja', col: b, n: +c } : null;
    case 'vision': return { view: 'vision', n: /^[1-3]$/.test(b || '') ? +b : 1 };
    case 'rueda': return { view: 'rueda', ev: b && (b === 'inicial' || MM.test(b)) ? b : 'inicial' };
    default: return { view: 'portada' };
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
    ${toolBtn('pen', 'Bolígrafo')}${toolBtn('pencil', 'Lápiz')}${toolBtn('highlighter', 'Resaltador')}${toolBtn('eraser', 'Borrador')}${toolBtn('lasso', 'Lazo: seleccionar y mover')}
    <span class="sep"></span>${colors}<span class="sep"></span>${sizes}<span class="sep"></span>
    <button class="ibtn" data-act="undo" aria-label="Deshacer">${ICONS.undo}</button>
    <button class="ibtn" data-act="redo" aria-label="Rehacer">${ICONS.redo}</button>
    <span class="sep"></span>
    <button class="ibtn ${state.settings.fingerDraws ? 'on' : ''}" data-act="finger" aria-label="Dibujar con el dedo">${ICONS.hand}</button>
    <button class="ibtn ${t.zoom === 'page' ? 'on' : ''}" data-act="zoom" aria-label="Ver página completa">${ICONS.fit}</button>
    <button class="ibtn" data-act="zout" aria-label="Alejar" ${(t.zoomLevel || 1) <= 1 ? 'disabled' : ''}>${ICONS.zoomout}</button>
    <span class="zoom-lbl">${Math.round((t.zoomLevel || 1) * 100)} %</span>
    <button class="ibtn" data-act="zin" aria-label="Acercar" ${(t.zoomLevel || 1) >= ZOOMS[ZOOMS.length - 1] ? 'disabled' : ''}>${ICONS.zoomin}</button>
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
  if (t.tool !== 'lasso') ink.clearSelection();
  ink.fingerDraws = state.settings.fingerDraws;
  ink.setInkMode(t.inkMode);
}

function saveTools() {
  schedule('meta', { key: 'tools', value: { ...state.tools }, updatedAt: Date.now() }, 600);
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
  else if (b.dataset.act === 'zoom') { t.zoom = t.zoom === 'page' ? 'width' : 'page'; t.zoomLevel = 1; layout(); }
  else if (b.dataset.act === 'zin' || b.dataset.act === 'zout') {
    const i = Math.max(0, ZOOMS.indexOf(t.zoomLevel || 1));
    t.zoomLevel = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i + (b.dataset.act === 'zin' ? 1 : -1)))];
    if (t.zoomLevel > 1) t.zoom = 'width';
    zoomAround();
  }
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

document.addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
  if (e.target.closest('input, textarea, select')) return;
  e.preventDefault();
  if (e.shiftKey) state.ink?.redo(); else state.ink?.undo();
});

// En modo escritura la capa de tinta cubre la página: un toque breve con el dedo
// se reenvía al elemento de debajo (casillas, enlaces, campos, selectores).
function forwardTap(x, y, canvas) {
  canvas.style.pointerEvents = 'none';
  const el = document.elementFromPoint(x, y);
  canvas.style.pointerEvents = '';
  if (!el) return;
  const action = el.closest('a, button, label, input[type="checkbox"]');
  if (action) { action.click(); return; }
  const field = el.closest('input, textarea, select');
  if (field) {
    field.focus();
    if (field.tagName !== 'SELECT') {
      const len = field.value.length;
      try { field.setSelectionRange(len, len); } catch { /* sin soporte */ }
    }
  }
}

// ---------- Escala y maquetación ----------
function layout() {
  const stage = $('#stage');
  const wrap = $('#sheet-wrap');
  const sheet = $('#sheet');
  if (!sheet) return;
  const H = state.pageH || PAGE_H;
  const phone = window.innerWidth <= 700;
  const tabsW = phone ? 0 : 66;
  const availW = stage.clientWidth - tabsW - (phone ? 16 : 56);
  let s = Math.min(availW / PAGE_W, 1.15);
  const fitPage = state.view === 'portada' || (state.tools.zoom === 'page' && state.inkPage);
  if (fitPage) s = Math.min(s, (stage.clientHeight - 60) / H);
  if (state.inkPage && state.view !== 'portada') s *= state.tools.zoomLevel || 1;
  s = Math.max(s, 0.2);
  wrap.style.width = `${PAGE_W * s}px`;
  wrap.style.height = `${H * s}px`;
  wrap.style.left = `${-tabsW / 2}px`;
  sheet.style.transform = `scale(${s})`;
  state.ink?.resize();
}

// Acerca o aleja manteniendo el centro de la vista.
function zoomAround() {
  const stage = $('#stage');
  const wrap = $('#sheet-wrap');
  const before = wrap.offsetWidth || 1;
  const cx = (stage.scrollLeft + stage.clientWidth / 2) / before;
  const cy = (stage.scrollTop + stage.clientHeight / 2) / (wrap.offsetHeight || 1);
  layout();
  stage.scrollLeft = cx * wrap.offsetWidth - stage.clientWidth / 2;
  stage.scrollTop = cy * wrap.offsetHeight - stage.clientHeight / 2;
}

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    // La matriz de hábitos cambia de formato según el ancho: se vuelve a dibujar.
    if (state.view === 'habitos') refresh(); else layout();
  }, 150);
});

function tabsHtml(activeMonth, view) {
  const months = D.MONTHS_SHORT.map((m, i) => `<a class="tab ${activeMonth === i + 1 ? 'on' : ''}" href="#/mes/${pad2(i + 1)}">${m}</a>`).join('');
  const t = todayInPlanner();
  const extra = [['INICIO', '#/inicio', 'inicio'], ['HÁBITOS', `#/habitos/${t.slice(5, 7)}`, 'habitos'], ['TAREAS', '#/tareas/hoy', 'tareas'],
    ['METAS', '#/metas', 'metas'], ['DIARIO', `#/diario/${t}`, 'diario'], ['HOY', '#/hoy', ''], ['ÍNDICE', '#/indice', 'indice']];
  return `<nav class="tabs" aria-label="Secciones">${months}<span class="gap"></span>
    ${extra.map(([l, h, v]) => `<a class="tab alt ${v && v === view ? 'on' : ''}" href="${h}">${l}</a>`).join('')}</nav>`;
}

// ---------- Render principal ----------
async function render({ keepScroll = false } = {}) {
  const token = ++state.renderToken;
  const stage = $('#stage');
  const scroll = keepScroll ? stage.scrollTop : 0;
  await flushAll();
  const route = parseRoute();
  if (!route) { location.replace('#/'); return; }
  if (route.view === 'hoy') { location.replace(`#/dia/${todayInPlanner()}`); return; }

  let view;
  try {
    view = await VIEWS[route.view](route);
  } catch (err) {
    console.error(err);
    toast('No se pudo abrir esta página.');
    return;
  }
  if (!view) { location.replace('#/'); return; }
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
  state.inkPage = !!view.ink;

  $('#page-title').textContent = view.title || '';
  document.title = view.title ? `${view.title} · Planner 2027` : 'Planner 2027';
  for (const [btn, href] of [['#btn-prev', view.prev], ['#btn-next', view.next]]) {
    $(btn).disabled = !href;
    $(btn).dataset.href = href || '';
  }

  const auto = view.height === 'auto';
  const wrap = $('#sheet-wrap');
  wrap.innerHTML = `<div class="sheet ${auto ? 'flow' : ''}" id="sheet">${view.html}</div>${tabsHtml(view.month || null, route.view)}`;
  const sheet = $('#sheet');
  if (auto) {
    sheet.style.height = 'auto';
    state.pageH = Math.max(900, Math.ceil(sheet.offsetHeight));
    sheet.style.height = `${state.pageH}px`;
  } else {
    state.pageH = view.height || PAGE_H;
    sheet.style.height = `${state.pageH}px`;
  }
  renderTools(!!view.ink);
  layout();

  // Campos de texto, casillas y selectores de la página
  if (view.pageId) {
    const kind = route.view;
    for (const el of $$('[data-field]', sheet)) {
      const k = el.dataset.field;
      if (el.type === 'checkbox') el.checked = !!state.fields[k];
      else if (state.fields[k] != null) el.value = state.fields[k];
      const sync = () => {
        state.fields[k] = el.type === 'checkbox' ? el.checked : el.value;
        el.closest('.prio')?.classList.toggle('done', el.type === 'checkbox' && el.checked);
        schedule('pages', { id: state.pageId, kind, fields: { ...state.fields }, updatedAt: Date.now() });
        linkLater(view.autoLink, state.fields);
      };
      const evt = el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(evt, sync);
      if (evt === 'input') el.addEventListener('blur', () => flushAll());
      if (el.type === 'checkbox') el.closest('.prio')?.classList.toggle('done', el.checked);
    }
  }

  if (view.ink) {
    const pageId = view.pageId;
    state.ink = new InkLayer({
      host: sheet, width: PAGE_W, height: state.pageH, scroller: stage,
      onTap: forwardTap,
      onChange: (strokes) => {
        schedule('ink', { id: pageId, strokes: strokes.slice(), updatedAt: Date.now() }, 300);
        updateUndo();
        linkLater(view.autoLink, state.fields);
      },
    });
    state.ink.load(inkRec ? inkRec.strokes : []);
    applyToolsToInk();
    updateUndo();
  }

  updateFav(view.title);
  if (view.after) await view.after(sheet);
  stage.scrollTop = scroll;
  if (!keepScroll) stage.scrollLeft = 0;
}
setRenderer(render);

// Marca hábitos vinculados (diario, gratitud, afirmaciones) poco después de escribir.
let linkTimer = null;
function linkLater(link, fields) {
  if (!link) return;
  clearTimeout(linkTimer);
  linkTimer = setTimeout(async () => {
    await flushAll();
    const date = typeof link.date === 'function' ? link.date(fields) : link.date;
    try { await autoSync(link.key, date); } catch (err) { console.warn(err); }
  }, 1500);
}

// ---------- Favoritos ----------
async function updateFav(title) {
  const favs = (await db.getMeta('favs', [])) || [];
  const on = favs.some((f) => f.href === location.hash);
  const b = $('#btn-fav');
  b.classList.toggle('on', on);
  b.dataset.title = title || '';
  b.hidden = !location.hash || location.hash === '#/' || location.hash === '#';
}
async function toggleFav() {
  const favs = (await db.getMeta('favs', [])) || [];
  const href = location.hash;
  const i = favs.findIndex((f) => f.href === href);
  if (i >= 0) favs.splice(i, 1); else favs.push({ href, title: $('#btn-fav').dataset.title || href });
  await db.setMeta('favs', favs);
  toast(i >= 0 ? 'Quitada de favoritos' : 'Agregada a favoritos (Índice y Cuadernos)');
  updateFav($('#btn-fav').dataset.title);
}

// Imprimir o guardar en PDF la página actual.
async function printPage() {
  await flushAll();
  document.body.classList.add('printing');
  setTimeout(() => {
    window.print();
    setTimeout(() => document.body.classList.remove('printing'), 500);
  }, 50);
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-print]')) printPage(); });

function bindBar() {
  $('#btn-inicio').innerHTML = `${ICONS.home}<span class="lbl">Inicio</span>`;
  $('#btn-index').innerHTML = `${ICONS.index}<span class="lbl">Índice</span>`;
  $('#btn-today').innerHTML = `${ICONS.today}<span class="lbl">Hoy</span>`;
  $('#btn-prev').innerHTML = ICONS.prev;
  $('#btn-next').innerHTML = ICONS.next;
  $('#btn-settings').innerHTML = ICONS.settings;
  $('#btn-fav').innerHTML = ICONS.star;
  $('#btn-print').innerHTML = ICONS.print;
  $('#btn-fav').addEventListener('click', toggleFav);
  $('#btn-print').addEventListener('click', printPage);
  $('#btn-home').addEventListener('click', () => go('#/'));
  $('#btn-inicio').addEventListener('click', () => go('#/inicio'));
  $('#btn-index').addEventListener('click', () => go('#/indice'));
  $('#btn-today').addEventListener('click', () => go(`#/dia/${todayInPlanner()}`));
  $('#btn-settings').addEventListener('click', () => go('#/ajustes'));
  for (const id of ['#btn-prev', '#btn-next']) {
    $(id).addEventListener('click', (e) => { const h = e.currentTarget.dataset.href; if (h) go(h); });
  }
}

async function loadPreferences() {
  const [settings, tools] = await Promise.all([db.getMeta('settings'), db.getMeta('tools')]);
  if (settings) Object.assign(state.settings, settings);
  if (tools) Object.assign(state.tools, tools);
}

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
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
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
  const lock = await getLock().catch(() => null);
  if (lock) await showLock(lock);
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    const l = await getLock().catch(() => null);
    if (l && hiddenAt && Date.now() - hiddenAt > (l.minutes ?? 5) * 60000) showLock(l);
  });
  window.addEventListener('hashchange', () => render());
  await render();
  registerServiceWorker();
}

start();
