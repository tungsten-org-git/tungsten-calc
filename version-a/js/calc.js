// calc.js — calculation engine. No DOM code here.
// All UI code lives in app.js.

import Decimal from '../vendor/decimal.mjs';

export class CalcError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CalcError';
  }
}

/* ------------------------------------------------------------------ */
/* Decimal setup                                                       */
/* ------------------------------------------------------------------ */

const PRECISION = 32;
const D = Decimal.clone({
  precision: PRECISION,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -9,
  toExpPos: 21,
});

/**
 * Convert a value to a Decimal in the calculator's 32-digit context.
 * Number inputs are parsed through their shortest decimal string.
 */
function toDecimal(value) {
  if (value instanceof D) return value;
  if (D.isDecimal(value)) return new D(value.toString());
  if (typeof value === 'bigint') return new D(value.toString());
  try {
    return new D(value);
  } catch {
    throw new CalcError('Invalid input');
  }
}

function cleanResult(value) {
  if (!value.isFinite() || value.isZero()) return value;
  const rounded = value.round();
  if (rounded.isZero()) return value;
  const difference = value.minus(rounded).abs();
  if (difference.lte(value.abs().times('1e-28'))) return rounded;
  return value;
}

function checkFinite(value) {
  if (value.isNaN()) throw new CalcError('Invalid input');
  if (!value.isFinite()) throw new CalcError('Overflow');
  return value;
}

function rawNumber(value) {
  const number = checkFinite(toDecimal(value));
  return number.toString();
}

/* ------------------------------------------------------------------ */
/* Number formatting                                                   */
/* ------------------------------------------------------------------ */

const MAX_SIG = PRECISION;

/** Add thousands separators to a string of digits. */
export function groupDigits(digits) {
  let out = '';
  for (let i = 0; i < digits.length; i += 1) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ',';
    out += digits[i];
  }
  return out;
}

/** Add separators every `size` digits (used by the programmer mode). */
export function groupEvery(digits, size) {
  let out = '';
  for (let i = 0; i < digits.length; i += 1) {
    if (i > 0 && (digits.length - i) % size === 0) out += ' ';
    out += digits[i];
  }
  return out;
}

function trimMantissa(mantissa) {
  return mantissa.includes('.')
    ? mantissa.replace(/0+$/, '').replace(/\.$/, '')
    : mantissa;
}

/**
 * Format a value for display.
 *
 * Decimal and string inputs use up to 32 significant digits. Plain Number
 * inputs are limited to 16 significant digits, because that is all a double
 * can carry; this also hides binary noise such as 0.30000000000000004.
 */
export function formatNumber(value, sig = MAX_SIG) {
  if (typeof value === 'bigint') return groupDigits(value.toString());
  const isNumber = typeof value === 'number';
  let number;
  try {
    number = toDecimal(value);
  } catch {
    return 'Invalid input';
  }
  if (number.isNaN()) return 'Invalid input';
  if (!number.isFinite()) return number.isNegative() ? '-Overflow' : 'Overflow';
  if (number.isZero()) return '0';

  const digits = isNumber ? Math.min(sig, 16) : sig;
  const rounded = number.toSignificantDigits(digits, D.ROUND_HALF_UP);
  if (rounded.isZero()) return '0';

  const abs = rounded.abs();
  if (abs.gte('1e21') || abs.lt('1e-9')) {
    const [mantissa, exponent] = rounded.toExponential().split('e');
    const exp = Number(exponent);
    return `${trimMantissa(mantissa)}e${exp >= 0 ? '+' : ''}${exp}`;
  }

  let str = rounded.toFixed();
  if (str.includes('.')) str = str.replace(/0+$/, '').replace(/\.$/, '');
  const negative = str.startsWith('-');
  if (negative) str = str.slice(1);
  const [whole, frac] = str.split('.');
  return (negative ? '-' : '') + groupDigits(whole) + (frac ? '.' + frac : '');
}

/**
 * Format a value the user is typing. Keeping the typed text avoids
 * surprises such as "5.50" becoming "5.5".
 */
export function formatTypedEntry(raw) {
  if (raw === undefined || raw === null || raw === '') return '0';
  let sign = '';
  let body = String(raw);
  if (body.startsWith('-')) {
    sign = '-';
    body = body.slice(1);
  }
  const eIndex = body.search(/e/i);
  if (eIndex >= 0) return sign + body;

  const dot = body.indexOf('.');
  let whole = dot >= 0 ? body.slice(0, dot) : body;
  const frac = dot >= 0 ? body.slice(dot + 1) : null;
  whole = whole.replace(/^0+(?=\d)/, '');
  if (whole === '') whole = '0';
  return sign + groupDigits(whole) + (frac !== null ? '.' + frac : '');
}

/* ------------------------------------------------------------------ */
/* Binary operators                                                    */
/* ------------------------------------------------------------------ */

