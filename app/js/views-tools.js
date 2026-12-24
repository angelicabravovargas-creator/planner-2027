// Planner 2027 · Fase 5: informes, calendario (.ics), recordatorios, impresión y PDF,
// cierres trimestral y anual.
import * as D from './dates.js';
import * as db from './db.js';
import {
  $, $$, esc, cap, pad2, nf, pct, todayReal, todayInPlanner, ICONS, clp, refresh, go, toast, modal, confirmDialog,
  loadShiftContext, loadHabitData, shiftChip, isOpenTask, goalProgress, progressBar,
} from './core.js';
import { defineEntity, entityRows, newButton, listOf } from './entities.js';
import { REPEAT, SHIFT_FILTER, reminderDates, goalAutoResolver } from './links.js';
import { buildIcs, parseIcs, hashKey } from './ics.js';
import { deliverFile } from './backup.js';
import { periodSummary } from './finance.js';
import { isScheduled, isFlexible, habitStats, overallAdherence } from './habits.js';
import { isWorkKind, SHIFT_KINDS } from './shifts.js';
import { lineChart, bindCharts } from './charts.js';
import { weekFitness, parseExercises, courseGrades } from './views-life.js';

const T = () => todayInPlanner();
const fmtDate = (d) => (d ? D.formatShort(d) : 'Sin fecha');
const sumOf = (l, f) => l.reduce((s, r) => s + (Number(r[f]) || 0), 0);
const hm = (min) => (min >= 60 ? `${Math.floor(min / 60)} h ${min % 60 ? `${Math.round(min % 60)} min` : ''}` : `${Math.round(min || 0)} min`);
const head = (eyebrow, title) => `<div class="eyebrow">${eyebrow}</div><h1 class="h-serif" style="font-size:68px;margin:10px 0 18px">${title}</h1>`;
const section = (label, body, action = '') => `<div class="sec"><div class="label">${label}${action ? `<span class="lbl-act">${action}</span>` : ''}</div>${body}</div>`;

// ======================= INFORMES =======================
const SHIFT_SEL = { todos: 'Todos los días', trabajo: 'Días de trabajo', descanso: 'Días de descanso', dia: 'Turno de día', noche: 'Turno de noche' };

function parseRange(r) {
  const today = T();
  if (/^mes-(0[1-9]|1[0-2])$/.test(r)) { const m = +r.slice(4); return { from: D.monthRange(D.YEAR, m)[0], to: D.monthRange(D.YEAR, m)[1], label: cap(D.MONTHS[m - 1]) }; }
  if (/^t-[1-4]$/.test(r)) { const q = +r.slice(2); return { from: D.ymd(D.YEAR, q * 3 - 2, 1), to: D.monthRange(D.YEAR, q * 3)[1], label: `Trimestre ${q}` }; }
  if (/^r-\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(r)) {
    const [a, b] = r.slice(2).split('_');
    if (D.isInYear(a) && D.isInYear(b) && a <= b) return { from: a, to: b, label: `${D.formatShort(a)} – ${D.formatShort(b)}` };
  }
  if (r === 'anio') return { from: `${D.YEAR}-01-01`, to: `${D.YEAR}-12-31`, label: `Año ${D.YEAR}` };
  const m = D.parseId(today).m;
  return { from: D.monthRange(D.YEAR, m)[0], to: D.monthRange(D.YEAR, m)[1], label: cap(D.MONTHS[m - 1]), key: `mes-${pad2(m)}` };
}

function matchShift(kind, f) {
  if (f === 'todos') return true;
  if (kind == null) return false;
  if (f === 'trabajo') return isWorkKind(kind);
  if (f === 'descanso') return !isWorkKind(kind);
  return kind === f;
}

// Métricas de un conjunto de días. Distingue «sin datos» de «cero».
export async function reportMetrics(days, ctx, hd, today) {
  const set = new Set(days);
  const [pages, works, cardio, study, reads, theses, txns, tasks, learns] = await Promise.all([
    db.getAll('pages'), listOf('workout'), listOf('cardio'), listOf('study'), listOf('readsession'), listOf('thsession'), listOf('txn'), db.listRecords('task'), listOf('learning'),
  ]);
  const pageOf = {};
  for (const p of pages) { const m = p.id.match(/^(dia|diario):(\d{4}-\d{2}-\d{2})$/); if (m && set.has(m[2])) (pageOf[m[2]] ||= {})[m[1]] = p.fields || {}; }
  const vals = (pick) => days.map((d) => pick(pageOf[d] || {})).filter((v) => v != null && v !== '' && !Number.isNaN(Number(v))).map(Number);
  const mood = vals((p) => p.diario?.animo || p.dia?.animo);
  const energy = vals((p) => p.diario?.energia || p.dia?.energia);
  const sleep = vals((p) => (p.dia?.sueno ? String(p.dia.sueno).replace(',', '.') : null));
  const avg = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
  let due = 0, done = 0;
  for (const d of days) {
    if (d > today) continue;
    for (const h of hd.active) {
      if (isFlexible(h) || !isScheduled(h, d, ctx.kindOf)) continue;
      const l = hd.logsByHabit[h.id] && hd.logsByHabit[h.id][d];
      if (d === today && !l) continue; // hoy solo cuenta si ya tiene registro
      due++;
      if (l && l.status === 'hecho') done++;
    }
  }
  const inSet = (r) => r.date && set.has(r.date);
  const elapsed = days.filter((d) => d <= today).length;
  const journalDays = days.filter((d) => pageOf[d]?.diario && Object.values(pageOf[d].diario).some((v) => v && String(v).trim())).length;
  const fin = periodSummary(txns.filter(inSet), '0000-01-01', '9999-12-31');
  return {
    days: days.length, elapsed,
    habits: { due, done, adherence: due ? (done / due) * 100 : null },
    mood: { avg: avg(mood), n: mood.length }, energy: { avg: avg(energy), n: energy.length }, sleep: { avg: avg(sleep), n: sleep.length },
    workouts: works.filter(inSet).length, cardioMin: sumOf(cardio.filter(inSet), 'minutes'), studyMin: sumOf(study.filter(inSet), 'minutes'),
    pages: sumOf(reads.filter(inSet), 'pages'), thesisMin: sumOf(theses.filter(inSet), 'minutes'), learnings: learns.filter(inSet).length,
    tasksDone: tasks.filter((t) => t.status === 'completada' && t.completedAt && set.has(t.completedAt)).length,
    journalDays, gastos: fin.gastos, ingresos: fin.ingresos,
  };
}

