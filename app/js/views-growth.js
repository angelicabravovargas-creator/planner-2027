// Planner 2027 · Fase 4: crecimiento personal, calendario emocional, familia y pareja, hogar,
// experiencias, vision board, cuadernos y recuerdos del mes.
import * as D from './dates.js';
import * as db from './db.js';
import {
  state, $, $$, esc, cap, pad2, todayInPlanner, ICONS, clp, refresh, go, toast, formModal, confirmDialog,
  saveNow, pickImage, setSave,
} from './core.js';
import { defineEntity, entityRows, newButton, listOf } from './entities.js';
import { renderItems, bindItems } from './freeitems.js';

const T = () => todayInPlanner();
const list = (arr) => arr.map((x) => [x, x]);
const fmtDate = (d) => (d ? D.formatShort(d) : 'Sin fecha');
const byDateDesc = (a, b) => (b.date || '').localeCompare(a.date || '');
const head = (eyebrow, title, extra = '') => `<div class="eyebrow">${eyebrow}</div><h1 class="h-serif" style="font-size:68px;margin:10px 0 18px">${title}</h1>${extra}`;
const section = (label, body, action = '') => `<div class="sec"><div class="label">${label}${action ? `<span class="lbl-act">${action}</span>` : ''}</div>${body}</div>`;

// ======================= CRECIMIENTO PERSONAL =======================
export const GROWTH_TOPICS = [
  ['Autoconocimiento', ['¿Qué me hace sentir más yo misma?', '¿Qué cualidades valoran los demás en mí y yo no reconozco?', '¿En qué momentos del día tengo más claridad?', '¿Qué historia me cuento sobre mí que ya no es verdad?', '¿Qué me da energía y qué me la quita?', '¿Qué haría si no tuviera miedo a equivocarme?']],
  ['Emociones', ['¿Qué emoción me visita con más frecuencia últimamente?', '¿Qué necesito cuando me siento sobrepasada?', '¿Qué emoción me cuesta expresar y por qué?', '¿Cómo reconozco en mi cuerpo que estoy estresada?', '¿Qué me ayuda a volver a la calma?', '¿Qué me gustaría decirme en un mal día?']],
  ['Valores y propósito', ['¿Cuáles son mis cinco valores más importantes?', '¿En qué decisión reciente actué según mis valores?', '¿Qué quiero que diga la gente de mí en diez años?', '¿Qué actividad me hace perder la noción del tiempo?', '¿Qué problema del mundo me gustaría ayudar a resolver?', '¿Qué significa para mí una vida plena?']],
  ['Relaciones', ['¿Qué personas me hacen sentir en casa?', '¿Qué límites necesito poner o sostener?', '¿Cómo demuestro cariño y cómo me gusta recibirlo?', '¿A quién me gustaría agradecer y no lo he hecho?', '¿Qué relación quiero cuidar más este año?', '¿Qué aprendí de una relación que terminó?']],
  ['Miedos y creencias', ['¿Qué miedo me está frenando hoy?', '¿Qué es lo peor que podría pasar y cómo lo enfrentaría?', '¿Qué creencia sobre el dinero heredé?', '¿Qué creencia sobre el éxito quiero cambiar?', '¿Cuándo me demostré que era capaz de algo difícil?', '¿Qué me diría una amiga que confía en mí?']],
  ['Hábitos y bienestar', ['¿Qué hábito pequeño tendría el mayor impacto en mi vida?', '¿Qué rutina me hace sentir bien al empezar el día?', '¿Cómo descanso de verdad?', '¿Qué me cuesta sostener y qué lo haría más fácil?', '¿Cómo quiero cuidar mi cuerpo este año?', '¿Qué hago cuando abandono un hábito?']],
  ['Futuro y sueños', ['¿Cómo es un día ideal en mi vida dentro de cinco años?', '¿Qué sueño postergué y por qué?', '¿Qué quiero aprender antes de fin de año?', '¿Qué lugar quiero conocer y qué espero sentir allí?', '¿Qué legado quiero construir?', '¿Qué paso concreto puedo dar esta semana hacia mi sueño?']],
  ['Gratitud y perspectiva', ['¿Qué tengo hoy que antes solo imaginaba?', '¿Qué dificultad terminó trayéndome algo bueno?', '¿Qué pequeño placer disfruto todos los días?', '¿De qué estoy orgullosa este año?', '¿Quién me enseñó algo importante sin saberlo?', '¿Qué quiero recordar de esta etapa?']],
];

