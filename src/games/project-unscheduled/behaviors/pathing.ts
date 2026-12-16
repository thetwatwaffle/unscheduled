/**
 * Path-finding for one room: a flood fill (BFS) from the player's cell gives
 * every cell its distance, and an enemy simply steps to its lowest neighbour.
 * No Phaser here.
 */
export interface FlowField { w: number; h: number; dist: Int16Array }

const STEPS: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** Distances to (tx, ty) over a w x h grid; -1 = cannot be reached. The target is clamped into the grid. */
export function buildFlowField(w: number, h: number, blocked: (x: number, y: number) => boolean, tx: number, ty: number): FlowField {
  const dist = new Int16Array(w * h).fill(-1);
  const sx = Math.max(0, Math.min(w - 1, tx)), sy = Math.max(0, Math.min(h - 1, ty));
  dist[sy * w + sx] = 0;
  const queue = [sy * w + sx];
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i] ?? 0;
    const x = at % w, y = (at - x) / w;
    for (let s = 0; s < 4; s++) {
      const [dx, dy] = STEPS[s] as [number, number];
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || blocked(nx, ny)) continue;
      const n = ny * w + nx;
      if (dist[n] !== -1) continue;
      dist[n] = (dist[at] ?? 0) + 1;
      queue.push(n);
    }
  }
  return { w, h, dist };
}

/**
 * The step (dx, dy each -1, 0 or 1) from a cell toward the target, or null when
 * the cell is cut off or already there. Diagonals never cut a corner.
 */
export function flowStep(f: FlowField, x: number, y: number): { dx: number; dy: number } | null {
  const at = (cx: number, cy: number) => (cx < 0 || cy < 0 || cx >= f.w || cy >= f.h ? -1 : (f.dist[cy * f.w + cx] ?? -1));
  const here = at(x, y);
  if (here <= 0) return null;
  let best: { dx: number; dy: number } | null = null;
  let bestDist = here;
  for (const [dx, dy] of STEPS) {
    const d = at(x + dx, y + dy);
    if (d < 0 || d >= bestDist) continue;
    if (dx !== 0 && dy !== 0 && (at(x + dx, y) < 0 || at(x, y + dy) < 0)) continue;
    best = { dx, dy };
    bestDist = d;
  }
  return best;
}
