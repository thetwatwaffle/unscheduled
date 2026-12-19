/**
 * Waffle Dash's pictures and recorded voices are private: they sit in members-only storage (the
 * "game-assets" area, under waffle-dash/) and the page asks for short-lived addresses after sign-in.
 * Game code names a file and resolves it here. DOM-free on purpose.
 */

/** Every Waffle Dash file in private storage. Add a file here when you upload one. */
export const WAFFLE_DASH_FILES = [
  "waffle-scientist-atlas.png",
  "crusader_strip_7f.png",
  "kryptic-sprite-test.png",
  "classic-waffle-outfit-xmas.png",
  "classic-waffle-outfit-halloween.png",
  "classic-waffle-outfit-july-4th.png",
  "classic-waffle-outfit-custom-1.png",
  "classic-waffle-outfit-custom-2.png",
  "crusader-outfit-xmas.png",
  "crusader-outfit-halloween.png",
  "crusader-outfit-july-4th.png",
  "crusader-outfit-custom-1.png",
  "crusader-outfit-custom-2.png",
  "the-twat-waffler.mp3",
  "nymphmare.mp3",
  "professor-provolone.mp3",
  "jay-da-rasta.mp3",
  "thinklikeh20.mp3",
  "kryptic.mp3",
  "pseyesjay.mp3",
  "derpa-cheef.mp3",
  "funky-skunky.mp3",
  "joe-b.mp3",
  "syrup.mp3",
  "trom.mp3",
  "human_the_alien_voice.mp3",
  "teejmo_voice.mp3",
  "crusader_voice.mp3",
  "waffle-santa.mp3",
] as const;

export type WaffleDashFile = (typeof WAFFLE_DASH_FILES)[number];

let addresses: ReadonlyMap<string, string> = new Map();
let unavailable = false;
const listeners = new Set<() => void>();

function announce() {
  for (const listener of listeners) listener();
}

/** Called by the page once the signed-in member's addresses have arrived (and again when they are renewed). */
export function setWaffleAssetUrls(next: ReadonlyMap<string, string>): void {
  addresses = next;
  unavailable = false;
  announce();
}

/** Called by the page when the addresses could not be fetched, so drawn fallbacks take over instead of a blank runner. */
export function markWaffleAssetsUnavailable(): void {
  addresses = new Map();
  unavailable = true;
  announce();
}

export function waffleAssetsUnavailable(): boolean {
  return unavailable;
}

/** The private address of a file, or "" while the member has none for it. */
export function waffleAssetUrl(file: WaffleDashFile): string {
  return addresses.get(file) ?? "";
}

/** Runs whenever the addresses arrive, are renewed or become unavailable. */
export function onWaffleAssetUrls(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
