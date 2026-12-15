// workspace.js — Desmos-style graphing workspace. Builds its own panel markup
// and drives the 2D plot, 3D scene, tables, statistics and distributions.
import {
  compileGraphLine,
  GraphView,
  formatGraphValue,
} from './graph.js';
import {
  compileMath,
  evaluateMath,
  formatValue,
  fitRegression,
  REGRESSION_MODELS,
  formatNumber,
} from './math.js';
import { drawHistogram, drawDotplot, drawBoxplot, drawDistribution } from './charts.js';
import { Scene3D } from './scene3d.js';

const COLOR_PALETTE = [
  '#6cb6ff', '#ffb86b', '#a78bfa', '#5ee0b0', '#ff8bab',
  '#ffe08a', '#7dd3fc', '#f472b6', '#c084fc', '#4ade80',
];
const RESERVED = new Set(['x', 'y', 'z', 't', 'theta', 'r', 'n', 'i', 'e', 'pi', 'tau']);
const NOT_VARIABLES = new Set([
  'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'asin', 'acos', 'atan', 'atan2', 'arcsin', 'arccos',
  'arctan', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh', 'ln', 'log', 'logb', 'lg', 'exp',
  'sqrt', 'cbrt', 'nthroot', 'abs', 'floor', 'ceil', 'round', 'sign', 'min', 'max', 'mod', 'gcd',
  'lcm', 'gamma', 'fact', 'ncr', 'npr', 'if', 'mean', 'median', 'total', 'count', 'quantile',
  'stdev', 'stdevp', 'var', 'varp', 'mad', 'cov', 'corr', 'sort', 'unique', 'sum', 'prod', 'det',
  'inv', 'inverse', 'rref', 'transpose', 'identity', 'rows', 'cols', 'trace', 're', 'im', 'arg',
  'conj', 'real', 'imag', 'normalpdf', 'normalcdf', 'invnorm', 'tpdf', 'tcdf', 'chi2pdf', 'chi2cdf',
  'uniformpdf', 'uniformcdf', 'binomialpdf', 'binomialcdf', 'poissonpdf', 'poissoncdf', 'derivative',
  'nthderiv', 'int', 'integral', 'fit', 'histogram', 'dotplot', 'boxplot', 'length', 'for',
]);
const GRAPH_LIMIT = 24;

const FIT_SOURCES = {
  linear: 'y ~ a*x + b',
  quadratic: 'y ~ a*x^2 + b*x + c',
  cubic: 'y ~ a*x^3 + b*x^2 + c*x + d',
  quartic: 'y ~ a*x^4 + b*x^3 + c*x^2 + d*x + e',
  exponential: 'y ~ a*e^(b*x)',
  logarithmic: 'y ~ a + b*ln(x)',
  power: 'y ~ a*x^b',
  sinusoidal: 'y ~ a*sin(b*x + c) + d',
};

const DISTRIBUTIONS = {
  normal: {
    label: 'Normal',
    params: [
      { name: 'mu', label: 'Mean μ', value: '0' },
      { name: 'sigma', label: 'Standard deviation σ', value: '1', min: '0.01' },
    ],
    support: [-5, 5],
    a: '-1.96',
    b: '1.96',
    pdf: 'normalpdf(x, mu, sigma)',
    cdf: 'normalcdf(x, mu, sigma)',
  },
  t: {
    label: 'Student t',
    params: [{ name: 'df', label: 'Degrees of freedom', value: '10', min: '1' }],
    support: [-5, 5],
    a: '-2',
    b: '2',
    pdf: 'tpdf(x, df)',
    cdf: 'tcdf(x, df)',
  },
  chisq: {
    label: 'Chi-square',
    params: [{ name: 'df', label: 'Degrees of freedom', value: '3', min: '1' }],
    support: [0, 15],
    a: '1',
    b: '5',
    pdf: 'chi2pdf(x, df)',
    cdf: 'chi2cdf(x, df)',
  },
  uniform: {
    label: 'Uniform',
    params: [
      { name: 'min', label: 'Lower bound a', value: '0' },
      { name: 'max', label: 'Upper bound b', value: '1' },
    ],
    support: [0, 1],
    a: '0.2',
    b: '0.8',
    pdf: 'uniformpdf(x, min, max)',
    cdf: 'uniformcdf(x, min, max)',
  },
  binomial: {
    label: 'Binomial',
    params: [
      { name: 'trials', label: 'Trials n', value: '10', min: '1' },
      { name: 'prob', label: 'Probability p', value: '0.5', min: '0', max: '1' },
    ],
    support: [0, 10],
    a: '4',
    b: '7',
    discrete: true,
    pdf: 'binomialpdf(x, trials, prob)',
    cdf: 'binomialcdf(x, trials, prob)',
  },
  poisson: {
    label: 'Poisson',
    params: [{ name: 'lambda', label: 'Mean λ', value: '3', min: '0.01' }],
    support: [0, 14],
    a: '1',
    b: '5',
    discrete: true,
    pdf: 'poissonpdf(x, lambda)',
    cdf: 'poissoncdf(x, lambda)',
  },
};

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function realPart(value) {
  if (typeof value === 'number') return value;
  if (value && typeof value === 'object' && 're' in value) {
    return Math.abs(value.im || 0) < 1e-12 ? value.re : NaN;
  }
  return NaN;
}

function hexToRgb(hex) {
  const match = String(hex || '').match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) return { r: 108, g: 182, b: 255 };
  const raw = match[1].length === 3 ? match[1].split('').map((ch) => ch + ch).join('') : match[1];
  return {
    r: parseInt(raw.slice(0, 2), 16),
    g: parseInt(raw.slice(2, 4), 16),
    b: parseInt(raw.slice(4, 6), 16),
  };
}

