const GATEWAY_URL = "https://connector-gateway.lovable.dev/firebase_messaging";

/** The phone app opens this address when a notification is tapped; browsers use the path alone. */
const APP_ORIGIN = "https://trshub.info";

export type PushMessage = { title: string; body: string; path: string };
export type PushOutcome = "sent" | "stale" | "failed";

/** Sends one notification. Messages carry fixed wording only: never chat, order or member details. */
export async function sendPush(token: string, message: PushMessage): Promise<PushOutcome> {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["FIREBASE_MESSAGING_API_KEY"];
  if (!lovableKey || !connectionKey) throw new Error("Notifications are not configured.");
  const response = await fetch(`${GATEWAY_URL}/v1/projects/_/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": connectionKey, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { token, notification: { title: message.title, body: message.body }, data: { path: message.path, deepLink: `${APP_ORIGIN}${message.path}` } } }),
  });
  if (response.ok) return "sent";
  const body = await response.text();
  if (response.status === 404 || (response.status === 400 && /UNREGISTERED|INVALID_ARGUMENT/.test(body))) return "stale";
  console.error(`Notification send failed [${response.status}]: ${body.replaceAll(token, "[device]").slice(0, 500)}`);
  return "failed";
}

/** Devices per run: stays well inside the server's limit on outgoing requests. */
export const PUSH_BATCH_LIMIT = 40;

type OutboxClient = {
  rpc: (fn: "claim_push_outbox", args: { _limit: number }) => PromiseLike<{ data: { token: string; kind: string }[] | null; error: unknown }>;
  from: (table: "member_push_devices") => { delete: () => { in: (column: "token", values: string[]) => PromiseLike<{ error: unknown }> } };
};

/** Sends one bounded batch of queued alerts. Each alert is tried once; dead devices are forgotten. */
export async function deliverQueuedPushes(admin: OutboxClient, send: typeof sendPush = sendPush) {
  const { pushEventMessage } = await import("./push-notifications");
  const { data, error } = await admin.rpc("claim_push_outbox", { _limit: PUSH_BATCH_LIMIT });
  if (error || !data) throw new Error("Queued notifications could not be claimed.");
  const stale: string[] = [];
  let sent = 0; let failed = 0;
  for (const row of data) {
    const message = pushEventMessage(row.kind);
    if (!message) continue;
    const outcome = await send(row.token, message).catch(() => "failed" as const);
    if (outcome === "sent") sent += 1; else if (outcome === "stale") stale.push(row.token); else failed += 1;
  }
  if (stale.length) await admin.from("member_push_devices").delete().in("token", stale);
  return { sent, failed, removed: stale.length };
}
