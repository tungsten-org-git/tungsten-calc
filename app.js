// app.js — user interface and page wiring.
import {
  BasicCalculator,
  ProgrammerCalculator,
  CalcError,
  formatNumber,
  WORD_SIZES,
  BASE_INFO,
  evaluateExpression,
} from './calc.js';
import {
  getCategory,
  getUnit,
  convertValue,
  comparisonText,
  fetchFiatRates,
  fetchCryptoPrices,
  fetchStockPrices,
  buildMoneyUnits,
  CURRENCY_CATEGORY,
  ConvertError,
} from './convert.js';
import { compileExpression, GraphError, GraphView } from './graph.js';
import {
  parseISODate,
  toISODate,
  today,
  dateDifference,
  shiftDate,
  formatLongDate,
} from './dates.js';

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const APP_NAME = 'Tungsten Calculator';

const STORE = {
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage can be full or blocked; the app still works */
    }
  },
};

async function copyText(text) {
  const value = String(text);
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    /* fall through to the old clipboard path */
  }
  try {
    const area = document.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function formatAge(savedAt) {
  if (!savedAt) return 'saved copy';
  const minutes = Math.max(0, Math.round((Date.now() - savedAt) / 60000));
  if (minutes < 1) return 'just saved';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

function applyTheme(theme, persist = true) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  const button = $('#theme-toggle');
  if (button) {
    const label = button.querySelector('span');
    if (label) label.textContent = next === 'light' ? 'Dark' : 'Light';
    button.setAttribute('aria-label', `Switch to ${next === 'light' ? 'dark' : 'light'} mode`);
    button.title = `Switch to ${next === 'light' ? 'dark' : 'light'} mode`;
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = next === 'light' ? '#f4f7fb' : '#0d1016';
  if (persist) STORE.set('calc.theme', next);
}

function initTheme() {
  const saved = STORE.get('calc.theme', null);
  const system = window.matchMedia?.('(prefers-color-scheme: light)')?.matches ? 'light' : 'dark';
  applyTheme(saved === 'light' || saved === 'dark' ? saved : system, false);
  $('#theme-toggle')?.addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
  });
}

let miniRoot = null;
let pipWindow = null;

const MODES = {
  standard: { title: 'Standard', sub: 'Basic arithmetic', pane: 'calc', display: 'Standard' },
  scientific: { title: 'Scientific', sub: 'Trigonometry, logarithms and powers', pane: 'calc', display: 'Scientific' },
  graph: { title: 'Graphing', sub: 'Plot functions of x', pane: 'graph', display: 'Graphing' },
  programmer: { title: 'Programmer', sub: 'Hex, binary, octal and bit operations', pane: 'calc', display: 'Programmer' },
  date: { title: 'Date calculation', sub: 'Difference between dates, add or subtract', pane: 'date', display: 'Date' },
  converter: { title: 'Converter', sub: 'Length, mass, money and more', pane: 'converter', display: 'Converter' },
};

const MEMORY_LIMIT = 30;
const HISTORY_LIMIT = 50;
const RATE_TTL = 12 * 60 * 60 * 1000;

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

function readMemory() {
  const saved = STORE.get('calc.memory', []);
  return Array.isArray(saved) ? saved.filter((value) => Number.isFinite(value)).slice(0, MEMORY_LIMIT) : [];
}

function readHistory() {
  const saved = STORE.get('calc.history', []);
  if (!Array.isArray(saved)) return [];
  return saved
    .filter((item) => item && typeof item.expression === 'string' && typeof item.result === 'string')
    .slice(0, HISTORY_LIMIT);
}

const state = {
  mode: 'standard',
  basic: new BasicCalculator(),
  sci: new BasicCalculator({ scientific: true }),
  prog: new ProgrammerCalculator(),
  memory: readMemory(),
  history: readHistory(),
  drawer: null,
  converter: {
    category: 'length',
    from: 'm',
    to: 'cm',
    amount: '1',
    money: {
      units: CURRENCY_CATEGORY.units,
      usd: null,
      updated: '',
      sources: '',
      note: '',
      loading: false,
      cached: false,
      savedAt: 0,
    },
  },
  dates: { tab: 'diff', sign: 1 },
  graph: { equations: [], nextId: 1 },
};

const ui = { error: '', lastFocus: null };
let graphView = null;

/* ------------------------------------------------------------------ */
/* Key definitions                                                     */
/* ------------------------------------------------------------------ */

const STD_KEYS = [
  { label: '%', action: 'percent', cls: 'key--fn', title: 'Percent' },
  { label: 'CE', action: 'clear-entry', cls: 'key--fn', title: 'Clear entry' },
  { label: 'C', action: 'clear', cls: 'key--fn', title: 'Clear (Esc)' },
  { label: '⌫', action: 'backspace', cls: 'key--fn', title: 'Backspace', aria: 'Backspace' },
  { label: '1/x', action: 'fn', value: 'inv', cls: 'key--fn', title: 'One over x' },
  { label: 'x²', action: 'fn', value: 'sqr', cls: 'key--fn', title: 'Square' },
  { label: '√x', action: 'fn', value: 'sqrt', cls: 'key--fn', title: 'Square root' },
  { label: '÷', action: 'op', value: '/', cls: 'key--op', aria: 'Divide' },
  { label: '7', action: 'digit', value: '7', cls: 'key--num' },
  { label: '8', action: 'digit', value: '8', cls: 'key--num' },
  { label: '9', action: 'digit', value: '9', cls: 'key--num' },
  { label: '×', action: 'op', value: '*', cls: 'key--op', aria: 'Multiply' },
  { label: '4', action: 'digit', value: '4', cls: 'key--num' },
  { label: '5', action: 'digit', value: '5', cls: 'key--num' },
  { label: '6', action: 'digit', value: '6', cls: 'key--num' },
  { label: '−', action: 'op', value: '-', cls: 'key--op', aria: 'Subtract' },
  { label: '1', action: 'digit', value: '1', cls: 'key--num' },
  { label: '2', action: 'digit', value: '2', cls: 'key--num' },
  { label: '3', action: 'digit', value: '3', cls: 'key--num' },
  { label: '+', action: 'op', value: '+', cls: 'key--op', aria: 'Add' },
  { label: '±', action: 'negate', cls: 'key--fn', title: 'Change sign' },
  { label: '0', action: 'digit', value: '0', cls: 'key--num' },
  { label: '.', action: 'dot', cls: 'key--num', aria: 'Decimal point' },
  { label: '=', action: 'equals', cls: 'key--eq', aria: 'Equals' },
];

const SCI_NUM_KEYS = [
  { label: 'C', action: 'clear', cls: 'key--fn', title: 'Clear (Esc)' },
  { label: 'CE', action: 'clear-entry', cls: 'key--fn', title: 'Clear entry' },
  { label: '⌫', action: 'backspace', cls: 'key--fn', title: 'Backspace', aria: 'Backspace' },
  { label: '÷', action: 'op', value: '/', cls: 'key--op', aria: 'Divide' },
  { label: '(', action: 'open', cls: 'key--fn', aria: 'Open parenthesis' },
  { label: ')', action: 'close', cls: 'key--fn', aria: 'Close parenthesis' },
  { label: '%', action: 'percent', cls: 'key--fn', title: 'Percent' },
  { label: '×', action: 'op', value: '*', cls: 'key--op', aria: 'Multiply' },
  { label: '7', action: 'digit', value: '7', cls: 'key--num' },
  { label: '8', action: 'digit', value: '8', cls: 'key--num' },
  { label: '9', action: 'digit', value: '9', cls: 'key--num' },
  { label: '−', action: 'op', value: '-', cls: 'key--op', aria: 'Subtract' },
  { label: '4', action: 'digit', value: '4', cls: 'key--num' },
  { label: '5', action: 'digit', value: '5', cls: 'key--num' },
  { label: '6', action: 'digit', value: '6', cls: 'key--num' },
  { label: '+', action: 'op', value: '+', cls: 'key--op', aria: 'Add' },
  { label: '1', action: 'digit', value: '1', cls: 'key--num' },
  { label: '2', action: 'digit', value: '2', cls: 'key--num' },
  { label: '3', action: 'digit', value: '3', cls: 'key--num' },
  { label: '=', action: 'equals', cls: 'key--eq key--tall', aria: 'Equals' },
  { label: '±', action: 'negate', cls: 'key--fn', title: 'Change sign' },
  { label: '0', action: 'digit', value: '0', cls: 'key--num' },
  { label: '.', action: 'dot', cls: 'key--num', aria: 'Decimal point' },
];

