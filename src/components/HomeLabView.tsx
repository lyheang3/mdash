import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Activity, BookOpen, RefreshCw, Server, Wifi } from 'lucide-react';
import { openTasks, useWorkspace } from '../lib/workspace';
import { CopyButton, SubtleNumber } from './MotionPrimitives';
import { SegmentedLedMeter } from './SegmentedLedMeter';
import { Capture, TaskRow } from './Tasks';
import './HomeLab.css';

interface RttSample {
  id: number;
  time: Date;
  ms: number;
}

interface ProbeFailure {
  state: 'Offline' | 'Unreachable' | 'Probe failed';
  reason: string;
}

const OFFLINE: ProbeFailure = {
  state: 'Offline',
  reason: 'The browser is offline. Reconnect to run a new probe.',
};
const SPARK_W = 480;
const SPARK_H = 112;
const SPARK_PAD = 12;
const SAMPLE_LIMIT = 24;
const phnomPenhTime = new Intl.DateTimeFormat('en-GB', {
  timeStyle: 'medium',
  timeZone: 'Asia/Phnom_Penh',
});

function NexusLatency({ active }: { active: boolean }) {
  const [samples, setSamples] = useState<RttSample[]>([]);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<ProbeFailure | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const sequence = useRef(0);
  const pending = useRef(false);

  const runProbe = useCallback(async () => {
    if (!navigator.onLine) {
      setFailure(OFFLINE);
      return;
    }
    if (pending.current) return;
    pending.current = true;
    setLoading(true);
    const started = performance.now();
    try {
      const response = await fetch('/api/health', {
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        setFailure({ state: 'Probe failed', reason: `/api/health returned HTTP ${response.status}.` });
        return;
      }
      const payload = await response.json();
      if (!navigator.onLine) {
        setFailure(OFFLINE);
        return;
      }
      if (payload?.ok !== true) {
        setFailure({ state: 'Probe failed', reason: '/api/health did not confirm that the Nexus API is responding.' });
        return;
      }
      const sample = {
        id: ++sequence.current,
        time: new Date(),
        ms: performance.now() - started,
      };
      setSamples((previous) => [...previous.slice(1 - SAMPLE_LIMIT), sample]);
      setFailure(null);
    } catch (error) {
      if (!navigator.onLine) setFailure(OFFLINE);
      else if (error instanceof SyntaxError) {
        setFailure({ state: 'Probe failed', reason: '/api/health returned an invalid response.' });
      } else {
        setFailure({
          state: 'Unreachable',
          reason: error instanceof DOMException && error.name === 'TimeoutError'
            ? '/api/health did not respond within 10 seconds.'
            : 'The browser could not reach /api/health.',
        });
      }
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    function markOffline() {
      setFailure(OFFLINE);
    }
    void runProbe();
    window.addEventListener('offline', markOffline);
    window.addEventListener('online', runProbe);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void runProbe();
    }, 30_000);
    return () => {
      clearInterval(timer);
      window.removeEventListener('offline', markOffline);
      window.removeEventListener('online', runProbe);
    };
  }, [active, runProbe]);

  const latestIndex = samples.length - 1;
  const latest = samples[latestIndex];
  const currentIndex = selectedId === null ? latestIndex : samples.findIndex((sample) => sample.id === selectedId);
  const selected = samples[currentIndex] ?? latest;
  const maxMs = Math.max(0, ...samples.map((sample) => sample.ms));
  const averageMs = latest ? samples.reduce((sum, sample) => sum + sample.ms, 0) / samples.length : 0;
  const ceiling = Math.max(1, maxMs * 1.2);
  const points = samples.map((sample, index) => ({
    x: latestIndex ? SPARK_PAD + (index / latestIndex) * (SPARK_W - 2 * SPARK_PAD) : SPARK_W - SPARK_PAD,
    y: SPARK_H - SPARK_PAD - (sample.ms / ceiling) * (SPARK_H - 2 * SPARK_PAD),
  }));
  const point = points[currentIndex] ?? points[latestIndex];
  const line = points.map(({ x, y }, index) => `${index ? 'L' : 'M'}${x},${y}`).join(' ');

  function select(index: number) {
    setSelectedId(index === latestIndex ? null : samples[index].id);
  }

  function scrub(clientX: number, chart: HTMLElement) {
    const rect = chart.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * SPARK_W;
    const ratio = Math.min(1, Math.max(0, (x - SPARK_PAD) / (SPARK_W - 2 * SPARK_PAD)));
    select(Math.round(ratio * latestIndex));
  }

  function onSparkKey(event: KeyboardEvent<HTMLDivElement>) {
    const index = selected === latest ? latestIndex : currentIndex;
    let next: number;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowLeft': next = Math.max(0, index - 1); break;
      case 'ArrowUp':
      case 'ArrowRight': next = Math.min(latestIndex, index + 1); break;
      case 'Home': next = 0; break;
      case 'End':
      case 'Escape': next = latestIndex; break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
    select(next);
  }

  return (
    <section className="panel section-card reticle-panel homelab-latency" aria-labelledby="homelab-latency-title" data-motion="card">
      <header className="nx-head">
        <div>
          <h2 id="homelab-latency-title"><Activity /> Nexus API latency</h2>
          <p className="nx-muted"><code>/api/health</code> · Browser round trip</p>
        </div>
        <div className="tools homelab-probe-tools">
          <span className="pill" role="status" data-tone={failure ? 'bad' : loading ? 'warn' : latest ? 'good' : 'muted'}>
            {failure?.state ?? (loading ? 'Checking' : latest ? 'Responding' : 'Waiting for probe')}
          </span>
          <button type="button" className="nx-action homelab-probe" disabled={loading} onClick={() => void runProbe()}>
            <RefreshCw aria-hidden="true" />
            {loading ? 'Probing…' : 'Probe'}
          </button>
        </div>
      </header>

      {failure && <p className="homelab-probe-error" role="alert">{failure.reason}</p>}

      <div className="homelab-readings">
        <div className="homelab-reading">
          <small>{failure && latest ? 'Last successful reading' : 'Latest reading'}</small>
          <div className="homelab-rtt font-mono" key={latest?.id} data-stale={!!failure} data-sampled={!!latest}>
            <strong>{latest ? latest.ms.toFixed(1) : '—'}</strong>
            {latest && <span>ms</span>}
          </div>
          {latest && <time dateTime={latest.time.toISOString()}>{phnomPenhTime.format(latest.time)} PNH</time>}
        </div>
        {latest && (
          <dl className="homelab-stats font-mono">
            <div><dt>Samples</dt><dd>{samples.length}</dd></div>
            <div><dt>Average</dt><dd>{averageMs.toFixed(1)} <span>ms</span></dd></div>
            <div><dt>Peak</dt><dd>{maxMs.toFixed(1)} <span>ms</span></dd></div>
          </dl>
        )}
      </div>

      {selected ? (
        <div className="homelab-trend">
          <div
            className="homelab-plot"
            data-stale={!!failure}
            data-prevent-drag="true"
            role="slider"
            tabIndex={0}
            aria-label="Nexus API latency sparkline"
            aria-description="Use the arrow keys to move between samples, Home for the oldest sample, and End or Escape for the latest."
            aria-valuemin={0}
            aria-valuemax={latestIndex}
            aria-valuenow={selected === latest ? latestIndex : currentIndex}
            aria-valuetext={`${phnomPenhTime.format(selected.time)} Phnom Penh time, ${selected.ms.toFixed(1)} milliseconds`}
            onKeyDown={onSparkKey}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              scrub(event.clientX, event.currentTarget);
            }}
            onPointerMove={(event) => {
              if (event.pointerType === 'mouse' || event.currentTarget.hasPointerCapture(event.pointerId)) {
                scrub(event.clientX, event.currentTarget);
              }
            }}
          >
            <svg viewBox={`0 0 ${SPARK_W} ${SPARK_H}`} preserveAspectRatio="none" aria-hidden="true">
              {[0.25, 0.5, 0.75, 1].map((fraction) => {
                const y = SPARK_PAD + fraction * (SPARK_H - 2 * SPARK_PAD);
                return <line key={fraction} className="homelab-gridline" x1={0} x2={SPARK_W} y1={y} y2={y} />;
              })}
              {latestIndex > 0 && (
                <>
                  <path className="homelab-area" d={`${line} L${SPARK_W - SPARK_PAD},${SPARK_H - SPARK_PAD} L${SPARK_PAD},${SPARK_H - SPARK_PAD} Z`} />
                  <path className="homelab-line" d={line} />
                </>
              )}
              <line className="homelab-cursor" x1={point.x} x2={point.x} y1={SPARK_PAD} y2={SPARK_H - SPARK_PAD} />
            </svg>
            <span
              className="homelab-point"
              key={selected.id}
              data-latest={selected === latest}
              style={{ left: `${point.x / SPARK_W * 100}%`, top: `${point.y / SPARK_H * 100}%` }}
              aria-hidden="true"
            />
          </div>
          <footer className="homelab-chart-caption font-mono">
            <span>{selected === latest ? 'Latest sample' : 'Selected sample'}</span>
            <span>
              <time dateTime={selected.time.toISOString()}>{phnomPenhTime.format(selected.time)}</time>
              <strong>{selected.ms.toFixed(1)} ms</strong>
            </span>
          </footer>
        </div>
      ) : (
        <p className="homelab-empty-trend nx-muted">
          {loading && !failure ? 'Taking the first sample…' : 'No successful probes recorded yet.'}
        </p>
      )}
    </section>
  );
}

