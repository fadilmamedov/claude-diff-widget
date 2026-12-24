import { clamp, element } from './controls';

/** Наименьший столбик, просвет между соседними и отступ от края области. */
const BAR = 9;
const SPACE = 3;
const EDGE = 3;

/** Место фразы в координатах всего кода. */
export interface Mark {
  from: number;
  to: number;
  isCurrent: boolean;
}

/** Столбики у края кода: где лежат места фразы и какое из них текущее. */
export interface Rail {
  el: HTMLElement;
  /** name — фраза, чьи места показаны. Пока она та же, столбики остаются теми же, и смена текущего видна как движение. */
  show(name: string | null, marks: Mark[]): void;
}

export function createRail(code: HTMLElement): Rail {
  const el = element('<div class="dw-rail"></div>');
  let shown: string | null = null;

  return {
    el,
    show(name, marks) {
      const { clientHeight, scrollHeight } = code;
      if (name !== shown || el.childElementCount !== marks.length) el.replaceChildren(...marks.map(() => element('<div class="dw-bar"></div>')));
      shown = name;
      // Если весь код помещается, все места и так на экране.
      el.hidden = scrollHeight <= clientHeight;
      const room = clientHeight - EDGE * 2;
      const at = (y: number) => EDGE + y / scrollHeight * room;
      const tops = spread(marks.map(({ from }) => at(from)), clientHeight - EDGE);
      marks.forEach(({ to, isCurrent }, i) => {
        const bar = el.children[i] as HTMLElement;
        const free = (tops[i + 1] ?? clientHeight - EDGE + SPACE) - SPACE - tops[i];
        bar.classList.toggle('dw-current', isCurrent);
        bar.style.top = `${tops[i]}px`;
        bar.style.height = `${clamp(Math.round(at(to)) - tops[i], BAR, Math.max(BAR, free))}px`;
      });
    },
  };
}

/** Раздвигает столбики, чтобы соседние места не слились в одно: порядок и число видны всегда. */
function spread(tops: number[], bottom: number): number[] {
  const step = BAR + SPACE;
  const placed: number[] = [];
  for (const top of tops) placed.push(Math.max(Math.round(top), placed.length ? placed[placed.length - 1] + step : 0));
  let limit = bottom - BAR;
  for (let i = placed.length - 1; i >= 0; i--, limit -= step) placed[i] = Math.min(placed[i], limit);
  return placed;
}
