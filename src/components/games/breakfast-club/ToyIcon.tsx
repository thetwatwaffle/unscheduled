import { assetUrl, TOYS_FILE } from "@/games/breakfast-club/assetUrls";
import { toyById, TOYS } from "@/games/breakfast-club/toys";
import type { ToyId } from "@/games/breakfast-club/toys";

/** One toy cut from the toy sheet. A plain coloured ball when the sheet is missing. */
export function ToyIcon({ id, size }: { id: ToyId; size: number }) {
  const url = assetUrl(TOYS_FILE);
  const toy = toyById(id);
  return (
    <i
      aria-hidden
      className="bc-icon"
      style={{
        width: size,
        height: size,
        ...(url
          ? {
              backgroundImage: `url("${url}")`,
              backgroundPosition: `${-TOYS.indexOf(toy) * size}px 0`,
              backgroundSize: `${TOYS.length * size}px ${size}px`,
            }
          : { background: `#${toy.colour.toString(16).padStart(6, "0")}`, borderRadius: "50%" }),
      }}
    />
  );
}
