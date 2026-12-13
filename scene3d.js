// scene3d.js — dependency-free 3D surface, curve, point and vector plotter.
//
// The plotter uses an orthographic projection with a small perspective term.
// Surfaces are drawn with the painter's algorithm and simple Lambert shading.
// It has no imports, so it also loads under Node with a stub canvas.

const TAU = Math.PI * 2;
const MIN_PITCH = 0.06;
const MAX_PITCH = 1.45;

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function niceStep(range, target = 6) {
  const rough = Math.abs(range) / Math.max(1, target);
  if (!Number.isFinite(rough) || rough === 0) return 1;
  const power = Math.pow(10, Math.floor(Math.log10(rough)));
  const base = rough / power;
  let factor;
  if (base <= 1) factor = 1;
  else if (base <= 2) factor = 2;
  else if (base <= 5) factor = 5;
  else factor = 10;
  return factor * power;
}

function tickLabel(value, step) {
  if (Math.abs(value) < step / 1000) return '0';
  const abs = Math.abs(value);
  if (abs >= 1e6 || abs < 1e-4) {
    return value.toExponential(1).replace('e+', 'e').replace(/\.0e/, 'e');
  }
  const decimals = step < 1 ? Math.min(6, Math.ceil(-Math.log10(step))) : 0;
  return value.toFixed(decimals).replace(/\.?0+$/, '');
}

function parseColor(value) {
  const text = String(value || '').trim();
  const hex = text.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const raw = hex[1];
    const full = raw.length === 3 ? raw.split('').map((ch) => ch + ch).join('') : raw;
    return {
      r: parseInt(full.slice(0, 2), 16),
      g: parseInt(full.slice(2, 4), 16),
      b: parseInt(full.slice(4, 6), 16),
    };
  }
  const rgb = text.match(/^rgba?\(([^)]+)\)$/i);
  if (rgb) {
    const parts = rgb[1].split(',').map((part) => Number(part.trim()));
    if (parts.length >= 3 && parts.slice(0, 3).every((part) => Number.isFinite(part))) {
      return { r: clamp(parts[0], 0, 255), g: clamp(parts[1], 0, 255), b: clamp(parts[2], 0, 255) };
    }
  }
  return { r: 108, g: 182, b: 255 };
}

function rgba(color, alpha) {
  return `rgba(${Math.round(color.r)}, ${Math.round(color.g)}, ${Math.round(color.b)}, ${alpha})`;
}

function shadeColor(color, factor) {
  return {
    r: clamp(color.r * factor, 0, 255),
    g: clamp(color.g * factor, 0, 255),
    b: clamp(color.b * factor, 0, 255),
  };
}

/* ------------------------------------------------------------------ */
/* Scene3D                                                             */
/* ------------------------------------------------------------------ */