function rgbToHex(r, g, b) {
  const part = (value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

function rgbToHsv(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  let hue = 0;
  if (delta !== 0) {
    if (max === rn) hue = ((gn - bn) / delta) % 6;
    else if (max === gn) hue = (bn - rn) / delta + 2;
    else hue = (rn - gn) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  return {
    h: Math.round(hue),
    s: Math.round(max === 0 ? 0 : (delta / max) * 100),
    v: Math.round(max * 100),
  };
}

function hsvToRgb(h, s, v) {
  const hue = ((h % 360) + 360) % 360;
  const saturation = Math.max(0, Math.min(100, s)) / 100;
  const value = Math.max(0, Math.min(100, v)) / 100;
  const c = value * saturation;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = value - c;
  let rgb = [0, 0, 0];
  if (hue < 60) rgb = [c, x, 0];
  else if (hue < 120) rgb = [x, c, 0];
  else if (hue < 180) rgb = [0, c, x];
  else if (hue < 240) rgb = [0, x, c];
  else if (hue < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return {
    r: Math.round((rgb[0] + m) * 255),
    g: Math.round((rgb[1] + m) * 255),
    b: Math.round((rgb[2] + m) * 255),
  };
}

function listLiteral(values) {
  return `[${values.map((value) => (Number.isFinite(value) ? String(value) : '0')).join(',')}]`;
}

function parseList(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return [];
  let source = raw;
  if (!source.startsWith('[')) {
    source = `[${source.replace(/[;\n]+/g, ',').replace(/\s*,\s*/g, ',').replace(/\s+/g, ',')}]`;
  }
  try {
    const value = evaluateMath(source);
    const list = Array.isArray(value) ? value : [value];
    return list.map(realPart).filter((item) => Number.isFinite(item));
  } catch {
    return [];
  }
}

function splitLines(text) {
  return String(text ?? '')
    .split(/\n|;/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function themeName() {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

/* ------------------------------------------------------------------ */
/* Workspace                                                           */
/* ------------------------------------------------------------------ */

export class GraphWorkspace {
  constructor(graphState, onSave = null) {
    this.model = graphState;
    this.root = null;
    this.graphView = null;
    this.scene3d = null;
    this.scope = {};
    this.funcs = {};
    this.sliders = [];
    this.activePanel = 'expressions';
    this.audio = null;
    this.ticker = null;
    this.resizeTimer = 0;
    this.onSave = typeof onSave === 'function' ? onSave : null;
    this.saveTimer = 0;

    this.model.items ||= [];
    this.model.sliders ||= [];
    this.model.nextId ||= 1;
    this.model.angle ||= 'rad';
    this.model.complex = Boolean(this.model.complex);
    this.model.panel ||= 'expressions';
    this.model.viewMode ||= '2d';
    this.model.contrast = Boolean(this.model.contrast);
    this.model.showFeatures = this.model.showFeatures !== false;
    this.model.showIntersections = this.model.showIntersections !== false;
    this.model.table ||= { x: '1, 2, 3, 4, 5', y: '2, 4, 6, 8, 10', show: false };
    this.model.stats ||= { a: '1, 2, 3, 4, 5, 6', b: '2, 4, 6, 8, 10, 12', p: '0.5', chart: 'histogram' };
    this.model.distribution ||= { kind: 'normal', mode: 'pdf', a: null, b: null, params: {} };
    this.model.twoWay ||= { data: 'Red, Small\nRed, Large\nBlue, Small\nBlue, Small\nGreen, Large' };
  }

  /* ------------------------------ mounting ----------------------------- */

  mount(root) {
    this.root = root;
    root.innerHTML = this.markup();
    this.cacheNodes();
    this.bind();
    this.graphView = new GraphView(this.nodes.canvas, {
      onHover: (info) => this.handleHover(info),
      onPointDrag: (item, x, y) => this.onPointDrag(item, x, y),
      onPointDragEnd: (item) => this.onPointDragEnd(item),
      onAfterRender: (payload) => this.renderKeyPoints(payload),
    });
    this.graphView.setTheme(themeName());
    if (this.model.items.length === 0 && !this.model.restored) {
      this.addItem('x^2', { quiet: true, render: false });
      this.addItem('sin(x)', { quiet: true, render: false });
    }
    this.setPanel(this.model.panel, { silent: true });
    this.setViewMode(this.model.viewMode, { silent: true });
    if (this.model.view) this.graphView.setViewState(this.model.view);
    this.syncTableInputs();
    this.syncStatsInputs();
    this.applyContrast();
    this.rebuild();
    this.renderList();
    this.refreshPanels();
    this.renderTwoWay();
    this.drawStatChart();
    this.drawDistribution();
  }

  queueSave() {
    if (!this.onSave) return;
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.flushSave(), 350);
  }

  flushSave() {
    if (!this.onSave) return;
    window.clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    this.onSave(this.model, this.graphView ? this.graphView.getViewState() : null);
  }

  markup() {
    const exampleOptions = [
      ['x^2 - 4', 'Parabola'],
      ['sin(x) {x > 0}', 'Restricted sine'],
      ['x^2 + y^2 = 9', 'Implicit circle'],
      ['(cos(t), sin(t))', 'Parametric circle'],
      ['r = 2 + cos(theta)', 'Polar rose'],
      ['y < x^2 + 1', 'Inequality'],
      ['{x < 0: -x, x >= 0: x}', 'Piecewise absolute value'],
      ["f(x) = x^2", 'Function definition'],
      ["f'(x)", 'Derivative'],
      ['int(x^2, 0, 1)', 'Definite integral'],
      ['[n^2 for n = [1...5]]', 'List comprehension'],
      ['z = x^2 - y^2', '3D saddle'],
    ];
    const modelOptions = REGRESSION_MODELS.map(
      (model) => `<option value="${model.id}">${model.label} — ${model.formula}</option>`,
    ).join('');
    const distributionOptions = Object.entries(DISTRIBUTIONS)
      .map(([id, dist]) => `<option value="${id}">${dist.label}</option>`)
      .join('');

    return `
<div class="gw" data-contrast="${this.model.contrast ? 'true' : 'false'}">
  <div class="gw-head">
    <div class="gw-tabs" role="tablist" aria-label="Graphing panels">
      <button class="gw-tab is-active" type="button" role="tab" data-gw-panel="expressions" aria-selected="true">Expressions</button>
      <button class="gw-tab" type="button" role="tab" data-gw-panel="table" aria-selected="false">Table</button>
      <button class="gw-tab" type="button" role="tab" data-gw-panel="stats" aria-selected="false">Statistics</button>
      <button class="gw-tab" type="button" role="tab" data-gw-panel="distribution" aria-selected="false">Distributions</button>
    </div>
    <div class="gw-head-tools">
      <div class="gw-seg" role="group" aria-label="Graph dimension">
        <button type="button" class="is-active" data-gw-view="2d">2D</button>
        <button type="button" data-gw-view="3d">3D</button>
      </div>
      <button class="gw-chip" type="button" data-gw-audio aria-pressed="false" title="Play curve values as sound">Sound off</button>
      <label class="gw-check"><input type="checkbox" data-gw-contrast-input ${this.model.contrast ? 'checked' : ''} /> High contrast</label>
    </div>
  </div>

  <div class="gw-body">
    <aside class="gw-side" aria-label="Graphing controls">
      <section class="gw-pane" data-gw-pane="expressions">
        <form class="gw-form" data-gw-form autocomplete="off">
          <label class="gw-label" for="gw-input">Expression</label>
          <div class="gw-input-row">
            <input id="gw-input" class="gw-input" type="text" spellcheck="false" placeholder="x^2 - 4, (cos(t), sin(t)), y < x^2" aria-label="Graph expression" />
            <button class="gw-primary" type="submit">Plot</button>
          </div>
        </form>
        <p class="gw-status" data-gw-status role="status"></p>
        <ul class="gw-list" data-gw-list aria-label="Graph expressions"></ul>
        <p class="gw-empty" data-gw-empty>No expressions yet. Enter one above or pick an example.</p>

        <div class="gw-quick">
          <button type="button" data-gw-quick="point">+ Point</button>
          <button type="button" data-gw-quick="slider">+ Slider</button>
          <button type="button" data-gw-quick="action">+ Action</button>
        </div>

        <div class="gw-examples">
          <label class="gw-label" for="gw-example">Examples</label>
          <div class="gw-input-row">
            <select id="gw-example" class="gw-select">
              ${exampleOptions.map(([value, label]) => `<option value="${escapeHtml(value)}">${label}</option>`).join('')}
            </select>
            <button type="button" data-gw-add-example>Add</button>
          </div>
        </div>

        <details class="gw-cheatsheet">
          <summary>Function reference</summary>
          <div class="gw-cheat-body">
            <p class="gw-cheat-lead">Type a line, then press Plot. Angles follow the Radians or Degrees setting.</p>
            <div class="gw-cheat-group">
              <h4>Basics</h4>
              <dl class="gw-cheat-list">
                <div class="gw-cheat-row"><dt><code>x^2 - 4</code></dt><dd>Plot y = x² − 4</dd></div>
                <div class="gw-cheat-row"><dt><code>x^2 + y^2 = 9</code></dt><dd>Implicit curve</dd></div>
                <div class="gw-cheat-row"><dt><code>y &lt; x^2 + 1</code></dt><dd>Inequality, with shading</dd></div>
                <div class="gw-cheat-row"><dt><code>{x &gt; 0}</code></dt><dd>Restrict the domain</dd></div>
                <div class="gw-cheat-row"><dt><code>{x &lt; 0: -x, x &gt;= 0: x}</code></dt><dd>Piecewise function</dd></div>
                <div class="gw-cheat-row"><dt><code>(cos(t), sin(t))</code></dt><dd>Parametric curve</dd></div>
                <div class="gw-cheat-row"><dt><code>r = 2 + cos(theta)</code></dt><dd>Polar curve</dd></div>
                <div class="gw-cheat-row"><dt><code>z = x^2 - y^2</code></dt><dd>3D surface</dd></div>
              </dl>
            </div>
            <div class="gw-cheat-group">
              <h4>Calculus</h4>
              <dl class="gw-cheat-list">
                <div class="gw-cheat-row"><dt><code>f(x) = x^2</code></dt><dd>Name a function</dd></div>
                <div class="gw-cheat-row"><dt><code>f'(x)</code></dt><dd>Plot the derivative</dd></div>
                <div class="gw-cheat-row"><dt><code>derivative(x^2, 3)</code></dt><dd>Slope at x = 3</dd></div>
                <div class="gw-cheat-row"><dt><code>nthderiv(x^4, 2, 2)</code></dt><dd>Second derivative at x = 2</dd></div>
                <div class="gw-cheat-row"><dt><code>int(x^2, 0, 1)</code></dt><dd>Definite integral</dd></div>
                <div class="gw-cheat-row"><dt><code>sum(n, 1, 10)</code></dt><dd>Sum from 1 to 10</dd></div>
                <div class="gw-cheat-row"><dt><code>prod(n, 1, 5)</code></dt><dd>Product from 1 to 5</dd></div>
              </dl>
            </div>
            <div class="gw-cheat-group">
              <h4>Functions</h4>
              <dl class="gw-cheat-list">
                <div class="gw-cheat-row"><dt><code>sin(x)</code> <code>cos(x)</code> <code>tan(x)</code></dt><dd>Trigonometry</dd></div>
                <div class="gw-cheat-row"><dt><code>asin(x)</code> <code>acos(x)</code> <code>atan(x)</code></dt><dd>Inverse trigonometry</dd></div>
                <div class="gw-cheat-row"><dt><code>ln(x)</code> <code>exp(x)</code></dt><dd>Natural log and eˣ</dd></div>
                <div class="gw-cheat-row"><dt><code>sqrt(x)</code> <code>cbrt(x)</code></dt><dd>Square and cube roots</dd></div>
                <div class="gw-cheat-row"><dt><code>abs(x)</code> <code>floor(x)</code> <code>ceil(x)</code></dt><dd>Absolute value and rounding</dd></div>
                <div class="gw-cheat-row"><dt><code>min(a, b)</code> <code>max(a, b)</code></dt><dd>Smaller and larger value</dd></div>
                <div class="gw-cheat-row"><dt><code>mod(x, 3)</code> <code>gcd(a, b)</code></dt><dd>Remainder and divisor</dd></div>
                <div class="gw-cheat-row"><dt><code>fact(n)</code> <code>ncr(n, k)</code></dt><dd>Factorial and combinations</dd></div>
              </dl>
            </div>
            <div class="gw-cheat-group">
              <h4>Lists and statistics</h4>
              <dl class="gw-cheat-list">
                <div class="gw-cheat-row"><dt><code>[1, 2, 3]</code></dt><dd>List of values</dd></div>
                <div class="gw-cheat-row"><dt><code>[1...5]</code></dt><dd>Range from 1 to 5</dd></div>
                <div class="gw-cheat-row"><dt><code>[n^2 for n = [1...5]]</code></dt><dd>List comprehension</dd></div>
                <div class="gw-cheat-row"><dt><code>mean([1, 2, 3])</code></dt><dd>Average; also median and total</dd></div>
                <div class="gw-cheat-row"><dt><code>stdev([1, 2, 3])</code></dt><dd>Sample standard deviation</dd></div>
                <div class="gw-cheat-row"><dt><code>cov(A, B)</code> <code>corr(A, B)</code></dt><dd>Covariance and correlation</dd></div>
                <div class="gw-cheat-row"><dt><code>normalpdf(x, 0, 1)</code></dt><dd>Normal density; also normalcdf</dd></div>
                <div class="gw-cheat-row"><dt><code>binomialpdf(k, 10, 0.5)</code></dt><dd>Binomial probability</dd></div>
              </dl>
            </div>
            <div class="gw-cheat-group">
              <h4>Variables, sliders and models</h4>
              <dl class="gw-cheat-list">
                <div class="gw-cheat-row"><dt><code>a = 2</code></dt><dd>Slider; then use a in a plot</dd></div>
                <div class="gw-cheat-row"><dt><code>a*x^2</code></dt><dd>Curve that follows the slider</dd></div>
                <div class="gw-cheat-row"><dt><code>y ~ a*x + b</code></dt><dd>Regression in the Table tab</dd></div>
                <div class="gw-cheat-row"><dt><code>3 + 4*i</code></dt><dd>Complex number; turn on Complex</dd></div>
                <div class="gw-cheat-row"><dt><code>det([[1, 2], [3, 4]])</code></dt><dd>Matrix determinant; also inv and rref</dd></div>
              </dl>
            </div>
          </div>
        </details>

        <div class="gw-options">
          <label class="gw-check"><input type="checkbox" data-gw-features ${this.model.showFeatures ? 'checked' : ''} /> Key points</label>
          <label class="gw-check"><input type="checkbox" data-gw-intersections ${this.model.showIntersections ? 'checked' : ''} /> Intersections</label>
          <label class="gw-check"><input type="checkbox" data-gw-angle="rad" ${this.model.angle === 'rad' ? 'checked' : ''} /> Radians</label>
          <label class="gw-check"><input type="checkbox" data-gw-angle="deg" ${this.model.angle === 'deg' ? 'checked' : ''} /> Degrees</label>
          <label class="gw-check"><input type="checkbox" data-gw-complex ${this.model.complex ? 'checked' : ''} /> Complex</label>
        </div>

        <div class="gw-sliders" data-gw-sliders></div>
        <p class="gw-hint">Drag empty space to move. Scroll to zoom. Click to trace. Drag a point to move it. Use arrows to pan and + or − to zoom.</p>
      </section>

      <section class="gw-pane" data-gw-pane="table" hidden>
        <label class="gw-field">X values
          <textarea class="gw-textarea" data-gw-table-x rows="3" spellcheck="false" aria-label="X values">${escapeHtml(this.model.table.x)}</textarea>
        </label>
        <label class="gw-field">Y values
          <textarea class="gw-textarea" data-gw-table-y rows="3" spellcheck="false" aria-label="Y values">${escapeHtml(this.model.table.y)}</textarea>
        </label>
        <label class="gw-check"><input type="checkbox" data-gw-table-show ${this.model.table.show ? 'checked' : ''} /> Show table points</label>
        <p class="gw-status" data-gw-table-status role="status"></p>
        <div class="gw-table-preview" data-gw-table-preview></div>

        <div class="gw-subhead">Regression</div>
        <label class="gw-field">Model
          <select class="gw-select" data-gw-fit-kind>${modelOptions}</select>
        </label>
        <button type="button" class="gw-primary gw-wide" data-gw-fit>Fit to table</button>
        <div class="gw-fit-result" data-gw-fit-result></div>

        <details class="gw-details">
          <summary>Two-way table</summary>
          <p class="gw-hint">One pair per line: <code>Row, Column</code>.</p>
          <textarea class="gw-textarea" data-gw-two-input rows="5" spellcheck="false" aria-label="Two-way table data">${escapeHtml(this.model.twoWay.data)}</textarea>
          <button type="button" data-gw-two-build>Build two-way table</button>
          <div data-gw-two-result></div>
        </details>
      </section>

      <section class="gw-pane" data-gw-pane="stats" hidden>
        <div class="gw-subhead">Lists</div>
        <label class="gw-field">List A
          <textarea class="gw-textarea" data-gw-stat-a rows="2" spellcheck="false" aria-label="Statistics list A">${escapeHtml(this.model.stats.a)}</textarea>
        </label>
        <label class="gw-field">List B (for covariance and correlation)
          <textarea class="gw-textarea" data-gw-stat-b rows="2" spellcheck="false" aria-label="Statistics list B">${escapeHtml(this.model.stats.b)}</textarea>
        </label>
        <label class="gw-field">Quantile p
          <input class="gw-input" data-gw-stat-p value="${escapeHtml(this.model.stats.p)}" inputmode="decimal" aria-label="Quantile probability" />
        </label>
        <p class="gw-status" data-gw-stat-status role="status"></p>
        <div class="gw-stat-grid" data-gw-stat-out></div>
        <label class="gw-field">Chart
          <select class="gw-select" data-gw-stat-chart>
            <option value="histogram" ${this.model.stats.chart === 'histogram' ? 'selected' : ''}>Histogram</option>
            <option value="dotplot" ${this.model.stats.chart === 'dotplot' ? 'selected' : ''}>Dot plot</option>
            <option value="boxplot" ${this.model.stats.chart === 'boxplot' ? 'selected' : ''}>Box plot</option>
          </select>
        </label>
        <div class="gw-chart"><canvas data-gw-stat-canvas aria-label="Statistics chart"></canvas></div>
      </section>

      <section class="gw-pane" data-gw-pane="distribution" hidden>
        <label class="gw-field">Distribution
          <select class="gw-select" data-gw-dist-kind>${distributionOptions}</select>
        </label>
        <div class="gw-param-grid" data-gw-dist-params></div>
        <div class="gw-two-fields">
          <label class="gw-field">Lower bound
            <input class="gw-input" data-gw-dist-a inputmode="decimal" />
          </label>
          <label class="gw-field">Upper bound
            <input class="gw-input" data-gw-dist-b inputmode="decimal" />
          </label>
        </div>
        <div class="gw-seg" role="group" aria-label="Distribution view">
          <button type="button" class="is-active" data-gw-dist-mode="pdf">PDF / PMF</button>
          <button type="button" data-gw-dist-mode="cdf">CDF</button>
        </div>
        <div class="gw-chart gw-chart--tall"><canvas data-gw-dist-canvas aria-label="Probability distribution chart"></canvas></div>
        <p class="gw-dist-prob" data-gw-dist-prob aria-live="polite"></p>
      </section>
    </aside>

    <div class="gw-main">
      <div class="gw-stage">
        <canvas id="gw-canvas" class="gw-canvas" tabindex="0" aria-label="Function plot. Arrow keys pan, plus and minus zoom, F fits, S squares, 0 resets."></canvas>
        <canvas id="gw-canvas3d" class="gw-canvas" tabindex="0" hidden aria-label="3D plot. Drag to orbit, scroll to zoom."></canvas>
        <div class="gw-toolbar" role="toolbar" aria-label="Graph tools">
          <button type="button" data-gw-zoom="in" aria-label="Zoom in" title="Zoom in">+</button>
          <button type="button" data-gw-zoom="out" aria-label="Zoom out" title="Zoom out">−</button>
          <button type="button" data-gw-zoom="fit" title="Zoom fit">Fit</button>
          <button type="button" data-gw-zoom="square" title="Zoom square">Square</button>
          <button type="button" data-gw-zoom="reset" aria-label="Reset view" title="Reset view">⌂</button>
          <span class="gw-toolsep" aria-hidden="true"></span>
          <button type="button" data-gw-ticker aria-pressed="false" title="Run actions on a timer">Ticker</button>
          <span class="gw-angle" data-gw-angle-label>RAD</span>
        </div>
        <div class="gw-readout" data-gw-readout aria-live="polite">Drag to move · scroll to zoom</div>
      </div>
      <div class="gw-keypoints" data-gw-keypoints aria-live="polite"></div>
      <div class="gw-legend" data-gw-legend></div>
      <p class="gw-stage-note" data-gw-stage-note></p>
    </div>
  </div>
</div>`;
  }

  cacheNodes() {
    this.nodes = {
      status: $('[data-gw-status]', this.root),
      list: $('[data-gw-list]', this.root),
      empty: $('[data-gw-empty]', this.root),
      input: $('#gw-input', this.root),
      canvas: $('#gw-canvas', this.root),
      canvas3d: $('#gw-canvas3d', this.root),
      readout: $('[data-gw-readout]', this.root),
      keypoints: $('[data-gw-keypoints]', this.root),
      legend: $('[data-gw-legend]', this.root),
      sliders: $('[data-gw-sliders]', this.root),
      tableX: $('[data-gw-table-x]', this.root),
      tableY: $('[data-gw-table-y]', this.root),
      tablePreview: $('[data-gw-table-preview]', this.root),
      tableStatus: $('[data-gw-table-status]', this.root),
      fitKind: $('[data-gw-fit-kind]', this.root),
      fitResult: $('[data-gw-fit-result]', this.root),
      statA: $('[data-gw-stat-a]', this.root),
      statB: $('[data-gw-stat-b]', this.root),
      statP: $('[data-gw-stat-p]', this.root),
      statOut: $('[data-gw-stat-out]', this.root),
      statStatus: $('[data-gw-stat-status]', this.root),
      statChart: $('[data-gw-stat-canvas]', this.root),
      distKind: $('[data-gw-dist-kind]', this.root),
      distParams: $('[data-gw-dist-params]', this.root),
      distA: $('[data-gw-dist-a]', this.root),
      distB: $('[data-gw-dist-b]', this.root),
      distCanvas: $('[data-gw-dist-canvas]', this.root),
      distProb: $('[data-gw-dist-prob]', this.root),
      stageNote: $('[data-gw-stage-note]', this.root),
    };
  }

  bind() {
    const on = (target, event, handler, options) => target?.addEventListener(event, handler, options);

    on($('[data-gw-form]', this.root), 'submit', (event) => {
      event.preventDefault();
      if (this.addItem(this.nodes.input.value)) this.nodes.input.value = '';
      this.nodes.input.focus();
    });
    on(this.nodes.input, 'input', () => this.setStatus(''));

    on($('[data-gw-add-example]', this.root), 'click', () => {
      const value = $('#gw-example', this.root).value;
      this.addItem(value);
    });

    on(this.root, 'click', (event) => {
      const panelBtn = event.target.closest('[data-gw-panel]');
      if (panelBtn) this.setPanel(panelBtn.dataset.gwPanel);

      const viewBtn = event.target.closest('[data-gw-view]');
      if (viewBtn) this.setViewMode(viewBtn.dataset.gwView);

      const zoomBtn = event.target.closest('[data-gw-zoom]');
      if (zoomBtn) this.zoomAction(zoomBtn.dataset.gwZoom);

      const quick = event.target.closest('[data-gw-quick]');
      if (quick) this.quickAdd(quick.dataset.gwQuick);

      const distMode = event.target.closest('[data-gw-dist-mode]');
      if (distMode) {
        this.model.distribution.mode = distMode.dataset.gwDistMode;
        $$('[data-gw-dist-mode]', this.root).forEach((btn) =>
          btn.classList.toggle('is-active', btn === distMode));
        this.drawDistribution();
      }

      if (event.target.closest('[data-gw-ticker]')) this.toggleTicker();
      if (event.target.closest('[data-gw-audio]')) this.toggleAudio();
      if (event.target.closest('[data-gw-fit]')) this.fitFromButton();
      if (event.target.closest('[data-gw-two-build]')) this.renderTwoWay();
    });

    on($('[data-gw-features]', this.root), 'change', (event) => {
      this.model.showFeatures = event.target.checked;
      this.graphView.showFeatures = this.model.showFeatures;
      this.graphView.draw();
    });
    on($('[data-gw-intersections]', this.root), 'change', (event) => {
      this.model.showIntersections = event.target.checked;
      this.graphView.showIntersections = this.model.showIntersections;
      this.graphView.draw();
    });
    on($('[data-gw-contrast-input]', this.root), 'change', () => {
      this.model.contrast = $('[data-gw-contrast-input]', this.root).checked;
      this.applyContrast();
    });
    $$('[data-gw-angle]', this.root).forEach((input) => {
      on(input, 'change', () => {
        this.model.angle = input.dataset.gwAngle;
        $$('[data-gw-angle]', this.root).forEach((other) => {
          other.checked = other.dataset.gwAngle === this.model.angle;
        });
        const label = $('[data-gw-angle-label]', this.root);
        if (label) label.textContent = this.model.angle.toUpperCase();
        this.rebuild();
      });
    });
    on($('[data-gw-complex]', this.root), 'change', (event) => {
      this.model.complex = event.target.checked;
      this.rebuild();
    });

    on(this.nodes.tableX, 'input', () => this.tableChanged());
    on(this.nodes.tableY, 'input', () => this.tableChanged());
    on($('[data-gw-table-show]', this.root), 'change', (event) => {
      this.model.table.show = event.target.checked;
      this.rebuild();
    });
    on(this.nodes.statA, 'input', () => this.statsChanged());
    on(this.nodes.statB, 'input', () => this.statsChanged());
    on(this.nodes.statP, 'input', () => this.statsChanged());
    on($('[data-gw-stat-chart]', this.root), 'change', (event) => {
      this.model.stats.chart = event.target.value;
      this.drawStatChart();
    });
    on(this.nodes.distKind, 'change', () => this.setDistribution(this.nodes.distKind.value));
    on(this.nodes.distA, 'input', () => {
      this.model.distribution.a = this.nodes.distA.value;
      this.drawDistribution();
    });
    on(this.nodes.distB, 'input', () => {
      this.model.distribution.b = this.nodes.distB.value;
      this.drawDistribution();
    });

    for (const type of ['pointerup', 'wheel', 'change', 'input', 'click', 'keyup']) {
      on(this.root, type, () => this.queueSave(), type === 'wheel' ? { passive: true } : undefined);
    }

    this.bindCanvasKeys();
  }

  bindCanvasKeys() {
    const handle = (event) => {
      if (!this.graphView) return;
      const step = event.shiftKey ? 0.02 : 0.1;
      const width = this.graphView.width;
      const height = this.graphView.height;
      let used = true;
      switch (event.key) {
        case 'ArrowLeft':
          this.graphView.view.cx -= (width * step) / this.graphView.view.scale;
          break;
        case 'ArrowRight':
          this.graphView.view.cx += (width * step) / this.graphView.view.scale;
          break;
        case 'ArrowUp':
          this.graphView.view.cy += (height * step) / this.graphView.view.scale;
          break;
        case 'ArrowDown':
          this.graphView.view.cy -= (height * step) / this.graphView.view.scale;
          break;
        case '+':
        case '=':
          this.graphView.zoom(1.2);
          break;
        case '-':
        case '_':
          this.graphView.zoom(1 / 1.2);
          break;
        case '0':
          this.graphView.resetView();
          break;
        case 'f':
        case 'F':
          this.graphView.zoomFit();
          break;
        case 's':
        case 'S':
          this.graphView.zoomSquare();
          break;
        default:
          used = false;
      }
      if (used) {
        event.preventDefault();
        this.graphView.draw();
      }
    };
    this.nodes.canvas.addEventListener('keydown', handle);

    const handle3d = (event) => {
      if (!this.scene3d) return;
      const scene = this.scene3d;
      let used = true;
      switch (event.key) {
        case 'ArrowLeft':
          scene.view.yaw -= 0.08;
          break;
        case 'ArrowRight':
          scene.view.yaw += 0.08;
          break;
        case 'ArrowUp':
          scene.view.pitch = Math.min(1.45, scene.view.pitch + 0.06);
          break;
        case 'ArrowDown':
          scene.view.pitch = Math.max(0.06, scene.view.pitch - 0.06);
          break;
        case '+':
        case '=':
          scene.zoom(1.15);
          break;
        case '-':
        case '_':
          scene.zoom(1 / 1.15);
          break;
        case '0':
          scene.resetView();
          break;
        default:
          used = false;
      }
      if (used) {
        event.preventDefault();
        scene.draw();
      }
    };
    this.nodes.canvas3d.addEventListener('keydown', handle3d);
  }

  resize() {
    this.graphView?.resize();
    if (this.model.viewMode === '3d') this.scene3d?.resize();
    if (this.activePanel === 'stats') this.drawStatChart();
    if (this.activePanel === 'distribution') this.drawDistribution();
    if (this.activePanel === 'table') this.renderTablePreview();
  }

  setTheme(theme) {
    this.graphView?.setTheme(theme);
    this.scene3d?.setTheme(theme);
    if (this.activePanel === 'stats') this.drawStatChart();
    if (this.activePanel === 'distribution') this.drawDistribution();
  }

  /* ------------------------------ status ------------------------------- */

  setStatus(message, error = false) {
    if (!this.nodes?.status) return;
    this.nodes.status.textContent = message || '';
    this.nodes.status.classList.toggle('is-error', Boolean(error));
  }

  /* ---------------------------- expressions ---------------------------- */

  addItem(input, { quiet = false, render = true } = {}) {
    const text = String(input || '').trim();
    if (!text) {
      if (!quiet) this.setStatus('Enter an expression first.', true);
      return false;
    }
    if (this.model.items.length >= GRAPH_LIMIT) {
      if (!quiet) this.setStatus(`You can plot up to ${GRAPH_LIMIT} expressions.`, true);
      return false;
    }
    if (this.model.items.some((item) => item.input.toLowerCase() === text.toLowerCase())) {
      if (!quiet) this.setStatus('This expression is already on the plot.', true);
      return false;
    }
    const item = {
      id: this.model.nextId++,
      input: text,
      color: COLOR_PALETTE[this.model.items.length % COLOR_PALETTE.length],
      visible: true,
      width: 2.1,
      opacity: 1,
      dash: 'solid',
      label: '',
      fillOpacity: 0.22,
    };
    this.model.items.push(item);
    if (!quiet) this.setStatus('');
    this.rebuild();
    if (render) this.renderList();
    this.renderSliders();
    return true;
  }

  removeItem(id) {
    this.model.items = this.model.items.filter((item) => item.id !== id);
    this.rebuild();
    this.renderList();
    this.renderSliders();
  }

  changeItemInput(item, text) {
    const value = text.trim();
    if (!value) {
      this.removeItem(item.id);
      return;
    }
    item.input = value;
    this.rebuild();
    this.renderList();
    this.renderSliders();
  }

  quickAdd(kind) {
    if (kind === 'point') {
      this.addItem('(1, 2)');
    } else if (kind === 'slider') {
      const name = window.prompt('Slider variable name (for example a):', 'a');
      if (!name || !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(name)) return;
      const safe = name.toLowerCase();
      if (RESERVED.has(safe)) {
        this.setStatus('That name is reserved. Use another letter.', true);
        return;
      }
      this.addItem(`${safe} = 1`);
      const item = this.model.items.find((entry) => entry.name === safe);
      if (item) this.toggleSlider(item);
      this.renderList();
    } else if (kind === 'action') {
      this.addItem('a -> a + 1');
    }
  }

  toggleSlider(item) {
    const name = item.name;
    if (!name) return;
    const existing = this.model.sliders.findIndex((slider) => slider.name === name);
    if (existing >= 0) {
      this.model.sliders.splice(existing, 1);
    } else {
      const value = Number.isFinite(item.value) ? item.value : 1;
      this.model.sliders.push({
        name,
        min: value - 10,
        max: value + 10,
        step: 0.1,
        value,
        auto: false,
      });
    }
    this.rebuild();
    this.renderList();
    this.renderSliders();
  }

  renderList() {
    if (!this.nodes?.list) return;
    const list = this.nodes.list;
    list.replaceChildren(
      ...this.model.items.map((item) => this.itemRow(item)),
    );
    if (this.nodes.empty) this.nodes.empty.hidden = this.model.items.length > 0;
    this.renderLegend();
    this.renderFitResult();
  }

  itemRow(item) {
    const li = el('li', 'gw-item');
    li.dataset.id = String(item.id);
    if (item.error) li.classList.add('is-error');
    if (item.visible === false) li.classList.add('is-hidden');

    const head = el('div', 'gw-item-head');
    const color = document.createElement('input');
    color.type = 'color';
    color.className = 'gw-color';
    color.value = item.color;
    color.setAttribute('aria-label', `Colour for ${item.input}`);
    color.addEventListener('input', () => {
      item.color = color.value;
      this.drawAll();
      this.renderLegend();
    });

    const expr = document.createElement('input');
    expr.type = 'text';
    expr.className = 'gw-expr';
    expr.value = item.input;
    expr.spellcheck = false;
    expr.setAttribute('aria-label', 'Expression');
    expr.addEventListener('change', () => this.changeItemInput(item, expr.value));
    expr.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        expr.blur();
      }
    });

    const eye = el('button', 'gw-icon', item.visible === false ? '○' : '●');
    eye.type = 'button';
    eye.title = item.visible === false ? 'Show' : 'Hide';
    eye.setAttribute('aria-label', `${item.visible === false ? 'Show' : 'Hide'} ${item.input}`);
    eye.setAttribute('aria-pressed', String(item.visible !== false));
    eye.addEventListener('click', () => {
      item.visible = item.visible === false;
      eye.textContent = item.visible === false ? '○' : '●';
      eye.setAttribute('aria-pressed', String(item.visible !== false));
      li.classList.toggle('is-hidden', item.visible === false);
      this.drawAll();
      this.renderLegend();
    });

    const style = el('button', 'gw-icon', 'Aa');
    style.type = 'button';
    style.title = 'Style and colour';
    style.setAttribute('aria-label', `Style for ${item.input}`);
    style.setAttribute('aria-expanded', 'false');

    const remove = el('button', 'gw-icon gw-icon--danger', '×');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Remove ${item.input}`);
    remove.addEventListener('click', () => this.removeItem(item.id));

    head.append(color, expr, eye, style, remove);

    const meta = el('p', 'gw-item-meta');
    this.fillMeta(meta, item);

    const tools = el('div', 'gw-tools');
    tools.hidden = true;
    style.addEventListener('click', () => {
      tools.hidden = !tools.hidden;
      style.setAttribute('aria-expanded', String(!tools.hidden));
    });

    const widthLabel = el('label', 'gw-mini');
    widthLabel.append(el('span', '', 'Width'));
    const width = document.createElement('input');
    width.type = 'range';
    width.min = '1';
    width.max = '8';
    width.step = '0.5';
    width.value = String(item.width ?? 2.1);
    width.addEventListener('input', () => {
      item.width = Number(width.value);
      this.drawAll();
    });
    widthLabel.append(width);

    const opacityLabel = el('label', 'gw-mini');
    opacityLabel.append(el('span', '', 'Opacity'));
    const opacity = document.createElement('input');
    opacity.type = 'range';
    opacity.min = '0.1';
    opacity.max = '1';
    opacity.step = '0.05';
    opacity.value = String(item.opacity ?? 1);
    opacity.addEventListener('input', () => {
      item.opacity = Number(opacity.value);
      this.drawAll();
    });
    opacityLabel.append(opacity);

    const dashLabel = el('label', 'gw-mini');
    dashLabel.append(el('span', '', 'Line'));
    const dash = document.createElement('select');
    dash.className = 'gw-select gw-select--mini';
    for (const [value, label] of [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']]) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      if ((item.dash || 'solid') === value) option.selected = true;
      dash.append(option);
    }
    dash.addEventListener('change', () => {
      item.dash = dash.value;
      this.drawAll();
    });
    dashLabel.append(dash);

    const labelLabel = el('label', 'gw-mini');
    labelLabel.append(el('span', '', 'Label'));
    const label = document.createElement('input');
    label.type = 'text';
    label.className = 'gw-mini-input';
    label.placeholder = 'none';
    label.value = item.label || '';
    label.setAttribute('aria-label', 'Curve label');
    label.addEventListener('change', () => {
      item.label = label.value.trim();
      this.drawAll();
    });
    labelLabel.append(label);

    const colorTools = el('div', 'gw-color-tools');
    const rgb = hexToRgb(item.color);
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    const rgbInputs = {};
    for (const channel of ['r', 'g', 'b']) {
      const wrap = el('label', 'gw-mini gw-mini--tight');
      wrap.append(el('span', '', channel.toUpperCase()));
      const input = document.createElement('input');
      input.type = 'number';
      input.min = '0';
      input.max = '255';
      input.value = String(rgb[channel]);
      input.setAttribute('aria-label', `${channel.toUpperCase()} channel`);
      wrap.append(input);
      rgbInputs[channel] = input;
      colorTools.append(wrap);
    }
    const hsvInputs = {};
    for (const channel of ['h', 's', 'v']) {
      const wrap = el('label', 'gw-mini gw-mini--tight');
      wrap.append(el('span', '', channel.toUpperCase()));
      const input = document.createElement('input');
      input.type = 'number';
      input.min = '0';
      input.max = channel === 'h' ? '360' : '100';
      input.value = String(hsv[channel]);
      input.setAttribute('aria-label', `${channel.toUpperCase()} colour value`);
      wrap.append(input);
      hsvInputs[channel] = input;
      colorTools.append(wrap);
    }
    const applyRgb = () => {
      const next = rgbToHex(
        Number(rgbInputs.r.value),
        Number(rgbInputs.g.value),
        Number(rgbInputs.b.value),
      );
      item.color = next;
      color.value = next;
      const nextHsv = rgbToHsv(
        Number(rgbInputs.r.value),
        Number(rgbInputs.g.value),
        Number(rgbInputs.b.value),
      );
      hsvInputs.h.value = String(nextHsv.h);
      hsvInputs.s.value = String(nextHsv.s);
      hsvInputs.v.value = String(nextHsv.v);
      this.drawAll();
      this.renderLegend();
    };
    for (const input of Object.values(rgbInputs)) input.addEventListener('input', applyRgb);
    for (const input of Object.values(hsvInputs)) {
      input.addEventListener('input', () => {
        const nextRgb = hsvToRgb(
          Number(hsvInputs.h.value),
          Number(hsvInputs.s.value),
          Number(hsvInputs.v.value),
        );
        rgbInputs.r.value = String(nextRgb.r);
        rgbInputs.g.value = String(nextRgb.g);
        rgbInputs.b.value = String(nextRgb.b);
        applyRgb();
      });
    }

    tools.append(widthLabel, opacityLabel, dashLabel, labelLabel, colorTools);

    if (item.sliderCandidate) {
      const sliderBtn = el('button', 'gw-mini-btn', item.hasSlider ? 'Remove slider' : 'Add slider');
      sliderBtn.type = 'button';
      sliderBtn.addEventListener('click', () => this.toggleSlider(item));
      tools.append(sliderBtn);
    }

    if (this.model.angle) {
      /* Nothing else here. Angle is a workspace option. */
    }

    li.append(head, meta, tools);

    if (item.kind === 'action') {
      const run = el('button', 'gw-mini-btn', 'Run action');
      run.type = 'button';
      run.addEventListener('click', () => this.runAction(item));
      li.append(run);
    }
    return li;
  }

  fillMeta(meta, item) {
    meta.classList.toggle('is-error', Boolean(item.error));
    if (item.error) {
      meta.textContent = item.error;
      return;
    }
    const kind = item.kind || '';
    const labelKind = this.model.viewMode === '3d' && item.threeKind ? item.threeKind : kind;
    const parts = [];
    const labels = {
      explicit: 'function',
      implicit: 'implicit',
      parametric: 'parametric',
      polar: 'polar',
      inequality: 'inequality',
      point: 'point',
      point3d: 'point 3D',
      curve3d: 'curve 3D',
      vector3d: 'vector 3D',
      surface: 'surface',
      assignment: 'value',
      function: 'function definition',
      action: 'action',
      regression: 'regression',
      value: 'value',
    };
    if (labels[labelKind]) parts.push(labels[labelKind]);
    if (kind === 'assignment' && Number.isFinite(item.value)) parts.push(`${item.name} = ${formatNumber(item.value)}`);
    if (kind === 'value') {
      const text = formatValue(item.value);
      if (text && text !== 'undefined' && text !== 'NaN') parts.push(`= ${text}`);
    }
    if (kind === 'action') parts.push(item.compiled?.source || item.input);
    if (kind === 'regression' && item.fit) {
      const letters = item.fit.paramNames || Object.keys(item.fit.params);
      parts.push(item.fit.equation);
      parts.push(`R² = ${formatNumber(item.fit.r2, 5)}`);
      parts.push(letters.map((letter) => `${letter} = ${formatNumber(item.fit.params[letter], 5)}`).join(' · '));
    }
    if ((kind === 'explicit' || !kind) && item.compiled) {
      const y = this.evaluateItem(item, this.graphView?.view?.cx ?? 0);
      if (Number.isFinite(y)) parts.push(`f(${formatGraphValue(this.graphView?.view?.cx ?? 0)}) = ${formatGraphValue(y)}`);
    }
    meta.textContent = parts.join(' · ') || '—';
  }

  evaluateItem(item, x) {
    if (!item.compiled) return NaN;
    try {
      return realPart(item.compiled.evaluate({ ...this.scope, x }));
    } catch {
      return NaN;
    }
  }

  renderLegend() {
    if (!this.nodes?.legend) return;
    const items = this.model.items.filter(
      (item) => item.visible !== false && item.compiled && item.kind !== 'action' && item.kind !== 'assignment',
    );
    this.nodes.legend.replaceChildren(
      ...items.map((item) => {
        const chip = el('span', 'gw-legend-item');
        const dot = el('span', 'gw-legend-dot');
        dot.style.background = item.color;
        chip.append(dot, el('span', '', item.label || item.input));
        return chip;
      }),
    );
  }

  /* ------------------------------ sliders ------------------------------ */

  renderSliders() {
    if (!this.nodes?.sliders) return;
    const sliders = this.model.sliders;
    const host = this.nodes.sliders;
    host.replaceChildren();
    if (!sliders.length) return;
    host.append(el('div', 'gw-subhead', 'Sliders'));
    for (const slider of sliders) {
      const row = el('div', 'gw-slider');
      row.dataset.name = slider.name;
      const top = el('div', 'gw-slider-top');
      const name = el('span', 'gw-slider-name', slider.name);
      const value = el('input', 'gw-slider-value');
      value.type = 'number';
      value.step = String(slider.step);
      value.value = String(slider.value);
      value.setAttribute('aria-label', `Value of ${slider.name}`);
      const range = document.createElement('input');
      range.type = 'range';
      range.min = String(slider.min);
      range.max = String(slider.max);
      range.step = String(slider.step);
      range.value = String(slider.value);
      range.setAttribute('aria-label', `Slider for ${slider.name}`);
      const apply = (raw, fromRange) => {
        const number = Number(raw);
        if (!Number.isFinite(number)) return;
        slider.value = number;
        this.scope[slider.name] = number;
        if (fromRange) value.value = String(number);
        else range.value = String(number);
        this.graphView?.draw();
        this.refreshMetas();
        this.sync3D();
      };
      range.addEventListener('input', () => apply(range.value, true));
      value.addEventListener('input', () => apply(value.value, false));
      top.append(name, value);
      row.append(top, range);

      const limits = el('div', 'gw-slider-limits');
      for (const [key, labelText] of [['min', 'Min'], ['max', 'Max'], ['step', 'Step']]) {
        const wrap = el('label', 'gw-mini gw-mini--tight');
        wrap.append(el('span', '', labelText));
        const input = document.createElement('input');
        input.type = 'number';
        input.step = 'any';
        input.value = String(slider[key]);
        input.setAttribute('aria-label', `Slider ${key} for ${slider.name}`);
        input.addEventListener('change', () => {
          const number = Number(input.value);
          if (!Number.isFinite(number)) return;
          if (key === 'step' && number <= 0) return;
          slider[key] = number;
          range.min = String(slider.min);
          range.max = String(slider.max);
          range.step = String(slider.step);
          if (slider.value < slider.min) slider.value = slider.min;
          if (slider.value > slider.max) slider.value = slider.max;
          range.value = String(slider.value);
          value.value = String(slider.value);
          this.scope[slider.name] = slider.value;
          this.graphView?.draw();
          this.sync3D();
        });
        wrap.append(input);
        limits.append(wrap);
      }
      row.append(limits);

      if (slider.auto) {
        const note = el('span', 'gw-slider-auto', 'auto');
        top.append(note);
      }
      host.append(row);
    }
  }

  refreshMetas() {
    if (!this.nodes?.list) return;
    $$('.gw-item', this.nodes.list).forEach((row) => {
      const item = this.model.items.find((entry) => String(entry.id) === row.dataset.id);
      const meta = $('.gw-item-meta', row);
      if (item && meta) this.fillMeta(meta, item);
    });
  }

  /* --------------------------- compile and draw ------------------------- */

  tableValues() {
    return {
      xs: parseList(this.model.table.x),
      ys: parseList(this.model.table.y),
    };
  }

  rebuild() {
    this.scope = {};
    this.funcs = {};
    const angle = this.model.angle;
    const options = { angle, funcs: this.funcs, complex: this.model.complex };

    /* Pass 1: definitions, assignments and actions. */
    for (const item of this.model.items) {
      item.error = '';
      item.kind = '';
      try {
        const compiled = compileGraphLine(item.input, options);
        item.compiled = compiled;
        item.kind = compiled.kind;
        if (compiled.kind === 'assignment') {
          item.name = compiled.name;
          item.sliderCandidate = true;
          const value = realPart(compiled.evaluate(this.scope));
          item.value = value;
          if (Number.isFinite(value)) this.scope[compiled.name] = value;
        }
        if (compiled.kind === 'function') {
          item.name = compiled.name;
          item.sliderCandidate = false;
        }
        if (compiled.kind === 'action') {
          item.target = compiled.target;
          item.sliderCandidate = false;
          if (!(compiled.target in this.scope)) this.scope[compiled.target] = 0;
        }
      } catch (error) {
        item.error = error.message || 'Check the expression';
        item.compiled = null;
      }
    }

    /* Pass 2: regressions use the table. */
    const { xs, ys } = this.tableValues();
    for (const item of this.model.items) {
      if (item.kind !== 'regression' || !item.compiled) continue;
      try {
        item.fit = fitRegression(item.compiled.model, xs, ys);
        for (const [letter, value] of Object.entries(item.fit.params)) {
          this.scope[letter] = value;
        }
      } catch (error) {
        item.fit = null;
        item.error = error.message || 'Not enough data for this fit';
      }
    }

    /* Pass 3: sliders override values and create automatic sliders. */
    for (const slider of this.model.sliders) {
      if (Number.isFinite(slider.value)) this.scope[slider.name] = slider.value;
    }
    const used = new Set();
    for (const item of this.model.items) {
      if (!item.compiled || item.kind === 'assignment' || item.kind === 'function') continue;
      for (const name of item.compiled.variables || []) {
        if (RESERVED.has(name) || NOT_VARIABLES.has(name) || name in this.funcs || name in this.scope) continue;
        if (name.length > 12) continue;
        used.add(name);
      }
    }
    for (const item of this.model.items) {
      if (item.kind === 'action' && item.target && !(item.target in this.scope)) {
        this.scope[item.target] = 0;
        used.add(item.target);
      }
    }
    const nextSliders = [];
    for (const name of used) {
      const existing = this.model.sliders.find((slider) => slider.name === name);
      if (existing) {
        nextSliders.push(existing);
      } else {
        const value = Number.isFinite(this.scope[name]) ? this.scope[name] : 1;
        nextSliders.push({
          name,
          min: value - 10,
          max: value + 10,
          step: 0.1,
          value,
          auto: true,
        });
      }
    }
    for (const slider of this.model.sliders) {
      if (!slider.auto && !used.has(slider.name)) nextSliders.push(slider);
    }
    this.model.sliders = nextSliders;
    for (const item of this.model.items) {
      if (item.kind === 'assignment') item.hasSlider = false;
    }
    for (const slider of this.model.sliders) {
      if (Number.isFinite(slider.value)) this.scope[slider.name] = slider.value;
      const item = this.model.items.find((entry) => entry.kind === 'assignment' && entry.name === slider.name);
      if (item) item.hasSlider = true;
    }

    /* Pass 4: recompile everything against the final functions. */
    for (const item of this.model.items) {
      if (!item.input) continue;
      try {
        const compiled = compileGraphLine(item.input, { angle, funcs: this.funcs, complex: this.model.complex });
        item.compiled = compiled;
        item.kind = compiled.kind;
        if (compiled.kind === 'assignment') {
          item.name = compiled.name;
          item.value = realPart(compiled.evaluate(this.scope));
        }
        if (compiled.kind === 'value') {
          item.value = compiled.evaluate(this.scope);
        }
        item.error = '';
      } catch (error) {
        item.error = error.message || 'Check the expression';
      }
    }

    this.graphView?.setScope(this.scope);
    this.graphView.showFeatures = this.model.showFeatures;
    this.graphView.showIntersections = this.model.showIntersections;
    this.drawAll();
    this.refreshMetas();
    this.renderSliders();
    this.refreshPanels();
  }

  drawAll() {
    if (!this.graphView) return;
    const items = [];
    for (const item of this.model.items) {
      if (!item.compiled || item.visible === false) continue;
      const base = {
        id: item.id,
        source: item.input,
        color: item.color,
        width: item.width,
        opacity: item.opacity,
        dash: item.dash,
        label: item.label,
        fillOpacity: item.fillOpacity,
        compiled: item.compiled,
      };
      if (['explicit', 'implicit', 'parametric', 'polar', 'inequality'].includes(item.kind)) {
        items.push({ ...base, kind: item.kind, tMin: 0, tMax: Math.PI * 2, evaluate: item.kind === 'explicit' ? (x) => this.evaluateItem(item, x) : undefined });
      } else if (item.kind === 'regression' && item.fit) {
        items.push({ ...base, kind: 'explicit', evaluate: item.fit.predict, label: item.label || item.fit.equation });
      } else if (item.kind === 'point') {
        items.push({
          ...base,
          kind: 'point',
          x: undefined,
          y: undefined,
          draggable: true,
          tableIndex: null,
          label: item.label,
        });
      }
    }

    if (this.model.table.show) {
      const { xs, ys } = this.tableValues();
      const count = Math.min(xs.length, ys.length);
      for (let i = 0; i < count; i += 1) {
        items.push({
          id: `table-${i}`,
          kind: 'point',
          source: `table point ${i + 1}`,
          x: xs[i],
          y: ys[i],
          color: '#ffe08a',
          width: 2,
          opacity: 1,
          draggable: true,
          tableIndex: i,
          tableAxis: 'x',
          label: '',
        });
      }
    }

    for (const intersection of this.graphView.intersections || []) {
      /* Kept by the view. */
    }

    this.graphView.setItems(items);
    this.renderLegend();
    if (this.model.viewMode === '3d') this.sync3D();
  }

  onPointDragEnd(item) {
    if (item && item.tableIndex !== undefined && item.tableIndex !== null) {
      this.refitRegressions();
    }
  }

  refitRegressions() {
    const { xs, ys } = this.tableValues();
    let changed = false;
    for (const item of this.model.items) {
      if (item.kind !== 'regression' || !item.compiled) continue;
      try {
        item.fit = fitRegression(item.compiled.model, xs, ys);
        item.error = '';
        for (const [letter, value] of Object.entries(item.fit.params)) this.scope[letter] = value;
        changed = true;
      } catch (error) {
        item.fit = null;
        item.error = error.message || 'Not enough data for this fit';
      }
    }
    if (!changed) return;
    this.drawAll();
    this.renderFitResult();
    this.refreshMetas();
  }

  onPointDrag(item, x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (item.tableIndex !== undefined && item.tableIndex !== null) {
      const { xs, ys } = this.tableValues();
      item.x = x;
      item.y = y;
      if (item.tableIndex < xs.length) xs[item.tableIndex] = x;
      if (item.tableIndex < ys.length) ys[item.tableIndex] = y;
      const nextX = xs.join(', ');
      const nextY = ys.join(', ');
      this.model.table.x = nextX;
      this.model.table.y = nextY;
      if (this.nodes?.tableX) this.nodes.tableX.value = nextX;
      if (this.nodes?.tableY) this.nodes.tableY.value = nextY;
      this.renderTablePreview();
      return;
    }
    item.x = x;
    item.y = y;
    const modelItem = this.model.items.find((entry) => entry.id === item.id);
    if (!modelItem) return;
    modelItem.dragX = x;
    modelItem.dragY = y;
    modelItem.input = `(${formatGraphValue(x)}, ${formatGraphValue(y)})`;
    if (this.nodes?.list) {
      const row = this.nodes.list.querySelector(`[data-id="${modelItem.id}"] .gw-expr`);
      if (row) row.value = modelItem.input;
    }
  }

  /* -------------------------------- 3D --------------------------------- */

  ensure3D() {
    if (this.scene3d) return;
    this.scene3d = new Scene3D(this.nodes.canvas3d, {
      onHover: (info) => {
        if (!info) return;
        const readout = this.nodes.readout;
        if (readout) readout.textContent = info.item?.label || `(${formatGraphValue(info.x)}, ${formatGraphValue(info.y)}, ${formatGraphValue(info.z)})`;
      },
    });
    this.scene3d.setContrast(this.model.contrast);
  }

  sync3D() {
    if (this.model.viewMode !== '3d') return;
    this.ensure3D();
    const items = [];
    const options = { angle: this.model.angle, funcs: this.funcs || {}, mode: '3d', complex: this.model.complex };
    for (const item of this.model.items) {
      if (!item.input || item.visible === false) continue;
      try {
        const compiled = compileGraphLine(item.input, options);
        const base = {
          source: item.input,
          color: item.color,
          width: item.width,
          opacity: item.kind === 'surface' ? Math.min(1, item.opacity * 0.9) : item.opacity,
          label: item.label,
          visible: true,
        };
        const usesT = compiled.variables && (compiled.variables.has('t') || compiled.variables.has('theta'));
        item.threeKind = compiled.kind === 'point3d' && usesT ? 'curve3d' : compiled.kind;
        if (compiled.kind === 'surface') {
          items.push({
            ...base,
            kind: 'surface',
            evaluate: (x, y) => {
              try {
                return realPart(compiled.evaluate({ ...this.scope, x, y }));
              } catch {
                return NaN;
              }
            },
            xMin: -6,
            xMax: 6,
            yMin: -6,
            yMax: 6,
            grid: 34,
          });
        } else if (compiled.kind === 'vector3d') {
          items.push({
            ...base,
            kind: 'vector',
            x: realPart(compiled.evaluateX({ ...this.scope })),
            y: realPart(compiled.evaluateY({ ...this.scope })),
            z: realPart(compiled.evaluateZ({ ...this.scope })),
          });
        } else if (compiled.kind === 'point3d') {
          const usesT = compiled.variables && (compiled.variables.has('t') || compiled.variables.has('theta'));
          if (usesT) {
            items.push({
              ...base,
              kind: 'curve',
              evaluate: (t) => ({
                x: realPart(compiled.evaluateX({ ...this.scope, t, theta: t })),
                y: realPart(compiled.evaluateY({ ...this.scope, t, theta: t })),
                z: realPart(compiled.evaluateZ({ ...this.scope, t, theta: t })),
              }),
              tMin: -Math.PI * 2,
              tMax: Math.PI * 2,
              samples: 700,
            });
          } else {
            items.push({
              ...base,
              kind: 'point',
              x: realPart(compiled.evaluateX({ ...this.scope })),
              y: realPart(compiled.evaluateY({ ...this.scope })),
              z: realPart(compiled.evaluateZ({ ...this.scope })),
            });
          }
        }
      } catch {
        /* The 2D list shows the error. */
      }
    }
    let zMin = Infinity;
    let zMax = -Infinity;
    for (const item of items) {
      if (item.kind !== 'surface') continue;
      for (let i = 0; i <= 8; i += 1) {
        for (let j = 0; j <= 8; j += 1) {
          const x = (item.xMin ?? -6) + (((item.xMax ?? 6) - (item.xMin ?? -6)) * i) / 8;
          const y = (item.yMin ?? -6) + (((item.yMax ?? 6) - (item.yMin ?? -6)) * j) / 8;
          const z = item.evaluate(x, y);
          if (!Number.isFinite(z) || Math.abs(z) >= 1e6) continue;
          zMin = Math.min(zMin, z);
          zMax = Math.max(zMax, z);
        }
      }
    }
    if (Number.isFinite(zMin) && Number.isFinite(zMax)) {
      const maxAbs = Math.max(1, Math.abs(zMin), Math.abs(zMax));
      const zScale = Math.max(0.06, Math.min(1, 6 / maxAbs));
      this.scene3d.view.zScale = zScale;
      this.scene3d.view.target.z = ((zMin + zMax) / 2) * zScale;
      this.scene3d.view.range = Math.max(6, 6 + Math.abs(zMax - zMin) * zScale * 0.25);
    } else {
      this.scene3d.view.zScale = 1;
      this.scene3d.view.target.z = 0;
      this.scene3d.view.range = 6;
    }
    this.scene3d.setItems(items);
    const note = this.nodes.stageNote;
    if (note) {
      note.textContent = items.length
        ? '3D: drag to orbit, scroll to zoom. Try z = x^2 - y^2 or (cos(t), sin(t), t).'
        : 'No 3D expressions yet. Add z = x^2 - y^2 or (cos(t), sin(t), t).';
    }
  }

  setViewMode(mode, { silent = false } = {}) {
    this.model.viewMode = mode === '3d' ? '3d' : '2d';
    const is3d = this.model.viewMode === '3d';
    this.nodes.canvas.hidden = is3d;
    this.nodes.canvas3d.hidden = !is3d;
    $$('[data-gw-view]', this.root).forEach((btn) =>
      btn.classList.toggle('is-active', btn.dataset.gwView === this.model.viewMode));
    if (is3d) {
      this.ensure3D();
      this.scene3d.setTheme(themeName());
      this.scene3d.resize();
      this.sync3D();
      if (this.nodes.keypoints) this.nodes.keypoints.replaceChildren();
      this.handleHover(null);
      this.nodes.readout.textContent = 'Drag to orbit · scroll to zoom · arrows turn';
      this.refreshMetas();
    } else if (!silent) {
      this.graphView?.resize();
      this.graphView?.draw();
      this.handleHover(null);
      this.refreshMetas();
    }
    const note = this.nodes.stageNote;
    if (note && !is3d) note.textContent = '';
  }

  /* ----------------------------- zoom tools ----------------------------- */

  zoomAction(action) {
    if (this.model.viewMode === '3d') {
      if (!this.scene3d) return;
      if (action === 'in') this.scene3d.zoom(1.4);
      else if (action === 'out') this.scene3d.zoom(1 / 1.4);
      else this.scene3d.resetView();
      return;
    }
    if (!this.graphView) return;
    if (action === 'in') this.graphView.zoom(1.5);
    else if (action === 'out') this.graphView.zoom(1 / 1.5);
    else if (action === 'fit') this.graphView.zoomFit();
    else if (action === 'square') this.graphView.zoomSquare();
    else this.graphView.resetView();
  }

  applyContrast() {
    const container = $('.gw', this.root);
    if (container) container.dataset.contrast = this.model.contrast ? 'true' : 'false';
    this.graphView?.setContrast?.(this.model.contrast);
    this.scene3d?.setContrast(this.model.contrast);
  }

  /* ------------------------------- hover -------------------------------- */

  handleHover(info) {
    const readout = this.nodes.readout;
    if (!readout) return;
    if (!info) {
      readout.textContent = this.model.viewMode === '3d'
        ? 'Drag to orbit · scroll to zoom · arrows turn'
        : 'Drag to move · scroll to zoom';
      readout.title = '';
      this.audioTone(null);
      return;
    }
    const xText = `x = ${formatGraphValue(info.x)}`;
    const values = (info.values || []).slice(0, 3).map((item) => `y = ${formatGraphValue(item.y)}`);
    const featureText = info.feature ? ` · ${info.feature.short || info.feature.label}` : '';
    readout.textContent = `${xText}${values.length ? ` · ${values.join(' · ')}` : ''}${featureText}`;
    readout.title = info.feature ? info.feature.label : '';
    this.audioTone(info.values && info.values.length ? info.values[0].y : null);
  }

  renderKeyPoints({ features }) {
    if (!this.nodes?.keypoints || this.model.viewMode === '3d') return;
    const host = this.nodes.keypoints;
    host.replaceChildren();
    const count = features ? features.length : 0;
    const intersections = this.graphView?.intersections?.length || 0;
    if (!count && !intersections) return;
    const parts = [];
    if (count) parts.push(`${count} key point${count === 1 ? '' : 's'}`);
    if (intersections) parts.push(`${intersections} intersection${intersections === 1 ? '' : 's'}`);
    host.append(el('span', 'gw-keypoints-label', parts.join(' · ')));
    host.append(el('span', 'gw-keypoints-hint', 'Hover a marker for details'));
  }

  /* ------------------------------- panels ------------------------------- */

  setPanel(name, { silent = false } = {}) {
    const next = ['expressions', 'table', 'stats', 'distribution'].includes(name) ? name : 'expressions';
    this.activePanel = next;
    this.model.panel = next;
    $$('[data-gw-pane]', this.root).forEach((pane) => {
      pane.hidden = pane.dataset.gwPane !== next;
    });
    $$('[data-gw-panel]', this.root).forEach((tab) => {
      const active = tab.dataset.gwPanel === next;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    if (silent) return;
    if (next === 'table') this.refreshTable();
    if (next === 'stats') this.statsChanged();
    if (next === 'distribution') this.refreshDistributionParams();
    if (next === 'expressions') this.graphView?.resize();
  }

  refreshPanels() {
    this.renderTablePreview();
    this.statsChanged();
    this.refreshDistributionParams();
    this.renderTwoWay();
  }

  /* -------------------------------- table ------------------------------- */

  tableChanged() {
    this.model.table.x = this.nodes.tableX.value;
    this.model.table.y = this.nodes.tableY.value;
    this.rebuild();
    this.renderTablePreview();
  }

  syncTableInputs() {
    if (this.nodes?.tableX) this.nodes.tableX.value = this.model.table.x;
    if (this.nodes?.tableY) this.nodes.tableY.value = this.model.table.y;
  }

  refreshTable() {
    this.syncTableInputs();
    this.renderTablePreview();
    this.renderFitResult();
  }

  renderTablePreview() {
    if (!this.nodes?.tablePreview) return;
    const { xs, ys } = this.tableValues();
    const count = Math.min(xs.length, ys.length);
    if (!count) {
      this.nodes.tablePreview.innerHTML = '<p class="gw-empty">Enter matching X and Y lists.</p>';
      return;
    }
    const table = document.createElement('table');
    table.className = 'gw-table';
    const head = document.createElement('tr');
    head.append(el('th', '', '#'), el('th', '', 'x'), el('th', '', 'y'));
    table.append(head);
    for (let i = 0; i < Math.min(count, 40); i += 1) {
      const row = document.createElement('tr');
      row.append(el('td', '', String(i + 1)), el('td', '', formatNumber(xs[i], 7)), el('td', '', formatNumber(ys[i], 7)));
      table.append(row);
    }
    this.nodes.tablePreview.replaceChildren(table);
    if (this.nodes.tableStatus) {
      this.nodes.tableStatus.textContent = `${count} data point${count === 1 ? '' : 's'}. Drag a point on the graph to change it.`;
      this.nodes.tableStatus.classList.remove('is-error');
    }
  }

  fitFromButton() {
    const kind = this.nodes.fitKind.value;
    const source = FIT_SOURCES[kind] || FIT_SOURCES.linear;
    const existing = this.model.items.find((item) => item.kind === 'regression' && item.input === source);
    if (existing) {
      existing.label = REGRESSION_MODELS.find((model) => model.id === kind)?.label || '';
      this.rebuild();
      this.renderList();
      this.setPanel('expressions');
      this.setStatus('Updated the existing fit.');
      return;
    }
    if (this.addItem(source)) {
      const item = this.model.items[this.model.items.length - 1];
      if (item) item.label = REGRESSION_MODELS.find((model) => model.id === kind)?.label || '';
      this.renderList();
      this.setPanel('expressions');
    }
  }

  renderFitResult() {
    if (!this.nodes?.fitResult) return;
    const regressions = this.model.items.filter((item) => item.kind === 'regression');
    if (!regressions.length) {
      this.nodes.fitResult.replaceChildren();
      return;
    }
    const host = document.createDocumentFragment();
    for (const item of regressions) {
      const card = el('div', 'gw-fit-card');
      if (item.error) {
        card.classList.add('is-error');
        card.append(el('p', '', item.error));
      } else if (item.fit) {
        const letters = item.fit.paramNames || Object.keys(item.fit.params);
        card.append(el('p', 'gw-fit-eq', item.fit.equation));
        card.append(
          el(
            'p',
            '',
            `${letters.map((letter) => `${letter} = ${formatNumber(item.fit.params[letter], 6)}`).join(' · ')} · R² = ${formatNumber(item.fit.r2, 6)} · SSE = ${formatNumber(item.fit.sse, 6)}`,
          ),
        );
        if (item.fit.residuals.length) {
          card.append(
            el(
              'p',
              'gw-fit-residuals',
              `Residuals: ${item.fit.residuals.slice(0, 8).map((value) => formatNumber(value, 4)).join(', ')}${item.fit.residuals.length > 8 ? ', …' : ''}`,
            ),
          );
        }
      }
      host.append(card);
    }
    this.nodes.fitResult.replaceChildren(host);
  }

  renderTwoWay() {
    const host = $('[data-gw-two-result]', this.root);
    const input = $('[data-gw-two-input]', this.root);
    if (!host || !input) return;
    this.model.twoWay.data = input.value;
    const pairs = splitLines(input.value).map((line) => {
      const [row, column] = line.split(',').map((part) => part.trim());
      return row && column ? { row, column } : null;
    }).filter(Boolean);
    if (!pairs.length) {
      host.innerHTML = '<p class="gw-empty">Enter rows as <code>Row, Column</code>.</p>';
      return;
    }
    const rows = [...new Set(pairs.map((pair) => pair.row))];
    const columns = [...new Set(pairs.map((pair) => pair.column))];
    const counts = new Map();
    for (const pair of pairs) {
      const key = `${pair.row}\u0000${pair.column}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const table = document.createElement('table');
    table.className = 'gw-table gw-table--twoway';
    const head = document.createElement('tr');
    head.append(el('th', '', ''), ...columns.map((column) => el('th', '', column)), el('th', '', 'Total'));
    const foot = el('tr');
    foot.append(el('th', '', 'Total'));
    table.append(head);
    const columnTotals = new Map(columns.map((column) => [column, 0]));
    for (const row of rows) {
      const tr = document.createElement('tr');
      tr.append(el('th', '', row));
      let rowTotal = 0;
      for (const column of columns) {
        const count = counts.get(`${row}\u0000${column}`) || 0;
        rowTotal += count;
        columnTotals.set(column, columnTotals.get(column) + count);
        tr.append(el('td', '', String(count)));
      }
      tr.append(el('td', 'gw-total', String(rowTotal)));
      table.append(tr);
    }
    for (const column of columns) foot.append(el('td', 'gw-total', String(columnTotals.get(column))));
    foot.append(el('td', 'gw-total', String(pairs.length)));
    table.append(foot);
    host.replaceChildren(table);
  }

  /* ------------------------------ statistics ---------------------------- */

  syncStatsInputs() {
    if (this.nodes?.statA) this.nodes.statA.value = this.model.stats.a;
    if (this.nodes?.statB) this.nodes.statB.value = this.model.stats.b;
    if (this.nodes?.statP) this.nodes.statP.value = this.model.stats.p;
  }

  statsChanged() {
    if (!this.nodes) return;
    this.model.stats.a = this.nodes.statA.value;
    this.model.stats.b = this.nodes.statB.value;
    this.model.stats.p = this.nodes.statP.value;
    this.renderStats();
    this.drawStatChart();
  }

  renderStats() {
    const host = this.nodes.statOut;
    if (!host) return;
    const a = parseList(this.model.stats.a);
    const b = parseList(this.model.stats.b);
    const p = Number(this.model.stats.p);
    host.replaceChildren();
    if (!a.length) {
      host.innerHTML = '<p class="gw-empty">Enter at least one number in List A.</p>';
      this.nodes.statStatus.textContent = '';
      return;
    }
    const lit = listLiteral(a);
    const litB = listLiteral(b);
    const metrics = [
      ['Count', `${a.length}`],
      ['Mean', this.statValue(`mean(${lit})`)],
      ['Median', this.statValue(`median(${lit})`)],
      ['Min', this.statValue(`min(${lit})`)],
      ['Max', this.statValue(`max(${lit})`)],
      ['Quantile', this.statValue(`quantile(${lit}, ${Number.isFinite(p) ? p : 0.5})`)],
      ['Std dev', this.statValue(`stdev(${lit})`)],
      ['Population std', this.statValue(`stdevp(${lit})`)],
      ['Variance', this.statValue(`var(${lit})`)],
      ['Population var', this.statValue(`varp(${lit})`)],
      ['MAD', this.statValue(`mad(${lit})`)],
      ['Sum', this.statValue(`total(${lit})`)],
    ];
    if (b.length) {
      metrics.push(['Covariance', this.statValue(`cov(${lit}, ${litB})`)]);
      metrics.push(['Correlation', this.statValue(`corr(${lit}, ${litB})`)]);
    }
    for (const [label, value] of metrics) {
      const card = el('div', 'gw-stat');
      card.append(el('span', 'gw-stat-label', label), el('span', 'gw-stat-value', value));
      host.append(card);
    }
    this.nodes.statStatus.textContent = b.length && b.length !== a.length
      ? 'List B has a different length, so covariance and correlation need matching lists.'
      : '';
    this.nodes.statStatus.classList.toggle('is-error', Boolean(b.length && b.length !== a.length));
  }

  statValue(source) {
    try {
      return formatNumber(realPart(evaluateMath(source)), 7);
    } catch {
      return '—';
    }
  }

  drawStatChart() {
    const canvas = this.nodes.statChart;
    if (!canvas) return;
    const values = parseList(this.model.stats.a);
    const options = { theme: themeName(), color: '#6cb6ff' };
    if (this.model.stats.chart === 'dotplot') drawDotplot(canvas, values, options);
    else if (this.model.stats.chart === 'boxplot') drawBoxplot(canvas, values, options);
    else drawHistogram(canvas, values, options);
  }

  /* ----------------------------- distributions -------------------------- */

  refreshDistributionParams() {
    const host = this.nodes.distParams;
    if (!host) return;
    const dist = DISTRIBUTIONS[this.model.distribution.kind] || DISTRIBUTIONS.normal;
    const stored = this.model.distribution.params[this.model.distribution.kind] || {};
    host.replaceChildren(
      ...dist.params.map((param) => {
        const label = el('label', 'gw-field');
        label.append(el('span', '', param.label));
        const input = document.createElement('input');
        input.type = 'number';
        input.className = 'gw-input';
        input.step = 'any';
        input.value = stored[param.name] ?? param.value;
        if (param.min !== undefined) input.min = param.min;
        if (param.max !== undefined) input.max = param.max;
        input.addEventListener('input', () => {
          const bucket = this.model.distribution.params[this.model.distribution.kind] || {};
          bucket[param.name] = input.value;
          this.model.distribution.params[this.model.distribution.kind] = bucket;
          this.drawDistribution();
        });
        label.append(input);
        return label;
      }),
    );
    const distA = this.model.distribution.a;
    const distB = this.model.distribution.b;
    this.nodes.distA.value = distA ?? dist.a;
    this.nodes.distB.value = distB ?? dist.b;
    this.drawDistribution();
  }

  setDistribution(kind) {
    this.model.distribution.kind = kind;
    this.model.distribution.a = null;
    this.model.distribution.b = null;
    this.model.distribution.mode = this.model.distribution.mode || 'pdf';
    this.refreshDistributionParams();
  }

  distributionSpec() {
    const kind = this.model.distribution.kind;
    const dist = DISTRIBUTIONS[kind] || DISTRIBUTIONS.normal;
    const stored = this.model.distribution.params[kind] || {};
    const params = {};
    for (const param of dist.params) {
      const value = Number(stored[param.name] ?? param.value);
      params[param.name] = Number.isFinite(value) ? value : Number(param.value);
    }
    const support = dist.support.slice();
    if (kind === 'normal') {
      const mu = params.mu;
      const sigma = Math.max(0.01, params.sigma);
      support[0] = mu - 4 * sigma;
      support[1] = mu + 4 * sigma;
    } else if (kind === 't') {
      support[0] = -Math.max(4, params.df);
      support[1] = Math.max(4, params.df);
    } else if (kind === 'chisq') {
      support[0] = 0;
      support[1] = Math.max(8, params.df * 3);
    } else if (kind === 'uniform') {
      support[0] = Math.min(params.min, params.max);
      support[1] = Math.max(params.min, params.max);
      if (support[0] === support[1]) support[1] = support[0] + 1;
    } else if (kind === 'binomial') {
      params.trials = Math.max(1, Math.round(params.trials));
      support[0] = 0;
      support[1] = params.trials;
    } else if (kind === 'poisson') {
      support[1] = Math.max(8, Math.ceil(params.lambda * 4));
    }
    const pdf = compileMath(dist.pdf, { angle: 'rad' });
    const cdf = compileMath(dist.cdf, { angle: 'rad' });
    return { kind, dist, params, support, pdf, cdf };
  }

  drawDistribution() {
    const canvas = this.nodes.distCanvas;
    if (!canvas) return;
    const spec = this.distributionSpec();
    const a = Number(this.nodes.distA.value);
    const b = Number(this.nodes.distB.value);
    const low = Number.isFinite(a) ? a : Number(spec.dist.a);
    const high = Number.isFinite(b) ? b : Number(spec.dist.b);
    const pdf = (x) => {
      try {
        return realPart(spec.pdf.evaluate({ ...spec.params, x }));
      } catch {
        return 0;
      }
    };
    const cdf = (x) => {
      try {
        return realPart(spec.cdf.evaluate({ ...spec.params, x }));
      } catch {
        return NaN;
      }
    };
    const color = '#6cb6ff';
    if (this.model.distribution.mode === 'cdf') {
      const probability = drawCdfChart(canvas, cdf, spec.support, low, high, {
        theme: themeName(),
        color,
        discrete: Boolean(spec.dist.discrete),
      });
      this.nodes.distProb.textContent = `P(${formatNumber(low, 5)} ≤ X ≤ ${formatNumber(high, 5)}) = ${formatNumber(probability, 7)}`;
      return;
    }
    const probability = drawDistribution(canvas, {
      pdf,
      support: spec.support,
      a: low,
      b: high,
      discrete: Boolean(spec.dist.discrete),
      color,
      theme: themeName(),
      label: `${spec.dist.label} ${spec.dist.discrete ? 'PMF' : 'PDF'}`,
    });
    this.nodes.distProb.textContent = `P(${formatNumber(low, 5)} ≤ X ≤ ${formatNumber(high, 5)}) = ${formatNumber(probability, 7)}`;
  }

  /* ------------------------------- audio -------------------------------- */

  toggleAudio() {
    const button = $('[data-gw-audio]', this.root);
    if (this.audio) {
      try {
        this.audio.oscillator.stop();
        this.audio.context.close();
      } catch {
        /* ignored */
      }
      this.audio = null;
      button.textContent = 'Sound off';
      button.setAttribute('aria-pressed', 'false');
      return;
    }
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) {
        this.setStatus('Audio is not available in this browser.', true);
        return;
      }
      const context = new Context();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = 220;
      gain.gain.value = 0.0001;
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      this.audio = { context, oscillator, gain };
      button.textContent = 'Sound on';
      button.setAttribute('aria-pressed', 'true');
    } catch {
      this.setStatus('Audio could not start.', true);
    }
  }

  audioTone(value) {
    if (!this.audio) return;
    const { oscillator, gain, context } = this.audio;
    const now = context.currentTime;
    if (Number.isFinite(value)) {
      const frequency = Math.max(80, Math.min(1800, 220 + value * 55));
      oscillator.frequency.setTargetAtTime(frequency, now, 0.03);
      gain.gain.setTargetAtTime(0.05, now, 0.03);
    } else {
      gain.gain.setTargetAtTime(0.0001, now, 0.05);
    }
  }

  /* ------------------------------- actions ------------------------------ */

  runAction(item, { quiet = false } = {}) {
    if (!item?.compiled || item.compiled.kind !== 'action') return;
    try {
      const value = realPart(item.compiled.evaluate(this.scope));
      if (!Number.isFinite(value)) throw new Error('The action value is not finite');
      this.scope[item.target] = value;
      const slider = this.model.sliders.find((entry) => entry.name === item.target);
      if (slider) {
        slider.value = value;
        slider.min = Math.min(slider.min, value);
        slider.max = Math.max(slider.max, value);
      }
      const assignment = this.model.items.find((entry) => entry.kind === 'assignment' && entry.name === item.target);
      if (assignment) assignment.value = value;
      if (!quiet) this.setStatus(`${item.target} = ${formatNumber(value)}`);
      this.graphView?.draw();
      this.refreshMetas();
      this.renderSliders();
      this.sync3D();
    } catch (error) {
      this.setStatus(error.message || 'The action failed.', true);
    }
  }

  toggleTicker() {
    const button = $('[data-gw-ticker]', this.root);
    if (this.ticker) {
      clearInterval(this.ticker);
      this.ticker = null;
      button.setAttribute('aria-pressed', 'false');
      return;
    }
    const actions = this.model.items.filter((item) => item.kind === 'action');
    if (!actions.length) {
      this.setStatus('Add an action such as a -> a + 1 first.', true);
      return;
    }
    button.setAttribute('aria-pressed', 'true');
    this.ticker = setInterval(() => {
      for (const action of this.model.items.filter((item) => item.kind === 'action')) {
        this.runAction(action, { quiet: true });
      }
    }, 260);
  }
}

/* ------------------------------------------------------------------ */
/* CDF chart                                                           */
/* ------------------------------------------------------------------ */

function drawCdfChart(canvas, cdf, support, a, b, { theme, color, discrete = false }) {
  const parent = canvas.parentElement;
  const rect = parent ? parent.getBoundingClientRect() : { width: 640, height: 240 };
  const width = Math.max(240, Math.round(rect.width || 640));
  const height = Math.max(160, Math.round(rect.height || 240));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const light = theme === 'light';
  const bg = light ? '#ffffff' : '#0a0e15';
  const text = light ? '#1a2433' : '#cfdaea';
  const muted = light ? '#657084' : '#8c97a8';
  const grid = light ? 'rgba(10,20,35,0.08)' : 'rgba(255,255,255,0.08)';
  const axis = light ? 'rgba(10,20,35,0.34)' : 'rgba(255,255,255,0.3)';
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const left = 42;
  const right = width - 12;
  const top = 26;
  const bottom = height - 26;
  const span = Math.max(1e-9, support[1] - support[0]);
  const sx = (x) => left + ((x - support[0]) / span) * (right - left);
  const sy = (y) => bottom - Math.max(0, Math.min(1, y)) * (bottom - top);

  ctx.font = '10px "Segoe UI", system-ui, sans-serif';
  for (let value = 0; value <= 1.0001; value += 0.25) {
    const y = sy(value);
    ctx.strokeStyle = grid;
    ctx.beginPath();
    ctx.moveTo(left, Math.round(y) + 0.5);
    ctx.lineTo(right, Math.round(y) + 0.5);
    ctx.stroke();
    ctx.fillStyle = muted;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(value.toFixed(2), left - 6, y);
  }

  const low = Math.max(support[0], Math.min(a, b, support[1]));
  const high = Math.min(support[1], Math.max(a, b, support[0]));
  const samples = 260;
  ctx.beginPath();
  let started = false;
  for (let i = 0; i <= samples; i += 1) {
    const x = support[0] + (span * i) / samples;
    const y = cdf(x);
    if (!Number.isFinite(y)) {
      started = false;
      continue;
    }
    if (!started) {
      ctx.moveTo(sx(x), sy(y));
      started = true;
    } else {
      ctx.lineTo(sx(x), sy(y));
    }
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.stroke();

  if (Number.isFinite(low) && Number.isFinite(high) && high > low) {
    ctx.beginPath();
    ctx.rect(sx(low), top, Math.max(1, sx(high) - sx(low)), bottom - top);
    ctx.fillStyle = `${color}22`;
    ctx.fill();
    const yLow = sy(cdf(low));
    const yHigh = sy(cdf(high));
    ctx.strokeStyle = `${color}88`;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(sx(low), bottom);
    ctx.lineTo(sx(low), yLow);
    ctx.moveTo(sx(high), bottom);
    ctx.lineTo(sx(high), yHigh);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.strokeStyle = axis;
  ctx.beginPath();
  ctx.moveTo(left, bottom + 0.5);
  ctx.lineTo(right, bottom + 0.5);
  ctx.stroke();
  ctx.fillStyle = muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let i = 0; i <= 6; i += 1) {
    const x = support[0] + (span * i) / 6;
    ctx.fillText(formatNumber(x, 5), sx(x), bottom + 6);
  }

  ctx.fillStyle = text;
  ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('Cumulative distribution', 12, 8);
  /* A discrete CDF includes the mass at the lower bound. */
  return discrete ? cdf(high) - cdf(low - 1) : cdf(high) - cdf(low);
}