async function crecimiento() {
  const pages = (await db.getAll('pages')).filter((p) => p.id.startsWith('crec:') && Object.values(p.fields || {}).some((v) => v && String(v).trim()));
  const inks = (await db.getAll('ink')).filter((p) => p.id.startsWith('crec:') && p.strokes.length);
  const answered = new Set([...pages, ...inks].map((p) => p.id));
  return {
    title: 'Crecimiento personal', ink: false, height: 'auto',
    html: `<div class="p-pad">
      ${head('Crecimiento personal', 'Preguntas para conocerme')}
      <p class="serif-q">Una biblioteca de preguntas para responder a mano o con teclado, sin apuro y sin respuestas correctas. Es un espacio de reflexión, no un diagnóstico.</p>
      <div class="quick" style="margin:16px 0 24px"><a class="btn small solid" href="#/emociones">Calendario emocional</a><a class="btn small" href="#/lista/learning">Banco de aprendizajes</a><a class="btn small" href="#/hojas/afirmaciones">Afirmaciones</a></div>
      ${GROWTH_TOPICS.map(([topic, qs], t) => section(topic, qs.map((q, i) => `<a class="q-item ${answered.has(`crec:${t}-${i}`) ? 'done' : ''}" href="#/respuesta/${t}/${i}"><span>${esc(q)}</span><em>${answered.has(`crec:${t}-${i}`) ? 'Respondida' : 'Responder'}</em></a>`).join(''))).join('')}
    </div>`,
  };
}

function respuesta({ t, i }) {
  const topic = GROWTH_TOPICS[t];
  if (!topic || !topic[1][i]) return null;
  const flat = GROWTH_TOPICS.flatMap(([, qs], a) => qs.map((_, b) => `${a}/${b}`));
  const k = flat.indexOf(`${t}/${i}`);
  return {
    title: topic[0], pageId: `crec:${t}-${i}`, ink: true,
    prev: k > 0 ? `#/respuesta/${flat[k - 1]}` : null, next: k < flat.length - 1 ? `#/respuesta/${flat[k + 1]}` : null,
    html: `<div class="p-pad">
      <div class="eyebrow"><a class="link" href="#/crecimiento">Crecimiento personal</a> · ${esc(topic[0])}</div>
      <h1 class="h-serif" style="font-size:52px;margin:16px 0 10px;line-height:1.1">${esc(topic[1][i])}</h1>
      <div class="j-head"><div></div><input class="lined date-in" type="date" data-field="fecha"></div>
      <textarea class="lined" data-field="texto" style="height:1040px"></textarea>
    </div>`,
  };
}

// Calendario emocional: ánimo de la página del día o del diario (escala divergente con punto neutro).
export const MOOD_COLORS = ['#6F86A0', '#AFBCCB', '#E4DED8', '#E3AFB3', '#B5566A'];
const MOOD_LABELS = ['Muy bajo', 'Bajo', 'Neutral', 'Bien', 'Muy bien'];

async function emociones() {
  const all = await db.getAll('pages');
  const mood = {}, energy = {}, notes = {};
  for (const p of all) {
    const m = p.id.match(/^(dia|diario):(\d{4}-\d{2}-\d{2})$/);
    if (!m || !p.fields) continue;
    const d = m[2];
    if (p.fields.animo) { if (m[1] === 'diario' || !mood[d]) mood[d] = +p.fields.animo; }
    if (p.fields.energia) energy[d] = +p.fields.energia;
    if (m[1] === 'diario' && p.fields.emociones) notes[d] = p.fields.emociones;
  }
  const today = T();
  const rows = D.MONTHS_SHORT.map((ms, i) => {
    const m = i + 1;
    const cells = Array.from({ length: 31 }, (_, k) => {
      const dd = k + 1;
      if (dd > D.daysInMonth(D.YEAR, m)) return '<span class="em-c none"></span>';
      const id = D.ymd(D.YEAR, m, dd);
      const v = mood[id];
      return `<a class="em-c ${id > today ? 'fut' : ''}" href="#/diario/${id}" style="${v ? `background:${MOOD_COLORS[v - 1]}` : ''}" title="${D.formatShort(id)}: ${v ? MOOD_LABELS[v - 1] : 'sin registro'}${notes[id] ? ` · ${esc(notes[id])}` : ''}"></a>`;
    }).join('');
    return `<div class="em-row"><b>${ms}</b>${cells}</div>`;
  }).join('');
  const days = Object.keys(mood).filter((d) => d.startsWith(String(D.YEAR)));
  const dist = [1, 2, 3, 4, 5].map((v) => days.filter((d) => mood[d] === v).length);
  const words = {};
  for (const n of Object.values(notes)) for (const w of String(n).toLowerCase().split(/[,;/]+/).map((x) => x.trim()).filter(Boolean)) words[w] = (words[w] || 0) + 1;
  const top = Object.entries(words).sort((a, b) => b[1] - a[1]).slice(0, 12);
  return {
    title: 'Calendario emocional', ink: false, height: 'auto',
    html: `<div class="p-pad">
      ${head('Crecimiento personal', 'Calendario emocional')}
      <p class="serif-q">Se colorea con el ánimo que registras en la página del día o en el diario. Muestra patrones para observar con amabilidad; no es una evaluación ni un diagnóstico.</p>
      <div class="em-head"><b></b>${Array.from({ length: 31 }, (_, k) => `<i>${k + 1}</i>`).join('')}</div>
      <div class="em-grid">${rows}</div>
      <div class="legend">${MOOD_LABELS.map((l, i) => `<span><i style="background:${MOOD_COLORS[i]}"></i>${l}</span>`).join('')}<span><i style="background:transparent;border:1px solid var(--line-strong)"></i>Sin registro</span></div>
      ${section('Resumen del año', `<p>${days.length} ${days.length === 1 ? 'día' : 'días'} con ánimo registrado.</p>
        <table class="mini-table"><thead><tr><th>Ánimo</th><th>Días</th></tr></thead><tbody>${MOOD_LABELS.map((l, i) => `<tr><td><i class="sw" style="background:${MOOD_COLORS[i]}"></i>${l}</td><td>${dist[i]}</td></tr>`).join('')}</tbody></table>`)}
      ${top.length ? section('Emociones que más nombraste en el diario', `<div class="chips">${top.map(([w, c]) => `<span class="chip">${esc(w)} · ${c}</span>`).join('')}</div>`) : ''}
    </div>`,
  };
}

