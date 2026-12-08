import { escapeHtml } from './html';

/**
 * HTML шапки: путь, разделённый на папку и имя файла (папка обрезается первой),
 * иконка копирования и скрытая подсказка с полным путём. Без пути шапки нет.
 */
export function headerHtml(file: string): string {
  if (!file) return '';
  const slash = file.lastIndexOf('/') + 1;
  const dir = file.slice(0, slash);
  const name = file.slice(slash);
  return `<div class="dv-h"><span class="dv-path">${dir ? `<span class="dv-dir">${escapeHtml(dir)}</span>` : ''}<span class="dv-name">${escapeHtml(name)}</span></span>`
    + '<i class="ti ti-copy dv-copy" role="button" tabindex="0" title="Скопировать путь" aria-label="Скопировать путь"></i>'
    + `<span class="dv-tip">${escapeHtml(file)}</span></div>`;
}

/** Подсказка при наведении, только если путь обрезан, и копирование пути с галочкой на полторы секунды. */
export function bindHeader(root: HTMLElement, file: string): void {
  const header = root.querySelector<HTMLElement>('.dv-h');
  if (!header) return;
  const path = header.querySelector<HTMLElement>('.dv-path')!;
  path.addEventListener('mouseenter', () => {
    const cut = [...path.children].some((el) => el.scrollWidth > el.clientWidth);
    header.classList.toggle('dv-cut', cut);
  });
  path.addEventListener('mouseleave', () => header.classList.remove('dv-cut'));

  const icon = header.querySelector<HTMLElement>('.dv-copy')!;
  let timer: ReturnType<typeof setTimeout> | undefined;
  icon.addEventListener('click', async () => {
    const ok = await copyText(file);
    icon.className = `ti ${ok ? 'ti-check' : 'ti-x'} dv-copy`;
    clearTimeout(timer);
    timer = setTimeout(() => { icon.className = 'ti ti-copy dv-copy'; }, 1500);
  });
}

// Буфер обмена может быть недоступен в iframe, тогда копируется через выделение текста.
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'absolute';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    area.remove();
    return ok;
  }
}
