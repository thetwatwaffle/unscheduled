import { useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function PassphraseInput({ label, className, ...props }: Omit<ComponentProps<"input">, "type"> & { label: string }) {
  const [visible, setVisible] = useState(false);
  return <div className={`relative ${className ?? ""}`}>
    <Input {...props} aria-label={label} type={visible ? "text" : "password"} autoCapitalize="off" autoCorrect="off" spellCheck={false} className="pr-11" />
    <Button type="button" variant="ghost" size="icon" className="absolute right-0.5 top-0 h-9 w-9" onClick={() => setVisible(v => !v)} aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}>{visible ? <EyeOff /> : <Eye />}</Button>
  </div>;
}
