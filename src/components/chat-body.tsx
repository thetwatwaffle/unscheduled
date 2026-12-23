import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChatEmojiImage } from "@/components/chat-emoji";
import type { ChatEmoji } from "@/lib/chat-emoji-queries";
import { parseChatBody, rainbowLetters, type ChatBlock, type ChatInline } from "@/lib/chat-format";

type NameOf = (id: string) => string | undefined;
type Emojis = ReadonlyMap<string, ChatEmoji>;

function inline(nodes: ChatInline[], nameOf: NameOf | undefined, emojis?: Emojis): ReactNode {
  return nodes.map((node, index) => {
    switch (node.t) {
      case "text": return node.v;
      case "bold": return <strong key={index} className="font-bold">{inline(node.c, nameOf, emojis)}</strong>;
      case "italic": return <em key={index}>{inline(node.c, nameOf, emojis)}</em>;
      case "bolditalic": return <strong key={index} className="font-bold italic">{inline(node.c, nameOf, emojis)}</strong>;
      case "underline": return <span key={index} className="underline underline-offset-2">{inline(node.c, nameOf, emojis)}</span>;
      case "color": return <span key={index} className={`chat-c-${node.color}`}>{inline(node.c, nameOf, emojis)}</span>;
      case "rainbow": return <span key={index}>{rainbowLetters(node.v).map((letter, at) => letter.color ? <span key={at} className={`chat-c-${letter.color}`}>{letter.ch}</span> : letter.ch)}</span>;
      case "mention": {
        const name = nameOf?.(node.id);
        return name
          ? <Link key={index} to="/members/$userId" params={{ userId: node.id }} className="chat-mention">@{name}</Link>
          : <span key={index} className="chat-mention">@Unknown member</span>;
      }
      case "emoji": {
        const emoji = emojis?.get(node.name);
        return emoji ? <ChatEmojiImage key={index} emoji={emoji} /> : `:${node.name}:`;
      }
      case "link": return <a key={index} href={node.href} title={node.href} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline underline-offset-2">{inline(node.c, nameOf, emojis)}</a>;
    }
  });
}

const blockClass: Record<ChatBlock["t"], string> = {
  p: "min-h-[1.375em]",
  h1: "text-[1.5em] leading-[1.33] font-bold",
  h2: "text-[1.25em] leading-[1.4] font-bold",
  h3: "text-[1.125em] leading-[1.33] font-semibold",
  quote1: "chat-quote",
  quote2: "chat-quote chat-quote-2",
};

/** A chat message with TRS formatting applied. The stored message is plain text. */
export function ChatBody({ body, nameOf, emojis }: { body: string; nameOf?: NameOf; emojis?: Emojis }) {
  return <div className="text-[1em] leading-[1.375] break-words whitespace-pre-wrap">
    {parseChatBody(body).map((block, index) => <div key={index} className={blockClass[block.t]}>{inline(block.c, nameOf, emojis)}</div>)}
  </div>;
}
