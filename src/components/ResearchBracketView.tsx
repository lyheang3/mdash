import { useRef, useEffect } from 'react';
import { playGeneration } from '../lib/ui-generation';
import { useWorkspace } from '../lib/workspace';

const patterns = [
  [
    'Nexus Home Lab',
    'Keep compact hardware telemetry, live RTT sparklines, and status dots. Leave Docker/OS admin in Nexus.',
  ],
  [
    'GitHub Activity Grid',
    'Count completed work over 16 weeks. Separate unrecorded days from zeros and pair with an interactive velocity chart.',
  ],
  ['Pulse /project Blocks', 'Keep five fixed workspaces with 3D tilt, LED subtask readiness, and deadlines.'],
  ['Linear Quick Capture', 'Parse project and date in one line. Leave detailed fields in the morphing inspector or editor.'],
  ['Things 3 Plan vs Deadline', 'Schedule a work day independently of the due date. Skip priority scoring.'],
];

const libraryAttributions = [
  ['motion', 'MIT', 'Spring workspace tabs (layoutId), Focus pill morph, Task Inspector morph, LED springs, Dock physics'],
  ['embla-carousel-react', 'MIT', 'Horizontal 6-workspace spatial viewport track with watchDrag guards and keyboard/hash sync'],
  ['motion-primitives', 'MIT', 'Cursor-proximity magnifying OS Dock (useMotionValue + useTransform + useSpring) and floating labels'],
  ['reactbits', 'MIT', 'Dock magnification ergonomics and subtle interactive surface feedback'],
  ['smoothui', 'MIT', 'Shared-element expanding task card-to-inspector sheet and spring-damped popover transitions'],
  ['fancycomponents', 'MIT', 'Tactile micro-physics, pointer glare tilt cards, and quiet hardware reticle accents'],
  ['8bitcn', 'MIT', 'Discrete 16-segment retro-industrial LED meter bars with threshold tones and monospace readouts'],
  ['codrops', 'MIT', 'Native WebGL2 Bayer 4×4 ordered dither fragment shader with pointer-settled 0% idle RAF'],
  ['transitions.dev', 'Bundled skill', 'Local UI Generation Lab wireframe, fine dot generation, and blueprint layout scan'],
] as const;

const notes = ['01-Nexus-UI-Design-Pipeline', '02-Agent-Memory-And-Tasks', '03-Decision-Bracket'];

