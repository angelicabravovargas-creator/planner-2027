// Planner 2027 · módulos de seguimiento (Fase 2) y ajustes.
import * as D from './dates.js';
import * as db from './db.js';
import {
  state, $, $$, esc, cap, pad2, nf, pct, todayReal, todayInPlanner, ICONS, APP_VERSION,
  loadShiftContext, loadHabitData, saveNow, refresh, go, toast, modal, confirmDialog, formModal, flushAll, schedule,
  TASK_STATUS, PRIORITIES, isOpenTask, goalProgress, progressBar, linesToChecklist, checklistToLines,
} from './core.js';
import {
  HABIT_CATEGORIES, FREQ_TYPES, HABIT_KINDS, SUGGESTED_HABITS, STATUS_LABELS, freqLabel, isFlexible,
  cellState, habitStats, streaks, dayAdherence, workRestComparison, overallAdherence,
} from './habits.js';
import { editHabitLog } from './views-agenda.js';
import {
  buildBackup, backupFileName, validateBackup, planMerge, planReplace, deliverFile,
} from './backup.js';
import { HABIT_LINKS, linkOf, AUTO_SOURCES, goalAutoResolver } from './links.js';
import { getLock, enableLock, disableLock, checkPin, recoveryHtml } from './lock.js';

const GOAL_CATEGORIES = ['Personales', 'Financieras', 'Profesionales', 'Académicas', 'Deportivas', 'Familiares', 'Pareja', 'Emprendimientos', 'Hogar', 'Viajes', 'Experiencias', 'Crecimiento personal'];
const GOAL_STATUS = { activa: 'Activa', pausada: 'Pausada', lograda: 'Lograda', abandonada: 'Abandonada' };
const HORIZONS = { anual: 'Anual', trimestral: 'Trimestral', mensual: 'Mensual', semanal: 'Semanal' };

const CELL_MARK = { hecho: '✓', parcial: '◐', omitido: '–', noprog: '·', pendiente: '', sinregistro: '', futuro: '', libre: '' };

function monthStats(hd, ctx, m, today) {
  const [from, to] = D.monthRange(D.YEAR, m);
  const per = hd.active.map((h) => ({ h, s: habitStats(h, hd.logsByHabit[h.id] || {}, from, to, today, ctx.kindOf) }));
  return { from, to, per, overall: overallAdherence(per.map((x) => x.s)) };
}

// ======================= HÁBITOS =======================
async function habitos({ m }) {
  const [ctx, hd] = await Promise.all([loadShiftContext(), loadHabitData()]);
  const today = todayReal();
  const all = D.range(...D.monthRange(D.YEAR, m));
  const narrow = window.innerWidth < 1000;
  let half = state.tools.habitHalf;
  if (half === 'auto') half = narrow ? (today.slice(5, 7) === pad2(m) && +today.slice(8) > 15 ? '2' : '1') : 'all';
  const days = half === '1' ? all.slice(0, 15) : half === '2' ? all.slice(15) : all;
  const ms = monthStats(hd, ctx, m, today);
  const prev = m > 1 ? monthStats(hd, ctx, m - 1, today) : null;

  const head = days.map((d) => {
    const k = ctx.kindOf(d);
    return `<th class="${d === today ? 'today' : ''}"><b>${D.parseId(d).d}</b><i>${D.WEEKDAYS_SHORT[D.weekdayIndex(d)]}</i>${k ? `<s class="k-${k}"></s>` : ''}</th>`;
  }).join('');
  let rows = '';
  for (const cat of HABIT_CATEGORIES) {
    const list = ms.per.filter((x) => (x.h.category || 'Otros') === cat);
    if (!list.length) continue;
    rows += `<tr class="cat"><td colspan="${days.length + 2}">${esc(cat)}</td></tr>`;
    for (const { h, s } of list) {
      const logs = hd.logsByHabit[h.id] || {};
      const cells = days.map((d) => {
        const st = cellState(h, d, logs[d], today, ctx.kindOf);
        const val = logs[d] && logs[d].value != null && h.kind !== 'binario' ? logs[d].value : '';
        const showVal = val !== '' && st !== 'omitido' && (half !== 'all' || String(val).length <= 3);
        return `<td><button class="hc st-${st}" data-h="${h.id}" data-d="${d}" ${st === 'futuro' ? 'disabled' : ''} title="${esc(STATUS_LABELS[st])}${val !== '' ? `: ${esc(val)}` : ''}">${showVal ? `<small>${esc(val)}</small>` : CELL_MARK[st]}</button></td>`;
      }).join('');
      const stat = s.flexible
        ? (s.current ? `${s.current.done}/${s.current.target}` : pct(s.adherence))
        : pct(s.adherence);
      rows += `<tr><th class="hn"><span>${esc(h.name)}</span><em>${esc(freqLabel(h))}${h.target && h.kind !== 'binario' ? ` · meta ${h.target}${h.kind === 'duracion' ? ' min' : h.unit ? ` ${esc(h.unit)}` : ''}` : ''}</em></th>${cells}<td class="hp">${stat}</td></tr>`;
    }
  }
  const foot = days.map((d) => {
    if (d > today) return '<td></td>';
    const a = dayAdherence(hd.active, hd.logsByHabit, d, ctx.kindOf);
    return `<td class="fa">${a.total ? `${a.done}/${a.total}` : ''}</td>`;
  }).join('');

  // Indicadores
  const ranked = ms.per.filter((x) => !x.s.flexible && x.s.due >= 3).sort((a, b) => b.s.adherence - a.s.adherence);
  const top = ranked.slice(0, 3), low = ranked.slice(-3).reverse().filter((x) => !top.includes(x));
  const wr = workRestComparison(hd.active, hd.logsByHabit, ms.from, ms.to, today, ctx.kindOf);
  const heat = all.map((d) => {
    if (d > today) return `<span class="hm fut" title="${d}"></span>`;
    const a = dayAdherence(hd.active, hd.logsByHabit, d, ctx.kindOf);
    const done = hd.active.filter((h) => !isFlexible(h)).reduce((n, h) => n + (hd.logsByHabit[h.id]?.[d]?.status === 'hecho' ? 1 : 0), 0);
    const v = a.total ? done / a.total : null;
    return `<span class="hm" style="${v == null ? '' : `background:rgba(190,147,144,${0.12 + v * 0.88})`}" title="${D.formatShort(d)}: ${a.total ? `${a.done}/${a.total}` : 'sin programados'}">${D.parseId(d).d}</span>`;
  }).join('');
  const yearBars = Array.from({ length: 12 }, (_, i) => {
    const mm = i + 1;
    if (`${D.YEAR}-${pad2(mm)}-01` > today) return `<div class="yb"><span class="ybar empty"></span><i>${D.MONTHS_SHORT[i]}</i></div>`;
    const v = monthStats(hd, ctx, mm, today).overall;
    return `<div class="yb" title="${pct(v)}"><span class="ybar" style="height:${v == null ? 0 : Math.max(2, v)}%"></span><i>${D.MONTHS_SHORT[i]}</i><b>${v == null ? '' : nf(0).format(v)}</b></div>`;
  }).join('');
  const streakRows = ms.per.filter((x) => !x.s.flexible).map(({ h }) => {
    const st = streaks(h, hd.logsByHabit[h.id] || {}, today, ctx.kindOf);
    return `<tr><td>${esc(h.name)}</td><td>${st.current}</td><td>${st.best}</td></tr>`;
  }).join('');
  const yearAll = overallAdherence(hd.active.map((h) => habitStats(h, hd.logsByHabit[h.id] || {}, `${D.YEAR}-01-01`, `${D.YEAR}-12-31`, today, ctx.kindOf)));

  return {
    title: `Hábitos · ${cap(D.MONTHS[m - 1])}`, ink: false, height: 'auto', month: m,
    prev: m > 1 ? `#/habitos/${pad2(m - 1)}` : null, next: m < 12 ? `#/habitos/${pad2(m + 1)}` : null,
    html: `<div class="p-pad">
      <div class="m-head" style="margin-bottom:16px"><div><div class="num">Habit tracker</div><h1 class="h-serif" style="font-size:76px">${cap(D.MONTHS[m - 1])}</h1></div>
        <div class="seg">
          <button data-half="1" class="${half === '1' ? 'on' : ''}">1–15</button><button data-half="2" class="${half === '2' ? 'on' : ''}">16–${all.length}</button><button data-half="all" class="${half === 'all' ? 'on' : ''}">Mes</button>
          <a class="btn small" href="#/habitos-config">Editar hábitos</a></div></div>
      ${hd.active.length ? `
      <div class="ht-wrap"><table class="ht ${half === 'all' ? 'full' : 'half'}">
        <thead><tr><th class="hn"></th>${head}<th class="hp">${half === 'all' ? '%' : 'Mes'}</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr><th class="hn">Completados del día</th>${foot}<td class="hp">${pct(ms.overall)}</td></tr></tfoot>
      </table></div>
      <div class="ht-legend"><span><b class="hc st-hecho">✓</b>Completado</span><span><b class="hc st-parcial">◐</b>Parcial</span><span><b class="hc st-omitido">–</b>Omitido</span><span><b class="hc st-sinregistro"></b>Sin registro</span><span><b class="hc st-noprog">·</b>No programado</span>
        <span class="muted">Toca una casilla para cambiar su estado. Lo parcial no cuenta como completado.</span></div>

      <div class="ind-grid">
        <div class="card"><div class="label">Adherencia del mes</div><div class="big-num">${pct(ms.overall)}</div>
          <div class="muted">${prev ? `Mes anterior: ${pct(prev.overall)}` : 'Primer mes del año'} · Año: ${pct(yearAll)}</div></div>
        <div class="card"><div class="label">Trabajo vs descanso</div>
          ${ctx.config.start ? `<div class="wr"><span>Días de trabajo</span><b>${pct(wr.work.adherence)}</b></div>${progressBar(wr.work.adherence)}
          <div class="wr"><span>Días de descanso</span><b>${pct(wr.rest.adherence)}</b></div>${progressBar(wr.rest.adherence)}` : '<p class="muted">Configura tus turnos para ver esta comparación.</p>'}</div>
        <div class="card"><div class="label">Más consistentes</div>${top.length ? top.map((x) => `<div class="wr"><span>${esc(x.h.name)}</span><b>${pct(x.s.adherence)}</b></div>`).join('') : '<p class="muted">Se necesitan al menos 3 días programados.</p>'}</div>
        <div class="card"><div class="label">Con menor adherencia</div>${low.length ? low.map((x) => `<div class="wr"><span>${esc(x.h.name)}</span><b>${pct(x.s.adherence)}</b></div>`).join('') : '<p class="muted">Aún sin datos suficientes.</p>'}</div>
      </div>
      <div class="label" style="margin-top:30px">Mapa de calor del mes</div><div class="heat">${heat}</div>
      <div class="label" style="margin-top:30px">Adherencia por mes</div><div class="ybars">${yearBars}</div>
      <div class="label" style="margin-top:30px">Rachas (días programados seguidos)</div>
      <table class="mini-table"><thead><tr><th>Hábito</th><th>Actual</th><th>Mejor</th></tr></thead><tbody>${streakRows}</tbody></table>
      ` : `<div class="notice"><span>Aún no tienes hábitos configurados.</span><a class="btn small solid" href="#/habitos-config">Configurar hábitos</a></div>`}
    </div>`,
    after: (sheet) => {
      for (const b of $$('[data-half]', sheet)) b.addEventListener('click', () => { state.tools.habitHalf = b.dataset.half; refresh(); });
      for (const b of $$('.hc[data-h]', sheet)) {
        b.addEventListener('click', async () => {
          const h = hd.habits.find((x) => x.id === b.dataset.h);
          await editHabitLog(h, b.dataset.d, hd.logsByHabit[h.id] && hd.logsByHabit[h.id][b.dataset.d]);
          refresh();
        });
      }
    },
  };
}

