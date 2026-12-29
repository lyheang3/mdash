import { Loader } from './ContentStateBanner';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ExternalLink, FileText, Folder, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import { useDeckEntrance } from '../lib/motion';
import type { NotionLink, VaultFileContent, VaultFileSummary } from '../types/domain';
import { Segments } from './AppShell';

export interface VaultViewProps {
  active: boolean;
  notionLinks: NotionLink[];
  initialPath: { path?: string } | null;
  onAfterSync: (message: string) => Promise<void>;
  onNotify: (message: string) => void;
  onError: (message: string) => void;
  onGuardLeaveChange?: (shouldConfirm: boolean) => void;
}

function renderLightweightMarkdown(md: string) {
  return md.split(/^```[\w-]*[ \t]*\r?$/m).map((part, i) => {
    if (i % 2) {
      return (
        <pre key={i} className="my-3 rounded-xl bg-[var(--card2)] p-4 text-sm whitespace-pre-wrap">
          {part.replace(/^\r?\n|\r?\n$/g, '')}
        </pre>
      );
    }
    return part.split(/\r?\n/).map((line, index) => {
      const trimmed = line.trim();
      if (!trimmed) return <div key={index} className="h-2" />;
      if (trimmed.startsWith('### '))
        return (
          <h3 key={index} className="pt-2 font-medium">
            {trimmed.slice(4)}
          </h3>
        );
      if (trimmed.startsWith('## '))
        return (
          <h2 key={index} className="pt-3">
            {trimmed.slice(3)}
          </h2>
        );
      if (trimmed.startsWith('# '))
        return (
          <h2 key={index} className="text-xl">
            {trimmed.slice(2)}
          </h2>
        );
      const task = trimmed.match(/^- \[([ xX])\] (.*)$/);
      if (task) {
        const done = task[1] !== ' ';
        return (
          <div key={index} className="flex items-start gap-2 py-1">
            <span
              className={`mt-1 grid size-4 shrink-0 place-items-center nx-circle ${
                done ? 'bg-[var(--primary)] text-[var(--accent-fg)]' : 'border border-[var(--muted)]'
              }`}
            >
              {done && <Check size={12} aria-hidden />}
            </span>
            <span className="sr-only">{done ? 'Completed' : 'Open'} task</span>
            <span className={done ? 'text-[var(--muted)] line-through' : ''}>{task[2]}</span>
          </div>
        );
      }
      if (/^[-*] /.test(trimmed)) {
        return (
          <div key={index} className="flex gap-2">
            <span aria-hidden>•</span>
            {trimmed.slice(2)}
          </div>
        );
      }
      const label = trimmed.match(/^\*\*(.+?)\*\*(.*)$/);
      return (
        <p key={index} className="text-[var(--text)] whitespace-pre-wrap">
          {label ? (
            <>
              <strong className="font-semibold">{label[1]}</strong>
              {label[2]}
            </>
          ) : (
            line
          )}
        </p>
      );
    });
  });
}

export function VaultView({
  active,
  notionLinks,
  initialPath,
  onAfterSync,
  onNotify,
  onError,
  onGuardLeaveChange,
}: VaultViewProps) {
  const [files, setFiles] = useState<VaultFileSummary[]>([]);
  const [note, setNote] = useState<VaultFileContent | null>(null);
  const [content, setContent] = useState('');
  const [editing, setEditing] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [loading, setLoading] = useState<'files' | 'note' | null>('files');
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [loadError, setLoadError] = useState<{ message: string; path?: string } | null>(null);
  const [saveError, setSaveError] = useState('');
  const noteRequest = useRef(0);
  const syncRequest = useRef(0);
  const activeRef = useRef(active);
  activeRef.current = active;
  const handledPath = useRef<VaultViewProps['initialPath']>(null);
  const filesToggle = useRef<HTMLButtonElement>(null);
  const selectedPath = note?.path;
  const dirty = !!note && content !== note.content;
  const busy = saving || syncing || !!loading;

  async function openFile(path: string, confirmed = false) {
    if (!confirmed && dirty && !window.confirm('Discard unsaved edits?')) return;
    const sequence = ++noteRequest.current;
    setLoading('note');
    setLoadError(null);
    try {
      const file = await api.getVaultFile(path);
      if (!activeRef.current || sequence !== noteRequest.current) return;
      setNote(file);
      setContent(file.content);
      setSaveError('');
      setBrowsing(false);
      if (browsing) filesToggle.current?.focus();
    } catch (err) {
      if (activeRef.current && sequence === noteRequest.current) {
        setLoadError({ path, message: err instanceof Error ? err.message : 'Could not load the note' });
      }
    } finally {
      if (activeRef.current && sequence === noteRequest.current) setLoading(null);
    }
  }

  async function loadFileList(preferredPath?: string, discard = false) {
    if (!activeRef.current) return;
    const sequence = ++noteRequest.current;
    setLoading('files');
    setLoadError(null);
    try {
      const list = await api.getVaultFiles();
      if (!activeRef.current || sequence !== noteRequest.current) return;
      handledPath.current = initialPath;
      setFiles(list);
      setLoading(null);
      if (dirty && !discard && (!preferredPath || preferredPath === selectedPath)) return;
      const target = preferredPath || list.find((f) => f.path === selectedPath)?.path || list[0]?.path;
      if (target) await openFile(target, discard);
      else {
        setNote(null);
        setContent('');
        setSaveError('');
      }
    } catch (err) {
      if (activeRef.current && sequence === noteRequest.current) {
        setLoading(null);
        setLoadError({
          path: preferredPath,
          message: err instanceof Error ? err.message : 'Could not load files',
        });
      }
    }
  }

  useEffect(() => {
    if (!active) return;
    void loadFileList(initialPath !== handledPath.current ? initialPath?.path : undefined);
    return () => {
      noteRequest.current++;
    };
  }, [active, initialPath]);

  const shouldGuardLeave = !!(active && (saving || syncing || (dirty && note?.visibility === 'private')));

  useEffect(() => {
    onGuardLeaveChange?.(shouldGuardLeave);
  }, [shouldGuardLeave, onGuardLeaveChange]);

  useEffect(() => () => {
    onGuardLeaveChange?.(false);
  }, [onGuardLeaveChange]);

  useLayoutEffect(() => {
    if (active) return;
    noteRequest.current++;
    syncRequest.current++;
    setFiles([]);
    setLoadError(null);
    setLoading(null);
    setSyncing(false);
    setSaving(false);
    if (note?.visibility === 'private') {
      setNote(null);
      setContent('');
      setEditing(false);
      setSaveError('');
    }
  }, [active, note]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const groupedFolders = useMemo(() => {
    const groups = new Map<string, VaultFileSummary[]>();
    for (const file of files) {
      const folder = file.folder || 'myvault';
      const existing = groups.get(folder) ?? [];
      existing.push(file);
      groups.set(folder, existing);
    }
    return Array.from(groups.entries());
  }, [files]);

  async function handleSave() {
    if (!note || !dirty || busy) return;
    if (!note.revision) {
      setSaveError('This server cannot check for newer edits. Download your changes and restart LifeOS.');
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      const updated = await api.saveVaultFile(note.path, content, note.revision);
      if (!activeRef.current) return;
      setNote((current) => (current === note ? updated : current));
      setFiles((list) =>
        list.map((file) =>
          file.path === updated.path
            ? { ...file, title: updated.title, visibility: updated.visibility, updatedAt: updated.updatedAt }
            : file,
        ),
      );
      onNotify(updated.visibility === 'private' ? 'Private note saved' : `Saved ${note.path}`);
    } catch (err) {
      if (activeRef.current) setSaveError(err instanceof Error ? err.message : 'Could not save this note');
    } finally {
      if (activeRef.current) setSaving(false);
    }
  }

  async function handleSyncInbox() {
    if (busy) return;
    const reloadInbox = selectedPath === '01-Inbox/Quick-Capture.md';
    if (reloadInbox && dirty && !window.confirm('Discard unsaved edits?')) return;
    const syncSeq = ++syncRequest.current;
    setSyncing(true);
    try {
      const res = await api.syncVault();
      if (!activeRef.current || syncSeq !== syncRequest.current) return;
      await loadFileList(selectedPath, reloadInbox);
      if (!activeRef.current || syncSeq !== syncRequest.current) return;
      await onAfterSync(res.message ?? 'Obsidian Inbox synced');
    } catch (err) {
      if (activeRef.current && syncSeq === syncRequest.current) {
        onError(err instanceof Error ? err.message : 'Vault sync failed');
      }
    } finally {
      if (activeRef.current && syncSeq === syncRequest.current) setSyncing(false);
    }
  }

  const deck = useRef<HTMLDivElement>(null);
  useDeckEntrance(deck, [active]);
  if (!active) return <div className="vault-inactive" aria-hidden="true" />;
  return (
    <div ref={deck} className="mx-auto max-w-[1440px] space-y-4 lg:space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="os-coord font-mono">06 // VAULT · MYVAULT TWO-WAY SYNC</span>
          <h1>Vault</h1>
        </div>
        <button
          type="button"
          data-testid="vault-sync-btn"
          onClick={handleSyncInbox}
          disabled={busy}
          className="nx-action"
        >
          <RefreshCw size={16} aria-hidden />
          {syncing ? 'Syncing…' : 'Sync Inbox'}
        </button>
      </header>

      {notionLinks.length > 0 && (
        <section
          data-testid="notion-links-strip"
          aria-label="Notion workspaces"
          className="flex flex-wrap items-center gap-x-4"
        >
          <span className="nx-muted">Notion</span>
          {notionLinks.map((link) => (
            <a
              key={link.url}
              href={link.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-12 items-center gap-2 text-sm font-medium wrap-anywhere hover:underline"
            >
              {link.label}
              <ExternalLink size={16} aria-hidden />
            </a>
          ))}
        </section>
      )}

      {loadError && (
        <div
          role="alert"
          data-testid="vault-load-error"
          className="flex flex-wrap items-center gap-3 text-sm"
        >
          <p>
            {loadError.message}
            {loadError.path && ` · ${loadError.path}`}
          </p>
          <button className="nx-action" disabled={busy} onClick={() => loadFileList(loadError.path)}>
            Retry
          </button>
        </div>
      )}

      <div data-motion="card" className="grid grid-cols-1 gap-3 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-8">
        <section
          data-testid="vault-file-tree"
          aria-label="Vault files"
          className="panel section-card pt-2 lg:pt-4"
        >
          <h2 className="hidden min-h-12 items-center lg:flex">Files</h2>
          {files.length > 0 && loading !== 'files' && (
            <button
              ref={filesToggle}
              data-testid="vault-files-toggle"
              aria-expanded={browsing}
              aria-controls="vault-files"
              className="flex w-full items-center gap-2 text-left font-medium lg:hidden"
              onClick={() => setBrowsing(!browsing)}
            >
              <Folder size={16} aria-hidden />
              Files
              <ChevronDown className={`ml-auto ${browsing ? 'rotate-180' : ''}`} size={16} aria-hidden />
            </button>
          )}
          {loading === 'files' ? (
            <Loader small label="Loading files" />
          ) : !files.length ? (
            !loadError && <p className="py-3 text-[var(--muted)]">No Markdown notes in your vault.</p>
          ) : (
            <div
              id="vault-files"
              className={`${browsing ? '' : 'hidden lg:block'} space-y-4 py-2 lg:max-h-[68dvh] lg:overflow-y-auto lg:px-1`}
            >
              {groupedFolders.map(([folder, items]) => (
                <div key={folder}>
                  <h3 className="mb-2 flex items-center gap-2 px-2 text-sm font-medium wrap-anywhere text-[var(--muted)]">
                    <Folder size={16} aria-hidden />
                    {folder}
                  </h3>
                  {items.map((item) => {
                    const selected = item.path === selectedPath;
                    return (
                      <button
                        key={item.path}
                        type="button"
                        data-testid={`vault-file-${item.path}`}
                        aria-current={selected ? 'true' : undefined}
                        onClick={() => {
                          if (!selected || !dirty || loading === 'note') void openFile(item.path);
                          else {
                            setBrowsing(false);
                            filesToggle.current?.focus();
                          }
                        }}
                        disabled={saving || syncing}
                        className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-base wrap-anywhere hover:bg-[var(--hover)] aria-current:bg-[var(--brand-soft)] aria-current:font-medium aria-current:text-[var(--brand)] lg:text-sm"
                      >
                        <FileText size={16} aria-hidden />
                        <span className="grow">{item.title || item.name}</span>
                        {item.visibility === 'private' && (
                          <span className="pill" data-tone="private">
                            Private
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </section>

        {(note || loading === 'note') && (
          <section aria-label="Markdown note" className="panel section-card min-w-0 space-y-4 pt-3 lg:pt-4">
            {loading === 'note' ? (
              <Loader small label="Loading note" />
            ) : (
              note && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h2
                        data-testid="vault-active-path"
                        className="text-sm font-medium tracking-normal wrap-anywhere"
                      >
                        {selectedPath}
                      </h2>
                      {note.visibility === 'private' && (
                        <span className="pill" data-tone="private">
                          Private
                        </span>
                      )}
                      {dirty && <p className="nx-muted">Unsaved changes</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      {editing && (
                        <button
                          className="nx-link"
                          disabled={busy}
                          onClick={() => {
                            if (!dirty || confirm('Discard unsaved edits?')) {
                              setEditing(false);
                              setContent(note.content);
                              setSaveError('');
                            }
                          }}
                        >
                          Cancel
                        </button>
                      )}
                      <Segments
                        label="Note view"
                        items={['Preview', 'Edit']}
                        itemTestIds={['vault-mode-preview', 'vault-mode-raw']}
                        index={editing ? 1 : 0}
                        onSelect={(index) => setEditing(index === 1)}
                      />
                      <button
                        type="button"
                        data-testid="vault-save-btn"
                        disabled={!dirty || busy}
                        onClick={handleSave}
                        className="nx-action nx-primary"
                      >
                        {saving ? 'Saving…' : 'Save'}
                      </button>
                    </div>
                  </div>

                  {saveError && (
                    <div role="alert" data-testid="vault-save-error" className="space-y-2 text-sm">
                      <p>{saveError}</p>
                      <div className="flex flex-wrap items-center gap-4">
                        <a
                          className="inline-flex min-h-12 items-center font-medium underline underline-offset-4"
                          href={`data:text/markdown;charset=utf-8,${encodeURIComponent(content)}`}
                          download={`Draft-${note.path.split('/').pop()}`}
                        >
                          Download edits
                        </a>
                        <button
                          className="nx-action"
                          data-testid="vault-reload-btn"
                          disabled={busy}
                          onClick={() => openFile(note.path)}
                        >
                          Reload note
                        </button>
                      </div>
                    </div>
                  )}

                  {editing ? (
                    <textarea
                      data-testid="vault-raw-editor"
                      aria-label="Markdown raw content"
                      value={content}
                      readOnly={busy}
                      onChange={(e) => setContent(e.target.value)}
                      rows={18}
                      className="deck-input block w-full p-4 font-mono text-base leading-relaxed lg:text-sm"
                    />
                  ) : (
                    <div
                      data-testid="vault-markdown-preview"
                      className="max-w-[72ch] leading-relaxed wrap-anywhere"
                    >
                      {renderLightweightMarkdown(content)}
                    </div>
                  )}
                </>
              )
            )}
          </section>
        )}
      </div>
    </div>
  );
}
