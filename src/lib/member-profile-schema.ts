import { z } from "zod";
export const memberProfileSchema = z.object({ bio: z.string().trim().max(2000), favoriteVendor: z.union([z.uuid(), z.literal("")]), favoriteProduct: z.union([z.uuid(), z.literal("")]) });
export function canAddFriend(owner: string, friend: string) { return owner !== friend; }
export function isMemberOnline(lastSeen: string, active: boolean, now: number) { return active && now - Date.parse(lastSeen) >= 0 && now - Date.parse(lastSeen) < 60_000; }