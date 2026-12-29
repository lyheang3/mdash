import { useState, useEffect } from 'react';
import { Plus, ChevronLeft, ChevronRight, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { PROJECTS } from '../lib/categories';
import {
  addDaysYmd,
  buildMonthGrid,
  buildWeekDays,
  eventCoversYmd,
  extractEventYmd,
  formatEventTimeRange,
  formatShortYmd,
  shiftMonthYmd,
} from '../lib/date';
import { useWorkspace } from '../lib/workspace';
import type { CalendarCategory, CalendarEvent } from '../types/domain';
import { Modal } from './Modal';
import { Segments } from './AppShell';
import { Loader, ErrorBanner } from './ContentStateBanner';
import { TaskRow, Inbox } from './Tasks';

const tones: Record<CalendarCategory, string> = {
  CLASS: 'private',
  EXAM: 'bad',
  HOLIDAY: 'good',
  ACADEMIC: 'warn',
  INTERNSHIP: 'private',
  REVIEW: 'muted',
};

export function EventRow({
  event: e,
  day,
  compact = false,
}: {
  event: CalendarEvent;
  day?: string;
  compact?: boolean;
}) {
  const { mutate } = useWorkspace();
  const date = day ?? extractEventYmd(e.startAt);
  return (
    <div className="nx-row event-row">
      <div className="grow">
        <div className="tools meta">
          <span className="pill" data-tone={tones[e.category]}>
            {e.source === 'custom' ? 'Custom · ' : ''}
            {e.category}
          </span>
          <time>
            {!day && formatShortYmd(date) + ' · '}
            {formatEventTimeRange(e, date)}
          </time>
        </div>
        <strong>{e.title}</strong>
        {e.location && <small>{e.location}</small>}
        {!compact && e.projectSlug && (
          <a className="chip" href={'#projects/' + e.projectSlug}>
            /{e.projectSlug}
          </a>
        )}
        {!compact && e.notes && (
          <details>
            <summary>Notes</summary>
            <p>{e.notes}</p>
          </details>
        )}
      </div>
      {!compact && e.source === 'custom' && (
        <button
          className="icon-btn"
          aria-label={'Delete event ' + e.title}
          onClick={() => {
            if (confirm('Delete event “' + e.title + '”?')) void mutate(() => api.deleteCalendarEvent(e.id));
          }}
        >
          <Trash2 />
        </button>
      )}
    </div>
  );
}
export function EventEditor({ date, close }: { date: string; close: () => void }) {
  const { refresh, notify } = useWorkspace();
  const [allDay, set] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(form: HTMLFormElement) {
    if (busy) return;
    const fd = new FormData(form);
    const get = (name: string) => String(fd.get(name) ?? '').trim();
    const day = get('date');
    const startAt = allDay ? day : day + 'T' + get('start');
    const endAt = allDay ? addDaysYmd(day, 1) : day + 'T' + get('end');
    if (endAt <= startAt) {
      setError('End time must follow start time.');
      return;
    }
    setBusy(true);
    try {
      await api.createCalendarEvent({
        title: get('title'),
        startAt,
        endAt,
        allDay,
        category: get('category') as CalendarCategory,
        projectSlug: get('project') || null,
        location: get('location') || null,
        notes: get('notes') || null,
      });
      close();
      notify('Event added');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add event');
      setBusy(false);
    }
  }
  return (
    <Modal
      onClose={() => {
        if (!busy) close();
      }}
      aria-labelledby="event-title"
    >
      <form
        className="sheet"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(e.currentTarget);
        }}
      >
        <header className="nx-head">
          <h2 id="event-title">Add event</h2>
          <button
            type="button"
            disabled={busy}
            className="icon-btn"
            onClick={close}
            aria-label="Close event form"
          >
            <X />
          </button>
        </header>
        <fieldset className="stack" disabled={busy}>
          <label>
            Title
            <input name="title" required maxLength={240} />
          </label>
          <div className="fields">
            <label>
              Date
              <input type="date" name="date" required defaultValue={date} />
            </label>
            <label className="check-label">
              <input type="checkbox" checked={allDay} onChange={(e) => set(e.target.checked)} />
              All day
            </label>
          </div>
          {!allDay && (
            <div className="fields">
              <label>
                Start
                <input type="time" name="start" required />
              </label>
              <label>
                End
                <input type="time" name="end" required />
              </label>
            </div>
          )}
          <div className="fields">
            <label>
              Category
              <select name="category" defaultValue="ACADEMIC">
                {Object.keys(tones).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Project
              <select name="project">
                <option value="">None</option>
                {PROJECTS.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.handle}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Location
            <input name="location" />
          </label>
          <label>
            Notes
            <textarea name="notes" />
          </label>
          {error && <p role="alert">{error}</p>}
          <footer className="tools justify-end">
            <button type="button" className="nx-link" onClick={close}>
              Cancel
            </button>
            <button className="nx-action nx-primary">Save</button>
          </footer>
        </fieldset>
      </form>
    </Modal>
  );
}

