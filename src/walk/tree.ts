import { sharedFolders, splitPath } from './names';
import type { Branch, TreeRow } from './types';

// Порядок по алфавиту с учётом чисел: `step2` стоит раньше `step10`.
const { compare } = new Intl.Collator('en', { numeric: true });

interface TreeFile {
  index: number;
  folders: string[];
  name: string;
}

/**
 * Видимые строки дерева: сначала папки, потом файлы. Дерево начинается с общей папки,
 * самой её в строках нет. closed содержит ключи свёрнутых папок, то есть их полные пути,
 * а marked — номера отмеченных файлов: они видны и в свёрнутой папке.
 */
export function treeRows(paths: string[], closed: Set<string>, marked: Set<number>): TreeRow[] {
  const files = paths.map((path, index) => ({ index, ...splitPath(path) }));
  return folderRows(files, sharedFolders(files.map(({ folders }) => folders)), null, closed, marked);
}

/** Строки внутри папки parent; files — все файлы в ней и глубже. outer — ветки, на которых стоит она сама, а у начала дерева их нет. */
function folderRows(files: TreeFile[], parent: string[], outer: Branch[] | null, closed: Set<string>, marked: Set<number>): TreeRow[] {
  const here: TreeFile[] = [];
  const inside = new Map<string, TreeFile[]>();
  for (const file of files) {
    if (file.folders.length === parent.length) {
      here.push(file);
      continue;
    }
    const folder = file.folders[parent.length];
    const same = inside.get(folder);
    if (same) same.push(file);
    else inside.set(folder, [file]);
  }
  const folders = [...inside].sort(([a], [b]) => compare(a, b));
  here.sort((a, b) => compare(a.name, b.name));

  /** Ветки строки, которая стоит в этой папке. */
  const branchesOf = (last: boolean): Branch[] => (outer ? [...outer, { key: parent.join('/'), last }] : []);
  const rows: TreeRow[] = [];
  folders.forEach(([, own], i) => {
    // Общая папка этих файлов и есть цепочка без развилок: она кончается там, где есть файл или пути расходятся.
    const path = sharedFolders(own.map(({ folders }) => folders));
    const key = path.join('/');
    const isClosed = closed.has(key);
    const branches = branchesOf(i === folders.length - 1 && !here.length);
    rows.push({ kind: 'folder', key, folders: path.slice(parent.length), count: own.length, closed: isClosed, branches });
    const inner = folderRows(own, path, branches, closed, marked);
    if (!isClosed) {
      rows.push(...inner);
      return;
    }
    const seen = inner.flatMap((row) => (row.kind === 'file' && marked.has(row.index) ? row.index : []));
    seen.forEach((index, n) => rows.push({ kind: 'file', index, branches: [...branches, { key, last: n === seen.length - 1 }] }));
  });
  here.forEach(({ index }, i) => rows.push({ kind: 'file', index, branches: branchesOf(i === here.length - 1) }));
  return rows;
}
