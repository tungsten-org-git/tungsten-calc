// math.js — expression parser and numeric engine for Tungsten Calculator.
//
// The engine is dependency-free and runs in the browser and in Node. It
// supports real and complex arithmetic, lists, matrices, calculus, statistics,
// probability distributions and least-squares regressions. Rendering code
// lives in graph.js and scene3d.js; this file has no DOM access.

export class MathError extends Error {}

/* ------------------------------------------------------------------ */
/* Values                                                              */
/* ------------------------------------------------------------------ */

const MARK = '__tungsten';

export function complex(re = 0, im = 0) {
  return { [MARK]: 'complex', re, im };
}

export function isComplex(value) {
  return Boolean(value && typeof value === 'object' && value[MARK] === 'complex');
}

export function isMatrix(value) {
  return Boolean(value && typeof value === 'object' && value[MARK] === 'matrix');
}

export function matrix(rows) {
  if (!Array.isArray(rows) || rows.length === 0) throw new MathError('A matrix needs at least one row');
  const width = rows[0].length;
  if (!width) throw new MathError('A matrix needs at least one column');
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== width) throw new MathError('Every matrix row must have the same length');
    for (const cell of row) if (typeof cell !== 'number' || !Number.isFinite(cell)) throw new MathError('Matrix entries must be finite numbers');
  }
  return { [MARK]: 'matrix', rows: rows.map((row) => [...row]) };
}

export function matrixRows(value) {
  if (!isMatrix(value)) throw new MathError('Expected a matrix');
  return value.rows;
}

const isList = (value) => Array.isArray(value);

function isScalar(value) {
  return typeof value === 'number' || isComplex(value);
}

function toComplex(value) {
  if (isComplex(value)) return value;
  if (typeof value === 'number') return complex(value, 0);
  throw new MathError('Expected a number');
}

function realPart(value) {
  if (isComplex(value)) return value.re;
  if (typeof value === 'number') return value;
  throw new MathError('Expected a number');
}

export function isReal(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function cleanComplex(value) {
  if (Math.abs(value.im) < 1e-14) return value.re;
  return value;
}

export function add(a, b) {
  if (isMatrix(a) || isMatrix(b)) {
    if (!isMatrix(a) || !isMatrix(b)) throw new MathError('Add two matrices of the same size');
    const A = a.rows;
    const B = b.rows;
    if (A.length !== B.length || A[0].length !== B[0].length) throw new MathError('Matrix sizes must match');
    return matrix(A.map((row, i) => row.map((cell, j) => cell + B[i][j])));
  }
  if (isList(a) || isList(b)) return elementwise(a, b, add, 'add');
  if (isComplex(a) || isComplex(b)) {
    const A = toComplex(a);
    const B = toComplex(b);
    return cleanComplex(complex(A.re + B.re, A.im + B.im));
  }
  return a + b;
}

export function sub(a, b) {
  if (isMatrix(a) || isMatrix(b)) {
    if (!isMatrix(a) || !isMatrix(b)) throw new MathError('Subtract two matrices of the same size');
    const A = a.rows;
    const B = b.rows;
    if (A.length !== B.length || A[0].length !== B[0].length) throw new MathError('Matrix sizes must match');
    return matrix(A.map((row, i) => row.map((cell, j) => cell - B[i][j])));
  }
  if (isList(a) || isList(b)) return elementwise(a, b, sub, 'subtract');
  if (isComplex(a) || isComplex(b)) {
    const A = toComplex(a);
    const B = toComplex(b);
    return cleanComplex(complex(A.re - B.re, A.im - B.im));
  }
  return a - b;
}

export function mul(a, b) {
  if (isMatrix(a) || isMatrix(b)) {
    if (isMatrix(a) && isMatrix(b)) {
      const A = a.rows;
      const B = b.rows;
      if (A[0].length !== B.length) throw new MathError('Matrix sizes do not multiply');
      const out = A.map((row) =>
        B[0].map((_, j) => row.reduce((sum, cell, k) => sum + cell * B[k][j], 0)),
      );
      return matrix(out);
    }
    if (isMatrix(a)) return matrix(a.rows.map((row) => row.map((cell) => mul(cell, b))));
    return matrix(b.rows.map((row) => row.map((cell) => mul(a, cell))));
  }
  if (isList(a) || isList(b)) return elementwise(a, b, mul, 'multiply');
  if (isComplex(a) || isComplex(b)) {
    const A = toComplex(a);
    const B = toComplex(b);
    return cleanComplex(complex(A.re * B.re - A.im * B.im, A.re * B.im + A.im * B.re));
  }
  return a * b;
}

export function div(a, b) {
  if (isMatrix(a)) {
    if (isMatrix(b)) throw new MathError('Divide a matrix by a number');
    return matrix(a.rows.map((row) => row.map((cell) => cell / b)));
  }
  if (isMatrix(b)) throw new MathError('Divide a matrix by a number');
  if (isList(a) || isList(b)) return elementwise(a, b, div, 'divide');
  if (isComplex(a) || isComplex(b)) {
    const A = toComplex(a);
    const B = toComplex(b);
    const d = B.re * B.re + B.im * B.im;
    if (d === 0) return complex(NaN, NaN);
    return cleanComplex(complex((A.re * B.re + A.im * B.im) / d, (A.im * B.re - A.re * B.im) / d));
  }
  return a / b;
}

export function pow(a, b) {
  if (isMatrix(a) || isMatrix(b)) throw new MathError('Powers of matrices are not supported');
  if (isList(a) || isList(b)) return elementwise(a, b, pow, 'raise to a power');
  if (isComplex(a) || isComplex(b)) {
    const A = toComplex(a);
    const B = toComplex(b);
    if (A.re === 0 && A.im === 0) {
      if (B.re === 0 && B.im === 0) return 1;
      return B.im === 0 && B.re > 0 ? 0 : complex(NaN, NaN);
    }
    const r = Math.hypot(A.re, A.im);
    const theta = Math.atan2(A.im, A.re);
    const logR = Math.log(r);
    const re = Math.exp(B.re * logR - B.im * theta);
    const angle = B.im * logR + B.re * theta;
    return cleanComplex(complex(re * Math.cos(angle), re * Math.sin(angle)));
  }
  if (a < 0 && !Number.isInteger(b)) return NaN;
  if (a === 0 && b < 0) return Infinity;
  return Math.pow(a, b);
}

export function neg(a) {
  if (isMatrix(a)) return matrix(a.rows.map((row) => row.map((cell) => -cell)));
  if (isList(a)) return a.map((cell) => -cell);
  if (isComplex(a)) return complex(-a.re, -a.im);
  return -a;
}

function elementwise(a, b, op, verb) {
  const A = isList(a) ? a : [a];
  const B = isList(b) ? b : [b];
  if (A.length !== B.length && A.length !== 1 && B.length !== 1) {
    throw new MathError(`Cannot ${verb} lists of different lengths`);
  }
  const length = Math.max(A.length, B.length);
  const out = [];
  for (let i = 0; i < length; i += 1) out.push(op(A[A.length === 1 ? 0 : i], B[B.length === 1 ? 0 : i]));
  return out;
}

function compareValue(a, b) {
  if (isComplex(a) || isComplex(b)) {
    const A = toComplex(a);
    const B = toComplex(b);
    return Math.abs(A.re - B.re) < 1e-12 && Math.abs(A.im - B.im) < 1e-12;
  }
  return Math.abs(a - b) < 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));
}

export function truthy(value) {
  if (isComplex(value)) return truthy(cleanComplex(value));
  if (isList(value) || isMatrix(value)) throw new MathError('A condition must be a number');
  if (typeof value !== 'number' || Number.isNaN(value)) return false;
  return value > 0.5;
}

/* ------------------------------------------------------------------ */
/* Scalar extras                                                       */
/* ------------------------------------------------------------------ */

function gamma(z) {
  const C = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
  let x = z - 1;
  let a = C[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i += 1) a += C[i] / (x + i);
  return Math.sqrt(2 * Math.PI) * t ** (x + 0.5) * Math.exp(-t) * a;
}

function lgamma(z) {
  return Math.log(Math.abs(gamma(z)));
}

function factorial(n) {
  if (Number.isInteger(n) && n >= 0 && n < 171) {
    let out = 1;
    for (let i = 2; i <= n; i += 1) out *= i;
    return out;
  }
  if (n < 0 && Number.isInteger(n)) return NaN;
  return gamma(n + 1);
}

function erf(x) {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-ax * ax);
  return sign * y;
}

function normalPdf(x, mu = 0, sigma = 1) {
  if (!(sigma > 0)) return NaN;
  const z = (x - mu) / sigma;
  return Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI));
}

function normalCdf(x, mu = 0, sigma = 1) {
  if (!(sigma > 0)) return NaN;
  return 0.5 * (1 + erf((x - mu) / (sigma * Math.SQRT2)));
}

function invNormal(p, mu = 0, sigma = 1) {
  if (!(p > 0 && p < 1) || !(sigma > 0)) return NaN;
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const plow = 0.02425;
  let q;
  let r;
  let x;
  if (p < plow) {
    q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= 1 - plow) {
    q = p - 0.5;
    r = q * q;
    x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  } else {
    q = Math.sqrt(-2 * Math.log(1 - p));
    x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  /* One Halley step removes the approximation error. */
  const e = normalCdf(x) - p;
  const u = e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2);
  x -= u / (1 + (x * u) / 2);
  return mu + sigma * x;
}

