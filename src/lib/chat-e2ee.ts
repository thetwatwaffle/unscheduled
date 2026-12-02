import * as sdk from "matrix-js-sdk";

export type ChatSession = { homeserver: string; userId: string; accessToken: string; deviceId: string };
export type ChatMessage = { id: string; sender: string; body: string; timestamp: number };

/** Browser-only: connect to the member's chat server with end-to-end encryption enabled. */
export async function startChatClient(session: ChatSession): Promise<sdk.MatrixClient> {
  const client = sdk.createClient({ baseUrl: session.homeserver, userId: session.userId, accessToken: session.accessToken, deviceId: session.deviceId });
  await client.initRustCrypto({ cryptoDatabasePrefix: `trs-chat:${session.userId}:${session.deviceId}` });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("The chat server took too long to respond.")), 40000);
    const onSync = (state: string) => { if (state === "PREPARED") { clearTimeout(timer); resolve(); } };
    client.on(sdk.ClientEvent.Sync, onSync);
    client.startClient({ initialSyncLimit: 20 });
  });
  return client;
}

/** Creates an encrypted one-to-one room. Message text never leaves this browser unencrypted. */
export async function createPrivateRoom(client: sdk.MatrixClient, otherUserId: string) {
  const created = await client.createRoom({
    invite: [otherUserId],
    is_direct: true,
    visibility: sdk.Visibility.Private,
    name: "Private message",
    initial_state: [{ type: "m.room.encryption", state_key: "", content: { algorithm: "m.megolm.v1.aes-sha2" } }],
  });
  return created.room_id;
}

export async function sendPrivateMessage(client: sdk.MatrixClient, roomId: string, body: string) {
  await client.sendTextMessage(roomId, body);
}

export function roomMessages(client: sdk.MatrixClient, roomId: string): ChatMessage[] {
  const room = client.getRoom(roomId);
  if (!room) return [];
  return room.getLiveTimeline().getEvents()
    .filter((event) => event.getType() === "m.room.message" && !event.isRedacted() && !event.isSending())
    .map((event) => ({ id: event.getId() ?? "", sender: event.getSender() ?? "", body: String(event.getContent()["body"] ?? ""), timestamp: event.getTs() }));
}

export function watchRoom(client: sdk.MatrixClient, roomId: string, onChange: () => void) {
  const onTimeline = (_event: sdk.MatrixEvent, room: sdk.Room | undefined) => { if (room?.roomId === roomId) onChange(); };
  client.on(sdk.RoomEvent.Timeline, onTimeline);
  const timer = setInterval(onChange, 2000);
  return () => {
    clearInterval(timer);
    client.removeListener(sdk.RoomEvent.Timeline, onTimeline);
  };
}
