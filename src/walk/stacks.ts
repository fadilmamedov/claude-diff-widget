import { HEAD } from './sizes';

/** Сколько кода видно всегда, сколько бы файлов ни было на шаге. */
export const MIN_CODE = 120;

/** Сколько прилипших шапок помещается в область кода такой высоты, чтобы коду осталось место. Шапка текущего файла есть всегда. */
export function stackRoom(height: number): number {
  return Math.max(1, Math.floor((height - MIN_CODE) / HEAD));
}

/**
 * Сколько шапок прилипает сверху и снизу, когда на экране код файла index. Верхние считаются вместе
 * с его собственной. Если все не помещаются, остаются ближайшие к нему, примерно поровну с обеих сторон.
 */
export function stacksAt(index: number, count: number, room: number): { above: number; below: number } {
  const after = count - 1 - index;
  const above = Math.min(index + 1, Math.max(Math.ceil(room / 2), room - after));
  return { above, below: Math.min(after, room - above) };
}
