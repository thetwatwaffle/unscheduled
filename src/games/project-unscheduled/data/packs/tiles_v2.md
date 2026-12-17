# Tileset v2 (cartoon): city alley/warehouse, swamp/kratom farm, federal office

Smooth, bright cartoon tiles and props for PROJECT: UNSCHEDULED (top-down shooter in the Soul Knight style), replacing the pixel-art look of assets/tiles/ (v1 is untouched). Drawn procedurally in Python (PIL + numpy + scipy) at 4x and box-downsampled with premultiplied alpha, so edges are antialiased. Flat colours with 1-2 shade bands and highlights, thick dark-purple outlines (#221634), soft drop shadows under props, and purple-glow accents (#b04dff) on doors, neon, lanterns and mushrooms, following ../../ASSET_SPEC.md.

## Folder layout
| Path | What it is |
|---|---|
| <theme>/tiles_v2_<theme>_atlas.png + .json | One atlas per biome + TexturePacker JSON-hash (frames, animations, meta, tileset.tiles, tileset.props). |
| <theme>/tiles/*.png | Every 64x64 tile on its own. |
| <theme>/props/*.png | Every prop on its own (width = footprint x 64, height varies; anchor bottom-centre). |
| particles/particles_atlas.png + .json | All ambient particle frames, animations, fps and biome usage. |
| particles/strips/<name>_strip.png | Horizontal frame strip per particle type. |
| previews/<theme>_room_mockup.png | 16x12 room built only from the v2 tiles/props, with Professor Provolone at 0.45x for scale. |
| previews/<theme>_floors_seamtest_6x6.png | Each floor tiled 6x6, plus a random mix of the mixable floors (seam check). |
| previews/<theme>_atlas_preview.png | Atlas on a checkerboard. |
| previews/particles_preview.png | Particle strips at 3-4x plus in-scene examples per biome. |

Generator source: /workspace/skg-art-build/v2/ (lib2.py, tiles_common.py, theme_*.py, build.py, particles.py, readme.py). Rebuild: cd /workspace/skg-art-build/v2 && python3 build.py city swamp office && python3 particles.py && python3 readme.py

## Grid and loading
- Tile size 64x64. Tiles sit on an exact grid at the top of each atlas (8 columns, no margin/spacing), so the atlas also works as a Tiled/Phaser grid tileset; tile id = tileset.tiles[name].gridIndex. Props are shelf-packed below the grid with 2 px padding (use the JSON frames for them).
- **Use linear (smooth) filtering**, not nearest: this set is not pixel art. Phaser: pixelArt:false / antialias:true. Pixi: SCALE_MODES.LINEAR. Canvas: imageSmoothingEnabled = true.
- **Characters need scaling:** character/enemy cells are 256x256 with ~230 px tall bodies; draw them at about **0.45x** (≈104 px tall, ~1.6 tiles) next to these tiles, anchor (0.5, 0.9766) = pixel (128,250) at the feet. Or keep characters at 1x and zoom tiles 2.2x, but 0.45x is what the mockups use.
- Frame names are compatible with v1 where the concept exists (floor_0, wall_top_NN, wall_top_inner_*, wall_face_*, wall_face_edge_W/E, floor_shadow_N/W, door_h/v_closed/open, crate, barrel, dumpster, traffic_cone, pallet_stack, neon_sign, trash_bags, kratom_plant_red/young, cattails, stump, powder_sacks, lantern_post, desk, plant, filing_cabinet, water_cooler, copier, office_chair). Variant suffixes changed in places (see tables).

## Wall autotile rule (all three biomes, same as v1)
Map cells are wall or walkable. Make horizontal walls at least 2 cells thick (cap row + face row).
1. A wall cell whose **south** neighbour is not a wall draws a wall_face_* (pick a variant by hash). If its W/E neighbour is not a wall, also draw wall_face_edge_W / wall_face_edge_E over it.
2. Every other wall cell draws **wall_top_NN** with **NN = N*1 + E*2 + S*4 + W*8** (zero-padded, 00-15). A bit is set when that neighbour is a wall; out of bounds counts as wall; face cells count as wall.
3. Inner corners: on a wall_top cell, if N and E are walls but the NE diagonal is not, draw wall_top_inner_NE over it (same for NW, SE, SW).
4. Floor cell with a wall to the north: add floor_shadow_N. Wall to the west: floor_shadow_W.
5. Doors: door_h_* on the floor cells of a gap in a horizontal wall (player walks N-S), door_v_* in a vertical wall (walks E-W). They include the floor and tile seamlessly for gaps of 2+ cells. Closed blocks movement and bullets; open does not.
6. Props are drawn after the tile layers, y-sorted by their bottom edge together with characters. Put the sprite bottom-left on the bottom-left corner of its footprint cell(s) (pivot 0.5,1 = bottom-centre of the footprint). wall_decor props (neon_sign) hang on a wall_face cell; ground_decor_glow (glow_mushrooms) draws under characters.
7. Swamp water: water_0/water_1 (animation "water", ~2 fps) are not walkable; add water_edge_N/E/S/W on each side that borders land. boardwalk_h/v are walkable bridges over water.

## city  (tiles_v2_city_atlas.png, 512x512)
Floors (4): floor_0 (concrete slab), floor_1_cracked (cracked slab with weed and flower), floor_2_stained (glossy oil spill with purple sheen), floor_3_drain (storm-drain grate). Mixable at random: floor_0, floor_1_cracked, floor_2_stained, floor_3_drain.

| Tile | gridIndex | kind | purpose |
|---|---|---|---|
| floor_0 | 0 | floor | concrete slab |
| floor_1_cracked | 1 | floor | cracked slab with weed and flower |
| floor_2_stained | 2 | floor | glossy oil spill with purple sheen |
| floor_3_drain | 3 | floor | storm-drain grate |
| wall_top_00 ... wall_top_15 | 4-19 | wall_top | wall cap, one per autotile mask |
| wall_top_inner_NE | 20 | overlay | inner-corner notch; draw over wall_top when the NE diagonal is not wall |
| wall_top_inner_NW | 21 | overlay | inner-corner notch; draw over wall_top when the NW diagonal is not wall |
| wall_top_inner_SE | 22 | overlay | inner-corner notch; draw over wall_top when the SE diagonal is not wall |
| wall_top_inner_SW | 23 | overlay | inner-corner notch; draw over wall_top when the SW diagonal is not wall |
| wall_face_0 | 24 | wall_face | red brick |
| wall_face_1 | 25 | wall_face | red brick, mixed tints |
| wall_face_2_pipe | 26 | wall_face | brick with drain pipe |
| wall_face_3_vent | 27 | wall_face | brick with vent |
| wall_face_4_graffiti | 28 | wall_face | brick with purple tag |
| wall_face_edge_W | 29 | overlay | outer edge of a wall face whose W neighbour is not wall |
| wall_face_edge_E | 30 | overlay | outer edge of a wall face whose E neighbour is not wall |
| floor_shadow_N | 31 | overlay | soft shadow on a floor cell with a wall to the north |
| floor_shadow_W | 32 | overlay | soft shadow on a floor cell with a wall to the west |
| door_h_closed | 33 | door | horizontal wall gap (player walks N-S), closed: steel floor track with purple laser bars |
| door_h_open | 34 | door | horizontal wall gap (player walks N-S), open: steel floor track with purple laser bars (gate retracted, only the track shows) |
| door_v_closed | 35 | door | vertical wall gap (player walks E-W), closed: steel floor track with purple laser bars |
| door_v_open | 36 | door | vertical wall gap (player walks E-W), open: steel floor track with purple laser bars (gate retracted, only the track shows) |

| Prop | size px | footprint | collider [x,y,w,h] | blocksMove | blocksBullets | destructible | layer | purpose |
|---|---|---|---|---|---|---|---|---|
| crate | 64x72 | 1x1 | [8, 26, 48, 42] | True | True | True | object | wooden supply crate (breaks) |
| barrel | 64x80 | 1x1 | [14, 50, 36, 28] | True | True | True | object | blue chemical drum (breakable) |
| dumpster | 128x104 | 2x1 | [10, 50, 108, 48] | True | True | False | object | green dumpster with purple graffiti |
| traffic_cone | 64x64 | 1x1 | [18, 44, 28, 16] | True | False | True | object | traffic cone (kicked over by shots) |
| pallet_stack | 64x72 | 1x1 | [6, 22, 52, 46] | True | True | True | object | stack of wooden pallets |
| neon_sign | 64x64 | 1x1 | None | False | False | False | wall_decor | purple neon kratom-leaf sign; hang on a wall_face cell (no collision) |
| trash_bags | 64x64 | 1x1 | [8, 30, 48, 28] | True | False | True | object | pile of trash bags (soft cover, pops when shot) |
| fire_hydrant | 64x64 | 1x1 | [16, 40, 32, 20] | True | True | False | object | fire hydrant |

## swamp  (tiles_v2_swamp_atlas.png, 512x576)
Floors (4): floor_0 (packed mud with moss), floor_1_grassy (mud with grass tufts and purple flowers), floor_2_puddle (mud with a shallow puddle), floor_3_roots (mud with roots, pebbles and a mushroom). Mixable at random: floor_0, floor_1_grassy, floor_2_puddle, floor_3_roots.

| Tile | gridIndex | kind | purpose |
|---|---|---|---|
| floor_0 | 0 | floor | packed mud with moss |
| floor_1_grassy | 1 | floor | mud with grass tufts and purple flowers |
| floor_2_puddle | 2 | floor | mud with a shallow puddle |
| floor_3_roots | 3 | floor | mud with roots, pebbles and a mushroom |
| water_0 | 4 | water | animated water frame 0 (not walkable) |
| water_1 | 5 | water | animated water frame 1 |
| water_edge_N | 6 | overlay | muddy bank on a water cell whose north neighbour is land |
| water_edge_E | 7 | overlay | bank, land to the east |
| water_edge_S | 8 | overlay | bank, land to the south |
| water_edge_W | 9 | overlay | bank, land to the west |
| boardwalk_h | 10 | boardwalk | plank bridge over water, walk E-W (walkable) |
| boardwalk_v | 11 | boardwalk | plank bridge over water, walk N-S (walkable) |
| wall_top_00 ... wall_top_15 | 12-27 | wall_top | wall cap, one per autotile mask |
| wall_top_inner_NE | 28 | overlay | inner-corner notch; draw over wall_top when the NE diagonal is not wall |
| wall_top_inner_NW | 29 | overlay | inner-corner notch; draw over wall_top when the NW diagonal is not wall |
| wall_top_inner_SE | 30 | overlay | inner-corner notch; draw over wall_top when the SE diagonal is not wall |
| wall_top_inner_SW | 31 | overlay | inner-corner notch; draw over wall_top when the SW diagonal is not wall |
| wall_face_0 | 32 | wall_face | stacked log wall |
| wall_face_1_moss | 33 | wall_face | log wall with moss |
| wall_face_2_vines | 34 | wall_face | log wall with hanging vines |
| wall_face_3_lantern | 35 | wall_face | log wall with glowing purple lantern |
| wall_face_4_sign | 36 | wall_face | log wall with neon-leaf sign |
| wall_face_edge_W | 37 | overlay | outer edge of a wall face whose W neighbour is not wall |
| wall_face_edge_E | 38 | overlay | outer edge of a wall face whose E neighbour is not wall |
| floor_shadow_N | 39 | overlay | soft shadow on a floor cell with a wall to the north |
| floor_shadow_W | 40 | overlay | soft shadow on a floor cell with a wall to the west |
| door_h_closed | 41 | door | horizontal wall gap (player walks N-S), closed: plank threshold with a wavy purple spirit-energy gate |
| door_h_open | 42 | door | horizontal wall gap (player walks N-S), open: plank threshold with a wavy purple spirit-energy gate (gate retracted, only the track shows) |
| door_v_closed | 43 | door | vertical wall gap (player walks E-W), closed: plank threshold with a wavy purple spirit-energy gate |
| door_v_open | 44 | door | vertical wall gap (player walks E-W), open: plank threshold with a wavy purple spirit-energy gate (gate retracted, only the track shows) |

| Prop | size px | footprint | collider [x,y,w,h] | blocksMove | blocksBullets | destructible | layer | purpose |
|---|---|---|---|---|---|---|---|---|
| kratom_plant_red | 64x104 | 1x1 | [24, 86, 16, 14] | True | False | False | object | mature red-vein kratom plant (big leaves, thin trunk collider) |
| kratom_plant_young | 64x72 | 1x1 | None | False | False | True | object | young green kratom plant (walk-through decor, can be trampled/shot) |
| barrel | 64x80 | 1x1 | [14, 50, 36, 28] | True | True | True | object | wooden rain barrel (breaks) |
| cattails | 64x88 | 1x1 | None | False | False | False | object | cattail reeds (walk-through, place on mud or water edge) |
| stump | 64x64 | 1x1 | [12, 26, 40, 32] | True | True | False | object | tree stump (hard cover) |
| powder_sacks | 64x64 | 1x1 | [8, 26, 48, 32] | True | True | True | object | burlap sacks of rescued powder (protect them!) |
| lantern_post | 64x112 | 1x1 | [26, 96, 12, 12] | True | False | False | object | wooden post with glowing purple lantern (emitsLight {'x': 50, 'y': 46, 'radius': 96, 'color': '#b04dff'}) |
| glow_mushrooms | 64x64 | 1x1 | None | False | False | False | ground_decor_glow | glowing purple mushrooms (ambient light decor, walk-through) (emitsLight {'x': 34, 'y': 40, 'radius': 64, 'color': '#b04dff'}) |

Animations: {"water": ["water_0", "water_1"]}

## office  (tiles_v2_office_atlas.png, 512x512)
Floors (4): floor_0 (blue office carpet with gold diamond pattern), floor_1_stain (carpet with coffee spill), floor_2_vent (carpet with floor vent), floor_3_tile (cream checker linoleum (use as its own region: lobby, break room)). Mixable at random: floor_0, floor_1_stain, floor_2_vent.

| Tile | gridIndex | kind | purpose |
|---|---|---|---|
| floor_0 | 0 | floor | blue office carpet with gold diamond pattern |
| floor_1_stain | 1 | floor | carpet with coffee spill |
| floor_2_vent | 2 | floor | carpet with floor vent |
| floor_3_tile | 3 | floor | cream checker linoleum (use as its own region: lobby, break room) |
| wall_top_00 ... wall_top_15 | 4-19 | wall_top | wall cap, one per autotile mask |
| wall_top_inner_NE | 20 | overlay | inner-corner notch; draw over wall_top when the NE diagonal is not wall |
| wall_top_inner_NW | 21 | overlay | inner-corner notch; draw over wall_top when the NW diagonal is not wall |
| wall_top_inner_SE | 22 | overlay | inner-corner notch; draw over wall_top when the SE diagonal is not wall |
| wall_top_inner_SW | 23 | overlay | inner-corner notch; draw over wall_top when the SW diagonal is not wall |
| wall_face_0 | 24 | wall_face | sage wall with wood wainscot |
| wall_face_1_window | 25 | wall_face | wall with window and blinds |
| wall_face_2_poster | 26 | wall_face | wall with NOTICE no-pills poster |
| wall_face_3_clock | 27 | wall_face | wall with clock |
| wall_face_4_cork | 28 | wall_face | wall with cork board |
| wall_face_edge_W | 29 | overlay | outer edge of a wall face whose W neighbour is not wall |
| wall_face_edge_E | 30 | overlay | outer edge of a wall face whose E neighbour is not wall |
| floor_shadow_N | 31 | overlay | soft shadow on a floor cell with a wall to the north |
| floor_shadow_W | 32 | overlay | soft shadow on a floor cell with a wall to the west |
| door_h_closed | 33 | door | horizontal wall gap (player walks N-S), closed: chrome track with tinted-glass security gate (purple glow edge) |
| door_h_open | 34 | door | horizontal wall gap (player walks N-S), open: chrome track with tinted-glass security gate (purple glow edge) (gate retracted, only the track shows) |
| door_v_closed | 35 | door | vertical wall gap (player walks E-W), closed: chrome track with tinted-glass security gate (purple glow edge) |
| door_v_open | 36 | door | vertical wall gap (player walks E-W), open: chrome track with tinted-glass security gate (purple glow edge) (gate retracted, only the track shows) |

| Prop | size px | footprint | collider [x,y,w,h] | blocksMove | blocksBullets | destructible | layer | purpose |
|---|---|---|---|---|---|---|---|---|
| desk | 128x96 | 2x1 | [6, 40, 116, 50] | True | True | False | object | federal agent desk with monitor, files and mug |
| filing_cabinet | 64x96 | 1x1 | [12, 62, 40, 30] | True | True | False | object | steel filing cabinet (hard cover) |
| plant | 64x104 | 1x1 | [18, 76, 28, 24] | True | False | True | object | potted ficus (pot breaks when shot) |
| water_cooler | 64x104 | 1x1 | [16, 76, 32, 24] | True | False | True | object | water cooler (bottle bursts when shot) |
| copier | 64x96 | 1x1 | [6, 46, 52, 46] | True | True | False | object | photocopier spitting out paperwork |
| office_chair | 64x72 | 1x1 | [14, 36, 36, 30] | True | False | True | object | swivel office chair (knocked around by shots) |
| evidence_boxes | 64x80 | 1x1 | [6, 44, 52, 32] | True | True | True | object | stack of EVIDENCE boxes (breaks, may drop loot) |
| bookshelf | 64x104 | 1x1 | [6, 64, 52, 36] | True | True | False | object | bookshelf of regulations binders (place against a wall) |

## Ambient particles  (particles/particles_atlas.png, 384x144)
| Animation | frame size | frames | fps | frame names | biomes | notes |
|---|---|---|---|---|---|---|
| leaf_green | 32x32 | 12 | 12 | leaf_green_00 ... leaf_green_11 | swamp | falling green kratom leaf, tumbles and rotates |
| leaf_autumn | 32x32 | 12 | 12 | leaf_autumn_00 ... leaf_autumn_11 | city | falling orange street-tree leaf, tumbles and rotates |
| firefly_yellow | 32x32 | 8 | 8 | firefly_yellow_00 ... firefly_yellow_07 | swamp | glowing firefly, pulsing; additive blend looks best |
| firefly_purple | 32x32 | 8 | 8 | firefly_purple_00 ... firefly_purple_07 | swamp, city (near neon) | purple-glow firefly / spirit wisp, pulsing |
| dust_mote | 16x16 | 8 | 6 | dust_mote_00 ... dust_mote_07 | office, city warehouse | floating dust mote that twinkles in light |

Suggested use per biome:
- **city**: leaf_autumn: sparse: 4-8 on screen, fall speed 20-40 px/s, sideways sine drift; dust_mote: warehouse interiors: 10-20, slow drift 5-10 px/s; firefly_purple: optional: 2-4 near neon signs
- **swamp**: leaf_green: 4-8 on screen, fall 15-30 px/s with drift; firefly_yellow: 8-16, wander slowly, additive blend, random start frame; firefly_purple: 3-6 near lanterns/glow mushrooms
- **office**: dust_mote: 12-24 floating in window light, 4-8 px/s, alpha 0.6-1
- Start every particle on a random frame so they do not pulse in sync. Fireflies and dust look best with additive blending (Phaser BlendModes.ADD, canvas "lighter"); leaves use normal blending. Pivot is the frame centre. Each animation loops.

## TypeScript example (Phaser 3)
~~~ts
// preload
this.load.atlas("city", "tiles_v2/city/tiles_v2_city_atlas.png", "tiles_v2/city/tiles_v2_city_atlas.json");
this.load.atlas("fx", "tiles_v2/particles/particles_atlas.png", "tiles_v2/particles/particles_atlas.json");

// autotile one wall cell; map[r][c] === 1 means wall
const isWall = (r: number, c: number) => r < 0 || c < 0 || r >= map.length || c >= map[0].length || map[r][c] === 1;
function wallFrames(r: number, c: number): string[] {
  if (!isWall(r + 1, c)) {                       // south is open -> wall face
    const f = ["wall_face_0", "wall_face_1"][(r * 7 + c * 13) % 2];
    const out = [f];
    if (!isWall(r, c - 1)) out.push("wall_face_edge_W");
    if (!isWall(r, c + 1)) out.push("wall_face_edge_E");
    return out;
  }
  const mask = (+isWall(r - 1, c)) * 1 + (+isWall(r, c + 1)) * 2 + (+isWall(r + 1, c)) * 4 + (+isWall(r, c - 1)) * 8;
  const out = ["wall_top_" + String(mask).padStart(2, "0")];
  const diag: [string, number, number][] = [["NE", -1, 1], ["NW", -1, -1], ["SE", 1, 1], ["SW", 1, -1]];
  for (const [n, dr, dc] of diag)
    if (isWall(r + dr, c) && isWall(r, c + dc) && !isWall(r + dr, c + dc)) out.push("wall_top_inner_" + n);
  return out;
}
for (const f of wallFrames(r, c)) this.add.image(c * 64, r * 64, "city", f).setOrigin(0, 0);

// a prop: bottom-left on its footprint cell, y-sorted with characters
const meta = this.cache.json.get("city_json")?.tileset?.props?.crate; // or read the JSON yourself
const crate = this.add.image(c * 64 + meta.size[0] / 2, (r + 1) * 64, "city", "crate").setOrigin(0.5, 1);
crate.setDepth(crate.y);

// player: scale the 256px character cells to ~0.45x
player.setScale(0.45).setOrigin(0.5, 0.9766); player.setDepth(player.y);

// fireflies
this.anims.create({ key: "firefly", frames: this.anims.generateFrameNames("fx", { prefix: "firefly_yellow_", start: 0, end: 7, zeroPad: 2 }), frameRate: 8, repeat: -1 });
const fly = this.add.sprite(x, y, "fx").play({ key: "firefly", startFrame: Phaser.Math.Between(0, 7) }).setBlendMode(Phaser.BlendModes.ADD);
~~~
(To read tileset.props in Phaser, also load the same JSON with this.load.json("city_json", ".../tiles_v2_city_atlas.json").)

## Known rough spots
- floor_3_tile (office linoleum) has its own edges: use it as a region floor, not mixed at random with carpet. Swamp boardwalk/water tiles are also region tiles.
- Coffee stain and oil spill are readable but simple; the floor_1 crack repeats if over-used (keep cracked/stained/drain floors at ~1 in 10-16 cells).
- Doors are shared code with a different look per biome (laser bars / wavy spirit gate / tinted glass).
- Water banks are straight-edged (no outer/inner corner pieces); water pools look best rectangular.
- The ASSET_SPEC says "cartoon"; v1 was pixel art with nearest filtering. v2 needs linear filtering (see above).