// ======================= FAMILIA Y PAREJA =======================
defineEntity('person', {
  singular: 'persona', newTitle: 'Nueva persona', title: 'Personas importantes', back: ['Familia y pareja', '#/familia'],
  fields: [
    { key: 'name', label: 'Nombre', required: true },
    { key: 'relation', label: 'Relación', type: 'select', options: list(['Pareja', 'Mamá', 'Papá', 'Hermana o hermano', 'Hija o hijo', 'Abuela o abuelo', 'Familia', 'Amistad', 'Otra']) },
    { key: 'birthday', label: 'Cumpleaños', type: 'date' },
    { key: 'photo', label: 'Foto', type: 'image' },
    { key: 'likes', label: 'Lo que le gusta', type: 'textarea', rows: 2 },
    { key: 'gifts', label: 'Ideas de regalo', type: 'textarea', rows: 2 },
    { key: 'notes', label: 'Notas', type: 'textarea', rows: 2 },
  ],
  defaults: () => ({ relation: 'Familia' }),
  row: (r) => ({ title: esc(r.name), sub: [r.relation, r.birthday ? `cumpleaños ${D.formatShort(`${D.YEAR}${r.birthday.slice(4)}`)}` : ''].filter(Boolean).map(esc).join(' · '), img: r.photo }),
  sort: (a, b) => String(a.name).localeCompare(String(b.name)),
});
const FAM_KINDS = { plan: 'Plan compartido', aniversario: 'Aniversario (se repite cada año)', recuerdo: 'Recuerdo', fecha: 'Fecha importante' };
defineEntity('familyevent', {
  singular: 'momento', newTitle: 'Nuevo plan, recuerdo o fecha', title: 'Planes y recuerdos', back: ['Familia y pareja', '#/familia'],
  fields: async () => [
    { key: 'kind', label: 'Tipo', type: 'select', options: Object.entries(FAM_KINDS) },
    { key: 'title', label: 'Título', required: true }, { key: 'date', label: 'Fecha', type: 'date' },
    { key: 'personId', label: 'Con', type: 'select', options: [['', '—'], ...(await listOf('person')).map((p) => [p.id, p.name])] },
    { key: 'photo', label: 'Foto', type: 'image' }, { key: 'note', label: 'Nota', type: 'textarea', rows: 3 },
  ],
  defaults: () => ({ kind: 'plan', date: T() }),
  row: (r) => ({ title: esc(r.title), sub: `${esc(FAM_KINDS[r.kind] || '')} · ${fmtDate(r.date)}`, img: r.photo }),
  sort: byDateDesc,
});

function nextOccurrence(mmdd, from) {
  const y = +from.slice(0, 4);
  for (const yy of [y, y + 1]) {
    const [m, d] = mmdd.split('-').map(Number);
    if (m === 2 && d === 29 && !D.isLeap(yy)) continue;
    const id = D.ymd(yy, m, d);
    if (id >= from) return id;
  }
  return null;
}

