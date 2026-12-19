import { Canvas, Picture, Skia, type SkPicture } from "@shopify/react-native-skia";
import { useEffect, useRef, useState } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";

import { Ctx2D } from "./canvas2d";

export type DrawFrame = (ctx: Ctx2D, w: number, h: number, time: number, dt: number) => void;

interface Props {
  /** Paints one frame. Called every frame while `active`, otherwise once per `version`. */
  draw: DrawFrame;
  active?: boolean;
  /** Change it to repaint a still picture. */
  version?: string | number;
  style?: StyleProp<ViewStyle>;
  label: string;
}

/** A drawing surface the game paints with its own canvas-style code. */
export function GameCanvas({ draw, active = false, version = 0, style, label }: Props) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;

  useEffect(() => {
    const { w, h } = size;
    if (w < 1 || h < 1) return;
    const ctx = new Ctx2D();
    const bounds = Skia.XYWHRect(0, 0, w, h);
    // Pictures are released a few frames after they leave the screen.
    const old: SkPicture[] = [];
    const paint = (time: number, dt: number) => {
      const recorder = Skia.PictureRecorder();
      ctx.begin(recorder.beginRecording(bounds));
      drawRef.current(ctx, w, h, time, dt);
      const next = recorder.finishRecordingAsPicture();
      old.push(next);
      while (old.length > 4) old.shift()?.dispose();
      setPicture(next);
    };
    if (!active) {
      paint(0, 0);
      return;
    }
    let raf = 0;
    let last = -1;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = last < 0 ? 0 : Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      paint(now / 1000, dt);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [size, active, version]);

  return (
    <View
      style={style}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize((s) => (s.w === width && s.h === height ? s : { w: width, h: height }));
      }}
    >
      <Canvas style={{ flex: 1 }}>{picture ? <Picture picture={picture} /> : null}</Canvas>
    </View>
  );
}
