import { assetUrl, PORTRAITS_FILE } from "@/games/breakfast-club/assetUrls";
import { heroById, HEROES, WEAPONS, weaponById } from "@/games/breakfast-club/roster";
import type { HeroId, WeaponId } from "@/games/breakfast-club/types";
import { WeaponIcon } from "./WeaponIcon";

interface HeroPickerProps {
  hero: HeroId;
  weapon: WeaponId;
  onHero: (id: HeroId) => void;
  onWeapon: (id: WeaponId) => void;
}
export function HeroPicker({ hero, weapon, onHero, onWeapon }: HeroPickerProps) {
  const chosen = heroById(hero);
  const held = weaponById(chosen.weapon ?? weapon);
  const faces = assetUrl(PORTRAITS_FILE);
  return (
    <>
      <p aria-live="polite">
        <b>{chosen.name}:</b> {held.name}. {held.says}
      </p>
      <div className="bc-row" role="group" aria-label="Heroes">
        {HEROES.map((h, i) => (
          <button
            key={h.id}
            type="button"
            className="bc-hero"
            aria-pressed={h.id === hero}
            onClick={() => onHero(h.id)}
          >
            <i
              aria-hidden
              style={
                faces
                  ? {
                      backgroundImage: `url("${faces}")`,
                      backgroundPosition: `${-i * 84 - 6}px 0`,
                      backgroundSize: `${HEROES.length * 84}px 72px`,
                    }
                  : undefined
              }
            />
            {h.name}
          </button>
        ))}
      </div>
      <p className="bc-note">
        {chosen.weapon
          ? "More weapons pop out of the toasters."
          : "No weapon of their own yet. Pick one:"}
      </p>
      {!chosen.weapon && (
        <div className="bc-row" role="group" aria-label="Weapons">
          {WEAPONS.map((w) => (
            <button
              key={w.id}
              type="button"
              className="bc-weapon"
              aria-pressed={w.id === weapon}
              aria-label={w.name}
              title={w.name}
              onClick={() => onWeapon(w.id)}
            >
              <WeaponIcon id={w.id} />
            </button>
          ))}
        </div>
      )}
    </>
  );
}