async function familia() {
  const [people, events] = await Promise.all([listOf('person'), listOf('familyevent')]);
  const today = T();
  const upcoming = [
    ...people.filter((p) => p.birthday).map((p) => ({ d: nextOccurrence(p.birthday.slice(5), today), t: `Cumpleaños de ${p.name}` })),
    ...events.filter((e) => e.kind === 'aniversario' && e.date).map((e) => ({ d: nextOccurrence(e.date.slice(5), today), t: e.title })),
    ...events.filter((e) => (e.kind === 'plan' || e.kind === 'fecha') && e.date >= today).map((e) => ({ d: e.date, t: e.title })),
  ].filter((x) => x.d && x.d <= D.addDays(today, 90)).sort((a, b) => a.d.localeCompare(b.d));
  const memories = events.filter((e) => e.kind === 'recuerdo').sort(byDateDesc);
  return {
    title: 'Familia y pareja', ink: false, height: 'auto',
    html: `<div class="p-pad">
      ${head('Familia y pareja', 'Mis personas')}
      <p class="serif-q">Un lugar para recordar, planificar y cuidar los vínculos. Aquí nada se mide ni se califica.</p>
      <div class="quick" style="margin:16px 0">${newButton('person', 'Persona')}${newButton('familyevent', 'Plan', { kind: 'plan' }, '')}${newButton('familyevent', 'Recuerdo', { kind: 'recuerdo' }, '')}${newButton('familyevent', 'Aniversario', { kind: 'aniversario' }, '')}</div>
      ${section('Próximos 90 días', upcoming.length ? upcoming.map((x) => `<div class="wr"><span>${esc(x.t)}</span><b>${D.formatLong(x.d)}${x.d === today ? ' · hoy' : ''}</b></div>`).join('') : '<p class="muted">Sin fechas próximas registradas.</p>')}
      ${section('Personas', entityRows('person', people, { empty: 'Agrega a tus personas importantes y sus cumpleaños.' }))}
      ${section('Planes y fechas', entityRows('familyevent', events.filter((e) => e.kind !== 'recuerdo'), { empty: 'Sin planes.' }))}
      ${section('Recuerdos', memories.length ? `<div class="gallery">${memories.map((e) => `<button class="g-it" data-ed="familyevent:${e.id}">${e.photo ? `<img src="${esc(e.photo)}" alt="">` : '<div class="g-ph"></div>'}<b>${esc(e.title)}</b><span>${fmtDate(e.date)}</span></button>`).join('')}</div>` : '<p class="muted">Sin recuerdos todavía.</p>')}
      <div class="label" style="margin-top:28px">Notas para nosotros</div>
      <div class="m-links"><a class="link" href="#/hojas/cartas">Cartas e intenciones</a></div>
    </div>`,
  };
}

// ======================= HOGAR =======================
const HOME_AREAS = ['General', 'Cocina', 'Baño', 'Dormitorio', 'Living', 'Lavandería', 'Escritorio', 'Exterior', 'Auto', 'Mascotas'];
const EVERY = [['0', 'Una vez'], ['7', 'Cada semana'], ['14', 'Cada 2 semanas'], ['30', 'Cada mes'], ['90', 'Cada 3 meses'], ['180', 'Cada 6 meses'], ['365', 'Cada año']];
defineEntity('hometask', {
  singular: 'tarea del hogar', newTitle: 'Nueva tarea del hogar', title: 'Hogar', back: ['Hogar', '#/hogar'],
  fields: [
    { key: 'title', label: 'Tarea', required: true },
    { key: 'area', label: 'Espacio', type: 'select', options: list(HOME_AREAS) },
    { key: 'kind', label: 'Tipo', type: 'select', options: list(['Limpieza', 'Orden', 'Mantención', 'Reparación', 'Compra', 'Trámite']) },
    { key: 'every', label: 'Frecuencia', type: 'select', options: EVERY },
    { key: 'nextDue', label: 'Próxima vez', type: 'date' },
    { key: 'cost', label: 'Costo estimado', type: 'money' },
    { key: 'notes', label: 'Notas', type: 'textarea', rows: 2 },
  ],
  defaults: () => ({ area: 'General', kind: 'Limpieza', every: '7', nextDue: T() }),
  row: (r) => ({ title: esc(r.title), sub: [r.kind, EVERY.find(([k]) => k === String(r.every))?.[1], r.lastDone ? `última vez ${fmtDate(r.lastDone)}` : ''].filter(Boolean).map(esc).join(' · '), side: r.done ? '<span class="chip">Hecha</span>' : `<span class="${r.nextDue && r.nextDue < T() ? 'late' : 'muted'}">${r.nextDue ? fmtDate(r.nextDue) : ''}</span>` }),
  sort: (a, b) => (a.nextDue || '9999').localeCompare(b.nextDue || '9999'),
});