const SCI_FN_KEYS = [
  { label: 'DEG', action: 'angle', cls: 'key--fn', id: 'sci-angle', title: 'Angle unit' },
  { label: 'INV', action: 'inv-toggle', cls: 'key--fn', id: 'sci-inv', title: 'Inverse functions' },
  { label: 'HYP', action: 'hyp-toggle', cls: 'key--fn', id: 'sci-hyp', title: 'Hyperbolic functions' },
  { label: 'EXP', action: 'exp', cls: 'key--fn', title: 'Enter an exponent' },
  { label: 'F-E', action: 'fe-toggle', cls: 'key--fn', id: 'sci-fe', title: 'Scientific notation' },
  { label: 'sin', action: 'trig', value: 'sin', cls: 'key--fn', trig: 'sin' },
  { label: 'cos', action: 'trig', value: 'cos', cls: 'key--fn', trig: 'cos' },
  { label: 'tan', action: 'trig', value: 'tan', cls: 'key--fn', trig: 'tan' },
  { label: 'logᵧ', action: 'op', value: 'logbase', cls: 'key--fn', title: 'Log base y' },
  { label: 'x²', action: 'fn', value: 'sqr', cls: 'key--fn', title: 'Square' },
  { label: 'xʸ', action: 'op', value: '^', cls: 'key--fn', title: 'Power' },
  { label: '√x', action: 'fn', value: 'sqrt', cls: 'key--fn', title: 'Square root' },
  { label: '1/x', action: 'fn', value: 'inv', cls: 'key--fn', title: 'One over x' },
  { label: 'ln', action: 'fn', value: 'ln', cls: 'key--fn', title: 'Natural logarithm' },
  { label: 'log', action: 'fn', value: 'log', cls: 'key--fn', title: 'Logarithm base 10' },
  { label: 'eˣ', action: 'fn', value: 'exp', cls: 'key--fn', title: 'e to the power x' },
  { label: '10ˣ', action: 'fn', value: 'pow10', cls: 'key--fn', title: '10 to the power x' },
  { label: 'n!', action: 'fn', value: 'fact', cls: 'key--fn', title: 'Factorial' },
  { label: '∛x', action: 'fn', value: 'cbrt', cls: 'key--fn', title: 'Cube root' },
  { label: 'ʸ√x', action: 'op', value: 'root', cls: 'key--fn', title: 'Root' },
  { label: '|x|', action: 'fn', value: 'abs', cls: 'key--fn', title: 'Absolute value' },
  { label: 'π', action: 'const', value: Math.PI, cls: 'key--fn', aria: 'Pi' },
  { label: 'e', action: 'const', value: Math.E, cls: 'key--fn', aria: 'Euler number' },
  { label: 'mod', action: 'op', value: 'mod', cls: 'key--fn', title: 'Remainder' },
  { label: 'x³', action: 'fn', value: 'cube', cls: 'key--fn', title: 'Cube' },
];

const PROG_KEYS = [
  { label: 'LSH', action: 'op', value: 'lsh', cls: 'key--fn key--small', area: '1 / 1', title: 'Shift left' },
  { label: 'RSH', action: 'op', value: 'rsh', cls: 'key--fn key--small', area: '1 / 2', title: 'Shift right' },
  { label: 'CE', action: 'clear-entry', cls: 'key--fn', area: '1 / 3', title: 'Clear entry' },
  { label: 'C', action: 'clear', cls: 'key--fn', area: '1 / 4', title: 'Clear' },
  { label: '⌫', action: 'backspace', cls: 'key--fn', area: '1 / 5', aria: 'Backspace' },
  { label: '÷', action: 'op', value: '/', cls: 'key--op', area: '1 / 6', aria: 'Divide' },
  { label: 'AND', action: 'op', value: 'and', cls: 'key--fn key--small', area: '2 / 1' },
  { label: 'OR', action: 'op', value: 'or', cls: 'key--fn key--small', area: '2 / 2' },
  { label: 'XOR', action: 'op', value: 'xor', cls: 'key--fn key--small', area: '2 / 3' },
  { label: 'NOT', action: 'not', cls: 'key--fn key--small', area: '2 / 4' },
  { label: 'MOD', action: 'op', value: 'mod', cls: 'key--fn key--small', area: '2 / 5' },
  { label: '×', action: 'op', value: '*', cls: 'key--op', area: '2 / 6', aria: 'Multiply' },
  { label: 'A', action: 'digit', value: 'A', cls: 'key--num key--hex', area: '3 / 1' },
  { label: 'B', action: 'digit', value: 'B', cls: 'key--num key--hex', area: '3 / 2' },
  { label: '7', action: 'digit', value: '7', cls: 'key--num', area: '3 / 3' },
  { label: '8', action: 'digit', value: '8', cls: 'key--num', area: '3 / 4' },
  { label: '9', action: 'digit', value: '9', cls: 'key--num', area: '3 / 5' },
  { label: '−', action: 'op', value: '-', cls: 'key--op', area: '3 / 6', aria: 'Subtract' },
  { label: 'C', action: 'digit', value: 'C', cls: 'key--num key--hex', area: '4 / 1' },
  { label: 'D', action: 'digit', value: 'D', cls: 'key--num key--hex', area: '4 / 2' },
  { label: '4', action: 'digit', value: '4', cls: 'key--num', area: '4 / 3' },
  { label: '5', action: 'digit', value: '5', cls: 'key--num', area: '4 / 4' },
  { label: '6', action: 'digit', value: '6', cls: 'key--num', area: '4 / 5' },
  { label: '+', action: 'op', value: '+', cls: 'key--op', area: '4 / 6', aria: 'Add' },
  { label: 'E', action: 'digit', value: 'E', cls: 'key--num key--hex', area: '5 / 1' },
  { label: 'F', action: 'digit', value: 'F', cls: 'key--num key--hex', area: '5 / 2' },
  { label: '1', action: 'digit', value: '1', cls: 'key--num', area: '5 / 3' },
  { label: '2', action: 'digit', value: '2', cls: 'key--num', area: '5 / 4' },
  { label: '3', action: 'digit', value: '3', cls: 'key--num', area: '5 / 5' },
  { label: '=', action: 'equals', cls: 'key--eq', area: '5 / 6 / 7 / 7', aria: 'Equals' },
  { label: '±', action: 'negate', cls: 'key--fn', area: '6 / 1', title: 'Change sign' },
  { label: '0', action: 'digit', value: '0', cls: 'key--num', area: '6 / 2 / 7 / 6' },
];

/* ------------------------------------------------------------------ */
/* Keypad construction                                                 */
/* ------------------------------------------------------------------ */

function buildKeys(container, defs, mode) {
  const fragment = document.createDocumentFragment();
  for (const def of defs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = ['key', def.cls].filter(Boolean).join(' ');
    btn.textContent = def.label;
    btn.dataset.action = def.action;
    if (def.value !== undefined) btn.dataset.value = String(def.value);
    if (def.area) btn.style.gridArea = def.area;
    if (def.id) btn.id = def.id;
    if (def.trig) btn.dataset.trig = def.trig;
    if (def.aria) btn.setAttribute('aria-label', def.aria);
    if (def.title) btn.title = def.title;
    btn.addEventListener('click', () => handleKeyPress(mode, def.action, def.value));
    fragment.appendChild(btn);
  }
  container.appendChild(fragment);
}

function handleKeyPress(mode, action, value) {
  if (mode === 'programmer') {
    handleProgrammer(action, value);
  } else {
    handleBasic(mode === 'scientific' ? state.sci : state.basic, action, value);
  }
}

/* ------------------------------------------------------------------ */
/* Basic and scientific actions                                        */
/* ------------------------------------------------------------------ */

function catchError(error) {
  if (error instanceof CalcError) {
    ui.error = error.message;
    return;
  }
  throw error;
}

function handleBasic(calc, action, value) {
  if (ui.error) {
    calc.clear();
    ui.error = '';
  }
  try {
    switch (action) {
      case 'digit':
        calc.pressDigit(String(value));
        break;
      case 'dot':
        calc.pressDot();
        break;
      case 'exp':
        calc.pressExp();
        break;
      case 'op':
        calc.setOperator(value);
        break;
      case 'equals': {
        const result = calc.equals();
        recordHistory(calc, result);
        break;
      }
      case 'negate':
        calc.negate();
        break;
      case 'percent':
        calc.percent();
        break;
      case 'backspace':
        calc.backspace();
        break;
      case 'clear':
        calc.clear();
        break;
      case 'clear-entry':
        calc.clearEntry();
        break;
      case 'fn':
        calc.applyFunction(value);
        break;
      case 'trig':
        calc.trig(value);
        break;
      case 'const':
        calc.setAnswer(value);
        break;
      case 'open':
        calc.openParen();
        break;
      case 'close':
        calc.closeParen();
        break;
      case 'inv-toggle':
        calc.inv = !calc.inv;
        break;
      case 'hyp-toggle':
        calc.hyp = !calc.hyp;
        break;
      case 'angle':
        calc.toggleAngle();
        break;
      case 'fe-toggle':
        calc.fe = !calc.fe;
        break;
      default:
        break;
    }
  } catch (error) {
    catchError(error);
  }
  renderAfterAction();
}

