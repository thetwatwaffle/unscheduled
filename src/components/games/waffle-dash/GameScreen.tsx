import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { sfx } from "@/games/waffle-dash/audio";
import { RunLog } from "@/games/waffle-dash/replay";
import { ActionBuffer, brakeInput, joystickVector, steerInput, type JoyVector } from "@/games/waffle-dash/controls";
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
import { getTrackDef } from "@/games/waffle-dash/tracks";
import { cn } from "@/lib/utils";
import { ArcadeButton, ItemIcon, prefersReducedMotion, SoundButton, useDialogFocus } from "./ui";

interface Props {
  playerName: string;
  /** Look only. Defaults to the classic waffle. */
  characterId?: string | undefined;
  /** Which course to race. Defaults to the first track. */
  trackId?: string | undefined;
  turnLabel: string;
  soundOn: boolean;
  onToggleSound: () => void;
  /** Called each time a fresh race is set up (first run and every restart), before its countdown. */
  onRaceStart?: (() => void) | undefined;
  /** `log` is the race as recorded step by step (see replay.ts), for the site to play back. */
  onFinish: (timeMs: number, log: string | null) => void;
  onQuit: () => void;
  /** Hands over each fresh race's recording as it starts, so a tournament can pass it on to watchers. */
  onLog?: ((log: RunLog) => void) | undefined;
  /** A tournament race cannot be restarted: every started race counts. */
  noRestart?: boolean | undefined;
  /** Wording for the pause menu's leave button. */
  quitLabel?: string | undefined;
}

interface Hud {
  lap: number;
  jam: number;
  bacon: number;
  boost: boolean;
  inv: boolean;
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
  boost: false,
  inv: false,
  sticky: false,
  stun: false,
  slip: false,
  canBoost: false,
  canBacon: false,
};

const JOY_RADIUS = 52;
const JOY_REST = {
  left: "calc(4.75rem + env(safe-area-inset-left))",
  bottom: "calc(-2.25rem + env(safe-area-inset-bottom))",
} as const;
const CHIP =
  "rounded-full border-[3px] border-foreground px-3 py-0.5 font-display text-sm uppercase tabular-nums";
/** Brief freeze on impact so a hit lands with weight. The race clock counts steps, so it pauses too. */
const HIT_STOP = { fork: 0.09, butter: 0.05, smash: 0.05 } as const;

