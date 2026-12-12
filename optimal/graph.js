// graph.js — safe expression parser and canvas plotter for the graphing mode.

export class GraphError extends Error {}

/* ------------------------------------------------------------------ */
/* Expression parser                                                   */
/* ------------------------------------------------------------------ */

const FUNCTIONS = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  asinh: Math.asinh,
  acosh: Math.acosh,
  atanh: Math.atanh,
  sqrt: (x) => (x < 0 ? NaN : Math.sqrt(x)),
  cbrt: Math.cbrt,
  abs: Math.abs,
  ln: (x) => (x <= 0 ? NaN : Math.log(x)),
  log: (x) => (x <= 0 ? NaN : Math.log10(x)),
  lg: (x) => (x <= 0 ? NaN : Math.log10(x)),
  exp: Math.exp,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  sign: Math.sign,
};

const BINARY_FUNCTIONS = {
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
  mod: (a, b) => (b === 0 ? NaN : a % b),
};

function tokenize(source) {
  const tokens = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < source.length && /[0-9.]/.test(source[j])) j += 1;
      const text = source.slice(i, j);
      if ((text.match(/\./g) || []).length > 1) throw new GraphError(`Invalid number "${text}"`);
      const value = Number(text);
      if (!Number.isFinite(value)) throw new GraphError(`Invalid number "${text}"`);
      tokens.push({ type: 'number', value });
      i = j;
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let j = i;
      while (j < source.length && /[a-zA-Z0-9_]/.test(source[j])) j += 1;
      tokens.push({ type: 'name', value: source.slice(i, j).toLowerCase() });
      i = j;
      continue;
    }
    if ('+-*/^(),'.includes(ch)) {
      tokens.push({ type: 'symbol', value: ch });
      i += 1;
      continue;
    }
    throw new GraphError(`Unexpected character "${ch}"`);
  }
  return tokens;
}

class Parser {
  constructor(tokens) {
    this.tokens = tokens;
    this.index = 0;
  }

  peekSymbol(symbol) {
    const token = this.tokens[this.index];
    return token && token.type === 'symbol' && token.value === symbol;
  }

  takeSymbol(symbol) {
    if (!this.peekSymbol(symbol)) throw new GraphError(`Expected "${symbol}"`);
    this.index += 1;
  }

  startsValue() {
    const token = this.tokens[this.index];
    if (!token) return false;
    if (token.type === 'number' || token.type === 'name') return true;
    return token.type === 'symbol' && token.value === '(';
  }

  parseExpression() {
    let node = this.parseTerm();
    while (this.peekSymbol('+') || this.peekSymbol('-')) {
      const op = this.tokens[this.index].value;
      this.index += 1;
      node = { type: 'binary', op, left: node, right: this.parseTerm() };
    }
    return node;
  }

  parseTerm() {
    let node = this.parseUnary();
    for (;;) {
      if (this.peekSymbol('*') || this.peekSymbol('/')) {
        const op = this.tokens[this.index].value;
        this.index += 1;
        node = { type: 'binary', op, left: node, right: this.parseUnary() };
      } else if (this.startsValue()) {
        // Implicit multiplication: 2x, 3(x + 1), 2sin(x)
        node = { type: 'binary', op: '*', left: node, right: this.parseUnary() };
      } else {
        return node;
      }
    }
  }

  parseUnary() {
    if (this.peekSymbol('+') || this.peekSymbol('-')) {
      const op = this.tokens[this.index].value;
      this.index += 1;
      return { type: 'unary', op, arg: this.parseUnary() };
    }
    return this.parsePower();
  }

  parsePower() {
    const base = this.parsePrimary();
    if (this.peekSymbol('^')) {
      this.index += 1;
      return { type: 'binary', op: '^', left: base, right: this.parseUnary() };
    }
    return base;
  }

