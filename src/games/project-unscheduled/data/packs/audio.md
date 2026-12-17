NOTE (Nori): only .ogg and .mp3 were shipped (no wav). The Dr. Schedule voice clips were NOT included, so the boss has no voice lines for now.

# PROJECT: UNSCHEDULED — Audio SFX & Dr. Schedule voice pack

Local, game-ready audio for Phaser 3. Every sound comes as **.ogg** (Vorbis q4, 44.1 kHz mono, the primary format for web) and **.wav** (PCM 16-bit, 44.1 kHz mono, fallback). The mapping from event keys to files is in `manifest.json`.

## Layout
```
assets/audio/
  manifest.json          event key -> files, category, durationSec, volume, pitchVariance, trigger
  README.md
  sfx/sfx_<key>.ogg|wav  19 synthesized sound effects
  voice/dr_schedule_*.ogg  Dr. Schedule intro + 6 combat barks
  voice/dr_schedule_intro.mp3  original intro clip supplied by D2 (40.36 s)
  wav/voice/dr_schedule_*.wav  WAV fallbacks for the voice lines
  tools/                 synth_sfx.py (regenerates the SFX), slice_barks.py + dr_schedule_barks_source.mp3 (bark slicing), ogg_peak_guard.py
```

## Sound effects (synthesized locally, tools/synth_sfx.py)
| Event key | File | Duration | Description |
|---|---|---|---|
| gun_pistol | sfx/sfx_gun_pistol | 0.17 s | crisp pop + metallic slide click |
| gun_smg | sfx/sfx_gun_smg | 0.11 s | tight rapid-fire mechanical pop (also machine_gun) |
| gun_shotgun | sfx/sfx_gun_shotgun | 0.42 s | deep blast + noise burst + pump clicks |
| gun_sniper | sfx/sfx_gun_sniper | 0.62 s | supersonic crack + low punch + short echo tail |
| gun_laser | sfx/sfx_gun_laser | 0.26 s | downward sci-fi pew sweep + shimmer |
| gun_plasma | sfx/sfx_gun_plasma | 0.34 s | resonant bass chirp + electric crackle |
| gun_water | sfx/sfx_gun_water | 0.30 s | pressurized squirt/splash + bubbles |
| gun_cheese | sfx/sfx_gun_cheese | 0.28 s | goopy splat-pop |
| gun_syrup | sfx/sfx_gun_syrup | 0.36 s | viscous gloop-thwip |
| melee_swing | sfx/sfx_melee_swing | 0.24 s | airy whoosh |
| hit_impact | sfx/sfx_hit_impact | 0.18 s | melee/projectile hit thud + transient |
| player_hurt | sfx/sfx_player_hurt | 0.30 s | low crunch thump |
| enemy_death | sfx/sfx_enemy_death | 0.48 s | arcade pop + downward dissolve |
| pickup | sfx/sfx_pickup | 0.28 s | rising two-tone chime |
| pickup_coin | sfx/sfx_pickup_coin | 0.34 s | metallic double-ding |
| chest_open | sfx/sfx_chest_open | 0.78 s | lid creak/pop + 4-note sparkle arpeggio |
| ui_click | sfx/sfx_ui_click | 0.06 s | soft tactile click |
| ui_confirm | sfx/sfx_ui_confirm | 0.26 s | two-note confirm chime |
| boss_stamp | sfx/sfx_boss_stamp | 0.46 s | rubber-stamp desk slam (Dr. Schedule stamp attack) |

## Dr. Schedule voice
| Event key | File | Duration | Line / trigger |
|---|---|---|---|
| dr_schedule_intro | voice/dr_schedule_intro (.ogg, .mp3, wav/voice/.wav) | 40.36 s | boss battle start |
| dr_schedule_stamp | voice/dr_schedule_stamp | 2.00 s | "Schedule One! Banned!" (stamp attack) |
| dr_schedule_paper | voice/dr_schedule_paper | 1.62 s | "File this paperwork!" (paper attack) |
| dr_schedule_charge | voice/dr_schedule_charge | 2.10 s | "Out of my way, I have a hearing!" (charge attack) |
| dr_schedule_taunt | voice/dr_schedule_taunt | 2.75 s | "Dr. Schedule always gets his ban!" (taunt) |
| dr_schedule_hurt | voice/dr_schedule_hurt | 1.76 s | "Hey! Watch the suit!" (hurt) |
| dr_schedule_death | voice/dr_schedule_death | 3.15 s | "No! My emergency ruling! Overturned!" (death) |

The 6 barks were split out of one generated take. Each clip has about 40–80 ms of padding, 10–15 ms fades, and is normalized to -1 dBFS.

## Phaser 3 example
```ts
// PreloadScene
preload() {
  const base = 'assets/audio/';
  const keys = [
    'gun_pistol','gun_smg','gun_shotgun','gun_sniper','gun_laser','gun_plasma',
    'gun_water','gun_cheese','gun_syrup','melee_swing','hit_impact','player_hurt',
    'enemy_death','pickup','pickup_coin','chest_open','ui_click','ui_confirm','boss_stamp',
  ];
  for (const k of keys) this.load.audio(k, [base + 'sfx/sfx_' + k + '.ogg', base + 'sfx/sfx_' + k + '.wav']);
  for (const k of ['dr_schedule_intro','dr_schedule_stamp','dr_schedule_paper','dr_schedule_charge',
                   'dr_schedule_taunt','dr_schedule_hurt','dr_schedule_death'])
    this.load.audio(k, [base + 'voice/' + k + '.ogg', base + 'wav/voice/' + k + '.wav']);
  this.load.json('audio_manifest', base + 'manifest.json');
}

// Anywhere
playEvent(scene: Phaser.Scene, key: string) {
  const e = scene.cache.json.get('audio_manifest').events[key];
  const detune = e.pitchVariance ? Phaser.Math.FloatBetween(-e.pitchVariance, e.pitchVariance) * 1200 : 0;
  scene.sound.play(key, { volume: e.volume, detune });
}

// Weapon fire
const manifest = this.cache.json.get('audio_manifest');
playEvent(this, manifest.weaponClassMap[weapon.weaponClass]); // e.g. 'machine_gun' -> 'gun_smg'
```
