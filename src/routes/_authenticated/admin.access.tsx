import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ChevronDown, LockKeyhole, ShieldCheck } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { Button } from "@/components/ui/button";
import { memberAccountsOptions, myAccountOptions } from "@/lib/account-queries";
import { adminMemberAccessOptions } from "@/lib/member-access-queries";
import { setChatRoomMinimumTier, setChatRoomOverride, setFeatureMinimumTier, setFoundingLaunchDate, setMemberFeatureOverride, setMemberTier } from "@/lib/member-access.functions";
import { FOUNDING_REQUIRED_HOURS, foundingWindowEnd, memberFeatures, membershipTier, membershipTiers, type AccessChoice, type MemberFeature, type MembershipTierId } from "@/lib/membership-tiers";

export const Route = createFileRoute("/_authenticated/admin/access")({
  head: () => ({ meta: [
    { title: "Membership Access — The Reference Standard" },
    { name: "description", content: "Private administration of membership tiers, website areas, and chat-room access." },
    { property: "og:title", content: "TRS Membership Access" }, { property: "og:description", content: "Private membership access administration for The Reference Standard." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData(myAccountOptions);
    if (!account.isAdmin) throw redirect({ to: "/account" });
    await Promise.all([context.queryClient.ensureQueryData(memberAccountsOptions), context.queryClient.ensureQueryData(adminMemberAccessOptions)]);
  },
  component: AccessPage,
});

type Choice = "default" | AccessChoice;

function TierOptions() {
  return <>{membershipTiers.map((tier) => <option key={tier.id} value={tier.id}>{tier.name}</option>)}</>;
}

function SaveError({ message }: { message: string }) {
  return message ? <p role="alert" className="mt-2 text-xs text-destructive">{message}</p> : null;
}

function AccessPage() {
  const { data: members } = useSuspenseQuery(memberAccountsOptions);
  const { data } = useSuspenseQuery(adminMemberAccessOptions);
  return <AccountFrame signedIn><main className="mx-auto max-w-6xl px-5 py-12 md:px-6 md:py-16">
    <div className="flex flex-wrap items-start justify-between gap-5 border-b border-border pb-8">
      <div><p className="font-mono text-xs uppercase tracking-widest text-primary">Administration</p><h1 className="mt-3 font-display text-4xl font-semibold">Membership access.</h1><p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">Set complimentary tiers, area minimums, and individual exceptions. Current defaults leave every existing area open to The Disciple.</p></div>
      <Button asChild variant="outline"><Link to="/admin/content">Edit member-page text</Link></Button>
    </div>
    <div className="mt-6 flex gap-3 border-l-2 border-primary/50 pl-4 text-sm leading-6 text-muted-foreground"><ShieldCheck className="mt-1 h-5 w-5 shrink-0 text-primary" /><p>Admin, moderator, and staff work is not restricted by these membership settings. These controls do not process payments or promise any tier benefit.</p></div>

    <div className="mt-5 flex flex-wrap gap-3"><Button asChild variant="outline"><Link to="/admin/membership-benefits">Edit tier benefits</Link></Button><Button asChild variant="outline"><Link to="/admin/feedback">Member feedback</Link></Button></div>
    <FoundingSettings launchDate={data.founding.launch_date} />

    <section className="mt-12"><h2 className="font-display text-2xl">Website areas</h2><p className="mt-2 text-sm text-muted-foreground">A minimum applies unless a member has an individual Allow or Deny.</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{memberFeatures.map((feature) => <FeatureMinimum key={feature.id} feature={feature.id} label={feature.label} description={feature.description} value={data.policies.find((row) => row.feature === feature.id)?.minimum_tier ?? "disciple"} />)}</div>
    </section>

    <section className="mt-12"><h2 className="font-display text-2xl">Members <span className="text-muted-foreground">/ {members.length}</span></h2><p className="mt-2 text-sm text-muted-foreground">Tier grants are complimentary admin assignments, not payment records. Open a member to set individual area exceptions.</p>
      <div className="mt-5 divide-y divide-border border-y border-border">{members.map((member) => {
        const tier = data.tiers.find((row) => row.user_id === member.id)?.tier ?? "disciple";
        return <details key={member.id} className="group py-4"><summary className="flex cursor-pointer list-none flex-wrap items-center gap-3"><ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" /><span className="min-w-0 flex-1 break-words font-medium">{member.display_name}</span><span className="text-sm text-muted-foreground">{membershipTier(tier).name}</span></summary>
          <div className="ml-7 mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_2fr]"><MemberTierPicker userId={member.id} value={tier} /><div className="grid gap-3 sm:grid-cols-2">{memberFeatures.map((feature) => <MemberFeaturePicker key={feature.id} userId={member.id} feature={feature.id} label={feature.label} value={data.overrides.find((row) => row.user_id === member.id && row.feature === feature.id)?.access ?? "default"} />)}</div></div>
        </details>;
      })}</div>
    </section>

    <section className="mt-12"><h2 className="font-display text-2xl">Channels & threads</h2><p className="mt-2 text-sm text-muted-foreground">A thread must also pass its parent channel's rule. An individual Deny hides the room and blocks its messages.</p>
      <div className="mt-5 grid gap-4 lg:grid-cols-2">{data.rooms.map((room) => {
        const parent = data.rooms.find((candidate) => candidate.id === room.parent_id);
        return <details key={room.id} className="border border-border bg-card p-4"><summary className="flex cursor-pointer list-none items-center gap-2"><LockKeyhole className="h-4 w-4 text-primary" /><span className="min-w-0 flex-1 truncate">{parent ? `${parent.name} › ` : ""}{room.name}</span><span className="text-xs text-muted-foreground">{membershipTier(room.minimum_tier).name}</span></summary>
          <div className="mt-5"><RoomMinimum roomId={room.id} value={room.minimum_tier} /><RoomExceptions roomId={room.id} members={members} rows={data.roomAccess.filter((row) => row.room_id === room.id)} /></div>
        </details>;
      })}</div>
    </section>
  </main></AccountFrame>;
}

function useSaved(action: () => Promise<{ success: boolean; message: string }>, keys: string[][]) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run() {
    setBusy(true); setError("");
    try {
      const result = await action();
      if (!result.success) { setError(result.message); return; }
      await Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })));
    } catch { setError("The change could not be saved."); }
    finally { setBusy(false); }
  }
  return { busy, error, run };
}

