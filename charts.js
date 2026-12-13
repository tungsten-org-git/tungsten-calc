// charts.js — dependency-free canvas charts for the statistics workspace.
// Pure helpers sit at the top and can be tested without a canvas.

const DARK = {
  bg: '#0a0e15',
  text: '#cfdaea',
  muted: '#8c97a8',
  grid: 'rgba(255, 255, 255, 0.08)',
  axis: 'rgba(255, 255, 255, 0.3)',
};

const LIGHT = {
  bg: '#ffffff',
  text: '#1a2433',
  muted: '#657084',
  grid: 'rgba(10, 20, 35, 0.08)',
  axis: 'rgba(10, 20, 35, 0.34)',
};

const ACCENT = '#6cb6ff';

function themeColors(theme) {
  return theme === 'light' ? LIGHT : DARK;
}

function finiteValues(values) {
  if (!Array.isArray(values) && !ArrayBuffer.isView(values)) return [];
  const result = [];
  for (const value of values) {
    const number = typeof value === 'number' ? value : Number(value);
    if (Number.isFinite(number)) result.push(number);
  }
  return result;
}

/** Linear-interpolation quantile. `sorted` must be ascending. */
export function quantileSorted(sorted, p) {
  if (!sorted || sorted.length === 0) return NaN;
  if (sorted.length === 1) return sorted[0];
  const clamped = Math.min(1, Math.max(0, Number.isFinite(p) ? p : 0.5));
  const index = clamped * (sorted.length - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sorted[lower];
  const fraction = index - lower;
  return sorted[lower] + (sorted[upper] - sorted[lower]) * fraction;
}

/** Pick 1, 2 or 5 times a power of ten, close to `rough`. */
function niceStep(rough) {
  if (!Number.isFinite(rough) || rough <= 0) return 1;
  const power = Math.pow(10, Math.floor(Math.log10(rough)));
  const base = rough / power;
  let factor = 10;
  if (base <= 1) factor = 1;
  else if (base <= 2) factor = 2;
  else if (base <= 5) factor = 5;
  return factor * power;
}

/**
 * Bin values for a histogram.
 * Returns { bins, min, max, width, maxCount }.
 */
export function histogramBins(values, { binWidth, bins } = {}) {
  const numbers = finiteValues(values);
  if (numbers.length === 0) {
    return { bins: [], min: 0, max: 0, width: 0, maxCount: 0 };
  }

  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  const requestedWidth = Number(binWidth);
  let width = Number.isFinite(requestedWidth) && requestedWidth > 0 ? requestedWidth : null;

  if (min === max) {
    if (!width) width = 1;
    const x0 = min - width / 2;
    return {
      bins: [{ x0, x1: x0 + width, count: numbers.length }],
      min,
      max,
      width,
      maxCount: numbers.length,
    };
  }

  if (!width) {
    const requestedBins = Number(bins);
    const target = Number.isFinite(requestedBins) && requestedBins > 0
      ? Math.max(1, Math.min(200, Math.round(requestedBins)))
      : Math.max(4, Math.min(20, Math.round(Math.sqrt(numbers.length))));
    width = niceStep((max - min) / target);
  }

  let start = Math.floor(min / width) * width;
  let count = Math.max(1, Math.ceil((max - start) / width - 1e-12));
  if (count > 1000) {
    start = min;
    count = Math.max(1, Math.ceil((max - start) / width - 1e-12));
  }

  const list = Array.from({ length: count }, (_, index) => ({
    x0: start + index * width,
    x1: start + (index + 1) * width,
    count: 0,
  }));

  for (const value of numbers) {
    let index = Math.floor((value - start) / width);
    if (!Number.isFinite(index)) index = 0;
    if (index < 0) index = 0;
    if (index >= list.length) index = list.length - 1;
    list[index].count += 1;
  }

  const maxCount = list.reduce((top, bin) => Math.max(top, bin.count), 0);
  return { bins: list, min, max, width, maxCount };
}

/** Five-number summary with 1.5 IQR whiskers and outliers. */
export function boxStats(values) {
  const numbers = finiteValues(values).sort((a, b) => a - b);
  if (numbers.length === 0) {
    return {
      min: NaN,
      q1: NaN,
      median: NaN,
      q3: NaN,
      max: NaN,
      iqr: NaN,
      lowWhisker: NaN,
      highWhisker: NaN,
      outliers: [],
      mean: NaN,
    };
  }

  const q1 = quantileSorted(numbers, 0.25);
  const median = quantileSorted(numbers, 0.5);
  const q3 = quantileSorted(numbers, 0.75);
  const iqr = q3 - q1;
  const lowFence = q1 - iqr * 1.5;
  const highFence = q3 + iqr * 1.5;
  const lowWhisker = numbers.find((value) => value >= lowFence);
  const highWhisker = [...numbers].reverse().find((value) => value <= highFence);
  const outliers = numbers.filter(
    (value) => value < lowWhisker || value > highWhisker,
  );
  const mean = numbers.reduce((total, value) => total + value, 0) / numbers.length;

  return {
    min: numbers[0],
    q1,
    median,
    q3,
    max: numbers[numbers.length - 1],
    iqr,
    lowWhisker,
    highWhisker,
    outliers,
    mean,
  };
}

/* ------------------------------------------------------------------ */
/* Canvas helpers                                                      */
/* ------------------------------------------------------------------ */

function prepare(canvas, options = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  let width = 0;
  let height = 0;
  if (canvas.parentElement && typeof canvas.parentElement.getBoundingClientRect === 'function') {
    const rect = canvas.parentElement.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
  }
  if (!width || !height) {
    width = canvas.clientWidth || canvas.width || 640;
    height = canvas.clientHeight || canvas.height || 260;
  }
  width = Math.max(240, Math.round(width));
  height = Math.max(140, Math.round(height));

  const dpr = Math.min(2, Math.max(1, (typeof window !== 'undefined' && window.devicePixelRatio) || 1));
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  if (canvas.style) {
    canvas.style.width = '100%';
    canvas.style.height = '100%';
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const colors = themeColors(options.theme);
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, width, height);

  return {
    ctx,
    width,
    height,
    colors,
    plot: { left: 42, right: width - 12, top: 26, bottom: height - 26 },
    color: options.color || ACCENT,
  };
}

function setFont(ctx, size, weight = 400) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, -apple-system, sans-serif`;
}

function formatTick(value, step) {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0';
  const abs = Math.abs(value);
  let decimals = 0;
  if (step < 1) decimals = Math.min(8, Math.max(0, Math.ceil(-Math.log10(step))));
  if (abs >= 1e6 || abs < 1e-4) {
    return value.toExponential(1).replace('e+', 'e').replace('.0e', 'e');
  }
  return Number(value.toFixed(decimals)).toString();
}

function ticksFor(min, max, target = 6) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (min === max) return [min];
  const step = niceStep((max - min) / Math.max(2, target));
  const first = Math.ceil(min / step) * step;
  const list = [];
  for (let value = first, guard = 0; value <= max + step * 1e-9 && guard < 200; value += step, guard += 1) {
    list.push(Number(value.toPrecision(12)));
  }
  return list;
}

function drawTitle(frame, title) {
  if (!title) return;
  const { ctx, colors } = frame;
  setFont(ctx, 11, 600);
  ctx.fillStyle = colors.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(title, 12, 8);
}

function drawEmpty(frame, message = 'No data yet') {
  const { ctx, width, height, colors } = frame;
  setFont(ctx, 12);
  ctx.fillStyle = colors.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(message, width / 2, height / 2);
}

function drawXAxis(frame, min, max, target = 6) {
  const { ctx, plot, colors } = frame;
  const span = max - min || 1;
  const scale = (value) => plot.left + ((value - min) / span) * (plot.right - plot.left);

  ctx.strokeStyle = colors.axis;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(plot.left, plot.bottom + 0.5);
  ctx.lineTo(plot.right, plot.bottom + 0.5);
  ctx.stroke();

  const ticks = ticksFor(min, max, target);
  const step = ticks.length > 1 ? ticks[1] - ticks[0] : span;
  setFont(ctx, 10);
  ctx.fillStyle = colors.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const tick of ticks) {
    const x = scale(tick);
    if (x < plot.left - 1 || x > plot.right + 1) continue;
    ctx.strokeStyle = colors.grid;
    ctx.beginPath();
    ctx.moveTo(Math.round(x) + 0.5, plot.top);
    ctx.lineTo(Math.round(x) + 0.5, plot.bottom);
    ctx.stroke();
    ctx.fillText(formatTick(tick, step), x, plot.bottom + 6);
  }
}

/* ------------------------------------------------------------------ */
/* Histogram                                                           */
/* ------------------------------------------------------------------ */

export function drawHistogram(canvas, values, options = {}) {
  const frame = prepare(canvas, options);
  if (!frame) return null;
  const numbers = finiteValues(values);
  if (numbers.length === 0) {
    drawEmpty(frame);
    return null;
  }
  const { ctx, plot, colors } = frame;
  const color = options.color || ACCENT;
  const hist = histogramBins(numbers, { binWidth: options.binWidth, bins: options.bins });
  drawTitle(frame, options.title || 'Histogram');

  const xMin = hist.bins[0].x0;
  const xMax = hist.bins[hist.bins.length - 1].x1;
  const labels = ticksFor(xMin, xMax);
  const labelStep = labels.length > 1 ? labels[1] - labels[0] : xMax - xMin;

  /* y grid and count labels */
  const maxCount = Math.max(1, hist.maxCount);
  const yStep = niceStep(maxCount / 4);
  setFont(ctx, 10);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let value = 0; value <= maxCount; value += yStep) {
    const y = plot.bottom - (value / maxCount) * (plot.bottom - plot.top);
    ctx.strokeStyle = colors.grid;
    ctx.beginPath();
    ctx.moveTo(plot.left, Math.round(y) + 0.5);
    ctx.lineTo(plot.right, Math.round(y) + 0.5);
    ctx.stroke();
    ctx.fillStyle = colors.muted;
    ctx.fillText(String(Math.round(value)), plot.left - 6, y);
  }

  /* bars */
  const span = xMax - xMin || 1;
  const pxPerUnit = (plot.right - plot.left) / span;
  const barGap = hist.bins.length > 60 ? 0 : 1;
  for (const bin of hist.bins) {
    if (bin.count === 0) continue;
    const x = plot.left + (bin.x0 - xMin) * pxPerUnit + barGap / 2;
    const barWidth = Math.max(0.5, (bin.x1 - bin.x0) * pxPerUnit - barGap);
    const height = (bin.count / maxCount) * (plot.bottom - plot.top);
    const y = plot.bottom - height;
    ctx.fillStyle = `${color}55`;
    ctx.fillRect(x, y, barWidth, height);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0.5, barWidth - 1), Math.max(0.5, height - 1));
  }

  /* x axis */
  ctx.strokeStyle = colors.axis;
  ctx.beginPath();
  ctx.moveTo(plot.left, plot.bottom + 0.5);
  ctx.lineTo(plot.right, plot.bottom + 0.5);
  ctx.stroke();
  ctx.fillStyle = colors.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const tick of labels) {
    const x = plot.left + (tick - xMin) * pxPerUnit;
    if (x < plot.left - 1 || x > plot.right + 1) continue;
    ctx.fillText(formatTick(tick, labelStep), x, plot.bottom + 6);
  }

  setFont(ctx, 10);
  ctx.fillStyle = colors.muted;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText(`n = ${numbers.length} · bin = ${formatTick(hist.width, hist.width)}`, plot.right, 8);
  return hist;
}

/* ------------------------------------------------------------------ */
/* Dot plot                                                            */
/* ------------------------------------------------------------------ */

export function drawDotplot(canvas, values, options = {}) {
  const frame = prepare(canvas, options);
  if (!frame) return null;
  const numbers = finiteValues(values).sort((a, b) => a - b);
  if (numbers.length === 0) {
    drawEmpty(frame);
    return null;
  }

  const { ctx, plot, colors } = frame;
  const color = options.color || ACCENT;
  drawTitle(frame, options.title || 'Dot plot');

  let min = numbers[0];
  let max = numbers[numbers.length - 1];
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const pad = (max - min) * 0.04;
  min -= pad;
  max += pad;
  const scale = (value) => plot.left + ((value - min) / (max - min)) * (plot.right - plot.left);

  drawXAxis(frame, min, max, 6);

  /* Group equal values so dots stack. */
  const groups = [];
  const tolerance = Math.max(1e-9, Math.abs(max - min) * 1e-9);
  for (const value of numbers) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(value - last.value) <= tolerance) last.count += 1;
    else groups.push({ value, count: 1 });
  }
  const maxStack = Math.max(...groups.map((group) => group.count));
  const available = plot.bottom - plot.top - 8;
  const radius = Math.max(2, Math.min(4, available / Math.max(10, maxStack * 2.4)));

  ctx.fillStyle = color;
  for (const group of groups) {
    const x = scale(group.value);
    for (let i = 0; i < group.count; i += 1) {
      const y = plot.bottom - 5 - i * (radius * 2 + 0.8);
      if (y < plot.top) break;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  setFont(ctx, 10);
  ctx.fillStyle = colors.muted;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText(`n = ${numbers.length}`, plot.right, 8);
  return groups;
}

/* ------------------------------------------------------------------ */
/* Box plot                                                            */
/* ------------------------------------------------------------------ */

export function drawBoxplot(canvas, values, options = {}) {
  const frame = prepare(canvas, options);
  if (!frame) return null;
  const stats = boxStats(values);
  if (!Number.isFinite(stats.median)) {
    drawEmpty(frame);
    return null;
  }

  const { ctx, plot, colors } = frame;
  const color = options.color || ACCENT;
  drawTitle(frame, options.title || 'Box plot');

  let min = paramsMin(stats);
  let max = paramsMax(stats);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const pad = (max - min) * 0.06;
  min -= pad;
  max += pad;
  const scale = (value) => plot.left + ((value - min) / (max - min)) * (plot.right - plot.left);
  drawXAxis(frame, min, max, 6);

  const mid = (plot.top + plot.bottom) / 2;
  const boxHeight = Math.min(64, (plot.bottom - plot.top) * 0.42);
  const top = mid - boxHeight / 2;
  const q1x = scale(stats.q1);
  const q3x = scale(stats.q3);
  const lowx = scale(stats.lowWhisker);
  const highx = scale(stats.highWhisker);

  /* whiskers */
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(lowx, mid);
  ctx.lineTo(q1x, mid);
  ctx.moveTo(q3x, mid);
  ctx.lineTo(highx, mid);
  ctx.moveTo(lowx, mid - 12);
  ctx.lineTo(lowx, mid + 12);
  ctx.moveTo(highx, mid - 12);
  ctx.lineTo(highx, mid + 12);
  ctx.stroke();

  /* box */
  const boxWidth = Math.max(2, q3x - q1x);
  ctx.fillStyle = `${color}33`;
  ctx.fillRect(q1x, top, boxWidth, boxHeight);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(q1x + 0.5, top + 0.5, boxWidth - 1, boxHeight - 1);

  /* median */
  const medianX = scale(stats.median);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(medianX, top);
  ctx.lineTo(medianX, top + boxHeight);
  ctx.stroke();

  /* outliers */
  ctx.fillStyle = color;
  for (const outlier of stats.outliers) {
    const x = scale(outlier);
    if (x < plot.left - 2 || x > plot.right + 2) continue;
    ctx.beginPath();
    ctx.arc(x, mid, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  /* labels */
  setFont(ctx, 9);
  ctx.fillStyle = colors.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const labelY = top + boxHeight + 6;
  ctx.fillText('Q1', q1x, labelY);
  ctx.fillText('median', medianX, labelY);
  ctx.fillText('Q3', q3x, labelY);

  setFont(ctx, 10);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText(`n = ${stats.outliers.length ? `${stats.outliers.length} outlier(s)` : 'no outliers'}`, plot.right, 8);
  return stats;
}

function paramsMin(stats) {
  return Math.min(stats.min, ...stats.outliers);
}

function paramsMax(stats) {
  return Math.max(stats.max, ...stats.outliers);
}

/* ------------------------------------------------------------------ */
/* Probability distribution                                            */
/* ------------------------------------------------------------------ */

function trapezoid(pdf, a, b, slices = 400) {
  if (!(b > a)) return 0;
  const step = (b - a) / slices;
  let total = 0;
  let previous = pdf(a);
  for (let i = 1; i <= slices; i += 1) {
    const x = a + i * step;
    const current = pdf(x);
    const left = Number.isFinite(previous) ? previous : 0;
    const right = Number.isFinite(current) ? current : 0;
    total += (left + right) / 2;
    previous = current;
  }
  return Math.max(0, total * step);
}

/**
 * Draw a PDF or PMF curve with the probability between a and b shaded.
 * `spec.pdf` supplies the density or mass; this module does not import
 * the math engine.
 */
export function drawDistribution(canvas, spec = {}) {
  const frame = prepare(canvas, {
    theme: spec.theme,
    color: spec.color || ACCENT,
  });
  if (!frame) return 0;

  const { ctx, plot, colors } = frame;
  const color = spec.color || ACCENT;
  const support = Array.isArray(spec.support) && spec.support.length === 2
    ? spec.support.map(Number)
    : [-4, 4];
  let supportMin = Math.min(support[0], support[1]);
  let supportMax = Math.max(support[0], support[1]);
  if (!Number.isFinite(supportMin) || !Number.isFinite(supportMax)) {
    supportMin = -4;
    supportMax = 4;
  }
  if (supportMin === supportMax) supportMax = supportMin + 1;

  const pdf = typeof spec.pdf === 'function' ? spec.pdf : () => 0;
  let a = Number(spec.a);
  let b = Number(spec.b);
  if (!Number.isFinite(a)) a = supportMin;
  if (!Number.isFinite(b)) b = supportMax;
  if (b < a) [a, b] = [b, a];
  a = Math.max(supportMin, a);
  b = Math.min(supportMax, b);

  const discrete = Boolean(spec.discrete);
  const points = [];
  let maxY = 0;

  if (discrete) {
    const first = Math.ceil(supportMin - 1e-9);
    const last = Math.floor(supportMax + 1e-9);
    for (let k = first; k <= last; k += 1) {
      const y = Number(pdf(k));
      if (!Number.isFinite(y)) continue;
      points.push({ x: k, y: Math.max(0, y) });
      maxY = Math.max(maxY, y);
    }
  } else {
    const samples = 280;
    for (let i = 0; i <= samples; i += 1) {
      const x = supportMin + ((supportMax - supportMin) * i) / samples;
      const y = Number(pdf(x));
      points.push({ x, y: Number.isFinite(y) && y > 0 ? y : 0 });
      if (Number.isFinite(y)) maxY = Math.max(maxY, y);
    }
  }

  drawTitle(frame, spec.label || 'Probability distribution');
  if (points.length === 0 || maxY <= 0) {
    drawEmpty(frame, 'No probability values');
    return 0;
  }
  maxY *= 1.12;

  const scaleX = (x) => plot.left + ((x - supportMin) / (supportMax - supportMin)) * (plot.right - plot.left);
  const scaleY = (y) => plot.bottom - (y / maxY) * (plot.bottom - plot.top);

  /* y grid */
  setFont(ctx, 9);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const yStep = niceStep(maxY / 3);
  for (let value = 0; value <= maxY; value += yStep) {
    const y = scaleY(value);
    if (y < plot.top) break;
    ctx.strokeStyle = colors.grid;
    ctx.beginPath();
    ctx.moveTo(plot.left, Math.round(y) + 0.5);
    ctx.lineTo(plot.right, Math.round(y) + 0.5);
    ctx.stroke();
    ctx.fillStyle = colors.muted;
    ctx.fillText(value < 0.001 && value > 0 ? value.toExponential(1) : String(Number(value.toPrecision(3))), plot.left - 6, y);
  }

  if (discrete) {
    const minimumMass = Math.min(2, (plot.right - plot.left) / 400);
    for (const point of points) {
      const x = scaleX(point.x);
      const y = scaleY(point.y);
      const inside = point.x >= a - 1e-9 && point.x <= b + 1e-9;
      ctx.strokeStyle = inside ? color : colors.axis;
      ctx.lineWidth = inside ? 2 : 1;
      ctx.setLineDash(inside ? [] : [3, 3]);
      ctx.beginPath();
      ctx.moveTo(x, plot.bottom);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = inside ? color : colors.muted;
      ctx.beginPath();
      ctx.arc(x, y, inside ? 3 : 2, 0, Math.PI * 2);
      ctx.fill();
      if (inside && point.y >= maxY * 0.12) {
        setFont(ctx, 9);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = color;
        ctx.fillText(Number(point.y.toPrecision(3)).toString(), x, y - 5);
      }
      if (minimumMass <= 0) break;
    }
  } else {
    /* Shaded area from a to b. */
    const inside = points.filter((point) => point.x >= a && point.x <= b);
    const edges = [];
    if (a > supportMin && a <= supportMax) {
      const y = Number(pdf(a));
      edges.push({ x: a, y: Number.isFinite(y) && y > 0 ? y : 0 });
    }
    if (b < supportMax && b >= supportMin) {
      const y = Number(pdf(b));
      edges.push({ x: b, y: Number.isFinite(y) && y > 0 ? y : 0 });
    }
    const shaded = [...inside, ...edges].sort((p, q) => p.x - q.x);
    if (shaded.length > 1) {
      ctx.beginPath();
      ctx.moveTo(scaleX(shaded[0].x), plot.bottom);
      for (const point of shaded) ctx.lineTo(scaleX(point.x), scaleY(point.y));
      ctx.lineTo(scaleX(shaded[shaded.length - 1].x), plot.bottom);
      ctx.closePath();
      ctx.fillStyle = `${color}44`;
      ctx.fill();
    }

    ctx.beginPath();
    let started = false;
    for (const point of points) {
      const x = scaleX(point.x);
      const y = scaleY(point.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        started = false;
        continue;
      }
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke();

    /* bounds */
    ctx.strokeStyle = `${color}aa`;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    for (const bound of [a, b]) {
      if (bound <= supportMin || bound >= supportMax) continue;
      const x = scaleX(bound);
      ctx.beginPath();
      ctx.moveTo(x, plot.bottom);
      ctx.lineTo(x, plot.top);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  /* x axis */
  ctx.strokeStyle = colors.axis;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(plot.left, plot.bottom + 0.5);
  ctx.lineTo(plot.right, plot.bottom + 0.5);
  ctx.stroke();
  const xTicks = ticksFor(supportMin, supportMax, 7);
  const xStep = xTicks.length > 1 ? xTicks[1] - xTicks[0] : supportMax - supportMin;
  setFont(ctx, 10);
  ctx.fillStyle = colors.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const tick of xTicks) {
    const x = scaleX(tick);
    if (x < plot.left - 1 || x > plot.right + 1) continue;
    ctx.fillText(formatTick(tick, xStep), x, plot.bottom + 6);
  }

  /* Probability caption. */
  let probability = 0;
  if (discrete) {
    const first = Math.ceil(a - 1e-9);
    const last = Math.floor(b + 1e-9);
    for (let k = first; k <= last; k += 1) {
      const y = Number(pdf(k));
      if (Number.isFinite(y)) probability += y;
    }
  } else {
    probability = trapezoid(pdf, Math.max(a, supportMin), Math.min(b, supportMax));
  }

  setFont(ctx, 10, 600);
  ctx.fillStyle = colors.text;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText(`P(${formatTick(a, 1e-3)} ≤ X ≤ ${formatTick(b, 1e-3)}) = ${Number(probability.toPrecision(5))}`, plot.right, 8);
  return probability;
}
