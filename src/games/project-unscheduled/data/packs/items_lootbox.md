# Loot-box + Dark Web Vendor weapons pack · PROJECT: UNSCHEDULED

A loot-box / Dark Web Vendor weapons pack, made with **the same format and pipeline as `../items/` and `../items_signature/`**. It has 128 px icons, in-hand sprites that point east and carry grip and muzzle/tip points, and 4-frame FX. The style matches too: bold outlines, saturated colours and purple-glow accents. Everything is fictional and cartoony. Every PNG is RGBA with real alpha. The build follows `/workspace/soulknight-game/ASSET_SPEC.md`.

## Folder layout
| Path | What it is |
|---|---|
| `items_lootbox.json` | Master manifest in the existing items format. It has a `meta` block and an `items` list with these fields: `id`, `name`, `category` (gun, melee, fx, chest, pickup), paths, `size`, `grip`, `muzzle` (guns) or `tip` (melee), `pivot`, `muzzle_flash`/`hit_fx` ids, `frames`/`frameCount`/`fps`/`loop`/`strip`, and `suggested_gameplay` (**placeholder suggestions**). |
| `icons/` | 128x128 icons: the 7 weapons, 5 FX icons, vendor crate closed/open, and 4 pickup icons. |
| `inhand/` | In-hand weapon sprites pointing **right (east)**, with 3 px padding. |
| `fx/<id>/`, `fx/<id>_strip.png` | 4-frame FX: 3 muzzle flashes (96x64 cells) and 2 hit sparks (64x64 cells). |
| `chest/` | The bouncy vendor-crate open animation: 6 frames at 128x144, plus `vendor_crate_open_strip.png` (768x144). |
| `pickups/`, `pickups/bounce/` | 64x64 world pickup sprites. The mystery capsule has a 4-frame bounce loop and a strip. |
| `items_lootbox_atlas.png` + `.json` | A 2048x512 atlas in TexturePacker JSON-hash format. It is untrimmed and not rotated, and has `animations` and `animationInfo`. Frame names: `icon/<id>`, `inhand/<id>` (pivot = grip), `fx/<id>_NN`, `chest/vendor_crate_open_NN`, `pickup/mystery_capsule_bounce_NN`, `world/<id>`. |
| `contact_sheet.png` | Everything on dark purple, with grip (green) and muzzle/tip (red) markers on the in-hand sprites. |
| `items_lootbox_lovable.zip` | This pack, built with Python `zipfile`. It leaves out `raw/`. |
| `tools/` | `lib.py`, `build_lb.py` and `preview_lb.py`. Rebuild with `python3 tools/build_lb.py && python3 tools/preview_lb.py`, which needs `raw/`. |

## Weapons (all new designs, none duplicated from ../items or ../items_signature)
| id | Name | Type | Muzzle flash | Hit FX |
|---|---|---|---|---|
| `nail_gun` | Rivet Nail Gun | gun | `fx_muzzle_flash_fire` | `fx_hit_spark_melee` |
| `cryo_gun` | Frostbite Cryo Gun | gun | `fx_muzzle_flash_cryo` | `fx_hit_spark_purple` |
| `flare_gun` | Matchstick Flare Gun | gun | `fx_muzzle_flash_fire` | `fx_hit_spark_melee` |
| `booster_blaster` | Dark Market Booster Blaster | gun | `fx_muzzle_flash_purple` | `fx_hit_spark_purple` |
| `spiked_sledge` | Spiked Rune Sledge | melee | – | `fx_hit_spark_melee` |
| `neon_kanabo` | Neon Kanabo | melee | – | `fx_hit_spark_purple` |
| `bo_staff` | Purple-Wrap Bo Staff | melee | – | `fx_hit_spark_melee` |

The `projectile` field on the guns (`nail`, `cryo_shard`, `flare`, `booster_dart`) is only a suggested projectile type. This pack has no projectile art, so reuse a projectile from `../items/projectiles/`.

## FX, chest and pickups
- **Muzzle flashes:** shared between guns as listed above. Each has 4 frames at 24 fps and plays once. Put the pivot (left-middle, 0.02, 0.5) on the gun's `muzzle` point and rotate it to the aim angle.
- **Hit sparks:** `fx_hit_spark_purple` (energy) and `fx_hit_spark_melee` (yellow, physical). Each has 4 frames at 20 fps and plays once, centred on the impact point.
- **`vendor_crate`:** Dark Web Vendor Loot Crate. The bouncy open animation has 6 frames at 10 fps and plays once; hold frame 5 afterwards. Pivot is bottom-centre (0.5, 0.97). The closed and open icons are included.
- **`mystery_capsule`:** Mystery Capsule. The bouncy loot pickup has a 4-frame loop at 8 fps: resting, squashed, stretched and rising, then the top of the hop.
- **`vendor_keycard`, `ammo_crate`, `armor_shard`:** static world sprites plus icons. To make them bounce, apply a squash/stretch scale tween in code, for example scaleY 0.85 → 1.1 → 1.0.

## Usage
- **Weapons:** rotate around `grip` to the aim angle θ, and `flipY` when `cos θ < 0`. The world muzzle position is `hand + R(θ)·(muzzle − grip)`.
- Coordinates are pixels inside the referenced PNG, with the origin at the top-left. The pivot is normalised.

## Known compromises
- The art is AI-drawn and cleaned up in code, so the line weight varies slightly.
- Grip points were placed from hand-set fractions and checked visually. Muzzle and tip points come from the rightmost opaque pixel, except on the nail gun, which is set by hand because its nail magazine sticks out past the barrel.
- The keycard, ammo crate and armor shard are static sprites. Only the mystery capsule has drawn bounce frames.
- The FX labels on the contact sheet are small and slightly crowded, but they are readable.
- All `suggested_gameplay` numbers are placeholders.