function handleProgrammer(action, value) {
  const prog = state.prog;
  if (ui.error) {
    prog.clear();
    ui.error = '';
  }
  try {
    switch (action) {
      case 'digit':
        prog.pressDigit(String(value));
        break;
      case 'op':
        prog.setOperator(value);
        break;
      case 'equals': {
        const result = prog.equals();
        recordHistory(prog, Number(result));
        break;
      }
      case 'negate':
        prog.negate();
        break;
      case 'backspace':
        prog.backspace();
        break;
      case 'clear':
        prog.clear();
        break;
      case 'clear-entry':
        prog.clearEntry();
        break;
      case 'not':
        prog.unary('not');
        break;
      default:
        break;
    }
  } catch (error) {
    catchError(error);
  }
  renderAfterAction();
}

function activeBasic() {
  return state.mode === 'scientific' ? state.sci : state.basic;
}

function renderAfterAction() {
  if (MODES[state.mode].pane !== 'calc') return;
  if (state.mode === 'programmer') renderProgrammer();
  else renderBasic();
  renderMemoryBadges();
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

function sizeClass(text) {
  if (text.length > 26) return 'is-xxlong';
  if (text.length > 18) return 'is-xlong';
  if (text.length > 13) return 'is-long';
  return '';
}

function render() {
  const meta = MODES[state.mode];
  document.title = state.mode === 'standard' ? APP_NAME : `${APP_NAME} — ${meta.title}`;
  const keepButton = $('#keep-on-top');
  if (keepButton) keepButton.hidden = state.mode !== 'standard';
  $('#mode-title').textContent = meta.title;
  $('#mode-sub').textContent = meta.sub;
  $$('.mode-btn').forEach((btn) => {
    const active = btn.dataset.mode === state.mode;
    btn.classList.toggle('is-active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  $$('[data-pane]').forEach((pane) => {
    pane.hidden = pane.dataset.pane !== meta.pane;
  });

  if (meta.pane === 'calc') {
    $('#pad-standard').hidden = state.mode !== 'standard';
    $('#pad-scientific').hidden = state.mode !== 'scientific';
    $('#pad-programmer').hidden = state.mode !== 'programmer';
    $('#prog-head').hidden = state.mode !== 'programmer';
    $('#bit-grid').hidden = state.mode !== 'programmer';
    $('#mem-row').hidden = false;
    $('#display-mode').textContent = meta.display;
    const progExtra = $('#prog-extra');
    if (progExtra) progExtra.hidden = state.mode !== 'programmer';
    if (state.mode === 'programmer') renderProgrammer();
    else renderBasic();
  } else if (meta.pane === 'graph') {
    ensureGraph();
    renderGraphList();
    graphView?.draw();
  } else if (meta.pane === 'converter') {
    updateConversion();
  } else if (meta.pane === 'date') {
    updateDateResults();
  }

  renderMemoryBadges();
}

function renderBasic() {
  const calc = state.mode === 'scientific' ? state.sci : state.basic;
  const valueEl = $('#value');
  const text = ui.error || calc.formattedValue;
  valueEl.textContent = text;
  valueEl.className = ['value', sizeClass(text)].filter(Boolean).join(' ');
  $('#expr').textContent = ui.error ? '\u00a0' : calc.expressionText || '\u00a0';

  const angleEl = $('#display-angle');
  const flagsEl = $('#display-flags');
  if (state.mode === 'scientific') {
    angleEl.hidden = false;
    angleEl.textContent = calc.angle;
    const flags = [];
    if (calc.inv) flags.push('INV');
    if (calc.hyp) flags.push('HYP');
    flagsEl.hidden = flags.length === 0;
    flagsEl.textContent = flags.join(' · ');
    updateSciButtons(calc);
  } else {
    angleEl.hidden = true;
    flagsEl.hidden = true;
    flagsEl.textContent = '';
  }
  updateMemButtons();
}

function trigLabel(name, inv, hyp) {
  if (hyp) return `${name}h${inv ? '⁻¹' : ''}`;
  return `${name}${inv ? '⁻¹' : ''}`;
}

function updateSciButtons(calc) {
  const { inv, hyp } = calc;
  $$('[data-trig]').forEach((btn) => {
    btn.textContent = trigLabel(btn.dataset.trig, inv, hyp);
  });
  const angleBtn = $('#sci-angle');
  if (angleBtn) angleBtn.textContent = calc.angle;
  $('#sci-inv')?.classList.toggle('key--active', inv);
  $('#sci-hyp')?.classList.toggle('key--active', hyp);
  $('#sci-fe')?.classList.toggle('key--active', Boolean(calc.fe));
}

const PROG_SYMBOLS = {
  '+': '+',
  '-': '−',
  '*': '×',
  '/': '÷',
  mod: 'mod',
  and: 'AND',
  or: 'OR',
  xor: 'XOR',
  nand: 'NAND',
  nor: 'NOR',
  lsh: 'LSH',
  rsh: 'RSH',
};

function programExpression(prog) {
  if (prog.op !== null && prog.acc !== null) {
    let text = `${prog.formatValue(prog.acc)} ${PROG_SYMBOLS[prog.op] || prog.op}`;
    if (!prog.justOp) text += ` ${prog.formatValue(prog.raw)}`;
    return text;
  }
  if (prog.lastCalculation && !prog.typing) return prog.lastCalculation.expression;
  return '';
}

function renderProgrammer() {
  const prog = state.prog;
  const valueEl = $('#value');
  const text = ui.error || prog.displayValue;
  valueEl.textContent = text;
  valueEl.className = ['value', sizeClass(text)].filter(Boolean).join(' ');
  $('#expr').textContent = ui.error ? '\u00a0' : programExpression(prog) || '\u00a0';

  const angleEl = $('#display-angle');
  angleEl.hidden = false;
  angleEl.textContent = BASE_INFO.find((info) => info.base === prog.base)?.label || 'DEC';
  const flagsEl = $('#display-flags');
  flagsEl.hidden = false;
  flagsEl.textContent = WORD_SIZES.find((size) => size.id === prog.word)?.label || 'QWORD';

  renderBases();
  renderBits();
  updateProgKeyState();
  updateMemButtons();
}

function renderBases() {
  const prog = state.prog;
  $$('#base-list .base-btn').forEach((btn) => {
    const base = Number(btn.dataset.base);
    btn.classList.toggle('is-active', base === prog.base);
    const valueEl = btn.querySelector('.base-val');
    if (valueEl) valueEl.textContent = prog.formatValue(prog.raw, base);
  });
}

function renderBits() {
  const grid = $('#bit-grid');
  if (!grid) return;
  const prog = state.prog;
  const bits = prog.bits;
  if (grid.childElementCount !== bits.length) {
    grid.replaceChildren();
    for (const bit of bits) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bit';
      btn.dataset.bit = String(bit.index);
      const index = document.createElement('span');
      index.className = 'bit-index';
      const value = document.createElement('span');
      value.className = 'bit-value';
      btn.append(index, value);
      btn.addEventListener('click', () => {
        prog.toggleBit(Number(btn.dataset.bit));
        ui.error = '';
        renderProgrammer();
      });
      grid.appendChild(btn);
    }
  }
  [...grid.children].forEach((btn, i) => {
    const bit = bits[i];
    btn.classList.toggle('is-on', bit.value);
    btn.setAttribute('aria-pressed', String(bit.value));
    btn.setAttribute('aria-label', `Bit ${bit.index}, ${bit.value ? 'on' : 'off'}`);
    btn.querySelector('.bit-index').textContent = String(bit.index);
    btn.querySelector('.bit-value').textContent = bit.value ? '1' : '0';
  });
}

function updateProgKeyState() {
  const prog = state.prog;
  $$('#pad-programmer .key').forEach((btn) => {
    if (btn.dataset.action !== 'digit') return;
    const char = btn.dataset.value;
    const parsed = Number.parseInt(char, prog.base);
    btn.disabled = !(Number.isInteger(parsed) && parsed < prog.base);
  });
}

function renderMemoryBadges() {
  $$('[data-mem-badge]').forEach((el) => {
    el.textContent = String(state.memory.length);
    el.dataset.empty = String(state.memory.length === 0);
  });
  updateMemButtons();
}

function updateMemButtons() {
  const empty = state.memory.length === 0;
  $$('#mem-row .mem-btn').forEach((btn) => {
    if (btn.dataset.action === 'mem-store') return;
    btn.disabled = empty;
  });
}

/* ------------------------------------------------------------------ */
/* Memory and history                                                  */
/* ------------------------------------------------------------------ */

function currentDisplayValue() {
  if (state.mode === 'programmer') return Number(state.prog.signed);
  return activeBasic().value;
}

function setDisplayValue(value) {
  if (!Number.isFinite(value)) return;
  if (state.mode === 'programmer') state.prog.setValue(value);
  else activeBasic().setAnswer(value);
}

function persistMemory() {
  STORE.set('calc.memory', state.memory);
}

function handleMemory(action) {
  if (MODES[state.mode].pane !== 'calc') return;
  const value = currentDisplayValue();
  switch (action) {
    case 'mem-clear':
      state.memory = [];
      break;
    case 'mem-recall':
      if (state.memory.length) setDisplayValue(state.memory[0]);
      break;
    case 'mem-store':
      if (Number.isFinite(value)) state.memory = [value, ...state.memory].slice(0, MEMORY_LIMIT);
      break;
    case 'mem-add':
      if (Number.isFinite(value)) {
        state.memory = state.memory.length
          ? [state.memory[0] + value, ...state.memory.slice(1)]
          : [value];
      }
      break;
    case 'mem-sub':
      if (Number.isFinite(value)) {
        state.memory = state.memory.length
          ? [state.memory[0] - value, ...state.memory.slice(1)]
          : [-value];
      }
      break;
    default:
      return;
  }
  ui.error = '';
  persistMemory();
  renderAfterAction();
  if (state.drawer === 'memory') renderDrawer();
}

function recordHistory(engine, numeric) {
  const entry = engine.lastCalculation;
  if (!entry) return;
  const value = Number.isFinite(numeric) ? numeric : null;
  state.history.unshift({ expression: entry.expression, result: entry.result, value });
  state.history = state.history.slice(0, HISTORY_LIMIT);
  STORE.set('calc.history', state.history);
  if (state.drawer === 'history') renderDrawer();
}

function historySelectionValue(entry) {
  if (Number.isFinite(entry.value)) return entry.value;
  const cleaned = String(entry.result).replace(/,/g, '').trim();
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/* ------------------------------------------------------------------ */
/* Drawer                                                              */
/* ------------------------------------------------------------------ */

function initDrawer() {
  ['#rail-history', '#top-history'].forEach((selector) => {
    $(selector)?.addEventListener('click', () => openDrawer('history'));
  });
  ['#rail-memory', '#top-memory'].forEach((selector) => {
    $(selector)?.addEventListener('click', () => openDrawer('memory'));
  });
  $('#drawer-close').addEventListener('click', closeDrawer);
  $('#scrim').addEventListener('click', closeDrawer);
  $('#drawer-clear').addEventListener('click', () => {
    if (state.drawer === 'history') {
      state.history = [];
      STORE.set('calc.history', state.history);
    } else {
      state.memory = [];
      persistMemory();
    }
    renderDrawer();
    renderMemoryBadges();
  });
}

function openDrawer(kind) {
  state.drawer = kind;
  ui.lastFocus = document.activeElement;
  $('#drawer').classList.add('open');
  $('#drawer').setAttribute('aria-hidden', 'false');
  $('#scrim').classList.add('show');
  renderDrawer();
  $('#drawer-close').focus();
}

function closeDrawer() {
  state.drawer = null;
  $('#drawer').classList.remove('open');
  $('#drawer').setAttribute('aria-hidden', 'true');
  $('#scrim').classList.remove('show');
  if (ui.lastFocus && document.contains(ui.lastFocus)) ui.lastFocus.focus();
}

function startMemoryEdit(li, index, value) {
  li.classList.add('is-editing');
  li.replaceChildren();

  const form = document.createElement('form');
  form.className = 'memory-edit';

  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'decimal';
  input.value = String(value);
  input.setAttribute('aria-label', `Memory M${index + 1} value`);

  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Cancel';

  const save = document.createElement('button');
  save.type = 'submit';
  save.className = 'is-primary';
  save.textContent = 'Save';

  form.append(input, cancel, save);

  const commit = () => {
    const next = Number(input.value.replace(/,/g, '').trim());
    if (!Number.isFinite(next)) {
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    state.memory[index] = next;
    persistMemory();
    renderDrawer();
    renderMemoryBadges();
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    commit();
  });
  cancel.addEventListener('click', () => renderDrawer());
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      renderDrawer();
    }
  });

  li.append(form);
  input.focus();
  input.select();
}

