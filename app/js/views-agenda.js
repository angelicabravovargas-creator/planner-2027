// Planner 2027 · vistas de agenda (inicio, año, trimestre, mes, semana, día, turnos).
import * as D from './dates.js';
import * as db from './db.js';
import {
  state, $, $$, esc, cap, pad2, nf, pct, todayReal, todayInPlanner, ICONS,
  loadShiftContext, shiftChip, loadHabitData, setHabitLog, saveNow, refresh, toast,
  confirmDialog, formModal, isOpenTask, goalProgress, progressBar, PRIORITIES,
} from './core.js';
import { SHIFT_KINDS, cycleLength, DEFAULT_SHIFT_CONFIG } from './shifts.js';
import {
  isScheduled, isFlexible, dayAdherence, habitStats, overallAdherence, statusFromValue, HABIT_KINDS,
} from './habits.js';
import { agendaEvents, goalAutoResolver } from './links.js';
import { dashboardExtras } from './views-life.js';

const SECTIONS = [
  ['Inicio', '#/inicio', 1], ['Vista anual', '#/anual', 1], ['Trimestres', '#/trimestre/1', 1],
  ['Meses', '#/mes/01', 1], ['Semanas', '#/semana/HOY', 1], ['Páginas diarias', '#/hoy', 1], ['Turnos 7x7', '#/turnos', 1],
  ['Visión 2027', '#/vision/1', 2], ['Rueda de la vida', '#/rueda', 2], ['Hábitos', '#/habitos/MES', 2],
  ['Tareas', '#/tareas/hoy', 2], ['Metas', '#/metas', 2], ['Diario', '#/diario/HOY', 2],
  ['Gratitud', '#/hojas/gratitud', 2], ['Afirmaciones y decretos', '#/hojas/afirmaciones', 2],
  ['Cartas e intenciones', '#/hojas/cartas', 2], ['Cierre semanal', '#/cierre-semana/HOY', 2], ['Cierre mensual', '#/cierre-mes/MES', 2],
  ['Fitness y evolución corporal', '#/fitness', 3], ['Finanzas', '#/finanzas/MES', 3], ['Universidad', '#/universidad', 3], ['Proyecto de título', '#/tesis', 3],
  ['Desarrollo profesional', '#/carrera/MES', 3], ['Emprendimientos y proyectos', '#/proyectos', 3], ['Banco de ideas', '#/lista/idea', 3],
  ['Biblioteca', '#/biblioteca', 3], ['Banco de aprendizajes', '#/lista/learning', 3],
  ['Crecimiento personal', '#/crecimiento', 4], ['Calendario emocional', '#/emociones', 4], ['Familia y pareja', '#/familia', 4], ['Hogar', '#/hogar', 4],
  ['Experiencias', '#/experiencias', 4], ['Vision board', '#/visionboard', 4], ['Cuadernos', '#/cuadernos', 4], ['Recuerdos del mes', '#/recuerdos/MES', 4],
  ['Informes y estadísticas', '#/informes', 5], ['Calendario y recordatorios', '#/calendario', 5], ['Exportar PDF y Goodnotes', '#/exportar', 5],
  ['Cierre trimestral', '#/cierre-trimestre/TRI', 5], ['Cierre anual', '#/cierre-anual', 5], ['Respaldo y ajustes', '#/ajustes', 0],
];
const GROUPS = [[1, 'Agenda'], [2, 'Planificación y seguimiento'], [3, 'Áreas de vida'], [4, 'Bienestar y memoria'], [5, 'Herramientas'], [0, 'Configuración']];

export function resolveLink(href) {
  const t = todayInPlanner();
  return href.replace('MES', t.slice(5, 7)).replace('TRI', String(D.quarterOf(+t.slice(5, 7)))).replace('HOY', href.includes('semana') ? D.weekStart(t) : t);
}

// Mini calendario con colores de turno.
function miniMonth(m, ctx, today) {
  const head = D.WEEKDAYS_SHORT.map((w) => `<span class="mm-wd">${w}</span>`).join('');
  const cells = D.monthGrid(D.YEAR, m).flat().map((id) => {
    if (!id) return '<span></span>';
    const k = ctx.kindOf(id);
    return `<a href="#/dia/${id}" class="mm-d ${k ? `k-${k}` : ''} ${id === today ? 'today' : ''}">${D.parseId(id).d}</a>`;
  }).join('');
  return `<div class="mini"><a class="mini-t" href="#/mes/${pad2(m)}">${cap(D.MONTHS[m - 1])}</a><div class="mm">${head}${cells}</div></div>`;
}

