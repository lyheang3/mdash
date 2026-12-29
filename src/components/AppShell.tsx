import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  GraduationCap,
  Bot,
  Server,
  Briefcase,
  User,
  MessageSquare,
  Plus,
  Scan,
  Settings,
} from 'lucide-react';
import { shellSpring } from '../lib/motion';
import { getPhnomPenhClock } from '../lib/date';
import { PROJECTS, getProject } from '../lib/categories';
import { playGeneration } from '../lib/ui-generation';
import type { DashboardResponse } from '../types/domain';
import { WORKSPACES } from './OsDock';
import { FocusTimerPill } from './FocusTimerModule';

export const icons = { GraduationCap, Bot, Server, Briefcase, User };

export function currentView() {
  const hash = location.hash.slice(1);
  if (hash === 'wins' || hash === 'study' || hash === 'projects' || hash.startsWith('projects/')) return hash;
  if (hash === 'settings' || hash === 'more' || hash === 'design') return 'settings';
  if (hash === 'homelab') return 'homelab';
  return ['research', 'vault', 'planner'].includes(hash) ? hash : 'home';
}

export function workspaceIndexFor(view: string): number {
  if (view === 'home') return 0;
  if (view === 'projects' || view.startsWith('projects/') || view === 'study' || view === 'wins') return 1;
  if (view === 'homelab') return 2;
  if (view === 'planner') return 3;
  if (view === 'research') return 4;
  if (view === 'vault') return 5;
  return 0;
}

export function projectFor(view: string) {
  return getProject(view === 'wins' ? 'personal' : view.split('/')[1]) ?? PROJECTS[0];
}