async function hogar() {
  const tasks = await listOf('hometask');
  const today = T();
  const open = tasks.filter((t) => !t.done);
  const dueSoon = open.filter((t) => t.nextDue && t.nextDue <= D.addDays(today, 7)).sort((a, b) => a.nextDue.localeCompare(b.nextDue));
  const row = (t) => `<div class="ent-row"><span class="check"><input type="checkbox" data-home="${t.id}" aria-label="Hecha"><span></span></span>
    <button class="ent-main" data-ed="hometask:${t.id}"><b>${esc(t.title)}</b><span class="desc">${esc(t.area)} · ${esc(EVERY.find(([k]) => k === String(t.every))?.[1] || '')}${t.lastDone ? ` · última vez ${fmtDate(t.lastDone)}` : ''}</span></button>
    <span class="ent-side ${t.nextDue && t.nextDue < today ? 'late' : 'muted'}">${t.nextDue ? fmtDate(t.nextDue) : ''}</span></div>`;
  const byArea = HOME_AREAS.map((a) => [a, open.filter((t) => (t.area || 'General') === a)]).filter(([, l]) => l.length);
  return {
    title: 'Hogar', ink: false, height: 'auto',
    html: `<div class="p-pad">
      ${head('Hogar', 'Mi casa')}
      <div class="quick">${newButton('hometask', 'Tarea del hogar')}</div>
      <p class="muted small-note">Al marcar una tarea recurrente se registra la fecha y se programa la próxima vez según su frecuencia.</p>
      ${section('Esta semana', dueSoon.length ? dueSoon.map(row).join('') : '<p class="muted">Nada pendiente para los próximos 7 días.</p>')}
      ${byArea.map(([a, l]) => section(a, l.map(row).join(''))).join('')}
      ${tasks.some((t) => t.done) ? section('Hechas (una vez)', entityRows('hometask', tasks.filter((t) => t.done))) : ''}
    </div>`,
    after: (sheet) => {
      for (const c of $$('[data-home]', sheet)) {
        c.addEventListener('change', async () => {
          const t = tasks.find((x) => x.id === c.dataset.home);
          const every = Number(t.every) || 0;
          await saveNow({ ...t, lastDone: today, nextDue: every ? D.addDays(today, every) : t.nextDue, done: !every });
          toast(every ? `Próxima vez: ${D.formatLong(D.addDays(today, every))}` : 'Tarea hecha');
          refresh();
        });
      }
    },
  };
}

// ======================= EXPERIENCIAS =======================
const EXP_STATUS = { sonada: 'Soñada', planificada: 'Planificada', vivida: 'Vivida' };
defineEntity('experience', {
  singular: 'experiencia', newTitle: 'Nueva experiencia', title: 'Experiencias', back: ['Experiencias', '#/experiencias'],
  fields: [
    { key: 'title', label: 'Experiencia', required: true },
    { key: 'category', label: 'Categoría', type: 'select', options: list(['Viaje', 'Aventura', 'Cultura', 'Gastronomía', 'Bienestar', 'Aprendizaje', 'Naturaleza', 'Con mi pareja', 'En familia', 'Otra']) },
    { key: 'status', label: 'Estado', type: 'select', options: Object.entries(EXP_STATUS) },
    { key: 'date', label: 'Fecha', type: 'date' }, { key: 'place', label: 'Lugar' },
    { key: 'cost', label: 'Costo estimado', type: 'money' },
    { key: 'photo', label: 'Foto', type: 'image' },
    { key: 'reflection', label: 'Qué sentí o qué espero sentir', type: 'textarea', rows: 3 },
  ],
  defaults: () => ({ status: 'sonada', category: 'Viaje' }),
  row: (r) => ({ title: esc(r.title), sub: [r.category, r.place, r.date ? fmtDate(r.date) : '', r.cost ? clp(r.cost) : ''].filter(Boolean).map(esc).join(' · '), img: r.photo }),
  sort: (a, b) => (a.date || '9999').localeCompare(b.date || '9999'),
  filters: { todas: ['Todas', () => true], ...Object.fromEntries(Object.entries(EXP_STATUS).map(([k, v]) => [k, [v, (r) => r.status === k]])) },
});

