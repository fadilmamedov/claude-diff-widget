import { test, expect } from '@playwright/test';
import { parseDiff, parseFragments, parseRanges } from '../../src/parse';

test('parseDiff читает заголовок и строки куска', () => {
  const hunks = parseDiff('@@ -10,2 +10,2 @@\n a\n-b\n+c');
  expect(hunks).toHaveLength(1);
  expect(hunks[0].oldStart).toBe(10);
  expect(hunks[0].lines.map((l) => l.type)).toEqual([' ', '-', '+']);
});

test('parseRanges раскрывает диапазоны', () => {
  expect([...parseRanges('1,3-5')]).toEqual([1, 3, 4, 5]);
});

test('parseFragments нумерует строки с заданной', () => {
  const fragments = parseFragments('x\ny', 7);
  expect(fragments[0].start).toBe(7);
  expect(fragments[0].lines.map((l) => l.text)).toEqual(['x', 'y']);
});
