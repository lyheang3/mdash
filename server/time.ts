const local = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Phnom_Penh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function nowPhnomPenhIso(now = new Date()) {
  const p = Object.fromEntries(local.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}+07:00`;
}
export const todayPhnomPenh = (now = new Date()) => nowPhnomPenhIso(now).slice(0, 10);

function midnight(ymd: string) {
  const date = new Date(ymd + 'T00:00:00Z');
  if (
    !/^\d{4}-\d\d-\d\d$/.test(ymd) ||
    !Number.isFinite(+date) ||
    date.toISOString().slice(0, 10) !== ymd
  )
    throw new RangeError('Expected a valid YYYY-MM-DD date');
  return date;
}
export function addDaysYmd(ymd: string, days: number) {
  const date = midnight(ymd);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export const daysUntilPhnomPenh = (targetYmd: string, now = new Date()) =>
  (+midnight(targetYmd) - +midnight(todayPhnomPenh(now))) / 86400000;
export const ymdWeekday = (ymd: string) => midnight(ymd).getUTCDay();
