import type { ReactNode } from "react";
import { parseChatBody, rainbowLetters, type ChatBlock, type ChatInline } from "@/lib/chat-format";

function inline(nodes: ChatInline[]): ReactNode {
  return nodes.map((node, index) => {
    switch (node.t) {
      case "text": return node.v;
      case "bold": return <strong key={index} className="font-bold">{inline(node.c)}</strong>;
      case "italic": return <em key={index}>{inline(node.c)}</em>;
      case "bolditalic": return <strong key={index} className="font-bold italic">{inline(node.c)}</strong>;
      case "underline": return <span key={index} className="underline underline-offset-2">{inline(node.c)}</span>;
      case "color": return <span key={index} className={`chat-c-${node.color}`}>{inline(node.c)}</span>;
      case "rainbow": return <span key={index}>{rainbowLetters(node.v).map((letter, at) => letter.color ? <span key={at} className={`chat-c-${letter.color}`}>{letter.ch}</span> : letter.ch)}</span>;
      case "link": return <a key={index} href={node.href} title={node.href} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline underline-offset-2">{inline(node.c)}</a>;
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
export function ChatBody({ body }: { body: string }) {
  return <div className="text-[1em] leading-[1.375] break-words whitespace-pre-wrap">
    {parseChatBody(body).map((block, index) => <div key={index} className={blockClass[block.t]}>{inline(block.c)}</div>)}
  </div>;
}
