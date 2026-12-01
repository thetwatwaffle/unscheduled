export const MEMBER_HEARTBEAT_MS = 30_000;
export const MAX_MEMBER_INTERVAL_MS = 45_000;

export function shouldTrackMemberTime(signedIn: boolean, memberPage: boolean, visible: boolean) {
  return signedIn && memberPage && visible;
}

// Mirror the database's bounded interval union for focused rule tests.
export function memberIntervalCredit(now: number, previousPing: number | null, accountedUntil: number | null, elapsedMs: number) {
  if (previousPing === null || now - previousPing > 60_000) return 0;
  const duration = Math.min(Math.max(0, elapsedMs), Math.max(0, now - previousPing), MAX_MEMBER_INTERVAL_MS);
  return Math.max(0, now - Math.max(now - duration, accountedUntil ?? now - duration));
}

export function memberTimeParts(milliseconds: number) {
  const minutes = Math.floor(Math.max(0, milliseconds) / 60_000);
  return { days: Math.floor(minutes / 1440), hours: Math.floor((minutes % 1440) / 60), minutes: minutes % 60 };
}

export function formatMemberTime(milliseconds: number) {
  const time = memberTimeParts(milliseconds);
  return `${time.days ? `${time.days}d ` : ""}${time.hours}h ${String(time.minutes).padStart(2, "0")}m`;
}