async function editHabit(h = {}) {
  const res = await formModal({
    title: h.id ? 'Editar hábito' : 'Nuevo hábito', canDelete: !!h.id,
    values: { ...h, freqType: h.freq?.type || 'diario', days: (h.freq?.days || []).map(String), times: h.freq?.times || null, start: h.start || `${D.YEAR}-01-01`, kind: h.kind || 'binario', category: h.category || HABIT_CATEGORIES[0], link: linkOf(h) },
    fields: [
      { key: 'name', label: 'Nombre', required: true },
      { key: 'category', label: 'Categoría', type: 'select', options: HABIT_CATEGORIES.map((c) => [c, c]) },
      { key: 'kind', label: 'Tipo', type: 'select', options: Object.entries(HABIT_KINDS) },
      { key: 'target', label: 'Meta diaria', type: 'number', step: 'any', min: 0, when: ['kind', ['cantidad', 'duracion']], help: 'Si alcanzas la meta queda «completado»; si registras menos, «parcial».' },
      { key: 'unit', label: 'Unidad (ml, páginas, vasos…)', when: ['kind', ['cantidad']] },
      { key: 'freqType', label: 'Frecuencia', type: 'select', options: Object.entries(FREQ_TYPES) },
      { key: 'days', label: 'Días', type: 'checks', options: D.WEEKDAYS.map((w, i) => [String(i), cap(w)]), when: ['freqType', ['dias']] },
      { key: 'times', label: 'Cantidad de veces', type: 'number', min: 1, max: 31, when: ['freqType', ['semana', 'mes']] },
      { key: 'start', label: 'Contar desde', type: 'date', help: 'Los días anteriores no afectan la adherencia.' },
      { key: 'link', label: 'Marcar automáticamente con', type: 'select', options: Object.entries(HABIT_LINKS), help: 'El hábito se marca solo cuando registras eso en su módulo. Lo que marques a mano siempre tiene prioridad.' },
    ],
  });
  if (!res) return false;
  if (res === '__delete__') {
    if (!await confirmDialog('Eliminar hábito', `Se eliminará «${h.name}» y dejará de aparecer. Si solo quieres pausarlo, usa «Archivar».`)) return false;
    await db.deleteRecord(h);
    return true;
  }
  const freq = { type: res.freqType };
  if (res.freqType === 'dias') freq.days = res.days.map(Number);
  if (res.freqType === 'semana' || res.freqType === 'mes') freq.times = res.times || 1;
  await saveNow({
    ...h, id: h.id || db.newId('hab'), type: 'habit', name: res.name, category: res.category, kind: res.kind,
    target: res.kind === 'binario' ? null : res.target, unit: res.kind === 'cantidad' ? res.unit : '',
    freq, start: res.start || `${D.YEAR}-01-01`, order: h.order ?? Date.now(), archived: !!h.archived, link: res.link, deleted: false,
  });
  return true;
}