const fmtAvg = (o, digits = 1, suffix = '') => (o.n ? `${nf(digits).format(o.avg)}${suffix} <small class="muted">(${o.n} ${o.n === 1 ? 'día' : 'días'} con registro)</small>` : '<span class="muted">sin registros</span>');

async function informes({ range = '', shift = 'todos' }) {
  const r = parseRange(range);
  const rangeKey = r.key || range || 'anio';
  const [ctx, hd] = await Promise.all([loadShiftContext(), loadHabitData()]);
  const today = todayReal();
  const all = D.range(r.from, r.to);
  const noShifts = !ctx.config.start;
  const days = all.filter((d) => matchShift(ctx.kindOf(d), shift));
  const M = await reportMetrics(days, ctx, hd, today);
  let compare = '';
  if (!noShifts) {
    const work = await reportMetrics(all.filter((d) => matchShift(ctx.kindOf(d), 'trabajo')), ctx, hd, today);
    const rest = await reportMetrics(all.filter((d) => matchShift(ctx.kindOf(d), 'descanso')), ctx, hd, today);
    const perDay = (v, m) => (m.elapsed ? nf(1).format(v / m.elapsed) : '—');
    const rows = [
      ['Días transcurridos', work.elapsed, rest.elapsed],
      ['Adherencia de hábitos', pct(work.habits.adherence), pct(rest.habits.adherence)],
      ['Ánimo promedio (1 a 5)', fmtAvg(work.mood), fmtAvg(rest.mood)],
      ['Energía promedio (1 a 5)', fmtAvg(work.energy), fmtAvg(rest.energy)],
      ['Sueño promedio', fmtAvg(work.sleep, 1, ' h'), fmtAvg(rest.sleep, 1, ' h')],
      ['Entrenamientos por día', perDay(work.workouts, work), perDay(rest.workouts, rest)],
      ['Minutos de estudio por día', perDay(work.studyMin, work), perDay(rest.studyMin, rest)],
      ['Páginas leídas por día', perDay(work.pages, work), perDay(rest.pages, rest)],
    ];
    compare = section('Trabajo vs descanso en el período', `<table class="mini-table wide"><thead><tr><th></th><th>Trabajo</th><th>Descanso</th></tr></thead><tbody>${rows.map(([l, a, b]) => `<tr><td>${l}</td><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table>
      <p class="muted small-note">Comparación por día transcurrido para que la diferencia de cantidad de días no distorsione el resultado.</p>`);
  }
  // Evolución semanal de la adherencia en el período.
  const weeks = [...new Set(days.filter((d) => d <= today).map((d) => D.weekStart(d)))];
  const weekly = [];
  for (const w of weeks) {
    const wd = days.filter((d) => D.weekStart(d) === w);
    weekly.push((await reportMetrics(wd, ctx, hd, today)).habits.adherence);
  }
  const ranges = [[`mes-${pad2(D.parseId(T()).m)}`, 'Este mes'], ...[1, 2, 3, 4].map((q) => [`t-${q}`, `T${q}`]), ['anio', 'Año']];
  return {
    title: `Informe · ${r.label}`, ink: false, height: 'auto',
    html: `<div class="p-pad">
      ${head('Informes y estadísticas', r.label)}
      <div class="chips">${ranges.map(([k, l]) => `<a class="chip ${k === rangeKey ? 'ready' : ''}" href="#/informes/${k}/${shift}">${l}</a>`).join('')}</div>
      <div class="rep-custom"><label>Desde <input class="sel" type="date" id="rp-from" value="${r.from}" min="${D.YEAR}-01-01" max="${D.YEAR}-12-31"></label><label>Hasta <input class="sel" type="date" id="rp-to" value="${r.to}" min="${D.YEAR}-01-01" max="${D.YEAR}-12-31"></label>
        <label>Días <select class="sel" id="rp-shift">${Object.entries(SHIFT_SEL).map(([k, v]) => `<option value="${k}" ${k === shift ? 'selected' : ''}>${v}</option>`).join('')}</select></label><button class="btn small solid" id="rp-go">Ver</button><button class="btn small" data-print>Imprimir / PDF</button></div>
      ${noShifts && shift !== 'todos' ? '<div class="notice"><span>Configura tus turnos para filtrar por tipo de día.</span><a class="btn small" href="#/turnos">Turnos</a></div>' : ''}
      <p class="muted small-note">${days.length} ${days.length === 1 ? 'día' : 'días'} en el filtro (${M.elapsed} ya ${M.elapsed === 1 ? 'transcurrido' : 'transcurridos'}). «Sin registros» significa que no hay datos, no que el valor sea cero.</p>
      <div class="sum-grid">
        <div><b>${pct(M.habits.adherence)}</b><span>Adherencia de hábitos (${M.habits.done} de ${M.habits.due} programados)</span></div>
        <div><b>${M.tasksDone}</b><span>Tareas completadas</span></div>
        <div><b>${M.workouts}</b><span>Entrenamientos · ${hm(M.cardioMin)} de cardio</span></div>
        <div><b>${hm(M.studyMin)}</b><span>Estudio${M.thesisMin ? ` · ${hm(M.thesisMin)} de tesis` : ''}</span></div>
      </div>
      ${section('Bienestar', `<div class="wr"><span>Ánimo promedio (1 a 5)</span><b>${fmtAvg(M.mood)}</b></div><div class="wr"><span>Energía promedio (1 a 5)</span><b>${fmtAvg(M.energy)}</b></div>
        <div class="wr"><span>Sueño promedio</span><b>${fmtAvg(M.sleep, 1, ' h')}</b></div><div class="wr"><span>Días con diario</span><b>${M.journalDays}</b></div>`)}
      ${section('Otros registros', `<div class="wr"><span>Páginas leídas</span><b>${nf(0).format(M.pages)}</b></div><div class="wr"><span>Aprendizajes registrados</span><b>${M.learnings}</b></div>
        <div class="wr"><span>Ingresos</span><b>${clp(M.ingresos)}</b></div><div class="wr"><span>Gastos</span><b>${clp(M.gastos)}</b></div>`)}
      ${weeks.length > 1 ? section('Adherencia de hábitos por semana', lineChart({ labels: weeks.map((w) => `S${D.isoWeek(w).week}`), series: [{ name: 'Adherencia', values: weekly }], fmt: (v) => `${nf(0).format(v)} %`, zero: true })) : ''}
      ${compare}
    </div>`,
    after: (sheet) => {
      bindCharts(sheet);
      $('#rp-go', sheet).addEventListener('click', () => {
        const a = $('#rp-from', sheet).value, b = $('#rp-to', sheet).value;
        if (!D.isInYear(a) || !D.isInYear(b) || a > b) { toast(`Elige fechas de ${D.YEAR}, en orden.`); return; }
        go(`#/informes/r-${a}_${b}/${$('#rp-shift', sheet).value}`);
      });
    },
  };
}

