import { useEffect, useRef, useState } from 'react';
import { Mic, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { WORK_AREAS } from '../lib/categories';
import { formatShortYmd } from '../lib/date';
import { isSpeechRecognitionSupported, startDictation } from '../lib/voice';
import type { Editor } from '../lib/workspace';
import { Segments } from './AppShell';
import { Modal } from './Modal';

type Props = Editor & {
  today: string;

  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
};

export function TaskEditor({ task, today, draft, onClose, onSaved }: Props) {
  const date = task ? task.plannedDate : draft?.plannedDate;
  const [title, setTitle] = useState(task?.title ?? draft?.title ?? '');
  const [destination, setDestination] = useState(date === today ? 0 : date ? 2 : 1);
  const [planned, setPlanned] = useState(date ?? today);

  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const titleField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    titleField.current?.focus();
    return () => stop.current?.();
  }, []);

  function close() {
    if (!busy && (!dirty || window.confirm('Discard unsaved task changes?'))) onClose();
  }

  function dictate() {
    if (listening) {
      stop.current?.();
      setListening(false);
      return;
    }
    setListening(true);
    stop.current = startDictation({
      onFinal: (text) => {
        setDirty(true);
        setTitle((value) => (value + ' ' + text).trim());
      },
      onError: setError,
      onEnd: () => setListening(false),
    }).stop;
  }

  async function save(form: HTMLFormElement) {
    if (busy || !title.trim()) return;
    const data = new FormData(form);
    const values = {
      title: title.trim(),
      nextStep: String(data.get('nextStep')).trim(),
      projectSlug: String(data.get('area')) || null,
      sourceUrl: String(data.get('sourceUrl')).trim() || null,
      deadlineDate: String(data.get('deadline')) || null,
    };
    if (
      values.sourceUrl &&
      (!/^https?:\/\/[^\s]+$/i.test(values.sourceUrl) || !URL.canParse(values.sourceUrl))
    ) {
      setError('Use a source link that starts with https:// or http://');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const plannedDate = destination === 0 ? today : destination === 1 ? null : planned;
      if (task) {
        const changes = Object.fromEntries(
          Object.entries(values).filter(([key, value]) => task[key as keyof typeof task] !== value),
        );
        if (Object.keys(changes).length) await api.updateTask(task.id, changes);
        if (plannedDate !== task.plannedDate) {
          if (task.isFocus && (!plannedDate || plannedDate > today))
            await api.saveFocusTimer({ running: false, elapsedSeconds: 0 });
          await api.scheduleTask(task.id, { plannedDate });
        }
        await onSaved('Task updated');
      } else {
        await api.createTask({ ...values, plannedDate });
        const where = !plannedDate ? 'Inbox' : plannedDate === today ? 'Today' : formatShortYmd(plannedDate);
        await onSaved('Added “' + values.title + '” to ' + where);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the task. Try again.');
      setBusy(false);
    }
  }

  async function remove() {
    if (
      !task ||
      busy ||
      !window.confirm(
        'Delete “' + task.title + '” from LifeOS? The original Vault note will stay. This cannot be undone.',
      )
    )
      return;
    setBusy(true);
    try {
      if (task.isFocus) await api.saveFocusTimer({ running: false, elapsedSeconds: 0 });
      await api.deleteTask(task.id);
      await onSaved('Task deleted');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the task. Try again.');
      setBusy(false);
    }
  }

  return (
    <Modal onClose={close} aria-labelledby="task-heading">
      <form
        className="sheet"
        onChange={() => setDirty(true)}
        onSubmit={(e) => {
          e.preventDefault();
          void save(e.currentTarget);
        }}
      >
        <header className="mb-4 flex items-center justify-between">
          <h2 id="task-heading" className="text-xl">
            {task ? 'Edit task' : 'Add task'}
          </h2>
          <button
            className="nx-icon"
            type="button"
            onClick={close}
            aria-label="Close task form"
            disabled={busy}
          >
            <X size={18} />
          </button>
        </header>
        <fieldset className="grid gap-4 text-sm" disabled={busy}>
          <div>
            <label htmlFor="task-title" className="font-medium">
              Task title
            </label>
            <div className="mt-1 flex items-center gap-2">
              <input
                id="task-title"
                ref={titleField}
                required
                maxLength={240}
                data-testid="quick-capture-title"
                className="deck-input min-w-0 flex-1 px-3 text-base"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              {isSpeechRecognitionSupported() && (
                <button
                  type="button"
                  className="nx-icon"
                  data-testid="quick-capture-mic"
                  aria-label={listening ? 'Stop dictation' : 'Dictate task'}
                  aria-pressed={listening}
                  onClick={dictate}
                >
                  <Mic size={18} />
                </button>
              )}
            </div>
            {title.length > 240 && (
              <p role="alert" className="text-[var(--rose)]">
                Shorten the title to 240 characters
              </p>
            )}
          </div>
          <label className="grid gap-1">
            Next step
            <input
              className="deck-input px-3"
              name="nextStep"
              data-testid="quick-capture-next-step"
              defaultValue={task?.nextStep}
              placeholder="What will you do first?"
            />
          </label>
          <div className="grid gap-2">
            <Segments
              label="Plan task"
              items={['Today', 'Inbox', 'Pick date']}
              itemTestIds={[
                'quick-capture-dest-today',
                'quick-capture-dest-inbox',
                'quick-capture-dest-date',
              ]}
              index={destination}
              onSelect={(i) => {
                setDestination(i);
                setDirty(true);
              }}
            />
            {destination === 2 && (
              <label className="grid gap-1">
                Planned date
                <input
                  type="date"
                  className="deck-input w-full px-3"
                  data-testid="quick-capture-planned"
                  required
                  value={planned}
                  onChange={(e) => setPlanned(e.target.value)}
                />
              </label>
            )}
          </div>
          <label className="grid gap-1">
            Project
            <select
              className="deck-input w-full px-3"
              name="area"
              data-testid="quick-capture-area"
              defaultValue={task?.projectSlug ?? draft?.projectSlug ?? ''}
            >
              <option value="">No project</option>
              {task?.projectSlug && !WORK_AREAS.some((area) => area.slug === task.projectSlug) && (
                <option value={task.projectSlug}>{task.projectSlug}</option>
              )}
              {WORK_AREAS.map((area) => (
                <option key={area.slug} value={area.slug}>
                  {area.handle}
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-3">
            <label className="grid gap-1">
              Due date
              <input
                type="date"
                name="deadline"
                className="deck-input w-full px-3"
                data-testid="quick-capture-deadline"
                defaultValue={task?.deadlineDate ?? ''}
              />
            </label>
            <label className="grid gap-1">
              Source link
              <input
                inputMode="url"
                name="sourceUrl"
                maxLength={4096}
                className="deck-input w-full px-3"
                data-testid="quick-capture-link"
                defaultValue={task?.sourceUrl ?? ''}
                placeholder="https://"
              />
            </label>
          </div>
          {error && (
            <p role="alert" className="text-[var(--rose)]">
              {error}
            </p>
          )}
          <footer className="flex items-center justify-end gap-3 border-t border-[var(--border)] pt-4">
            {task && (
              <button
                className="mr-auto icon-btn"
                type="button"
                data-testid="delete-task"
                aria-label="Delete task"
                title="Delete task"
                onClick={remove}
              >
                <Trash2 size={18} />
              </button>
            )}
            <button type="button" className="px-2" onClick={close}>
              Cancel
            </button>
            <button
              disabled={!title.trim() || title.length > 240 || busy}
              className="nx-action nx-primary"
              data-testid="quick-capture-submit"
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
          </footer>
        </fieldset>
      </form>
    </Modal>
  );
}
