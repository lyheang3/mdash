import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { AnimatePresence, MotionConfig, useReducedMotion } from 'motion/react';
import useEmblaCarousel from 'embla-carousel-react';
import type { DashboardResponse, Task } from './types/domain';
import { api } from './lib/api';
import { Workspace, openTasks, type Editor } from './lib/workspace';
import { Presence } from './components/MotionPrimitives';
import { AppShell, currentView, projectFor, workspaceIndexFor } from './components/AppShell';
import { OsDock, WORKSPACES } from './components/OsDock';
import { FocusTimerPopover } from './components/FocusTimerModule';
import { TaskInspectorOverlay } from './components/TaskInspectorOverlay';
import { TaskEditor } from './components/TaskEditor';
import { HomeView } from './components/HomeView';
import { ProjectsWorkView } from './components/ProjectsWorkView';
import { HomeLabView } from './components/HomeLabView';
import { PlannerView, EventEditor } from './components/PlannerView';
import { ResearchBracketView } from './components/ResearchBracketView';
import { VaultView } from './components/VaultView';
import { SettingsMoreView } from './components/SettingsMoreView';
import { AgentDrawer } from './components/AgentDrawer';
import { Modal } from './components/Modal';
import { ErrorBanner, Loader, UndoToast, type Toast } from './components/ContentStateBanner';
import { X } from 'lucide-react';

