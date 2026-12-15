// graph.js — 2D plot engine. Expressions come from math.js; this file draws
// explicit, implicit, parametric, polar, inequality and point items.
import {
  MathError,
  compileLine,
  compileMath,
  formatNumber,
  quantile,
} from './math.js';

export class GraphError extends Error {}

/* ------------------------------------------------------------------ */
/* Expression compilation                                             */
/* ------------------------------------------------------------------ */

function toGraphError(error) {
  if (error instanceof GraphError) return error;
  if (error instanceof MathError) return new GraphError(error.message);
  return new GraphError(error && error.message ? error.message : 'Check the expression');
}

function realPart(value) {
  if (typeof value === 'number') return value;
  if (value && typeof value === 'object' && 're' in value && 'im' in value) {
    return Math.abs(value.im) < 1e-12 ? value.re : NaN;
  }
  return NaN;
}

/**
 * Compile a function of x. Accepts "y = ..." and a bare expression.
 * Returns { source, evaluate(x), compiled } and throws GraphError.
 */
export function compileExpression(input, options = {}) {
  let source = String(input ?? '').trim();
  if (!source) throw new GraphError('Enter a function of x');
  source = source.replace(/^\s*y\s*=/i, '').trim();
  if (!source) throw new GraphError('Enter a function of x');
  try {
    const compiled = compileLine(source, { angle: options.angle || 'rad', funcs: options.funcs });
    if (compiled.kind === 'value' && /^[a-z][a-z0-9_]*$/i.test(source)) {
      throw new GraphError(`Unknown symbol "${source.toLowerCase()}"`);
    }
    const allowed = new Set(['x', ...Object.keys(options.funcs || {})]);
    for (const name of compiled.variables || []) {
      if (!allowed.has(name)) throw new GraphError(`Unknown symbol "${name}"`);
    }
    const evaluate = (x) => {
      try {
        return realPart(compiled.evaluate({ x }));
      } catch {
        return NaN;
      }
    };
    return { source: compiled.source, evaluate, compiled };
  } catch (error) {
    throw toGraphError(error);
  }
}

