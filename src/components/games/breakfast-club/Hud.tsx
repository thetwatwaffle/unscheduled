import type { ReactNode } from "react";
import { toyById } from "@/games/breakfast-club/toys";
import type { HudState } from "@/games/breakfast-club/types";
import { ToyIcon } from "./ToyIcon";

function Bar({
  label,
  value,
  max,
  colour,
}: {
  label: string;
  value: number;
  max: number;
  colour: string;
}) {
  return (
    <div
      className="bc-bar"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
    >
      <i style={{ transform: `scaleX(${max ? value / max : 0})`, background: colour }} />
      <b>
        {value}/{max}
      </b>
    </div>
  );
}
const at = (cell: readonly [number, number]): { x: number; y: number } => ({
  x: 4 + cell[0] * 15,
  y: 2 + cell[1] * 13,
});

function RoomMap({ state }: { state: HudState }) {
  return (
    <svg className="bc-map" viewBox="0 0 63 39" aria-hidden shapeRendering="crispEdges">
      {state.links.map(({ a, b }) => {
        const p = at(a);
        const q = at(b);
        return (
          <line
            key={`${a.join()}-${b.join()}`}
            x1={p.x + 5}
            y1={p.y + 4.5}
            x2={q.x + 5}
            y2={q.y + 4.5}
            stroke="#6f647d"
            strokeWidth={2}
          />
        );
      })}
      {state.rooms.map((r) => {
        const p = at(r.cell);
        return (
          <g key={r.cell.join()}>
            <rect
              x={p.x}
              y={p.y}
              width={10}
              height={9}
              fill={r.here ? "#fff" : r.seen ? "#a79bb5" : "#51475e"}
            />
            {(r.type === "exit" || r.type === "chest") && (
              <rect
                x={p.x + 3}
                y={p.y + 3}
                width={4}
                height={3}
                fill={r.type === "exit" ? "#b04dff" : "#ffc13d"}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}

interface HudProps {
  state: HudState;
  tip: string;
  banner: { text: string; id: number };
  /** The sound and pause buttons. */
  children: ReactNode;
}
export function Hud({ state, tip, banner, children }: HudProps) {
  return (
    <div className="bc-hud">
      <div className="bc-bars">
        <Bar label="Health" value={state.hp} max={state.maxHp} colour="#c93a50" />
        <Bar label="Armor" value={state.armor} max={state.maxArmor} colour="#66717f" />
        <Bar label="Energy" value={state.energy} max={state.maxEnergy} colour="#2a72cc" />
        {state.toys.length > 0 && (
          <ul className="bc-toys" aria-label="Toys">
            {state.toys.map((id) => (
              <li key={id} title={toyById(id).effect}>
                <ToyIcon id={id} size={32} />
                <span className="bc-hidden">{toyById(id).effect}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="bc-right">
        <span className="bc-coins">
          Level {state.level} · {state.coins} {state.coins === 1 ? "coin" : "coins"}
        </span>
        {children}
        <RoomMap state={state} />
      </div>
      <div role="status">
        {banner.text && (
          <div key={banner.id} className="bc-banner">
            {banner.text}
          </div>
        )}
        <div className="bc-tip">{tip}</div>
      </div>
    </div>
  );
}