function betacf(a, b, x) {
  const MAX = 200;
  const EPS = 3e-12;
  const FPMIN = 1e-300;
  let qab = a + b;
  let qap = a + 1;
  let qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAX; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function incompleteBeta(a, b, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log1p(-x));
  if (x < (a + 1) / (a + b + 2)) return (bt * betacf(a, b, x)) / a;
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

function lowerGamma(a, x) {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 0; n < 300; n += 1) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-13) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - lgamma(a));
  }
  let b = x + 1 - a;
  let c = 1 / 1e-300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 300; i += 1) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-13) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}

function tPdf(x, df) {
  if (!(df > 0)) return NaN;
  return (
    Math.exp(lgamma((df + 1) / 2) - lgamma(df / 2)) /
    Math.sqrt(df * Math.PI) *
    (1 + (x * x) / df) ** (-(df + 1) / 2)
  );
}

function tCdf(x, df) {
  if (!(df > 0)) return NaN;
  const tail = 0.5 * incompleteBeta(df / 2, 0.5, df / (df + x * x));
  return x < 0 ? tail : 1 - tail;
}

function chi2Pdf(x, df) {
  if (!(df > 0) || x < 0) return 0;
  return Math.exp((df / 2 - 1) * Math.log(x) - x / 2 - (df / 2) * Math.LN2 - lgamma(df / 2));
}

function chi2Cdf(x, df) {
  if (!(df > 0)) return NaN;
  if (x <= 0) return 0;
  return lowerGamma(df / 2, x / 2);
}

function binomialPdf(k, n, p) {
  if (!Number.isInteger(n) || n < 0 || !Number.isInteger(k) || k < 0 || k > n || p < 0 || p > 1) return NaN;
  if (p === 0) return k === 0 ? 1 : 0;
  if (p === 1) return k === n ? 1 : 0;
  return Math.exp(lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1) + k * Math.log(p) + (n - k) * Math.log1p(-p));
}

function binomialCdf(k, n, p) {
  if (!Number.isInteger(n) || n < 0) return NaN;
  const top = Math.floor(k);
  if (top < 0) return 0;
  if (top >= n) return 1;
  let sum = 0;
  for (let i = 0; i <= top; i += 1) sum += binomialPdf(i, n, p);
  return Math.min(1, sum);
}

function poissonPdf(k, lambda) {
  if (!Number.isInteger(k) || k < 0 || !(lambda >= 0)) return NaN;
  if (lambda === 0) return k === 0 ? 1 : 0;
  return Math.exp(k * Math.log(lambda) - lambda - lgamma(k + 1));
}

function poissonCdf(k, lambda) {
  if (!(lambda >= 0)) return NaN;
  const top = Math.floor(k);
  if (top < 0) return 0;
  let sum = 0;
  for (let i = 0; i <= top; i += 1) sum += poissonPdf(i, lambda);
  return Math.min(1, sum);
}

function uniformPdf(x, a = 0, b = 1) {
  if (!(b > a)) return NaN;
  return x >= a && x <= b ? 1 / (b - a) : 0;
}

function uniformCdf(x, a = 0, b = 1) {
  if (!(b > a)) return NaN;
  if (x < a) return 0;
  if (x > b) return 1;
  return (x - a) / (b - a);
}

function numericDerivative(fn, x, order = 1) {
  const scale = Math.max(1, Math.abs(x));
  if (order === 1) {
    const h = 1e-4 * scale;
    const d1 = (fn(x + h) - fn(x - h)) / (2 * h);
    const d2 = (fn(x + h / 2) - fn(x - h / 2)) / h;
    return (4 * d2 - d1) / 3;
  }
  if (order === 2) {
    const h = 1e-3 * scale;
    return (fn(x + h) - 2 * fn(x) + fn(x - h)) / (h * h);
  }
  const h = 1e-3 * scale;
  return (numericDerivative(fn, x + h, order - 1) - numericDerivative(fn, x - h, order - 1)) / (2 * h);
}

function adaptiveSimpson(fn, a, b, epsilon = 1e-9, maxDepth = 18) {
  function simpson(left, right, fLeft, fMid, fRight) {
    return ((right - left) / 6) * (fLeft + 4 * fMid + fRight);
  }
  function recurse(left, right, fLeft, fMid, fRight, whole, depth) {
    const mid = (left + right) / 2;
    const leftMid = (left + mid) / 2;
    const rightMid = (mid + right) / 2;
    const fLeftMid = fn(leftMid);
    const fRightMid = fn(rightMid);
    if (![fLeftMid, fRightMid].every(Number.isFinite)) return NaN;
    const leftPart = simpson(left, mid, fLeft, fLeftMid, fMid);
    const rightPart = simpson(mid, right, fMid, fRightMid, fRight);
    const delta = leftPart + rightPart - whole;
    if (depth <= 0 || Math.abs(delta) < 15 * epsilon) return leftPart + rightPart + delta / 15;
    return (
      recurse(left, mid, fLeft, fLeftMid, fMid, leftPart, depth - 1) +
      recurse(mid, right, fMid, fRightMid, fRight, rightPart, depth - 1)
    );
  }
  const mid = (a + b) / 2;
  const fA = fn(a);
  const fMid = fn(mid);
  const fB = fn(b);
  if (![fA, fMid, fB].every(Number.isFinite)) return NaN;
  return recurse(a, b, fA, fMid, fB, simpson(a, b, fA, fMid, fB), maxDepth);
}

/* ------------------------------------------------------------------ */
/* Tokenizer                                                           */
/* ------------------------------------------------------------------ */

const CONSTANTS = {
  pi: Math.PI,
  tau: Math.PI * 2,
  e: Math.E,
  phi: (1 + Math.sqrt(5)) / 2,
  infinity: Infinity,
  infinity_negative: -Infinity,
};

function normalizeSource(raw) {
  return String(raw ?? '')
    .replace(/[−–—]/g, '-')
    .replace(/[×·⋅✕]/g, '*')
    .replace(/÷/g, '/')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/≠/g, '!=')
    .replace(/π/g, 'pi')
    .replace(/τ/g, 'tau')
    .replace(/θ/g, 'theta')
    .replace(/∞/g, 'infinity')
    .replace(/√/g, 'sqrt')
    .replace(/∛/g, 'cbrt')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/⁴/g, '^4')
    .replace(/\u00a0/g, ' ')
    .trim();
}

export function tokenize(raw) {
  const source = normalizeSource(raw);
  const tokens = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (source.startsWith('...', i)) {
      tokens.push({ type: 'symbol', value: '...' });
      i += 3;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      let dots = 0;
      while (j < source.length && /[0-9.]/.test(source[j])) {
        if (source.startsWith('...', j)) break;
        if (source[j] === '.') dots += 1;
        j += 1;
      }
      if (dots > 1) throw new MathError(`Invalid number "${source.slice(i, j)}"`);
      /* Scientific notation only when a digit follows e/E. */
      if ((source[j] === 'e' || source[j] === 'E') && /[0-9]/.test(source[j + 1] || '')) {
        j += 1;
        if (source[j] === '+' || source[j] === '-') j += 1;
        while (/[0-9]/.test(source[j] || '')) j += 1;
      }
      const text = source.slice(i, j);
      const value = Number(text);
      if (!Number.isFinite(value)) throw new MathError(`Invalid number "${text}"`);
      tokens.push({ type: 'number', value });
      i = j;
      continue;
    }
    if (/[A-Za-z]/.test(ch)) {
      let j = i;
      while (j < source.length && /[A-Za-z0-9_]/.test(source[j])) j += 1;
      tokens.push({ type: 'name', value: source.slice(i, j).toLowerCase() });
      i = j;
      continue;
    }
    const three = source.slice(i, i + 3);
    const two = source.slice(i, i + 2);
    if (three === '...') {
      tokens.push({ type: 'symbol', value: '...' });
      i += 3;
      continue;
    }
    if (['<=', '>=', '==', '!=', '->'].includes(two)) {
      tokens.push({ type: 'symbol', value: two });
      i += 2;
      continue;
    }
    if ('+-*/^(),[]{}:;<>!=%~\'|'.includes(ch)) {
      tokens.push({ type: 'symbol', value: ch });
      i += 1;
      continue;
    }
    throw new MathError(`Unexpected character "${ch}"`);
  }
  return tokens;
}

/* ------------------------------------------------------------------ */
/* Parser                                                              */
/* ------------------------------------------------------------------ */

const SPECIAL_FORMS = new Set(['sum', 'prod', 'int', 'integral', 'derivative', 'nthderiv']);

const FUNCTION_NAMES = new Set([
  'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'asin', 'acos', 'atan', 'atan2', 'arcsin', 'arccos',
  'arctan', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh', 'sech', 'csch', 'coth', 'ln', 'log',
  'logb', 'lg', 'exp', 'sqrt', 'cbrt', 'nthroot', 'abs', 'floor', 'ceil', 'round', 'sign', 'min',
  'max', 'mod', 'gcd', 'lcm', 'gamma', 'fact', 'ncr', 'npr', 'if', 'mean', 'median', 'total', 'count',
  'quantile', 'stdev', 'stdevp', 'var', 'varp', 'mad', 'cov', 'corr', 'sort', 'unique', 'sum', 'prod',
  'det', 'inv', 'inverse', 'rref', 'transpose', 'identity', 'rows', 'cols', 'trace', 're', 'im', 'arg',
  'conj', 'real', 'imag', 'normalpdf', 'normalcdf', 'invnorm', 'invnormal', 'tpdf', 'tcdf', 'chi2pdf',
  'chi2cdf', 'uniformpdf', 'uniformcdf', 'binomialpdf', 'binomialcdf', 'poissonpdf', 'poissoncdf',
  'derivative', 'nthderiv', 'int', 'integral', 'sum', 'prod', 'fit', 'histogram', 'dotplot', 'boxplot',
  'str', 'length', 'random', 'round',
]);

