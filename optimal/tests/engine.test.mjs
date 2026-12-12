// Small test suite for the calculation engines.
// Run with: node tests/engine.test.mjs
import assert from 'node:assert/strict';
import {
  BasicCalculator,
  ProgrammerCalculator,
  CalcError,
  formatNumber,
  formatTypedEntry,
} from '../calc.js';
import { getCategory, convertValue, ConvertError, buildMoneyUnits } from '../convert.js';
import { parseISODate, dateDifference, shiftDate, toISODate } from '../dates.js';
import { compileExpression, niceStep, GraphError } from '../graph.js';

let passed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`ok - ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`not ok - ${name}`);
    console.error(`  ${error.message}`);
  }
}

function close(actual, expected, epsilon = 1e-10) {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) < epsilon,
    `${actual} is not close to ${expected}`,
  );
}

function type(calc, text) {
  for (const char of text) {
    if (char === '.') calc.pressDot();
    else if (char === 'E') calc.pressExp();
    else calc.pressDigit(char);
  }
}

/* ------------------------------------------------------------------ */
/* Standard and scientific                                             */
/* ------------------------------------------------------------------ */

test('0.1 + 0.2 shows 0.3', () => {
  const calc = new BasicCalculator();
  type(calc, '0.1');
  calc.setOperator('+');
  type(calc, '0.2');
  calc.equals();
  assert.equal(calc.formattedValue, '0.3');
});

test('chained operations', () => {
  const calc = new BasicCalculator();
  type(calc, '5');
  calc.setOperator('+');
  type(calc, '3');
  calc.setOperator('-');
  type(calc, '2');
  calc.setOperator('*');
  type(calc, '4');
  calc.equals();
  assert.equal(calc.value, 24);
});

test('divide by zero throws a readable error', () => {
  const calc = new BasicCalculator();
  type(calc, '9');
  calc.setOperator('/');
  type(calc, '0');
  assert.throws(() => calc.equals(), CalcError);
});

test('percent uses the accumulator', () => {
  const calc = new BasicCalculator();
  type(calc, '100');
  calc.setOperator('+');
  type(calc, '10');
  calc.percent();
  calc.equals();
  close(calc.value, 110, 1e-12);
});

test('mixed percent for multiplication', () => {
  const calc = new BasicCalculator();
  type(calc, '100');
  calc.setOperator('*');
  type(calc, '10');
  calc.percent();
  calc.equals();
  close(calc.value, 10, 1e-12);
});

test('1 / 3 * 3 returns 1', () => {
  const calc = new BasicCalculator();
  type(calc, '1');
  calc.setOperator('/');
  type(calc, '3');
  calc.equals();
  calc.setOperator('*');
  type(calc, '3');
  calc.equals();
  close(calc.value, 1, 1e-12);
});

test('square root, factorial and cube', () => {
  const calc = new BasicCalculator({ scientific: true });
  calc.setAnswer(9);
  calc.applyFunction('sqrt');
  close(calc.value, 3, 1e-12);
  calc.setAnswer(5);
  calc.applyFunction('fact');
  close(calc.value, 120, 1e-12);
  calc.setAnswer(3);
  calc.applyFunction('cube');
  close(calc.value, 27, 1e-12);
});

test('degrees, inverse and hyperbolic trig', () => {
  const calc = new BasicCalculator({ scientific: true });
  type(calc, '30');
  calc.trig('sin');
  close(calc.value, 0.5, 1e-12);

  calc.clear();
  calc.inv = true;
  type(calc, '0.5');
  calc.trig('sin');
  close(calc.value, 30, 1e-12);

  calc.clear();
  calc.inv = false;
  calc.hyp = true;
  type(calc, '0');
  calc.trig('sin');
  close(calc.value, 0, 1e-12);
});

test('common trig values show without float noise', () => {
  const calc = new BasicCalculator({ scientific: true });
  type(calc, '30');
  calc.trig('sin');
  assert.equal(calc.formattedValue, '0.5');
  calc.clear();
  type(calc, '60');
  calc.trig('cos');
  assert.equal(calc.formattedValue, '0.5');
  calc.clear();
  type(calc, '45');
  calc.trig('tan');
  assert.equal(calc.formattedValue, '1');
});

test('clear keeps scientific toggles', () => {
  const calc = new BasicCalculator({ scientific: true });
  calc.inv = true;
  calc.angle = 'RAD';
  calc.clear();
  assert.equal(calc.inv, true);
  assert.equal(calc.angle, 'RAD');
});

test('tangent at 90 degrees is rejected', () => {
  const calc = new BasicCalculator({ scientific: true });
  type(calc, '90');
  assert.throws(() => calc.trig('tan'), CalcError);
});

test('domain errors are reported', () => {
  const calc = new BasicCalculator({ scientific: true });
  calc.setAnswer(0);
  assert.throws(() => calc.applyFunction('ln'), CalcError);
  calc.setAnswer(-4);
  assert.throws(() => calc.applyFunction('sqrt'), CalcError);
  calc.setAnswer(4);
  calc.inv = true;
  assert.throws(() => calc.trig('sin'), CalcError);
});

test('power, root and parentheses', () => {
  const calc = new BasicCalculator({ scientific: true });
  type(calc, '2');
  calc.setOperator('^');
  type(calc, '10');
  calc.equals();
  close(calc.value, 1024, 1e-12);

  calc.clear();
  type(calc, '8');
  calc.setOperator('root');
  type(calc, '3');
  calc.equals();
  close(calc.value, 2, 1e-12);

  calc.clear();
  type(calc, '2');
  calc.setOperator('*');
  calc.openParen();
  type(calc, '3');
  calc.setOperator('+');
  type(calc, '4');
  calc.closeParen();
  calc.equals();
  close(calc.value, 14, 1e-12);
});

test('repeated equals repeats the last operation', () => {
  const calc = new BasicCalculator();
  type(calc, '5');
  calc.setOperator('+');
  type(calc, '3');
  calc.equals();
  calc.equals();
  close(calc.value, 11, 1e-12);
});

test('equation line shows the last calculation', () => {
  const calc = new BasicCalculator();
  type(calc, '7');
  calc.setOperator('*');
  type(calc, '8');
  calc.equals();
  assert.equal(calc.expressionText, '7 × 8 =');
  type(calc, '5');
  assert.equal(calc.expressionText, '');
});

test('negate and backspace', () => {
  const calc = new BasicCalculator();
  type(calc, '42');
  calc.negate();
  assert.equal(calc.value, -42);
  calc.backspace();
  assert.equal(calc.value, -4);
});

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

test('number formatting', () => {
  assert.equal(formatNumber(1234567.891), '1,234,567.891');
  assert.equal(formatNumber(0.30000000000000004), '0.3');
  assert.equal(formatNumber(-0.0000001), '-0.0000001');
  assert.equal(formatNumber(1e21), '1e+21');
  assert.equal(formatNumber(0), '0');
  assert.equal(formatTypedEntry('5.50'), '5.50');
  assert.equal(formatTypedEntry('1234.5'), '1,234.5');
});

/* ------------------------------------------------------------------ */
/* Programmer                                                          */
/* ------------------------------------------------------------------ */

test('hex entry uses two\'s complement in decimal', () => {
  const prog = new ProgrammerCalculator();
  prog.setWord(8);
  prog.setBase(16);
  prog.pressDigit('F');
  prog.pressDigit('F');
  assert.equal(prog.displayValue, 'FF');
  assert.equal(prog.formatIn(10), '-1');
  assert.equal(prog.formatValue(0x7fn, 10), '127');
});

test('NOT gives the two\'s complement value', () => {
  const prog = new ProgrammerCalculator();
  prog.setWord(8);
  prog.setValue(0);
  prog.unary('not');
  assert.equal(prog.signed, -1n);
  assert.equal(prog.formatIn(16), 'FF');
});

test('AND, LSH and MOD', () => {
  const prog = new ProgrammerCalculator();
  prog.setWord(16);
  prog.setValue(0xf0);
  prog.setOperator('and');
  prog.setValue(0x0f);
  prog.equals();
  assert.equal(prog.signed, 0n);

  prog.setValue(1);
  prog.setOperator('lsh');
  prog.setValue(4);
  prog.equals();
  assert.equal(prog.signed, 16n);

  prog.setValue(17);
  prog.setOperator('mod');
  prog.setValue(5);
  prog.equals();
  assert.equal(prog.signed, 2n);
});

test('programmer division truncates toward zero', () => {
  const prog = new ProgrammerCalculator();
  prog.setWord(32);
  prog.setValue(-7);
  prog.setOperator('/');
  prog.setValue(2);
  prog.equals();
  assert.equal(prog.signed, -3n);
});

test('word size masks values', () => {
  const prog = new ProgrammerCalculator();
  prog.setWord(8);
  prog.setValue(300);
  assert.equal(prog.signed, 44n);
});

test('invalid digits for the current base are ignored', () => {
  const prog = new ProgrammerCalculator();
  prog.setWord(16);
  prog.setBase(10);
  prog.pressDigit('A');
  assert.equal(prog.signed, 0n);
  prog.setBase(16);
  prog.pressDigit('A');
  assert.equal(prog.signed, 10n);
});

test('QWORD hex display is grouped', () => {
  const prog = new ProgrammerCalculator();
  prog.setWord(64);
  prog.setValue(-1);
  assert.equal(prog.formatIn(16), 'FFFF FFFF FFFF FFFF');
});

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

test('month-end date difference', () => {
  const diff = dateDifference(parseISODate('2026-01-31'), parseISODate('2026-03-01'));
  assert.equal(diff.forward, true);
  assert.equal(diff.years, 0);
  assert.equal(diff.months, 1);
  assert.equal(diff.days, 1);
  assert.equal(diff.totalDays, 29);
});

test('leap day difference', () => {
  const diff = dateDifference(parseISODate('2024-02-29'), parseISODate('2025-02-28'));
  assert.equal(diff.years, 1);
  assert.equal(diff.months, 0);
  assert.equal(diff.days, 0);
});

test('reversed dates get a negative result', () => {
  const diff = dateDifference(parseISODate('2026-03-01'), parseISODate('2026-01-31'));
  assert.equal(diff.forward, false);
  assert.equal(diff.months, -1);
  assert.equal(diff.days, -1);
  assert.equal(diff.totalDays, -29);
});

test('adding months clamps the day', () => {
  assert.equal(toISODate(shiftDate(parseISODate('2026-01-31'), { months: 1 })), '2026-02-28');
  assert.equal(toISODate(shiftDate(parseISODate('2024-02-29'), { years: 1 })), '2025-02-28');
});

test('adding and subtracting weeks and days', () => {
  assert.equal(
    toISODate(shiftDate(parseISODate('2026-12-12'), { weeks: 1, days: 3 })),
    '2026-12-22',
  );
  assert.equal(
    toISODate(shiftDate(parseISODate('2026-12-12'), { days: 12 }, -1)),
    '2026-11-30',
  );
});

/* ------------------------------------------------------------------ */
/* Converter                                                           */
/* ------------------------------------------------------------------ */

test('length, mass, volume and area', () => {
  const length = getCategory('length');
  close(convertValue(1, length, 'm', 'cm'), 100, 1e-9);
  close(convertValue(12, length, 'in', 'cm'), 30.48, 1e-9);
  const mass = getCategory('mass');
  close(convertValue(1, mass, 'kg', 'lb'), 2.2046226218487757, 1e-9);
  const volume = getCategory('volume');
  close(convertValue(1, volume, 'gal', 'l'), 3.785411784, 1e-9);
  const area = getCategory('area');
  close(convertValue(1, area, 'acre', 'm2'), 4046.8564224, 1e-6);
});

test('temperature conversions', () => {
  const temp = getCategory('temperature');
  close(convertValue(0, temp, 'c', 'f'), 32, 1e-9);
  close(convertValue(100, temp, 'c', 'k'), 373.15, 1e-9);
  close(convertValue(98.6, temp, 'f', 'c'), 37, 1e-9);
});

test('data, pressure, speed and time', () => {
  close(convertValue(1, getCategory('data'), 'mib', 'mb'), 1.048576, 1e-9);
  close(convertValue(1, getCategory('pressure'), 'atm', 'pa'), 101325, 1e-6);
  close(convertValue(60, getCategory('speed'), 'kmh', 'mph'), 37.28227153424, 1e-6);
  close(convertValue(1, getCategory('time'), 'day', 'h'), 24, 1e-9);
});

test('currency uses USD values', () => {
  const currency = getCategory('currency');
  close(convertValue(10, currency, 'USD', 'EUR', { USD: 1, EUR: 2 }), 5, 1e-12);
  assert.throws(() => convertValue(10, currency, 'USD', 'EUR'), ConvertError);
});

test('money units include fiat, crypto and stocks', () => {
  const { units, usd } = buildMoneyUnits({
    fiatRates: { USD: 1, EUR: 0.9 },
    cryptoPrices: { BTC: 50000 },
    stockPrices: { AAPL: 200 },
  });
  assert.ok(units.some((unit) => unit.id === 'USD' && unit.group === 'Currencies'));
  assert.ok(units.some((unit) => unit.id === 'BTC' && unit.group === 'Cryptocurrencies'));
  assert.ok(units.some((unit) => unit.id === 'AAPL' && unit.group === 'Stocks'));
  close(usd.USD, 1, 1e-12);
  close(usd.EUR, 1 / 0.9, 1e-12);
  close(usd.BTC, 50000, 1e-12);
  close(usd.AAPL, 200, 1e-12);
  const currency = { id: 'currency', name: 'Currency', units };
  close(convertValue(1, currency, 'BTC', 'USD', usd), 50000, 1e-9);
  close(convertValue(1, currency, 'AAPL', 'EUR', usd), 180, 1e-9);
});

/* ------------------------------------------------------------------ */
/* Graphing                                                            */
/* ------------------------------------------------------------------ */

test('graph expressions evaluate', () => {
  close(compileExpression('x^2 + 1').evaluate(3), 10, 1e-12);
  close(compileExpression('y = 2x').evaluate(4), 8, 1e-12);
  close(compileExpression('sin(pi/2)').evaluate(0), 1, 1e-12);
  close(compileExpression('-x^2').evaluate(2), -4, 1e-12);
  close(compileExpression('min(3, 2) + max(1, 5)').evaluate(0), 7, 1e-12);
  close(compileExpression('sqrt(16) + abs(-2) + ln(e)').evaluate(0), 7, 1e-12);
});

test('graph input errors are readable', () => {
  assert.throws(() => compileExpression(''), GraphError);
  assert.throws(() => compileExpression('foo(x)'), GraphError);
  assert.throws(() => compileExpression('x^'), GraphError);
  assert.throws(() => compileExpression('2..3'), GraphError);
  assert.throws(() => compileExpression('y'), GraphError);
  assert.throws(() => compileExpression('sin x'), GraphError);
});

test('graph grid steps', () => {
  close(niceStep(100), 20, 1e-12);
  close(niceStep(20), 5, 1e-12);
});

/* ------------------------------------------------------------------ */

console.log('');
if (failures.length) {
  console.error(`${failures.length} test(s) failed, ${passed} passed.`);
  for (const failure of failures) console.error(`- ${failure.name}`);
  process.exitCode = 1;
} else {
  console.log(`All ${passed} tests passed.`);
}
