import { test, expect } from '@playwright/test';
import { stackRoom, stacksAt } from '../../src/walk/stacks.ts';

test('коду остаётся хотя бы 120px, а шапка текущего файла есть всегда', () => {
  expect(stackRoom(500)).toBe(12);
  expect(stackRoom(213)).toBe(3);
  expect(stackRoom(151)).toBe(1);
  expect(stackRoom(40)).toBe(1);
});

test('пока шапки помещаются, прилипают все', () => {
  for (let index = 0; index < 4; index++) expect(stacksAt(index, 4, 4)).toEqual({ above: index + 1, below: 3 - index });
});

test('если шапки не помещаются, остаются ближайшие, а у краёв места хватает соседям с другой стороны', () => {
  const at = (index) => Object.values(stacksAt(index, 10, 5));
  expect([0, 1, 2, 5, 8, 9].map(at)).toEqual([[1, 4], [2, 3], [3, 2], [3, 2], [4, 1], [5, 0]]);
});

test('при переходе к следующему файлу места сдвигаются не больше чем на одно', () => {
  for (const room of [1, 2, 3, 5, 8]) for (let index = 1; index < 12; index++) {
    const before = stacksAt(index - 1, 12, room);
    const after = stacksAt(index, 12, room);
    expect(after.above + after.below).toBe(room);
    expect(after.above - before.above).toBeGreaterThanOrEqual(0);
    expect(after.above - before.above).toBeLessThanOrEqual(1);
  }
});
