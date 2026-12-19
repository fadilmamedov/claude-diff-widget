import { escapeHtml } from './html';

/** HTML пути, разделённого на папку и имя файла: если места мало, папка обрезается первой. */
export function pathHtml(file: string): string {
  const slash = file.lastIndexOf('/') + 1;
  const dir = file.slice(0, slash);
  const name = file.slice(slash);
  return `<span class="dv-path">${dir ? `<span class="dv-dir">${escapeHtml(dir)}</span>` : ''}<span class="dv-name">${escapeHtml(name)}</span></span>`;
}

/** HTML шапки: путь, иконка копирования, меню действий и скрытая подсказка с полным путём. Без пути шапки нет. */
export function headerHtml(file: string): string {
  if (!file) return '';
  return `<div class="dv-h">${pathHtml(file)}`
    + '<i class="ti ti-copy dv-copy" role="button" tabindex="0" title="Скопировать путь" aria-label="Скопировать путь"></i>'
    + '<span class="dv-menu"><i class="ti ti-dots dv-menu-btn" role="button" tabindex="0" title="Действия" aria-label="Действия"></i>'
    + '<span class="dv-menu-list" role="menu">'
    + '<span class="dv-menu-item dv-wrap-item" role="menuitemcheckbox" aria-checked="false"><i class="ti ti-text-wrap"></i>Переносить строки<i class="ti ti-check dv-menu-tick"></i></span>'
    + '<span class="dv-menu-item dv-code-item" role="menuitem"><i class="ti ti-copy"></i>Скопировать код</span>'
    + '</span></span>'
    + `<span class="dv-tip">${escapeHtml(file)}</span></div>`;
}

/** Подсказка при наведении, только если путь обрезан, копирование пути и меню действий. code — то, что копирует пункт меню. */
export function bindHeader(root: HTMLElement, file: string, code: string): void {
  const header = root.querySelector<HTMLElement>('.dv-h');
  if (!header) return;
  const path = header.querySelector<HTMLElement>('.dv-path')!;
  path.addEventListener('mouseenter', () => {
    const cut = [...path.children].some((el) => el.scrollWidth > el.clientWidth);
    header.classList.toggle('dv-cut', cut);
  });
  path.addEventListener('mouseleave', () => header.classList.remove('dv-cut'));

  const icon = header.querySelector<HTMLElement>('.dv-copy')!;
  const showPathResult = resultIcon(icon, 'ti-copy');
  icon.addEventListener('click', async () => showPathResult(await copyText(file)));

  bindMenu(root, header.querySelector<HTMLElement>('.dv-menu')!, code);
}

function bindMenu(root: HTMLElement, menu: HTMLElement, code: string): void {
  const button = menu.querySelector<HTMLElement>('.dv-menu-btn')!;
  const close = () => menu.classList.remove('dv-open');
  button.addEventListener('click', () => menu.classList.toggle('dv-open'));
  document.addEventListener('click', (event) => { if (!menu.contains(event.target as Node)) close(); });

  const wrapItem = menu.querySelector<HTMLElement>('.dv-wrap-item')!;
  wrapItem.addEventListener('click', () => {
    wrapItem.setAttribute('aria-checked', String(root.classList.toggle('dv-wrap')));
    close();
  });

  // Меню сразу закрывается, поэтому результат виден на его кнопке.
  const showCodeResult = resultIcon(button, 'ti-dots');
  menu.querySelector('.dv-code-item')!.addEventListener('click', async () => {
    close();
    showCodeResult(await copyText(code));
  });
}

/**
 * Возвращает функцию, которая заменяет иконку галочкой или крестиком на полторы секунды.
 * normal — класс обычной иконки.
 */
export function resultIcon(icon: HTMLElement, normal: string): (ok: boolean) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const set = (name: string) => {
    icon.classList.remove(normal, 'ti-check', 'ti-x');
    icon.classList.add(name);
  };
  return (ok) => {
    set(ok ? 'ti-check' : 'ti-x');
    clearTimeout(timer);
    timer = setTimeout(() => set(normal), 1500);
  };
}

/** Копирует текст и сообщает, удалось ли. Буфер обмена может быть недоступен в iframe, тогда копируется через выделение текста. */
export async function copyText(text: string): Promise<boolean> {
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
