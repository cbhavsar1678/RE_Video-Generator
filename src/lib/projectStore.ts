import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "./firebase";
import {
  isIdbRef,
  resolveMediaRefToDataUrl,
  resolveMediaRefToUrl,
  storeDataUrlInVault,
} from "./mediaVault";
import {
  EXPORT_PRESETS,
  type AspectRatioMode,
  type CameraMotionPreset,
  type ExportPresetId,
  type MusicTrackId,
  type ProjectMediaItem,
  type WalkthroughProject,
} from "../walkthrough/config";

export interface SavedProjectSummary {
  id: string;
  source: "cloud" | "local";
  project: WalkthroughProject;
  updatedAtMs: number;
  createdAtMs: number;
}

const LOCAL_STORAGE_KEY = "walkthrough_studio_projects_v1";

const VALID_PRESET_IDS = new Set<string>(EXPORT_PRESETS.map((p) => p.id));
const VALID_RATIOS = new Set<string>(["16:9", "9:16", "1:1"]);
const VALID_MUSIC_TRACKS = new Set<string>([
  "upbeat-promo",
  "luxury-piano",
  "warm-acoustic",
  "cinematic-ambient",
  "custom",
]);
const VALID_MOTIONS = new Set<string>([
  "zoom-in",
  "zoom-out",
  "pan-left",
  "pan-right",
  "tilt-up",
  "tilt-down",
]);

function clampNum(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function sanitizeStr(v: string | null | undefined, maxLen: number): string {
  return String(v ?? "").slice(0, maxLen);
}

/**
 * Strictly sanitizes a project into the exact schema required by
 * firebase-blueprint.json and firestore.rules before any Firestore write.
 */
function buildValidatedPayload(project: WalkthroughProject) {
  const totalDurationSec = clampNum(project.totalDurationSec, 10, 60);
  const introDurationSec = clampNum(project.introDurationSec, 1, 10);
  const outroDurationSec = clampNum(project.outroDurationSec, 2, 12);
  const trimEndSec = clampNum(project.trimEndSec || totalDurationSec, 1, totalDurationSec);
  const trimStartSec = clampNum(project.trimStartSec, 0, Math.max(0, trimEndSec - 0.5));

  const safePreset: ExportPresetId = VALID_PRESET_IDS.has(project.exportPresetId)
    ? project.exportPresetId
    : "youtube-hd-16x9";
  const safeRatio: AspectRatioMode = VALID_RATIOS.has(project.aspectRatio)
    ? project.aspectRatio
    : "16:9";

  const mediaItems = project.mediaItems.slice(0, 24).map((item, idx) => {
    const cleanId =
      item.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 120) || `media_${idx}_${Date.now()}`;
    const entry: Record<string, unknown> = {
      id: cleanId,
      category: item.category === "interior" ? "interior" : "exterior",
      title: sanitizeStr(item.title, 120),
      imageRef: sanitizeStr(item.imageRef || item.imageSrc, 300),
    };
    if (item.motion && VALID_MOTIONS.has(item.motion)) {
      entry.motion = item.motion;
    }
    if (typeof item.minOverscan === "number" && Number.isFinite(item.minOverscan)) {
      entry.minOverscan = clampNum(item.minOverscan, 1, 1.5);
    }
    return entry;
  });

  const projectName = sanitizeStr(project.projectName.trim() || "Untitled Project", 120);

  return {
    projectName,
    brandName: sanitizeStr(project.brandName, 120),
    locationLine: sanitizeStr(project.locationLine, 160),
    propertyTagline: sanitizeStr(project.propertyTagline, 160),
    logoRef: sanitizeStr(project.logoRef || project.logoSrc || "", 300),
    introImageRef: sanitizeStr(project.introImageRef || project.introImageSrc || "", 300),
    outroImageRef: sanitizeStr(project.outroImageRef || project.outroImageSrc || "", 300),
    mediaItems,
    totalDurationSec,
    introDurationSec,
    outroDurationSec,
    trimStartSec,
    trimEndSec,
    aspectRatio: safeRatio,
    exportPresetId: safePreset,
    bottomText: sanitizeStr(project.bottomText, 160),
    outroLine1: sanitizeStr(project.outroLine1, 160),
    outroLine2: sanitizeStr(project.outroLine2, 160),
    voiceoverScript: sanitizeStr(project.voiceoverScript, 800),
    voiceName: (project.voiceName === "Zephyr" ? "Zephyr" : "Kore") as "Kore" | "Zephyr",
    voiceTone: (project.voiceTone === "calm" ? "calm" : "excited") as "excited" | "calm",
    voicePlaybackRate: clampNum(project.voicePlaybackRate, 0.75, 1.4),
    voiceStartOffsetSec: clampNum(project.voiceStartOffsetSec, 0, 10),
    ambientMusicEnabled: Boolean(project.ambientMusicEnabled),
    ambientMusicVolume: clampNum(project.ambientMusicVolume, 0, 1),
    musicTrackId: (VALID_MUSIC_TRACKS.has(project.musicTrackId)
      ? project.musicTrackId
      : "upbeat-promo") as MusicTrackId,
    showSubtleCaptions: Boolean(project.showSubtleCaptions),
    keepCornerLogoOnOutro: Boolean(project.keepCornerLogoOnOutro),
  };
}

