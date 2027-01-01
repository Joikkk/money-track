const WIB_TIMEZONE = 'Asia/Jakarta';

const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const MONTHS_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const DAYS_SHORT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Returns today's date in Asia/Jakarta (WIB, UTC+7) as YYYY-MM-DD.
 */
export function getTodayWib(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: WIB_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2027';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getMonthPeriod(dateStr: string): string {
  return `${dateStr.slice(0, 7)}-01`;
}

export function getMonthEndDate(periodMonth: string): string {
  const [y, m] = periodMonth.split('-').map(Number);
  const days = getDaysInMonth(periodMonth);
  return `${y}-${pad2(m)}-${pad2(days)}`;
}

export function getDaysInMonth(periodMonth: string): number {
  const [y, m] = periodMonth.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function shiftDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function shiftMonth(periodMonth: string, deltaMonths: number): string {
  const [y, m] = periodMonth.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-01`;
}

export function compareMonths(a: string, b: string): number {
  const ma = a.slice(0, 7);
  const mb = b.slice(0, 7);
  if (ma < mb) return -1;
  if (ma > mb) return 1;
  return 0;
}

/**
 * Elapsed days d in 1..D for a periodMonth relative to todayWib.
 * Past month -> D; Current month -> day of month; Future month -> 0.
 */
export function getElapsedDaysInMonth(periodMonth: string, todayWib: string = getTodayWib()): number {
  const currentMonth = getMonthPeriod(todayWib);
  const cmp = compareMonths(periodMonth, currentMonth);
  const totalDays = getDaysInMonth(periodMonth);
  if (cmp < 0) return totalDays;
  if (cmp > 0) return 0;
  return Number(todayWib.slice(8, 10));
}

export function isPastMonth(periodMonth: string, todayWib: string = getTodayWib()): boolean {
  return compareMonths(periodMonth, getMonthPeriod(todayWib)) < 0;
}

export function isFutureMonth(periodMonth: string, todayWib: string = getTodayWib()): boolean {
  return compareMonths(periodMonth, getMonthPeriod(todayWib)) > 0;
}

export function formatMonthId(periodMonth: string): string {
  const [y, m] = periodMonth.split('-').map(Number);
  return `${MONTHS_ID[(m ?? 1) - 1] ?? ''} ${y}`;
}

export function formatDateHeaderId(dateStr: string, todayWib: string = getTodayWib()): string {
  if (dateStr === todayWib) return `Hari ini, ${formatShortDateId(dateStr)}`;
  if (dateStr === shiftDate(todayWib, -1)) return `Kemarin, ${formatShortDateId(dateStr)}`;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAYS_SHORT_ID[dow]}, ${d} ${MONTHS_SHORT_ID[m - 1]} ${y}`;
}

export function formatShortDateId(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return `${d} ${MONTHS_SHORT_ID[(m ?? 1) - 1]} ${y}`;
}

export function isValidDateParts(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}
