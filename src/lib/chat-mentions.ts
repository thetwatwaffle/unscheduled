// Group chat @mentions. A sent message stores each tag as <@member-id>, so a tag keeps pointing at the
// same member after a rename; the typing box and previews show it as @Display Name instead.

const ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export const MENTION_AT_START = new RegExp(`^<@(${ID})>`);
const MENTION_ANYWHERE = new RegExp(`<@(${ID})>`, "g");

type Named = { user_id: string; display_name: string };

/** The @name being typed just before the caret, if any. Needs a space or line start before the @. */
export function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const match = /(?:^|\s)@([^@\n]{0,30})$/.exec(before);
  if (!match) return null;
  const query = match[1] ?? "";
  return { start: before.length - query.length - 1, query };
}

/** Members whose name fits what was typed: names starting with it first, then names containing it. */
export function mentionMatches<T extends Named>(query: string, members: readonly T[], limit = 6): T[] {
  const q = query.toLowerCase();
  const starts: T[] = [];
  const contains: T[] = [];
  for (const member of members) {
    const name = member.display_name.toLowerCase();
    if (name.startsWith(q)) starts.push(member);
    else if (q && name.includes(q)) contains.push(member);
  }
  return [...starts, ...contains].slice(0, limit);
}

/** Swaps the half-typed @name for the chosen member and says where the caret goes next. */
export function applyMention(text: string, start: number, caret: number, name: string): { text: string; caret: number } {
  const inserted = `@${name} `;
  return { text: text.slice(0, start) + inserted + text.slice(caret), caret: start + inserted.length };
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Before sending: every @Display Name of a real member becomes that member's stored tag. */
export function encodeMentions(text: string, members: readonly Named[]): string {
  if (!text.includes("@")) return text;
  const named = members.filter((m) => m.display_name && text.includes(`@${m.display_name}`))
    .sort((a, b) => b.display_name.length - a.display_name.length);
  let out = text;
  for (const member of named) {
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}<])@${escapeRegExp(member.display_name)}(?![\\p{L}\\p{N}])`, "gu"), `<@${member.user_id}>`);
  }
  return out;
}

/** For the typing box and one-line previews: stored tags back to @Display Name. Unknown members stay as stored. */
export function decodeMentions(body: string, nameOf: (id: string) => string | undefined): string {
  return body.replace(MENTION_ANYWHERE, (token, id: string) => {
    const name = nameOf(id);
    return name ? `@${name}` : token;
  });
}

export function mentionsMember(body: string, memberId: string): boolean {
  return !!memberId && body.includes(`<@${memberId}>`);
}