async function experiencias() {
  const exps = await listOf('experience');
  const by = (k) => exps.filter((e) => e.status === k);
  const lived = by('vivida');
  return {
    title: 'Experiencias', ink: false, height: 'auto',
    html: `<div class="p-pad">
      ${head('Bucket list', 'Experiencias')}
      <div class="quick">${newButton('experience', 'Experiencia')}</div>
      <div class="sum-grid" style="margin-top:22px">${Object.entries(EXP_STATUS).map(([k, v]) => `<div><b>${by(k).length}</b><span>${v}s</span></div>`).join('')}<div><b>${clp(by('planificada').reduce((s, e) => s + (Number(e.cost) || 0), 0))}</b><span>Costo estimado de lo planificado</span></div></div>
      ${section('Planificadas', entityRows('experience', by('planificada'), { empty: 'Nada planificado todavía.' }))}
      ${section('Soñadas', entityRows('experience', by('sonada'), { empty: 'Agrega lo que sueñas vivir.' }))}
      ${section('Vividas', lived.length ? `<div class="gallery">${lived.map((e) => `<button class="g-it" data-ed="experience:${e.id}">${e.photo ? `<img src="${esc(e.photo)}" alt="">` : '<div class="g-ph"></div>'}<b>${esc(e.title)}</b><span>${fmtDate(e.date)}</span></button>`).join('')}</div>` : '<p class="muted">Cuando vivas una experiencia, márcala como vivida y agrega una foto.</p>')}
    </div>`,
  };
}

// ======================= VISION BOARD =======================
async function editText(it = {}) {
  const res = await formModal({ title: it.id ? 'Editar texto' : 'Nuevo texto', fields: [{ key: 'text', label: 'Texto', type: 'textarea', rows: 3, required: true }], values: { text: it.text || '' } });
  return res ? res.text : null;
}

function arrangeTools(id) {
  return `<div class="quick vb-tools"><button class="btn small" data-fi="img">${ICONS.plus} Foto</button><button class="btn small" data-fi="text">${ICONS.plus} Texto</button><button class="btn small solid" data-fi="arrange" id="${id}">Mover y ordenar</button></div>`;
}

function bindArrange(sheet, items, save) {
  const toggle = $('[data-fi="arrange"]', sheet);
  const setMode = (on) => {
    sheet.classList.toggle('arranging', on);
    toggle.textContent = on ? 'Listo' : 'Mover y ordenar';
    state.ink?.setInkMode(on ? false : state.tools.inkMode);
  };
  toggle.addEventListener('click', () => setMode(!sheet.classList.contains('arranging')));
  $('[data-fi="img"]', sheet).addEventListener('click', async () => {
    const src = await pickImage();
    if (!src) return;
    items.push({ id: db.newId('it'), kind: 'img', src, x: 120 + (items.length % 5) * 40, y: 260 + (items.length % 5) * 40, w: 320 });
    await save(items);
    refresh();
  });
  $('[data-fi="text"]', sheet).addEventListener('click', async () => {
    const text = await editText();
    if (!text) return;
    items.push({ id: db.newId('it'), kind: 'text', text, x: 140, y: 300, w: 420, size: 40 });
    await save(items);
    refresh();
  });
  bindItems(sheet, items, { onChange: async (l) => { await save(l); refreshItems(sheet, l); }, onEdit: editText });
}

// Vuelve a dibujar solo la capa de elementos (sin perder el modo «ordenar»).
function refreshItems(sheet, items) {
  const layer = $('.free-layer', sheet);
  const tmp = document.createElement('div');
  tmp.innerHTML = renderItems(items);
  layer.innerHTML = tmp.firstElementChild.innerHTML;
}

async function visionboard() {
  const rec = await db.get('records', 'vboard:2027');
  const items = (rec && !rec.deleted && rec.items) || [];
  const save = async (l) => { await db.saveRecord({ id: 'vboard:2027', type: 'board', items: l, deleted: false }); setSave('saved'); };
  return {
    title: 'Vision board', pageId: 'vboard:2027', ink: true,
    html: `<div class="p-pad vb">
      <div class="eyebrow">Visión ${D.YEAR}</div>
      <div class="script" style="font-size:72px;line-height:1.1;margin-top:14px">Vision board</div>
      ${arrangeTools('vb-arr')}
      <p class="muted small-note vb-hint">${items.length ? 'Toca «Mover y ordenar» para arrastrar, agrandar, girar o quitar elementos. También puedes escribir encima con el Pencil.' : 'Agrega fotos y frases. Luego ordénalas a tu gusto y decora con el Pencil.'}</p>
    </div>${renderItems(items)}`,
    after: (sheet) => bindArrange(sheet, items, save),
  };
}

