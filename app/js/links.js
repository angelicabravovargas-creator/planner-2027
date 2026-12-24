// Planner 2027 · conexiones entre módulos.
// - Hábitos que se marcan solos a partir de registros reales (nunca pisan lo marcado a mano).
// - Eventos que aparecen en la agenda (evaluaciones, cumpleaños, recordatorios, calendario importado…).
// - Metas cuyo valor actual se calcula con los registros.
import * as D from './dates.js';
import * as db from './db.js';
import { savingBalance } from './finance.js';
import { isWorkKind } from './shifts.js';

export const HABIT_LINKS = {
  '': 'Sin vínculo (lo marco yo)',
  workout: 'Entrenamiento registrado', cardio: 'Cardio registrado', nutrition: 'Registro de nutrición',
  reading: 'Sesión de lectura', journal: 'Diario escrito', gratitude: 'Página de gratitud', affirmations: 'Afirmaciones escritas',
  study: 'Sesión de estudio', class: 'Clase asistida o vista', thesis: 'Avance del proyecto de título',
  expense: 'Gasto registrado', saving: 'Aporte a ahorro', learning: 'Aprendizaje registrado', ventures: 'Trabajo en mis proyectos',
};

// Vínculos de los hábitos sugeridos (se pueden cambiar en cada hábito).
export const DEFAULT_LINKS = {
  'Entrenamiento de fuerza': 'workout', Cardio: 'cardio', 'Cumplimiento nutricional': 'nutrition', Leer: 'reading',
  'Escribir en mi diario': 'journal', Agradecer: 'gratitude', 'Escribir afirmaciones': 'affirmations', Estudiar: 'study',
  'Ver clases': 'class', 'Avanzar en mi proyecto de título': 'thesis', 'Registrar gastos': 'expense', Ahorrar: 'saving',
  'Aprender algo nuevo': 'learning', 'Trabajar en mis proyectos': 'ventures',
};

export const linkOf = (h) => (h.link != null ? h.link : (DEFAULT_LINKS[h.name] || ''));

const sum = (list, f) => list.reduce((s, r) => s + (Number(r[f]) || 0), 0);
const onDate = async (type, date, pred = () => true) => (await db.listRecords(type)).filter((r) => r.date === date && pred(r));
const hasContent = (fields = {}) => Object.entries(fields).some(([k, v]) => k !== 'fecha' && k !== 'titulo' && v && String(v).trim());

async function pageWritten(id) {
  const [p, ink] = await Promise.all([db.get('pages', id), db.get('ink', id)]);
  return (p && hasContent(p.fields)) || (ink && ink.strokes && ink.strokes.length > 0);
}

async function collectionWritten(col, date) {
  const count = (await db.getMeta(`col:${col}`, 0)) || 0;
  for (let n = 1; n <= count; n++) {
    const p = await db.get('pages', `hoja:${col}:${n}`);
    if (p && p.fields && p.fields.fecha === date && await pageWritten(`hoja:${col}:${n}`)) return true;
  }
  return false;
}

// Cada fuente devuelve { count, minutes, amount } para una fecha.
const SOURCES = {
  workout: async (d) => { const l = await onDate('workout', d); return { count: l.length, minutes: sum(l, 'duration') || null }; },
  cardio: async (d) => { const l = await onDate('cardio', d); return { count: l.length, minutes: sum(l, 'minutes') || null, amount: sum(l, 'km') || null }; },
  nutrition: async (d) => { const l = await onDate('nutrition', d, (r) => r.plan === 'si'); return { count: l.length }; },
  reading: async (d) => { const l = await onDate('readsession', d); return { count: l.length, minutes: sum(l, 'minutes') || null, amount: sum(l, 'pages') || null }; },
  study: async (d) => { const l = await onDate('study', d); return { count: l.length, minutes: sum(l, 'minutes') || null }; },
  class: async (d) => { const l = await onDate('uclass', d, (r) => r.status === 'asistida' || r.status === 'vista'); return { count: l.length }; },
  thesis: async (d) => { const l = await onDate('thsession', d); return { count: l.length, minutes: sum(l, 'minutes') || null }; },
  ventures: async (d) => { const l = await onDate('vsession', d); return { count: l.length, minutes: sum(l, 'minutes') || null }; },
  expense: async (d) => { const l = await onDate('txn', d, (r) => r.kind === 'gasto'); return { count: l.length }; },
  saving: async (d) => { const l = await onDate('txn', d, (r) => r.kind === 'ahorro'); return { count: l.length, amount: sum(l, 'amount') || null }; },
  learning: async (d) => { const l = await onDate('learning', d); return { count: l.length }; },
  journal: async (d) => ({ count: (await pageWritten(`diario:${d}`)) ? 1 : 0 }),
  gratitude: async (d) => ({ count: (await collectionWritten('gratitud', d)) ? 1 : 0 }),
  affirmations: async (d) => ({ count: (await collectionWritten('afirmaciones', d)) ? 1 : 0 }),
};