export function GameScreen({ playerName, characterId, trackId, turnLabel, soundOn, onToggleSound, onRaceStart, onFinish, onQuit, onLog, noRestart, quitLabel }: Props) {
  const labels = getTrackDef(trackId).hud;
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const joyBaseRef = useRef<HTMLDivElement>(null);
  const joyKnobRef = useRef<HTMLDivElement>(null);
  const invTimeRef = useRef<HTMLSpanElement>(null);
  const boostTimeRef = useRef<HTMLSpanElement>(null);
  const announceRef = useRef<HTMLParagraphElement>(null);
  const input = useRef({ left: false, right: false, down: false, jx: 0, jy: 0 });
  const boostBuf = useRef(new ActionBuffer());
  const baconBuf = useRef(new ActionBuffer());
  const joyVec = useRef<JoyVector>({ kx: 0, ky: 0, x: 0, y: 0 });
  const joy = useRef<{ id: number; ox: number; oy: number; el: HTMLElement } | null>(null);
  const pausedRef = useRef(false);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const onRaceStartRef = useRef(onRaceStart);
  onRaceStartRef.current = onRaceStart;
  const onLogRef = useRef(onLog);
  onLogRef.current = onLog;

  const [paused, setPausedState] = useState(false);
  const [hud, setHud] = useState<Hud>(HUD0);
  const [finishMs, setFinishMs] = useState<number | null>(null);
  const [runKey, setRunKey] = useState(0);
  const [started, setStarted] = useState(false);
  const finishedRef = useRef(false);

  /** Returns the on-screen stick to rest and forgets the finger that held it. */
  const releaseStick = useCallback(() => {
    input.current.jx = 0;
    input.current.jy = 0;
    const j = joy.current;
    joy.current = null;
    if (j) {
      try {
        j.el.releasePointerCapture(j.id);
      } catch {
        // the pointer is already gone
      }
    }
    if (joyKnobRef.current) joyKnobRef.current.style.transform = "";
    const base = joyBaseRef.current;
    if (base) {
      // back to its resting corner (clearing these would drop the stick to the screen edge)
      base.style.left = JOY_REST.left;
      base.style.bottom = JOY_REST.bottom;
      base.style.top = "";
      base.style.opacity = "";
    }
  }, []);

  /** Lets go of every held control, so nothing stays stuck after a pause, a lost touch or a tab switch. */
  const releaseControls = useCallback(() => {
    const i = input.current;
    i.left = i.right = i.down = false;
    boostBuf.current.clear();
    baconBuf.current.clear();
    releaseStick();
  }, [releaseStick]);
  const setPaused = useCallback(
    (v: boolean) => {
      if (finishedRef.current || pausedRef.current === v) return;
      pausedRef.current = v;
      setPausedState(v);
      releaseControls();
      if (v) sfx.pause();
      else sfx.resume();
    },
    [releaseControls],
  );

  const restart = () => {
    sfx.resume();
    sfx.click();
    releaseControls();
    finishedRef.current = false;
    pausedRef.current = false;
    setPausedState(false);
    setFinishMs(null);
    setHud(HUD0);
    setStarted(false);
    setRunKey((k) => k + 1);
  };

  // --- main loop ----------------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    // The table is painted edge to edge every frame, so the canvas needs no transparency.
    const ctx = canvas?.getContext("2d", { alpha: false });
    if (!canvas || !ctx) return;
    const game: GameState = createGame({ trackId });
    // Every live step's buttons are written down so the site can replay the race and time it itself.
    const log = new RunLog();
    // The countdown that follows gives the site time to note the start before the race clock runs.
    onRaceStartRef.current?.();
    onLogRef.current?.(log);
    const renderer = new Renderer(ctx, characterId, trackId);
    const cue = getTrackDef(trackId).fx;
    const fx = new Fx();
    fx.reduced = prefersReducedMotion();
    let needsDraw = true;
    let freeze = 0;
    let beat = 0;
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
      needsDraw = true;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let finishTimer = 0;
    let hudKey = -1;
    let shownCs = -1;
    let shownProgress = -1;
    let shownInv = -1;
    let shownBoost = -1;
    sfx.tick();
    /** Spoken once per change, for players who cannot see the countdown. */
    const say = (text: string) => {
      if (announceRef.current) announceRef.current.textContent = text;
    };
    say("Get ready. 3");

    const handle = (ev: EventType) => {
      const sc = viewScale(w, h);
      const px = w / 2 + game.p.d * sc;
      const py = h * PLAYER_Y;
      switch (ev) {
        case "tick":
          sfx.tick();
          say(String(Math.ceil(game.countdown)));
          break;
        case "go":
          sfx.go();
          say("Go!");
          setStarted(true);
          fx.popup(w / 2, h * 0.4, "GO!", "#ffe45c");
          fx.squash(-0.5);
          break;
        case "jam":
          sfx.jam();
          fx.burst(px, py, cue.pickBoost.burst, 14, 260, true);
          fx.ring(px, py, 62 * sc, cue.pickBoost.color);
          fx.popup(px, py - 60, cue.pickBoost.text, cue.pickBoost.color);
          fx.squash(0.4);
          break;
        case "bacon_pick":
          sfx.baconPick();
          fx.burst(px, py, cue.pickShield.burst, 14, 260, true);
          fx.ring(px, py, 62 * sc, cue.pickShield.color);
          fx.popup(px, py - 60, cue.pickShield.text, cue.pickShield.color);
          fx.squash(0.4);
          break;
        case "boost":
          sfx.boost();
          fx.burst(px, py + 20, cue.boost.burst, 22, 380);
          fx.popup(px, py - 104, cue.boost.text, cue.boost.color);
          fx.squash(-0.7);
          fx.shake = Math.max(fx.shake, 0.45);
          break;
        case "bacon":
          sfx.bacon();
          fx.burst(px, py, ["#ffe45c", "#ffffff", "#ffc940"], 30, 420, true);
          fx.ring(px, py, 110 * sc, "#ffe45c");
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
          fx.burst(px, py, cue.sticky.burst, 12, 200);
          fx.popup(px, py - 60, cue.sticky.text, cue.sticky.color);
          fx.squash(0.6);
          break;
        case "fork":
          sfx.fork();
          fx.burst(px, py, cue.stun.burst, 22, 420, true);
          fx.ring(px, py, 96 * sc, "#ffffff");
          fx.popup(px, py - 60, cue.stun.text, cue.stun.color);
          freeze = HIT_STOP.fork;
          fx.shake = 1;
          fx.flash = 0.9;
          fx.flashColor = "229,56,59";
          fx.squash(0.9);
          break;
        case "butter":
          sfx.butter();
          fx.burst(px, py, cue.slip.burst, 16, 300);
          fx.popup(px, py - 60, cue.slip.text, cue.slip.color);
          freeze = HIT_STOP.butter;
          fx.shake = Math.max(fx.shake, 0.6);
          fx.squash(0.5);
          break;
        case "smash":
          sfx.smash();
          fx.burst(px, py - 20, ["#ffe45c", "#ffffff", "#d5dbe4"], 18, 420, true);
          fx.ring(px, py - 20, 84 * sc, "#ffe45c");
          fx.popup(px, py - 60, "SMASH!", "#ffe45c");
          freeze = HIT_STOP.smash;
          fx.shake = Math.max(fx.shake, 0.5);
          break;
        case "lap":
          sfx.lap(game.lap === LAPS);
          fx.popup(w / 2, h * 0.32, game.lap === LAPS ? "FINAL LAP!" : `LAP ${game.lap}`, "#ffffff");
          break;
        case "finish": {
          sfx.finish();
          say("");
          finishedRef.current = true;
          const colors = ["#e5383b", "#ffe45c", "#3f9b4b", "#4a5bbf", "#ff9f1c", "#ffffff"];
          for (let i = 0; i < 5; i++) fx.burst(w * (0.15 + i * 0.175), h * 0.3, colors, 22, 520, i % 2 === 0, 500);
          fx.shake = 0.6;
          const ms = game.finishMs ?? 0;
          setFinishMs(ms);
          const recorded = log.encode();
          finishTimer = window.setTimeout(() => onFinishRef.current(ms, recorded), 1700);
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
      if (!running && !needsDraw) return; // paused: nothing moves, so nothing is redrawn
      if (running && game.status !== "finished") {
        if (freeze > 0) freeze -= dt;
        else acc += dt;
        const i = input.current;
        while (acc >= STEP && freeze <= 0) {
          const live = game.status === "running";
          if (!live) {
            boostBuf.current.clear();
            baconBuf.current.clear();
          }
          const x = steerInput(i.left, i.right, i.jx);
          const brake = brakeInput(i.down, i.jy);
          // A live step runs on the recorded (rounded) buttons, so the replay sees exactly what was played.
          step(game, live ? log.record(x, brake, boostBuf.current.take(), baconBuf.current.take()) : { x, brake, boost: false, bacon: false });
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
        // each half turn of the gait is one foot landing: kick up a puff there
        const nextBeat = Math.floor(fx.run / Math.PI);
        if (nextBeat !== beat) {
          beat = nextBeat;
          if (pace > 0.55 && !isStunned(game)) {
            const side = beat % 2 === 0 ? -1 : 1;
            fx.puff(
              w / 2 + (game.p.d + side * 12) * sc,
              h * PLAYER_Y + 38 * sc,
              side,
              boostLeft(game) > 0 ? "#e5383b" : game.p.sticky ? "#9a4a10" : "#cfa869",
            );
          }
        }
        if (isSlipping(game)) fx.spin += dt * 17;
        else if (fx.spin !== 0) {
          fx.spin %= Math.PI * 2;
          fx.spin += (Math.PI * 2 - fx.spin) * Math.min(1, dt * 12);
          if (Math.PI * 2 - fx.spin < 0.05) fx.spin = 0;
        }
        fx.update(dt, moving ? game.p.speed * sc : 0);
      }
      needsDraw = running;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderer.draw(ctx, w, h, game, fx, time);

      // The clock, the bar and the countdowns are written straight to the page; React only
      // re-renders when a pickup count or a status actually changes.
      const cs = Math.floor(game.elapsed * 100 + 1e-6);
      if (cs !== shownCs) {
        shownCs = cs;
        if (timerRef.current) timerRef.current.textContent = (cs / 100).toFixed(2);
      }
      const progress = Math.min(1000, Math.floor((game.p.dist / game.total) * 1000));
      if (progress !== shownProgress) {
        const bar = progressRef.current;
        if (bar) {
          bar.style.width = `${progress / 10}%`;
          if (Math.floor(progress / 10) !== Math.floor(shownProgress / 10))
            bar.parentElement?.setAttribute("aria-valuenow", String(Math.floor(progress / 10)));
        }
        shownProgress = progress;
      }
      const boost = boostLeft(game);
      const inv = invincibleLeft(game);
      const invTenths = Math.ceil(inv * 10);
      if (invTenths !== shownInv) {
        shownInv = invTenths;
        if (invTimeRef.current) invTimeRef.current.textContent = `${(invTenths / 10).toFixed(1)}s`;
      }
      const boostTenths = Math.ceil(boost * 10);
      if (boostTenths !== shownBoost) {
        shownBoost = boostTenths;
        if (boostTimeRef.current) boostTimeRef.current.textContent = `${(boostTenths / 10).toFixed(1)}s`;
      }
      const live = game.status === "running";
      const stun = isStunned(game);
      const slip = isSlipping(game);
      const canBoost = live && game.p.jam > 0 && boost <= 0 && !stun;
      const canBacon = live && game.p.bacon > 0 && inv <= 0;
      const key =
        game.lap |
        (game.p.jam << 3) |
        (game.p.bacon << 6) |
        ((boost > 0 ? 1 : 0) << 9) |
        ((inv > 0 ? 1 : 0) << 10) |
        ((game.p.sticky ? 1 : 0) << 11) |
        ((stun ? 1 : 0) << 12) |
        ((slip ? 1 : 0) << 13) |
        ((canBoost ? 1 : 0) << 14) |
        ((canBacon ? 1 : 0) << 15);
      if (key !== hudKey) {
        hudKey = key;
        setHud({
          lap: game.lap,
          jam: game.p.jam,
          bacon: game.p.bacon,
          boost: boost > 0,
          inv: inv > 0,
          sticky: game.p.sticky,
          stun,
          slip,
          canBoost,
          canBacon,
        });
      }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(finishTimer);
      ro.disconnect();
    };
  }, [runKey, characterId, trackId]);

  // --- keyboard, scroll and zoom locking --------------------------------------------
  useEffect(() => {
    const set = (e: KeyboardEvent, down: boolean) => {
      // Browser shortcuts (Ctrl+D, Cmd+A, Alt+Left...) belong to the browser, not the race.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const pauseKey = e.code === "KeyP" || e.code === "Escape";
      // While paused the keyboard drives the menu: Space and the arrows must reach its buttons.
      if (pausedRef.current && !pauseKey) return;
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
          if (down && !e.repeat) boostBuf.current.press();
          break;
        case "ShiftLeft":
        case "ShiftRight":
          if (down && !e.repeat) baconBuf.current.press();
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
    // Leaving the window (another app, another tab, a notification) stops the clock.
    const blur = () => {
      releaseControls();
      setPaused(true);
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
      sfx.resume();
    };
  }, [setPaused, releaseControls]);

  // --- joystick -----------------------------------------------------------------------
  const joyDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pausedRef.current) return;
    // A second finger never steals the stick, but a stick whose finger vanished is taken over.
    if (joy.current && e.pointerType !== "mouse" && joy.current.id !== e.pointerId) {
      if (e.isPrimary) releaseStick();
      else return;
    } else if (joy.current) return;
    sfx.unlock();
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // capture is a nicety; the stick still works inside its zone
    }
    joy.current = { id: e.pointerId, ox: e.clientX, oy: e.clientY, el };
    const zone = el.getBoundingClientRect();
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
    const v = joystickVector(e.clientX - j.ox, e.clientY - j.oy, JOY_RADIUS, joyVec.current);
    input.current.jx = v.x;
    input.current.jy = v.y;
    if (joyKnobRef.current) joyKnobRef.current.style.transform = `translate(${v.kx}px, ${v.ky}px)`;
  };
  const joyUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const j = joy.current;
    if (!j || j.id !== e.pointerId) return;
    releaseStick();
  };

  const press = (which: "boost" | "bacon") => () => {
    if (pausedRef.current || finishedRef.current) return;
    sfx.unlock();
    (which === "boost" ? boostBuf : baconBuf).current.press();
  };

  const controlsOff = paused || finishMs !== null;

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 touch-none overflow-hidden overscroll-none bg-foreground select-none"
      style={{ WebkitTouchCallout: "none" }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <canvas ref={canvasRef} className="absolute inset-0 size-full" role="img" aria-label="Race track" />

      <p ref={announceRef} className="sr-only" aria-live="assertive" aria-atomic="true" />
      {!started && finishMs === null && !paused && (
        <p
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-[60%] mx-auto w-fit max-w-[90%] truncate rounded-full border-[3px] border-foreground bg-card px-5 py-1 font-display text-lg uppercase shadow-chunk-sm"
          data-testid="get-ready"
        >
          Get ready, {playerName}!
        </p>
      )}

      {/* HUD */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-2 px-3"
        inert={paused}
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
            <p className="text-xs leading-tight uppercase" aria-live="polite">
              {hud.lap === LAPS ? "Final lap" : `Lap ${hud.lap}/${LAPS}`}
            </p>
          </div>
          {/* on the narrowest phones the two buttons shrink a little so they never crowd the clock */}
          <div className="pointer-events-auto flex gap-2 justify-self-end max-[359px]:gap-1 max-[359px]:[&>button]:size-10">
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
          className="wd-well relative h-4 overflow-hidden rounded-full border-[3px] border-foreground bg-card"
          role="progressbar"
          aria-label="Race progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={0}
        >
          <div ref={progressRef} className="wd-bevel h-full rounded-full bg-primary" style={{ width: "0%" }} />
          {/* one mark per lap, so the bar reads as three laps at a glance */}
          {Array.from({ length: LAPS - 1 }, (_, i) => (
            <span
              key={i}
              aria-hidden
              className="absolute inset-y-0 w-[3px] -translate-x-1/2 bg-foreground/70"
              style={{ left: `${((i + 1) / LAPS) * 100}%` }}
            />
          ))}
        </div>
        <div className="flex flex-wrap justify-center gap-1.5" role="status">
          {hud.inv && (
            <span className={cn(CHIP, "bg-gold text-foreground")}>
              Invincible{" "}
              <span ref={invTimeRef} aria-hidden>
                3.0s
              </span>
            </span>
          )}
          {hud.boost && (
            <span className={cn(CHIP, "bg-primary text-primary-foreground")}>
              {labels.boost}{" "}
              <span ref={boostTimeRef} aria-hidden>
                2.0s
              </span>
            </span>
          )}
          {hud.stun && <span className={cn(CHIP, "bg-foreground text-background")}>{labels.stun}</span>}
          {hud.slip && <span className={cn(CHIP, "bg-secondary text-secondary-foreground")}>{labels.slip}</span>}
          {hud.sticky && <span className={cn(CHIP, "bg-syrup text-background")}>{labels.sticky}</span>}
        </div>
      </div>

      {/* Touch controls */}
      <div
        className="absolute bottom-0 left-0 h-[55%] w-1/2 touch-none"
        inert={controlsOff}
        onPointerDown={joyDown}
        onPointerMove={joyMove}
        onPointerUp={joyUp}
        onPointerCancel={joyUp}
        onLostPointerCapture={joyUp}
        data-testid="joystick-zone"
        aria-label="Steering joystick: drag left or right to steer, pull back to brake"
        role="application"
      >
        <div
          ref={joyBaseRef}
          className="wd-well absolute size-28 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-foreground bg-card/55 opacity-80"
          style={JOY_REST}
        >
          <div
            ref={joyKnobRef}
            className="wd-dome absolute inset-0 m-auto size-14 rounded-full border-[3px] border-foreground bg-secondary shadow-chunk-sm"
          />
        </div>
      </div>
      <div
        className="absolute right-0 bottom-0 flex items-end gap-3"
        inert={controlsOff}
        style={{
          paddingRight: "max(0.9rem, env(safe-area-inset-right))",
          paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))",
        }}
      >
        <ActionButton
          label={labels.shield}
          hint="3s invincible"
          keyHint="Shift"
          kind="bacon"
          trackId={trackId}
          count={hud.bacon}
          ready={hud.canBacon}
          tone="bg-gold"
          onPress={press("bacon")}
        />
        <ActionButton
          label="Boost"
          hint={labels.boostHint}
          keyHint="Space"
          kind="jam"
          trackId={trackId}
          count={hud.jam}
          ready={hud.canBoost}
          tone="bg-primary text-primary-foreground"
          onPress={press("boost")}
        />
      </div>

      {finishMs !== null && (
        <div role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center bg-foreground/35">
          <div className="animate-pop-in text-center">
            <p className="arcade-title text-6xl text-secondary uppercase sm:text-7xl">Finish!</p>
            <p className="arcade-title mt-2 text-4xl text-card tabular-nums">{formatTime(finishMs)}</p>
          </div>
        </div>
      )}

      {paused && finishMs === null && (
        <PauseMenu
          playerName={playerName}
          onResume={() => {
            sfx.click();
            setPaused(false);
          }}
          onRestart={noRestart ? undefined : restart}
          onQuit={onQuit}
          quitLabel={quitLabel}
        />
      )}
    </div>
  );
}

