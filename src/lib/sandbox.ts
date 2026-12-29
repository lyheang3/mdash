import type { StudyDrillTestCase } from '../types/domain';

export interface SandboxTestResult {
  name: string;
  passed: boolean;
  actual: string;
  expected: string;
  error?: string;
}

export function runDrillTests(code: string, testCases: StudyDrillTestCase[]): Promise<SandboxTestResult[]> {
  if (!testCases.length) return Promise.resolve([]);
  return new Promise((resolve) => {
    const worker = new Worker(new URL('./sandbox.worker.ts', import.meta.url), { type: 'module' });
    function finish(results: SandboxTestResult[]) {
      window.clearTimeout(timeout);
      worker.terminate();
      resolve(results);
    }
    function fail(error: string) {
      finish(testCases.map(({ name, expected }) => ({ name, expected, actual: '', passed: false, error })));
    }
    const timeout = window.setTimeout(() => fail('Timed out after 2 seconds'), 2000);
    worker.onmessage = (event: MessageEvent<SandboxTestResult[]>) => finish(event.data);
    worker.onerror = (event) => {
      event.preventDefault();
      fail(event.message || 'Unable to run exercise');
    };
    worker.postMessage({ code, testCases });
  });
}