// ======================= RECORDATORIOS =======================
defineEntity('reminder', {
  singular: 'recordatorio', newTitle: 'Nuevo recordatorio', title: 'Recordatorios', back: ['Calendario', '#/calendario'],
  intro: 'Se exportan al calendario del iPad (.ics) con su alarma. Pueden repetirse solo en ciertos tipos de día según tus turnos.',
  fields: [
    { key: 'title', label: 'Recordatorio', required: true },
    { key: 'date', label: 'Desde', type: 'date', required: true }, { key: 'time', label: 'Hora', type: 'time' },
    { key: 'repeat', label: 'Repetir', type: 'select', options: Object.entries(REPEAT) },
    { key: 'until', label: 'Hasta (opcional)', type: 'date', when: ['repeat', ['diario', 'semanal', 'mensual']] },
    { key: 'shift', label: 'Solo en', type: 'select', options: Object.entries(SHIFT_FILTER) },
    { key: 'alarm', label: 'Aviso', type: 'select', options: [['', 'Sin aviso'], ['0', 'A la hora'], ['10', '10 min antes'], ['30', '30 min antes'], ['60', '1 hora antes'], ['1440', '1 día antes']] },
    { key: 'notes', label: 'Notas', type: 'textarea', rows: 2 },
  ],
  defaults: () => ({ date: T(), repeat: 'no', shift: 'todos', alarm: '0', time: '09:00' }),
  row: (r) => ({ title: esc(r.title), sub: [r.date ? fmtDate(r.date) : '', r.time, REPEAT[r.repeat || 'no'], r.shift && r.shift !== 'todos' ? SHIFT_FILTER[r.shift] : ''].filter(Boolean).map(esc).join(' · ') }),
  sort: (a, b) => (a.date || '').localeCompare(b.date || ''),
});

// ======================= CALENDARIO (.ics) =======================
const RRULE = { diario: 'DAILY', semanal: 'WEEKLY', mensual: 'MONTHLY', anual: 'YEARLY' };

