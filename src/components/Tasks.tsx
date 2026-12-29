import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Edit3, ExternalLink, Maximize2, Mic, Pause, Plus, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { parseQuickTaskInput } from '../lib/categories';
import { dueBadgeTone, formatShortYmd } from '../lib/date';
import { Accordion, MatrixLoader, Presence, StrokeCheck } from './MotionPrimitives';
import { isSpeechRecognitionSupported, startDictation } from '../lib/voice';
import { useWorkspace } from '../lib/workspace';
import type { Task } from '../types/domain';

export function Capture({ slug, active = true }: { slug?: string; active?: boolean }) {
  const { data, mutate, edit, error } = useWorkspace();
  const [raw, set] = useState('');
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const [invalid, setInvalid] = useState(false);
  const [loading, setLoading] = useState(false);
  const [listening, listen] = useState(false);
  const mic = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      mic.current?.();
      mic.current = null;
      listen(false);
    },
    [active],
  );
  const draft = parseQuickTaskInput(raw, data.todayDate);
  if (slug) draft.projectSlug = slug;
  function dictate() {
    if (listening) {
      mic.current?.();
      listen(false);
      return;
    }
    listen(true);
    mic.current = startDictation({
      onFinal: (t) => set((prev) => (prev + ' ' + t).trim()),
      onEnd: () => listen(false),
      onError: error,
    }).stop;
  }
  async function save() {
    if (busy) return;
    if (!draft.title) {
      setInvalid(true);
      const form = field.current!.form!;
      form.classList.remove('is-shaking');
      void form.offsetWidth;
      form.classList.add('is-shaking');
      field.current?.focus();
      return;
    }
    setInvalid(false);
    setBusy(true);
    const style = getComputedStyle(document.documentElement);
    const ms = (token: string) => {
      const time = style.getPropertyValue(token).trim();
      const val = parseFloat(time);
      if (!Number.isFinite(val)) return token === '--motion-feedback-delay' ? 140 : 280;
      return val * (time.endsWith('ms') ? 1 : 1000);
    };
    let shown = 0;
    const delay = window.setTimeout(() => {
      shown = performance.now();
      setLoading(true);
    }, ms('--motion-feedback-delay'));
    if (await mutate(() => api.createTask(draft), draft.plannedDate ? 'Task planned' : 'Added to Inbox'))
      set('');
    clearTimeout(delay);
    if (shown) {
      const hold = ms('--motion-feedback-min') - (performance.now() - shown);
      if (hold > 0) await new Promise((resolve) => setTimeout(resolve, hold));
      setLoading(false);
    }
    setBusy(false);
  }
  return (
    <form
      className={'capture panel' + (invalid ? ' is-error' : '')}
      aria-busy={busy}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="tools">
        <Plus aria-hidden />
        <input
          aria-label={slug ? 'Add task to /' + slug : 'Quick capture'}
          ref={field}
          aria-invalid={invalid}
          value={raw}
          disabled={busy}
          onChange={(e) => {
            set(e.target.value);
            setInvalid(false);
          }}
          placeholder={slug ? 'Task title' : 'Title /project @today'}
          title="Title /project @today, @tomorrow or @YYYY-MM-DD"
        />
        {raw && (
          <button
            type="button"
            className="icon-btn"
            disabled={busy}
            aria-label="Clear capture"
            onClick={() => {
              set('');
              setInvalid(false);
              field.current?.focus();
            }}
          >
            <X />
          </button>
        )}
        {isSpeechRecognitionSupported() && (
          <button
            type="button"
            className="icon-btn"
            disabled={busy}
            aria-pressed={listening}
            aria-label={listening ? 'Stop dictation' : 'Dictate task'}
            onClick={dictate}
          >
            <Mic />
          </button>
        )}
        <button
          type="button"
          className="nx-link"
          disabled={busy}
          onClick={() => edit({ draft, onCreated: () => set('') })}
        >
          Details
        </button>
        <button className="nx-action nx-primary t-press t-loading-btn" data-loading={loading} disabled={busy}>
          <span className="t-loading-btn-label">Add</span>
          {loading && <MatrixLoader />}
        </button>
      </div>
      {invalid && <small role="alert">Enter a task title.</small>}
      <div aria-live="polite" className="preview t-chips">
        <PreviewChip value={raw.trim() && draft.projectSlug ? '/' + draft.projectSlug : ''} />
        <PreviewChip value={raw.trim() ? (draft.plannedDate ? '@' + draft.plannedDate : 'Inbox') : ''} />
      </div>
    </form>
  );
}