export async function hydrateProjectMediaUrls(
  project: WalkthroughProject
): Promise<WalkthroughProject> {
  const [logoSrc, introImageSrc, outroImageSrc] = await Promise.all([
    resolveMediaRefToUrl(project.logoRef || project.logoSrc),
    resolveMediaRefToUrl(project.introImageRef || project.introImageSrc),
    resolveMediaRefToUrl(project.outroImageRef || project.outroImageSrc),
  ]);

  const mediaItems: ProjectMediaItem[] = await Promise.all(
    project.mediaItems.map(async (item) => {
      const resolved = await resolveMediaRefToUrl(item.imageRef || item.imageSrc);
      return {
        ...item,
        imageSrc: resolved || item.imageSrc || "",
      };
    })
  );

  return {
    ...project,
    logoSrc,
    introImageSrc,
    outroImageSrc,
    mediaItems,
  };
}

function docDataToProject(id: string, data: Record<string, unknown>): WalkthroughProject {
  const rawItems = Array.isArray(data.mediaItems) ? data.mediaItems : [];
  const mediaItems: ProjectMediaItem[] = rawItems.map((raw, idx) => {
    const r = (raw || {}) as Record<string, unknown>;
    const ref = String(r.imageRef ?? "");
    return {
      id: String(r.id ?? `item_${idx}`),
      category: r.category === "interior" ? "interior" : "exterior",
      title: String(r.title ?? ""),
      imageRef: ref,
      imageSrc: ref,
      motion: VALID_MOTIONS.has(String(r.motion))
        ? (String(r.motion) as CameraMotionPreset)
        : undefined,
      minOverscan: typeof r.minOverscan === "number" ? r.minOverscan : undefined,
    };
  });

  const totalDurationSec = Number(data.totalDurationSec) || 20;
  const trimEndSec = Number(data.trimEndSec) || totalDurationSec;
  const trimStartSec = Number(data.trimStartSec) || 0;

  return {
    id,
    projectName: String(data.projectName ?? "Untitled Project"),
    brandName: String(data.brandName ?? ""),
    locationLine: String(data.locationLine ?? ""),
    propertyTagline: String(data.propertyTagline ?? ""),
    logoRef: String(data.logoRef ?? ""),
    logoSrc: String(data.logoRef ?? "") || null,
    introImageRef: String(data.introImageRef ?? ""),
    introImageSrc: String(data.introImageRef ?? "") || null,
    outroImageRef: String(data.outroImageRef ?? ""),
    outroImageSrc: String(data.outroImageRef ?? "") || null,
    mediaItems,
    totalDurationSec,
    introDurationSec: Number(data.introDurationSec) || 3,
    outroDurationSec: Number(data.outroDurationSec) || 5,
    trimStartSec,
    trimEndSec,
    aspectRatio: VALID_RATIOS.has(String(data.aspectRatio))
      ? (String(data.aspectRatio) as AspectRatioMode)
      : "16:9",
    exportPresetId: VALID_PRESET_IDS.has(String(data.exportPresetId))
      ? (String(data.exportPresetId) as ExportPresetId)
      : "youtube-hd-16x9",
    bottomText: String(data.bottomText ?? ""),
    outroLine1: String(data.outroLine1 ?? ""),
    outroLine2: String(data.outroLine2 ?? ""),
    voiceoverScript: String(data.voiceoverScript ?? ""),
    voiceName: data.voiceName === "Zephyr" ? "Zephyr" : "Kore",
    voiceTone: data.voiceTone === "calm" ? "calm" : "excited",
    voicePlaybackRate: Number(data.voicePlaybackRate) || 1.12,
    voiceStartOffsetSec: Number(data.voiceStartOffsetSec) || 1.0,
    ambientMusicEnabled: data.ambientMusicEnabled !== false,
    ambientMusicVolume:
      typeof data.ambientMusicVolume === "number" ? data.ambientMusicVolume : 0.55,
    musicTrackId: VALID_MUSIC_TRACKS.has(String(data.musicTrackId))
      ? (String(data.musicTrackId) as MusicTrackId)
      : "upbeat-promo",
    showSubtleCaptions: data.showSubtleCaptions !== false,
    keepCornerLogoOnOutro: Boolean(data.keepCornerLogoOnOutro),
  };
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === "number") return val;
  if (typeof val === "string") {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? Date.now() : parsed;
  }
  return Date.now();
}

