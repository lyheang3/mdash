import type { CalendarEvent } from '../types/domain';

export const PHNOM_PENH_TZ = 'Asia/Phnom_Penh';

const clockTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: PHNOM_PENH_TZ,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

const dateHeaderFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: PHNOM_PENH_TZ,
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

const ymdPartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: PHNOM_PENH_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const eventTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: PHNOM_PENH_TZ,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const shortDayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: PHNOM_PENH_TZ,
  weekday: 'short',
  month: 'short',
  day: 'numeric',
});

export function getPhnomPenhClock(date: Date = new Date()): {
  time: string;
  dateLabel: string;
  ymd: string;
} {
  return {
    time: clockTimeFormatter.format(date),
    dateLabel: dateHeaderFormatter.format(date),
    ymd: ymdPartsFormatter.format(date),
  };
}

export function parseYmdToUtcDate(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map((n) => Number.parseInt(n, 10));
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 5, 0, 0));
}

export function addDaysYmd(ymd: string, deltaDays: number): string {
  const dt = parseYmdToUtcDate(ymd);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffDaysYmd(fromYmd: string, toYmd: string): number {
  const a = parseYmdToUtcDate(fromYmd).getTime();
  const b = parseYmdToUtcDate(toYmd).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function formatShortYmd(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  return shortDayFormatter.format(parseYmdToUtcDate(ymd));
}

export function extractEventYmd(isoOrYmd: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrYmd)) return isoOrYmd;
  const parsed = new Date(isoOrYmd);
  if (Number.isNaN(parsed.getTime())) return isoOrYmd.slice(0, 10);
  return ymdPartsFormatter.format(parsed);
}

export function eventCoversYmd(ev: CalendarEvent, ymd: string): boolean {
  const startYmd = extractEventYmd(ev.startAt);
  if (startYmd >= ymd) return startYmd === ymd;
  if (ev.allDay) return ymd < extractEventYmd(ev.endAt);
  return ev.startAt.includes('T') && ev.endAt.includes('T') &&
    Date.parse(ev.endAt) > Date.parse(ymd + 'T00:00:00+07:00');
}

export function dueBadgeTone(deadlineDate: string, todayDate: string): 'rose' | 'amber' {
  return diffDaysYmd(todayDate, deadlineDate) <= 7 ? 'rose' : 'amber';
}

export const formatCategory = (cat: CalendarEvent['category']) => cat[0] + cat.slice(1).toLowerCase();

export function formatEventTimeRange(event: CalendarEvent, day: string, compact = false): string {
  if (event.allDay) return 'All day';
  const { startAt, endAt } = event;
  const fromEarlier = extractEventYmd(startAt) < day;
  const continues = extractEventYmd(endAt) > day;
  if (fromEarlier) return continues ? 'All day' : 'Until ' + formatClockHHMM(endAt);
  if (compact || startAt === endAt) return formatClockHHMM(startAt);
  if (continues) return 'From ' + formatClockHHMM(startAt);
  return formatClockHHMM(startAt) + '–' + formatClockHHMM(endAt);
}

export function buildWeekDays(anchorYmd: string): string[] {
  const dt = parseYmdToUtcDate(anchorYmd);
  const dow = dt.getUTCDay(); // 0 = Sun, 1 = Mon
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const monday = addDaysYmd(anchorYmd, mondayOffset);
  return Array.from({ length: 7 }, (_, i) => addDaysYmd(monday, i));
}

export function buildMonthGrid(anchorYmd: string): {
  monthLabel: string;
  monthPrefix: string;
  days: string[];
} {
  const [yStr, mStr] = anchorYmd.split('-');
  const year = Number.parseInt(yStr, 10) || 2026;
  const month = Number.parseInt(mStr, 10) || 1;
  const firstYmd = `${year}-${String(month).padStart(2, '0')}-01`;
  const firstDt = parseYmdToUtcDate(firstYmd);
  const monthLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    year: 'numeric',
  }).format(firstDt);

  const dow = firstDt.getUTCDay();
  const startOffset = dow === 0 ? -6 : 1 - dow;
  const gridStart = addDaysYmd(firstYmd, startOffset);
  const days = Array.from({ length: 42 }, (_, i) => addDaysYmd(gridStart, i));

  return {
    monthLabel,
    monthPrefix: `${year}-${String(month).padStart(2, '0')}`,
    days,
  };
}

export function shiftMonthYmd(anchorYmd: string, deltaMonths: number): string {
  const dt = parseYmdToUtcDate(anchorYmd);
  const day = dt.getUTCDate();
  // Clamp the 29th–31st to the last available day of the target month.
  dt.setUTCMonth(dt.getUTCMonth() + deltaMonths + 1, 0);
  dt.setUTCDate(Math.min(day, dt.getUTCDate()));
  return dt.toISOString().slice(0, 10);
}

export function extractYouTubeEmbedUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const hosts = [
      'youtu.be', 'youtube.com', 'www.youtube.com', 'm.youtube.com',
      'youtube-nocookie.com', 'www.youtube-nocookie.com',
    ];
    if (parsed.protocol !== 'https:' || !hosts.includes(parsed.hostname)) return null;
    const id = parsed.hostname === 'youtu.be'
      ? parsed.pathname.slice(1)
      : parsed.pathname.startsWith('/embed/')
        ? parsed.pathname.slice(7)
        : parsed.searchParams.get('v');
    return id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  } catch {
    return null;
  }
}

const longDate = new Intl.DateTimeFormat('en-US', {
  timeZone: PHNOM_PENH_TZ, weekday: 'long', month: 'short', day: 'numeric',
});

export function formatLongDateYmd(ymd: string) {
  return longDate.format(parseYmdToUtcDate(ymd));
}

export function formatClockHHMM(iso: string) {
  return eventTimeFormatter.format(new Date(iso));
}