function renderDrawer() {
  const kind = state.drawer;
  if (!kind) return;

  const historyList = $('#history-list');
  const memoryList = $('#memory-list');
  const historyEmpty = $('#history-empty');
  const memoryEmpty = $('#memory-empty');

  $('#drawer-title').textContent = kind === 'history' ? 'History' : 'Memory';

  historyList.replaceChildren(
    ...state.history.map((entry) => {
      const li = document.createElement('li');
      li.className = 'list-item';

      const main = document.createElement('button');
      main.type = 'button';
      main.className = 'item-main';
      main.title = 'Use this result';
      const expr = document.createElement('span');
      expr.className = 'item-expr';
      expr.textContent = entry.expression;
      const value = document.createElement('span');
      value.className = 'item-value';
      value.textContent = entry.result;
      main.append(expr, value);
      main.addEventListener('click', () => {
        const selected = historySelectionValue(entry);
        if (selected !== null) {
          if (MODES[state.mode].pane !== 'calc') setMode('standard');
          setDisplayValue(selected);
          ui.error = '';
          renderAfterAction();
          closeDrawer();
        }
      });

      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'item-copy';
      copy.textContent = '⧉';
      copy.title = 'Copy result';
      copy.setAttribute('aria-label', 'Copy result');
      copy.addEventListener('click', async () => {
        const ok = await copyText(entry.result);
        copy.textContent = ok ? '✓' : '×';
        setTimeout(() => {
          copy.textContent = '⧉';
        }, 900);
      });

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'item-delete';
      remove.setAttribute('aria-label', 'Delete this entry');
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        state.history = state.history.filter((item) => item !== entry);
        STORE.set('calc.history', state.history);
        renderDrawer();
      });

      li.append(main, copy, remove);
      return li;
    }),
  );

  memoryList.replaceChildren(
    ...state.memory.map((value, index) => {
      const li = document.createElement('li');
      li.className = 'list-item';

      const main = document.createElement('button');
      main.type = 'button';
      main.className = 'item-main';
      main.title = 'Use this value';
      const label = document.createElement('span');
      label.className = 'item-expr';
      label.textContent = `M${index + 1}`;
      const shown = document.createElement('span');
      shown.className = 'item-value';
      shown.textContent = formatNumber(value);
      main.append(label, shown);
      main.addEventListener('click', () => {
        if (MODES[state.mode].pane !== 'calc') setMode('standard');
        setDisplayValue(value);
        ui.error = '';
        renderAfterAction();
        closeDrawer();
      });

      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'item-edit';
      edit.textContent = '✎';
      edit.title = 'Edit this value';
      edit.setAttribute('aria-label', 'Edit this memory value');
      edit.addEventListener('click', () => startMemoryEdit(li, index, value));

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'item-delete';
      remove.setAttribute('aria-label', 'Remove this memory value');
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        state.memory = state.memory.filter((_, i) => i !== index);
        persistMemory();
        renderDrawer();
        renderMemoryBadges();
      });

      li.append(main, edit, remove);
      return li;
    }),
  );

  historyList.hidden = kind !== 'history';
  memoryList.hidden = kind !== 'memory';
  historyEmpty.hidden = !(kind === 'history' && state.history.length === 0);
  memoryEmpty.hidden = !(kind === 'memory' && state.memory.length === 0);
  historyEmpty.textContent = 'Nothing yet. Your calculations will appear here.';
  memoryEmpty.textContent = 'Memory is empty. Press MS to store the value on screen.';

  const clear = $('#drawer-clear');
  clear.textContent = kind === 'history' ? 'Clear history' : 'Clear memory';
  clear.hidden = kind === 'history' ? state.history.length === 0 : state.memory.length === 0;
}

/* ------------------------------------------------------------------ */
/* Converter                                                           */
/* ------------------------------------------------------------------ */

const CONVERT_ORDER = [
  'currency',
  'volume',
  'length',
  'mass',
  'temperature',
  'energy',
  'area',
  'speed',
  'time',
  'power',
  'data',
  'pressure',
  'angle',
];

