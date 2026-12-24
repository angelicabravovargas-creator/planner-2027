// Planner 2027 · Fase 3: fitness, finanzas, universidad, proyecto de título, carrera,
// emprendimientos, biblioteca y banco de aprendizajes.
import * as D from './dates.js';
import * as db from './db.js';
import {
  $, $$, esc, cap, pad2, nf, pct, todayReal, todayInPlanner, ICONS, clp, refresh, go, toast, formModal,
  progressBar, isOpenTask, saveNow, downloadDataUrl,
} from './core.js';
import { defineEntity, entityRows, entityRow, newButton, listOf, ENT } from './entities.js';
import { autoSync, AUTO_SOURCES } from './links.js';
import {
  TXN_KINDS, ACCOUNT_KINDS, DEFAULT_CATEGORIES, periodSummary, accountBalance, savingBalance, netWorth, budgetComparison,
} from './finance.js';
import { lineChart, columnChart, barList, bindCharts, SERIES } from './charts.js';
import { parseExercises, courseGrades } from './calc.js';

export { parseExercises, courseGrades };

const T = () => todayInPlanner();
const opts = (obj) => Object.entries(obj);
const list = (arr) => arr.map((x) => [x, x]);
const scale5 = [['', '—'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']];
const byDateDesc = (a, b) => (b.date || '').localeCompare(a.date || '');
const fmtDate = (d) => (d ? D.formatShort(d) : 'Sin fecha');
const kg = (v) => (v == null || v === '' ? '—' : `${nf(1).format(Number(v))} kg`);
const num0 = (v) => nf(0).format(v);
const hm = (min) => (min >= 60 ? `${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ''}` : `${min || 0} min`);
const sumOf = (l, f) => l.reduce((s, r) => s + (Number(r[f]) || 0), 0);
const syncBoth = (key) => async (rec, prev) => { await autoSync(key, rec.date); if (prev && prev.date && prev.date !== rec.date) await autoSync(key, prev.date); };
const syncDel = (key) => async (prev) => autoSync(key, prev.date);
const head = (eyebrow, title, extra = '') => `<div class="eyebrow">${eyebrow}</div><h1 class="h-serif" style="font-size:68px;margin:10px 0 18px">${title}</h1>${extra}`;
const section = (label, body, action = '') => `<div class="sec"><div class="label">${label}${action ? `<span class="lbl-act">${action}</span>` : ''}</div>${body}</div>`;
const kpi = (items) => `<div class="sum-grid">${items.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>`;

// ======================= FITNESS =======================
const STAGES = ['Definición', 'Recomposición corporal', 'Volumen', 'Mantenimiento', 'Recuperación', 'Preparación de evento', 'Otra'];
const FAT_METHODS = { bioimpedancia: 'Medido: bioimpedancia', plicometria: 'Medido: plicometría', dexa: 'Medido: DEXA', estimado: 'Estimado (visual u otro)' };

defineEntity('fitstage', {
  singular: 'etapa', newTitle: 'Nueva etapa', title: 'Etapas fitness', back: ['Fitness', '#/fitness'],
  fields: [
    { key: 'name', label: 'Etapa', type: 'select', options: list(STAGES) },
    { key: 'start', label: 'Inicio', type: 'date', required: true }, { key: 'end', label: 'Término previsto', type: 'date' },
    { key: 'objective', label: 'Objetivo de la etapa', type: 'textarea', rows: 2 },
    { key: 'notes', label: 'Indicaciones de mi profesional (opcional)', type: 'textarea', rows: 3 },
  ],
  defaults: () => ({ start: T(), name: STAGES[0] }),
  row: (r) => ({ title: esc(r.name), sub: `${fmtDate(r.start)}${r.end ? ` → ${fmtDate(r.end)}` : ''}${r.objective ? ` · ${esc(r.objective)}` : ''}` }),
  sort: (a, b) => (b.start || '').localeCompare(a.start || ''),
});

defineEntity('bodymeas', {
  singular: 'medición', newTitle: 'Nueva medición', title: 'Mediciones corporales', back: ['Fitness', '#/fitness'],
  fields: [
    { key: 'date', label: 'Fecha', type: 'date', required: true },
    { key: 'weight', label: 'Peso (kg)', type: 'number', step: '0.1', min: 0 },
    { key: 'fat', label: 'Grasa corporal (%)', type: 'number', step: '0.1', min: 0, max: 70 },
    { key: 'fatMethod', label: 'Cómo se obtuvo el % de grasa', type: 'select', options: opts(FAT_METHODS) },
    { key: 'muscle', label: 'Masa muscular (kg, si la tienes)', type: 'number', step: '0.1', min: 0 },
    { key: 'waist', label: 'Cintura (cm)', type: 'number', step: '0.1' }, { key: 'hip', label: 'Cadera (cm)', type: 'number', step: '0.1' },
    { key: 'chest', label: 'Pecho (cm)', type: 'number', step: '0.1' }, { key: 'arm', label: 'Brazo (cm)', type: 'number', step: '0.1' },
    { key: 'thigh', label: 'Muslo (cm)', type: 'number', step: '0.1' }, { key: 'glute', label: 'Glúteo (cm)', type: 'number', step: '0.1' },
    { key: 'notes', label: 'Contexto (ciclo, sueño, retención…)', type: 'textarea', rows: 2 },
  ],
  defaults: () => ({ date: T(), fatMethod: 'bioimpedancia' }),
  row: (r) => ({ title: fmtDate(r.date), sub: [r.weight != null && r.weight !== '' ? kg(r.weight) : '', r.fat ? `${nf(1).format(r.fat)} % grasa (${r.fatMethod === 'estimado' ? 'estimado' : 'medido'})` : '', r.waist ? `cintura ${r.waist} cm` : ''].filter(Boolean).join(' · ') }),
  sort: byDateDesc,
});

defineEntity('progphoto', {
  singular: 'foto de progreso', newTitle: 'Nueva foto de progreso', title: 'Fotos de progreso', back: ['Fitness', '#/fitness'],
  fields: [
    { key: 'date', label: 'Fecha', type: 'date', required: true },
    { key: 'angle', label: 'Ángulo', type: 'select', options: list(['Frente', 'Perfil', 'Espalda', 'Otro']) },
    { key: 'image', label: 'Foto', type: 'image', required: true },
    { key: 'note', label: 'Nota', type: 'textarea', rows: 2 },
  ],
  defaults: () => ({ date: T(), angle: 'Frente' }),
  row: (r) => ({ title: `${fmtDate(r.date)} · ${esc(r.angle)}`, sub: esc(r.note || ''), img: r.image }),
  sort: byDateDesc,
});

defineEntity('workout', {
  singular: 'entrenamiento', newTitle: 'Nuevo entrenamiento', title: 'Entrenamientos', back: ['Fitness', '#/fitness'],
  fields: [
    { key: 'date', label: 'Fecha', type: 'date', required: true },
    { key: 'kind', label: 'Tipo', type: 'select', options: list(['Fuerza', 'Hipertrofia', 'Funcional', 'Movilidad', 'Clase grupal', 'Deporte', 'Otro']) },
    { key: 'focus', label: 'Rutina o grupo muscular', placeholder: 'Tren inferior, empuje…' },
    { key: 'duration', label: 'Duración (min)', type: 'number', min: 0 },
    { key: 'exercises', label: 'Ejercicios', type: 'textarea', rows: 6, placeholder: 'Sentadilla; 4; 10; 60\nHip thrust; 4; 12; 80', help: 'Una línea por ejercicio: nombre; series; repeticiones; kg. Con esto se calculan tus mejores marcas.' },
    { key: 'feeling', label: 'Cómo me sentí', type: 'select', options: list(['', 'Con mucha energía', 'Bien', 'Normal', 'Cansada', 'Con molestias']) },
    { key: 'notes', label: 'Notas', type: 'textarea', rows: 2 },
  ],
  defaults: () => ({ date: T(), kind: 'Fuerza' }),
  row: (r) => ({ title: `${fmtDate(r.date)} · ${esc(r.kind)}${r.focus ? ` · ${esc(r.focus)}` : ''}`, sub: [r.duration ? `${r.duration} min` : '', `${parseExercises(r.exercises).length} ejercicios`, esc(r.feeling || '')].filter(Boolean).join(' · ') }),
  sort: byDateDesc, afterSave: syncBoth('workout'), afterDelete: syncDel('workout'),
});

defineEntity('cardio', {
  singular: 'sesión de cardio', newTitle: 'Nueva sesión de cardio', title: 'Cardio', back: ['Fitness', '#/fitness'],
  fields: [
    { key: 'date', label: 'Fecha', type: 'date', required: true },
    { key: 'kind', label: 'Tipo', type: 'select', options: list(['Caminata', 'Trote', 'Bicicleta', 'Elíptica', 'Escaladora', 'HIIT', 'Natación', 'Baile', 'Otro']) },
    { key: 'minutes', label: 'Minutos', type: 'number', min: 0, required: true },
    { key: 'km', label: 'Distancia (km)', type: 'number', step: '0.01', min: 0 },
    { key: 'intensity', label: 'Intensidad', type: 'select', options: list(['Baja', 'Moderada', 'Alta']) },
    { key: 'hr', label: 'Frecuencia cardíaca media', type: 'number', min: 0 },
    { key: 'notes', label: 'Notas', type: 'textarea', rows: 2 },
  ],
  defaults: () => ({ date: T(), kind: 'Caminata', intensity: 'Moderada' }),
  row: (r) => ({ title: `${fmtDate(r.date)} · ${esc(r.kind)}`, sub: [`${r.minutes || 0} min`, r.km ? `${nf(2).format(r.km)} km` : '', esc(r.intensity || '')].filter(Boolean).join(' · ') }),
  sort: byDateDesc, afterSave: syncBoth('cardio'), afterDelete: syncDel('cardio'),
});

defineEntity('nutrition', {
  singular: 'registro de nutrición', newTitle: 'Registro de nutrición', title: 'Nutrición', back: ['Fitness', '#/fitness'],
  intro: 'Registro descriptivo de tu plan. El planner no calcula dietas ni da indicaciones nutricionales.',
  fields: [
    { key: 'date', label: 'Fecha', type: 'date', required: true },
    { key: 'plan', label: '¿Seguí mi plan de alimentación?', type: 'select', options: [['si', 'Sí'], ['parcial', 'En parte'], ['no', 'No'], ['sinplan', 'No tengo plan']] },
    { key: 'protein', label: 'Proteína (g, opcional)', type: 'number', min: 0 },
    { key: 'water', label: 'Agua (ml)', type: 'number', min: 0, step: 50 },
    { key: 'meals', label: 'Comidas del día', type: 'textarea', rows: 4 },
    { key: 'hunger', label: 'Hambre (1 a 5)', type: 'select', options: scale5 },
    { key: 'digestion', label: 'Digestión', type: 'select', options: list(['', 'Bien', 'Regular', 'Molestias']) },
    { key: 'notes', label: 'Notas', type: 'textarea', rows: 2 },
  ],
  defaults: () => ({ date: T(), plan: 'si' }),
  row: (r) => ({ title: fmtDate(r.date), sub: [{ si: 'Plan cumplido', parcial: 'Plan en parte', no: 'Plan no cumplido', sinplan: 'Sin plan' }[r.plan], r.water ? `${num0(r.water)} ml de agua` : '', r.protein ? `${r.protein} g proteína` : ''].filter(Boolean).join(' · ') }),
  sort: byDateDesc, afterSave: syncBoth('nutrition'), afterDelete: syncDel('nutrition'),
});

defineEntity('checkin', {
  singular: 'check-in semanal', newTitle: 'Nuevo check-in semanal', title: 'Check-ins semanales', back: ['Fitness', '#/fitness'],
  fields: [
    { key: 'date', label: 'Semana del (lunes)', type: 'date', required: true },
    { key: 'energy', label: 'Energía (1 a 5)', type: 'select', options: scale5 },
    { key: 'sleep', label: 'Calidad del sueño (1 a 5)', type: 'select', options: scale5 },
    { key: 'hunger', label: 'Hambre (1 a 5)', type: 'select', options: scale5 },
    { key: 'stress', label: 'Estrés (1 a 5)', type: 'select', options: scale5 },
    { key: 'digestion', label: 'Digestión', placeholder: 'Bien, hinchazón, molestias…' },
    { key: 'cycle', label: 'Ciclo menstrual (opcional)', placeholder: 'Fase o día, si quieres registrarlo' },
    { key: 'wins', label: 'Logros de la semana', type: 'textarea', rows: 3 },
    { key: 'hard', label: 'Qué me costó', type: 'textarea', rows: 3 },
    { key: 'questions', label: 'Preguntas para mi coach o nutricionista', type: 'textarea', rows: 3 },
  ],
  defaults: () => ({ date: D.weekStart(T()) }),
  fromForm: (out) => ({ ...out, date: out.date ? D.weekStart(out.date) : out.date }),
  row: (r) => ({ title: `Semana del ${fmtDate(r.date)}`, sub: [r.energy ? `energía ${r.energy}/5` : '', r.sleep ? `sueño ${r.sleep}/5` : ''].filter(Boolean).join(' · '), side: `<a class="link" href="#/imprimir/checkin/${r.id}">Imprimir / PDF</a>` }),
  sort: byDateDesc,
});

// Resumen automático de una semana para el check-in (lo calculado, sin inventar).
export async function weekFitness(mon) {
  const sun = D.addDays(mon, 6);
  const [meas, works, cardio, nut] = await Promise.all([listOf('bodymeas'), listOf('workout'), listOf('cardio'), listOf('nutrition')]);
  const inW = (r) => r.date >= mon && r.date <= sun;
  const w = meas.filter((m) => inW(m) && m.weight != null && m.weight !== '');
  const n = nut.filter(inW).filter((x) => x.plan !== 'sinplan');
  return {
    weightAvg: w.length ? sumOf(w, 'weight') / w.length : null, weightN: w.length,
    workouts: works.filter(inW).length, cardioMin: sumOf(cardio.filter(inW), 'minutes'),
    nutritionDays: n.filter((x) => x.plan === 'si').length, nutritionN: n.length,
  };
}

function rolling(points, days = 7) {
  // Promedio de las mediciones de los últimos 7 días (incluida la del día).
  return points.map((p) => {
    const from = D.addDays(p.date, -(days - 1));
    const win = points.filter((q) => q.date >= from && q.date <= p.date);
    return win.reduce((s, q) => s + q.v, 0) / win.length;
  });
}

async function fitness() {
  const [stages, meas, photos, works, cardio, nut, checks] = await Promise.all(['fitstage', 'bodymeas', 'progphoto', 'workout', 'cardio', 'nutrition', 'checkin'].map(listOf));
  const today = T();
  const stage = stages.filter((s) => s.start <= today && (!s.end || s.end >= today)).sort((a, b) => b.start.localeCompare(a.start))[0];
  const pts = meas.filter((m) => m.weight != null && m.weight !== '' && m.date).sort((a, b) => a.date.localeCompare(b.date)).map((m) => ({ date: m.date, v: Number(m.weight) }));
  const last = pts[pts.length - 1];
  const chart = lineChart({
    labels: pts.map((p) => D.formatShort(p.date)),
    series: pts.length >= 3 ? [{ name: 'Peso registrado', values: pts.map((p) => p.v) }, { name: 'Promedio de 7 días', values: rolling(pts) }] : [{ name: 'Peso registrado', values: pts.map((p) => p.v) }],
    fmt: (v) => `${nf(1).format(v)} kg`, empty: 'Registra tu primera medición para ver la evolución.',
    note: 'Una variación aislada refleja agua, digestión, sodio o la fase del ciclo, no un cambio de grasa. Observa la tendencia de varias semanas.',
  });
  const mon = D.weekStart(today);
  const wk = await weekFitness(mon);
  const [ms, me] = D.monthRange(D.YEAR, D.parseId(today).m);
  const inM = (r) => r.date >= ms && r.date <= me;
  // Mejores marcas por ejercicio (mayor peso registrado).
  const prs = {};
  for (const w of works) for (const e of parseExercises(w.exercises)) {
    if (e.kg == null) continue;
    const k = e.name.toLowerCase();
    if (!prs[k] || e.kg > prs[k].kg) prs[k] = { name: e.name, kg: e.kg, reps: e.reps, date: w.date };
  }
  const prRows = Object.values(prs).sort((a, b) => a.name.localeCompare(b.name));
  const photoOpts = photos.slice().sort((a, b) => a.date.localeCompare(b.date)).map((p) => `<option value="${p.id}">${esc(`${D.formatShort(p.date)} · ${p.angle}`)}</option>`).join('');
  const tbl = meas.slice().sort(byDateDesc).slice(0, 8);
  return {
    title: 'Fitness', ink: false, height: 'auto',
    html: `<div class="p-pad">
      ${head('Fitness y evolución corporal', 'Mi cuerpo, con datos')}
      <div class="quick">${newButton('workout', 'Entrenamiento')}${newButton('cardio', 'Cardio', null, '')}${newButton('bodymeas', 'Medición', null, '')}${newButton('progphoto', 'Foto', null, '')}${newButton('nutrition', 'Nutrición', null, '')}${newButton('checkin', 'Check-in', null, '')}</div>
      <div class="ind-grid" style="margin-top:22px">
        <div class="card"><div class="label">Etapa actual</div>${stage ? `<div class="big-num" style="font-size:40px">${esc(stage.name)}</div><div class="muted">Desde ${fmtDate(stage.start)}${stage.end ? ` hasta ${fmtDate(stage.end)}` : ''}</div>${stage.objective ? `<p class="serif-q">${esc(stage.objective)}</p>` : ''}` : '<p class="muted">Sin etapa definida.</p>'}
          <div class="quick" style="margin-top:10px">${newButton('fitstage', 'Nueva etapa', null, '')}<a class="btn small" href="#/lista/fitstage">Historial</a></div></div>
        <div class="card"><div class="label">Esta semana</div>
          <div class="wr"><span>Entrenamientos</span><b>${wk.workouts}</b></div><div class="wr"><span>Cardio</span><b>${hm(wk.cardioMin)}</b></div>
          <div class="wr"><span>Peso promedio</span><b>${wk.weightN ? `${kg(wk.weightAvg)} (${wk.weightN} reg.)` : 'sin registros'}</b></div>
          <div class="wr"><span>Plan de alimentación cumplido</span><b>${wk.nutritionN ? `${wk.nutritionDays} de ${wk.nutritionN} días registrados` : 'sin registros'}</b></div>
          <div class="wr"><span>Entrenamientos del mes</span><b>${works.filter(inM).length}</b></div></div>
      </div>
      ${section('Evolución del peso', `${last ? `<p class="muted">Último registro: <b>${kg(last.v)}</b> el ${fmtDate(last.date)}.</p>` : ''}${chart}`)}
      ${section('Mediciones', tbl.length ? `<table class="mini-table"><thead><tr><th>Fecha</th><th>Peso</th><th>% grasa</th><th>Cintura</th><th>Cadera</th><th></th></tr></thead><tbody>${tbl.map((m) => `<tr><td>${fmtDate(m.date)}</td><td>${kg(m.weight)}</td><td>${m.fat ? `${nf(1).format(m.fat)} % <small class="muted">${m.fatMethod === 'estimado' ? 'estimado' : 'medido'}</small>` : '—'}</td><td>${m.waist || '—'}</td><td>${m.hip || '—'}</td><td><button class="ibtn" data-ed="bodymeas:${m.id}" aria-label="Editar">${ICONS.edit}</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Sin mediciones.</p>', '<a class="link" href="#/lista/bodymeas">Ver todas</a>')}
      ${section('Comparar fotos', photos.length ? `<div class="cmp"><div><select class="sel" id="ph-a">${photoOpts}</select><img id="ph-ia" alt=""></div><div><select class="sel" id="ph-b">${photoOpts}</select><img id="ph-ib" alt=""></div></div>` : '<p class="muted">Agrega fotos de progreso para compararlas lado a lado.</p>', '<a class="link" href="#/lista/progphoto">Galería</a>')}
      ${section('Entrenamientos recientes', entityRows('workout', works, { limit: 5, empty: 'Sin entrenamientos.' }), '<a class="link" href="#/lista/workout">Todos</a>')}
      ${section('Mejores marcas', prRows.length ? `<table class="mini-table"><thead><tr><th>Ejercicio</th><th>Peso</th><th>Reps</th><th>Fecha</th></tr></thead><tbody>${prRows.map((p) => `<tr><td>${esc(p.name)}</td><td>${kg(p.kg)}</td><td>${p.reps ?? '—'}</td><td>${fmtDate(p.date)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Se calculan con los ejercicios que registres con su peso.</p>')}
      ${section('Cardio reciente', entityRows('cardio', cardio, { limit: 5, empty: 'Sin sesiones de cardio.' }), '<a class="link" href="#/lista/cardio">Todo</a>')}
      ${section('Nutrición', entityRows('nutrition', nut, { limit: 4, empty: 'Sin registros.' }), '<a class="link" href="#/lista/nutrition">Todo</a>')}
      ${section('Check-ins semanales', entityRows('checkin', checks, { limit: 4, empty: 'Sin check-ins.' }), '<a class="link" href="#/lista/checkin">Todos</a>')}
    </div>`,
    after: (sheet) => {
      bindCharts(sheet);
      const a = $('#ph-a', sheet), b = $('#ph-b', sheet);
      if (!a) return;
      const show = () => {
        for (const [sel, img] of [[a, '#ph-ia'], [b, '#ph-ib']]) {
          const p = photos.find((x) => x.id === sel.value);
          $(img, sheet).src = p ? p.image : '';
        }
      };
      const sorted = photos.slice().sort((x, y) => x.date.localeCompare(y.date));
      a.value = sorted[0].id;
      b.value = sorted[sorted.length - 1].id;
      a.addEventListener('change', show);
      b.addEventListener('change', show);
      show();
    },
  };
}

// ======================= FINANZAS =======================
async function finCategories() {
  const c = await db.getMeta('fin:cats');
  return { gasto: c?.gasto?.length ? c.gasto : DEFAULT_CATEGORIES.gasto, ingreso: c?.ingreso?.length ? c.ingreso : DEFAULT_CATEGORIES.ingreso };
}

defineEntity('account', {
  singular: 'cuenta', newTitle: 'Nueva cuenta', title: 'Cuentas', back: ['Finanzas', '#/finanzas'],
  fields: [
    { key: 'name', label: 'Nombre', required: true, placeholder: 'Cuenta corriente, tarjeta…' },
    { key: 'kind', label: 'Tipo', type: 'select', options: opts(ACCOUNT_KINDS) },
    { key: 'initial', label: 'Saldo inicial (en tarjetas, la deuda con signo menos)', type: 'money' },
    { key: 'initialDate', label: 'Fecha del saldo inicial', type: 'date', help: 'Los movimientos anteriores a esta fecha no se suman (ya están en el saldo).' },
    { key: 'notes', label: 'Notas', type: 'textarea', rows: 2 },
  ],
  defaults: () => ({ kind: 'corriente', initial: 0, initialDate: `${D.YEAR}-01-01` }),
  row: (r) => ({ title: esc(r.name), sub: esc(ACCOUNT_KINDS[r.kind] || '') }),
});

defineEntity('saving', {
  singular: 'meta de ahorro', newTitle: 'Nueva meta de ahorro', title: 'Metas de ahorro', back: ['Finanzas', '#/finanzas'],
  fields: async () => {
    const accs = await listOf('account');
    return [
      { key: 'name', label: 'Nombre', required: true, placeholder: 'Fondo de emergencia, viaje…' },
      { key: 'target', label: 'Monto objetivo', type: 'money' },
      { key: 'initial', label: 'Monto ya ahorrado al comenzar', type: 'money' },
      { key: 'due', label: 'Fecha objetivo', type: 'date' },
      { key: 'accountId', label: 'Dónde está este dinero', type: 'select', options: [['', 'Apartado (no está en una cuenta registrada)'], ...accs.map((a) => [a.id, a.name])], help: 'Si está en una cuenta registrada, los aportes se mueven a esa cuenta.' },
      { key: 'notes', label: 'Notas', type: 'textarea', rows: 2 },
    ];
  },
  defaults: () => ({ initial: 0 }),
  row: (r) => ({ title: esc(r.name), sub: r.target ? `Objetivo ${clp(r.target)}${r.due ? ` · ${fmtDate(r.due)}` : ''}` : '' }),
});

defineEntity('txn', {
  singular: 'movimiento', newTitle: 'Nuevo movimiento', title: 'Movimientos', back: ['Finanzas', '#/finanzas'],
  fields: async () => {
    const [cats, accs, savs, vens] = await Promise.all([finCategories(), listOf('account'), listOf('saving'), listOf('venture')]);
    const accOpts = [['', 'Sin cuenta'], ...accs.map((a) => [a.id, a.name])];
    return [
      { key: 'kind', label: 'Tipo', type: 'select', options: opts(TXN_KINDS) },
      { key: 'date', label: 'Fecha', type: 'date', required: true },
      { key: 'amount', label: 'Monto', type: 'money', required: true },
      { key: 'catGasto', label: 'Categoría', type: 'select', options: list(cats.gasto), when: ['kind', ['gasto']] },
      { key: 'catIngreso', label: 'Categoría', type: 'select', options: list(cats.ingreso), when: ['kind', ['ingreso']] },
      { key: 'description', label: 'Descripción', placeholder: 'Opcional' },
      { key: 'accountId', label: 'Cuenta (de dónde sale o a dónde entra)', type: 'select', options: accOpts },
      { key: 'toAccountId', label: 'Cuenta de destino', type: 'select', options: accOpts, when: ['kind', ['transferencia', 'pago_tarjeta']] },
      { key: 'savingId', label: 'Meta de ahorro', type: 'select', options: [['', '—'], ...savs.map((s) => [s.id, s.name])], when: ['kind', ['ahorro', 'retiro']] },
      { key: 'projectId', label: 'Proyecto o emprendimiento', type: 'select', options: [['', 'Ninguno'], ...vens.map((v) => [v.id, v.name])], when: ['kind', ['gasto', 'ingreso']] },
      { key: 'notes', label: 'Notas', type: 'textarea', rows: 2 },
    ];
  },
  defaults: () => ({ kind: 'gasto', date: T() }),
  fromForm: (out) => {
    const r = { ...out, amount: Math.abs(Number(out.amount) || 0) };
    r.category = r.kind === 'gasto' ? r.catGasto : r.kind === 'ingreso' ? r.catIngreso : '';
    if (!['transferencia', 'pago_tarjeta'].includes(r.kind)) r.toAccountId = '';
    if (!['ahorro', 'retiro'].includes(r.kind)) r.savingId = '';
    return r;
  },
  row: (r) => ({
    title: `${r.kind === 'ingreso' ? '+' : r.kind === 'gasto' ? '−' : '↔'} ${clp(r.amount)} · ${esc(r.description || r.category || TXN_KINDS[r.kind])}`,
    sub: `${fmtDate(r.date)} · ${esc(TXN_KINDS[r.kind])}${r.category ? ` · ${esc(r.category)}` : ''}`,
  }),
  sort: byDateDesc,
  afterSave: async (rec, prev) => {
    for (const d of new Set([rec.date, prev?.date].filter(Boolean))) { await autoSync('expense', d); await autoSync('saving', d); }
  },
  afterDelete: async (prev) => { await autoSync('expense', prev.date); await autoSync('saving', prev.date); },
});

const FIN_PROMPTS = ['¿En qué gasté más de lo planificado y por qué?', '¿Qué gasto me dio más bienestar?', '¿Qué compra podría haber evitado?', '¿Qué decisión financiera me enorgullece?', '¿Qué ajustaré el próximo mes?'];

async function finanzas({ m }) {
  const [txns, accs, savs, cats, budget] = await Promise.all([listOf('txn'), listOf('account'), listOf('saving'), finCategories(), db.getMeta(`budget:${D.YEAR}-${pad2(m)}`, {})]);
  const [from, to] = D.monthRange(D.YEAR, m);
  const s = periodSummary(txns, from, to);
  const cmp = budgetComparison(budget || {}, s.porCategoria);
  const planTotal = Object.values(budget || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  const today = todayReal();
  const months = Array.from({ length: 12 }, (_, i) => i + 1);
  const monthly = months.map((mm) => periodSummary(txns, ...D.monthRange(D.YEAR, mm)));
  const lastIdx = Math.max(m, ...monthly.map((x, i) => (x.count ? i + 1 : 0)));
  const shownMonths = months.slice(0, Math.max(1, lastIdx));
  const nw = netWorth(accs, savs, txns, to);
  const monthTx = txns.filter((t) => t.date >= from && t.date <= to);
  return {
    title: `Finanzas · ${cap(D.MONTHS[m - 1])}`, pageId: `fincierre:${D.YEAR}-${pad2(m)}`, ink: false, height: 'auto', month: m,
    prev: m > 1 ? `#/finanzas/${pad2(m - 1)}` : null, next: m < 12 ? `#/finanzas/${pad2(m + 1)}` : null,
    html: `<div class="p-pad">
      ${head(`Finanzas · ${D.YEAR}`, cap(D.MONTHS[m - 1]))}
      <div class="quick">${newButton('txn', 'Movimiento', { date: from <= today && today <= to ? today : from })}<button class="btn small" id="fin-budget">Presupuesto del mes</button><button class="btn small" id="fin-copy">Copiar presupuesto anterior</button><button class="btn small" id="fin-cats">Categorías</button></div>
      <div style="margin-top:22px">${kpi([[clp(s.ingresos), 'Ingresos'], [clp(s.gastos), 'Gastos'], [clp(s.balance), 'Balance (ingresos − gastos)'], [s.tasaAhorro == null ? clp(s.ahorroNeto) : `${clp(s.ahorroNeto)}`, `Ahorro neto${s.tasaAhorro != null ? ` · ${pct(s.tasaAhorro, 1)} de los ingresos` : ''}`]])}</div>
      <p class="muted small-note">Las transferencias entre tus cuentas, los pagos de tarjeta y los aportes a ahorro no se cuentan como ingresos ni gastos. ${s.count} movimientos en el mes.</p>
      ${section('Presupuesto vs real', `${planTotal ? `<div class="wr"><span>Gastado del presupuesto total</span><b>${clp(s.gastos)} de ${clp(planTotal)} · ${pct((s.gastos / planTotal) * 100)}</b></div>${progressBar((s.gastos / planTotal) * 100)}` : '<p class="muted">Define un presupuesto para comparar. Sin presupuesto, se muestra solo lo gastado.</p>'}
        ${barList(cmp.map((c) => ({ label: c.category, value: c.real, plan: c.plan })), { fmt: clp, empty: 'Sin gastos este mes.' })}
        ${planTotal ? '<p class="muted small-note">La marca vertical indica el monto presupuestado de cada categoría.</p>' : ''}`)}
      ${section('Ingresos y gastos por mes', columnChart({ labels: shownMonths.map((mm) => D.MONTHS_SHORT[mm - 1]), series: [{ name: 'Ingresos', values: shownMonths.map((mm) => monthly[mm - 1].ingresos) }, { name: 'Gastos', values: shownMonths.map((mm) => monthly[mm - 1].gastos) }], fmt: clp, empty: 'Aún no hay movimientos.' }))}
      ${section('Cuentas y patrimonio', `${accs.length ? accs.map((a) => `<div class="ent-row"><button class="ent-main" data-ed="account:${a.id}"><b>${esc(a.name)}</b><span class="desc">${esc(ACCOUNT_KINDS[a.kind] || '')}</span></button><span class="ent-side">${clp(accountBalance(a, txns, savs, to))}</span></div>`).join('') : '<p class="muted">Agrega tus cuentas para ver saldos y patrimonio.</p>'}
        <div class="wr" style="margin-top:12px"><span>Patrimonio al cierre del mes (cuentas + ahorros apartados)</span><b>${clp(nw.total)}</b></div>
        ${nw.deudas ? `<div class="wr"><span>Deuda en tarjetas</span><b>${clp(-nw.deudas)}</b></div>` : ''}`, newButton('account', 'Cuenta', null, ''))}
      ${section('Metas de ahorro', savs.length ? savs.map((x) => { const v = savingBalance(x, txns); const p = x.target ? (v / x.target) * 100 : null; return `<div class="goal-line-b"><button class="ent-main" data-ed="saving:${x.id}"><b>${esc(x.name)}</b><span class="desc">${clp(v)}${x.target ? ` de ${clp(x.target)}` : ''}${x.due ? ` · ${fmtDate(x.due)}` : ''}</span></button><b>${pct(p)}</b></div>${progressBar(p)}`; }).join('') : '<p class="muted">Sin metas de ahorro.</p>', newButton('saving', 'Meta de ahorro', null, ''))}
      ${section('Gastos menores a $5.000', `<p>${s.hormigaN ? `${s.hormigaN} gastos pequeños suman <b>${clp(s.hormiga)}</b> este mes.` : 'Sin gastos pequeños registrados.'}</p>`)}
      ${section('Movimientos del mes', entityRows('txn', monthTx, { empty: 'Sin movimientos.' }))}
      ${section('Cierre financiero del mes', `<div class="v-grid">${FIN_PROMPTS.map((p, i) => `<div class="block"><div class="label">${esc(p)}</div><textarea class="lined" data-field="q${i + 1}" style="height:80px"></textarea></div>`).join('')}</div>`)}
    </div>`,
    after: (sheet) => {
      bindCharts(sheet);
      $('#fin-budget', sheet).addEventListener('click', async () => {
        const res = await formModal({ title: `Presupuesto de ${D.MONTHS[m - 1]}`, fields: cats.gasto.map((c, i) => ({ key: `c${i}`, label: c, type: 'money' })), values: Object.fromEntries(cats.gasto.map((c, i) => [`c${i}`, budget?.[c] ?? null])) });
        if (!res) return;
        const out = {};
        cats.gasto.forEach((c, i) => { if (res[`c${i}`]) out[c] = res[`c${i}`]; });
        await db.setMeta(`budget:${D.YEAR}-${pad2(m)}`, out);
        toast('Presupuesto guardado');
        refresh();
      });
      $('#fin-copy', sheet).addEventListener('click', async () => {
        if (m === 1) { toast('Enero no tiene mes anterior en este planner.'); return; }
        const prev = await db.getMeta(`budget:${D.YEAR}-${pad2(m - 1)}`);
        if (!prev || !Object.keys(prev).length) { toast('El mes anterior no tiene presupuesto.'); return; }
        await db.setMeta(`budget:${D.YEAR}-${pad2(m)}`, prev);
        toast('Presupuesto copiado');
        refresh();
      });
      $('#fin-cats', sheet).addEventListener('click', async () => {
        const res = await formModal({ title: 'Categorías', fields: [{ key: 'gasto', label: 'Categorías de gasto (una por línea)', type: 'textarea', rows: 10 }, { key: 'ingreso', label: 'Categorías de ingreso (una por línea)', type: 'textarea', rows: 5 }], values: { gasto: cats.gasto.join('\n'), ingreso: cats.ingreso.join('\n') } });
        if (!res) return;
        const split = (t) => [...new Set(t.split('\n').map((x) => x.trim()).filter(Boolean))];
        await db.setMeta('fin:cats', { gasto: split(res.gasto), ingreso: split(res.ingreso) });
        toast('Categorías guardadas. Los movimientos anteriores conservan su categoría.');
        refresh();
      });
    },
  };
}

// ======================= UNIVERSIDAD =======================
defineEntity('course', {
  singular: 'asignatura', newTitle: 'Nueva asignatura', title: 'Asignaturas', back: ['Universidad', '#/universidad'],
  fields: [
    { key: 'name', label: 'Nombre', required: true }, { key: 'code', label: 'Código' },
    { key: 'term', label: 'Semestre o período', placeholder: '2027-1' }, { key: 'teacher', label: 'Docente' },
    { key: 'schedule', label: 'Horario', placeholder: 'Lunes 19:00–21:00' }, { key: 'room', label: 'Sala o enlace' },
    { key: 'pass', label: 'Nota de aprobación', type: 'number', step: '0.1', min: 1, max: 7 },
    { key: 'status', label: 'Estado', type: 'select', options: [['cursando', 'Cursando'], ['aprobada', 'Aprobada'], ['reprobada', 'Reprobada'], ['retirada', 'Retirada']] },
    { key: 'notes', label: 'Notas', type: 'textarea', rows: 2 },
  ],
  defaults: () => ({ pass: 4, status: 'cursando' }),
  row: (r) => ({ title: esc(r.name), sub: [r.code, r.term, r.teacher].filter(Boolean).map(esc).join(' · ') }),
});

const courseOptions = async () => [['', '—'], ...(await listOf('course')).map((c) => [c.id, c.name])];

defineEntity('uclass', {
  singular: 'clase', newTitle: 'Nueva clase', title: 'Clases', back: ['Universidad', '#/universidad'],
  fields: async () => [
    { key: 'courseId', label: 'Asignatura', type: 'select', options: await courseOptions(), required: true },
    { key: 'date', label: 'Fecha', type: 'date', required: true },
    { key: 'topic', label: 'Tema' },
    { key: 'status', label: 'Estado', type: 'select', options: [['pendiente', 'Pendiente de ver'], ['asistida', 'Asistí'], ['vista', 'Vista grabada'], ['ausente', 'No asistí']] },
    { key: 'notes', label: 'Apuntes breves', type: 'textarea', rows: 3 },
  ],
  defaults: () => ({ date: T(), status: 'pendiente' }),
  row: (r) => ({ title: `${fmtDate(r.date)} · ${esc(r.topic || 'Clase')}`, sub: esc({ pendiente: 'Pendiente de ver', asistida: 'Asistí', vista: 'Vista grabada', ausente: 'No asistí' }[r.status]) }),
  sort: byDateDesc, afterSave: syncBoth('class'), afterDelete: syncDel('class'),
});

defineEntity('evaluation', {
  singular: 'evaluación', newTitle: 'Nueva evaluación', title: 'Evaluaciones', back: ['Universidad', '#/universidad'],
  fields: async () => [
    { key: 'courseId', label: 'Asignatura', type: 'select', options: await courseOptions(), required: true },
    { key: 'name', label: 'Nombre', required: true, placeholder: 'Prueba 1, informe…' },
    { key: 'kind', label: 'Tipo', type: 'select', options: list(['Prueba', 'Control', 'Trabajo', 'Informe', 'Presentación', 'Examen', 'Otro']) },
    { key: 'date', label: 'Fecha', type: 'date' }, { key: 'time', label: 'Hora', type: 'time' },
    { key: 'weight', label: 'Ponderación (%)', type: 'number', min: 0, max: 100, step: 'any' },
    { key: 'grade', label: 'Nota obtenida (1,0 a 7,0)', type: 'number', min: 1, max: 7, step: '0.1' },
    { key: 'notes', label: 'Contenidos o notas', type: 'textarea', rows: 2 },
  ],
  defaults: () => ({ kind: 'Prueba' }),
  row: (r) => ({ title: esc(r.name), sub: `${r.date ? fmtDate(r.date) : 'Sin fecha'}${r.weight ? ` · ${nf(0).format(r.weight)} %` : ''}`, side: r.grade ? `<b class="grade">${nf(1).format(r.grade)}</b>` : '<span class="muted">pendiente</span>' }),
  sort: (a, b) => (a.date || '9999').localeCompare(b.date || '9999'),
});

defineEntity('study', {
  singular: 'sesión de estudio', newTitle: 'Nueva sesión de estudio', title: 'Sesiones de estudio', back: ['Universidad', '#/universidad'],
  fields: async () => [
    { key: 'courseId', label: 'Asignatura', type: 'select', options: await courseOptions() },
    { key: 'date', label: 'Fecha', type: 'date', required: true },
    { key: 'minutes', label: 'Minutos', type: 'number', min: 1, required: true },
    { key: 'topic', label: 'Tema' },
    { key: 'method', label: 'Técnica', type: 'select', options: list(['', 'Lectura', 'Resúmenes', 'Ejercicios', 'Pomodoro', 'Repaso activo', 'Grupo de estudio', 'Otra']) },
    { key: 'notes', label: 'Notas', type: 'textarea', rows: 2 },
  ],
  defaults: () => ({ date: T() }),
  row: (r) => ({ title: `${fmtDate(r.date)} · ${hm(r.minutes)}`, sub: esc(r.topic || '') }),
  sort: byDateDesc, afterSave: syncBoth('study'), afterDelete: syncDel('study'),
});

async function universidad() {
  const [courses, evals, classes, study] = await Promise.all(['course', 'evaluation', 'uclass', 'study'].map(listOf));
  const today = T();
  const soon = evals.filter((e) => e.date && e.date >= today && e.date <= D.addDays(today, 30)).sort((a, b) => a.date.localeCompare(b.date));
  const cname = Object.fromEntries(courses.map((c) => [c.id, c.name]));
  const mon = D.weekStart(today);
  const [ms, me] = D.monthRange(D.YEAR, D.parseId(today).m);
  const wMin = sumOf(study.filter((s) => s.date >= mon && s.date <= D.addDays(mon, 6)), 'minutes');
  const mMin = sumOf(study.filter((s) => s.date >= ms && s.date <= me), 'minutes');
  const pendingClasses = classes.filter((c) => c.status === 'pendiente' && c.date <= today);
  const notebooks = await db.listRecords('notebook');
  const card = (c) => {
    const ev = evals.filter((e) => e.courseId === c.id);
    const g = courseGrades(ev, Number(c.pass) || 4);
    const nb = notebooks.find((n) => n.courseId === c.id);
    const neededTxt = g.needed == null ? '' : g.needed > 7 ? 'Con las ponderaciones registradas la nota de aprobación no se alcanza: revisa ponderaciones o instancias de recuperación.' : g.needed <= 1 ? 'Aprobación asegurada con lo registrado.' : `Necesitas promedio ${nf(1).format(g.needed)} en lo pendiente para llegar a ${nf(1).format(Number(c.pass) || 4)}.`;
    const studied = sumOf(study.filter((s) => s.courseId === c.id), 'minutes');
    return `<div class="goal-card"><div class="goal-top"><div><div class="eyebrow">${esc([c.code, c.term].filter(Boolean).join(' · ') || 'Asignatura')}</div><h3>${esc(c.name)}</h3>
        <div class="desc">${esc([c.teacher, c.schedule, c.room].filter(Boolean).join(' · '))}</div></div>
        <div style="text-align:right"><div class="big-num" style="font-size:46px">${g.avg == null ? '—' : nf(1).format(g.avg)}</div><div class="muted small-note">${g.graded} de ${g.graded + g.pending} evaluaciones</div></div></div>
      ${neededTxt ? `<p class="small-note">${esc(neededTxt)}</p>` : ''}
      ${entityRows('evaluation', ev, { empty: 'Sin evaluaciones registradas.' })}
      <div class="muted small-note" style="margin:8px 0">Estudio acumulado: ${hm(studied)}</div>
      <div class="quick">${newButton('evaluation', 'Evaluación', { courseId: c.id }, '')}${newButton('uclass', 'Clase', { courseId: c.id }, '')}${newButton('study', 'Estudio', { courseId: c.id }, '')}
        <button class="btn small" data-nb-course="${c.id}">${nb ? 'Abrir cuaderno' : 'Crear cuaderno'}</button><button class="btn small" data-ed="course:${c.id}">Editar</button></div></div>`;
  };
  const active = courses.filter((c) => (c.status || 'cursando') === 'cursando');
  const others = courses.filter((c) => (c.status || 'cursando') !== 'cursando');
  const perCourse = courses.map((c) => ({ label: c.name, value: sumOf(study.filter((s) => s.courseId === c.id && s.date >= ms && s.date <= me), 'minutes') }));
  return {
    title: 'Universidad', ink: false, height: 'auto',
    html: `<div class="p-pad">
      ${head('Universidad', 'Estudios')}
      <div class="quick">${newButton('course', 'Asignatura')}${newButton('study', 'Sesión de estudio', null, '')}${newButton('uclass', 'Clase', null, '')}</div>
      <div style="margin-top:22px">${kpi([[hm(wMin), 'Estudio esta semana'], [hm(mMin), 'Estudio este mes'], [String(soon.length), 'Evaluaciones en 30 días'], [String(pendingClasses.length), 'Clases pendientes de ver']])}</div>
      ${section('Próximas evaluaciones', soon.length ? soon.map((e) => `<div class="ent-row"><button class="ent-main" data-ed="evaluation:${e.id}"><b>${esc(e.name)}</b><span class="desc">${esc(cname[e.courseId] || '')} · ${D.formatLong(e.date)}${e.time ? ` · ${esc(e.time)}` : ''}</span></button><span class="ent-side">${D.diffDays(today, e.date) === 0 ? 'Hoy' : `en ${D.diffDays(today, e.date)} días`}</span></div>`).join('') : '<p class="muted">Sin evaluaciones en los próximos 30 días.</p>')}
      ${section('Asignaturas en curso', active.map(card).join('') || '<p class="muted">Agrega tus asignaturas para registrar clases, evaluaciones y estudio.</p>')}
      ${section('Estudio por asignatura este mes', barList(perCourse, { fmt: hm, empty: 'Sin sesiones de estudio este mes.' }))}
      ${pendingClasses.length ? section('Clases pendientes de ver', entityRows('uclass', pendingClasses)) : ''}
      ${others.length ? section('Asignaturas cerradas', entityRows('course', others)) : ''}
      <div class="m-links"><a class="link" href="#/lista/uclass">Todas las clases</a> · <a class="link" href="#/lista/study">Todas las sesiones de estudio</a> · <a class="link" href="#/tesis">Proyecto de título</a></div>
    </div>`,
    after: (sheet) => {
      for (const b of $$('[data-nb-course]', sheet)) {
        b.addEventListener('click', async () => {
          const c = courses.find((x) => x.id === b.dataset.nbCourse);
          let nb = notebooks.find((n) => n.courseId === c.id);
          if (!nb) nb = await saveNow({ id: db.newId('nb'), type: 'notebook', title: c.name, paper: 'rayado', courseId: c.id, pages: 1, favorite: false, cover: '#EBD4CC', deleted: false });
          go(`#/cuaderno/${nb.id}/1`);
        });
      }
    },
  };
}

// ======================= PROYECTO DE TÍTULO =======================
const CH_STATUS = { noiniciado: 'No iniciado', redaccion: 'En redacción', revision: 'En revisión', correccion: 'En corrección', terminado: 'Terminado' };
defineEntity('thchapter', {
  singular: 'capítulo', newTitle: 'Nuevo capítulo', title: 'Capítulos', back: ['Proyecto de título', '#/tesis'],
  fields: [
    { key: 'name', label: 'Capítulo', required: true }, { key: 'order', label: 'Orden', type: 'number', min: 0 },
    { key: 'status', label: 'Estado', type: 'select', options: opts(CH_STATUS) },
    { key: 'progress', label: 'Avance (%)', type: 'number', min: 0, max: 100 },
    { key: 'weight', label: 'Peso en el total', type: 'number', min: 0, step: 'any', help: 'Un capítulo con peso 2 cuenta el doble en el avance.' },
    { key: 'due', label: 'Entrega', type: 'date' }, { key: 'notes', label: 'Notas', type: 'textarea', rows: 2 },
  ],
  defaults: () => ({ status: 'noiniciado', progress: 0, weight: 1 }),
  row: (r) => ({ title: esc(r.name), sub: `${esc(CH_STATUS[r.status] || '')}${r.due ? ` · entrega ${fmtDate(r.due)}` : ''}`, side: `<b>${pct(Number(r.progress) || 0)}</b>` }),
  sort: (a, b) => (Number(a.order) || 0) - (Number(b.order) || 0),
});
defineEntity('thmilestone', {
  singular: 'hito', newTitle: 'Nuevo hito', title: 'Hitos', back: ['Proyecto de título', '#/tesis'],
  fields: [{ key: 'name', label: 'Hito', required: true }, { key: 'date', label: 'Fecha', type: 'date' }, { key: 'weight', label: 'Peso', type: 'number', min: 0, step: 'any' }, { key: 'done', label: 'Estado', type: 'bool', text: 'Cumplido' }, { key: 'notes', label: 'Notas', type: 'textarea', rows: 2 }],
  defaults: () => ({ weight: 1 }),
  row: (r) => ({ title: `${r.done ? '✓ ' : ''}${esc(r.name)}`, sub: r.date ? fmtDate(r.date) : 'Sin fecha' }),
  sort: (a, b) => (a.date || '9999').localeCompare(b.date || '9999'),
});
defineEntity('thmeeting', {
  singular: 'reunión', newTitle: 'Nueva reunión', title: 'Reuniones', back: ['Proyecto de título', '#/tesis'],
  fields: [{ key: 'date', label: 'Fecha', type: 'date', required: true }, { key: 'time', label: 'Hora', type: 'time' }, { key: 'with', label: 'Con', placeholder: 'Profesor guía…' }, { key: 'agenda', label: 'Temas a tratar', type: 'textarea', rows: 2 }, { key: 'agreements', label: 'Acuerdos', type: 'textarea', rows: 3 }, { key: 'next', label: 'Próximos pasos', type: 'textarea', rows: 2 }],
  defaults: () => ({ date: T() }),
  row: (r) => ({ title: `${fmtDate(r.date)}${r.with ? ` · ${esc(r.with)}` : ''}`, sub: esc((r.agreements || r.agenda || '').split('\n')[0]) }),
  sort: byDateDesc,
});
defineEntity('thcorr', {
  singular: 'corrección', newTitle: 'Nueva corrección', title: 'Correcciones', back: ['Proyecto de título', '#/tesis'],
  fields: async () => [
    { key: 'description', label: 'Corrección', type: 'textarea', rows: 3, required: true },
    { key: 'source', label: 'Origen', type: 'select', options: list(['Profesor guía', 'Comisión', 'Revisión propia', 'Otro']) },
    { key: 'chapterId', label: 'Capítulo', type: 'select', options: [['', '—'], ...(await listOf('thchapter')).map((c) => [c.id, c.name])] },
    { key: 'date', label: 'Fecha', type: 'date' }, { key: 'done', label: 'Estado', type: 'bool', text: 'Resuelta' },
  ],
  defaults: () => ({ date: T(), source: 'Profesor guía' }),
  row: (r) => ({ title: `${r.done ? '✓ ' : ''}${esc(r.description.split('\n')[0])}`, sub: `${esc(r.source || '')}${r.date ? ` · ${fmtDate(r.date)}` : ''}` }),
  sort: (a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || byDateDesc(a, b),
});
defineEntity('thref', {
  singular: 'referencia', newTitle: 'Nueva referencia', title: 'Bibliografía', back: ['Proyecto de título', '#/tesis'],
  fields: [{ key: 'authors', label: 'Autores', required: true }, { key: 'year', label: 'Año' }, { key: 'title', label: 'Título', required: true }, { key: 'source', label: 'Revista, editorial o sitio' }, { key: 'doi', label: 'DOI o enlace' }, { key: 'status', label: 'Estado', type: 'select', options: [['porleer', 'Por leer'], ['leido', 'Leído'], ['citado', 'Citado']] }, { key: 'tags', label: 'Etiquetas' }, { key: 'notes', label: 'Notas y citas', type: 'textarea', rows: 3 }],
  defaults: () => ({ status: 'porleer' }),
  row: (r) => ({ title: `${esc(r.authors)}${r.year ? ` (${esc(r.year)})` : ''}`, sub: `${esc(r.title)}${r.source ? `. ${esc(r.source)}` : ''}`, side: `<span class="chip">${{ porleer: 'Por leer', leido: 'Leído', citado: 'Citado' }[r.status] || ''}</span>` }),
  sort: (a, b) => String(a.authors).localeCompare(String(b.authors)),
});
defineEntity('thversion', {
  singular: 'versión', newTitle: 'Nueva versión', title: 'Versiones y archivos', back: ['Proyecto de título', '#/tesis'],
  fields: [{ key: 'date', label: 'Fecha', type: 'date', required: true }, { key: 'version', label: 'Versión', placeholder: 'v1, borrador 2…', required: true }, { key: 'description', label: 'Cambios', type: 'textarea', rows: 3 }, { key: 'file', label: 'Archivo (hasta 15 MB)', type: 'file' }, { key: 'location', label: 'O dónde está guardado', placeholder: 'Archivos › iCloud › Tesis' }],
  defaults: () => ({ date: T() }),
  row: (r) => ({ title: `${esc(r.version)} · ${fmtDate(r.date)}`, sub: esc(r.description || r.location || ''), side: r.file ? `<button class="btn small" data-dl="${r.id}">Descargar</button>` : '' }),
  sort: byDateDesc,
});
defineEntity('thsession', {
  singular: 'sesión de trabajo', newTitle: 'Sesión de trabajo en la tesis', title: 'Sesiones de trabajo', back: ['Proyecto de título', '#/tesis'],
  fields: [{ key: 'date', label: 'Fecha', type: 'date', required: true }, { key: 'minutes', label: 'Minutos', type: 'number', min: 1 }, { key: 'progress', label: 'Qué avancé', type: 'textarea', rows: 3 }],
  defaults: () => ({ date: T() }),
  row: (r) => ({ title: `${fmtDate(r.date)}${r.minutes ? ` · ${hm(r.minutes)}` : ''}`, sub: esc((r.progress || '').split('\n')[0]) }),
  sort: byDateDesc, afterSave: syncBoth('thesis'), afterDelete: syncDel('thesis'),
});

const DEFENSE = ['Documento final entregado', 'Presentación preparada', 'Ensayo cronometrado', 'Preguntas probables respondidas', 'Ensayo frente a otra persona', 'Equipos y archivos probados', 'Vestimenta y traslado listos'];

async function tesis() {
  const [chs, miles, meets, corrs, refs, vers, sess] = await Promise.all(['thchapter', 'thmilestone', 'thmeeting', 'thcorr', 'thref', 'thversion', 'thsession'].map(listOf));
  const wM = miles.reduce((s, m) => s + (Number(m.weight) || 1), 0);
  const pM = miles.length ? (miles.filter((m) => m.done).reduce((s, m) => s + (Number(m.weight) || 1), 0) / wM) * 100 : null;
  const wC = chs.reduce((s, c) => s + (Number(c.weight) || 1), 0);
  const pC = chs.length ? chs.reduce((s, c) => s + (Number(c.progress) || 0) * (Number(c.weight) || 1), 0) / wC : null;
  const timeline = [
    ...miles.filter((m) => m.date).map((m) => ({ d: m.date, t: `Hito: ${m.name}`, k: m.done ? 'ok' : '' })),
    ...meets.map((m) => ({ d: m.date, t: `Reunión${m.with ? ` con ${m.with}` : ''}`, k: 'm' })),
    ...vers.map((v) => ({ d: v.date, t: `Versión ${v.version}`, k: 'v' })),
  ].sort((a, b) => a.d.localeCompare(b.d));
  const openCorr = corrs.filter((c) => !c.done).length;
  const totalMin = sumOf(sess, 'minutes');
  return {
    title: 'Proyecto de título', pageId: 'tesis:main', ink: false, height: 'auto',
    html: `<div class="p-pad">
      ${head('Proyecto de título', 'Mi tesis')}
      <div class="quick">${newButton('thsession', 'Sesión de trabajo')}${newButton('thmeeting', 'Reunión', null, '')}${newButton('thcorr', 'Corrección', null, '')}${newButton('thref', 'Referencia', null, '')}${newButton('thversion', 'Versión', null, '')}</div>
      <div style="margin-top:22px">${kpi([[pct(pC), 'Avance por capítulos'], [pct(pM), 'Hitos cumplidos (ponderado)'], [String(openCorr), 'Correcciones pendientes'], [hm(totalMin), 'Tiempo de trabajo registrado']])}</div>
      ${section('Ficha', `<div class="v-grid">
        <div class="block"><div class="label">Título</div><textarea class="lined" data-field="titulo" style="height:80px"></textarea></div>
        <div class="block"><div class="label">Profesor guía y comisión</div><textarea class="lined" data-field="tutor" style="height:80px"></textarea></div>
        <div class="block"><div class="label">Problema de investigación</div><textarea class="lined" data-field="problema" style="height:120px"></textarea></div>
        <div class="block"><div class="label">Objetivo general</div><textarea class="lined" data-field="objetivo" style="height:120px"></textarea></div>
        <div class="block"><div class="label">Objetivos específicos</div><textarea class="lined" data-field="especificos" style="height:160px"></textarea></div>
        <div class="block"><div class="label">Metodología</div><textarea class="lined" data-field="metodologia" style="height:160px"></textarea></div>
        <div class="block"><div class="label">Fecha de entrega final</div><input class="lined" type="date" data-field="entrega"></div>
        <div class="block"><div class="label">Fecha de defensa</div><input class="lined" type="date" data-field="defensa"></div></div>`)}
      ${section('Capítulos', `${pC != null ? progressBar(pC) : ''}${entityRows('thchapter', chs, { empty: 'Agrega los capítulos para medir el avance.' })}`, newButton('thchapter', 'Capítulo', null, ''))}
      ${section('Hitos', entityRows('thmilestone', miles, { empty: 'Sin hitos.' }), newButton('thmilestone', 'Hito', null, ''))}
      ${section('Línea de tiempo', timeline.length ? `<div class="timeline">${timeline.map((x) => `<div class="tl ${x.k}"><span>${fmtDate(x.d)}</span><b>${esc(x.t)}</b></div>`).join('')}</div>` : '<p class="muted">Se arma con hitos, reuniones y versiones.</p>')}
      ${section('Correcciones', entityRows('thcorr', corrs, { empty: 'Sin correcciones registradas.' }))}
      ${section('Reuniones', entityRows('thmeeting', meets, { limit: 6, empty: 'Sin reuniones.' }), '<a class="link" href="#/lista/thmeeting">Todas</a>')}
      ${section('Bibliografía', entityRows('thref', refs, { limit: 8, empty: 'Sin referencias.' }), `<a class="link" href="#/lista/thref">Todas (${refs.length})</a>`)}
      ${section('Versiones y archivos', entityRows('thversion', vers, { empty: 'Sin versiones.' }))}
      ${section('Sesiones de trabajo', entityRows('thsession', sess, { limit: 5, empty: 'Sin sesiones.' }), '<a class="link" href="#/lista/thsession">Todas</a>')}
      ${section('Preparación de la defensa', `${DEFENSE.map((x, i) => `<label class="task-line"><span class="check"><input type="checkbox" data-field="def${i}"><span></span></span><span>${esc(x)}</span></label>`).join('')}
        <div class="block" style="margin-top:12px"><div class="label">Preguntas probables y respuestas</div><textarea class="lined" data-field="preguntas" style="height:200px"></textarea></div>`)}
    </div>`,
    after: (sheet) => {
      for (const b of $$('[data-dl]', sheet)) b.addEventListener('click', () => { const v = vers.find((x) => x.id === b.dataset.dl); if (v && v.file) downloadDataUrl(v.file); });
    },
  };
}

// ======================= CARRERA =======================
const CAREER_KINDS = ['Meta profesional', 'Certificación', 'Curso', 'Habilidad', 'Logro', 'Postulación', 'Entrevista', 'Networking', 'Evento', 'Publicación', 'Reconocimiento'];
defineEntity('career', {
  singular: 'registro profesional', newTitle: 'Nuevo registro profesional', title: 'Desarrollo profesional', back: ['Carrera', '#/carrera'],
  fields: [
    { key: 'kind', label: 'Tipo', type: 'select', options: list(CAREER_KINDS) }, { key: 'title', label: 'Título', required: true },
    { key: 'org', label: 'Institución o empresa' }, { key: 'date', label: 'Fecha', type: 'date' },
    { key: 'status', label: 'Estado', type: 'select', options: [['planificado', 'Planificado'], ['encurso', 'En curso'], ['completado', 'Completado'], ['pausado', 'Pausado']] },
    { key: 'link', label: 'Enlace o credencial' }, { key: 'notes', label: 'Notas y aprendizajes', type: 'textarea', rows: 3 },
  ],
  defaults: () => ({ kind: 'Curso', status: 'planificado', date: T() }),
  row: (r) => ({ title: esc(r.title), sub: [r.kind, r.org, r.date ? fmtDate(r.date) : ''].filter(Boolean).map(esc).join(' · '), side: `<span class="chip">${{ planificado: 'Planificado', encurso: 'En curso', completado: 'Completado', pausado: 'Pausado' }[r.status] || ''}</span>` }),
  sort: byDateDesc,
  filters: { todos: ['Todos', () => true], encurso: ['En curso', (r) => r.status === 'encurso'], planificado: ['Planificados', (r) => r.status === 'planificado'], completado: ['Completados', (r) => r.status === 'completado'] },
});

async function carrera({ m }) {
  const items = await listOf('career');
  const done = items.filter((r) => r.status === 'completado' && r.date).sort((a, b) => a.date.localeCompare(b.date));
  const goals = items.filter((r) => r.kind === 'Meta profesional' && r.status !== 'completado');
  const inProgress = items.filter((r) => r.status === 'encurso');
  return {
    title: 'Desarrollo profesional', pageId: `carrera:${D.YEAR}-${pad2(m)}`, ink: false, height: 'auto',
    prev: m > 1 ? `#/carrera/${pad2(m - 1)}` : null, next: m < 12 ? `#/carrera/${pad2(m + 1)}` : null,
    html: `<div class="p-pad">
      ${head('Carrera', 'Desarrollo profesional')}
      <div class="quick">${newButton('career', 'Registro')}<a class="btn small" href="#/lista/career">Ver todo</a></div>
      ${section('Metas profesionales', entityRows('career', goals, { empty: 'Sin metas profesionales abiertas.' }))}
      ${section('En curso', entityRows('career', inProgress, { empty: 'Nada en curso.' }))}
      ${section('Línea de tiempo de logros', done.length ? `<div class="timeline">${done.map((x) => `<div class="tl ok"><span>${fmtDate(x.date)}</span><b>${esc(x.title)}</b><em>${esc(x.kind)}${x.org ? ` · ${esc(x.org)}` : ''}</em></div>`).join('')}</div>` : '<p class="muted">Los registros completados aparecen aquí en orden.</p>')}
      ${section(`Reflexión de ${D.MONTHS[m - 1]}`, `<div class="chips" style="margin-bottom:14px">${D.MONTHS_SHORT.map((x, i) => `<a class="chip ${i + 1 === m ? 'ready' : ''}" href="#/carrera/${pad2(i + 1)}">${x}</a>`).join('')}</div>
        <div class="v-grid">${[['logros', '¿Qué logré profesionalmente?'], ['aprendi', '¿Qué habilidades desarrollé?'], ['contactos', '¿Con quién conecté?'], ['proximo', '¿Cuál es mi próximo paso?']].map(([k, l]) => `<div class="block"><div class="label">${l}</div><textarea class="lined" data-field="${k}" style="height:120px"></textarea></div>`).join('')}</div>`)}
    </div>`,
  };
}

// ======================= EMPRENDIMIENTOS =======================
export const VENTURE_STAGES = { idea: 'Idea', validacion: 'Validación', desarrollo: 'En desarrollo', activo: 'Activo', pausado: 'Pausado', cerrado: 'Cerrado' };
defineEntity('venture', {
  singular: 'proyecto', newTitle: 'Nuevo proyecto o emprendimiento', title: 'Proyectos', back: ['Emprendimientos', '#/proyectos'],
  fields: [
    { key: 'name', label: 'Nombre', required: true }, { key: 'description', label: 'Descripción', type: 'textarea', rows: 2 },
    { key: 'status', label: 'Etapa', type: 'select', options: opts(VENTURE_STAGES) }, { key: 'start', label: 'Inicio', type: 'date' },
    { key: 'objective', label: 'Objetivo principal', type: 'textarea', rows: 2 }, { key: 'nextStep', label: 'Próximo paso' },
    { key: 'notes', label: 'Notas', type: 'textarea', rows: 2 },
  ],
  defaults: () => ({ status: 'idea', start: T() }),
  row: (r) => ({ title: esc(r.name), sub: `${esc(VENTURE_STAGES[r.status] || '')}${r.nextStep ? ` · ${esc(r.nextStep)}` : ''}` }),
});
defineEntity('idea', {
  singular: 'idea', newTitle: 'Nueva idea', title: 'Banco de ideas', back: ['Emprendimientos', '#/proyectos'],
  fields: [
    { key: 'title', label: 'Idea', required: true }, { key: 'description', label: 'Descripción', type: 'textarea', rows: 3 },
    { key: 'area', label: 'Área', placeholder: 'Producto, contenido, servicio…' },
    { key: 'potential', label: 'Potencial (1 a 5)', type: 'select', options: scale5 }, { key: 'effort', label: 'Esfuerzo (1 a 5)', type: 'select', options: scale5 },
    { key: 'status', label: 'Estado', type: 'select', options: [['nueva', 'Nueva'], ['evaluando', 'En evaluación'], ['convertida', 'Convertida en proyecto'], ['descartada', 'Descartada']] },
    { key: 'date', label: 'Fecha', type: 'date' },
  ],
  defaults: () => ({ status: 'nueva', date: T() }),
  row: (r) => ({ title: esc(r.title), sub: [r.area, r.potential ? `potencial ${r.potential}/5` : '', r.effort ? `esfuerzo ${r.effort}/5` : ''].filter(Boolean).map(esc).join(' · '), side: `<span class="chip">${{ nueva: 'Nueva', evaluando: 'En evaluación', convertida: 'Convertida', descartada: 'Descartada' }[r.status] || ''}</span>` }),
  sort: (a, b) => (Number(b.potential) || 0) - (Number(a.potential) || 0) || (Number(a.effort) || 9) - (Number(b.effort) || 9),
  filters: { activas: ['Activas', (r) => r.status === 'nueva' || r.status === 'evaluando'], todas: ['Todas', () => true], descartada: ['Descartadas', (r) => r.status === 'descartada'] },
});
defineEntity('vsession', {
  singular: 'sesión de trabajo', newTitle: 'Sesión de trabajo en un proyecto', title: 'Sesiones de trabajo en proyectos', back: ['Emprendimientos', '#/proyectos'],
  fields: async () => [{ key: 'ventureId', label: 'Proyecto', type: 'select', options: [['', '—'], ...(await listOf('venture')).map((v) => [v.id, v.name])] }, { key: 'date', label: 'Fecha', type: 'date', required: true }, { key: 'minutes', label: 'Minutos', type: 'number', min: 1 }, { key: 'progress', label: 'Qué avancé', type: 'textarea', rows: 3 }],
  defaults: () => ({ date: T() }),
  row: (r) => ({ title: `${fmtDate(r.date)}${r.minutes ? ` · ${hm(r.minutes)}` : ''}`, sub: esc((r.progress || '').split('\n')[0]) }),
  sort: byDateDesc, afterSave: syncBoth('ventures'), afterDelete: syncDel('ventures'),
});

async function proyectos() {
  const [vens, tasks, txns, ideas] = await Promise.all([listOf('venture'), db.listRecords('task'), listOf('txn'), listOf('idea')]);
  const keys = Object.keys(VENTURE_STAGES);
  const col = (k) => {
    const list = vens.filter((v) => (v.status || 'idea') === k);
    return `<div class="kb-col"><div class="kb-h">${esc(VENTURE_STAGES[k])} <span class="muted">${list.length}</span></div>
      ${list.map((v) => {
        const open = tasks.filter((t) => t.projectId === v.id && isOpenTask(t)).length;
        const s = periodSummary(txns.filter((t) => t.projectId === v.id), '0000-01-01', '9999-12-31');
        const i = keys.indexOf(k);
        return `<div class="kb-card"><a href="#/proyecto/${v.id}"><b>${esc(v.name)}</b></a>
          ${v.nextStep ? `<div class="desc">Próximo: ${esc(v.nextStep)}</div>` : ''}
          <div class="desc">${open} tareas abiertas${s.count ? ` · balance ${clp(s.balance)}` : ''}</div>
          <div class="kb-mv">${i > 0 ? `<button class="ibtn" data-mv="${v.id}:${keys[i - 1]}" aria-label="Mover a ${VENTURE_STAGES[keys[i - 1]]}">${ICONS.prev}</button>` : '<span></span>'}${i < keys.length - 1 ? `<button class="ibtn" data-mv="${v.id}:${keys[i + 1]}" aria-label="Mover a ${VENTURE_STAGES[keys[i + 1]]}">${ICONS.next}</button>` : ''}</div></div>`;
      }).join('')}</div>`;
  };
  const activeIdeas = ideas.filter((x) => x.status === 'nueva' || x.status === 'evaluando');
  return {
    title: 'Emprendimientos', ink: false, height: 'auto',
    html: `<div class="p-pad">
      ${head('Emprendimientos y proyectos', 'Proyectos')}
      <div class="quick">${newButton('venture', 'Proyecto')}${newButton('idea', 'Idea', null, '')}${newButton('vsession', 'Sesión de trabajo', null, '')}</div>
      <div class="kanban">${keys.map(col).join('')}</div>
      <p class="muted small-note">Toca un proyecto para ver sus tareas, finanzas y notas. Las flechas lo mueven de etapa.</p>
      ${section('Banco de ideas', entityRows('idea', activeIdeas, { limit: 8, empty: 'Sin ideas activas.' }), `<a class="link" href="#/lista/idea">Todas (${ideas.length})</a>`)}
    </div>`,
    after: (sheet) => {
      for (const b of $$('[data-mv]', sheet)) {
        b.addEventListener('click', async () => {
          const [id, st] = b.dataset.mv.split(':');
          const v = vens.find((x) => x.id === id);
          await saveNow({ ...v, status: st });
          refresh();
        });
      }
    },
  };
}

async function proyecto({ id }) {
  const v = await db.get('records', id);
  if (!v || v.deleted || v.type !== 'venture') return null;
  const [tasks, txns, sess] = await Promise.all([db.listRecords('task'), listOf('txn'), listOf('vsession')]);
  const mine = tasks.filter((t) => t.projectId === id);
  const tx = txns.filter((t) => t.projectId === id);
  const s = periodSummary(tx, '0000-01-01', '9999-12-31');
  const ss = sess.filter((x) => x.ventureId === id);
  return {
    title: v.name, pageId: `proyecto:${id}`, ink: true, height: 1600,
    html: `<div class="p-pad">
      <div class="eyebrow"><a class="link" href="#/proyectos">Emprendimientos</a> · ${esc(VENTURE_STAGES[v.status] || '')}</div>
      <div class="goal-top"><h1 class="h-serif" style="font-size:60px;margin:10px 0 12px">${esc(v.name)}</h1><button class="ibtn" data-ed="venture:${id}" aria-label="Editar">${ICONS.edit}</button></div>
      ${v.objective ? `<p class="serif-q">${esc(v.objective)}</p>` : ''}
      ${kpi([[String(mine.filter(isOpenTask).length), 'Tareas abiertas'], [clp(s.ingresos), 'Ingresos'], [clp(s.gastos), 'Gastos'], [hm(sumOf(ss, 'minutes')), 'Tiempo registrado']])}
      <div class="d-cols" style="margin-top:20px">
        <div><div class="label">Tareas</div>${mine.slice(0, 8).map((t) => `<div class="w-task ${t.status === 'completada' ? 'done' : ''}">${esc(t.title)}${t.date ? ` <span class="muted">· ${fmtDate(t.date)}</span>` : ''}</div>`).join('') || '<p class="muted">Sin tareas. Al crear una tarea elige este proyecto.</p>'}
          <div class="quick" style="margin-top:10px"><button class="btn small" id="pj-task">${ICONS.plus} Tarea</button>${newButton('vsession', 'Sesión', { ventureId: id }, '')}${newButton('txn', 'Movimiento', { projectId: id }, '')}</div></div>
        <div><div class="label">Próximo paso</div><p>${esc(v.nextStep || '—')}</p><div class="label">Notas</div><textarea class="lined" data-field="notas" style="height:200px"></textarea></div>
      </div>
      <div class="label" style="margin-top:20px">Espacio libre para escribir y bocetear</div><div class="free-space" style="height:620px"></div>
    </div>`,
    after: (sheet) => {
      $('#pj-task', sheet).addEventListener('click', async () => {
        const { editTask } = await import('./views-modules.js');
        if (await editTask({ projectId: id, category: v.name })) refresh();
      });
    },
  };
}

// ======================= BIBLIOTECA =======================
const BOOK_STATUS = { porleer: 'Por leer', leyendo: 'Leyendo', leido: 'Leído', abandonado: 'Abandonado' };
defineEntity('book', {
  singular: 'libro', newTitle: 'Nuevo libro', title: 'Libros', back: ['Biblioteca', '#/biblioteca'],
  fields: [
    { key: 'title', label: 'Título', required: true }, { key: 'author', label: 'Autor' }, { key: 'genre', label: 'Género' },
    { key: 'format', label: 'Formato', type: 'select', options: list(['Físico', 'Digital', 'Audiolibro']) },
    { key: 'pages', label: 'Páginas', type: 'number', min: 1 }, { key: 'currentPage', label: 'Voy en la página', type: 'number', min: 0 },
    { key: 'status', label: 'Estado', type: 'select', options: opts(BOOK_STATUS) },
    { key: 'start', label: 'Inicio', type: 'date' }, { key: 'end', label: 'Término', type: 'date' },
    { key: 'rating', label: 'Calificación', type: 'select', options: [['', '—'], ['1', '★'], ['2', '★★'], ['3', '★★★'], ['4', '★★★★'], ['5', '★★★★★']] },
    { key: 'cover', label: 'Portada', type: 'image' },
    { key: 'review', label: 'Reseña', type: 'textarea', rows: 3 }, { key: 'quotes', label: 'Citas favoritas', type: 'textarea', rows: 3 },
  ],
  defaults: () => ({ status: 'porleer', format: 'Físico' }),
  fromForm: (out, prev) => {
    const r = { ...out };
    if (r.status === 'leyendo' && !r.start) r.start = T();
    if (r.status === 'leido' && !r.end) r.end = T();
    if (r.status === 'leido' && r.pages && (!prev.status || prev.status !== 'leido')) r.currentPage = r.pages;
    return r;
  },
  row: (r) => ({ title: esc(r.title), sub: [r.author, BOOK_STATUS[r.status], r.pages ? `${r.currentPage || 0}/${r.pages} págs.` : ''].filter(Boolean).map(esc).join(' · '), img: r.cover }),
  sort: (a, b) => String(a.title).localeCompare(String(b.title)),
  filters: { leyendo: ['Leyendo', (r) => r.status === 'leyendo'], porleer: ['Por leer', (r) => r.status === 'porleer'], leido: ['Leídos', (r) => r.status === 'leido'], todos: ['Todos', () => true] },
});
defineEntity('readsession', {
  singular: 'sesión de lectura', newTitle: 'Sesión de lectura', title: 'Sesiones de lectura', back: ['Biblioteca', '#/biblioteca'],
  fields: async () => [
    { key: 'bookId', label: 'Libro', type: 'select', options: [['', '—'], ...(await listOf('book')).filter((b) => b.status !== 'leido' && b.status !== 'abandonado').map((b) => [b.id, b.title])], required: true },
    { key: 'date', label: 'Fecha', type: 'date', required: true },
    { key: 'toPage', label: 'Llegué a la página', type: 'number', min: 0, help: 'Con esto se calculan las páginas leídas y el avance del libro.' },
    { key: 'pages', label: 'O páginas leídas', type: 'number', min: 0 },
    { key: 'minutes', label: 'Minutos', type: 'number', min: 0 }, { key: 'note', label: 'Nota', type: 'textarea', rows: 2 },
  ],
  defaults: () => ({ date: T() }),
  fromForm: async (out, prev) => {
    const r = { ...out };
    const book = await db.get('records', r.bookId);
    const from = prev.id ? (prev.fromPage ?? 0) : (Number(book?.currentPage) || 0);
    if (r.toPage != null && r.toPage !== '') { r.fromPage = from; r.pages = Math.max(0, Number(r.toPage) - from); }
    return r;
  },
  afterSave: async (rec, prev) => {
    const book = await db.get('records', rec.bookId);
    if (book && !book.deleted) {
      const b = { ...book };
      const reached = rec.toPage != null && rec.toPage !== '' ? Number(rec.toPage) : (Number(b.currentPage) || 0) + (prev.id ? 0 : Number(rec.pages) || 0);
      b.currentPage = Math.max(Number(b.currentPage) || 0, reached);
      if (b.status === 'porleer') { b.status = 'leyendo'; b.start = b.start || rec.date; }
      if (b.pages && b.currentPage >= Number(b.pages) && b.status !== 'leido') { b.status = 'leido'; b.end = rec.date; toast(`¡Terminaste «${b.title}»!`); }
      await saveNow(b);
    }
    await syncBoth('reading')(rec, prev);
  },
  afterDelete: syncDel('reading'),
  row: (r) => ({ title: `${fmtDate(r.date)} · ${r.pages || 0} páginas`, sub: r.minutes ? `${r.minutes} min` : '' }),
  sort: byDateDesc,
});

async function biblioteca() {
  const [books, sess, goal] = await Promise.all([listOf('book'), listOf('readsession'), db.getMeta('reading:goal')]);
  const y = String(D.YEAR);
  const readYear = books.filter((b) => b.status === 'leido' && (b.end || '').startsWith(y));
  const reading = books.filter((b) => b.status === 'leyendo');
  const pagesYear = sumOf(sess.filter((s) => (s.date || '').startsWith(y)), 'pages');
  const cur = D.parseId(T()).m;
  const months = Array.from({ length: cur }, (_, i) => i + 1);
  const perMonth = months.map((m) => sumOf(sess.filter((s) => s.date >= D.monthRange(D.YEAR, m)[0] && s.date <= D.monthRange(D.YEAR, m)[1]), 'pages'));
  const g = Number(goal) || 0;
  return {
    title: 'Biblioteca', ink: false, height: 'auto',
    html: `<div class="p-pad">
      ${head('Biblioteca', 'Lectura')}
      <div class="quick">${newButton('readsession', 'Sesión de lectura')}${newButton('book', 'Libro', null, '')}<button class="btn small" id="rd-goal">Meta anual</button></div>
      <div style="margin-top:22px">${kpi([[`${readYear.length}${g ? ` / ${g}` : ''}`, `Libros terminados en ${D.YEAR}`], [num0(pagesYear), 'Páginas leídas'], [String(reading.length), 'Leyendo ahora'], [String(books.filter((b) => b.status === 'porleer').length), 'Por leer']])}</div>
      ${g ? `<div class="wr"><span>Meta anual de lectura</span><b>${pct((readYear.length / g) * 100)}</b></div>${progressBar((readYear.length / g) * 100)}` : ''}
      ${section('Leyendo ahora', reading.length ? reading.map((b) => { const p = b.pages ? ((Number(b.currentPage) || 0) / b.pages) * 100 : null; return `<div class="book-now">${b.cover ? `<img src="${esc(b.cover)}" alt="">` : '<div class="cover-ph"></div>'}<div style="flex:1"><button class="ent-main" data-ed="book:${b.id}"><b>${esc(b.title)}</b><span class="desc">${esc(b.author || '')}${b.pages ? ` · página ${b.currentPage || 0} de ${b.pages}` : ''}</span></button>${p != null ? progressBar(p) : ''}${newButton('readsession', 'Registrar lectura', { bookId: b.id }, '')}</div></div>`; }).join('') : '<p class="muted">Ningún libro en lectura.</p>')}
      ${section('Páginas por mes', columnChart({ labels: months.map((m) => D.MONTHS_SHORT[m - 1]), series: [{ name: 'Páginas', values: perMonth }], fmt: num0, empty: 'Sin sesiones de lectura todavía.' }))}
      ${section(`Estantería ${D.YEAR}`, readYear.length ? `<div class="shelf">${readYear.map((b) => `<button class="spine" data-ed="book:${b.id}" title="${esc(b.title)}">${b.cover ? `<img src="${esc(b.cover)}" alt="${esc(b.title)}">` : `<span>${esc(b.title)}</span>`}${b.rating ? `<i>${'★'.repeat(+b.rating)}</i>` : ''}</button>`).join('')}</div>` : '<p class="muted">Los libros que termines aparecerán aquí.</p>')}
      ${section('Por leer', entityRows('book', books.filter((b) => b.status === 'porleer'), { empty: 'Lista vacía.' }), '<a class="link" href="#/lista/book/todos">Todos los libros</a>')}
    </div>`,
    after: (sheet) => {
      bindCharts(sheet);
      $('#rd-goal', sheet).addEventListener('click', async () => {
        const res = await formModal({ title: 'Meta anual de lectura', fields: [{ key: 'goal', label: `Libros a leer en ${D.YEAR}`, type: 'number', min: 0 }], values: { goal: g || null } });
        if (!res) return;
        await db.setMeta('reading:goal', res.goal || 0);
        refresh();
      });
    },
  };
}

// ======================= APRENDIZAJES =======================
defineEntity('learning', {
  singular: 'aprendizaje', newTitle: 'Nuevo aprendizaje', title: 'Banco de aprendizajes',
  intro: 'Lo que aprendes, de dónde vino y cómo lo vas a usar.',
  fields: [
    { key: 'date', label: 'Fecha', type: 'date', required: true }, { key: 'title', label: 'Aprendí que…', required: true },
    { key: 'area', label: 'Área', type: 'select', options: list(['Personal', 'Profesional', 'Académico', 'Finanzas', 'Salud', 'Relaciones', 'Emprendimiento', 'Otro']) },
    { key: 'source', label: 'Fuente', placeholder: 'Libro, clase, conversación, error…' },
    { key: 'detail', label: 'Detalle', type: 'textarea', rows: 3 }, { key: 'apply', label: 'Cómo lo aplicaré', type: 'textarea', rows: 2 },
    { key: 'tags', label: 'Etiquetas' },
  ],
  defaults: () => ({ date: T(), area: 'Personal' }),
  row: (r) => ({ title: esc(r.title), sub: [fmtDate(r.date), r.area, r.source].filter(Boolean).map(esc).join(' · ') }),
  sort: byDateDesc, afterSave: syncBoth('learning'), afterDelete: syncDel('learning'),
  filters: { todos: ['Todos', () => true], ...Object.fromEntries(['Personal', 'Profesional', 'Académico', 'Finanzas', 'Salud', 'Relaciones', 'Emprendimiento'].map((a) => [a.toLowerCase(), [a, (r) => r.area === a]])) },
});

// ======================= TARJETAS PARA INICIO =======================
export async function dashboardExtras(id) {
  const [txns, meas, works, evals, courses, books, aff] = await Promise.all([listOf('txn'), listOf('bodymeas'), listOf('workout'), listOf('evaluation'), listOf('course'), listOf('book'), affirmationOfDay(id)]);
  const m = D.parseId(id).m;
  const s = periodSummary(txns, ...D.monthRange(D.YEAR, m));
  const lastW = meas.filter((x) => x.weight != null && x.weight !== '').sort(byDateDesc)[0];
  const mon = D.weekStart(id);
  const wk = works.filter((w) => w.date >= mon && w.date <= D.addDays(mon, 6)).length;
  const cname = Object.fromEntries(courses.map((c) => [c.id, c.name]));
  const soon = evals.filter((e) => e.date && e.date >= id && e.date <= D.addDays(id, 14)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
  const reading = books.filter((b) => b.status === 'leyendo').slice(0, 2);
  const readYear = books.filter((b) => b.status === 'leido' && (b.end || '').startsWith(String(D.YEAR))).length;
  const goal = Number(await db.getMeta('reading:goal')) || 0;
  return `
    <section class="card"><div class="label">Finanzas de ${D.MONTHS[m - 1]}</div>
      ${s.count ? `<div class="wr"><span>Ingresos</span><b>${clp(s.ingresos)}</b></div><div class="wr"><span>Gastos</span><b>${clp(s.gastos)}</b></div><div class="wr"><span>Balance</span><b>${clp(s.balance)}</b></div>` : '<p class="muted">Sin movimientos este mes.</p>'}
      <div class="quick" style="margin-top:12px">${newButton('txn', 'Gasto', { kind: 'gasto', date: id }, '')}<a class="btn small" href="#/finanzas/${pad2(m)}">Finanzas</a></div></section>
    <section class="card"><div class="label">Fitness</div>
      <div class="wr"><span>Entrenamientos esta semana</span><b>${wk}</b></div>
      <div class="wr"><span>Último peso</span><b>${lastW ? `${kg(lastW.weight)} · ${fmtDate(lastW.date)}` : 'sin registro'}</b></div>
      <div class="quick" style="margin-top:12px">${newButton('workout', 'Entrenamiento', { date: id }, '')}<a class="btn small" href="#/fitness">Fitness</a></div></section>
    <section class="card"><div class="label">Universidad</div>
      ${soon.length ? soon.map((e) => `<div class="wr"><span>${esc(e.name)}${cname[e.courseId] ? ` · ${esc(cname[e.courseId])}` : ''}</span><b>${fmtDate(e.date)}</b></div>`).join('') : '<p class="muted">Sin evaluaciones en 14 días.</p>'}
      <div class="quick" style="margin-top:12px">${newButton('study', 'Estudio', { date: id }, '')}<a class="btn small" href="#/universidad">Universidad</a></div></section>
    <section class="card"><div class="label">Lectura</div>
      ${reading.length ? reading.map((b) => `<div class="wr"><span>${esc(b.title)}</span><b>${b.pages ? pct(((Number(b.currentPage) || 0) / b.pages) * 100) : ''}</b></div>`).join('') : '<p class="muted">Ningún libro en lectura.</p>'}
      <div class="muted small-note">${readYear} libros terminados${goal ? ` de ${goal}` : ''} en ${D.YEAR}</div>
      <div class="quick" style="margin-top:12px">${newButton('readsession', 'Lectura', { date: id }, '')}<a class="btn small" href="#/biblioteca">Biblioteca</a></div></section>
    ${aff ? `<section class="card wide"><div class="label">Afirmación del día</div><p class="serif-q" style="font-size:28px">${esc(aff)}</p></section>` : ''}`;
}

// Toma una línea de tus páginas de afirmaciones (no inventa frases).
export async function affirmationOfDay(id) {
  const count = (await db.getMeta('col:afirmaciones', 0)) || 0;
  const lines = [];
  for (let n = 1; n <= count; n++) {
    const p = await db.get('pages', `hoja:afirmaciones:${n}`);
    for (const l of String(p?.fields?.texto || '').split('\n')) if (l.trim().length > 3) lines.push(l.trim());
  }
  return lines.length ? lines[(D.dayOfYear(id) - 1) % lines.length] : null;
}

export const VIEWS = {
  fitness, finanzas, universidad, tesis, carrera, proyectos, proyecto, biblioteca,
};
export { SERIES, ENT, entityRow, AUTO_SOURCES };
