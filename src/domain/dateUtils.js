import { DomainError } from './errors.js';

const ISO_DATE_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/;

export function parseISODate(value) {
  if (typeof value !== 'string') {
    throw new DomainError('VALIDATION', 'Date must be a valid ISO date string.');
  }

  const match = ISO_DATE_PATTERN.exec(value);
  if (match === null) {
    throw new DomainError('VALIDATION', 'Date must be a valid ISO date string.');
  }

  const [, yearText, monthText, dayText, hourText, minuteText, secondText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = hourText === undefined ? 0 : Number(hourText);
  const minute = minuteText === undefined ? 0 : Number(minuteText);
  const second = secondText === undefined ? 0 : Number(secondText);
  const calendarDate = new Date(0);
  calendarDate.setUTCHours(0, 0, 0, 0);
  calendarDate.setUTCFullYear(year, month - 1, day);

  if (
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() !== month - 1 ||
    calendarDate.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    throw new DomainError('VALIDATION', 'Date must be a valid ISO date string.');
  }

  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) {
    throw new DomainError('VALIDATION', 'Date must be a valid ISO date string.');
  }

  return {
    timestamp,
    dateOnly: hourText === undefined,
  };
}
