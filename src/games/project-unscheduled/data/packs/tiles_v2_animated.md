# tiles_v2_animated: animated biome props, destructible break frames, debris

Smooth cartoon animation set for PROJECT: UNSCHEDULED that matches assets/tiles_v2/ (same palette, thick dark-purple outline #221634, soft shading, soft drop shadows, 64 px grid, bottom-centre anchor). Drawn procedurally in Python (PIL + numpy) at 4x and downsampled with premultiplied alpha, so edges are antialiased. **Render with linear filtering: Phaser pixelArt: false / antialias: true.** All tiles_v2 files are untouched; this is an additive folder.

## Folder layout
| Path | What it is |
|---|---|
| tiles_v2_animated_atlas.png + .json | All 79 frames in one TexturePacker JSON-hash atlas (1024x776), shelf-packed with 2 px padding. |
| frames/<animation>_<NN>.png | Every frame on its own (same canvas size for all frames of an animation). |
| strips/<animation>_strip.png | Horizontal strip, frames left to right. |
| gifs/<animation>.gif | 2x GIF preview of each animation on a biome-coloured background (break GIFs hold the last frame). |
| previews/tiles_v2_animated_preview_sheet.png | Every animation, every frame at 2x, with fps and labels. |
| previews/<city, swamp, office>_room_animated_mockup.png | The tiles_v2 room mockups re-rendered with the animated props and break states placed. |
| previews/tiles_v2_animated_atlas_preview.png | Atlas on a checkerboard. |

Generator source: /workspace/skg-art-build/tiles_v2_animated/ (props_anim.py = drawing, build.py = frames/strips/gifs/atlas, previews.py, readme.py). Rebuild: cd /workspace/skg-art-build/tiles_v2_animated && python3 build.py && python3 previews.py && python3 readme.py

## Frame names and animations
Frames are named <animation>_<NN> (zero-padded, 00-based), e.g. neon_sign_flicker_00 ... neon_sign_flicker_07, crate_break_00 ... crate_break_02.

| Animation | Biome | Kind | Frames | fps | Loop | Frame size | Layer | Base art |
|---|---|---|---|---|---|---|---|---|
| neon_sign_flicker | city | loop | neon_sign_flicker_00 ... neon_sign_flicker_07 | 10 | yes | 64x64 | wall_decor | tiles_v2 city/neon_sign |
| manhole_steam | city | loop | manhole_steam_00 ... manhole_steam_07 | 8 | yes | 64x112 | ground_decor | new |
| swamp_puddle_bubble | swamp | loop | swamp_puddle_bubble_00 ... swamp_puddle_bubble_07 | 8 | yes | 64x64 | ground_decor | new |
| glow_mushrooms_pulse | swamp | loop | glow_mushrooms_pulse_00 ... glow_mushrooms_pulse_07 | 6 | yes | 64x64 | ground_decor_glow | tiles_v2 swamp/glow_mushrooms |
| copier_blink | office | loop | copier_blink_00 ... copier_blink_07 | 6 | yes | 64x96 | object | tiles_v2 office/copier |
| server_rack_blink | office | loop | server_rack_blink_00 ... server_rack_blink_07 | 6 | yes | 64x104 | object | new |
| ceiling_fan_shadow | office | loop | ceiling_fan_shadow_00 ... ceiling_fan_shadow_07 | 12 | yes | 192x192 | floor_overlay | new |
| crate_break | city | break | crate_break_00 ... crate_break_02 | 10 | no | 64x72 | object | tiles_v2 city/crate |
| barrel_break | city | break | barrel_break_00 ... barrel_break_02 | 10 | no | 64x80 | object | tiles_v2 city/barrel |
| evidence_boxes_break | office | break | evidence_boxes_break_00 ... evidence_boxes_break_02 | 10 | no | 64x80 | object | tiles_v2 office/evidence_boxes |
| powder_sacks_break | swamp | break | powder_sacks_break_00 ... powder_sacks_break_02 | 10 | no | 64x64 | object | tiles_v2 swamp/powder_sacks |
| desk_break | office | break | desk_break_00 ... desk_break_02 | 10 | no | 128x96 | object | tiles_v2 office/desk |
| debris | all | particles | debris_00 ... debris_07 | - | no | 32x32 | fx | new |

Notes per animation:
- **neon_sign_flicker**: purple neon kratom-leaf sign, flickering; hang on a wall_face cell (no collision)
- **manhole_steam**: round iron manhole cover with steam puffs rising; walk-through floor decor (sprite extends 48 px above its cell)
- **swamp_puddle_bubble**: murky bubbling swamp puddle with mossy mud rim; walk-through floor decor
- **glow_mushrooms_pulse**: glowing purple mushrooms, pulsing glow (ambient light decor, walk-through)
- **copier_blink**: photocopier: status LED blinks, scanner light sweeps, fresh sheet pops out
- **server_rack_blink**: server rack with blinking status LEDs (hard cover, place against a wall)
- **ceiling_fan_shadow**: translucent spinning 4-blade ceiling-fan shadow; draw on the floor above floor tiles/overlays and below props, characters and particles
- **crate_break**: wooden supply crate (breaks)
- **barrel_break**: blue chemical drum (breakable)
- **evidence_boxes_break**: stack of EVIDENCE boxes (breaks, may drop loot)
- **powder_sacks_break**: burlap sacks of rescued powder (protect them!)
- **desk_break**: federal agent desk with monitor, files and mug
- **debris**: debris bits for break bursts: 00 wood splinter, 01 plank, 02 blue drum shard, 03 drum lid, 04 cardboard, 05 paper, 06 powder puff, 07 purple goo blob

Loop seamlessness: every loop is periodic by construction (steam puffs and bubbles use phases that wrap over the frame count, the mushroom glow follows a closed sine cycle, the neon flicker returns to full brightness, the fan turns exactly one blade pitch = 90 degrees over its 8 frames), so frame NN-1 -> 00 has no jump. Start loops on a random frame (startFrame) so copies do not animate in sync.

## Placement, anchors and layers
- Same rule as tiles_v2 props: put the sprite bottom-left on the bottom-left corner of its footprint cell(s); Phaser setOrigin(0.5, 1) and position (c * 64 + footprint[0] * 32, (r + 1) * 64). pivot and anchorPx are in each animation's metadata.
- **manhole_steam** is 64x112: the cover sits in the bottom 64 px (its cell) and the steam rises 48 px into the cell above. Bottom-align it like any prop.
- **ceiling_fan_shadow** is 192x192 = 3x3 cells, footprint [3, 3], layer floor_overlay: draw it after the floor tiles and floor overlays, but before props, characters and particles. It is already translucent (about 42% alpha, dark purple), so use normal blending and do not tint it darker. Origin (0.5, 1) at the bottom-centre of its 3x3 footprint.
- **neon_sign_flicker** hangs on a wall_face cell like tiles_v2 neon_sign (layer wall_decor, drawn under objects). Frame 00 is pixel-identical to tiles_v2 neon_sign.
- **glow_mushrooms_pulse** is ground_decor_glow like tiles_v2 glow_mushrooms (draw under characters). If you use the emitsLight metadata, pulse the light radius/intensity in step with the frame (brightest at frame 02, dimmest at 06).
- Frame 00 of copier_blink and of every break animation is pixel-identical to the matching tiles_v2 prop, so swapping a static prop for its animated version causes no visual pop.

## Break animations and health states
Each break animation has 3 frames and does not loop:

| Frame | State | When to show |
|---|---|---|
| <prop>_break_00 | intact | hp > 50% of max (identical to the tiles_v2 prop) |
| <prop>_break_01 | damaged / cracked / torn | 0 < hp <= 50% of max |
| <prop>_break_02 | destroyed: shattered / collapsed / burst, debris | hp <= 0. Show it as the destruction frame for about 0.6-1.0 s (optionally spawn debris_* bits), then either keep it as flat debris or remove the sprite. |

| Break animation | Source prop | Footprint | After destruction (frame 02) | Debris bits |
|---|---|---|---|---|
| crate_break | tiles_v2 city/crate | 1x1 | broken boards are flat debris; stop blocking | debris_00, debris_01 |
| barrel_break | tiles_v2 city/barrel | 1x1 | crushed drum + goo puddle are flat debris; stop blocking | debris_02, debris_03, debris_07 |
| evidence_boxes_break | tiles_v2 office/evidence_boxes | 1x1 | collapsed boxes + spilled files; stop blocking, may drop loot | debris_04, debris_05 |
| powder_sacks_break | tiles_v2 swamp/powder_sacks | 1x1 | burst sacks + spilled powder; stop blocking | debris_06, debris_04 |
| desk_break | tiles_v2 office/desk | 2x1 | collapsed desk stays as low cover: still blocks movement, no longer blocks bullets | debris_00, debris_01, debris_05 |

The metadata of frames 00/01 keeps the tiles_v2 collider and blocking flags. destroyedState gives the flags to apply at frame 02 (all become non-blocking flat debris except the desk, which stays low cover: blocks movement, not bullets). tiles_v2 marks the desk destructible: false; this set adds desk_break so the desk can be made destructible if the game wants it.

debris_* are 8 separate 32x32 bits (not a sequence): 00 wood splinter, 01 plank, 02 blue drum shard, 03 drum lid, 04 cardboard, 05 paper, 06 powder puff, 07 purple goo blob. Spawn 3-6 with random velocity, spin and fade over about 0.5 s.

## JSON structure
- frames: TexturePacker JSON-hash entries.
- animations: { animationName: [frame names in order] } (same shape as the tiles_v2 particles atlas).
- animationInfo: per animation frames, frameCount, fps, loop, kind (loop|break|particles), biome, size, pivot, anchorPx, footprint, collider, blocksMove, blocksMovement, blocksBullets, destructible, layer, purpose, baseProp, strip, gif, plus healthStates / destroyedState for break animations.

## Phaser 3 example
~~~ts
this.load.atlas('t2anim', 'assets/tiles_v2_animated/tiles_v2_animated_atlas.png', 'assets/tiles_v2_animated/tiles_v2_animated_atlas.json');
this.load.json('t2anim_json', 'assets/tiles_v2_animated/tiles_v2_animated_atlas.json');

// create(): register every animation from the JSON
const info = this.cache.json.get('t2anim_json').animationInfo;
for (const [name, a] of Object.entries<any>(info)) {
  if (a.kind === 'particles') continue; // debris bits are spawned individually
  this.anims.create({
    key: name,
    frames: a.frames.map((f: string) => ({ key: 't2anim', frame: f })),
    frameRate: a.fps,
    repeat: a.loop ? -1 : 0,
  });
}

// a looping prop, bottom-centre anchored on its footprint, random start frame
const neon = this.add.sprite(c * 64 + 32, (r + 1) * 64, 't2anim', 'neon_sign_flicker_00').setOrigin(0.5, 1);
neon.play({ key: 'neon_sign_flicker', startFrame: Phaser.Math.Between(0, 7) });

// ceiling-fan shadow on the floor: under props and characters
const fan = this.add.sprite(c * 64 + 96, (r + 3) * 64, 't2anim').setOrigin(0.5, 1).setDepth(-1);
fan.play('ceiling_fan_shadow');

// destructible cover: swap frames by health
const crate = this.add.sprite(c * 64 + 32, (r + 1) * 64, 't2anim', 'crate_break_00').setOrigin(0.5, 1);
function updateCrate(hp: number, maxHp: number) {
  if (hp <= 0) { crate.setFrame('crate_break_02'); /* disable collider, spawn debris_00 / debris_01 */ }
  else if (hp <= maxHp * 0.5) crate.setFrame('crate_break_01');
  else crate.setFrame('crate_break_00');
}
~~~

## Known rough spots
- Steam puffs are white clouds with a dark purple outline, a cool grey-lavender underside and a soft drop shadow, so they stay readable on the light concrete as well as the darker floors.
- The copier blink is small at 1x because the LEDs are small, but it is bright: the scanner glass lights up green while the white scanner bar sweeps it (frames 02-04), the amber busy LED glows, the purple LED flashes on frame 06, and a fresh sheet pops out on frame 05. The server rack LEDs are an alternative office blink.
- Break frame 02 keeps the original canvas size and anchor, so debris stays inside the frame and the sprite does not move.
