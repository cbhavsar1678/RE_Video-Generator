const DB_NAME = "walkthrough-media-vault";
const STORE_NAME = "blobs";
const IDB_PREFIX = "idb://";

const resolvedObjectUrls = new Map<string, string>();

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function isIdbRef(ref: string | null | undefined): ref is string {
  return typeof ref === "string" && ref.startsWith(IDB_PREFIX);
}

export async function storeFileInVault(file: Blob): Promise<{
  ref: string;
  objectUrl: string;
}> {
  const key = `asset_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const ref = `${IDB_PREFIX}${key}`;
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(file, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback to in-memory object URL if IndexedDB is unavailable
  }
  const objectUrl = URL.createObjectURL(file);
  resolvedObjectUrls.set(ref, objectUrl);
  return { ref, objectUrl };
}

export async function resolveMediaRefToUrl(
  ref: string | null | undefined
): Promise<string | null> {
  if (!ref) return null;
  if (!isIdbRef(ref)) return ref;

  const cached = resolvedObjectUrls.get(ref);
  if (cached) return cached;

  const key = ref.slice(IDB_PREFIX.length);
  try {
    const db = await openVaultDb();
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    resolvedObjectUrls.set(ref, url);
    return url;
  } catch {
    return null;
  }
}

/**
 * Converts any image URL (local asset or blob URL) into a compact base64 JPEG
 * suitable for fast Gemini multimodal photo analysis.
 */
export async function imageUrlToCompactJpegBase64(
  url: string,
  maxDim = 768
): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = "anonymous";
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Could not read image for AI analysis."));
    el.src = url;
  });

  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable for image compression.");
  ctx.drawImage(img, 0, 0, w, h);

  const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
  return dataUrl.split(",")[1] || "";
}

export async function resolveMediaRefToDataUrl(
  ref: string | null | undefined
): Promise<string | null> {
  if (!ref || !isIdbRef(ref)) return null;
  const key = ref.slice(IDB_PREFIX.length);
  try {
    const db = await openVaultDb();
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!blob) return null;
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function storeDataUrlInVault(dataUrl: string): Promise<{
  ref: string;
  objectUrl: string;
}> {
  const resp = await fetch(dataUrl);
  const blob = await resp.blob();
  return storeFileInVault(blob);
}