export const OPERATOR_SYMBOL = {
  '+': '+',
  '-': '\u2212',
  '*': '\u00d7',
  '/': '\u00f7',
  '^': 'x\u02b8',
  mod: 'mod',
  logbase: 'log\u01b7',
  root: '\u02b8\u221a',
};

const EXPR_SYMBOL = {
  '+': '+',
  '-': '\u2212',
  '*': '\u00d7',
  '/': '\u00f7',
  '^': '^',
  mod: 'mod',
  logbase: 'log\u01b7',
  root: '\u02b8\u221a',
};

const BINARY_OPS = new Set(['+', '-', '*', '/', '^', 'mod', 'logbase', 'root']);

function prettyExpression(parts) {
  return parts
    .map((part) => EXPR_SYMBOL[part] || part)
    .join(' ');
}

/**
 * Apply one binary operation with 32-digit Decimal arithmetic.
 * Returns a Decimal.
 */
export function applyBinary(a, op, b) {
  const left = toDecimal(a);
  const right = toDecimal(b);
  let result;
  switch (op) {
    case '+':
      result = left.plus(right);
      break;
    case '-':
      result = left.minus(right);
      break;
    case '*':
      result = left.times(right);
      break;
    case '/':
      if (right.isZero()) throw new CalcError('Cannot divide by zero');
      result = left.div(right);
      break;
    case '^':
      if (left.isNegative() && !right.isInteger()) throw new CalcError('Invalid input');
      result = left.pow(right);
      break;
    case 'mod':
      if (right.isZero()) throw new CalcError('Cannot divide by zero');
      result = left.mod(right);
      break;
    case 'logbase':
      if (left.lte(0) || left.eq(1) || right.lte(0)) throw new CalcError('Invalid input');
      result = right.log(left);
      break;
    case 'root': {
      if (right.isZero()) throw new CalcError('Invalid input');
      if (left.isNegative()) {
        if (!right.isInteger() || !right.abs().mod(2).eq(1)) {
          throw new CalcError('Invalid input');
        }
        result = left.neg().pow(new D(1).div(right)).neg();
      } else {
        result = left.pow(new D(1).div(right));
      }
      break;
    }
    default:
      throw new CalcError('Invalid input');
  }
  checkFinite(result);
  return cleanResult(result);
}

/* ------------------------------------------------------------------ */
/* Unary functions                                                     */
/* ------------------------------------------------------------------ */

const PI = D.acos(-1);
const E = new D(1).exp();

export const ANGLES = ['DEG', 'RAD', 'GRAD'];

function toRadians(value, unit) {
  const x = toDecimal(value);
  if (unit === 'DEG') return x.times(PI).div(180);
  if (unit === 'GRAD') return x.times(PI).div(200);
  return x;
}

function fromRadians(value, unit) {
  if (unit === 'DEG') return value.times(180).div(PI);
  if (unit === 'GRAD') return value.times(200).div(PI);
  return value;
}

function snapTrig(value) {
  // sin(30 deg) is not exactly representable in binary floating point.
  for (const target of ['0', '0.5', '-0.5', '1', '-1']) {
    if (value.minus(target).abs().lt('1e-28')) return new D(target);
  }
  return value;
}

function factorialDecimal(value) {
  const number = toDecimal(value);
  if (!number.isFinite() || !number.isInteger() || number.isNegative()) {
    throw new CalcError('Invalid input');
  }
  if (number.gt(170)) throw new CalcError('Overflow');
  let out = new D(1);
  for (let i = 2; i <= number.toNumber(); i += 1) out = out.times(i);
  return out;
}

/** Factorial with 32-digit Decimal precision. */
export function factorial(value) {
  return factorialDecimal(value);
}

/* ------------------------------------------------------------------ */
/* Safe expression parser (for pasted expressions)                     */
/* ------------------------------------------------------------------ */

const FUNCTIONS = new Set([
  'sin', 'cos', 'tan',
  'asin', 'acos', 'atan',
  'sinh', 'cosh', 'tanh',
  'asinh', 'acosh', 'atanh',
  'sqrt', 'cbrt', 'abs', 'ln', 'log', 'exp',
  'floor', 'ceil', 'round',
]);

const WORD_OPS = new Set(['mod', 'root', 'logbase']);
const CONSTANTS = new Set(['pi', 'e']);

