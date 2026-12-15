import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { sfx } from "@/games/waffle-dash/audio";
import {
  boostLeft,
  createGame,
  invincibleLeft,
  isSlipping,
  isStunned,
  step,
  STEP,
  type EventType,
  type GameState,
} from "@/games/waffle-dash/engine";
import { formatTime } from "@/games/waffle-dash/party";
import { Fx, PLAYER_Y, Renderer, viewScale } from "@/games/waffle-dash/render";
import { LAPS } from "@/games/waffle-dash/track";
import { cn } from "@/lib/utils";
import { ArcadeButton, ItemIcon, SoundButton } from "./ui";

interface Props {
  playerName: string;
  turnLabel: string;
  soundOn: boolean;
  onToggleSound: () => void;
  onFinish: (timeMs: number) => void;
  onQuit: () => void;
}

interface Hud {
  lap: number;
  jam: number;
  bacon: number;
  boost: number;
  inv: number;
  sticky: boolean;
  stun: boolean;
  slip: boolean;
  canBoost: boolean;
  canBacon: boolean;
}

const HUD0: Hud = {
  lap: 1,
  jam: 0,
  bacon: 0,
  boost: 0,
  inv: 0,
  sticky: false,
  stun: false,
  slip: false,
  canBoost: false,
  canBacon: false,
};

const JOY_RADIUS = 52;