// Recalcula los hábitos vinculados a una fuente para una fecha.
export async function autoSync(key, date) {
  if (!key || !date || !SOURCES[key] || !D.isInYear(date)) return 0;
  const habits = (await db.listRecords('habit')).filter((h) => !h.archived && linkOf(h) === key);
  if (!habits.length) return 0;
  const src = await SOURCES[key](date);
  let changed = 0;
  for (const h of habits) {
    const id = `hl_${h.id}_${date}`;
    const prev = await db.get('records', id);
    if (prev && !prev.deleted && !prev.auto) continue; // lo marcado a mano manda
    if (!src.count) {
      if (prev && !prev.deleted && prev.auto) { await db.saveRecord({ id, type: 'habitlog', habitId: h.id, date, deleted: true }); changed++; }
      continue;
    }
    let value = null, status = 'hecho';
    if (h.kind === 'duracion' && src.minutes) value = src.minutes;
    else if (h.kind === 'cantidad') value = src.amount ?? src.count;
    if (value != null && h.target) status = value >= Number(h.target) ? 'hecho' : 'parcial';
    if (prev && !prev.deleted && prev.status === status && prev.value === value) continue;
    await db.saveRecord({ id, type: 'habitlog', habitId: h.id, date, status, value, auto: true, deleted: false });
    changed++;
  }
  return changed;
}

// ---------- Recordatorios con turnos ----------
export const REPEAT = { no: 'No se repite', diario: 'Todos los días', semanal: 'Cada semana', mensual: 'Cada mes', anual: 'Cada año' };
export const SHIFT_FILTER = { todos: 'Cualquier día', trabajo: 'Solo días de trabajo', descanso: 'Solo días de descanso', dia: 'Solo turno de día', noche: 'Solo turno de noche' };

export function reminderDates(rem, kindOf, year = D.YEAR) {
  if (!rem.date) return [];
  const end = rem.until && rem.until < `${year}-12-31` ? rem.until : `${year}-12-31`;
  const out = [];
  const p = D.parseId(rem.date);
  const okShift = (d) => {
    const f = rem.shift || 'todos';
    if (f === 'todos') return true;
    const k = kindOf ? kindOf(d) : null;
    if (k == null) return false;
    if (f === 'trabajo') return isWorkKind(k);
    if (f === 'descanso') return !isWorkKind(k);
    return k === f;
  };
  const add = (d) => { if (d >= `${year}-01-01` && d <= end && okShift(d)) out.push(d); };
  switch (rem.repeat || 'no') {
    case 'diario': for (let d = rem.date; d <= end; d = D.addDays(d, 1)) add(d); break;
    case 'semanal': for (let d = rem.date; d <= end; d = D.addDays(d, 7)) add(d); break;
    case 'mensual':
      for (let m = 1; m <= 12; m++) {
        const y = year;
        if (D.ymd(y, m, 1) < D.ymd(p.y, p.m, 1)) continue;
        if (p.d <= D.daysInMonth(y, m)) add(D.ymd(y, m, p.d));
      }
      break;
    case 'anual': if (!(p.m === 2 && p.d === 29 && !D.isLeap(year))) add(D.ymd(year, p.m, p.d)); break;
    default: add(rem.date);
  }
  return out;
}