function nameIsFunction(name, funcs) {
  return FUNCTION_NAMES.has(name) || SPECIAL_FORMS.has(name) || Boolean(funcs && funcs[name]);
}

class Parser {
  constructor(tokens, funcs) {
    this.tokens = tokens;
    this.index = 0;
    this.funcs = funcs || {};
  }

  peek(offset = 0) {
    return this.tokens[this.index + offset];
  }

  isSymbol(value, offset = 0) {
    const token = this.peek(offset);
    return Boolean(token && token.type === 'symbol' && token.value === value);
  }

  isName(value, offset = 0) {
    const token = this.peek(offset);
    return Boolean(token && token.type === 'name' && token.value === value);
  }

  takeSymbol(value) {
    if (!this.isSymbol(value)) throw new MathError(`Expected "${value}"`);
    this.index += 1;
  }

  startsValue(offset = 0) {
    const token = this.peek(offset);
    if (!token) return false;
    if (token.type === 'name' && token.value === 'for') return false;
    if (token.type === 'number' || token.type === 'name') return true;
    return token.type === 'symbol' && ['(', '[', '{', '|'].includes(token.value);
  }

  parse() {
    const node = this.parseExpression();
    if (this.index !== this.tokens.length) throw new MathError(`Unexpected "${this.tokens[this.index].value}"`);
    return node;
  }

  parseExpression() {
    return this.parseComparison();
  }

  parseComparison() {
    const operands = [this.parseAdd()];
    const ops = [];
    while (this.isSymbol('<') || this.isSymbol('>') || this.isSymbol('<=') || this.isSymbol('>=') || this.isSymbol('==') || this.isSymbol('!=')) {
      ops.push(this.tokens[this.index].value);
      this.index += 1;
      operands.push(this.parseAdd());
    }
    if (ops.length === 0) return operands[0];
    if (ops.length === 1) return { type: 'compare', op: ops[0], left: operands[0], right: operands[1] };
    return { type: 'compareChain', operands, ops };
  }

  parseAdd() {
    let node = this.parseMul();
    while (this.isSymbol('+') || this.isSymbol('-')) {
      const op = this.tokens[this.index].value;
      this.index += 1;
      node = { type: 'binary', op, left: node, right: this.parseMul() };
    }
    return node;
  }

  parseMul() {
    let node = this.parseUnary();
    for (;;) {
      if (this.isSymbol('*') || this.isSymbol('/') || this.isSymbol('%')) {
        const op = this.tokens[this.index].value;
        this.index += 1;
        node = { type: 'binary', op, left: node, right: this.parseUnary() };
      } else if (this.startsValue()) {
        node = { type: 'binary', op: '*', left: node, right: this.parseUnary() };
      } else {
        return node;
      }
    }
  }

  parseUnary() {
    if (this.isSymbol('+') || this.isSymbol('-')) {
      const op = this.tokens[this.index].value;
      this.index += 1;
      return { type: 'unary', op, arg: this.parseUnary() };
    }
    return this.parsePower();
  }

  parsePower() {
    const base = this.parsePostfix();
    if (this.isSymbol('^')) {
      this.index += 1;
      return { type: 'binary', op: '^', left: base, right: this.parseUnary() };
    }
    return base;
  }

  parsePostfix() {
    let node = this.parsePrimary();
    while (this.isSymbol('!')) {
      this.index += 1;
      node = { type: 'postfix', op: '!', arg: node };
    }
    return node;
  }

  parsePrimary() {
    const token = this.peek();
    if (!token) throw new MathError('Expression is incomplete');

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

    if (token.type === 'symbol' && token.value === '[') return this.parseList();
    if (token.type === 'symbol' && token.value === '{') return this.parseBraces();
    if (token.type === 'symbol' && token.value === '|') {
      this.index += 1;
      const inner = this.parseExpression();
      this.takeSymbol('|');
      return { type: 'call', name: 'abs', args: [inner] };
    }

    if (token.type !== 'name') throw new MathError(`Unexpected "${token.value}"`);
    this.index += 1;
    const name = token.value;

    /* d/dx, d/dt, d/dy prefix derivative. */
    if (name === 'd' && this.isSymbol('/')) {
      const next = this.peek(1);
      if (next && next.type === 'name' && /^d[a-z]$/.test(next.value)) {
        this.index += 2;
        return { type: 'derivative', variable: next.value.slice(1), order: 1, arg: this.parseUnary() };
      }
    }

    /* Prime notation: f'(x), f''(x). */
    let primes = 0;
    while (this.isSymbol("'")) {
      primes += 1;
      this.index += 1;
    }

    const logBase = name.match(/^log_?(\d+)$/);
    if (logBase) {
      if (!this.isSymbol('(')) throw new MathError('Use parentheses after log');
      this.index += 1;
      const arg = this.parseExpression();
      this.takeSymbol(')');
      return { type: 'call', name: 'logb', args: [{ type: 'number', value: Number(logBase[1]) }, arg] };
    }

    if (this.isSymbol('(')) {
      const isFunction = nameIsFunction(name, this.funcs) || !(name.length === 1);
      if (!isFunction) {
        const inner = this.parsePrimary();
        return { type: 'binary', op: '*', left: { type: 'variable', name }, right: inner };
      }
      this.index += 1;
      const args = [];
      if (!this.isSymbol(')')) {
        args.push(this.parseExpression());
        while (this.isSymbol(',')) {
          this.index += 1;
          args.push(this.parseExpression());
        }
      }
      this.takeSymbol(')');
      return { type: 'call', name, args, derivativeOrder: primes };
    }

    if (primes > 0) throw new MathError('Use parentheses after a prime: f\'(x)');

    if (this.isSymbol('_')) {
      /* Unsupported subscript on a non-list name. */
      throw new MathError(`Unknown symbol "${name}_"`);
    }

    if (name in CONSTANTS) return { type: 'number', value: CONSTANTS[name] };
    if (name === 'i') return { type: 'imaginary' };
    return { type: 'variable', name };
  }

  parseList() {
    this.index += 1; // [
    if (this.isSymbol(']')) {
      this.index += 1;
      return { type: 'list', items: [] };
    }
    const items = [];
    let range = null;
    let comprehension = null;
    for (;;) {
      const expr = this.parseExpression();
      if (this.isName('for')) {
        this.index += 1;
        const variable = this.peek();
        if (!variable || variable.type !== 'name') throw new MathError('List comprehension needs a variable');
        this.index += 1;
        this.takeSymbol('=');
        const iterable = this.parseExpression();
        comprehension = { expr, variable: variable.value, iterable };
        break;
      }
      if (this.isSymbol('...')) {
        this.index += 1;
        const end = this.parseExpression();
        if (items.length === 0) range = { start: expr, step: null, end };
        else range = { start: items[0], step: { type: 'binary', op: '-', left: expr, right: items[0] }, end };
        break;
      }
      items.push(expr);
      if (this.isSymbol(',')) {
        this.index += 1;
        if (this.isSymbol(']')) break;
        continue;
      }
      break;
    }
    this.takeSymbol(']');
    if (comprehension) return { type: 'comprehension', ...comprehension };
    if (range) return { type: 'range', ...range };
    if (items.length && items.every((item) => item.type === 'list')) {
      const width = items[0].items.length;
      if (width > 0 && items.every((item) => item.items.length === width)) {
        return { type: 'matrix', rows: items.map((item) => item.items) };
      }
    }
    return { type: 'list', items };
  }

  parseBraces() {
    this.index += 1; // {
    const first = this.parseExpression();
    if (this.isSymbol(':')) {
      const pieces = [];
      this.index += 1;
      pieces.push({ condition: first, value: this.parseExpression() });
      while (this.isSymbol(',')) {
        this.index += 1;
        const condition = this.parseExpression();
        this.takeSymbol(':');
        pieces.push({ condition, value: this.parseExpression() });
      }
      this.takeSymbol('}');
      return { type: 'piecewise', pieces };
    }
    this.takeSymbol('}');
    return { type: 'restriction', condition: first };
  }
}

export function parseExpression(source, { funcs } = {}) {
  const tokens = tokenize(source);
  if (!tokens.length) throw new MathError('Enter an expression');
  return new Parser(tokens, funcs).parse();
}

/* ------------------------------------------------------------------ */
/* AST helpers                                                         */
/* ------------------------------------------------------------------ */

function collectVariables(node, output = new Set(), funcs = {}) {
  if (!node || typeof node !== 'object') return output;
  if (node.type === 'variable') output.add(node.name);
  if (node.type === 'piecewise') {
    for (const piece of node.pieces) {
      collectVariables(piece.condition, output, funcs);
      collectVariables(piece.value, output, funcs);
    }
    return output;
  }
  if (node.type === 'compareChain') {
    for (const operand of node.operands) collectVariables(operand, output, funcs);
    return output;
  }
  if (node.type === 'comprehension') {
    collectVariables(node.expr, output, funcs);
    collectVariables(node.iterable, output, funcs);
    output.delete(node.variable);
    return output;
  }
  if (node.type === 'range') {
    collectVariables(node.start, output, funcs);
    collectVariables(node.step, output, funcs);
    collectVariables(node.end, output, funcs);
    return output;
  }
  if (node.type === 'matrix') {
    for (const row of node.rows) for (const cell of row) collectVariables(cell, output, funcs);
    return output;
  }
  if (node.type === 'list') {
    for (const item of node.items) collectVariables(item, output, funcs);
    return output;
  }
  if (node.type === 'call') {
    if (!nameIsFunction(node.name, funcs) && !SPECIAL_FORMS.has(node.name)) output.add(node.name);
    for (const arg of node.args) collectVariables(arg, output, funcs);
    /* Definite integrals, sums and products bind their index variable. */
    if (node.name === 'int' || node.name === 'integral' || node.name === 'sum' || node.name === 'prod') {
      const inner = new Set();
      if (node.args[0]) collectVariables(node.args[0], inner, funcs);
      const explicit = node.args[3] ? firstLetter(node.args[3]) : null;
      const fallback = inner.has('x') ? 'x' : inner.has('t') ? 't' : inner.has('n') ? 'n' : null;
      const bound = explicit || fallback;
      if (bound) output.delete(bound);
    }
    if (node.name === 'nthderiv') {
      const bound = node.args[3] ? firstLetter(node.args[3]) : 'x';
      if (bound) output.delete(bound);
    }
    return output;
  }
  if (node.type === 'derivative') {
    /* d/dx(...) is a function of x, so keep the variable. */
    collectVariables(node.arg, output, funcs);
    return output;
  }
  if (node.type === 'binary') {
    collectVariables(node.left, output, funcs);
    collectVariables(node.right, output, funcs);
    return output;
  }
  if (node.type === 'unary' || node.type === 'postfix') collectVariables(node.arg, output, funcs);
  return output;
}