const DEFAULT_UNITS = {
  currency: ['USD', 'EUR'],
  volume: ['l', 'gal'],
  length: ['m', 'cm'],
  mass: ['kg', 'lb'],
  temperature: ['c', 'f'],
  energy: ['j', 'kcal'],
  area: ['m2', 'ft2'],
  speed: ['kmh', 'mph'],
  time: ['h', 'min'],
  power: ['w', 'hp'],
  data: ['mb', 'mib'],
  pressure: ['bar', 'psi'],
  angle: ['deg', 'rad'],
};

function convertCategory() {
  if (state.converter.category === 'currency') {
    return { id: 'currency', name: 'Currency', units: state.converter.money.units };
  }
  return getCategory(state.converter.category);
}

function rebuildUnits() {
  const category = convertCategory();
  const fromSelect = $('#conv-from-unit');
  const toSelect = $('#conv-to-unit');
  const options = (selected) => {
    const nodes = [];
    const groups = new Map();
    for (const unit of category.units) {
      const key = unit.group || '';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(unit);
    }
    for (const [group, units] of groups) {
      const parent = group ? document.createElement('optgroup') : null;
      if (parent) parent.label = group;
      for (const unit of units) {
        const option = document.createElement('option');
        option.value = unit.id;
        option.textContent =
          category.id === 'currency' ? `${unit.id} — ${unit.name}` : `${unit.name} (${unit.symbol})`;
        option.selected = unit.id === selected;
        if (parent) parent.append(option);
        else nodes.push(option);
      }
      if (parent) nodes.push(parent);
    }
    return nodes;
  };
  fromSelect.replaceChildren(...options(state.converter.from));
  toSelect.replaceChildren(...options(state.converter.to));
}

function updateCategoryChips() {
  $$('#cat-list .cat-btn').forEach((btn) => {
    const active = btn.dataset.category === state.converter.category;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
}

function initConverter() {
  const list = $('#cat-list');
  for (const id of CONVERT_ORDER) {
    const category = getCategory(id);
    if (!category) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cat-btn';
    btn.dataset.category = id;
    btn.setAttribute('role', 'tab');
    btn.textContent = category.name;
    btn.addEventListener('click', () => selectCategory(id));
    list.appendChild(btn);
  }

  rebuildUnits();
  updateCategoryChips();

  $('#conv-from').addEventListener('input', (event) => {
    state.converter.amount = event.target.value;
    updateConversion();
  });
  $('#conv-from-unit').addEventListener('change', (event) => {
    state.converter.from = event.target.value;
    updateConversion();
  });
  $('#conv-to-unit').addEventListener('change', (event) => {
    state.converter.to = event.target.value;
    updateConversion();
  });
  $('#conv-swap').addEventListener('click', () => {
    const { from, to } = state.converter;
    state.converter.from = to;
    state.converter.to = from;
    $('#conv-from-unit').value = to;
    $('#conv-to-unit').value = from;
    updateConversion();
  });
  $('#rate-refresh').addEventListener('click', () => loadMoney(true));
  window.addEventListener('offline', () => {
    if (state.converter.category !== 'currency') return;
    const cached = STORE.get('calc.money.v1', null);
    if (cached && cached.fiat) {
      applyMoney(cached.fiat, cached.crypto, cached.stocks, cached.savedAt, {
        cached: true,
        fiatError: 'Offline. Showing saved prices.',
      });
    } else {
      updateConversion();
    }
  });
  window.addEventListener('online', () => {
    if (state.converter.category === 'currency') loadMoney(true);
  });
  updateConversion();
}

function selectCategory(id) {
  const category = getCategory(id);
  if (!category) return;
  const defaults = DEFAULT_UNITS[id] || [category.units[0]?.id, category.units[1]?.id || category.units[0]?.id];
  state.converter.category = id;
  state.converter.from = defaults[0];
  state.converter.to = defaults[1];
  updateCategoryChips();
  rebuildUnits();
  if (id === 'currency' && !state.converter.money.usd && !state.converter.money.loading) {
    loadMoney();
  } else {
    updateConversion();
  }
}

function applyMoney(fiat, crypto, stocks, savedAt, { stockError = '', fiatError = '', cryptoError = '', cached = false } = {}) {
  const money = state.converter.money;
  const built = buildMoneyUnits({
    fiatRates: fiat?.rates,
    cryptoPrices: crypto?.prices,
    stockPrices: stocks?.prices,
  });
  money.units = built.units.length ? built.units : CURRENCY_CATEGORY.units;
  money.usd = built.usd;
  money.updated = fiat?.updated || '';
  money.sources = [fiat?.source, crypto?.source, stocks?.source].filter(Boolean).join(' · ');
  money.savedAt = savedAt || Date.now();
  money.cached = Boolean(cached);
  const problems = [fiatError, cryptoError, stockError].filter(Boolean);
  const dateText = money.updated ? `Updated ${money.updated}` : 'Live data';
  const sourceText = money.sources ? ` · ${money.sources}` : '';
  const cacheText = cached ? ` · Cached ${formatAge(money.savedAt)}` : '';
  money.note = `${dateText}${sourceText}${cacheText}${problems.length ? ` · ${problems.join(' · ')}` : ''}`;
  rebuildUnits();
  updateConversion();
}

async function loadMoney(force = false) {
  const money = state.converter.money;
  const cached = STORE.get('calc.money.v1', null);
  const cachedFiat = cached && cached.fiat ? cached.fiat : null;
  const cachedCrypto = cached && cached.crypto ? cached.crypto : null;
  const cachedStocks = cached && cached.stocks ? cached.stocks : null;
  const hasCache = Boolean(cachedFiat && cachedFiat.rates);

  if (!force && hasCache) {
    applyMoney(cachedFiat, cachedCrypto, cachedStocks, cached.savedAt, { cached: true });
    if (Date.now() - (cached.savedAt || 0) < RATE_TTL) return;
  }

  if (navigator.onLine === false) {
    if (hasCache) {
      applyMoney(cachedFiat, cachedCrypto, cachedStocks, cached.savedAt, {
        cached: true,
        fiatError: 'Offline. Showing saved prices.',
      });
    } else {
      money.note = 'Offline. No saved prices yet.';
      money.cached = true;
      updateConversion();
    }
    return;
  }

  if (money.loading) return;
  money.loading = true;
  if (state.mode === 'converter') updateConversion();

  const results = await Promise.allSettled([
    fetchFiatRates(),
    fetchCryptoPrices(),
    fetchStockPrices(),
  ]);

  const fiat = results[0].status === 'fulfilled' ? results[0].value : cachedFiat;
  const crypto = results[1].status === 'fulfilled' ? results[1].value : cachedCrypto;
  const stocks = results[2].status === 'fulfilled' ? results[2].value : cachedStocks;

  const fiatError = results[0].status === 'rejected'
    ? `Live fiat rates unavailable${cachedFiat ? '. Using saved rates.' : '.'}`
    : '';
  const cryptoError = results[1].status === 'rejected'
    ? `Live crypto prices unavailable${cachedCrypto ? '. Using saved prices.' : '.'}`
    : '';
  const stockError = results[2].status === 'rejected'
    ? `Live stock prices unavailable${cachedStocks ? '. Using saved prices.' : '.'}`
    : '';
  const cachedFallback = Boolean(
    (results[0].status === 'rejected' && cachedFiat) ||
    (results[1].status === 'rejected' && cachedCrypto) ||
    (results[2].status === 'rejected' && cachedStocks),
  );

  money.loading = false;

  if (!fiat && !crypto && !stocks) {
    money.note = [fiatError, cryptoError, stockError].filter(Boolean).join(' · ') || 'Could not load prices.';
    money.cached = hasCache;
    updateConversion();
    return;
  }

  applyMoney(fiat, crypto, stocks, Date.now(), {
    stockError,
    fiatError,
    cryptoError,
    cached: cachedFallback,
  });
  STORE.set('calc.money.v1', {
    fiat,
    crypto,
    stocks,
    savedAt: Date.now(),
  });
}

function updateConversion() {
  if (!$('#conv-to')) return;
  const converter = state.converter;
  const money = converter.money;
  const category = convertCategory();
  const hint = $('#conv-hint');
  const note = $('#rate-note');
  const refresh = $('#rate-refresh');
  const compare = $('#conv-compare');
  note.classList.remove('is-error');
  note.classList.toggle('is-cached', Boolean(money.cached));

  if (category.id === 'currency') {
    refresh.hidden = false;
    if (money.loading && !money.usd) {
      note.textContent = 'Loading currencies, crypto and stocks…';
    } else if (money.note) {
      note.textContent = money.note;
      note.classList.toggle('is-error', !Object.keys(money.usd || {}).length);
    } else if (money.loading) {
      note.textContent = 'Refreshing prices…';
    } else {
      note.textContent = 'Prices are not loaded.';
      note.classList.add('is-error');
    }
  } else {
    refresh.hidden = true;
    note.textContent = '';
    note.classList.remove('is-cached');
  }

  if (!category.units.length) {
    $('#conv-to').textContent = '—';
    hint.textContent = category.name;
    if (compare) compare.textContent = '';
    return;
  }

  const from = getUnit(category, converter.from) || category.units[0];
  const to = getUnit(category, converter.to) || category.units[1] || category.units[0];
  if (from.id !== converter.from) converter.from = from.id;
  if (to.id !== converter.to) converter.to = to.id;

  const raw = String(converter.amount ?? '').replace(/,/g, '').trim();
  const value = raw === '' ? NaN : Number(raw);
  const output = $('#conv-to');

  if (!Number.isFinite(value)) {
    output.textContent = '—';
    hint.textContent = category.name;
    if (compare) compare.textContent = '';
    return;
  }

  try {
    const usd = category.id === 'currency' ? money.usd : null;
    const result = convertValue(value, category, from.id, to.id, usd);
    output.textContent = formatNumber(result, 12);
    const one = convertValue(1, category, from.id, to.id, usd);
    hint.textContent = `1 ${from.symbol} = ${formatNumber(one, 8)} ${to.symbol}`;
    const baseId =
      category.id === 'currency'
        ? 'USD'
        : category.id === 'temperature'
          ? 'c'
          : category.units.find((unit) => unit.factor === 1)?.id;
    const baseValue = baseId ? convertValue(value, category, from.id, baseId, usd) : null;
    if (compare) compare.textContent = baseValue === null ? '' : comparisonText(category.id, baseValue);
  } catch (error) {
    output.textContent = '—';
    hint.textContent = category.name;
    if (compare) compare.textContent = '';
    if (!(error instanceof ConvertError)) throw error;
    if (category.id !== 'currency') note.textContent = error.message;
  }
}

/* ------------------------------------------------------------------ */
/* Date calculation                                                    */
/* ------------------------------------------------------------------ */

function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function numberFieldValue(selector) {
  const raw = Number($(selector).value);
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(2000, Math.floor(raw)));
}

function describeParts(parts, sign) {
  const pieces = [];
  if (parts.years) pieces.push(plural(parts.years, 'year'));
  if (parts.months) pieces.push(plural(parts.months, 'month'));
  if (parts.weeks) pieces.push(plural(parts.weeks, 'week'));
  if (parts.days) pieces.push(plural(parts.days, 'day'));
  if (!pieces.length) return '';
  return `${sign > 0 ? 'Added' : 'Subtracted'} ${pieces.join(', ')}`;
}

function initDates() {
  const iso = toISODate(today());
  $('#diff-from').value = iso;
  $('#diff-to').value = iso;
  $('#add-date').value = iso;

  ['#diff-from', '#diff-to'].forEach((selector) => {
    $(selector).addEventListener('change', updateDateResults);
  });
  ['#add-date', '#add-years', '#add-months', '#add-weeks', '#add-days'].forEach((selector) => {
    $(selector).addEventListener('input', updateDateResults);
  });
  $$('#shift-sign button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.dates.sign = Number(btn.dataset.sign);
      updateShiftSign();
      updateDateResults();
    });
  });
  $$('[data-date-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchDateTab(btn.dataset.dateTab));
  });
  updateShiftSign();
  updateDateResults();
}