function PauseMenu({
  playerName,
  onResume,
  onRestart,
  onQuit,
  quitLabel = "Quit run",
}: {
  playerName: string;
  onResume: () => void;
  onRestart?: (() => void) | undefined;
  onQuit: () => void;
  quitLabel?: string | undefined;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  // Esc and P are handled by the race's own key listener, so the hook only looks after focus.
  useDialogFocus(boxRef);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
      aria-describedby="pause-text"
      className="absolute inset-0 z-10 flex items-center justify-center bg-foreground/65 p-4"
      style={{
        paddingTop: "max(1rem, env(safe-area-inset-top))",
        paddingBottom: "max(1rem, env(safe-area-inset-bottom))",
      }}
    >
      <div
        ref={boxRef}
        className="wd-card animate-pop-in max-h-full w-full max-w-xs overflow-y-auto rounded-3xl border-[3px] border-foreground bg-card p-5 text-center shadow-chunk"
      >
        <h2 id="pause-title" className="font-display text-3xl uppercase">
          Paused
        </h2>
        <p id="pause-text" className="mt-1 text-sm text-muted-foreground">
          {playerName}, the clock is stopped.
        </p>
        <div className="mt-4 flex flex-col gap-3">
          <ArcadeButton variant="primary" size="lg" data-autofocus onClick={onResume}>
            Resume
          </ArcadeButton>
          {onRestart && (
            <ArcadeButton variant="butter" size="lg" onClick={onRestart}>
              Restart run
            </ArcadeButton>
          )}
          <ArcadeButton size="lg" onClick={onQuit}>
            {quitLabel}
          </ArcadeButton>
        </div>
      </div>
    </div>
  );
}