/** Compile one graph line for the workspace. Keeps the rich description. */
export function compileGraphLine(input, options = {}) {
  try {
    return compileLine(input, options);
  } catch (error) {
    throw toGraphError(error);
  }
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

  for (let i = 0; i <= n; i += 1) {
    if (ys[i] !== 0) continue;
    const before = i > 0 ? ys[i - 1] : null;
    const after = i < n ? ys[i + 1] : null;
    if ((before === null || before !== 0) && (after === null || after !== 0)) {
      addFeature(features, 'x-intercept', xs[i], 0);
    }
  }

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
/* Implicit curves, inequalities and intersections                     */
/* ------------------------------------------------------------------ */

function interpolateZero(a, b) {
  const total = Math.abs(a) + Math.abs(b);
  return total === 0 ? 0.5 : Math.abs(a) / total;
}

/**
 * Draw an implicit curve with marching squares. `evaluate(x, y)` returns the
 * signed difference; the curve is where it is zero.
 */
export function marchingSquares(evaluate, xMin, xMax, yMin, yMax, cellsX = 160, cellsY = 120) {
  const segments = [];
  const nx = Math.max(8, Math.min(400, Math.round(cellsX)));
  const ny = Math.max(8, Math.min(320, Math.round(cellsY)));
  const dx = (xMax - xMin) / nx;
  const dy = (yMax - yMin) / ny;
  const values = [];
  for (let i = 0; i <= nx; i += 1) {
    const row = new Float64Array(ny + 1);
    const x = xMin + i * dx;
    for (let j = 0; j <= ny; j += 1) {
      try {
        row[j] = evaluate(x, yMin + j * dy);
      } catch {
        row[j] = NaN;
      }
    }
    values.push(row);
  }

  for (let i = 0; i < nx; i += 1) {
    const x0 = xMin + i * dx;
    const x1 = x0 + dx;
    for (let j = 0; j < ny; j += 1) {
      const y0 = yMin + j * dy;
      const y1 = y0 + dy;
      const a = values[i][j]; // bottom-left
      const b = values[i + 1][j]; // bottom-right
      const c = values[i + 1][j + 1]; // top-right
      const d = values[i][j + 1]; // top-left
      if (![a, b, c, d].every(Number.isFinite)) continue;
      const inside = [a <= 0, b <= 0, c <= 0, d <= 0];
      const count = inside.filter(Boolean).length;
      if (count === 0 || count === 4) continue;
      const points = [];
      if (inside[0] !== inside[1]) points.push({ x: x0 + dx * interpolateZero(a, b), y: y0 });
      if (inside[1] !== inside[2]) points.push({ x: x1, y: y0 + dy * interpolateZero(b, c) });
      if (inside[2] !== inside[3]) points.push({ x: x1 - dx * interpolateZero(c, d), y: y1 });
      if (inside[3] !== inside[0]) points.push({ x: x0, y: y1 - dy * interpolateZero(d, a) });
      for (let k = 0; k + 1 < points.length; k += 2) segments.push([points[k], points[k + 1]]);
    }
  }
  return segments;
}

/**
 * Find intersection points of pairs of explicit functions.
 * Returns [{x,y,indexA,indexB}].
 */
export function findIntersections(functions, xMin, xMax, { samples = 900, max = 80 } = {}) {
  const pairs = [];
  const usable = functions.filter((fn) => typeof fn.evaluate === 'function');
  for (let i = 0; i < usable.length; i += 1) {
    for (let j = i + 1; j < usable.length; j += 1) pairs.push([i, j]);
  }
  const found = [];
  const step = (xMax - xMin) / samples;
  for (const [i, j] of pairs) {
    const fa = usable[i].evaluate;
    const fb = usable[j].evaluate;
    const diff = (x) => {
      const a = safeEval(fa, x);
      const b = safeEval(fb, x);
      return a === null || b === null ? null : a - b;
    };
    let previous = diff(xMin);
    for (let k = 1; k <= samples; k += 1) {
      const x = xMin + k * step;
      const current = diff(x);
      if (previous !== null && current !== null && previous !== 0 && current !== 0 && Math.sign(previous) !== Math.sign(current)) {
        const root = rootBetween(diff, x - step, x, previous, current);
        if (root) {
          const y = safeEval(fa, root.x);
          if (y !== null && found.length < max) {
            const near = found.some((item) => Math.abs(item.x - root.x) < step * 0.6 && Math.abs(item.y - y) < step * 0.6);
            if (!near) found.push({ x: root.x, y, indexA: i, indexB: j });
          }
        }
      }
      previous = current;
      if (found.length >= max) return found;
    }
  }
  return found;
}

/**
 * Find intersections for any pair of curve kinds. Explicit pairs keep the
 * root-refined findIntersections path; this handles implicit, parametric and
 * polar curves by intersecting sampled polylines.
 */
export function findCurveIntersections(items, bounds, { samples = 320, max = 80 } = {}) {
  const { xMin, xMax, yMin, yMax } = bounds;
  const curves = [];
  const addLine = (index, item, points) => {
    if (points.length > 1) curves.push({ index, item, lines: [points] });
  };

  items.forEach((item, index) => {
    if (!item || item.visible === false) return;
    const kind = item.kind || 'explicit';
    if (kind === 'explicit') {
      const points = [];
      for (let i = 0; i <= samples; i += 1) {
        const x = xMin + ((xMax - xMin) * i) / samples;
        let y = NaN;
        try {
          y = typeof item.evaluate === 'function' ? item.evaluate(x) : NaN;
        } catch {
          y = NaN;
        }
        if (Number.isFinite(y)) points.push({ x, y });
      }
      addLine(index, item, points);
      return;
    }
    if (kind === 'parametric' && item.compiled) {
      const points = [];
      const tMin = Number.isFinite(item.tMin) ? item.tMin : 0;
      const tMax = Number.isFinite(item.tMax) ? item.tMax : Math.PI * 2;
      for (let i = 0; i <= samples; i += 1) {
        const t = tMin + ((tMax - tMin) * i) / samples;
        try {
          points.push({
            x: realPart(item.compiled.evaluateX({ t, theta: t })),
            y: realPart(item.compiled.evaluateY({ t, theta: t })),
          });
        } catch {
          /* skip this sample */
        }
      }
      addLine(index, item, points);
      return;
    }
    if (kind === 'polar' && item.compiled) {
      const points = [];
      for (let i = 0; i <= samples; i += 1) {
        const theta = (Math.PI * 2 * i) / samples;
        try {
          const r = realPart(item.compiled.evaluate({ theta, t: theta }));
          points.push({ x: r * Math.cos(theta), y: r * Math.sin(theta) });
        } catch {
          /* skip this sample */
        }
      }
      addLine(index, item, points);
      return;
    }
    if ((kind === 'implicit' || kind === 'inequality') && item.compiled) {
      const segments = marchingSquares(
        (x, y) => {
          try {
            return realPart(item.compiled.evaluate({ x, y }));
          } catch {
            return NaN;
          }
        },
        xMin,
        xMax,
        yMin,
        yMax,
        90,
        70,
      );
      if (segments.length) curves.push({ index, item, lines: segments.map(([a, b]) => [a, b]) });
    }
  });

  const found = [];
  const tolerance = Math.max(1e-7, (xMax - xMin) * 1e-4);
  for (let i = 0; i < curves.length; i += 1) {
    for (let j = i + 1; j < curves.length; j += 1) {
      const a = curves[i];
      const b = curves[j];
      if ((a.item.kind || 'explicit') === 'explicit' && (b.item.kind || 'explicit') === 'explicit') continue;
      for (const lineA of a.lines) {
        for (const lineB of b.lines) {
          for (let p = 0; p + 1 < lineA.length; p += 1) {
            for (let q = 0; q + 1 < lineB.length; q += 1) {
              const point = segmentIntersection(lineA[p], lineA[p + 1], lineB[q], lineB[q + 1]);
              if (!point) continue;
              if (found.some((other) => Math.hypot(other.x - point.x, other.y - point.y) < tolerance)) continue;
              found.push({ ...point, indexA: a.index, indexB: b.index });
              if (found.length >= max) return found;
            }
          }
        }
      }
    }
  }
  return found;
}

function segmentIntersection(a, b, c, d) {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const denominator = rx * sy - ry * sx;
  if (Math.abs(denominator) < 1e-12) return null;
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / denominator;
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / denominator;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a.x + t * rx, y: a.y + t * ry };
}