export class Scene3D {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ onHover?: (info: object | null) => void }} [options]
   */
  constructor(canvas, { onHover } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onHover = typeof onHover === 'function' ? onHover : null;
    this.items = [];
    this.theme = 'dark';
    this.contrast = false;
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.ready = false;
    this.frame = 0;
    this.view = {
      yaw: -0.82,
      pitch: 0.52,
      zoom: 1,
      range: 6,
      target: { x: 0, y: 0, z: 0 },
      grid: 32,
    };
    this.dragging = false;
    this.moved = false;
    this.last = null;
    this.hoverItem = null;

    this.handleDown = this.handleDown.bind(this);
    this.handleMove = this.handleMove.bind(this);
    this.handleUp = this.handleUp.bind(this);
    this.handleWheel = this.handleWheel.bind(this);
    this.handleLeave = this.handleLeave.bind(this);

    canvas.addEventListener('pointerdown', this.handleDown);
    canvas.addEventListener('pointermove', this.handleMove);
    canvas.addEventListener('pointerup', this.handleUp);
    canvas.addEventListener('pointercancel', this.handleUp);
    canvas.addEventListener('pointerleave', this.handleLeave);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });

    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(canvas.parentElement);
    }
    this.resize();
  }

  /* ------------------------------ public API ----------------------------- */

  setItems(items) {
    this.items = Array.isArray(items) ? items.filter(Boolean) : [];
    this.hoverItem = null;
    this.draw();
  }

  setTheme(theme) {
    this.theme = theme === 'light' ? 'light' : 'dark';
    this.draw();
  }

  setContrast(enabled) {
    this.contrast = Boolean(enabled);
    this.draw();
  }

  resetView() {
    this.view.yaw = -0.82;
    this.view.pitch = 0.52;
    this.view.zoom = 1;
    this.view.range = 6;
    this.draw();
  }

  zoom(factor) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    this.view.zoom = clamp(this.view.zoom * factor, 0.2, 9);
    this.draw();
  }

  draw() {
    if (typeof requestAnimationFrame !== 'function') {
      this.render();
      return;
    }
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  /** Project a world point to CSS pixels. Valid before the first render. */
  screenPoint(x, y, z) {
    const projection = this.projection();
    return projection.project(x, y, z);
  }

  /* ------------------------------ sizing -------------------------------- */

  resize() {
    const parent = this.canvas.parentElement;
    const rect = parent && typeof parent.getBoundingClientRect === 'function'
      ? parent.getBoundingClientRect()
      : { width: 600, height: 400 };
    const width = Math.max(1, Math.round(rect.width || 600));
    const height = Math.max(1, Math.round(rect.height || 400));
    const ratio = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const dpr = Math.min(ratio, 2);

    if (width === this.width && height === this.height && dpr === this.dpr) {
      if (!this.ready) {
        this.ready = true;
        this.render();
      }
      return;
    }

    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    if (this.canvas.style) {
      this.canvas.style.width = `${width}px`;
      this.canvas.style.height = `${height}px`;
    }
    this.ready = width > 20 && height > 20;
    this.render();
  }

  /* ------------------------------ camera -------------------------------- */

  projection() {
    const width = this.width || 600;
    const height = this.height || 400;
    const { yaw, pitch, zoom, range, target } = this.view;
    const cosYaw = Math.cos(yaw);
    const sinYaw = Math.sin(yaw);
    const cosPitch = Math.cos(pitch);
    const sinPitch = Math.sin(pitch);
    const cx = width / 2;
    const cy = height / 2;
    const scale = (Math.min(width, height) / (2.7 * range)) * zoom;

    const project = (x, y, z) => {
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        return { x: NaN, y: NaN, depth: 0 };
      }
      const px = x - target.x;
      const py = y - target.y;
      const pz = (z - target.z) * (this.view.zScale || 1);
      /* Right vector and up vector for the orbit camera. */
      const sx = -sinYaw * px + cosYaw * py;
      const sy = -sinPitch * cosYaw * px - sinPitch * sinYaw * py + cosPitch * pz;
      const depth = cosPitch * cosYaw * px + cosPitch * sinYaw * py + sinPitch * pz;
      /* A small perspective term keeps near geometry a little larger. */
      const persp = clamp(1 + depth * 0.018, 0.55, 1.8);
      return {
        x: cx + sx * scale * persp,
        y: cy - sy * scale * persp,
        depth,
      };
    };

    return { project, cx, cy, scale, range, width, height };
  }

  /* ------------------------------ input --------------------------------- */

  handleDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    this.dragging = true;
    this.moved = false;
    this.last = { x: event.offsetX, y: event.offsetY };
    if (this.canvas.setPointerCapture && event.pointerId !== undefined) {
      try {
        this.canvas.setPointerCapture(event.pointerId);
      } catch {
        /* a stub canvas may not support capture */
      }
    }
    if (this.canvas.classList) this.canvas.classList.add('is-dragging');
  }

  handleMove(event) {
    const px = event.offsetX;
    const py = event.offsetY;
    if (this.dragging && this.last) {
      const dx = px - this.last.x;
      const dy = py - this.last.y;
      if (Math.abs(dx) + Math.abs(dy) > 1) this.moved = true;
      this.view.yaw -= dx * 0.0085;
      this.view.pitch = clamp(this.view.pitch + dy * 0.008, MIN_PITCH, MAX_PITCH);
      this.view.yaw %= TAU;
      this.last = { x: px, y: py };
      this.draw();
      return;
    }
    if (!this.onHover) return;
    const hit = this.hitTest(px, py);
    if (hit !== this.hoverItem) {
      this.hoverItem = hit;
      this.onHover(
        hit
          ? { item: hit.item, x: hit.item.x ?? null, y: hit.item.y ?? null, z: hit.item.z ?? null, screenX: hit.screenX, screenY: hit.screenY }
          : null,
      );
    }
  }

  handleUp(event) {
    this.dragging = false;
    this.last = null;
    if (this.canvas.classList) this.canvas.classList.remove('is-dragging');
    if (this.canvas.hasPointerCapture && event && event.pointerId !== undefined && this.canvas.hasPointerCapture(event.pointerId)) {
      try {
        this.canvas.releasePointerCapture(event.pointerId);
      } catch {
        /* ignored */
      }
    }
  }

  handleLeave() {
    this.dragging = false;
    this.last = null;
    if (this.hoverItem && this.onHover) {
      this.hoverItem = null;
      this.onHover(null);
    }
  }

  handleWheel(event) {
    if (event.cancelable) event.preventDefault();
    const factor = Math.exp(-event.deltaY * 0.0014);
    this.view.zoom = clamp(this.view.zoom * factor, 0.2, 9);
    this.draw();
  }

  hitTest(px, py) {
    const projection = this.projection();
    let best = null;
    let bestDistance = 14 * 14;
    for (const item of this.items) {
      if (item.visible === false) continue;
      if (item.kind !== 'point' && item.kind !== 'vector') continue;
      const screen = projection.project(item.kind === 'vector' ? 0 : item.x, item.kind === 'vector' ? 0 : item.y, item.kind === 'vector' ? 0 : item.z);
      const end = item.kind === 'vector' ? projection.project(item.x, item.y, item.z) : screen;
      const target = item.kind === 'vector' ? end : screen;
      const dx = target.x - px;
      const dy = target.y - py;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = { item, screenX: target.x, screenY: target.y };
      }
    }
    return best;
  }

  /* ------------------------------ colours ------------------------------- */

  palette() {
    const light = this.theme === 'light';
    const high = this.contrast;
    return {
      axis: light ? (high ? 'rgba(8, 18, 32, 0.95)' : 'rgba(35, 52, 74, 0.7)') : (high ? 'rgba(244, 249, 255, 0.95)' : 'rgba(206, 218, 234, 0.6)'),
      grid: light ? (high ? 'rgba(8, 18, 32, 0.28)' : 'rgba(35, 52, 74, 0.14)') : (high ? 'rgba(220, 235, 255, 0.24)' : 'rgba(180, 200, 226, 0.1)'),
      floor: light ? 'rgba(35, 52, 74, 0.055)' : 'rgba(170, 192, 222, 0.05)',
      text: light ? (high ? '#07121f' : 'rgba(30, 45, 65, 0.78)') : (high ? '#ffffff' : 'rgba(214, 226, 242, 0.72)'),
      label: light ? '#16273a' : '#e8f0fc',
      outline: light ? 'rgba(255, 255, 255, 0.9)' : 'rgba(6, 10, 16, 0.9)',
      mesh: light ? 'rgba(10, 25, 45, 0.16)' : 'rgba(0, 0, 0, 0.24)',
    };
  }

  /* ------------------------------ render -------------------------------- */

  render() {
    const { ctx, width: w, height: h } = this;
    if (!ctx || !w || !h || w < 2 || h < 2) return;
    const palette = this.palette();
    const projection = this.projection();

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    this.drawFloor(projection, palette);
    this.drawItems(projection, palette);
    this.drawAxes(projection, palette);
  }

  drawFloor(projection, palette) {
    const { ctx } = this;
    const range = this.view.range;
    const step = niceStep(range * 2, 8);
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = palette.floor;
    ctx.beginPath();
    if (this.view.pitch > MIN_PITCH + 0.01) {
      for (let value = -range; value <= range + step / 2; value += step) {
        const a = projection.project(value, -range, 0);
        const b = projection.project(value, range, 0);
        const c = projection.project(-range, value, 0);
        const d = projection.project(range, value, 0);
        if ([a, b, c, d].every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))) {
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.moveTo(c.x, c.y);
          ctx.lineTo(d.x, d.y);
        }
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  drawAxes(projection, palette) {
    const { ctx } = this;
    const range = this.view.range;
    const step = niceStep(range * 2, 7);
    const ends = [
      { name: 'x', a: [-range, 0, 0], b: [range, 0, 0] },
      { name: 'y', a: [0, -range, 0], b: [0, range, 0] },
      { name: 'z', a: [0, 0, -range], b: [0, 0, range] },
    ];

    ctx.save();
    ctx.lineWidth = this.contrast ? 1.6 : 1.2;
    ctx.strokeStyle = palette.axis;
    for (const axis of ends) {
      const a = projection.project(...axis.a);
      const b = projection.project(...axis.b);
      if (![a, b].every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))) continue;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      /* Arrowhead at the positive end. */
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - 8 * Math.cos(angle - 0.35), b.y - 8 * Math.sin(angle - 0.35));
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - 8 * Math.cos(angle + 0.35), b.y - 8 * Math.sin(angle + 0.35));
      ctx.stroke();

      ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = palette.label;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(axis.name, b.x + 12 * Math.cos(angle), b.y + 12 * Math.sin(angle));
    }

    /* Ticks along each axis, with small labels. */
    ctx.font = '10px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = palette.text;
    for (let value = -range + step; value < range - step / 2; value += step) {
      if (Math.abs(value) < step / 1000) continue;
      const text = tickLabel(value, step);
      const spot = projection.project(value, 0, 0);
      if (Number.isFinite(spot.x) && Number.isFinite(spot.y)) {
        ctx.beginPath();
        ctx.strokeStyle = palette.axis;
        ctx.moveTo(spot.x, spot.y - 3);
        ctx.lineTo(spot.x, spot.y + 3);
        ctx.stroke();
        if (projection.width > 420) {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(text, spot.x, spot.y + 5);
        }
      }
      const ySpot = projection.project(0, value, 0);
      if (Number.isFinite(ySpot.x) && Number.isFinite(ySpot.y)) {
        ctx.beginPath();
        ctx.strokeStyle = palette.axis;
        ctx.moveTo(ySpot.x - 3, ySpot.y);
        ctx.lineTo(ySpot.x + 3, ySpot.y);
        ctx.stroke();
        if (projection.width > 420) {
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, ySpot.x - 6, ySpot.y);
        }
      }
      const zSpot = projection.project(0, 0, value);
      if (Number.isFinite(zSpot.x) && Number.isFinite(zSpot.y)) {
        ctx.beginPath();
        ctx.strokeStyle = palette.axis;
        ctx.moveTo(zSpot.x - 3, zSpot.y);
        ctx.lineTo(zSpot.x + 3, zSpot.y);
        ctx.stroke();
        if (projection.width > 420) {
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(text, zSpot.x + 6, zSpot.y);
        }
      }
    }
    ctx.restore();
  }

  drawItems(projection, palette) {
    const items = this.items.filter((item) => item && item.visible !== false);
    const surfaces = items.filter((item) => item.kind === 'surface');
    const curves = items.filter((item) => item.kind === 'curve');
    const marks = items.filter((item) => item.kind === 'point' || item.kind === 'vector');

    for (const item of surfaces) this.drawSurface(item, projection, palette);
    for (const item of curves) this.drawCurve(item, projection, palette);
    for (const item of marks) this.drawMark(item, projection, palette);
  }

  drawSurface(item, projection, palette) {
    const { ctx } = this;
    const xMin = Number.isFinite(item.xMin) ? item.xMin : -this.view.range;
    const xMax = Number.isFinite(item.xMax) ? item.xMax : this.view.range;
    const yMin = Number.isFinite(item.yMin) ? item.yMin : -this.view.range;
    const yMax = Number.isFinite(item.yMax) ? item.yMax : this.view.range;
    if (xMax <= xMin || yMax <= yMin) return;
    const n = clamp(Math.round(item.grid || this.view.grid || 32), 12, 60);
    const base = parseColor(item.color || '#6cb6ff');
    const opacity = Number.isFinite(item.opacity) ? clamp(item.opacity, 0.05, 1) : 0.82;

    const values = [];
    let finiteCount = 0;
    for (let i = 0; i <= n; i += 1) {
      const row = [];
      const x = xMin + ((xMax - xMin) * i) / n;
      for (let j = 0; j <= n; j += 1) {
        const y = yMin + ((yMax - yMin) * j) / n;
        let z = NaN;
        try {
          z = item.evaluate(x, y);
        } catch {
          z = NaN;
        }
        if (!isFiniteNumber(z)) z = NaN;
        else finiteCount += 1;
        row.push(z);
      }
      values.push(row);
    }
    if (!finiteCount) return;

    const quads = [];
    const light = { x: -0.38, y: -0.55, z: 0.74 };
    for (let i = 0; i < n; i += 1) {
      const x0 = xMin + ((xMax - xMin) * i) / n;
      const x1 = xMin + ((xMax - xMin) * (i + 1)) / n;
      for (let j = 0; j < n; j += 1) {
        const z00 = values[i][j];
        const z10 = values[i + 1][j];
        const z01 = values[i][j + 1];
        const z11 = values[i + 1][j + 1];
        if (![z00, z10, z01, z11].every(Number.isFinite)) continue;
        const y0 = yMin + ((yMax - yMin) * j) / n;
        const y1 = yMin + ((yMax - yMin) * (j + 1)) / n;
        if (Math.abs(z00) > 1e7 || Math.abs(z11) > 1e7) continue;

        const p00 = projection.project(x0, y0, z00);
        const p10 = projection.project(x1, y0, z10);
        const p01 = projection.project(x0, y1, z01);
        const p11 = projection.project(x1, y1, z11);
        if (![p00, p10, p01, p11].every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))) {
          continue;
        }

        /* Surface normal from the two diagonal edges. */
        const ux = x1 - x0;
        const uy = 0;
        const uz = z10 - z00;
        const vx = 0;
        const vy = y1 - y0;
        const vz = z01 - z00;
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const length = Math.hypot(nx, ny, nz) || 1;
        nx /= length;
        ny /= length;
        nz /= length;
        const lambert = Math.abs(nx * light.x + ny * light.y + nz * light.z);
        const factor = 0.52 + 0.58 * lambert;
        const color = shadeColor(base, factor);
        const depth = (p00.depth + p10.depth + p01.depth + p11.depth) / 4;
        quads.push({ p00, p10, p11, p01, color, depth });
      }
    }

    quads.sort((a, b) => a.depth - b.depth);
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.lineJoin = 'round';
    for (const quad of quads) {
      ctx.beginPath();
      ctx.moveTo(quad.p00.x, quad.p00.y);
      ctx.lineTo(quad.p10.x, quad.p10.y);
      ctx.lineTo(quad.p11.x, quad.p11.y);
      ctx.lineTo(quad.p01.x, quad.p01.y);
      ctx.closePath();
      ctx.fillStyle = rgba(quad.color, 1);
      ctx.fill();
      ctx.strokeStyle = palette.mesh;
      ctx.lineWidth = this.contrast ? 0.7 : 0.45;
      ctx.stroke();
    }
    ctx.restore();
  }

  drawCurve(item, projection) {
    const { ctx } = this;
    const start = isFiniteNumber(item.tMin) ? item.tMin : -Math.PI * 2;
    const end = isFiniteNumber(item.tMax) ? item.tMax : Math.PI * 2;
    if (!(end > start)) return;
    const color = parseColor(item.color || '#ffb86b');
    const opacity = Number.isFinite(item.opacity) ? clamp(item.opacity, 0.1, 1) : 1;
    const samples = clamp(Math.round(item.samples || 500), 60, 2000);

    ctx.save();
    ctx.beginPath();
    ctx.strokeStyle = rgba(color, opacity);
    ctx.lineWidth = Number.isFinite(item.width) ? clamp(item.width, 0.5, 12) : 2.2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    let drawing = false;
    for (let i = 0; i <= samples; i += 1) {
      const t = start + ((end - start) * i) / samples;
      let point;
      try {
        point = item.evaluate(t);
      } catch {
        point = null;
      }
      if (!point || !isFiniteNumber(point.x) || !isFiniteNumber(point.y) || !isFiniteNumber(point.z)) {
        drawing = false;
        continue;
      }
      const screen = projection.project(point.x, point.y, point.z);
      if (!Number.isFinite(screen.x) || !Number.isFinite(screen.y)) {
        drawing = false;
        continue;
      }
      if (!drawing) {
        ctx.moveTo(screen.x, screen.y);
        drawing = true;
      } else {
        ctx.lineTo(screen.x, screen.y);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  drawMark(item, projection, palette) {
    const { ctx } = this;
    const color = parseColor(item.color || '#a78bfa');
    const isVector = item.kind === 'vector';
    const start = projection.project(0, 0, 0);
    const end = projection.project(item.x, item.y, item.z);
    if (!Number.isFinite(end.x) || !Number.isFinite(end.y)) return;

    ctx.save();
    if (isVector) {
      if (Number.isFinite(start.x) && Number.isFinite(start.y)) {
        ctx.beginPath();
        ctx.strokeStyle = rgba(color, 0.95);
        ctx.lineWidth = 2;
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();
        const angle = Math.atan2(end.y - start.y, end.x - start.x);
        ctx.beginPath();
        ctx.fillStyle = rgba(color, 0.95);
        ctx.moveTo(end.x, end.y);
        ctx.lineTo(end.x - 9 * Math.cos(angle - 0.4), end.y - 9 * Math.sin(angle - 0.4));
        ctx.lineTo(end.x - 9 * Math.cos(angle + 0.4), end.y - 9 * Math.sin(angle + 0.4));
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.beginPath();
      ctx.arc(end.x, end.y, 4.5, 0, TAU);
      ctx.fillStyle = rgba(color, 1);
      ctx.fill();
      ctx.strokeStyle = palette.outline;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    const label = item.label || (isVector ? `(${fmt(item.x)}, ${fmt(item.y)}, ${fmt(item.z)})` : `(${fmt(item.x)}, ${fmt(item.y)}, ${fmt(item.z)})`);
    if (label) {
      ctx.font = '11px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const textWidth = ctx.measureText(label).width;
      const boxX = end.x + 8;
      const boxY = end.y - 16;
      ctx.fillStyle = this.theme === 'light' ? 'rgba(255, 255, 255, 0.82)' : 'rgba(8, 12, 20, 0.78)';
      ctx.fillRect(boxX - 3, boxY - 7, textWidth + 6, 14);
      ctx.fillStyle = palette.label;
      ctx.fillText(label, boxX, boxY);
    }
    ctx.restore();
  }
}

function fmt(value) {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0';
  return String(Number(value.toPrecision(4)));
}
