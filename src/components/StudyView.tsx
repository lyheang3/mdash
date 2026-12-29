import { useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, Play, Plus, X, XCircle } from 'lucide-react';
import { api, type CreateStudySessionInput } from '../lib/api';
import type { StudyDrill, StudySession } from '../types/domain';
import { CAMTECH_COURSES } from '../lib/categories';
import { useWorkspace } from '../lib/workspace';
import { extractYouTubeEmbedUrl } from '../lib/date';
import { runDrillTests, type SandboxTestResult } from '../lib/sandbox';

const initialCase = { name: 'Test 1', input: '', expected: '' };
const testFields = ['input', 'expected'] as const;

export function StudyView({ active, children }: { active: boolean; children: ReactNode }) {
  const { data: dashboard, openNote, refresh, notify, error: onError } = useWorkspace();
  const { studySessions } = dashboard;
  const [course, setCourse] = useState<string>(CAMTECH_COURSES[0].code);
  const courseField = useRef<HTMLSelectElement>(null);
  const predictInputRef = useRef<HTMLTextAreaElement>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const embedUrl = extractYouTubeEmbedUrl(videoUrl);
  // A background refresh must not change the exercise or the destination of a draft.
  const [currentDrill, setCurrentDrill] = useState<StudyDrill>();
  const drills =
    currentDrill && !dashboard.drills.some((d) => d.id === currentDrill.id)
      ? [currentDrill, ...dashboard.drills]
      : dashboard.drills;
  const courses = [
    ...new Set([...CAMTECH_COURSES.map((c) => c.code), ...drills.map((d) => d.courseCode), 'Freeform']),
  ];

  const courseDrills = drills.filter((drill) => drill.courseCode === course);
  const [editedCases, setEditedCases] = useState<(typeof initialCase)[] | null>(null);
  const cases = editedCases ?? currentDrill?.testCases ?? [initialCase];
  const [testError, setTestError] = useState<{ id: string; message: string } | null>(null);

  // Sandbox state
  const [code, setCode] = useState('');
  const [running, setRunning] = useState(false);
  const [testResults, setTestResults] = useState<SandboxTestResult[] | null>(null);
  const [showHint, setShowHint] = useState<boolean>(false);

  // 4-step active learning form
  const [topic, setTopic] = useState<string>('');
  const [predict, setPredict] = useState<string>('');
  const [manualAttempt, setManualAttempt] = useState<string | null>(null);
  const [manualResult, setManualResult] = useState<string | null>(null);
  const triedCode = manualAttempt ?? (code === currentDrill?.starterCode ? '' : code);
  const happened =
    manualResult ??
    (testResults
      ? `Passed ${testResults.filter((r) => r.passed).length}/${testResults.length} test cases.`
      : '');
  const [explainNoHint, setExplainNoHint] = useState<string>('');
  const [confidence, setConfidence] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [saving, setSaving] = useState<boolean>(false);
  const [lastSavedSession, setLastSavedSession] = useState<StudySession | null>(null);
  const [saveError, setSaveError] = useState('');
  const session: CreateStudySessionInput = {
    courseCode: course,
    topic: topic.trim(),
    videoUrl: videoUrl.trim() || null,
    predict: predict.trim(),
    triedCode: triedCode.trim(),
    happened: happened.trim(),
    explainNoHint: explainNoHint.trim(),
    confidence,
  };
  const saved =
    lastSavedSession &&
    (Object.keys(session) as (keyof CreateStudySessionInput)[]).every(
      (key) => session[key] === lastSavedSession[key],
    );

  function handleSelectDrill(drill?: StudyDrill, next = course) {
    const editing =
      code !== (currentDrill?.starterCode ?? '') ||
      topic !== (currentDrill?.title ?? '') ||
      videoUrl !== (currentDrill?.defaultVideoUrl ?? '') ||
      predict ||
      manualAttempt ||
      manualResult ||
      explainNoHint ||
      editedCases ||
      confidence !== 3;
    if (!saved && editing && !window.confirm('Discard this study draft and switch exercises?')) return;
    setCourse(next);
    setCurrentDrill(drill);
    setCode(drill?.starterCode ?? '');
    setManualAttempt(null);
    setManualResult(null);
    setPredict('');
    setExplainNoHint('');
    setConfidence(3);

    setLastSavedSession(null);
    setSaveError('');
    setTopic(drill?.title ?? '');
    setVideoUrl(drill?.defaultVideoUrl ?? '');
    setTestResults(null);
    setTestError(null);
    setEditedCases(null);
    setShowHint(false);
  }

  function editCases(next: typeof cases) {
    setEditedCases(next);
    setTestResults(null);
    setTestError(null);
  }

  async function handleRunTests() {
    if (!cases.length || running) return;
    setTestError(null);
    if (!currentDrill) {
      for (const [index, test] of cases.entries()) {
        for (const field of testFields) {
          try {
            JSON.parse(test[field]);
          } catch {
            const id = `test-${field}-${index}`;
            const label = field === 'input' ? 'input' : 'expected result';
            setTestError({ id, message: `Enter valid JSON for the ${label} in test ${index + 1}` });
            document.getElementById(id)?.focus();
            return;
          }
        }
      }
    }
    setRunning(true);
    try {
      const results = await runDrillTests(code, cases);
      setTestResults(results);
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Unable to run exercise');
    } finally {
      setRunning(false);
    }
  }

  async function handleSaveSession(e: React.FormEvent) {
    e.preventDefault();
    if (!topic.trim() || saving || saved || running) return;
    setSaveError('');
    setSaving(true);
    try {
      setLastSavedSession(await api.createStudySession(session));
      notify('Study session saved');
      await refresh();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save this session. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="stack">
      <section className="panel section-card">
        <h2>CamTech courses</h2>
        {CAMTECH_COURSES.map((c) => (
          <div key={c.code} className="nx-row course">
            <div className="grow">
              <strong>
                {c.code} · {c.title}
              </strong>
              <small>
                {c.summary} · {c.lecturer}
              </small>
            </div>
            <div className="tools">
              <button className="nx-link" onClick={() => openNote(c.vaultPath)}>
                Open notes
              </button>
              <button
                className="nx-action"
                disabled={running || saving}
                onClick={() => {
                  if (course !== c.code) handleSelectDrill(undefined, c.code);
                  courseField.current?.focus();
                  courseField.current?.scrollIntoView({ block: 'center' });
                }}
              >
                Log study
              </button>
            </div>
          </div>
        ))}
      </section>
      {children}
      <section className="panel section-card stack">
        <header className="nx-head">
          <h2>Active recall</h2>
          <small>Study desk</small>
        </header>
        <form className="stack" onSubmit={handleSaveSession}>
          <fieldset className="stack" disabled={saving || running}>
            <div className="fields">
              <label>
                Course
                <select
                  value={course}
                  ref={courseField}
                  onChange={(e) => handleSelectDrill(undefined, e.target.value)}
                >
                  {courses.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                Topic
                <input required value={topic} onChange={(e) => setTopic(e.target.value)} />
              </label>
              <label>
                YouTube link
                <input
                  type="url"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://"
                />
              </label>
            </div>
            {videoUrl && !embedUrl && <p role="alert">Use an HTTPS YouTube link.</p>}
            {active && embedUrl && (
              <iframe className="video" src={embedUrl} title="Study video" allowFullScreen />
            )}
            <div className="fields recall">
              <label>
                Predict
                <textarea
                  ref={predictInputRef}
                  value={predict}
                  onChange={(e) => setPredict(e.target.value)}
                />
              </label>
              <label>
                Tried
                <textarea value={triedCode} onChange={(e) => setManualAttempt(e.target.value)} />
              </label>
              <label>
                Happened
                <textarea value={happened} onChange={(e) => setManualResult(e.target.value)} />
              </label>
              <label>
                Explain without hints
                <textarea value={explainNoHint} onChange={(e) => setExplainNoHint(e.target.value)} />
              </label>
            </div>
            <div className="tools">
              <label className="tools">
                Confidence
                <select
                  value={confidence}
                  onChange={(e) => setConfidence(Number(e.target.value) as StudySession['confidence'])}
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <button
                className="nx-action nx-primary"
                disabled={!!saved || !topic.trim() || (!!videoUrl && !embedUrl)}
              >
                Save
              </button>
              {saved && (
                <button type="button" className="nx-link" onClick={() => handleSelectDrill()}>
                  New session
                </button>
              )}
            </div>
          </fieldset>
          {saveError && <p role="alert">{saveError}</p>}
        </form>
        <details>
          <summary>Code drill</summary>
          <section data-testid="study-sandbox" aria-label="JavaScript practice" className="space-y-4 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="min-w-0 wrap-anywhere">{currentDrill?.title ?? 'Freeform JavaScript'}</h2>
              {courseDrills.length > 0 && (
                <select
                  disabled={running || saving}
                  aria-label="Select course drill"
                  value={currentDrill?.id ?? ''}
                  onChange={(e) => handleSelectDrill(courseDrills.find((d) => d.id === e.target.value))}
                  className="deck-input w-full px-3 text-base lg:text-sm"
                >
                  <option value="">Freeform JavaScript</option>
                  {courseDrills.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                    </option>
                  ))}
                </select>
              )}
              <div className="md:hidden">
                <button className="nx-link" type="button" onClick={() => predictInputRef.current?.focus()}>
                  Predict first
                </button>
              </div>
            </div>
            {currentDrill && <p className="text-[var(--text)]">{currentDrill.prompt}</p>}
            <textarea
              disabled={running}
              data-testid="sandbox-code-editor"
              aria-label="Hand-code exercise editor"
              value={code}
              placeholder={'function solve(a, b) {\n  return a + b\n}'}
              onChange={(e) => {
                setTestResults(null);
                setCode(e.target.value);
              }}
              rows={8}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              className="deck-input block w-full p-3 font-mono text-base leading-relaxed lg:text-sm"
            />

            <fieldset disabled={running} className="min-w-0 space-y-3">
              <legend className="mb-1 font-medium">Test cases</legend>
              {!currentDrill && (
                <p className="nx-muted">Use JSON. Pass [2, 3] for two arguments or [[2, 3]] for one array.</p>
              )}
              {cases.map((test, index) => (
                <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                  {testFields.map((field) => {
                    const id = `test-${field}-${index}`;
                    const invalid = testError?.id === id;
                    return (
                      <label key={field} className="min-w-0 text-sm">
                        {field === 'input' ? 'Input' : 'Expected'}
                        <input
                          id={id}
                          aria-label={field + ' ' + (index + 1)}
                          aria-invalid={invalid}
                          aria-describedby={invalid ? 'test-error' : undefined}
                          className="deck-input mt-1 block w-full px-3 font-mono text-base lg:text-sm"
                          value={test[field]}
                          spellCheck={false}
                          autoCapitalize="off"
                          autoCorrect="off"
                          placeholder={field === 'input' ? '[2, 3]' : '5'}
                          onChange={(event) =>
                            editCases(
                              cases.map((item, i) =>
                                i === index ? { ...item, [field]: event.target.value } : item,
                              ),
                            )
                          }
                        />
                      </label>
                    );
                  })}
                  <button
                    type="button"
                    aria-label={'Remove test ' + (index + 1)}
                    className="nx-icon"
                    onClick={() => editCases(cases.filter((_, i) => i !== index))}
                  >
                    <X size={18} aria-hidden />
                  </button>
                </div>
              ))}
              {testError && (
                <p id="test-error" role="alert" className="text-sm text-[var(--rose)]">
                  {testError.message}
                </p>
              )}
            </fieldset>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-testid="run-tests-btn"
                onClick={handleRunTests}
                disabled={running || !cases.length || !code.trim()}
                className="nx-action"
              >
                <Play size={18} aria-hidden />
                {running ? 'Running…' : 'Run tests'}
              </button>
              <button
                type="button"
                className="nx-link"
                disabled={running}
                onClick={() => editCases([...cases, { ...initialCase, name: 'Test ' + (cases.length + 1) }])}
              >
                <Plus size={18} aria-hidden /> Add test
              </button>
              {currentDrill && (
                <button
                  type="button"
                  aria-expanded={showHint}
                  data-testid="toggle-hint-btn"
                  onClick={() => setShowHint(!showHint)}
                  className="nx-link ml-auto"
                >
                  {showHint ? 'Hide hint' : 'Show hint'}
                </button>
              )}
            </div>
            {showHint && currentDrill && (
              <p data-testid="drill-hint-box" className="text-sm text-[var(--text)]">
                {currentDrill.hint}
              </p>
            )}

            {testResults && (
              <div data-testid="sandbox-test-results" role="status">
                {testResults.map((result, index) => (
                  <div
                    key={index}
                    data-testid={`test-badge-${index}`}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] py-3 text-sm"
                  >
                    <span className="flex items-center gap-2 font-medium wrap-anywhere">
                      {result.passed ? (
                        <CheckCircle2 size={18} className="text-[var(--green)]" aria-hidden />
                      ) : (
                        <XCircle size={18} aria-hidden />
                      )}
                      {currentDrill ? result.name : `Test ${index + 1}`} · {result.passed ? 'Pass' : 'Fail'}
                    </span>
                    <span className="min-w-0 font-mono wrap-anywhere text-[var(--text)]">
                      {result.error || `Got ${result.actual} · Expected ${result.expected}`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </details>
        <h3>Recent sessions</h3>
        {!studySessions.length && <p className="empty">No study sessions yet.</p>}
        {studySessions.map((s) => (
          <details key={s.id}>
            <summary>
              {s.courseCode} · {s.topic} · {s.confidence}/5
            </summary>
            <small>{s.createdAt.slice(0, 10)}</small>
            {s.videoUrl && extractYouTubeEmbedUrl(s.videoUrl) && (
              <a className="nx-link" href={s.videoUrl} target="_blank" rel="noreferrer">
                Open video
              </a>
            )}
            <dl>
              {[
                ['Predict', s.predict],
                ['Tried', s.triedCode],
                ['Happened', s.happened],
                ['Explain without hints', s.explainNoHint],
              ].map(
                ([key, value]) =>
                  value && (
                    <div key={key}>
                      <dt>{key}</dt>
                      <dd>{value}</dd>
                    </div>
                  ),
              )}
            </dl>
          </details>
        ))}
      </section>
    </div>
  );
}