function shiftLegend(ctx) {
  if (!ctx.config.start) return '<div class="legend muted">Configura tus turnos en <a class="link" href="#/turnos">Turnos 7x7</a> para verlos en el calendario.</div>';
  return `<div class="legend">${Object.entries(SHIFT_KINDS).map(([k, v]) => `<span><i class="k-${k}"></i>${esc(v.short)}</span>`).join('')}</div>`;
}

// Editar el registro de un hábito para un día (compartido por inicio y matriz).
export async function editHabitLog(h, date, log) {
  if (h.kind === 'binario' || !h.kind) {
    const order = [null, 'hecho', 'parcial', 'omitido'];
    const cur = log && !log.deleted ? log.status : null;
    const next = order[(order.indexOf(cur) + 1) % order.length];
    await setHabitLog(h, date, next);
    return;
  }
  const unit = h.kind === 'duracion' ? 'min' : (h.unit || '');
  const res = await formModal({
    title: `${h.name} · ${D.formatShort(date)}`,
    fields: [
      { key: 'value', label: `Valor${unit ? ` (${unit})` : ''}${h.target ? ` · meta ${h.target}` : ''}`, type: 'number', step: 'any', min: 0 },
      { key: 'status', label: 'O marca un estado', type: 'select', options: [['', 'Según el valor'], ['omitido', 'Omitido (confirmado)'], ['borrar', 'Borrar registro']] },
    ],
    values: { value: log && !log.deleted ? log.value : null },
  });
  if (!res) return;
  if (res.status === 'borrar') await setHabitLog(h, date, null);
  else if (res.status === 'omitido') await setHabitLog(h, date, 'omitido', null);
  else await setHabitLog(h, date, statusFromValue(h, res.value), res.value);
}

