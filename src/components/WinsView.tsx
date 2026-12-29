import { useRef, useState } from 'react';
import { ExternalLink, Plus } from 'lucide-react';
import type { WinEntry } from '../types/domain';
import type { CreateWinInput } from '../lib/api';
import { buildWeekDays, formatShortYmd } from '../lib/date';
import { useDeckEntrance } from '../lib/motion';

export interface WinsViewProps {
  wins: WinEntry[];
  active: boolean;
  todayDate: string;
  onCreateWin: (input: CreateWinInput) => Promise<boolean>;
}

const categories = ['Work', 'Project', 'Study', 'Robotics', 'Hackathon', 'Internship'];

export function WinsView({ wins, active, todayDate, onCreateWin }: WinsViewProps) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('All');
  const weekEnd = buildWeekDays(todayDate)[6];
  const filters = ['All', ...new Set(wins.map((win) => win.category).filter(Boolean))];
  const selected = filters.length > 2 && filters.includes(filter) ? filter : 'All';
  const visible = selected === 'All' ? wins : wins.filter((win) => win.category === selected);
  const deck = useRef<HTMLDivElement>(null);
  useDeckEntrance(deck, [active]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const field = (name: string) => String(fields.get(name) ?? '').trim();
    const category = field('category');
    setBusy(true);
    try {
      const saved = await onCreateWin({
        title: title.trim(),
        category,
        shipped: field('shipped'),
        proofUrl: field('proofUrl') || null,
        independentSkill: field('independentSkill'),
        doLessNextWeek: field('doLessNextWeek'),
        periodLabel: 'Week ending ' + weekEnd,
      });
      if (!saved) return;
      form.reset();
      setTitle('');
      if (filter !== category) setFilter('All');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={deck} className="panel section-card">
      <h2>Verified wins</h2>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
        <section data-motion="card" className="min-w-0">
          <header className="nx-heading min-h-12 border-b border-[var(--border)]">
            <h2>Weekly review</h2>
            <time dateTime={weekEnd} className="nx-muted">
              Week ending {formatShortYmd(weekEnd)}
            </time>
          </header>
          <form onSubmit={submit} data-testid="weekly-win-form">
            <fieldset disabled={busy} className="grid min-w-0 gap-4 pt-5 text-sm sm:grid-cols-2">
              <label className="grid gap-2 sm:col-span-2">
                What went well?
                <input
                  required
                  data-testid="win-title-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Win title"
                  className="deck-input w-full px-3"
                />
              </label>
              <label className="grid gap-2">
                Category
                <select
                  name="category"
                  defaultValue="Project"
                  data-testid="win-category-select"
                  className="deck-input w-full px-3"
                >
                  {categories.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-2">
                Proof link
                <input
                  type="url"
                  name="proofUrl"
                  maxLength={4096}
                  pattern="https?://.+"
                  title="Use a link starting with https:// or http://"
                  data-testid="win-proof-input"
                  placeholder="https://"
                  className="deck-input w-full px-3"
                />
              </label>
              <label className="grid gap-2 sm:col-span-2">
                What did you ship or test?
                <input name="shipped" data-testid="win-shipped-input" className="deck-input w-full px-3" />
              </label>
              <label className="grid gap-2 sm:col-span-2">
                What can you do on your own now?
                <input
                  name="independentSkill"
                  data-testid="win-independent-input"
                  className="deck-input w-full px-3"
                />
              </label>
              <label className="grid gap-2 sm:col-span-2">
                What will you do less of next week?
                <input
                  name="doLessNextWeek"
                  data-testid="win-doless-input"
                  className="deck-input w-full px-3"
                />
              </label>
              <footer className="flex flex-wrap items-center justify-between gap-3 pt-1 sm:col-span-2">
                <p className="nx-muted">Saved in LifeOS</p>
                <button
                  data-testid="log-win-btn"
                  disabled={!title.trim() || busy}
                  className="nx-action nx-primary"
                >
                  <Plus size={18} aria-hidden /> {busy ? 'Saving…' : 'Log win'}
                </button>
              </footer>
            </fieldset>
          </form>
        </section>
        <section data-motion="card" className="min-w-0" aria-label="Past wins">
          <header className="nx-heading min-h-12 border-b border-[var(--border)]">
            <h2>Past wins</h2>
            {!!wins.length && (
              <span className="nx-muted">
                {visible.length} of {wins.length}
              </span>
            )}
          </header>
          {filters.length > 2 && (
            <div role="group" aria-label="Filter wins" className="flex flex-wrap gap-x-4">
              {filters.map((name) => (
                <button
                  key={name}
                  aria-pressed={selected === name}
                  data-testid={'win-filter-' + name}
                  className="wrap-anywhere text-sm text-[var(--muted)] aria-pressed:font-semibold aria-pressed:text-[var(--brand)] aria-pressed:underline aria-pressed:underline-offset-4"
                  onClick={() => setFilter(name)}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
          <div data-testid="wins-grid" className="divide-y divide-[var(--border)]">
            {!wins.length && <p className="py-4 text-sm text-[var(--muted)]">No wins logged yet</p>}
            {visible.map((win) => (
              <article key={win.id} data-testid={'win-card-' + win.id} className="space-y-2 py-5">
                <p className="text-sm text-[var(--brand)]">
                  {[win.category, win.periodLabel].filter(Boolean).join(' · ')}
                </p>
                <h3 className="text-lg font-semibold">{win.title}</h3>
                {win.shipped && <p>{win.shipped}</p>}
                {win.independentSkill && (
                  <p>
                    <span className="text-[var(--muted)]">On my own · </span>
                    {win.independentSkill}
                  </p>
                )}
                {win.doLessNextWeek && (
                  <p>
                    <span className="text-[var(--muted)]">Do less · </span>
                    {win.doLessNextWeek}
                  </p>
                )}
                {win.proofUrl && /^https?:\/\//i.test(win.proofUrl) && (
                  <a href={win.proofUrl} target="_blank" rel="noreferrer" className="nx-link min-h-12 w-fit">
                    Open proof <ExternalLink size={16} aria-hidden />
                  </a>
                )}
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
