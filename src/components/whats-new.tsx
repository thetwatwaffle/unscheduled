import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { useAccountSession } from "./account-session";
import { BadgeImage } from "./member-badges";
import { Button } from "./ui/button";
import { supabase } from "@/integrations/supabase/client";
import { badgesOptions } from "@/lib/badge-queries";
import { viewAsCurrentOptions } from "@/lib/view-as";
import { whatsNewOptions, type WhatsNewPost } from "@/lib/whats-new";

const HIDDEN_PATHS = ["/agreement", "/unlock"];

/** Shows each member the newest "What's new" list once, the first time they visit after it goes up. */
export function WhatsNew() {
  const user = useAccountSession();
  const protectedPage = useRouterState({ select: (s) => s.matches.some(m => m.routeId === "/_authenticated") && !HIDDEN_PATHS.includes(s.location.pathname) });
  if (!user || !protectedPage) return null;
  return <Updates key={user.id} userId={user.id} />;
}

/**
 * True once no other pop-up is open. The email, setup, feedback and security prompts matter more and come first;
 * two modal pop-ups at once would leave the one in front unclickable.
 */
function useNothingElseOpen(wanted: boolean) {
  const [clear, setClear] = useState(false);
  useEffect(() => {
    if (!wanted || clear) return;
    const timer = window.setInterval(() => {
      if (!document.querySelector('[role="dialog"],[role="alertdialog"]')) setClear(true);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [wanted, clear]);
  return clear;
}

function Updates({ userId }: { userId: string }) {
  const post = useQuery(whatsNewOptions(userId));
  // An Admin viewing as a member must never mark an update as read for them.
  const viewing = useQuery(viewAsCurrentOptions);
  const [closed, setClosed] = useState(false);
  const client = useQueryClient();
  const wanted = Boolean(post.data) && !closed && viewing.data?.active === false;
  const clear = useNothingElseOpen(wanted);
  if (!post.data || !wanted || !clear) return null;
  const current = post.data;

  function close() {
    setClosed(true);
    // If this save fails the list simply shows once more on the next visit.
    void supabase.from("whats_new_seen").upsert({ user_id: userId, post_id: current.id, seen_at: new Date().toISOString() }, { onConflict: "user_id" })
      .then(({ error }) => { if (!error) client.setQueryData(whatsNewOptions(userId).queryKey, null); });
  }

  return <Dialog.Root open onOpenChange={(open) => { if (!open) close(); }}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[80] bg-background/90" /><Dialog.Content aria-describedby="whats-new-description" className="fixed top-1/2 left-1/2 z-[81] max-h-[92dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto">
    <div className="w-full rounded-lg border border-border bg-card p-5 sm:p-8">
      <Sparkles className="size-7 text-primary" aria-hidden />
      <p className="mt-5 font-mono text-xs text-primary uppercase">New this week</p>
      <Dialog.Title className="mt-2 font-display text-2xl font-semibold break-words">{current.title}</Dialog.Title>
      <Dialog.Description id="whats-new-description" className="mt-3 text-sm leading-6 text-muted-foreground break-words">{current.intro || "Here is what has been added since your last visit."}</Dialog.Description>
      <ExampleBadges post={current} />
      <ul className="mt-5 space-y-4">
        {current.items.map((item) => <li key={item.title} className="border-l-2 border-primary pl-4">
          <p className="font-semibold break-words">{item.title}</p>
          {item.text ? <p className="mt-1 text-sm leading-6 text-muted-foreground break-words">{item.text}</p> : null}
        </li>)}
      </ul>
      <Button type="button" className="mt-7 h-11 w-full" onClick={close}>Got it</Button>
    </div>
  </Dialog.Content></Dialog.Portal></Dialog.Root>;
}

function ExampleBadges({ post }: { post: WhatsNewPost }) {
  const { data } = useQuery({ ...badgesOptions, enabled: post.badgeIds.length > 0 });
  const badges = post.badgeIds.flatMap((id) => data?.find((badge) => badge.id === id) ?? []);
  if (!badges.length) return null;
  return <ul aria-label="Example badges" className="mt-5 flex flex-wrap justify-center gap-4 rounded-2xl bg-background/60 p-4">
    {badges.map((badge) => <li key={badge.id} className="flex w-20 flex-col items-center gap-1.5 text-center">
      <BadgeImage badge={badge} className="size-14" />
      <span className="text-xs leading-tight text-muted-foreground break-words">{badge.name}</span>
    </li>)}
  </ul>;
}
