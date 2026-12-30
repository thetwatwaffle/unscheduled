// Tournament voice chat: what the site asks the voice service (Daily) for. Browser-safe; no keys here.

/** One voice room per tournament, named by the tournament's own id. */
export const voiceRoomName = (tournamentId: string): string => `wd-${tournamentId.toLowerCase()}`;

const HOUR = 3600;
/** The room is kept alive this long past the latest join, then the voice service removes it. */
export const VOICE_ROOM_HOURS = 6;
/** One pass into the room lasts this long; a member still talking then presses Join voice again. */
export const VOICE_PASS_HOURS = 3;
export const VOICE_ROOM_MAX_PEOPLE = 25;

/** What a member may send: voice, an optional camera and an optional screen share (picture only, no computer sound). */
export const VOICE_CAN_SEND = ["audio", "video", "screenVideo"] as const;

/** Voice, optional camera and optional screen share, and nobody gets in without a pass from the site. */
export function voiceRoomSettings(nowSeconds: number) {
  return {
    privacy: "private" as const,
    properties: {
      exp: Math.floor(nowSeconds) + VOICE_ROOM_HOURS * HOUR,
      eject_at_room_exp: true,
      max_participants: VOICE_ROOM_MAX_PEOPLE,
      start_video_off: true,
      enable_chat: false,
      enable_screenshare: true,
      permissions: { canSend: [...VOICE_CAN_SEND] },
    },
  };
}

/** A member's pass into one room, under the username and member id the site looked up itself (the id lets the site tell who the priority speaker is). The microphone starts on (owner: "like Discord"); the camera starts off. */
export function voicePassSettings(roomName: string, userName: string, userId: string, nowSeconds: number) {
  return {
    properties: {
      room_name: roomName,
      user_name: userName.slice(0, 60),
      user_id: userId.slice(0, 36),
      exp: Math.floor(nowSeconds) + VOICE_PASS_HOURS * HOUR,
      eject_at_token_exp: true,
      is_owner: false,
      start_video_off: true,
      start_audio_off: false,
      enable_screenshare: true,
      permissions: { canSend: [...VOICE_CAN_SEND] },
    },
  };
}

export type VoicePass = { status: "ready"; url: string; token: string } | { status: "closed" } | { status: "unavailable" };

/** `id` is this one connection; `userId` is the member, as the site put it in their pass. */
export interface VoicePerson { id: string; userId: string; name: string; me: boolean; muted: boolean; camera: boolean; screen: boolean }

/** Who is in voice, me first, then by name. */
export const sortVoicePeople = (people: readonly VoicePerson[]): VoicePerson[] =>
  [...people].sort((a, b) => Number(b.me) - Number(a.me) || a.name.localeCompare(b.name));
