import { useState } from "react";
import { Smile } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useChatFile } from "@/lib/chat-files";
import type { ChatEmoji } from "@/lib/chat-emoji-queries";

/** A custom emoji picture; its name shows as typed until the picture arrives. */
export function ChatEmojiImage({ emoji, className = "inline-block size-[1.375em] align-[-0.3em] object-contain" }: { emoji: Pick<ChatEmoji, "name" | "path">; className?: string }) {
  const address = useChatFile("chat-emojis", emoji.path);
  return address ? <img src={address} alt={`:${emoji.name}:`} title={`:${emoji.name}:`} className={className} /> : <span>:{emoji.name}:</span>;
}

const STANDARD = ["😀", "😂", "🤣", "😊", "😍", "😎", "🤔", "😅", "😭", "😡", "🥳", "😴", "🙏", "👍", "👎", "👏", "💪", "🤝", "👀", "🔥", "💯", "❤️", "💜", "✅", "❌", "⚠️", "🎉", "🧇", "☕", "💀"];

/** Emoji button for the message box: the shared custom list first, then a few everyday ones. */
export function ChatEmojiPicker({ emojis, disabled, onPick }: { emojis: readonly ChatEmoji[]; disabled?: boolean; onPick: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-10 rounded-full text-muted-foreground hover:text-foreground" aria-label="Add an emoji" disabled={disabled}><Smile aria-hidden /></Button></PopoverTrigger>
    <PopoverContent align="start" side="top" className="max-h-80 w-[min(20rem,calc(100vw-1.5rem))] overflow-y-auto p-2" onOpenAutoFocus={(event) => event.preventDefault()}>
      <p className="px-1 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">TRS emoji</p>
      {emojis.length ? <div className="grid grid-cols-6 gap-1">
        {emojis.map((emoji) => <button key={emoji.id} type="button" title={`:${emoji.name}:`} aria-label={`Emoji ${emoji.name}`} onMouseDown={(event) => event.preventDefault()} onClick={() => onPick(`:${emoji.name}: `)}
          className="flex aspect-square items-center justify-center rounded-md text-[0.6rem] leading-none break-all hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary">
          <ChatEmojiImage emoji={emoji} className="size-8 object-contain" />
        </button>)}
      </div> : <p className="px-1 pb-1 text-sm text-muted-foreground">No custom emoji yet.</p>}
      <p className="px-1 pt-3 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Everyday</p>
      <div className="grid grid-cols-6 gap-1">
        {STANDARD.map((emoji) => <button key={emoji} type="button" aria-label={`Emoji ${emoji}`} onMouseDown={(event) => event.preventDefault()} onClick={() => onPick(emoji)}
          className="flex aspect-square items-center justify-center rounded-md text-2xl hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary">{emoji}</button>)}
      </div>
    </PopoverContent>
  </Popover>;
}
