// Planner 2027 · capa de escritura a mano (Apple Pencil, dedo o ratón).
// Los trazos se guardan como vectores editables, nunca como imagen plana:
//   { t: herramienta, c: color, w: grosor, p: [x, y, presión, x, y, presión, …] }
// en coordenadas de la página (independientes del zoom y del dispositivo).

const MAX_CANVAS_PIXELS = 16e6; // límite seguro de Safari en iPad

export const TOOLS = {
  pen: { label: 'Bolígrafo', alpha: 1, pressure: (p) => 0.45 + 0.85 * p },
  pencil: { label: 'Lápiz', alpha: 0.78, pressure: (p) => 0.55 + 0.6 * p },
  highlighter: { label: 'Resaltador', alpha: 0.32 },
  eraser: { label: 'Borrador' },
  lasso: { label: 'Lazo' },
};

export function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) inside = !inside;
  }
  return inside;
}

// Trazos cuyo 50 % o más de puntos queda dentro del lazo.
export function strokesInLasso(strokes, poly) {
  return strokes.filter((s) => {
    let inside = 0;
    const n = s.p.length / 3;
    for (let i = 0; i < s.p.length; i += 3) if (pointInPolygon(s.p[i], s.p[i + 1], poly)) inside++;
    return n && inside / n >= 0.5;
  });
}

export function translateStroke(s, dx, dy) {
  for (let i = 0; i < s.p.length; i += 3) { s.p[i] = round1(s.p[i] + dx); s.p[i + 1] = round1(s.p[i + 1] + dy); }
}

const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;

