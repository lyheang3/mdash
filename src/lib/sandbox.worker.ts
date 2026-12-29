import type { StudyDrillTestCase } from '../types/domain';
import type { SandboxTestResult } from './sandbox';

import { runTests } from './drill-eval';

const scope = self as unknown as {
  onmessage: (event: MessageEvent<{ code: string; testCases: StudyDrillTestCase[] }>) => void;
  postMessage: (result: SandboxTestResult[]) => void;
};
scope.onmessage = ({ data }) => scope.postMessage(runTests(data.code, data.testCases));