export async function buildPlannerEvents(sel, ctx) {
  const ev = [];
  const U = (s) => `${s}@planner-2027`;
  if (sel.evals) {
    const [evals, courses] = await Promise.all([listOf('evaluation'), listOf('course')]);
    const cn = Object.fromEntries(courses.map((c) => [c.id, c.name]));
    for (const e of evals) if (e.date) ev.push({ uid: U(`eval-${e.id}`), title: `${e.name}${cn[e.courseId] ? ` · ${cn[e.courseId]}` : ''}`, date: e.date, time: e.time || null, durationMin: 90, description: e.notes || '', alarmMin: e.time ? 1440 : null });
  }
  if (sel.tasks) for (const t of (await db.listRecords('task')).filter((x) => x.date && isOpenTask(x))) ev.push({ uid: U(`task-${t.id}`), title: `Tarea: ${t.title}`, date: t.date, description: t.notes || '' });
  if (sel.birthdays) {
    for (const p of (await listOf('person')).filter((x) => x.birthday)) ev.push({ uid: U(`cumple-${p.id}`), title: `Cumpleaños de ${p.name}`, date: `${D.YEAR}${p.birthday.slice(4)}`, rrule: 'FREQ=YEARLY', alarmMin: 1440 });
    for (const f of (await listOf('familyevent')).filter((x) => x.kind === 'aniversario' && x.date)) ev.push({ uid: U(`aniv-${f.id}`), title: f.title, date: `${D.YEAR}${f.date.slice(4)}`, rrule: 'FREQ=YEARLY', alarmMin: 1440 });
  }
  if (sel.plans) {
    for (const f of (await listOf('familyevent')).filter((x) => x.kind === 'plan' && x.date)) ev.push({ uid: U(`plan-${f.id}`), title: f.title, date: f.date, description: f.note || '' });
    for (const x of (await listOf('experience')).filter((e) => e.status === 'planificada' && e.date)) ev.push({ uid: U(`exp-${x.id}`), title: x.title, date: x.date, location: x.place || '' });
  }
  if (sel.thesis) {
    for (const m of await listOf('thmeeting')) if (m.date) ev.push({ uid: U(`threu-${m.id}`), title: `Reunión de tesis${m.with ? ` · ${m.with}` : ''}`, date: m.date, time: m.time || null, durationMin: 60, alarmMin: m.time ? 60 : null });
    for (const m of await listOf('thmilestone')) if (m.date && !m.done) ev.push({ uid: U(`thhito-${m.id}`), title: `Hito de tesis: ${m.name}`, date: m.date, alarmMin: 1440 * 3 });
  }
  if (sel.reminders) {
    for (const r of await listOf('reminder')) {
      const alarm = r.alarm === '' || r.alarm == null ? null : Number(r.alarm);
      const filtered = r.shift && r.shift !== 'todos';
      if (!filtered && r.repeat && r.repeat !== 'no') {
        const until = (r.until || `${D.YEAR}-12-31`).replace(/-/g, '');
        ev.push({ uid: U(`rem-${r.id}`), title: r.title, date: r.date, time: r.time || null, rrule: `FREQ=${RRULE[r.repeat]}${r.repeat === 'anual' ? '' : `;UNTIL=${until}T235959`}`, alarmMin: alarm, description: r.notes || '' });
      } else {
        // Con filtro de turno, cada fecha es un evento con identificador estable (no se duplica al reimportar).
        for (const d of reminderDates(r, ctx.kindOf)) ev.push({ uid: U(`rem-${r.id}-${d}`), title: r.title, date: d, time: r.time || null, alarmMin: alarm, description: r.notes || '' });
      }
    }
  }
  if (sel.shifts && ctx.config.start) {
    let start = null, kind = null;
    const flush = (end) => {
      if (start && kind && (isWorkKind(kind) || ['vacaciones', 'permiso', 'licencia'].includes(kind))) {
        const det = SHIFT_KINDS[kind];
        ev.push({ uid: U(`turno-${start}`), title: `${det.label}${isWorkKind(kind) && ctx.config.times[kind] ? ` ${ctx.config.times[kind][0]}–${ctx.config.times[kind][1]}` : ''}`, date: start, endDate: end });
      }
    };
    let prev = null;
    for (const d of D.range(`${D.YEAR}-01-01`, `${D.YEAR}-12-31`)) {
      const k = ctx.kindOf(d);
      if (k !== kind) { flush(prev); start = d; kind = k; }
      prev = d;
    }
    flush(prev);
  }
  return ev;
}

defineEntity('calevent', {
  singular: 'evento importado', title: 'Eventos importados', back: ['Calendario', '#/calendario'],
  fields: [{ key: 'title', label: 'Título', required: true }, { key: 'date', label: 'Fecha', type: 'date', required: true }, { key: 'time', label: 'Hora', type: 'time' }, { key: 'location', label: 'Lugar' }, { key: 'description', label: 'Notas', type: 'textarea', rows: 2 }],
  row: (r) => ({ title: esc(r.title), sub: `${fmtDate(r.date)}${r.time ? ` · ${esc(r.time)}` : ' · todo el día'}${r.location ? ` · ${esc(r.location)}` : ''}` }),
  sort: (a, b) => a.date.localeCompare(b.date) || String(a.time || '').localeCompare(String(b.time || '')),
});

