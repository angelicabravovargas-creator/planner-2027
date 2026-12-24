// Planner 2027 · sistema de turnos (7x7 configurable, día y noche, excepciones).
import { diffDays, addDays } from './dates.js';

export const SHIFT_KINDS = {
  dia: { label: 'Turno día', short: 'Día', work: true },
  noche: { label: 'Turno noche', short: 'Noche', work: true },
  descanso: { label: 'Descanso', short: 'Descanso', work: false },
  vacaciones: { label: 'Vacaciones', short: 'Vacaciones', work: false },
  permiso: { label: 'Permiso', short: 'Permiso', work: false },
  feriado: { label: 'Feriado', short: 'Feriado', work: false },
  licencia: { label: 'Licencia', short: 'Licencia', work: false },
};

// Ciclo inicial editable: 7 días de día, 7 de descanso, 7 de noche, 7 de descanso.
export const DEFAULT_SHIFT_CONFIG = {
  start: null,
  blocks: [
    { kind: 'dia', days: 7 },
    { kind: 'descanso', days: 7 },
    { kind: 'noche', days: 7 },
    { kind: 'descanso', days: 7 },
  ],
  times: { dia: ['08:00', '20:00'], noche: ['20:00', '08:00'] },
};

export function cycleLength(cfg) {
  return (cfg.blocks || []).reduce((n, b) => n + Math.max(0, +b.days || 0), 0);
}

// exceptions: objeto { 'YYYY-MM-DD': { kind, note } }
export function shiftFor(id, cfg, exceptions = {}) {
  const ex = exceptions[id];
  if (ex && SHIFT_KINDS[ex.kind]) return { kind: ex.kind, source: 'excepcion', note: ex.note || '' };
  const len = cfg ? cycleLength(cfg) : 0;
  if (!cfg || !cfg.start || !len) return { kind: null, source: 'sin-configurar' };
  let pos = diffDays(cfg.start, id) % len;
  if (pos < 0) pos += len;
  for (const b of cfg.blocks) {
    if (pos < b.days) return { kind: b.kind, source: 'ciclo' };
    pos -= b.days;
  }
  return { kind: null, source: 'sin-configurar' };
}

export function isWorkKind(kind) {
  return !!(kind && SHIFT_KINDS[kind] && SHIFT_KINDS[kind].work);
}

// Detalle para mostrar en la página del día, incluida la salida de un turno de noche.
export function shiftDetail(id, cfg, exceptions = {}) {
  const s = shiftFor(id, cfg, exceptions);
  const prev = shiftFor(addDays(id, -1), cfg, exceptions);
  const times = (cfg && cfg.times) || DEFAULT_SHIFT_CONFIG.times;
  const info = s.kind ? SHIFT_KINDS[s.kind] : null;
  let hours = '';
  if (s.kind === 'dia') hours = `${times.dia[0]}–${times.dia[1]}`;
  if (s.kind === 'noche') {
    const crosses = times.noche[1] <= times.noche[0];
    hours = `${times.noche[0]}–${times.noche[1]}${crosses ? ' (+1)' : ''}`;
  }
  // Si ayer fue noche y el turno termina al día siguiente, hoy hay salida de turno.
  const offNight = prev.kind === 'noche' && times.noche[1] <= times.noche[0]
    ? `Salida de turno noche a las ${times.noche[1]}` : '';
  return {
    ...s,
    label: info ? info.label : 'Sin turno configurado',
    short: info ? info.short : '',
    work: info ? info.work : null,
    hours,
    offNight,
  };
}
