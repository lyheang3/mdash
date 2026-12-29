import { expect, test } from 'bun:test';
import { runTests } from '../src/lib/drill-eval';

function evaluate(code: string, input: string, expected: string) {
  return runTests(code, [{ name: 'example', input, expected }])[0];
}

test('function declarations and arrow functions accept calls and arguments', () => {
  expect(evaluate('function double(x) { return x * 2 }', 'double(3)', '6').passed).toBe(true);
  expect(evaluate('const fn = x => x + 1', '[3]', '4').passed).toBe(true);
  expect(evaluate('const fn = x => x', '[3]', '4')).toMatchObject({ passed: false, actual: '3' });
});

test('runtime and syntax errors fail the case without escaping the runner', () => {
  for (const code of ['function fn() { throw Error("oops") }', 'const fn = ( =>']) {
    expect(evaluate(code, 'fn()', '0')).toMatchObject({ passed: false, error: expect.any(String) });
  }
});

test('nested equality ignores object key order and distinguishes arrays from objects', () => {
  const code = 'const fn = () => ({ a: [1, {}], b: 2 })';
  expect(evaluate(code, '', '{"b":2,"a":[1,{}]}').passed).toBe(true);
  expect(evaluate(code, '', '{"b":2,"a":[1,[]]}').passed).toBe(false);
});

test('JSON inputs run a function and cannot pass by echoing the test itself', () => {
  for (const value of ['5', '[1,2]', 'null', '"text"']) {
    expect(evaluate('const x = 1;', value, value)).toMatchObject({ passed: false, error: expect.any(String) });
  }
  expect(evaluate('function count(s) { return s.length }', '"count(1)"', '8').passed).toBe(true);
  expect(evaluate('const answer = 21;', 'answer * 2', '42').passed).toBe(true);
});

test('expected JSON preserves types while plain-text drills still work', () => {
  const code = 'function solve(x) { return String(x) }';
  expect(evaluate(code, '5', '5')).toMatchObject({ passed: false, actual: '"5"' });
  expect(evaluate(code, '5', '"5"').passed).toBe(true);
  expect(evaluate(code, '"hello"', 'hello').passed).toBe(true);
  expect(evaluate('function solve() { return [1] }', '[]', '1').passed).toBe(false);
});
