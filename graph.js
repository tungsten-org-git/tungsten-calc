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
/* Feature detection                                                   */
/* ------------------------------------------------------------------ */

const FEATURE_ORDER = ['x-intercept', 'y-intercept', 'maximum', 'minimum', 'inflection'];
const FEATURE_NAMES = {
  'x-intercept': 'x-intercept',
  'y-intercept': 'y-intercept',
  maximum: 'local maximum',
  minimum: 'local minimum',
  inflection: 'inflection point',
};
const FEATURE_SHORT_NAMES = {
  'x-intercept': 'x',
  'y-intercept': 'y',
  maximum: 'max',
  minimum: 'min',
  inflection: 'infl',
};

function safeEval(evaluate, x) {
  try {
    const y = evaluate(x);
    return Number.isFinite(y) ? y : null;
  } catch {
    return null;
  }
}

function featureNumber(value) {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0';
  const abs = Math.abs(value);
  if (abs >= 1e7 || abs < 1e-5) {
    return value
      .toExponential(4)
      .replace(/e\+/, 'e')
      .replace(/\.?0+e/, 'e');
  }
  return String(Number(value.toPrecision(6)));
}

function addFeature(list, type, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  list.push({ type, x, y, types: [type] });
}

/** Find a root in a bracket where the function changes sign. */
function rootBetween(evaluate, a, b, fa, fb) {
  if (fa === null || fb === null || fa === 0 || fb === 0) return null;
  if (Math.sign(fa) === Math.sign(fb)) return null;
  let lo = a;
  let hi = b;
  let flo = fa;
  const tolerance = 1e-7 * Math.max(1, Math.abs(fa), Math.abs(fb));
  for (let i = 0; i < 80; i += 1) {
    const mid = (lo + hi) / 2;
    const fm = safeEval(evaluate, mid);
    if (fm === null) return null;
    if (Math.abs(fm) <= tolerance) return { x: mid, y: fm };
    if (Math.sign(fm) === Math.sign(flo)) {
      lo = mid;
      flo = fm;
    } else {
      hi = mid;
    }
    if (hi - lo <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b))) break;
  }
  const x = (lo + hi) / 2;
  const y = safeEval(evaluate, x);
  if (y === null || Math.abs(y) > tolerance * 10) return null;
  return { x, y };
}

/** Golden-section search for a local minimum or maximum in a bracket. */
function goldenExtremum(evaluate, a, b, wantMin) {
  const phi = (Math.sqrt(5) - 1) / 2;
  let lo = a;
  let hi = b;
  let c = hi - phi * (hi - lo);
  let d = lo + phi * (hi - lo);
  let fc = safeEval(evaluate, c);
  let fd = safeEval(evaluate, d);
  if (fc === null || fd === null) return null;

  for (let i = 0; i < 70; i += 1) {
    const cBetter = wantMin ? fc < fd : fc > fd;
    if (cBetter) {
      hi = d;
      d = c;
      fd = fc;
      c = hi - phi * (hi - lo);
      fc = safeEval(evaluate, c);
    } else {
      lo = c;
      c = d;
      fc = fd;
      d = lo + phi * (hi - lo);
      fd = safeEval(evaluate, d);
    }
    if (fc === null || fd === null) return null;
    if (hi - lo <= 1e-11 * Math.max(1, Math.abs(a), Math.abs(b))) break;
  }

  const x = (lo + hi) / 2;
  const y = safeEval(evaluate, x);
  if (y === null) return null;
  const h = Math.max(1e-9, (b - a) / 1000);
  const left = safeEval(evaluate, x - h);
  const right = safeEval(evaluate, x + h);
  if (left === null || right === null) return null;
  /* Strict on a fine scale rejects flat plateaus and step-function edges. */
  if (wantMin ? !(y < left && y < right) : !(y > left && y > right)) return null;
  return { x, y };
}