function PreviewChip({ value }: { value: string }) {
  return (
    <Presence>
      {value && (
        <span className="t-chip-wrap">
          <span className="t-chip-clip">
            <span className="t-chip chip">{value}</span>
          </span>
        </span>
      )}
    </Presence>
  );
}

export function InlineAdd({ label, save }: { label: string; save: (title: string) => Promise<boolean> }) {
  const [value, set] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="tools"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!value.trim() || busy) return;
        setBusy(true);
        if (await save(value.trim())) set('');
        setBusy(false);
      }}
    >
      <input
        aria-label={label}
        placeholder={label}
        value={value}
        disabled={busy}
        onChange={(e) => set(e.target.value)}
      />
      <button className="icon-btn" aria-label={label} disabled={!value.trim() || busy}>
        <Plus />
      </button>
    </form>
  );
}

export function TaskResumeActions({ taskId }: { taskId: string }) {
  const { mutate } = useWorkspace();
  return (
    <div className="tools">
      <button type="button" className="nx-action" onClick={() => mutate(() => api.resumeTask(taskId))}>
        Resume
      </button>
      <button
        type="button"
        className="nx-link"
        onClick={() => mutate(() => api.resumeTask(taskId, { clearNote: true }))}
      >
        Clear
      </button>
    </div>
  );
}

