// Planner 2027 · lógica de hábitos (sin dependencias del navegador).
// Adherencia = ocurrencias completadas / ocurrencias programadas y vencidas × 100.
// Se excluyen días futuros y días no programados. Hoy solo cuenta si ya tiene registro.
import { YEAR, weekdayIndex, range, weekStart, addDays, parseId, ymd, daysInMonth } from './dates.js';
import { isWorkKind } from './shifts.js';

export const HABIT_CATEGORIES = [
  'Suplementación y salud', 'Fitness', 'Crecimiento personal', 'Universidad y carrera', 'Finanzas', 'Vida personal', 'Otros',
];

export const FREQ_TYPES = {
  diario: 'Todos los días',
  dias: 'Días específicos',
  trabajo: 'Días de trabajo',
  descanso: 'Días de descanso',
  turno_dia: 'Turno de día',
  turno_noche: 'Turno de noche',
  semana: 'Veces por semana',
  mes: 'Veces por mes',
};

export const HABIT_KINDS = { binario: 'Sí / no', cantidad: 'Cantidad', duracion: 'Duración (min)' };

export const STATUS_LABELS = {
  hecho: 'Completado', parcial: 'Parcial', omitido: 'Omitido', pendiente: 'Pendiente',
  sinregistro: 'Sin registro', noprog: 'No programado', futuro: 'Día futuro', libre: 'Sin registro',
};

// Hábitos iniciales solicitados. Todos parten «diarios y sí/no»: ajusta frecuencia y metas al cargarlos.
export const SUGGESTED_HABITS = [
  ['Suplementación y salud', ['Creatina', 'Omega 3', 'Vitamina C', 'Vitamina E', 'Colágeno', 'Otros suplementos', 'Hidratación', 'Cumplimiento nutricional', 'Horas de sueño']],
  ['Fitness', ['Entrenamiento de fuerza', 'Cardio', 'Movilidad', 'Descanso programado']],
  ['Crecimiento personal', ['Leer', 'Escribir en mi diario', 'Agradecer', 'Escribir afirmaciones', 'Aprender algo nuevo', 'Meditar', 'Tiempo personal']],
  ['Universidad y carrera', ['Estudiar', 'Ver clases', 'Avanzar en mi proyecto de título', 'Desarrollar habilidades', 'Trabajar en mis proyectos']],
  ['Finanzas', ['Registrar gastos', 'Cumplir presupuesto', 'Ahorrar', 'Evitar compras impulsivas']],
  ['Vida personal', ['Skincare', 'Tiempo con mi pareja', 'Tiempo con mi familia', 'Descanso consciente', 'Orden del hogar']],
];

export const isFlexible = (h) => h.freq && (h.freq.type === 'semana' || h.freq.type === 'mes');

export function freqLabel(h) {
  const f = h.freq || { type: 'diario' };
  if (f.type === 'dias') {
    const names = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
    return (f.days || []).slice().sort().map((d) => names[d]).join(' ') || 'Sin días';
  }
  if (f.type === 'semana') return `${f.times || 1} por semana`;
  if (f.type === 'mes') return `${f.times || 1} por mes`;
  return FREQ_TYPES[f.type] || '';
}

// kindOf(id) devuelve el tipo de jornada de esa fecha (o null si no hay turnos configurados).
export function isScheduled(h, id, kindOf) {
  if (h.start && id < h.start) return false;
  const f = h.freq || { type: 'diario' };
  const kind = kindOf ? kindOf(id) : null;
  switch (f.type) {
    case 'diario': return true;
    case 'dias': return (f.days || []).includes(weekdayIndex(id));
    case 'trabajo': return isWorkKind(kind);
    case 'descanso': return kind != null && !isWorkKind(kind);
    case 'turno_dia': return kind === 'dia';
    case 'turno_noche': return kind === 'noche';
    default: return false; // frecuencias flexibles no tienen días fijos
  }
}

export function statusFromValue(h, value) {
  const v = Number(value);
  if (value === '' || value == null || Number.isNaN(v) || v <= 0) return null;
  const target = Number(h.target) || 0;
  if (!target || v >= target) return 'hecho';
  return 'parcial';
}

export function cellState(h, id, log, today, kindOf) {
  if (id > today) return 'futuro';
  if (log && log.status) return log.status;
  if (isFlexible(h)) return 'libre';
  if (!isScheduled(h, id, kindOf)) return 'noprog';
  if (id === today) return 'pendiente';
  return 'sinregistro';
}