export function ResearchBracketView() {
  const {
    data: { decisionBracket: b },
    data,
    openNote,
  } = useWorkspace();
  const specimen = useRef<HTMLDivElement>(null);
  const cancel = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => cancel.current?.(), []);
  const champion = b?.contenders.find((c) => c.id === b.champion);

  return (
    <div className="stack research">
      <header className="page-head">
        <div>
          <span className="os-coord font-mono">05 // RESEARCH · DECISION BRACKET & LAB</span>
          <h1>Research</h1>
        </div>
        <span className="font-mono">{b?.evaluatedAt}</span>
      </header>

      <section className="panel section-card reticle-panel stack">
        <h2>UI Generation Lab</h2>
        <div className="next" ref={specimen}>
          <header className="nx-head">
            <h3>Today</h3>
            <time>{data.todayDate}</time>
          </header>
          <div className="tools">
            <span className="chip">{data.todayTasks.length} open tasks</span>
            <span className="chip">{data.todayEvents.length} events</span>
            <span className="pill" data-tone="good">
              {data.habits.filter((h) => h.completedToday).length}/{data.habits.length} habits
            </span>
          </div>
        </div>
        <div className="tools">
          {(
            [
              ['ui', 'Wireframe UI'],
              ['generation', 'Fine Dot'],
              ['scan', 'Layout Scan'],
            ] as const
          ).map(([variant, label]) => (
            <button
              type="button"
              key={variant}
              className="nx-action"
              onClick={() => {
                cancel.current?.();
                cancel.current = playGeneration(specimen.current, variant);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <small>Transitions.dev draws the current layout locally. Reduced motion skips the drawing.</small>
      </section>

      <section className="panel section-card">
        <header className="nx-head">
          <h2>Reference library attribution matrix</h2>
          <small className="font-mono">{libraryAttributions.length} sources</small>
        </header>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Reference library attribution matrix">
          <table>
            <thead>
              <tr>
                <th>Library / Source</th>
                <th>License</th>
                <th>Reused Pattern in Nexus OS</th>
              </tr>
            </thead>
            <tbody>
              {libraryAttributions.map(([name, license, pattern]) => (
                <tr key={name}>
                  <th className="font-mono">{name}</th>
                  <td>
                    <span className="chip font-mono">{license}</span>
                  </td>
                  <td>{pattern}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {b && champion ? (
        <>
          <section className="panel section-card">
            <div className="nx-head">
              <h2>Decision bracket</h2>
              <span className="pill" data-tone="good">
                Champion
              </span>
            </div>
            <strong className="champion">
              {champion.id} · {champion.model} · {champion.weightedPercent.toFixed(1)}%
            </strong>
            <p>{champion.summary}</p>
            {b.rounds.map((r) => (
              <div key={r.round} className="nx-row">
                <strong>{r.round}</strong>
                <span className="grow">{r.pair.join(' vs ')}</span>
                <span>Winner · {r.winner}</span>
              </div>
            ))}
          </section>

          <section className="panel section-card">
            <header className="nx-head">
              <h2>Weighted audit matrix</h2>
              <small>Proposal scores out of 5</small>
            </header>
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Weighted audit matrix">
              <table>
                <thead>
                  <tr>
                    <th>Criterion</th>
                    <th>Weight</th>
                    {b.contenders.map((c) => (
                      <th key={c.id}>{c.id}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.criteria.map((item, i) => (
                    <tr key={item.label}>
                      <th>{item.label}</th>
                      <td>{item.weight}%</td>
                      {b.contenders.map((c) => (
                        <td key={c.id}>{c.scores[i].toFixed(1)}</td>
                      ))}
                    </tr>
                  ))}
                  <tr>
                    <th>Weighted total</th>
                    <td>100%</td>
                    {b.contenders.map((c) => (
                      <td key={c.id}>
                        <strong>{c.weightedPercent.toFixed(1)}%</strong>
                      </td>
                    ))}
                  </tr>
                  {(['biggestRisk', 'keyInsight'] as const).map((k) => (
                    <tr key={k}>
                      <th colSpan={2}>{k === 'biggestRisk' ? 'Biggest risk' : 'Key insight'}</th>
                      {b.contenders.map((c) => (
                        <td key={c.id}>{c[k]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="panel section-card">
            <h2>Selected rules</h2>
            <ol>
              {b.synthesizedRules.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ol>
          </section>
        </>
      ) : (
        <p className="empty">Decision bracket unavailable.</p>
      )}

      <div className="preferences">
        {patterns.map(([name, text]) => (
          <section className="panel section-card nx-surface" key={name}>
            <h3>{name}</h3>
            <p>{text}</p>
          </section>
        ))}
        <section className="panel section-card stack">
          <h2>Nexus OS design contract</h2>
          <code>Linear Dark · Locked</code>
          <p>Radii · 6 / 8 / 12 / 16 px · Embla 6-slide OS + Spring Dock</p>
          <div className="tools">
            {['bg', 'side', 'card', 'brand', 'primary'].map((token) => (
              <span key={token} className="tools">
                <i className="token" style={{ background: 'var(--' + token + ')' }} />
                --{token}
              </span>
            ))}
          </div>
          {notes
            .filter(
              (n) =>
                n !== '02-Agent-Memory-And-Tasks' ||
                data.vaultFiles.some((f) => f.path === '01-Agent-Pipeline/' + n + '.md'),
            )
            .map((n) => (
              <button
                type="button"
                className="nx-link"
                key={n}
                onClick={() => openNote('01-Agent-Pipeline/' + n + '.md')}
              >
                {n.slice(3).replaceAll('-', ' ')}
              </button>
            ))}
        </section>
      </div>
    </div>
  );
}
