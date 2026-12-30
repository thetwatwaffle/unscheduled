import { useEffect, useState } from "react";
import { assetUrl, BOX_FILE } from "@/games/breakfast-club/assetUrls";
import type { Sound } from "@/games/breakfast-club/sound";
import { toyById } from "@/games/breakfast-club/toys";
import type { ToyId } from "@/games/breakfast-club/toys";
import { Dialog } from "./Dialog";
import { ToyIcon } from "./ToyIcon";

/** How long each of the 16 pictures stays up, in 24ths of a second. */
const HOLD = [18, 3, 3, 3, 3, 3, 3, 5, 5, 4, 4, 4, 4, 4, 5, 14] as const;
const LAST = HOLD.length - 1;
const PER_ROW = 8;

interface ToyBoxProps {
  toy: ToyId;
  sound: Sound;
  onDone: () => void;
}
/** The cereal box pops open, pours, and the toy inside is shown. */
export function ToyBox({ toy: id, sound, onDone }: ToyBoxProps) {
  const toy = toyById(id);
  const url = assetUrl(BOX_FILE);
  // Straight to the toy when the player prefers less motion or the pictures are missing.
  const [frame, setFrame] = useState(() =>
    !url || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? LAST + 1 : 0,
  );
  const shown = frame > LAST;
  useEffect(() => {
    if (shown) return;
    const timer = window.setTimeout(
      () => setFrame((f) => Math.min(f + 1, LAST + 1)),
      ((HOLD[frame] ?? 3) * 1000) / 24,
    );
    return () => window.clearTimeout(timer);
  }, [frame, shown]);
  useEffect(() => {
    if (frame >= 1 && frame <= 6) sound.play(150 + frame * 18, 0.05, "square", 0.04);
    else if (frame === 7) sound.play(260, 0.16, "triangle", 0.1, 900);
    else if (frame > 7 && frame < LAST) sound.play(900 - frame * 40, 0.05, "square", 0.025, 300);
  }, [frame, sound]);
  useEffect(() => {
    if (!shown) return;
    const notes = [523, 659, 784, 1047].map((f, i) =>
      window.setTimeout(() => sound.play(f, 0.2, "square", 0.05, f), i * 90),
    );
    return () => notes.forEach((n) => window.clearTimeout(n));
  }, [shown, sound]);

  const at = Math.min(frame, LAST);
  const colour = `#${toy.colour.toString(16).padStart(6, "0")}`;
  return (
    <Dialog
      title={shown ? `You got the ${toy.name} Toy!` : "What's in the box?"}
      className="bc-toy"
    >
      <div className="bc-box" aria-hidden>
        {url && (
          <i
            className="bc-box-film"
            style={{
              backgroundImage: `url("${url}")`,
              backgroundPosition: `calc(var(--bc-box) * ${-(at % PER_ROW)}) calc(var(--bc-box) * ${-1.1875 * Math.floor(at / PER_ROW)})`,
            }}
          />
        )}
        {shown && (
          <span className="bc-prize" style={{ color: colour }}>
            <ToyIcon id={id} size={96} />
          </span>
        )}
      </div>
      <div className="bc-toy-text">
        <div role="status">
          {shown && (
            <>
              <p className="bc-effect" style={{ color: colour }}>
                {toy.effect}
              </p>
              <p>{toy.says}</p>
            </>
          )}
        </div>
        <button
          type="button"
          className={shown ? "bc-big" : "bc-second"}
          onClick={() => (shown ? onDone() : setFrame(LAST + 1))}
          data-autofocus
        >
          {shown ? "Let's go!" : "Skip"}
        </button>
      </div>
    </Dialog>
  );
}
