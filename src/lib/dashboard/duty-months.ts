const MONTH_NAMES = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const VIENNA = 'Europe/Vienna';

export const DUTY_MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** "YYYY-MM" des Kalendermonats von `now` in Wiener Zeit - unabhängig von der Zeitzone des Prozesses. */
export function currentMonthVienna(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: VIENNA, year: 'numeric', month: '2-digit' }).formatToParts(now);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  if (!year || !month) throw new Error('Wiener Monat konnte nicht bestimmt werden.');
  return `${year}-${month}`;
}

function addMonths(month: string, delta: number): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const index = year * 12 + (monthNumber - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** Bearbeitbares Fenster der Diensteinteilung: aktueller Monat und die zwei folgenden. */
export function allowedDutyMonths(now: Date = new Date()): string[] {
  const current = currentMonthVienna(now);
  return [current, addMonths(current, 1), addMonths(current, 2)];
}

export function isAllowedDutyMonth(month: string, now: Date = new Date()): boolean {
  return allowedDutyMonths(now).includes(month);
}

/** "2027-01" → "Jänner 2027". */
export function monthLabel(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  return `${MONTH_NAMES[monthNumber - 1]} ${year}`;
}
