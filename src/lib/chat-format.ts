// Group chat formatting: turns a stored plain-text message into a small tree the chat room draws.
// Messages stay plain text in the database; nothing here produces HTML.

import { MENTION_AT_START } from "./chat-mentions";

export const CHAT_COLORS = ["red", "orange", "yellow", "lime", "green", "teal", "cyan", "blue", "purple", "pink", "white", "gray"] as const;
export type ChatColor = (typeof CHAT_COLORS)[number];
export const RAINBOW_CYCLE: readonly ChatColor[] = ["red", "orange", "yellow", "green", "cyan", "blue", "purple", "pink"];

export type ChatInline =
  | { t: "text"; v: string }
  | { t: "bold" | "italic" | "bolditalic" | "underline"; c: ChatInline[] }
  | { t: "color"; color: ChatColor; c: ChatInline[] }
  | { t: "rainbow"; v: string }
  | { t: "link"; href: string; c: ChatInline[] }
  | { t: "mention"; id: string }
  | { t: "emoji"; name: string };

export type ChatBlock = { t: "p" | "h1" | "h2" | "h3" | "quote1" | "quote2"; c: ChatInline[] };

const MAX_DEPTH = 6;

function isChatColor(value: string): value is ChatColor {
  return (CHAT_COLORS as readonly string[]).includes(value);
}

/** Only ordinary web links are allowed; anything else stays as typed text. */
export function safeChatLink(raw: string): string | null {
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function parseChatInline(source: string, depth = 0): ChatInline[] {
  const out: ChatInline[] = [];
  let text = "";
  const flush = () => {
    if (text) out.push({ t: "text", v: text });
    text = "";
  };
  const inner = (value: string) => (depth >= MAX_DEPTH ? [{ t: "text", v: value } as ChatInline] : parseChatInline(value, depth + 1));

  let i = 0;
  while (i < source.length) {
    const rest = source.slice(i);
    const ch = rest[0];
    let match: RegExpExecArray | null = null;
    let node: ChatInline | null = null;

    if (ch === "!" && (match = /^!([a-z]+)!(.+?)!!/i.exec(rest))) {
      const color = match[1]!.toLowerCase();
      if (isChatColor(color)) node = { t: "color", color, c: inner(match[2]!) };
    } else if (ch === "?" && (match = /^\?rainbow\?(.+?)\?\?/i.exec(rest))) {
      node = { t: "rainbow", v: match[1]! };
    } else if (ch === "*") {
      if ((match = /^\*\*\*(?=\S)(.+?)(?<=\S)\*\*\*/.exec(rest))) node = { t: "bolditalic", c: inner(match[1]!) };
      else if ((match = /^\*\*(?=\S)(.+?)(?<=\S)\*\*/.exec(rest))) node = { t: "bold", c: inner(match[1]!) };
      else if ((match = /^\*(?=[^\s*])(.+?)(?<=[^\s*])\*/.exec(rest))) node = { t: "italic", c: inner(match[1]!) };
    } else if (ch === "_" && (match = /^__(?=\S)(.+?)(?<=\S)__/.exec(rest))) {
      node = { t: "underline", c: inner(match[1]!) };
    } else if (ch === "<" && (match = MENTION_AT_START.exec(rest))) {
      node = { t: "mention", id: match[1]! };
    } else if (ch === ":" && (match = /^:([A-Za-z0-9_]{2,32}):/.exec(rest))) {
      // A custom emoji by name; the room shows the wording as typed when no emoji has that name.
      node = { t: "emoji", name: match[1]! };
    } else if (ch === "[" && (match = /^\[([^\]\n]+)\]\(([^)\s]+)\)/.exec(rest))) {
      const href = safeChatLink(match[2]!);
      if (href) node = { t: "link", href, c: inner(match[1]!) };
    }

    if (node && match) {
      flush();
      out.push(node);
      i += match[0].length;
    } else {
      text += ch;
      i += 1;
    }
  }
  flush();
  return out;
}

export function parseChatBody(body: string): ChatBlock[] {
  return body.split("\n").map((line): ChatBlock => {
    const heading = /^(#{1,3}) +(.+)$/.exec(line);
    if (heading) return { t: `h${heading[1]!.length}` as "h1" | "h2" | "h3", c: parseChatInline(heading[2]!) };
    const quote = /^(>{1,2}) ?(.+)$/.exec(line);
    if (quote && quote[2]![0] !== ">") return { t: quote[1]!.length === 2 ? "quote2" : "quote1", c: parseChatInline(quote[2]!) };
    return { t: "p", c: parseChatInline(line) };
  });
}

function inlineText(nodes: ChatInline[]): string {
  return nodes.map((node) => (node.t === "text" || node.t === "rainbow" ? node.v : node.t === "mention" ? "@member" : node.t === "emoji" ? `:${node.name}:` : inlineText(node.c))).join("");
}

/** One line of bare wording for a reply preview: formatting marks dropped, lines joined, cut to a limit. */
export function chatPlainText(body: string, limit = 140): string {
  const text = parseChatBody(body).map((block) => inlineText(block.c)).join(" ").replace(/\s+/g, " ").trim();
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

/** Colour for each character of rainbow text; spaces keep their place without using up a colour. */
export function rainbowLetters(value: string): { ch: string; color: ChatColor | null }[] {
  let n = 0;
  return Array.from(value).map((ch) => (/\s/.test(ch) ? { ch, color: null } : { ch, color: RAINBOW_CYCLE[n++ % RAINBOW_CYCLE.length]! }));
}