// logs: { 'YYYY-MM-DD': { status, value } } para un hábito.
export function fixedStats(h, logs, from, to, today, kindOf) {
  const s = { due: 0, done: 0, partial: 0, omitted: 0, missing: 0, adherence: null };
  const end = to < today ? to : today;
  if (end < from) return s;
  for (const id of range(from, end)) {
    if (!isScheduled(h, id, kindOf)) continue;
    const st = logs[id] && logs[id].status;
    if (id === today && !st) continue;
    s.due++;
    if (st === 'hecho') s.done++;
    else if (st === 'parcial') s.partial++;
    else if (st === 'omitido') s.omitted++;
    else s.missing++;
  }
  s.adherence = s.due ? (s.done / s.due) * 100 : null;
  return s;
}

function periodsFor(h, from, to) {
  const out = [];
  if (h.freq.type === 'semana') {
    for (let mon = weekStart(from); mon <= to; mon = addDays(mon, 7)) out.push([mon, addDays(mon, 6)]);
  } else {
    let { y, m } = parseId(from);
    const last = parseId(to);
    while (y < last.y || (y === last.y && m <= last.m)) {
      out.push([ymd(y, m, 1), ymd(y, m, daysInMonth(y, m))]);
      m++; if (m > 12) { m = 1; y++; }
    }
  }
  return out;
}

// Frecuencia flexible: cumplimiento respecto de la meta de cada período ya terminado.
export function flexStats(h, logs, from, to, today) {
  const target = Math.max(1, Number(h.freq.times) || 1);
  const s = { periods: 0, achieved: 0, sum: 0, adherence: null, current: null, target };
  for (const [a, b] of periodsFor(h, from, to)) {
    const end = b < today ? b : today;
    let done = 0;
    if (a <= end) for (const id of range(a, end)) if (logs[id] && logs[id].status === 'hecho') done++;
    if (b < today) {
      s.periods++;
      s.sum += Math.min(done, target);
      if (done >= target) s.achieved++;
    } else if (a <= today) {
      s.current = { from: a, to: b, done, target };
    }
  }
  s.adherence = s.periods ? (s.sum / (s.periods * target)) * 100 : null;
  return s;
}

export function habitStats(h, logs, from, to, today, kindOf) {
  return isFlexible(h) ? { flexible: true, ...flexStats(h, logs, from, to, today) }
    : { flexible: false, ...fixedStats(h, logs, from, to, today, kindOf) };
}

// Rachas sobre días programados: los no programados no la rompen; hoy sin registro tampoco.
export function streaks(h, logs, today, kindOf, start = `${YEAR}-01-01`) {
  if (isFlexible(h)) return null;
  const first = h.start && h.start > start ? h.start : start;
  let cur = 0, best = 0;
  if (today < first) return { current: 0, best: 0 };
  for (const id of range(first, today)) {
    if (!isScheduled(h, id, kindOf)) continue;
    const st = logs[id] && logs[id].status;
    if (id === today && !st) continue;
    if (st === 'hecho') { cur++; if (cur > best) best = cur; } else cur = 0;
  }
  return { current: cur, best };
}

// Hábitos fijos completados en un día: { done, total } (total = programados ese día).
export function dayAdherence(habits, logsByHabit, id, kindOf) {
  let total = 0, done = 0;
  for (const h of habits) {
    if (isFlexible(h) || !isScheduled(h, id, kindOf)) continue;
    total++;
    const l = logsByHabit[h.id] && logsByHabit[h.id][id];
    if (l && l.status === 'hecho') done++;
  }
  return { done, total };
}

// Adherencia global de varios hábitos fijos, separada en días de trabajo y de descanso.
export function workRestComparison(habits, logsByHabit, from, to, today, kindOf) {
  const acc = { work: { due: 0, done: 0 }, rest: { due: 0, done: 0 }, unknown: { due: 0, done: 0 } };
  const end = to < today ? to : today;
  if (end < from) return acc;
  for (const id of range(from, end)) {
    const kind = kindOf ? kindOf(id) : null;
    const bucket = kind == null ? acc.unknown : isWorkKind(kind) ? acc.work : acc.rest;
    for (const h of habits) {
      if (isFlexible(h) || !isScheduled(h, id, kindOf)) continue;
      const st = logsByHabit[h.id] && logsByHabit[h.id][id] && logsByHabit[h.id][id].status;
      if (id === today && !st) continue;
      bucket.due++;
      if (st === 'hecho') bucket.done++;
    }
  }
  for (const k of Object.keys(acc)) acc[k].adherence = acc[k].due ? (acc[k].done / acc[k].due) * 100 : null;
  return acc;
}

export function overallAdherence(stats) {
  let due = 0, done = 0;
  for (const s of stats) if (!s.flexible) { due += s.due; done += s.done; }
  return due ? (done / due) * 100 : null;
}
