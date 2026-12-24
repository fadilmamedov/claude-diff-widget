/** Скругление плашки. */
const RADIUS = 5;

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

type Point = [x: number, y: number];

/** Контур плашки со скруглёнными углами для clip-path. Полосы, которые не соприкасаются, обводятся отдельно. */
export function outline(bands: Box[]): string {
  const shapes: Box[][] = [];
  for (const band of bands) {
    const shape = shapes[shapes.length - 1];
    const last = shape?.[shape.length - 1];
    if (last && Math.abs(last.left - band.left) < 1 && Math.abs(last.right - band.right) < 1) last.bottom = band.bottom;
    else if (last && Math.min(last.right, band.right) - Math.max(last.left, band.left) > RADIUS * 2) shape.push({ ...band });
    else shapes.push([{ ...band }]);
  }
  return shapes.map((shape) => rounded([
    ...shape.flatMap(({ right, top, bottom }): Point[] => [[right, top], [right, bottom]]),
    ...[...shape].reverse().flatMap(({ left, top, bottom }): Point[] => [[left, bottom], [left, top]]),
  ])).join('');
}

const distance = ([ax, ay]: Point, [bx, by]: Point) => Math.hypot(bx - ax, by - ay);

/** Замкнутый путь по точкам, у которого каждый угол скруглён, но не больше чем на половину соседней стороны. */
function rounded(all: Point[]): string {
  const points = all.filter((point, i) => distance(point, all.at(i - 1)!) > .5);
  const corners = points.map((corner, i) => {
    const before = points.at(i - 1)!;
    const after = points[(i + 1) % points.length];
    const size = Math.min(RADIUS, distance(corner, before) / 2, distance(corner, after) / 2);
    return `${toward(corner, before, size)}Q${pathPoint(corner)} ${toward(corner, after, size)}`;
  });
  return `M${corners.join('L')}Z`;
}

/** Точка на расстоянии size от угла в сторону соседней. */
function toward(corner: Point, next: Point, size: number): string {
  const part = size / distance(corner, next);
  return pathPoint([corner[0] + (next[0] - corner[0]) * part, corner[1] + (next[1] - corner[1]) * part]);
}

const pathPoint = ([x, y]: Point) => `${x.toFixed(2)} ${y.toFixed(2)}`;
