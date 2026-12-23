import { useEffect, useRef } from "react";
import { flightStage, tubePace } from "@/lib/event-drawing";
import { machineLayout, stageHeight, tubePoint, type MachineLayout } from "@/lib/drawing-tube";

/** The ball being drawn, timed on this device's clock. `number` stays null until the site reveals it. */
export type MachineDraw = { id: string; startMs: number; revealMs: number; number: number | null };

type Ball = { x: number; y: number; vx: number; vy: number; n: number; c: number };

const TAU = Math.PI * 2;

/**
 * The drawing machine: balls blown around a sphere, one sucked up the tube, round the page and down to the centre.
 * It only shows what it is told; the winner is picked and timed by the site.
 */
export function DrawingMachine({ numbers, draw, label }: { numbers: readonly number[]; draw: MachineDraw | null; label: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ numbers, draw });
  live.current = { numbers, draw };

  useEffect(() => {
    const foundBox = wrap.current; const foundCanvas = canvas.current;
    const found = foundCanvas?.getContext("2d");
    if (!foundBox || !foundCanvas || !found) return;
    const box: HTMLDivElement = foundBox; const el: HTMLCanvasElement = foundCanvas; const ctx: CanvasRenderingContext2D = found;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const style = getComputedStyle(el);
    const token = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
    const ink = { primary: token("--primary", "#b06cf0"), silver: token("--silver", "#c7c7d1"), pink: token("--neon-pink", "#ff2bd6"), gold: token("--gold", "#e8c14a"), dark: token("--background", "#0b0b0f"), text: token("--foreground", "#ececf2") };
    const ballInks = [ink.primary, ink.silver, ink.pink, ink.gold];
    // A colour the browser cannot read leaves the plain fallback in place.
    const fill = (color: string, fallback = "#b06cf0") => { ctx.fillStyle = fallback; ctx.fillStyle = color; };
    const stroke = (color: string, fallback = "#c7c7d1") => { ctx.strokeStyle = fallback; ctx.strokeStyle = color; };

    let m: MachineLayout = machineLayout(1, 1);
    let balls: Ball[] = [];
    let frame = 0; let last = 0;

    const ballSize = () => Math.max(0.07, Math.min(0.16, 0.62 / Math.sqrt(Math.max(1, balls.length))));
    function syncBalls() {
      const { numbers: wanted } = live.current;
      if (balls.length !== wanted.length) {
        balls = wanted.map((n, i) => { const a = (i * 2.4) % TAU; const d = 0.75 * Math.sqrt((i + 0.5) / wanted.length); return { x: Math.cos(a) * d, y: Math.sin(a) * d * 0.6 + 0.3, vx: 0, vy: 0, n, c: i % ballInks.length }; });
      } else balls.forEach((ball, i) => { ball.n = wanted[i] ?? ball.n; });
    }

    function step(dt: number, skip: number) {
      const rad = ballSize(); const limit = 1 - rad;
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i]; if (!b || i === skip) continue;
        b.vy += 2.4 * dt;
        b.vy -= Math.max(0, b.y + 0.35) * (8 + Math.random() * 7) * dt * (1 - Math.min(1, Math.abs(b.x)) * 0.5);
        b.vx += -b.y * 2.2 * dt; b.vy += b.x * 2.2 * dt;
        b.vx += (Math.random() - 0.5) * 10 * dt; b.vy += (Math.random() - 0.5) * 10 * dt;
        const speed = Math.hypot(b.vx, b.vy); if (speed > 3.2) { b.vx *= 3.2 / speed; b.vy *= 3.2 / speed; }
        b.x += b.vx * dt; b.y += b.vy * dt;
        const d = Math.hypot(b.x, b.y);
        if (d > limit && d > 0) { const nx = b.x / d; const ny = b.y / d; b.x = nx * limit; b.y = ny * limit; const vn = b.vx * nx + b.vy * ny; if (vn > 0) { b.vx -= 1.9 * vn * nx; b.vy -= 1.9 * vn * ny; } }
      }
      for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
        const a = balls[i]; const b = balls[j]; if (!a || !b || i === skip || j === skip) continue;
        const dx = b.x - a.x; const dy = b.y - a.y; const d = Math.hypot(dx, dy);
        if (d >= rad * 2 || d === 0) continue;
        const nx = dx / d; const ny = dy / d; const push = (rad * 2 - d) / 2;
        a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
        const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (vn > 0) { a.vx -= vn * nx; a.vy -= vn * ny; b.vx += vn * nx; b.vy += vn * ny; }
      }
    }

    function drawBall(x: number, y: number, r: number, color: string, text: string) {
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); fill(color); ctx.fill();
      ctx.beginPath(); ctx.arc(x - r * 0.32, y - r * 0.36, r * 0.3, 0, TAU); ctx.globalAlpha = 0.35; ctx.fillStyle = "#ffffff"; ctx.fill(); ctx.globalAlpha = 1;
      if (!text || r < 9) return;
      fill(ink.dark, "#0b0b0f"); ctx.textAlign = "center"; ctx.textBaseline = "middle";
      if (text.length > 3 && r < 30) {
        const half = Math.ceil(text.length / 2); ctx.font = `700 ${Math.round(r * 0.62)}px ui-monospace, monospace`;
        ctx.fillText(text.slice(0, half), x, y - r * 0.3); ctx.fillText(text.slice(half), x, y + r * 0.34);
      } else { ctx.font = `700 ${Math.round(text.length > 3 ? r * 0.44 : r * 0.9)}px ui-monospace, monospace`; ctx.fillText(text, x, y + 1); }
    }

    function tracePath() {
      const { xs, ys } = m.tube;
      ctx.beginPath(); ctx.moveTo(xs[0] ?? 0, ys[0] ?? 0);
      for (let i = 1; i < xs.length; i++) ctx.lineTo(xs[i] ?? 0, ys[i] ?? 0);
    }

    function paint() {
      const { draw: current } = live.current;
      const stage = current ? flightStage((Date.now() - current.startMs) / Math.max(1, current.revealMs - current.startMs)) : null;
      ctx.clearRect(0, 0, m.w, m.h);
      ctx.lineCap = "round"; ctx.lineJoin = "round";

      // The tube, back to front: wall, dark inside, the ball, then a strip of shine.
      tracePath(); ctx.globalAlpha = 0.75; stroke(ink.silver); ctx.lineWidth = m.tubeW; ctx.stroke();
      tracePath(); ctx.globalAlpha = 0.9; stroke(ink.dark, "#0b0b0f"); ctx.lineWidth = m.tubeW - 4; ctx.stroke(); ctx.globalAlpha = 1;
      if (stage?.phase === "tube" && !still) { const [x, y] = tubePoint(m.tube, tubePace(stage.t)); drawBall(x, y, m.tubeW * 0.38, ink.primary, ""); }
      tracePath(); ctx.globalAlpha = 0.1; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = m.tubeW * 0.2; ctx.stroke(); ctx.globalAlpha = 1;

      // Where the winning ball comes to rest.
      ctx.beginPath(); ctx.arc(m.landX, m.landY, m.landR + 6, 0, TAU); ctx.setLineDash([6, 8]); ctx.globalAlpha = 0.45; stroke(ink.silver); ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;

      // The sphere and the balls blowing around inside it.
      ctx.beginPath(); ctx.arc(m.cx, m.cy, m.r, 0, TAU); ctx.globalAlpha = 0.92; fill(ink.dark, "#0b0b0f"); ctx.fill(); ctx.globalAlpha = 1;
      const rad = ballSize() * m.r; const taken = current ? 0 : -1;
      balls.forEach((b, i) => { if (i !== taken) drawBall(m.cx + b.x * m.r, m.cy + b.y * m.r, rad, ballInks[b.c] ?? ink.primary, String(b.n)); });
      ctx.beginPath(); ctx.arc(m.cx, m.cy, m.r, 0, TAU); stroke(ink.silver); ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.arc(m.cx, m.cy, m.r * 0.86, Math.PI * 1.08, Math.PI * 1.42); ctx.globalAlpha = 0.3; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = Math.max(3, m.r * 0.05); ctx.stroke(); ctx.globalAlpha = 1;

      if (!current || !stage) return;
      const first = balls[0];
      if (stage.phase === "suction" && first && !still) {
        const fromX = m.cx + first.x * m.r; const fromY = m.cy + first.y * m.r; const e = stage.t * stage.t;
        drawBall(fromX + (m.cx - fromX) * e, fromY + (m.cy - m.r - fromY) * e, rad + (m.tubeW * 0.38 - rad) * e, ink.primary, "");
      } else if (stage.phase === "drop" && !still) {
        const [x, y] = tubePoint(m.tube, 1); const e = stage.t * stage.t;
        drawBall(x + (m.landX - x) * e, y + (m.landY - y) * e, m.tubeW * 0.38 + (m.landR - m.tubeW * 0.38) * e, ink.primary, "");
      } else if (stage.phase === "landed") {
        drawBall(m.landX, m.landY, m.landR, ink.primary, current.number === null ? "?" : String(current.number));
      }
    }

    function resize() {
      const w = Math.max(1, box.clientWidth); const h = stageHeight(w); const dpr = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.round(w * dpr); el.height = Math.round(h * dpr); el.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      m = machineLayout(w, h);
      if (still) { syncBalls(); paint(); }
    }

    function tick(time: number) {
      const dt = Math.min(0.033, last ? (time - last) / 1000 : 0.016); last = time;
      syncBalls(); step(dt, live.current.draw ? 0 : -1); paint();
      frame = requestAnimationFrame(tick);
    }

    const sizes = new ResizeObserver(resize);
    sizes.observe(box);
    resize();
    // Visitors who asked for less motion get a still machine that refreshes once a second, so the result still appears.
    const slow = still ? window.setInterval(() => { syncBalls(); paint(); }, 1000) : 0;
    if (!still) frame = requestAnimationFrame(tick);
    return () => { sizes.disconnect(); cancelAnimationFrame(frame); if (slow) window.clearInterval(slow); };
  }, []);

  return <div ref={wrap} className="relative w-full"><canvas ref={canvas} role="img" aria-label={label} className="block w-full" /></div>;
}