function tokenize(source) {
  if (typeof source !== 'string') throw new CalcError('Invalid input');
  const text = source
    .replace(/\u00d7/g, '*')
    .replace(/\u00f7/g, '/')
    .replace(/\u2212/g, '-')
    .replace(/\u03c0/g, 'pi');
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      let dots = 0;
      while (j < text.length && /[0-9.]/.test(text[j])) {
        if (text[j] === '.') dots += 1;
        j += 1;
      }
      if (dots > 1) throw new CalcError('Invalid number');
      let raw = text.slice(i, j);
      if (text[j] === 'e' || text[j] === 'E') {
        let k = j + 1;
        if (text[k] === '+' || text[k] === '-') k += 1;
        if (/[0-9]/.test(text[k] || '')) {
          j = k;
          while (j < text.length && /[0-9]/.test(text[j])) j += 1;
          raw = text.slice(i, j);
        }
      }
      const value = new D(raw);
      if (!value.isFinite()) throw new CalcError('Invalid number');
      tokens.push({ type: 'number', value: raw });
      i = j;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i;
      while (j < text.length && /[a-zA-Z0-9_]/.test(text[j])) j += 1;
      tokens.push({ type: 'name', value: text.slice(i, j).toLowerCase() });
      i = j;
      continue;
    }
    if ('+-*/^!(),'.includes(ch)) {
      tokens.push({ type: 'symbol', value: ch });
      i += 1;
      continue;
    }
    throw new CalcError(`Unexpected "${ch}"`);
  }
  return tokens;
}

function applyNamedFunction(name, arg, angle) {
  const x = toDecimal(arg);
  let result;
  switch (name) {
    case 'sin':
      result = snapTrig(toRadians(x, angle).sin());
      break;
    case 'cos':
      result = snapTrig(toRadians(x, angle).cos());
      break;
    case 'tan': {
      const rad = toRadians(x, angle);
      if (rad.cos().abs().lt('1e-28')) throw new CalcError('Invalid input');
      result = snapTrig(rad.tan());
      break;
    }
    case 'asin':
      if (x.abs().gt(1)) throw new CalcError('Invalid input');
      result = snapTrig(fromRadians(x.asin(), angle));
      break;
    case 'acos':
      if (x.abs().gt(1)) throw new CalcError('Invalid input');
      result = snapTrig(fromRadians(x.acos(), angle));
      break;
    case 'atan':
      result = snapTrig(fromRadians(x.atan(), angle));
      break;
    case 'sinh':
      result = x.sinh();
      break;
    case 'cosh':
      result = x.cosh();
      break;
    case 'tanh':
      result = x.tanh();
      break;
    case 'asinh':
      result = x.asinh();
      break;
    case 'acosh':
      if (x.lt(1)) throw new CalcError('Invalid input');
      result = x.acosh();
      break;
    case 'atanh':
      if (x.abs().gte(1)) throw new CalcError('Invalid input');
      result = x.atanh();
      break;
    case 'sqrt':
      if (x.isNegative()) throw new CalcError('Invalid input');
      result = x.sqrt();
      break;
    case 'cbrt':
      result = x.cbrt();
      break;
    case 'abs':
      result = x.abs();
      break;
    case 'ln':
      if (x.lte(0)) throw new CalcError('Invalid input');
      result = x.ln();
      break;
    case 'log':
      if (x.lte(0)) throw new CalcError('Invalid input');
      result = x.log(10);
      break;
    case 'exp':
      result = x.exp();
      break;
    case 'floor':
      result = x.floor();
      break;
    case 'ceil':
      result = x.ceil();
      break;
    case 'round':
      result = x.round();
      break;
    default:
      throw new CalcError(`Unknown function "${name}"`);
  }
  return checkFinite(result);
}

/**
 * Parse and evaluate a full expression without eval().
 * Supported: + - * / ^ mod, parentheses, unary minus, pi/e, the usual
 * scientific functions, and postfix factorial. Trigonometry uses `angle`.
 *
 * Returns { value: Number, text: String } where text has up to 32
 * significant digits. Throws CalcError on invalid input.
 */
export function evaluateExpression(source, { angle = 'DEG' } = {}) {
  try {
    const result = evaluateToDecimal(source, angle);
    return { value: result.toNumber(), text: formatNumber(result) };
  } catch (error) {
    if (error instanceof CalcError) throw error;
    throw new CalcError(error && error.message ? error.message : 'Invalid input');
  }
}

