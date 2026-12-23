// The shape of the drawing machine: where the sphere sits, where the winning ball lands, and the long tube between them.

export type Point = readonly [number, number];

/** The tube's route across the stage, as fractions of its width and height. It runs behind the event name at the top. */
export const TUBE_ROUTE: readonly Point[] = [
  [0.5, 0.585], [0.68, 0.545], [0.88, 0.6], [0.95, 0.76], [0.88, 0.93], [0.83, 0.7], [0.8, 0.48], [0.93, 0.3], [0.84, 0.1],
  [0.62, 0.045], [0.4, 0.115], [0.18, 0.05], [0.05, 0.17], [0.14, 0.33], [0.3, 0.24], [0.2, 0.45], [0.06, 0.6], [0.08, 0.8],
  [0.14, 0.94], [0.19, 0.72], [0.27, 0.5], [0.3, 0.33], [0.5, 0.22], [0.5, 0.33],
];

export type Tube = { xs: Float32Array; ys: Float32Array; at: Float32Array; length: number };

/** A smooth curve through the points, with the distance travelled at each sample so a ball can move at a steady pace. */
export function buildTube(points: readonly Point[], perSegment = 18): Tube {
  const xs: number[] = []; const ys: number[] = [];
  const get = (i: number): Point => points[Math.max(0, Math.min(points.length - 1, i))] ?? [0, 0];
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = get(i - 1); const [x1, y1] = get(i); const [x2, y2] = get(i + 1); const [x3, y3] = get(i + 2);
    for (let k = 0; k < perSegment; k++) {
      const t = k / perSegment; const t2 = t * t; const t3 = t2 * t;
      xs.push(0.5 * (2 * x1 + (x2 - x0) * t + (2 * x0 - 5 * x1 + 4 * x2 - x3) * t2 + (3 * x1 - x0 - 3 * x2 + x3) * t3));
      ys.push(0.5 * (2 * y1 + (y2 - y0) * t + (2 * y0 - 5 * y1 + 4 * y2 - y3) * t2 + (3 * y1 - y0 - 3 * y2 + y3) * t3));
    }
  }
  const [endX, endY] = get(points.length - 1);
  xs.push(endX); ys.push(endY);
  const at = new Float32Array(xs.length);
  for (let i = 1; i < xs.length; i++) at[i] = (at[i - 1] ?? 0) + Math.hypot((xs[i] ?? 0) - (xs[i - 1] ?? 0), (ys[i] ?? 0) - (ys[i - 1] ?? 0));
  return { xs: Float32Array.from(xs), ys: Float32Array.from(ys), at, length: at[at.length - 1] ?? 0 };
}

/** Where a ball is after travelling the given share (0 to 1) of the tube. */
export function tubePoint(tube: Tube, share: number): Point {
  const target = Math.max(0, Math.min(1, share)) * tube.length;
  let low = 0; let high = tube.at.length - 1;
  while (high - low > 1) { const mid = (low + high) >> 1; if ((tube.at[mid] ?? 0) <= target) low = mid; else high = mid; }
  const a = tube.at[low] ?? 0; const b = tube.at[high] ?? a;
  const f = b > a ? (target - a) / (b - a) : 0;
  const x0 = tube.xs[low] ?? 0; const y0 = tube.ys[low] ?? 0;
  return [x0 + ((tube.xs[high] ?? x0) - x0) * f, y0 + ((tube.ys[high] ?? y0) - y0) * f];
}

export const stageHeight = (width: number) => Math.round(Math.max(540, Math.min(780, width * 1.5)));

export type MachineLayout = { w: number; h: number; cx: number; cy: number; r: number; landX: number; landY: number; landR: number; tubeW: number; tube: Tube };

/** Sphere at the bottom, landing spot in the centre, tube from the top of the sphere all the way round to the landing spot. */
export function machineLayout(w: number, h: number): MachineLayout {
  const r = Math.min(w * 0.3, h * 0.17); const cx = w / 2; const cy = h * 0.8;
  const tubeW = Math.max(20, Math.min(34, w * 0.07));
  const route: Point[] = [[cx, cy - r + tubeW * 0.2], ...TUBE_ROUTE.map(([x, y]): Point => [x * w, y * h])];
  return { w, h, cx, cy, r, landX: cx, landY: h * 0.44, landR: Math.min(w * 0.13, 56), tubeW, tube: buildTube(route) };
}