function updateShiftSign() {
  $$('#shift-sign button').forEach((btn) => {
    btn.classList.toggle('is-active', Number(btn.dataset.sign) === state.dates.sign);
  });
}

function switchDateTab(tab) {
  state.dates.tab = tab;
  $$('[data-date-tab]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.dateTab === tab);
  });
  $$('[data-date-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.datePanel !== tab;
  });
  updateDateResults();
}

function updateDateResults() {
  const from = parseISODate($('#diff-from').value);
  const to = parseISODate($('#diff-to').value);
  if (!from || !to) {
    $('#diff-ymd').textContent = '—';
    $('#diff-days').textContent = '—';
    $('#diff-weeks').textContent = '—';
    $('#diff-months').textContent = '—';
    $('#diff-note').textContent = 'Choose both dates.';
  } else {
    const diff = dateDifference(from, to);
    const years = Math.abs(diff.years);
    const months = Math.abs(diff.months);
    const days = Math.abs(diff.days);
    const weeks = Math.floor(days / 7);
    const restDays = days % 7;
    const parts = [];
    if (years) parts.push(plural(years, 'year'));
    if (months) parts.push(plural(months, 'month'));
    if (weeks) parts.push(plural(weeks, 'week'));
    if (restDays) parts.push(plural(restDays, 'day'));
    $('#diff-ymd').textContent = parts.length ? parts.join(', ') : 'Same date';
    $('#diff-days').textContent = formatNumber(Math.abs(diff.totalDays));
    $('#diff-weeks').textContent = formatNumber(Math.abs(diff.totalWeeks), 5);
    $('#diff-months').textContent = formatNumber(years * 12 + months);
    $('#diff-note').textContent = diff.forward
      ? `${formatLongDate(from)} → ${formatLongDate(to)}`
      : 'The first date is after the second. The gap is shown without a sign.';
  }

  const start = parseISODate($('#add-date').value);
  const parts = {
    years: numberFieldValue('#add-years'),
    months: numberFieldValue('#add-months'),
    weeks: numberFieldValue('#add-weeks'),
    days: numberFieldValue('#add-days'),
  };
  if (!start) {
    $('#add-result').textContent = '—';
    $('#add-note').textContent = 'Choose a start date.';
    return;
  }
  if (!parts.years && !parts.months && !parts.weeks && !parts.days) {
    $('#add-result').textContent = formatLongDate(start);
    $('#add-note').textContent = 'No change. Enter years, months, weeks or days.';
    return;
  }
  const result = shiftDate(start, parts, state.dates.sign);
  $('#add-result').textContent = formatLongDate(result);
  $('#add-note').textContent = `${describeParts(parts, state.dates.sign)} ${state.dates.sign > 0 ? 'to' : 'from'} ${formatLongDate(start)}.`;
}

/* ------------------------------------------------------------------ */
/* Graphing                                                            */
/* ------------------------------------------------------------------ */

const GRAPH_COLORS = ['#6cb6ff', '#ffb86b', '#a78bfa', '#5ee0b0', '#ff8bab', '#ffe08a', '#7dd3fc', '#f472b6', '#c084fc', '#4ade80'];
const GRAPH_LIMIT = 10;

function showGraphError(message) {
  $('#graph-error').textContent = message || '';
}

function ensureGraph() {
  if (!graphView) {
    const canvas = $('#graph-canvas');
    if (!canvas) return;
    graphView = new GraphView(canvas, { onHover: updateGraphReadout });
    $('#graph-readout').textContent = 'Drag to move · scroll to zoom';
    if (state.graph.equations.length === 0) addEquation('x^2', true);
    else graphView.setFunctions(state.graph.equations);
  }
  graphView.draw();
}

function addEquation(input, quiet = false) {
  if (state.graph.equations.length >= GRAPH_LIMIT) {
    showGraphError(`You can plot up to ${GRAPH_LIMIT} functions.`);
    return false;
  }
  try {
    const compiled = compileExpression(input);
    const key = compiled.source.toLowerCase().replace(/\s+/g, '');
    if (state.graph.equations.some((eq) => eq.key === key)) {
      showGraphError('This function is already on the plot.');
      return false;
    }
    const equation = {
      id: state.graph.nextId++,
      source: compiled.source,
      key,
      evaluate: compiled.evaluate,
      visible: true,
      color: GRAPH_COLORS[state.graph.equations.length % GRAPH_COLORS.length],
    };
    state.graph.equations.push(equation);
    showGraphError('');
    renderGraphList();
    graphView?.setFunctions(state.graph.equations);
    return true;
  } catch (error) {
    if (error instanceof GraphError) {
      if (!quiet) showGraphError(error.message);
      return false;
    }
    throw error;
  }
}

function removeEquation(id) {
  state.graph.equations = state.graph.equations.filter((equation) => equation.id !== id);
  renderGraphList();
  graphView?.setFunctions(state.graph.equations);
}

