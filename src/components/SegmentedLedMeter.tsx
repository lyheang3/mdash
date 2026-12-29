import { motion, useReducedMotion } from 'motion/react';

export type LedTone = 'good' | 'warn' | 'bad' | 'neutral';

export function SegmentedLedMeter({
  value,
  max,
  label,
  readout,
  tone = 'good',
  segments = 16,
  compact = false,
}: {
  value: number;
  max: number;
  label: string;
  readout?: string;
  tone?: LedTone;
  segments?: number;
  compact?: boolean;
}) {
  const reduced = useReducedMotion();
  const safeMax = max > 0 ? max : 1;
  const clamped = Math.max(0, Math.min(value, safeMax));
  const ratio = max > 0 ? clamped / safeMax : 0;
  const litCount = ratio > 0 ? Math.max(1, Math.round(ratio * segments)) : 0;
  const displayReadout = readout ?? `[${Math.round(ratio * 100)}%]`;

  return (
    <div className={compact ? 'led-meter led-meter-compact' : 'led-meter'} data-tone={tone}>
      <div
        className="led-track"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Number(clamped.toFixed(4))}
        aria-valuetext={`${label}: ${displayReadout}`}
        style={{ gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: segments }, (_, index) => {
          const lit = index < litCount;
          return (
            <motion.span
              key={index}
              className="led-seg"
              data-lit={lit ? 'true' : 'false'}
              initial={false}
              animate={{
                opacity: lit ? 1 : 0.22,
                scaleY: lit ? 1 : 0.84,
              }}
              transition={
                reduced
                  ? { duration: 0 }
                  : {
                      type: 'spring',
                      stiffness: 420,
                      damping: 30,
                      delay: lit ? index * 0.012 : 0,
                    }
              }
            />
          );
        })}
      </div>
      <span className="led-readout font-mono">{displayReadout}</span>
    </div>
  );
}