  parsePrimary() {
    const token = this.tokens[this.index];
    if (!token) throw new GraphError('Expression is incomplete');

    if (token.type === 'number') {
      this.index += 1;
      return { type: 'number', value: token.value };
    }

    if (token.type === 'symbol' && token.value === '(') {
      this.index += 1;
      const inner = this.parseExpression();
      this.takeSymbol(')');
      return inner;
    }

    if (token.type === 'name') {
      this.index += 1;
      const name = token.value;
      if (name === 'x') return { type: 'variable' };
      if (name === 'pi') return { type: 'number', value: Math.PI };
      if (name === 'e') return { type: 'number', value: Math.E };

      if (name in FUNCTIONS) {
        if (!this.peekSymbol('(')) throw new GraphError(`Use parentheses after ${name}`);
        this.index += 1;
        const arg = this.parseExpression();
        this.takeSymbol(')');
        return { type: 'call', name, args: [arg] };
      }
      if (name in BINARY_FUNCTIONS) {
        if (!this.peekSymbol('(')) throw new GraphError(`Use parentheses after ${name}`);
        this.index += 1;
        const first = this.parseExpression();
        this.takeSymbol(',');
        const second = this.parseExpression();
        this.takeSymbol(')');
        return { type: 'call', name, args: [first, second] };
      }
      throw new GraphError(`Unknown symbol "${name}"`);
    }

    throw new GraphError(`Unexpected "${token.value}"`);
  }
}

function evaluateNode(node, x) {
  switch (node.type) {
    case 'number':
      return node.value;
    case 'variable':
      return x;
    case 'unary':
      return node.op === '-' ? -evaluateNode(node.arg, x) : evaluateNode(node.arg, x);
    case 'binary':
      switch (node.op) {
        case '+':
          return evaluateNode(node.left, x) + evaluateNode(node.right, x);
        case '-':
          return evaluateNode(node.left, x) - evaluateNode(node.right, x);
        case '*':
          return evaluateNode(node.left, x) * evaluateNode(node.right, x);
        case '/':
          return evaluateNode(node.left, x) / evaluateNode(node.right, x);
        case '^':
          return Math.pow(evaluateNode(node.left, x), evaluateNode(node.right, x));
        default:
          return NaN;
      }
    case 'call': {
      const args = node.args.map((arg) => evaluateNode(arg, x));
      if (node.name in FUNCTIONS) return FUNCTIONS[node.name](args[0]);
      return BINARY_FUNCTIONS[node.name](args[0], args[1]);
    }
    default:
      return NaN;
  }
}

/**
 * Compile a function of x. Accepts input with or without a leading "y =".
 * Returns { source, evaluate(x) } and throws GraphError on bad input.
 */
export function compileExpression(input) {
  let source = String(input ?? '').trim();
  if (!source) throw new GraphError('Enter a function of x');
  source = source.replace(/^\s*y\s*=/i, '').trim();
  source = source
    .replace(/[\u2212\u2013\u2014]/g, '-')
    .replace(/\u00d7/g, '*')
    .replace(/\u00f7/g, '/')
    .replace(/\u03c0/g, 'pi');
  if (!source) throw new GraphError('Enter a function of x');

  const tokens = tokenize(source);
  const parser = new Parser(tokens);
  const tree = parser.parseExpression();
  if (parser.index !== tokens.length) throw new GraphError('Check the expression');

  const evaluate = (x) => {
    try {
      return evaluateNode(tree, x);
    } catch {
      return NaN;
    }
  };
  return { source, evaluate };
}

/* ------------------------------------------------------------------ */
/* Plot helpers                                                        */
/* ------------------------------------------------------------------ */

export function niceStep(range, target = 9) {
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
  if (value === 0) return '0';
  const abs = Math.abs(value);
  if (abs >= 1e7 || abs < 1e-4) {
    return value.toExponential(1).replace('e+', 'e').replace(/\.0e/, 'e');
  }
  const decimals = step < 1 ? Math.min(8, Math.ceil(-Math.log10(step))) : 0;
  return value.toFixed(decimals).replace(/\.?0+$/, '');
}