async function calendario() {
  const [cal, rems] = await Promise.all([listOf('calevent'), listOf('reminder')]);
  const today = T();
  const upcoming = cal.filter((c) => c.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 12);
  const box = (k, l, on = true) => `<label class="task-line"><span class="check"><input type="checkbox" data-sel="${k}" ${on ? 'checked' : ''}><span></span></span><span>${l}</span></label>`;
  return {
    title: 'Calendario', ink: false, height: 'auto',
    html: `<div class="p-pad">
      ${head('Calendario y recordatorios', 'Calendario')}
      <p class="serif-q">Sin servidores ni cuentas nuevas: el planner crea un archivo de calendario (.ics) que abres en la app Calendario del iPad, y puede leer el que exportes desde Google Calendar.</p>
      ${section('Exportar al calendario del iPad', `${box('evals', 'Evaluaciones (aviso 1 día antes)')}${box('tasks', 'Tareas pendientes con fecha', false)}${box('birthdays', 'Cumpleaños y aniversarios (cada año)')}${box('reminders', 'Recordatorios')}${box('thesis', 'Reuniones e hitos de tesis')}${box('plans', 'Planes y experiencias planificadas')}${box('shifts', 'Bloques de turno, vacaciones y permisos', false)}
        <div class="quick" style="margin-top:14px"><button class="btn small solid" id="ics-out">Exportar .ics</button></div>
        <ol class="howto"><li>Toca «Exportar .ics» y elige <b>Calendario</b> en el menú Compartir (o guárdalo en Archivos y ábrelo desde ahí).</li>
          <li>Elige <b>Añadir todo</b> y el calendario de destino. Si tu cuenta de Google está agregada en Ajustes → Calendario → Cuentas, puedes elegir tu calendario de Google y los eventos aparecerán también allí.</li>
          <li>Cada evento tiene un identificador fijo: al volver a exportar, Calendario actualiza los eventos en lugar de duplicarlos. Si alguna vez ves duplicados, usa un calendario exclusivo «Planner 2027» que puedas borrar y volver a crear.</li></ol>`)}
      ${section('Recordatorios', `${entityRows('reminder', rems, { empty: 'Sin recordatorios.' })}<p class="muted small-note">Una web instalada en el iPad no puede enviar notificaciones sin un servidor; por eso las alarmas viven en la app Calendario, que avisa aunque el planner esté cerrado.</p>`, newButton('reminder', 'Recordatorio', null, ''))}
      ${section('Importar desde Google Calendar u otro calendario', `<p>En un computador: <b>calendar.google.com → Configuración → Importar y exportar → Exportar</b>. Descomprime el archivo y guarda el .ics del calendario en iCloud Drive. En el iPad, impórtalo aquí. Solo se guardan los eventos de ${D.YEAR}; reimportar el mismo archivo no duplica nada.</p>
        <div class="quick"><label class="btn small solid" style="position:relative;overflow:hidden">Importar .ics<input type="file" id="ics-in" accept=".ics,text/calendar" style="position:absolute;inset:0;opacity:0"></label>${cal.length ? '<button class="btn small danger" id="ics-clear">Quitar eventos importados</button>' : ''}</div>
        <p class="muted small-note">${cal.length} eventos importados. Aparecen en tus páginas de día, semana y mes.</p>
        ${upcoming.length ? entityRows('calevent', upcoming) : ''}`)}
    </div>`,
    after: (sheet) => {
      $('#ics-out', sheet).addEventListener('click', async () => {
        const sel = Object.fromEntries($$('[data-sel]', sheet).map((c) => [c.dataset.sel, c.checked]));
        const ctx = await loadShiftContext();
        const events = await buildPlannerEvents(sel, ctx);
        if (!events.length) { toast('No hay eventos para exportar con esa selección.'); return; }
        const res = await deliverFile(buildIcs(events), `Planner-2027-calendario.ics`, { type: 'text/calendar', title: 'Calendario Planner 2027' });
        if (res !== 'cancelled') toast(`${events.length} eventos exportados`);
      });
      $('#ics-in', sheet).addEventListener('change', async (e) => {
        const f = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!f) return;
        let occ;
        try { occ = parseIcs(await f.text()); } catch (err) { console.error(err); toast('No se pudo leer el archivo .ics.'); return; }
        if (!occ.length) { toast(`El archivo no tiene eventos de ${D.YEAR}.`); return; }
        const ok = await modal({ title: 'Importar calendario', html: `<p>Se encontraron <b>${occ.length}</b> eventos de ${D.YEAR} en «${esc(f.name)}».</p>`, buttons: [{ label: 'Cancelar', value: false }, { label: 'Importar', value: true, cls: 'solid' }] });
        if (!ok) return;
        const now = Date.now();
        const recs = occ.map((o) => ({ id: `ics_${hashKey(o.key)}`, type: 'calevent', uid: o.uid, title: o.title, date: o.date, endDate: o.endDate, time: o.time, endTime: o.endTime, location: o.location, description: o.description, source: f.name, deleted: false, createdAt: now, updatedAt: now }));
        await db.applyAtomically({ records: { put: recs } });
        toast(`${recs.length} eventos importados`);
        refresh();
      });
      $('#ics-clear', sheet)?.addEventListener('click', async () => {
        if (!await confirmDialog('Quitar eventos importados', `Se quitarán los ${cal.length} eventos importados de este planner. Tu calendario de origen no cambia.`, 'Quitar')) return;
        const now = Date.now();
        await db.applyAtomically({ records: { put: cal.map((c) => ({ id: c.id, type: 'calevent', deleted: true, updatedAt: now })) } });
        refresh();
      });
    },
  };
}

