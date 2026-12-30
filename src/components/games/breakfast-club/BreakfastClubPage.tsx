/** Full-screen page that hosts Breakfast Club. The engine and game code load only here, after the page has mounted. */
import { useCallback, useEffect, useRef, useState } from "react";
import { setAssetUrls } from "@/games/breakfast-club/assetUrls";
import { Controls, GAME_KEYS } from "@/games/breakfast-club/controls";
import type { BreakfastGame } from "@/games/breakfast-club/createGame";
import { DEFAULT_HERO, DEFAULT_WEAPON, heroById } from "@/games/breakfast-club/roster";
import { Sound } from "@/games/breakfast-club/sound";
import type { ToyId } from "@/games/breakfast-club/toys";
import type { HeroId, HudState, RunResult, WeaponId } from "@/games/breakfast-club/types";
import { Dialog } from "./Dialog";
import { HeroPicker } from "./HeroPicker";
import { Hud } from "./Hud";
import { TouchPad } from "./TouchPad";
import { ToyBox } from "./ToyBox";
import "./breakfast-club.css";

export interface BreakfastClubPageProps {
  /**
   * The game's private pictures, file name -> address, for every name in BREAKFAST_CLUB_FILES.
   * undefined = still downloading, null = could not be downloaded. Missing names get a placeholder.
   */
  files: ReadonlyMap<string, string> | null | undefined;
  /** Back to the Games page. Without it, the "Back to games" buttons are left out. */
  onExit?: () => void;
  /**
   * Called once at the end of every run: when the hero is beaten, or when the player stops after clearing
   * a level. Not called between levels. Nothing is saved by the game itself.
   */
  onRunFinished?: (result: RunResult) => void;
}
type Phase = "pick" | "starting" | "playing" | "toy" | "paused" | "over";
const TIP_MS = 4200;
const BANNER_MS = 1600;