export function GameScreen({ playerName, turnLabel, soundOn, onToggleSound, onFinish, onQuit }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const joyBaseRef = useRef<HTMLDivElement>(null);
  const joyKnobRef = useRef<HTMLDivElement>(null);
  const input = useRef({ left: false, right: false, down: false, jx: 0, jy: 0, boost: false, bacon: false });
  const joy = useRef<{ id: number; ox: number; oy: number } | null>(null);
  const pausedRef = useRef(false);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const [paused, setPausedState] = useState(false);
  const [hud, setHud] = useState<Hud>(HUD0);
  const [finishMs, setFinishMs] = useState<number | null>(null);
  const [runKey, setRunKey] = useState(0);
  const finishedRef = useRef(false);

  const setPaused = useCallback((v: boolean) => {
    if (finishedRef.current) return;
    pausedRef.current = v;
    setPausedState(v);
  }, []);

  const restart = () => {
    sfx.click();
    finishedRef.current = false;
    pausedRef.current = false;
    setPausedState(false);
    setFinishMs(null);
    setHud(HUD0);
    setRunKey((k) => k + 1);
  };

  // --- main loop ----------------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const game: GameState = createGame();
    const renderer = new Renderer(ctx);
    const fx = new Fx();
    let w = 1;
    let h = 1;
    let dpr = 1;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(1, rect.width);
      h = Math.max(1, rect.height);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let finishTimer = 0;
    let hudKey = "";
    sfx.tick();

    const handle = (ev: EventType) => {
      const sc = viewScale(w, h);
      const px = w / 2 + game.p.d * sc;
      const py = h * PLAYER_Y;
      switch (ev) {
        case "tick":
          sfx.tick();
          break;
        case "go":
          sfx.go();
          fx.popup(w / 2, h * 0.4, "GO!", "#ffe45c");
          fx.squash(-0.5);
          break;
        case "jam":
          sfx.jam();
          fx.burst(px, py, ["#e5383b", "#ff8fa0", "#fff4dc"], 14, 260, true);
          fx.popup(px, py - 60, "+JAM", "#ff8fa0");
          fx.squash(0.4);
          break;
        case "bacon_pick":
          sfx.baconPick();
          fx.burst(px, py, ["#ffc940", "#f39a82", "#fff4dc"], 14, 260, true);
          fx.popup(px, py - 60, "+BACON", "#ffc940");
          fx.squash(0.4);
          break;
        case "boost":
          sfx.boost();
          fx.burst(px, py + 20, ["#e5383b", "#ff9f1c", "#ffe45c"], 22, 380);
          fx.popup(px, py - 104, "JAM BOOST!", "#ff8fa0");
          fx.squash(-0.7);
          fx.shake = Math.max(fx.shake, 0.45);
          break;
        case "bacon":
          sfx.bacon();
          fx.burst(px, py, ["#ffe45c", "#ffffff", "#ffc940"], 30, 420, true);
          fx.popup(px, py - 104, "INVINCIBLE!", "#ffe45c");
          fx.flash = 0.7;
          fx.flashColor = "255,214,64";
          fx.squash(-0.6);
          break;
        case "bacon_end":
          sfx.baconEnd();
          break;
        case "syrup":
          sfx.syrup();
          fx.burst(px, py, ["#9a4a10", "#c26a1c"], 12, 200);
          fx.popup(px, py - 60, "STICKY!", "#e9a45c");
          fx.squash(0.6);
          break;
        case "fork":
          sfx.fork();
          fx.burst(px, py, ["#ffffff", "#e5383b", "#d5dbe4"], 22, 420, true);
          fx.popup(px, py - 60, "OUCH!", "#ff6b6b");
          fx.shake = 1;
          fx.flash = 0.9;
          fx.flashColor = "229,56,59";
          fx.squash(0.9);
          break;
        case "butter":
          sfx.butter();
          fx.burst(px, py, ["#ffe45c", "#fff2a1"], 16, 300);
          fx.popup(px, py - 60, "WHOA!", "#ffe45c");
          fx.shake = Math.max(fx.shake, 0.6);
          fx.squash(0.5);
          break;
        case "smash":
          sfx.smash();
          fx.burst(px, py - 20, ["#ffe45c", "#ffffff", "#d5dbe4"], 18, 420, true);
          fx.popup(px, py - 60, "SMASH!", "#ffe45c");
          fx.shake = Math.max(fx.shake, 0.5);
          break;
        case "lap":
          sfx.lap();
          fx.popup(w / 2, h * 0.32, game.lap === LAPS ? "FINAL LAP!" : `LAP ${game.lap}`, "#ffffff");
          break;
        case "finish": {
          sfx.finish();
          finishedRef.current = true;
          const colors = ["#e5383b", "#ffe45c", "#3f9b4b", "#4a5bbf", "#ff9f1c", "#ffffff"];
          for (let i = 0; i < 5; i++) fx.burst(w * (0.15 + i * 0.175), h * 0.3, colors, 22, 520, i % 2 === 0, 500);
          fx.shake = 0.6;
          const ms = game.finishMs ?? 0;
          setFinishMs(ms);
          finishTimer = window.setTimeout(() => onFinishRef.current(ms), 1700);
          break;
        }
      }
    };

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      const time = now / 1000;
      const running = !pausedRef.current;
      if (running && game.status !== "finished") {
        acc += dt;
        const i = input.current;
        while (acc >= STEP) {
          const x = Math.max(-1, Math.min(1, (i.right ? 1 : 0) - (i.left ? 1 : 0) + i.jx));
          const brake = Math.max(i.down ? 1 : 0, i.jy > 0.3 ? Math.min(1, (i.jy - 0.3) / 0.6) : 0);
          step(game, { x, brake, boost: i.boost, bacon: i.bacon });
          i.boost = false;
          i.bacon = false;
          acc -= STEP;
          if (game.events.length > 0) {
            for (const ev of game.events) handle(ev);
            game.events.length = 0;
          }
        }
      }
      if (running) {
        const sc = viewScale(w, h);
        const moving = game.status === "running";
        // The stride follows the runner's real speed, so the waffle visibly runs rather than slides.
        const pace = moving ? game.p.speed / game.baseSpeed : 0;
        fx.stride += (Math.min(1.25, pace * 1.05) - fx.stride) * Math.min(1, dt * 9);
        fx.run += dt * (5 + pace * 9);
        if (isSlipping(game)) fx.spin += dt * 17;
        else if (fx.spin !== 0) {
          fx.spin %= Math.PI * 2;
          fx.spin += (Math.PI * 2 - fx.spin) * Math.min(1, dt * 12);
          if (Math.PI * 2 - fx.spin < 0.05) fx.spin = 0;
        }
        fx.update(dt, moving ? game.p.speed * sc : 0);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderer.draw(ctx, w, h, game, fx, time);

      if (timerRef.current) timerRef.current.textContent = game.elapsed.toFixed(2);
      if (progressRef.current) progressRef.current.style.width = `${Math.min(100, (game.p.dist / game.total) * 100)}%`;
      const next: Hud = {
        lap: game.lap,
        jam: game.p.jam,
        bacon: game.p.bacon,
        boost: Math.ceil(boostLeft(game) * 10) / 10,
        inv: Math.ceil(invincibleLeft(game) * 10) / 10,
        sticky: game.p.sticky,
        stun: isStunned(game),
        slip: isSlipping(game),
        canBoost: game.status === "running" && game.p.jam > 0 && boostLeft(game) <= 0 && !isStunned(game),
        canBacon: game.status === "running" && game.p.bacon > 0 && invincibleLeft(game) <= 0,
      };
      const key = JSON.stringify(next);
      if (key !== hudKey) {
        hudKey = key;
        setHud(next);
      }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(finishTimer);
      ro.disconnect();
    };
  }, [runKey]);

  // --- keyboard, scroll and zoom locking --------------------------------------------
  useEffect(() => {
    const set = (e: KeyboardEvent, down: boolean) => {
      const i = input.current;
      switch (e.code) {
        case "ArrowLeft":
        case "KeyA":
          i.left = down;
          break;
        case "ArrowRight":
        case "KeyD":
          i.right = down;
          break;
        case "ArrowDown":
        case "KeyS":
          i.down = down;
          break;
        case "ArrowUp":
        case "KeyW":
          break;
        case "Space":
          if (down && !e.repeat) i.boost = true;
          break;
        case "ShiftLeft":
        case "ShiftRight":
          if (down && !e.repeat) i.bacon = true;
          break;
        case "KeyP":
        case "Escape":
          if (down && !e.repeat) setPaused(!pausedRef.current);
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    const kd = (e: KeyboardEvent) => set(e, true);
    const ku = (e: KeyboardEvent) => set(e, false);
    const stop = (e: Event) => {
      if (!pausedRef.current && e.cancelable) e.preventDefault();
    };
    const hide = () => {
      if (document.hidden) setPaused(true);
    };
    const blur = () => {
      const i = input.current;
      i.left = i.right = i.down = false;
    };
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("blur", blur);
    document.addEventListener("visibilitychange", hide);
    // iOS pinch / double-tap zoom and rubber-band scrolling
    document.addEventListener("gesturestart", stop, { passive: false });
    document.addEventListener("touchmove", stop, { passive: false });
    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overscrollBehavior = "none";
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    return () => {
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", hide);
      document.removeEventListener("gesturestart", stop);
      document.removeEventListener("touchmove", stop);
      document.body.style.overflow = prevOverflow;
      document.documentElement.style.overscrollBehavior = prevOverscroll;
    };
  }, [setPaused]);

  // --- joystick -----------------------------------------------------------------------
  const moveKnob = (dx: number, dy: number) => {
    if (joyKnobRef.current) joyKnobRef.current.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const joyDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (joy.current) return;
    sfx.unlock();
    e.currentTarget.setPointerCapture(e.pointerId);
    joy.current = { id: e.pointerId, ox: e.clientX, oy: e.clientY };
    const zone = e.currentTarget.getBoundingClientRect();
    const base = joyBaseRef.current;
    if (base) {
      base.style.left = `${e.clientX - zone.left}px`;
      base.style.top = `${e.clientY - zone.top}px`;
      base.style.bottom = "auto";
      base.style.opacity = "1";
    }
  };
  const joyMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const j = joy.current;
    if (!j || j.id !== e.pointerId) return;
    let dx = e.clientX - j.ox;
    let dy = e.clientY - j.oy;
    const len = Math.hypot(dx, dy);
    if (len > JOY_RADIUS) {
      dx = (dx / len) * JOY_RADIUS;
      dy = (dy / len) * JOY_RADIUS;
    }
    const nx = dx / JOY_RADIUS;
    const ny = dy / JOY_RADIUS;
    input.current.jx = Math.abs(nx) < 0.12 ? 0 : nx;
    input.current.jy = ny;
    moveKnob(dx, dy);
  };
  const joyUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const j = joy.current;
    if (!j || j.id !== e.pointerId) return;
    joy.current = null;
    input.current.jx = 0;
    input.current.jy = 0;
    moveKnob(0, 0);
    const base = joyBaseRef.current;
    if (base) {
      base.style.left = "";
      base.style.top = "";
      base.style.bottom = "";
      base.style.opacity = "";
    }
  };

  const press = (which: "boost" | "bacon") => (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    sfx.unlock();
    input.current[which] = true;
  };

  const effects: { label: string; tone: string }[] = [];
  if (hud.inv > 0) effects.push({ label: `Invincible ${hud.inv.toFixed(1)}s`, tone: "bg-gold text-foreground" });
  if (hud.boost > 0) effects.push({ label: `Jam boost ${hud.boost.toFixed(1)}s`, tone: "bg-primary text-primary-foreground" });
  if (hud.stun) effects.push({ label: "Forked! Stunned", tone: "bg-foreground text-background" });
  if (hud.slip) effects.push({ label: "Buttered! Sliding", tone: "bg-secondary text-secondary-foreground" });
  if (hud.sticky) effects.push({ label: "Sticky syrup: slow", tone: "bg-syrup text-background" });

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 touch-none overflow-hidden bg-foreground select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      <canvas ref={canvasRef} className="absolute inset-0 size-full" aria-label="Race track" />

      {/* HUD */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-2 px-3"
        style={{
          paddingTop: "max(0.6rem, env(safe-area-inset-top))",
          paddingLeft: "max(0.75rem, env(safe-area-inset-left))",
          paddingRight: "max(0.75rem, env(safe-area-inset-right))",
        }}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2">
          <div className="min-w-0 justify-self-start rounded-2xl border-[3px] border-foreground bg-card px-3 py-1 shadow-chunk-sm">
            <p className="truncate font-display text-lg leading-tight uppercase" data-testid="hud-player">
              {playerName}
            </p>
            <p className="truncate text-xs leading-tight text-muted-foreground">{turnLabel}</p>
          </div>
          <div className="rounded-2xl border-[3px] border-foreground bg-secondary px-4 py-1 text-center shadow-chunk-sm">
            <p className="font-display text-3xl leading-none tabular-nums">
              <span ref={timerRef} data-testid="hud-timer">
                0.00
              </span>
            </p>
            <p className="text-xs leading-tight uppercase">
              Lap {hud.lap}/{LAPS}
            </p>
          </div>
          <div className="pointer-events-auto flex gap-2 justify-self-end">
            <SoundButton on={soundOn} onToggle={onToggleSound} />
            <ArcadeButton size="icon" aria-label="Pause" onClick={() => setPaused(true)}>
              <svg viewBox="0 0 24 24" className="size-6" fill="currentColor" aria-hidden>
                <rect x="5" y="4" width="5" height="16" rx="1.5" />
                <rect x="14" y="4" width="5" height="16" rx="1.5" />
              </svg>
            </ArcadeButton>
          </div>
        </div>
        <div
          className="h-4 overflow-hidden rounded-full border-[3px] border-foreground bg-card"
          role="progressbar"
          aria-label="Race progress"
        >
          <div ref={progressRef} className="h-full rounded-full bg-primary" style={{ width: "0%" }} />
        </div>
        <div className="flex flex-wrap justify-center gap-1.5" aria-live="polite">
          {effects.map((fxItem) => (
            <span
              key={fxItem.label.replace(/[\d.]+s/, "")}
              className={cn(
                "rounded-full border-[3px] border-foreground px-3 py-0.5 font-display text-sm uppercase tabular-nums",
                fxItem.tone,
              )}
            >
              {fxItem.label}
            </span>
          ))}
        </div>
      </div>

      {/* Touch controls */}
      <div
        className="absolute bottom-0 left-0 h-[55%] w-1/2 touch-none"
        onPointerDown={joyDown}
        onPointerMove={joyMove}
        onPointerUp={joyUp}
        onPointerCancel={joyUp}
        data-testid="joystick-zone"
        aria-label="Steering joystick: drag left or right to steer, pull back to brake"
        role="application"
      >
        <div
          ref={joyBaseRef}
          className="absolute size-28 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-foreground bg-card/55 opacity-80"
          style={{
            left: "calc(4.75rem + env(safe-area-inset-left))",
            bottom: "calc(-2.25rem + env(safe-area-inset-bottom))",
          }}
        >
          <div
            ref={joyKnobRef}
            className="absolute inset-0 m-auto size-14 rounded-full border-[3px] border-foreground bg-secondary shadow-chunk-sm"
          />
        </div>
      </div>
      <div
        className="absolute right-0 bottom-0 flex items-end gap-3"
        style={{
          paddingRight: "max(0.9rem, env(safe-area-inset-right))",
          paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))",
        }}
      >
        <ActionButton
          label="Bacon"
          hint="3s invincible"
          keyHint="Shift"
          kind="bacon"
          count={hud.bacon}
          ready={hud.canBacon}
          tone="bg-gold"
          onPress={press("bacon")}
        />
        <ActionButton
          label="Boost"
          hint="Jam sprint"
          keyHint="Space"
          kind="jam"
          count={hud.jam}
          ready={hud.canBoost}
          tone="bg-primary text-primary-foreground"
          onPress={press("boost")}
        />
      </div>

      {finishMs !== null && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-foreground/35">
          <div className="animate-pop-in text-center">
            <p className="arcade-title text-6xl text-secondary uppercase sm:text-7xl">Finish!</p>
            <p className="arcade-title mt-2 text-4xl text-card tabular-nums">{formatTime(finishMs)}</p>
          </div>
        </div>
      )}

      {paused && finishMs === null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-title"
          className="absolute inset-0 z-10 flex items-center justify-center bg-foreground/65 p-4"
        >
          <div className="animate-pop-in w-full max-w-xs rounded-3xl border-[3px] border-foreground bg-card p-5 text-center shadow-chunk">
            <h2 id="pause-title" className="font-display text-3xl uppercase">
              Paused
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{playerName}, the clock is stopped.</p>
            <div className="mt-4 flex flex-col gap-3">
              <ArcadeButton
                variant="primary"
                size="lg"
                autoFocus
                onClick={() => {
                  sfx.click();
                  setPaused(false);
                }}
              >
                Resume
              </ArcadeButton>
              <ArcadeButton variant="butter" size="lg" onClick={restart}>
                Restart run
              </ArcadeButton>
              <ArcadeButton size="lg" onClick={onQuit}>
                Quit run
              </ArcadeButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ActionButton({
  label,
  hint,
  keyHint,
  kind,
  count,
  ready,
  tone,
  onPress,
}: {
  label: string;
  hint: string;
  keyHint: string;
  kind: "jam" | "bacon";
  count: number;
  ready: boolean;
  tone: string;
  onPress: (e: ReactPointerEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      disabled={!ready}
      onPointerDown={onPress}
      aria-label={`${label}: ${hint}. ${count} held.`}
      className={cn(
        "relative flex size-[5.5rem] touch-none flex-col items-center justify-center rounded-full border-[3px] border-foreground font-display uppercase shadow-chunk transition-transform select-none active:translate-y-1 active:shadow-chunk-sm",
        ready ? cn(tone, "animate-wobble") : "bg-card/70 text-muted-foreground shadow-chunk-sm",
      )}
    >
      <ItemIcon kind={kind} size={30} className={ready ? "" : "opacity-50"} />
      <span className="text-base leading-none">{label}</span>
      <span className="font-sans text-[0.6rem] leading-tight font-extrabold normal-case">{hint}</span>
      <span
        className="absolute -top-1 -right-1 flex size-7 items-center justify-center rounded-full border-[3px] border-foreground bg-card text-sm text-foreground tabular-nums"
        data-testid={`${kind}-count`}
      >
        {count}
      </span>
      <span className="absolute -bottom-5 hidden font-sans text-[0.65rem] font-extrabold text-card normal-case [@media(pointer:fine)]:block">
        {keyHint}
      </span>
    </button>
  );
}
