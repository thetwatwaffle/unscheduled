// Saved voice chat text as a Word document, for site owners. Built in the owner's own browser from lines the database
// hands only to owners; nothing is stored or sent anywhere else.
import type { CaptionLine } from "./voice-captions";

export const CAPTION_EXPORT_PAGE = 500;
/** A stop for a room that never ends, far above what 30 days of talking can hold. */
export const CAPTION_EXPORT_MAX_PAGES = 200;
export const WORD_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Reads every saved line of a room, a page at a time from the newest back, and returns them oldest first, each once. */
export async function collectCaptionLog(page: (before: string | null) => Promise<CaptionLine[]>): Promise<CaptionLine[]> {
  const seen = new Set<string>();
  const all: CaptionLine[] = [];
  let before: string | null = null;
  for (let turn = 0; turn < CAPTION_EXPORT_MAX_PAGES; turn += 1) {
    const rows = await page(before);
    let oldest: string | null = null;
    for (const row of rows) {
      if (!seen.has(row.id)) { seen.add(row.id); all.push(row); }
      if (oldest === null || row.at < oldest) oldest = row.at;
    }
    if (rows.length < CAPTION_EXPORT_PAGE || oldest === null || oldest === before) break;
    before = oldest;
  }
  return all.sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1);
}

export interface CaptionDay { day: string; lines: { time: string; name: string; text: string }[] }

/** Lines grouped under the day they were said, in the reader's own time zone unless one is given. */
export function captionDays(lines: readonly CaptionLine[], timeZone?: string): CaptionDay[] {
  const zone = timeZone ? { timeZone } : {};
  const dayOf = new Intl.DateTimeFormat("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric", ...zone });
  const timeOf = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", ...zone });
  const days: CaptionDay[] = [];
  for (const line of lines) {
    const at = new Date(line.at);
    if (Number.isNaN(at.getTime())) continue;
    const day = dayOf.format(at);
    let last = days[days.length - 1];
    if (!last || last.day !== day) { last = { day, lines: [] }; days.push(last); }
    last.lines.push({ time: timeOf.format(at), name: line.name, text: line.text });
  }
  return days;
}

/** The same saved text as plain words, for pasting into notes when a device will not save a file. */
export function captionText(label: string, lines: readonly CaptionLine[], timeZone?: string): string {
  const days = captionDays(lines, timeZone).map((day) => [day.day, ...day.lines.map((line) => `${line.time}  ${line.name}: ${line.text}`)].join("\n"));
  return [label, ...days].join("\n\n");
}

/** A file name any device accepts: the room's name without odd characters, and the day it was downloaded. */
export function captionFileName(label: string, on: Date): string {
  const name = label.normalize("NFKD").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "voice-chat";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${name}-${on.getFullYear()}-${pad(on.getMonth() + 1)}-${pad(on.getDate())}.docx`;
}

/** The Word document itself. The Word library is loaded only when an owner asks for a file. */
export async function captionDocument(label: string, lines: readonly CaptionLine[], on: Date): Promise<Blob> {
  const { Document, HeadingLevel, Packer, Paragraph, TextRun } = await import("docx");
  const body = captionDays(lines).flatMap((day) => [
    new Paragraph({ text: day.day, heading: HeadingLevel.HEADING_2, spacing: { before: 320, after: 120 } }),
    ...day.lines.map((line) => new Paragraph({ spacing: { after: 100 }, children: [
      new TextRun({ text: `${line.time}  `, color: "666666", size: 18 }),
      new TextRun({ text: `${line.name}: `, bold: true }),
      new TextRun({ text: line.text }),
    ] })),
  ]);
  const made = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeStyle: "short" }).format(on);
  const doc = new Document({
    creator: "TRS",
    title: `${label} — voice chat text`,
    styles: { default: { document: { run: { font: "Calibri", size: 22 } } } },
    sections: [{ children: [
      new Paragraph({ text: label, heading: HeadingLevel.HEADING_1 }),
      new Paragraph({ spacing: { after: 200 }, children: [new TextRun({ text: `Voice chat text · ${lines.length} ${lines.length === 1 ? "line" : "lines"} · downloaded ${made}`, color: "666666", size: 18 })] }),
      ...(body.length ? body : [new Paragraph({ text: "Nothing was saved in this room." })]),
    ] }],
  });
  const blob = await Packer.toBlob(doc);
  return new Blob([blob], { type: WORD_TYPE });
}
