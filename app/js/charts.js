// Planner 2027 · gráficos SVG livianos y sin bibliotecas externas.
// Paleta validada sobre Vanilla Cream (#FFF9F0): rosa #B5566A y ocre miel #9A7A1E
// (luminosidad, croma, separación para daltonismo y contraste ≥ 3:1).
// Un solo eje Y por gráfico; cada gráfico ofrece su tabla de datos.
import { esc } from './core.js';

export const SERIES = ['#B5566A', '#9A7A1E'];
const GRID = 'rgba(128,100,91,.16)';
const AXIS_TEXT = '#6E5A52';

function niceStep(range, target = 4) {
  const raw = range / target;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  const f = raw / mag;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
}

function scaleY(values, { zero = true, pad = 0.08 } = {}) {
  const vals = values.filter((v) => v != null && Number.isFinite(v));
  if (!vals.length) return { min: 0, max: 1, ticks: [0, 1] };
  let min = Math.min(...vals), max = Math.max(...vals);
  if (zero) { min = Math.min(0, min); max = Math.max(0, max); }
  if (min === max) { max = min + 1; if (!zero) min -= 1; }
  const span = max - min;
  if (!zero) { min -= span * pad; max += span * pad; }
  const step = niceStep(max - min);
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(6));
  return { min: lo, max: hi, ticks };
}

// Ancho del eje según la etiqueta más larga (montos en pesos, kilos, porcentajes).
const axisWidth = (ticks, fmt) => Math.max(44, Math.max(...ticks.map((t) => String(fmt(t)).length)) * 7.4 + 14);

