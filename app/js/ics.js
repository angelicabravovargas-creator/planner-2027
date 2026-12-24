// Planner 2027 · calendario iCalendar (.ics): exportar e importar sin servidores.
// Funciones puras, probadas automáticamente.
import { YEAR, addDays, parseId, weekdayIndex, daysInMonth, ymd, TIME_ZONE } from './dates.js';

const pad = (v) => String(v).padStart(2, '0');

export function escapeText(s) {
  return String(s ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
}
export function unescapeText(s) {
  return String(s ?? '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
}

// Pliega líneas largas a 75 octetos, como exige el estándar.
export function fold(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let cur = '';
  let curBytes = 0;
  for (const ch of line) {
    const b = new TextEncoder().encode(ch).length;
    const limit = out.length ? 74 : 75;
    if (curBytes + b > limit) { out.push(cur); cur = ''; curBytes = 0; }
    cur += ch;
    curBytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const compactDate = (id) => id.replace(/-/g, '');
const compactDateTime = (id, hm) => `${compactDate(id)}T${hm.replace(':', '')}00`;

// event: { uid, title, date:'YYYY-MM-DD', time?:'HH:MM', endTime?, durationMin?, endDate?, description?, location?, rrule?, alarmMin? }
export function buildIcs(events, { name = 'Planner 2027', now = new Date() } = {}) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Planner 2027//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${escapeText(name)}`, `X-WR-TIMEZONE:${TIME_ZONE}`];
  for (const e of events) {
    L.push('BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${stamp}`, `SUMMARY:${escapeText(e.title)}`);
    if (e.time) {
      L.push(`DTSTART;TZID=${TIME_ZONE}:${compactDateTime(e.date, e.time)}`);
      let endDate = e.date, endTime = e.endTime;
      if (!endTime) {
        const [h, m] = e.time.split(':').map(Number);
        const total = h * 60 + m + (e.durationMin || 30);
        endDate = addDays(e.date, Math.floor(total / 1440));
        endTime = `${pad(Math.floor((total % 1440) / 60))}:${pad(total % 60)}`;
      } else if (endTime <= e.time) endDate = addDays(e.date, 1); // cruza la medianoche (turno noche)
      L.push(`DTEND;TZID=${TIME_ZONE}:${compactDateTime(endDate, endTime)}`);
    } else {
      L.push(`DTSTART;VALUE=DATE:${compactDate(e.date)}`, `DTEND;VALUE=DATE:${compactDate(addDays(e.endDate || e.date, 1))}`);
    }
    if (e.rrule) L.push(`RRULE:${e.rrule}`);
    if (e.location) L.push(`LOCATION:${escapeText(e.location)}`);
    if (e.description) L.push(`DESCRIPTION:${escapeText(e.description)}`);
    if (e.alarmMin != null && e.alarmMin !== '') {
      L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(e.title)}`, `TRIGGER:-PT${Math.max(0, Math.round(e.alarmMin))}M`, 'END:VALARM');
    }
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return `${L.map(fold).join('\r\n')}\r\n`;
}

// ---------- Importación ----------
function unfold(text) {
  return String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '');
}

function parseLine(line) {
  const i = line.indexOf(':');
  if (i < 0) return null;
  const head = line.slice(0, i);
  const value = line.slice(i + 1);
  const [name, ...ps] = head.split(';');
  const params = {};
  for (const p of ps) {
    const [k, v] = p.split('=');
    if (k) params[k.toUpperCase()] = (v || '').replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value };
}

// Convierte una hora UTC a la hora local de Santiago.
function utcToLocal(y, mo, d, h, mi, s, timeZone = TIME_ZONE) {
  const date = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

export function parseDateValue(prop) {
  const v = prop.value.trim();
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  if (!h || prop.params.VALUE === 'DATE') return { date: `${y}-${mo}-${d}`, time: null, allDay: true };
  if (z) return { ...utcToLocal(+y, +mo, +d, +h, +mi, +(s || 0)), allDay: false };
  // Hora con zona (TZID) o «flotante»: se toma como hora local.
  return { date: `${y}-${mo}-${d}`, time: `${h}:${mi}`, allDay: false };
}

function parseRrule(v) {
  return Object.fromEntries(v.split(';').map((p) => p.split('=')).filter((x) => x.length === 2).map(([k, val]) => [k.toUpperCase(), val]));
}

const BYDAY = { MO: 0, TU: 1, WE: 2, TH: 3, FR: 4, SA: 5, SU: 6 };

// Expande una regla de repetición dentro del año del planner (límite de seguridad: 800 fechas).
export function expandRrule(start, rule, exdates = new Set(), year = YEAR) {
  const r = parseRrule(rule);
  const freq = r.FREQ;
  const interval = Math.max(1, +(r.INTERVAL || 1));
  const count = r.COUNT ? +r.COUNT : Infinity;
  let until = r.UNTIL ? `${r.UNTIL.slice(0, 4)}-${r.UNTIL.slice(4, 6)}-${r.UNTIL.slice(6, 8)}` : '9999-12-31';
  const yEnd = `${year}-12-31`;
  if (until > yEnd) until = yEnd;
  const out = [];
  let produced = 0;
  const push = (d) => {
    produced++;
    if (d >= `${year}-01-01` && d <= until && !exdates.has(d)) out.push(d);
  };
  const days = r.BYDAY ? r.BYDAY.split(',').map((x) => BYDAY[x.replace(/^[+-]?\d+/, '')]).filter((x) => x != null) : null;
  let guard = 0;
  if (freq === 'DAILY') {
    for (let d = start; d <= until && produced < count && guard++ < 5000; d = addDays(d, interval)) push(d);
  } else if (freq === 'WEEKLY') {
    const wd = days && days.length ? days.sort() : [weekdayIndex(start)];
    let mon = addDays(start, -weekdayIndex(start));
    while (mon <= until && produced < count && guard++ < 1000) {
      for (const k of wd) {
        const d = addDays(mon, k);
        if (d < start || d > until || produced >= count) continue;
        push(d);
      }
      mon = addDays(mon, 7 * interval);
    }
  } else if (freq === 'MONTHLY') {
    const p = parseId(start);
    let y = p.y, m = p.m;
    while (produced < count && guard++ < 400) {
      const dim = daysInMonth(y, m);
      if (p.d <= dim) {
        const d = ymd(y, m, p.d);
        if (d > until) break;
        push(d);
      }
      m += interval;
      while (m > 12) { m -= 12; y++; }
      if (ymd(y, m, 1) > until) break;
    }
  } else if (freq === 'YEARLY') {
    const p = parseId(start);
    for (let y = p.y; produced < count && guard++ < 200; y += interval) {
      if (p.m === 2 && p.d === 29 && daysInMonth(y, 2) < 29) continue;
      const d = ymd(y, p.m, p.d);
      if (d > until) break;
      push(d);
    }
  } else push(start);
  return out.slice(0, 800);
}

// Devuelve las ocurrencias del año del planner: [{ uid, key, title, date, time, endTime, allDay, location, description }]
export function parseIcs(text, year = YEAR) {
  const lines = unfold(text).split('\n');
  const events = [];
  let cur = null;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line) continue;
    if (line === 'BEGIN:VEVENT') { cur = { ex: new Set() }; continue; }
    if (line === 'END:VEVENT') { if (cur) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    if (/^BEGIN:VALARM/.test(line)) { cur.inAlarm = true; continue; }
    if (/^END:VALARM/.test(line)) { cur.inAlarm = false; continue; }
    if (cur.inAlarm) continue;
    const p = parseLine(line);
    if (!p) continue;
    if (p.name === 'UID') cur.uid = p.value.trim();
    else if (p.name === 'SUMMARY') cur.title = unescapeText(p.value);
    else if (p.name === 'LOCATION') cur.location = unescapeText(p.value);
    else if (p.name === 'DESCRIPTION') cur.description = unescapeText(p.value);
    else if (p.name === 'DTSTART') cur.start = parseDateValue(p);
    else if (p.name === 'DTEND') cur.end = parseDateValue(p);
    else if (p.name === 'RRULE') cur.rrule = p.value;
    else if (p.name === 'RECURRENCE-ID') cur.recurrence = parseDateValue(p);
    else if (p.name === 'STATUS') cur.status = p.value.trim().toUpperCase();
    else if (p.name === 'EXDATE') {
      for (const v of p.value.split(',')) {
        const d = parseDateValue({ value: v, params: p.params });
        if (d) cur.ex.add(d.date);
      }
    }
  }
  const moved = {};
  for (const e of events) if (e.recurrence && e.uid) (moved[e.uid] ||= new Set()).add(e.recurrence.date);
  const out = [];
  for (const e of events) {
    if (!e.start || e.status === 'CANCELLED') continue;
    if (!e.recurrence && e.uid && moved[e.uid]) for (const d of moved[e.uid]) e.ex.add(d);
    const uid = e.uid || `${e.title}|${e.start.date}`;
    const dates = e.rrule && !e.recurrence ? expandRrule(e.start.date, e.rrule, e.ex, year) : [e.start.date];
    let spanDays = 0;
    if (e.end && e.start.allDay && e.end.date > e.start.date) {
      const a = Date.parse(`${e.start.date}T00:00:00Z`), b = Date.parse(`${e.end.date}T00:00:00Z`);
      spanDays = Math.max(0, Math.round((b - a) / 86400000) - 1);
    }
    for (const d of dates) {
      if (!d.startsWith(String(year))) continue;
      out.push({
        uid, key: `${uid}|${d}`, title: e.title || '(sin título)', date: d,
        endDate: spanDays ? addDays(d, spanDays) : null,
        time: e.start.time, endTime: e.end && !e.end.allDay ? e.end.time : null, allDay: e.start.allDay,
        location: e.location || '', description: e.description || '',
      });
    }
  }
  const byKey = new Map();
  for (const o of out) byKey.set(o.key, o);
  return [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date) || String(a.time).localeCompare(String(b.time)));
}

// Identificador estable y corto para guardar una ocurrencia importada.
export function hashKey(s) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}