const calendarLabels = {
  disabled: 'Disabled',
  empty: 'Empty',
  loaded: 'Loaded',
  error: 'Error',
};

export function HomeLabView({ active }: { active: boolean }) {
  const { data, openNote } = useWorkspace();
  const tasks = openTasks(data).filter((task) => task.projectSlug === 'homelab');
  const summary = data.projectSummaries.find((project) => project.slug === 'homelab');
  const { total: totalNotes, normal: normalNotes, private: privateNotes } = data.vaultStats;
  const { totalCostUsd, budgetLimitUsd, overBudget, activeProvider, totalCalls, totalInputTokens, totalOutputTokens } = data.cost;
  const { calendarError, calendarEventCount, lanUrls, localhostUrl, port } = data.system;
  const { calendarStatus } = data;
  const budgetPercent = budgetLimitUsd > 0 ? (totalCostUsd / budgetLimitUsd) * 100 : 0;
  const totalSubtasks = summary?.totalSubtasks ?? 0;
  const doneSubtasks = summary?.doneSubtasks ?? 0;

  return (
    <div className="stack homelab">
      <header className="page-head">
        <h1>Home Lab</h1>
        <button type="button" className="nx-link" onClick={() => openNote('03-Work/Home-Lab-Nexus.md')}>
          <BookOpen aria-hidden="true" /> Open notes
        </button>
      </header>

      <NexusLatency active={active} />

      <div className="homelab-meters">
        <section className="panel section-card homelab-module" data-motion="card">
          <header className="nx-head">
            <h2>AI Budget Ledger</h2>
            <span className="font-mono nx-muted">{activeProvider}</span>
          </header>
          <div className="homelab-stat font-mono">
            <strong>${totalCostUsd.toFixed(4)}</strong>
            {budgetLimitUsd > 0 && <span>/ ${budgetLimitUsd.toFixed(2)}</span>}
          </div>
          {budgetLimitUsd > 0 && (
            <SegmentedLedMeter
              value={totalCostUsd}
              max={budgetLimitUsd}
              label="AI budget usage"
              tone={overBudget ? 'bad' : budgetPercent > 75 ? 'warn' : 'neutral'}
              readout={`[${Math.round(budgetPercent)}%]`}
            />
          )}
          <small className="homelab-module-detail">
            {overBudget ? 'Budget exceeded · ' : budgetLimitUsd <= 0 ? 'No budget limit · ' : ''}
            {totalCalls} {totalCalls === 1 ? 'call' : 'calls'} · {totalInputTokens + totalOutputTokens} tokens
          </small>
        </section>

        <section className="panel section-card homelab-module" data-motion="card">
          <header className="nx-head">
            <h2>CamTech ICS</h2>
            <span className="pill" data-tone={calendarStatus === 'loaded' ? 'good' : calendarStatus === 'error' ? 'bad' : 'muted'}>
              {calendarLabels[calendarStatus]}
            </span>
          </header>
          {(calendarStatus === 'loaded' || calendarStatus === 'empty') && (
            <div className="homelab-stat font-mono">
              <strong><SubtleNumber value={calendarEventCount} /></strong>
              <span>{calendarEventCount === 1 ? 'entry' : 'entries'}</span>
            </div>
          )}
          <small className="homelab-module-detail">
            {calendarStatus === 'error' ? calendarError || 'The calendar feed could not be loaded.'
              : calendarStatus === 'disabled' ? 'Calendar import is off.'
                : calendarStatus === 'empty' ? 'The feed contains no events.'
                  : 'Time zone · Asia/Phnom_Penh'}
          </small>
        </section>

        <section className="panel section-card homelab-module" data-motion="card">
          <header className="nx-head">
            <h2>Vault Notes</h2>
            <span className="font-mono nx-muted">myvault/</span>
          </header>
          <div className="homelab-stat font-mono">
            <strong><SubtleNumber value={totalNotes} /></strong>
            <span>{totalNotes === 1 ? 'file' : 'files'}</span>
          </div>
          {totalNotes > 0 && (
            <SegmentedLedMeter
              value={normalNotes}
              max={totalNotes}
              label="Normal vault files out of all files"
              tone="neutral"
              readout={`[${normalNotes}/${totalNotes}]`}
            />
          )}
          <small className="homelab-module-detail">{normalNotes} normal · {privateNotes} private</small>
        </section>

        <section className="panel section-card homelab-module" data-motion="card">
          <header className="nx-head">
            <h2>/homelab Subtasks</h2>
            <span className="font-mono nx-muted">{summary?.openTasks ?? 0} open</span>
          </header>
          {totalSubtasks > 0 && (
            <>
              <div className="homelab-stat font-mono">
                <strong><SubtleNumber value={doneSubtasks} /></strong>
                <span>/ {totalSubtasks} done</span>
              </div>
              <SegmentedLedMeter
                value={doneSubtasks}
                max={totalSubtasks}
                label="Completed Home Lab subtasks"
                tone={doneSubtasks === totalSubtasks ? 'good' : 'neutral'}
                readout={`[${doneSubtasks}/${totalSubtasks}]`}
              />
            </>
          )}
          <small className="homelab-module-detail">
            {totalSubtasks === 0 ? 'No subtasks · ' : ''}{summary?.doneTasks ?? 0} completed tasks
          </small>
        </section>
      </div>

      <div className="columns homelab-work">
        <section className="panel section-card stack" data-motion="card">
          <header className="nx-head">
            <h2><Server /> /homelab Queue</h2>
            <span className="font-mono nx-muted">{tasks.length} open</span>
          </header>
          <Capture slug="homelab" active={active} />
          {tasks.length ? tasks.map((task) => <TaskRow key={task.id} task={task} morphable={active} />)
            : <p className="empty">No open tasks in /homelab.</p>}
        </section>

        <section className="panel section-card stack" data-motion="card">
          <header className="nx-head">
            <h2><Wifi /> Network &amp; iPhone Web Clip</h2>
            <span className="font-mono nx-muted">Port {port}</span>
          </header>
          <div className="os-net-row">
            <small className="font-mono">Localhost</small>
            <div className="tools">
              <code>{localhostUrl}</code>
              <CopyButton value={localhostUrl} />
            </div>
          </div>
          {lanUrls.length ? (
            <>
              <div className="os-net-row">
                <small className="font-mono">LAN endpoints</small>
                {lanUrls.map((url) => (
                  <div className="tools" key={url}>
                    <code>{url}</code>
                    <CopyButton value={url} />
                  </div>
                ))}
              </div>
              <small>Open a LAN endpoint in Safari on the same Wi-Fi, tap Share, then Add to Home Screen.</small>
            </>
          ) : (
            <p className="nx-muted"><span className="pill" data-tone="muted">Local only</span> · LAN access is off.</p>
          )}
        </section>
      </div>
    </div>
  );
}
