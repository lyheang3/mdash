import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Pause, Play, RotateCcw, Timer, X } from 'lucide-react';
import { api } from '../lib/api';
import type { FocusTimerState, Task } from '../types/domain';
import { SegmentedLedMeter } from './SegmentedLedMeter';

const TARGET_SECONDS = 25 * 60;

export function formatTimerClock(elapsedSeconds: number) {
  const remaining = TARGET_SECONDS - elapsedSeconds;
  const abs = Math.abs(remaining);
  const mins = Math.floor(abs / 60);
  const secs = abs % 60;
  const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return remaining < 0 ? `+${formatted}` : formatted;
}

export function useLiveFocusSeconds(timer: FocusTimerState | undefined, snapshotAt: number) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
    if (!timer?.running) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timer?.running, timer?.elapsedSeconds, snapshotAt]);

  if (!timer) return 0;
  if (!timer.running) return Math.max(0, timer.elapsedSeconds);
  if (timer.startedAt && typeof timer.baseElapsedSeconds === 'number') {
    const startedMs = Date.parse(timer.startedAt);
    if (Number.isFinite(startedMs)) {
      return Math.max(0, timer.baseElapsedSeconds + Math.max(0, Math.floor((now - startedMs) / 1000)));
    }
  }
  const delta = Math.max(0, Math.floor((now - snapshotAt) / 1000));
  return Math.max(0, timer.elapsedSeconds + delta);
}

export function FocusTimerPill({
  timer,
  snapshotAt,
  open,
  disabled,
  focusTask,
  onOpen,
}: {
  timer: FocusTimerState | undefined;
  snapshotAt: number;
  open: boolean;
  disabled: boolean;
  focusTask: Task | null | undefined;
  onOpen: () => void;
}) {
  const reduced = useReducedMotion();
  const liveSeconds = useLiveFocusSeconds(timer, snapshotAt);
  const running = !!timer?.running;
  const label = formatTimerClock(liveSeconds);

  if (open) {
    return (
      <button
        type="button"
        className="os-focus-pill os-focus-pill-placeholder font-mono"
        aria-label="Focus timer open"
        aria-expanded="true"
        onClick={onOpen}
      >
        <span className="os-led-dot" data-tone={running ? 'good' : 'muted'} aria-hidden="true" />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <motion.button
      layoutId="os-focus-module"
      type="button"
      className="os-focus-pill font-mono"
      disabled={disabled}
      aria-expanded="false"
      aria-label={focusTask ? `Focus timer ${label} · ${focusTask.title}` : `Focus timer ${label}`}
      title={focusTask ? `Focus: ${focusTask.title}` : 'Focus timer'}
      onClick={onOpen}
      transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 34 }}
    >
      <span className="os-led-dot" data-tone={running ? 'good' : 'muted'} aria-hidden="true" />
      <span>{label}</span>
    </motion.button>
  );
}

export function FocusTimerPopover({
  timer,
  snapshotAt,
  focusTask,
  onMutate,
  onClose,
}: {
  timer: FocusTimerState;
  snapshotAt: number;
  focusTask: Task | null;
  onMutate: (action: () => Promise<unknown>, message?: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const reduced = useReducedMotion();
  const dialogRef = useRef<HTMLElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const liveSeconds = useLiveFocusSeconds(timer, snapshotAt);
  const running = timer.running;
  const clock = formatTimerClock(liveSeconds);
  const elapsedMin = Math.floor(liveSeconds / 60);
  const elapsedSec = liveSeconds % 60;

  useEffect(() => {
    const raw = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const validOpener = raw && raw !== document.body && raw !== document.documentElement ? raw : null;
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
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
    return () => {
      window.removeEventListener('keydown', onKey);
      if (validOpener?.isConnected) validOpener.focus();
      else document.querySelector<HTMLButtonElement>('.os-focus-pill')?.focus();
    };
  }, [onClose]);

  async function toggle() {
    if (busy) return;
    setBusy(true);
    await onMutate(
      () => api.saveFocusTimer({ running: !running, elapsedSeconds: liveSeconds, pause: running }),
      running ? 'Focus paused' : 'Focus running',
    );
    setBusy(false);
  }

  async function reset() {
    if (busy) return;
    setBusy(true);
    await onMutate(
      () => api.saveFocusTimer({ running: false, elapsedSeconds: 0 }),
      'Timer reset',
    );
    setBusy(false);
  }

  return (
    <motion.div
      className="os-popover-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={reduced ? { duration: 0 } : { duration: 0.14 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.section
        ref={dialogRef}
        layoutId="os-focus-module"
        className="os-focus-popover panel reticle-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Focus timer"
        transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 34 }}
      >
        <header className="nx-head">
          <h2 className="font-mono">
            <Timer />
            FOCUS // 25M
          </h2>
          <button ref={closeBtnRef} type="button" className="icon-btn" aria-label="Close focus timer" onClick={onClose}>
            <X />
          </button>
        </header>

        <div className="os-focus-readout">
          <output className="font-mono">{clock}</output>
          <span className="pill" data-tone={running ? 'good' : 'muted'}>
            {running ? 'Running' : 'Idle'} · {String(elapsedMin).padStart(2, '0')}:{String(elapsedSec).padStart(2, '0')} elapsed
          </span>
        </div>

        <SegmentedLedMeter
          value={Math.min(liveSeconds, TARGET_SECONDS)}
          max={TARGET_SECONDS}
          label="Focus session progress"
          tone={liveSeconds >= TARGET_SECONDS ? 'warn' : running ? 'good' : 'neutral'}
          readout={`[${Math.min(100, Math.round((liveSeconds / TARGET_SECONDS) * 100))}%]`}
        />

        <div className="os-focus-task">
          <small className="font-mono">ACTIVE TARGET</small>
          {focusTask ? (
            <strong>{focusTask.title}</strong>
          ) : (
            <p className="nx-muted">No task attached. Inspect any planned task to attach it.</p>
          )}
        </div>

        <footer className="tools">
          <button
            type="button"
            className="nx-action nx-primary"
            disabled={busy}
            onClick={toggle}
          >
            {running ? <Pause /> : <Play />}
            {running ? 'Pause' : 'Start'}
          </button>
          <button
            type="button"
            className="nx-action"
            disabled={busy || (!running && liveSeconds === 0)}
            onClick={reset}
          >
            <RotateCcw />
            Reset
          </button>
        </footer>
      </motion.section>
    </motion.div>
  );
}
