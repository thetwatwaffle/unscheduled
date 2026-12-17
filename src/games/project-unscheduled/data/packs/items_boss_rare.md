# Boss / Rare weapons, projectiles + floor hazards · PROJECT: UNSCHEDULED

Boss-drop and rare weapons, plus custom projectiles and floor-hazard puddles. This pack uses **the same format and pipeline as `../items/`, `../items_signature/` and `../items_lootbox/`**: 128 px icons, in-hand sprites that point east and carry grip and muzzle/tip points, 64 px projectile cells, and looping strips. The style matches too: bold outlines, saturated colours and purple-glow accents. Everything is fictional and cartoony, and no real person is depicted or referenced. Every PNG is RGBA with real alpha. The build follows `/workspace/soulknight-game/ASSET_SPEC.md`.

## Folder layout
| Path | What it is |
|---|---|
| `items_boss_rare.json` | Master manifest in the existing items format. It has a `meta` block and an `items` list with these fields: `id`, `name`, `category` (gun, melee, projectile, impact_fx, floor_hazard), paths, `size`, `grip`, `muzzle` (guns) or `tip` (melee), `pivot`, `projectile`, `frames`/`frameCount`/`fps`/`loop`/`strip`, and `suggested_gameplay` (**placeholder suggestions**). |
| `icons/` | 128x128 icons for the weapons, projectiles and hazards. |
| `inhand/` | In-hand weapon sprites pointing **right (east)**, with 3 px padding. |
| `projectiles/<id>/`, `projectiles/<id>_strip.png` | 4-frame projectile strips in 64x64 cells. |
| `hazards/<id>/`, `hazards/<id>_strip.png` | 6-frame top-down floor-hazard loops in 128x96 cells. |
| `items_boss_rare_atlas.png` + `.json` | A 2048x512 atlas in TexturePacker JSON-hash format. It is untrimmed and not rotated, and has `animations` and `animationInfo`. Frame names: `icon/<id>`, `inhand/<id>` (pivot = grip), `icon/proj_<id>`, `proj/<id>_NN`, `icon/<hazard>`, `hazard/<id>_NN`. |
| `contact_sheet.png` | Everything on dark purple, with grip (green) and muzzle/tip (red) markers. |
| `items_boss_rare_lovable.zip` | This pack, built with Python `zipfile`. It leaves out `raw/`. |
| `tools/` | `lib.py`, `build_br.py` and `preview_br.py`. Rebuild with `python3 tools/build_br.py && python3 tools/preview_br.py`, which needs `raw/`. |

## Weapons
| id | Name | Type | Projectile / impact |
|---|---|---|---|
| `golden_waffle_railgun` | Golden Waffle Railgun | gun | `waffle_rail_bolt` |
| `riot_grenade_launcher` | Riot Grenade Launcher | gun | `grenade` |
| `redacted_file_shredder_cannon` | Redacted File Shredder Cannon | gun | `redacted_paper` |
| `giant_rubber_stamp_hammer` | Giant Rubber Stamp Hammer (Dr. Schedule's weapon; weapon only) | melee | `stamp_shockwave` impact |
| `neon_katana` | Neon Katana | melee | – |

## Projectiles, and the items_lootbox guns
The `items_lootbox` guns list projectile types that had no art. Those projectiles are now here:

| items_lootbox gun | projectile field there | Use this sprite |
|---|---|---|
| `nail_gun` | `nail` | `projectiles/nail/` |
| `cryo_gun` | `cryo_shard` | `projectiles/cryo_shard/` |
| `flare_gun` | `flare` | `projectiles/flare/` |
| `booster_blaster` | `booster_dart` | `projectiles/booster_bolt/` |

- Every projectile points **east** and loops at 12 fps. `grenade` tumbles, so it can rotate freely.
- `stamp_shockwave` is a top-down ring with a small rubber stamp in the middle. It plays **once** at the slam point, centred, with pivot (0.5, 0.5).
- `waffle_rail_bolt` is the booster bolt recoloured gold. `redacted_paper` is a cluster of paper strips with black redaction bars, drawn in code.

## Floor hazards (weapon procs)
`ice_puddle`, `fire_puddle` and `toxic_puddle` are each a 6-frame top-down loop at 8 fps in 128x96 cells, with pivot (0.5, 0.5). Draw them on the floor under characters. Suggested procs: cryo gives ice, flare gives fire, and toxic is a generic poison proc. Tune these freely.

## Usage
Rotate weapons around `grip` to the aim angle θ, and `flipY` when `cos θ < 0`. The world muzzle position is `hand + R(θ)·(muzzle − grip)`. Coordinates are pixels inside the referenced PNG, with the origin at the top-left.

## Known compromises
- The art is AI-drawn and cleaned up in code, so the line weight varies slightly.
- The three gun grips were placed by hand on the pistol grips. The melee grips and all muzzle/tip points come from automatic placement, checked by eye.
- `booster_bolt` was drawn pointing left, so it is flipped to point east. `waffle_rail_bolt` is a hue-shifted copy of it.
- `redacted_paper` is drawn in code, so it is simpler than the AI-drawn sprites. Its icon is frame 1.
- The grenade frames barely tumble, so the loop reads as a slight wobble.
- The puddle loops change only the bubbles, snowflakes and flames between frames, so the motion is subtle.
- `neon_katana` is a new neon purple/cyan design, but it shares the katana shape with the existing `katana` (Purple Katana) in `../items/`.
- All `suggested_gameplay` numbers are placeholders.
