import { useEffect, useRef, type ComponentType } from 'react';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionValue,
} from 'motion/react';
import {
  LayoutDashboard,
  FolderKanban,
  Server,
  Calendar,
  Compass,
  BookOpen,
  Plus,
  MessageSquare,
  Ellipsis,
  Settings,
  X,
} from 'lucide-react';
import { dockProximitySpring, shellSpring } from '../lib/motion';
import { Modal } from './Modal';

export interface WorkspaceSpec {
  id: 'home' | 'projects' | 'homelab' | 'planner' | 'research' | 'vault';
  index: number;
  code: string;
  label: string;
  shortLabel: string;
  hash: string;
  icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean }>;
}

export const WORKSPACES: readonly WorkspaceSpec[] = [
  { id: 'home', index: 0, code: '01 // TODAY', label: '01 · Today', shortLabel: 'Today', hash: '#home', icon: LayoutDashboard },
  { id: 'projects', index: 1, code: '02 // PROJECTS', label: '02 · Projects', shortLabel: 'Projects', hash: '#projects', icon: FolderKanban },
  { id: 'homelab', index: 2, code: '03 // HOME LAB', label: '03 · Home Lab', shortLabel: 'Home Lab', hash: '#homelab', icon: Server },
  { id: 'planner', index: 3, code: '04 // CALENDAR', label: '04 · Calendar', shortLabel: 'Calendar', hash: '#planner', icon: Calendar },
  { id: 'research', index: 4, code: '05 // RESEARCH', label: '05 · Research', shortLabel: 'Research', hash: '#research', icon: Compass },
  { id: 'vault', index: 5, code: '06 // VAULT', label: '06 · Vault', shortLabel: 'Vault', hash: '#vault', icon: BookOpen },
] as const;

