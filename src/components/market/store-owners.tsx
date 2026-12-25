import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { uploadMarketImage } from "@/lib/market-queries";
import { MAX_STORE_OWNERS, OWNER_NAME_LIMIT, ownerChange, tidyOwnerName, type StoreOwner } from "@/lib/store-owners";

function OwnerPicture({ owner, size }: { owner: Pick<StoreOwner, "name" | "imageUrl"> | undefined; size: string }) {
  return <div className={`${size} flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted font-display text-2xl text-muted-foreground`}>
    {owner?.imageUrl ? <img src={owner.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" /> : <span aria-hidden>{Array.from(owner?.name ?? "")[0]?.toUpperCase() ?? ""}</span>}
  </div>;
}

/** Shown on the store page only when the vendor has added at least one owner. */
export function StoreOwnersView({ owners }: { owners: StoreOwner[] }) {
  if (!owners.length) return null;
  return <section className="mt-8" aria-label="Store owners">
    <h2 className="text-center font-mono text-xs uppercase text-primary sm:text-left">{owners.length === 1 ? "Store owner" : "Store owners"}</h2>
    <ul className="mt-3 flex flex-wrap justify-center gap-x-6 gap-y-4 sm:justify-start">
      {owners.map((owner) => <li key={owner.position} className="flex w-24 flex-col items-center text-center">
        <OwnerPicture owner={owner} size="h-20 w-20" />
        {owner.name && <p className="mt-2 w-full break-words text-sm">{owner.name}</p>}
      </li>)}
    </ul>
  </section>;
}

const slots = Array.from({ length: MAX_STORE_OWNERS }, (_, i) => i + 1);

export function StoreOwnersForm({ vendorId, owners }: { vendorId: string; owners: StoreOwner[] }) {
  const queryClient = useQueryClient();
  const [names, setNames] = useState<Record<number, string>>(() => Object.fromEntries(owners.map((o) => [o.position, o.name])));
  const saved = useRef(new Map(owners.map((o) => [o.position, { name: o.name, imagePath: o.imagePath }])));
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [working, setWorking] = useState(0);
  const [status, setStatus] = useState(""); const [error, setError] = useState("");

  async function apply(position: number, patch: { name: string; file?: File; clear?: true }) {
    const before = saved.current.get(position) ?? null;
    let imagePath = patch.clear ? null : before?.imagePath ?? null;
    if (patch.file) imagePath = await uploadMarketImage(patch.file);
    const next = { name: patch.clear ? "" : tidyOwnerName(patch.name), imagePath };
    const change = ownerChange(before, next);
    if (change === "none") return;
    const row = supabase.from("vendor_owners");
    const { error: saveError } = change === "remove" ? await row.delete().eq("vendor_id", vendorId).eq("position", position)
      : change === "insert" ? await row.insert({ vendor_id: vendorId, position, owner_name: next.name, image_path: next.imagePath })
      : await row.update({ owner_name: next.name, image_path: next.imagePath }).eq("vendor_id", vendorId).eq("position", position);
    if (saveError) throw new Error("That owner could not be saved. Please try again.");
    if (change === "remove") saved.current.delete(position); else saved.current.set(position, next);
    await queryClient.invalidateQueries({ queryKey: ["market", "my-store"] });
    await queryClient.invalidateQueries({ queryKey: ["market", "store", vendorId] });
    setStatus(change === "remove" ? `Owner ${position} removed.` : `Owner ${position} saved.`);
  }
  // One change at a time, so a picture upload and a name edit for the same owner never overwrite each other.
  function save(position: number, patch: { name: string; file?: File; clear?: true }) {
    setError(""); setStatus(""); setWorking((n) => n + 1);
    queue.current = queue.current.then(() => apply(position, patch))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "That owner could not be saved. Please try again."))
      .finally(() => setWorking((n) => n - 1));
  }

  return <section className="mt-12 border-t border-border pt-8" aria-labelledby="store-owners-heading">
    <h2 id="store-owners-heading" className="font-display text-2xl">Store owners <span className="text-base text-muted-foreground">(optional)</span></h2>
    <p className="mt-2 text-sm text-muted-foreground">Add up to {MAX_STORE_OWNERS} owners with a profile picture and a name. They show on your store under the store picture. Leave this empty to hide the section.</p>
    <ul className="mt-5 space-y-5">
      {slots.map((position) => {
        const owner = owners.find((o) => o.position === position);
        const name = names[position] ?? "";
        return <li key={position} className="grid grid-cols-[5rem_minmax(0,1fr)] items-start gap-4">
          <OwnerPicture owner={owner ? { name: owner.name, imageUrl: owner.imageUrl } : undefined} size="h-20 w-20" />
          <div className="min-w-0 space-y-2">
            <div><label htmlFor={`owner-picture-${position}`} className="text-sm">Owner {position} picture</label>
              <Input id={`owner-picture-${position}`} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="mt-1"
                onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) save(position, { name, file }); }} /></div>
            <div><label htmlFor={`owner-name-${position}`} className="text-sm">Owner {position} name</label>
              <Input id={`owner-name-${position}`} value={name} maxLength={OWNER_NAME_LIMIT} autoComplete="off" className="mt-1"
                onChange={(event) => setNames({ ...names, [position]: event.target.value })} onBlur={() => save(position, { name })} /></div>
            {owner && <Button type="button" variant="ghost" size="sm" onClick={() => { setNames({ ...names, [position]: "" }); save(position, { name: "", clear: true }); }}><Trash2 /> Remove owner {position}</Button>}
          </div>
        </li>;
      })}
    </ul>
    <p className="mt-4 text-xs text-muted-foreground">A picture saves as soon as you choose it, and a name saves when you leave its box.</p>
    {working > 0 && <p role="status" className="mt-2 text-sm text-muted-foreground">Saving…</p>}
    {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    {status && working === 0 && <p role="status" className="mt-2 text-sm text-primary">{status}</p>}
  </section>;
}
