NOTE (Nori): only .ogg and .mp3 were shipped (no wav). The Dr. Schedule voice clips were NOT included, so the boss has no voice lines for now.

# Ability, summon & status cue pack — PROJECT: UNSCHEDULED

Local, zero-credit pack: 11 character signature ability / summon / status cues plus 3 combat stings
(character dash, weapon reload, Dr. Schedule boss phase transition). All sounds are synthesized from
scratch with numpy/scipy — no external samples, no ElevenLabs usage.

- Format: 44.1 kHz, mono, \`.ogg\` (Vorbis quality 4) and \`.mp3\` (128 kbps CBR). Metadata tags stripped.
- Loudness: every decoded \`.ogg\` and \`.mp3\` peaks at or below **-1.0 dBFS** (automated peak-guard loop).
- Edges: each cue starts and ends at zero (short fades plus ~12 ms of codec guard padding, 6 ms for the dash),
  with DC offset removed, so there are no edge clicks.
- \`durationSec\` in the manifest is the ffprobe container duration; \`.mp3\` includes ~30–50 ms of encoder padding.

## Cues

| Key | Category | Character | .ogg s | .mp3 s | .ogg peak dBFS | .mp3 peak dBFS | Volume | Pitch variance |
|---|---|---|---|---|---|---|---|---|
| \`ability_waffle_chain_zap\` | ability | twat_waffler | 0.574 | 0.601 | -1.7 | -1.4 | 0.7 | 0.05 |
| \`ability_syrup_splat_slow\` | status | syrup | 0.674 | 0.705 | -1.5 | -2.0 | 0.75 | 0.05 |
| \`ability_plasma_confuse\` | status | trs_mad_scientist | 0.774 | 0.810 | -1.2 | -2.0 | 0.7 | 0.04 |
| \`ability_sniper_headshot_ding\` | ability | ghillie | 0.524 | 0.575 | -1.2 | -1.8 | 0.7 | 0.0 |
| \`ability_sea_monster_roar\` | summon | tentacle_sorcerer | 1.124 | 1.176 | -1.9 | -2.6 | 0.8 | 0.03 |
| \`ability_ninja_star_whoosh\` | ability | rasta_ninja | 0.524 | 0.575 | -2.3 | -1.4 | 0.65 | 0.05 |
| \`ability_black_cat_swipe\` | summon | labcoat | 0.874 | 0.914 | -1.5 | -2.0 | 0.7 | 0.04 |
| \`ability_demon_summon_boom\` | summon | kryptic | 1.024 | 1.071 | -2.4 | -3.0 | 0.8 | 0.03 |
| \`ability_cheese_grease_squelch\` | status | professor_provolone | 0.624 | 0.653 | -1.5 | -2.0 | 0.75 | 0.05 |
| \`ability_smoke_cloud_poof\` | summon | rasta | 0.574 | 0.601 | -1.5 | -2.0 | 0.7 | 0.05 |
| \`ability_poison_gas_hiss\` | summon | funky_skunky | 0.874 | 0.914 | -1.5 | -1.8 | 0.65 | 0.04 |
| \`sfx_dash\` | combat_sting | all | 0.222 | 0.261 | -1.9 | -1.9 | 0.6 | 0.06 |
| \`sfx_reload\` | combat_sting | all | 0.544 | 0.575 | -1.9 | -1.8 | 0.65 | 0.04 |
| \`sfx_boss_phase_sting\` | combat_sting | dr_schedule | 1.424 | 1.463 | -1.5 | -2.0 | 0.85 | 0.0 |

Sound design per cue (see \`trigger\` in \`manifest.json\` for the gameplay hook):

1. **ability_waffle_chain_zap** — Twat Waffler chain zap: electric arc, three crackling chain zaps, bright shimmer.
2. **ability_syrup_splat_slow** — S.Y.R.U.P. Sticky: wet splat, sticky descending pitch bend, gluey glups.
3. **ability_plasma_confuse** — TRS Mad Scientist Confused: FM warble with accelerating LFO and sweep.
4. **ability_sniper_headshot_ding** — Ghillie Sniper 5th-shot headshot: metallic bell chime with overtone shimmer.
5. **ability_sea_monster_roar** — Sea Monster summon: pressurized splash and spray, deep growling roar.
6. **ability_ninja_star_whoosh** — Rasta Ninja orbiting star: metallic swish with doppler-like triple whir.
7. **ability_black_cat_swipe** — Lab Girl black cat: synth meow-chirp, then three claw swipes.
8. **ability_demon_summon_boom** — Kryptic demon summon: sub-bass portal thump, dark distorted resonance.
9. **ability_cheese_grease_squelch** — Professor Provolone Greased: slippery slide sweep, wet squelch.
10. **ability_smoke_cloud_poof** — JayDaRasta smoke cloud: low poof thump, airy noise puff.
11. **ability_poison_gas_hiss** — Funky Skunky gas cloud: valve pop, sibilant hiss, bubbling pops.
12. **sfx_dash** — zip-whoosh with light upward energy tail.
13. **sfx_reload** — mag click-out, snap-in, bolt/slide rack.
14. **sfx_boss_phase_sting** — Dr. Schedule phase change: gavel/stamp slam, urgent brassy D-minor sting.

## Layout

\`\`\`
assets/audio_abilities/
  manifest.json          event keys -> files, category, character, durations, peaks, volume, pitchVariance, maps
  README.md
  abilities/*.ogg|*.mp3  11 character cues
  stings/*.ogg|*.mp3     dash, reload, Dr. Schedule phase sting
  wav/*.wav              16-bit WAV masters
  tools/build_abilities.py   synthesis + encoding + peak guard
  tools/verify_abilities.py  verification (+ --write-manifest to refresh measured values)
\`\`\`

\`manifest.json\` also has \`characterAbilityMap\` (character key -> cue key, all 11 playable characters) and
\`combatStingMap\` (\`dash\`, \`reload\`, \`boss_phase\`).

## Phaser 3 example

\`\`\`ts
// preload (paths relative to the served assets root)
const BASE = "assets/audio_abilities/";
fetch(BASE + "manifest.json").then(r => r.json()).then(manifest => {
  this.registry.set("abilityAudio", manifest);
  for (const [key, cue] of Object.entries<any>(manifest.cues)) {
    this.load.audio(key, [BASE + cue.ogg, BASE + cue.mp3]); // ogg first, mp3 fallback
  }
});

// play a cue by key, using manifest volume + small random pitch variance
function playCue(scene: Phaser.Scene, key: string) {
  const cue = scene.registry.get("abilityAudio").cues[key];
  const detune = cue.pitchVariance ? (Math.random() * 2 - 1) * cue.pitchVariance * 1200 : 0;
  scene.sound.play(key, { volume: cue.volume, detune });
}

// character signature ability
playCue(this, manifest.characterAbilityMap[player.characterKey]);
// common stings
playCue(this, manifest.combatStingMap.dash);
playCue(this, manifest.combatStingMap.reload);
playCue(this, manifest.combatStingMap.boss_phase); // Dr. Schedule phase transition
\`\`\`

Rebuild: \`python3 tools/build_abilities.py && python3 tools/verify_abilities.py --write-manifest\`.
Not wired into Lovable; local only.
