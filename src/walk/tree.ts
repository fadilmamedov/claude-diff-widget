import { sharedFolders, splitPath } from './names';
import type { TreeRow } from './types';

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
  return folderRows(files, sharedFolders(files.map(({ folders }) => folders)), 0, closed, marked);
}

/** Строки внутри папки parent; files — все файлы в ней и глубже. */
function folderRows(files: TreeFile[], parent: string[], depth: number, closed: Set<string>, marked: Set<number>): TreeRow[] {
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

  const rows: TreeRow[] = [];
  for (const [, own] of [...inside].sort(([a], [b]) => compare(a, b))) {
    // Общая папка этих файлов и есть цепочка без развилок: она кончается там, где есть файл или пути расходятся.
    const path = sharedFolders(own.map(({ folders }) => folders));
    const key = path.join('/');
    const isClosed = closed.has(key);
    rows.push({ kind: 'folder', key, folders: path.slice(parent.length), depth, closed: isClosed });
    for (const row of folderRows(own, path, depth + 1, closed, marked)) {
      if (!isClosed) rows.push(row);
      else if (row.kind === 'file' && marked.has(row.index)) rows.push({ ...row, depth: depth + 1 });
    }
  }
  here.sort((a, b) => compare(a.name, b.name));
  return [...rows, ...here.map(({ index }): TreeRow => ({ kind: 'file', index, depth }))];
}