// ---------- Agenda ----------
// Devuelve { 'YYYY-MM-DD': [{ t, k, href, time }] } entre dos fechas.
export async function agendaEvents(from, to, kindOf = null) {
  const [evals, courses, meetings, miles, people, fam, rems, cal, homes, exps] = await Promise.all([
    db.listRecords('evaluation'), db.listRecords('course'), db.listRecords('thmeeting'), db.listRecords('thmilestone'),
    db.listRecords('person'), db.listRecords('familyevent'), db.listRecords('reminder'), db.listRecords('calevent'),
    db.listRecords('hometask'), db.listRecords('experience'),
  ]);
  const map = {};
  const add = (d, ev) => { if (d && d >= from && d <= to) (map[d] ||= []).push(ev); };
  const cname = Object.fromEntries(courses.map((c) => [c.id, c.name]));
  for (const e of evals) add(e.date, { t: `${e.name}${cname[e.courseId] ? ` · ${cname[e.courseId]}` : ''}`, k: 'eval', href: '#/universidad', time: e.time });
  for (const m of meetings) add(m.date, { t: `Reunión de tesis${m.with ? ` · ${m.with}` : ''}`, k: 'tesis', href: '#/tesis', time: m.time });
  for (const m of miles) if (!m.done) add(m.date, { t: `Hito: ${m.name}`, k: 'tesis', href: '#/tesis' });
  const years = [...new Set([from.slice(0, 4), to.slice(0, 4)])];
  for (const p of people) {
    if (!p.birthday) continue;
    const [, mm, dd] = p.birthday.split('-');
    for (const y of years) add(`${y}-${mm}-${dd}`, { t: `Cumpleaños de ${p.name}`, k: 'cumple', href: '#/familia' });
  }
  for (const f of fam) {
    if (!f.date) continue;
    if (f.kind === 'aniversario') {
      const [, mm, dd] = f.date.split('-');
      for (const y of years) add(`${y}-${mm}-${dd}`, { t: f.title, k: 'cumple', href: '#/familia' });
    } else if (f.kind === 'plan') add(f.date, { t: f.title, k: 'plan', href: '#/familia' });
  }
  for (const r of rems) for (const d of reminderDates(r, kindOf)) add(d, { t: r.title, k: 'rem', href: '#/lista/reminder', time: r.time });
  for (const c of cal) add(c.date, { t: c.title, k: 'cal', href: '#/calendario', time: c.time });
  for (const h of homes) if (h.nextDue) add(h.nextDue, { t: h.title, k: 'hogar', href: '#/hogar' });
  for (const x of exps) if (x.date && x.status === 'planificada') add(x.date, { t: x.title, k: 'plan', href: '#/experiencias' });
  for (const k of Object.keys(map)) map[k].sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
  return map;
}

// ---------- Metas automáticas ----------
export const AUTO_SOURCES = {
  '': 'Manual (lo actualizo yo)', books: 'Libros terminados en el año', pages: 'Páginas leídas en el año',
  workouts: 'Entrenamientos del año', cardio: 'Sesiones de cardio del año', studyh: 'Horas de estudio del año',
  weight: 'Último peso registrado', saving: 'Saldo de una meta de ahorro',
};

export async function goalAutoResolver() {
  const [books, sessions, workouts, cardio, study, meas, savings, txns] = await Promise.all([
    db.listRecords('book'), db.listRecords('readsession'), db.listRecords('workout'), db.listRecords('cardio'),
    db.listRecords('study'), db.listRecords('bodymeas'), db.listRecords('saving'), db.listRecords('txn'),
  ]);
  const inYear = (r) => r.date && r.date.startsWith(String(D.YEAR));
  const lastWeight = meas.filter((m) => m.weight != null && m.weight !== '').sort((a, b) => b.date.localeCompare(a.date))[0];
  const value = (g) => {
    switch (g.autoSource) {
      case 'books': return books.filter((b) => b.status === 'leido' && (b.end || '').startsWith(String(D.YEAR))).length;
      case 'pages': return sum(sessions.filter(inYear), 'pages');
      case 'workouts': return workouts.filter(inYear).length;
      case 'cardio': return cardio.filter(inYear).length;
      case 'studyh': return Math.round((sum(study.filter(inYear), 'minutes') / 60) * 10) / 10;
      case 'weight': return lastWeight ? Number(lastWeight.weight) : null;
      case 'saving': { const s = savings.find((x) => x.id === g.savingId); return s ? savingBalance(s, txns) : null; }
      default: return undefined;
    }
  };
  return (g) => {
    if (!g.autoSource) return g;
    const v = value(g);
    return v === undefined ? g : { ...g, current: v };
  };
}