function evaluateToDecimal(source, angle = 'DEG') {
  const tokens = tokenize(source);
  if (!tokens.length) throw new CalcError('Enter an expression');
  let index = 0;

  const peek = () => tokens[index];
  const take = () => tokens[index++];
  const isSymbol = (value) => {
    const token = peek();
    return token && token.type === 'symbol' && token.value === value;
  };
  const isName = (value) => {
    const token = peek();
    return token && token.type === 'name' && token.value === value;
  };
  const matchSymbol = (value) => {
    if (isSymbol(value)) {
      index += 1;
      return true;
    }
    return false;
  };
  const expectSymbol = (value) => {
    if (!matchSymbol(value)) throw new CalcError(`Expected "${value}"`);
  };

  function parseNumber() {
    const token = take();
    if (!token || token.type !== 'number') throw new CalcError('Invalid input');
    return new D(token.value);
  }

  function parsePrimary() {
    const token = peek();
    if (!token) throw new CalcError('Incomplete expression');
    if (matchSymbol('(')) {
      const value = parseExpression();
      expectSymbol(')');
      return value;
    }
    if (token.type === 'number') return parseNumber();
    if (token.type === 'name') {
      const name = take().value;
      if (name === 'pi') return new D(PI);
      if (name === 'e') return new D(E);
      if (!FUNCTIONS.has(name)) {
        if (WORD_OPS.has(name)) throw new CalcError('Invalid input');
        throw new CalcError(`Unknown function "${name}"`);
      }
      if (!isSymbol('(')) throw new CalcError(`Use ${name}(...)`);
      expectSymbol('(');
      const argument = parseExpression();
      expectSymbol(')');
      return applyNamedFunction(name, argument, angle);
    }
    throw new CalcError('Invalid input');
  }

  function parsePostfix() {
    let value = parsePrimary();
    while (matchSymbol('!')) value = factorialDecimal(value);
    return value;
  }

  function parsePower() {
    let value = parsePostfix();
    while (true) {
      if (matchSymbol('^')) {
        value = applyBinary(value, '^', parseUnary());
      } else if (isName('root') || isName('logbase')) {
        const op = take().value;
        value = applyBinary(value, op, parseUnary());
      } else {
        break;
      }
    }
    return value;
  }

  function parseUnary() {
    if (matchSymbol('+')) return parseUnary();
    if (matchSymbol('-')) return parseUnary().neg();
    return parsePower();
  }

  function parseMulDiv() {
    let value = parseUnary();
    while (true) {
      if (matchSymbol('*')) {
        value = applyBinary(value, '*', parseUnary());
      } else if (matchSymbol('/')) {
        value = applyBinary(value, '/', parseUnary());
      } else if (isName('mod')) {
        take();
        value = applyBinary(value, 'mod', parseUnary());
      } else {
        const next = peek();
        const implicit =
          next &&
          (next.type === 'number' ||
            (next.type === 'name' && !WORD_OPS.has(next.value)) ||
            (next.type === 'symbol' && next.value === '('));
        if (!implicit) break;
        value = applyBinary(value, '*', parseUnary());
      }
    }
    return value;
  }

  function parseExpression() {
    let value = parseMulDiv();
    while (true) {
      if (matchSymbol('+')) value = applyBinary(value, '+', parseMulDiv());
      else if (matchSymbol('-')) value = applyBinary(value, '-', parseMulDiv());
      else break;
    }
    return value;
  }

  const result = parseExpression();
  if (index < tokens.length) {
    throw new CalcError(`Unexpected "${tokens[index].value}"`);
  }
  checkFinite(result);
  return cleanResult(result);
}

/* ------------------------------------------------------------------ */
/* Standard / scientific calculator                                    */
/* ------------------------------------------------------------------ */

export class BasicCalculator {
  constructor({ scientific = false, angle = 'DEG' } = {}) {
    this.scientific = scientific;
    this.angle = angle;
    this.reset();
  }

  reset() {
    this.stack = [];
    this.tokens = [];
    this.openParens = 0;
    this.acc = null;
    this.op = null;
    this.entry = '0';
    this.typing = false;
    this.justOp = false;
    this.lastOp = null;
    this.lastOperand = null;
    this.answer = null;
    this.lastCalculation = null;
    this.inv = false;
    this.hyp = false;
    this.fe = false;
    this.error = null;
  }

  get decimalValue() {
    try {
      const number = new D(this.entry || '0');
      return number.isNaN() ? new D(0) : number;
    } catch {
      return new D(0);
    }
  }

  get value() {
    const number = this.decimalValue;
    return number.isFinite() ? number.toNumber() : 0;
  }

  get displayValue() {
    return formatTypedEntry(this.entry);
  }

  get formattedValue() {
    if (!this.typing && this.fe) {
      const number = this.decimalValue;
      if (number.isFinite() && !number.isZero()) {
        const [mantissa, exponent] = number.toExponential(31).split('e');
        const exp = Number(exponent);
        return `${trimMantissa(mantissa)}e${exp >= 0 ? '+' : ''}${exp}`;
      }
    }
    return this.typing ? formatTypedEntry(this.entry) : formatNumber(this.decimalValue);
  }

  get expressionText() {
    if (this.scientific) {
      if (this.lastCalculation && !this.typing && this.tokens.length === 0) {
        return this.lastCalculation.expression;
      }
      return this.scientificExpression();
    }
    let out = '';
    for (const level of this.stack) {
      if (level.acc !== null && level.op !== null) {
        out += `${formatNumber(level.acc)} ${OPERATOR_SYMBOL[level.op]} `;
      }
      out += '(';
    }
    if (this.op !== null && this.acc !== null) {
      out += `${formatNumber(this.acc)} ${OPERATOR_SYMBOL[this.op]}`;
      if (!this.justOp) out += ' ' + this.formattedValue;
    } else if (
      this.lastCalculation &&
      this.op === null &&
      this.answer !== null &&
      this.value === this.answer
    ) {
      out += this.lastCalculation.expression;
    }
    return out.trim();
  }

  scientificExpression() {
    if (this.tokens.length === 0 && !this.lastCalculation) return '';
    const parts = [...this.tokens];
    if (this.typing || this.entry !== '0' || parts.length === 0) parts.push(this.entry);
    if (parts.length === 1 && parts[0] === '0') return '';
    return prettyExpression(parts);
  }

