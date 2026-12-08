import { describe, expect, it } from 'vitest';
import { allowedDutyMonths, currentMonthVienna, DUTY_MONTH_PATTERN, isAllowedDutyMonth, monthLabel } from './duty-months';

describe('currentMonthVienna', () => {
  it('Monatswechsel um Mitternacht Wiener Zeit im Winter (UTC+1)', () => {
    expect(currentMonthVienna(new Date('2026-12-31T22:59:00Z'))).toBe('2026-12');
    expect(currentMonthVienna(new Date('2026-12-31T23:00:00Z'))).toBe('2027-01');
  });

  it('Monatswechsel um Mitternacht Wiener Zeit im Sommer (UTC+2)', () => {
    expect(currentMonthVienna(new Date('2026-06-30T21:59:00Z'))).toBe('2026-06');
    expect(currentMonthVienna(new Date('2026-06-30T22:00:00Z'))).toBe('2026-07');
  });

  it('Sommerzeit-Umstellung (29.03.2026 und 25.10.2026)', () => {
    expect(currentMonthVienna(new Date('2026-03-31T21:59:00Z'))).toBe('2026-03');
    expect(currentMonthVienna(new Date('2026-03-31T22:00:00Z'))).toBe('2026-04');
    expect(currentMonthVienna(new Date('2026-10-31T22:59:00Z'))).toBe('2026-10');
    expect(currentMonthVienna(new Date('2026-10-31T23:00:00Z'))).toBe('2026-11');
  });
});

describe('allowedDutyMonths', () => {
  it('aktueller Monat plus zwei Folgemonate, auch über den Jahreswechsel', () => {
    expect(allowedDutyMonths(new Date('2026-12-08T10:00:00Z'))).toEqual(['2026-12', '2027-01', '2027-02']);
    expect(allowedDutyMonths(new Date('2026-05-15T10:00:00Z'))).toEqual(['2026-05', '2026-06', '2026-07']);
  });

  it('isAllowedDutyMonth lehnt Vergangenheit und Zukunft außerhalb des Fensters ab', () => {
    const now = new Date('2026-12-08T10:00:00Z');
    expect(isAllowedDutyMonth('2026-12', now)).toBe(true);
    expect(isAllowedDutyMonth('2027-02', now)).toBe(true);
    expect(isAllowedDutyMonth('2026-11', now)).toBe(false);
    expect(isAllowedDutyMonth('2027-03', now)).toBe(false);
  });
});

describe('monthLabel / Muster', () => {
  it('österreichische Monatsnamen', () => {
    expect(monthLabel('2027-01')).toBe('Jänner 2027');
    expect(monthLabel('2026-12')).toBe('Dezember 2026');
  });

  it('Muster akzeptiert nur YYYY-MM', () => {
    expect(DUTY_MONTH_PATTERN.test('2026-12')).toBe(true);
    expect(DUTY_MONTH_PATTERN.test('2026-13')).toBe(false);
    expect(DUTY_MONTH_PATTERN.test('2026-1')).toBe(false);
    expect(DUTY_MONTH_PATTERN.test('26-12')).toBe(false);
  });
});