function containsComparison(node) {
  if (!node || typeof node !== 'object') return false;
  if (node.type === 'compare' || node.type === 'compareChain') return true;
  if (node.type === 'piecewise') return node.pieces.some((piece) => containsComparison(piece.condition));
  if (node.type === 'restriction') return true;
  if (node.type === 'binary') return containsComparison(node.left) || containsComparison(node.right);
  if (node.type === 'unary' || node.type === 'postfix') return containsComparison(node.arg);
  return false;
}

/* ------------------------------------------------------------------ */
/* Evaluator                                                           */
/* ------------------------------------------------------------------ */

function makeScopeChild(parent, values) {
  return Object.assign(Object.create(null), parent, values);
}

function angleConvert(ctx, value) {
  if (ctx.angle !== 'deg') return value;
  return (value * Math.PI) / 180;
}

function angleBack(ctx, value) {
  if (ctx.angle !== 'deg') return value;
  return (value * 180) / Math.PI;
}

function callUserFunction(fn, args, ctx) {
  if (args.length !== fn.params.length) {
    throw new MathError(`${fn.name} needs ${fn.params.length} argument${fn.params.length === 1 ? '' : 's'}`);
  }
  const values = {};
  for (let i = 0; i < fn.params.length; i += 1) {
    const arg = args[i];
    if (isList(arg) || isMatrix(arg)) throw new MathError(`${fn.name} expects numbers`);
    values[fn.params[i]] = arg;
  }
  return fn.evaluate(makeScopeChild(ctx.vars, values));
}

function numericList(value, label = 'list') {
  if (isMatrix(value)) return value.rows.flat();
  if (isList(value)) return value.flatMap((item) => (isList(item) ? item : [item])).map(realPart);
  if (typeof value === 'number') return [value];
  throw new MathError(`Expected a ${label}`);
}

function listNumbers(value) {
  if (isMatrix(value)) return value.rows.flat();
  if (isList(value)) {
    if (value.every((item) => typeof item === 'number')) return value;
    return value.map(realPart);
  }
  throw new MathError('Expected a list');
}

function meanOf(values) {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : NaN;
}

function varianceOf(values, population) {
  if (values.length < 2 && !population) return NaN;
  if (!values.length) return NaN;
  const mean = meanOf(values);
  const sum = values.reduce((acc, value) => acc + (value - mean) ** 2, 0);
  return sum / (population ? values.length : values.length - 1);
}

export function quantile(values, p) {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const index = (sorted.length - 1) * Math.min(1, Math.max(0, p));
  const low = Math.floor(index);
  const high = Math.ceil(index);
  if (low === high) return sorted[low];
  return sorted[low] + (index - low) * (sorted[high] - sorted[low]);
}

function medianOf(values) {
  return quantile(values, 0.5);
}

function covarianceOf(a, b, population = false) {
  if (a.length !== b.length || a.length < 2) return NaN;
  const ma = meanOf(a);
  const mb = meanOf(b);
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += (a[i] - ma) * (b[i] - mb);
  return sum / (population ? a.length : a.length - 1);
}

function correlationOf(a, b) {
  if (a.length !== b.length || a.length < 2) return NaN;
  const ma = meanOf(a);
  const mb = meanOf(b);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i += 1) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da === 0 || db === 0 ? NaN : num / Math.sqrt(da * db);
}

function valuesOfIterable(node, ctx) {
  const value = evalNode(node, ctx);
  if (isList(value)) return value;
  if (isMatrix(value)) return value.rows.flat();
  throw new MathError('The range of a comprehension must be a list');
}

function evalNode(node, ctx) {
  switch (node.type) {
    case 'number':
      return node.value;
    case 'imaginary':
      if (!ctx.complex) throw new MathError('Turn on complex mode to use i');
      return complex(0, 1);
    case 'variable': {
      if (node.name === 'i') return evalNode({ type: 'imaginary' }, ctx);
      const value = ctx.vars[node.name];
      if (value === undefined) return NaN;
      return value;
    }
    case 'unary':
      return node.op === '-' ? neg(evalNode(node.arg, ctx)) : evalNode(node.arg, ctx);
    case 'postfix': {
      const value = evalNode(node.arg, ctx);
      if (isComplex(value)) throw new MathError('Factorial needs a real number');
      return factorial(realPart(value));
    }
    case 'binary': {
      const left = evalNode(node.left, ctx);
      const right = evalNode(node.right, ctx);
      switch (node.op) {
        case '+':
          return add(left, right);
        case '-':
          return sub(left, right);
        case '*':
          return mul(left, right);
        case '/':
          return div(left, right);
        case '^':
          return pow(left, right);
        case '%':
          return add(0, modValue(left, right));
        default:
          throw new MathError(`Unknown operator ${node.op}`);
      }
    }
    case 'compare': {
      const left = evalNode(node.left, ctx);
      const right = evalNode(node.right, ctx);
      return compareOp(node.op, left, right) ? 1 : 0;
    }
    case 'compareChain': {
      let result = 1;
      for (let i = 0; i < node.ops.length; i += 1) {
        const left = evalNode(node.operands[i], ctx);
        const right = evalNode(node.operands[i + 1], ctx);
        if (!compareOp(node.ops[i], left, right)) result = 0;
      }
      return result;
    }
    case 'list':
      return node.items.map((item) => evalNode(item, ctx));
    case 'matrix':
      return matrix(node.rows.map((row) => row.map((cell) => realPart(evalNode(cell, ctx)))));
    case 'range': {
      const start = realPart(evalNode(node.start, ctx));
      const end = realPart(evalNode(node.end, ctx));
      let step = node.step ? realPart(evalNode(node.step, ctx)) : Math.sign(end - start);
      if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(step) || step === 0) {
        throw new MathError('A range needs finite numbers and a non-zero step');
      }
      if ((end - start) / step < 0) step = -step;
      const out = [];
      const count = Math.floor(Math.abs((end - start) / step) + 1e-9);
      if (count > 100000) throw new MathError('This range is too large');
      for (let i = 0; i <= count; i += 1) out.push(start + i * step);
      return out;
    }
    case 'comprehension': {
      const iterable = valuesOfIterable(node.iterable, ctx);
      const out = [];
      for (const value of iterable) {
        out.push(evalNode(node.expr, { ...ctx, vars: makeScopeChild(ctx.vars, { [node.variable]: value }) }));
      }
      return out;
    }
    case 'restriction': {
      const value = evalNode(node.condition, ctx);
      return truthy(value) ? 1 : 0;
    }
    case 'piecewise': {
      for (const piece of node.pieces) {
        if (truthy(evalNode(piece.condition, ctx))) return evalNode(piece.value, ctx);
      }
      return NaN;
    }
    case 'derivative': {
      const order = node.order || 1;
      const evaluateAt = (value) => {
        const scope = makeScopeChild(ctx.vars, { [node.variable]: value });
        return realPart(evalNode(node.arg, ctxWith(ctx, scope)));
      };
      return numericDerivative(evaluateAt, realPart(evalNode({ type: 'variable', name: node.variable }, ctx)), order);
    }
    case 'call':
      return evalCall(node, ctx);
    default:
      throw new MathError('Unsupported expression');
  }
}

function ctxWith(ctx, vars) {
  return { ...ctx, vars };
}

function compareOp(op, a, b) {
  const A = isComplex(a) ? realPart(a) : a;
  const B = isComplex(b) ? realPart(b) : b;
  switch (op) {
    case '<':
      return A < B;
    case '>':
      return A > B;
    case '<=':
      return A <= B;
    case '>=':
      return A >= B;
    case '==':
      return compareValue(a, b);
    case '!=':
      return !compareValue(a, b);
    default:
      return false;
  }
}

function modValue(a, b) {
  const A = realPart(a);
  const B = realPart(b);
  if (B === 0) return NaN;
  return A - B * Math.floor(A / B);
}

function firstLetter(node) {
  return node && node.type === 'variable' ? node.name : null;
}

function sumProd(node, ctx, product) {
  if (node.args.length === 1) {
    const list = numericList(evalNode(node.args[0], ctx));
    if (!product) return list.reduce((a, b) => a + b, 0);
    return list.reduce((a, b) => a * b, 1);
  }
  if (node.args.length < 3) throw new MathError(`${product ? 'prod' : 'sum'} needs a term, a start and an end`);
  const start = realPart(evalNode(node.args[1], ctx));
  const end = realPart(evalNode(node.args[2], ctx));
  let indexName = node.args[3] ? firstLetter(node.args[3]) : null;
  if (!indexName) {
    const vars = collectVariables(node.args[0], new Set());
    if (vars.has('n')) indexName = 'n';
    else if (vars.has('x')) indexName = 'x';
    else indexName = 'n';
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || Math.abs(end - start) > 100000) {
    throw new MathError('The sum range must be finite and not too large');
  }
  const direction = end >= start ? 1 : -1;
  let result = product ? 1 : 0;
  const steps = Math.floor(Math.abs(end - start) + 1e-9);
  for (let i = 0; i <= steps; i += 1) {
    const scope = makeScopeChild(ctx.vars, { [indexName]: start + direction * i });
    const value = evalNode(node.args[0], ctxWith(ctx, scope));
    if (product) result = mul(result, value);
    else result = add(result, value);
  }
  return result;
}