export function TaskRow({
  task: t,
  planDate,
  morphable = false,
  featured = false,
}: {
  task: Task;
  planDate?: string;
  morphable?: boolean;
  featured?: boolean;
}) {
  const { data, mutate, edit, inspect, inspectedTaskId, complete } = useWorkspace();
  const reduced = useReducedMotion();
  const [pausing, setPausing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const due = t.deadlineDate;
  const today = data.todayDate;
  const sharedId = morphable && inspectedTaskId !== t.id ? 'task-card-' + t.id : undefined;
  const cue = t.resumeNote || t.nextStep;
  const rowClass = featured ? 'task task-featured nx-row' : 'task nx-row';
  const inner = (
    <>
      <StrokeCheck
        label={'Complete ' + t.title}
        checked={checking}
        disabled={checking}
        onChange={async () => {
          setChecking(true);
          if (!(await complete(t))) setChecking(false);
        }}
      />
      <div className="grow">
        <button
          type="button"
          className="task-title-btn"
          data-task-trigger={t.id}
          onClick={() => inspect(t)}
        >
          <strong>{t.title}</strong>
        </button>
        {featured ? (
          <p className="task-cue">
            {cue ? (
              <>
                <strong>{t.resumeNote ? 'Resume note' : 'Next step'}</strong>{' '}
                <span>{cue}</span>
              </>
            ) : 'No next step set'}
          </p>
        ) : (
          <>
            {t.nextStep && <p>{t.nextStep}</p>}
            {t.resumeNote && !t.interruptedAt && <p className="nx-muted">{t.resumeNote}</p>}
          </>
        )}
        {featured && t.interruptedAt && <TaskResumeActions taskId={t.id} />}
        {!featured && (
          <div className="tools meta">
            {t.isFocus && (
              <span className="pill" data-tone="good">
                Focus
              </span>
            )}
            {t.projectSlug && (
              <a className="chip" href={t.projectSlug === 'homelab' ? '#homelab' : '#projects/' + t.projectSlug}>
                /{t.projectSlug}
              </a>
            )}
            {t.plannedEarlier && (
              <span className="pill" data-tone="warn">
                Planned earlier
              </span>
            )}
            {t.plannedDate && t.plannedDate > today && <small>Planned {formatShortYmd(t.plannedDate)}</small>}
            {due && (
              <span className="pill" data-tone={dueBadgeTone(due, today) === 'rose' ? 'bad' : 'warn'}>
                Due {formatShortYmd(due)}
              </span>
            )}
            {t.sourceUrl && /^https?:\/\//i.test(t.sourceUrl) && (
              <a className="nx-link" href={t.sourceUrl} target="_blank" rel="noreferrer">
                Source
                <ExternalLink />
              </a>
            )}
          </div>
        )}
        <Accordion title={'Subtasks · ' + t.subtasks.filter((s) => s.completedAt).length + '/' + t.subtasks.length}>
          {t.subtasks.map((s) => (
            <div className="tools" key={s.id}>
              <StrokeCheck
                label={s.title}
                checked={!!s.completedAt}
                onChange={() => mutate(() => api.toggleSubtask(t.id, s.id))}
              >
                {s.title}
              </StrokeCheck>
              <button
                className="icon-btn"
                aria-label={'Delete subtask ' + s.title}
                onClick={() => {
                  if (confirm('Delete subtask “' + s.title + '”?'))
                    void mutate(() => api.deleteSubtask(t.id, s.id));
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
          <InlineAdd label="Add subtask" save={(title) => mutate(() => api.addSubtask(t.id, title))} />
        </Accordion>
        {t.status === 'inbox' && (
          <button
            className="nx-link"
            onClick={() => mutate(() => api.scheduleTask(t.id, { plannedDate: planDate ?? today }))}
          >
            Plan {planDate && planDate !== today ? formatShortYmd(planDate) : 'today'}
          </button>
        )}
      </div>
      {!featured && (
        <div className="tools task-actions">
          <button
            type="button"
            className="nx-link pause"
            aria-label={'Pause ' + t.title}
            aria-expanded={pausing}
            disabled={saving}
            onClick={() => setPausing(!pausing)}
          >
            <Pause />
            Pause
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={'Inspect ' + t.title}
            title="Inspect"
            onClick={() => inspect(t)}
          >
            <Maximize2 />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={'Edit ' + t.title}
            title="Edit"
            onClick={() => edit({ task: t })}
          >
            <Edit3 />
          </button>
        </div>
      )}
      {pausing && (
        <form
          className="tools pause-note"
          onSubmit={async (e) => {
            e.preventDefault();
            const note = String(new FormData(e.currentTarget).get('note')).trim();
            if (!note || saving) return;
            setSaving(true);
            if (await mutate(() => api.interruptTask(t.id, note), 'Resume note saved')) setPausing(false);
            setSaving(false);
          }}
        >
          <input
            autoFocus
            aria-label="Where to resume"
            name="note"
            placeholder="Where to resume"
            maxLength={220}
            required
            pattern=".*\S.*"
            disabled={saving}
            defaultValue={t.resumeNote ?? ''}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !saving) setPausing(false);
            }}
          />
          <button className="nx-action" disabled={saving}>
            Save note
          </button>
        </form>
      )}
    </>
  );

  if (sharedId) {
    return (
      <motion.article
        key={sharedId}
        layoutId={sharedId}
        className={rowClass}
        transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 400, damping: 34 }}
      >
        {inner}
      </motion.article>
    );
  }
  return (
    <article key="static" className={rowClass}>
      {inner}
    </article>
  );
}

export function Inbox({ date, morphable = false }: { date?: string; morphable?: boolean }) {
  const { data } = useWorkspace();
  return (
    <Accordion title={'Inbox · ' + data.inboxTasks.length}>
      {data.inboxTasks.length === 0 && <p className="empty">Inbox is empty.</p>}
      {data.inboxTasks.map((t) => (
        <TaskRow key={t.id} task={t} planDate={date} morphable={morphable} />
      ))}
    </Accordion>
  );
}