export function BreakfastClubPage({ files, onExit, onRunFinished }: BreakfastClubPageProps) {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const game = useRef<BreakfastGame | null>(null);
  const [controls] = useState(() => new Controls());
  const [sound] = useState(() => new Sound());
  const [phase, setPhase] = useState<Phase>("pick");
  const phaseNow = useRef<Phase>("pick");
  const [help, setHelp] = useState(false);
  const [failed, setFailed] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [touch, setTouch] = useState(false);
  const [hero, setHero] = useState<HeroId>(DEFAULT_HERO);
  const [weapon, setWeapon] = useState<WeaponId>(DEFAULT_WEAPON);
  const [hud, setHud] = useState<HudState | null>(null);
  const [tip, setTip] = useState({ text: "", id: 0 });
  const [banner, setBanner] = useState({ text: "", id: 0 });
  const [toy, setToy] = useState<ToyId | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  const finished = useRef(onRunFinished);
  useEffect(() => {
    finished.current = onRunFinished;
  }, [onRunFinished]);

  const go = useCallback((next: Phase) => {
    phaseNow.current = next;
    setPhase(next);
  }, []);

  // Phaser and the level arrive in their own chunk, so no other page ever downloads them.
  // The addresses must be in place before anything that shows a picture is drawn.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!files) return;
    setAssetUrls(files);
    setLoaded(true);
  }, [files]);
  useEffect(() => {
    const el = host.current;
    if (!loaded || !el) return;
    let cancelled = false;
    let lastHud = "";
    import("@/games/breakfast-club/createGame")
      .then(({ createGame }) => {
        if (cancelled) return;
        game.current = createGame(el, {
          controls,
          sound,
          reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          host: {
            // React hears about the display only when something on it really changed.
            onHud: (state) => {
              const now = JSON.stringify(state);
              if (now === lastHud) return;
              lastHud = now;
              setHud(state);
            },
            onTip: (text) => setTip((t) => ({ text, id: t.id + 1 })),
            onBanner: (text) => setBanner((b) => ({ text, id: b.id + 1 })),
            onReady: () => {
              // The player may have left the tab while the level was loading.
              if (document.hidden || !document.hasFocus()) {
                game.current?.pause();
                go("paused");
              } else go("playing");
              stage.current?.focus({ preventScroll: true });
            },
            onFinished: (run) => {
              game.current?.pause();
              controls.reset();
              setResult(run);
              go("over");
              if (!run.won) finished.current?.(run);
            },
            onToy: (id) => {
              game.current?.pause();
              controls.reset();
              setToy(id);
              go("toy");
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      game.current?.destroy();
      game.current = null;
      sound.close();
      controls.reset();
    };
  }, [loaded, controls, sound, go]);

  const pause = useCallback(() => {
    if (phaseNow.current !== "playing") return;
    game.current?.pause();
    controls.reset();
    go("paused");
  }, [controls, go]);
  const resume = useCallback(() => {
    sound.unlock();
    game.current?.resume();
    go("playing");
  }, [sound, go]);
  const start = useCallback(() => {
    sound.unlock();
    controls.reset();
    setResult(null);
    setTip((t) => ({ text: "", id: t.id + 1 }));
    go("starting");
    game.current?.start(hero, weapon);
  }, [sound, controls, go, hero, weapon]);

  const nextLevel = useCallback(() => {
    sound.unlock();
    controls.reset();
    setResult(null);
    go("starting");
    game.current?.next();
  }, [sound, controls, go]);
  /** Stopping after a cleared level ends the run there. */
  const stop = (then: () => void) => (): void => {
    if (result?.won) finished.current?.(result);
    setResult(null);
    then();
  };

  // The game never runs unseen.
  useEffect(() => {
    const hidden = (): void => {
      if (document.hidden) pause();
    };
    window.addEventListener("blur", pause);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("blur", pause);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [pause]);

  useEffect(() => {
    const down = (e: KeyboardEvent): void => {
      if (phaseNow.current !== "playing" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === "Escape") {
        e.preventDefault();
        pause();
        return;
      }
      const onButton = e.target instanceof HTMLElement && e.target.closest("button") !== null;
      if (!GAME_KEYS.has(e.code) || (onButton && e.code === "Space")) return;
      e.preventDefault();
      controls.keyDown(e.code);
    };
    const up = (e: KeyboardEvent): void => controls.keyUp(e.code);
    const release = (): void => {
      controls.mouseHeld = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("pointerup", release);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("pointerup", release);
    };
  }, [controls, pause]);

  // Touch buttons appear on touch screens, and on any device once it is touched.
  useEffect(() => {
    const use = (): void => {
      controls.touch = true;
      setTouch(true);
    };
    if (window.matchMedia("(pointer: coarse)").matches) use();
    window.addEventListener("touchstart", use, { once: true, passive: true });
    return () => window.removeEventListener("touchstart", use);
  }, [controls]);

  // No page scroll while the game is open; restored on leave.
  useEffect(() => {
    const { documentElement: html, body } = document;
    const before = { html: html.style.overflow, body: body.style.overflow };
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    return () => {
      html.style.overflow = before.html;
      body.style.overflow = before.body;
    };
  }, []);

  useEffect(() => {
    if (!tip.text) return;
    const timer = window.setTimeout(() => setTip((t) => ({ ...t, text: "" })), TIP_MS);
    return () => window.clearTimeout(timer);
  }, [tip]);
  useEffect(() => {
    if (!banner.text) return;
    const timer = window.setTimeout(() => setBanner((b) => ({ ...b, text: "" })), BANNER_MS);
    return () => window.clearTimeout(timer);
  }, [banner]);

  const toggleSound = (): void => {
    const next = !soundOn;
    sound.set(next);
    setSoundOn(next);
  };
  const aim = (e: React.PointerEvent): void => {
    if (e.pointerType !== "mouse") return;
    const box = e.currentTarget.getBoundingClientRect();
    controls.mouse = {
      x: (e.clientX - box.left) / box.width,
      y: (e.clientY - box.top) / box.height,
    };
  };
  const chosen = heroById(hero);
  const soundButton = (
    <button type="button" className="bc-small" aria-pressed={soundOn} onClick={toggleSound}>
      {soundOn ? "Sound on" : "Sound off"}
    </button>
  );

  return (
    <div className="breakfast-club" onContextMenu={(e) => e.preventDefault()}>
      <div
        ref={stage}
        className="bc-stage"
        tabIndex={-1}
        role="application"
        aria-label="Breakfast Club game"
        onPointerMove={aim}
        onPointerDown={(e) => {
          aim(e);
          if (e.pointerType === "mouse" && e.button === 0 && phaseNow.current === "playing")
            controls.mouseHeld = true;
        }}
      >
        <div ref={host} className="bc-canvas" data-testid="breakfast-club-host" />
      </div>

      {hud && phase !== "pick" && (
        <Hud state={hud} tip={tip.text} banner={banner}>
          {soundButton}
          <button type="button" className="bc-small" onClick={pause}>
            Pause
          </button>
        </Hud>
      )}
      {touch && phase === "playing" && (
        <TouchPad
          controls={controls}
          rollReady={hud?.rollReady ?? true}
          action={hud?.action ?? null}
        />
      )}

      {failed || files === null ? (
        <Dialog title="The game could not load">
          <p>Please check your connection and refresh the page.</p>
          <div className="bc-actions">
            {onExit && (
              <button type="button" className="bc-big" onClick={onExit}>
                Back to games
              </button>
            )}
          </div>
        </Dialog>
      ) : !loaded ? (
        <Dialog title="Breakfast Club">
          <p role="status">Heating up the kitchen…</p>
          <div className="bc-actions">
            {onExit && (
              <button type="button" className="bc-second" onClick={onExit}>
                Back to games
              </button>
            )}
          </div>
        </Dialog>
      ) : phase === "pick" && !help ? (
        <Dialog title="Choose your hero" wide>
          <HeroPicker hero={hero} weapon={weapon} onHero={setHero} onWeapon={setWeapon} />
          <div className="bc-actions">
            <button type="button" className="bc-big" onClick={start} data-autofocus>
              Play
            </button>
            <button type="button" className="bc-second" onClick={() => setHelp(true)}>
              How to play
            </button>
            {onExit && (
              <button type="button" className="bc-second" onClick={onExit}>
                Back to games
              </button>
            )}
            {soundButton}
          </div>
        </Dialog>
      ) : help ? (
        <Dialog title="How to play" onClose={() => setHelp(false)}>
          <ul className="bc-help">
            <li>
              <b>Move:</b> left stick, or WASD / arrow keys
            </li>
            <li>
              <b>Attack:</b> hold Fire to aim by itself, or point and hold the mouse. Space also
              works.
            </li>
            <li>
              <b>Roll:</b> dodges bullets. Shift or K on a keyboard.
            </li>
            <li>
              <b>Take or swap weapons, open the cereal box:</b> the round button, or E
            </li>
            <li>Clear every room, then head for the purple room on your map.</li>
            <li>
              Levels are different every time. A cereal box with a toy waits on every third one.
            </li>
          </ul>
          <div className="bc-actions">
            <button type="button" className="bc-big" onClick={() => setHelp(false)} data-autofocus>
              Got it
            </button>
          </div>
        </Dialog>
      ) : phase === "starting" ? (
        <Dialog title="Loading">
          <p role="status">{chosen.name} is getting ready…</p>
        </Dialog>
      ) : phase === "toy" && toy ? (
        <ToyBox toy={toy} sound={sound} onDone={resume} />
      ) : phase === "paused" ? (
        <Dialog title="Paused" onClose={resume}>
          <p>Take a breath.</p>
          <div className="bc-actions">
            <button type="button" className="bc-big" onClick={resume} data-autofocus>
              Keep going
            </button>
            <button type="button" className="bc-second" onClick={() => setHelp(true)}>
              How to play
            </button>
            <button type="button" className="bc-second" onClick={() => go("pick")}>
              Change hero
            </button>
            {onExit && (
              <button type="button" className="bc-second" onClick={onExit}>
                Back to games
              </button>
            )}
          </div>
        </Dialog>
      ) : phase === "over" && result ? (
        <Dialog title={result.won ? `Level ${result.level} complete` : "Burnt!"}>
          <p>
            {result.won
              ? `${chosen.name} made it out. Next one's tougher.`
              : `The Feds got you on level ${result.level}.`}
          </p>
          <dl className="bc-result">
            <div>
              <dt>Score</dt>
              <dd>{result.score.toLocaleString()}</dd>
            </div>
            <div>
              <dt>Coins</dt>
              <dd>{result.coins}</dd>
            </div>
            <div>
              <dt>Defeated</dt>
              <dd>{result.defeated}</dd>
            </div>
          </dl>
          <div className="bc-actions">
            {result.won ? (
              <button type="button" className="bc-big" onClick={nextLevel} data-autofocus>
                Next level
              </button>
            ) : (
              <button type="button" className="bc-big" onClick={start} data-autofocus>
                Play again
              </button>
            )}
            <button type="button" className="bc-second" onClick={stop(() => go("pick"))}>
              {result.won ? "Stop here" : "Change hero"}
            </button>
            {onExit && (
              <button type="button" className="bc-second" onClick={stop(onExit)}>
                Back to games
              </button>
            )}
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
