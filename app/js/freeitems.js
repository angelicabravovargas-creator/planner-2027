// Planner 2027 · elementos libres sobre una página (fotos y textos que se pueden mover).
// Se usan en el vision board y en las páginas de cuadernos. Coordenadas en unidades de página.
import { esc, PAGE_W } from './core.js';

// items: [{ id, kind: 'img'|'text', x, y, w, src?, text?, size? }]
export function renderItems(items) {
  return `<div class="free-layer">${items.map((it) => `<div class="free-it ${it.kind}" data-it="${it.id}" style="left:${it.x}px;top:${it.y}px;width:${it.w}px;${it.rot ? `transform:rotate(${it.rot}deg)` : ''}">
    ${it.kind === 'img' ? `<img src="${esc(it.src)}" alt="" draggable="false">` : `<div class="free-text" style="font-size:${it.size || 34}px">${esc(it.text).replace(/\n/g, '<br>')}</div>`}
    <div class="free-ctl"><button data-act="smaller" aria-label="Achicar">−</button><button data-act="bigger" aria-label="Agrandar">+</button><button data-act="rot" aria-label="Girar">↻</button>${it.kind === 'text' ? '<button data-act="edit" aria-label="Editar">✎</button>' : ''}<button data-act="del" aria-label="Eliminar">✕</button></div>
  </div>`).join('')}</div>`;
}

// Activa arrastre y controles. onChange(items) guarda; onEdit(item) edita un texto.
export function bindItems(sheet, items, { onChange, onEdit }) {
  const layer = sheet.querySelector('.free-layer');
  if (!layer) return;
  const scale = () => sheet.getBoundingClientRect().width / PAGE_W;
  let drag = null;
  layer.addEventListener('pointerdown', (e) => {
    if (!sheet.classList.contains('arranging')) return;
    const el = e.target.closest('.free-it');
    if (!el || e.target.closest('.free-ctl')) return;
    e.preventDefault();
    const it = items.find((x) => x.id === el.dataset.it);
    drag = { el, it, x0: e.clientX, y0: e.clientY, ix: it.x, iy: it.y, id: e.pointerId };
    try { el.setPointerCapture(e.pointerId); } catch { /* sin captura */ }
    for (const o of layer.querySelectorAll('.free-it.sel')) o.classList.remove('sel');
    el.classList.add('sel');
  });
  layer.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const k = scale();
    drag.it.x = Math.round(drag.ix + (e.clientX - drag.x0) / k);
    drag.it.y = Math.round(drag.iy + (e.clientY - drag.y0) / k);
    drag.el.style.left = `${drag.it.x}px`;
    drag.el.style.top = `${drag.it.y}px`;
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    onChange(items);
  };
  layer.addEventListener('pointerup', end);
  layer.addEventListener('pointercancel', end);
  layer.addEventListener('click', async (e) => {
    const b = e.target.closest('.free-ctl button');
    if (!b) return;
    const el = b.closest('.free-it');
    const i = items.findIndex((x) => x.id === el.dataset.it);
    const it = items[i];
    if (b.dataset.act === 'del') items.splice(i, 1);
    else if (b.dataset.act === 'bigger') { it.w = Math.min(PAGE_W, Math.round(it.w * 1.15)); if (it.kind === 'text') it.size = Math.round((it.size || 34) * 1.15); }
    else if (b.dataset.act === 'smaller') { it.w = Math.max(60, Math.round(it.w / 1.15)); if (it.kind === 'text') it.size = Math.max(12, Math.round((it.size || 34) / 1.15)); }
    else if (b.dataset.act === 'rot') it.rot = (((it.rot || 0) + 5 + 20) % 40) - 20;
    else if (b.dataset.act === 'edit') { const t = await onEdit(it); if (t == null) return; it.text = t; }
    onChange(items);
  });
}
