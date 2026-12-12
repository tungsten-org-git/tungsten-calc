// calc.js — calculation engine. No DOM code here.
// All UI code lives in app.js.

export class CalcError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CalcError';
  }
}

/* ------------------------------------------------------------------ */
/* Number formatting                                                   */
/* ------------------------------------------------------------------ */

const MAX_SIG = 16;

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

function expandExponential(str) {
  const m = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/i.exec(str);
  if (!m) return str;
  const sign = m[1];
  const whole = m[2];
  const frac = m[3] || '';
  const exp = Number(m[4]);
  let digits = whole + frac;
  let point = whole.length + exp;
  if (point <= 0) {
    digits = '0'.repeat(1 - point) + digits;
    point = 1;
  }
  if (point >= digits.length) {
    digits += '0'.repeat(point - digits.length);
    return sign + digits;
  }
  const out = digits.slice(0, point) + '.' + digits.slice(point);
  return sign + out;
}

/**
 * Format a number for display: up to 16 significant digits, thousands
 * separators, exponential form for very large or very small values.
 */
export function formatNumber(value, sig = MAX_SIG) {
  if (typeof value === 'bigint') return groupDigits(value.toString());
  if (Number.isNaN(value)) return 'Invalid input';
  if (!Number.isFinite(value)) return value > 0 ? 'Overflow' : '-Overflow';
  if (value === 0) return '0';

  const rounded = Number(value.toPrecision(sig));
  if (rounded === 0) return '0';
  const abs = Math.abs(rounded);

  if (abs >= 1e16 || abs < 1e-9) {
    let [mantissa, exponent] = rounded.toExponential().split('e');
    const exp = Number(exponent);
    return `${trimMantissa(mantissa)}e${exp >= 0 ? '+' : ''}${exp}`;
  }

  let str = expandExponential(String(rounded));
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

function rawNumber(value) {
  if (!Number.isFinite(value)) throw new CalcError('Overflow');
  return String(value);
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

export function applyBinary(a, op, b) {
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
      if (b === 0) throw new CalcError('Cannot divide by zero');
      result = a / b;
      break;
    case '^':
      if (a < 0 && !Number.isInteger(b)) throw new CalcError('Invalid input');
      result = Math.pow(a, b);
      break;
    case 'mod':
      if (b === 0) throw new CalcError('Cannot divide by zero');
      result = a % b;
      break;
    case 'logbase':
      if (a <= 0 || a === 1 || b <= 0) throw new CalcError('Invalid input');
      result = Math.log(b) / Math.log(a);
      break;
    case 'root': {
      if (b === 0) throw new CalcError('Invalid input');
      if (a < 0) {
        if (!Number.isInteger(b) || Math.abs(b % 2) !== 1) {
          throw new CalcError('Invalid input');
        }
        result = -Math.pow(-a, 1 / b);
      } else {
        result = Math.pow(a, 1 / b);
      }
      break;
    }
    default:
      throw new CalcError('Invalid input');
  }
  if (Number.isNaN(result)) throw new CalcError('Invalid input');
  if (!Number.isFinite(result)) throw new CalcError('Overflow');
  return result;
}

/* ------------------------------------------------------------------ */
/* Unary functions                                                     */
/* ------------------------------------------------------------------ */

const DEG = Math.PI / 180;

function toRadians(value, unit) {
  if (unit === 'DEG') return value * DEG;
  if (unit === 'GRAD') return value * (Math.PI / 200);
  return value;
}

function fromRadians(value, unit) {
  if (unit === 'DEG') return value / DEG;
  if (unit === 'GRAD') return value / (Math.PI / 200);
  return value;
}

function snapTrig(value) {
  // sin(30 deg) is 0.49999999999999994 in a double; show the exact value.
  if (!Number.isFinite(value)) return value;
  for (const target of [0, 0.5, -0.5, 1, -1]) {
    if (Math.abs(value - target) < 1e-15) return target;
  }
  return value;
}

export function factorial(value) {
  if (!Number.isInteger(value) || value < 0) throw new CalcError('Invalid input');
  if (value > 170) throw new CalcError('Overflow');
  let out = 1;
  for (let i = 2; i <= value; i += 1) out *= i;
  return out;
}

/* ------------------------------------------------------------------ */
/* Standard / scientific calculator                                    */
/* ------------------------------------------------------------------ */

export const ANGLES = ['DEG', 'RAD', 'GRAD'];

export class BasicCalculator {
  constructor({ scientific = false, angle = 'DEG' } = {}) {
    this.scientific = scientific;
    this.angle = angle;
    this.reset();
  }

  reset() {
    this.stack = [];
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
    this.error = null;
  }

  get value() {
    const n = Number.parseFloat(this.entry);
    return Number.isFinite(n) ? n : 0;
  }

  get displayValue() {
    return formatTypedEntry(this.entry);
  }

  get formattedValue() {
    return this.typing ? formatTypedEntry(this.entry) : formatNumber(this.value);
  }

  get expressionText() {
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
    } else if (this.lastCalculation && this.op === null && this.answer !== null && this.value === this.answer) {
      out += this.lastCalculation.expression;
    }
    return out.trim();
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
    if (this.entry.replace(/[-.]/g, '').replace(/e.*/i, '').length >= 16) return;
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
    if (!this.typing) return;
    let body = this.entry.slice(0, -1);
    if (body === '' || body === '-') {
      this.entry = '0';
      this.typing = false;
    } else {
      this.entry = body;
    }
  }

  clearEntry() {
    this.error = null;
    this.entry = '0';
    this.typing = false;
    this.justOp = false;
  }

  clear() {
    const { scientific, angle, inv, hyp } = this;
    this.reset();
    this.scientific = scientific;
    this.angle = angle;
    this.inv = inv;
    this.hyp = hyp;
  }

  negate() {
    this.error = null;
    if (this.entry === '0') return;
    if (this.entry.startsWith('-')) {
      this.entry = this.entry.slice(1);
    } else {
      this.entry = '-' + this.entry;
    }
    if (!this.typing) this.entry = String(Number.parseFloat(this.entry));
    this.justOp = false;
  }

  setOperator(op) {
    this.error = null;
    if (this.justOp) {
      this.op = op;
      return;
    }
    const v = this.value;
    if (this.op !== null && this.acc !== null) {
      this.acc = applyBinary(this.acc, this.op, v);
    } else {
      this.acc = v;
    }
    this.op = op;
    this.entry = rawNumber(this.acc);
    this.typing = false;
    this.justOp = true;
    this.lastOp = null;
    this.lastOperand = null;
  }

  equals() {
    this.error = null;
    const v = this.value;
    let result;
    let usedOp = null;
    let usedOperand = null;
    let label = '';

    if (this.op !== null && this.acc !== null) {
      result = applyBinary(this.acc, this.op, v);
      usedOp = this.op;
      usedOperand = v;
      label = `${formatNumber(this.acc)} ${OPERATOR_SYMBOL[this.op]} ${formatNumber(v)} =`;
    } else if (this.op === null && this.lastOp !== null && !this.typing) {
      result = applyBinary(v, this.lastOp, this.lastOperand);
      usedOp = this.lastOp;
      usedOperand = this.lastOperand;
      label = `${formatNumber(v)} ${OPERATOR_SYMBOL[this.lastOp]} ${formatNumber(this.lastOperand)} =`;
    } else {
      result = v;
      label = `${formatNumber(v)} =`;
    }

    this.entry = rawNumber(result);
    this.typing = false;
    this.acc = null;
    this.op = null;
    this.justOp = false;
    this.answer = result;
    this.lastOp = usedOp;
    this.lastOperand = usedOperand;
    this.stack = [];
    if (usedOp !== null) {
      this.lastCalculation = {
        expression: label,
        result: formatNumber(result),
      };
    } else if (label !== '0 =') {
      this.lastCalculation = {
        expression: label,
        result: formatNumber(result),
      };
    }
    return result;
  }

  percent() {
    this.error = null;
    const v = this.value;
    let out;
    if ((this.op === '+' || this.op === '-') && this.acc !== null) {
      out = (this.acc * v) / 100;
    } else {
      out = v / 100;
    }
    this.entry = rawNumber(out);
    this.typing = false;
    this.justOp = false;
    this.lastOp = null;
    this.lastOperand = null;
  }

  applyFunction(name) {
    this.error = null;
    const x = this.value;
    let result;
    switch (name) {
      case 'sqr':
        result = x * x;
        break;
      case 'cube':
        result = x * x * x;
        break;
      case 'sqrt':
        if (x < 0) throw new CalcError('Invalid input');
        result = Math.sqrt(x);
        break;
      case 'cbrt':
        result = Math.cbrt(x);
        break;
      case 'inv':
        if (x === 0) throw new CalcError('Cannot divide by zero');
        result = 1 / x;
        break;
      case 'fact':
        result = factorial(x);
        break;
      case 'abs':
        result = Math.abs(x);
        break;
      case 'ln':
        if (x <= 0) throw new CalcError('Invalid input');
        result = Math.log(x);
        break;
      case 'log':
        if (x <= 0) throw new CalcError('Invalid input');
        result = Math.log10(x);
        break;
      case 'exp':
        result = Math.exp(x);
        break;
      case 'pow10':
        result = Math.pow(10, x);
        break;
      case 'floor':
        result = Math.floor(x);
        break;
      case 'ceil':
        result = Math.ceil(x);
        break;
      default:
        throw new CalcError('Invalid input');
    }
    if (Number.isNaN(result)) throw new CalcError('Invalid input');
    if (!Number.isFinite(result)) throw new CalcError('Overflow');
    this.entry = rawNumber(result);
    this.typing = false;
    this.justOp = false;
    this.lastOp = null;
    this.lastOperand = null;
  }

  trig(kind) {
    this.error = null;
    const x = this.value;
    const { inv, hyp, angle } = this;
    const fn = kind;
    let result;

    if (!inv && !hyp) {
      if (fn === 'tan' && angle !== 'RAD') {
        const rad = toRadians(x, angle);
        if (Math.abs(Math.cos(rad)) < 1e-12) throw new CalcError('Invalid input');
      }
      result = snapTrig(Math[fn](toRadians(x, angle)));
    } else if (!inv && hyp) {
      result = Math[fn + 'h'](x);
    } else if (inv && hyp) {
      if (fn === 'tan' && Math.abs(x) >= 1) throw new CalcError('Invalid input');
      if (fn === 'cos' && x < 1) throw new CalcError('Invalid input');
      result = Math['a' + fn + 'h'](x);
    } else {
      if (fn !== 'tan' && Math.abs(x) > 1) throw new CalcError('Invalid input');
      result = fromRadians(Math['a' + fn](x), angle);
      if (angle !== 'RAD') result = snapTrig(result);
    }

    if (Number.isNaN(result)) throw new CalcError('Invalid input');
    if (!Number.isFinite(result)) throw new CalcError('Invalid input');
    this.entry = rawNumber(result);
    this.typing = false;
    this.justOp = false;
    this.lastOp = null;
    this.lastOperand = null;
  }

  setAnswer(value) {
    this.lastCalculation = null;
    this.entry = rawNumber(value);
    this.typing = false;
    this.justOp = false;
  }

  openParen() {
    if (!this.scientific) return;
    this.error = null;
    this.stack.push({
      acc: this.acc,
      op: this.op,
      justOp: this.justOp,
      lastOp: this.lastOp,
      lastOperand: this.lastOperand,
    });
    this.acc = null;
    this.op = null;
    this.entry = '0';
    this.typing = false;
    this.justOp = false;
    this.lastOp = null;
    this.lastOperand = null;
  }

  closeParen() {
    if (!this.scientific || this.stack.length === 0) return;
    this.error = null;
    const inner = this.op !== null && this.acc !== null ? applyBinary(this.acc, this.op, this.value) : this.value;
    const outer = this.stack.pop();
    this.acc = outer.acc;
    this.op = outer.op;
    this.lastOp = outer.lastOp;
    this.lastOperand = outer.lastOperand;
    this.entry = rawNumber(inner);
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