async function habitosConfig() {
  const hd = await loadHabitData();
  const row = (h, i, list) => `<div class="cfg-row ${h.archived ? 'arch' : ''}">
    <div><b>${esc(h.name)}</b><div class="desc">${esc(h.category || '')} · ${esc(HABIT_KINDS[h.kind || 'binario'])} · ${esc(freqLabel(h))}</div></div>
    <div class="cfg-act">
      ${h.archived ? '' : `<button class="ibtn" data-up="${h.id}" ${i === 0 ? 'disabled' : ''} aria-label="Subir">${ICONS.up}</button><button class="ibtn" data-down="${h.id}" ${i === list.length - 1 ? 'disabled' : ''} aria-label="Bajar">${ICONS.down}</button>`}
      <button class="btn small" data-arch="${h.id}">${h.archived ? 'Restaurar' : 'Archivar'}</button>
      <button class="ibtn" data-edit="${h.id}" aria-label="Editar">${ICONS.edit}</button></div></div>`;
  const active = hd.habits.filter((h) => !h.archived);
  const archived = hd.habits.filter((h) => h.archived);
  return {
    title: 'Configurar hábitos', ink: false, height: 'auto',
    html: `<div class="p-pad">
      <div class="eyebrow">Hábitos</div>
      <h1 class="h-serif" style="font-size:64px;margin:10px 0 24px">Mis hábitos</h1>
      <div class="quick" style="margin-bottom:24px"><button class="btn small solid" id="hb-new">Nuevo hábito</button>
        <button class="btn small" id="hb-seed">Cargar hábitos sugeridos</button><a class="btn small" href="#/habitos/${todayInPlanner().slice(5, 7)}">Ver matriz</a></div>
      <p class="muted small-note">Los hábitos sugeridos se cargan como diarios y de sí/no. Ajusta la frecuencia de cada uno (por ejemplo, entrenamiento «3 por semana» o «días de descanso») para que un hábito no programado no baje tu cumplimiento.</p>
      ${active.length ? active.map((h, i) => row(h, i, active)).join('') : '<p class="muted">Sin hábitos activos.</p>'}
      ${archived.length ? `<div class="label" style="margin-top:30px">Archivados</div>${archived.map((h, i) => row(h, i, archived)).join('')}` : ''}
    </div>`,
    after: (sheet) => {
      $('#hb-new', sheet).addEventListener('click', async () => { if (await editHabit()) refresh(); });
      $('#hb-seed', sheet).addEventListener('click', async () => {
        const existing = new Set(hd.habits.map((h) => h.name.toLowerCase()));
        let n = 0, order = Date.now();
        for (const [cat, names] of SUGGESTED_HABITS) {
          for (const name of names) {
            if (existing.has(name.toLowerCase())) continue;
            await db.saveRecord({ id: db.newId('hab'), type: 'habit', name, category: cat, kind: 'binario', target: null, unit: '', freq: { type: 'diario' }, start: `${D.YEAR}-01-01`, order: order++, archived: false, deleted: false });
            n++;
          }
        }
        toast(n ? `${n} hábitos agregados` : 'Ya estaban todos cargados');
        refresh();
      });
      const find = (id) => hd.habits.find((h) => h.id === id);
      for (const b of $$('[data-edit]', sheet)) b.addEventListener('click', async () => { if (await editHabit(find(b.dataset.edit))) refresh(); });
      for (const b of $$('[data-arch]', sheet)) b.addEventListener('click', async () => { const h = find(b.dataset.arch); await saveNow({ ...h, archived: !h.archived }); refresh(); });
      const move = async (id, dir) => {
        const i = active.findIndex((h) => h.id === id);
        const j = i + dir;
        if (j < 0 || j >= active.length) return;
        // Reasigna el orden de toda la lista para que sea estable.
        const list = active.slice();
        [list[i], list[j]] = [list[j], list[i]];
        for (let k = 0; k < list.length; k++) if (list[k].order !== k) await db.saveRecord({ ...list[k], order: k });
        refresh();
      };
      for (const b of $$('[data-up]', sheet)) b.addEventListener('click', () => move(b.dataset.up, -1));
      for (const b of $$('[data-down]', sheet)) b.addEventListener('click', () => move(b.dataset.down, 1));
    },
  };
}

// ======================= TAREAS =======================
export async function editTask(t = {}) {
  const goals = (await db.listRecords('goal')).filter((g) => (g.status || 'activa') !== 'abandonada');
  const ventures = (await db.listRecords('venture')).filter((v) => v.status !== 'cerrado' || v.id === t.projectId);
  const res = await formModal({
    title: t.id ? 'Editar tarea' : 'Nueva tarea', canDelete: !!t.id,
    values: { ...t, priority: t.priority || 'media', status: t.status || 'pendiente', subtasks: checklistToLines(t.subtasks) },
    fields: [
      { key: 'title', label: 'Título', required: true },
      { key: 'date', label: 'Fecha', type: 'date' },
      { key: 'priority', label: 'Prioridad', type: 'select', options: Object.entries(PRIORITIES) },
      { key: 'status', label: 'Estado', type: 'select', options: Object.entries(TASK_STATUS) },
      { key: 'category', label: 'Categoría o proyecto', placeholder: 'Universidad, hogar, trabajo…' },
      { key: 'goalId', label: 'Meta asociada', type: 'select', options: [['', 'Ninguna'], ...goals.map((g) => [g.id, g.name])] },
      { key: 'projectId', label: 'Proyecto o emprendimiento', type: 'select', options: [['', 'Ninguno'], ...ventures.map((v) => [v.id, v.name])] },
      { key: 'subtasks', label: 'Subtareas (una por línea)', type: 'textarea', rows: 3 },
      { key: 'notes', label: 'Descripción u observaciones', type: 'textarea', rows: 2 },
    ],
  });
  if (!res) return false;
  if (res === '__delete__') {
    if (!await confirmDialog('Eliminar tarea', `¿Eliminar «${t.title}»?`)) return false;
    await db.deleteRecord(t);
    return true;
  }
  const completedAt = res.status === 'completada' ? (t.completedAt || todayReal()) : null;
  await saveNow({
    ...t, id: t.id || db.newId('task'), type: 'task', title: res.title, date: res.date || null, priority: res.priority,
    status: res.status, category: res.category, goalId: res.goalId || null, projectId: res.projectId || null, notes: res.notes,
    subtasks: linesToChecklist(res.subtasks, t.subtasks), completedAt, deleted: false,
  });
  return true;
}

const TASK_FILTERS = { hoy: 'Hoy', semana: 'Esta semana', mes: 'Este mes', proximas: 'Próximas', atrasadas: 'Atrasadas', sinfecha: 'Sin fecha', categoria: 'Por categoría', completadas: 'Completadas' };

async function tareas({ filter }) {
  const [tasks, goals] = await Promise.all([db.listRecords('task'), db.listRecords('goal')]);
  const today = todayInPlanner();
  const mon = D.weekStart(today), sun = D.addDays(mon, 6);
  const [ms, me] = D.monthRange(D.YEAR, D.parseId(today).m);
  let title = TASK_FILTERS[filter] || 'Tareas';
  let list;
  const open = tasks.filter(isOpenTask);
  if (filter && filter.startsWith('dia-')) {
    const d = filter.slice(4);
    title = cap(D.formatLong(d));
    list = tasks.filter((t) => t.date === d);
  } else {
    switch (filter) {
      case 'semana': list = open.filter((t) => t.date && t.date >= mon && t.date <= sun); break;
      case 'mes': list = open.filter((t) => t.date && t.date >= ms && t.date <= me); break;
      case 'proximas': list = open.filter((t) => t.date && t.date > today); break;
      case 'atrasadas': list = open.filter((t) => t.date && t.date < today); break;
      case 'sinfecha': list = open.filter((t) => !t.date); break;
      case 'completadas': list = tasks.filter((t) => t.status === 'completada').sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || '')); break;
      case 'categoria': list = open; break;
      default: list = open.filter((t) => t.date === today || (t.date && t.date < today));
    }
  }
  const prio = { alta: 0, media: 1, baja: 2 };
  if (filter !== 'completadas') list.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || prio[a.priority] - prio[b.priority]);
  const goalName = (id) => goals.find((g) => g.id === id)?.name;
  const line = (t) => {
    const sub = t.subtasks || [];
    return `<div class="task-row p-${t.priority || 'media'} ${t.status === 'completada' ? 'done' : ''}">
      <span class="check"><input type="checkbox" data-done="${t.id}" ${t.status === 'completada' ? 'checked' : ''} aria-label="Completar"><span></span></span>
      <button class="task-main" data-edit="${t.id}"><b>${esc(t.title)}</b>
        <span class="desc">${t.date ? `${D.formatShort(t.date)}${t.date < today && isOpenTask(t) ? ' · <em class="late">atrasada</em>' : ''}` : 'Sin fecha'}
        · ${esc(PRIORITIES[t.priority] || 'Media')}${t.status !== 'pendiente' && t.status !== 'completada' ? ` · ${esc(TASK_STATUS[t.status])}` : ''}
        ${t.category ? ` · ${esc(t.category)}` : ''}${t.goalId && goalName(t.goalId) ? ` · Meta: ${esc(goalName(t.goalId))}` : ''}
        ${sub.length ? ` · ${sub.filter((s) => s.done).length}/${sub.length} subtareas` : ''}</span></button></div>`;
  };
  let body;
  if (filter === 'categoria') {
    const groups = {};
    for (const t of list) (groups[t.category || 'Sin categoría'] ||= []).push(t);
    body = Object.keys(groups).sort().map((g) => `<div class="label" style="margin-top:20px">${esc(g)}</div>${groups[g].map(line).join('')}`).join('');
  } else body = list.map(line).join('');
  return {
    title: `Tareas · ${title}`, ink: false, height: 'auto',
    html: `<div class="p-pad">
      <div class="eyebrow">Tareas</div>
      <h1 class="h-serif" style="font-size:64px;margin:10px 0 20px">${esc(title)}</h1>
      <div class="chips">${Object.entries(TASK_FILTERS).map(([k, v]) => `<a class="chip ${k === filter ? 'ready' : ''}" href="#/tareas/${k}">${v}</a>`).join('')}</div>
      <div class="quick" style="margin:20px 0"><button class="btn small solid" id="tk-new">${ICONS.plus} Nueva tarea</button></div>
      ${body || '<p class="muted">No hay tareas en esta vista.</p>'}
      <p class="muted small-note" style="margin-top:24px">Para que una tarea te avise, expórtala al calendario del iPad desde <a class="link" href="#/calendario">Calendario</a> o crea un recordatorio.</p>
    </div>`,
    after: (sheet) => {
      $('#tk-new', sheet).addEventListener('click', async () => {
        const date = filter && filter.startsWith('dia-') ? filter.slice(4) : (filter === 'sinfecha' ? null : today);
        if (await editTask({ date })) refresh();
      });
      for (const b of $$('[data-edit]', sheet)) b.addEventListener('click', async () => { if (await editTask(tasks.find((t) => t.id === b.dataset.edit))) refresh(); });
      for (const c of $$('[data-done]', sheet)) {
        c.addEventListener('change', async () => {
          const t = tasks.find((x) => x.id === c.dataset.done);
          await saveNow({ ...t, status: c.checked ? 'completada' : 'pendiente', completedAt: c.checked ? todayReal() : null });
          refresh();
        });
      }
    },
  };
}