export function Segments({
  label,
  items,
  index,
  onSelect,
  itemTestIds,
  disabled = false,
}: {
  label: string;
  items: readonly string[];
  index: number;
  onSelect: (n: number) => void;
  itemTestIds?: string[];
  disabled?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="nx-segments"
      style={{ '--count': items.length, '--index': index } as CSSProperties}
    >
      <span aria-hidden />
      {items.map((text, i) => (
        <button
          type="button"
          key={text}
          disabled={disabled}
          data-testid={itemTestIds?.[i]}
          aria-pressed={i === index}
          onClick={() => onSelect(i)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function Clock() {
  const [clock, set] = useState(() => getPhnomPenhClock().time);
  useEffect(() => {
    const id = setInterval(() => set(getPhnomPenhClock().time), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <time className="os-clock font-mono" title="Phnom Penh · UTC+7">
      {clock}
    </time>
  );
}

export function AppShell({
  activeIndex,
  data,
  timerSnapshotAt,
  focusOpen,
  onToggleFocus,
  offline,
  onSelectWorkspace,
  ask,
  add,
  onOpenSettings,
  children,
}: {
  activeIndex: number;
  data: DashboardResponse | null;
  timerSnapshotAt: number;
  focusOpen: boolean;
  onToggleFocus: () => void;
  offline: boolean;
  onSelectWorkspace: (index: number) => void;
  ask: () => void;
  add: () => void;
  onOpenSettings: () => void;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const stopScan = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => stopScan.current?.(), [activeIndex]);

  const activeWorkspace = WORKSPACES[activeIndex] ?? WORKSPACES[0];

  useLayoutEffect(() => {
    function revealActiveTab() {
      const tab = tabRefs.current[activeIndex];
      const list = tab?.parentElement;
      if (!tab || !list?.clientWidth) return;
      const bounds = list.getBoundingClientRect();
      const target = tab.getBoundingClientRect();
      const inset = 4;
      const left = target.left - bounds.left - inset;
      const right = target.right - bounds.right + inset;
      if (left < 0 || right > 0) list.scrollLeft += left < 0 ? left : right;
    }
    revealActiveTab();
    window.addEventListener('resize', revealActiveTab);
    return () => window.removeEventListener('resize', revealActiveTab);
  }, [activeIndex]);

  function handleTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, idx: number) {
    let next = -1;
    if (e.key === 'ArrowRight') next = (idx + 1) % WORKSPACES.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + WORKSPACES.length) % WORKSPACES.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = WORKSPACES.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onSelectWorkspace(next);
    tabRefs.current[next]?.focus({ preventScroll: true });
  }

  return (
    <div className="os-frame">
      <header className="os-topbar">
        <div className="os-brand">
          <svg className="os-mark" viewBox="0 0 36 36" aria-hidden="true">
            <path
              d="M17 17.2a2.6 2.6 0 0 1 2 0l13.4 6.9a1.45 1.45 0 0 1 0 2.6L19 33.5a2.6 2.6 0 0 1-2 0L3.6 26.7a1.45 1.45 0 0 1 0-2.6z"
              fill="currentColor"
            />
            <path
              d="M17 9.7a2.6 2.6 0 0 1 2 0l13.4 6.9a1.45 1.45 0 0 1 0 2.6L19 26a2.6 2.6 0 0 1-2 0L3.6 19.2a1.45 1.45 0 0 1 0-2.6z"
              fill="var(--side)"
              stroke="var(--side)"
              strokeWidth="4"
            />
            <path
              d="M17 9.7a2.6 2.6 0 0 1 2 0l13.4 6.9a1.45 1.45 0 0 1 0 2.6L19 26a2.6 2.6 0 0 1-2 0L3.6 19.2a1.45 1.45 0 0 1 0-2.6z"
              fill="currentColor"
              opacity=".7"
            />
            <path
              d="M17 2.2a2.6 2.6 0 0 1 2 0l13.4 6.9a1.45 1.45 0 0 1 0 2.6L19 18.5a2.6 2.6 0 0 1-2 0L3.6 11.7a1.45 1.45 0 0 1 0-2.6z"
              fill="var(--trim)"
              stroke="var(--side)"
              strokeWidth="2"
            />
          </svg>
          <strong className="os-brand-name font-mono">NEXUS OS</strong>
          <span className="os-mobile-ws font-mono">{activeWorkspace.shortLabel}</span>
        </div>

        <motion.div layoutScroll className="os-tablist" role="tablist" aria-label="Workspaces">
          {WORKSPACES.map((ws, idx) => {
            const selected = activeIndex === idx;
            return (
              <button
                key={ws.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                id={`os-tab-${ws.id}`}
                aria-selected={selected}
                aria-controls={`os-panel-${ws.id}`}
                tabIndex={selected ? 0 : -1}
                className="os-tab font-mono"
                onClick={() => onSelectWorkspace(idx)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
              >
                {selected && (
                  <motion.span
                    layoutId="os-workspace-pill"
                    className="os-tab-pill"
                    aria-hidden="true"
                    transition={reduced ? { duration: 0 } : shellSpring}
                  />
                )}
                <span className="os-tab-label">{ws.label}</span>
              </button>
            );
          })}
        </motion.div>

        <div className="os-controls">
          <FocusTimerPill
            timer={data?.focusTimer}
            snapshotAt={timerSnapshotAt}
            open={focusOpen}
            disabled={!data}
            focusTask={data?.focusTask}
            onOpen={onToggleFocus}
          />
          <span
            className="os-sys-pill pill font-mono"
            data-tone={offline ? 'warn' : 'good'}
            title={offline ? 'Homeserver offline' : 'Homeserver online · Phnom Penh UTC+7'}
          >
            {offline ? 'SYS:OFF' : 'SYS:OK'}
          </span>
          <Clock />
          <button
            type="button"
            className="icon-btn"
            aria-label="Blueprint scan"
            title="Blueprint scan"
            disabled={!data}
            onClick={() => {
              stopScan.current?.();
              const activeSlide = document.querySelector<HTMLElement>('.embla__slide[data-active="true"]');
              stopScan.current = playGeneration(activeSlide ?? document.getElementById('workspace-stage'), 'scan');
            }}
          >
            <Scan />
          </button>
          <button
            type="button"
            className="nx-action os-add-btn"
            disabled={!data}
            onClick={add}
            title="Add task (/)"
          >
            <Plus />
            <span>Add</span>
            <kbd>/</kbd>
          </button>
          <button
            type="button"
            className="nx-action os-ask-btn"
            disabled={!data}
            aria-label="Ask OS"
            title="Ask OS (⌘K)"
            onClick={ask}
          >
            <MessageSquare />
            <span>Ask OS</span>
            <kbd>⌘K</kbd>
          </button>
          <button
            type="button"
            className="icon-btn os-desktop-only"
            aria-label="Settings"
            title="Settings"
            onClick={onOpenSettings}
          >
            <Settings />
          </button>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        onFocus={(event) => {
          if (!event.target.matches('.embla__slide :focus-visible')) return;
          const clearance = parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom);
          const overlap = event.target.getBoundingClientRect().bottom + clearance - window.innerHeight;
          if (overlap > 0) window.scrollBy({ top: overlap, behavior: 'instant' });
        }}
      >
        {children}
      </main>
    </div>
  );
}
