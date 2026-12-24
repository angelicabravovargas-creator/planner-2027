// Planner 2027 · respaldo y restauración.
// Las funciones puras (crear, validar, combinar) no dependen del navegador
// para poder probarlas automáticamente.

export const BACKUP_FORMAT = 'planner-2027-backup';
export const BACKUP_VERSION = 1;
const KEY_PATHS = { pages: 'id', ink: 'id', meta: 'key', records: 'id' };
// Metadatos que describen al propio dispositivo y no deben viajar en un respaldo.
const LOCAL_ONLY_META = new Set(['lastBackup', 'lock']);

export function buildBackup(everything, { appVersion, now = new Date() } = {}) {
  const stores = {};
  for (const [name, records] of Object.entries(everything)) {
    stores[name] = name === 'meta'
      ? records.filter((r) => !LOCAL_ONLY_META.has(r.key))
      : records;
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    appVersion: appVersion || null,
    createdAt: now.toISOString(),
    stores,
  };
}

export function backupFileName(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `Planner-2027-respaldo-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
    + `-${p(now.getHours())}${p(now.getMinutes())}.json`;
}

// Devuelve { ok, errors, summary } sin modificar nada.
export function validateBackup(data) {
  const errors = [];
  if (!data || typeof data !== 'object') {
    return { ok: false, errors: ['El archivo no contiene datos válidos.'] };
  }
  if (data.format !== BACKUP_FORMAT) errors.push('El archivo no es un respaldo de Planner 2027.');
  if (typeof data.version !== 'number') errors.push('El respaldo no indica su versión.');
  else if (data.version > BACKUP_VERSION) {
    errors.push('El respaldo fue creado con una versión más nueva del planner. Actualiza la app antes de importarlo.');
  }
  if (!data.stores || typeof data.stores !== 'object') errors.push('El respaldo no contiene registros.');
  const summary = {};
  if (data.stores) {
    for (const [name, key] of Object.entries(KEY_PATHS)) {
      const recs = data.stores[name];
      if (recs === undefined) { summary[name] = 0; continue; }
      if (!Array.isArray(recs)) { errors.push(`La sección «${name}» está dañada.`); continue; }
      const seen = new Set();
      recs.forEach((r, i) => {
        if (!r || typeof r !== 'object' || r[key] === undefined) {
          errors.push(`Registro ${i + 1} de «${name}» sin identificador.`);
        } else if (seen.has(r[key])) {
          errors.push(`Registro duplicado en «${name}»: ${r[key]}.`);
        } else seen.add(r[key]);
      });
      summary[name] = recs.length;
    }
    const inkList = Array.isArray(data.stores.ink) ? data.stores.ink : [];
    const strokes = inkList.reduce((n, r) => n + ((r && Array.isArray(r.strokes)) ? r.strokes.length : 0), 0);
    summary.strokes = strokes;
  }
  summary.createdAt = data.createdAt || null;
  return { ok: errors.length === 0, errors, summary };
}

// Combina registros: por cada identificador conserva la versión más reciente
// (updatedAt). Así importar dos veces el mismo respaldo no duplica nada.
export function planMerge(current, incoming) {
  const changes = {};
  const stats = { added: 0, updated: 0, kept: 0 };
  for (const [name, key] of Object.entries(KEY_PATHS)) {
    const inc = (incoming[name] || []).filter((r) => !(name === 'meta' && LOCAL_ONLY_META.has(r.key)));
    const byKey = new Map((current[name] || []).map((r) => [r[key], r]));
    const put = [];
    for (const rec of inc) {
      const existing = byKey.get(rec[key]);
      if (!existing) { put.push(rec); stats.added++; }
      else if ((rec.updatedAt || 0) > (existing.updatedAt || 0)) { put.push(rec); stats.updated++; }
      else stats.kept++;
    }
    changes[name] = { put };
  }
  return { changes, stats };
}

// Reemplazo total: borra lo actual y escribe el respaldo (conserva metadatos locales).
export function planReplace(current, incoming) {
  const changes = {};
  for (const name of Object.keys(KEY_PATHS)) {
    let put = (incoming[name] || []).slice();
    if (name === 'meta') {
      put = put.filter((r) => !LOCAL_ONLY_META.has(r.key));
      put.push(...(current.meta || []).filter((r) => LOCAL_ONLY_META.has(r.key)));
    }
    changes[name] = { clear: true, put };
  }
  return { changes };
}

// Entrega el archivo: en iPad/iPhone abre la hoja «Compartir» (Guardar en Archivos,
// iCloud Drive, AirDrop); en computador lo descarga.
export async function deliverFile(text, fileName, { type = 'application/json', title = 'Respaldo Planner 2027' } = {}) {
  const blob = new Blob([text], { type });
  const file = new File([blob], fileName, { type });
  const isTouchApple = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isTouchApple && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (err) {
      if (err && err.name === 'AbortError') return 'cancelled';
      // Si compartir falla, se intenta la descarga normal.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}
