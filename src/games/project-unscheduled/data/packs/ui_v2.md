NOTE (Nori): boss_dr_schedule_portrait/hud frames were removed from this atlas on purpose; use the Health Czar art for the boss portrait.

# UI v2: character-select portraits, HUD head icons, HUD stat icons, perk icons

PROJECT: UNSCHEDULED. Built locally for Nori. Nothing here has been uploaded to Lovable or published.

All files are transparent RGBA PNGs with real alpha (white backgrounds were removed and the edges un-matted, so there are no white halos).

## Contents
| Path | What it is |
|---|---|
| `individual/portraits/*.png` | 13 character-select portraits (256x256) and 13 matching HUD head icons (128x128) |
| `individual/icons/*.png` | 6 HUD stat icons and 12 perk icons (128x128) |
| `ui_v2_atlas.png` (1808x908) + `ui_v2_atlas.json` | TexturePacker JSON-hash atlas with all 44 frames, not trimmed or rotated, pivot 0.5/0.5 |
| `ui_v2_portraits_sheet.png` | Labeled preview of the portraits and HUD heads on dark and light backgrounds, including the HUD heads at 64px and 48px |
| `ui_v2_icons_sheet.png` | Labeled preview of the stat and perk icons on dark and light backgrounds, including 48px and 32px |
| `ui_v2_game_ready.zip` | Everything above |

## Frame names
Portraits are 256x256 busts, 3/4 facing the viewer, with empty hands. The art is bottom-aligned: the bust ends at y=250, with 10px of padding at the top and at least 8px at the sides. Each HUD head icon is 128x128, cropped to the head and upper chest from the same portrait, centered, with a short soft fade at the bottom cut.

| Character | id | Portrait frame | HUD head frame |
|---|---|---|---|
| Twat Waffler | twat_waffler | `hero_twat_waffler_portrait` | `hero_twat_waffler_hud` |
| S.Y.R.U.P. | syrup | `hero_syrup_portrait` | `hero_syrup_hud` |
| TRS Mad Scientist | trs_scientist | `hero_trs_scientist_portrait` | `hero_trs_scientist_hud` |
| Ghillie Sniper | ghillie | `hero_ghillie_portrait` | `hero_ghillie_hud` |
| Sea Monster (Tentacle Sorcerer) | tentacle_sorcerer | `hero_tentacle_sorcerer_portrait` | `hero_tentacle_sorcerer_hud` |
| Rasta Ninja | rasta_ninja | `hero_rasta_ninja_portrait` | `hero_rasta_ninja_hud` |
| Lab Girl | labcoat | `hero_labcoat_portrait` | `hero_labcoat_hud` |
| Kryptic | kryptic | `hero_kryptic_portrait` | `hero_kryptic_hud` |
| Professor Provolone | provolone | `hero_provolone_portrait` | `hero_provolone_hud` |
| JayDaRasta | rasta | `hero_rasta_portrait` | `hero_rasta_hud` |
| Funky Skunky | funky_skunky | `hero_funky_skunky_portrait` | `hero_funky_skunky_hud` |
| Dark Web Vendor (NPC) | vendor | `npc_vendor_portrait` | `npc_vendor_hud` |
| Dr. Schedule (boss) | dr_schedule | `boss_dr_schedule_portrait` | `boss_dr_schedule_hud` |

The ids match the roster sheet ids in `lovable_assets/roster/roster_manifest.json` and `lovable_assets/characters/characters_meta.json`.

HUD stat icons (128x128): `hud_hp`, `hud_armor`, `hud_energy`, `hud_ammo`, `hud_coins`, `hud_keys`.

Perk icons (128x128): `perk_max_hp`, `perk_max_armor`, `perk_max_energy`, `perk_move_speed`, `perk_fire_rate`, `perk_reload_speed`, `perk_crit_chance`, `perk_coin_magnet`, `perk_weapon_damage`, `perk_dash_cooldown`, `perk_extra_life`, `perk_luck`.

## Loading notes (Phaser)
- Atlas: `this.load.atlas('ui_v2', 'ui_v2_atlas.png', 'ui_v2_atlas.json')`. The JSON is a hash, and each frame name has no extension, for example `hero_kryptic_portrait`.
- `ui_v2_atlas.json` has extra lookup tables under `meta`: `meta.characters[id] = {name, portrait, hud}`, `meta.npc.vendor`, `meta.boss.dr_schedule`, and `meta.groups` (portraits, hudHeads, hudStats, perks) with each group's size.
- Or load the individual files: `individual/portraits/<frame>.png` and `individual/icons/<frame>.png`.
- These are painted cartoon images, not pixel art, so use linear filtering (the default). When scaling down for the HUD, use 48-64px for the head icons and 24-48px for the stat icons.
- Suggested use: portraits go on character-select cards. HUD heads go in the top-left HUD next to the stat bars, and on dialogue or boss-intro cards (vendor and Dr. Schedule).

## Known rough spots
- The HUD head icons are crops of the portraits, with a short alpha fade at the bottom edge instead of a drawn outline.
- Ghillie Sniper is dark overall, so on a dark HUD it reads best with a light outline or backing.
- Lab Girl's black cat is on her shoulder, as in her sprite, and stays visible in her HUD head.
- The Dr. Schedule portrait is rendered a bit more realistically than the heroes, which matches his sprite set.
- Some characters have small printed details on their coats that come from their sprites: "TRS" on TRS's coat, "SYRUP" on S.Y.R.U.P.'s pocket, and small symbols on other coats.