// ======================= EXPORTAR E IMPRIMIR =======================
function exportar() {
  const m = pad2(D.parseId(T()).m);
  return {
    title: 'Exportar e imprimir', ink: false, height: 'auto',
    html: `<div class="p-pad">
      ${head('Exportación', 'PDF y Goodnotes')}
      ${section('Cualquier página como PDF', `<p>En cualquier página toca el ícono de impresora de la barra superior. En el iPad se abre Imprimir: pellizca la vista previa hacia afuera (o usa Compartir) y elige <b>Guardar en Archivos</b> o <b>Goodnotes</b>. La escritura a mano se incluye.</p>`)}
      ${section('Plantillas imprimibles', `<div class="idx-list">
        <a class="idx-item" href="#/imprimir/meses"><span>12 calendarios mensuales con tus turnos</span><span class="chip ready">Abrir</span></a>
        <a class="idx-item" href="#/imprimir/semanas/${m}"><span>Semanas del mes actual</span><span class="chip ready">Abrir</span></a>
        <a class="idx-item" href="#/imprimir/habitos/${m}"><span>Habit tracker del mes en blanco</span><span class="chip ready">Abrir</span></a>
        <a class="idx-item" href="#/imprimir/dias/${m}"><span>Páginas diarias del mes en blanco</span><span class="chip ready">Abrir</span></a>
        <a class="idx-item" href="#/imprimir/notas/10"><span>10 hojas de notas con puntos</span><span class="chip ready">Abrir</span></a></div>
        <p class="muted small-note">Cada plantilla se abre como un documento de varias páginas tamaño carta/A4: usa el ícono de impresora para guardarla en PDF.</p>`)}
      ${section('Planner completo para Goodnotes (con enlaces)', `<p>Un PDF de todo ${D.YEAR} con índice, pestañas de meses y enlaces entre año, meses, semanas y días se genera en el Mac, sin servicios externos:</p>
        <ol class="howto"><li>Opcional: exporta un respaldo para incluir tus turnos y hábitos.</li><li>En el Mac, en la carpeta del proyecto: <code>npm run goodnotes</code> (o <code>npm run goodnotes -- ruta/al/respaldo.json</code>).</li><li>Se crea <code>dist/Planner-2027-Goodnotes.pdf</code>. Envíalo al iPad por AirDrop o iCloud Drive y ábrelo en Goodnotes como documento nuevo.</li></ol>
        <p class="muted small-note">Los enlaces internos funcionan en Goodnotes. Lo que escribas en Goodnotes queda en Goodnotes: no se sincroniza con esta app.</p>`)}
    </div>`,
  };
}

const pageWrap = (inner, cls = '') => `<section class="print-page ${cls}">${inner}</section>`;