function renderGraphList() {
  const list = $('#graph-list');
  if (!list) return;
  list.replaceChildren(
    ...state.graph.equations.map((equation) => {
      const li = document.createElement('li');
      li.className = 'graph-item';

      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'graph-dot';
      dot.style.background = equation.color;
      dot.setAttribute('aria-pressed', String(equation.visible));
      dot.setAttribute('aria-label', `${equation.visible ? 'Hide' : 'Show'} y = ${equation.source}`);
      dot.title = equation.visible ? 'Hide this function' : 'Show this function';
      dot.addEventListener('click', () => {
        equation.visible = !equation.visible;
        renderGraphList();
        graphView?.setFunctions(state.graph.equations);
      });

      const label = document.createElement('span');
      label.className = 'graph-eq';
      label.textContent = `y = ${equation.source}`;
      label.title = `y = ${equation.source}`;

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'graph-remove';
      remove.textContent = '×';
      remove.setAttribute('aria-label', `Remove y = ${equation.source}`);
      remove.addEventListener('click', () => removeEquation(equation.id));

      li.append(dot, label, remove);
      return li;
    }),
  );
  $('#graph-empty').hidden = state.graph.equations.length > 0;
}

function formatGraphValue(value) {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0';
  const abs = Math.abs(value);
  if (abs >= 1e5 || abs < 1e-3) {
    return value
      .toExponential(3)
      .replace(/\.?0+e/, 'e')
      .replace('e+', 'e');
  }
  return String(Number(value.toPrecision(5)));
}

function updateGraphReadout(info) {
  const readout = $('#graph-readout');
  if (!readout) return;
  if (!info) {
    readout.textContent = 'Drag to move · scroll to zoom';
    readout.title = '';
    return;
  }
  const xText = `x = ${formatGraphValue(info.x)}`;
  const values = info.values.slice(0, 2).map((item) => `y = ${formatGraphValue(item.y)}`);
  const featureText = info.feature ? ` · ${info.feature.short || info.feature.label}` : '';
  readout.textContent = `${xText}${values.length ? ` · ${values.join(' · ')}` : ''}${featureText}`;
  readout.title = info.feature ? info.feature.label : '';
}

function initGraph() {
  $('#graph-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const input = $('#graph-input');
    if (addEquation(input.value)) {
      input.value = '';
      input.focus();
    }
  });
  $('#graph-input').addEventListener('input', () => showGraphError(''));
  $$('.graph-zoom button').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!graphView) return;
      const action = btn.dataset.zoom;
      if (action === 'in') graphView.zoom(1.5);
      else if (action === 'out') graphView.zoom(1 / 1.5);
      else graphView.resetView();
    });
  });
  renderGraphList();
}

/* ------------------------------------------------------------------ */
/* Mode switching and keyboard                                         */
/* ------------------------------------------------------------------ */

function setMode(mode) {
  if (!MODES[mode]) mode = 'standard';
  state.mode = mode;
  STORE.set('calc.mode', mode);
  ui.error = '';
  if (state.drawer) closeDrawer();
  if (mode !== 'standard') closeMini();
  render();
}

/* ------------------------------------------------------------------ */
/* Compact window, menu, theme and paste                               */
/* ------------------------------------------------------------------ */

const MINI_KEYS = [
  { label: 'C', action: 'clear', cls: 'mini-fn' },
  { label: '⌫', action: 'backspace', cls: 'mini-fn' },
  { label: '%', action: 'percent', cls: 'mini-fn' },
  { label: '÷', action: 'op', value: '/', cls: 'mini-op' },
  { label: '7', action: 'digit', value: '7', cls: 'mini-num' },
  { label: '8', action: 'digit', value: '8', cls: 'mini-num' },
  { label: '9', action: 'digit', value: '9', cls: 'mini-num' },
  { label: '×', action: 'op', value: '*', cls: 'mini-op' },
  { label: '4', action: 'digit', value: '4', cls: 'mini-num' },
  { label: '5', action: 'digit', value: '5', cls: 'mini-num' },
  { label: '6', action: 'digit', value: '6', cls: 'mini-num' },
  { label: '−', action: 'op', value: '-', cls: 'mini-op' },
  { label: '1', action: 'digit', value: '1', cls: 'mini-num' },
  { label: '2', action: 'digit', value: '2', cls: 'mini-num' },
  { label: '3', action: 'digit', value: '3', cls: 'mini-num' },
  { label: '+', action: 'op', value: '+', cls: 'mini-op' },
  { label: '±', action: 'negate', cls: 'mini-fn' },
  { label: '0', action: 'digit', value: '0', cls: 'mini-num' },
  { label: '.', action: 'dot', cls: 'mini-num' },
  { label: '=', action: 'equals', cls: 'mini-eq' },
];

function miniMarkup() {
  const keys = MINI_KEYS.map(
    (key) =>
      `<button type="button" class="mini-key ${key.cls}" data-mini-action="${key.action}"${
        key.value === undefined ? '' : ` data-mini-value="${key.value}"`
      }>${key.label}</button>`,
  ).join('');
  return `<div class="mini-app">
    <div class="mini-head">
      <span class="mini-title"><span class="mini-dot"></span>${APP_NAME}</span>
      <button type="button" class="mini-close" data-mini-close aria-label="Close compact calculator">×</button>
    </div>
    <div class="mini-display">
      <div class="mini-expr" data-mini-expr>&nbsp;</div>
      <div class="mini-value" data-mini-value>0</div>
    </div>
    <div class="mini-pad">${keys}</div>
  </div>`;
}

function syncMini() {
  const roots = [miniRoot, pipWindow?.document?.body].filter(Boolean);
  for (const root of roots) {
    const value = ui.error || state.basic.formattedValue;
    const valueEl = root.querySelector('[data-mini-value]');
    const exprEl = root.querySelector('[data-mini-expr]');
    if (valueEl) valueEl.textContent = value;
    if (exprEl) exprEl.textContent = ui.error ? '\u00a0' : state.basic.expressionText || '\u00a0';
  }
}

function miniPress(action, value) {
  if (action === 'close') {
    closeMini();
    return;
  }
  handleBasic(state.basic, action, value);
  syncMini();
}

function attachMini(root) {
  root.querySelectorAll('[data-mini-action]').forEach((button) => {
    button.addEventListener('click', () => miniPress(button.dataset.miniAction, button.dataset.miniValue));
  });
  root.querySelector('[data-mini-close]')?.addEventListener('click', closeMini);
  syncMini();
}

function renderMiniButton() {
  const button = $('#keep-on-top');
  if (!button) return;
  const open = Boolean(pipWindow || miniRoot);
  button.classList.toggle('is-active', open);
  button.setAttribute('aria-pressed', String(open));
  const label = button.querySelector('span');
  if (label) label.textContent = open ? 'Close mini' : 'Keep on top';
}

function closeMini() {
  if (pipWindow) {
    try {
      pipWindow.close();
    } catch {
      /* the window may already be closed */
    }
    pipWindow = null;
  }
  if (miniRoot) {
    miniRoot.remove();
    miniRoot = null;
  }
  renderMiniButton();
}

async function openMini() {
  if (pipWindow || miniRoot) return;
  const pipApi = window.documentPictureInPicture;
  if (pipApi && typeof pipApi.requestWindow === 'function') {
    try {
      const pip = await pipApi.requestWindow({ width: 340, height: 560 });
      pipWindow = pip;
      for (const node of document.querySelectorAll('link[rel="stylesheet"], style')) {
        if (node.tagName === 'LINK') {
          const link = pip.document.createElement('link');
          link.rel = 'stylesheet';
          link.href = new URL(node.getAttribute('href'), document.baseURI).href;
          pip.document.head.append(link);
        } else {
          pip.document.head.append(node.cloneNode(true));
        }
      }
      pip.document.title = `${APP_NAME} — Keep on top`;
      pip.document.body.className = 'mini-body';
      pip.document.body.innerHTML = miniMarkup();
      attachMini(pip.document.body);
      pip.document.addEventListener('keydown', (event) => {
        const tag = event.target?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (/^[0-9]$/.test(event.key)) {
          event.preventDefault();
          miniPress('digit', event.key);
        } else if (event.key === '.' || event.key === ',') {
          event.preventDefault();
          miniPress('dot');
        } else if (['+', '-', '*', '/'].includes(event.key)) {
          event.preventDefault();
          miniPress('op', event.key);
        } else if (event.key === 'Enter' || event.key === '=') {
          event.preventDefault();
          miniPress('equals');
        } else if (event.key === 'Backspace') {
          event.preventDefault();
          miniPress('backspace');
        } else if (event.key === 'Escape') {
          event.preventDefault();
          miniPress('clear');
        }
      });
      pip.addEventListener('pagehide', () => {
        pipWindow = null;
        renderMiniButton();
      });
      renderMiniButton();
      return;
    } catch {
      pipWindow = null;
    }
  }

  const panel = document.createElement('div');
  panel.className = 'mini-panel';
  panel.innerHTML = miniMarkup();
  document.body.appendChild(panel);
  miniRoot = panel;
  attachMini(panel);
  renderMiniButton();
}

function toggleMini() {
  if (pipWindow || miniRoot) closeMini();
  else openMini();
}

