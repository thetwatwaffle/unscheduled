// Shop, listing and profile pictures are shrunk in the browser before they are sent, so saving does not wait on a full camera photo.

export const PICTURE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
/** What storage accepts for one picture, after shrinking. */
export const MAX_SAVED_PICTURE_BYTES = 5 * 1024 * 1024;
/** The biggest still picture a member may choose; it is shrunk before it is sent. */
export const MAX_CHOSEN_PICTURE_BYTES = 25 * 1024 * 1024;
/** Pictures already this small go up as they are. */
export const SMALL_ENOUGH_BYTES = 300 * 1024;

const EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

/** Why a chosen picture cannot be used, or null when it can. */
export function pictureProblem(file: { type: string; size: number }): string | null {
  if (!(PICTURE_TYPES as readonly string[]).includes(file.type)) return "Choose a PNG, JPG, WEBP or GIF picture.";
  if (file.type === "image/gif" && file.size > MAX_SAVED_PICTURE_BYTES) return "GIFs must be 5 MB or smaller.";
  if (file.size > MAX_CHOSEN_PICTURE_BYTES) return "Pictures must be 25 MB or smaller.";
  return null;
}

/** GIFs stay untouched so they keep moving; small pictures gain nothing from shrinking. */
export function shouldShrink(file: { type: string; size: number }): boolean {
  return file.type !== "image/gif" && file.size > SMALL_ENOUGH_BYTES;
}

/** Camera photos stay JPG, which every phone can write; the rest become WebP so see-through logos keep their background. */
export function shrunkType(type: string): "image/jpeg" | "image/webp" {
  return type === "image/jpeg" ? "image/jpeg" : "image/webp";
}

/** Keeps the shrunk copy only when it is a known picture kind and really smaller. */
export function smallerPicture<T extends { type: string; size: number }>(original: T, shrunk: T | null): T {
  return shrunk && shrunk.size > 0 && shrunk.size < original.size && EXTENSIONS[shrunk.type] ? shrunk : original;
}

export function pictureExtension(type: string): string {
  return EXTENSIONS[type] ?? "jpg";
}

/** The picture to send: shrunk when that helps, otherwise the one chosen. Throws a readable message when it cannot be used. */
export async function preparePicture(file: File): Promise<{ blob: Blob; type: string; extension: string }> {
  const problem = pictureProblem(file);
  if (problem) throw new Error(problem);
  let blob: Blob = file;
  if (shouldShrink(file)) {
    try {
      const { default: compress } = await import("browser-image-compression");
      // No web worker: the library would fetch its worker script from another site, which the site's security policy forbids.
      const shrunk: Blob = await compress(file, { maxSizeMB: 0.5, maxWidthOrHeight: 1920, fileType: shrunkType(file.type), initialQuality: 0.8, useWebWorker: false });
      blob = smallerPicture<Blob>(file, shrunk);
    } catch { /* a picture the browser cannot redraw goes up as chosen */ }
  }
  if (blob.size > MAX_SAVED_PICTURE_BYTES) throw new Error("That picture is too large to save. Choose one under 5 MB.");
  return { blob, type: blob.type, extension: pictureExtension(blob.type) };
}