function ActionButton({
  label,
  hint,
  keyHint,
  kind,
  trackId,
  count,
  ready,
  tone,
  onPress,
}: {
  label: string;
  hint: string;
  keyHint: string;
  kind: "jam" | "bacon";
  trackId?: string | undefined;
  count: number;
  ready: boolean;
  tone: string;
  onPress: () => void;
}) {
  // Never natively disabled: a tap just before the item is usable is remembered for a moment.
  return (
    <button
      type="button"
      aria-disabled={!ready}
      onPointerDown={(e: ReactPointerEvent<HTMLButtonElement>) => {
        e.preventDefault();
        onPress();
      }}
      onClick={(e) => {
        if (e.detail === 0) onPress(); // keyboard activation; touches are handled on pointer down
      }}
      aria-label={`${label}: ${hint}. ${count} held.`}
      className={cn(
        "wd-dome relative flex size-[clamp(4.5rem,22vw,5.5rem)] touch-none flex-col items-center justify-center rounded-full border-[3px] border-foreground font-display uppercase shadow-chunk transition-transform select-none active:translate-y-1 active:shadow-chunk-sm",
        ready ? cn(tone, "animate-wobble") : "bg-card/70 text-muted-foreground shadow-chunk-sm",
      )}
    >
      <ItemIcon kind={kind} size={30} trackId={trackId} className={ready ? "" : "opacity-50"} />
      <span className="text-base leading-none">{label}</span>
      <span className="font-sans text-[0.6rem] leading-tight font-extrabold normal-case max-[380px]:hidden">{hint}</span>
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
