export const UNUSED_IMAGE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export function imageEligibleForRemoval(unusedSince: string | null, inUse: boolean, now: number) {
  if (inUse || !unusedSince) return false;
  const timestamp = Date.parse(unusedSince);
  return Number.isFinite(timestamp) && now - timestamp >= UNUSED_IMAGE_RETENTION_MS;
}