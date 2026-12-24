// Planner 2027 · utilidades de fecha.
// Todas las operaciones de calendario usan UTC puro para que los cambios
// de horario de verano de America/Santiago no desplacen días.

export const YEAR = 2027;
export const TIME_ZONE = 'America/Santiago';

export const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const MONTHS_SHORT = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN',
  'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
// Semana comienza el lunes (índice 0 = lunes).
export const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
export const WEEKDAYS_SHORT = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

const pad = (n) => String(n).padStart(2, '0');

export function ymd(y, m, d) {
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function parseId(id) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(id || '');
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
  return { y, m: mo, d };
}

export function isLeap(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function daysInYear(y) {
  return isLeap(y) ? 366 : 365;
}

function utc(id) {
  const p = parseId(id);
  return Date.UTC(p.y, p.m - 1, p.d);
}

function fromUtc(ms) {
  const dt = new Date(ms);
  return ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

// 0 = lunes … 6 = domingo
export function weekdayIndex(id) {
  return (new Date(utc(id)).getUTCDay() + 6) % 7;
}

export function addDays(id, n) {
  return fromUtc(utc(id) + n * 86400000);
}

export function dayOfYear(id) {
  const p = parseId(id);
  return Math.round((utc(id) - Date.UTC(p.y, 0, 1)) / 86400000) + 1;
}

// Semana ISO-8601 (lunes a domingo; la semana 1 contiene el primer jueves).
export function isoWeek(id) {
  const thursday = addDays(id, 3 - weekdayIndex(id));
  const p = parseId(thursday);
  const week = Math.floor((dayOfYear(thursday) - 1) / 7) + 1;
  return { year: p.y, week };
}

export function weekStart(id) {
  return addDays(id, -weekdayIndex(id));
}

// Cuadrícula mensual: semanas de lunes a domingo; días fuera del mes = null.
export function monthGrid(y, m) {
  const first = ymd(y, m, 1);
  const lead = weekdayIndex(first);
  const total = daysInMonth(y, m);
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= total; d++) cells.push(ymd(y, m, d));
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// Fecha de hoy según America/Santiago, independiente de la zona del equipo.
export function todayId(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

// Lleva cualquier fecha al rango de 2027 (para el botón «Hoy» antes o después del año).
export function clampToYear(id, year = YEAR) {
  if (id < `${year}-01-01`) return `${year}-01-01`;
  if (id > `${year}-12-31`) return `${year}-12-31`;
  return id;
}

export function isInYear(id, year = YEAR) {
  return !!parseId(id) && id.startsWith(`${year}-`);
}

export function formatLong(id) {
  const p = parseId(id);
  return `${WEEKDAYS[weekdayIndex(id)]} ${p.d} de ${MONTHS[p.m - 1]}`;
}

// Días entre dos fechas (b − a).
export function diffDays(a, b) {
  return Math.round((utc(b) - utc(a)) / 86400000);
}

// Lista de fechas desde a hasta b, ambas incluidas.
export function range(a, b) {
  const out = [];
  for (let id = a; id <= b; id = addDays(id, 1)) out.push(id);
  return out;
}

export function monthRange(y, m) {
  return [ymd(y, m, 1), ymd(y, m, daysInMonth(y, m))];
}

// Lunes de cada semana que toca 2027 (desde el 28-12-2026 hasta el 27-12-2027).
export function weeksOfYear(year = YEAR) {
  const out = [];
  for (let id = weekStart(`${year}-01-01`); id <= `${year}-12-31`; id = addDays(id, 7)) out.push(id);
  return out;
}

export function quarterOf(m) {
  return Math.floor((m - 1) / 3) + 1;
}

export function formatShort(id) {
  const p = parseId(id);
  return `${p.d} ${MONTHS[p.m - 1].slice(0, 3)}`;
}

export function yearProgress(id) {
  const p = parseId(id);
  const doy = dayOfYear(id);
  const total = daysInYear(p.y);
  return { day: doy, total, remaining: total - doy, percent: (doy / total) * 100 };
}