function integralForm(node, ctx) {
  if (node.args.length < 3) throw new MathError('int needs an expression, a start and an end');
  const start = realPart(evalNode(node.args[1], ctx));
  const end = realPart(evalNode(node.args[2], ctx));
  let variable = node.args[3] ? firstLetter(node.args[3]) : null;
  if (!variable) {
    const vars = collectVariables(node.args[0], new Set());
    variable = vars.has('x') ? 'x' : vars.has('t') ? 't' : 'x';
  }
  const fn = (value) => realPart(evalNode(node.args[0], ctxWith(ctx, makeScopeChild(ctx.vars, { [variable]: value }))));
  return adaptiveSimpson(fn, start, end);
}

function derivativeForm(node, ctx) {
  if (node.args.length < 2) throw new MathError('derivative needs an expression and a point');
  const secondIsOrder = node.name === 'nthderiv';
  if (secondIsOrder && node.args.length < 3) {
    throw new MathError('nthderiv needs an expression, a point and an order');
  }
  const variable = secondIsOrder
    ? node.args[3]
      ? firstLetter(node.args[3])
      : 'x'
    : node.args[2]
      ? firstLetter(node.args[2])
      : 'x';
  const at = realPart(evalNode(node.args[1], ctx));
  const order = secondIsOrder ? Math.max(1, Math.round(realPart(evalNode(node.args[2], ctx)))) : 1;
  const fn = (value) => realPart(evalNode(node.args[0], ctxWith(ctx, makeScopeChild(ctx.vars, { [variable]: value }))));
  return numericDerivative(fn, at, order);
}

function determinant(rows) {
  const n = rows.length;
  if (rows[0].length !== n) throw new MathError('det needs a square matrix');
  const A = rows.map((row) => [...row]);
  let det = 1;
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) pivot = row;
    if (Math.abs(A[pivot][col]) < 1e-12) return 0;
    if (pivot !== col) {
      [A[pivot], A[col]] = [A[col], A[pivot]];
      det = -det;
    }
    det *= A[col][col];
    for (let row = col + 1; row < n; row += 1) {
      const factor = A[row][col] / A[col][col];
      for (let j = col; j < n; j += 1) A[row][j] -= factor * A[col][j];
    }
  }
  return det;
}

function inverseMatrix(rows) {
  const n = rows.length;
  if (rows[0].length !== n) throw new MathError('inv needs a square matrix');
  const A = rows.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) pivot = row;
    if (Math.abs(A[pivot][col]) < 1e-12) throw new MathError('This matrix has no inverse');
    [A[pivot], A[col]] = [A[col], A[pivot]];
    const lead = A[col][col];
    for (let j = 0; j < 2 * n; j += 1) A[col][j] /= lead;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = A[row][col];
      if (factor === 0) continue;
      for (let j = 0; j < 2 * n; j += 1) A[row][j] -= factor * A[col][j];
    }
  }
  return matrix(A.map((row) => row.slice(n)));
}

function rrefMatrix(rows) {
  const A = rows.map((row) => [...row]);
  const rowCount = A.length;
  const colCount = A[0].length;
  let lead = 0;
  for (let row = 0; row < rowCount && lead < colCount; row += 1) {
    let pivot = row;
    while (pivot < rowCount && Math.abs(A[pivot][lead]) < 1e-12) pivot += 1;
    if (pivot === rowCount) {
      lead += 1;
      row -= 1;
      continue;
    }
    [A[pivot], A[row]] = [A[row], A[pivot]];
    const value = A[row][lead];
    for (let j = 0; j < colCount; j += 1) A[row][j] /= value;
    for (let other = 0; other < rowCount; other += 1) {
      if (other === row) continue;
      const factor = A[other][lead];
      if (Math.abs(factor) < 1e-14) continue;
      for (let j = 0; j < colCount; j += 1) A[other][j] -= factor * A[row][j];
    }
    lead += 1;
  }
  return matrix(A);
}

function callBuiltin(name, args, ctx) {
  const num = (index, fallback = NaN) => (index < args.length ? realPart(args[index]) : fallback);
  switch (name) {
    case 'sin':
      return Math.sin(angleConvert(ctx, num(0)));
    case 'cos':
      return Math.cos(angleConvert(ctx, num(0)));
    case 'tan':
      return Math.tan(angleConvert(ctx, num(0)));
    case 'sec':
      return 1 / Math.cos(angleConvert(ctx, num(0)));
    case 'csc':
      return 1 / Math.sin(angleConvert(ctx, num(0)));
    case 'cot':
      return 1 / Math.tan(angleConvert(ctx, num(0)));
    case 'asin':
    case 'arcsin':
      return angleBack(ctx, Math.asin(num(0)));
    case 'acos':
    case 'arccos':
      return angleBack(ctx, Math.acos(num(0)));
    case 'atan':
    case 'arctan':
      return angleBack(ctx, Math.atan(num(0)));
    case 'atan2':
      return angleBack(ctx, Math.atan2(num(0), num(1)));
    case 'sinh':
      return Math.sinh(num(0));
    case 'cosh':
      return Math.cosh(num(0));
    case 'tanh':
      return Math.tanh(num(0));
    case 'asinh':
      return Math.asinh(num(0));
    case 'acosh':
      return Math.acosh(num(0));
    case 'atanh':
      return Math.atanh(num(0));
    case 'sech':
      return 1 / Math.cosh(num(0));
    case 'csch':
      return 1 / Math.sinh(num(0));
    case 'coth':
      return 1 / Math.tanh(num(0));
    case 'ln':
      return Math.log(num(0));
    case 'log':
    case 'lg':
      return Math.log10(num(0));
    case 'logb':
      return Math.log(num(1)) / Math.log(num(0));
    case 'exp':
      return Math.exp(num(0));
    case 'sqrt': {
      const value = args[0];
      if (isComplex(value)) return pow(value, 0.5);
      return value < 0 ? (ctx.complex ? complex(0, Math.sqrt(-value)) : NaN) : Math.sqrt(value);
    }
    case 'cbrt':
      return Math.cbrt(num(0));
    case 'nthroot': {
      const n = num(0);
      const x = num(1);
      if (n === 0) return NaN;
      if (x < 0 && Math.round(n) % 2 === 1 && Number.isInteger(n)) return -Math.pow(-x, 1 / n);
      return Math.pow(x, 1 / n);
    }
    case 'abs': {
      if (isComplex(args[0])) return Math.hypot(args[0].re, args[0].im);
      return Math.abs(num(0));
    }
    case 'floor':
      return Math.floor(num(0));
    case 'ceil':
      return Math.ceil(num(0));
    case 'round':
      return args.length > 1 ? Number(num(0).toFixed(Math.max(0, Math.round(num(1))))) : Math.round(num(0));
    case 'sign':
      return Math.sign(num(0));
    case 'min': {
      const values = args.length === 1 && isList(args[0]) ? listNumbers(args[0]) : args.map(realPart);
      return Math.min(...values);
    }
    case 'max': {
      const values = args.length === 1 && isList(args[0]) ? listNumbers(args[0]) : args.map(realPart);
      return Math.max(...values);
    }
    case 'mod':
      return modValue(num(0), num(1));
    case 'gcd': {
      const gcd = (a, b) => (b === 0 ? Math.abs(a) : gcd(b, a % b));
      return args.map(realPart).reduce((a, b) => gcd(Math.round(a), Math.round(b)));
    }
    case 'lcm': {
      const gcd = (a, b) => (b === 0 ? Math.abs(a) : gcd(b, a % b));
      return args.map(realPart).reduce((a, b) => Math.abs(Math.round(a) * Math.round(b)) / gcd(Math.round(a), Math.round(b)));
    }
    case 'gamma':
      return gamma(num(0));
    case 'fact':
      return factorial(num(0));
    case 'ncr': {
      const n = Math.round(num(0));
      const r = Math.round(num(1));
      return factorial(n) / (factorial(r) * factorial(n - r));
    }
    case 'npr': {
      const n = Math.round(num(0));
      const r = Math.round(num(1));
      return factorial(n) / factorial(n - r);
    }
    case 'if':
      return truthy(args[0]) ? args[1] : args[2] === undefined ? NaN : args[2];
    case 'mean':
      return meanOf(numericList(args[0]));
    case 'median':
      return medianOf(numericList(args[0]));
    case 'total':
      return numericList(args[0]).reduce((a, b) => a + b, 0);
    case 'count':
      return numericList(args[0]).length;
    case 'quantile':
      return quantile(numericList(args[0]), num(1));
    case 'stdev':
      return Math.sqrt(varianceOf(numericList(args[0]), false));
    case 'stdevp':
      return Math.sqrt(varianceOf(numericList(args[0]), true));
    case 'var':
      return varianceOf(numericList(args[0]), false);
    case 'varp':
      return varianceOf(numericList(args[0]), true);
    case 'mad': {
      const values = numericList(args[0]);
      const mean = meanOf(values);
      return meanOf(values.map((value) => Math.abs(value - mean)));
    }
    case 'cov':
      return covarianceOf(numericList(args[0]), numericList(args[1]), false);
    case 'corr':
      return correlationOf(numericList(args[0]), numericList(args[1]));
    case 'sort':
      return [...numericList(args[0])].sort((a, b) => a - b);
    case 'unique':
      return [...new Set(numericList(args[0]))];
    case 'det':
      return determinant(matrixRows(args[0]));
    case 'inv':
    case 'inverse':
      return inverseMatrix(matrixRows(args[0]));
    case 'rref':
      return rrefMatrix(matrixRows(args[0]));
    case 'transpose': {
      const rows = matrixRows(args[0]);
      return matrix(rows[0].map((_, j) => rows.map((row) => row[j])));
    }
    case 'identity': {
      const n = Math.max(1, Math.round(num(0)));
      return matrix(Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))));
    }
    case 'rows':
      return matrixRows(args[0]).length;
    case 'cols':
      return matrixRows(args[0])[0].length;
    case 'trace': {
      const rows = matrixRows(args[0]);
      return rows.reduce((sum, row, i) => sum + row[i], 0);
    }
    case 're':
    case 'real':
      return isComplex(args[0]) ? args[0].re : realPart(args[0]);
    case 'im':
    case 'imag':
      return isComplex(args[0]) ? args[0].im : 0;
    case 'arg':
      return isComplex(args[0]) ? Math.atan2(args[0].im, args[0].re) : Math.atan2(0, realPart(args[0]));
    case 'conj':
      return isComplex(args[0]) ? complex(args[0].re, -args[0].im) : args[0];
    case 'normalpdf':
      return normalPdf(num(0), num(1, 0), num(2, 1));
    case 'normalcdf':
      return normalCdf(num(0), num(1, 0), num(2, 1));
    case 'invnorm':
    case 'invnormal':
      return invNormal(num(0), num(1, 0), num(2, 1));
    case 'tpdf':
      return tPdf(num(0), num(1, 1));
    case 'tcdf':
      return tCdf(num(0), num(1, 1));
    case 'chi2pdf':
      return chi2Pdf(num(0), num(1, 1));
    case 'chi2cdf':
      return chi2Cdf(num(0), num(1, 1));
    case 'uniformpdf':
      return uniformPdf(num(0), num(1, 0), num(2, 1));
    case 'uniformcdf':
      return uniformCdf(num(0), num(1, 0), num(2, 1));
    case 'binomialpdf':
      return binomialPdf(num(0), num(1), num(2));
    case 'binomialcdf':
      return binomialCdf(num(0), num(1), num(2));
    case 'poissonpdf':
      return poissonPdf(num(0), num(1));
    case 'poissoncdf':
      return poissonCdf(num(0), num(1));
    case 'length':
      return numericList(args[0]).length;
    default:
      throw new MathError(`Unknown function "${name}"`);
  }
}

