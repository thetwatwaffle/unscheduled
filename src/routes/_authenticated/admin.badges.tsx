import { useState, type FormEvent } from "react";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AccountFrame } from "@/components/account-frame";
import { MarketSelect } from "@/components/market/market-select";
import { BadgeImage } from "@/components/member-badges";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { myAccountOptions } from "@/lib/account-queries";
import { allHeldBadgesOptions, badgesOptions, type Badge } from "@/lib/badge-queries";
import { BADGE_RULE_LABELS, BADGE_RULES, BADGE_TRACKS, DEFAULT_BADGE_CATEGORY, MAX_CATEGORY_LENGTH, badgeRequirement, groupBadgesByCategory, isBadgeRule, isPlaceRule, resolveBadgeCategory } from "@/lib/badges";
import { prepareEmojiFile } from "@/lib/chat-uploads";
import { memberProfilesOptions } from "@/lib/member-profile-queries";

export const Route = createFileRoute("/_authenticated/admin/badges")({
  head: () => ({ meta: [
    { title: "Badges — TRS Administration" }, { name: "description", content: "Private administration of TRS achievement badges." },
    { property: "og:title", content: "TRS Badge Administration" }, { property: "og:description", content: "Administrator-only badge management." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!account.isAdmin) throw redirect({ to: "/vault" });
    await Promise.all([
      context.queryClient.ensureQueryData(badgesOptions),
      context.queryClient.ensureQueryData(allHeldBadgesOptions),
      context.queryClient.ensureQueryData(memberProfilesOptions),
    ]);
  },
  errorComponent: (_props: ErrorComponentProps) => <AccountFrame signedIn><p role="alert" className="mx-auto max-w-3xl px-5 py-16">Badges could not be loaded. Please refresh.</p></AccountFrame>,
  notFoundComponent: () => <AccountFrame signedIn><p className="mx-auto max-w-3xl px-5 py-16">Not found.</p></AccountFrame>,
  component: BadgesAdminPage,
});

type Editing = { badge: Badge | null };
const HANDED_OUT = "handed-out";
const NEW_CATEGORY = "new-category-choice-longer-than-any-real-category-name";

function BadgesAdminPage() {
  const { data: account } = useSuspenseQuery(myAccountOptions);
  const { data: badges } = useSuspenseQuery(badgesOptions);
  const { data: held } = useSuspenseQuery(allHeldBadgesOptions);
  const { data: profiles } = useSuspenseQuery(memberProfilesOptions);
  const client = useQueryClient();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [removing, setRemoving] = useState<Badge | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const groups = groupBadgesByCategory(badges);
  const allOpen = groups.length > 0 && groups.every((group) => open.has(group.category));
  const toggle = (category: string) => setOpen((current) => { const next = new Set(current); if (!next.delete(category)) next.add(category); return next; });
  const names = new Map(profiles.map((p) => [p.user_id, p.display_name]));
  const refresh = () => client.invalidateQueries({ queryKey: ["badges"] });

  async function remove(badge: Badge) {
    setRemoving(null);
    const { data, error } = await supabase.from("badges").delete().eq("id", badge.id).select("id");
    if (error || !data.length) { toast.error("That badge could not be removed."); return; }
    if (badge.image_path) void supabase.storage.from("badges").remove([badge.image_path]);
    toast.success(`${badge.name} removed.`);
    await refresh();
  }

  return <AccountFrame signedIn>
    <main className="mx-auto max-w-3xl px-4 pb-16">
      <header className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center border-b border-border py-3">
        <Button asChild variant="ghost" size="icon" className="size-11"><Link to="/vault" aria-label="Back to the Vault"><ArrowLeft aria-hidden /></Link></Button>
        <h1 className="truncate text-center font-display text-xl font-bold">Badges</h1>
      </header>
      <Button className="mt-5 h-12 w-full rounded-xl text-base font-semibold" onClick={() => setEditing({ badge: null })}><Plus aria-hidden />New badge</Button>
      <p className="mt-5 text-[15px] leading-relaxed text-muted-foreground">Milestone badges are given by the site as soon as a member reaches the number. Handed-out badges go only to the members you pick. Members choose up to three of their badges to show beside their name.</p>
      <h2 className="mt-6 text-sm font-semibold tracking-wide text-muted-foreground uppercase">Picture requirements</h2>
      <ul className="mt-3 list-disc space-y-1.5 pl-6 text-[15px] text-muted-foreground">
        <li>File type: PNG, WEBP, GIF or JPEG, up to 1 MB. A see-through background looks best.</li>
        <li>Square, 128x128 or 256x256. Other still pictures are resized to 128x128; animated GIFs must already be 64, 128 or 256 square.</li>
        <li>Badges are shown very small beside names, so keep the design simple and bold.</li>
      </ul>

      {groups.length > 1 ? <div className="mt-8 flex justify-end">
        <Button variant="outline" size="sm" onClick={() => setOpen(allOpen ? new Set() : new Set(groups.map((group) => group.category)))}>{allOpen ? "Minimize all" : "Open all"}</Button>
      </div> : null}
      <div className="mt-3 flex flex-col gap-3">
      {groups.map((group, index) => { const shown = open.has(group.category); return <section key={group.category} className="rounded-2xl border border-border" data-testid="badge-category">
      <h2><button type="button" aria-expanded={shown} aria-controls={`badge-category-${index}`} onClick={() => toggle(group.category)} className="grid min-h-14 w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 rounded-2xl px-4 py-3 text-left">
        <span className="min-w-0 truncate font-display text-base font-bold">{group.category}</span>
        <span className="shrink-0 text-sm text-muted-foreground">{group.badges.length} {group.badges.length === 1 ? "badge" : "badges"}</span>
        <ChevronDown aria-hidden className={`size-5 shrink-0 text-muted-foreground transition-transform ${shown ? "rotate-180" : ""}`} />
      </button></h2>
      {shown ? <ul id={`badge-category-${index}`} className="flex flex-col gap-4 px-3 pb-3">
        {group.badges.map((badge) => {
          const holders = held.filter((row) => row.badge_id === badge.id);
          return <li key={badge.id} className="rounded-2xl bg-card p-4" data-testid="badge-row">
            <div className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-4">
              <BadgeImage badge={badge} className="size-14" />
              <div className="min-w-0">
                <p className="font-semibold break-words">{badge.name}<span className="ml-2 rounded-full border border-border px-2 py-0.5 align-middle text-[0.6875rem] font-medium text-muted-foreground uppercase">{badge.audience === "vendor" ? "Vendor" : "Member"}</span></p>
                {badge.description ? <p className="text-sm text-muted-foreground break-words">{badge.description}</p> : null}
                <p className="text-xs text-muted-foreground break-words">{badgeRequirement(badge.rule, badge.threshold, badge.detail)}{badge.image_path ? "" : " No picture yet."}</p>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button variant="ghost" size="icon" className="size-10" aria-label={`Edit ${badge.name}`} onClick={() => setEditing({ badge })}><Pencil aria-hidden /></Button>
                <Button variant="ghost" size="icon" className="size-10 text-destructive" aria-label={`Remove ${badge.name}`} onClick={() => setRemoving(badge)}><Trash2 aria-hidden /></Button>
              </div>
            </div>
            <Holders badge={badge} holders={holders.map((row) => ({ userId: row.user_id, name: names.get(row.user_id) ?? "Former member", byHand: row.awarded_by !== null }))}
              members={profiles.map((p) => ({ value: p.user_id, label: p.display_name }))} myId={account.id} isOwner={account.isOwner} onChanged={refresh} />
          </li>;
        })}
      </ul> : null}
      </section>; })}
      </div>
      {badges.length ? null : <p className="mt-4 rounded-2xl bg-card p-6 text-sm text-muted-foreground">No badges yet.</p>}
    </main>

    {editing ? <BadgeEditor key={editing.badge?.id ?? "new"} badge={editing.badge} categories={groups.map((group) => group.category)} myId={account.id} onClose={() => setEditing(null)}
      onSaved={async (category) => { setEditing(null); setOpen((current) => new Set(current).add(category)); await refresh(); }} /> : null}

    <AlertDialog open={removing !== null} onOpenChange={(open) => { if (!open) setRemoving(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Remove {removing?.name}?</AlertDialogTitle>
          <AlertDialogDescription>Every member who holds this badge loses it. This cannot be undone.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Keep it</AlertDialogCancel><AlertDialogAction onClick={() => { if (removing) void remove(removing); }}>Remove badge</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </AccountFrame>;
}

function Holders({ badge, holders, members, myId, isOwner, onChanged }: { badge: Badge; holders: { userId: string; name: string; byHand: boolean }[]; members: { value: string; label: string }[]; myId: string; isOwner: boolean; onChanged: () => Promise<void> }) {
  const [member, setMember] = useState("");
  const [busy, setBusy] = useState(false);
  const have = new Set(holders.filter((h) => h.byHand).map((h) => h.userId));
  const choices = members.filter((m) => !have.has(m.value) && (isOwner || m.value !== myId));

  async function give() {
    if (!member || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc("award_badge", { _user: member, _badge: badge.id });
    setBusy(false);
    if (error) { toast.error(error.code === "22023" || error.code === "42501" ? error.message : "The badge could not be given."); return; }
    toast.success(`${badge.name} given.`); setMember(""); await onChanged();
  }
  async function take(userId: string, name: string) {
    if (busy) return;
    setBusy(true);
    const { error } = await supabase.rpc("take_badge", { _user: userId, _badge: badge.id });
    setBusy(false);
    if (error) { toast.error("The badge could not be taken back."); return; }
    toast.success(`${badge.name} taken back from ${name}.`); await onChanged();
  }

  return <details className="mt-3 border-t border-border pt-3">
    <summary className="cursor-pointer text-sm font-medium">{holders.length} {holders.length === 1 ? "member has" : "members have"} this badge</summary>
    {holders.length ? <ul className="mt-3 flex flex-col gap-2">
      {holders.map((holder) => <li key={holder.userId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-sm">
        <span className="min-w-0 truncate">{holder.name}<span className="ml-2 text-xs text-muted-foreground">{holder.byHand ? "handed out" : "earned"}</span></span>
        <Button variant="outline" size="sm" disabled={busy} aria-label={`Take ${badge.name} back from ${holder.name}`} onClick={() => void take(holder.userId, holder.name)}>Take back</Button>
      </li>)}
    </ul> : null}
    {badge.rule ? <p className="mt-3 text-xs text-muted-foreground">A badge the site gave returns by itself if you take it back while the member still qualifies. One you hand out stays until you take it back.</p> : null}
    <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
      <MarketSelect label={`Member to give ${badge.name} to`} value={member} onChange={setMember} options={[{ value: "", label: "Choose a member" }, ...choices]} />
      <Button disabled={!member || busy} onClick={() => void give()}>Give badge</Button>
    </div>
  </details>;
}

function BadgeEditor({ badge, categories, myId, onClose, onSaved }: { badge: Badge | null; categories: string[]; myId: string; onClose: () => void; onSaved: (category: string) => Promise<void> }) {
  const [category, setCategory] = useState(badge?.category ?? categories[0] ?? NEW_CATEGORY);
  const [audience, setAudience] = useState(badge?.audience === "vendor" ? "vendor" : "member");
  const [rule, setRule] = useState(badge?.rule ?? HANDED_OUT);
  const [track, setTrack] = useState(badge?.detail ?? BADGE_TRACKS[0].id);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const description = String(form.get("description") ?? "").trim();
    const number = Number(form.get("threshold") ?? "");
    const file = form.get("picture");
    const milestone = isBadgeRule(rule) ? rule : null;
    const chosen = category === NEW_CATEGORY ? resolveBadgeCategory(String(form.get("category") ?? ""), categories) : category;
    if (chosen.length < 1 || chosen.length > MAX_CATEGORY_LENGTH) { setProblem(`The category name needs 1 to ${MAX_CATEGORY_LENGTH} characters.`); return; }
    if (name.length < 2 || name.length > 40) { setProblem("The name needs 2 to 40 characters."); return; }
    if (milestone && (!Number.isInteger(number) || number < 1 || number > 100000)) { setProblem("Enter a whole number from 1 to 100,000."); return; }
    setBusy(true); setProblem("");
    let uploaded = "";
    try {
      let imagePath = badge?.image_path ?? null;
      if (file instanceof File && file.size) {
        const ready = await prepareEmojiFile(file);
        uploaded = `${myId}/${crypto.randomUUID()}.${ready.extension}`;
        const { error } = await supabase.storage.from("badges").upload(uploaded, ready.blob, { cacheControl: "31536000", contentType: ready.type });
        if (error) { uploaded = ""; throw new Error("The picture could not be uploaded."); }
        imagePath = uploaded;
      }
      const row = { name, description, audience, category: chosen, rule: milestone, threshold: milestone ? number : null, detail: milestone === "waffle_dash_place" ? track : null, image_path: imagePath };
      const { data, error } = badge
        ? await supabase.from("badges").update(row).eq("id", badge.id).select("id")
        : await supabase.from("badges").insert({ ...row, created_by: myId }).select("id");
      if (error || !data.length) throw new Error(error?.code === "23505" ? "A badge with that name already exists." : "The badge could not be saved.");
      if (badge?.image_path && badge.image_path !== imagePath) void supabase.storage.from("badges").remove([badge.image_path]);
      toast.success(badge ? "Badge saved." : "Badge added.");
      await onSaved(chosen);
    } catch (caught) {
      if (uploaded) void supabase.storage.from("badges").remove([uploaded]);
      setProblem(caught instanceof Error ? caught.message : "The badge could not be saved.");
    } finally { setBusy(false); }
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>{badge ? `Edit ${badge.name}` : "New badge"}</DialogTitle><DialogDescription>Members see the name and description when they look at a badge.</DialogDescription></DialogHeader>
      <form onSubmit={save} className="flex flex-col gap-4">
        <div><label htmlFor="badge-name" className="text-sm">Name</label><Input id="badge-name" name="name" defaultValue={badge?.name ?? ""} required maxLength={40} className="mt-2 h-11" disabled={busy} /></div>
        <div><label htmlFor="badge-description" className="text-sm">Description</label><Textarea id="badge-description" name="description" defaultValue={badge?.description ?? ""} maxLength={200} rows={2} className="mt-2" disabled={busy} /></div>
        <div><p className="mb-2 text-sm">Category</p><MarketSelect label="Badge category" value={category} onChange={(value) => setCategory(value || NEW_CATEGORY)} disabled={busy}
          options={[...categories.map((name) => ({ value: name, label: name })), { value: NEW_CATEGORY, label: "New category…" }]} />
          {category === NEW_CATEGORY ? <><label htmlFor="badge-category" className="mt-3 block text-sm">New category name</label><Input id="badge-category" name="category" required maxLength={MAX_CATEGORY_LENGTH} placeholder={DEFAULT_BADGE_CATEGORY} className="mt-2 h-11" disabled={busy} /></> : null}</div>
        <div><p className="mb-2 text-sm">Who it is for</p><MarketSelect label="Who the badge is for" value={audience} onChange={(value) => setAudience(value === "vendor" ? "vendor" : "member")} disabled={busy} options={[{ value: "member", label: "Members" }, { value: "vendor", label: "Vendors" }]} /></div>
        <div><p className="mb-2 text-sm">How it is earned</p><MarketSelect label="How the badge is earned" value={rule} onChange={(value) => setRule(value || HANDED_OUT)} disabled={busy}
          options={[{ value: HANDED_OUT, label: "Handed out by admins" }, ...BADGE_RULES.filter((key) => BADGE_RULE_LABELS[key].audience === audience || key === rule).map((key) => ({ value: key, label: BADGE_RULE_LABELS[key].label }))]} /></div>
        {rule === "waffle_dash_place" ? <div><p className="mb-2 text-sm">Track</p><MarketSelect label="Waffle Dash track" value={track} onChange={(value) => setTrack(value || BADGE_TRACKS[0].id)} disabled={busy} options={BADGE_TRACKS.map((t) => ({ value: t.id, label: t.name }))} /></div> : null}
        {isBadgeRule(rule) ? <div><label htmlFor="badge-threshold" className="text-sm">{isPlaceRule(rule) ? "Which place (1 for 1st)" : "How many"}</label><Input id="badge-threshold" name="threshold" type="number" inputMode="numeric" min={1} max={100000} step={1} defaultValue={badge?.threshold ?? 1} required className="mt-2 h-11" disabled={busy} /></div> : null}
        <div><label htmlFor="badge-picture" className="text-sm">Picture{badge?.image_path ? " (choose one to replace the current picture)" : ""}</label><Input id="badge-picture" name="picture" type="file" accept="image/png,image/webp,image/gif,image/jpeg" className="mt-2" disabled={busy} /></div>
        {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
        <DialogFooter><Button type="submit" disabled={busy}>{busy ? "Saving…" : badge ? "Save badge" : "Add badge"}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
