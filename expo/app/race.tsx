import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { AppState, Pressable, Text, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DISPLAY, useGameAssets } from "@/game/assets";
import { Ctx2D } from "@/game/canvas2d";
import { getCharacter } from "@/game/characters";
import { ActionBuffer, brakeInput, joystickVector, steerInput, type JoyVector } from "@/game/controls";
import {
  boostLeft,
  createGame,
  type EventType,
  type GameState,
  invincibleLeft,
  isSlipping,
  isStunned,
  STEP,
  step,
} from "@/game/engine";
import { GameCanvas } from "@/game/GameCanvas";
import { Fx, PLAYER_Y, Renderer, viewScale } from "@/game/render";
import { LAPS } from "@/game/track";
import { getTrackDef } from "@/game/tracks";
import { impact, success, tick } from "@/lib/haptics";
import { useReduceMotion } from "@/lib/motion";
import { bestKey, formatTime, getSave, updateSave, withFinish } from "@/lib/save";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

const JOY_R = 56;
const OUTLINE = "#2a1606";

interface Hud {
  jam: number;
  bacon: number;
  canBoost: boolean;
  canBacon: boolean;
}

interface Session {
  game: GameState;
  renderer: Renderer;
  fx: Fx;
  acc: number;
  freeze: number;
  beat: number;
  hudKey: number;
  done: boolean;
}

interface Result {
  ms: number;
  best: boolean;
  previous: number | null;
}

