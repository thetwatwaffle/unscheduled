import { useRouter } from "expo-router";
import { useCallback } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DISPLAY, useGameAssets } from "@/game/assets";
import type { Ctx2D } from "@/game/canvas2d";
import { type Character, getCharacter, isSantaSeason, SECRET_UNLOCK_RACES, visibleCharacters } from "@/game/characters";
import { GameCanvas } from "@/game/GameCanvas";
import { drawPortrait } from "@/game/portrait";
import { TRACKS } from "@/game/tracks";
import { tick } from "@/lib/haptics";
import { useReduceMotion } from "@/lib/motion";
import { bestKey, formatTime, useSave } from "@/lib/save";

const CHIP = 72;

const GAP = 12;

/** Every runner in a row. One drawing holds all the portraits; the round buttons sit beneath it. */
function RunnerShelf({ runners, selectedId, ready, onPick }: { runners: readonly Character[]; selectedId: string; ready: boolean; onPick: (id: string) => void }) {
  const draw = useCallback(
    (ctx: Ctx2D) => {
      runners.forEach((c, i) => {
        ctx.save();
        ctx.translate(i * (CHIP + GAP) + 6, 6);
        drawPortrait(ctx, c.id, CHIP - 12, CHIP - 12, 0, false);
        ctx.restore();
      });
    },
    [runners],
  );
  const width = runners.length * (CHIP + GAP) - GAP;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-group" contentContainerStyle={{ paddingHorizontal: 20 }}>
      <View style={{ width, height: CHIP }}>
        <View className="flex-row" style={{ gap: GAP }}>
          {runners.map((c) => {
            const selected = c.id === selectedId;
            return (
              <Pressable
                key={c.id}
                accessibilityRole="button"
                accessibilityLabel={c.name}
                accessibilityState={{ selected }}
                onPress={() => onPick(c.id)}
                className={`rounded-full border-2 bg-card active:opacity-80 ${selected ? "border-primary" : "border-transparent"}`}
                style={{ width: CHIP, height: CHIP }}
              />
            );
          })}
        </View>
        <GameCanvas
          draw={draw}
          version={`${runners.length}-${ready}`}
          style={{ position: "absolute", left: 0, top: 0, width, height: CHIP, pointerEvents: "none" }}
          label="Runner portraits"
        />
      </View>
    </ScrollView>
  );
}

export default function PickScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const ready = useGameAssets();
  const reduce = useReduceMotion();
  const { save, update } = useSave();
  const character = getCharacter(save.characterId);
  const runners = visibleCharacters(save.races);
  const racesToSecret = isSantaSeason() ? Math.max(0, SECRET_UNLOCK_RACES - save.races) : 0;

  const stage = useCallback(
    (ctx: Ctx2D, w: number, h: number, time: number) => {
      const glow = ctx.createRadialGradient(w / 2, h * 0.55, 0, w / 2, h * 0.55, Math.max(w, h) * 0.6);
      glow.addColorStop(0, "rgba(255,201,64,0.34)");
      glow.addColorStop(0.55, "rgba(255,201,64,0.08)");
      glow.addColorStop(1, "rgba(255,201,64,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      drawPortrait(ctx, character.id, w, h, time, !reduce);
    },
    [character.id, reduce],
  );

  const pick = (id: string) => {
    if (id === save.characterId) return;
    tick();
    update((s) => ({ ...s, characterId: id }));
  };

  return (
    <View className="flex-1 bg-background">
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 120 }} showsVerticalScrollIndicator={false}>
        <GameCanvas
          draw={stage}
          active={!reduce}
          version={`${character.id}-${ready}`}
          style={{ height: 300 }}
          label={`${character.name}, your runner`}
        />
        <View className="items-center px-margin">
          <Text className="text-center text-foreground" style={{ fontFamily: DISPLAY, fontSize: 34, lineHeight: 41 }}>
            {character.name}
          </Text>
          <Text className="mt-inline text-center text-[15px] leading-5 text-muted-foreground">{character.blurb}</Text>
        </View>

        <RunnerShelf runners={runners} selectedId={character.id} ready={ready} onPick={pick} />
        {racesToSecret > 0 ? (
          <Text className="mt-item px-margin text-[13px] leading-[18px] text-muted-foreground">
            {racesToSecret === 1 ? "One more race unlocks a secret runner." : `${racesToSecret} more races unlock a secret runner.`}
          </Text>
        ) : null}

        <Text className="mt-group px-margin text-foreground" style={{ fontFamily: DISPLAY, fontSize: 22, lineHeight: 28 }}>
          Track
        </Text>
        <View className="mt-item flex-row gap-item px-margin">
          {TRACKS.map((track) => {
            const selected = track.id === save.trackId;
            const best = save.bests[bestKey(track.id, character.id)];
            return (
              <Pressable
                key={track.id}
                accessibilityRole="button"
                accessibilityLabel={track.name}
                accessibilityState={{ selected }}
                onPress={() => {
                  if (selected) return;
                  tick();
                  update((s) => ({ ...s, trackId: track.id }));
                }}
                className={`min-h-[88px] flex-1 justify-between rounded-card border-2 p-inset active:opacity-80 ${selected ? "border-primary bg-secondary" : "border-transparent bg-card"}`}
              >
                <Text className="text-[17px] leading-[22px] text-foreground" style={{ fontFamily: DISPLAY }}>
                  {track.name}
                </Text>
                <Text className="mt-stack text-[13px] leading-[18px] text-muted-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                  {best === undefined ? "No time yet" : `Best ${formatTime(best)}`}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <View className="absolute inset-x-0 bottom-0 bg-background px-margin pt-item" style={{ paddingBottom: insets.bottom + 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Race"
          onPress={() => router.push("/race")}
          className="min-h-[64px] items-center justify-center rounded-hero bg-primary active:opacity-80"
        >
          <Text className="text-primary-foreground" style={{ fontFamily: DISPLAY, fontSize: 28, lineHeight: 34, letterSpacing: 1 }}>
            RACE
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
