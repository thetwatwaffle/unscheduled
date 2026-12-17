NOTE (Nori): only .ogg and .mp3 were shipped (no wav). The Dr. Schedule voice clips were NOT included, so the boss has no voice lines for now.

# PROJECT: UNSCHEDULED — Music & jingle pack

Local, game-ready chiptune/arcade background music and jingles for Phaser 3. Every track is synthesized locally by \`tools/build_music.py\` (numpy/scipy), so no credits are used. Each track comes as **.ogg** (Vorbis q4, primary for web) and **.mp3** (128 kbps CBR fallback), both **44.1 kHz mono**. Decoded peaks are all **<= -1.0 dBFS**. \`manifest.json\` maps track keys to files.

## Tracks
| Key | Files | BPM | Bars | Loop | .ogg duration | .mp3 duration | Volume | Context |
|---|---|---|---|---|---|---|---|---|
| bgm_title | bgm/bgm_title | 120 | 16 | yes | 32.000 s | 32.026 s | 0.50 | Title / character select: funky cartoon-arcade swagger, bouncy bass, synth-brass hook |
| bgm_city | bgm/bgm_city | 132 | 20 | yes | 36.364 s | 36.415 s | 0.50 | City Alley & Warehouse: driving 8th bass, crisp hats, gritty lead, neon stabs |
| bgm_swamp | bgm/bgm_swamp | 112 | 16 | yes | 34.286 s | 34.325 s | 0.50 | Swamp Kratom Farm: syncopated funk bass, marimba/woodblock plucks, bluesy-minor lead |
| bgm_office | bgm/bgm_office | 126 | 16 | yes | 30.476 s | 30.511 s | 0.50 | Federal Office: typewriter/tick percussion, jazzy minor bass, FM espionage lead |
| bgm_boss | bgm/bgm_boss | 150 | 24 | yes | 38.400 s | 38.426 s | 0.50 | Dr. Schedule boss battle: double-time drums, minor arpeggios, aggressive lead, bridge |
| jingle_victory | jingles/jingle_victory | 140 | – | no | 4.825 s | 4.859 s | 0.70 | Victory fanfare, ringing final chord fading to silence |
| jingle_gameover | jingles/jingle_gameover | 120 | – | no | 4.111 s | 4.153 s | 0.70 | Comical-dramatic descending defeat cadence, resolves to silence |

Note: bgm_office is 30.48 s, a little under the ~32 s target, because the brief fixed it at 16 bars at 126 BPM.

\`biomeMap\` in the manifest: title, character_select → bgm_title; city → bgm_city; swamp → bgm_swamp; office → bgm_office; boss, dr_schedule → bgm_boss; victory → jingle_victory; gameover → jingle_gameover.

## Loop notes
- Loops are bar-aligned, and the length is exactly bars × 4 beats. Instrument releases, delay repeats and reverb tails that run past the end are wrapped back onto the start of the loop (modulo loop length). The master high-pass is applied circularly, and drum hits start from zero. So going from the end back to the start is sample-continuous, with no click or cutoff.
- **Use the .ogg files for looping in Phaser 3.** MP3 adds encoder delay and padding frames (about 25–50 ms), so an MP3 loop has a small gap or silence at the loop point. The .mp3 durations above are slightly longer than the .ogg ones for that reason. Keep .mp3 as a fallback only.
- Jingles do not loop. They start from zero and fade smoothly to zero at the end.

## Synthesis
\`tools/build_music.py\` writes the WAV masters to \`wav/\`. \`tools/encode_music.py\` encodes .ogg/.mp3 and runs a peak guard: if a decoded peak is above -1.0 dBFS, it re-encodes from the WAV with a gain cut. \`tools/write_manifest.py\` regenerates \`manifest.json\` with measured durations and peaks.

Synth palette: band-limited additive pulse (with PWM), saw and triangle oscillators, FM leads and bells, FM marimba, soft detuned saw pads, filtered stabs, and synthesized kick, snare, clap, hats, toms, woodblock, rim, shaker, typewriter, tick and bubble percussion. Effects are a dotted-8th feedback delay and a Schroeder reverb, both mono-safe.

## Phaser 3 example
\`\`\`ts
// PreloadScene
preload() {
  const base = 'assets/audio_music/';
  for (const k of ['bgm_title', 'bgm_city', 'bgm_swamp', 'bgm_office', 'bgm_boss']) {
    this.load.audio(k, [\`\${base}bgm/\${k}.ogg\`, \`\${base}bgm/\${k}.mp3\`]);
  }
  for (const k of ['jingle_victory', 'jingle_gameover']) {
    this.load.audio(k, [\`\${base}jingles/\${k}.ogg\`, \`\${base}jingles/\${k}.mp3\`]);
  }
}

// Anywhere: crossfade between BGM tracks
let currentBgm: Phaser.Sound.BaseSound | null = null;
const BIOME_MAP: Record<string, string> = {
  title: 'bgm_title', character_select: 'bgm_title', city: 'bgm_city', swamp: 'bgm_swamp',
  office: 'bgm_office', boss: 'bgm_boss', dr_schedule: 'bgm_boss',
};

function playBgm(scene: Phaser.Scene, context: string, fadeMs = 800) {
  const key = BIOME_MAP[context];
  if (currentBgm && (currentBgm as any).key === key && currentBgm.isPlaying) return;
  const next = scene.sound.add(key, { loop: true, volume: 0 });
  next.play();
  scene.tweens.add({ targets: next, volume: 0.5, duration: fadeMs });
  if (currentBgm) {
    const old = currentBgm;
    scene.tweens.add({ targets: old, volume: 0, duration: fadeMs, onComplete: () => old.destroy() });
  }
  currentBgm = next;
}

function playJingle(scene: Phaser.Scene, key: 'jingle_victory' | 'jingle_gameover') {
  if (currentBgm) {
    const old = currentBgm;
    scene.tweens.add({ targets: old, volume: 0, duration: 400, onComplete: () => old.destroy() });
    currentBgm = null;
  }
  scene.sound.play(key, { volume: 0.7 });
}
\`\`\`