async function imprimir({ kind, param }) {
  const ctx = await loadShiftContext();
  let pages = [];
  let title = 'Imprimir';
  if (kind === 'meses') {
    title = `Calendarios ${D.YEAR}`;
    pages = Array.from({ length: 12 }, (_, i) => {
      const m = i + 1;
      const cells = D.monthGrid(D.YEAR, m).flat().map((id) => {
        if (!id) return '<div class="cell out"></div>';
        const det = ctx.detail(id);
        return `<div class="cell ${D.weekdayIndex(id) >= 5 ? 'weekend' : ''}"><a>${D.parseId(id).d}</a>${det.kind ? shiftChip(det, true) : ''}</div>`;
      }).join('');
      return pageWrap(`<div class="m-head"><div><div class="num">Mes ${pad2(m)}</div><h1 class="h-serif">${cap(D.MONTHS[m - 1])}</h1></div><div class="yr">${D.YEAR}</div></div>
        <div class="cal">${D.WEEKDAYS.map((w) => `<div class="wd">${w.slice(0, 3).toUpperCase()}</div>`).join('')}${cells}</div>
        <div class="m-foot"><div><div class="label">Metas del mes</div><div class="ruled" style="height:160px"></div></div><div><div class="label">Fechas importantes</div><div class="ruled" style="height:160px"></div></div></div>`);
    });
  } else if (kind === 'semanas') {
    const m = Math.min(12, Math.max(1, +param || 1));
    title = `Semanas de ${D.MONTHS[m - 1]}`;
    const [from, to] = D.monthRange(D.YEAR, m);
    const mons = D.weeksOfYear().filter((w) => D.addDays(w, 6) >= from && w <= to);
    pages = mons.map((mon) => pageWrap(`<div class="num eyebrow">Semana ${D.isoWeek(mon).week}</div><h1 class="h-serif" style="font-size:56px;margin:8px 0 18px">${D.formatShort(mon)} – ${D.formatShort(D.addDays(mon, 6))}</h1>
      ${D.range(mon, D.addDays(mon, 6)).map((d) => { const det = ctx.detail(d); return `<div class="pw-day"><div class="pw-d"><b>${D.parseId(d).d}</b><span>${D.WEEKDAYS[D.weekdayIndex(d)]}</span>${det.kind ? shiftChip(det, true) : ''}</div><div class="ruled" style="height:120px"></div></div>`; }).join('')}
      <div class="label" style="margin-top:14px">Prioridades de la semana</div><div class="ruled" style="height:80px"></div>`));
  } else if (kind === 'habitos') {
    const m = Math.min(12, Math.max(1, +param || 1));
    const hd = await loadHabitData();
    title = `Hábitos de ${D.MONTHS[m - 1]}`;
    const days = D.range(...D.monthRange(D.YEAR, m));
    const names = hd.active.length ? hd.active.map((h) => h.name) : Array(20).fill('');
    pages = [pageWrap(`<div class="num eyebrow">Habit tracker</div><h1 class="h-serif" style="font-size:64px;margin:8px 0 18px">${cap(D.MONTHS[m - 1])}</h1>
      <table class="pr-ht"><thead><tr><th></th>${days.map((d) => `<th>${D.parseId(d).d}<i>${D.WEEKDAYS_SHORT[D.weekdayIndex(d)]}</i></th>`).join('')}</tr></thead>
      <tbody>${names.slice(0, 30).map((n) => `<tr><td class="hn">${esc(n)}</td>${days.map((d) => { const h = hd.active.find((x) => x.name === n); const off = h && !isFlexible(h) && !isScheduled(h, d, ctx.kindOf); return `<td class="${off ? 'off' : ''}"></td>`; }).join('')}</tr>`).join('')}</tbody></table>
      <p class="muted small-note">Las casillas sombreadas son días no programados según la frecuencia de cada hábito.</p>`)];
  } else if (kind === 'dias') {
    const m = Math.min(12, Math.max(1, +param || 1));
    title = `Días de ${D.MONTHS[m - 1]}`;
    pages = D.range(...D.monthRange(D.YEAR, m)).map((d) => {
      const det = ctx.detail(d);
      return pageWrap(`<div class="d-head"><div style="display:flex;align-items:flex-end"><div class="big">${D.parseId(d).d}</div><div class="when"><div class="wd">${D.WEEKDAYS[D.weekdayIndex(d)]}</div><div class="mo eyebrow">${D.MONTHS[D.parseId(d).m - 1]} ${D.YEAR}</div></div></div><div class="meta">${det.kind ? shiftChip(det) : ''}</div></div>
        <div class="d-cols"><div><div class="label">Intención</div><div class="ruled" style="height:80px"></div><div class="label">Tres prioridades</div><div class="ruled" style="height:120px"></div><div class="label">Agenda</div>${Array.from({ length: 17 }, (_, i) => `<div class="pr-hr"><b>${pad2(i + 6)}:00</b></div>`).join('')}</div>
        <div><div class="label">Agradezco</div><div class="ruled" style="height:120px"></div><div class="label">Aprendí</div><div class="ruled" style="height:120px"></div><div class="label">Ánimo · energía · sueño</div><div class="ruled" style="height:40px"></div><div class="label">Notas</div><div class="free-space" style="height:440px"></div></div></div>`);
    });
  } else if (kind === 'notas') {
    const n = Math.min(60, Math.max(1, +param || 10));
    title = 'Hojas de notas';
    pages = Array.from({ length: n }, () => pageWrap('<div class="paper paper-puntos"></div>', 'bare'));
  } else if (kind === 'checkin') {
    const c = await db.get('records', param);
    if (!c || c.deleted) return null;
    const wf = await weekFitness(c.date);
    const sc = (v) => (v ? `${v} / 5` : '—');
    title = `Check-in · semana del ${D.formatShort(c.date)}`;
    pages = [pageWrap(`<div class="eyebrow">Check-in semanal</div><h1 class="h-serif" style="font-size:56px;margin:8px 0 18px">Semana del ${D.formatLong(c.date)}</h1>
      <div class="sum-grid"><div><b>${wf.weightN ? `${nf(1).format(wf.weightAvg)} kg` : '—'}</b><span>Peso promedio (${wf.weightN} registros)</span></div><div><b>${wf.workouts}</b><span>Entrenamientos</span></div><div><b>${hm(wf.cardioMin)}</b><span>Cardio</span></div><div><b>${wf.nutritionN ? `${wf.nutritionDays}/${wf.nutritionN}` : '—'}</b><span>Días con plan cumplido</span></div></div>
      <table class="mini-table" style="margin:18px 0"><tbody><tr><td>Energía</td><td>${sc(c.energy)}</td><td>Calidad del sueño</td><td>${sc(c.sleep)}</td></tr><tr><td>Hambre</td><td>${sc(c.hunger)}</td><td>Estrés</td><td>${sc(c.stress)}</td></tr><tr><td>Digestión</td><td colspan="3">${esc(c.digestion || '—')}</td></tr>${c.cycle ? `<tr><td>Ciclo</td><td colspan="3">${esc(c.cycle)}</td></tr>` : ''}</tbody></table>
      ${[['Logros de la semana', c.wins], ['Qué me costó', c.hard], ['Preguntas para mi coach o nutricionista', c.questions]].map(([l, v]) => `<div class="label">${l}</div><p class="pre">${esc(v || '—')}</p>`).join('')}`)];
  } else return null;
  return {
    title, ink: false, height: 'auto',
    html: `<div class="print-doc"><div class="print-bar"><button class="btn small solid" data-print>Imprimir / guardar PDF</button><span class="muted">${pages.length} páginas</span><a class="link" href="#/exportar">Volver</a></div>${pages.join('')}</div>`,
  };
}

// ======================= CIERRES TRIMESTRAL Y ANUAL =======================
async function periodData(from, to) {
  const [ctx, hd, tasks, goals, txns, works, study, books, resolve] = await Promise.all([
    loadShiftContext(), loadHabitData(), db.listRecords('task'), db.listRecords('goal'), listOf('txn'), listOf('workout'), listOf('study'), listOf('book'), goalAutoResolver(),
  ]);
  const today = todayReal();
  const inR = (d) => d && d >= from && d <= to;
  const fin = periodSummary(txns, from, to);
  const months = [];
  for (let m = +from.slice(5, 7); m <= +to.slice(5, 7); m++) {
    const [a, b] = D.monthRange(D.YEAR, m);
    months.push({ m, adh: a > today ? null : overallAdherence(hd.active.map((h) => habitStats(h, hd.logsByHabit[h.id] || {}, a, b, today, ctx.kindOf))) });
  }
  return {
    months, fin,
    tasksDone: tasks.filter((t) => t.status === 'completada' && inR(t.completedAt)).length,
    goals: goals.filter((g) => (g.status || 'activa') !== 'abandonada').map(resolve),
    achieved: goals.filter((g) => g.status === 'lograda').length,
    workouts: works.filter((w) => inR(w.date)).length,
    studyMin: sumOf(study.filter((s) => inR(s.date)), 'minutes'),
    books: books.filter((b) => b.status === 'leido' && inR(b.end)).length,
  };
}

