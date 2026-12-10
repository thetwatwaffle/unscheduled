import { Link, useLocation } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAccountSession } from "./account-session";
import { isLockdownExempt } from "@/lib/device-safety";
import { matchBadge, stationAddress } from "@/lib/location-failsafe";
import { dismissLocationMatch } from "@/lib/location-failsafe.functions";
import { locationMatchAlertsOptions } from "@/lib/location-failsafe-queries";

/** Admin-account-only pop-up listing every location match not yet dismissed. */
export function LocationMatchAlert() {
  const user = useAccountSession();
  const isAdminAccount = Boolean(user && isLockdownExempt(user.id));
  const onMatchesPage = useLocation({ select: (location) => location.pathname === "/admin/location-matches" });
  const client = useQueryClient();
  const dismiss = useServerFn(dismissLocationMatch);
  const { data = [] } = useQuery({ ...locationMatchAlertsOptions, enabled: isAdminAccount });
  const remove = useMutation({ mutationFn: (id: string) => dismiss({ data: { id } }), onSuccess: async () => {
    await Promise.all([client.invalidateQueries({ queryKey: ["location-match-alerts"] }), client.invalidateQueries({ queryKey: ["location-match-overview"] })]);
  } });
  if (!isAdminAccount || onMatchesPage || data.length === 0) return null;
  return <Dialog open onOpenChange={() => undefined}>
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl [&>button]:hidden" onEscapeKeyDown={(event) => event.preventDefault()} onInteractOutside={(event) => event.preventDefault()}>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2"><ShieldAlert className="shrink-0 text-destructive" />Location match{data.length > 1 ? `es (${data.length})` : ""}</DialogTitle>
        <DialogDescription>A member logged in within 500 ft of a listed police station. Each entry stays here until you dismiss it.</DialogDescription>
      </DialogHeader>
      <ul className="divide-y divide-border">{data.map((event) => {
        const badge = matchBadge(event);
        return <li key={event.id} className="space-y-2 py-4 text-sm">
          <p className="break-words text-base font-semibold">{event.username ?? "Unknown member"}</p>
          {badge && <Badge variant={event.caused_lockdown ? "destructive" : "secondary"}>{badge}</Badge>}
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
            <dt className="text-muted-foreground">Department</dt><dd className="break-words">{event.station_name}</dd>
            <dt className="text-muted-foreground">Address</dt><dd className="break-words">{stationAddress(event)}</dd>
            <dt className="text-muted-foreground">Station position</dt><dd className="font-mono text-xs">{event.station_latitude}, {event.station_longitude}</dd>
            <dt className="text-muted-foreground">Distance</dt><dd>{Number(event.distance_ft).toFixed(0)} ft</dd>
            <dt className="text-muted-foreground">Time</dt><dd>{new Date(event.created_at).toLocaleString()}</dd>
          </dl>
          <Button size="sm" variant="outline" disabled={remove.isPending} onClick={() => remove.mutate(event.id)}>Dismiss</Button>
        </li>;
      })}</ul>
      {remove.isError && <p role="alert" className="text-sm text-destructive">That match could not be dismissed. Please try again.</p>}
      <Button asChild><Link to="/admin/location-matches">Open location matches page</Link></Button>
    </DialogContent>
  </Dialog>;
}
