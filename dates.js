// dates.js — calendar math for the date calculation mode.

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function toUTC(date) {
  return Date.UTC(date.y, date.m - 1, date.d);
}

export function parseISODate(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return { y, m, d };
}

export function toISODate(date) {
  const month = String(date.m).padStart(2, '0');
  const day = String(date.d).padStart(2, '0');
  return `${String(date.y).padStart(4, '0')}-${month}-${day}`;
}

export function today() {
  const now = new Date();
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
}

export function addMonths(date, amount) {
  const total = date.y * 12 + (date.m - 1) + amount;
  const year = Math.floor(total / 12);
  const month = (total % 12 + 12) % 12 + 1;
  const day = Math.min(date.d, daysInMonth(year, month));
  return { y: year, m: month, d: day };
}

export function addDays(date, amount) {
  const shifted = new Date(toUTC(date) + amount * 86400000);
  return {
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth() + 1,
    d: shifted.getUTCDate(),
  };
}

export function weekday(date) {
  return WEEKDAYS[new Date(toUTC(date)).getUTCDay()];
}

export function formatLongDate(date) {
  const formatter = new Intl.DateTimeFormat('en', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return formatter.format(new Date(toUTC(date)));
}

/**
 * Difference between two dates in whole years, months and days.
 * When the dates are reversed, the result is negative.
 */
export function dateDifference(start, end) {
  const forward = toUTC(start) <= toUTC(end);
  const a = forward ? start : end;
  const b = forward ? end : start;

  let cursor = { ...a };
  let years = 0;
  let months = 0;

  while (toUTC(addMonths(cursor, 12)) <= toUTC(b) && years < 9999) {
    cursor = addMonths(cursor, 12);
    years += 1;
  }
  while (toUTC(addMonths(cursor, 1)) <= toUTC(b) && months < 11) {
    cursor = addMonths(cursor, 1);
    months += 1;
  }

  const days = Math.round((toUTC(b) - toUTC(cursor)) / 86400000);
  const totalDays = Math.round((toUTC(b) - toUTC(a)) / 86400000);
  const sign = forward ? 1 : -1;

  return {
    forward,
    years: years * sign,
    months: months * sign,
    days: days * sign,
    totalDays: totalDays * sign,
    totalWeeks: (totalDays / 7) * sign,
  };
}

/** Add or subtract an amount of years, months, weeks and days. */
export function shiftDate(date, parts = {}, sign = 1) {
  const years = Number(parts.years) || 0;
  const months = Number(parts.months) || 0;
  const weeks = Number(parts.weeks) || 0;
  const days = Number(parts.days) || 0;

  const wholeMonths = (years * 12 + months) * sign;
  let result = addMonths(date, wholeMonths);
  if (weeks || days) result = addDays(result, (weeks * 7 + days) * sign);
  return result;
}
