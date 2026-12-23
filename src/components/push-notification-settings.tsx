import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Mail } from "lucide-react";
import { useAccountSession } from "./account-session";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { myAccountOptions } from "@/lib/account-queries";
import { isRealEmail } from "@/lib/account-schema";
import { setupStatusOptions } from "@/lib/setup-status";
import { disablePush, enablePush, pushEnabledOnThisDevice, PUSH_CHANGED_EVENT, PUSH_STATUS_MESSAGE } from "@/lib/push-notifications";
import { registerPushDevice, removePushDevice, sendTestPush } from "@/lib/push-notifications.functions";

export function PushNotificationSettings() {
  const register = useServerFn(registerPushDevice);
  const remove = useServerFn(removePushDevice);
  const sendTest = useServerFn(sendTestPush);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const read = () => { void pushEnabledOnThisDevice().then(setEnabled); };
    read();
    window.addEventListener(PUSH_CHANGED_EVENT, read);
    return () => window.removeEventListener(PUSH_CHANGED_EVENT, read);
  }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true); setStatus(""); setError("");
    try { await action(); } catch { setError(PUSH_STATUS_MESSAGE.failed); } finally { setBusy(false); }
  }
  const turnOn = () => run(async () => {
    const result = await enablePush();
    if (result.status !== "registered") { setError(PUSH_STATUS_MESSAGE[result.status]); return; }
    const saved = await register({ data: { token: result.token } });
    if (!saved.success) { await disablePush().catch(() => null); setEnabled(false); setError(PUSH_STATUS_MESSAGE.failed); return; }
    setEnabled(true); setStatus(PUSH_STATUS_MESSAGE.registered);
  });
  const turnOff = () => run(async () => {
    const token = await disablePush();
    if (token) await remove({ data: { token } });
    setEnabled(false); setStatus("Notifications are off for this device.");
  });
  const test = () => run(async () => {
    const result = await sendTest();
    if (result.success) setStatus("Test notification sent. It should appear in a few seconds.");
    else setError("The test notification could not be sent. Turn notifications off and on again, then retry.");
  });

  return <section id="notifications" className="mt-10 scroll-mt-24 border-t border-border pt-8">
    <h2 className="flex items-center gap-3 font-display text-2xl"><Bell className="text-primary" /> Notifications</h2>
    <p className="mt-3 text-sm leading-6 text-muted-foreground">Get an alert on this device when something needs your attention. Alerts never include message, order or member details. Turning this on registers this device with Google's notification service; you can turn it off here at any time. In the TRS phone app, alerts are switched on for you when you log in, and stay off once you turn them off here.</p>
    <div className="mt-5 flex flex-wrap gap-2">
      {enabled
        ? <><Button type="button" variant="outline" disabled={busy} onClick={turnOff}>Turn off notifications</Button><Button type="button" disabled={busy} onClick={test}>Send a test notification</Button></>
        : <Button type="button" disabled={busy} onClick={turnOn}>Turn on notifications</Button>}
    </div>
    {status && <p role="status" className="mt-4 text-sm text-primary">{status}</p>}
    {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
    <EmailNotificationSetting />
  </section>;
}

/** Second, account-wide channel: the same fixed-wording alerts sent to the member's confirmed email. */
function EmailNotificationSetting() {
  const user = useAccountSession();
  const account = useQuery(myAccountOptions);
  const options = setupStatusOptions(user?.id ?? "");
  const setup = useQuery({ ...options, enabled: Boolean(user) });
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const hasEmail = isRealEmail(account.data?.email);
  const enabled = setup.data?.emailNotifications === true;

  async function change(next: boolean) {
    setBusy(true); setError("");
    try {
      const { data, error: saveError } = await supabase.rpc("set_email_notifications", { _enabled: next });
      if (saveError) { setError(next ? "Email notifications could not be turned on. Confirm your email address first, then try again." : "Email notifications could not be turned off. Please try again."); return; }
      client.setQueryData(options.queryKey, (old) => old ? { ...old, emailNotifications: data === true } : old);
    } catch { setError("Email notifications could not be changed. Please try again."); }
    finally { setBusy(false); }
  }

  return <div className="mt-8 rounded-lg border border-border p-5">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
      <label htmlFor="email-notifications" className="flex min-w-0 items-center gap-3 font-medium"><Mail className="size-5 shrink-0 text-primary" aria-hidden /><span className="min-w-0">Email notifications</span></label>
      <Switch id="email-notifications" checked={enabled} disabled={busy || !setup.data || (!hasEmail && !enabled)} onCheckedChange={(next) => { void change(next); }} />
    </div>
    <p className="mt-3 text-sm leading-6 text-muted-foreground">Get the same alerts by email, on every device, without relying on your browser. Emails say only that something needs your attention, never who sent a message or what it says, and you get at most one email per kind of alert each hour. Anyone who can read your inbox will see that the email came from TRS.</p>
    {hasEmail
      ? <p className="mt-2 break-all text-sm text-muted-foreground">Sent to {account.data?.email}</p>
      : <p className="mt-2 text-sm text-primary">Add and confirm your email address below to use this.</p>}
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
  </div>;
}