function evalCall(node, ctx) {
  const name = node.name;
  if (node.derivativeOrder > 0) {
    const fn = ctx.funcs[name];
    const args = node.args.map((arg) => evalNode(arg, ctx));
    if (!fn && !FUNCTION_NAMES.has(name)) throw new MathError(`Unknown function "${name}"`);
    const at = realPart(args[0]);
    const inner = (value) => {
      if (fn) return realPart(callUserFunction(fn, [value, ...args.slice(1)], ctx));
      const call = { type: 'call', name, args: [{ type: 'number', value }, ...node.args.slice(1)] };
      return realPart(evalNode(call, ctx));
    };
    return numericDerivative(inner, at, node.derivativeOrder);
  }
  if (name === 'sum') return sumProd(node, ctx, false);
  if (name === 'prod') return sumProd(node, ctx, true);
  if (name === 'int' || name === 'integral') return integralForm(node, ctx);
  if (name === 'derivative') return derivativeForm(node, ctx);
  if (name === 'nthderiv') return derivativeForm(node, ctx);

  const fn = ctx.funcs[name];
  if (fn) return callUserFunction(fn, node.args.map((arg) => evalNode(arg, ctx)), ctx);
  if (!FUNCTION_NAMES.has(name)) throw new MathError(`Unknown function "${name}"`);
  const args = node.args.map((arg) => evalNode(arg, ctx));
  return callBuiltin(name, args, ctx);
}

/* ------------------------------------------------------------------ */
/* Compilation                                                         */
/* ------------------------------------------------------------------ */

const PARAMETER_NAMES = new Set(['x', 'y', 'z', 't', 'theta', 'n', 'i']);

function compileAst(source, options = {}) {
  const ast = parseExpression(source, { funcs: options.funcs });
  const variables = collectVariables(ast, new Set(), options.funcs || {});
  const ctx = {
    vars: {},
    funcs: options.funcs || {},
    angle: options.angle === 'deg' ? 'deg' : 'rad',
    complex: Boolean(options.complex),
  };
  const evaluate = (scope) => evalNode(ast, { ...ctx, vars: scope || {} });
  return { ast, variables, evaluate, source: normalizeSource(source) };
}

export function evaluateMath(source, scope = {}, options = {}) {
  return compileAst(source, options).evaluate(scope);
}

export function compileMath(source, options = {}) {
  return compileAst(source, options);
}

function findTopLevel(source, target) {
  let round = 0;
  let square = 0;
  let curly = 0;
  for (let i = 0; i <= source.length - target.length; i += 1) {
    const ch = source[i];
    if (ch === '(') round += 1;
    else if (ch === ')') round -= 1;
    else if (ch === '[') square += 1;
    else if (ch === ']') square -= 1;
    else if (ch === '{') curly += 1;
    else if (ch === '}') curly -= 1;
    else if (round === 0 && square === 0 && curly === 0 && source.startsWith(target, i)) return i;
  }
  return -1;
}

function findComparison(source) {
  let round = 0;
  let square = 0;
  let curly = 0;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '(') round += 1;
    else if (ch === ')') round -= 1;
    else if (ch === '[') square += 1;
    else if (ch === ']') square -= 1;
    else if (ch === '{') curly += 1;
    else if (ch === '}') curly -= 1;
    if (round !== 0 || square !== 0 || curly !== 0) continue;
    const two = source.slice(i, i + 2);
    if (two === '<=' || two === '>=' || two === '==' || two === '!=') return { index: i, op: two, length: 2 };
    if (ch === '<' || ch === '>') {
      if (source[i - 1] === '<' || source[i - 1] === '>') continue;
      return { index: i, op: ch, length: 1 };
    }
    if (ch === '=' && source[i + 1] !== '=' && source[i - 1] !== '<' && source[i - 1] !== '>' && source[i - 1] !== '!') {
      return { index: i, op: '=', length: 1 };
    }
  }
  return null;
}

function outerInner(source) {
  const text = source.trim();
  if (!text.startsWith('(')) return null;
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1;
    else if (text[i] === ')') {
      depth -= 1;
      if (depth === 0) return i === text.length - 1 ? text.slice(1, -1) : null;
    }
  }
  return null;
}

