import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Edit3, ExternalLink, Pause, Play, Target, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { dueBadgeTone, formatShortYmd } from '../lib/date';
import { useWorkspace } from '../lib/workspace';
import type { Task } from '../types/domain';
import { StrokeCheck } from './MotionPrimitives';
import { SegmentedLedMeter } from './SegmentedLedMeter';
import { InlineAdd } from './Tasks';

export function TaskInspectorOverlay({
  task,
  onClose,
}: {
  task: Task;
  onClose: () => void;
}) {
  const { data, mutate, edit, complete } = useWorkspace();
  const reduced = useReducedMotion();
  const dialogRef = useRef<HTMLElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const today = data.todayDate;

  const [title, setTitle] = useState(task.title);
  const [nextStep, setNextStep] = useState(task.nextStep);
  const [deadlineDate, setDeadlineDate] = useState(task.deadlineDate ?? '');
  const [resumeNote, setResumeNote] = useState(task.resumeNote ?? '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setTitle(task.title);
    setNextStep(task.nextStep);
    setDeadlineDate(task.deadlineDate ?? '');
    setResumeNote(task.resumeNote ?? '');
  }, [task.id, task.title, task.nextStep, task.deadlineDate, task.resumeNote]);

  useEffect(() => {
    const raw = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const validOpener = raw && raw !== document.body && raw !== document.documentElement ? raw : null;
    const returnTaskId = task.id;
    closeBtnRef.current?.focus();
    return () => {
      if (validOpener?.isConnected) {
        validOpener.focus();
      } else {
        const selector = `[data-task-trigger="${CSS.escape(returnTaskId)}"]`;
        const find = () =>
          document.querySelector<HTMLButtonElement>(`.embla__slide[data-active="true"] ${selector}`) ??
          document.querySelector<HTMLButtonElement>(selector);
        const el = find();
        if (el) el.focus();
        else requestAnimationFrame(() => find()?.focus());
      }
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && (!dialogRef.current.contains(document.activeElement) || document.activeElement === first)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (!dialogRef.current.contains(document.activeElement) || document.activeElement === last)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const dirty =
    title.trim() !== task.title ||
    nextStep.trim() !== task.nextStep ||
    (deadlineDate || null) !== task.deadlineDate;

  const doneSubs = task.subtasks.filter((s) => s.completedAt).length;

  async function saveQuickFields(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !title.trim()) return;
    setBusy(true);
    await mutate(
      () =>
        api.updateTask(task.id, {
          title: title.trim(),
          nextStep: nextStep.trim(),
          deadlineDate: deadlineDate || null,
        }),
      'Task updated',
    );
    setBusy(false);
  }

  async function attachFocus() {
    if (busy) return;
    setBusy(true);
    await mutate(async () => {
      if (!task.plannedDate) {
        await api.scheduleTask(task.id, { plannedDate: today, isFocus: true });
      } else {
        await api.focusTask(task.id);
      }
    }, 'Attached to Focus timer');
    setBusy(false);
  }

  async function savePauseNote(e: React.FormEvent) {
    e.preventDefault();
    const note = resumeNote.trim();
    if (!note || busy) return;
    setBusy(true);
    await mutate(() => api.interruptTask(task.id, note), 'Resume note saved');
    setBusy(false);
  }

  return (
    <motion.div
      className="os-inspector-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={reduced ? { duration: 0 } : { duration: 0.16 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <motion.section
        ref={dialogRef}
        layoutId={'task-card-' + task.id}
        className="os-inspector panel reticle-panel stack"
        role="dialog"
        aria-modal="true"
        aria-label={'Inspect ' + task.title}
        transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 400, damping: 34 }}
      >
        <header className="nx-head">
          <div className="tools">
            <StrokeCheck
              label={'Complete ' + task.title}
              checked={task.status === 'done'}
              disabled={busy}
              onChange={async () => {
                setBusy(true);
                const ok = await complete(task);
                setBusy(false);
                if (ok) onClose();
              }}
            />
            <span className="os-coord font-mono">
              TASK // {task.projectSlug ? '/' + task.projectSlug : 'INBOX'}
            </span>
            {task.isFocus && (
              <span className="pill" data-tone="good">
                Focus target
              </span>
            )}
          </div>
          <div className="tools">
            <button
              type="button"
              className="nx-action"
              disabled={busy}
              onClick={attachFocus}
            >
              <Target />
              {task.isFocus ? 'Focused' : 'Focus'}
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={'Full editor for ' + task.title}
              title="Open full editor"
              disabled={busy}
              onClick={() => {
                onClose();
                edit({ task });
              }}
            >
              <Edit3 />
            </button>
            <button
              ref={closeBtnRef}
              type="button"
              className="icon-btn"
              aria-label="Close task inspector"
              disabled={busy}
              onClick={onClose}
            >
              <X />
            </button>
          </div>
        </header>

        <div className="tools meta">
          {task.projectSlug && (
            <a className="chip" href={'#projects/' + task.projectSlug} onClick={onClose}>
              /{task.projectSlug}
            </a>
          )}
          {task.plannedDate && <span className="chip">Planned {formatShortYmd(task.plannedDate)}</span>}
          {task.deadlineDate && (
            <span
              className="pill"
              data-tone={dueBadgeTone(task.deadlineDate, today) === 'rose' ? 'bad' : 'warn'}
            >
              Due {formatShortYmd(task.deadlineDate)}
            </span>
          )}
          {task.sourceUrl && /^https?:\/\//i.test(task.sourceUrl) && (
            <a className="nx-link" href={task.sourceUrl} target="_blank" rel="noreferrer">
              Source
              <ExternalLink />
            </a>
          )}
        </div>

        <form className="stack" onSubmit={saveQuickFields}>
          <label>
            Title
            <input
              value={title}
              maxLength={240}
              required
              disabled={busy}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <div className="fields">
            <label>
              Next step
              <input
                value={nextStep}
                placeholder="First concrete action"
                disabled={busy}
                onChange={(e) => setNextStep(e.target.value)}
              />
            </label>
            <label>
              Due date
              <input
                type="date"
                value={deadlineDate}
                disabled={busy}
                onChange={(e) => setDeadlineDate(e.target.value)}
              />
            </label>
          </div>
          {dirty && (
            <div className="tools justify-end">
              <button
                type="button"
                className="nx-link"
                disabled={busy}
                onClick={() => {
                  setTitle(task.title);
                  setNextStep(task.nextStep);
                  setDeadlineDate(task.deadlineDate ?? '');
                }}
              >
                Cancel
              </button>
              <button className="nx-action nx-primary" disabled={busy || !title.trim()}>
                Save
              </button>
            </div>
          )}
        </form>

        <section className="os-inspector-section stack">
          <div className="nx-head">
            <h3>Subtasks</h3>
            <span className="font-mono nx-muted">
              {doneSubs}/{task.subtasks.length}
            </span>
          </div>
          <SegmentedLedMeter
            value={doneSubs}
            max={Math.max(1, task.subtasks.length)}
            label="Subtask completion"
            tone={task.subtasks.length > 0 && doneSubs === task.subtasks.length ? 'good' : 'neutral'}
            readout={`[${doneSubs}/${task.subtasks.length}]`}
            compact
          />
          {task.subtasks.length === 0 && <p className="empty">No subtasks yet.</p>}
          {task.subtasks.map((s) => (
            <div className="tools" key={s.id}>
              <StrokeCheck
                label={s.title}
                checked={!!s.completedAt}
                disabled={busy}
                onChange={() => mutate(() => api.toggleSubtask(task.id, s.id))}
              >
                {s.title}
              </StrokeCheck>
              <button
                type="button"
                className="icon-btn"
                aria-label={'Delete subtask ' + s.title}
                disabled={busy}
                onClick={() => {
                  if (confirm('Delete subtask “' + s.title + '”?'))
                    void mutate(() => api.deleteSubtask(task.id, s.id));
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
          <InlineAdd label="Add subtask" save={(subTitle) => mutate(() => api.addSubtask(task.id, subTitle))} />
        </section>

        <section className="os-inspector-section stack">
          <div className="nx-head">
            <h3>
              <Pause />
              Pause & resume note
            </h3>
            {task.interruptedAt && (
              <button
                type="button"
                className="nx-link"
                disabled={busy}
                onClick={() => mutate(() => api.resumeTask(task.id), 'Task resumed')}
              >
                <Play />
                Resume
              </button>
            )}
          </div>
          <form className="tools" onSubmit={savePauseNote}>
            <input
              aria-label="Where to resume"
              placeholder="One-line checkpoint before stepping away"
              maxLength={220}
              value={resumeNote}
              disabled={busy}
              onChange={(e) => setResumeNote(e.target.value)}
            />
            <button className="nx-action" disabled={busy || !resumeNote.trim()}>
              Save note
            </button>
          </form>
        </section>
      </motion.section>
    </motion.div>
  );
}