function periodSummaryHtml(p) {
  return `<div class="sum-grid">
      <div><b>${p.tasksDone}</b><span>Tareas completadas</span></div><div><b>${p.workouts}</b><span>Entrenamientos</span></div>
      <div><b>${hm(p.studyMin)}</b><span>Estudio</span></div><div><b>${p.books}</b><span>Libros terminados</span></div></div>
    <div class="d-cols" style="margin:16px 0">
      <div><div class="label">Hábitos por mes</div>${p.months.map((x) => `<div class="wr"><span>${cap(D.MONTHS[x.m - 1])}</span><b>${pct(x.adh)}</b></div>`).join('')}
        <div class="label" style="margin-top:16px">Finanzas</div><div class="wr"><span>Ingresos</span><b>${clp(p.fin.ingresos)}</b></div><div class="wr"><span>Gastos</span><b>${clp(p.fin.gastos)}</b></div><div class="wr"><span>Ahorro neto</span><b>${clp(p.fin.ahorroNeto)}</b></div></div>
      <div><div class="label">Metas</div>${p.goals.slice(0, 7).map((g) => `<div class="wr"><span>${esc(g.name)}</span><b>${pct(goalProgress(g))}</b></div>`).join('') || '<p class="muted">Sin metas.</p>'}</div>
    </div>`;
}

const promptGrid = (list, lines = 2) => `<div class="v-grid">${list.map((p, i) => `<div class="block"><div class="label">${esc(p)}</div><textarea class="lined" data-field="q${i + 1}" style="height:${lines * 40}px"></textarea></div>`).join('')}</div>`;
const Q_PROMPTS = ['¿Qué logré este trimestre?', '¿Qué metas avanzaron y cuáles se estancaron?', '¿Qué hábitos se consolidaron?', '¿Qué aprendí de mis turnos y mi energía?', '¿Qué quiero soltar?', '¿Cuáles son mis tres prioridades para el próximo trimestre?'];
const Y_PROMPTS = ['¿Cuáles fueron mis mayores logros de 2027?', '¿Qué aprendí sobre mí?', '¿Qué momentos quiero recordar siempre?', '¿Qué personas marcaron mi año?', '¿Qué desafíos superé?', '¿Qué hábitos me transformaron?', '¿Qué cambió en mis finanzas, mi cuerpo y mis estudios?', '¿De qué estoy orgullosa?', '¿Qué dejo en 2027?', '¿Cuál será mi palabra para 2028?'];

async function cierreTrimestre({ q }) {
  const from = D.ymd(D.YEAR, q * 3 - 2, 1), to = D.monthRange(D.YEAR, q * 3)[1];
  const p = await periodData(from, to);
  return {
    title: `Cierre · trimestre ${q}`, pageId: `cierretrim:${D.YEAR}-${q}`, ink: true, height: 1900,
    prev: q > 1 ? `#/cierre-trimestre/${q - 1}` : null, next: q < 4 ? `#/cierre-trimestre/${q + 1}` : null,
    html: `<div class="p-pad">
      <div class="eyebrow"><a class="link" href="#/trimestre/${q}">Trimestre ${q} · ${cap(D.MONTHS[q * 3 - 3])} – ${cap(D.MONTHS[q * 3 - 1])}</a></div>
      <h1 class="h-serif" style="font-size:72px;margin:10px 0 24px">Cierre trimestral</h1>
      ${periodSummaryHtml(p)}
      <p class="muted small-note">Cada indicador se lee por separado. <a class="link" href="#/informes/t-${q}/todos">Ver informe completo</a></p>
      ${promptGrid(Q_PROMPTS, 3)}
    </div>`,
  };
}

async function cierreAnual() {
  const p = await periodData(`${D.YEAR}-01-01`, `${D.YEAR}-12-31`);
  const rueda = await db.get('pages', `rueda:${D.YEAR}`);
  const f = (rueda && rueda.fields) || {};
  const last = ['12', '11', '10', '09', '08', '07', '06', '05', '04', '03', '02', '01'].find((k) => Object.keys(f).some((x) => x.startsWith(`${k}|`) && f[x] !== '0'));
  return {
    title: `Cierre de ${D.YEAR}`, pageId: `cierreanual:${D.YEAR}`, ink: true, height: 2300,
    html: `<div class="p-pad">
      <div class="eyebrow">Planner ${D.YEAR}</div>
      <h1 class="h-serif" style="font-size:80px;margin:10px 0 24px">Mi año ${D.YEAR}</h1>
      ${periodSummaryHtml(p)}
      <div class="m-links" style="margin-bottom:20px"><a class="link" href="#/rueda/${last || 'inicial'}">Rueda de la vida: inicial vs ${last ? cap(D.MONTHS[+last - 1]) : 'sin evaluación final'}</a> · <a class="link" href="#/vision/1">Revisar mi visión</a> · <a class="link" href="#/informes/anio/todos">Informe anual</a> · <a class="link" href="#/emociones">Calendario emocional</a></div>
      ${promptGrid(Y_PROMPTS, 3)}
      <div class="label" style="margin-top:10px">Carta a mi yo de 2028</div><textarea class="lined" data-field="carta" style="height:320px"></textarea>
    </div>`,
  };
}

export const VIEWS = {
  informes, calendario, exportar, imprimir, 'cierre-trimestre': cierreTrimestre, 'cierre-anual': cierreAnual,
};
