import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock3,
  ListChecks,
  Plus,
  Trash2,
} from 'lucide-react';
import { Accordion, AnimatedRow, StrokeCheck, SubtleNumber, TiltCard } from './MotionPrimitives';
import { IndustrialShaderBackdrop } from './IndustrialShaderBackdrop';
import { InteractiveVelocityChart } from './InteractiveVelocityChart';
import { SegmentedLedMeter } from './SegmentedLedMeter';
import { PROJECTS } from '../lib/categories';
import { api } from '../lib/api';
import { formatEventTimeRange, formatLongDateYmd, formatShortYmd } from '../lib/date';
import { useWorkspace } from '../lib/workspace';
import type { ActivityDayCell, Task } from '../types/domain';
import { Segments, icons } from './AppShell';
import { Capture, Inbox, InlineAdd, TaskRow } from './Tasks';
import { EventRow } from './PlannerView';

function breakdown(c: ActivityDayCell) {
  return (
    c.completedTasks +
    ' tasks · ' +
    c.completedSubtasks +
    ' subtasks · ' +
    c.completedHabits +
    ' habits · ' +
    c.plannedTasks +
    ' planned'
  );
}

function ActivityPanel({ active }: { active: boolean }) {
  const scroll = useRef<HTMLDivElement>(null);
  const [chartMode, setChartMode] = useState(0);
  useEffect(() => {
    if (active && chartMode === 0 && scroll.current) {
      scroll.current.scrollLeft = scroll.current.scrollWidth;
    }
  }, [active, chartMode]);

  const { data, mutate } = useWorkspace();
  const { activityGrid: grid, todayDate: today, habits } = data;
  const [selected, select] = useState(today);
  const day = grid.find((c) => c.ymd === selected) ?? grid.find((c) => c.ymd === today);
  const index = day ? grid.indexOf(day) : -1;
  const done = habits.filter((h) => h.completedToday).length;

  function moveDay(e: React.KeyboardEvent<HTMLButtonElement>, idx: number) {
    const step: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };
    if (!(e.key in step)) return;
    e.preventDefault();
    const next = idx + step[e.key];
    if (!grid[next]) return;
    select(grid[next].ymd);
    e.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
  }

  const [reflection, setReflection] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  return (
    <section className="panel section-card reticle-panel nx-surface activity" data-motion="card">
      <div className="activity-body">
        <div>
          <header className="nx-head">
            <h2>
              <Activity />
              Velocity & Activity
            </h2>
            <Segments
              label="Activity display"
              items={['Matrix', 'Chart']}
              index={chartMode}
              onSelect={setChartMode}
            />
          </header>

          {chartMode === 0 ? (
            <>
              <div ref={scroll} className="activity-scroll" data-prevent-drag="true">
                <div className="chart">
                  <div className="month-labels" aria-hidden>
                    {grid.map((c, i) =>
                      i % 7 === 0 &&
                      i <= 98 &&
                      (!i || c.ymd.slice(5, 7) !== grid[i - 7].ymd.slice(5, 7)) ? (
                        <span key={c.ymd} style={{ gridColumn: i / 7 + 1 }}>
                          {formatShortYmd(c.ymd).split(' ')[1]}
                        </span>
                      ) : null,
                    )}
                  </div>
                  <div className="week-labels" aria-hidden>
                    {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((w, i) => (
                      <span key={i}>{w}</span>
                    ))}
                  </div>
                  <div className="nx-activity" role="group" aria-label="Daily activity">
                    {grid.map((c, i) => {
                      const label =
                        formatShortYmd(c.ymd) +
                        ' · ' +
                        (c.state === 'pre_epoch' ? 'Before start' : breakdown(c));
                      return (
                        <button
                          key={c.ymd}
                          className="day"
                          data-state={c.state}
                          data-level={c.level}
                          aria-current={c.ymd === today ? 'date' : undefined}
                          aria-label={label}
                          title={label}
                          aria-pressed={day === c}
                          tabIndex={day === c ? 0 : -1}
                          onKeyDown={(e) => moveDay(e, i)}
                          onClick={() => select(c.ymd)}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="legend">
                <i className="day" data-state="pre_epoch" />
                Before start
                <i className="day" data-state="zero" />0
                {[1, 2, 3, 4].map((n) => (
                  <i key={n} className="day" data-state="active" data-level={n} />
                ))}
                1–6+
                <i className="day" data-state="planned" />
                Planned
              </div>
            </>
          ) : (
            <InteractiveVelocityChart
              grid={grid}
              todayDate={today}
              selectedYmd={day?.ymd ?? today}
              onSelectYmd={select}
            />
          )}

          <div className="day-inspect">
            <p className="nx-muted" aria-live="polite">
              {day ? (
                <>
                  <strong>{formatShortYmd(day.ymd)}</strong>
                  <br />
                  {day.state === 'pre_epoch' ? 'Before start' : breakdown(day)}
                </>
              ) : (
                'No activity dates available.'
              )}
            </p>
            <button
              type="button"
              className="icon-btn day-step-btn"
              aria-label="Previous activity day"
              disabled={index <= 0}
              onClick={() => select(grid[index - 1].ymd)}
            >
              <ChevronLeft />
            </button>
            <button
              type="button"
              className="icon-btn day-step-btn"
              aria-label="Next activity day"
              disabled={index < 0 || index === grid.length - 1}
              onClick={() => select(grid[index + 1].ymd)}
            >
              <ChevronRight />
            </button>
          </div>
        </div>

        <div className="habits">
          <header className="nx-head">
            <h3>
              Daily habits · {done}/{habits.length}
            </h3>
            <button
              type="button"
              className="icon-btn"
              aria-label="Add habit"
              aria-expanded={adding}
              onClick={() => setAdding(!adding)}
            >
              <Plus />
            </button>
          </header>
          <SegmentedLedMeter
            value={done}
            max={Math.max(1, habits.length)}
            label="Daily habit completion"
            tone={habits.length > 0 && done === habits.length ? 'good' : 'neutral'}
            readout={`[${done}/${habits.length}]`}
            compact
          />
          {!habits.length && !adding && <p className="empty">Add a habit to check in today.</p>}
          {habits.map((h) => (
            <div className="tools" key={h.id}>
              <StrokeCheck
                label={h.title}
                checked={h.completedToday}
                onChange={() => mutate(() => api.toggleHabit(h.id, today))}
              >
                {h.title}
              </StrokeCheck>
              <button
                type="button"
                className="icon-btn"
                aria-label={'Delete habit ' + h.title}
                onClick={() => {
                  if (confirm('Delete “' + h.title + '” and its history?'))
                    void mutate(() => api.deleteHabit(h.id));
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
          {adding && (
            <InlineAdd
              label="Habit name"
              save={async (title) => {
                const ok = await mutate(() => api.createHabit({ title }));
                if (ok) setAdding(false);
                return ok;
              }}
            />
          )}
          <form
            className="reflection"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                reflection !== null &&
                (await mutate(
                  () => api.saveReflection({ content: reflection, ymd: today }),
                  'Reflection saved',
                ))
              )
                setReflection(null);
            }}
          >
            <label>
              Reflection
              <input
                placeholder="One line about today"
                value={reflection ?? data.todayReflection}
                onChange={(e) => setReflection(e.target.value)}
              />
            </label>
            {reflection !== null && <button className="nx-link">Save reflection</button>}
          </form>
        </div>
      </div>
    </section>
  );
}

function ProjectGrid() {
  const { data } = useWorkspace();
  return (
    <section>
      <header className="nx-head">
        <h2>Projects</h2>
        <a className="nx-link" href="#projects">
          Workspaces <ArrowUpRight />
        </a>
      </header>
      <div className="bento">
        {PROJECTS.map((p) => {
          const s = data.projectSummaries.find((x) => x.slug === p.slug);
          const Icon = icons[p.icon];
          const destHash = p.slug === 'homelab' ? '#homelab' : '#projects/' + p.slug;
          return (
            <TiltCard featured={p.featured} href={destHash} key={p.slug}>
              <div className="nx-head">
                <h3>
                  <Icon />
                  {p.handle}
                </h3>
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 18 18"
                  className="t-learn-chevron"
                  aria-hidden
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                >
                  <path className="t-learn-shaft" d="M2 9H14" />
                  <path className="t-learn-arm" d="M14 9L9 4" />
                  <path className="t-learn-arm" d="M14 9L9 14" />
                </svg>
              </div>
              {s && (
                <>
                  <div className="nx-head">
                    <span>
                      {s.openTasks} open · {s.doneTasks} done
                    </span>
                    <small className="font-mono">
                      {s.doneSubtasks}/{s.totalSubtasks} subtasks
                    </small>
                  </div>
                  <SegmentedLedMeter
                    value={s.doneSubtasks}
                    max={Math.max(1, s.totalSubtasks)}
                    label={`${p.handle} subtask readiness`}
                    tone={s.totalSubtasks > 0 && s.doneSubtasks === s.totalSubtasks ? 'good' : 'neutral'}
                    readout={`[${s.totalSubtasks ? Math.round((s.doneSubtasks / s.totalSubtasks) * 100) : 0}%]`}
                    compact
                  />
                  <small>{s.nextDeadline ? 'Due ' + formatShortYmd(s.nextDeadline) : 'No deadline'}</small>
                </>
              )}
            </TiltCard>
          );
        })}
      </div>
    </section>
  );
}

function Queue({ tasks, active }: { tasks: Task[]; active: boolean }) {
  const [previous, setPrevious] = useState(tasks);
  const [rows, setRows] = useState(() => tasks.map((task) => ({ task, entering: false })));
  if (previous !== tasks) {
    const next = tasks.map((task) => ({ task, entering: !previous.some((t) => t.id === task.id) }));
    rows.forEach((row, i) => {
      if (!tasks.some((t) => t.id === row.task.id)) next.splice(i, 0, row);
    });
    setRows(next);
    setPrevious(tasks);
  }
  return rows.map(({ task, entering }) => (
    <AnimatedRow
      key={task.id}
      entering={entering}
      leaving={!tasks.some((t) => t.id === task.id)}
      onExit={() => setRows((items) => items.filter((item) => item.task.id !== task.id))}
    >
      <TaskRow task={task} morphable={active} />
    </AnimatedRow>
  ));
}

export function HomeView({ active }: { active: boolean }) {
  const { data, event, mutate } = useWorkspace();
  const {
    todayDate: today,
    interruptedTask: t,
    todayTasks,
    todayEvents,
    upcomingEvents,
    nextCommitment: next,
  } = data;
  const points = data.activityGrid.reduce((sum, cell) => sum + cell.totalPoints, 0);
  const habitsDone = data.habits.filter((h) => h.completedToday).length;
  const habitsTotal = data.habits.length;
  const activeDays = data.activityGrid.filter((c) => c.state === 'active').length;

  return (
    <div className="stack today">
      <div className="command-band panel reticle-panel">
        <IndustrialShaderBackdrop />
        <div className="command-band-inner stack">
          <header className="page-head">
            <div>
              <span className="os-coord font-mono">01 // TODAY · PNH · UTC+7</span>
              <h1>Today</h1>
            </div>
            <span className="font-mono">{formatLongDateYmd(today)}</span>
          </header>

          <div className="telemetry">
            <div className="telemetry-cell">
              <span className="telemetry-label font-mono">
                <ListChecks />
                OPEN QUEUE
              </span>
              <strong className="telemetry-val font-mono">
                <SubtleNumber value={todayTasks.length} />
              </strong>
            </div>
            <div className="telemetry-cell">
              <span className="telemetry-label font-mono">
                <Activity />
                16W VELOCITY
              </span>
              <strong className="telemetry-val font-mono">
                <SubtleNumber value={points} />
                <small>pts · {activeDays}d</small>
              </strong>
            </div>
            <div className="telemetry-cell">
              <span className="telemetry-label font-mono">
                <CircleCheck />
                HABIT SYNC
              </span>
              <strong className="telemetry-val font-mono">
                <SubtleNumber value={habitsDone} />/{habitsTotal}
              </strong>
              <SegmentedLedMeter
                value={habitsDone}
                max={Math.max(1, habitsTotal)}
                label="Habit sync"
                tone={habitsTotal > 0 && habitsDone === habitsTotal ? 'good' : 'neutral'}
                readout={`[${habitsTotal ? Math.round((habitsDone / habitsTotal) * 100) : 0}%]`}
                segments={12}
                compact
              />
            </div>
            <div className="telemetry-cell">
              <span className="telemetry-label font-mono">
                <Clock3 />
                NEXT SLOT
              </span>
              <strong className="telemetry-slot" title={next?.title}>
                {next
                  ? (next.startAt.slice(0, 10) > today
                      ? formatShortYmd(next.startAt.slice(0, 10))
                      : formatEventTimeRange(next, today, true)) +
                    ' · ' +
                    next.title
                  : 'None scheduled'}
              </strong>
            </div>
          </div>

          <Capture active={active} />
        </div>
      </div>

      {t && (
        <div className="panel nx-row resume">
          <div className="grow" title={t.resumeNote ?? undefined}>
            <strong>{t.title}</strong>
            <p>{t.resumeNote}</p>
          </div>
          <button type="button" className="nx-action" onClick={() => mutate(() => api.resumeTask(t.id))}>
            Resume
          </button>
          <button
            type="button"
            className="nx-link"
            onClick={() => mutate(() => api.resumeTask(t.id, { clearNote: true }))}
          >
            Clear
          </button>
        </div>
      )}

      <ActivityPanel active={active} key={today} />

      <div className="columns">
        <section className="panel section-card nx-surface" data-motion="card">
          <header className="nx-head">
            <h2>Today’s queue</h2>
            <small className="font-mono">{todayTasks.length} open</small>
          </header>
          {todayTasks.length === 0 && (
            <p className="empty">No tasks planned. Use @today in quick capture or plan from Inbox.</p>
          )}
          <Queue tasks={todayTasks} active={active} />
          <Inbox morphable={active} />
          {data.doneTasks.length > 0 && (
            <Accordion title={'Completed · ' + data.doneTasks.length}>
              {data.doneTasks.map((doneTask) => (
                <div key={doneTask.id} className="nx-row">
                  <span className="grow">{doneTask.title}</span>
                  <button
                    type="button"
                    className="nx-link"
                    onClick={() =>
                      mutate(() => api.reopenTask(doneTask.id, { plannedDate: doneTask.plannedDate }))
                    }
                  >
                    Reopen
                  </button>
                </div>
              ))}
            </Accordion>
          )}
        </section>

        <section className="panel section-card nx-surface" data-motion="card">
          <header className="nx-head">
            <h2>
              <Calendar />
              Schedule
            </h2>
            <button type="button" className="nx-action" onClick={() => event(today)}>
              <Plus />
              Event
            </button>
          </header>
          {data.system.calendarError && <p role="alert">{data.system.calendarError}</p>}
          {next && (
            <div className="next">
              <small>Next commitment</small>
              <EventRow event={next} compact />
            </div>
          )}
          {!todayEvents.length && <p className="empty">No events today.</p>}
          {todayEvents.map((e) => (
            <EventRow key={e.id + e.startAt} event={e} day={today} />
          ))}
          {upcomingEvents.length > 0 && (
            <Accordion title={'Upcoming · ' + Math.min(6, upcomingEvents.length)}>
              {upcomingEvents.slice(0, 6).map((e) => (
                <EventRow key={e.id + e.startAt} event={e} />
              ))}
            </Accordion>
          )}
        </section>
      </div>

      <ProjectGrid />
    </div>
  );
}
