import type { MarkRange, Token } from './types';

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/**
 * HTML строки кода. Каждая выделенная часть — одна обёртка на все свои кусочки, чтобы
 * линия под ней не прерывалась; кусочек на границе выделения разрезается.
 */
export function codeHtml(tokens: Token[], marks: MarkRange[]): string {
  let html = '';
  let pos = 0;
  for (const { from, to } of marks) {
    html += `${sliceHtml(tokens, pos, from)}<span class="dv-u">${sliceHtml(tokens, from, to)}</span>`;
    pos = to;
  }
  return html + sliceHtml(tokens, pos, Infinity);
}

/** HTML символов строки с from до to. */
function sliceHtml(tokens: Token[], from: number, to: number): string {
  let html = '';
  let start = 0;
  for (const { text, color } of tokens) {
    const part = escapeHtml(text.slice(Math.max(from - start, 0), Math.max(to - start, 0)));
    if (part) html += color ? `<span style="color:${color}">${part}</span>` : part;
    start += text.length;
  }
  return html;
}