function strokeBounds(s) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < s.p.length; i += 3) {
    const x = s.p[i], y = s.p[i + 1];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  const pad = s.w;
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

function distToSegmentSq(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len = dx * dx + dy * dy;
  let t = len ? ((px - ax) * dx + (py - ay) * dy) / len : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx - px, cy = ay + t * dy - py;
  return cx * cx + cy * cy;
}

export function strokeHit(s, x, y, radius) {
  const b = strokeBounds(s);
  if (x < b.minX - radius || x > b.maxX + radius || y < b.minY - radius || y > b.maxY + radius) return false;
  const r = radius + s.w / 2;
  const r2 = r * r;
  const p = s.p;
  if (p.length === 3) return (p[0] - x) ** 2 + (p[1] - y) ** 2 <= r2;
  for (let i = 3; i < p.length; i += 3) {
    if (distToSegmentSq(x, y, p[i - 3], p[i - 2], p[i], p[i + 1]) <= r2) return true;
  }
  return false;
}

export function drawStroke(ctx, s) {
  const p = s.p;
  const n = p.length / 3;
  if (!n) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = s.c;
  ctx.fillStyle = s.c;
  if (s.t === 'highlighter') {
    ctx.globalAlpha = TOOLS.highlighter.alpha;
    ctx.globalCompositeOperation = 'multiply';
    ctx.lineWidth = s.w;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    if (n === 1) ctx.lineTo(p[0] + 0.1, p[1]);
    for (let i = 1; i < n; i++) ctx.lineTo(p[i * 3], p[i * 3 + 1]);
    ctx.stroke();
    ctx.restore();
    return;
  }
  const tool = TOOLS[s.t] || TOOLS.pen;
  ctx.globalAlpha = tool.alpha;
  const width = (pr) => Math.max(0.4, s.w * tool.pressure(pr));
  if (n === 1) {
    ctx.beginPath();
    ctx.arc(p[0], p[1], width(p[2]) / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  // Curvas cuadráticas entre puntos medios, con grosor según la presión.
  let sx = p[0], sy = p[1];
  for (let i = 1; i < n; i++) {
    const cx = p[(i - 1) * 3], cy = p[(i - 1) * 3 + 1];
    const x = p[i * 3], y = p[i * 3 + 1];
    const mx = i === n - 1 ? x : (cx + x) / 2;
    const my = i === n - 1 ? y : (cy + y) / 2;
    ctx.lineWidth = width((p[(i - 1) * 3 + 2] + p[i * 3 + 2]) / 2);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    if (i === 1) ctx.lineTo(mx, my);
    else ctx.quadraticCurveTo(cx, cy, mx, my);
    ctx.stroke();
    sx = mx; sy = my;
  }
  ctx.restore();
}

export class InkLayer {
  constructor({ host, width, height, scroller, onChange, onTap }) {
    this.host = host;
    this.W = width;
    this.H = height;
    this.scroller = scroller;
    this.onChange = onChange || (() => {});
    this.onTap = onTap || (() => {});
    this.strokes = [];
    this.undoStack = [];
    this.redoStack = [];
    this.tool = 'pen';
    this.color = '#4A3A35';
    this.size = 2.4;
    this.inkMode = true;       // false = modo teclado (la capa deja pasar los toques)
    this.fingerDraws = false;  // false = solo Apple Pencil escribe (rechazo de palma)
    this.active = null;        // trazo en curso
    this.gestures = new Map(); // toques de dedo en curso (desplazamiento o toque)
    this.lastPenTime = 0;
    this.selection = null;     // trazos elegidos con el lazo

    this.base = this._canvas('ink-base');
    this.live = this._canvas('ink-live');
    this.ctxBase = this.base.getContext('2d');
    this.ctxLive = this.live.getContext('2d');
    this._bind();
    this.resize();
  }

  _canvas(cls) {
    const c = document.createElement('canvas');
    c.className = `ink-canvas ${cls}`;
    c.style.width = `${this.W}px`;
    c.style.height = `${this.H}px`;
    this.host.appendChild(c);
    return c;
  }

  setInkMode(on) {
    this.inkMode = on;
    this.live.style.pointerEvents = on ? 'auto' : 'none';
    this.host.classList.toggle('typing', !on);
  }

  resize() {
    const rect = this.host.getBoundingClientRect();
    const scale = rect.width ? rect.width / this.W : 1;
    const dpr = window.devicePixelRatio || 1;
    let k = scale * dpr;
    const maxK = Math.sqrt(MAX_CANVAS_PIXELS / (this.W * this.H));
    if (k > maxK) k = maxK;
    for (const c of [this.base, this.live]) {
      c.width = Math.round(this.W * k);
      c.height = Math.round(this.H * k);
    }
    this.k = k;
    this.ctxBase.setTransform(k, 0, 0, k, 0, 0);
    this.ctxLive.setTransform(k, 0, 0, k, 0, 0);
    this.redraw();
  }

  load(strokes) {
    this.strokes = Array.isArray(strokes) ? strokes.slice() : [];
    this.undoStack = [];
    this.redoStack = [];
    this.redraw();
  }

  redraw() {
    this.ctxBase.clearRect(0, 0, this.W, this.H);
    for (const s of this.strokes) drawStroke(this.ctxBase, s);
  }

  canUndo() { return this.undoStack.length > 0; }
  canRedo() { return this.redoStack.length > 0; }

  _record(op) {
    this.undoStack.push(op);
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = [];
    this.onChange(this.strokes);
  }

  undo() {
    const op = this.undoStack.pop();
    if (!op) return;
    if (op.type === 'add') this.strokes.pop();
    else if (op.type === 'erase') {
      // Cada índice se registró en el momento de borrar: se reinsertan en orden inverso.
      for (let i = op.items.length - 1; i >= 0; i--) {
        this.strokes.splice(op.items[i].index, 0, op.items[i].stroke);
      }
    } else if (op.type === 'clear') this.strokes = op.items.slice();
    else if (op.type === 'move') for (const st of op.items) translateStroke(st, -op.dx, -op.dy);
    this.selection = null;
    this.ctxLive.clearRect(0, 0, this.W, this.H);
    this.redoStack.push(op);
    this.redraw();
    this.onChange(this.strokes);
  }

  redo() {
    const op = this.redoStack.pop();
    if (!op) return;
    if (op.type === 'add') this.strokes.push(op.stroke);
    else if (op.type === 'erase') {
      const remove = new Set(op.items.map((i) => i.stroke));
      this.strokes = this.strokes.filter((s) => !remove.has(s));
    } else if (op.type === 'clear') this.strokes = [];
    else if (op.type === 'move') for (const st of op.items) translateStroke(st, op.dx, op.dy);
    this.selection = null;
    this.ctxLive.clearRect(0, 0, this.W, this.H);
    this.undoStack.push(op);
    this.redraw();
    this.onChange(this.strokes);
  }

  clearPage() {
    if (!this.strokes.length) return;
    this._record({ type: 'clear', items: this.strokes.slice() });
    this.strokes = [];
    this.redraw();
    this.onChange(this.strokes);
  }

  _point(e) {
    const rect = this.host.getBoundingClientRect();
    const scale = rect.width / this.W;
    return {
      x: round1((e.clientX - rect.left) / scale),
      y: round1((e.clientY - rect.top) / scale),
      pr: round2(e.pointerType === 'pen' ? (e.pressure || 0.5) : 0.5),
    };
  }

  _bind() {
    const el = this.live;
    // Evita lupa, menú contextual y selección de texto de iPadOS sobre la página.
    el.addEventListener('touchstart', (e) => { if (this.inkMode) e.preventDefault(); }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => this._down(e));
    el.addEventListener('pointermove', (e) => this._move(e));
    el.addEventListener('pointerup', (e) => this._up(e));
    el.addEventListener('pointercancel', (e) => this._up(e, true));
  }

  _isDrawingPointer(e) {
    if (e.pointerType === 'pen') return true;
    if (!this.fingerDraws) return false;
    return e.pointerType === 'mouse' ? e.button === 0 : true;
  }

  _down(e) {
    if (!this.inkMode) return;
    if (this._isDrawingPointer(e)) {
      if (this.active) return; // ya hay un trazo en curso
      e.preventDefault();
      // Un trazo de lápiz cancela cualquier desplazamiento iniciado por la palma.
      if (e.pointerType === 'pen') this.gestures.clear();
      el_capture(this.live, e.pointerId);
      const pt = this._point(e);
      if (this.tool === 'lasso') {
        const b = this.selection && this.selection.box;
        if (b && pt.x >= b.minX - 12 && pt.x <= b.maxX + 12 && pt.y >= b.minY - 12 && pt.y <= b.maxY + 12) {
          this.active = { id: e.pointerId, move: true, x0: pt.x, y0: pt.y, dx: 0, dy: 0 };
        } else {
          this.selection = null;
          this.active = { id: e.pointerId, lasso: true, pts: [pt.x, pt.y] };
          this._drawLasso();
        }
        return;
      }
      if (this.selection) { this.selection = null; this.ctxLive.clearRect(0, 0, this.W, this.H); }
      if (this.tool === 'eraser') {
        this.active = { id: e.pointerId, eraser: true, items: [] };
        this._eraseAt(pt.x, pt.y);
      } else {
        const w = this.tool === 'highlighter' ? this.size * 6 : this.size;
        this.active = {
          id: e.pointerId,
          stroke: { t: this.tool, c: this.color, w, p: [pt.x, pt.y, pt.pr] },
        };
        this._drawLive();
      }
      return;
    }
    // Dedo o ratón en modo «solo Pencil»: desplazar o tocar elementos.
    if (this.active || Date.now() - this.lastPenTime < 400) return; // palma apoyada al escribir
    if (e.pointerType === 'touch' && e.width > 60) return;          // contacto muy grande = palma
    el_capture(this.live, e.pointerId);
    this.gestures.set(e.pointerId, {
      x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY,
      t0: performance.now(), moved: false, type: e.pointerType,
    });
  }

  _move(e) {
    if (this.active && e.pointerId === this.active.id) {
      e.preventDefault();
      const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      const list = events.length ? events : [e];
      if (this.active.eraser) {
        for (const ev of list) { const pt = this._point(ev); this._eraseAt(pt.x, pt.y); }
        return;
      }
      if (this.active.lasso) {
        for (const ev of list) { const pt = this._point(ev); this.active.pts.push(pt.x, pt.y); }
        this._drawLasso();
        return;
      }
      if (this.active.move) {
        const pt = this._point(e);
        const ddx = pt.x - this.active.x0 - this.active.dx, ddy = pt.y - this.active.y0 - this.active.dy;
        for (const st of this.selection.strokes) translateStroke(st, ddx, ddy);
        this.active.dx += ddx; this.active.dy += ddy;
        this.selection.box = this._box(this.selection.strokes);
        this.redraw();
        this._drawSelection();
        return;
      }
      const p = this.active.stroke.p;
      for (const ev of list) {
        const pt = this._point(ev);
        const lx = p[p.length - 3], ly = p[p.length - 2];
        if ((pt.x - lx) ** 2 + (pt.y - ly) ** 2 < 0.25) continue; // ignora puntos repetidos
        p.push(pt.x, pt.y, pt.pr);
      }
      this._drawLive();
      return;
    }
    const g = this.gestures.get(e.pointerId);
    if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    g.x = e.clientX; g.y = e.clientY;
    if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > 8) g.moved = true;
    if (g.type === 'touch' && this.scroller && this.gestures.size === 1) {
      this.scroller.scrollTop -= dy;
      this.scroller.scrollLeft -= dx;
    }
  }

  _up(e, cancelled = false) {
    if (this.active && e.pointerId === this.active.id) {
      if (e.pointerType === 'pen') this.lastPenTime = Date.now();
      const a = this.active;
      this.active = null;
      this.ctxLive.clearRect(0, 0, this.W, this.H);
      if (a.eraser) {
        if (a.items.length) this._record({ type: 'erase', items: a.items });
        return;
      }
      if (a.lasso) {
        if (e.pointerType !== 'pen' && a.pts.length <= 6) { this.onTap(e.clientX, e.clientY, this.live); return; }
        const picked = a.pts.length >= 6 ? strokesInLasso(this.strokes, a.pts) : [];
        this.selection = picked.length ? { strokes: picked, box: this._box(picked) } : null;
        this._drawSelection();
        return;
      }
      if (a.move) {
        if (a.dx || a.dy) this._record({ type: 'move', items: this.selection.strokes.slice(), dx: a.dx, dy: a.dy });
        this._drawSelection();
        return;
      }
      if (cancelled && a.stroke.p.length < 9) return; // toque accidental cancelado por el sistema
      // Con dedo o ratón, un toque sin movimiento es un clic (enlaces, casillas), no un punto.
      if (e.pointerType !== 'pen' && a.stroke.p.length <= 6) {
        this.onTap(e.clientX, e.clientY, this.live);
        return;
      }
      this.strokes.push(a.stroke);
      drawStroke(this.ctxBase, a.stroke);
      this._record({ type: 'add', stroke: a.stroke });
      return;
    }
    const g = this.gestures.get(e.pointerId);
    if (!g) return;
    this.gestures.delete(e.pointerId);
    if (!cancelled && !g.moved && performance.now() - g.t0 < 600) this.onTap(e.clientX, e.clientY, this.live);
  }

  _drawLive() {
    const s = this.active.stroke;
    this.ctxLive.clearRect(0, 0, this.W, this.H);
    drawStroke(this.ctxLive, s);
  }

  _box(list) {
    const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (const st of list) {
      const sb = strokeBounds(st);
      b.minX = Math.min(b.minX, sb.minX); b.minY = Math.min(b.minY, sb.minY);
      b.maxX = Math.max(b.maxX, sb.maxX); b.maxY = Math.max(b.maxY, sb.maxY);
    }
    return b;
  }

  _drawLasso() {
    const ctx = this.ctxLive;
    const p = this.active.pts;
    ctx.clearRect(0, 0, this.W, this.H);
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(128,100,91,0.8)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    ctx.stroke();
    ctx.restore();
  }

  _drawSelection() {
    const ctx = this.ctxLive;
    ctx.clearRect(0, 0, this.W, this.H);
    if (!this.selection) return;
    const b = this.selection.box;
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(181,86,106,0.9)';
    ctx.fillStyle = 'rgba(224,182,183,0.12)';
    ctx.lineWidth = 1.4;
    ctx.fillRect(b.minX - 8, b.minY - 8, b.maxX - b.minX + 16, b.maxY - b.minY + 16);
    ctx.strokeRect(b.minX - 8, b.minY - 8, b.maxX - b.minX + 16, b.maxY - b.minY + 16);
    ctx.restore();
  }

  clearSelection() {
    if (!this.selection) return;
    this.selection = null;
    this.ctxLive.clearRect(0, 0, this.W, this.H);
  }

  _eraseAt(x, y) {
    const radius = Math.max(6, this.size * 4);
    let changed = false;
    for (let i = this.strokes.length - 1; i >= 0; i--) {
      const s = this.strokes[i];
      if (strokeHit(s, x, y, radius)) {
        this.active.items.push({ index: i, stroke: s });
        this.strokes.splice(i, 1);
        changed = true;
      }
    }
    if (changed) this.redraw();
    const ctx = this.ctxLive;
    ctx.clearRect(0, 0, this.W, this.H);
    ctx.save();
    ctx.strokeStyle = 'rgba(128,100,91,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function el_capture(el, id) {
  try { el.setPointerCapture(id); } catch { /* puntero ya liberado */ }
}
