// Closed-loop centerlines, one per track in tracks.ts. Positions on the course are
// expressed as (s, d): distance along the centerline and lateral offset (d > 0 = runner's right).

import { getTrackDef } from "./tracks";

export const HALF_W = 150;
export const LAPS = 3;
const N = 720;

export interface Track {
  n: number;
  xs: Float64Array;
  ys: Float64Array;
  txs: Float64Array;
  tys: Float64Array;
  cum: Float64Array;
  length: number;
}

export interface TrackPoint {
  x: number;
  y: number;
  tx: number;
  ty: number;
  angle: number;
}

const at = (a: Float64Array, i: number): number => a[i] ?? 0;

const cache = new Map<string, Track>();

export function getTrack(trackId?: string): Track {
  const def = getTrackDef(trackId);
  const cached = cache.get(def.id);
  if (cached) return cached;
  const shape = (t: number): [number, number] => {
    const r = def.radius(t);
    return [def.ax * r * Math.cos(t), def.ay * r * Math.sin(t)];
  };
  const xs = new Float64Array(N);
  const ys = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const [x, y] = shape((i / N) * Math.PI * 2);
    xs[i] = x;
    ys[i] = y;
  }
  const cum = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    cum[i + 1] = at(cum, i) + Math.hypot(at(xs, j) - at(xs, i), at(ys, j) - at(ys, i));
  }
  const txs = new Float64Array(N);
  const tys = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i + N - 1) % N;
    const b = (i + 1) % N;
    const dx = at(xs, b) - at(xs, a);
    const dy = at(ys, b) - at(ys, a);
    const l = Math.hypot(dx, dy) || 1;
    txs[i] = dx / l;
    tys[i] = dy / l;
  }
  const track = { n: N, xs, ys, txs, tys, cum, length: at(cum, N) };
  cache.set(def.id, track);
  return track;
}

export function newTrackPoint(): TrackPoint {
  return { x: 0, y: 0, tx: 1, ty: 0, angle: 0 };
}

export function sampleTrack(track: Track, s: number, out: TrackPoint): TrackPoint {
  const len = track.length;
  let m = s % len;
  if (m < 0) m += len;
  let lo = 0;
  let hi = track.n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (at(track.cum, mid) <= m) lo = mid;
    else hi = mid - 1;
  }
  const i = lo;
  const j = (i + 1) % track.n;
  const seg = at(track.cum, i + 1) - at(track.cum, i) || 1;
  const f = (m - at(track.cum, i)) / seg;
  out.x = at(track.xs, i) + (at(track.xs, j) - at(track.xs, i)) * f;
  out.y = at(track.ys, i) + (at(track.ys, j) - at(track.ys, i)) * f;
  const tx = at(track.txs, i) + (at(track.txs, j) - at(track.txs, i)) * f;
  const ty = at(track.tys, i) + (at(track.tys, j) - at(track.tys, i)) * f;
  const l = Math.hypot(tx, ty) || 1;
  out.tx = tx / l;
  out.ty = ty / l;
  out.angle = Math.atan2(out.ty, out.tx);
  return out;
}
