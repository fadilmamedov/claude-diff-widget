import { colorize } from '../highlight';
import { codeHtml } from '../html';

/** Раскрашивает блоки кода из Markdown. Высота строк при этом не меняется. */
export function paintFences(root: HTMLElement): void {
  for (const fence of root.querySelectorAll<HTMLElement>('.dw-fence')) {
    const code = fence.querySelector('code')!;
    const lines = code.textContent!.split('\n');
    colorize(fence.dataset.lang?.toLowerCase(), [{ lines, map: lines.map((_, i) => i) }], lines.length, (tokens) => {
      code.innerHTML = lines.map((line, i) => codeHtml(tokens[i] ?? [{ text: line }], [])).join('\n');
    });
  }
}
