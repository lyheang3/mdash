import { playGeneration } from '../lib/ui-generation';
import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpRight, BookOpen, Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { PROJECTS, CASHEW_S3_MILESTONES } from '../lib/categories';
import { openTasks, useWorkspace } from '../lib/workspace';
import type { ClassroomPreview } from '../types/domain';
import { projectFor, icons } from './AppShell';
import { Loader } from './ContentStateBanner';
import { StudyView } from './StudyView';
import { WinsView } from './WinsView';
import { Capture, TaskRow } from './Tasks';

function Classroom() {
  const { data, mutate } = useWorkspace();
  const [rawText, setRaw] = useState('');
  const [preview, setPreview] = useState<ClassroomPreview>();
  const notice = useRef<HTMLFieldSetElement>(null);
  useLayoutEffect(() => {
    if (preview) return playGeneration(notice.current, 'generation');
  }, [preview]);
  const [lines, setLines] = useState('');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const duplicate = preview && data.classroomItems.some((i) => i.contentHash === preview.contentHash);
  async function parse() {
    setBusy(true);
    setError('');
    try {
      const p = await api.previewClassroom(rawText);
      setPreview(p);
      setLines(p.suggestedSubtasks.join('\n'));
      setDue(p.dueDate ?? '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not preview notice');
    } finally {
      setBusy(false);
    }
  }
  async function ingest() {
    const subtasks = lines
      .split('\n')
      .map((t) => t.trim())
      .filter(Boolean);
    setBusy(true);
    if (
      await mutate(
        () => api.ingestClassroom({ rawText, createTask: true, subtasks, dueDate: due || null }),
        'Notice imported to /university',
      )
    ) {
      setPreview(undefined);
      setRaw('');
    }
    setBusy(false);
  }
  return (
    <section className="panel section-card stack">
      <h2>Google Classroom & lecturer notices</h2>
      <label>
        Paste notice
        <textarea
          rows={3}
          disabled={busy}
          value={rawText}
          onChange={(e) => {
            setRaw(e.target.value);
            setPreview(undefined);
            setError('');
          }}
        />
      </label>
      {!preview && (
        <button className="nx-action justify-self-start" disabled={busy || !rawText.trim()} onClick={parse}>
          Preview
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {busy && <Loader small label="Processing notice" />}
      {preview && (
        <fieldset ref={notice} disabled={busy} className="panel section-card stack">
          <strong>
            {preview.courseCode} · {preview.title}
          </strong>
          <div className="fields">
            <label>
              Due date
              <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            </label>
            <label>
              Subtasks, one per line
              <textarea rows={4} value={lines} onChange={(e) => setLines(e.target.value)} />
            </label>
          </div>
          {duplicate ? (
            <p role="status">Already imported.</p>
          ) : (
            <button className="nx-action nx-primary justify-self-start" onClick={ingest}>
              Import
            </button>
          )}
        </fieldset>
      )}
      <div>
        <h3>Imported notices</h3>
        {!data.classroomItems.length && <p className="empty">No notices imported.</p>}
        {data.classroomItems.map((i) => (
          <div className="nx-row" key={i.id}>
            <span className="grow">
              {i.courseCode} · {i.title}
              <small>{i.dueDate && 'Due ' + i.dueDate}</small>
            </span>
            <button
              className="icon-btn"
              aria-label={'Delete notice ' + i.title}
              onClick={() => {
                if (confirm('Delete this notice? The linked task will stay.'))
                  void mutate(() => api.deleteClassroom(i.id));
              }}
            >
              <Trash2 />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

function Milestones() {
  const { data, mutate } = useWorkspace();
  const [pending, setPending] = useState('');
  const tasks = openTasks(data).filter((t) => t.projectSlug === 'cashew-s3');
  return (
    <section className="panel section-card">
      <div className="next">
        <strong>Owns: ROS 2/Nav2 staging, local approach/align, safety states</strong>
        <p>Out of scope: S1 detection, S2 TF/odom, H1–H4 hardware/collector</p>
      </div>
      {CASHEW_S3_MILESTONES.map((m) => (
        <article className="nx-row milestone" key={m.id}>
          <div className="grow">
            <div className="tools meta">
              <time>{m.window}</time>
              <span className="pill" data-tone={m.status === 'Next' ? 'good' : 'warn'}>
                {m.status}
              </span>
              {m.dependencies.map((d) => (
                <span key={d} className="chip">
                  {d}
                </span>
              ))}
            </div>
            <strong>{m.title}</strong>
            <p>{m.deliverable}</p>
          </div>
          {tasks.some((t) => t.title === m.title) ? (
            <span className="pill" data-tone="good">
              Added
            </span>
          ) : (
            <button
              className="nx-action"
              disabled={!!pending}
              onClick={async () => {
                setPending(m.id);
                await mutate(
                  () => api.createTask({ projectSlug: 'cashew-s3', title: m.title, nextStep: m.deliverable }),
                  'Added to Inbox',
                );
                setPending('');
              }}
            >
              <Plus />
              Task
            </button>
          )}
        </article>
      ))}
    </section>
  );
}

export function ProjectsWorkView({ view, active = true }: { view: string; active?: boolean }) {
  const { data, mutate, openNote } = useWorkspace();
  const project = projectFor(view);
  const slug = project.slug;
  const tasks = openTasks(data).filter((t) => t.projectSlug === slug);
  const university = active && slug === 'university';
  const personal = slug === 'personal';

  return (
    <div className="stack">
      <header className="page-head">
        <div>
          <span className="os-coord font-mono">02 // PROJECTS · {project.handle.toUpperCase()}</span>
          <h1>Projects</h1>
        </div>
        <a className="nx-link" href="#planner">
          Calendar & Week <ArrowUpRight />
        </a>
      </header>

      <nav className="projects" aria-label="Select project">
        {PROJECTS.map((p) => {
          const Glyph = icons[p.icon];
          return (
            <a key={p.slug} aria-current={project === p ? 'page' : undefined} href={'#projects/' + p.slug}>
              <Glyph />
              {p.handle}
            </a>
          );
        })}
      </nav>

      <section className="panel section-card nx-surface">
        <header className="nx-head">
          <h2>{project.label}</h2>
          <div className="tools">
            {slug === 'homelab' && (
              <a className="nx-link" href="#homelab">
                Telemetry console <ArrowUpRight />
              </a>
            )}
            <button type="button" className="nx-link" onClick={() => openNote(project.vaultPath)}>
              <BookOpen />
              Open notes
            </button>
          </div>
        </header>
        <Capture key={slug} slug={slug} active={active} />
        {tasks.map((t) => (
          <TaskRow task={t} key={t.id} morphable={active} />
        ))}
        {!tasks.length && <p className="empty">No open tasks in {project.handle}.</p>}
      </section>

      <div hidden={!university}>
        <StudyView active={university}>
          <Classroom />
        </StudyView>
      </div>
      {slug === 'cashew-s3' && <Milestones />}
      <div hidden={!personal} id="verified-wins" tabIndex={-1}>
        <WinsView
          active={active && personal}
          wins={data.wins}
          todayDate={data.todayDate}
          onCreateWin={(input) => mutate(() => api.createWin(input), 'Win logged')}
        />
      </div>
    </div>
  );
}