export const VIEWS = {
  portada() {
    const today = todayReal();
    let footer;
    if (today < `${D.YEAR}-01-01`) {
      const days = D.diffDays(today, `${D.YEAR}-01-01`);
      footer = `Faltan ${days} ${days === 1 ? 'día' : 'días'} para comenzar`;
    } else if (today > `${D.YEAR}-12-31`) footer = 'Un año completo para mirar con perspectiva';
    else {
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
        <div class="actions"><a class="btn" href="#/indice">Índice</a><a class="btn solid" href="#/inicio">Comenzar</a></div>
        <div class="muted" style="position:absolute;bottom:92px;font-size:14px;letter-spacing:.14em;text-transform:uppercase">${esc(footer)}</div>
      </div>`,
    };
  },

  async indice() {
    const last = await db.getMeta('lastBackup');
    const hasData = (await db.count('pages')) + (await db.count('ink')) + (await db.count('records')) > 0;
    const ageDays = last ? Math.floor((Date.now() - Date.parse(last)) / 86400000) : null;
    const notice = hasData && (ageDays === null || ageDays >= 7)
      ? `<div class="notice"><span>${ageDays === null ? 'Aún no has creado un respaldo de tus registros.' : `Tu último respaldo fue hace ${ageDays} días.`}</span><a class="btn small solid" href="#/ajustes">Crear respaldo</a></div>` : '';
    const cur = todayReal();
    const months = D.MONTHS.map((m, i) => `<a class="idx-month ${cur.startsWith(`${D.YEAR}-${pad2(i + 1)}`) ? 'now' : ''}" href="#/mes/${pad2(i + 1)}"><b>${pad2(i + 1)}</b><span>${cap(m)}</span></a>`).join('');
    const favs = (await db.getMeta('favs', [])) || [];
    const items = GROUPS.map(([g, label]) => `<div class="label" style="margin-top:22px">${label}</div><div class="idx-list">${SECTIONS.filter((x) => x[2] === g).map(([name, href]) => `<a class="idx-item" href="${resolveLink(href)}"><span>${esc(name)}</span><span class="idx-arrow">›</span></a>`).join('')}</div>`).join('');
    return {
      title: 'Índice', ink: false, height: 'auto',
      html: `<div class="p-pad">
        <div class="eyebrow">Planner ${D.YEAR}</div>
        <h1 class="h-serif" style="font-size:84px;margin:10px 0 34px">Índice</h1>
        ${notice}
        <div class="label">Meses</div><div class="idx-months">${months}</div>
        ${favs.length ? `<div class="label">Favoritas</div><div class="idx-list">${favs.map((f) => `<a class="idx-item" href="${esc(f.href)}"><span>★ ${esc(f.title)}</span><span class="idx-arrow">›</span></a>`).join('')}</div>` : ''}
        ${items}
      </div>`,
    };
  },

  async inicio() {
    const real = todayReal();
    const id = todayInPlanner();
    const preview = real !== id;
    const [ctx, hd, dayRec, tasks, rawGoals, resolve] = await Promise.all([
      loadShiftContext(), loadHabitData(), db.get('pages', `dia:${id}`), db.listRecords('task'), db.listRecords('goal'), goalAutoResolver(),
    ]);
    const goals = rawGoals.map(resolve);
    const events = (await agendaEvents(id, id, ctx.kindOf))[id] || [];
    const extras = await dashboardExtras(id);
    const det = ctx.detail(id);
    const pr = D.yearProgress(id);
    const w = D.isoWeek(id);
    const f = (dayRec && dayRec.fields) || {};
    const hour = new Date().getHours();
    const greet = hour < 12 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches';
    const name = state.settings.name ? `, ${esc(state.settings.name)}` : '';

    const todayHabits = hd.active.filter((h) => isFlexible(h) || isScheduled(h, id, ctx.kindOf));
    const adh = dayAdherence(hd.active, hd.logsByHabit, id, ctx.kindOf);
    const habitsHtml = todayHabits.length ? todayHabits.map((h) => {
      const log = hd.logsByHabit[h.id] && hd.logsByHabit[h.id][id];
      const st = log && !log.deleted ? log.status : '';
      const val = log && log.value != null && h.kind !== 'binario' ? ` · ${log.value}${h.kind === 'duracion' ? ' min' : (h.unit ? ` ${esc(h.unit)}` : '')}` : '';
      return `<button class="hab-pill st-${st || 'none'}" data-habit="${h.id}">${esc(h.name)}${val}</button>`;
    }).join('') : `<p class="muted">${hd.habits.length ? 'No hay hábitos programados para hoy.' : 'Aún no tienes hábitos. <a class="link" href="#/habitos-config">Créalos aquí</a>.'}</p>`;

    const [ms, me] = D.monthRange(D.YEAR, D.parseId(id).m);
    const monthAdh = overallAdherence(hd.active.map((h) => habitStats(h, hd.logsByHabit[h.id] || {}, ms, me, real, ctx.kindOf)));

    const openTasks = tasks.filter((t) => isOpenTask(t) && t.date && t.date <= id).sort((a, b) => a.date.localeCompare(b.date));
    const tasksHtml = openTasks.length ? openTasks.slice(0, 8).map((t) => `<label class="task-line"><span class="check"><input type="checkbox" data-task="${t.id}"><span></span></span>
        <span>${esc(t.title)}${t.date < id ? ` <em class="late">atrasada · ${D.formatShort(t.date)}</em>` : ''}</span></label>`).join('')
      : '<p class="muted">Sin tareas para hoy.</p>';

    const activeGoals = goals.filter((g) => (g.status || 'activa') === 'activa').slice(0, 5);
    const goalsHtml = activeGoals.length ? activeGoals.map((g) => {
      const p = goalProgress(g);
      return `<a class="goal-line" href="#/metas"><span>${esc(g.name)}</span><span class="muted">${pct(p)}</span></a>${progressBar(p)}`;
    }).join('') : '<p class="muted">Sin metas activas. <a class="link" href="#/metas">Crea tu primera meta</a>.</p>';

    const prios = [1, 2, 3].map((n) => f[`p${n}`] ? `<li class="${f[`p${n}ok`] ? 'done' : ''}">${esc(f[`p${n}`])}</li>` : '').join('');

    return {
      title: 'Inicio', ink: false, height: 'auto',
      html: `<div class="p-pad">
        ${preview ? `<div class="notice"><span>Vista previa: el planner comienza el 1 de enero de ${D.YEAR}. Puedes ir configurando hábitos, turnos y metas.</span></div>` : ''}
        <div class="eyebrow">${esc(cap(D.formatLong(id)))} · ${D.YEAR}</div>
        <h1 class="h-serif" style="font-size:72px;margin:12px 0 8px">${greet}${name}</h1>
        <div class="dash-meta">
          <span>${w.year === D.YEAR ? `Semana ${w.week}` : `Semana ${w.week} de ${w.year}`}</span><span>${cap(D.MONTHS[D.parseId(id).m - 1])}</span>
          <span>Día ${pr.day} · faltan ${pr.remaining}</span>${det.kind ? shiftChip(det) : '<a class="link" href="#/turnos">Configurar turnos</a>'}
          ${det.offNight ? `<span class="muted">${esc(det.offNight)}</span>` : ''}
        </div>
        <div class="year-bar">${progressBar(pr.percent)}<span>${nf(1).format(pr.percent)} % del año</span></div>

        <div class="dash-grid">
          <section class="card">
            <div class="label">Hoy</div>
            ${f.intencion ? `<p class="serif-q">${esc(f.intencion)}</p>` : ''}
            ${prios ? `<ol class="prio-list">${prios}</ol>` : '<p class="muted">Escribe tu intención y tus tres prioridades en la página del día.</p>'}
            <a class="btn small" href="#/dia/${id}">Abrir página del día</a>
          </section>
          <section class="card">
            <div class="label">Hábitos de hoy <span class="muted lbl-r">${adh.total ? `${adh.done}/${adh.total}` : ''}</span></div>
            <div class="hab-pills">${habitsHtml}</div>
            <div class="muted small-note">Este mes: ${pct(monthAdh)} de adherencia · <a class="link" href="#/habitos/${pad2(D.parseId(id).m)}">ver matriz</a></div>
          </section>
          <section class="card">
            <div class="label">Tareas</div>${tasksHtml}
            <a class="btn small" href="#/tareas/hoy">Ver tareas</a>
          </section>
          <section class="card">
            <div class="label">Metas</div>${goalsHtml}
          </section>
          ${events.length ? `<section class="card"><div class="label">Agenda de hoy</div>${events.map((e) => `<a class="ev ev-${e.k}" href="${e.href}">${e.time ? `<b>${esc(e.time)}</b> ` : ''}${esc(e.t)}</a>`).join('')}</section>` : ''}
          ${extras}
        </div>

        <div class="label" style="margin-top:34px">Accesos rápidos</div>
        <div class="quick">
          <button class="btn small" data-quick="task">${ICONS.plus} Nueva tarea</button>
          <a class="btn small" href="#/diario/${id}">Escribir en el diario</a>
          <a class="btn small" href="#/hojas/gratitud">Agradecer</a>
          <a class="btn small" href="#/semana/${D.weekStart(id)}">Mi semana</a>
          <a class="btn small" href="#/hojas/afirmaciones">Afirmaciones</a>
          <button class="btn small" data-new="learning" data-preset='{"date":"${id}"}'>Aprendizaje</button>
          <button class="btn small" data-new="cardio" data-preset='{"date":"${id}"}'>Cardio</button>
          <a class="btn small" href="#/informes">Informes</a>
        </div>
        <p class="muted small-note" style="margin-top:26px">Cada tarjeta muestra solo lo que has registrado; si no hay datos, lo dice.</p>
      </div>`,
      after: (sheet) => {
        for (const b of $$('[data-habit]', sheet)) {
          b.addEventListener('click', async () => {
            const h = hd.habits.find((x) => x.id === b.dataset.habit);
            await editHabitLog(h, id, hd.logsByHabit[h.id] && hd.logsByHabit[h.id][id]);
            refresh();
          });
        }
        for (const c of $$('[data-task]', sheet)) {
          c.addEventListener('change', async () => {
            const t = tasks.find((x) => x.id === c.dataset.task);
            await saveNow({ ...t, status: 'completada', completedAt: real });
            toast('Tarea completada');
            refresh();
          });
        }
        $('[data-quick="task"]', sheet).addEventListener('click', async () => {
          const { editTask } = await import('./views-modules.js');
          if (await editTask({ date: id })) refresh();
        });
      },
    };
  },

  async anual() {
    const ctx = await loadShiftContext();
    const today = todayReal();
    const months = Array.from({ length: 12 }, (_, i) => miniMonth(i + 1, ctx, today)).join('');
    return {
      title: `Año ${D.YEAR}`, ink: false, height: 'auto',
      html: `<div class="p-pad">
        <div class="m-head"><div><div class="num">Vista anual</div><h1 class="h-serif">${D.YEAR}</h1></div>
          <div class="q-links">${[1, 2, 3, 4].map((q) => `<a class="chip ready" href="#/trimestre/${q}">T${q}</a>`).join(' ')}<a class="chip" href="#/cierre-anual">Cierre anual</a></div></div>
        ${shiftLegend(ctx)}
        <div class="year-grid">${months}</div>
      </div>`,
    };
  },

  async trimestre({ q }) {
    const ctx = await loadShiftContext();
    const today = todayReal();
    const ms = [1, 2, 3].map((i) => (q - 1) * 3 + i);
    return {
      title: `Trimestre ${q}`, pageId: `trimestre:${D.YEAR}-${q}`, ink: true,
      prev: q > 1 ? `#/trimestre/${q - 1}` : null, next: q < 4 ? `#/trimestre/${q + 1}` : null,
      html: `<div class="p-pad">
        <div class="m-links" style="text-align:right;margin:-30px 0 14px"><a class="link" href="#/cierre-trimestre/${q}">Cierre del trimestre</a></div>
        <div class="m-head"><div><div class="num">Trimestre ${q}</div><h1 class="h-serif" style="font-size:80px">${cap(D.MONTHS[ms[0] - 1])} – ${cap(D.MONTHS[ms[2] - 1])}</h1></div><div class="yr">${D.YEAR}</div></div>
        <div class="q-months">${ms.map((m) => miniMonth(m, ctx, today)).join('')}</div>
        ${shiftLegend(ctx)}
        <div class="d-cols" style="margin-top:26px">
          <div><div class="label">Objetivos del trimestre</div><textarea class="lined" data-field="objetivos" style="height:240px"></textarea></div>
          <div><div class="label">Fechas clave</div><textarea class="lined" data-field="fechas" style="height:240px"></textarea></div>
        </div>
        <div class="label" style="margin-top:26px">Notas</div><div class="free-space" style="height:330px"></div>
      </div>`,
    };
  },

  async mes({ m }) {
    const ctx = await loadShiftContext();
    const today = todayReal();
    const weeks = D.monthGrid(D.YEAR, m);
    const evs = await agendaEvents(...D.monthRange(D.YEAR, m), ctx.kindOf);
    const head = D.WEEKDAYS.map((w) => `<div class="wd">${w.slice(0, 3).toUpperCase()}</div>`).join('');
    const cells = weeks.flat().map((id) => {
      if (!id) return '<div class="cell out"></div>';
      const det = ctx.detail(id);
      const cls = ['cell', id === today ? 'today' : '', D.weekdayIndex(id) >= 5 ? 'weekend' : '', det.kind ? `k-${det.kind}` : ''].join(' ');
      const ev = evs[id] || [];
      return `<div class="${cls}"><a href="#/dia/${id}" aria-label="${esc(D.formatLong(id))}">${D.parseId(id).d}</a>${ev.length ? `<div class="c-evs">${ev.slice(0, 2).map((e) => `<span class="ev-${e.k}">${esc(e.t)}</span>`).join('')}${ev.length > 2 ? `<span>+${ev.length - 2}</span>` : ''}</div>` : ''}${det.kind ? shiftChip(det, true) : ''}</div>`;
    }).join('');
    return {
      title: `${cap(D.MONTHS[m - 1])} ${D.YEAR}`, pageId: `mes:${D.YEAR}-${pad2(m)}`, ink: true, month: m,
      prev: m > 1 ? `#/mes/${pad2(m - 1)}` : null, next: m < 12 ? `#/mes/${pad2(m + 1)}` : null,
      html: `<div class="p-pad">
        <div class="m-head"><div><div class="num">Mes ${pad2(m)}</div><h1 class="h-serif">${cap(D.MONTHS[m - 1])}</h1></div>
          <div style="text-align:right"><div class="yr">${D.YEAR}</div>
          <div class="m-links"><a class="link" href="#/habitos/${pad2(m)}">Hábitos</a> · <a class="link" href="#/finanzas/${pad2(m)}">Finanzas</a> · <a class="link" href="#/recuerdos/${pad2(m)}">Recuerdos</a> · <a class="link" href="#/cierre-mes/${pad2(m)}">Cierre del mes</a></div></div></div>
        <div class="cal">${head}${cells}</div>
        ${shiftLegend(ctx)}
        <div class="m-foot">
          <div><div class="label">Metas del mes</div><textarea class="lined" data-field="metas" style="height:120px"></textarea></div>
          <div><div class="label">Fechas importantes</div><textarea class="lined" data-field="fechas" style="height:120px"></textarea></div>
        </div>
      </div>`,
    };
  },

  async semana({ id }) {
    const mon = D.weekStart(id);
    const [ctx, hd, tasks] = await Promise.all([loadShiftContext(), loadHabitData(), db.listRecords('task')]);
    const today = todayReal();
    const w = D.isoWeek(mon);
    const evs = await agendaEvents(mon, D.addDays(mon, 6), ctx.kindOf);
    const days = D.range(mon, D.addDays(mon, 6));
    const rows = days.map((d) => {
      const inYear = D.isInYear(d);
      const det = ctx.detail(d);
      const dayTasks = tasks.filter((t) => t.date === d && t.status !== 'cancelada');
      const a = dayAdherence(hd.active, hd.logsByHabit, d, ctx.kindOf);
      return `<div class="w-day ${d === today ? 'today' : ''} ${inYear ? '' : 'out'}">
        <div class="w-date">${inYear ? `<a href="#/dia/${d}">` : '<span>'}<b>${D.parseId(d).d}</b><span>${D.WEEKDAYS[D.weekdayIndex(d)]}</span>${inYear ? '</a>' : '</span>'}
          ${det.kind ? shiftChip(det, true) : ''}</div>
        <div class="w-body">
          ${(evs[d] || []).slice(0, 3).map((e) => `<div class="w-ev ev-${e.k}">${e.time ? `${esc(e.time)} · ` : ''}${esc(e.t)}</div>`).join('')}
          ${dayTasks.slice(0, 3).map((t) => `<div class="w-task ${t.status === 'completada' ? 'done' : ''}">${esc(t.title)}</div>`).join('')}
          ${dayTasks.length > 3 ? `<div class="muted">+${dayTasks.length - 3} tareas</div>` : ''}
          ${a.total && d <= today ? `<div class="w-hab">Hábitos ${a.done}/${a.total}</div>` : ''}
        </div></div>`;
    }).join('');
    const field = (k, label, lines) => `<div class="block-s"><div class="label">${label}</div><textarea class="lined" data-field="${k}" style="height:${lines * 40}px"></textarea></div>`;
    const first = D.weeksOfYear()[0], last = D.weeksOfYear().slice(-1)[0];
    return {
      title: `Semana ${w.week}`, pageId: `semana:${mon}`, ink: true, month: D.parseId(D.clampToYear(mon)).m,
      prev: mon > first ? `#/semana/${D.addDays(mon, -7)}` : null, next: mon < last ? `#/semana/${D.addDays(mon, 7)}` : null,
      html: `<div class="p-pad">
        <div class="m-head" style="margin-bottom:18px"><div><div class="num">${w.year === D.YEAR ? `Semana ${w.week}` : `Semana ${w.week} de ${w.year}`}</div>
          <h1 class="h-serif" style="font-size:64px">${D.formatShort(mon)} – ${D.formatShort(D.addDays(mon, 6))}</h1></div>
          <a class="link" href="#/cierre-semana/${mon}">Cierre semanal</a></div>
        <div class="w-cols">
          <div class="w-days">${rows}</div>
          <div class="w-side">
            ${field('objetivos', 'Objetivos semanales', 3)}${field('prioridades', 'Prioridades', 3)}
            ${field('deporte', 'Plan deportivo', 2)}${field('academico', 'Plan académico', 2)}
            ${field('gastos', 'Gastos previstos', 2)}${field('descanso', 'Tiempo de descanso', 2)}
            ${field('reflexion', 'Reflexión semanal', 4)}
          </div>
        </div>
      </div>`,
    };
  },

  async dia({ id }) {
    const [ctx, tasks] = await Promise.all([loadShiftContext(), db.listRecords('task')]);
    const events = (await agendaEvents(id, id, ctx.kindOf))[id] || [];
    const p = D.parseId(id);
    const w = D.isoWeek(id);
    const pr = D.yearProgress(id);
    const det = ctx.detail(id);
    const openToday = tasks.filter((t) => t.date === id && isOpenTask(t)).length;
    const weekLabel = w.year === D.YEAR ? `Semana ${w.week}` : `Semana ${w.week} de ${w.year}`;
    const prios = [1, 2, 3].map((n) => `<div class="prio" data-prio="${n}"><span class="num">${n}</span>
      <label class="check"><input type="checkbox" data-field="p${n}ok" aria-label="Prioridad ${n} completada"><span></span></label>
      <input class="lined" data-field="p${n}" aria-label="Prioridad ${n}"></div>`).join('');
    const hours = [];
    for (let h = 6; h <= 22; h++) hours.push(`<div class="hr"><b>${pad2(h)}:00</b><input class="lined" data-field="h${pad2(h)}" aria-label="${pad2(h)}:00"></div>`);
    return {
      title: cap(D.formatLong(id)), pageId: `dia:${id}`, ink: true, month: p.m,
      prev: id > `${D.YEAR}-01-01` ? `#/dia/${D.addDays(id, -1)}` : null,
      next: id < `${D.YEAR}-12-31` ? `#/dia/${D.addDays(id, 1)}` : null,
      html: `<div class="p-pad">
        <div class="d-head">
          <div style="display:flex;align-items:flex-end">
            <div class="big">${p.d}</div>
            <div class="when"><div class="wd">${D.WEEKDAYS[D.weekdayIndex(id)]}</div>
              <div class="mo"><a class="link eyebrow" href="#/mes/${pad2(p.m)}">${D.MONTHS[p.m - 1]} ${p.y}</a></div></div>
          </div>
          <div class="meta"><a class="link" href="#/semana/${D.weekStart(id)}">${weekLabel}</a><br>Día ${pr.day} de ${pr.total} · ${nf(1).format(pr.percent)} %<br>
            ${det.kind ? shiftChip(det) : '<a class="link" href="#/turnos">Sin turno configurado</a>'}
            ${det.offNight ? `<br><span class="small-note">${esc(det.offNight)}</span>` : ''}</div>
        </div>
        <div class="d-links"><a class="link" href="#/tareas/dia-${id}">Tareas del día${openToday ? ` (${openToday})` : ''}</a> · <a class="link" href="#/diario/${id}">Diario</a> · <a class="link" href="#/inicio">Hábitos de hoy</a>
          · <button class="link" data-new="workout" data-preset='{"date":"${id}"}'>+ Entrenamiento</button> · <button class="link" data-new="txn" data-preset='{"date":"${id}"}'>+ Gasto</button> · <button class="link" data-new="study" data-preset='{"date":"${id}"}'>+ Estudio</button></div>
        ${events.length ? `<div class="d-events">${events.map((e) => `<a class="ev ev-${e.k}" href="${e.href}">${e.time ? `<b>${esc(e.time)}</b> ` : ''}${esc(e.t)}</a>`).join('')}</div>` : ''}
        <div class="d-cols">
          <div>
            <div class="block"><div class="label">Intención del día</div><textarea class="lined" data-field="intencion" style="height:80px" placeholder="Hoy elijo…"></textarea></div>
            <div class="block"><div class="label">Tres prioridades</div>${prios}</div>
            <div class="block hours"><div class="label">Agenda</div>${hours.join('')}</div>
          </div>
          <div>
            <div class="block"><div class="label">Algo que agradezco</div><textarea class="lined" data-field="agradezco" style="height:80px"></textarea></div>
            <div class="block"><div class="label">Algo que aprendí</div><textarea class="lined" data-field="aprendi" style="height:80px"></textarea></div>
            <div class="block"><div class="label">Mi mayor logro</div><textarea class="lined" data-field="logro" style="height:40px"></textarea></div>
            <div class="block mood-row">
              <div><div class="label">Ánimo</div><select class="lined" data-field="animo"><option value=""></option>${['Muy bajo', 'Bajo', 'Neutral', 'Bien', 'Muy bien'].map((x, i) => `<option value="${i + 1}">${x}</option>`).join('')}</select></div>
              <div><div class="label">Energía</div><select class="lined" data-field="energia"><option value=""></option>${[1, 2, 3, 4, 5].map((x) => `<option>${x}</option>`).join('')}</select></div>
              <div><div class="label">Sueño (h)</div><input class="lined" data-field="sueno" inputmode="decimal"></div>
            </div>
            <div class="block"><div class="label">Reflexión nocturna</div><textarea class="lined" data-field="reflexion" style="height:160px"></textarea></div>
            <div class="block"><div class="label">Espacio libre</div><div class="free-space" style="height:300px"></div></div>
          </div>
        </div>
      </div>`,
    };
  },

  async turnos() {
    const ctx = await loadShiftContext();
    const cfg = ctx.config;
    const kindOptions = (sel) => Object.entries(SHIFT_KINDS).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v.label}</option>`).join('');
    const blocks = cfg.blocks.map((b, i) => `<div class="blk" data-i="${i}"><select class="sel" data-bk="kind">${kindOptions(b.kind)}</select>
      <input class="num-in" type="number" min="1" max="60" value="${b.days}" data-bk="days"> días
      <button class="ibtn" data-del-block="${i}" aria-label="Quitar bloque">${ICONS.trash}</button></div>`).join('');
    const startPrev = cfg.start ? D.clampToYear(todayReal()) : null;
    const preview = startPrev ? D.range(D.weekStart(startPrev), D.addDays(D.weekStart(startPrev), 41)).map((d) => {
      const det = ctx.detail(d);
      return `<div class="pv k-${det.kind || 'none'}"><b>${D.parseId(d).d}</b><span>${esc(det.short || '—')}</span></div>`;
    }).join('') : '';
    const exRows = ctx.exList.slice().sort((a, b) => a.date.localeCompare(b.date)).map((e) => `<div class="set-row"><div>${esc(D.formatLong(e.date))} · <b>${esc(SHIFT_KINDS[e.kind]?.label || e.kind)}</b>${e.note ? `<div class="desc">${esc(e.note)}</div>` : ''}</div>
      <button class="ibtn" data-del-ex="${e.id}" aria-label="Eliminar">${ICONS.trash}</button></div>`).join('') || '<p class="muted">Sin cambios excepcionales.</p>';
    return {
      title: 'Turnos 7x7', ink: false, height: 'auto',
      html: `<div class="p-pad">
        <div class="eyebrow">Planner ${D.YEAR}</div>
        <h1 class="h-serif" style="font-size:72px;margin:10px 0 30px">Turnos</h1>
        <div class="label">Ciclo</div>
        <div class="set-row"><div>Fecha de inicio del ciclo<div class="desc">Primer día del primer bloque (por ejemplo, tu primer día de turno de día).</div></div>
          <input class="text" type="date" id="sh-start" value="${esc(cfg.start || '')}"></div>
        <div class="set-row" style="align-items:flex-start;padding:14px 0"><div>Bloques del ciclo<div class="desc">Se repiten en orden. Ciclo actual: ${cycleLength(cfg)} días.</div></div>
          <div class="blocks">${blocks}<button class="btn small" id="sh-add">Agregar bloque</button></div></div>
        <div class="set-row"><div>Horario turno día</div><div><input class="text t-in" type="time" id="sh-d1" value="${cfg.times.dia[0]}"> a <input class="text t-in" type="time" id="sh-d2" value="${cfg.times.dia[1]}"></div></div>
        <div class="set-row"><div>Horario turno noche<div class="desc">Si termina antes de empezar, cruza la medianoche.</div></div><div><input class="text t-in" type="time" id="sh-n1" value="${cfg.times.noche[0]}"> a <input class="text t-in" type="time" id="sh-n2" value="${cfg.times.noche[1]}"></div></div>
        <div style="margin:18px 0 30px;display:flex;gap:10px"><button class="btn small solid" id="sh-save">Guardar ciclo</button><button class="btn small" id="sh-reset">Restablecer 7x7 inicial</button></div>

        ${preview ? `<div class="label">Próximas 6 semanas</div><div class="pv-grid">${D.WEEKDAYS_SHORT.map((x) => `<div class="pv-h">${x}</div>`).join('')}${preview}</div>` : ''}

        <div class="label" style="margin-top:34px">Cambios excepcionales, vacaciones, permisos y feriados</div>
        <div class="ex-form">
          <label>Desde <input class="text" type="date" id="ex-from" min="${D.YEAR}-01-01" max="${D.YEAR}-12-31"></label>
          <label>Hasta <input class="text" type="date" id="ex-to" min="${D.YEAR}-01-01" max="${D.YEAR}-12-31"></label>
          <label>Tipo <select class="sel" id="ex-kind">${kindOptions('vacaciones')}</select></label>
          <label class="grow">Nota <input class="text" id="ex-note" maxlength="80"></label>
          <button class="btn small solid" id="ex-add">Agregar</button>
        </div>
        <div class="desc muted" style="margin:8px 0 16px">Los feriados no se cargan automáticamente: agrégalos tú con el tipo «Feriado».</div>
        ${exRows}
      </div>`,
      after: (sheet) => {
        const readBlocks = () => $$('.blk', sheet).map((el) => ({ kind: $('[data-bk="kind"]', el).value, days: Math.max(1, Math.min(60, +$('[data-bk="days"]', el).value || 1)) }));
        const saveCfg = async (patch) => {
          const next = {
            start: $('#sh-start', sheet).value || null,
            blocks: readBlocks(),
            times: { dia: [$('#sh-d1', sheet).value, $('#sh-d2', sheet).value], noche: [$('#sh-n1', sheet).value, $('#sh-n2', sheet).value] },
            ...patch,
          };
          await db.setMeta('shifts', next);
          toast('Turnos guardados');
          refresh();
        };
        $('#sh-save', sheet).addEventListener('click', () => saveCfg({}));
        $('#sh-reset', sheet).addEventListener('click', () => saveCfg({ blocks: DEFAULT_SHIFT_CONFIG.blocks, times: DEFAULT_SHIFT_CONFIG.times }));
        $('#sh-add', sheet).addEventListener('click', () => saveCfg({ blocks: [...readBlocks(), { kind: 'descanso', days: 7 }] }));
        for (const b of $$('[data-del-block]', sheet)) {
          b.addEventListener('click', () => saveCfg({ blocks: readBlocks().filter((_, i) => i !== +b.dataset.delBlock) }));
        }
        $('#ex-add', sheet).addEventListener('click', async () => {
          const from = $('#ex-from', sheet).value;
          const to = $('#ex-to', sheet).value || from;
          if (!D.isInYear(from) || !D.isInYear(to) || to < from) { toast('Revisa las fechas (deben estar en 2027).'); return; }
          const kind = $('#ex-kind', sheet).value;
          const note = $('#ex-note', sheet).value.trim();
          for (const d of D.range(from, to)) {
            // Un registro por fecha: reemplaza la excepción anterior del mismo día sin duplicar.
            await db.saveRecord({ id: `ex_${d}`, type: 'shiftex', date: d, kind, note, deleted: false });
          }
          toast(from === to ? 'Cambio agregado' : `${D.diffDays(from, to) + 1} días agregados`);
          refresh();
        });
        for (const b of $$('[data-del-ex]', sheet)) {
          b.addEventListener('click', async () => {
            const e = ctx.exList.find((x) => x.id === b.dataset.delEx);
            if (await confirmDialog('Eliminar cambio', `¿Eliminar el cambio del ${D.formatLong(e.date)}?`)) {
              await db.deleteRecord(e);
              refresh();
            }
          });
        }
      },
    };
  },
};

export { PRIORITIES, HABIT_KINDS };
