import type { Measure } from './types';

// Начало предпоследней папки показывается, только если для него осталось хотя бы столько пикселей.
const MIN_FOLDER = 60;

/** Делит путь на папки и имя файла. Косая черта в начале остаётся у первой папки. */
export function splitPath(path: string): { folders: string[]; name: string } {
  const folders = path.split(/(?!^)\/+/);
  const name = folders.pop() ?? '';
  return { folders, name };
}

/** Папка, общая для всех файлов, по частям. Пусто, если её нет. */
export function commonFolder(paths: string[]): string[] {
  return sharedFolders(paths.map((path) => splitPath(path).folders));
}

/** Папки, с которых начинаются все переданные цепочки. */
export function sharedFolders(all: string[][]): string[] {
  const [first = []] = all;
  const end = first.findIndex((folder, i) => all.some((folders) => folders[i] !== folder));
  return end < 0 ? first : first.slice(0, end);
}

/**
 * Сколько последних папок показать рядом с каждым именем, чтобы отличить файл от тёзок.
 * Имя `index` без папки ни о чём не говорит, поэтому папка у него есть всегда.
 */
export function telling(paths: string[]): number[] {
  const files = paths.map(splitPath);
  const last = (folders: string[], count: number) => folders.slice(-count).join('/');
  return files.map((file) => {
    const twins = files.filter((other) => other !== file && other.name === file.name);
    if (!twins.length && !/^index(\.|$)/.test(file.name)) return 0;
    let count = 1;
    while (count < file.folders.length && twins.some((twin) => last(twin.folders, count) === last(file.folders, count))) count++;
    return Math.min(count, file.folders.length);
  });
}

/** Сокращает имя в середине, потому что у соседей часто совпадает то начало, то конец. */
export function fitName(text: string, room: number, measure: Measure, size?: number): string {
  if (measure(text, size) <= room) return text;
  const chars = [...text];
  for (let left = chars.length - 1; left > 2; left--) {
    const tail = Math.floor(left / 2);
    const short = chars.slice(0, left - tail).join('') + '…' + chars.slice(-tail).join('');
    if (measure(short, size) <= room) return short;
  }
  return '…';
}

/**
 * Сокращает цепочку папок: сначала выпадают средние, потом сокращается или выпадает начало.
 * Последняя папка остаётся, а если не помещается и она одна, сокращается как имя.
 */
export function fitFolders(folders: string[], room: number, measure: Measure): string {
  const whole = folders.join('/');
  if (measure(whole) <= room) return whole;
  for (let count = folders.length - 2; count > 0; count--) {
    const short = `${folders[0]}/…/${folders.slice(-count).join('/')}`;
    if (measure(short) <= room) return short;
  }
  for (let count = folders.length - 1; count > 0; count--) {
    const tail = '/' + folders.slice(-count).join('/');
    const left = room - measure(tail);
    if (left > MIN_FOLDER) {
      // Папка сокращается, даже если помещается: иначе не видно, что перед ней выпали другие.
      const folder = folders[folders.length - count - 1];
      return fitName(folder, Math.min(left, measure(folder) - 1), measure) + tail;
    }
    if (measure('…' + tail) <= room) return '…' + tail;
  }
  return fitName(folders[folders.length - 1] ?? '', room, measure);
}
