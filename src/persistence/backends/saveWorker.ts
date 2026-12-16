/**
 * OPFS Save Worker — pure transport (Phase 8).
 *
 * The worker serializes writes/reads of pre-validated envelope JSON strings.
 * Semantic validation (schema, version gate, integrity) never runs here — it
 * lives in the shared facade so both backends apply identical rules.
 *
 * Write honesty: sync-access-handle truncate+write is NOT atomic. What holds:
 * the single-threaded worker fully serializes writes per slot, and corrupt
 * payloads are detected by facade validation on load. No stronger claim.
 */

interface TransportRequest {
  type: string;
  slotId?: number;
  envelopeJson?: string;
  requestId: number;
}

function isValidSlot(slot: unknown): slot is number {
  return slot === 0 || slot === 1 || slot === 2;
}

self.onmessage = async (e: MessageEvent<TransportRequest>) => {
  const { type, slotId, envelopeJson, requestId } = e.data;

  try {
    if (type === "SAVE_GAME") {
      if (!isValidSlot(slotId)) throw new Error(`invalid slot ${String(slotId)}`);
      if (typeof envelopeJson !== "string") throw new Error("envelopeJson must be a string");
      await handleSave(slotId, envelopeJson);
      self.postMessage({ type: "SUCCESS", requestId, payload: true });
    } else if (type === "LOAD_GAME") {
      if (!isValidSlot(slotId)) throw new Error(`invalid slot ${String(slotId)}`);
      const json = await handleLoad(slotId);
      self.postMessage({ type: "SUCCESS", requestId, payload: json });
    } else if (type === "LIST_SAVES") {
      const slots = await handleList();
      self.postMessage({ type: "SUCCESS", requestId, payload: slots });
    } else if (type === "DELETE_SAVE") {
      if (!isValidSlot(slotId)) throw new Error(`invalid slot ${String(slotId)}`);
      await handleDelete(slotId);
      self.postMessage({ type: "SUCCESS", requestId, payload: true });
    } else {
      throw new Error(`unknown request type '${type}'`);
    }
  } catch (error) {
    self.postMessage({ type: "ERROR", message: (error as Error).message, requestId });
  }
};

async function handleSave(slotId: number, envelopeJson: string) {
  const root = await navigator.storage.getDirectory();
  const fileHandle = await root.getFileHandle(`slot_${slotId}.sb`, { create: true });

  // @ts-expect-error - createSyncAccessHandle is only in Workers
  const accessHandle = await fileHandle.createSyncAccessHandle();

  try {
    const buffer = new TextEncoder().encode(envelopeJson);
    accessHandle.truncate(0);
    accessHandle.write(buffer, { at: 0 });
    accessHandle.flush();
  } finally {
    accessHandle.close();
  }
}

async function handleLoad(slotId: number): Promise<string | null> {
  const root = await navigator.storage.getDirectory();
  let fileHandle;
  try {
    fileHandle = await root.getFileHandle(`slot_${slotId}.sb`);
  } catch {
    return null; // slot empty
  }

  // @ts-expect-error - createSyncAccessHandle is only in Workers
  const accessHandle = await fileHandle.createSyncAccessHandle();

  try {
    const fileSize = accessHandle.getSize();
    if (fileSize === 0) return null;
    const buffer = new DataView(new ArrayBuffer(fileSize));
    accessHandle.read(buffer, { at: 0 });
    return new TextDecoder().decode(buffer);
  } finally {
    accessHandle.close();
  }
}

async function handleList(): Promise<number[]> {
  const root = await navigator.storage.getDirectory();
  const slots: number[] = [];
  for await (const key of root.keys()) {
    const match = /^slot_([0-2])\.sb$/.exec(key);
    if (match) slots.push(Number(match[1]));
  }
  return slots.sort();
}

async function handleDelete(slotId: number) {
  const root = await navigator.storage.getDirectory();
  try {
    await root.removeEntry(`slot_${slotId}.sb`);
  } catch {
    // already absent — deletion is idempotent
  }
}
