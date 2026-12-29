import type { CalendarCategory, CalendarEvent } from '../src/types/domain';
import { addDaysYmd, nowPhnomPenhIso, ymdWeekday } from './time';

export interface ParsedIcsEvent extends CalendarEvent {
  rrule?: Record<string, string>;
  exdates: string[];
}
const categories: CalendarCategory[] = ['CLASS', 'EXAM', 'HOLIDAY', 'INTERNSHIP', 'ACADEMIC', 'REVIEW'];
export function normalizeCategory(raw = ''): CalendarCategory {
  return categories.find((c) => raw.toUpperCase().includes(c)) ?? 'ACADEMIC';
}

function stamp(value: string) {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z)?)?$/.exec(value);
  if (!m) throw new RangeError('Invalid calendar timestamp');
  const day = addDaysYmd(`${m[1]}-${m[2]}-${m[3]}`, 0);
  if (!m[4]) return day;
  if (+m[4] > 23 || +m[5] > 59 || +m[6] > 59) throw new RangeError('Invalid time');
  return nowPhnomPenhIso(new Date(`${day}T${m[4]}:${m[5]}:${m[6]}${m[7] || '+07:00'}`));
}
const unescapeText = (s: string) => s.replace(/\\([nN,;\\])/g, (_, c) => (/n/i.test(c) ? '\n' : c));

function* eventBlocks(icsText: string) {
  const lines = icsText.trim().replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const wrapper = lines.some((line) => /^BEGIN:VCALENDAR\s*$/i.test(line)) ? 'VCALENDAR' : undefined;
  if (!wrapper && lines[0] && !lines.some((line) => /^BEGIN:VEVENT\s*$/i.test(line)))
    throw new RangeError('Invalid calendar file');
  const stack: string[] = [];
  let event: string[] = [];
  for (const line of lines) {
    const marker = /^(BEGIN|END):([\w-]+)\s*$/i.exec(line);
    if (!marker) {
      if (stack.at(-1) === 'VEVENT') event.push(line);
      continue;
    }
    const name = marker[2].toUpperCase();
    if (marker[1].toUpperCase() === 'BEGIN') {
      if ((name === 'VCALENDAR' && stack.length) || (name === 'VEVENT' && stack.at(-1) !== wrapper))
        throw new RangeError('Unexpected calendar component');
      stack.push(name);
    } else {
      if (stack.pop() !== name) throw new RangeError('Mismatched calendar components');
      if (name === 'VEVENT') {
        yield event;
        event = [];
      }
    }
  }
  if (stack.length) throw new RangeError('Incomplete calendar file');
}

const weekdays = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
function weeklyRule(raw: string, start: string, localStart: string) {
  const rule: Record<string, string> = Object.create(null);
  for (const part of raw.toUpperCase().split(';')) {
    const [key, value, extra] = part.split('=');
    if (!['FREQ', 'BYDAY', 'UNTIL'].includes(key) || rule[key] || !value || extra !== undefined)
      throw new RangeError('Invalid or unsupported weekly rule');
    rule[key] = value;
  }
  if (rule.FREQ !== 'WEEKLY') throw new RangeError('Only weekly recurrence supported');
  if (rule.UNTIL) stamp(rule.UNTIL);
  if (rule.BYDAY) {
    const days = rule.BYDAY.split(',');
    if (days.some((day) => !weekdays.includes(day))) throw new RangeError('Invalid weekday in weekly rule');
    // A late UTC start shifts every weekday in the rule to the next local day.
    if (start.slice(0, 8) !== localStart.slice(0, 10).replaceAll('-', ''))
      rule.BYDAY = days.map((day) => weekdays[(weekdays.indexOf(day) + 1) % 7]).join(',');
  }
  return rule;
}