  /* ---- key presses ---- */

  pressDigit(digit) {
    this.error = null;
    this.lastCalculation = null;
    if (!/^[0-9]$/.test(digit)) return;
    if (!this.typing) {
      this.entry = digit;
      this.typing = true;
      this.justOp = false;
      this.lastOp = null;
      this.lastOperand = null;
      return;
    }
    const digits = this.entry.replace(/[-.]/g, '').replace(/e.*/i, '');
    if (digits.length >= MAX_SIG) return;
    if (this.entry === '0') this.entry = digit;
    else this.entry += digit;
  }

  pressDot() {
    this.error = null;
    this.lastCalculation = null;
    if (!this.typing) {
      this.entry = '0.';
      this.typing = true;
      this.justOp = false;
      this.lastOp = null;
      this.lastOperand = null;
      return;
    }
    if (this.entry.includes('.') || this.entry.includes('e')) return;
    this.entry += '.';
  }

  pressExp() {
    if (!this.scientific) return;
    this.error = null;
    this.lastCalculation = null;
    this.justOp = false;
    if (this.typing && !this.entry.includes('e')) {
      this.entry += 'e';
    } else {
      this.entry = '1e';
      this.typing = true;
    }
  }

  backspace() {
    this.error = null;
    this.lastCalculation = null;
    if (this.typing) {
      let body = this.entry.slice(0, -1);
      if (body === '' || body === '-') {
        this.entry = '0';
        this.typing = false;
      } else {
        this.entry = body;
      }
      return;
    }
    if (this.scientific && this.tokens.length) {
      const removed = this.tokens.pop();
      if (removed === '(') this.openParens = Math.max(0, this.openParens - 1);
      if (removed === ')') this.openParens += 1;
      this.justOp = BINARY_OPS.has(this.tokens[this.tokens.length - 1]);
      this.entry = '0';
    }
  }

  clearEntry() {
    this.error = null;
    this.lastCalculation = null;
    this.entry = '0';
    this.typing = false;
    this.justOp = false;
  }

  clear() {
    const { scientific, angle, inv, hyp, fe } = this;
    this.reset();
    this.scientific = scientific;
    this.angle = angle;
    this.inv = inv;
    this.hyp = hyp;
    this.fe = fe;
  }

  negate() {
    this.error = null;
    this.lastCalculation = null;
    if (this.entry === '0') return;
    if (this.entry.startsWith('-')) {
      this.entry = this.entry.slice(1);
    } else {
      this.entry = '-' + this.entry;
    }
    if (!this.typing) this.entry = rawNumber(this.entry);
    this.justOp = false;
  }

  setOperator(op) {
    if (this.scientific) {
      this.setScientificOperator(op);
      return;
    }
    this.error = null;
    this.lastCalculation = null;
    if (this.justOp) {
      this.op = op;
      return;
    }
    const value = this.decimalValue;
    if (this.op !== null && this.acc !== null) {
      this.acc = applyBinary(this.acc, this.op, value);
    } else {
      this.acc = value;
    }
    this.op = op;
    this.entry = rawNumber(this.acc);
    this.typing = false;
    this.justOp = true;
    this.lastOp = null;
    this.lastOperand = null;
  }

  setScientificOperator(op) {
    this.error = null;
    this.lastCalculation = null;
    if (this.justOp) {
      if (op === '-') {
        this.entry = '-';
        this.typing = true;
        this.justOp = false;
        return;
      }
      const last = this.tokens[this.tokens.length - 1];
      if (BINARY_OPS.has(last)) this.tokens[this.tokens.length - 1] = op;
      else this.tokens.push(op);
      return;
    }
    if (this.typing || this.entry !== '0' || this.tokens.length === 0) {
      this.tokens.push(rawNumber(this.decimalValue));
    }
    this.tokens.push(op);
    this.entry = '0';
    this.typing = false;
    this.justOp = true;
    this.lastOp = null;
    this.lastOperand = null;
  }

  equals() {
    if (this.scientific) return this.equalsScientific();
    this.error = null;
    this.lastCalculation = null;
    if (this.entry === '-' || /e$/i.test(this.entry)) throw new CalcError('Incomplete expression');
    const value = this.decimalValue;
    let result;
    let usedOp = null;
    let usedOperand = null;
    let label = '';

    if (this.op !== null && this.acc !== null) {
      result = applyBinary(this.acc, this.op, value);
      usedOp = this.op;
      usedOperand = value;
      label = `${formatNumber(this.acc)} ${OPERATOR_SYMBOL[this.op]} ${formatNumber(value)} =`;
    } else if (this.op === null && this.lastOp !== null && !this.typing) {
      result = applyBinary(value, this.lastOp, this.lastOperand);
      usedOp = this.lastOp;
      usedOperand = this.lastOperand;
      label = `${formatNumber(value)} ${OPERATOR_SYMBOL[this.lastOp]} ${formatNumber(this.lastOperand)} =`;
    } else {
      result = value;
      label = `${formatNumber(value)} =`;
    }

    this.entry = rawNumber(result);
    this.typing = false;
    this.acc = null;
    this.op = null;
    this.justOp = false;
    this.answer = result.toNumber();
    this.lastOp = usedOp;
    this.lastOperand = usedOperand;
    this.stack = [];
    if (usedOp !== null || label !== '0 =') {
      this.lastCalculation = {
        expression: label,
        result: formatNumber(result),
      };
    }
    return this.answer;
  }

