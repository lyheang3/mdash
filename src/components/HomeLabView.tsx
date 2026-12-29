import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Activity, BookOpen, RefreshCw, Server, Wifi } from 'lucide-react';
import { openTasks, useWorkspace } from '../lib/workspace';
import { CopyButton, SubtleNumber } from './MotionPrimitives';
import { SegmentedLedMeter } from './SegmentedLedMeter';
import { Capture, TaskRow } from './Tasks';

interface RttSample {
  id: number;
  time: string;
  ms: number;
  ok: boolean;
}

const SPARK_W = 480;
const SPARK_H = 112;
const SPARK_PAD = 10;

export function HomeLabView({ active }: { active: boolean }) {
  const { data, openNote } = useWorkspace();
  const reduced = useReducedMotion();
  const [samples, setSamples] = useState<RttSample[]>([]);
  const [loading, setLoading] = useState(false);
  const [probeError, setProbeError] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const seq = useRef(0);
  const svgRef = useRef<SVGSVGElement>(null);

  const runProbe = useCallback(async () => {
    setLoading(true);
    setProbeError('');
    const t0 = performance.now();
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      const ms = Math.max(0.1, Number((performance.now() - t0).toFixed(1)));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const stamp = new Date().toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      });
      setSamples((prev) => {
        const next = [...prev.slice(-23), { id: ++seq.current, time: stamp, ms, ok: true }];
        return next;
      });
      setSelectedIndex(-1);
    } catch (err) {
      setProbeError(err instanceof Error ? err.message : 'Health probe failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    void runProbe();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void runProbe();
    }, 30_000);
    return () => clearInterval(timer);
  }, [active, runProbe]);

  const homelabTasks = useMemo(
    () => openTasks(data).filter((t) => t.projectSlug === 'homelab'),
    [data],
  );
  const homelabSummary = data.projectSummaries.find((s) => s.slug === 'homelab');
  const totalNotes = data.vaultStats.total;
  const normalNotes = data.vaultStats.normal;
  const privateNotes = data.vaultStats.private;
  const budgetPct = data.cost.budgetLimitUsd > 0 ? (data.cost.totalCostUsd / data.cost.budgetLimitUsd) * 100 : 0;

  const currentIdx = samples.length
    ? selectedIndex >= 0 && selectedIndex < samples.length
      ? selectedIndex
      : samples.length - 1
    : -1;
  const activeSample = currentIdx >= 0 ? samples[currentIdx] : null;
  const latestMs = samples.length ? samples[samples.length - 1].ms : 0;
  const maxObservedMs = samples.length
    ? Number(Math.max(...samples.map((s) => s.ms)).toFixed(1))
    : 0;
  const avgMs = samples.length
    ? Number((samples.reduce((s, item) => s + item.ms, 0) / samples.length).toFixed(1))
    : 0;

  const spark = useMemo(() => {
    if (!samples.length) return { points: [], line: '', area: '', maxMs: 10 };
    const maxMs = Math.max(5, Math.ceil(Math.max(...samples.map((s) => s.ms)) * 1.25));
    const innerW = SPARK_W - SPARK_PAD * 2;
    const innerH = SPARK_H - SPARK_PAD * 2;
    const denom = Math.max(1, samples.length - 1);
    const points = samples.map((s, idx) => {
      const x = samples.length === 1 ? SPARK_W / 2 : SPARK_PAD + (idx / denom) * innerW;
      const y = SPARK_PAD + innerH - (Math.min(s.ms, maxMs) / maxMs) * innerH;
      return { ...s, x, y, idx };
    });
    const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const baseY = SPARK_PAD + innerH;
    const area =
      points.length > 1
        ? `${line} L${points[points.length - 1].x.toFixed(1)},${baseY.toFixed(1)} L${points[0].x.toFixed(1)},${baseY.toFixed(1)} Z`
        : '';
    return { points, line, area, maxMs };
  }, [samples]);

  function scrubClientX(clientX: number, clientY = 0) {
    const svg = svgRef.current;
    if (!svg || !samples.length) return;
    if (samples.length === 1) {
      setSelectedIndex(0);
      return;
    }
    const ctm = svg.getScreenCTM?.();
    const rect = svg.getBoundingClientRect();
    const svgX = ctm
      ? new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse()).x
      : ((clientX - rect.left) / Math.max(1, rect.width)) * SPARK_W;
    const ratio = Math.max(0, Math.min(1, (svgX - SPARK_PAD) / Math.max(1, SPARK_W - SPARK_PAD * 2)));
    setSelectedIndex(Math.round(ratio * (samples.length - 1)));
  }

  function onSparkKey(e: React.KeyboardEvent<SVGSVGElement>) {
    if (!samples.length) return;
    const max = samples.length - 1;
    let next = currentIdx;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = Math.max(0, currentIdx - 1);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = Math.min(max, currentIdx + 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = max;
    else if (e.key === 'Escape') {
      setSelectedIndex(max);
      return;
    } else return;
    e.preventDefault();
    setSelectedIndex(next);
  }

  return (
    <div className="stack homelab">
      <header className="page-head">
        <div>
          <span className="os-coord font-mono">03 // HOME LAB · NODE TELEMETRY</span>
          <h1>Home Lab</h1>
        </div>
        <div className="tools">
          <span className="pill font-mono" data-tone={probeError ? 'bad' : 'good'}>
            {probeError ? 'PROBE ERR' : `RTT ${latestMs ? latestMs.toFixed(1) + 'ms' : '—'}`}
          </span>
          <button
            type="button"
            className="nx-action"
            disabled={loading}
            onClick={() => void runProbe()}
          >
            <RefreshCw />
            {loading ? 'Probing…' : 'Probe'}
          </button>
          <button
            type="button"
            className="nx-link"
            onClick={() => openNote('03-Work/Home-Lab-Nexus.md')}
          >
            <BookOpen />
            Open notes
          </button>
        </div>
      </header>

      <section className="panel section-card reticle-panel stack" data-motion="card">
        <header className="nx-head">
          <h2>
            <Activity />
            Homeserver RTT Probe
          </h2>
          <span className="font-mono nx-muted">
            /api/health · {samples.length} {samples.length === 1 ? 'sample' : 'samples'} · avg {avgMs ? `${avgMs}ms` : '—'}
          </span>
        </header>

        {probeError && (
          <p role="alert" className="font-mono">
            Probe failed: {probeError}
          </p>
        )}

        {samples.length === 0 ? (
          <p className="empty">
            {loading ? 'Measuring local homeserver latency…' : 'No latency samples recorded yet.'}
          </p>
        ) : (
          <div className="rtt-console" data-prevent-drag="true">
            <div className="velocity-readout font-mono" aria-live="polite">
              <span>{activeSample ? `${activeSample.time} · ${activeSample.ms.toFixed(1)} ms` : '—'}</span>
              <span>MAX {maxObservedMs.toFixed(1)} ms · PORT {data.system.port}</span>
            </div>
            <svg
              ref={svgRef}
              className="velocity-svg rtt-svg"
              viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
              role="slider"
              tabIndex={0}
              aria-label="Homeserver health latency sparkline"
              aria-valuemin={0}
              aria-valuemax={Math.max(0, samples.length - 1)}
              aria-valuenow={Math.max(0, currentIdx)}
              aria-valuetext={activeSample ? `${activeSample.time}, ${activeSample.ms.toFixed(1)} milliseconds` : 'No samples'}
              onKeyDown={onSparkKey}
              onPointerDown={(e) => scrubClientX(e.clientX, e.clientY)}
              onPointerMove={(e) => {
                if (e.buttons > 0 || e.pointerType !== 'touch') scrubClientX(e.clientX, e.clientY);
              }}
            >
              {[0.33, 0.66, 1].map((f) => {
                const y = SPARK_PAD + (SPARK_H - SPARK_PAD * 2) * (1 - f);
                return (
                  <line
                    key={f}
                    x1={SPARK_PAD}
                    x2={SPARK_W - SPARK_PAD}
                    y1={y}
                    y2={y}
                    className="velocity-gridline"
                  />
                );
              })}
              {spark.area && <path d={spark.area} className="velocity-area" />}
              {spark.line && <path d={spark.line} className="velocity-line" />}
              {spark.points.map((pt) => (
                <circle
                  key={pt.id}
                  cx={pt.x}
                  cy={pt.y}
                  r={pt.idx === currentIdx ? 4.5 : 2.5}
                  className={pt.idx === currentIdx ? 'velocity-dot' : 'rtt-node'}
                />
              ))}
              {currentIdx >= 0 && spark.points[currentIdx] && (
                <motion.line
                  y1={SPARK_PAD}
                  y2={SPARK_H - SPARK_PAD}
                  className="velocity-crosshair"
                  initial={false}
                  animate={{ x1: spark.points[currentIdx].x, x2: spark.points[currentIdx].x }}
                  transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 36 }}
                />
              )}
            </svg>
          </div>
        )}
      </section>

      <div className="homelab-meters">
        <section className="panel section-card stack" data-motion="card">
          <div className="nx-head">
            <h3>AI Budget Ledger</h3>
            <span className="font-mono nx-muted">{data.cost.activeProvider}</span>
          </div>
          <div className="homelab-stat font-mono">
            <strong>${data.cost.totalCostUsd.toFixed(4)}</strong>
            <span>/ ${data.cost.budgetLimitUsd.toFixed(2)}</span>
          </div>
          <SegmentedLedMeter
            value={data.cost.totalCostUsd}
            max={Math.max(0.01, data.cost.budgetLimitUsd)}
            label="AI budget usage"
            tone={data.cost.overBudget ? 'bad' : budgetPct > 75 ? 'warn' : 'good'}
            readout={`[${Math.min(100, Math.round(budgetPct))}%]`}
          />
          <small className="font-mono">{data.cost.totalCalls} {data.cost.totalCalls === 1 ? 'call' : 'calls'} · {data.cost.totalInputTokens + data.cost.totalOutputTokens} tok</small>
        </section>

        <section className="panel section-card stack" data-motion="card">
          <div className="nx-head">
            <h3>CamTech ICS</h3>
            <span className="pill" data-tone={data.system.calendarError ? 'bad' : 'good'}>
              {data.system.calendarError ? 'Error' : 'Loaded'}
            </span>
          </div>
          <div className="homelab-stat font-mono">
            <strong><SubtleNumber value={data.system.calendarEventCount} /></strong>
            <span>entries</span>
          </div>
          <SegmentedLedMeter
            value={data.system.calendarEventCount}
            max={Math.max(data.system.calendarEventCount, 120)}
            label="CamTech calendar entries"
            tone={data.system.calendarError ? 'bad' : 'good'}
            readout={`[${data.system.calendarEventCount}]`}
          />
          <small className="font-mono">{data.system.calendarError ?? 'Asia/Phnom_Penh'}</small>
        </section>

        <section className="panel section-card stack" data-motion="card">
          <div className="nx-head">
            <h3>Vault Notes</h3>
            <span className="font-mono nx-muted">myvault/</span>
          </div>
          <div className="homelab-stat font-mono">
            <strong><SubtleNumber value={totalNotes} /></strong>
            <span>files</span>
          </div>
          <SegmentedLedMeter
            value={normalNotes}
            max={Math.max(1, totalNotes)}
            label="Public vs private vault files"
            tone="neutral"
            readout={`[${normalNotes}/${totalNotes}]`}
          />
          <small className="font-mono">{normalNotes} normal · {privateNotes} private</small>
        </section>

        <section className="panel section-card stack" data-motion="card">
          <div className="nx-head">
            <h3>/homelab Subtasks</h3>
            <span className="font-mono nx-muted">{homelabSummary?.openTasks ?? 0} open</span>
          </div>
          <div className="homelab-stat font-mono">
            <strong><SubtleNumber value={homelabSummary?.doneSubtasks ?? 0} /></strong>
            <span>/ {homelabSummary?.totalSubtasks ?? 0} done</span>
          </div>
          <SegmentedLedMeter
            value={homelabSummary?.doneSubtasks ?? 0}
            max={Math.max(1, homelabSummary?.totalSubtasks ?? 0)}
            label="Home Lab subtask readiness"
            tone={
              (homelabSummary?.totalSubtasks ?? 0) > 0 &&
              homelabSummary?.doneSubtasks === homelabSummary?.totalSubtasks
                ? 'good'
                : 'neutral'
            }
            readout={`[${homelabSummary?.doneSubtasks ?? 0}/${homelabSummary?.totalSubtasks ?? 0}]`}
          />
          <small className="font-mono">{homelabSummary?.doneTasks ?? 0} completed tasks</small>
        </section>
      </div>

      <div className="columns">
        <section className="panel section-card stack" data-motion="card">
          <header className="nx-head">
            <h2>
              <Wifi />
              Network & iPhone Web Clip
            </h2>
            <span className="font-mono nx-muted">PORT {data.system.port}</span>
          </header>
          <div className="stack">
            <div className="os-net-row">
              <small className="font-mono">LOCALHOST</small>
              <div className="tools">
                <code className="grow">{data.system.localhostUrl}</code>
                <CopyButton value={data.system.localhostUrl} />
              </div>
            </div>
            <div className="os-net-row">
              <small className="font-mono">LAN ENDPOINTS</small>
              {data.system.lanUrls.length === 0 ? (
                <p className="empty">No LAN IPv4 addresses detected.</p>
              ) : (
                data.system.lanUrls.map((url) => (
                  <div className="tools" key={url}>
                    <code className="grow">{url}</code>
                    <CopyButton value={url} />
                  </div>
                ))
              )}
            </div>
            <small className="nx-muted">
              Open a LAN endpoint in Safari on the same Wi-Fi, tap Share, then Add to Home Screen.
            </small>
          </div>
        </section>

        <section className="panel section-card stack" data-motion="card">
          <header className="nx-head">
            <h2>
              <Server />
              /homelab Queue
            </h2>
            <span className="font-mono nx-muted">{homelabTasks.length} open</span>
          </header>
          <Capture slug="homelab" active={active} />
          {homelabTasks.length === 0 ? (
            <p className="empty">No open tasks in /homelab.</p>
          ) : (
            homelabTasks.map((t) => <TaskRow key={t.id} task={t} morphable={active} />)
          )}
        </section>
      </div>
    </div>
  );
}