function splitTopLevel(source, separator) {
  const parts = [];
  let round = 0;
  let square = 0;
  let curly = 0;
  let start = 0;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '(') round += 1;
    else if (ch === ')') round -= 1;
    else if (ch === '[') square += 1;
    else if (ch === ']') square -= 1;
    else if (ch === '{') curly += 1;
    else if (ch === '}') curly -= 1;
    else if (ch === separator && round === 0 && square === 0 && curly === 0) {
      parts.push(source.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(source.slice(start));
  return parts;
}

function splitRestriction(source) {
  const text = source.trim();
  if (!text.endsWith('}')) return { body: text, condition: null };
  let depth = 0;
  for (let i = text.length - 1; i >= 0; i -= 1) {
    if (text[i] === '}') depth += 1;
    else if (text[i] === '{') {
      depth -= 1;
      if (depth === 0) {
        const prefix = text.slice(0, i).trim();
        const inner = text.slice(i + 1, -1).trim();
        if (!prefix || /[=,:+\-*/^<]$/.test(prefix)) return { body: text, condition: null };
        try {
          const ast = parseExpression(inner);
          if (!containsComparison(ast)) return { body: text, condition: null };
          return { body: prefix, condition: inner };
        } catch {
          return { body: text, condition: null };
        }
      }
    }
  }
  return { body: text, condition: null };
}

function isIdentifier(source) {
  return /^[a-z][a-z0-9_]*$/i.test(source.trim());
}

function requireComparison(node) {
  return node.type === 'compare' || node.type === 'compareChain' || node.type === 'restriction';
}

/**
 * Compile one graph line or expression. Returns a description with a `kind`
 * and the evaluators needed by the renderer. This is pure and testable.
 */
export function compileLine(input, options = {}) {
  let source = normalizeSource(input);
  if (!source) throw new MathError('Enter an expression');
  const angle = options.angle === 'deg' ? 'deg' : 'rad';
  const complexMode = Boolean(options.complex);
  const funcs = options.funcs || {};
  const base = { source, angle, complex: complexMode, funcs };
  const make = (text) => compileAst(text, base);

  /* Arrow actions: a -> a + 1 */
  const arrow = findTopLevel(source, '->');
  if (arrow >= 0) {
    const left = source.slice(0, arrow).trim();
    const right = source.slice(arrow + 2).trim();
    if (!isIdentifier(left)) throw new MathError('An action needs a variable name on the left');
    if (!right) throw new MathError('An action needs an expression on the right');
    const body = make(right);
    return {
      kind: 'action',
      source,
      target: left.toLowerCase(),
      body,
      variables: body.variables,
      evaluate: (scope) => body.evaluate({ ...scope, [left.toLowerCase()]: scope[left.toLowerCase()] }),
    };
  }

  /* Regression: y ~ a*x + b */
  const tilde = findTopLevel(source, '~');
  if (tilde >= 0) {
    const left = source.slice(0, tilde).trim();
    const right = source.slice(tilde + 1).trim();
    if (!left || !right) throw new MathError('A regression needs y ~ model');
    return {
      kind: 'regression',
      source,
      target: left.toLowerCase(),
      model: detectRegressionModel(right),
      modelSource: right,
      variables: new Set(),
      evaluate: () => NaN,
    };
  }

  /* Function definition: f(x) = ... */
  const fnMatch = source.match(/^([a-z][a-z0-9_]*)\(([^)]*)\)\s*=\s*([\s\S]+)$/i);
  if (fnMatch) {
    const name = fnMatch[1].toLowerCase();
    const params = fnMatch[2]
      .split(',')
      .map((part) => part.trim().toLowerCase())
      .filter(Boolean);
    if (!params.length || params.some((param) => !/^[a-z][a-z0-9_]*$/i.test(param))) {
      throw new MathError('Function parameters must be names');
    }
    const body = compileAst(fnMatch[3], { ...base, funcs });
    const previous = funcs[name];
    const fn = {
      name,
      params,
      evaluate: (scope) => body.evaluate(scope),
    };
    if (!options.dryRun) funcs[name] = fn;
    return { kind: 'function', source, name, params, body, fn, variables: body.variables, evaluate: (scope) => body.evaluate(scope), previous };
  }

  /* A trailing restriction: y = x^2 {x > 0} */
  const split = splitRestriction(source);
  const condition = split.condition ? make(split.condition) : null;
  const bodyText = split.body;

  const comparison = findComparison(bodyText);
  const left = comparison ? bodyText.slice(0, comparison.index).trim() : '';
  const right = comparison ? bodyText.slice(comparison.index + comparison.length).trim() : '';
  const op = comparison ? comparison.op : null;

  const makeCondition = (cond, variables) => {
    if (!condition) return null;
    return (scope) => {
      try {
        for (const name of variables) if (!(name in scope)) return false;
        return truthy(condition.evaluate(scope));
      } catch {
        return false;
      }
    };
  };

  if (comparison && comparison.op !== '=') {
    if (!left || !right) throw new MathError('An inequality needs two sides');
    const leftAst = make(left);
    const rightAst = make(right);
    const variables = new Set([...leftAst.variables, ...rightAst.variables]);
    const conditionFn = makeCondition(condition, variables);
    return {
      kind: 'inequality',
      source,
      expression: `${left} ${op} ${right}`,
      op,
      left,
      right,
      variables,
      evaluate: (scope) => {
        if (conditionFn && !conditionFn(scope)) return NaN;
        return sub(leftAst.evaluate(scope), rightAst.evaluate(scope));
      },
      evaluateLeft: leftAst.evaluate,
      evaluateRight: rightAst.evaluate,
    };
  }

  if (comparison) {
    if (!left || !right) throw new MathError('An equation needs two sides');
    const lhs = left.toLowerCase();
    const rhsAst = make(right);
    const lhsAst = make(left);
    const variables = new Set([...lhsAst.variables, ...rhsAst.variables]);
    const conditionFn = makeCondition(condition, variables);

    /* Variable assignment: a = 2, k = pi/2, L = [1, 2, 3]. */
    if (
      isIdentifier(left) &&
      !['x', 'y', 'z', 'r', 'e', 'pi', 'i', 't', 'theta'].includes(lhs) &&
      !['x', 'y', 'z', 't', 'theta'].some((name) => variables.has(name))
    ) {
      return {
        kind: 'assignment',
        source,
        name: lhs,
        body: rhsAst,
        variables: rhsAst.variables,
        evaluate: (scope) => rhsAst.evaluate(scope),
      };
    }

    if (lhs === 'y') {
      return {
        kind: 'explicit',
        source,
        expression: right,
        variables,
        evaluate: (scope) => {
          if (conditionFn && !conditionFn(scope)) return NaN;
          return rhsAst.evaluate(scope);
        },
      };
    }

    if (lhs === 'z' && options.mode === '3d') {
      return {
        kind: 'surface',
        source,
        expression: right,
        variables,
        evaluate: (scope) => {
          if (conditionFn && !conditionFn(scope)) return NaN;
          return rhsAst.evaluate(scope);
        },
      };
    }

    if (lhs === 'r') {
      return {
        kind: 'polar',
        source,
        expression: right,
        variables,
        evaluate: (scope) => {
          if (conditionFn && !conditionFn(scope)) return NaN;
          return rhsAst.evaluate(scope);
        },
      };
    }

    if (lhs === 'x') {
      return {
        kind: 'implicit',
        source,
        expression: `${left} = ${right}`,
        variables,
        inequality: false,
        evaluate: (scope) => {
          if (conditionFn && !conditionFn(scope)) return NaN;
          return sub(lhsAst.evaluate(scope), rhsAst.evaluate(scope));
        },
      };
    }

    return {
      kind: 'implicit',
      source,
      expression: `${left} = ${right}`,
      variables,
      inequality: false,
      evaluate: (scope) => {
        if (conditionFn && !conditionFn(scope)) return NaN;
        return sub(lhsAst.evaluate(scope), rhsAst.evaluate(scope));
      },
    };
  }

  /* 3D vector / point helpers */
  const vecMatch = bodyText.match(/^(vec|vector|point3d|point)\s*\(([\s\S]*)\)$/i);
  if (vecMatch) {
    const parts = splitTopLevel(vecMatch[2], ',');
    if (parts.length === 3) {
      const [xAst, yAst, zAst] = parts.map((part) => make(part));
      return {
        kind: vecMatch[1].toLowerCase().startsWith('vec') ? 'vector3d' : 'point3d',
        source,
        expression: bodyText,
        variables: new Set([...xAst.variables, ...yAst.variables, ...zAst.variables]),
        evaluateX: xAst.evaluate,
        evaluateY: yAst.evaluate,
        evaluateZ: zAst.evaluate,
        evaluate: () => NaN,
      };
    }
  }

  /* Parametric curves and points: (cos(t), sin(t)) */
  const inner = outerInner(bodyText);
  if (inner !== null) {
    const parts = splitTopLevel(inner, ',');
    if (parts.length === 2 || parts.length === 3) {
      const asts = parts.map((part) => make(part));
      const variables = new Set();
      for (const ast of asts) for (const name of ast.variables) variables.add(name);
      const usesT = variables.has('t') || variables.has('theta');
      const conditionFn = makeCondition(condition, variables);
      if (parts.length === 3) {
        return {
          kind: 'point3d',
          source,
          expression: bodyText,
          variables,
          evaluateX: asts[0].evaluate,
          evaluateY: asts[1].evaluate,
          evaluateZ: asts[2].evaluate,
          evaluate: () => NaN,
        };
      }
      if (usesT) {
        return {
          kind: 'parametric',
          source,
          expression: bodyText,
          variables,
          evaluateX: asts[0].evaluate,
          evaluateY: asts[1].evaluate,
          evaluate: () => NaN,
          condition: conditionFn,
        };
      }
      return {
        kind: 'point',
        source,
        expression: bodyText,
        variables,
        evaluateX: asts[0].evaluate,
        evaluateY: asts[1].evaluate,
        evaluate: () => NaN,
      };
    }
    if (parts.length === 1 && !comparison) {
      const ast = make(parts[0]);
      const variables = ast.variables;
      const usesT = variables.has('t') || variables.has('theta');
      const conditionFn = makeCondition(condition, variables);
      if (usesT) {
        return {
          kind: 'polar',
          source,
          expression: parts[0],
          variables,
          evaluate: (scope) => {
            if (conditionFn && !conditionFn(scope)) return NaN;
            return ast.evaluate(scope);
          },
        };
      }
    }
  }

  /* Polar r = f(theta) and bare theta expressions */
  if (/^r\s*=/i.test(bodyText)) {
    const ast = make(bodyText.replace(/^r\s*=\s*/i, ''));
    const conditionFn = makeCondition(condition, ast.variables);
    return {
      kind: 'polar',
      source,
      expression: ast.source,
      variables: ast.variables,
      evaluate: (scope) => {
        if (conditionFn && !conditionFn(scope)) return NaN;
        return ast.evaluate(scope);
      },
    };
  }

  const ast = make(bodyText);
  const variables = ast.variables;
  const conditionFn = makeCondition(condition, variables);
  const dependent = (name) => variables.has(name);
  const guarded = (scope) => {
    if (conditionFn && !conditionFn(scope)) return NaN;
    return ast.evaluate(scope);
  };

  if (dependent('theta') && !dependent('y') && !dependent('x')) {
    return { kind: 'polar', source, expression: bodyText, variables, evaluate: guarded };
  }
  if (dependent('y') && options.mode === '3d') {
    return { kind: 'surface', source, expression: bodyText, variables, evaluate: guarded };
  }
  if (dependent('y')) {
    return { kind: 'implicit', source, expression: bodyText, variables, inequality: false, evaluate: guarded };
  }
  if (dependent('x')) {
    return { kind: 'explicit', source, expression: bodyText, variables, evaluate: guarded };
  }
  return {
    kind: 'value',
    source,
    expression: bodyText,
    variables,
    evaluate: (scope) => ast.evaluate(scope),
  };
}

/* ------------------------------------------------------------------ */
/* Regressions                                                         */
/* ------------------------------------------------------------------ */

function solveSystem(matrixA, vectorB) {
  const n = matrixA.length;
  const A = matrixA.map((row, i) => [...row, vectorB[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) pivot = row;
    }
    if (Math.abs(A[pivot][col]) < 1e-12) throw new MathError('Not enough independent points for this fit');
    [A[pivot], A[col]] = [A[col], A[pivot]];
    const lead = A[col][col];
    for (let j = col; j <= n; j += 1) A[col][j] /= lead;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = A[row][col];
      if (factor === 0) continue;
      for (let j = col; j <= n; j += 1) A[row][j] -= factor * A[col][j];
    }
  }
  return A.map((row) => row[n]);
}

