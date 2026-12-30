import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { STOCK_MAX, readStock, stockLabel } from "@/lib/product-stock";

/** The quantity customers read on the item page; renders nothing when the vendor has not stated one. */
export function ProductStockLine({ quantity }: { quantity: number | null }) {
  const label = stockLabel(quantity);
  if (!label) return null;
  return <p className={`mt-2 text-sm font-medium ${quantity === 0 ? "text-destructive" : "text-foreground"}`}>{label}</p>;
}

/** Shown only to the listing's vendor: the number saves when they leave the box (or press Enter). */
export function ProductStockEditor({ productId, quantity }: { productId: string; quantity: number | null }) {
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState(quantity === null ? "" : String(quantity));
  const [note, setNote] = useState<{ kind: "status" | "alert"; text: string } | null>(null);
  const saved = useRef(quantity);
  const queue = useRef<Promise<void>>(Promise.resolve());

  function save() {
    const entry = readStock(typed);
    if (!entry.ok) { setNote({ kind: "alert", text: entry.message }); return; }
    if (entry.value === saved.current) { setNote(null); return; }
    const value = entry.value;
    setNote({ kind: "status", text: "Saving…" });
    // One write at a time, so a quick second change can never land before the first.
    queue.current = queue.current.then(async () => {
      const { data, error } = await supabase.from("products").update({ stock_quantity: value }).eq("id", productId).select("id");
      if (error || !data.length) { setNote({ kind: "alert", text: "The quantity could not be saved. Please try again." }); return; }
      saved.current = value;
      setNote({ kind: "status", text: value === null ? "Saved. Stock is not counted for this item." : "Saved." });
      await queryClient.invalidateQueries({ queryKey: ["market"] });
    });
  }

  return <div className="mt-6 rounded-lg border border-border p-4">
    <label htmlFor="stock-quantity" className="block text-sm font-medium">QTY in stock</label>
    <p id="stock-quantity-help" className="mt-1 text-sm text-muted-foreground">Only you can change this. Customers see it under the price, each order lowers it by itself, and at 0 the item can't be bought. Leave it empty if you don't want stock counted.</p>
    <Input id="stock-quantity" type="text" inputMode="numeric" autoComplete="off" maxLength={String(STOCK_MAX).length + 1} value={typed} aria-describedby="stock-quantity-help"
      className="mt-3 h-12 max-w-40" placeholder="Not counted"
      onChange={(event) => setTyped(event.target.value)} onBlur={save}
      onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
    {note && <p role={note.kind} className={`mt-2 text-sm ${note.kind === "alert" ? "text-destructive" : "text-muted-foreground"}`}>{note.text}</p>}
  </div>;
}
