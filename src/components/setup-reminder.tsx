import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronRight, ShieldCheck } from "lucide-react";
import { Button } from "./ui/button";
import { supabase } from "@/integrations/supabase/client";
import { pendingSetupSteps, SETUP_STEPS, setupStatusOptions } from "@/lib/setup-status";

/** Shown once per login until the member has finished every safety setup step. */
export function SetupReminder({ userId }: { userId: string }) {
  const options = setupStatusOptions(userId);
  const status = useQuery(options);
  const client = useQueryClient();
  const [passkeySupported, setPasskeySupported] = useState<boolean | null>(null);
  useEffect(() => { setPasskeySupported(typeof window.PublicKeyCredential === "function"); }, []);

  // A failed check never blocks the member; the reminder simply waits for the next login.
  if (!status.data || status.data.dismissed || passkeySupported === null) return null;
  const steps = pendingSetupSteps(status.data, passkeySupported);
  if (!steps.length) return null;

  function close() {
    client.setQueryData(options.queryKey, (old) => old ? { ...old, dismissed: true } : old);
    void supabase.rpc("dismiss_setup_reminder").then(() => null, () => null);
  }

  return <Dialog.Root open onOpenChange={(open) => { if (!open) close(); }}><Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[90] bg-background/90" /><Dialog.Content aria-describedby="setup-reminder-description" className="fixed left-1/2 top-1/2 z-[91] max-h-[95dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto">
    <div className="w-full rounded-lg border border-border bg-card p-5 sm:p-8">
      <ShieldCheck className="size-7 text-primary" aria-hidden />
      <p className="mt-5 font-mono text-xs uppercase text-primary">Finish setting up</p>
      <Dialog.Title className="mt-2 font-display text-2xl font-semibold">{steps.length === 1 ? "One step left" : `${steps.length} steps left`}</Dialog.Title>
      <Dialog.Description id="setup-reminder-description" className="mt-4 text-sm leading-6 text-muted-foreground">These keep your account private and make sure you do not miss anything. You will see this reminder each time you log in until they are done.</Dialog.Description>
      <ul className="mt-5 space-y-2">
        {steps.map((step) => <li key={step}>
          <Link to="/account" hash={SETUP_STEPS[step].hash} onClick={close} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md border border-border p-4 transition-colors hover:border-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
            <span className="min-w-0"><span className="block font-medium">{SETUP_STEPS[step].title}</span><span className="mt-1 block text-sm text-muted-foreground">{SETUP_STEPS[step].detail}</span></span>
            <ChevronRight className="size-5 shrink-0 text-primary" aria-hidden />
          </Link>
        </li>)}
      </ul>
      <Button type="button" variant="outline" className="mt-6 w-full" onClick={close}>Remind me next time</Button>
    </div>
  </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
