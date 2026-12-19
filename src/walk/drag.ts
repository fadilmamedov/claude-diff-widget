// Сдвиг, после которого нажатие считается перетаскиванием: иначе двойной щелчок тоже менял бы размер.
const THRESHOLD = 2;

/**
 * Делает границу перетаскиваемой. start вызывается, когда границу потянули, и возвращает функцию,
 * которая получает сдвиг от начала. Сдвиг считается по экрану: когда тянут нижний край, iframe
 * растёт, и положение указателя относительно страницы меняется само.
 */
export function makeDraggable(edge: HTMLElement, start: () => (dx: number, dy: number) => void): void {
  edge.addEventListener('pointerdown', (down) => {
    if (down.button !== 0) return;
    down.preventDefault();
    edge.setPointerCapture(down.pointerId);
    edge.classList.add('dw-dragged');
    let resize: ReturnType<typeof start> | null = null;
    edge.onpointermove = (move) => {
      const dx = move.screenX - down.screenX;
      const dy = move.screenY - down.screenY;
      if (!resize && Math.abs(dx) + Math.abs(dy) <= THRESHOLD) return;
      resize ??= start();
      resize(dx, dy);
    };
    edge.onlostpointercapture = () => {
      edge.onpointermove = null;
      edge.classList.remove('dw-dragged');
    };
  });
}