// ======================= METAS =======================
async function editGoal(g = {}) {
  const all = await db.listRecords('goal');
  const parents = all.filter((x) => x.id !== g.id);
  const savings = await db.listRecords('saving');
  const res = await formModal({
    title: g.id ? 'Editar meta' : 'Nueva meta', canDelete: !!g.id,
    values: { ...g, category: g.category || GOAL_CATEGORIES[0], horizon: g.horizon || 'anual', status: g.status || 'activa', priority: g.priority || 'media', actions: checklistToLines(g.actions), start: g.start || todayInPlanner() },
    fields: [
      { key: 'name', label: 'Nombre', required: true },
      { key: 'category', label: 'Categoría', type: 'select', options: GOAL_CATEGORIES.map((c) => [c, c]) },
      { key: 'horizon', label: 'Horizonte', type: 'select', options: Object.entries(HORIZONS) },
      { key: 'parentId', label: 'Forma parte de (submeta)', type: 'select', options: [['', 'Ninguna'], ...parents.map((p) => [p.id, p.name])] },
      { key: 'motivation', label: 'Motivación: ¿por qué es importante?', type: 'textarea', rows: 2 },
      { key: 'start', label: 'Fecha de inicio', type: 'date' },
      { key: 'due', label: 'Fecha objetivo', type: 'date' },
      { key: 'priority', label: 'Prioridad', type: 'select', options: Object.entries(PRIORITIES) },
      { key: 'indicator', label: 'Indicador de éxito', placeholder: 'Ej.: monto ahorrado, kg, libros…' },
      { key: 'unit', label: 'Unidad' },
      { key: 'initial', label: 'Valor inicial', type: 'number', step: 'any' },
      { key: 'target', label: 'Valor objetivo', type: 'number', step: 'any' },
      { key: 'autoSource', label: 'Valor actual', type: 'select', options: Object.entries(AUTO_SOURCES), help: 'Automático: se calcula con tus registros y no hay que actualizarlo.' },
      { key: 'savingId', label: 'Meta de ahorro', type: 'select', options: [['', '—'], ...savings.map((x) => [x.id, x.name])], when: ['autoSource', ['saving']] },
      { key: 'current', label: 'Valor actual (manual)', type: 'number', step: 'any', when: ['autoSource', ['']] },
      { key: 'actions', label: 'Acciones e hitos (uno por línea)', type: 'textarea', rows: 4, help: 'Si no hay valores numéricos, el avance se calcula con las acciones marcadas.' },
      { key: 'status', label: 'Estado', type: 'select', options: Object.entries(GOAL_STATUS) },
      { key: 'reflections', label: 'Evidencias y reflexiones', type: 'textarea', rows: 3 },
    ],
  });
  if (!res) return false;
  if (res === '__delete__') {
    if (!await confirmDialog('Eliminar meta', `¿Eliminar «${g.name}»? Las tareas asociadas se conservan.`)) return false;
    await db.deleteRecord(g);
    return true;
  }
  await saveNow({ ...g, ...res, id: g.id || db.newId('goal'), type: 'goal', parentId: res.parentId || null, autoSource: res.autoSource || '', actions: linesToChecklist(res.actions, g.actions), deleted: false });
  return true;
}

async function metas({ filter = 'activa' }) {
  const [rawGoals, tasks, resolve] = await Promise.all([db.listRecords('goal'), db.listRecords('task'), goalAutoResolver()]);
  const goals = rawGoals.map(resolve);
  const shown = goals.filter((g) => filter === 'todas' || (g.status || 'activa') === filter);
  const roots = shown.filter((g) => !g.parentId || !shown.some((p) => p.id === g.parentId));
  const card = (g, depth = 0) => {
    const p = goalProgress(g);
    const linked = tasks.filter((t) => t.goalId === g.id);
    const kids = shown.filter((x) => x.parentId === g.id);
    const num = g.target != null && g.target !== '' ? `${g.current ?? '—'} de ${g.target}${g.unit ? ` ${esc(g.unit)}` : ''}${g.autoSource ? ' · automático' : ''}` : '';
    return `<div class="goal-card ${depth ? 'sub' : ''}">
      <div class="goal-top"><div><div class="eyebrow">${esc(g.category || '')} · ${esc(HORIZONS[g.horizon] || 'Anual')}${g.due ? ` · hasta ${D.formatShort(g.due)}` : ''}</div>
        <h3>${esc(g.name)}</h3></div><button class="ibtn" data-edit="${g.id}" aria-label="Editar">${ICONS.edit}</button></div>
      ${g.motivation ? `<p class="serif-q">${esc(g.motivation)}</p>` : ''}
      <div class="wr"><span>${num || (p == null ? 'Agrega valores o acciones para medir el avance' : 'Avance por acciones')}</span><b>${pct(p)}</b></div>${progressBar(p)}
      ${(g.actions || []).length ? `<div class="acts">${g.actions.map((a, i) => `<label class="task-line"><span class="check"><input type="checkbox" data-act="${g.id}:${i}" ${a.done ? 'checked' : ''}><span></span></span><span class="${a.done ? 'done' : ''}">${esc(a.t)}</span></label>`).join('')}</div>` : ''}
      ${linked.length ? `<div class="desc">Tareas asociadas: ${linked.filter((t) => t.status === 'completada').length}/${linked.length} completadas</div>` : ''}
      ${kids.map((k) => card(k, depth + 1)).join('')}
    </div>`;
  };
  return {
    title: 'Metas', ink: false, height: 'auto',
    html: `<div class="p-pad">
      <div class="eyebrow">Metas ${D.YEAR}</div>
      <h1 class="h-serif" style="font-size:64px;margin:10px 0 20px">Metas y objetivos</h1>
      <div class="chips">${[...Object.entries(GOAL_STATUS), ['todas', 'Todas']].map(([k, v]) => `<a class="chip ${k === filter ? 'ready' : ''}" href="#/metas/${k}">${v}</a>`).join('')}</div>
      <div class="quick" style="margin:20px 0"><button class="btn small solid" id="gl-new">${ICONS.plus} Nueva meta</button></div>
      ${roots.map((g) => card(g)).join('') || '<p class="muted">No hay metas en esta vista.</p>'}
      <p class="muted small-note" style="margin-top:24px">Las metas de ahorro, lectura, peso, entrenamiento y estudio pueden calcular su valor actual solas: elige un valor automático al editarlas.</p>
    </div>`,
    after: (sheet) => {
      $('#gl-new', sheet).addEventListener('click', async () => { if (await editGoal()) refresh(); });
      for (const b of $$('[data-edit]', sheet)) b.addEventListener('click', async () => { if (await editGoal(rawGoals.find((g) => g.id === b.dataset.edit))) refresh(); });
      for (const c of $$('[data-act]', sheet)) {
        c.addEventListener('change', async () => {
          const [gid, i] = c.dataset.act.split(':');
          const g = rawGoals.find((x) => x.id === gid);
          const actions = g.actions.map((a, k) => (k === +i ? { ...a, done: c.checked } : a));
          await saveNow({ ...g, actions });
          refresh();
        });
      }
    },
  };
}

