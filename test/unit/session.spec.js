import { test, expect } from '@playwright/test';
import { Session } from '../../src/walk/session.ts';

const file = (path, code = true) => ({ path, lines: code ? [{}] : [] });
const step = (...files) => ({ slide: !files.length, files: files.map(([f, ...lines]) => ({ path: f?.path ?? 'нет', file: f, places: lines.length ? [{ lines }] : [] })) });
const a = file('a.ts');
const b = file('b.ts');
const empty = file('empty.ts', false);
const spot = { top: 100, left: 30, row: null };

function session(walk = {}) {
  return new Session({ files: [empty, a, b], steps: [step(), step([a, 7, 5]), step([b, 1], [a, 9]), step([null])], hasSummary: true, ...walk });
}

test('переходы не выходят за первый шаг и за итог', () => {
  const s = session();
  s.go(-1);
  expect(s.step).toBe(0);
  s.go(4);
  expect(s.step).toBe(4);
  s.go(5);
  expect(s.step).toBe(4);
  const short = session({ hasSummary: false });
  short.go(4);
  expect([short.step, short.last]).toEqual([0, 3]);
});

test('шаг помнит прокрутку и свёрнутые файлы, но не сдвиг вбок', () => {
  const s = session();
  s.go(2);
  s.view().code = { ...spot };
  s.view().folded.add('a.ts');
  s.go(1);
  expect(s.view()).toEqual({ code: null, textTop: 0, folded: new Set() });
  s.go(2);
  expect(s.view().code).toEqual({ ...spot, left: 0 });
  expect([...s.view().folded]).toEqual(['a.ts']);
});

test('кнопка «Файлы» открывает первый файл нового шага, а на том же шаге и слайде последний открытый', () => {
  const s = session();
  expect(s.fileToOpen(), 'на слайде первый файл с кодом').toBe(a);
  s.openFile(b);
  s.back();
  expect(s.fileToOpen(), 'шаг тот же').toBe(b);
  s.go(1);
  expect(s.fileToOpen()).toBe(a);
  s.openFile(b);
  s.back();
  expect(s.fileToOpen()).toBe(b);
  s.go(3);
  expect(s.fileToOpen(), 'файл шага не найден').toBe(b);
  s.go(4);
  expect(s.fileToOpen(), 'итог').toBe(b);
});

test('файл шага открывается у места, на том же шаге с запомненного, остальные с начала', () => {
  const s = session();
  s.go(1);
  expect(s.placeLine(a)).toBe(5);
  expect(s.openFile(a)).toBe('place');
  s.view().code = { ...spot };
  expect(s.openFile(a)).toBe('memory');
  expect(s.openFile(b)).toBe('start');
  s.back();
  expect(s.step).toBe(1);
  expect(s.openFile(a)).toBe('memory');
  s.go(2);
  expect(s.openFile(a), 'после смены шага снова у места').toBe('place');
  expect(s.view().code).toBeNull();
  s.view().code = { ...spot };
  s.go(0);
  expect(s.openFile(a), 'на шаге без этого файла место не действует').toBe('memory');
});

test('часть без шагов открыта на первом файле с кодом, без файлов открывать нечего', () => {
  const s = session({ steps: [], hasSummary: false });
  expect([s.mode, s.file]).toEqual(['files', a]);
  s.back();
  expect(s.mode).toBe('files');
  expect(session({ steps: [], files: [empty], hasSummary: false }).file).toBe(empty);
  expect(session({ steps: [], files: [], hasSummary: false }).file).toBeNull();
  expect(session({ files: [] }).fileToOpen()).toBeNull();
});
