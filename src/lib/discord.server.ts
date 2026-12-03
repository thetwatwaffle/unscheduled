import { z } from "zod";

const guildId = "1542721281122902099";
const announcementChannelId = "1542721284084076637";
const channelSchema = z.object({ id: z.string(), guild_id: z.string(), name: z.string(), type: z.number() });
const memberSchema = z.object({ user: z.object({ id: z.string(), username: z.string() }), roles: z.array(z.string()) });
const messageSchema = z.object({ id: z.string(), channel_id: z.string() });

export class DiscordRequestError extends Error {
  constructor(public status: number, public body: string) {
    super(`Discord request failed [${status}]: ${body}`);
  }
}

export async function discordRequest(path: string, credentials: { gatewayKey: string; connectionKey: string }, body?: object) {
  const response = await fetch(`https://connector-gateway.lovable.dev/discord/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${credentials.gatewayKey}`,
      "X-Connection-Api-Key": credentials.connectionKey,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const errorBody = await response.text();
    // The body is a provider error, never the submitted announcement or credentials.
    console.error(`Discord request failed [${response.status}]: ${errorBody}`);
    throw new DiscordRequestError(response.status, errorBody);
  }
  return response.json() as Promise<unknown>;
}

type Credentials = Parameters<typeof discordRequest>[1];

export async function discordStatus(credentials: Credentials) {
  const channel = channelSchema.parse(await discordRequest(`channels/${announcementChannelId}`, credentials));
  if (channel.guild_id !== guildId || ![0, 5].includes(channel.type)) throw new Error("The configured Announcements channel is unavailable.");
  return { channelName: channel.name, guildName: "The Reference Standard" };
}

export async function sendDiscordAnnouncement(credentials: Credentials, payload: object) {
  await discordStatus(credentials);
  const message = messageSchema.parse(await discordRequest(`channels/${announcementChannelId}/messages`, credentials, payload));
  if (message.channel_id !== announcementChannelId) throw new Error("Discord returned an unexpected announcement destination.");
  return { messageUrl: `https://discord.com/channels/${guildId}/${announcementChannelId}/${message.id}` };
}

export async function checkDiscordMembership(credentials: Credentials, discordId: string) {
  try {
    const member = memberSchema.parse(await discordRequest(`guilds/${guildId}/members/${discordId}`, credentials));
    if (member.user.id !== discordId) throw new Error("Discord returned an unexpected member.");
    return { isMember: true, discordName: member.user.username };
  } catch (error) {
    if (error instanceof DiscordRequestError && error.status === 404) {
      const parsed = z.object({ code: z.number() }).safeParse(JSON.parse(error.body));
      if (parsed.success && parsed.data.code === 10007) return { isMember: false, discordName: null };
    }
    throw error;
  }
}