/** Detect a jump or vertical asymptote close to a candidate feature. */
function hasJumpNear(evaluate, x, span) {
  const radius = Math.max(1e-9, Math.abs(span) * 1.5);
  const count = 128;
  const h = (2 * radius) / count;
  const values = [];
  for (let i = 0; i <= count; i += 1) {
    const value = safeEval(evaluate, x - radius + i * h);
    if (value === null) return true;
    values.push(value);
  }
  let low = values[0];
  let high = values[0];
  for (const value of values) {
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  const scale = Math.max(1, high - low);
  for (let i = 1; i < values.length; i += 1) {
    if (Math.abs(values[i] - values[i - 1]) > scale * 0.2) return true;
  }
  return false;
}

/** A true inflection has a near-zero second difference at a small scale. */
function isSmoothInflection(evaluate, x, span) {
  const h = Math.max(1e-9, Math.abs(span) * 0.01);
  const a = safeEval(evaluate, x - h);
  const b = safeEval(evaluate, x);
  const c = safeEval(evaluate, x + h);
  if (a === null || b === null || c === null) return false;
  const scale = Math.max(1, Math.abs(a), Math.abs(b), Math.abs(c));
  return Math.abs(c - 2 * b + a) <= scale * 1e-4;
}

/** Reject features that sit on a vertical asymptote or a jump. */
function looksContinuous(evaluate, x, span) {
  /* Use a very small step so a steep but continuous curve passes. */
  const h = Math.max(1e-9, Math.abs(span) * 1e-5);
  const a = safeEval(evaluate, x - h);
  const b = safeEval(evaluate, x);
  const c = safeEval(evaluate, x + h);
  if (a === null || b === null || c === null) return false;
  const scale = Math.max(1, Math.abs(a), Math.abs(b), Math.abs(c));
  return Math.abs(b - a) <= scale * 0.02 && Math.abs(c - b) <= scale * 0.02;
}

function secondDifference(evaluate, x, h) {
  const a = safeEval(evaluate, x - h);
  const b = safeEval(evaluate, x);
  const c = safeEval(evaluate, x + h);
  if (a === null || b === null || c === null) return null;
  return (c - 2 * b + a) / (h * h);
}

function inflectionBetween(evaluate, a, b, h) {
  let fa = secondDifference(evaluate, a, h);
  let fb = secondDifference(evaluate, b, h);
  if (fa === null || fb === null || Math.sign(fa) === Math.sign(fb)) return null;
  let lo = a;
  let hi = b;
  let flo = fa;
  const tolerance = 1e-7 * Math.max(1, Math.abs(fa), Math.abs(fb));
  for (let i = 0; i < 70; i += 1) {
    const mid = (lo + hi) / 2;
    const fm = secondDifference(evaluate, mid, h);
    if (fm === null) return null;
    if (Math.abs(fm) <= tolerance) return mid;
    if (Math.sign(fm) === Math.sign(flo)) {
      lo = mid;
      flo = fm;
    } else {
      hi = mid;
    }
    if (hi - lo <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b))) break;
  }
  return (lo + hi) / 2;
}

function mergeFeatures(features, xTolerance) {
  const sorted = [...features].sort(
    (a, b) => a.x - b.x || FEATURE_ORDER.indexOf(a.type) - FEATURE_ORDER.indexOf(b.type),
  );
  const merged = [];
  for (const feature of sorted) {
    const last = merged[merged.length - 1];
    if (last && Math.abs(feature.x - last.x) <= xTolerance) {
      for (const type of feature.types) {
        if (!last.types.includes(type)) last.types.push(type);
      }
      if (
        (feature.types.includes('x-intercept') || feature.types.includes('y-intercept')) &&
        Math.abs(feature.y) < Math.abs(last.y)
      ) {
        last.y = feature.y;
      }
      continue;
    }
    merged.push({ ...feature, types: [...feature.types] });
  }
  for (const feature of merged) {
    feature.types.sort((a, b) => FEATURE_ORDER.indexOf(a) - FEATURE_ORDER.indexOf(b));
    if (feature.types.includes('y-intercept')) feature.x = 0;
    if (feature.types.includes('x-intercept')) feature.y = 0;
    feature.type = feature.types[0];
    feature.short = feature.types.map((type) => FEATURE_SHORT_NAMES[type]).join('/');
    feature.label = `${feature.types.map((type) => FEATURE_NAMES[type]).join(' / ')} (${featureNumber(feature.x)}, ${featureNumber(feature.y)})`;
  }
  return merged;
}

/**
 * Find key features of a function of x in [xMin, xMax].
 * Returns an array of { type, types, x, y, short, label }.
 * This is pure and can be tested without a canvas.
 */
