import { useEffect, useRef } from "react";
import type { PointerEvent } from "react";
import type { Controls } from "@/games/breakfast-club/controls";
import { weaponById } from "@/games/breakfast-club/roster";
import type { HudState } from "@/games/breakfast-club/types";
import { WeaponIcon } from "./WeaponIcon";

const LABEL = { swap: "Swap", take: "Take" } as const;

interface TouchPadProps {
  controls: Controls;
  rollReady: boolean;
  action: HudState["action"];
}
/** On-screen stick and buttons. They write straight to the controls, so moving a thumb never re-renders React. */
export function TouchPad({ controls, rollReady, action }: TouchPadProps) {
  const knob = useRef<HTMLElement>(null);
  const thumb = useRef<number | null>(null);
  useEffect(
    () => () => {
      controls.stickX = controls.stickY = 0;
      controls.fireHeld = false;
    },
    [controls],
  );

  const move = (e: PointerEvent<HTMLDivElement>): void => {
    if (e.pointerId !== thumb.current) return;
    const b = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - b.left - b.width / 2;
    const dy = e.clientY - b.top - b.height / 2;
    const l = Math.hypot(dx, dy);
    const push = l > 9 ? Math.min(1, l / 34) / l : 0;
    controls.stickX = dx * push;
    controls.stickY = dy * push;
    const k = l ? Math.min(l, 42) / l : 0;
    if (knob.current) knob.current.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  };
  const letGo = (e: PointerEvent<HTMLDivElement>): void => {
    if (e.pointerId !== thumb.current) return;
    thumb.current = null;
    controls.stickX = controls.stickY = 0;
    if (knob.current) knob.current.style.transform = "";
  };
  const fire = (on: boolean) => (): void => {
    controls.fireHeld = on;
  };
  return (
    <div className="bc-touch">
      <div
        className="bc-pad bc-stick"
        aria-hidden
        onPointerDown={(e) => {
          thumb.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }}
        onPointerMove={move}
        onPointerUp={letGo}
        onPointerCancel={letGo}
      >
        <i ref={knob} />
      </div>
      <button
        type="button"
        className="bc-pad bc-fire"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          fire(true)();
        }}
        onPointerUp={fire(false)}
        onPointerCancel={fire(false)}
      >
        Fire
      </button>
      <button
        type="button"
        className="bc-pad bc-roll"
        style={{ opacity: rollReady ? 1 : 0.4 }}
        onPointerDown={() => controls.tap("roll")}
      >
        Roll
      </button>
      {action && (
        <button
          type="button"
          className={action.kind === "swap" ? "bc-pad bc-swap" : "bc-pad bc-swap bc-take"}
          aria-label={
            action.kind === "open"
              ? "Open the cereal box"
              : `${LABEL[action.kind]} ${action.kind === "swap" ? "to " : ""}${weaponById(action.weapon).name}`
          }
          onPointerDown={() => controls.tap("swap")}
        >
          {action.kind === "open" ? (
            <span className="bc-open">Open</span>
          ) : (
            <>
              <WeaponIcon id={action.weapon} size={44} />
              <span>{LABEL[action.kind]}</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
