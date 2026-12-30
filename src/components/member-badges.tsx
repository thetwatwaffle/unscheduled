import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Award } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { shownBadgesOptions, type ShownBadge } from "@/lib/badge-queries";
import { useChatFile } from "@/lib/chat-files";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** A badge picture, fetched with the member's own sign-in. A badge with no picture yet shows a plain medal. */
export function BadgeImage({ badge, className = "size-[1.25em]" }: { badge: Pick<ShownBadge, "name" | "description" | "image_path">; className?: string }) {
  const address = useChatFile("badges", badge.image_path ?? "", Boolean(badge.image_path));
  const title = badge.description ? `${badge.name}: ${badge.description}` : badge.name;
  return address
    ? <img src={address} alt={`${badge.name} badge`} title={title} className={cn("inline-block shrink-0 object-contain", className)} />
    : <Award role="img" aria-label={`${badge.name} badge`} className={cn("inline-block shrink-0 text-primary", className)}><title>{title}</title></Award>;
}

/** The up to three badges a member chose, for putting straight after their name. Draws nothing for a member with none. */
export function MemberBadges({ userId, className }: { userId: string | null | undefined; className?: string }) {
  const { data } = useQuery(shownBadgesOptions);
  const badges = userId ? data?.[userId] : undefined;
  if (!badges?.length) return null;
  // A tap on a badge only opens its name: it must not also follow a link or press a button the name sits inside.
  return <span data-testid="member-badges" className={cn("ml-1 inline-flex shrink-0 items-center gap-0.5 align-[-0.2em]", className)}
    onClick={(event) => { event.preventDefault(); event.stopPropagation(); }}>
    {badges.map((badge) => <Popover key={badge.id}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`${badge.name} badge, show its name`} className="relative inline-flex cursor-pointer rounded-sm after:absolute after:-inset-x-0.5 after:-inset-y-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary">
          <BadgeImage badge={badge} />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" data-testid="badge-name" className="w-auto max-w-64 px-3 py-1.5 text-sm font-medium break-words">{badge.name}</PopoverContent>
    </Popover>)}
  </span>;
}

const checked = new Set<string>();

/** Once per visit, lets the site hand the member any milestone badges they have reached and says so. */
export function BadgeRefresh({ userId }: { userId: string | null }) {
  const client = useQueryClient();
  useEffect(() => {
    if (!userId || checked.has(userId)) return;
    checked.add(userId);
    void supabase.rpc("refresh_my_badges").then(({ data, error }) => {
      if (error) { checked.delete(userId); return; }
      if (!data.length) return;
      for (const badge of data) toast.success(`New badge earned: ${badge.name}`, { description: "Choose which badges show beside your name on the Badges page." });
      void client.invalidateQueries({ queryKey: ["badges"] });
    });
  }, [userId, client]);
  return null;
}
