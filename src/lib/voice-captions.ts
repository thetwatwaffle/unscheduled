// Live captions for voice rooms: what the site asks the captioning service (Gladia) for, and how its answers are read. Browser-safe; no keys here.

/** The one address a member's browser may send its voice to for captioning: the United States region of the captioning service, where the site's account lives. */
export const CAPTION_WS_ORIGIN = "wss://us.api.gladia.io";
/** Saved lines are kept this long, then removed (owner's choice). The database enforces it. */
export const CAPTION_DAYS = 30;
export const CAPTION_MAX_CHARS = 600;
/** How many of the latest lines stay on screen. */
export const CAPTION_LINES_SHOWN = 6;
/** What everyone in the room is told while captions are on. */
export const CAPTION_NOTICE = `Captions are on. What everyone says here is turned into text by an outside service (Gladia) and saved for the site owners for ${CAPTION_DAYS} days.`;

/** Whether captions are on in a room, and whether I may switch them. The site decides both (owners only switch). */
export interface CaptionState { on: boolean; canSwitch: boolean }
export const CAPTIONS_OFF: CaptionState = { on: false, canSwitch: false };

export interface CaptionLine { id: string; name: string; text: string; at: string }

/** Where captions come from. `open` starts a captioning session for my own voice and returns the address to send it to. */
export interface VoiceCaptionSource {
  load: () => Promise<CaptionState>;
  set: (on: boolean) => Promise<CaptionState>;
  open: (sampleRate: number) => Promise<string | null>;
  save: (text: string) => Promise<void>;
  log: () => Promise<CaptionLine[]>;
  /** Every saved line of the room, for the owner's download. */
  wholeLog: () => Promise<CaptionLine[]>;
  /** Removes every saved line of the room for good. Owners only; the database refuses everyone else. */
  clearLog: () => Promise<void>;
}

/** The site's answer, read defensively. */
export function readCaptionState(answer: unknown): CaptionState {
  if (typeof answer !== "object" || answer === null) return CAPTIONS_OFF;
  const row = answer as Record<string, unknown>;
  return { on: row["on"] === true, canSwitch: row["can_switch"] === true };
}

const SAMPLE_RATES = [8000, 16000, 32000, 44100, 48000] as const;
/** The captioning service takes only these sound rates; anything else cannot be captioned from this browser. */
export const captionSampleRate = (rate: number): number | null => (SAMPLE_RATES as readonly number[]).includes(rate) ? rate : null;

/** One member's captioning session: plain 16-bit sound in, finished sentences back, plus receipts for the sound already turned into text. */
export function captionSessionRequest(sampleRate: number, room: string) {
  return {
    encoding: "wav/pcm" as const,
    bit_depth: 16,
    sample_rate: sampleRate,
    channels: 1,
    language_config: { languages: ["en"] },
    messages_config: { receive_partial_transcripts: false, receive_final_transcripts: true, receive_speech_events: false, receive_acknowledgments: true, receive_lifecycle_events: false },
    custom_metadata: { room },
  };
}

/** The address to send sound to, accepted only when it is the captioning service's own secure address. */
export function readCaptionSessionUrl(answer: unknown): string | null {
  if (typeof answer !== "object" || answer === null) return null;
  const url = (answer as Record<string, unknown>)["url"];
  if (typeof url !== "string") return null;
  try { return new URL(url).origin === CAPTION_WS_ORIGIN.replace("wss://", "https://") || url.startsWith(`${CAPTION_WS_ORIGIN}/`) ? url : null; } catch { return null; }
}

/** Tidies one caption: single spaces, trimmed, cut to the saved length. Empty when nothing was said. */
export const cleanCaption = (text: unknown): string => typeof text === "string" ? text.replace(/\s+/g, " ").trim().slice(0, CAPTION_MAX_CHARS) : "";

/** The finished sentence in one message from the captioning service, or "" for anything else. */
export function readCaptionText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  try {
    const message: unknown = JSON.parse(raw);
    if (typeof message !== "object" || message === null) return "";
    const m = message as Record<string, unknown>;
    if (m["type"] !== "transcript" || typeof m["data"] !== "object" || m["data"] === null) return "";
    const data = m["data"] as Record<string, unknown>;
    if (data["is_final"] !== true || typeof data["utterance"] !== "object" || data["utterance"] === null) return "";
    return cleanCaption((data["utterance"] as Record<string, unknown>)["text"]);
  } catch { return ""; }
}

/** Browser sound (-1 to 1) as the 16-bit numbers the captioning service takes. */
export function toPcm16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

/** How much unconfirmed sound is kept for resending after a dropped connection. */
export const CAPTION_BACKLOG_SECONDS = 60;
/** The captioning service keeps a dropped session open this long; after that a new one is started. */
export const CAPTION_RESUME_MS = 4.5 * 60_000;

/** How many bytes of sound the captioning service has turned into text so far in this session, or null for any other message. */
export function readCaptionAck(raw: unknown): number | null {
  if (typeof raw !== "string") return null;
  try {
    const message: unknown = JSON.parse(raw);
    if (typeof message !== "object" || message === null) return null;
    const m = message as Record<string, unknown>;
    if (m["type"] !== "audio_chunk" || m["acknowledged"] !== true || typeof m["data"] !== "object" || m["data"] === null) return null;
    const range = (m["data"] as Record<string, unknown>)["byte_range"];
    const end: unknown = Array.isArray(range) ? range[1] : null;
    return typeof end === "number" && Number.isInteger(end) && end >= 0 ? end : null;
  } catch { return null; }
}

/**
 * The sound sent in one captioning session that the service has not confirmed yet. After a dropped connection
 * it is sent again from the confirmed point, so no words go missing and none are captioned twice.
 */
export class CaptionBacklog {
  private chunks: ArrayBuffer[] = [];
  /** Where the first kept block sits, counted in bytes from the start of the session. */
  private start = 0;
  private confirmed = 0;
  private size = 0;
  /** Sound had to be thrown away, so this session cannot be picked up without a hole; a new one is needed. */
  lost = false;

  constructor(private readonly maxBytes: number) {}

  add(bytes: ArrayBuffer) {
    this.chunks.push(bytes);
    this.size += bytes.byteLength;
    while (this.size > this.maxBytes && this.chunks.length > 1) {
      const old = this.chunks.shift();
      if (!old) break;
      this.start += old.byteLength;
      this.size -= old.byteLength;
      this.lost = true;
    }
  }

  confirm(upTo: number) {
    if (upTo <= this.confirmed) return;
    this.confirmed = upTo;
    for (let first = this.chunks[0]; first && this.start + first.byteLength <= upTo; first = this.chunks[0]) {
      this.chunks.shift();
      this.start += first.byteLength;
      this.size -= first.byteLength;
    }
  }

  /** Everything still to send again, beginning exactly where the service's last receipt ended. */
  pending(): ArrayBuffer[] {
    const [first, ...rest] = this.chunks;
    if (!first) return [];
    const skip = Math.max(0, this.confirmed - this.start);
    return skip === 0 ? [first, ...rest] : [first.slice(skip - (skip % 2)), ...rest];
  }

  /** The kept sound becomes the beginning of a new session. */
  restart() { this.start = 0; this.confirmed = 0; this.lost = false; }
  clear() { this.chunks = []; this.size = 0; this.restart(); }
  get bytes() { return this.size; }
}