function NexusApp() {
  const reducedMotion = useReducedMotion();
  const initialHashView = currentView();
  const [view, setView] = useState(initialHashView);
  const [activeIndex, setActiveIndex] = useState(() =>
    initialHashView === 'settings' ? 0 : workspaceIndexFor(initialHashView),
  );
  const [projectView, setProjectView] = useState(() =>
    initialHashView.startsWith('projects') || initialHashView === 'study' || initialHashView === 'wins'
      ? initialHashView
      : 'projects/university',
  );
  const [settingsOpen, setSettingsOpen] = useState(() => initialHashView === 'settings');
  const [focusOpen, setFocusOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [inspectedId, setInspectedId] = useState<string | null>(null);

  const [data, setData] = useState<DashboardResponse | null>(null);
  const [timerSnapshotAt, setTimerSnapshotAt] = useState(() => performance.now());
  const [offline, setOffline] = useState(!navigator.onLine);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState<Toast | null>(null);
  const [agent, setAgent] = useState(false);
  const [editor, edit] = useState<Editor | null>(null);
  const [event, setEvent] = useState('');
  const [path, setPath] = useState<{ path?: string } | null>(null);

  const request = useRef(0);
  const syncingHash = useRef(false);
  const projectViewRef = useRef(projectView);
  projectViewRef.current = projectView;
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const vaultLeaveGuardRef = useRef(false);
  const handleVaultGuardChange = useCallback((shouldConfirm: boolean) => {
    vaultLeaveGuardRef.current = shouldConfirm;
  }, []);

  const [initialSlideIndex, setInitialSlideIndex] = useState(activeIndex);
  const watchDrag = useCallback((_api: unknown, evt: MouseEvent | TouchEvent) => {
    if (activeIndexRef.current === 5 && vaultLeaveGuardRef.current) return false;
    const target = evt.target as HTMLElement | null;
    return !target?.closest(
      'input, textarea, button, select, a, label, [role="slider"], .activity-scroll, .table-scroll, [data-prevent-drag]',
    );
  }, []);
  const emblaOptions = useMemo(
    () => ({
      axis: 'x' as const,
      loop: false,
      align: 'start' as const,
      containScroll: 'trimSnaps' as const,
      duration: reducedMotion ? 0 : 22,
      startIndex: initialSlideIndex,
      watchDrag,
    }),
    [reducedMotion, initialSlideIndex, watchDrag],
  );
  const [emblaRef, emblaApi] = useEmblaCarousel(emblaOptions);

  const refresh = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    const reqPerf = performance.now();
    try {
      const next = await api.getDashboard();
      const resPerf = performance.now();
      if (request.current !== id) return;
      setData(next);
      setTimerSnapshotAt((reqPerf + resPerf) / 2);
      setLoadError('');
    } catch (e) {
      if (request.current === id) setLoadError(e instanceof Error ? e.message : 'Dashboard unavailable');
    } finally {
      if (request.current === id) setLoading(false);
    }
  }, []);

  const selectWorkspace = useCallback(
    (index: number, explicitHash?: string) => {
      const clamped = Math.max(0, Math.min(WORKSPACES.length - 1, index));
      if (activeIndexRef.current === 5 && clamped !== 5 && vaultLeaveGuardRef.current) {
        if (!window.confirm('Discard unsaved private note edits?')) return;
        vaultLeaveGuardRef.current = false;
      }
      const targetHash = explicitHash ?? WORKSPACES[clamped].hash.slice(1);
      setInspectedId(null);
      setFocusOpen(false);
      setSettingsOpen(false);
      setMoreOpen(false);
      activeIndexRef.current = clamped;
      setActiveIndex(clamped);
      setView(targetHash);
      if (targetHash.startsWith('projects') || targetHash === 'study' || targetHash === 'wins') {
        projectViewRef.current = targetHash;
        setProjectView(targetHash);
      }
      if (location.hash.slice(1) !== targetHash) {
        syncingHash.current = true;
        location.hash = targetHash;
      }
      emblaApi?.scrollTo(clamped, !!reducedMotion);
    },
    [emblaApi, reducedMotion],
  );

  // Sync Embla swipe -> activeIndex & URL hash
  useEffect(() => {
    if (!emblaApi) return;
    const onSelect = () => {
      const idx = emblaApi.selectedScrollSnap();
      activeIndexRef.current = idx;
      setActiveIndex(idx);
      const targetHash = idx === 1 ? projectViewRef.current : WORKSPACES[idx].hash.slice(1);
      setView(targetHash);
      if (location.hash.slice(1) !== targetHash) {
        window.history.pushState(null, '', '#' + targetHash);
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    emblaApi.on('select', onSelect);
    return () => {
      emblaApi.off('select', onSelect);
    };
  }, [emblaApi]);

  // Keep Embla positioned if activeIndex changes from hash/button
  useEffect(() => {
    if (!emblaApi) return;
    if (emblaApi.selectedScrollSnap() !== activeIndex) {
      emblaApi.scrollTo(activeIndex, !!reducedMotion);
    }
  }, [emblaApi, activeIndex, reducedMotion]);

  useEffect(() => {
    const onHashChange = () => {
      if (syncingHash.current) {
        syncingHash.current = false;
        return;
      }
      const next = currentView();
      setView(next);
      if (next === 'settings') {
        setSettingsOpen(true);
        return;
      }
      const nextIndex = workspaceIndexFor(next);
      if (activeIndexRef.current === 5 && nextIndex !== 5 && vaultLeaveGuardRef.current) {
        if (!window.confirm('Discard unsaved private note edits?')) {
          window.history.replaceState(null, '', '#vault');
          return;
        }
        vaultLeaveGuardRef.current = false;
      }
      setInspectedId(null);
      setFocusOpen(false);
      setSettingsOpen(false);
      if (next.startsWith('projects') || next === 'study' || next === 'wins') {
        projectViewRef.current = next;
        setProjectView(next);
      }
      activeIndexRef.current = nextIndex;
      setActiveIndex(nextIndex);
      emblaApi?.scrollTo(nextIndex, !!reducedMotion);
    };

    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [emblaApi, reducedMotion]);

  useEffect(() => {
    const visible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const network = () => {
      setOffline(!navigator.onLine);
      if (navigator.onLine) visible();
    };
    void refresh();
    window.addEventListener('online', network);
    window.addEventListener('offline', network);
    document.addEventListener('visibilitychange', visible);
    const timer = setInterval(visible, 60000);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', network);
      window.removeEventListener('offline', network);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [refresh]);

  const loaded = !!data;

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.undoTask ? 10000 : 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const add = useCallback(() => {
    edit({
      draft: {
        plannedDate: data?.todayDate,
        projectSlug:
          activeIndex === 2
            ? 'homelab'
            : activeIndex === 1
              ? projectFor(projectView).slug
              : null,
      },
    });
  }, [data?.todayDate, activeIndex, projectView]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!loaded || e.isComposing || e.repeat) return;
      const inInput = !!(e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]');
      const modalOpen =
        !!document.querySelector('dialog[open]') || !!inspectedId || focusOpen || settingsOpen || !!editor || !!event || moreOpen;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setAgent((prev) => !prev);
        return;
      }

      if (!agent && !modalOpen && e.altKey && !e.metaKey && !e.ctrlKey && !inInput) {
        const digit = /^[1-6]$/.test(e.key)
          ? Number(e.key)
          : /^Digit[1-6]$/.test(e.code)
            ? Number(e.code.slice(5))
            : 0;
        if (digit >= 1 && digit <= 6) {
          e.preventDefault();
          selectWorkspace(digit - 1);
          return;
        }
      }

      if (!agent && !modalOpen && e.key === '/' && !e.metaKey && !e.altKey && !e.ctrlKey && !inInput) {
        e.preventDefault();
        add();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [loaded, agent, inspectedId, focusOpen, settingsOpen, editor, event, moreOpen, selectWorkspace, add]);

  const notify = (message: string) => setToast({ message });

  async function mutate(action: () => Promise<unknown>, message?: string) {
    setError('');
    try {
      await action();
      if (message) notify(message);
      await refresh();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
      await refresh();
      return false;
    }
  }

  function openNote(notePath: string) {
    setPath({ path: notePath });
    selectWorkspace(5, 'vault');
  }

  function complete(task: Task) {
    return mutate(async () => {
      if (task.isFocus) await api.saveFocusTimer({ running: false, elapsedSeconds: 0 });
      await api.completeTask(task.id);
      setToast({ message: 'Completed “' + task.title + '”', undoTask: task });
    });
  }

  function undo(task: Task) {
    void mutate(async () => {
      await api.reopenTask(task.id, { plannedDate: task.plannedDate });
      setToast(null);
      if (task.isFocus && !data?.focusTask) await api.focusTask(task.id);
    }, 'Task restored');
  }

  function reset() {
    if (vaultLeaveGuardRef.current && !window.confirm('Discard unsaved private note edits?')) return;
    void mutate(async () => {
      await api.resetWorkspace();
      // Discard the snapshot and any pending reads even if the next dashboard request fails.
      ++request.current;
      setData(null);
      vaultLeaveGuardRef.current = false;
      setInitialSlideIndex(0);
      setPath(null);
      selectWorkspace(0, 'home');
    }, 'App data cleared. Vault files preserved.');
  }

  function closeSettings() {
    setSettingsOpen(false);
    const currentHash = location.hash.slice(1);
    if (currentHash === 'settings' || currentHash === 'more' || currentHash === 'design') {
      const restore = activeIndex === 1 ? projectView : WORKSPACES[activeIndex].hash.slice(1);
      window.history.replaceState(null, '', '#' + restore);
    }
  }

  const inspectedTask = useMemo(() => {
    if (!inspectedId || !data) return null;
    const all = [...openTasks(data), ...data.doneTasks];
    return all.find((t) => t.id === inspectedId) ?? null;
  }, [inspectedId, data]);

  const workspaceValue = data
    ? {
        data,
        edit,
        inspect: (task: Task | null) => setInspectedId(task ? task.id : null),
        inspectedTaskId: inspectedId,
        openNote,
        event: setEvent,
        mutate,
        complete,
        refresh,
        notify,
        error: setError,
        reset,
      }
    : null;

  const slideContent = [
    <HomeView key="home" active={activeIndex === 0} />,
    <ProjectsWorkView key="projects" view={projectView} active={activeIndex === 1} />,
    <HomeLabView key="homelab" active={activeIndex === 2} />,
    <PlannerView key="planner" active={activeIndex === 3} />,
    <ResearchBracketView key="research" />,
    <VaultView
      key="vault"
      active={activeIndex === 5}
      notionLinks={data?.notionLinks ?? []}
      initialPath={path}
      onAfterSync={async (msg) => {
        notify(msg);
        await refresh();
      }}
      onNotify={notify}
      onError={setError}
      onGuardLeaveChange={handleVaultGuardChange}
    />,
  ];

  return (
    <>
      <AppShell
        activeIndex={activeIndex}
        data={data}
        timerSnapshotAt={timerSnapshotAt}
        focusOpen={focusOpen}
        onToggleFocus={() => setFocusOpen((prev) => !prev)}
        offline={offline || !!loadError}
        onSelectWorkspace={(idx) => selectWorkspace(idx)}
        ask={() => setAgent(true)}
        add={add}
        onOpenSettings={() => setSettingsOpen(true)}
      >
        {loading && <Loader refresh={loaded} />}
        {loadError && <ErrorBanner message={loadError} onRetry={refresh} />}
        {error && (
          <div className="floating-error">
            <ErrorBanner message={error} onClose={() => setError('')} />
          </div>
        )}

        {workspaceValue && (
          <Workspace.Provider value={workspaceValue}>
            <div id="workspace-stage" className="embla" ref={emblaRef}>
              <div className="embla__container">
                {WORKSPACES.map((ws, idx) => {
                  const isActive = activeIndex === idx;
                  return (
                    <div
                      key={ws.id}
                      id={`os-panel-${ws.id}`}
                      role="tabpanel"
                      aria-labelledby={`os-tab-${ws.id}`}
                      aria-hidden={!isActive}
                      inert={!isActive}
                      data-active={isActive ? 'true' : 'false'}
                      className="embla__slide"
                    >
                      <div className="embla__slide-inner">{slideContent[idx]}</div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ALL fixed overlays and AnimatePresence morph targets live OUTSIDE Embla's transform container */}
            <AnimatePresence>
              {focusOpen && data && (
                <FocusTimerPopover
                  key="os-focus-popover"
                  timer={data.focusTimer}
                  snapshotAt={timerSnapshotAt}
                  focusTask={data.focusTask}
                  onMutate={mutate}
                  onClose={() => setFocusOpen(false)}
                />
              )}
            </AnimatePresence>

            <AnimatePresence>
              {inspectedTask && (
                <TaskInspectorOverlay
                  key="os-task-inspector"
                  task={inspectedTask}
                  onClose={() => setInspectedId(null)}
                />
              )}
            </AnimatePresence>

            <Presence>
              {settingsOpen && (
                <Modal className="settings-dialog" aria-label="Settings" onClose={closeSettings}>
                  <div className="settings-sheet">
                    <header className="nx-head">
                      <span className="os-coord font-mono">SYSTEM // SETTINGS</span>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Close settings"
                        onClick={closeSettings}
                      >
                        <X />
                      </button>
                    </header>
                    <SettingsMoreView
                      offline={offline}
                      onNavigate={(idx) => {
                        closeSettings();
                        selectWorkspace(idx);
                      }}
                    />
                  </div>
                </Modal>
              )}
            </Presence>

            <AgentDrawer open={agent} onCloseAgent={() => setAgent(false)} />

            <Presence>
              {editor && data && (
                <TaskEditor
                  {...editor}
                  today={data.todayDate}
                  onClose={() => edit(null)}
                  onSaved={async (message) => {
                    editor.onCreated?.();
                    edit(null);
                    notify(message);
                    await refresh();
                  }}
                />
              )}
            </Presence>

            <Presence>{event && <EventEditor date={event} close={() => setEvent('')} />}</Presence>
          </Workspace.Provider>
        )}
      </AppShell>

      <OsDock
        activeIndex={activeIndex}
        openTaskCount={data?.todayTasks.length ?? 0}
        disabled={!data}
        onSelectWorkspace={(idx) => selectWorkspace(idx)}
        onAddTask={add}
        onOpenAsk={() => setAgent(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        moreOpen={moreOpen}
        onToggleMore={setMoreOpen}
      />

      <Presence>
        {toast && <UndoToast toast={toast} onClose={() => setToast(null)} onUndo={undo} />}
      </Presence>

      <span className="sr-only" aria-live="polite">
        {view}
      </span>
    </>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <NexusApp />
    </MotionConfig>
  );
}

export default App;
