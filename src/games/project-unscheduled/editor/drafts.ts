/** One draft per account and device. No art, session tokens or personal data saved with it. */
import { parseTilesetPack, type TilesetPack } from "./tilesetPack";
import { parseDraft, type RoomDraft } from "./roomDraft";

const DB = "unscheduled-map-studio";
const STORE = "drafts";
const open = (): Promise<IDBDatabase> => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
  request.onblocked = () => reject(new Error("Close another Map Studio tab and retry."));
});
async function read(key: IDBValidKey): Promise<unknown> {
  const db = await open();
  try {
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      tx.onabort = () => reject(tx.error);
    });
    return raw;
  } finally { db.close(); }
}
async function write(key: IDBValidKey, value: unknown): Promise<void> {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
      tx.objectStore(STORE).put(value, key);
    });
  } finally { db.close(); }
}

export async function loadDraft(account: string): Promise<RoomDraft | null> {
  const raw = await read(account);
  return raw === undefined ? null : parseDraft(raw);
}
export const saveDraft = (account: string, draft: RoomDraft) => write(account, draft);
// Local imported art is separate from room data and scoped to the signed-in account.
export async function loadTilesetPack(account: string): Promise<TilesetPack | null> {
  const raw = await read(["tileset", account]);
  return raw === undefined ? null : parseTilesetPack(raw);
}
export const saveTilesetPack = (account: string, pack: TilesetPack) => write(["tileset", account], pack);