  equalsScientific() {
    this.error = null;
    this.lastCalculation = null;
    if (this.tokens.length === 0) {
      if (this.entry === '-' || /e$/i.test(this.entry)) throw new CalcError('Incomplete expression');
      const result = checkFinite(this.decimalValue);
      this.entry = rawNumber(result);
      this.typing = false;
      this.answer = result.toNumber();
      if (this.entry !== '0' || this.formattedValue !== '0') {
        this.lastCalculation = {
          expression: `${formatNumber(result)} =`,
          result: formatNumber(result),
        };
      }
      return this.answer;
    }
    if (this.openParens !== 0) throw new CalcError('Close the parentheses');
    const parts = [...this.tokens];
    if (this.typing || this.entry !== '0') {
      if (this.entry === '-' || /e$/i.test(this.entry)) throw new CalcError('Incomplete expression');
      parts.push(rawNumber(this.decimalValue));
    }
    const last = parts[parts.length - 1];
    if (BINARY_OPS.has(last) || last === '(') throw new CalcError('Incomplete expression');
    const expression = parts.join(' ');
    let result;
    try {
      result = evaluateToDecimal(expression, this.angle);
    } catch (error) {
      if (error instanceof CalcError) throw error;
      throw new CalcError(error && error.message ? error.message : 'Invalid input');
    }
    this.entry = rawNumber(result);
    this.typing = false;
    this.justOp = false;
    this.answer = result.toNumber();
    this.lastCalculation = {
      expression: `${prettyExpression(parts)} =`,
      result: formatNumber(result),
    };
    this.tokens = [];
    this.openParens = 0;
    this.lastOp = null;
    this.lastOperand = null;
    return this.answer;
  }

  percent() {
    this.error = null;
    this.lastCalculation = null;
    const value = this.decimalValue;
    let result;
    if (this.scientific) {
      result = value.div(100);
      const last = this.tokens[this.tokens.length - 1];
      if ((last === '+' || last === '-') && this.tokens.length >= 2) {
        const previous = this.tokens[this.tokens.length - 2];
        if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(previous)) {
          result = new D(previous).times(value).div(100);
        }
      }
    } else if ((this.op === '+' || this.op === '-') && this.acc !== null) {
      result = this.acc.times(value).div(100);
    } else {
      result = value.div(100);
    }
    this.entry = rawNumber(result);
    this.typing = false;
    this.justOp = false;
    this.lastOp = null;
    this.lastOperand = null;
  }

  applyFunction(name) {
    this.error = null;
    this.lastCalculation = null;
    const x = this.decimalValue;
    let result;
    switch (name) {
      case 'sqr':
        result = x.times(x);
        break;
      case 'cube':
        result = x.times(x).times(x);
        break;
      case 'sqrt':
        if (x.isNegative()) throw new CalcError('Invalid input');
        result = x.sqrt();
        break;
      case 'cbrt':
        result = x.cbrt();
        break;
      case 'inv':
        if (x.isZero()) throw new CalcError('Cannot divide by zero');
        result = new D(1).div(x);
        break;
      case 'fact':
        result = factorialDecimal(x);
        break;
      case 'abs':
        result = x.abs();
        break;
      case 'ln':
        if (x.lte(0)) throw new CalcError('Invalid input');
        result = x.ln();
        break;
      case 'log':
        if (x.lte(0)) throw new CalcError('Invalid input');
        result = x.log(10);
        break;
      case 'exp':
        result = x.exp();
        break;
      case 'pow10':
        result = new D(10).pow(x);
        break;
      case 'floor':
        result = x.floor();
        break;
      case 'ceil':
        result = x.ceil();
        break;
      default:
        throw new CalcError('Invalid input');
    }
    checkFinite(result);
    this.entry = rawNumber(result);
    this.typing = false;
    this.justOp = false;
    this.lastOp = null;
    this.lastOperand = null;
  }

  trig(kind) {
    this.error = null;
    this.lastCalculation = null;
    const x = this.decimalValue;
    const { inv, hyp, angle } = this;
    let result;

    if (!inv && !hyp) {
      if (kind === 'tan') {
        const rad = toRadians(x, angle);
        if (rad.cos().abs().lt('1e-28')) throw new CalcError('Invalid input');
        result = snapTrig(rad.tan());
      } else if (kind === 'sin') {
        result = snapTrig(toRadians(x, angle).sin());
      } else {
        result = snapTrig(toRadians(x, angle).cos());
      }
    } else if (!inv && hyp) {
      result = x[kind + 'h']();
    } else if (inv && hyp) {
      if (kind === 'tan' && x.abs().gte(1)) throw new CalcError('Invalid input');
      if (kind === 'cos' && x.lt(1)) throw new CalcError('Invalid input');
      result = x['a' + kind + 'h']();
    } else {
      if (kind !== 'tan' && x.abs().gt(1)) throw new CalcError('Invalid input');
      result = snapTrig(fromRadians(x['a' + kind](), angle));
    }

    checkFinite(result);
    this.entry = rawNumber(result);
    this.typing = false;
    this.justOp = false;
    this.lastOp = null;
    this.lastOperand = null;
  }

  setAnswer(value) {
    this.lastCalculation = null;
    const special = value === Math.PI ? PI : value === Math.E ? E : value;
    this.entry = rawNumber(special);
    this.typing = false;
    this.justOp = false;
    this.lastOp = null;
    this.lastOperand = null;
  }

  openParen() {
    if (!this.scientific) return;
    this.error = null;
    this.lastCalculation = null;
    if (this.typing || this.entry !== '0') {
      this.tokens.push(rawNumber(this.decimalValue));
      this.tokens.push('*');
    } else if (this.tokens[this.tokens.length - 1] === ')') {
      this.tokens.push('*');
    }
    this.tokens.push('(');
    this.openParens += 1;
    this.acc = null;
    this.op = null;
    this.entry = '0';
    this.typing = false;
    this.justOp = false;
    this.lastOp = null;
    this.lastOperand = null;
  }

  closeParen() {
    if (!this.scientific || this.openParens === 0) return;
    this.error = null;
    this.lastCalculation = null;
    if (this.typing || this.entry !== '0') {
      this.tokens.push(rawNumber(this.decimalValue));
    } else if (BINARY_OPS.has(this.tokens[this.tokens.length - 1])) {
      this.tokens.push('0');
    }
    this.tokens.push(')');
    this.openParens -= 1;
    this.entry = '0';
    this.typing = false;
    this.justOp = false;
  }

  toggleAngle() {
    const index = ANGLES.indexOf(this.angle);
    this.angle = ANGLES[(index + 1) % ANGLES.length];
  }
}