function table(labels, series, fmt) {
  return `<details class="c-table"><summary>Ver tabla de datos</summary><table class="mini-table wide"><thead><tr><th></th>${series.map((s) => `<th>${esc(s.name)}</th>`).join('')}</tr></thead>
    <tbody>${labels.map((l, i) => `<tr><td>${esc(l)}</td>${series.map((s) => `<td>${s.values[i] == null ? '—' : esc(fmt(s.values[i]))}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
}

function legend(series) {
  if (series.length < 2) return '';
  return `<div class="c-legend">${series.map((s, i) => `<span><i style="background:${s.color || SERIES[i]}"></i>${esc(s.name)}</span>`).join('')}</div>`;
}

const payload = (o) => esc(JSON.stringify(o));

// Línea (evolución). series: [{ name, values: [n|null], color? }]
export function lineChart({ labels, series, fmt = String, height = 240, zero = false, empty = 'Sin datos todavía.', note = '' }) {
  const all = series.flatMap((s) => s.values);
  if (!all.some((v) => v != null)) return `<p class="muted">${esc(empty)}</p>`;
  const sc = scaleY(all, { zero });
  const W = 860, H = height, L = axisWidth(sc.ticks, fmt), R = 16, T = 14, B = 30;
  const x = (i) => L + (labels.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (labels.length - 1));
  const y = (v) => T + (1 - (v - sc.min) / (sc.max - sc.min)) * (H - T - B);
  let g = sc.ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="${GRID}"/><text x="${L - 8}" y="${y(t)}" text-anchor="end" dominant-baseline="middle" font-size="12" fill="${AXIS_TEXT}">${esc(fmt(t))}</text>`).join('');
  const every = Math.ceil(labels.length / 12);
  g += labels.map((l, i) => (i % every === 0 || i === labels.length - 1 ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="12" fill="${AXIS_TEXT}">${esc(l)}</text>` : '')).join('');
  series.forEach((s, k) => {
    const color = s.color || SERIES[k];
    let d = '', pen = false;
    s.values.forEach((v, i) => {
      if (v == null) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    g += `<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    s.values.forEach((v, i) => { if (v != null) g += `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${color}" stroke="#FFF9F0" stroke-width="2"/>`; });
  });
  const data = { labels, series: series.map((s, k) => ({ name: s.name, color: s.color || SERIES[k], values: s.values.map((v) => (v == null ? null : fmt(v))) })), xs: labels.map((_, i) => x(i)), W, T, B, H };
  return `<figure class="chart" data-chart="${payload(data)}"><svg viewBox="0 0 ${W} ${H}" role="img">${g}<line class="c-guide" y1="${T}" y2="${H - B}" stroke="${AXIS_TEXT}" stroke-dasharray="3 3" opacity="0"/></svg>
    <div class="c-tip" hidden></div>${legend(series)}${note ? `<figcaption class="muted small-note">${esc(note)}</figcaption>` : ''}${table(labels, series, fmt)}</figure>`;
}

// Columnas agrupadas (comparar meses). Una sola escala.
export function columnChart({ labels, series, fmt = String, height = 230, empty = 'Sin datos todavía.' }) {
  const all = series.flatMap((s) => s.values);
  if (!all.some((v) => v)) return `<p class="muted">${esc(empty)}</p>`;
  const sc = scaleY(all, { zero: true });
  const W = 860, H = height, L = axisWidth(sc.ticks, fmt), R = 10, T = 14, B = 30;
  const y = (v) => T + (1 - (v - sc.min) / (sc.max - sc.min)) * (H - T - B);
  const slot = (W - L - R) / labels.length;
  const gap = 2;
  const bw = Math.min(26, (slot * 0.72 - gap * (series.length - 1)) / series.length);
  let g = sc.ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="${GRID}"/><text x="${L - 8}" y="${y(t)}" text-anchor="end" dominant-baseline="middle" font-size="12" fill="${AXIS_TEXT}">${esc(fmt(t))}</text>`).join('');
  const xs = [];
  labels.forEach((l, i) => {
    const cx = L + slot * i + slot / 2;
    xs.push(cx);
    g += `<text x="${cx}" y="${H - 8}" text-anchor="middle" font-size="12" fill="${AXIS_TEXT}">${esc(l)}</text>`;
    const groupW = bw * series.length + gap * (series.length - 1);
    series.forEach((s, k) => {
      const v = s.values[i];
      if (!v) return;
      const x0 = cx - groupW / 2 + k * (bw + gap);
      const top = y(Math.max(0, v)), base = y(0);
      const h = Math.max(1, Math.abs(base - top));
      const r = Math.min(4, bw / 2, h);
      // Extremo de datos redondeado (4 px), base recta sobre el eje.
      g += `<path d="M${x0},${base} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + bw - r} Q${x0 + bw},${top} ${x0 + bw},${top + r} V${base} Z" fill="${s.color || SERIES[k]}"/>`;
    });
  });
  g += `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="rgba(128,100,91,.4)"/>`;
  const data = { labels, series: series.map((s, k) => ({ name: s.name, color: s.color || SERIES[k], values: s.values.map((v) => (v == null ? null : fmt(v))) })), xs, W, T, B, H, band: slot };
  return `<figure class="chart" data-chart="${payload(data)}"><svg viewBox="0 0 ${W} ${H}" role="img">${g}<rect class="c-band" y="${T}" height="${H - T - B}" width="${slot}" fill="rgba(128,100,91,.06)" opacity="0"/></svg>
    <div class="c-tip" hidden></div>${legend(series)}${table(labels, series, fmt)}</figure>`;
}

// Barras horizontales con etiqueta y valor escritos (categorías).
// items: [{ label, value, plan? }]. Con plan, la marca vertical indica el presupuesto.
export function barList(items, { fmt = String, color = SERIES[0], empty = 'Sin datos.' } = {}) {
  const list = items.filter((i) => i.value || i.plan);
  if (!list.length) return `<p class="muted">${esc(empty)}</p>`;
  const max = Math.max(...list.map((i) => Math.max(i.value || 0, i.plan || 0))) || 1;
  return `<div class="hbars">${list.map((i) => `<div class="hb" title="${esc(i.label)}: ${esc(fmt(i.value || 0))}${i.plan ? ` de ${esc(fmt(i.plan))}` : ''}">
    <span class="hb-l">${esc(i.label)}</span>
    <span class="hb-t"><span class="hb-f" style="width:${((i.value || 0) / max) * 100}%;background:${color}"></span>${i.plan ? `<span class="hb-p" style="left:${(i.plan / max) * 100}%"></span>` : ''}</span>
    <span class="hb-v">${esc(fmt(i.value || 0))}${i.plan ? `<small> / ${esc(fmt(i.plan))}</small>` : ''}</span></div>`).join('')}</div>`;
}

// Capa interactiva: guía y cuadro de valores al pasar el dedo o el cursor.
export function bindCharts(root) {
  for (const fig of root.querySelectorAll('figure.chart[data-chart]')) {
    const data = JSON.parse(fig.dataset.chart);
    const svg = fig.querySelector('svg');
    const tip = fig.querySelector('.c-tip');
    const guide = svg.querySelector('.c-guide');
    const band = svg.querySelector('.c-band');
    const show = (ev) => {
      const r = svg.getBoundingClientRect();
      const px = ((ev.clientX - r.left) / r.width) * data.W;
      let best = 0;
      data.xs.forEach((x, i) => { if (Math.abs(x - px) < Math.abs(data.xs[best] - px)) best = i; });
      const rows = data.series.map((s) => `<div><i style="background:${s.color}"></i>${esc(s.name)}: <b>${s.values[best] == null ? 'sin dato' : esc(s.values[best])}</b></div>`).join('');
      tip.innerHTML = `<div class="c-tip-t">${esc(data.labels[best])}</div>${rows}`;
      tip.hidden = false;
      const left = (data.xs[best] / data.W) * r.width;
      tip.style.left = `${Math.min(Math.max(left, 70), r.width - 70)}px`;
      if (guide) { guide.setAttribute('x1', data.xs[best]); guide.setAttribute('x2', data.xs[best]); guide.setAttribute('opacity', '.5'); }
      if (band) { band.setAttribute('x', data.xs[best] - data.band / 2); band.setAttribute('opacity', '1'); }
    };
    const hide = () => { tip.hidden = true; guide?.setAttribute('opacity', '0'); band?.setAttribute('opacity', '0'); };
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointerleave', hide);
  }
}
