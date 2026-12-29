import { useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { formatShortYmd } from '../lib/date';
import type { ActivityDayCell } from '../types/domain';

const VIEW_W = 560;
const VIEW_H = 148;
const PAD_X = 8;
const PAD_TOP = 16;
const PAD_BOTTOM = 16;

function describeCell(cell: ActivityDayCell) {
  if (cell.state === 'pre_epoch') return `${formatShortYmd(cell.ymd)} · Before start`;
  return `${formatShortYmd(cell.ymd)} · ${cell.completedTasks} tasks · ${cell.completedSubtasks} subtasks · ${cell.completedHabits} habits · ${cell.plannedTasks} planned`;
}

export function InteractiveVelocityChart({
  grid,
  todayDate,
  selectedYmd,
  onSelectYmd,
}: {
  grid: ActivityDayCell[];
  todayDate: string;
  selectedYmd: string;
  onSelectYmd: (ymd: string) => void;
}) {
  const reduced = useReducedMotion();
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragging, setDragging] = useState(false);

  const activeIndex = useMemo(() => {
    const idx = grid.findIndex((c) => c.ymd === selectedYmd);
    if (idx >= 0) return idx;
    const todayIdx = grid.findIndex((c) => c.ymd === todayDate);
    return todayIdx >= 0 ? todayIdx : Math.max(0, grid.length - 1);
  }, [grid, selectedYmd, todayDate]);

  const plot = useMemo(() => {
    const count = Math.max(1, grid.length);
    const maxPoints = Math.max(4, ...grid.map((c) => Math.max(c.totalPoints, c.plannedTasks)));
    const innerW = VIEW_W - PAD_X * 2;
    const innerH = VIEW_H - PAD_TOP - PAD_BOTTOM;
    const stepX = count > 1 ? innerW / (count - 1) : 0;

    const points = grid.map((cell, index) => {
      const x = PAD_X + index * stepX;
      const val = cell.state === 'pre_epoch' ? 0 : cell.totalPoints;
      const y = PAD_TOP + innerH - (val / maxPoints) * innerH;
      const barH = Math.max(val > 0 ? 4 : 0, (val / maxPoints) * innerH);
      return { cell, index, x, y, val, barH };
    });

    const linePath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');
    const baseY = PAD_TOP + innerH;
    const areaPath = points.length
      ? `${linePath} L${points[points.length - 1].x.toFixed(1)},${baseY.toFixed(1)} L${points[0].x.toFixed(1)},${baseY.toFixed(1)} Z`
      : '';

    return { points, maxPoints, innerH, baseY, linePath, areaPath, barWidth: Math.max(2, stepX * 0.56) };
  }, [grid]);

  if (!grid.length) {
    return <p className="empty">No activity dates available.</p>;
  }

  const activePoint = plot.points[activeIndex] ?? plot.points[plot.points.length - 1];

  function selectByClientX(clientX: number, clientY = 0) {
    const svg = svgRef.current;
    if (!svg || !grid.length) return;
    const ctm = svg.getScreenCTM?.();
    const rect = svg.getBoundingClientRect();
    const svgX = ctm
      ? new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse()).x
      : ((clientX - rect.left) / Math.max(1, rect.width)) * VIEW_W;
    const ratio = Math.max(0, Math.min(1, (svgX - PAD_X) / Math.max(1, VIEW_W - PAD_X * 2)));
    const idx = Math.round(ratio * (grid.length - 1));
    if (grid[idx]) onSelectYmd(grid[idx].ymd);
  }

  function handleKeyDown(e: React.KeyboardEvent<SVGSVGElement>) {
    const max = grid.length - 1;
    let next = activeIndex;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = Math.max(0, activeIndex - 1);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = Math.min(max, activeIndex + 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = max;
    else if (e.key === 'Escape') {
      const todayIdx = grid.findIndex((c) => c.ymd === todayDate);
      if (todayIdx >= 0) onSelectYmd(grid[todayIdx].ymd);
      return;
    } else {
      return;
    }
    e.preventDefault();
    if (grid[next]) onSelectYmd(grid[next].ymd);
  }

  const tickIndices = [0, Math.floor((grid.length - 1) * 0.33), Math.floor((grid.length - 1) * 0.66), grid.length - 1];

  return (
    <div className="velocity-chart" data-prevent-drag="true">
      <div className="velocity-readout font-mono" aria-live="polite">
        <span className="velocity-date">{activePoint.cell.ymd}</span>
        <span>
          {activePoint.cell.state === 'pre_epoch'
            ? 'PRE-EPOCH'
            : `${activePoint.cell.completedTasks} tasks · ${activePoint.cell.completedSubtasks} subtasks · ${activePoint.cell.completedHabits} habits · ${activePoint.cell.plannedTasks} planned`}
        </span>
      </div>

      <svg
        ref={svgRef}
        className="velocity-svg"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="slider"
        tabIndex={0}
        aria-label="16-week activity velocity"
        aria-valuemin={0}
        aria-valuemax={grid.length - 1}
        aria-valuenow={activeIndex}
        aria-valuetext={describeCell(activePoint.cell)}
        onKeyDown={handleKeyDown}
        onPointerDown={(e) => {
          setDragging(true);
          e.currentTarget.setPointerCapture?.(e.pointerId);
          selectByClientX(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (dragging || e.pointerType !== 'touch') selectByClientX(e.clientX, e.clientY);
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
      >
        {[0.25, 0.5, 0.75, 1].map((frac) => {
          const y = PAD_TOP + plot.innerH * (1 - frac);
          return (
            <line
              key={frac}
              x1={PAD_X}
              x2={VIEW_W - PAD_X}
              y1={y}
              y2={y}
              className="velocity-gridline"
            />
          );
        })}

        {plot.points.map((pt) => (
          <rect
            key={pt.cell.ymd}
            x={pt.x - plot.barWidth / 2}
            y={plot.baseY - pt.barH}
            width={plot.barWidth}
            height={pt.barH}
            className="velocity-bar"
            data-active={pt.index === activeIndex ? 'true' : 'false'}
            data-state={pt.cell.state}
          />
        ))}

        {plot.areaPath && <path d={plot.areaPath} className="velocity-area" />}
        {plot.linePath && <path d={plot.linePath} className="velocity-line" />}

        <motion.line
          y1={PAD_TOP - 4}
          y2={plot.baseY + 4}
          className="velocity-crosshair"
          initial={false}
          animate={{ x1: activePoint.x, x2: activePoint.x }}
          transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 36 }}
        />
        <motion.circle
          r={4}
          className="velocity-dot"
          initial={false}
          animate={{ cx: activePoint.x, cy: activePoint.y }}
          transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 36 }}
        />
      </svg>

      <div className="velocity-axis font-mono" aria-hidden="true">
        {tickIndices.map((idx) => (
          <span key={idx}>{formatShortYmd(grid[idx].ymd)}</span>
        ))}
      </div>
    </div>
  );
}
