// Keep only critical PNG chunks: canvas redraw and this server pass remove EXIF/text metadata.
export function stripPngMetadata(bytes: Uint8Array): Uint8Array {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!signature.every((value, i) => bytes[i] === value) || bytes.length > 1048576) throw new Error("Screenshots must be valid PNG images under 1 MB after processing.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pieces = [bytes.slice(0, 8)];
  let offset = 8; let header = false; let image = false; let ended = false;
  while (offset + 12 <= bytes.length) {
    const size = view.getUint32(offset); const end = offset + 12 + size;
    if (end > bytes.length) throw new Error("Invalid screenshot.");
    const type = String.fromCharCode(...bytes.slice(offset + 4, offset + 8));
    if (!header && (type !== "IHDR" || size !== 13)) throw new Error("Invalid screenshot.");
    if (type === "IHDR") {
      if (header || view.getUint32(offset + 8) > 1600 || view.getUint32(offset + 12) > 1600 || !view.getUint32(offset + 8) || !view.getUint32(offset + 12)) throw new Error("Invalid screenshot dimensions.");
      header = true;
    }
    if (["IHDR", "PLTE", "IDAT", "IEND"].includes(type)) pieces.push(bytes.slice(offset, end));
    else if (type[0] === type[0]?.toUpperCase()) throw new Error("Unsupported screenshot format.");
    if (type === "IDAT") image = true;
    offset = end;
    if (type === "IEND") { ended = true; break; }
  }
  if (!header || !image || !ended || offset !== bytes.length) throw new Error("Invalid screenshot.");
  const output = new Uint8Array(pieces.reduce((total, p) => total + p.length, 0));
  let position = 0;
  for (const piece of pieces) { output.set(piece, position); position += piece.length; }
  return output;
}

export async function prepareVendorEvidence(file: File): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 10485760) throw new Error("Choose PNG, JPEG, or WebP screenshots no larger than 10 MB each.");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image processing is unavailable.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let encoded = canvas.toDataURL("image/png").split(",")[1] ?? "";
    while (encoded.length > 1398104 && canvas.width > 400) {
      const next = document.createElement("canvas"); next.width = Math.round(canvas.width * 0.8); next.height = Math.round(canvas.height * 0.8);
      next.getContext("2d")?.drawImage(canvas, 0, 0, next.width, next.height);
      canvas.width = next.width; canvas.height = next.height; context.drawImage(next, 0, 0);
      encoded = canvas.toDataURL("image/png").split(",")[1] ?? "";
    }
    if (!encoded || encoded.length > 1398104) throw new Error("This screenshot is too large. Crop it and try again.");
    return encoded;
  } finally { bitmap.close(); }
}