export function findFeatures(evaluate, xMin, xMax, { samples = 1600 } = {}) {
  if (typeof evaluate !== 'function') return [];
  if (!Number.isFinite(xMin) || !Number.isFinite(xMax) || xMax <= xMin) return [];

  const requested = Number.isFinite(samples) ? Math.round(samples) : 1600;
  const n = Math.max(40, Math.min(4000, requested));
  const step = (xMax - xMin) / n;
  const xs = new Float64Array(n + 1);
  const ys = new Array(n + 1);
  let maxAbsY = 0;

  for (let i = 0; i <= n; i += 1) {
    const x = xMin + i * step;
    xs[i] = x;
    const y = safeEval(evaluate, x);
    ys[i] = y;
    if (y !== null) maxAbsY = Math.max(maxAbsY, Math.abs(y));
  }

  const features = [];
  const sampleIndex = (x) => Math.max(0, Math.min(n, Math.round((x - xMin) / step)));
  const hasGapNear = (x, radius = 2) => {
    const center = sampleIndex(x);
    for (let i = Math.max(0, center - radius); i <= Math.min(n, center + radius); i += 1) {
      if (ys[i] === null) return true;
    }
    return false;
  };

  /* Isolated sample roots. Flat zero runs are ignored. */
  for (let i = 0; i <= n; i += 1) {
    if (ys[i] !== 0) continue;
    const before = i > 0 ? ys[i - 1] : null;
    const after = i < n ? ys[i + 1] : null;
    if ((before === null || before !== 0) && (after === null || after !== 0)) {
      addFeature(features, 'x-intercept', xs[i], 0);
    }
  }

  /* Sign-change roots. The final value check rejects asymptotes. */
  for (let i = 0; i < n; i += 1) {
    const fa = ys[i];
    const fb = ys[i + 1];
    if (fa === null || fb === null || fa === 0 || fb === 0) continue;
    if (Math.sign(fa) === Math.sign(fb)) continue;
    const root = rootBetween(evaluate, xs[i], xs[i + 1], fa, fb);
    if (root) addFeature(features, 'x-intercept', root.x, 0);
  }

  const yAtZero = xMin <= 0 && xMax >= 0 ? safeEval(evaluate, 0) : null;
  if (yAtZero !== null) addFeature(features, 'y-intercept', 0, yAtZero);

  /* Local extrema: find a sampled 3-point valley or peak, then refine it. */
  for (let i = 1; i < n; i += 1) {
    const a = ys[i - 1];
    const b = ys[i];
    const c = ys[i + 1];
    if (a === null || b === null || c === null) continue;
    const isMin = (b < a && b <= c) || (b <= a && b < c);
    const isMax = (b > a && b >= c) || (b >= a && b > c);
    if (!isMin && !isMax) continue;
    const ext = goldenExtremum(evaluate, xs[i - 1], xs[i + 1], isMin);
    if (
      !ext ||
      hasGapNear(ext.x) ||
      hasJumpNear(evaluate, ext.x, step * 4) ||
      !looksContinuous(evaluate, ext.x, step * 2)
    ) {
      continue;
    }
    addFeature(features, isMin ? 'minimum' : 'maximum', ext.x, ext.y);
  }

  /* A local extremum that touches the x-axis is also an x-intercept. */
  for (const feature of [...features]) {
    if (feature.type !== 'minimum' && feature.type !== 'maximum') continue;
    if (Math.abs(feature.y) > 1e-7) continue;
    const left = safeEval(evaluate, feature.x - step);
    const right = safeEval(evaluate, feature.x + step);
    if (left === null || right === null) continue;
    const localScale = Math.max(1, Math.abs(feature.y), Math.abs(left), Math.abs(right));
    if (Math.abs(feature.y) <= localScale * 1e-7) {
      addFeature(features, 'x-intercept', feature.x, 0);
    }
  }

  /*
   * Inflections: scan the second difference at interval midpoints. A
   * midpoint grid avoids losing a zero that lands exactly on a sample.
   */
  const curvatureFloor = (1e-12 * Math.max(1, maxAbsY)) / (step * step);
  const midSecond = new Array(n);
  for (let i = 0; i < n; i += 1) {
    midSecond[i] = secondDifference(evaluate, (xs[i] + xs[i + 1]) / 2, step);
  }
  for (let i = 0; i < n - 1; i += 1) {
    const left = midSecond[i];
    const right = midSecond[i + 1];
    if (left === null || right === null) continue;
    if (Math.abs(left) <= curvatureFloor && Math.abs(right) <= curvatureFloor) continue;
    if (Math.sign(left) === Math.sign(right)) continue;
    const a = (xs[i] + xs[i + 1]) / 2;
    const b = (xs[i + 1] + xs[i + 2]) / 2;
    const x = inflectionBetween(evaluate, a, b, step);
    if (
      x === null ||
      hasGapNear(x) ||
      hasJumpNear(evaluate, x, step * 4) ||
      !isSmoothInflection(evaluate, x, step * 2)
    ) {
      continue;
    }
    const y = safeEval(evaluate, x);
    if (y === null || !looksContinuous(evaluate, x, step * 2)) continue;
    addFeature(features, 'inflection', x, y);
  }

  return mergeFeatures(features, Math.max(1e-9, Math.abs(xMax - xMin) * 1e-5));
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
    this.features = [];
    this.pinned = null;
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
    canvas.addEventListener('pointercancel', (event) => this.handleUp(event, false));
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    canvas.addEventListener('pointerleave', () => {
      if (this.onHover) this.onHover(this.pinned || null);
    });

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas.parentElement);
    this.resize();
  }

  setFunctions(functions) {
    this.functions = functions;
    this.features = [];
    this.pinned = null;
    if (this.onHover) this.onHover(null);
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
    this.pinned = null;
    if (this.onHover) this.onHover(null);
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
    if (this.onHover) this.onHover(this.infoAt(px, py));
  }

  handleUp(event, allowPin = true) {
    const wasClick = allowPin && !this.moved;
    const px = event.offsetX;
    const py = event.offsetY;
    this.dragging = false;
    this.last = null;
    this.canvas.classList.remove('is-dragging');
    if (this.canvas.hasPointerCapture(event.pointerId)) {
      this.canvas.releasePointerCapture(event.pointerId);
    }
    if (wasClick) this.pinAt(px, py);
  }

  valuesAt(x) {
    return this.functions
      .filter((fn) => fn.visible && typeof fn.evaluate === 'function')
      .map((fn) => ({ color: fn.color, source: fn.source, y: fn.evaluate(x) }))
      .filter((item) => Number.isFinite(item.y));
  }

  /** Return the world point, function values and nearest feature at a screen point. */
  infoAt(px, py) {
    const point = this.worldAt(px, py);
    const values = this.valuesAt(point.x);

    let feature = null;
    let best = 18 * 18;
    for (const item of this.features) {
      const screen = this.screenAt(item.x, item.y);
      const dx = screen.x - px;
      const dy = screen.y - py;
      const distance = dx * dx + dy * dy;
      if (distance < best) {
        best = distance;
        feature = item;
      }
    }
    return { x: point.x, values, feature };
  }

  /** Pin a point or the nearest feature so the trace stays visible. */
  pinAt(px, py) {
    const info = this.infoAt(px, py);
    if (!info) return;
    const x = info.feature ? info.feature.x : info.x;
    this.pinned = {
      x,
      y: info.feature ? info.feature.y : null,
      values: this.valuesAt(x),
      feature: info.feature,
    };
    this.draw();
    if (this.onHover) this.onHover(this.pinned);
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

    /* Feature markers are computed for the current view. */
    const features = [];
    const sampleCount = Math.max(500, Math.min(2200, Math.round(w * 1.5)));
    for (const fn of this.functions) {
      if (!fn.visible || typeof fn.evaluate !== 'function') continue;
      for (const feature of findFeatures(fn.evaluate, xMin, xMax, { samples: sampleCount })) {
        if (feature.y < yMin || feature.y > yMax) continue;
        features.push({ ...feature, color: fn.color, source: fn.source });
      }
    }
    this.features = features;
    this.drawFeatureMarkers(features);
    this.drawPinned();
  }

  roundedRect(x, y, w, h, radius) {
    const ctx = this.ctx;
    const r = Math.min(radius, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  drawFeatureMarker(feature, sx, sy) {
    const ctx = this.ctx;
    const color = feature.color || '#e8f0fc';
    ctx.save();
    ctx.translate(sx, sy);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(7, 12, 20, 0.9)';
    ctx.fillStyle = color;
    ctx.beginPath();
    switch (feature.type) {
      case 'x-intercept':
        ctx.arc(0, 0, 3.3, 0, Math.PI * 2);
        break;
      case 'y-intercept':
        ctx.rect(-3, -3, 6, 6);
        break;
      case 'maximum':
        ctx.moveTo(0, -4);
        ctx.lineTo(4, 3);
        ctx.lineTo(-4, 3);
        ctx.closePath();
        break;
      case 'minimum':
        ctx.moveTo(0, 4);
        ctx.lineTo(4, -3);
        ctx.lineTo(-4, -3);
        ctx.closePath();
        break;
      default:
        ctx.moveTo(0, -4);
        ctx.lineTo(4, 0);
        ctx.lineTo(0, 4);
        ctx.lineTo(-4, 0);
        ctx.closePath();
        break;
    }
    ctx.fill();
    ctx.stroke();
    if (feature.types && feature.types.length > 1) {
      ctx.beginPath();
      ctx.arc(0, 0, 1.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fill();
    }
    ctx.restore();
  }

  drawFeatureMarkers(features) {
    if (!features.length) return;
    const { ctx, width: w, height: h } = this;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    ctx.font = '10px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    const boxes = [];
    let labels = 0;
    for (const feature of features) {
      const point = this.screenAt(feature.x, feature.y);
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
      this.drawFeatureMarker(feature, point.x, point.y);
      if (labels >= 90) continue;

      const text = feature.short || feature.type;
      const textWidth = ctx.measureText(text).width;
      const boxWidth = textWidth + 8;
      const boxHeight = 14;
      let boxX = point.x + 7;
      let boxY = point.y - 19;
      if (boxX + boxWidth > w - 2) boxX = point.x - boxWidth - 7;
      if (boxY < 2) boxY = point.y + 5;
      boxX = Math.max(2, Math.min(w - boxWidth - 2, boxX));
      boxY = Math.max(2, Math.min(h - boxHeight - 2, boxY));

      const box = { x: boxX, y: boxY, w: boxWidth, h: boxHeight };
      const overlaps = boxes.some(
        (other) =>
          box.x < other.x + other.w + 2 &&
          box.x + box.w + 2 > other.x &&
          box.y < other.y + other.h + 2 &&
          box.y + box.h + 2 > other.y,
      );
      if (overlaps) continue;
      boxes.push(box);
      labels += 1;

      this.roundedRect(box.x, box.y, box.w, box.h, 4);
      ctx.fillStyle = 'rgba(8, 12, 20, 0.84)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = 'rgba(232, 240, 252, 0.9)';
      ctx.fillText(text, box.x + 4, box.y + box.h / 2 + 0.5);
    }
    ctx.restore();
  }

  drawPinned() {
    const pinned = this.pinned;
    if (!pinned) return;
    const { ctx, width: w, height: h } = this;
    const x = this.screenAt(pinned.x, 0).x;
    if (!Number.isFinite(x) || x < 0 || x > w) return;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = 'rgba(220, 230, 245, 0.38)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(x) + 0.5, 0);
    ctx.lineTo(Math.round(x) + 0.5, h);
    ctx.stroke();
    ctx.setLineDash([]);

    if (pinned.feature) {
      const point = this.screenAt(pinned.feature.x, pinned.feature.y);
      ctx.beginPath();
      ctx.arc(point.x, point.y, 7, 0, Math.PI * 2);
      ctx.strokeStyle = pinned.feature.color || '#e8f0fc';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else {
      for (const value of pinned.values || []) {
        if (!Number.isFinite(value.y)) continue;
        const point = this.screenAt(pinned.x, value.y);
        if (point.y < -10 || point.y > h + 10) continue;
        ctx.beginPath();
        ctx.arc(point.x, point.y, 3, 0, Math.PI * 2);
        ctx.fillStyle = value.color || '#e8f0fc';
        ctx.fill();
        ctx.strokeStyle = 'rgba(7, 12, 20, 0.9)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}