function leastSquares(xs, ys, basis) {
  const width = basis(0).length;
  const ata = Array.from({ length: width }, () => Array(width).fill(0));
  const atb = Array(width).fill(0);
  for (let i = 0; i < xs.length; i += 1) {
    const row = basis(xs[i]);
    for (let r = 0; r < width; r += 1) {
      atb[r] += row[r] * ys[i];
      for (let c = 0; c < width; c += 1) ata[r][c] += row[r] * row[c];
    }
  }
  return solveSystem(ata, atb);
}

function rSquared(xs, ys, predict) {
  const mean = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sse = 0;
  let sst = 0;
  for (let i = 0; i < xs.length; i += 1) {
    const p = predict(xs[i]);
    if (!Number.isFinite(p)) return { sse: NaN, r2: NaN };
    sse += (ys[i] - p) ** 2;
    sst += (ys[i] - mean) ** 2;
  }
  const r2 = sst === 0 ? (sse === 0 ? 1 : 0) : 1 - sse / sst;
  return { sse, r2 };
}

export const REGRESSION_MODELS = [
  { id: 'linear', label: 'Linear', formula: 'y = a x + b' },
  { id: 'quadratic', label: 'Quadratic', formula: 'y = a x² + b x + c' },
  { id: 'cubic', label: 'Cubic', formula: 'y = a x³ + b x² + c x + d' },
  { id: 'quartic', label: 'Quartic', formula: 'y = a x⁴ + b x³ + c x² + d x + e' },
  { id: 'exponential', label: 'Exponential', formula: 'y = a e^(b x)' },
  { id: 'logarithmic', label: 'Logarithmic', formula: 'y = a + b ln x' },
  { id: 'power', label: 'Power', formula: 'y = a x^b' },
  { id: 'sinusoidal', label: 'Sinusoidal', formula: 'y = a sin(b x + c) + d' },
];

const MODEL_LETTERS = {
  linear: ['a', 'b'],
  quadratic: ['a', 'b', 'c'],
  cubic: ['a', 'b', 'c', 'd'],
  quartic: ['a', 'b', 'c', 'd', 'e'],
  exponential: ['a', 'b'],
  logarithmic: ['a', 'b'],
  power: ['a', 'b'],
  sinusoidal: ['a', 'b', 'c', 'd'],
};

function detectRegressionModel(source) {
  const text = normalizeSource(source).toLowerCase().replace(/\s+/g, '');
  if (!/x/.test(text)) throw new MathError('The model must use x');
  if (/sin/.test(text)) return 'sinusoidal';
  if (/(ln|log)\(?x/.test(text)) return 'logarithmic';
  if (/(e\^|exp\(|\^\s*x|b\^x)/.test(text) && /e|exp|\^/.test(text)) return 'exponential';
  if (/x\^4/.test(text)) return 'quartic';
  if (/x\^3/.test(text)) return 'cubic';
  if (/x\^2/.test(text)) return 'quadratic';
  if (/x\^b|x\^\(/.test(text)) return 'power';
  return 'linear';
}

export function fitRegression(kind, rawXs, rawYs, options = {}) {
  const xs = listNumbers(rawXs).filter(Number.isFinite);
  const ys = listNumbers(rawYs).filter(Number.isFinite);
  if (xs.length !== ys.length) throw new MathError('The two lists must have the same length');
  if (xs.length < 2) throw new MathError('A fit needs at least two points');
  if (kind === 'quadratic' || kind === 'sinusoidal') {
    if (xs.length < 3) throw new MathError('A fit needs at least three points');
  }
  if (kind === 'cubic') {
    if (xs.length < 4) throw new MathError('A fit needs at least four points');
  }
  if (kind === 'quartic') {
    if (xs.length < 5) throw new MathError('A fit needs at least five points');
  }

  let params;
  let predict;
  switch (kind) {
    case 'linear': {
      const [a, b] = leastSquares(xs, ys, (x) => [x, 1]);
      params = { a, b };
      predict = (x) => a * x + b;
      break;
    }
    case 'quadratic': {
      const [a, b, c] = leastSquares(xs, ys, (x) => [x * x, x, 1]);
      params = { a, b, c };
      predict = (x) => a * x * x + b * x + c;
      break;
    }
    case 'cubic': {
      const [a, b, c, d] = leastSquares(xs, ys, (x) => [x ** 3, x * x, x, 1]);
      params = { a, b, c, d };
      predict = (x) => a * x ** 3 + b * x * x + c * x + d;
      break;
    }
    case 'quartic': {
      const [a, b, c, d, e] = leastSquares(xs, ys, (x) => [x ** 4, x ** 3, x * x, x, 1]);
      params = { a, b, c, d, e };
      predict = (x) => a * x ** 4 + b * x ** 3 + c * x * x + d * x + e;
      break;
    }
    case 'exponential': {
      if (ys.some((y) => y <= 0)) throw new MathError('Exponential fits need positive y values');
      const logs = ys.map(Math.log);
      const [slope, intercept] = leastSquares(xs, logs, (x) => [x, 1]);
      const a = Math.exp(intercept);
      params = { a, b: slope };
      predict = (x) => a * Math.exp(slope * x);
      break;
    }
    case 'logarithmic': {
      if (xs.some((x) => x <= 0)) throw new MathError('Logarithmic fits need positive x values');
      const [slope, intercept] = leastSquares(xs.map(Math.log), ys, (x) => [x, 1]);
      params = { a: intercept, b: slope };
      predict = (x) => (x <= 0 ? NaN : intercept + slope * Math.log(x));
      break;
    }
    case 'power': {
      if (xs.some((x) => x <= 0) || ys.some((y) => y <= 0)) throw new MathError('Power fits need positive x and y values');
      const [slope, intercept] = leastSquares(xs.map(Math.log), ys.map(Math.log), (x) => [x, 1]);
      const a = Math.exp(intercept);
      params = { a, b: slope };
      predict = (x) => (x <= 0 ? NaN : a * x ** slope);
      break;
    }
    case 'sinusoidal': {
      const span = Math.max(...xs) - Math.min(...xs);
      let best = null;
      const evaluateB = (b) => {
        const fit = leastSquares(xs, ys, (x) => [Math.sin(b * x), Math.cos(b * x), 1]);
        let sse = 0;
        for (let i = 0; i < xs.length; i += 1) {
          const p = fit[0] * Math.sin(b * xs[i]) + fit[1] * Math.cos(b * xs[i]) + fit[2];
          sse += (ys[i] - p) ** 2;
        }
        if (!best || sse < best.sse) best = { b, fit, sse };
      };
      const low = 0.05;
      /* At most about four cycles across the data span keeps the fit physical. */
      const high = Math.max(1, (2 * Math.PI * 4) / Math.max(1e-6, span));
      const coarse = 240;
      for (let i = 0; i <= coarse; i += 1) evaluateB(low + ((high - low) * i) / coarse);
      let step = (high - low) / coarse;
      for (let pass = 0; pass < 3; pass += 1) {
        const center = best.b;
        for (let i = -20; i <= 20; i += 1) evaluateB(center + i * step * 0.1);
        step *= 0.1;
      }
      const [A, B, D] = best.fit;
      const a = Math.hypot(A, B);
      const c = Math.atan2(B, A);
      params = { a, b: best.b, c, d: D };
      predict = (x) => A * Math.sin(best.b * x) + B * Math.cos(best.b * x) + D;
      break;
    }
    default:
      throw new MathError(`Unknown fit model "${kind}"`);
  }

  const predictions = xs.map((x) => predict(x));
  const residuals = xs.map((x, i) => ys[i] - predictions[i]);
  const { r2, sse } = rSquared(xs, ys, predict);
  const letters = MODEL_LETTERS[kind] || [];
  return {
    kind,
    params,
    paramNames: letters,
    predict,
    predictions,
    residuals,
    r2,
    sse,
    xMin: Math.min(...xs),
    xMax: Math.max(...xs),
    equation: REGRESSION_MODELS.find((model) => model.id === kind)?.formula || '',
  };
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

export function formatNumber(value, digits = 8) {
  if (typeof value !== 'number') return String(value);
  if (Number.isNaN(value)) return 'undefined';
  if (!Number.isFinite(value)) return value > 0 ? '∞' : '−∞';
  if (value === 0) return '0';
  const abs = Math.abs(value);
  if (abs >= 1e9 || abs < 1e-6) {
    return value.toExponential(4).replace('e+', 'e').replace(/\.?0+e/, 'e');
  }
  return String(Number(value.toPrecision(digits)));
}

export function formatValue(value) {
  if (isMatrix(value)) {
    return value.rows.map((row) => `[${row.map((cell) => formatNumber(cell)).join(', ')}]`).join('\n');
  }
  if (isComplex(value)) {
    const re = formatNumber(value.re);
    const im = formatNumber(Math.abs(value.im));
    if (Math.abs(value.im) < 1e-14) return re;
    if (Math.abs(value.re) < 1e-14) return `${value.im < 0 ? '−' : ''}${im}i`;
    return `${re} ${value.im < 0 ? '−' : '+'} ${im}i`;
  }
  if (isList(value)) return `[${value.map((item) => formatValue(item)).join(', ')}]`;
  return formatNumber(value);
}

export function knownVariable(name) {
  return PARAMETER_NAMES.has(name) || Boolean(CONSTANTS[name]);
}

export { PARAMETER_NAMES };
