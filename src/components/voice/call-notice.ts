/**
 * Puts a running voice call in an Android phone's notification bar, the way a music player sits there, so the
 * phone treats the browser as busy and is less likely to freeze it when the member switches apps.
 * Android only shows that notice for a sound file that is really playing; the call's own sound does not count.
 * So while a call is connected, and only then, a few seconds of digital silence made here loop in the page.
 * Owner asked for this on 29 Dec 2026 after calls dropped 5 to 10 seconds after minimizing Brave.
 */
const QUIET_SECONDS = 6;
const QUIET_RATE = 8000;

/** Only Android needs the notice: iPhones keep a call going without it, and computers do not freeze the page. */
export function callNoticeWanted(userAgent: string) { return /Android/i.test(userAgent); }

/** A short WAV file holding nothing but silence. Android ignores sounds shorter than five seconds. */
export function quietSound(): Uint8Array<ArrayBuffer> {
  const samples = QUIET_SECONDS * QUIET_RATE;
  const bytes = new Uint8Array(new ArrayBuffer(44 + samples));
  const view = new DataView(bytes.buffer);
  const text = (at: number, word: string) => { for (let i = 0; i < word.length; i += 1) bytes[at + i] = word.charCodeAt(i); };
  text(0, "RIFF"); view.setUint32(4, 36 + samples, true); text(8, "WAVE");
  text(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, QUIET_RATE, true); view.setUint32(28, QUIET_RATE, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  text(36, "data"); view.setUint32(40, samples, true);
  bytes.fill(128, 44); // 8-bit sound rests at 128
  return bytes;
}

export type CallNoticeControls = { toggleMute: () => void; hangUp: () => void };

export class CallNotice {
  private el: HTMLAudioElement | null = null;
  private address: string | null = null;

  /** Call once the voice call is connected. Does nothing where the notice is not needed or not possible. */
  start(muted: boolean, controls: CallNoticeControls) {
    this.stop();
    if (typeof navigator === "undefined" || !("mediaSession" in navigator) || !callNoticeWanted(navigator.userAgent)) return;
    this.address = URL.createObjectURL(new Blob([quietSound()], { type: "audio/wav" }));
    const el = new Audio(this.address);
    el.loop = true;
    this.el = el;
    void el.play().catch(() => undefined);
    // The notice's pause button is the only one every phone shows, so it works the microphone.
    // The quiet sound itself must never pause, or the phone takes the notice away.
    const handle = (action: MediaSessionAction, run: () => void) => {
      try { navigator.mediaSession.setActionHandler(action, run); } catch { /* this browser has no such button */ }
    };
    handle("play", controls.toggleMute);
    handle("pause", controls.toggleMute);
    handle("stop", controls.hangUp);
    handle("hangup" as MediaSessionAction, controls.hangUp);
    handle("togglemicrophone" as MediaSessionAction, controls.toggleMute);
    this.update(muted);
  }

  /** Keeps the notice's wording in step with the microphone. */
  update(muted: boolean) {
    if (!this.el) return;
    // Nothing here names TRS or the channel: the notice can show on a locked screen.
    navigator.mediaSession.metadata = new MediaMetadata({ title: "Voice chat", artist: muted ? "Microphone muted" : "Microphone on" });
    navigator.mediaSession.playbackState = "playing";
    try { void navigator.mediaSession.setMicrophoneActive?.(!muted); } catch { /* optional */ }
  }

  /** Another app (a phone call, a video) can stop the quiet sound; start it again when the page is back. */
  wake() {
    if (this.el?.paused) void this.el.play().catch(() => undefined);
  }

  stop() {
    if (!this.el) return;
    this.el.pause();
    this.el.removeAttribute("src");
    this.el = null;
    if (this.address) URL.revokeObjectURL(this.address);
    this.address = null;
    for (const action of ["play", "pause", "stop", "hangup", "togglemicrophone"]) {
      try { navigator.mediaSession.setActionHandler(action as MediaSessionAction, null); } catch { /* never set */ }
    }
    navigator.mediaSession.metadata = null;
    navigator.mediaSession.playbackState = "none";
  }
}