// ======================= DIARIO Y HOJAS =======================
const JOURNAL_QUESTIONS = ['¿Cómo me siento?', '¿Qué estoy pensando?', '¿Qué me preocupa?', '¿Qué me hace feliz?', '¿Qué agradezco?', '¿Qué aprendí?', '¿Qué necesito?', '¿Qué quiero soltar?', '¿Qué quiero recordar?', '¿Qué necesito decirme hoy?'];

function diario({ id }) {
  const q = JOURNAL_QUESTIONS[(D.dayOfYear(id) - 1) % JOURNAL_QUESTIONS.length];
  const sel = (k, label, opts) => `<div><div class="label">${label}</div><select class="lined" data-field="${k}"><option value=""></option>${opts.map((o, i) => `<option value="${i + 1}">${o}</option>`).join('')}</select></div>`;
  return {
    title: `Diario · ${D.formatShort(id)}`, pageId: `diario:${id}`, ink: true, month: D.parseId(id).m, autoLink: { key: 'journal', date: id },
    prev: id > `${D.YEAR}-01-01` ? `#/diario/${D.addDays(id, -1)}` : null, next: id < `${D.YEAR}-12-31` ? `#/diario/${D.addDays(id, 1)}` : null,
    html: `<div class="p-pad">
      <div class="j-head"><div class="script" style="font-size:60px;line-height:1">Querido diario</div>
        <div class="eyebrow"><a class="link" href="#/dia/${id}">${esc(D.formatLong(id))}</a></div></div>
      <div class="mood-row j-moods">
        ${sel('animo', 'Estado de ánimo', ['Muy bajo', 'Bajo', 'Neutral', 'Bien', 'Muy bien'])}
        ${sel('energia', 'Energía', ['1', '2', '3', '4', '5'])}
        ${sel('estres', 'Estrés percibido', ['1', '2', '3', '4', '5'])}
        <div style="flex:2"><div class="label">Emociones</div><input class="lined" data-field="emociones" placeholder="calma, gratitud, cansancio…"></div>
      </div>
      <div class="j-q"><span class="eyebrow">Pregunta de hoy</span><span class="serif-q">${esc(q)}</span></div>
      <textarea class="lined" data-field="texto" style="height:960px" aria-label="Escritura libre"></textarea>
    </div>`,
  };
}

export const COLLECTIONS = {
  gratitud: {
    title: 'Gratitud', intro: 'Gratitud diaria, semanal, mensual y anual.',
    prompts: ['¿Qué pequeñas cosas hicieron especial mi día?', '¿Qué agradezco de mí misma?', '¿Qué personas agradezco tener en mi vida?', '¿Qué tengo hoy que antes deseaba?'],
  },
  afirmaciones: {
    title: 'Afirmaciones y decretos', intro: 'Frases en presente que te recuerdan quién eliges ser. Son una práctica de reflexión y motivación, no una garantía de resultados.',
    prompts: ['¿Qué quiero atraer a mi vida?', '¿Qué acciones puedo realizar para acercarme a mis sueños?', 'Yo soy…', 'Elijo…'],
  },
  cartas: {
    title: 'Cartas e intenciones', intro: 'Cartas al futuro, visualizaciones y la descripción de tu vida ideal.',
    prompts: ['Carta a mi yo del futuro', 'Descripción de mi vida ideal', 'Visualización', 'Intenciones para esta etapa'],
  },
};

async function hojas({ col }) {
  const c = COLLECTIONS[col];
  if (!c) return null;
  const count = (await db.getMeta(`col:${col}`, 0)) || 0;
  const pages = await Promise.all(Array.from({ length: count }, (_, i) => db.get('pages', `hoja:${col}:${i + 1}`)));
  const list = pages.map((p, i) => {
    const f = (p && p.fields) || {};
    return `<a class="idx-item" href="#/hoja/${col}/${i + 1}"><span>${esc(f.titulo || `Página ${i + 1}`)}</span><span class="muted">${f.fecha ? esc(f.fecha) : ''}</span></a>`;
  }).reverse().join('');
  return {
    title: c.title, ink: false, height: 'auto',
    html: `<div class="p-pad">
      <div class="eyebrow">Cuaderno</div>
      <h1 class="h-serif" style="font-size:72px;margin:10px 0 14px">${esc(c.title)}</h1>
      <p class="serif-q">${esc(c.intro)}</p>
      <div class="quick" style="margin:24px 0"><button class="btn small solid" id="col-new">${ICONS.plus} Nueva página</button></div>
      ${list || '<p class="muted">Aún no hay páginas.</p>'}
    </div>`,
    after: (sheet) => {
      $('#col-new', sheet).addEventListener('click', async () => {
        const n = count + 1;
        await db.setMeta(`col:${col}`, n);
        await db.put('pages', { id: `hoja:${col}:${n}`, kind: 'hoja', fields: { fecha: todayReal() }, updatedAt: Date.now() });
        go(`#/hoja/${col}/${n}`);
      });
    },
  };
}

async function hoja({ col, n }) {
  const c = COLLECTIONS[col];
  if (!c) return null;
  const count = (await db.getMeta(`col:${col}`, 0)) || 0;
  return {
    title: `${c.title} · ${n}`, pageId: `hoja:${col}:${n}`, ink: true,
    autoLink: col === 'gratitud' ? { key: 'gratitude', date: (f) => f.fecha } : col === 'afirmaciones' ? { key: 'affirmations', date: (f) => f.fecha } : null,
    prev: n > 1 ? `#/hoja/${col}/${n - 1}` : null, next: n < count ? `#/hoja/${col}/${n + 1}` : null,
    html: `<div class="p-pad">
      <div class="j-head"><div><div class="eyebrow"><a class="link" href="#/hojas/${col}">${esc(c.title)}</a> · página ${n}</div>
        <input class="lined title-in" data-field="titulo" placeholder="Título"></div>
        <input class="lined date-in" type="date" data-field="fecha"></div>
      <div class="prompts">${c.prompts.map((p) => `<span class="chip">${esc(p)}</span>`).join('')}</div>
      <textarea class="lined" data-field="texto" style="height:1080px"></textarea>
    </div>`,
  };
}

// ======================= VISIÓN 2027 =======================
const VISION = [
  [['palabra', 'Mi palabra del año', 1], ['intencion', 'Mi intención principal', 3], ['sentir', 'Cómo quiero sentirme', 3], ['persona', 'La persona en la que quiero convertirme', 3],
    ['dejar', 'Qué quiero dejar atrás', 3], ['comenzar', 'Qué quiero comenzar', 3], ['mantener', 'Qué quiero mantener', 3], ['aprender', 'Qué necesito aprender', 3], ['mejorar', 'Qué quiero mejorar', 3], ['proteger', 'Qué quiero proteger', 3]],
  [['prioridades', 'Mis prioridades', 4], ['valores', 'Mis valores', 4], ['limites', 'Mis límites no negociables', 4], ['suenos', 'Mis grandes sueños', 4],
    ['exito', 'Mi definición de éxito', 4], ['diciembre', 'Cómo quiero que sea mi vida en diciembre de 2027', 4]],
  [['carta', 'Carta a mi yo del futuro', 24]],
];

