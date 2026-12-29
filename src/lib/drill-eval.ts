import type { StudyDrillTestCase } from '../types/domain';
import type { SandboxTestResult } from './sandbox';

function detectFunctionName(code: string): string | null {
  const fnDecl = code.match(/function\s+([A-Za-z_$][\w$]*)\s*\(/);
  if (fnDecl?.[1]) return fnDecl[1];

  const varFn = code.match(
    /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/
  );
  if (varFn?.[1]) return varFn[1];

  return null;
}

function canonicalizeValue(val: unknown): string {
  if (val === undefined) return 'undefined';
  if (typeof val === 'number' && Number.isNaN(val)) return 'NaN';
  if (typeof val === 'string') return JSON.stringify(val);
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function parseExpectedValue(rawExpected: string): unknown {
  const trimmed = rawExpected.trim();

  try {
    return JSON.parse(trimmed);
  } catch {
    // shortcut: client-side Function eval for local self-study drills, use an isolated origin for untrusted code
    try {
      return new Function(`"use strict"; return (${trimmed});`)();
    } catch {
      return trimmed;
    }
  }
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;

  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }

  if (typeof a === 'object' && typeof b === 'object') {
    const keysA = Object.keys(a as Record<string, unknown>);
    const keysB = Object.keys(b as Record<string, unknown>);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((key) =>
      Object.hasOwn(b, key) && deepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key])
    );
  }

  return false;
}

export function runTests(code: string, testCases: StudyDrillTestCase[]): SandboxTestResult[] {
  const trimmedCode = code.trim();
  if (!trimmedCode) {
    return testCases.map((tc) => ({
      name: tc.name,
      passed: false,
      actual: 'empty',
      expected: tc.expected,
      error: 'Write your solution before running tests.',
    }));
  }

  const fnName = detectFunctionName(trimmedCode);

  return testCases.map((tc) => {
    try {
      const rawInput = tc.input.trim();
      let args: unknown[] | undefined;
      try {
        const input = JSON.parse(rawInput || '[]');
        args = Array.isArray(input) ? input : [input];
      } catch {
        // Existing course drills can supply a JavaScript expression instead of JSON.
      }

      // shortcut: client-side Function eval for local self-study drills, use an isolated origin for untrusted code
      const source = `"use strict";\n${trimmedCode}\n`;
      let actualValue: unknown;
      if (args) {
        if (!fnName) throw new Error('Define a named function to run this test');
        const fn = new Function(source + `return ${fnName};`)();
        actualValue = fn(...args);
      } else {
        const expression = fnName && !rawInput.includes(`${fnName}(`) ? `${fnName}(${rawInput})` : rawInput;
        actualValue = new Function(source + `return (${expression});`)();
      }

      return {
        name: tc.name,
        passed: deepEqual(actualValue, parseExpectedValue(tc.expected)),
        actual: canonicalizeValue(actualValue),
        expected: tc.expected,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        name: tc.name,
        passed: false,
        actual: 'Error',
        expected: tc.expected,
        error: message,
      };
    }
  });
}
