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

export async function deliverFile(blob: Blob, filename: string): Promise<void> {
  const file = new File([blob], filename, { type: blob.type });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return; } catch (error) { if (error instanceof DOMException && error.name === "AbortError") return; }
  }
  downloadBlob(blob, filename);
}