/* ------------------------------------------------------------------ */
/* Programmer calculator                                               */
/* ------------------------------------------------------------------ */

export const WORD_SIZES = [
  { id: 64, label: 'QWORD' },
  { id: 32, label: 'DWORD' },
  { id: 16, label: 'WORD' },
  { id: 8, label: 'BYTE' },
];

export const BASE_INFO = [
  { base: 16, label: 'HEX' },
  { base: 10, label: 'DEC' },
  { base: 8, label: 'OCT' },
  { base: 2, label: 'BIN' },
];

const PROG_SYMBOL = {
  '+': '+',
  '-': '\u2212',
  '*': '\u00d7',
  '/': '\u00f7',
  mod: 'mod',
  and: 'AND',
  or: 'OR',
  xor: 'XOR',
  nand: 'NAND',
  nor: 'NOR',
  not: 'NOT',
  lsh: 'LSH',
  rsh: 'RSH',
};

export class ProgrammerCalculator {
  constructor() {
    this.word = 64;
    this.base = 10;
    this.reset();
  }

  reset() {
    this.raw = 0n;
    this.acc = null;
    this.op = null;
    this.typing = false;
    this.justOp = false;
    this.lastOp = null;
    this.lastOperand = null;
    this.error = null;
    this.lastCalculation = null;
  }

  get mask() {
    return (1n << BigInt(this.word)) - 1n;
  }

  get signBit() {
    return 1n << BigInt(this.word - 1);
  }

  get signed() {
    return this.raw & this.signBit ? this.raw - (1n << BigInt(this.word)) : this.raw;
  }

  toSigned(value) {
    const masked = value & this.mask;
    return masked & this.signBit ? masked - (1n << BigInt(this.word)) : masked;
  }

  toRaw(value) {
    return ((value % (1n << BigInt(this.word))) + (1n << BigInt(this.word))) & this.mask;
  }

  formatValue(raw, base = this.base) {
    if (base === 10) return groupDigits(this.toSigned(raw).toString());
    const digits = (raw & this.mask).toString(base).toUpperCase();
    if (base === 2 || base === 16) return groupEvery(digits, 4);
    return groupEvery(digits, 3);
  }

  formatIn(base) {
    return this.formatValue(this.raw, base);
  }

  get displayValue() {
    return this.formatIn(this.base);
  }

  setBase(base) {
    this.base = base;
  }

  setWord(word) {
    this.word = word;
    this.raw = this.raw & this.mask;
    if (this.acc !== null) this.acc = this.acc & this.mask;
  }

