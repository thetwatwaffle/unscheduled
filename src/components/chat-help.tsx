import { useState } from "react";
import { CircleHelp, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { ChatBody } from "@/components/chat-body";
import { CHAT_COLORS } from "@/lib/chat-format";
import { CHAT_FONT_SIZES, chatFontSize, type ChatPrefs } from "@/lib/chat-prefs";

export const CHAT_FORMAT_EXAMPLES: readonly { label: string; code: string; starred?: true }[] = [
  { label: "Color", code: "!blue!text!!", starred: true },
  { label: "Rainbow", code: "?rainbow?text??" },
  { label: "Bold", code: "**bold**" },
  { label: "Italic", code: "*italic*" },
  { label: "Bold + italic", code: "***bold+italic***" },
  { label: "Underline", code: "__underline__" },
  { label: "Link", code: "[text](example.com)" },
  { label: "Header", code: "# Header" },
  { label: "Header 2", code: "## Header 2" },
  { label: "Header 3", code: "### Header 3" },
  { label: "Greentext", code: "> Greentext" },
  { label: "Greentext 2", code: ">> Greentext 2" },
];

/** The "?" button in a room's header: formatting commands plus this device's chat settings. */
export function ChatHelp({ prefs, onChange }: { prefs: ChatPrefs; onChange: (change: Partial<ChatPrefs>) => void }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button variant="ghost" size="icon" className="ml-auto shrink-0" aria-label="Chat help and settings" onClick={() => setOpen(true)}><CircleHelp aria-hidden /></Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Chat help</DialogTitle>
          <DialogDescription>Settings are remembered on this device.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <label className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <span className="min-w-0">
              <span className="block text-sm font-semibold">Enter sends the message</span>
              <span className="block text-xs text-muted-foreground">{prefs.enterSends ? "Shift+Enter starts a new line." : "Enter starts a new line. Use the send button."}</span>
            </span>
            <Switch checked={prefs.enterSends} onCheckedChange={(enterSends) => onChange({ enterSends })} />
          </label>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <span className="min-w-0">
              <span className="block text-sm font-semibold">Text size</span>
              <span className="block text-xs text-muted-foreground" aria-live="polite">{chatFontSize(prefs.fontStep)} px</span>
            </span>
            <span className="flex gap-2">
              <Button variant="outline" size="icon" aria-label="Decrease text size" disabled={prefs.fontStep <= 0} onClick={() => onChange({ fontStep: prefs.fontStep - 1 })}><Minus aria-hidden /></Button>
              <Button variant="outline" size="icon" aria-label="Increase text size" disabled={prefs.fontStep >= CHAT_FONT_SIZES.length - 1} onClick={() => onChange({ fontStep: prefs.fontStep + 1 })}><Plus aria-hidden /></Button>
            </span>
          </div>
        </div>
        <div className="border-t border-border pt-3">
          <h2 className="mb-1 text-sm font-semibold">Mentioning</h2>
          <p className="mb-3 text-xs text-muted-foreground">Type @ and start a member's name, then pick them from the list. Their name becomes a link to their profile, and they get a notification if they turned notifications on.</p>
          <h2 className="mb-1 text-sm font-semibold">Replying</h2>
          <p className="mb-3 text-xs text-muted-foreground">Press and hold a message (right-click on a computer), then choose Reply.</p>
          <h2 className="mb-1 text-sm font-semibold">Editing</h2>
          <p className="mb-3 text-xs text-muted-foreground">Tap the pencil beside a message you sent, or press and hold it and choose Edit. Edited messages are marked (edited).</p>
          <h2 className="mb-2 text-sm font-semibold">Formatting</h2>
          <ul className="grid gap-2">
            {CHAT_FORMAT_EXAMPLES.map((example) => <li key={example.code} className="relative grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-3">
              {example.starred ? <span className="absolute top-1/2 -left-4 -translate-y-1/2 text-lg leading-none font-bold text-destructive" aria-hidden>*</span> : null}
              <code className="rounded bg-muted px-2 py-1 font-mono text-xs break-all" aria-label={example.label}>{example.code}</code>
              <ChatBody body={example.code} />
            </li>)}
          </ul>
          <p className="relative mt-3 text-xs text-muted-foreground"><span className="absolute top-0 -left-4 text-lg leading-none font-bold text-destructive" aria-hidden>*</span><span className="sr-only">Colors for the first command. </span>Colors: {CHAT_COLORS.join(", ")}.</p>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
