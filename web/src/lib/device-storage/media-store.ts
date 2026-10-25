"use client";

const DB_NAME = "brahma-device-media";
const DB_VERSION = 1;
const STORE_NAME = "media";

export type DeviceMediaRecord = {
  id: string;
  userId: string;
  projectId: string;
  mediaType: "video" | "audio" | "image" | "other";
  mimeType: string;
  fileName: string;
  size: number;
  createdAt: number;
  blob: Blob;
};

type SaveDeviceMediaInput = {
  id: string;
  userId: string;
  projectId: string;
  mediaType: DeviceMediaRecord["mediaType"];
  fileName: string;
  blob: Blob;
};

function requireBrowser(): void {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    throw new Error("Device storage is not supported in this environment.");
  }
}

function openDatabase(): Promise<IDBDatabase> {
  requireBrowser();

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, {
          keyPath: "id",
        });

        store.createIndex("userId", "userId", { unique: false });
        store.createIndex("projectId", "projectId", { unique: false });
        store.createIndex("userProject", ["userId", "projectId"], {
          unique: false,
        });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Could not open device storage."));
    request.onblocked = () =>
      reject(new Error("Device storage upgrade is blocked by another tab."));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Device storage request failed."));
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("Device storage transaction aborted."));
    transaction.onerror = () =>
      reject(transaction.error ?? new Error("Device storage transaction failed."));
  });
}

export async function saveDeviceMedia(
  input: SaveDeviceMediaInput,
): Promise<void> {
  if (!input.id.trim() || !input.userId.trim() || !input.projectId.trim()) {
    throw new Error("Media ID, user ID, and project ID are required.");
  }

  if (!(input.blob instanceof Blob)) {
    throw new Error("A valid media Blob is required.");
  }

  const database = await openDatabase();

  try {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const completion = transactionComplete(transaction);

    const record: DeviceMediaRecord = {
      id: `${input.userId}:${input.projectId}:${input.id}`,
      userId: input.userId,
      projectId: input.projectId,
      mediaType: input.mediaType,
      mimeType: input.blob.type || "application/octet-stream",
      fileName: input.fileName,
      size: input.blob.size,
      createdAt: Date.now(),
      blob: input.blob,
    };

    transaction.objectStore(STORE_NAME).put(record);
    await completion;
  } catch (error) {
    if (error instanceof DOMException && error.name === "QuotaExceededError") {
      throw new Error(
        "Device storage is full. Free up space or remove media you no longer need.",
      );
    }

    throw error;
  } finally {
    database.close();
  }
}

export async function getDeviceMedia(
  userId: string,
  projectId: string,
  mediaId: string,
): Promise<DeviceMediaRecord | null> {
  if (!userId.trim() || !projectId.trim() || !mediaId.trim()) {
    throw new Error("User ID, project ID, and media ID are required.");
  }

  const database = await openDatabase();

  try {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const completion = transactionComplete(transaction);
    const key = `${userId}:${projectId}:${mediaId}`;

    const result = await requestResult<DeviceMediaRecord | undefined>(
      transaction.objectStore(STORE_NAME).get(key),
    );

    await completion;

    if (!result || result.userId !== userId || result.projectId !== projectId) {
      return null;
    }

    return result;
  } finally {
    database.close();
  }
}

export async function listProjectMedia(
  userId: string,
  projectId: string,
): Promise<DeviceMediaRecord[]> {
  if (!userId.trim() || !projectId.trim()) {
    throw new Error("User ID and project ID are required.");
  }

  const database = await openDatabase();

  try {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const completion = transactionComplete(transaction);

    const records = await requestResult<DeviceMediaRecord[]>(
      transaction
        .objectStore(STORE_NAME)
        .index("userProject")
        .getAll([userId, projectId]),
    );

    await completion;

    return records.filter(
      (record) =>
        record &&
        record.userId === userId &&
        record.projectId === projectId &&
        record.blob instanceof Blob,
    );
  } finally {
    database.close();
  }
}

export async function deleteDeviceMedia(
  userId: string,
  projectId: string,
  mediaId: string,
): Promise<void> {
  if (!userId.trim() || !projectId.trim() || !mediaId.trim()) {
    throw new Error("User ID, project ID, and media ID are required.");
  }

  const database = await openDatabase();

  try {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const completion = transactionComplete(transaction);
    const store = transaction.objectStore(STORE_NAME);
    const key = `${userId}:${projectId}:${mediaId}`;

    const request = store.get(key);

    request.onsuccess = () => {
      const existing = request.result as DeviceMediaRecord | undefined;

      if (existing?.userId === userId && existing.projectId === projectId) {
        store.delete(key);
      }
    };

    await completion;
  } finally {
    database.close();
  }
}
