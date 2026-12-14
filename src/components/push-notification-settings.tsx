import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { disablePush, enablePush, pushEnabledOnThisDevice, PUSH_STATUS_MESSAGE } from "@/lib/push-notifications";
import { registerPushDevice, removePushDevice, sendTestPush } from "@/lib/push-notifications.functions";

export function PushNotificationSettings() {
  const register = useServerFn(registerPushDevice);
  const remove = useServerFn(removePushDevice);
  const sendTest = useServerFn(sendTestPush);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => { void pushEnabledOnThisDevice().then(setEnabled); }, []);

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

  return <section className="mt-10 border-t border-border pt-8">
    <h2 className="flex items-center gap-3 font-display text-2xl"><Bell className="text-primary" /> Notifications</h2>
    <p className="mt-3 text-sm leading-6 text-muted-foreground">Get an alert on this device when something needs your attention. Alerts never include message, order or member details. Turning this on registers this device with Google's notification service; you can turn it off here at any time.</p>
    <div className="mt-5 flex flex-wrap gap-2">
      {enabled
        ? <><Button type="button" variant="outline" disabled={busy} onClick={turnOff}>Turn off notifications</Button><Button type="button" disabled={busy} onClick={test}>Send a test notification</Button></>
        : <Button type="button" disabled={busy} onClick={turnOn}>Turn on notifications</Button>}
    </div>
    {status && <p role="status" className="mt-4 text-sm text-primary">{status}</p>}
    {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
  </section>;
}