function DesktopDockItem({
  mouseX,
  label,
  shortcut,
  active,
  badge,
  disabled,
  icon: Icon,
  onClick,
}: {
  mouseX: MotionValue<number>;
  label: string;
  shortcut?: string;
  active?: boolean;
  badge?: number;
  disabled?: boolean;
  icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean }>;
  onClick: () => void;
}) {
  const slotRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const distance = useTransform(mouseX, (x) => {
    const slot = slotRef.current;
    return slot ? x - slot.offsetLeft - slot.offsetWidth / 2 : Infinity;
  });
  const targetScale = useTransform(distance, [-120, 0, 120], [1, 1.3, 1]);
  const scale = useSpring(targetScale, dockProximitySpring);

  return (
    <div className="os-dock-slot" ref={slotRef}>
      <button
        type="button"
        className="os-dock-btn"
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        disabled={disabled}
        onClick={onClick}
      >
        <motion.span className="os-dock-face" style={reduced ? undefined : { scale }}>
          <Icon size={19} aria-hidden />
        </motion.span>
        {badge !== undefined && badge > 0 && (
          <span className="os-dock-badge font-mono" aria-label={`${badge} open`}>
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </button>
      <span className="os-dock-tooltip font-mono" role="tooltip">
        {label}
        {shortcut && <kbd>{shortcut}</kbd>}
      </span>

      <div className="os-dock-pip-track" aria-hidden="true">
        {active && (
          <motion.span
            layoutId="os-dock-pip"
            className="os-dock-pip"
            transition={reduced ? { duration: 0 } : shellSpring}
          />
        )}
      </div>
    </div>
  );
}

export function OsDock({
  activeIndex,
  openTaskCount,
  disabled,
  onSelectWorkspace,
  onAddTask,
  onOpenAsk,
  onOpenSettings,
  moreOpen,
  onToggleMore,
}: {
  activeIndex: number;
  openTaskCount: number;
  disabled: boolean;
  onSelectWorkspace: (index: number) => void;
  onAddTask: () => void;
  onOpenAsk: () => void;
  onOpenSettings: () => void;
  moreOpen: boolean;
  onToggleMore: (open: boolean) => void;
}) {
  const mouseX = useMotionValue(Infinity);
  const reduced = useReducedMotion();
  const mobilePrimary = WORKSPACES.slice(0, 4);
  const moreActive = activeIndex >= 4 || moreOpen;

  useEffect(() => {
    if (!moreOpen) return;
    const mobile = window.matchMedia('(max-width: 768px)');
    function closeOnDesktop() {
      if (mobile.matches) return;
      onToggleMore(false);
      requestAnimationFrame(() => {
        document.querySelector<HTMLButtonElement>('.os-tab[aria-selected="true"]')?.focus({ preventScroll: true });
      });
    }
    closeOnDesktop();
    mobile.addEventListener('change', closeOnDesktop);
    return () => mobile.removeEventListener('change', closeOnDesktop);
  }, [moreOpen, onToggleMore]);

  return (
    <>
      <nav
        className="os-dock-desktop"
        aria-label="Workspace dock"
        onPointerMove={(e) => {
          if (reduced || e.pointerType !== 'mouse') return;
          const dock = e.currentTarget;
          mouseX.set(e.clientX - dock.getBoundingClientRect().left - dock.clientLeft);
        }}
        onPointerLeave={() => mouseX.set(Infinity)}
      >
        {WORKSPACES.map((ws) => (
          <DesktopDockItem
            key={ws.id}
            mouseX={mouseX}
            label={ws.shortLabel}
            shortcut={`⌥${ws.index + 1}`}
            active={activeIndex === ws.index}
            badge={ws.id === 'home' ? openTaskCount : undefined}
            icon={ws.icon}
            onClick={() => onSelectWorkspace(ws.index)}
          />
        ))}
        <span className="os-dock-divider" aria-hidden="true" />
        <DesktopDockItem
          mouseX={mouseX}
          label="Add task"
          shortcut="/"
          disabled={disabled}
          icon={Plus}
          onClick={onAddTask}
        />
        <DesktopDockItem
          mouseX={mouseX}
          label="Ask OS"
          shortcut="⌘K"
          disabled={disabled}
          icon={MessageSquare}
          onClick={onOpenAsk}
        />
      </nav>

      <nav className="os-dock-mobile" aria-label="Workspace shortcuts">
        {mobilePrimary.map((ws) => {
          const Icon = ws.icon;
          const active = activeIndex === ws.index && !moreOpen;
          return (
            <button
              key={ws.id}
              type="button"
              className="os-mobile-btn"
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                onToggleMore(false);
                onSelectWorkspace(ws.index);
              }}
            >
              <Icon size={20} aria-hidden />
              <span>{ws.shortLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          className="os-mobile-btn"
          data-more-trigger="true"
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
          aria-controls={moreOpen ? 'os-more-sheet' : undefined}
          aria-current={moreActive ? 'page' : undefined}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            onToggleMore(true);
          }}
        >
          <Ellipsis size={20} aria-hidden />
          <span>More</span>
        </button>
      </nav>

      {moreOpen && (
        <MobileMoreSheet
          activeIndex={activeIndex}
          disabled={disabled}
          onClose={() => onToggleMore(false)}
          onSelectWorkspace={(idx) => {
            onToggleMore(false);
            onSelectWorkspace(idx);
          }}
          onOpenAsk={() => {
            onToggleMore(false);
            onOpenAsk();
          }}
          onOpenSettings={() => {
            onToggleMore(false);
            onOpenSettings();
          }}
        />
      )}
    </>
  );
}

function MobileMoreSheet({
  activeIndex,
  disabled,
  onClose,
  onSelectWorkspace,
  onOpenAsk,
  onOpenSettings,
}: {
  activeIndex: number;
  disabled: boolean;
  onClose: () => void;
  onSelectWorkspace: (index: number) => void;
  onOpenAsk: () => void;
  onOpenSettings: () => void;
}) {
  return (
    <Modal
      id="os-more-sheet"
      className="os-more-sheet"
      role="dialog"
      aria-modal="true"
      aria-label="More destinations"
      onClose={onClose}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key !== 'Tab') return;
        const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled');
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (document.activeElement !== (event.shiftKey ? first : last)) return;
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }}
    >
      <div className="os-more-sheet-inner">
        <header className="nx-head">
          <h2 className="font-mono">MORE // DESTINATIONS</h2>
          <button type="button" className="icon-btn" aria-label="Close more menu" onClick={onClose}>
            <X />
          </button>
        </header>
        <div className="os-more-grid">
          <button
            type="button"
            className="os-more-item"
            aria-current={activeIndex === 5 ? 'page' : undefined}
            onClick={() => onSelectWorkspace(5)}
          >
            <BookOpen size={20} aria-hidden />
            <div>
              <strong>Vault</strong>
              <small>06 · Two-way Markdown</small>
            </div>
          </button>
          <button
            type="button"
            className="os-more-item"
            aria-current={activeIndex === 4 ? 'page' : undefined}
            onClick={() => onSelectWorkspace(4)}
          >
            <Compass size={20} aria-hidden />
            <div>
              <strong>Research</strong>
              <small>05 · Bracket & Lab</small>
            </div>
          </button>
          <button
            type="button"
            className="os-more-item"
            disabled={disabled}
            onClick={onOpenAsk}
          >
            <MessageSquare size={20} aria-hidden />
            <div>
              <strong>Ask OS</strong>
              <small>Action · Socratic · Debug</small>
            </div>
          </button>
          <button
            type="button"
            className="os-more-item"
            onClick={onOpenSettings}
          >
            <Settings size={20} aria-hidden />
            <div>
              <strong>Settings</strong>
              <small>Calendar · Web Clip · Reset</small>
            </div>
          </button>
        </div>
      </div>
    </Modal>
  );
}
