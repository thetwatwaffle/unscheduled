/** One draft per account and device. No art, session tokens or personal data saved with it. */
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
export async function loadDraft(account: string): Promise<RoomDraft | null> {
  const db = await open();
  try {
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).get(account);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      tx.onabort = () => reject(tx.error);
    });
    return raw === undefined ? null : parseDraft(raw);
  } finally { db.close(); }
}
export async function saveDraft(account: string, draft: RoomDraft): Promise<void> {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
      tx.objectStore(STORE).put(draft, account);
    });
  } finally { db.close(); }
}
