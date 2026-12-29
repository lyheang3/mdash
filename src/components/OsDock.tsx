import { useEffect, useRef, useState, type ComponentType } from 'react';
import {
  AnimatePresence,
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
  const ref = useRef<HTMLButtonElement>(null);
  const reduced = useReducedMotion();
  const [hovered, setHovered] = useState(false);

  const distance = useTransform(mouseX, (val) => {
    const bounds = ref.current?.getBoundingClientRect() ?? { x: 0, width: 0 };
    return val - bounds.x - bounds.width / 2;
  });

  const sizeSync = useTransform(distance, [-140, 0, 140], [42, 58, 42]);
  const size = useSpring(sizeSync, { mass: 0.1, stiffness: 170, damping: 14 });

  return (
    <div className="os-dock-slot">
      <AnimatePresence>
        {hovered && (
          <motion.span
            className="os-dock-tooltip font-mono"
            role="tooltip"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.96 }}
            transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 32 }}
          >
            {label}
            {shortcut && <kbd>{shortcut}</kbd>}
          </motion.span>
        )}
      </AnimatePresence>

      <motion.button
        ref={ref}
        type="button"
        className="os-dock-btn"
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        disabled={disabled}
        style={reduced ? undefined : { width: size, height: size }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        onClick={onClick}
      >
        <Icon size={19} aria-hidden />
        {badge !== undefined && badge > 0 && (
          <span className="os-dock-badge font-mono" aria-label={`${badge} open`}>
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </motion.button>

      <div className="os-dock-pip-track" aria-hidden="true">
        {active && (
          <motion.span
            layoutId="os-dock-pip"
            className="os-dock-pip"
            transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 32 }}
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
  const mobilePrimary = WORKSPACES.slice(0, 4);
  const moreActive = activeIndex >= 4 || moreOpen;

  return (
    <>
      <nav
        className="os-dock-desktop"
        aria-label="Workspace dock"
        onMouseMove={(e) => mouseX.set(e.clientX)}
        onMouseLeave={() => mouseX.set(Infinity)}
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
          aria-current={moreActive ? 'page' : undefined}
          onClick={() => onToggleMore(!moreOpen)}
        >
          <Ellipsis size={20} aria-hidden />
          <span>More</span>
        </button>
      </nav>

      <AnimatePresence>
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
      </AnimatePresence>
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
  const reduced = useReducedMotion();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const raw = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const validOpener = raw && raw !== document.body && raw !== document.documentElement ? raw : null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (validOpener?.isConnected) validOpener.focus();
      else document.querySelector<HTMLButtonElement>('[data-more-trigger="true"]')?.focus();
    };
  }, [onClose]);

  return (
    <motion.div
      className="os-sheet-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={reduced ? { duration: 0 } : { duration: 0.16 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.section
        className="os-more-sheet panel"
        role="dialog"
        aria-label="More destinations"
        initial={reduced ? { opacity: 1 } : { opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduced ? { opacity: 0 } : { opacity: 0, y: 24 }}
        transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 34 }}
      >
        <header className="nx-head">
          <h2 className="font-mono">MORE // DESTINATIONS</h2>
          <button ref={closeRef} type="button" className="icon-btn" aria-label="Close more menu" onClick={onClose}>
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
      </motion.section>
    </motion.div>
  );
}
