// The voice service (Daily), reached through the Lovable connector gateway. Server only: the keys never leave here.
import { voicePassSettings, voiceRoomSettings } from "./waffle-dash-voice";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/udc_daily";

async function daily(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<{ status: number; data: Record<string, unknown> | null }> {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["UDC_DAILY_API_KEY"];
  if (!lovableKey || !connectionKey) throw new Error("Voice service is not connected.");
  const response = await fetch(`${GATEWAY_URL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${lovableKey}`, "X-Connection-Api-Key": connectionKey, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  if (!response.ok && response.status !== 404) console.error(`Voice service request failed [${response.status}] ${method} ${path.split("/")[1] ?? ""}: ${text.slice(0, 300)}`);
  let data: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) data = parsed as Record<string, unknown>;
  } catch { /* not JSON */ }
  return { status: response.status, data };
}

/**
 * Makes sure the room exists (keeping it alive a few more hours) and issues one member's pass into it.
 * Null when the voice service refuses or cannot be reached.
 */
export async function openVoiceRoom(roomName: string, userName: string, userId: string): Promise<{ url: string; token: string } | null> {
  const now = Date.now() / 1000;
  const settings = voiceRoomSettings(now);
  const path = `/rooms/${encodeURIComponent(roomName)}`;
  let room = await daily("POST", path, settings);
  if (room.status === 404) {
    room = await daily("POST", "/rooms", { name: roomName, ...settings });
    // Two members joining at the same moment: the other one created it first.
    if (room.status >= 400) room = await daily("GET", path);
  }
  const url = room.status < 300 ? room.data?.["url"] : null;
  if (typeof url !== "string" || !url.startsWith("https://")) return null;
  const pass = await daily("POST", "/meeting-tokens", voicePassSettings(roomName, userName, userId, now));
  const token = pass.status < 300 ? pass.data?.["token"] : null;
  return typeof token === "string" && token ? { url, token } : null;
}

/** Removes a room at once. Used by checks; rooms otherwise remove themselves when they run out. */
export async function closeVoiceRoom(roomName: string): Promise<boolean> {
  return (await daily("DELETE", `/rooms/${encodeURIComponent(roomName)}`)).status < 300;
}

/** Usernames of the people in a room right now. Empty when nobody is there, the room does not exist yet, or the service cannot be reached. */
export async function voiceRoomPeople(roomName: string): Promise<string[]> {
  const { voiceNames } = await import("./chat-voice");
  const answer = await daily("GET", `/rooms/${encodeURIComponent(roomName)}/presence`);
  return answer.status < 300 ? voiceNames(answer.data?.["data"]) : [];
}