function vision({ n }) {
  const blocks = VISION[n - 1];
  const single = blocks.length === 1;
  return {
    title: `Visión ${D.YEAR} · ${n}/3`, pageId: `vision:${D.YEAR}-${n}`, ink: true,
    prev: n > 1 ? `#/vision/${n - 1}` : null, next: n < 3 ? `#/vision/${n + 1}` : null,
    html: `<div class="p-pad">
      <div class="eyebrow">Planificación anual · ${n} de 3</div>
      <h1 class="h-serif" style="font-size:72px;margin:10px 0 30px">${n === 3 ? 'Querida yo de diciembre' : `Mi visión de ${D.YEAR}`}</h1>
      <div class="${single ? '' : 'v-grid'}">${blocks.map(([k, label, lines]) => `<div class="block"><div class="label">${esc(label)}</div>
        ${lines === 1 ? `<input class="lined" data-field="${k}">` : `<textarea class="lined" data-field="${k}" style="height:${lines * 40}px"></textarea>`}</div>`).join('')}</div>
      ${n === 1 ? '<div class="m-links" style="margin-top:6px"><a class="link" href="#/rueda">Rueda de la vida</a></div>' : ''}
    </div>`,
  };
}

// ======================= RUEDA DE LA VIDA =======================
const WHEEL_AREAS = ['Salud física', 'Bienestar emocional', 'Finanzas', 'Carrera profesional', 'Estudios', 'Familia', 'Pareja', 'Vida social', 'Crecimiento personal', 'Descanso', 'Recreación', 'Hogar', 'Propósito'];
const WHEEL_EVALS = [['inicial', 'Inicial'], ...D.MONTHS_SHORT.map((m, i) => [pad2(i + 1), m])];

