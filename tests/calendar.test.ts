import { expect, test } from 'bun:test';
import { expandEventsInRange, parseIcsEvents } from '../server/ics';
import { createApp } from '../server/index';
import { eventCoversYmd, formatEventTimeRange } from '../src/lib/date';

const event = 'BEGIN:VEVENT\nDTSTART:20261228T190000Z\nSUMMARY:Study\nEND:VEVENT';

test('a broken calendar replacement keeps the saved schedule intact', async () => {
  const app = createApp({ dbPath: ':memory:', seedPath: '', icsPath: '', vaultDir: '/tmp/lifeos-calendar-test' });
  const upload = (icsText: string) => app.fetch(new Request('http://localhost/api/calendar/import-ics', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ icsText }),
  }));
  try {
    expect((await upload(event)).status).toBe(200);
    const other = event.replace('Study', 'Meeting');
    for (const invalid of [
      other + '\nBEGIN:VEVENT\nDTSTART:20261230',
      'BEGIN:VCALENDAR\n' + other,
      other + '\nEND:VCALENDAR',
      'BEGIN:VEVENT\n' + other,
      other + '\nEND:VEVENT',
      other.replace('END:VEVENT', 'RRULE:FREQ=WEEKLY;BYDAY=MON\nEND:VEVENT'),
      other.replace('END:VEVENT', 'RRULE:FREQ=WEEKLY;BYDAY=MO,\nEND:VEVENT'),
      other.replace('END:VEVENT', 'RRULE:FREQ=WEEKLY;BYDAY\nEND:VEVENT'),
      other.replace('END:VEVENT', 'DTSTART:20261231\nEND:VEVENT'),
      other.replace('END:VEVENT', 'DTEND:\nEND:VEVENT'),
      other.replace('END:VEVENT', 'RRULE\nEND:VEVENT'),
    ]) expect((await upload(invalid)).status).toBe(400);
    const response = await app.fetch(new Request('http://localhost/api/calendar?start=2026-12-29&end=2026-12-29'));
    expect(await response.json()).toMatchObject([{ title: 'Study' }]);
  } finally {
    app.close();
  }
});

test('component validation keeps nested alarm fields out of the event', () => {
  const alarm = 'BEGIN:VALARM\nSUMMARY:Reminder\nEND:VALARM';
  const text = 'BEGIN:VCALENDAR\n' + event.replace('END:VEVENT', alarm + '\nEND:VEVENT') + '\nEND:VCALENDAR';
  expect(parseIcsEvents(text)).toMatchObject([{ title: 'Study' }]);
});

test('weekly UTC days roll over together in Phnom Penh, including Saturday to Sunday', () => {
  const weekly = event.replace('END:VEVENT', 'RRULE:FREQ=WEEKLY;BYDAY=MO,SA\nEND:VEVENT');
  const starts = (text: string) =>
    expandEventsInRange(text, '2026-12-28', '2027-01-05').map((item) => item.startAt);
  expect(starts(weekly)).toEqual([
    '2026-12-29T02:00:00+07:00',
    '2027-01-03T02:00:00+07:00',
    '2027-01-05T02:00:00+07:00',
  ]);
  expect(starts(weekly.replace('190000Z', '090000Z'))[0]).toBe('2026-12-28T16:00:00+07:00');
  expect(starts(weekly.replace('190000Z', '190000'))[0]).toBe('2026-12-28T19:00:00+07:00');
  expect(starts(weekly.replace('MO,SA', 'MO;UNTIL=20270104T190000Z\nEXDATE:20261228T190000Z')))
    .toEqual(['2027-01-05T02:00:00+07:00']);
});

test('overnight events occupy each local day until the exclusive end, including instants on their start day', () => {
  const [overnight] = parseIcsEvents('BEGIN:VEVENT\nDTSTART:20261228T230000\nDTEND:20261229T013000\nEND:VEVENT');
  expect(eventCoversYmd(overnight, '2026-12-27')).toBe(false);
  expect(eventCoversYmd(overnight, '2026-12-28')).toBe(true);
  expect(eventCoversYmd(overnight, '2026-12-29')).toBe(true);
  expect(formatEventTimeRange(overnight, '2026-12-28')).toBe('From 23:00');
  expect(formatEventTimeRange(overnight, '2026-12-29')).toBe('Until 01:30');
  expect(eventCoversYmd(overnight, '2026-12-30')).toBe(false);
  expect(eventCoversYmd({ ...overnight, endAt: '2026-12-28T17:00:00Z' }, '2026-12-29')).toBe(false);
  expect(eventCoversYmd({ ...overnight, endAt: overnight.startAt }, '2026-12-28')).toBe(true);
});
