/**
 * Hidden test panel, shown only with ?dev=1. Toggles which upgrades the local
 * dev stub reports as owned. No prices, no checkout: this is not a shop.
 */
import { useState } from "react";
import { DEV_OWNED_KEY, setDevOwnedUpgrades } from "@/games/project-unscheduled/ownership";
import { UPGRADES, type OwnedUpgrades } from "@/games/project-unscheduled/upgrades";

function read(): OwnedUpgrades {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(DEV_OWNED_KEY) ?? "{}");
    return typeof parsed === "object" && parsed !== null ? (parsed as OwnedUpgrades) : {};
  } catch {
    return {};
  }
}

export function DevPanel() {
  const [owned, setOwned] = useState<OwnedUpgrades>(read);
  // Starts folded on phones so it does not cover the game.
  const [open, setOpen] = useState(() => window.innerWidth >= 700);
  const set = (id: string, level: number) => {
    const next = { ...owned };
    if (level > 0) next[id] = level;
    else delete next[id];
    setOwned(next);
    setDevOwnedUpgrades(next);
  };

  return (
    <div className="absolute bottom-10 left-2 z-10 w-60 rounded-md border border-border bg-background/95 p-3 text-xs text-foreground shadow-lg" style={{ touchAction: "auto" }}>
      <button type="button" className="flex w-full items-center justify-between font-semibold" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>Dev: owned upgrades</span>
        <span aria-hidden>{open ? "–" : "+"}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          {UPGRADES.map((u) => {
            const level = owned[u.id] ?? 0;
            return (
              <div key={u.id} className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={level > 0} onChange={(e) => set(u.id, e.target.checked ? 1 : 0)} />
                  <span>{u.name}</span>
                </label>
                {u.stackable && u.maxLevel > 1 && (
                  <select aria-label={`${u.name} level`} className="rounded border border-input bg-background px-1" value={level} onChange={(e) => set(u.id, Number(e.target.value))}>
                    {Array.from({ length: u.maxLevel + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                )}
              </div>
            );
          })}
          <p className="text-muted-foreground">Applies at the start of the next run (Retry).</p>
        </div>
      )}
    </div>
  );
}