function radarSvg(series) {
  const cx = 230, cy = 230, R = 170, n = WHEEL_AREAS.length;
  const pt = (i, v) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * R * (v / 10), cy + Math.sin(a) * R * (v / 10)];
  };
  let g = '';
  for (const lv of [2, 4, 6, 8, 10]) g += `<polygon points="${WHEEL_AREAS.map((_, i) => pt(i, lv).join(',')).join(' ')}" fill="none" stroke="rgba(128,100,91,.18)"/>`;
  WHEEL_AREAS.forEach((a, i) => {
    const [x, y] = pt(i, 10);
    const [lx, ly] = pt(i, 11.6);
    g += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="rgba(128,100,91,.14)"/>`;
    g += `<text x="${lx}" y="${ly}" text-anchor="middle" dominant-baseline="middle" font-size="12" fill="#6E5A52">${esc(a)}</text>`;
  });
  for (const s of series) {
    if (!s.values.some((v) => v)) continue;
    g += `<polygon points="${s.values.map((v, i) => pt(i, v || 0).join(',')).join(' ')}" fill="${s.fill}" stroke="${s.stroke}" stroke-width="2"/>`;
  }
  return `<svg viewBox="-60 -10 580 480" class="radar" role="img" aria-label="Rueda de la vida">${g}</svg>`;
}

async function rueda({ ev = 'inicial' }) {
  const rec = await db.get('pages', `rueda:${D.YEAR}`);
  const f = (rec && rec.fields) || {};
  const vals = (e) => WHEEL_AREAS.map((a) => Number(f[`${e}|${a}`]) || 0);
  const evLabel = WHEEL_EVALS.find(([k]) => k === ev)?.[1] || 'Inicial';
  const hist = WHEEL_EVALS.filter(([k]) => vals(k).some((v) => v));
  return {
    title: 'Rueda de la vida', pageId: `rueda:${D.YEAR}`, ink: false, height: 'auto',
    html: `<div class="p-pad">
      <div class="eyebrow">Planificación anual</div>
      <h1 class="h-serif" style="font-size:72px;margin:10px 0 20px">Rueda de la vida</h1>
      <div class="chips">${WHEEL_EVALS.map(([k, l]) => `<a class="chip ${k === ev ? 'ready' : ''}" href="#/rueda/${k}">${l}</a>`).join('')}</div>
      <div class="wheel">
        <div class="wheel-chart" id="radar">${radarSvg([{ values: vals('inicial'), fill: 'rgba(224,182,183,.18)', stroke: '#E0B6B7' }, ev !== 'inicial' ? { values: vals(ev), fill: 'rgba(128,100,91,.12)', stroke: '#80645B' } : null].filter(Boolean))}
          <div class="legend"><span><i style="background:#E0B6B7"></i>Inicial</span>${ev !== 'inicial' ? `<span><i style="background:#80645B"></i>${esc(evLabel)}</span>` : ''}</div></div>
        <div class="wheel-in"><div class="label">Evaluación ${esc(evLabel)} (1 a 10)</div>
          ${WHEEL_AREAS.map((a) => `<label class="slider"><span>${esc(a)}</span><input type="range" min="0" max="10" step="1" data-field="${ev}|${a}" data-area="${esc(a)}"><b></b></label>`).join('')}
          <p class="muted small-note">0 = sin evaluar.</p></div>
      </div>
      ${hist.length ? `<div class="label" style="margin-top:28px">Historial</div>
      <table class="mini-table wide"><thead><tr><th>Área</th>${hist.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead>
      <tbody>${WHEEL_AREAS.map((a) => `<tr><td>${esc(a)}</td>${hist.map(([k]) => `<td>${f[`${k}|${a}`] && f[`${k}|${a}`] !== '0' ? f[`${k}|${a}`] : '—'}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}
    </div>`,
    after: (sheet) => {
      const update = () => {
        const cur = $$('input[type=range]', sheet).map((i) => +i.value);
        $$('input[type=range]', sheet).forEach((i) => { i.nextElementSibling.textContent = i.value === '0' ? '—' : i.value; });
        const series = [{ values: ev === 'inicial' ? cur : vals('inicial'), fill: 'rgba(224,182,183,.18)', stroke: '#E0B6B7' }];
        if (ev !== 'inicial') series.push({ values: cur, fill: 'rgba(128,100,91,.12)', stroke: '#80645B' });
        $('#radar svg', sheet).outerHTML = radarSvg(series);
      };
      // Lo no evaluado parte en 0 («sin evaluar»), nunca en un valor inventado.
      for (const i of $$('input[type=range]', sheet)) { if (f[i.dataset.field] == null) i.value = '0'; i.addEventListener('input', update); }
      update();
    },
  };
}

// ======================= CIERRES =======================
const WEEK_PROMPTS = ['Mis tres mayores logros', 'Qué agradezco', 'Qué aprendí', 'Qué disfruté', 'Qué me costó', 'Qué podría mejorar', 'Qué necesito dejar atrás', 'Qué quiero repetir', 'Cómo me sentí', 'Qué priorizaré la próxima semana'];
const MONTH_PROMPTS = ['¿Cuál fue mi mayor logro?', '¿Qué aprendí?', '¿Qué agradezco?', '¿Qué me hizo feliz?', '¿Qué desafío superé?', '¿Qué hábitos me ayudaron?', '¿Qué hábitos quiero mejorar?',
  '¿En qué utilicé mi tiempo?', '¿Qué decisiones me acercaron a mis objetivos?', '¿Qué necesito cambiar?', '¿Qué quiero soltar?', '¿Qué quiero llevar al próximo mes?', '¿De qué estoy orgullosa?', '¿Cómo quiero sentirme el próximo mes?'];

// Resumen de otros módulos para los cierres (solo lo registrado).
async function weekExtras(from, to) {
  const { periodSummary } = await import('./finance.js');
  const [works, cardio, study, reads, txns] = await Promise.all(['workout', 'cardio', 'study', 'readsession', 'txn'].map((t) => db.listRecords(t)));
  const inR = (r) => r.date && r.date >= from && r.date <= to;
  const sum = (l, f) => l.filter(inR).reduce((s, r) => s + (Number(r[f]) || 0), 0);
  const fin = periodSummary(txns, from, to);
  const clp = (v) => new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(v);
  return `<div class="sum-grid small">
    <div><b>${works.filter(inR).length}</b><span>Entrenamientos · ${sum(cardio, 'minutes')} min de cardio</span></div>
    <div><b>${Math.round(sum(study, 'minutes') / 6) / 10} h</b><span>Estudio</span></div>
    <div><b>${sum(reads, 'pages')}</b><span>Páginas leídas</span></div>
    <div><b>${clp(fin.gastos)}</b><span>Gastos · ahorro neto ${clp(fin.ahorroNeto)}</span></div></div>`;
}

const promptGrid = (list, lines = 2) => `<div class="v-grid">${list.map((p, i) => `<div class="block"><div class="label">${esc(p)}</div><textarea class="lined" data-field="q${i + 1}" style="height:${lines * 40}px"></textarea></div>`).join('')}</div>`;

async function cierreSemana({ id }) {
  const mon = D.weekStart(id), sun = D.addDays(mon, 6);
  const [ctx, hd, tasks] = await Promise.all([loadShiftContext(), loadHabitData(), db.listRecords('task')]);
  const today = todayReal();
  const stats = hd.active.map((h) => habitStats(h, hd.logsByHabit[h.id] || {}, mon, sun, today, ctx.kindOf));
  const done = stats.reduce((n, s) => n + (s.flexible ? 0 : s.done), 0);
  const adh = overallAdherence(stats);
  const completed = tasks.filter((t) => t.status === 'completada' && t.completedAt && t.completedAt >= mon && t.completedAt <= sun).length;
  const pending = tasks.filter((t) => isOpenTask(t) && t.date && t.date >= mon && t.date <= sun).length;
  const w = D.isoWeek(mon);
  return {
    title: `Cierre · semana ${w.week}`, pageId: `cierresemana:${mon}`, ink: true,
    prev: `#/cierre-semana/${D.addDays(mon, -7)}`, next: mon < D.weeksOfYear().slice(-1)[0] ? `#/cierre-semana/${D.addDays(mon, 7)}` : null,
    html: `<div class="p-pad">
      <div class="eyebrow"><a class="link" href="#/semana/${mon}">Semana ${w.week} · ${D.formatShort(mon)} – ${D.formatShort(sun)}</a></div>
      <h1 class="h-serif" style="font-size:72px;margin:10px 0 24px">Cierre semanal</h1>
      <div class="sum-grid">
        <div><b>${pct(adh)}</b><span>Adherencia de hábitos</span></div>
        <div><b>${done}</b><span>Hábitos completados</span></div>
        <div><b>${completed}</b><span>Tareas completadas</span></div>
        <div><b>${pending}</b><span>Tareas pendientes de la semana</span></div>
      </div>
      ${await weekExtras(mon, sun)}
      ${promptGrid(WEEK_PROMPTS, 3)}
    </div>`,
  };
}

async function cierreMes({ m }) {
  const [ctx, hd, tasks, goals] = await Promise.all([loadShiftContext(), loadHabitData(), db.listRecords('task'), db.listRecords('goal')]);
  const today = todayReal();
  const cur = monthStats(hd, ctx, m, today);
  const prev = m > 1 ? monthStats(hd, ctx, m - 1, today) : null;
  const ranked = cur.per.filter((x) => !x.s.flexible && x.s.due >= 3).sort((a, b) => b.s.adherence - a.s.adherence);
  const completed = tasks.filter((t) => t.status === 'completada' && t.completedAt && t.completedAt >= cur.from && t.completedAt <= cur.to).length;
  const journals = (await Promise.all(D.range(cur.from, cur.to).map((d) => db.get('pages', `diario:${d}`)))).filter((p) => p && Object.values(p.fields || {}).some(Boolean)).length;
  const active = goals.filter((g) => (g.status || 'activa') === 'activa');
  const diff = cur.overall != null && prev && prev.overall != null ? cur.overall - prev.overall : null;
  return {
    title: `Cierre · ${cap(D.MONTHS[m - 1])}`, pageId: `cierremes:${D.YEAR}-${pad2(m)}`, ink: true, height: 1750, month: m,
    prev: m > 1 ? `#/cierre-mes/${pad2(m - 1)}` : null, next: m < 12 ? `#/cierre-mes/${pad2(m + 1)}` : null,
    html: `<div class="p-pad">
      <div class="eyebrow"><a class="link" href="#/mes/${pad2(m)}">${cap(D.MONTHS[m - 1])} ${D.YEAR}</a></div>
      <h1 class="h-serif" style="font-size:72px;margin:10px 0 24px">Cierre mensual</h1>
      <div class="sum-grid">
        <div><b>${pct(cur.overall)}</b><span>Adherencia de hábitos${diff != null ? ` · ${diff >= 0 ? '+' : ''}${nf(0).format(diff)} pts vs mes anterior` : ''}</span></div>
        <div><b>${completed}</b><span>Tareas completadas</span></div>
        <div><b>${journals}</b><span>Días con diario</span></div>
        <div><b>${active.length}</b><span>Metas activas</span></div>
      </div>
      <div class="d-cols" style="margin:18px 0 8px">
        <div><div class="label">Hábitos más consistentes</div>${ranked.slice(0, 3).map((x) => `<div class="wr"><span>${esc(x.h.name)}</span><b>${pct(x.s.adherence)}</b></div>`).join('') || '<p class="muted">Sin datos suficientes.</p>'}</div>
        <div><div class="label">Progreso de metas</div>${active.slice(0, 4).map((g) => `<div class="wr"><span>${esc(g.name)}</span><b>${pct(goalProgress(g))}</b></div>`).join('') || '<p class="muted">Sin metas activas.</p>'}</div>
      </div>
      ${await weekExtras(cur.from, cur.to)}
      <p class="muted small-note">Cada indicador se lee por separado: no hay una nota única para el mes. <a class="link" href="#/recuerdos/${pad2(m)}">Galería de recuerdos</a> · <a class="link" href="#/finanzas/${pad2(m)}">Cierre financiero</a> · <a class="link" href="#/informes/mes-${pad2(m)}/todos">Informe del mes</a></p>
      ${promptGrid(MONTH_PROMPTS, 2)}
    </div>`,
  };
}

// ======================= AJUSTES Y RESPALDO =======================
function ajustes() {
  return {
    title: 'Respaldo y ajustes', ink: false, height: 'auto',
    html: `<div class="p-pad">
      <div class="eyebrow">Planner ${D.YEAR}</div>
      <h1 class="h-serif" style="font-size:72px;margin:10px 0 34px">Respaldo y ajustes</h1>
      <div class="label">Respaldo</div>
      <div class="set-row"><div>Último respaldo<div class="desc" id="st-last">—</div></div><button class="btn small solid" id="btn-export">Exportar respaldo</button></div>
      <div class="set-row"><div>Restaurar desde un archivo<div class="desc">Combina el respaldo con lo actual sin duplicar, o reemplaza todo.</div></div>
        <label class="btn small" style="position:relative;overflow:hidden">Importar respaldo<input type="file" id="file-import" accept="application/json,.json" style="position:absolute;inset:0;opacity:0;cursor:pointer"></label></div>
      <div class="set-row"><div><div class="desc" style="font-size:15px">En iPad, «Exportar respaldo» abre el menú Compartir: elige <b>Guardar en Archivos</b> y una carpeta de iCloud Drive o del iPad. Guarda un respaldo al menos una vez por semana.</div></div></div>

      <div class="label" style="margin-top:36px">Configuración</div>
      <div class="set-row"><div>Turnos 7x7<div class="desc">Ciclo, horarios, vacaciones, permisos y feriados.</div></div><a class="btn small" href="#/turnos">Abrir</a></div>
      <div class="set-row"><div>Hábitos<div class="desc">Crear, editar, archivar y ordenar.</div></div><a class="btn small" href="#/habitos-config">Abrir</a></div>
      <div class="set-row"><div>Dibujar también con el dedo o el ratón<div class="desc">Desactivado: solo el Apple Pencil escribe y el dedo desplaza la página o toca casillas.</div></div>
        <label class="switch"><input type="checkbox" id="set-finger"><span></span></label></div>
      <div class="set-row"><div>Nombre en la portada<div class="desc">Se guarda solo en este dispositivo.</div></div><input class="text" id="set-name" maxlength="40" placeholder="Tu nombre"></div>

      <div class="label" style="margin-top:36px">Privacidad</div>
      <div class="set-row"><div>Bloqueo con PIN<div class="desc" id="st-lock">—</div></div><div class="quick" id="lock-btns"></div></div>
      <div class="set-row"><div><div class="desc" style="font-size:15px">El PIN es una pantalla de privacidad: impide que alguien que tome el iPad vea tus páginas, pero no cifra los datos. Face ID no está disponible para apps web sin un servidor de autenticación. Tus registros nunca salen del dispositivo salvo en los respaldos que tú exportas.</div></div></div>

      <div class="label" style="margin-top:36px">Usar el planner en varios dispositivos</div>
      <div class="set-row"><div><div class="desc" style="font-size:15px">No hay sincronización automática (no usa servidores). Para pasar tus datos del iPad al iPhone o al Mac: <b>1.</b> Exporta un respaldo en el iPad y guárdalo en iCloud Drive. <b>2.</b> En el otro dispositivo abre el planner, toca «Importar respaldo», elige el archivo y <b>Combinar</b>. Combinar conserva la versión más reciente de cada registro y no duplica nada, así puedes hacerlo en ambos sentidos. Escribe en un dispositivo a la vez para evitar que dos versiones de la misma página compitan.</div></div></div>

      <div class="label" style="margin-top:36px">Estado del almacenamiento</div>
      <div class="set-row"><div>Almacenamiento persistente<div class="desc" id="st-persist">Comprobando…</div></div></div>
      <div class="set-row"><div>Funcionamiento sin internet<div class="desc" id="st-offline">Comprobando…</div></div></div>
      <div class="set-row"><div>Instalada en la pantalla de inicio<div class="desc" id="st-standalone"></div></div></div>
      <div class="set-row"><div>Registros guardados<div class="desc" id="st-counts">—</div></div></div>
      <div class="set-row"><div>Versión<div class="desc">${esc(APP_VERSION)}</div></div></div>
    </div>`,
    after: bindSettings,
  };
}

async function bindSettings(sheet) {
  const last = await db.getMeta('lastBackup');
  $('#st-last', sheet).textContent = last ? new Date(last).toLocaleString('es-CL', { dateStyle: 'long', timeStyle: 'short' }) : 'Nunca. Crea uno cuando hayas escrito tus primeras páginas.';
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
  $('#st-persist', sheet).innerHTML = !st.supported ? '<span class="status-dot"></span>Este navegador no informa el estado.'
    : `<span class="status-dot ${st.persisted ? 'ok' : ''}"></span>${st.persisted ? 'Concedido: el sistema no borrará los datos por falta de espacio.' : 'No concedido todavía. En iPad se concede al usar la app desde la pantalla de inicio.'}${st.usage != null ? ` · En uso: ${mb(st.usage)}` : ''}`;
  const sw = 'serviceWorker' in navigator && navigator.serviceWorker.controller;
  $('#st-offline', sheet).innerHTML = sw ? '<span class="status-dot ok"></span>Lista: la app abre sin conexión.' : '<span class="status-dot"></span>Todavía no. Ábrela una vez con conexión y vuelve a entrar.';
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  $('#st-standalone', sheet).innerHTML = standalone ? '<span class="status-dot ok"></span>Sí. Safari no aplica el borrado por 7 días de inactividad.'
    : '<span class="status-dot"></span>No. En el iPad usa Compartir → «Añadir a pantalla de inicio» y abre la app desde ese ícono.';
  const [pages, inks, recs] = await Promise.all([db.getAll('pages'), db.getAll('ink'), db.getAll('records')]);
  const strokes = inks.reduce((n, r) => n + r.strokes.length, 0);
  const live = recs.filter((r) => !r.deleted);
  const c = (t) => live.filter((r) => r.type === t).length;
  $('#st-counts', sheet).textContent = `${pages.length} páginas con texto · ${strokes} trazos · ${c('habit')} hábitos · ${c('habitlog')} registros de hábitos · ${c('task')} tareas · ${c('goal')} metas · ${live.length} registros en total`;
  bindLock(sheet);
}

async function bindLock(sheet) {
  const lock = await getLock();
  const st = $('#st-lock', sheet);
  const box = $('#lock-btns', sheet);
  st.innerHTML = lock ? `<span class="status-dot ok"></span>Activado · se bloquea tras ${lock.minutes} min en segundo plano` : '<span class="status-dot"></span>Desactivado';
  box.innerHTML = lock ? '<button class="btn small" id="lk-off">Desactivar</button>' : '<button class="btn small solid" id="lk-on">Activar PIN</button>';
  $('#lk-on', box)?.addEventListener('click', async () => {
    const res = await formModal({ title: 'Activar PIN', saveLabel: 'Activar', fields: [
      { key: 'pin', label: 'PIN (4 a 8 dígitos)', type: 'password', required: true },
      { key: 'pin2', label: 'Repite el PIN', type: 'password', required: true },
      { key: 'minutes', label: 'Bloquear tras', type: 'select', options: [['1', '1 minuto en segundo plano'], ['5', '5 minutos'], ['15', '15 minutos'], ['60', '1 hora']] },
    ], values: { minutes: '5' } });
    if (!res) return;
    if (!/^\d{4,8}$/.test(res.pin)) { toast('El PIN debe tener entre 4 y 8 dígitos.'); return; }
    if (res.pin !== res.pin2) { toast('Los PIN no coinciden.'); return; }
    const code = await enableLock(res.pin, Number(res.minutes));
    await modal({ title: 'PIN activado', html: recoveryHtml(code), buttons: [{ label: 'Ya lo guardé', value: true, cls: 'solid' }] });
    refresh();
  });
  $('#lk-off', box)?.addEventListener('click', async () => {
    const res = await formModal({ title: 'Desactivar PIN', saveLabel: 'Desactivar', fields: [{ key: 'pin', label: 'PIN actual', type: 'password', required: true }] });
    if (!res) return;
    if (!await checkPin(res.pin, lock)) { toast('PIN incorrecto.'); return; }
    await disableLock();
    toast('PIN desactivado');
    refresh();
  });
}

export function saveSettings() {
  schedule('meta', { key: 'settings', value: { ...state.settings }, updatedAt: Date.now() });
}

async function exportBackup() {
  try {
    await flushAll();
    const data = buildBackup(await db.readEverything(), { appVersion: APP_VERSION });
    const result = await deliverFile(JSON.stringify(data), backupFileName());
    if (result === 'cancelled') return;
    await db.setMeta('lastBackup', new Date().toISOString());
    toast(result === 'shared' ? 'Respaldo listo. Confirma dónde lo guardaste.' : 'Respaldo descargado.');
    if (state.view === 'ajustes') refresh();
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
  try { data = JSON.parse(await file.text()); } catch {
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
    html: `<p>Respaldo del <b>${esc(when)}</b>: ${s.pages} páginas, ${s.strokes} trazos y ${s.records || 0} registros.</p>
      <p><b>Combinar</b> conserva la versión más reciente de cada elemento y no duplica nada. <b>Reemplazar</b> borra lo actual de este dispositivo.</p>`,
    buttons: [{ label: 'Cancelar', value: null }, { label: 'Reemplazar todo', value: 'replace', cls: 'danger' }, { label: 'Combinar', value: 'merge', cls: 'solid' }],
  });
  if (!choice) return;
  if (choice === 'replace' && !await confirmDialog('¿Reemplazar todo?', 'Se borrarán los registros actuales de este dispositivo y se sustituirán por los del respaldo. Si tienes dudas, exporta antes un respaldo de lo actual.', 'Sí, reemplazar')) return;
  try {
    await flushAll();
    const current = await db.readEverything();
    const plan = choice === 'merge' ? planMerge(current, data.stores) : planReplace(current, data.stores);
    await db.applyAtomically(plan.changes);
    const settings = await db.getMeta('settings');
    if (settings) Object.assign(state.settings, settings);
    toast(choice === 'merge' ? `Importado: ${plan.stats.added} nuevos, ${plan.stats.updated} actualizados, ${plan.stats.kept} sin cambios.` : 'Respaldo restaurado.');
    refresh();
  } catch (err) {
    console.error(err);
    toast('La importación falló y no se modificó nada.');
  }
}

export const VIEWS = {
  habitos, 'habitos-config': habitosConfig, tareas, metas, diario, hojas, hoja, vision, rueda,
  'cierre-semana': cierreSemana, 'cierre-mes': cierreMes, ajustes,
};