// =========================================================================
// Cloud Firestore CRUD (Authenticated & Verified Users)
// =========================================================================

export async function listProjectsFromFirestore(
  uid: string
): Promise<SavedProjectSummary[]> {
  const path = "projects";
  try {
    const q = query(
      collection(db, path),
      where("ownerId", "==", uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const results: SavedProjectSummary[] = [];
    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>;
      const rawProj = docDataToProject(d.id, data);
      const hydrated = await hydrateProjectMediaUrls(rawProj);
      results.push({
        id: d.id,
        source: "cloud",
        project: hydrated,
        createdAtMs: timestampToMs(data.createdAt),
        updatedAtMs: timestampToMs(data.updatedAt),
      });
    }
    return results.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveProjectToFirestore(
  uid: string,
  project: WalkthroughProject,
  existingId?: string
): Promise<SavedProjectSummary> {
  const sanitized = buildValidatedPayload(project);
  const projectId =
    existingId && /^[a-zA-Z0-9_-]{1,128}$/.test(existingId)
      ? existingId
      : `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const docPath = `projects/${projectId}`;

  try {
    if (existingId) {
      await updateDoc(doc(db, "projects", projectId), {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, "projects", projectId), {
        ownerId: uid,
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const hydrated = await hydrateProjectMediaUrls({
      ...project,
      ...sanitized,
      id: projectId,
      logoSrc: project.logoSrc,
      introImageSrc: project.introImageSrc,
      outroImageSrc: project.outroImageSrc,
      mediaItems: project.mediaItems.slice(0, 24),
    });

    const now = Date.now();
    return {
      id: projectId,
      source: "cloud",
      project: hydrated,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      docPath
    );
  }
}

export async function deleteProjectFromFirestore(projectId: string): Promise<void> {
  const docPath = `projects/${projectId}`;
  try {
    await deleteDoc(doc(db, "projects", projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

// =========================================================================
// Local Workspace Storage (Seamless before Sign-In)
// =========================================================================

interface StoredLocalEntry {
  id: string;
  data: Record<string, unknown>;
  createdAtMs: number;
  updatedAtMs: number;
}

function readLocalRaw(): StoredLocalEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredLocalEntry[]) : [];
  } catch {
    return [];
  }
}

function writeLocalRaw(entries: StoredLocalEntry[]): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(entries.slice(0, 50)));
  } catch {
    // Ignore storage quota issues
  }
}

export async function listProjectsLocally(): Promise<SavedProjectSummary[]> {
  const entries = readLocalRaw();
  const out: SavedProjectSummary[] = [];
  for (const e of entries) {
    const rawProj = docDataToProject(e.id, e.data);
    const hydrated = await hydrateProjectMediaUrls(rawProj);
    out.push({
      id: e.id,
      source: "local",
      project: hydrated,
      createdAtMs: e.createdAtMs,
      updatedAtMs: e.updatedAtMs,
    });
  }
  return out.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export async function saveProjectLocally(
  project: WalkthroughProject,
  existingId?: string
): Promise<SavedProjectSummary> {
  const sanitized = buildValidatedPayload(project);
  const entries = readLocalRaw();
  const now = Date.now();
  const id = existingId || `local_${now}_${Math.random().toString(36).slice(2, 7)}`;

  const existingIdx = entries.findIndex((e) => e.id === id);
  const createdAtMs = existingIdx >= 0 ? entries[existingIdx].createdAtMs : now;

  const entry: StoredLocalEntry = {
    id,
    data: sanitized as unknown as Record<string, unknown>,
    createdAtMs,
    updatedAtMs: now,
  };

  if (existingIdx >= 0) {
    entries[existingIdx] = entry;
  } else {
    entries.unshift(entry);
  }
  writeLocalRaw(entries);

  const hydrated = await hydrateProjectMediaUrls({
    ...project,
    ...sanitized,
    id,
    logoSrc: project.logoSrc,
    introImageSrc: project.introImageSrc,
    outroImageSrc: project.outroImageSrc,
    mediaItems: project.mediaItems.slice(0, 24),
  });

  return {
    id,
    source: "local",
    project: hydrated,
    createdAtMs,
    updatedAtMs: now,
  };
}

export function deleteProjectLocally(projectId: string): void {
  const entries = readLocalRaw().filter((e) => e.id !== projectId);
  writeLocalRaw(entries);
}

export function countLocalProjects(): number {
  return readLocalRaw().length;
}

export async function syncLocalProjectsToCloud(uid: string): Promise<number> {
  const localProjects = await listProjectsLocally();
  if (localProjects.length === 0) return 0;

  let syncedCount = 0;
  for (const item of localProjects) {
    await saveProjectToFirestore(uid, { ...item.project, id: undefined });
    deleteProjectLocally(item.id);
    syncedCount += 1;
  }
  return syncedCount;
}

// =========================================================================
// Portable Project File Download & Import (.walkthrough.json)
// =========================================================================

interface PortableProjectBundle {
  format: "walkthrough-studio-project-v1";
  exportedAt: string;
  project: Record<string, unknown>;
  embeddedAssets: Record<string, string>;
}

export async function exportProjectBundleJson(
  project: WalkthroughProject
): Promise<string> {
  const sanitized = buildValidatedPayload(project);
  const embeddedAssets: Record<string, string> = {};

  const refsToEmbed = new Set<string>();
  if (isIdbRef(sanitized.logoRef)) refsToEmbed.add(sanitized.logoRef);
  if (isIdbRef(sanitized.introImageRef)) refsToEmbed.add(sanitized.introImageRef);
  if (isIdbRef(sanitized.outroImageRef)) refsToEmbed.add(sanitized.outroImageRef);
  for (const item of sanitized.mediaItems) {
    const ref = typeof item.imageRef === "string" ? item.imageRef : "";
    if (isIdbRef(ref)) refsToEmbed.add(ref);
  }

  for (const ref of refsToEmbed) {
    const dataUrl = await resolveMediaRefToDataUrl(ref);
    if (dataUrl) {
      embeddedAssets[ref] = dataUrl;
    }
  }

  const bundle: PortableProjectBundle = {
    format: "walkthrough-studio-project-v1",
    exportedAt: new Date().toISOString(),
    project: sanitized as unknown as Record<string, unknown>,
    embeddedAssets,
  };

  return JSON.stringify(bundle, null, 2);
}

export async function importProjectBundleJson(
  jsonText: string
): Promise<WalkthroughProject> {
  const parsed = JSON.parse(jsonText) as Partial<PortableProjectBundle>;
  if (!parsed || typeof parsed !== "object" || !parsed.project) {
    throw new Error("Invalid project backup file.");
  }

  const data = { ...parsed.project } as Record<string, unknown>;
  const embedded = parsed.embeddedAssets || {};
  const remapped = new Map<string, string>();

  for (const [oldRef, dataUrl] of Object.entries(embedded)) {
    if (typeof dataUrl === "string" && dataUrl.startsWith("data:image/")) {
      const stored = await storeDataUrlInVault(dataUrl);
      remapped.set(oldRef, stored.ref);
    }
  }

  const mapRef = (val: unknown): string => {
    const s = String(val ?? "");
    return remapped.get(s) ?? s;
  };

  data.logoRef = mapRef(data.logoRef);
  data.introImageRef = mapRef(data.introImageRef);
  data.outroImageRef = mapRef(data.outroImageRef);

  if (Array.isArray(data.mediaItems)) {
    data.mediaItems = data.mediaItems.map((raw) => {
      if (!raw || typeof raw !== "object") return raw;
      const item = { ...(raw as Record<string, unknown>) };
      item.imageRef = mapRef(item.imageRef);
      return item;
    });
  }

  const reconstructed = docDataToProject("", data);
  reconstructed.id = undefined;
  return hydrateProjectMediaUrls(reconstructed);
}

