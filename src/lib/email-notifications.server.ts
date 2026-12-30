import { pushEventMessage } from "./push-notifications";

/** Emails per run: keeps the minute job well inside the server's limit on outgoing requests. */
export const EMAIL_BATCH_LIMIT = 20;
const SITE_URL = "https://trshub.info";

type ClaimedEmail = { user_id: string; kind: string; email: string; queued_at: string };
type EmailOutboxClient = {
  rpc: (fn: "claim_email_outbox", args: { _limit: number }) => PromiseLike<{ data: ClaimedEmail[] | null; error: unknown }>;
};
type EmailData = { title: string; body: string; url: string; icon?: "success" | "warning" };
/** Which animated picture a queued email carries; the rest have none. */
const EMAIL_ICONS: Record<string, "success" | "warning"> = {
  order_accepted: "success", order_shipped: "success", raffle_winner: "success", invite_access: "success",
  order_declined: "warning", order_cancelled: "warning", dispute_opened: "warning",
};
type SendEmail = (to: string, data: EmailData, idempotencyKey: string) => Promise<boolean>;

async function sendNotificationEmail(to: string, data: EmailData, idempotencyKey: string) {
  const { sendTemplateEmail } = await import("./email-templates/send-email");
  return (await sendTemplateEmail("member-notification", to, { templateData: data, idempotencyKey })).sent;
}

/** Sends one bounded batch of queued emails. Each is tried once and carries the same fixed wording as device alerts. */
export async function deliverQueuedEmails(admin: EmailOutboxClient, send: SendEmail = sendNotificationEmail) {
  const { data, error } = await admin.rpc("claim_email_outbox", { _limit: EMAIL_BATCH_LIMIT });
  if (error || !data) throw new Error("Queued emails could not be claimed.");
  let sent = 0; let failed = 0;
  for (const row of data) {
    const message = pushEventMessage(row.kind);
    if (!message) continue;
    const key = `member-notification:${row.user_id}:${row.kind}:${row.queued_at}`;
    // Never log the address or the reason text: a failed email is simply counted.
    const ok = await send(row.email, { title: message.title, body: message.body, url: `${SITE_URL}${message.path}`, ...(EMAIL_ICONS[row.kind] ? { icon: EMAIL_ICONS[row.kind]! } : {}) }, key).catch(() => false);
    if (ok) sent += 1; else failed += 1;
  }
  return { sent, failed };
}