// ======================= CUADERNOS =======================
export const PAPERS = { rayado: 'Rayado', cuadriculado: 'Cuadriculado', puntos: 'Puntos', blanco: 'Blanco', cornell: 'Cornell' };
const COVERS = [['#EBD4CC', 'Peach Powder'], ['#E0B6B7', 'Vanilla Blush'], ['#BE9390', 'Dusty Rose'], ['#80645B', 'Warm Mocha'], ['#F3E8D9', 'Soft Nude'], ['#C9D6E3', 'Celeste'], ['#BCD3BC', 'Salvia']];
defineEntity('notebook', {
  singular: 'cuaderno', newTitle: 'Nuevo cuaderno', title: 'Cuadernos',
  fields: [
    { key: 'title', label: 'Nombre', required: true },
    { key: 'paper', label: 'Tipo de hoja', type: 'select', options: Object.entries(PAPERS) },
    { key: 'cover', label: 'Color de tapa', type: 'select', options: COVERS },
    { key: 'favorite', label: 'Favorito', type: 'bool', text: 'Mostrar primero' },
  ],
  defaults: () => ({ paper: 'rayado', cover: '#EBD4CC', pages: 1 }),
  fromForm: (out) => ({ ...out, pages: out.pages || 1 }),
  row: (r) => ({ title: esc(r.title), sub: `${PAPERS[r.paper] || ''} · ${r.pages || 1} páginas` }),
});

async function cuadernos() {
  const nbs = (await listOf('notebook')).sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || String(a.title).localeCompare(String(b.title)));
  const favs = (await db.getMeta('favs', [])) || [];
  return {
    title: 'Cuadernos', ink: false, height: 'auto',
    html: `<div class="p-pad">
      ${head('Cuadernos', 'Mis cuadernos')}
      <div class="quick">${newButton('notebook', 'Cuaderno')}</div>
      <div class="nb-grid">${nbs.map((n) => `<div class="nb"><a class="nb-cover" href="#/cuaderno/${n.id}/1" style="background:${esc(n.cover || '#EBD4CC')}"><span>${esc(n.title)}</span>${n.favorite ? '<i>★</i>' : ''}</a>
        <div class="nb-meta"><span>${esc(PAPERS[n.paper] || '')} · ${n.pages || 1} págs.</span><button class="ibtn" data-ed="notebook:${n.id}" aria-label="Editar">${ICONS.edit}</button></div></div>`).join('') || '<p class="muted">Crea un cuaderno para tomar apuntes a mano con distintos tipos de hoja.</p>'}</div>
      ${section('Páginas favoritas', favs.length ? favs.map((f) => `<a class="idx-item" href="${esc(f.href)}"><span>★ ${esc(f.title)}</span></a>`).join('') : '<p class="muted">Marca cualquier página con la estrella de la barra superior para encontrarla aquí.</p>')}
    </div>`,
  };
}

const copyPage = async (from, to) => {
  const [p, ink, im] = await Promise.all([db.get('pages', from), db.get('ink', from), db.get('records', `imgs:${from}`)]);
  const now = Date.now();
  await db.put('pages', { id: to, kind: 'cuaderno', fields: p ? { ...p.fields } : {}, updatedAt: now });
  await db.put('ink', { id: to, strokes: ink ? ink.strokes.map((s) => ({ ...s, p: s.p.slice() })) : [], updatedAt: now });
  await db.saveRecord({ id: `imgs:${to}`, type: 'pageimgs', items: im && !im.deleted ? im.items.map((x) => ({ ...x, id: db.newId('it') })) : [], deleted: false });
};
const blankPage = async (id) => {
  const now = Date.now();
  await db.put('pages', { id, kind: 'cuaderno', fields: {}, updatedAt: now });
  await db.put('ink', { id, strokes: [], updatedAt: now });
  await db.saveRecord({ id: `imgs:${id}`, type: 'pageimgs', items: [], deleted: false });
};