/* ------------------------------------------------------------------ */
/* Plot view                                                           */
/* ------------------------------------------------------------------ */

const MARGIN = 10;

function hexToRgb(color) {
  const match = String(color || '').match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) return { r: 108, g: 182, b: 255 };
  const raw = match[1].length === 3 ? match[1].split('').map((ch) => ch + ch).join('') : match[1];
  return {
    r: parseInt(raw.slice(0, 2), 16),
    g: parseInt(raw.slice(2, 4), 16),
    b: parseInt(raw.slice(4, 6), 16),
  };
}

function withAlpha(color, alpha) {
  const rgb = hexToRgb(color);
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

function toDash(style) {
  if (style === 'dashed') return [7, 5];
  if (style === 'dotted') return [2, 4];
  return [];
}

export class GraphView {
  constructor(canvas, { onHover, onPointDrag, onPointDragEnd, onAfterRender } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onHover = onHover;
    this.onPointDrag = onPointDrag;
    this.onPointDragEnd = onPointDragEnd;
    this.onAfterRender = onAfterRender;
    this.items = [];
    this.functions = [];
    this.scope = {};
    this.features = [];
    this.intersections = [];
    this.pinned = null;
    this.view = { cx: 0, cy: 0, scale: 40 };
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.dragging = false;
    this.dragPoint = null;
    this.moved = false;
    this.last = null;
    this.pointers = new Map();
    this.pinch = null;
    this.ready = false;
    this.frame = 0;
    this.theme = 'dark';
    this.contrast = false;
    this.hover = null;
    this.showFeatures = true;
    this.showIntersections = true;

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
      this.hover = null;
      if (this.onHover) this.onHover(this.pinned || null);
    });

    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(canvas.parentElement);
    }
    this.resize();
  }

  setItems(items) {
    this.items = Array.isArray(items) ? items : [];
    this.features = [];
    this.intersections = [];
    this.pinned = null;
    if (this.onHover) this.onHover(null);
    this.draw();
  }

  /* Old API kept for the tests and simple hosts. */
  setFunctions(functions) {
    this.functions = functions;
    this.items = (functions || []).map((fn, index) => ({
      id: fn.id ?? index,
      kind: 'explicit',
      source: fn.source || 'f(x)',
      evaluate: fn.evaluate,
      visible: fn.visible !== false,
      color: fn.color || '#6cb6ff',
      width: 2.1,
      opacity: 1,
      dash: 'solid',
    }));
    this.features = [];
    this.pinned = null;
    if (this.onHover) this.onHover(null);
    this.draw();
  }

  setScope(scope) {
    this.scope = scope || {};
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

  /** Fit all visible items into the view, including curves that are not y = f(x). */
  zoomFit() {
    const w = this.width || 600;
    const h = this.height || 400;
    const xMin = this.view.cx - w / (2 * this.view.scale);
    const xMax = this.view.cx + w / (2 * this.view.scale);
    const yMin = this.view.cy - h / (2 * this.view.scale);
    const yMax = this.view.cy + h / (2 * this.view.scale);
    const xs = [];
    const ys = [];
    const add = (x, y) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (Math.abs(x) > 1e7 || Math.abs(y) > 1e7) return;
      xs.push(x);
      ys.push(y);
    };

    for (const item of this.items) {
      if (item.visible === false) continue;
      if (item.kind === 'explicit' || !item.kind) {
        for (let i = 0; i <= 240; i += 1) {
          const x = xMin + ((xMax - xMin) * i) / 240;
          add(x, this.evaluateExplicit(item, x));
        }
      } else if (item.kind === 'point') {
        add(item.x, item.y);
      } else if (item.kind === 'parametric' && item.compiled) {
        const tMin = Number.isFinite(item.tMin) ? item.tMin : 0;
        const tMax = Number.isFinite(item.tMax) ? item.tMax : Math.PI * 2;
        for (let i = 0; i <= 300; i += 1) {
          const t = tMin + ((tMax - tMin) * i) / 300;
          try {
            add(
              realPart(item.compiled.evaluateX({ ...this.scope, t, theta: t })),
              realPart(item.compiled.evaluateY({ ...this.scope, t, theta: t })),
            );
          } catch {
            /* skip this sample */
          }
        }
      } else if (item.kind === 'polar' && item.compiled) {
        for (let i = 0; i <= 300; i += 1) {
          const theta = (Math.PI * 2 * i) / 300;
          try {
            const r = realPart(item.compiled.evaluate({ ...this.scope, theta, t: theta }));
            add(r * Math.cos(theta), r * Math.sin(theta));
          } catch {
            /* skip this sample */
          }
        }
      } else if ((item.kind === 'implicit' || item.kind === 'inequality') && item.compiled) {
        const segments = marchingSquares(
          (x, y) => {
            try {
              return realPart(item.compiled.evaluate({ ...this.scope, x, y }));
            } catch {
              return NaN;
            }
          },
          xMin,
          xMax,
          yMin,
          yMax,
          80,
          60,
        );
        for (const [a, b] of segments) {
          add(a.x, a.y);
          add(b.x, b.y);
        }
      }
    }

    if (xs.length < 2) {
      this.resetView();
      return;
    }
    const xLow = quantile(xs, 0.02);
    const xHigh = quantile(xs, 0.98);
    const yLow = quantile(ys, 0.02);
    const yHigh = quantile(ys, 0.98);
    const xSpan = Math.max(1e-6, xHigh - xLow);
    const ySpan = Math.max(1e-6, yHigh - yLow);
    const scale = Math.min(w / (xSpan * 1.15), h / (ySpan * 1.15));
    this.view = {
      cx: (xLow + xHigh) / 2,
      cy: (yLow + yHigh) / 2,
      scale: this.clampScale(scale),
    };
    this.draw();
  }

  /** Equal-axis view with 20 units across the smaller side. */
  zoomSquare() {
    const w = this.width || 600;
    const h = this.height || 400;
    this.view.scale = this.clampScale(Math.min(w, h) / 20);
    this.draw();
  }

  getViewState() {
    return { cx: this.view.cx, cy: this.view.cy, scale: this.view.scale };
  }

  setViewState(state) {
    if (!state || typeof state !== 'object') return;
    if (Number.isFinite(state.cx)) this.view.cx = state.cx;
    if (Number.isFinite(state.cy)) this.view.cy = state.cy;
    if (Number.isFinite(state.scale) && state.scale > 0) {
      this.view.scale = this.clampScale(state.scale);
    }
    /* Keep a restored view when the canvas gets its first real size. */
    this.ready = true;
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

  evaluateExplicit(item, x) {
    if (typeof item.evaluate === 'function') {
      try {
        const value = item.evaluate(x);
        return typeof value === 'number' ? value : NaN;
      } catch {
        return NaN;
      }
    }
    if (item.compiled) {
      try {
        const value = item.compiled.evaluate({ ...this.scope, x });
        return typeof value === 'number' ? value : realPart(value);
      } catch {
        return NaN;
      }
    }
    return NaN;
  }

  screenPointFor(item) {
    if (item.kind === 'point') {
      let x = item.x;
      let y = item.y;
      if (!Number.isFinite(x) && item.compiled && typeof item.compiled.evaluateX === 'function') {
        x = realPart(item.compiled.evaluateX({ ...this.scope }));
      }
      if (!Number.isFinite(y) && item.compiled && typeof item.compiled.evaluateY === 'function') {
        y = realPart(item.compiled.evaluateY({ ...this.scope }));
      }
      return { x, y };
    }
    return null;
  }

  handleDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    const px = event.offsetX;
    const py = event.offsetY;
    if (typeof this.canvas.setPointerCapture === 'function') {
      try {
        this.canvas.setPointerCapture(event.pointerId);
      } catch {
        /* the pointer can already be gone */
      }
    }
    this.pointers.set(event.pointerId, { x: px, y: py });
    if (this.pointers.size === 2) {
      if (this.dragPoint) {
        const dragged = this.dragPoint;
        this.dragPoint = null;
        if (this.onPointDragEnd) this.onPointDragEnd(dragged);
      }
      this.dragging = false;
      this.moved = true;
      this.last = null;
      this.beginPinch();
      this.canvas.classList.add('is-dragging');
      return;
    }
    if (this.pointers.size > 2) return;
    let best = null;
    let bestDistance = 14 * 14;
    for (const item of this.items) {
      if (item.visible === false || item.kind !== 'point' || item.draggable === false) continue;
      const world = this.screenPointFor(item);
      if (!world || !Number.isFinite(world.x) || !Number.isFinite(world.y)) continue;
      const screen = this.screenAt(world.x, world.y);
      const dx = screen.x - px;
      const dy = screen.y - py;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = item;
      }
    }
    if (best) {
      this.dragPoint = best;
      this.dragging = false;
      this.moved = false;
      this.canvas.classList.add('is-dragging');
      return;
    }
    this.dragging = true;
    this.moved = false;
    this.last = { x: px, y: py };
    this.canvas.classList.add('is-dragging');
  }

  beginPinch() {
    const points = [...this.pointers.values()];
    if (points.length < 2) {
      this.pinch = null;
      return;
    }
    const [a, b] = points;
    this.pinch = {
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
  }

  handleMove(event) {
    const px = event.offsetX;
    const py = event.offsetY;
    if (this.pointers.has(event.pointerId)) {
      this.pointers.set(event.pointerId, { x: px, y: py });
    }
    if (this.pointers.size >= 2) {
      if (!this.pinch) this.beginPinch();
      if (!this.pinch) return;
      const [a, b] = [...this.pointers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      const dx = midX - this.pinch.midX;
      const dy = midY - this.pinch.midY;
      if (dx || dy) {
        this.view.cx -= dx / this.view.scale;
        this.view.cy += dy / this.view.scale;
      }
      const factor =
        this.pinch.distance > 0 && distance > 0 ? distance / this.pinch.distance : 1;
      if (Math.abs(factor - 1) > 1e-4) {
        this.zoom(factor, { x: midX, y: midY });
      } else if (dx || dy) {
        this.draw();
      }
      this.pinch = { distance, midX, midY };
      this.moved = true;
      return;
    }
    if (this.dragPoint) {
      const point = this.worldAt(px, py);
      if (this.onPointDrag) this.onPointDrag(this.dragPoint, point.x, point.y);
      this.draw();
      return;
    }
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
    this.hover = { x: px, y: py };
    if (this.onHover) this.onHover(this.infoAt(px, py));
  }

  handleUp(event, allowPin = true) {
    const pinching = Boolean(this.pinch) || this.pointers.size >= 2;
    this.pointers.delete(event.pointerId);
    if (pinching) allowPin = false;
    if (this.pointers.size >= 2) {
      this.beginPinch();
      return;
    }
    if (this.pointers.size === 1) {
      this.pinch = null;
      this.dragging = true;
      this.moved = true;
      this.dragPoint = null;
      this.last = { ...this.pointers.values().next().value };
      this.canvas.classList.remove('is-dragging');
      if (this.canvas.hasPointerCapture?.(event.pointerId)) {
        this.canvas.releasePointerCapture(event.pointerId);
      }
      return;
    }
    this.pinch = null;
    if (this.dragPoint) {
      const dragged = this.dragPoint;
      this.dragPoint = null;
      if (this.onPointDragEnd) this.onPointDragEnd(dragged);
      this.canvas.classList.remove('is-dragging');
      if (this.canvas.hasPointerCapture(event.pointerId)) {
        this.canvas.releasePointerCapture(event.pointerId);
      }
      return;
    }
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
    const items = this.items.length
      ? this.items.filter((item) => item.visible !== false && (item.kind === 'explicit' || !item.kind))
      : this.functions.filter((fn) => fn.visible).map((fn) => ({ ...fn, kind: 'explicit' }));
    return items
      .map((item) => ({ color: item.color, source: item.source, y: this.evaluateExplicit(item, x) }))
      .filter((item) => Number.isFinite(item.y));
  }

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
    if (typeof requestAnimationFrame !== 'function') {
      this.render();
      return;
    }
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  }

  palette() {
    if (this.theme === 'light') {
      return {
        grid: this.contrast ? 'rgba(10, 25, 45, 0.28)' : 'rgba(20, 40, 65, 0.08)',
        gridMinor: this.contrast ? 'rgba(10, 25, 45, 0.14)' : 'rgba(20, 40, 65, 0.035)',
        axis: this.contrast ? 'rgba(10, 25, 45, 0.95)' : 'rgba(20, 40, 65, 0.42)',
        label: this.contrast ? '#07121f' : 'rgba(30, 45, 65, 0.72)',
        bg: 'rgba(255, 255, 255, 0.2)',
        markerStroke: 'rgba(255, 255, 255, 0.9)',
        box: 'rgba(255, 255, 255, 0.92)',
        boxText: '#07121f',
      };
    }
    return {
      grid: this.contrast ? 'rgba(235, 245, 255, 0.24)' : 'rgba(255, 255, 255, 0.085)',
      gridMinor: this.contrast ? 'rgba(235, 245, 255, 0.12)' : 'rgba(255, 255, 255, 0.04)',
      axis: this.contrast ? 'rgba(244, 249, 255, 0.95)' : 'rgba(255, 255, 255, 0.34)',
      label: this.contrast ? '#ffffff' : 'rgba(210, 220, 235, 0.62)',
      bg: 'rgba(255, 255, 255, 0.018)',
      markerStroke: 'rgba(7, 12, 20, 0.9)',
      box: 'rgba(8, 12, 20, 0.88)',
      boxText: 'rgba(240, 247, 255, 0.96)',
    };
  }

  render() {
    const { ctx, width: w, height: h } = this;
    if (!w || !h || w < 2 || h < 2) return;
    const palette = this.palette();

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, w, h);

    const { cx, cy, scale } = this.view;
    const xMin = cx - w / (2 * scale);
    const xMax = cx + w / (2 * scale);
    const yMin = cy - h / (2 * scale);
    const yMax = cy + h / (2 * scale);

    const major = niceStep(xMax - xMin, Math.max(4, Math.floor(w / 110)));
    const minor = major / 5;

    const minorCount = (xMax - xMin) / minor + (yMax - yMin) / minor;
    if (minorCount < 500) {
      ctx.beginPath();
      ctx.strokeStyle = palette.gridMinor;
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

    ctx.beginPath();
    ctx.strokeStyle = palette.grid;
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

    const axisY = h / 2 + cy * scale;
    const axisX = w / 2 - cx * scale;
    const showAxisX = axisY >= MARGIN && axisY <= h - MARGIN;
    const showAxisY = axisX >= MARGIN && axisX <= w - MARGIN;

    ctx.beginPath();
    ctx.strokeStyle = palette.axis;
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

    ctx.font = '11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = palette.label;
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

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();

    /* Shading first, then curves, then markers. */
    for (const item of this.items) {
      if (item.visible === false) continue;
      if (item.kind === 'inequality') this.drawInequality(item, { xMin, xMax, yMin, yMax, w, h });
    }
    for (const item of this.items) {
      if (item.visible === false) continue;
      if (item.kind === 'implicit') this.drawImplicit(item);
      else if (item.kind === 'parametric') this.drawParametric(item);
      else if (item.kind === 'polar') this.drawPolar(item);
      else if (item.kind === 'explicit' || !item.kind) this.drawExplicit(item);
    }
    for (const item of this.items) {
      if (item.visible === false) continue;
      if (item.kind === 'point') this.drawPoint(item);
    }
    ctx.restore();

    /* Features and intersections are computed for the current view. */
    const features = [];
    const sampleCount = Math.max(500, Math.min(2200, Math.round(w * 1.5)));
    if (this.showFeatures) {
      for (const item of this.items) {
        if (item.visible === false) continue;
        if (item.kind !== 'explicit' && item.kind) continue;
        const evaluate = (x) => this.evaluateExplicit(item, x);
        for (const feature of findFeatures(evaluate, xMin, xMax, { samples: sampleCount })) {
          if (feature.y < yMin || feature.y > yMax) continue;
          features.push({ ...feature, color: item.color, source: item.source });
        }
      }
    }
    this.features = features;
    if (this.showFeatures) this.drawFeatureMarkers(features);

    if (this.showIntersections) {
      const explicit = this.items.filter(
        (item) => item.visible !== false && (item.kind === 'explicit' || !item.kind),
      );
      this.intersections = findIntersections(
        explicit.map((item) => ({ evaluate: (x) => this.evaluateExplicit(item, x) })),
        xMin,
        xMax,
        { samples: Math.max(400, Math.min(1200, Math.round(w))) },
      );
      const generic = findCurveIntersections(this.items, { xMin, xMax, yMin, yMax }, { max: 60 });
      const tolerance = Math.max(1e-7, (xMax - xMin) * 1e-3);
      for (const point of generic) {
        if (this.intersections.some((other) => Math.hypot(other.x - point.x, other.y - point.y) < tolerance)) continue;
        this.intersections.push(point);
      }
      this.drawIntersections(this.intersections);
    } else {
      this.intersections = [];
    }
    this.drawPinned();
    if (this.onAfterRender) {
      this.onAfterRender({ features: this.features, intersections: this.intersections });
    }
  }

  itemStyle(item) {
    const ctx = this.ctx;
    ctx.strokeStyle = withAlpha(item.color || '#6cb6ff', Number.isFinite(item.opacity) ? item.opacity : 1);
    ctx.lineWidth = Number.isFinite(item.width) ? item.width : 2.1;
    ctx.setLineDash(toDash(item.dash));
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
  }

  drawExplicit(item) {
    const { ctx, width: w, height: h } = this;
    const { cx, cy, scale } = this.view;
    ctx.save();
    this.itemStyle(item);
    ctx.beginPath();
    let drawing = false;
    let lastScreenY = null;
    const stepPx = 0.5;
    for (let px = 0; px <= w + stepPx; px += stepPx) {
      const x = cx + (px - w / 2) / scale;
      const y = this.evaluateExplicit(item, x);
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
    ctx.restore();
    this.drawLabel(item, item.labelX ?? null, item.labelY ?? null);
  }

  drawParametric(item) {
    const { ctx } = this;
    const scope = this.scope;
    const tMin = Number.isFinite(item.tMin) ? item.tMin : 0;
    const tMax = Number.isFinite(item.tMax) ? item.tMax : Math.PI * 2;
    const samples = 700;
    ctx.save();
    this.itemStyle(item);
    ctx.beginPath();
    let drawing = false;
    for (let i = 0; i <= samples; i += 1) {
      const t = tMin + ((tMax - tMin) * i) / samples;
      let x = NaN;
      let y = NaN;
      try {
        x = realPart(item.compiled.evaluateX({ ...scope, t, theta: t }));
        y = realPart(item.compiled.evaluateY({ ...scope, t, theta: t }));
      } catch {
        x = NaN;
      }
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        drawing = false;
        continue;
      }
      const screen = this.screenAt(x, y);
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
    if (item.label) {
      const t = tMin <= 0 && tMax >= 0 ? 0 : (tMin + tMax) / 2;
      try {
        this.drawLabel(
          item,
          realPart(item.compiled.evaluateX({ ...scope, t, theta: t })),
          realPart(item.compiled.evaluateY({ ...scope, t, theta: t })),
        );
      } catch {
        /* no label point */
      }
    }
  }

  drawPolar(item) {
    const { ctx } = this;
    const scope = this.scope;
    const tMin = Number.isFinite(item.tMin) ? item.tMin : 0;
    const tMax = Number.isFinite(item.tMax) ? item.tMax : Math.PI * 2;
    const samples = 900;
    ctx.save();
    this.itemStyle(item);
    ctx.beginPath();
    let drawing = false;
    for (let i = 0; i <= samples; i += 1) {
      const theta = tMin + ((tMax - tMin) * i) / samples;
      let r = NaN;
      try {
        r = realPart(item.compiled.evaluate({ ...scope, theta, t: theta }));
      } catch {
        r = NaN;
      }
      const x = r * Math.cos(theta);
      const y = r * Math.sin(theta);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        drawing = false;
        continue;
      }
      const screen = this.screenAt(x, y);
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
    if (item.label) {
      try {
        const r = realPart(item.compiled.evaluate({ ...scope, theta: 0, t: 0 }));
        this.drawLabel(item, r, 0);
      } catch {
        /* no label point */
      }
    }
  }

  drawImplicit(item) {
    const { ctx } = this;
    const { cx, cy, scale } = this.view;
    const w = this.width;
    const h = this.height;
    const xMin = cx - w / (2 * scale);
    const xMax = cx + w / (2 * scale);
    const yMin = cy - h / (2 * scale);
    const yMax = cy + h / (2 * scale);
    const cellsX = Math.max(40, Math.min(260, Math.round(w / 3)));
    const cellsY = Math.max(40, Math.min(200, Math.round(h / 3)));
    const segments = marchingSquares(
      (x, y) => {
        try {
          return realPart(item.compiled.evaluate({ ...this.scope, x, y }));
        } catch {
          return NaN;
        }
      },
      xMin,
      xMax,
      yMin,
      yMax,
      cellsX,
      cellsY,
    );
    ctx.save();
    this.itemStyle(item);
    ctx.beginPath();
    for (const [a, b] of segments) {
      const p = this.screenAt(a.x, a.y);
      const q = this.screenAt(b.x, b.y);
      if (![p.x, p.y, q.x, q.y].every(Number.isFinite)) continue;
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
    }
    ctx.stroke();
    ctx.restore();
    if (item.label && segments.length) {
      const [a, b] = segments[Math.floor(segments.length / 2)];
      this.drawLabel(item, (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
  }

  drawInequality(item, bounds) {
    const { ctx } = this;
    const { xMin, xMax, yMin, yMax, w, h } = bounds;
    const color = item.color || '#6cb6ff';
    const alpha = Math.min(0.45, Math.max(0.08, (Number.isFinite(item.fillOpacity) ? item.fillOpacity : 0.24) * (Number.isFinite(item.opacity) ? item.opacity : 1)));
    const scope = this.scope;
    const evaluate = (scopeValues) => {
      try {
        return realPart(item.compiled.evaluate(scopeValues));
      } catch {
        return NaN;
      }
    };
    const satisfies = (value) => {
      if (!Number.isFinite(value)) return false;
      switch (item.compiled.op) {
        case '<':
          return value < 0;
        case '<=':
          return value <= 0;
        case '>':
          return value > 0;
        case '>=':
          return value >= 0;
        default:
          return false;
      }
    };

    ctx.save();
    ctx.fillStyle = withAlpha(color, alpha);
    const left = item.compiled.left.replace(/\s+/g, '');
    const right = item.compiled.right.replace(/\s+/g, '');
    const rightHasY = /(^|[^a-z])y([^a-z]|$)/i.test(right);
    const leftHasY = /(^|[^a-z])y([^a-z]|$)/i.test(left);

    /* y < f(x) and y > f(x): shade the whole half-plane with a clean edge. */
    if ((left === 'y' && !rightHasY) || (right === 'y' && !leftHasY)) {
      const yExpr = left === 'y' ? item.compiled.evaluateRight : item.compiled.evaluateLeft;
      const yOnLeft = left === 'y';
      const op = item.compiled.op;
      const below = (yOnLeft && (op === '<' || op === '<=')) || (!yOnLeft && (op === '>' || op === '>='));
      ctx.beginPath();
      const step = 2;
      let started = false;
      for (let px = 0; px <= w + step; px += step) {
        const x = xMin + (px / w) * (xMax - xMin);
        let y = NaN;
        try {
          y = realPart(yExpr({ ...scope, x }));
        } catch {
          y = NaN;
        }
        const py = Number.isFinite(y) ? this.screenAt(x, y).y : below ? 0 : h;
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.lineTo(w, below ? h : 0);
      ctx.lineTo(0, below ? h : 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      if (item.label) {
        try {
          this.drawLabel(item, this.view.cx, realPart(yExpr({ ...scope, x: this.view.cx })));
        } catch {
          /* no label point */
        }
      }
      return;
    }

    /* Vertical half-planes such as x > 0. */
    if ((left === 'x' && !rightHasY) || (right === 'x' && !leftHasY)) {
      const xExpr = left === 'x' ? item.compiled.evaluateRight : item.compiled.evaluateLeft;
      let edge = 0;
      try {
        edge = realPart(xExpr({ ...scope }));
      } catch {
        edge = 0;
      }
      const op = item.compiled.op;
      const leftSide = (left === 'x' && (op === '>' || op === '>=')) || (right === 'x' && (op === '<' || op === '<='));
      const px = this.screenAt(edge, 0).x;
      ctx.fillRect(leftSide ? 0 : px, 0, leftSide ? px : w - px, h);
      ctx.restore();
      if (item.label) this.drawLabel(item, edge, this.view.cy);
      return;
    }

    /* General implicit inequality: coarse pixel cells. */
    const step = 4;
    let labelPoint = null;
    for (let px = 0; px < w; px += step) {
      const x = xMin + (px / w) * (xMax - xMin);
      for (let py = 0; py < h; py += step) {
        const y = yMax - (py / h) * (yMax - yMin);
        if (satisfies(evaluate({ ...scope, x, y }))) {
          ctx.fillRect(px, py, step, step);
          if (!labelPoint) labelPoint = { x, y };
        }
      }
    }
    ctx.restore();
    if (item.label && labelPoint) this.drawLabel(item, labelPoint.x, labelPoint.y);
  }

  drawPoint(item) {
    const world = this.screenPointFor(item);
    if (!world || !Number.isFinite(world.x) || !Number.isFinite(world.y)) return;
    const screen = this.screenAt(world.x, world.y);
    if (!Number.isFinite(screen.x) || !Number.isFinite(screen.y)) return;
    const { ctx } = this;
    const palette = this.palette();
    ctx.save();
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = item.color || '#ffb86b';
    ctx.fill();
    ctx.strokeStyle = palette.markerStroke;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    if (item.label) {
      ctx.font = '11px "Segoe UI", system-ui, sans-serif';
      const text = item.label;
      const width = ctx.measureText(text).width;
      const boxX = screen.x + 9;
      const boxY = screen.y - 9;
      ctx.fillStyle = palette.box;
      ctx.fillRect(boxX - 3, boxY - 8, width + 6, 16);
      ctx.fillStyle = palette.boxText;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, boxX, boxY);
    }
    ctx.restore();
  }

  drawLabel(item, x, y) {
    if (!item.label) return;
    let worldX = x;
    let worldY = y;
    if (!Number.isFinite(worldX)) {
      const mid = this.view.cx;
      worldX = mid;
      worldY = this.evaluateExplicit(item, mid);
    }
    if (!Number.isFinite(worldY)) return;
    const screen = this.screenAt(worldX, worldY);
    if (!Number.isFinite(screen.x) || !Number.isFinite(screen.y)) return;
    const { ctx } = this;
    const palette = this.palette();
    ctx.save();
    ctx.font = '11px "Segoe UI", system-ui, sans-serif';
    const width = ctx.measureText(item.label).width;
    const boxX = screen.x + 7;
    const boxY = screen.y - 18;
    ctx.fillStyle = palette.box;
    ctx.fillRect(boxX - 3, boxY - 8, width + 6, 16);
    ctx.fillStyle = palette.boxText;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.label, boxX, boxY);
    ctx.restore();
  }

  drawIntersections(intersections) {
    if (!intersections.length) return;
    const { ctx } = this;
    const palette = this.palette();
    const drawn = [];
    ctx.save();
    for (const point of intersections) {
      const screen = this.screenAt(point.x, point.y);
      if (!Number.isFinite(screen.x) || !Number.isFinite(screen.y)) continue;
      if (screen.x < 0 || screen.x > this.width || screen.y < 0 || screen.y > this.height) continue;
      if (drawn.some((spot) => Math.hypot(spot.x - screen.x, spot.y - screen.y) < 7)) continue;
      drawn.push(screen);
      if (drawn.length > 24) break;
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, 4.2, 0, Math.PI * 2);
      ctx.strokeStyle = palette.boxText;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, 2, 0, Math.PI * 2);
      ctx.fillStyle = palette.boxText;
      ctx.fill();
    }
    ctx.restore();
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
    const palette = this.palette();
    const color = feature.color || '#e8f0fc';
    ctx.save();
    ctx.translate(sx, sy);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = palette.markerStroke;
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
    const palette = this.palette();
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
      const pinnedFeature = this.pinned && this.pinned.feature;
      const focused =
        (pinnedFeature && Math.abs(pinnedFeature.x - feature.x) < 1e-9 && Math.abs(pinnedFeature.y - feature.y) < 1e-9) ||
        (this.hover && Math.hypot(point.x - this.hover.x, point.y - this.hover.y) < 48);
      if (!focused || labels >= 90) continue;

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
      ctx.fillStyle = palette.box;
      ctx.fill();
      ctx.strokeStyle = 'rgba(127, 150, 180, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = palette.boxText;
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
    const palette = this.palette();

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = palette.label;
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
        ctx.strokeStyle = palette.markerStroke;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Formatting helpers for the UI                                       */
/* ------------------------------------------------------------------ */

export function formatGraphValue(value) {
  if (typeof value !== 'number') return formatNumber(value);
  if (!Number.isFinite(value)) return '—';
  return formatNumber(value, 6);
}

export { compileMath, compileLine };
