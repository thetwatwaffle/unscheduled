# Enemy Combat FX Pack

Stylized cartoon combat effects for the 7 Federal Forces enemies in PROJECT: UNSCHEDULED. Bold dark outlines, cel-shaded shapes, neon/arcade accents. Transparent PNGs with true alpha (premultiplied-alpha downsampling from 4x supersampling, so no matte halos). No text other than the cartoon "!" glyph, no real agency logos.

Built locally by `tools/enemy_pipeline/build_enemy_fx.py` (Pillow + numpy). Rebuild from `/workspace/soulknight-game`:

```
python3 tools/enemy_pipeline/build_enemy_fx.py
```

## Files

- `enemy_fx_atlas.png` + `enemy_fx_atlas.json`: TexturePacker JSON-hash atlas (1024x1280), same layout as the enemy atlases (`frames`, `animations`, `animationInfo`, `meta`). Frames are untrimmed, unrotated.
- `frames/<name>_NN.png`: individual frames.
- `strips/<name>_strip.png`: horizontal strips (cell width x frame count).
- `enemy_fx_contact_sheet.png`: all 10 effects on dark slate #181a24 (explosion_burst shown at 50%).
- `enemy_fx.zip`: everything above.

## Layout

Mixed cell sizes are handled per frame (`frame.w/h` and `sourceSize`):

- 128x128 cells: spawn_ring, spawn_burst, telegraph_alert, sniper_glint, brute_shockwave, k9_dust, shield_spark, hit_spark, death_poof (46 frames, top of the atlas, 8 columns).
- 256x256 cells: explosion_burst (8 frames, bottom of the atlas, 4 columns).

Each frame carries its `pivot` (= recommended origin). 54 frames total.

## Animations

| animation | frames | cell | fps | loop | origin (x/y) | blend | triggered by |
|---|---|---|---|---|---|---|---|
| spawn_ring | 6 | 128 | 10 | yes | 0.5 / 0.5 | NORMAL | all enemies, warning before spawn (ground point) |
| spawn_burst | 6 | 128 | 16 | no | 0.5 / 0.75 | NORMAL | all enemies, on landing (ground point) |
| telegraph_alert | 4 | 128 | 12 | no | 0.5 / 0.85 | NORMAL | attack wind-ups, esp. k9, brute, kamikaze (above head) |
| sniper_glint | 6 | 128 | 14 | no | 0.5 / 0.5 | ADD | sniper aim telegraph (attack frame 0), on scope/muzzle |
| brute_shockwave | 5 | 128 | 16 | no | 0.25 / 0.5 | NORMAL | brute shield-bash (attack hitFrame 1); drawn facing East |
| k9_dust | 5 | 128 | 14 | no | 0.5 / 0.75 | NORMAL | k9 dash trail (attack dashFrame 1); dust streams left = moving right |
| shield_spark | 4 | 128 | 18 | no | 0.5 / 0.5 | ADD | brute, bullet blocked by frontal shield |
| hit_spark | 4 | 128 | 18 | no | 0.5 / 0.5 | NORMAL | any enemy taking damage, at bullet impact |
| death_poof | 6 | 128 | 14 | no | 0.5 / 0.6 | NORMAL | enemy defeat (body center); not for exploding deaths |
| explosion_burst | 8 | 256 | 16 | no | 0.5 / 0.5 | NORMAL | drone death (explodeFrame 2); kamikaze attack (explodeFrame 2), and kamikaze death pop (popFrame 2) at ~0.6 scale |

Attack/death event frames are the ones listed in each enemy's own atlas `animationInfo`.

## Phaser 3 integration

```js
// preload
this.load.atlas('enemy_fx', 'assets/enemies/fx/enemy_fx_atlas.png', 'assets/enemies/fx/enemy_fx_atlas.json');

// create: register animations from the JSON metadata
const meta = this.cache.json.get('enemy_fx_meta'); // or fetch enemy_fx_atlas.json
for (const [name, frames] of Object.entries(meta.animations)) {
  const info = meta.animationInfo[name];
  this.anims.create({
    key: 'fx_' + name,
    frames: frames.map(f => ({ key: 'enemy_fx', frame: f })),
    frameRate: info.fps,
    repeat: info.loop ? -1 : 0,
  });
}

// play once and clean up
function playFx(scene, name, x, y, opts = {}) {
  const info = meta.animationInfo[name];
  const s = scene.add.sprite(x, y, 'enemy_fx', meta.animations[name][0]);
  s.setOrigin(info.origin.x, info.origin.y);
  if (info.blendMode === 'ADD') s.setBlendMode(Phaser.BlendModes.ADD);
  if (opts.rotation !== undefined) s.setRotation(opts.rotation);
  if (opts.scale) s.setScale(opts.scale);
  if (opts.depth !== undefined) s.setDepth(opts.depth);
  s.play('fx_' + name);
  if (!info.loop) s.once('animationcomplete', () => s.destroy());
  return s;
}
```

If you load the JSON only as an atlas, the extra `animations`/`animationInfo` blocks are ignored by Phaser; load the JSON separately (`this.load.json('enemy_fx_meta', ...)`) or hardcode the table above.

### Notes

- **brute_shockwave** is drawn facing East with the origin at 0.25/0.5 (near the shield). Set `rotation = angleToTarget` (radians) to aim it in any direction; use `flipY` for west-ish angles if you want the highlight kept on top.
- **k9_dust** trails to the left (source moving right). Mirror with `flipX` when dashing left, or rotate to the dash angle (the puffs sit on the ground line at y = 0.75).
- **spawn_ring** loops; destroy it when the enemy lands and play **spawn_burst** at the same ground point. Draw spawn_ring below entities (lower depth).
- **sniper_glint** and **shield_spark** are recommended ADD for a bright lens/metal look; NORMAL also works on dark floors.
- Hold **telegraph_alert** on its last frame for the rest of the wind-up if the wind-up is longer than 4 frames / 12 fps.
- Enemy sprites use 256x256 cells with feet pivot (128, 250); FX origins are independent and listed above.