async function cuaderno({ id, n }) {
  const nb = await db.get('records', id);
  if (!nb || nb.deleted || nb.type !== 'notebook') return null;
  const total = nb.pages || 1;
  if (n > total) return null;
  const pid = `nb:${id}:${n}`;
  const im = await db.get('records', `imgs:${pid}`);
  const items = (im && !im.deleted && im.items) || [];
  const save = async (l) => { await db.saveRecord({ id: `imgs:${pid}`, type: 'pageimgs', items: l, deleted: false }); setSave('saved'); };
  const paper = nb.paper || 'rayado';
  return {
    title: `${nb.title} · ${n}`, pageId: pid, ink: true,
    prev: n > 1 ? `#/cuaderno/${id}/${n - 1}` : null, next: n < total ? `#/cuaderno/${id}/${n + 1}` : null,
    html: `<div class="paper paper-${paper}"></div>
      <div class="nb-head"><a class="link eyebrow" href="#/cuadernos">${esc(nb.title)}</a><span class="muted">Página ${n} de ${total}</span>
        <span class="nb-ops"><button class="btn small" id="nb-add">${ICONS.plus} Página</button><button class="btn small" id="nb-dup">Duplicar</button><button class="btn small" id="nb-del">Eliminar página</button></span></div>
      ${arrangeTools('nb-arr').replace('vb-tools', 'vb-tools nb-tools')}
      ${paper === 'cornell' ? '<div class="cornell-cue"></div><div class="cornell-sum"><span>Resumen</span></div>' : ''}
      ${renderItems(items)}`,
    after: (sheet) => {
      bindArrange(sheet, items, save);
      $('#nb-add', sheet).addEventListener('click', async () => {
        await blankPage(`nb:${id}:${total + 1}`);
        await saveNow({ ...nb, pages: total + 1 });
        go(`#/cuaderno/${id}/${total + 1}`);
      });
      $('#nb-dup', sheet).addEventListener('click', async () => {
        const { flushAll } = await import('./core.js');
        await flushAll();
        await copyPage(pid, `nb:${id}:${total + 1}`);
        await saveNow({ ...nb, pages: total + 1 });
        toast('Página duplicada al final del cuaderno');
        go(`#/cuaderno/${id}/${total + 1}`);
      });
      $('#nb-del', sheet).addEventListener('click', async () => {
        if (!await confirmDialog('Eliminar página', `Se eliminará la página ${n} con su escritura e imágenes. Las páginas siguientes se correrán.`)) return;
        const { flushAll } = await import('./core.js');
        await flushAll();
        for (let k = n; k < total; k++) await copyPage(`nb:${id}:${k + 1}`, `nb:${id}:${k}`);
        if (total > 1) { await blankPage(`nb:${id}:${total}`); await saveNow({ ...nb, pages: total - 1 }); } else await blankPage(pid);
        go(`#/cuaderno/${id}/${Math.max(1, Math.min(n, total - 1))}`);
        refresh();
      });
    },
  };
}

// ======================= RECUERDOS DEL MES =======================
defineEntity('memory', {
  singular: 'recuerdo', newTitle: 'Nuevo recuerdo', title: 'Recuerdos',
  fields: [{ key: 'date', label: 'Fecha', type: 'date', required: true }, { key: 'title', label: 'Título', required: true }, { key: 'photo', label: 'Foto', type: 'image' }, { key: 'note', label: 'Qué quiero recordar', type: 'textarea', rows: 3 }],
  defaults: () => ({ date: T() }),
  row: (r) => ({ title: esc(r.title), sub: fmtDate(r.date), img: r.photo }),
  sort: byDateDesc,
});

async function recuerdos({ m }) {
  const [from, to] = D.monthRange(D.YEAR, m);
  const [mems, fam, exps] = await Promise.all([listOf('memory'), listOf('familyevent'), listOf('experience')]);
  const inM = (r) => r.date >= from && r.date <= to;
  const items = [
    ...mems.filter(inM).map((r) => ({ ...r, ed: 'memory', src: r.photo })),
    ...fam.filter((r) => r.kind === 'recuerdo' && inM(r)).map((r) => ({ ...r, ed: 'familyevent', src: r.photo })),
    ...exps.filter((r) => r.status === 'vivida' && inM(r)).map((r) => ({ ...r, ed: 'experience', src: r.photo, note: r.reflection })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return {
    title: `Recuerdos · ${cap(D.MONTHS[m - 1])}`, ink: false, height: 'auto', month: m,
    prev: m > 1 ? `#/recuerdos/${pad2(m - 1)}` : null, next: m < 12 ? `#/recuerdos/${pad2(m + 1)}` : null,
    html: `<div class="p-pad">
      ${head('Galería de recuerdos', cap(D.MONTHS[m - 1]))}
      <div class="chips" style="margin-bottom:16px">${D.MONTHS_SHORT.map((x, i) => `<a class="chip ${i + 1 === m ? 'ready' : ''}" href="#/recuerdos/${pad2(i + 1)}">${x}</a>`).join('')}</div>
      <div class="quick">${newButton('memory', 'Recuerdo', { date: T() >= from && T() <= to ? T() : from })}</div>
      ${items.length ? `<div class="gallery big">${items.map((r) => `<button class="g-it" data-ed="${r.ed}:${r.id}">${r.src ? `<img src="${esc(r.src)}" alt="">` : '<div class="g-ph"></div>'}<b>${esc(r.title)}</b><span>${fmtDate(r.date)}</span>${r.note ? `<em>${esc(r.note)}</em>` : ''}</button>`).join('')}</div>` : '<p class="muted" style="margin-top:20px">Sin recuerdos este mes. También aparecen aquí los recuerdos de Familia y las experiencias vividas.</p>'}
    </div>`,
  };
}

export const VIEWS = {
  crecimiento, respuesta, emociones, familia, hogar, experiencias, visionboard, cuadernos, cuaderno, recuerdos,
};
