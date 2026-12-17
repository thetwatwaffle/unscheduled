# Cartoon HUD & overlay kit (ui_cartoon)

Smooth cartoon HUD, buttons and overlay panels for PROJECT: UNSCHEDULED, made to match the cartoon tiles in ../tiles_v2/. It replaces the older pixel-art UI frames in ../ui/ (that folder is untouched). Drawn procedurally in Python + Pillow at 4x and downsampled with premultiplied alpha, so edges are smoothly anti-aliased. Style: thick dark-purple outlines (#221634), soft shading with a glossy top stripe, lavender/purple rim accents (#d9b8ff / #b04dff), rounded shapes.

Generator source: /workspace/skg-art-build/ui_cartoon/ (lib.py, parts_bars.py, parts_ui.py, parts_panels.py, build.py, prev_lib.py, previews.py, readme.py).
Rebuild: cd /workspace/skg-art-build/ui_cartoon && python3 build.py && python3 previews.py && python3 readme.py

## Files
| Path | What it is |
|---|---|
| ui_cartoon_atlas.png (2048x1180) + ui_cartoon_atlas.json | TexturePacker JSON-hash atlas, 70 frames. |
| individual/*.png | Every frame as its own PNG (same names as the atlas frames). |
| previews/hud_mockup_landscape_1920x1080.png | Full HUD over the office tiles_v2 room mockup. |
| previews/hud_mockup_portrait_1080x1920.png | Full HUD, portrait, over the city room mockup. |
| previews/boss_fight_hud_mockup_1920x1080.png | Boss fight HUD with The Health Czar and his nameplate. |
| previews/boss_bar_dr_schedule_preview.png | Boss bar with the DR. SCHEDULE nameplate. |
| previews/panels_pause_victory_gameover.png | Pause, victory and game-over panels with banners and buttons. |

## Filtering
**Use smooth/linear filtering.** This is not pixel art: Phaser pixelArt: false (and antialias: true), the same as tiles_v2.

## Metadata in the JSON
- frames[name].nineSlice = {left, top, right, bottom} insets in source pixels, for frames meant to be drawn with this.add.nineslice(...). Frames without this key are drawn as normal images.
- ui[name] = group, purpose, size, nineSlice, minSize (smallest size that keeps the corners intact), inner (content window: x, y, w, h in source pixels), and label/icon centres where relevant.
- meta.filtering says linear.

## 9-slice in Phaser 3
this.add.nineslice(x, y, 'ui_cartoon', frameName, width, height, left, right, top, bottom). Note the argument order: left, right, top, bottom. Phaser 3.60+ has NineSlice built in. Change the size later with ns.setSize(w, h).

Bars: keep the source height (40 for stat bars, 60 for the boss bar) and only change the width, otherwise the pill ends stretch. For a fill, width = inner.w * value / max. Below ~22 px (stat bars) or ~26 px (boss bar) the rounded end squashes; hide the fill at 0 instead.

## Recommended scales (1920x1080 landscape)
| Element | Scale | Result |
|---|---|---|
| Stat bars + icons | 1.0x | 288x40 bars, 56 px icons |
| Minimap | 1.1x | ~300x256 |
| Counter pills | 1.0x | 176x56 |
| Weapon slots | selected 1.35x, other 1.0x | |
| Round buttons | 0.95x | ~76 px |
| Boss bar | 1.3x (width ~1000) | |
| Panels | 1.0-1.2x, or 9-slice to the size you need | |
| Text buttons | 1.0-1.15x | |

Portrait / phones: about 0.9x for bars and minimap. Keep UI scale independent of camera zoom (HUD in a separate scene or setScrollFactor(0)), and scale by the same factor on both axes.

## How to use each piece
- **Stat bars (HP red, armor blue, energy purple):** for each bar draw bar_<k>_bg, then bar_<k>_fill as a 9-slice with width = inner.w * value/max placed at inner.x, then bar_<k>_frame on top (transparent centre). Put icon_<k> just left of the bar, slightly overlapping. Numbers go centred on the bar, white with a dark #221634 stroke.
- **Weapon slot:** 128x128 weapon icon centred in inner (14, 14, 108x104). Use weapon_slot_selected for the active weapon. weapon_cost_badge sits on the bottom-right corner for the energy cost.
- **Minimap:** minimap_bg, then mm_room_visited/current/unvisited (28x28), mm_corridor_h/v, markers mm_icon_player/boss/chest/exit/vendor, then minimap_frame on top (transparent window inner). Both bg and frame 9-slice to other sizes.
- **Coin / key pill:** 9-slice counter_pill to the width you need. Icon (icon_coin / icon_key, ~0.8x) at the left, number to the right in gold (#ffecaa).
- **Boss bar:** bottom-centre. Draw boss_bar_bg, then boss_bar_fill_damage (pale gold, lags behind and shrinks toward the real HP), then boss_bar_fill (magenta, with phase ticks at 1/3 and 2/3), then boss_bar_frame. Above it, centred, the nameplate: boss_nameplate_health_czar or boss_nameplate_dr_schedule, or the blank boss_nameplate with the name drawn at textCenter (220, 35). During a boss fight move the weapon slots up so they don't cover the bar. Both bosses are fictional.
- **Buttons:** button_normal/hover/pressed (primary purple); also button_secondary_*, button_danger_*, button_gold_*. All 9-slice horizontally. Centre the label at x = width/2 and y = textCenterY x (height/80): 36 normally, 40 when pressed (the face moves down 4 px). Gold buttons read best with dark brown text (#3a2208) and a light stroke.
- **Icon buttons:** btn_round_normal/hover/pressed with icon_pause, icon_close, icon_play or icon_settings on top, centred at (40, iconCenterY): 38 normally, 42 when pressed.
- **Panels:** panel_pause, panel_victory, panel_gameover 9-slice to any size (min ~102x102). Put the matching banner_<theme> centred on the top edge, overlapping it by about half its height. Use banner_<theme>_blank to draw your own title at (200, 42). Victory has a gold rim, game over a muted lavender rim, pause lavender.

## Phaser loading example
~~~js
preload() {
  this.load.atlas('ui_cartoon', 'assets/ui_cartoon/ui_cartoon_atlas.png', 'assets/ui_cartoon/ui_cartoon_atlas.json');
  this.load.json('ui_cartoon_meta', 'assets/ui_cartoon/ui_cartoon_atlas.json'); // for nineSlice / inner metadata
}

create() {
  const meta = this.cache.json.get('ui_cartoon_meta');
  const ns = (name) => meta.frames[name].nineSlice;

  // HP bar at (230, 36), 288x40
  const k = 'hp', x = 230, y = 36, H = 40;
  this.add.image(x - 30, y + H / 2, 'ui_cartoon', 'icon_hp').setScrollFactor(0);
  this.add.image(x, y, 'ui_cartoon', 'bar_' + k + '_bg').setOrigin(0).setScrollFactor(0);
  const inner = meta.ui['bar_' + k + '_bg'].inner;
  const f = ns('bar_' + k + '_fill');
  this.hpFill = this.add.nineslice(x + inner.x, y, 'ui_cartoon', 'bar_' + k + '_fill', inner.w, H, f.left, f.right, f.top, f.bottom)
    .setOrigin(0).setScrollFactor(0);
  this.hpInnerW = inner.w;
  this.add.image(x, y, 'ui_cartoon', 'bar_' + k + '_frame').setOrigin(0).setScrollFactor(0);

  // pause panel, 9-sliced to 520x640, with its banner
  const p = ns('panel_pause');
  this.add.nineslice(960, 560, 'ui_cartoon', 'panel_pause', 520, 640, p.left, p.right, p.top, p.bottom).setScrollFactor(0);
  this.add.image(960, 250, 'ui_cartoon', 'banner_pause').setScrollFactor(0);
}

setHp(value, max) {
  const w = this.hpInnerW * Phaser.Math.Clamp(value / max, 0, 1);
  this.hpFill.setVisible(w >= 22);
  if (w >= 22) this.hpFill.setSize(w, 40);   // keeps the rounded corners
}
~~~

## Frame list
9-slice column = left, top, right, bottom insets (px). Inner = content window x, y, w x h.

| Frame | Size | 9-slice | Inner | Purpose |
|---|---|---|---|---|
| banner_gameover | 400x104 | 110, 40, 110, 46 |  | gameover header banner with baked label; place centred, overlapping the panel top edge |
| banner_gameover_blank | 400x104 | 110, 40, 110, 46 |  | gameover header banner, blank (draw your own label); text centre (200.0, 42) |
| banner_pause | 400x104 | 110, 40, 110, 46 |  | pause header banner with baked label; place centred, overlapping the panel top edge |
| banner_pause_blank | 400x104 | 110, 40, 110, 46 |  | pause header banner, blank (draw your own label); text centre (200.0, 42) |
| banner_victory | 400x104 | 110, 40, 110, 46 |  | victory header banner with baked label; place centred, overlapping the panel top edge |
| banner_victory_blank | 400x104 | 110, 40, 110, 46 |  | victory header banner, blank (draw your own label); text centre (200.0, 42) |
| bar_armor_bg | 288x40 | 24, 16, 24, 18 | 9, 9, 270x22 | armor bar empty trough (draw behind fill); 9-slice |
| bar_armor_fill | 288x40 | 22, 14, 22, 16 |  | armor bar fill; 9-slice to value/max * inner width (min width ~22) |
| bar_armor_frame | 288x40 | 24, 16, 24, 18 | 9, 9, 270x22 | armor bar frame (transparent centre); draw on top of bg + fill; 9-slice |
| bar_energy_bg | 288x40 | 24, 16, 24, 18 | 9, 9, 270x22 | energy bar empty trough (draw behind fill); 9-slice |
| bar_energy_fill | 288x40 | 22, 14, 22, 16 |  | energy bar fill; 9-slice to value/max * inner width (min width ~22) |
| bar_energy_frame | 288x40 | 24, 16, 24, 18 | 9, 9, 270x22 | energy bar frame (transparent centre); draw on top of bg + fill; 9-slice |
| bar_hp_bg | 288x40 | 24, 16, 24, 18 | 9, 9, 270x22 | hp bar empty trough (draw behind fill); 9-slice |
| bar_hp_fill | 288x40 | 22, 14, 22, 16 |  | hp bar fill; 9-slice to value/max * inner width (min width ~22) |
| bar_hp_frame | 288x40 | 24, 16, 24, 18 | 9, 9, 270x22 | hp bar frame (transparent centre); draw on top of bg + fill; 9-slice |
| boss_bar_bg | 760x60 | 32, 22, 32, 26 | 9, 9, 742x39 | boss bar empty trough |
| boss_bar_fill | 760x60 | 26, 18, 26, 22 |  | boss HP fill (magenta) with phase ticks at 1/3 and 2/3 |
| boss_bar_fill_damage | 760x60 | 26, 18, 26, 22 |  | boss damage-lag fill (pale gold), shrinks toward real HP with delay |
| boss_bar_frame | 760x60 | 32, 22, 32, 26 | 9, 9, 742x39 | boss bar frame (transparent centre) |
| boss_nameplate | 440x76 | 120, 30, 120, 34 | 100, 18, 240x34 | generic boss nameplate ribbon (blank: draw boss name centred, white Fredoka/rounded bold ~36px with dark outline); text centre (220.0, 35) |
| boss_nameplate_dr_schedule | 440x76 | 120, 30, 120, 34 |  | nameplate labelled DR. SCHEDULE |
| boss_nameplate_health_czar | 440x76 | 120, 30, 120, 34 |  | nameplate labelled THE HEALTH CZAR |
| btn_round_hover | 80x80 | — |  | round icon button, hover; put icon_pause/icon_close/icon_settings/icon_play on top; icon centre y=38.0 |
| btn_round_normal | 80x80 | — |  | round icon button, normal; put icon_pause/icon_close/icon_settings/icon_play on top; icon centre y=38.0 |
| btn_round_pressed | 80x80 | — |  | round icon button, pressed; put icon_pause/icon_close/icon_settings/icon_play on top; icon centre y=42.0 |
| button_danger_hover | 256x80 | 34, 26, 34, 32 | 14, 8, 228x56 | danger text button, hover; 9-slice; label centred on the face; label centre y=36.0 |
| button_danger_normal | 256x80 | 34, 26, 34, 32 | 14, 8, 228x56 | danger text button, normal; 9-slice; label centred on the face; label centre y=36.0 |
| button_danger_pressed | 256x80 | 34, 26, 34, 32 | 14, 8, 228x56 | danger text button, pressed; 9-slice; label centred on the face; label centre y=40.0 |
| button_gold_hover | 256x80 | 34, 26, 34, 32 | 14, 8, 228x56 | gold text button, hover; 9-slice; label centred on the face; label centre y=36.0 |
| button_gold_normal | 256x80 | 34, 26, 34, 32 | 14, 8, 228x56 | gold text button, normal; 9-slice; label centred on the face; label centre y=36.0 |
| button_gold_pressed | 256x80 | 34, 26, 34, 32 | 14, 8, 228x56 | gold text button, pressed; 9-slice; label centred on the face; label centre y=40.0 |
| button_hover | 256x80 | 34, 26, 34, 32 | 14, 8, 228x56 | primary text button, hover; 9-slice; label centred on the face; label centre y=36.0 |
| button_normal | 256x80 | 34, 26, 34, 32 | 14, 8, 228x56 | primary text button, normal; 9-slice; label centred on the face; label centre y=36.0 |
| button_pressed | 256x80 | 34, 26, 34, 32 | 14, 8, 228x56 | primary text button, pressed; 9-slice; label centred on the face; label centre y=40.0 |
| button_secondary_hover | 256x80 | 34, 26, 34, 32 | 14, 8, 228x56 | secondary text button, hover; 9-slice; label centred on the face; label centre y=36.0 |
| button_secondary_normal | 256x80 | 34, 26, 34, 32 | 14, 8, 228x56 | secondary text button, normal; 9-slice; label centred on the face; label centre y=36.0 |
| button_secondary_pressed | 256x80 | 34, 26, 34, 32 | 14, 8, 228x56 | secondary text button, pressed; 9-slice; label centred on the face; label centre y=40.0 |
| counter_pill | 176x56 | 30, 24, 30, 28 | 10, 8, 156x36 | coin / key counter pill; 9-slice horizontally; icon at left, number to the right |
| icon_armor | 56x56 | — |  | armor icon (56x56) |
| icon_armor_lg | 96x96 | — |  | armor icon large (96x96) |
| icon_close | 40x40 | — |  | close (X) symbol |
| icon_coin | 56x56 | — |  | coin icon (56x56) |
| icon_coin_lg | 96x96 | — |  | coin icon large (96x96) |
| icon_energy | 56x56 | — |  | energy icon (56x56) |
| icon_energy_lg | 96x96 | — |  | energy icon large (96x96) |
| icon_hp | 56x56 | — |  | hp icon (56x56) |
| icon_hp_lg | 96x96 | — |  | hp icon large (96x96) |
| icon_key | 56x56 | — |  | key icon (56x56) |
| icon_key_lg | 96x96 | — |  | key icon large (96x96) |
| icon_pause | 40x40 | — |  | pause symbol |
| icon_play | 40x40 | — |  | play / resume symbol |
| icon_settings | 40x40 | — |  | settings gear symbol |
| minimap_bg | 272x232 | 30, 30, 30, 34 |  | minimap dark background (slightly translucent), draw under rooms |
| minimap_frame | 272x232 | 30, 30, 30, 34 | 12.6, 12.6, 246.8x202.9 | minimap frame (transparent window); draw on top |
| mm_corridor_h | 16x8 | — |  | minimap horizontal corridor |
| mm_corridor_v | 8x16 | — |  | minimap vertical corridor |
| mm_icon_boss | 22x22 | — |  | minimap marker: boss |
| mm_icon_chest | 22x22 | — |  | minimap marker: chest |
| mm_icon_exit | 22x22 | — |  | minimap marker: exit |
| mm_icon_player | 22x22 | — |  | minimap marker: player |
| mm_icon_vendor | 22x22 | — |  | minimap marker: vendor |
| mm_room_current | 28x28 | — |  | minimap room cell (current) |
| mm_room_unvisited | 28x28 | — |  | minimap room cell (unvisited) |
| mm_room_visited | 28x28 | — |  | minimap room cell (visited) |
| panel_gameover | 440x520 | 48, 48, 48, 52 | 15.4, 15.4, 409.2x484.2 | gameover panel frame; 9-slice to any size (min ~120x120) |
| panel_pause | 440x520 | 48, 48, 48, 52 | 15.4, 15.4, 409.2x484.2 | pause panel frame; 9-slice to any size (min ~120x120) |
| panel_victory | 440x520 | 48, 48, 48, 52 | 15.4, 15.4, 409.2x484.2 | victory panel frame; 9-slice to any size (min ~120x120) |
| weapon_cost_badge | 44x44 | — |  | round badge for energy cost / ammo count (draw number on top) |
| weapon_slot | 136x136 | 34, 34, 34, 38 | 14, 14, 108x104 | weapon slot frame; 128x128 weapon icon centred |
| weapon_slot_selected | 136x136 | 34, 34, 34, 38 | 14, 14, 108x104 | active weapon slot frame (purple glow) |

## Notes
- The old pixel-art UI kit (../ui/) and Clou's icon/portrait set (../ui_v2/) are unchanged. The hero portrait in the mockups is ../ui_v2/individual/portraits/hero_provolone_hud.png inside a ring drawn by the preview script (the ring is not an atlas frame). The joystick in the portrait mockup is also preview-only.
- Local only; not wired into Lovable.
