import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { useWorkspace } from '../lib/workspace';

// Keep the exiting child mounted through its own CSS animation, including native dialogs.
export function Presence({ children }: { children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const last = useRef<ReactNode>(null);
  const [mounted, setMounted] = useState(!!children);
  useLayoutEffect(() => {
    if (children) {
      last.current = children;
      setMounted(true);
      return;
    }
    const animations = host.current?.firstElementChild?.getAnimations() ?? [];
    const finish = () => {
      last.current = null;
      setMounted(false);
    };
    if (!animations.length) return finish();
    let current = true;
    void Promise.allSettled(animations.map(a => a.finished)).then(() => {
      if (current) finish();
    });
    return () => { current = false; };
  }, [children]);
  if (!children && !mounted) return null;
  return <div className="t-presence" ref={host} data-closing={!children} inert={!children}>
    {children || last.current}
  </div>;
}

export function SubtleNumber({ value }: { value: number }) {
  const [previous, setPrevious] = useState(value);
  const [old, setOld] = useState(value);
  if (previous !== value) {
    setOld(previous);
    setPrevious(value);
  }
  const digits = String(value);
  const before = String(old).padStart(digits.length).slice(-digits.length);
  return <span aria-live="polite" aria-atomic="true" className="t-subtle-number is-animating"
    style={{ '--subtle-dir': value < old ? -1 : 1 } as CSSProperties}>
    <span className="sr-only">{digits}</span>
    {Array.from(digits, (digit, i) => (
      <span key={digits.length - i + ':' + digit} aria-hidden className="t-subtle-slot">
        {digit === before[i] ? digit : <>
          <span className="t-subtle-new">{digit}</span>
          <span className="t-subtle-old">{before[i]}</span>
        </>}
      </span>
    ))}
  </span>;
}

export function Accordion({ title, defaultOpen = false, children }: {
  title: ReactNode; defaultOpen?: boolean; children: ReactNode;
}) {
  const [open, toggle] = useState(defaultOpen);
  const id = useId();
  return <div className="t-acc" data-open={open}>
    <button type="button" className="t-acc-trigger" aria-expanded={open} aria-controls={id} onClick={() => toggle(!open)}>
      <svg className="t-acc-chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden>
        <path d="M4 6L8 10L12 6" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" fill="none" />
      </svg>
      {title}
    </button>
    <div id={id} className="t-acc-panel" inert={!open}>
      <div className="t-acc-panel-inner">{children}</div>
    </div>
  </div>;
}

const checkLength = Math.ceil(Math.hypot(3, 3) + Math.hypot(6, 6)) + 1;
export function StrokeCheck({ checked, label, onChange, children, disabled }: {
  checked: boolean; label: string; onChange: () => void; children?: ReactNode; disabled?: boolean;
}) {
  return <button type="button" role="checkbox" className="t-check" aria-label={label}
    disabled={disabled} aria-checked={checked} onClick={onChange}>
    <svg viewBox="0 0 16 16" aria-hidden style={{ '--check-len': checkLength } as CSSProperties}>
      <path d="M3.5 8L6.5 11L12.5 5" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
    {children}
  </button>;
}

export function TiltCard({ href, featured, children }: { href: string; featured: boolean; children: ReactNode }) {
  return <a href={href} className="t-tilt t-learn" data-featured={featured}
    onPointerMove={e => {
      if (e.pointerType === 'touch' || !matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches) return;
      const el = e.currentTarget;
      const box = el.getBoundingClientRect();
      const x = (e.clientX - box.left) / box.width;
      const y = (e.clientY - box.top) / box.height;
      const max = 10;
      el.style.setProperty('--tilt-rx', (0.5 - y) * 2 * max + 'deg');
      el.style.setProperty('--tilt-ry', (x - 0.5) * 2 * max + 'deg');
      el.style.setProperty('--tilt-gx', x * 100 + '%');
      el.style.setProperty('--tilt-gy', y * 100 + '%');
      el.classList.add('is-hover');
    }}
    onPointerLeave={e => {
      e.currentTarget.classList.remove('is-hover');
      e.currentTarget.style.removeProperty('--tilt-rx');
      e.currentTarget.style.removeProperty('--tilt-ry');
    }}>
    <div className="t-tilt-card panel section-card">
      {children}
      <span className="t-tilt-glare" aria-hidden />
    </div>
  </a>;
}

const twinkle = [7, 2, 11, 5, 14, 9, 0, 12, 3, 15, 6, 10, 13, 1, 8, 4];
const orbit = [1, 2, 7, 11, 14, 13, 8, 4];
export function MatrixLoader({ variant = 'scan' }: { variant?: 'scan' | 'orbit' | 'pulse' | 'twinkle' }) {
  return <span className="t-matrix" data-variant={variant} aria-hidden>
    {twinkle.map((order, i) => {
      const phase = variant === 'twinkle' ? order / 16 : variant === 'orbit' ? orbit.indexOf(i) / 8
        : variant === 'scan' ? (i % 4) / 10 : [5, 6, 9, 10].includes(i) ? 0 : 0.16;
      return <i key={i} style={phase < 0 ? { animation: 'none' } : { animationDelay: 'calc(var(--matrix-cycle) * ' + phase + ')' }} />;
    })}
  </span>;
}

export function ThinkingStatus() {
  return <div role="status" aria-busy="true" className="tools t-think">
    <MatrixLoader variant="orbit" /><span>Waiting for a reply</span>
  </div>;
}

export function StreamingText({ text }: { text: string }) {
  return <>{text.split(/(\s+)/).map((word, i) => i % 2 ? word :
    <span className="t-stream-w" key={i} style={{ animationDelay: Math.min(i * 20, 280) + 'ms' }}>{word}</span>)}</>;
}

export function CopyButton({ value }: { value: string }) {
  const { notify } = useWorkspace();
  const [copied, setCopied] = useState(false);
  const timer = useRef<number>(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  return <button className="icon-btn t-copy" aria-label={'Copy ' + value} data-copied={copied} onClick={async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1500);
      notify('Address copied');
    } catch {
      notify('Clipboard unavailable. Select the address and copy it manually.');
    }
  }}>
    <span className="t-icon-swap" data-state={copied ? 'b' : 'a'}>
      <Copy className="t-icon" data-icon="a" /><Check className="t-icon" data-icon="b" />
    </span>
    <span className="t-copy-tip" aria-hidden>{copied ? 'Copied' : 'Copy'}</span>
  </button>;
}

export function AnimatedRow({ entering, leaving, children, onExit }: {
  entering: boolean; leaving: boolean; children: ReactNode; onExit: () => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!leaving) return;
    const animations = row.current!.getAnimations();
    if (!animations.length) return onExit();
    let current = true;
    void Promise.allSettled(animations.map(a => a.finished)).then(() => {
      if (current) onExit();
    });
    return () => { current = false; };
  }, [leaving, onExit]);
  return <div className="t-row" ref={row} data-new={entering || undefined} data-state={leaving ? 'closed' : 'open'} inert={leaving}>
    <div className="t-row-clip"><div className="t-row-inner">{children}</div></div>
  </div>;
}