/* ------------------------------------------------------------------ */
/* Plot view                                                           */
/* ------------------------------------------------------------------ */

const MARGIN = 10;

export class GraphView {
  constructor(canvas, { onHover } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onHover = onHover;
    this.functions = [];
    this.view = { cx: 0, cy: 0, scale: 40 };
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.dragging = false;
    this.moved = false;
    this.last = null;
    this.ready = false;
    this.frame = 0;

    this.handleDown = this.handleDown.bind(this);
    this.handleMove = this.handleMove.bind(this);
    this.handleUp = this.handleUp.bind(this);
    this.handleWheel = this.handleWheel.bind(this);

    canvas.addEventListener('pointerdown', this.handleDown);
    canvas.addEventListener('pointermove', this.handleMove);
    canvas.addEventListener('pointerup', this.handleUp);
    canvas.addEventListener('pointercancel', this.handleUp);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    canvas.addEventListener('pointerleave', () => {
      if (this.onHover) this.onHover(null);
    });

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas.parentElement);
    this.resize();
  }

  setFunctions(functions) {
    this.functions = functions;
    this.draw();
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (width === this.width && height === this.height && dpr === this.dpr) return;

    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;

    if (!this.ready && width > 20 && height > 20) {
      this.ready = true;
      this.resetView();
    } else {
      this.draw();
    }
  }

  resetView() {
    const width = this.width || 600;
    this.view = { cx: 0, cy: 0, scale: width / 20 };
    this.draw();
  }

  zoom(factor, at) {
    const point = at || { x: this.width / 2, y: this.height / 2 };
    const before = this.worldAt(point.x, point.y);
    const scale = this.clampScale(this.view.scale * factor);
    this.view.scale = scale;
    this.view.cx = before.x - (point.x - this.width / 2) / scale;
    this.view.cy = before.y + (point.y - this.height / 2) / scale;
    this.draw();
  }

  clampScale(scale) {
    const min = 1e-6;
    const max = 1e6;
    return Math.min(max, Math.max(min, scale));
  }

  worldAt(px, py) {
    const { cx, cy, scale } = this.view;
    return {
      x: cx + (px - this.width / 2) / scale,
      y: cy - (py - this.height / 2) / scale,
    };
  }

  screenAt(x, y) {
    const { cx, cy, scale } = this.view;
    return {
      x: this.width / 2 + (x - cx) * scale,
      y: this.height / 2 - (y - cy) * scale,
    };
  }

  handleDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    this.dragging = true;
    this.moved = false;
    this.last = { x: event.offsetX, y: event.offsetY };
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.classList.add('is-dragging');
  }

  handleMove(event) {
    const px = event.offsetX;
    const py = event.offsetY;
    if (this.dragging && this.last) {
      const dx = px - this.last.x;
      const dy = py - this.last.y;
      if (Math.abs(dx) + Math.abs(dy) > 1) this.moved = true;
      this.view.cx -= dx / this.view.scale;
      this.view.cy += dy / this.view.scale;
      this.last = { x: px, y: py };
      this.draw();
      return;
    }
    if (this.onHover) {
      const point = this.worldAt(px, py);
      const values = this.functions
        .filter((fn) => fn.visible)
        .map((fn) => ({ color: fn.color, source: fn.source, y: fn.evaluate(point.x) }))
        .filter((item) => Number.isFinite(item.y));
      this.onHover({ x: point.x, values });
    }
  }

  handleUp(event) {
    this.dragging = false;
    this.last = null;
    this.canvas.classList.remove('is-dragging');
    if (this.canvas.hasPointerCapture(event.pointerId)) {
      this.canvas.releasePointerCapture(event.pointerId);
    }
  }

  handleWheel(event) {
    event.preventDefault();
    const factor = Math.exp(-event.deltaY * 0.0016);
    this.zoom(factor, { x: event.offsetX, y: event.offsetY });
  }

  draw() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  render() {
    const { ctx, width: w, height: h } = this;
    if (!w || !h || w < 2 || h < 2) return;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.018)';
    ctx.fillRect(0, 0, w, h);

    const { cx, cy, scale } = this.view;
    const xMin = cx - w / (2 * scale);
    const xMax = cx + w / (2 * scale);
    const yMin = cy - h / (2 * scale);
    const yMax = cy + h / (2 * scale);

    const major = niceStep(xMax - xMin, Math.max(4, Math.floor(w / 110)));
    const minor = major / 5;

    /* minor grid */
    const minorCount = (xMax - xMin) / minor + (yMax - yMin) / minor;
    if (minorCount < 500) {
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
      ctx.lineWidth = 1;
      for (let value = Math.ceil(xMin / minor) * minor; value <= xMax; value += minor) {
        const x = Math.round(w / 2 + (value - cx) * scale) + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let value = Math.ceil(yMin / minor) * minor; value <= yMax; value += minor) {
        const y = Math.round(h / 2 - (value - cy) * scale) + 0.5;
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
    }

    /* major grid */
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.085)';
    ctx.lineWidth = 1;
    for (let value = Math.ceil(xMin / major) * major; value <= xMax; value += major) {
      const x = Math.round(w / 2 + (value - cx) * scale) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let value = Math.ceil(yMin / major) * major; value <= yMax; value += major) {
      const y = Math.round(h / 2 - (value - cy) * scale) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    /* axes */
    const axisY = h / 2 + cy * scale;
    const axisX = w / 2 - cx * scale;
    const showAxisX = axisY >= MARGIN && axisY <= h - MARGIN;
    const showAxisY = axisX >= MARGIN && axisX <= w - MARGIN;

    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = 1.2;
    if (showAxisX) {
      const y = Math.round(axisY) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    if (showAxisY) {
      const x = Math.round(axisX) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    ctx.stroke();

    /* labels */
    ctx.font = '11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(210, 220, 235, 0.62)';
    const labelY = Math.min(h - 6, Math.max(14, axisY + 15));
    const labelX = Math.min(w - 6, Math.max(18, axisX - 7));

    const labelCount = (xMax - xMin) / major + (yMax - yMin) / major;
    if (labelCount < 80) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let value = Math.ceil(xMin / major) * major; value <= xMax; value += major) {
        if (Math.abs(value) < major / 1000) continue;
        const x = w / 2 + (value - cx) * scale;
        if (x < 14 || x > w - 14) continue;
        ctx.fillText(tickLabel(value, major), x, labelY);
      }

      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (let value = Math.ceil(yMin / major) * major; value <= yMax; value += major) {
        if (Math.abs(value) < major / 1000) continue;
        const y = h / 2 - (value - cy) * scale;
        if (y < 12 || y > h - 12) continue;
        ctx.fillText(tickLabel(value, major), showAxisY ? Math.min(w - 6, axisX - 8) : w - 6, y);
      }
    }

    /* curves */
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    for (const fn of this.functions) {
      if (!fn.visible) continue;
      ctx.beginPath();
      ctx.strokeStyle = fn.color;
      ctx.lineWidth = 2.1;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      let drawing = false;
      let lastScreenY = null;
      const stepPx = 0.5;
      for (let px = 0; px <= w + stepPx; px += stepPx) {
        const x = cx + (px - w / 2) / scale;
        const y = fn.evaluate(x);
        const py = h / 2 - (y - cy) * scale;
        const visible = Number.isFinite(py) && py > -h && py < 2 * h;
        if (!visible) {
          drawing = false;
          lastScreenY = null;
          continue;
        }
        if (drawing && lastScreenY !== null && Math.abs(py - lastScreenY) > h * 0.9) {
          drawing = false;
        }
        if (!drawing) {
          ctx.moveTo(px, py);
          drawing = true;
        } else {
          ctx.lineTo(px, py);
        }
        lastScreenY = py;
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}