function FoundingSettings({ launchDate }: { launchDate: string | null }) {
  const change = useServerFn(setFoundingLaunchDate);
  const [selected, setSelected] = useState(launchDate ?? "");
  const state = useSaved(() => change({ data: { launchDate: selected || null } }), [["admin-member-access"]]);
  return <section className="mt-10 border border-primary/40 bg-card p-5"><div className="flex flex-wrap items-start justify-between gap-5"><div><h2 className="font-display text-2xl">Founding-member reward</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Members who reach {FOUNDING_REQUIRED_HOURS} recorded website hours from the launch date through the three-month window receive The Privileged permanently. Leave the date blank to keep automatic rewards off.</p>{launchDate ? <p className="mt-3 text-xs text-primary">Window ends {foundingWindowEnd(launchDate).toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" })} at 00:00 UTC.</p> : <p className="mt-3 text-xs text-muted-foreground">Not active — choose your first public member launch date.</p>}</div><div className="w-full sm:w-64"><label className="text-sm">Public launch date<input type="date" className="mt-2 h-11 w-full rounded-md border border-border bg-background px-3" value={selected} onChange={(event) => setSelected(event.target.value)} /></label><Button className="mt-3 w-full" disabled={state.busy || selected === (launchDate ?? "")} onClick={() => void state.run()}>{state.busy ? "Saving…" : selected ? "Save & activate window" : launchDate ? "Deactivate reward" : "Reward inactive"}</Button></div></div><SaveError message={state.error} /></section>;
}

function FeatureMinimum({ feature, label, description, value }: { feature: MemberFeature; label: string; description: string; value: MembershipTierId }) {
  const change = useServerFn(setFeatureMinimumTier);
  const [selected, setSelected] = useState<MembershipTierId>(value);
  const state = useSaved(() => change({ data: { feature, tier: selected } }), [["admin-member-access"], ["member-access"]]);
  return <div className="border border-border bg-card p-5"><h3 className="font-medium">{label}</h3><p className="mt-2 min-h-16 text-xs leading-5 text-muted-foreground">{description}</p><label className="mt-4 block text-xs">Minimum tier<select className="mt-2 h-11 w-full rounded-md border border-border bg-background px-3 text-sm" value={selected} disabled={state.busy} onChange={(event) => setSelected(event.target.value as MembershipTierId)}><TierOptions /></select></label>
    <Button className="mt-3 w-full" variant="outline" disabled={state.busy || selected === value} onClick={() => void state.run()}>{state.busy ? "Saving…" : "Save area minimum"}</Button><SaveError message={state.error} />
  </div>;
}

function MemberTierPicker({ userId, value }: { userId: string; value: MembershipTierId }) {
  const change = useServerFn(setMemberTier);
  const [selected, setSelected] = useState(value);
  const state = useSaved(() => change({ data: { userId, tier: selected } }), [["admin-member-access"], ["member-access"]]);
  return <div><label className="text-sm">Membership tier<select aria-label="Membership tier" className="mt-2 h-11 w-full rounded-md border border-border bg-background px-3" value={selected} disabled={state.busy} onChange={(event) => setSelected(event.target.value as MembershipTierId)}><TierOptions /></select></label><Button className="mt-3 w-full" variant="outline" disabled={state.busy || selected === value} onClick={() => void state.run()}>Save complimentary tier</Button><SaveError message={state.error} /></div>;
}

function MemberFeaturePicker({ userId, feature, label, value }: { userId: string; feature: MemberFeature; label: string; value: Choice }) {
  const change = useServerFn(setMemberFeatureOverride);
  const [selected, setSelected] = useState<Choice>(value);
  const state = useSaved(() => change({ data: { userId, feature, access: selected } }), [["admin-member-access"], ["member-access"]]);
  return <div><label className="text-xs">{label}<select aria-label={`${label} exception`} className="mt-2 h-10 w-full rounded-md border border-border bg-background px-2 text-sm" value={selected} disabled={state.busy} onChange={(event) => setSelected(event.target.value as Choice)}><option value="default">Use membership tier</option><option value="allow">Always allow</option><option value="deny">Always deny</option></select></label><Button variant="ghost" size="sm" className="mt-1" disabled={state.busy || selected === value} onClick={() => void state.run()}>Save exception</Button><SaveError message={state.error} /></div>;
}

function RoomMinimum({ roomId, value }: { roomId: string; value: MembershipTierId }) {
  const change = useServerFn(setChatRoomMinimumTier);
  const [selected, setSelected] = useState(value);
  const state = useSaved(() => change({ data: { roomId, tier: selected } }), [["admin-member-access"], ["chat-rooms"]]);
  return <div><label className="text-sm">Minimum tier<select className="mt-2 h-11 w-full rounded-md border border-border bg-background px-3" value={selected} disabled={state.busy} onChange={(event) => setSelected(event.target.value as MembershipTierId)}><TierOptions /></select></label><Button variant="outline" size="sm" className="mt-3" disabled={state.busy || selected === value} onClick={() => void state.run()}>Save channel minimum</Button><SaveError message={state.error} /></div>;
}

function RoomExceptions({ roomId, members, rows }: { roomId: string; members: { id: string; display_name: string }[]; rows: { user_id: string; access: AccessChoice }[] }) {
  const change = useServerFn(setChatRoomOverride);
  const [userId, setUserId] = useState(members[0]?.id ?? "");
  const [choice, setChoice] = useState<Choice>("allow");
  const state = useSaved(() => change({ data: { roomId, userId, access: choice } }), [["admin-member-access"], ["chat-rooms"]]);
  return <div className="mt-5 border-t border-border pt-4"><p className="text-sm font-medium">Member exceptions</p>
    {rows.length ? <ul className="mt-3 space-y-2">{rows.map((row) => <li key={row.user_id} className="flex items-center justify-between gap-3 text-xs"><span>{members.find((member) => member.id === row.user_id)?.display_name ?? "Former member"}</span><span className={row.access === "deny" ? "text-destructive" : "text-primary"}>{row.access === "deny" ? "Denied" : "Allowed"}</span></li>)}</ul> : <p className="mt-2 text-xs text-muted-foreground">No individual exceptions.</p>}
    <div className="mt-4 grid gap-2 sm:grid-cols-2"><select aria-label="Exception member" className="h-10 rounded-md border border-border bg-background px-2 text-sm" value={userId} onChange={(event) => setUserId(event.target.value)}>{members.map((member) => <option key={member.id} value={member.id}>{member.display_name}</option>)}</select><select aria-label="Exception access" className="h-10 rounded-md border border-border bg-background px-2 text-sm" value={choice} onChange={(event) => setChoice(event.target.value as Choice)}><option value="allow">Always allow</option><option value="deny">Always deny</option><option value="default">Remove exception</option></select></div>
    <Button variant="outline" size="sm" className="mt-3" disabled={state.busy || !userId} onClick={() => void state.run()}>Save member exception</Button><SaveError message={state.error} />
  </div>;
}
