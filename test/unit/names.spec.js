import { test, expect } from '@playwright/test';
import { commonFolder, fitFolders, fitName, splitPath, telling } from '../../src/walk/names';

// Моноширинный шрифт: символ размера 10 занимает 10 пикселей.
const measure = (text, size = 10) => [...text].length * size;

test('splitPath оставляет косую черту в начале у первой папки', () => {
  expect(splitPath('src/a/one.ts')).toEqual({ folders: ['src', 'a'], name: 'one.ts' });
  expect(splitPath('one.ts')).toEqual({ folders: [], name: 'one.ts' });
  expect(splitPath('/home/me//one.ts')).toEqual({ folders: ['/home', 'me'], name: 'one.ts' });
});

test('commonFolder', () => {
  expect(commonFolder(['src/a/one.ts', 'src/a/b/two.ts'])).toEqual(['src', 'a']);
  expect(commonFolder(['src/a/b/two.ts', 'src/a/one.ts'])).toEqual(['src', 'a']);
  expect(commonFolder(['src/form/one.ts', 'src/format/one.ts'])).toEqual(['src']);
  expect(commonFolder(['src/one.ts', 'lib/one.ts'])).toEqual([]);
  expect(commonFolder(['src/one.ts', 'two.ts'])).toEqual([]);
  expect(commonFolder(['/a/one.ts', '/b/one.ts'])).toEqual([]);
  expect(commonFolder(['src/a/one.ts'])).toEqual(['src', 'a']);
  expect(commonFolder([])).toEqual([]);
});

test.describe('telling: сколько папок показать', () => {
  test('у разных имён папки нет', () => expect(telling(['src/one.ts', 'src/two.ts'])).toEqual([0, 0]));
  test('у тёзок столько папок, сколько их отличает', () => {
    expect(telling(['src/a/one.ts', 'src/b/one.ts'])).toEqual([1, 1]);
    expect(telling(['a/ui/one.ts', 'b/ui/one.ts', 'c/lib/one.ts'])).toEqual([2, 2, 1]);
  });
  test('папок не больше, чем есть в пути', () => {
    expect(telling(['one.ts', 'a/one.ts', 'b/a/one.ts'])).toEqual([0, 1, 2]);
  });
  test('index показан с папкой и без тёзок', () => {
    expect(telling(['src/form/index.ts', 'src/indexes.ts', 'index.html', 'bin/index'])).toEqual([1, 0, 0, 1]);
  });
});

test.describe('fitName', () => {
  test('помещается', () => expect(fitName('file.ts', 70, measure)).toBe('file.ts'));
  test('сокращается в середине, начало не короче конца', () => {
    expect(fitName('attachment.ts', 90, measure)).toBe('atta…t.ts');
    expect(fitName('attachment.ts', 80, measure)).toBe('atta….ts');
  });
  test('короче трёх символов не сокращается', () => {
    expect(fitName('attachment.ts', 40, measure)).toBe('at…s');
    expect(fitName('attachment.ts', 30, measure)).toBe('…');
    expect(fitName('attachment.ts', -5, measure)).toBe('…');
  });
  test('учитывает размер шрифта', () => expect(fitName('file.ts', 70, measure, 20)).toBe('…'));
});

test.describe('fitFolders', () => {
  const folders = ['src', 'features', 'returns', 'form'];
  const fit = (room, list = folders) => fitFolders(list, room, measure);

  test('помещается', () => expect(fit(260)).toBe('src/features/returns/form'));
  test('выпадают средние', () => {
    expect(fit(200)).toBe('src/…/returns/form');
    expect(fit(179)).toBe('src/…/form');
  });
  test('выпадает и начало, последняя остаётся', () => expect(fit(90)).toBe('…/form'));
  test('не помещается и последняя', () => expect(fit(40)).toBe('form'));
  test('последняя сокращается как имя', () => expect(fit(40, ['src', 'attachments'])).toBe('at…s'));
  test('длинная первая папка сокращается, если для неё есть место', () => {
    expect(fit(120, ['organization', 'form'])).toBe('org…ion/form');
  });
  test('если начало выпало, следующая папка сокращается, даже когда помещается целиком', () => {
    expect(fit(135, ['organization', 'features', 'form'])).toBe('fea…res/form');
  });
  test('пустая цепочка', () => expect(fit(-10, [])).toBe('…'));
});
