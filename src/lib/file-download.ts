// Hands a file made in the browser to the person: the share sheet on phones (which offers "Save to Files"), a normal download elsewhere.
// Call it straight from a click on an already-prepared file; browsers refuse a download that starts long after the tap.

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** What became of a file: handed to the share sheet, share sheet closed by the person, or a download asked of the browser (which never says whether it saved). */
export type Delivery = "shared" | "cancelled" | "asked";

export async function deliverFile(blob: Blob, filename: string): Promise<Delivery> {
  const file = new File([blob], filename, { type: blob.type });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return "shared"; } catch (error) { if (error instanceof DOMException && error.name === "AbortError") return "cancelled"; }
  }
  downloadBlob(blob, filename);
  return "asked";
}

/** Copies text for pasting elsewhere; works where a file cannot be saved (some phone apps and embedded previews). True when it was copied. */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through to the older way */ }
  const box = document.createElement("textarea");
  box.value = text;
  box.setAttribute("readonly", "");
  box.style.position = "fixed";
  box.style.opacity = "0";
  document.body.appendChild(box);
  box.select();
  let copied = false;
  try { copied = document.execCommand("copy"); } catch { copied = false; }
  box.remove();
  return copied;
}