export function IcsImport() {
  const { data, refresh } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  async function upload(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    if (!confirm('Replace the imported calendar with “' + file.name + '”? Custom events will stay.')) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      if (file.size > 4000000) throw Error('Choose a smaller calendar file.');
      const result = await api.importIcs(await file.text());
      setStatus(result.importedCount + ' events imported');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      <p>{data.system.calendarError ?? data.system.calendarEventCount + ' calendar entries'}</p>
      <label>
        Import CamTech calendar (.ics)
        <input
          type="file"
          accept=".ics,text/calendar"
          disabled={busy}
          onChange={(e) => upload(e.currentTarget)}
        />
      </label>
      {busy && <Loader small label="Importing calendar" />}
      {error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
    </div>
  );
}

export function PlannerView({ active = true }: { active?: boolean }) {
  const { data, event, edit } = useWorkspace();
  const [date, setDate] = useState(data.todayDate);
  const [month, setMonth] = useState(0);
  const grid = buildMonthGrid(date);
  const days = month ? grid.days : buildWeekDays(date);
  const start = days[0],
    end = days.at(-1)!;
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    api
      .getCalendar(start, end)
      .then((rows) => {
        if (live) setEvents(rows);
      })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [start, end, data, attempt]);
  const tasks = [...data.todayTasks, ...data.plannedFutureTasks];
  const tasksFor = (d: string) => tasks.filter((t) => t.plannedDate === d);
  const eventsFor = (d: string) => events.filter((e) => eventCoversYmd(e, d));
  const shift = (n: number) => setDate(month ? shiftMonthYmd(date, n) : addDaysYmd(date, 7 * n));
  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <span className="os-coord font-mono">04 // CALENDAR · CAMTECH Y2T1</span>
          <h1>Calendar</h1>
        </div>
        <button type="button" className="nx-action" onClick={() => event(date)}>
          <Plus />
          Event
        </button>
      </header>
      <section className="panel section-card">
        <div className="nx-head calendar-tools">
          <Segments label="Calendar view" items={['Week', 'Month']} index={month} onSelect={setMonth} />
          <div className="tools period">
            <button className="icon-btn" aria-label="Previous period" onClick={() => shift(-1)}>
              <ChevronLeft />
            </button>
            <h2>{month ? grid.monthLabel : formatShortYmd(start) + ' – ' + formatShortYmd(end)}</h2>
            <button className="icon-btn" aria-label="Next period" onClick={() => shift(1)}>
              <ChevronRight />
            </button>
          </div>
          <button className="nx-action" onClick={() => setDate(data.todayDate)}>
            Today
          </button>
        </div>
        <div className="calendar">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => (
            <small key={w}>{w}</small>
          ))}
          {days.map((d) => {
            const n = tasksFor(d).length;
            const ev = eventsFor(d);
            const label =
              formatShortYmd(d) +
              ' · ' +
              n +
              ' tasks' +
              (!loading && !error ? ' · ' + ev.length + ' events' : '');
            return (
              <button
                key={d}
                aria-label={label}
                title={label}
                aria-current={d === data.todayDate ? 'date' : undefined}
                aria-pressed={d === date}
                onClick={() => setDate(d)}
              >
                <strong>{Number(d.slice(-2))}</strong>
                <span className="day-count">
                  {n > 0 && <span>{n} tasks</span>}
                  {!loading && !error && ev.length > 0 && <span>{ev.length} events</span>}
                </span>
                <span className="day-dots">
                  {n > 0 && <i className="task-dot" />}
                  {!loading && !error && ev.length > 0 && <i className="event-dot" />}
                </span>
              </button>
            );
          })}
        </div>
        {loading && <Loader small label="Loading calendar" />}
        {error && <ErrorBanner message={error} onRetry={() => retry(attempt + 1)} />}
      </section>
      <div className="columns">
        <section className="panel section-card">
          <header className="nx-head">
            <h2>{formatShortYmd(date)}</h2>
            <div className="tools">
              <button className="nx-action" onClick={() => edit({ draft: { plannedDate: date } })}>
                <Plus />
                Task
              </button>
              <button className="nx-action" onClick={() => event(date)}>
                <Plus />
                Event
              </button>
            </div>
          </header>
          {!loading &&
            !error &&
            eventsFor(date).map((e) => <EventRow event={e} key={e.id + e.startAt} day={date} />)}
          {tasksFor(date).map((t) => (
            <TaskRow key={t.id} task={t} morphable={active} />
          ))}
          {!loading && !error && !eventsFor(date).length && !tasksFor(date).length && (
            <p className="empty">Nothing scheduled for this date.</p>
          )}
        </section>
        <section className="panel section-card">
          <h2>Plan for {formatShortYmd(date)}</h2>
          <Inbox date={date} morphable={active} />
          <details>
            <summary>CamTech calendar</summary>
            <IcsImport />
          </details>
        </section>
      </div>
    </div>
  );
}
