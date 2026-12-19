// Сдвиг, после которого нажатие считается перетаскиванием: иначе двойной щелчок тоже менял бы размер.
const THRESHOLD = 2;

// На каком пути указателя измеряется масштаб: на совсем коротком мешает округление.
const MEASURED = 20;

/**
 * Сколько экранных пикселей приходится на пиксель страницы, или null, если это ещё не измерено.
 * Экранные координаты не учитывают масштаб, который выбрал владелец, а спросить о нём iframe не у
 * кого, поэтому он измеряется по движению указателя. Годится только сдвиг вбок: вверх и вниз iframe
 * может ехать вместе с чатом.
 */
let zoom: number | null = null;
let mark: { client: number; screen: number; ratio: number; time: number } | null = null;

function measureZoom({ clientX, screenX, timeStamp }: PointerEvent): void {
  // После перерыва окно могло переехать, а масштаб смениться.
  if (!mark || mark.ratio !== devicePixelRatio || timeStamp - mark.time > 500) {
    if (mark && mark.ratio !== devicePixelRatio) zoom = null;
    mark = { client: clientX, screen: screenX, ratio: devicePixelRatio, time: timeStamp };
    return;
  }
  mark.time = timeStamp;
  const path = clientX - mark.client;
  if (Math.abs(path) < MEASURED) return;
  const measured = (screenX - mark.screen) / path;
  if (isZoom(measured)) zoom = measured;
}

const isZoom = (value: number) => value > 0.2 && value < 6;

/**
 * Масштаб для одного перетаскивания. Если заранее его измерить не успели, годится первый сдвиг самой
 * границы: iframe ещё не начал расти, и указатель прошёл в нём тот же путь, что и по экрану.
 */
function dragZoom(down: PointerEvent, move: PointerEvent): number {
  const x = move.clientX - down.clientX;
  const y = move.clientY - down.clientY;
  const measured = ((move.screenX - down.screenX) * x + (move.screenY - down.screenY) * y) / (x * x + y * y);
  return zoom ?? (isZoom(measured) ? measured : 1);
}

/** Начинает следить за масштабом страницы. Он нужен границам, которые считают сдвиг по экрану. */
export function watchZoom(): void {
  document.addEventListener('pointermove', measureZoom, { capture: true, passive: true });
}

/**
 * Делает границу перетаскиваемой. start вызывается, когда границу потянули, и возвращает функцию,
 * которая получает сдвиг от начала. onScreen нужен нижнему краю: вместе с ним растёт iframe, чат
 * может его сдвинуть, и тогда положение указателя на странице меняется само.
 */
export function makeDraggable(edge: HTMLElement, start: () => (dx: number, dy: number) => void, onScreen = false): void {
  edge.addEventListener('pointerdown', (down) => {
    if (down.button !== 0) return;
    down.preventDefault();
    edge.setPointerCapture(down.pointerId);
    edge.classList.add('dw-dragged');
    let resize: ReturnType<typeof start> | null = null;
    // Масштаб берётся один раз: если уточнять его на ходу, размер менялся бы скачком.
    let scale = 1;
    edge.onpointermove = (move) => {
      const dx = move.clientX - down.clientX;
      const dy = move.clientY - down.clientY;
      if (!resize) {
        if (Math.abs(dx) + Math.abs(dy) <= THRESHOLD) return;
        if (onScreen) scale = dragZoom(down, move);
        resize = start();
      }
      if (onScreen) resize((move.screenX - down.screenX) / scale, (move.screenY - down.screenY) / scale);
      else resize(dx, dy);
    };
    edge.onlostpointercapture = () => {
      edge.onpointermove = null;
      edge.classList.remove('dw-dragged');
    };
  });
}