export function parseIcsEvents(icsText: string): ParsedIcsEvent[] {
  const events: ParsedIcsEvent[] = [];
  for (const block of eventBlocks(icsText)) {
    const f: Record<string, string> = Object.create(null);
    const exdates: string[] = [];
    for (const line of block) {
      const i = line.indexOf(':');
      if (!line) continue;
      if (i < 1) throw new RangeError('Malformed event field');
      const [key, ...params] = line.slice(0, i).toUpperCase().split(';');
      const value = line.slice(i + 1).trim();
      if (['DTSTART', 'DTEND', 'RRULE'].includes(key) && (key in f || !value))
        throw new RangeError('Duplicate or empty event field');
      if (params.some((p) => p.startsWith('TZID=') && p !== 'TZID=ASIA/PHNOM_PENH'))
        throw new RangeError('Expected Asia/Phnom_Penh or UTC timestamps');
      if (key === 'EXDATE') exdates.push(...value.split(',').map(stamp));
      else f[key] = value;
    }
    const startAt = stamp(f.DTSTART);
    const allDay = startAt.length === 10;
    const endAt = f.DTEND ? stamp(f.DTEND) : allDay ? addDaysYmd(startAt, 1) : startAt;
    if ((endAt.length === 10) !== allDay || endAt < startAt) throw new RangeError('Invalid event end');
    events.push({
      id: f.UID || String(events.length),
      title: unescapeText(f.SUMMARY || 'Untitled'),
      startAt,
      endAt,
      allDay,
      category: normalizeCategory(f.CATEGORIES),
      location: unescapeText(f.LOCATION || '') || null,
      notes: unescapeText(f.DESCRIPTION || '') || null,
      rrule: f.RRULE === undefined ? undefined : weeklyRule(f.RRULE, f.DTSTART, startAt),
      exdates,
    });
  }
  return events;
}

export function expandEventsInRange(icsText: string, startYmd: string, endYmd: string): CalendarEvent[] {
  addDaysYmd(startYmd, 0);
  addDaysYmd(endYmd, 0);
  if (endYmd < startYmd || Date.parse(endYmd) - Date.parse(startYmd) > 3660 * 86400000)
    throw new RangeError('Invalid calendar range');
  const result: CalendarEvent[] = [];
  for (const { rrule, exdates, ...event } of parseIcsEvents(icsText)) {
    const first = event.startAt.slice(0, 10);
    const duration = Date.parse(event.endAt) - Date.parse(event.startAt);
    const until = rrule?.UNTIL && stamp(rrule.UNTIL);
    const days = rrule?.BYDAY?.split(',') ?? [weekdays[ymdWeekday(first)]];
    // shortcut: weekly campus schedule only, extend for other recurrence rules before importing general calendars
    const earliest = addDaysYmd(startYmd, -Math.ceil(duration / 86400000));
    for (let day = first > earliest ? first : earliest; day <= endYmd; day = addDaysYmd(day, 1)) {
      if (!rrule && day !== first) break;
      if (rrule && !days.includes(weekdays[ymdWeekday(day)])) continue;
      const startAt = day + event.startAt.slice(10);
      if (until && startAt.slice(0, until.length) > until) break;
      if (exdates.includes(day) || exdates.includes(startAt)) continue;
      const endAt = event.allDay
        ? addDaysYmd(day, duration / 86400000)
        : nowPhnomPenhIso(new Date(Date.parse(startAt) + duration));
      if (day < startYmd && endAt <= (event.allDay ? startYmd : startYmd + 'T00:00:00+07:00')) continue;
      result.push({ ...event, id: rrule ? event.id + '-' + day : event.id, startAt, endAt });
    }
  }
  return result.sort((a, b) => a.startAt.localeCompare(b.startAt));
}

export function findNextCommitment(events: CalendarEvent[], now = new Date()) {
  const time = nowPhnomPenhIso(now);
  const sorted = [...events].sort((a, b) => a.startAt.localeCompare(b.startAt));
  return (
    sorted.find((e) => !e.allDay && (e.endAt > time || e.startAt >= time)) ??
    sorted.find((e) => e.allDay && e.endAt > time.slice(0, 10)) ??
    null
  );
}
