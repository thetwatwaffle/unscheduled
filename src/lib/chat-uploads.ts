// Rules for pictures and custom emojis in group chat. The database repeats the limits that matter.

export const MAX_CHAT_IMAGES = 10;
export const CHAT_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export const MAX_GIF_BYTES = 8 * 1024 * 1024;
export const MAX_STILL_BYTES = 20 * 1024 * 1024;
/** `<member id>/<file id>.<kind>` inside the private chat-images storage. */
export const CHAT_IMAGE_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|jpg|png|gif)$/;

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

export function imageExtension(type: string): string | null {
  return EXTENSIONS[type] ?? null;
}

/** Why a chosen file cannot be sent, or null when it can. */
export function chatImageProblem(file: { type: string; size: number }): string | null {
  if (!(CHAT_IMAGE_TYPES as readonly string[]).includes(file.type)) return "Only JPG, PNG, WebP and GIF pictures can be sent.";
  if (file.type === "image/gif" && file.size > MAX_GIF_BYTES) return "GIFs must be 8 MB or smaller.";
  if (file.size > MAX_STILL_BYTES) return "Pictures must be 20 MB or smaller.";
  return null;
}

/** Keeps a message at ten pictures: the first ones chosen stay, the rest are left out. */
export function takeChatImages<T>(alreadyAdded: number, chosen: readonly T[]): { accepted: T[]; leftOut: number } {
  const room = Math.max(0, MAX_CHAT_IMAGES - alreadyAdded);
  return { accepted: chosen.slice(0, room), leftOut: Math.max(0, chosen.length - room) };
}

/** How many tiles a message shows; the last tile carries "+N" for the pictures behind it. */
export function chatImageLayout(count: number): { shown: number; extra: number } {
  return count > 4 ? { shown: 4, extra: count - 4 } : { shown: count, extra: 0 };
}

/** GIFs go up untouched so they keep moving; still pictures are shrunk to WebP first, which also drops camera details. */
export async function prepareChatImage(file: File): Promise<{ blob: Blob; type: string; extension: string }> {
  if (file.type === "image/gif") return { blob: file, type: file.type, extension: "gif" };
  const { default: compress } = await import("browser-image-compression");
  // No web worker: the library would fetch its worker script from another site, which the site's security policy forbids.
  const blob = await compress(file, { maxSizeMB: 0.5, maxWidthOrHeight: 1920, fileType: "image/webp", initialQuality: 0.8, useWebWorker: false });
  const extension = imageExtension(blob.type);
  if (!extension || blob.size > MAX_GIF_BYTES) throw new Error("That picture could not be prepared.");
  return { blob, type: blob.type, extension };
}

// Custom emojis

export const MAX_CHAT_EMOJIS = 250;
export const EMOJI_SIZES = [64, 128, 256] as const;
export const EMOJI_TYPES = ["image/png", "image/webp", "image/gif", "image/jpeg"] as const;
export const MAX_EMOJI_BYTES = 1024 * 1024;
export const EMOJI_NAME = /^[A-Za-z0-9_]{2,32}$/;

/** A starting name from the file name: letters, numbers and underscores only. */
export function emojiNameFromFile(fileName: string): string {
  const name = fileName.replace(/\.[^.]*$/, "").replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32);
  return name.length >= 2 ? name : "emoji";
}

/** What a typed name becomes: phone keyboards leave a space after a word, and spaces between words turn into underscores. */
export function tidyEmojiName(typed: string): string {
  return typed.trim().replace(/\s+/g, "_");
}

/**
 * A file already at an allowed size goes up as it is. Other still pictures are redrawn at 128×128;
 * a GIF cannot be redrawn without losing its animation, so it must already fit.
 */
export function emojiPlan(file: { type: string; width: number; height: number }): "keep" | "resize" | "reject" {
  const sized = file.width === file.height && (EMOJI_SIZES as readonly number[]).includes(file.width);
  if (file.type === "image/gif") return sized ? "keep" : "reject";
  return sized && file.type !== "image/jpeg" ? "keep" : "resize";
}

export async function prepareEmojiFile(file: File): Promise<{ blob: Blob; type: string; extension: string }> {
  if (!(EMOJI_TYPES as readonly string[]).includes(file.type)) throw new Error("Use a PNG, WebP, GIF or JPG picture.");
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) throw new Error("That picture could not be read.");
  const plan = emojiPlan({ type: file.type, width: picture.width, height: picture.height });
  if (plan === "reject") { picture.close(); throw new Error("Animated emojis must be exactly 64×64, 128×128 or 256×256."); }
  let blob: Blob = file;
  if (plan === "resize") {
    const canvas = document.createElement("canvas");
    canvas.width = 128; canvas.height = 128;
    const scale = Math.min(128 / picture.width, 128 / picture.height);
    const w = picture.width * scale, h = picture.height * scale;
    canvas.getContext("2d")?.drawImage(picture, (128 - w) / 2, (128 - h) / 2, w, h);
    const drawn = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
    if (!drawn) { picture.close(); throw new Error("That picture could not be prepared."); }
    blob = drawn;
  }
  picture.close();
  const extension = imageExtension(blob.type);
  if (!extension || extension === "jpg") throw new Error("That picture could not be prepared.");
  if (blob.size > MAX_EMOJI_BYTES) throw new Error("Emoji files must be 1 MB or smaller.");
  return { blob, type: blob.type, extension };
}