function initShell() {
  const toggle = $('#rail-toggle');
  const collapsed = Boolean(STORE.get('calc.railCollapsed', false));
  document.body.classList.toggle('rail-collapsed', collapsed);
  toggle?.setAttribute('aria-expanded', String(!collapsed));
  toggle?.addEventListener('click', () => {
    const next = !document.body.classList.contains('rail-collapsed');
    document.body.classList.toggle('rail-collapsed', next);
    STORE.set('calc.railCollapsed', next);
    toggle.setAttribute('aria-expanded', String(!next));
  });
  $('#top-new-window')?.addEventListener('click', () => {
    window.open(location.href, '_blank', 'popup,width=460,height=820,noopener');
  });
  $('#keep-on-top')?.addEventListener('click', toggleMini);
  initTheme();
}

function applyPastedExpression(source) {
  const cleaned = String(source)
    .replace(/[×✕]/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/,/g, ' ')
    .replace(/\u00a0/g, ' ')
    .trim();
  if (!cleaned) return false;
  if (MODES[state.mode].pane !== 'calc') setMode('standard');
  const calc = activeBasic();
  try {
    const result = evaluateExpression(cleaned, { angle: calc.angle || 'DEG' });
    calc.clear();
    calc.setAnswer(result.value);
    calc.entry = String(result.text).replace(/,/g, '');
    calc.typing = false;
    calc.answer = result.value;
    calc.lastCalculation = { expression: `${cleaned} =`, result: result.text };
    ui.error = '';
    recordHistory(calc, result.value);
    renderAfterAction();
    syncMini();
    return true;
  } catch (error) {
    if (error instanceof CalcError) {
      ui.error = error.message;
      renderAfterAction();
      syncMini();
      return false;
    }
    throw error;
  }
}

function initPaste() {
  document.addEventListener('paste', (event) => {
    const target = event.target;
    const tag = target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
    const text = event.clipboardData?.getData('text') || '';
    if (!text.trim()) return;
    event.preventDefault();
    applyPastedExpression(text);
  });
}

function initModeNav() {
  $$('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  });
}

function initMemoryRow() {
  $$('#mem-row .mem-btn').forEach((btn) => {
    btn.addEventListener('click', () => handleMemory(btn.dataset.action));
  });
}

function initKeyboard() {
  const order = ['standard', 'scientific', 'graph', 'programmer', 'date', 'converter'];

  document.addEventListener('keydown', (event) => {
    const target = event.target;
    const tag = target && target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (event.altKey && (event.key === 'ArrowUp' || event.code === 'ArrowUp')) {
      event.preventDefault();
      if (state.mode === 'standard') toggleMini();
      return;
    }

    if (event.altKey && /^[1-6]$/.test(event.key)) {
      event.preventDefault();
      setMode(order[Number(event.key) - 1]);
      return;
    }

    if (event.key === 'Escape') {
      if (state.drawer) {
        event.preventDefault();
        closeDrawer();
        return;
      }
      if (MODES[state.mode].pane === 'calc') {
        event.preventDefault();
        if (state.mode === 'programmer') handleProgrammer('clear');
        else handleBasic(activeBasic(), 'clear');
      }
      return;
    }

    if (event.ctrlKey || event.metaKey) {
      const key = event.key.toLowerCase();
      if (key === 'h') {
        event.preventDefault();
        openDrawer('history');
        return;
      }
      const memoryActions = {
        m: 'mem-store',
        r: 'mem-recall',
        p: 'mem-add',
        q: 'mem-sub',
        l: 'mem-clear',
      };
      if (key in memoryActions) {
        event.preventDefault();
        handleMemory(memoryActions[key]);
      }
      return;
    }

    if (state.drawer) return;
    if (MODES[state.mode].pane !== 'calc') return;
    if (event.key === ' ' && target.closest?.('button')) return;

    // Physical numpad keys must work with NumLock on or off.
    const code = event.code || '';
    const numpadDigit = /^Numpad([0-9])$/.exec(code);
    if (numpadDigit) {
      event.preventDefault();
      dispatchKey('digit', numpadDigit[1]);
      return;
    }
    const numpadOps = {
      NumpadAdd: '+',
      NumpadSubtract: '-',
      NumpadMultiply: '*',
      NumpadDivide: '/',
      NumpadDecimal: '.',
      NumpadComma: '.',
    };
    if (code in numpadOps) {
      event.preventDefault();
      dispatchKey(numpadOps[code] === '.' ? 'dot' : 'op', numpadOps[code] === '.' ? undefined : numpadOps[code]);
      return;
    }
    if (code === 'NumpadEnter' || code === 'NumpadEqual') {
      event.preventDefault();
      dispatchKey('equals');
      return;
    }

    const key = event.key;
    const programmer = state.mode === 'programmer';
    const scientific = state.mode === 'scientific';

    if (/^[0-9]$/.test(key)) {
      event.preventDefault();
      dispatchKey('digit', key);
      return;
    }
    if (programmer && /^[a-fA-F]$/.test(key)) {
      event.preventDefault();
      dispatchKey('digit', key.toUpperCase());
      return;
    }
    switch (key) {
      case '.':
      case ',':
        event.preventDefault();
        dispatchKey('dot');
        break;
      case '+':
      case '-':
      case '*':
      case '/':
        event.preventDefault();
        dispatchKey('op', key);
        break;
      case '%':
        if (programmer) return;
        event.preventDefault();
        dispatchKey('percent');
        break;
      case '^':
        if (!scientific) return;
        event.preventDefault();
        dispatchKey('op', '^');
        break;
      case '(':
        if (!scientific) return;
        event.preventDefault();
        dispatchKey('open');
        break;
      case ')':
        if (!scientific) return;
        event.preventDefault();
        dispatchKey('close');
        break;
      case 'Enter':
      case '=':
        event.preventDefault();
        dispatchKey('equals');
        break;
      case 'Backspace':
        event.preventDefault();
        dispatchKey('backspace');
        break;
      case 'Delete':
        event.preventDefault();
        dispatchKey('clear-entry');
        break;
      case 'r':
      case 'R':
        if (programmer) return;
        event.preventDefault();
        dispatchKey('fn', 'inv');
        break;
      case 'q':
      case 'Q':
        if (programmer) return;
        event.preventDefault();
        dispatchKey('fn', 'sqr');
        break;
      case '@':
        if (programmer) return;
        event.preventDefault();
        dispatchKey('fn', 'sqrt');
        break;
      default:
        break;
    }
  });
}

function dispatchKey(action, value) {
  if (state.mode === 'programmer') handleProgrammer(action, value);
  else handleBasic(activeBasic(), action, value);
}

/* ------------------------------------------------------------------ */
/* Start                                                               */
/* ------------------------------------------------------------------ */

function init() {
  buildKeys($('#pad-standard'), STD_KEYS, 'standard');
  buildKeys($('#pad-sci-num'), SCI_NUM_KEYS, 'scientific');
  buildKeys($('#pad-sci-fn'), SCI_FN_KEYS, 'scientific');
  buildKeys($('#pad-programmer'), PROG_KEYS, 'programmer');
  buildProgrammerChrome();
  initModeNav();
  initMemoryRow();
  initDrawer();
  initConverter();
  initDates();
  initGraph();
  initKeyboard();
  initPaste();
  initShell();
  renderMemoryBadges();

  const savedMode = STORE.get('calc.mode', 'standard');
  setMode(MODES[savedMode] ? savedMode : 'standard');
  renderMiniButton();
}

function buildProgrammerChrome() {
  const baseList = $('#base-list');
  BASE_INFO.forEach((info) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'base-btn';
    btn.dataset.base = String(info.base);
    const name = document.createElement('span');
    name.className = 'base-name';
    name.textContent = info.label;
    const value = document.createElement('span');
    value.className = 'base-val';
    value.textContent = '0';
    btn.append(name, value);
    btn.addEventListener('click', () => {
      state.prog.setBase(info.base);
      renderProgrammer();
    });
    baseList.appendChild(btn);
  });

  const wordSelect = $('#word-size');
  WORD_SIZES.forEach((size) => {
    const option = document.createElement('option');
    option.value = String(size.id);
    option.textContent = size.label;
    if (size.id === state.prog.word) option.selected = true;
    wordSelect.appendChild(option);
  });
  wordSelect.addEventListener('change', () => {
    state.prog.setWord(Number(wordSelect.value));
    renderProgrammer();
  });

  const extra = $('#prog-extra');
  if (extra) {
    for (const [op, label] of [['nand', 'NAND'], ['nor', 'NOR']]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'prog-op';
      btn.textContent = label;
      btn.title = `${label} bitwise operation`;
      btn.addEventListener('click', () => handleProgrammer('op', op));
      extra.appendChild(btn);
    }
  }
}

init();