  pressDigit(char) {
    this.error = null;
    this.lastCalculation = null;
    const digit = Number.parseInt(char, this.base);
    if (!Number.isInteger(digit) || digit < 0 || digit >= this.base) return;
    if (!this.typing) {
      this.raw = 0n;
      this.typing = true;
      this.justOp = false;
      this.lastOp = null;
      this.lastOperand = null;
    }
    this.raw = (this.raw * BigInt(this.base) + BigInt(digit)) & this.mask;
    this.justOp = false;
  }

  backspace() {
    this.error = null;
    this.lastCalculation = null;
    if (!this.typing) return;
    this.raw = this.raw / BigInt(this.base);
  }

  clearEntry() {
    this.error = null;
    this.lastCalculation = null;
    this.raw = 0n;
    this.typing = false;
    this.justOp = false;
  }

  clear() {
    this.reset();
  }

  negate() {
    this.error = null;
    this.lastCalculation = null;
    this.raw = this.toRaw(-this.signed);
    this.typing = false;
    this.justOp = false;
  }

  setOperator(op) {
    this.error = null;
    this.lastCalculation = null;
    if (this.justOp) {
      this.op = op;
      return;
    }
    const value = this.raw;
    if (this.op !== null && this.acc !== null) {
      this.acc = this.compute(this.acc, this.op, value);
    } else {
      this.acc = value;
    }
    this.op = op;
    this.raw = this.acc;
    this.typing = false;
    this.justOp = true;
    this.lastOp = null;
    this.lastOperand = null;
  }

  equals() {
    this.error = null;
    const value = this.raw;
    let result;
    let usedOp = null;
    let usedOperand = null;
    let label = '';

    if (this.op !== null && this.acc !== null) {
      label = `${this.formatValue(this.acc)} ${PROG_SYMBOL[this.op] || this.op} ${this.formatValue(value)} =`;
      result = this.compute(this.acc, this.op, value);
      usedOp = this.op;
      usedOperand = value;
    } else if (this.op === null && this.lastOp !== null && !this.typing) {
      label = `${this.formatValue(value)} ${PROG_SYMBOL[this.lastOp] || this.lastOp} ${this.formatValue(this.lastOperand)} =`;
      result = this.compute(value, this.lastOp, this.lastOperand);
      usedOp = this.lastOp;
      usedOperand = this.lastOperand;
    } else {
      result = value;
    }

    this.raw = result;
    this.typing = false;
    this.acc = null;
    this.op = null;
    this.justOp = false;
    this.lastOp = usedOp;
    this.lastOperand = usedOperand;
    this.lastCalculation = usedOp
      ? { expression: label, result: this.formatIn(this.base) }
      : null;
    return this.signed;
  }

  compute(left, op, right) {
    const mask = this.mask;
    const a = left & mask;
    const b = right & mask;
    let result;
    switch (op) {
      case '+':
        result = a + b;
        break;
      case '-':
        result = a - b;
        break;
      case '*':
        result = a * b;
        break;
      case '/':
        if (this.toSigned(b) === 0n) throw new CalcError('Cannot divide by zero');
        result = this.toSigned(a) / this.toSigned(b);
        break;
      case 'mod':
        if (this.toSigned(b) === 0n) throw new CalcError('Cannot divide by zero');
        result = this.toSigned(a) % this.toSigned(b);
        break;
      case 'and':
        result = a & b;
        break;
      case 'or':
        result = a | b;
        break;
      case 'xor':
        result = a ^ b;
        break;
      case 'nand':
        result = ~(a & b);
        break;
      case 'nor':
        result = ~(a | b);
        break;
      case 'not':
        result = ~a;
        break;
      case 'lsh':
      case 'rsh': {
        const amount = Number(b);
        if (amount < 0 || amount >= this.word) throw new CalcError('Invalid input');
        if (op === 'lsh') result = a << BigInt(amount);
        else result = this.toSigned(a) >> BigInt(amount);
        break;
      }
      default:
        throw new CalcError('Invalid input');
    }
    return this.toRaw(result);
  }

  unary(op) {
    this.error = null;
    this.lastCalculation = null;
    const value = this.raw;
    if (op === 'not') {
      this.raw = this.toRaw(~value);
    } else {
      throw new CalcError('Invalid input');
    }
    this.typing = false;
    this.justOp = false;
    this.lastOp = null;
    this.lastOperand = null;
  }

  toggleBit(bit) {
    if (bit < 0 || bit >= this.word) return;
    this.error = null;
    this.lastCalculation = null;
    this.raw ^= 1n << BigInt(bit);
    this.typing = false;
    this.justOp = false;
  }

  setValue(value) {
    this.error = null;
    this.lastCalculation = null;
    const big = BigInt(Math.trunc(value));
    this.raw = this.toRaw(big);
    this.typing = false;
    this.justOp = false;
  }

  get bits() {
    const list = [];
    for (let i = this.word - 1; i >= 0; i -= 1) {
      list.push({ index: i, value: Boolean((this.raw >> BigInt(i)) & 1n) });
    }
    return list;
  }
}