function ActionButton({ label, count, enabled, onPress, size }: { label: string; count: number; enabled: boolean; onPress: () => void; size: number }) {
  const press = usePanGesture({ minDistance: 0, runOnJS: true, onBegin: onPress });
  return (
    <GestureDetector gesture={press}>
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${count} held`}
        accessibilityState={{ disabled: !enabled }}
        className={`items-center justify-center rounded-full border-2 border-primary-foreground ${enabled ? "bg-primary" : "bg-secondary opacity-60"}`}
        style={{ width: size, height: size }}
      >
        <Text className={enabled ? "text-primary-foreground" : "text-foreground"} style={{ fontFamily: DISPLAY, fontSize: 17, lineHeight: 22 }}>
          {label}
        </Text>
        <Text className={enabled ? "text-primary-foreground" : "text-foreground"} style={{ fontFamily: DISPLAY, fontSize: 15, lineHeight: 20 }}>
          ×{count}
        </Text>
      </View>
    </GestureDetector>
  );
}

/** A stick that appears under the thumb: drag sideways to steer, pull down to brake. */
function Stick({ joy }: { joy: RefObject<JoyVector> }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const stick = usePanGesture({
    minDistance: 0,
    runOnJS: true,
    onBegin: (e) => {
      setKnob({ x: 0, y: 0 });
      setAt({ x: e.x, y: e.y });
    },
    onUpdate: (e) => {
      const v = joystickVector(e.translationX, e.translationY, JOY_R, joy.current);
      setKnob({ x: v.kx, y: v.ky });
    },
    onFinalize: () => {
      joy.current.x = 0;
      joy.current.y = 0;
      setAt(null);
    },
  });
  return (
    <GestureDetector gesture={stick}>
      <View className="flex-1" accessible accessibilityLabel="Steer: drag left or right, pull down to brake">
        {at ? (
          <View
            className="absolute items-center justify-center rounded-full border-2 border-primary-foreground bg-foreground/25"
            style={{ width: JOY_R * 2, height: JOY_R * 2, left: at.x - JOY_R, top: at.y - JOY_R, pointerEvents: "none" }}
          >
            <View
              className="rounded-full border-2 border-primary-foreground bg-primary"
              style={{ width: 52, height: 52, transform: [{ translateX: knob.x }, { translateY: knob.y }] }}
            />
          </View>
        ) : null}
      </View>
    </GestureDetector>
  );
}

export default function RaceScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const colors = useThemeColors();
  const ready = useGameAssets();
  const reduce = useReduceMotion();
  // The runner and track are fixed for the whole visit to this screen.
  const [{ characterId, trackId }] = useState(() => getSave());
  const track = getTrackDef(trackId);
  const character = getCharacter(characterId);

  const [run, setRun] = useState(0);
  const [paused, setPaused] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [hud, setHud] = useState<Hud>({ jam: 0, bacon: 0, canBoost: false, canBacon: false });

  const session = useRef<Session | null>(null);
  const joy = useRef<JoyVector>({ kx: 0, ky: 0, x: 0, y: 0 });
  const boostBuf = useRef(new ActionBuffer());
  const baconBuf = useRef(new ActionBuffer());
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const finishTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A fresh race for every `run`.
  useEffect(() => {
    if (!ready) return;
    const fx = new Fx();
    fx.reduced = reduce;
    session.current = {
      game: createGame({ trackId }),
      renderer: new Renderer(new Ctx2D(), characterId, trackId),
      fx,
      acc: 0,
      freeze: 0,
      beat: 0,
      hudKey: -1,
      done: false,
    };
    joy.current.x = 0;
    joy.current.y = 0;
    boostBuf.current.clear();
    baconBuf.current.clear();
    tick();
    return () => {
      if (finishTimer.current) clearTimeout(finishTimer.current);
      session.current = null;
    };
  }, [ready, run, characterId, trackId, reduce]);

  // The clock never runs unseen.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" && session.current && !session.current.done) setPaused(true);
    });
    return () => sub.remove();
  }, []);

  const draw = useCallback(
    (ctx: Ctx2D, w: number, h: number, time: number, dt: number) => {
      const s = session.current;
      if (!s) return;
      const { game, fx, renderer } = s;
      const sc = viewScale(w, h);
      const cue = track.fx;
      const handle = (ev: EventType) => {
        const px = w / 2;
        const py = h * PLAYER_Y;
        switch (ev) {
          case "tick":
            tick();
            break;
          case "go":
            impact();
            fx.popup(w / 2, h * 0.4, "GO!", "#ffe45c");
            fx.squash(-0.5);
            break;
          case "jam":
            tick();
            fx.burst(px, py, cue.pickBoost.burst, 14, 260, true);
            fx.ring(px, py, 62 * sc, cue.pickBoost.color);
            fx.popup(px, py - 60, cue.pickBoost.text, cue.pickBoost.color);
            fx.squash(0.4);
            break;
          case "bacon_pick":
            tick();
            fx.burst(px, py, cue.pickShield.burst, 14, 260, true);
            fx.ring(px, py, 62 * sc, cue.pickShield.color);
            fx.popup(px, py - 60, cue.pickShield.text, cue.pickShield.color);
            fx.squash(0.4);
            break;
          case "boost":
            impact();
            fx.burst(px, py + 20, cue.boost.burst, 22, 380);
            fx.popup(px, py - 104, cue.boost.text, cue.boost.color);
            fx.squash(-0.7);
            fx.shake = Math.max(fx.shake, 0.45);
            break;
          case "bacon":
            impact();
            fx.burst(px, py, ["#ffe45c", "#ffffff", "#ffc940"], 30, 420, true);
            fx.ring(px, py, 110 * sc, "#ffe45c");
            fx.popup(px, py - 104, "INVINCIBLE!", "#ffe45c");
            fx.flash = 0.7;
            fx.flashColor = "255,214,64";
            fx.squash(-0.6);
            break;
          case "bacon_end":
            break;
          case "syrup":
            tick();
            fx.burst(px, py, cue.sticky.burst, 12, 200);
            fx.popup(px, py - 60, cue.sticky.text, cue.sticky.color);
            fx.squash(0.6);
            break;
          case "fork":
            impact();
            fx.burst(px, py, cue.stun.burst, 22, 420, true);
            fx.ring(px, py, 96 * sc, "#ffffff");
            fx.popup(px, py - 60, cue.stun.text, cue.stun.color);
            s.freeze = reduce ? 0 : 0.07;
            fx.shake = 1;
            fx.flash = 0.9;
            fx.flashColor = "229,56,59";
            fx.squash(0.9);
            break;
          case "butter":
            impact();
            fx.burst(px, py, cue.slip.burst, 16, 300);
            fx.popup(px, py - 60, cue.slip.text, cue.slip.color);
            fx.shake = Math.max(fx.shake, 0.6);
            fx.squash(0.5);
            break;
          case "smash":
            impact();
            fx.burst(px, py - 20, ["#ffe45c", "#ffffff", "#d5dbe4"], 18, 420, true);
            fx.ring(px, py - 20, 84 * sc, "#ffe45c");
            fx.popup(px, py - 60, "SMASH!", "#ffe45c");
            fx.shake = Math.max(fx.shake, 0.5);
            break;
          case "lap":
            tick();
            fx.popup(w / 2, h * 0.32, game.lap === LAPS ? "FINAL LAP!" : `LAP ${game.lap}`, "#ffffff");
            break;
          case "finish": {
            success();
            s.done = true;
            const confetti = ["#ffe45c", "#e5383b", "#ffffff", "#57c7ff", "#7ddf64"];
            for (let i = 0; i < 5; i++) fx.burst(w * (0.15 + i * 0.175), h * 0.3, confetti, 22, 520, i % 2 === 0, 500);
            fx.shake = 0.6;
            const ms = game.finishMs ?? 0;
            const outcome = withFinish(getSave(), trackId, characterId, ms);
            updateSave((save) => withFinish(save, trackId, characterId, ms).save);
            finishTimer.current = setTimeout(() => setResult({ ms, best: outcome.best, previous: outcome.previous }), 1700);
            break;
          }
        }
      };

      if (game.status !== "finished") {
        if (s.freeze > 0) s.freeze -= dt;
        else s.acc += dt;
        while (s.acc >= STEP && s.freeze <= 0) {
          const live = game.status === "running";
          if (!live) {
            boostBuf.current.clear();
            baconBuf.current.clear();
          }
          step(game, {
            x: steerInput(false, false, joy.current.x),
            brake: brakeInput(false, joy.current.y),
            boost: live && boostBuf.current.take(),
            bacon: live && baconBuf.current.take(),
          });
          s.acc -= STEP;
          if (game.events.length > 0) {
            for (const ev of game.events) handle(ev);
            game.events.length = 0;
          }
        }
      }
      const moving = game.status === "running";
      const pace = moving ? game.p.speed / game.baseSpeed : 0;
      fx.stride += (Math.min(1.25, pace * 1.05) - fx.stride) * Math.min(1, dt * 9);
      fx.run += dt * (5 + pace * 9);
      const nextBeat = Math.floor(fx.run / Math.PI);
      if (nextBeat !== s.beat) {
        s.beat = nextBeat;
        if (pace > 0.55 && !isStunned(game)) {
          const side = s.beat % 2 === 0 ? -1 : 1;
          fx.puff(w / 2 + (game.p.d + side * 12) * sc, h * PLAYER_Y + 38 * sc, side, boostLeft(game) > 0 ? "#e5383b" : game.p.sticky ? "#9a4a10" : "#cfa869");
        }
      }
      if (isSlipping(game)) fx.spin += dt * 17;
      else if (fx.spin !== 0) {
        fx.spin %= Math.PI * 2;
        fx.spin += (Math.PI * 2 - fx.spin) * Math.min(1, dt * 12);
        if (Math.PI * 2 - fx.spin < 0.05) fx.spin = 0;
      }
      fx.update(dt, moving ? game.p.speed * sc : 0);
      renderer.draw(ctx, w, h, game, fx, time);

      // The clock, the lap and the progress bar are drawn with the race, so nothing re-renders each frame.
      const top = insets.top + 14;
      ctx.save();
      ctx.lineJoin = "round";
      ctx.textBaseline = "middle";
      ctx.font = `34px ${DISPLAY}`;
      ctx.textAlign = "center";
      ctx.lineWidth = 7;
      ctx.strokeStyle = OUTLINE;
      const clock = (Math.floor(game.elapsed * 100 + 1e-6) / 100).toFixed(2);
      ctx.strokeText(clock, w / 2, top + 16);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(clock, w / 2, top + 16);
      ctx.font = `17px ${DISPLAY}`;
      ctx.textAlign = "left";
      ctx.lineWidth = 5;
      const lap = `LAP ${Math.min(LAPS, Math.max(1, game.lap))}/${LAPS}`;
      ctx.strokeText(lap, 20, top + 16);
      ctx.fillText(lap, 20, top + 16);
      const barW = w - 40;
      ctx.fillStyle = "rgba(42,22,6,0.55)";
      ctx.beginPath();
      ctx.roundRect(20, top + 42, barW, 8, 4);
      ctx.fill();
      ctx.fillStyle = "#ffc940";
      ctx.beginPath();
      ctx.roundRect(20, top + 42, Math.max(8, barW * Math.min(1, game.p.dist / game.total)), 8, 4);
      ctx.fill();
      ctx.restore();

      const boost = boostLeft(game);
      const inv = invincibleLeft(game);
      const canBoost = moving && game.p.jam > 0 && boost <= 0 && !isStunned(game);
      const canBacon = moving && game.p.bacon > 0 && inv <= 0;
      const key = game.p.jam | (game.p.bacon << 3) | ((canBoost ? 1 : 0) << 6) | ((canBacon ? 1 : 0) << 7);
      if (key !== s.hudKey) {
        s.hudKey = key;
        setHud({ jam: game.p.jam, bacon: game.p.bacon, canBoost, canBacon });
      }
    },
    [track, trackId, characterId, reduce, insets.top],
  );

  const controlsOff = paused || result !== null;
  const restart = () => {
    setResult(null);
    setPaused(false);
    setRun((n) => n + 1);
  };
  const bestNow = getSave().bests[bestKey(trackId, characterId)];

  return (
    <View className="flex-1 bg-background">
      <GameCanvas
        key={run}
        draw={draw}
        active={ready && !paused && result === null}
        style={{ flex: 1 }}
        label={`${character.name} racing on ${track.name}`}
      />

      {!controlsOff ? (
        <View className="absolute inset-x-0 bottom-0 flex-row" style={{ height: 260 + insets.bottom, paddingBottom: insets.bottom }}>
          <Stick joy={joy} />
          <View className="items-center justify-end gap-item pb-inset pr-margin">
            <ActionButton label={track.hud.shield.toUpperCase()} count={hud.bacon} enabled={hud.canBacon} size={76} onPress={() => baconBuf.current.press()} />
            <ActionButton label="BOOST" count={hud.jam} enabled={hud.canBoost} size={92} onPress={() => boostBuf.current.press()} />
          </View>
        </View>
      ) : null}

      {result === null ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={paused ? "Resume" : "Pause"}
          onPress={() => setPaused((p) => !p)}
          className="absolute right-margin min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-background/70 active:opacity-80"
          style={{ top: insets.top + 8 }}
        >
          <SymbolView {...symbolProps(paused ? "play.fill" : "pause.fill")} size={20} tintColor={colors.foreground} />
        </Pressable>
      ) : null}

      {paused && result === null ? (
        <View className="absolute inset-0 items-center justify-center bg-background/80 px-margin">
          <Text className="text-foreground" style={{ fontFamily: DISPLAY, fontSize: 34, lineHeight: 41 }}>
            Paused
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setPaused(false)}
            className="mt-group min-h-[56px] w-full items-center justify-center rounded-hero bg-primary active:opacity-80"
          >
            <Text className="text-primary-foreground" style={{ fontFamily: DISPLAY, fontSize: 22, lineHeight: 28 }}>
              Resume
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            className="mt-item min-h-[56px] w-full items-center justify-center rounded-hero bg-secondary active:opacity-80"
          >
            <Text className="text-foreground" style={{ fontFamily: DISPLAY, fontSize: 22, lineHeight: 28 }}>
              Leave race
            </Text>
          </Pressable>
        </View>
      ) : null}

      {result ? (
        <View className="absolute inset-0 items-center justify-center bg-background/85 px-margin">
          <Text className="text-[17px] leading-[22px] text-muted-foreground">
            {character.name} · {track.name}
          </Text>
          <Text className="mt-stack text-primary" style={{ fontFamily: DISPLAY, fontSize: 72, lineHeight: 86, fontVariant: ["tabular-nums"] }}>
            {formatTime(result.ms)}
          </Text>
          <Text className="text-foreground" style={{ fontFamily: DISPLAY, fontSize: 22, lineHeight: 28 }}>
            {result.best ? (result.previous === null ? "First time on the board!" : `New best! ${formatTime(result.previous - result.ms)} faster`) : bestNow !== undefined ? `Your best is ${formatTime(bestNow)}` : "Finished!"}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={restart}
            className="mt-pause min-h-[64px] w-full items-center justify-center rounded-hero bg-primary active:opacity-80"
          >
            <Text className="text-primary-foreground" style={{ fontFamily: DISPLAY, fontSize: 28, lineHeight: 34 }}>
              Race again
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            className="mt-item min-h-[56px] w-full items-center justify-center rounded-hero bg-secondary active:opacity-80"
          >
            <Text className="text-foreground" style={{ fontFamily: DISPLAY, fontSize: 22, lineHeight: 28 }}>
              Change runner
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
