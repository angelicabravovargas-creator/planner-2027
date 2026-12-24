// Planner 2027 · motor común de registros (crear, editar, eliminar, listar).
// Cada módulo describe sus campos una vez y reutiliza formularios, filas y listas.
import * as db from './db.js';
import { formModal, confirmDialog, saveNow, refresh, esc, ICONS, toast } from './core.js';

export const ENT = {};

// def: { title, singular, fields | fields(rec) async, defaults(), fromForm(out, prev), afterSave(rec, prev),
//        afterDelete(prev), row(rec) → { title, sub, side, img }, sort(a, b), filters: { key: [label, fn] }, intro, newLabel }
export function defineEntity(key, def) {
  ENT[key] = { key, type: key, prefix: key, ...def };
  return ENT[key];
}

export async function editEntity(key, rec = {}, preset = {}) {
  const def = ENT[key];
  if (!def) throw new Error(`Registro desconocido: ${key}`);
  const fields = typeof def.fields === 'function' ? await def.fields(rec, preset) : def.fields;
  const values = { ...(def.defaults ? def.defaults(preset) : {}), ...preset, ...rec };
  const res = await formModal({
    title: rec.id ? `Editar ${def.singular}` : (def.newTitle || `Nuevo ${def.singular}`),
    fields, values, canDelete: !!rec.id,
  });
  if (!res) return false;
  if (res === '__delete__') {
    const name = def.row ? def.row(rec).title : '';
    if (!await confirmDialog(`Eliminar ${def.singular}`, `¿Eliminar${name ? ` «${String(name).replace(/<[^>]+>/g, '')}»` : ''}? No se puede deshacer.`)) return false;
    await db.deleteRecord(rec);
    if (def.afterDelete) await def.afterDelete(rec);
    return 'deleted';
  }
  let out = { ...rec, ...preset, ...res, id: rec.id || db.newId(def.prefix), type: def.type, deleted: false };
  if (def.fromForm) out = (await def.fromForm(out, rec)) || out;
  out = await saveNow(out);
  if (def.afterSave) await def.afterSave(out, rec);
  return out;
}

export const listOf = (key) => db.listRecords(ENT[key]?.type || key);

// Fila estándar con botón de edición.
export function entityRow(key, rec, extra = '') {
  const r = ENT[key].row(rec);
  return `<div class="ent-row">${r.img ? `<img class="ent-thumb" src="${esc(r.img)}" alt="">` : ''}
    <button class="ent-main" data-ed="${key}:${rec.id}"><b>${r.title}</b>${r.sub ? `<span class="desc">${r.sub}</span>` : ''}</button>
    ${r.side ? `<span class="ent-side">${r.side}</span>` : ''}${extra}</div>`;
}

export function entityRows(key, list, { empty = 'Sin registros todavía.', limit = 0 } = {}) {
  const def = ENT[key];
  const sorted = def.sort ? list.slice().sort(def.sort) : list;
  const shown = limit ? sorted.slice(0, limit) : sorted;
  return shown.length ? shown.map((r) => entityRow(key, r)).join('') : `<p class="muted">${esc(empty)}</p>`;
}

export const newButton = (key, label, preset, cls = 'solid') => `<button class="btn small ${cls}" data-new="${key}" ${preset ? `data-preset="${esc(JSON.stringify(preset))}"` : ''}>${ICONS.plus} ${esc(label || ENT[key].newLabel || `Nuevo ${ENT[key].singular}`)}</button>`;

// Vista genérica de lista: #/lista/<registro>/<filtro>
export async function listView({ key, filter }) {
  const def = ENT[key];
  if (!def) return null;
  const all = await listOf(key);
  const filters = def.filters || null;
  const fkey = filters ? (filter && filters[filter] ? filter : Object.keys(filters)[0]) : null;
  const list = fkey ? all.filter(filters[fkey][1]) : all;
  return {
    title: def.title, ink: false, height: 'auto',
    html: `<div class="p-pad">
      <div class="eyebrow">${def.back ? `<a class="link" href="${def.back[1]}">${esc(def.back[0])}</a>` : 'Planner 2027'}</div>
      <h1 class="h-serif" style="font-size:64px;margin:10px 0 18px">${esc(def.title)}</h1>
      ${def.intro ? `<p class="serif-q">${esc(def.intro)}</p>` : ''}
      ${filters ? `<div class="chips">${Object.entries(filters).map(([k, [l]]) => `<a class="chip ${k === fkey ? 'ready' : ''}" href="#/lista/${key}/${k}">${esc(l)}</a>`).join('')}</div>` : ''}
      <div class="quick" style="margin:20px 0">${newButton(key)}</div>
      ${entityRows(key, list)}
    </div>`,
  };
}

// Botones «nuevo» y «editar» de cualquier vista (delegación global).
document.addEventListener('click', async (e) => {
  const nb = e.target.closest('[data-new]');
  const eb = e.target.closest('[data-ed]');
  if (!nb && !eb) return;
  e.preventDefault();
  try {
    if (nb) {
      const preset = nb.dataset.preset ? JSON.parse(nb.dataset.preset) : {};
      if (await editEntity(nb.dataset.new, {}, preset)) refresh();
    } else {
      const [key, ...rest] = eb.dataset.ed.split(':');
      const rec = await db.get('records', rest.join(':'));
      if (!rec || rec.deleted) { toast('Ese registro ya no existe.'); refresh(); return; }
      if (await editEntity(key, rec)) refresh();
    }
  } catch (err) {
    console.error(err);
    toast('No se pudo guardar.');
  }
});
