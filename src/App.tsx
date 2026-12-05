import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  onAuthStateChanged,
  signOut,
  type User,
} from "firebase/auth";
import {
  Film,
  Loader2,
  FolderPlus,
  RotateCcw,
  RefreshCw,
  Download,
  CheckCircle2,
  AlertCircle,
  Save,
} from "lucide-react";
import { CinemaStage } from "./components/CinemaStage";
import { VoiceoverPanel } from "./components/VoiceoverPanel";
import { BackgroundMusicPanel } from "./components/BackgroundMusicPanel";
import { MediaManager } from "./components/MediaManager";
import {
  ProjectLibraryPanel,
  type AuthDomainIssue,
} from "./components/ProjectLibraryPanel";
import {
  buildWalkthroughScenes,
  createBlankProject,
  DEFAULT_BUNDLED_VOICEOVER_URL,
  DEFAULT_VOICEOVER_SCRIPT,
  getExportPresetById,
  SAMPLE_SAIVEN_PROJECT,
  VOICE_TONE_STYLES,
  type ExportPreset,
  type MusicTrackId,
  type ProjectMediaItem,
  type VoiceToneMode,
  type WalkthroughProject,
} from "./walkthrough/config";
import {
  loadProjectAssets,
  type LoadedAssetsMap,
} from "./walkthrough/renderer";
import {
  base64ToArrayBuffer,
  connectClearVoiceChain,
  exportWalkthroughVideo,
  scheduleAmbientSoundtrack,
} from "./walkthrough/audioEngine";
import {
  auth,
  consumePendingRedirectSignIn,
  FIREBASE_AUTH_DOMAINS_URL,
  signInWithGoogleResilient,
} from "./lib/firebase";
import { postJsonApi } from "./lib/apiClient";
import { storeFileInVault } from "./lib/mediaVault";
import {
  countLocalProjects,
  deleteProjectFromFirestore,
  deleteProjectLocally,
  exportProjectBundleJson,
  hydrateProjectMediaUrls,
  importProjectBundleJson,
  listProjectsFromFirestore,
  listProjectsLocally,
  saveProjectLocally,
  saveProjectToFirestore,
  syncLocalProjectsToCloud,
  type SavedProjectSummary,
} from "./lib/projectStore";

function titleFromFilename(filename: string, fallback: string): string {
  const base = filename.replace(/\.[^/.]+$/, "");
  const cleaned = base
    .replace(/[_-]+/g, " ")
    .replace(/\b(min|clean|img|dsc\d+)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return fallback;
  return cleaned
    .split(" ")
    .slice(0, 4)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function slugifyProjectName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "property-walkthrough";
}

export default function App() {
  // Firebase Auth & Recorded Projects Library State
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [savedProjects, setSavedProjects] = useState<SavedProjectSummary[]>([]);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(true);
  const [isSavingProject, setIsSavingProject] = useState(false);
  const [saveStatusMessage, setSaveStatusMessage] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [authDomainIssue, setAuthDomainIssue] = useState<AuthDomainIssue | null>(null);
  const [localPendingCount, setLocalPendingCount] = useState<number>(() =>
    countLocalProjects()
  );

  // Active Studio Project State
  const [project, setProject] = useState<WalkthroughProject>(SAMPLE_SAIVEN_PROJECT);
  const [motionSeed, setMotionSeed] = useState(0);
  const [assets, setAssets] = useState<LoadedAssetsMap>(new Map());
  const [assetsReady, setAssetsReady] = useState(false);

  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [viewMode, setViewMode] = useState<"live" | "rendered">("live");

  // Voiceover State
  const [voiceoverBase64, setVoiceoverBase64] = useState<string | null>(null);
  const [voiceoverMimeType, setVoiceoverMimeType] = useState<string>("audio/wav");
  const [voiceoverDurationSec, setVoiceoverDurationSec] = useState<number | null>(null);
  const [voiceoverLoading, setVoiceoverLoading] = useState(false);
  const [voiceoverError, setVoiceoverError] = useState<string | null>(null);
  const [generatedVoiceSig, setGeneratedVoiceSig] = useState<string>("");

  // Video Generation State
  const [isGeneratingVideo, setIsGeneratingVideo] = useState(false);
  const [generationStage, setGenerationStage] = useState("");
  const [generationProgress, setGenerationProgress] = useState(0);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string | null>(null);
  const [generatedVideoFilename, setGeneratedVideoFilename] = useState<string>("");
  const [generationCount, setGenerationCount] = useState(0);

  // Background Music & Mix State
  const [voiceoverVolume, setVoiceoverVolume] = useState<number>(1.0);
  const [customMusicName, setCustomMusicName] = useState<string | null>(null);
  const [previewingTrackId, setPreviewingTrackId] = useState<MusicTrackId | null>(null);
  const [monitorDuringExport, setMonitorDuringExport] = useState<boolean>(true);

  // Refs for Playback, Web Audio, & Cancellation
  const rafRef = useRef<number>(0);
  const playStartPerfRef = useRef<number>(0);
  const playStartOffsetRef = useRef<number>(0);
  const playEndLimitRef = useRef<number>(20);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const voiceBufferRef = useRef<AudioBuffer | null>(null);
  const customMusicBufferRef = useRef<AudioBuffer | null>(null);
  const activeVoiceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const activeAmbientNodesRef = useRef<AudioNode[]>([]);
  const previewMusicNodesRef = useRef<AudioNode[]>([]);
  const previewMusicTimerRef = useRef<number | null>(null);
  const soloAudioRef = useRef<HTMLAudioElement | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  const scenes = useMemo(
    () => buildWalkthroughScenes(project, motionSeed),
    [project, motionSeed]
  );

  const currentVoiceSig = `${project.voiceName}::${project.voiceTone}::${project.voiceoverScript.trim()}`;
  const isVoiceDirty =
    project.voiceoverScript.trim().length > 0 &&
    generatedVoiceSig.length > 0 &&
    currentVoiceSig !== generatedVoiceSig;

  // Subscribe to Firebase Auth state & resolve any redirect login fallback
  useEffect(() => {
    consumePendingRedirectSignIn().then((failure) => {
      if (!failure) return;
      if (failure.isUnauthorizedDomain) {
        setAuthDomainIssue({
          hostname: failure.currentHostname,
          consoleUrl: FIREBASE_AUTH_DOMAINS_URL,
        });
      }
      setStorageError(failure.message);
    });

    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setAuthDomainIssue(null);
        setStorageError(null);
      }
      setLocalPendingCount(countLocalProjects());
    });
    return unsubscribe;
  }, []);

  // Load Recorded Projects Library (Cloud Firestore when signed in, Local Workspace otherwise)
  const refreshProjectLibrary = useCallback(async (currentUser: User | null) => {
    setIsLoadingLibrary(true);
    setStorageError(null);
    try {
      if (currentUser?.uid) {
        const cloudList = await listProjectsFromFirestore(currentUser.uid);
        setSavedProjects(cloudList);
      } else {
        const localList = await listProjectsLocally();
        setSavedProjects(localList);
      }
      setLocalPendingCount(countLocalProjects());
    } catch (err: unknown) {
      setStorageError(
        err instanceof Error ? err.message : "Could not load saved projects."
      );
    } finally {
      setIsLoadingLibrary(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    refreshProjectLibrary(user);
  }, [authReady, user, refreshProjectLibrary]);

  // Incrementally load any new image assets into canvas map
  useEffect(() => {
    let cancelled = false;
    loadProjectAssets(project, assets).then((updatedMap) => {
      if (cancelled) return;
      setAssets(updatedMap);
      setAssetsReady(true);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.logoSrc, project.introImageSrc, project.outroImageSrc, project.mediaItems]);

  // Keep playhead & trim bounds coherent when duration changes
  useEffect(() => {
    setCurrentTime((t) => Math.min(t, project.totalDurationSec));
  }, [project.totalDurationSec]);

  const stopMusicPreview = useCallback(() => {
    if (previewMusicTimerRef.current !== null) {
      window.clearTimeout(previewMusicTimerRef.current);
      previewMusicTimerRef.current = null;
    }
    if (previewMusicNodesRef.current.length > 0) {
      for (const node of previewMusicNodesRef.current) {
        try {
          if ("stop" in node && typeof (node as OscillatorNode).stop === "function") {
            (node as OscillatorNode).stop();
          }
          node.disconnect();
        } catch {
          // Already stopped
        }
      }
      previewMusicNodesRef.current = [];
    }
    setPreviewingTrackId(null);
  }, []);

  const stopLiveAudio = useCallback(() => {
    stopMusicPreview();
    if (activeVoiceNodeRef.current) {
      try {
        activeVoiceNodeRef.current.stop();
        activeVoiceNodeRef.current.disconnect();
      } catch {
        // Already stopped
      }
      activeVoiceNodeRef.current = null;
    }
    if (activeAmbientNodesRef.current.length > 0) {
      for (const node of activeAmbientNodesRef.current) {
        try {
          if ("stop" in node && typeof (node as OscillatorNode).stop === "function") {
            (node as OscillatorNode).stop();
          }
          node.disconnect();
        } catch {
          // Already stopped
        }
      }
      activeAmbientNodesRef.current = [];
    }
    if (soloAudioRef.current) {
      soloAudioRef.current.pause();
      soloAudioRef.current = null;
    }
  }, [stopMusicPreview]);

  const ensureAudioContext = useCallback(async () => {
    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      audioCtxRef.current = new AudioContext();
    }
    if (audioCtxRef.current.state === "suspended") {
      await audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

  // Decode WAV voiceover into AudioBuffer
  useEffect(() => {
    if (!voiceoverBase64) {
      voiceBufferRef.current = null;
      setVoiceoverDurationSec(null);
      return;
    }
    let cancelled = false;
    const decode = async () => {
      try {
        const tempCtx = new AudioContext();
        const ab = base64ToArrayBuffer(voiceoverBase64);
        const decoded = await tempCtx.decodeAudioData(ab.slice(0));
        await tempCtx.close();
        if (!cancelled) {
          voiceBufferRef.current = decoded;
          setVoiceoverDurationSec(decoded.duration);
        }
      } catch {
        if (!cancelled) {
          voiceBufferRef.current = null;
        }
      }
    };
    decode();
    return () => {
      cancelled = true;
    };
  }, [voiceoverBase64]);

  // Synthesize female voiceover via server-side Gemini TTS
  const generateVoiceover = useCallback(
    async (
      scriptText: string,
      voiceName: "Kore" | "Zephyr",
      voiceTone: VoiceToneMode,
      bypassCache = false
    ): Promise<string | null> => {
      const trimmed = scriptText.trim();
      if (!trimmed) {
        setVoiceoverBase64(null);
        setGeneratedVoiceSig("");
        return null;
      }

      setVoiceoverLoading(true);
      setVoiceoverError(null);
      try {
        const data = await postJsonApi<{
          audioBase64: string;
          mimeType?: string;
          durationSec?: number;
        }>("/api/voiceover", {
          text: trimmed,
          voiceName,
          style: VOICE_TONE_STYLES[voiceTone],
          bypassCache,
        });
        setVoiceoverMimeType(data.mimeType || "audio/wav");
        setVoiceoverBase64(data.audioBase64);
        if (typeof data.durationSec === "number" && data.durationSec > 0) {
          setVoiceoverDurationSec(data.durationSec);
        }
        setGeneratedVoiceSig(`${voiceName}::${voiceTone}::${trimmed}`);
        return data.audioBase64;
      } catch (err: unknown) {
        // Fallback to pre-bundled studio WAV for the default Siddhraj Zoey script
        // so static deployments without Netlify Functions still play & export full female voiceover.
        if (trimmed === DEFAULT_VOICEOVER_SCRIPT.trim()) {
          try {
            const wavResp = await fetch(DEFAULT_BUNDLED_VOICEOVER_URL);
            if (wavResp.ok) {
              const ab = await wavResp.arrayBuffer();
              const bytes = new Uint8Array(ab);
              let binary = "";
              const chunk = 0x8000;
              for (let i = 0; i < bytes.length; i += chunk) {
                binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
              }
              const b64 = btoa(binary);
              setVoiceoverMimeType("audio/wav");
              setVoiceoverBase64(b64);
              setGeneratedVoiceSig(`${voiceName}::${voiceTone}::${trimmed}`);
              setVoiceoverError(null);
              return b64;
            }
          } catch {
            // Fall through to report original error
          }
        }
        const msg = err instanceof Error ? err.message : "Unable to generate voiceover.";
        setVoiceoverError(msg);
        throw err;
      } finally {
        setVoiceoverLoading(false);
      }
    },
    []
  );

  // Auto-generate initial sample voiceover on mount
  useEffect(() => {
    generateVoiceover(
      SAMPLE_SAIVEN_PROJECT.voiceoverScript,
      SAMPLE_SAIVEN_PROJECT.voiceName,
      SAMPLE_SAIVEN_PROJECT.voiceTone
    ).catch(() => {});
  }, [generateVoiceover]);

  const startPlaybackRange = useCallback(
    async (startSec: number, endLimitSec?: number) => {
      stopLiveAudio();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);

      const totalDur = project.totalDurationSec;
      const limitEnd = Math.min(totalDur, endLimitSec ?? project.trimEndSec);
      const safeStart =
        startSec >= limitEnd - 0.05 ? project.trimStartSec : Math.max(0, startSec);

      setViewMode("live");
      setCurrentTime(safeStart);
      setIsPlaying(true);

      playStartOffsetRef.current = safeStart;
      playEndLimitRef.current = limitEnd;
      playStartPerfRef.current = performance.now();

      if (!isMuted) {
        try {
          const ctx = await ensureAudioContext();
          const now = ctx.currentTime + 0.03;

          let voiceWindowSec: { start: number; end: number } | null = null;
          const liveAudioNodes: AudioNode[] = [];

          if (voiceBufferRef.current) {
            const voiceOffsetInTimeline = project.voiceStartOffsetSec;
            const rate = project.voicePlaybackRate;
            const effectiveDur = voiceBufferRef.current.duration / rate;
            const voiceEndInTimeline = voiceOffsetInTimeline + effectiveDur;

            const overlapStart = Math.max(safeStart, voiceOffsetInTimeline);
            const overlapEnd = Math.min(limitEnd, voiceEndInTimeline);

            if (overlapEnd > overlapStart) {
              voiceWindowSec = { start: overlapStart, end: overlapEnd };
              const src = ctx.createBufferSource();
              src.buffer = voiceBufferRef.current;
              src.playbackRate.value = rate;
              const voiceChain = connectClearVoiceChain(
                ctx,
                src,
                ctx.destination,
                voiceoverVolume
              );
              liveAudioNodes.push(...voiceChain);

              const delaySec = overlapStart - safeStart;
              const bufOffset = (overlapStart - voiceOffsetInTimeline) * rate;
              const bufDur = (overlapEnd - overlapStart) * rate;
              src.start(now + delaySec, Math.max(0, bufOffset), Math.max(0.05, bufDur));
              activeVoiceNodeRef.current = src;
            }
          }

          if (project.ambientMusicEnabled) {
            const musicNodes = scheduleAmbientSoundtrack(
              ctx,
              ctx.destination,
              safeStart,
              now,
              project.ambientMusicVolume,
              totalDur,
              limitEnd,
              {
                trackId: project.musicTrackId || "upbeat-promo",
                customMusicBuffer: customMusicBufferRef.current,
                voiceWindowSec,
              }
            );
            liveAudioNodes.push(...musicNodes);
          }
          activeAmbientNodesRef.current = liveAudioNodes;
        } catch {
          // Continue visual playback if audio is blocked
        }
      }

      const tick = (nowPerf: number) => {
        const elapsed = (nowPerf - playStartPerfRef.current) / 1000;
        const nextTime = playStartOffsetRef.current + elapsed;
        if (nextTime >= playEndLimitRef.current) {
          setCurrentTime(playEndLimitRef.current);
          setIsPlaying(false);
          stopLiveAudio();
          return;
        }
        setCurrentTime(nextTime);
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [
      ensureAudioContext,
      isMuted,
      project.ambientMusicEnabled,
      project.ambientMusicVolume,
      project.musicTrackId,
      project.totalDurationSec,
      project.trimEndSec,
      project.trimStartSec,
      project.voicePlaybackRate,
      project.voiceStartOffsetSec,
      stopLiveAudio,
      voiceoverVolume,
    ]
  );

  const pausePlayback = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    stopLiveAudio();
    setIsPlaying(false);
  }, [stopLiveAudio]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      stopLiveAudio();
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        audioCtxRef.current.close().catch(() => {});
      }
      if (exportAbortRef.current) {
        exportAbortRef.current.abort();
      }
    };
  }, [stopLiveAudio]);

  useEffect(() => {
    return () => {
      if (generatedVideoUrl) URL.revokeObjectURL(generatedVideoUrl);
    };
  }, [generatedVideoUrl]);

  // Auth Handlers (resilient popup -> redirect fallback + unauthorized-domain guide)
  const handleSignIn = async () => {
    setStorageError(null);
    setAuthDomainIssue(null);
    const result = await signInWithGoogleResilient();
    if (!result.ok) {
      if (result.failure.isUnauthorizedDomain) {
        setAuthDomainIssue({
          hostname: result.failure.currentHostname,
          consoleUrl: FIREBASE_AUTH_DOMAINS_URL,
        });
      }
      setStorageError(result.failure.message);
    }
  };

  const handleSignOut = async () => {
    setStorageError(null);
    setAuthDomainIssue(null);
    try {
      await signOut(auth);
      setProject((prev) => ({ ...prev, id: undefined }));
    } catch (err: unknown) {
      setStorageError(
        err instanceof Error ? err.message : "Sign-out failed."
      );
    }
  };

  const handleSyncLocalToCloud = async () => {
    if (!user?.uid) return;
    setIsSavingProject(true);
    setStorageError(null);
    try {
      const count = await syncLocalProjectsToCloud(user.uid);
      setLocalPendingCount(countLocalProjects());
      await refreshProjectLibrary(user);
      showTemporaryStatus(
        count > 0 ? `Synced ${count} project${count === 1 ? "" : "s"} to Cloud` : "All synced"
      );
    } catch (err: unknown) {
      setStorageError(
        err instanceof Error ? err.message : "Could not sync local projects to cloud."
      );
    } finally {
      setIsSavingProject(false);
    }
  };

  const handleExportProjectJson = async (target?: WalkthroughProject) => {
    setStorageError(null);
    try {
      const sourceProject = target ?? project;
      const json = await exportProjectBundleJson(sourceProject);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${slugifyProjectName(sourceProject.projectName)}.walkthrough.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1200);
      showTemporaryStatus("Downloaded project backup (.json)");
    } catch (err: unknown) {
      setStorageError(
        err instanceof Error ? err.message : "Could not export project backup."
      );
    }
  };

  const handleImportProjectJson = async (file: File) => {
    setStorageError(null);
    setIsSavingProject(true);
    try {
      const text = await file.text();
      const imported = await importProjectBundleJson(text);
      const saved = user?.uid
        ? await saveProjectToFirestore(user.uid, imported)
        : await saveProjectLocally(imported);

      pausePlayback();
      setProject(saved.project);
      setSavedProjects((prev) => [saved, ...prev]);
      setLocalPendingCount(countLocalProjects());
      setCurrentTime(saved.project.trimStartSec);
      setViewMode("live");
      showTemporaryStatus(`Imported "${saved.project.projectName}"`);
    } catch (err: unknown) {
      setStorageError(
        err instanceof Error ? err.message : "Could not import project backup file."
      );
    } finally {
      setIsSavingProject(false);
    }
  };

  // Recorded Projects CRUD Handlers
  const showTemporaryStatus = (msg: string) => {
    setSaveStatusMessage(msg);
    setTimeout(() => setSaveStatusMessage(null), 2600);
  };

  const handleSaveProject = async (asNewCopy = false) => {
    setIsSavingProject(true);
    setStorageError(null);
    try {
      const targetId = asNewCopy ? undefined : project.id;
      const toSave: WalkthroughProject = asNewCopy
        ? { ...project, id: undefined, projectName: `${project.projectName} (Copy)` }
        : project;

      const saved = user?.uid
        ? await saveProjectToFirestore(user.uid, toSave, targetId)
        : await saveProjectLocally(toSave, targetId);

      setProject(saved.project);
      setSavedProjects((prev) => {
        const filtered = prev.filter((p) => p.id !== saved.id);
        return [saved, ...filtered];
      });
      setLocalPendingCount(countLocalProjects());
      showTemporaryStatus(
        user ? "Saved to Cloud" : "Saved Locally"
      );
    } catch (err: unknown) {
      setStorageError(
        err instanceof Error ? err.message : "Could not save project."
      );
    } finally {
      setIsSavingProject(false);
    }
  };

  const handleLoadRecordedProject = async (item: SavedProjectSummary) => {
    pausePlayback();
    setStorageError(null);
    const hydrated = await hydrateProjectMediaUrls(item.project);
    setProject(hydrated);
    setMotionSeed(0);
    setCurrentTime(hydrated.trimStartSec);
    setViewMode("live");
    if (generatedVideoUrl) {
      URL.revokeObjectURL(generatedVideoUrl);
      setGeneratedVideoUrl(null);
    }
    if (hydrated.voiceoverScript.trim()) {
      generateVoiceover(
        hydrated.voiceoverScript,
        hydrated.voiceName,
        hydrated.voiceTone
      ).catch(() => {});
    } else {
      setVoiceoverBase64(null);
      setGeneratedVoiceSig("");
    }
    showTemporaryStatus(`Loaded "${hydrated.projectName}"`);
  };

  const handleDuplicateRecordedProject = async (item: SavedProjectSummary) => {
    setIsSavingProject(true);
    setStorageError(null);
    try {
      const copyProj: WalkthroughProject = {
        ...item.project,
        id: undefined,
        projectName: `${item.project.projectName} (Copy)`,
      };
      const saved = user?.uid
        ? await saveProjectToFirestore(user.uid, copyProj)
        : await saveProjectLocally(copyProj);

      setSavedProjects((prev) => [saved, ...prev]);
      showTemporaryStatus("Project duplicated");
    } catch (err: unknown) {
      setStorageError(
        err instanceof Error ? err.message : "Could not duplicate project."
      );
    } finally {
      setIsSavingProject(false);
    }
  };

  const handleDeleteRecordedProject = async (item: SavedProjectSummary) => {
    setStorageError(null);
    try {
      if (item.source === "cloud" && user?.uid) {
        await deleteProjectFromFirestore(item.id);
      } else {
        deleteProjectLocally(item.id);
      }
      setSavedProjects((prev) => prev.filter((p) => p.id !== item.id));
      if (project.id === item.id) {
        setProject((prev) => ({ ...prev, id: undefined }));
      }
      showTemporaryStatus("Project deleted");
    } catch (err: unknown) {
      setStorageError(
        err instanceof Error ? err.message : "Could not delete project."
      );
    }
  };

  // Dynamic Project Mutators
  const handleUpdateProject = (patch: Partial<WalkthroughProject>) => {
    setProject((prev) => ({ ...prev, ...patch }));
  };

  const handleUploadSingleAsset = async (
    slot: "logo" | "intro" | "outro",
    file: File
  ) => {
    const { ref, objectUrl } = await storeFileInVault(file);
    if (slot === "logo") {
      handleUpdateProject({ logoSrc: objectUrl, logoRef: ref });
    } else if (slot === "intro") {
      handleUpdateProject({ introImageSrc: objectUrl, introImageRef: ref });
    } else {
      handleUpdateProject({ outroImageSrc: objectUrl, outroImageRef: ref });
    }
    setViewMode("live");
  };

  const handleUploadGalleryFiles = async (
    category: "exterior" | "interior",
    fileList: FileList | File[]
  ) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) return;

    const stored = await Promise.all(
      files.map(async (file, idx) => {
        const { ref, objectUrl } = await storeFileInVault(file);
        const fallbackTitle =
          category === "exterior"
            ? `Exterior View ${idx + 1}`
            : `Interior View ${idx + 1}`;
        return {
          id: `${category}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          category,
          title: titleFromFilename(file.name, fallbackTitle),
          imageSrc: objectUrl,
          imageRef: ref,
        } satisfies ProjectMediaItem;
      })
    );

    setProject((prev) => {
      const nextIntroSrc = prev.introImageSrc || stored[0]?.imageSrc || null;
      const nextIntroRef = prev.introImageRef || stored[0]?.imageRef || "";
      const nextOutroSrc = prev.outroImageSrc || stored[0]?.imageSrc || null;
      const nextOutroRef = prev.outroImageRef || stored[0]?.imageRef || "";
      return {
        ...prev,
        introImageSrc: nextIntroSrc,
        introImageRef: nextIntroRef,
        outroImageSrc: nextOutroSrc,
        outroImageRef: nextOutroRef,
        mediaItems: [...prev.mediaItems, ...stored].slice(0, 24),
      };
    });
    setViewMode("live");
  };

  const handleUpdateMediaItem = (id: string, patch: Partial<ProjectMediaItem>) => {
    setProject((prev) => ({
      ...prev,
      mediaItems: prev.mediaItems.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }));
  };

  const handleRemoveMediaItem = (id: string) => {
    setProject((prev) => ({
      ...prev,
      mediaItems: prev.mediaItems.filter((m) => m.id !== id),
    }));
  };

  const handleMoveMediaItem = (id: string, direction: "prev" | "next") => {
    setProject((prev) => {
      const target = prev.mediaItems.find((m) => m.id === id);
      if (!target) return prev;

      const sameCat = prev.mediaItems.filter((m) => m.category === target.category);
      const otherCat = prev.mediaItems.filter((m) => m.category !== target.category);
      const idx = sameCat.findIndex((m) => m.id === id);
      const swapIdx = direction === "prev" ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= sameCat.length) return prev;

      const reordered = [...sameCat];
      [reordered[idx], reordered[swapIdx]] = [reordered[swapIdx], reordered[idx]];

      const nextMedia =
        target.category === "exterior"
          ? [...reordered, ...otherCat]
          : [...otherCat, ...reordered];

      return { ...prev, mediaItems: nextMedia };
    });
  };

  const handleNewBlankProject = () => {
    pausePlayback();
    setProject(createBlankProject());
    setMotionSeed(0);
    setVoiceoverBase64(null);
    setGeneratedVoiceSig("");
    setVoiceoverError(null);
    setGenerationError(null);
    if (generatedVideoUrl) {
      URL.revokeObjectURL(generatedVideoUrl);
      setGeneratedVideoUrl(null);
    }
    setCurrentTime(0);
    setViewMode("live");
  };

  const handleLoadSampleProject = () => {
    pausePlayback();
    setProject({ ...SAMPLE_SAIVEN_PROJECT, id: undefined });
    setMotionSeed(0);
    setGenerationError(null);
    setCurrentTime(0);
    setViewMode("live");
    generateVoiceover(
      SAMPLE_SAIVEN_PROJECT.voiceoverScript,
      SAMPLE_SAIVEN_PROJECT.voiceName,
      SAMPLE_SAIVEN_PROJECT.voiceTone
    ).catch(() => {});
  };

  const triggerFileDownload = (url: string, filename: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  // Unified Generate / Regenerate Video Pipeline (respecting Trim + Export Preset + Sound!)
  const handleGenerateVideo = async (options?: {
    forceFreshVoice?: boolean;
    shuffleMotion?: boolean;
    autoDownload?: boolean;
  }) => {
    if (isGeneratingVideo) return;

    const forceFreshVoice = Boolean(options?.forceFreshVoice);
    const shuffleMotion = Boolean(options?.shuffleMotion);
    const autoDownload = Boolean(options?.autoDownload);

    pausePlayback();
    setViewMode("live");
    setGenerationError(null);
    setGenerationProgress(0);
    setIsGeneratingVideo(true);

    // Unlock AudioContext synchronously during user click gesture so Chrome/Safari
    // NEVER mute or stall the MediaRecorder audio stream!
    let unlockedAudioCtx: AudioContext | null = null;
    try {
      unlockedAudioCtx = await ensureAudioContext();
    } catch {
      unlockedAudioCtx = null;
    }

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const nextSeed = shuffleMotion ? motionSeed + 1 : motionSeed;
      if (shuffleMotion) {
        setMotionSeed(nextSeed);
      }
      const activeScenes = buildWalkthroughScenes(project, nextSeed);
      const activePreset = getExportPresetById(project.exportPresetId);

      setGenerationStage("Loading project visuals and brand logo…");
      const freshAssets = await loadProjectAssets(project, assets);
      setAssets(freshAssets);

      let activeVoiceBase64 = voiceoverBase64;
      const hasScript = project.voiceoverScript.trim().length > 0;
      const needsVoiceSynthesis =
        hasScript &&
        (forceFreshVoice || !activeVoiceBase64 || currentVoiceSig !== generatedVoiceSig);

      if (needsVoiceSynthesis) {
        setGenerationStage(
          forceFreshVoice
            ? "Regenerating fresh female voiceover take…"
            : "Synthesizing female voiceover…"
        );
        setGenerationProgress(6);
        try {
          activeVoiceBase64 = await generateVoiceover(
            project.voiceoverScript,
            project.voiceName,
            project.voiceTone,
            forceFreshVoice
          );
        } catch {
          activeVoiceBase64 = voiceoverBase64;
        }
      } else if (!hasScript && !voiceoverBase64) {
        activeVoiceBase64 = null;
      }

      if (controller.signal.aborted) {
        throw new Error("Video generation cancelled.");
      }

      const cutLen = Math.round((project.trimEndSec - project.trimStartSec) * 10) / 10;
      setGenerationStage(
        `Rendering ${cutLen}s · ${activePreset.name} (${activePreset.width}×${activePreset.height})…`
      );
      const result = await exportWalkthroughVideo(
        freshAssets,
        project,
        activeScenes,
        activeVoiceBase64,
        (pct, timeSec) => {
          setGenerationProgress(Math.max(8, pct));
          setCurrentTime(timeSec);
        },
        {
          audioContext: unlockedAudioCtx,
          customMusicBuffer: customMusicBufferRef.current,
          monitorAudio: monitorDuringExport && !isMuted,
          voiceoverVolume,
          signal: controller.signal,
        }
      );

      if (generatedVideoUrl) URL.revokeObjectURL(generatedVideoUrl);
      const url = URL.createObjectURL(result.blob);
      const slug = slugifyProjectName(project.projectName);
      const filename = `${slug}-${result.preset.id}-${Math.round(result.trimmedDurationSec)}s.${result.extension}`;

      setGeneratedVideoUrl(url);
      setGeneratedVideoFilename(filename);
      setGenerationCount((c) => c + 1);
      setViewMode("rendered");

      if (autoDownload) {
        triggerFileDownload(url, filename);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Video generation failed.";
      if (msg !== "Video generation cancelled.") {
        setGenerationError(msg);
      }
    } finally {
      setIsGeneratingVideo(false);
      setGenerationStage("");
      exportAbortRef.current = null;
    }
  };

  const handleTogglePreviewMusic = async (trackId: MusicTrackId) => {
    if (previewingTrackId === trackId) {
      stopMusicPreview();
      return;
    }
    pausePlayback();
    stopMusicPreview();
    try {
      const ctx = await ensureAudioContext();
      const now = ctx.currentTime + 0.03;
      const previewDur = 6.5;
      const nodes = scheduleAmbientSoundtrack(
        ctx,
        ctx.destination,
        0,
        now,
        project.ambientMusicVolume,
        previewDur,
        previewDur,
        {
          trackId,
          customMusicBuffer: customMusicBufferRef.current,
        }
      );
      previewMusicNodesRef.current = nodes;
      setPreviewingTrackId(trackId);
      previewMusicTimerRef.current = window.setTimeout(() => {
        stopMusicPreview();
      }, previewDur * 1000 + 150);
    } catch {
      stopMusicPreview();
    }
  };

  const handleUploadCustomMusic = async (file: File) => {
    stopMusicPreview();
    try {
      const ab = await file.arrayBuffer();
      const tempCtx = new AudioContext();
      const decoded = await tempCtx.decodeAudioData(ab.slice(0));
      await tempCtx.close();
      customMusicBufferRef.current = decoded;
      setCustomMusicName(file.name);
      handleUpdateProject({ ambientMusicEnabled: true, musicTrackId: "custom" });
      showTemporaryStatus(`Loaded music "${file.name}"`);
    } catch {
      setStorageError("Could not decode uploaded music file. Try MP3, WAV, or M4A.");
    }
  };

  const handleClearCustomMusic = () => {
    stopMusicPreview();
    customMusicBufferRef.current = null;
    setCustomMusicName(null);
    if (project.musicTrackId === "custom") {
      handleUpdateProject({ musicTrackId: "upbeat-promo" });
    }
  };

  const handleDownloadVideo = () => {
    if (generatedVideoUrl && generatedVideoFilename && !isGeneratingVideo) {
      triggerFileDownload(generatedVideoUrl, generatedVideoFilename);
      return;
    }
    handleGenerateVideo({ forceFreshVoice: false, autoDownload: true });
  };

  const handleUploadAudioFile = async (file: File) => {
    setVoiceoverError(null);
    try {
      const ab = await file.arrayBuffer();
      const bytes = new Uint8Array(ab);
      let binary = "";
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      const b64 = btoa(binary);
      setVoiceoverMimeType(file.type || "audio/mpeg");
      setVoiceoverBase64(b64);
      setGeneratedVoiceSig(currentVoiceSig || `custom::${file.name}`);
      showTemporaryStatus(`Loaded audio "${file.name}"`);
    } catch {
      setVoiceoverError("Could not read uploaded audio file.");
    }
  };

  const handleCancelGeneration = () => {
    if (exportAbortRef.current) {
      exportAbortRef.current.abort();
    }
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      pausePlayback();
    } else {
      startPlaybackRange(currentTime, project.trimEndSec);
    }
  };

  const handleRestart = () => {
    startPlaybackRange(project.trimStartSec, project.trimEndSec);
  };

  const handlePlayTrimmed = () => {
    startPlaybackRange(project.trimStartSec, project.trimEndSec);
  };

  const handleSeek = (timeSec: number) => {
    const clamped = Math.max(0, Math.min(project.totalDurationSec, timeSec));
    setViewMode("live");
    if (isPlaying) {
      startPlaybackRange(clamped, Math.max(clamped + 0.5, project.trimEndSec));
    } else {
      setCurrentTime(clamped);
    }
  };

  const handleChangeTrim = (trimStartSec: number, trimEndSec: number) => {
    handleUpdateProject({ trimStartSec, trimEndSec });
  };

  const handleSelectExportPreset = (preset: ExportPreset) => {
    handleUpdateProject({
      exportPresetId: preset.id,
      aspectRatio: preset.aspectRatio,
    });
    setViewMode("live");
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (isPlaying) {
      if (nextMuted) {
        stopLiveAudio();
      } else {
        pausePlayback();
      }
    }
  };

  const handleToggleAmbientMusic = () => {
    handleUpdateProject({ ambientMusicEnabled: !project.ambientMusicEnabled });
    if (isPlaying) pausePlayback();
  };

  const handleTestVoiceOnly = () => {
    if (!voiceoverBase64) return;
    pausePlayback();
    const audio = new Audio(`data:${voiceoverMimeType};base64,${voiceoverBase64}`);
    audio.playbackRate = project.voicePlaybackRate;
    soloAudioRef.current = audio;
    audio.play().catch(() => {});
  };

  const handleDownloadWav = () => {
    if (!voiceoverBase64) return;
    const ab = base64ToArrayBuffer(voiceoverBase64);
    const blob = new Blob([ab], { type: voiceoverMimeType });
    const ext = voiceoverMimeType.includes("mpeg")
      ? "mp3"
      : voiceoverMimeType.includes("mp4") || voiceoverMimeType.includes("m4a")
        ? "m4a"
        : voiceoverMimeType.includes("ogg")
          ? "ogg"
          : "wav";
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugifyProjectName(project.projectName)}-voiceover.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const activePreset = getExportPresetById(project.exportPresetId);
  const exteriorCount = project.mediaItems.filter((m) => m.category === "exterior").length;
  const interiorCount = project.mediaItems.filter((m) => m.category === "interior").length;
  const trimmedCutSec = Math.max(
    1,
    Math.round((project.trimEndSec - project.trimStartSec) * 10) / 10
  );

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex flex-col">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-[#09090B]/90 backdrop-blur-md border-b border-zinc-800/80">
        <div className="max-w-[1380px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#preview"
            className="text-base font-semibold tracking-tight text-zinc-100 whitespace-nowrap shrink-0"
          >
            Walkthrough Studio
          </a>

          {/* Zone 2: 4 Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm text-zinc-400">
            <a
              href="#projects"
              className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              Projects
            </a>
            <a
              href="#preview"
              className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              Editor &amp; Trim
            </a>
            <a
              href="#voiceover"
              className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              AI Voiceover
            </a>
            <a
              href="#media"
              className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              Media &amp; Branding
            </a>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() =>
                handleGenerateVideo({ forceFreshVoice: generatedVideoUrl !== null })
              }
              disabled={!assetsReady || isGeneratingVideo}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isGeneratingVideo ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span className="font-mono tabular-nums">
                    Generating {generationProgress}%
                  </span>
                </>
              ) : generatedVideoUrl ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Regenerate Video</span>
                </>
              ) : (
                <>
                  <Film className="w-3.5 h-3.5" />
                  <span>Generate Video</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Content */}
      <main className="flex-1 max-w-[1380px] w-full mx-auto px-6 py-8 flex flex-col gap-9">
        {/* Active Project Title & Quick Utility Actions */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h1
              className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-50"
              style={{ textWrap: "balance" }}
            >
              {project.projectName || "Untitled Property Walkthrough"}
              {project.locationLine ? ` · ${project.locationLine}` : ""}
            </h1>
            <p className="mt-1.5 text-sm text-zinc-400">
              AI-powered real estate walkthrough studio with video trim editing, platform export presets, and persistent project library.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSaveProject(false)}
              disabled={isSavingProject}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{project.id ? "Save Project" : "Record Project"}</span>
            </button>
            <button
              type="button"
              onClick={handleNewBlankProject}
              disabled={isGeneratingVideo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>New Blank</span>
            </button>
            <button
              type="button"
              onClick={handleLoadSampleProject}
              disabled={isGeneratingVideo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-800 hover:border-zinc-700 text-zinc-400 hover:text-zinc-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Load Saiven Sample</span>
            </button>
          </div>
        </div>

        {/* Recorded Projects Library (Firestore Cloud Sync + Local Workspace) */}
        <ProjectLibraryPanel
          user={user}
          authReady={authReady}
          savedProjects={savedProjects}
          activeProjectId={project.id}
          isLoadingList={isLoadingLibrary}
          isSaving={isSavingProject}
          saveStatusMessage={saveStatusMessage}
          storageError={storageError}
          authDomainIssue={authDomainIssue}
          localPendingCount={localPendingCount}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onSyncLocalToCloud={handleSyncLocalToCloud}
          onSaveCurrent={() => handleSaveProject(false)}
          onSaveAsNew={() => handleSaveProject(true)}
          onNewProject={handleNewBlankProject}
          onLoadProject={handleLoadRecordedProject}
          onDuplicateProject={handleDuplicateRecordedProject}
          onDeleteProject={handleDeleteRecordedProject}
          onExportProjectJson={handleExportProjectJson}
          onImportProjectJson={handleImportProjectJson}
        />

        {/* Generation Error / Ready Banner */}
        {(generationError || (generatedVideoUrl && !isGeneratingVideo)) && (
          <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
            {generationError ? (
              <div className="flex items-center gap-2.5 text-xs text-red-300">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{generationError}</span>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2.5 text-xs text-zinc-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Rendered Take #{generationCount} · {trimmedCutSec}s ·{" "}
                    <span className="font-mono text-zinc-400">
                      {generatedVideoFilename}
                    </span>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleGenerateVideo({ forceFreshVoice: true, shuffleMotion: true })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Regenerate Take</span>
                  </button>
                  <a
                    href={generatedVideoUrl ?? "#"}
                    download={generatedVideoFilename}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Video</span>
                  </a>
                </div>
              </>
            )}
          </div>
        )}

        {/* Primary 2-Column Workspace: Cinema Stage + Trim + Presets | AI Script & Voiceover */}
        <section
          id="preview"
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
        >
          <div className="lg:col-span-8">
            <CinemaStage
              assets={assets}
              assetsReady={assetsReady}
              project={project}
              scenes={scenes}
              currentTime={currentTime}
              isPlaying={isPlaying}
              isMuted={isMuted}
              voiceoverReady={Boolean(voiceoverBase64)}
              voiceoverLoading={voiceoverLoading}
              isGeneratingVideo={isGeneratingVideo}
              generationStage={generationStage}
              generationProgress={generationProgress}
              generatedVideoUrl={generatedVideoUrl}
              generatedVideoFilename={generatedVideoFilename}
              viewMode={viewMode}
              onChangeViewMode={setViewMode}
              onTogglePlay={handleTogglePlay}
              onRestart={handleRestart}
              onSeek={handleSeek}
              onPlayTrimmed={handlePlayTrimmed}
              onChangeTrim={handleChangeTrim}
              onToggleMute={handleToggleMute}
              onSelectExportPreset={handleSelectExportPreset}
              onToggleAmbientMusic={handleToggleAmbientMusic}
              onGenerateVideo={handleGenerateVideo}
              onDownloadVideo={handleDownloadVideo}
              onCancelGeneration={handleCancelGeneration}
            />
          </div>

          <div className="lg:col-span-4 flex flex-col gap-5">
            <VoiceoverPanel
              project={project}
              voiceoverBase64={voiceoverBase64}
              voiceoverDurationSec={voiceoverDurationSec}
              isGenerating={voiceoverLoading}
              error={voiceoverError}
              isVoiceDirty={isVoiceDirty}
              onUpdateProject={handleUpdateProject}
              onRegenerate={() => {
                generateVoiceover(
                  project.voiceoverScript,
                  project.voiceName,
                  project.voiceTone,
                  true
                ).catch(() => {});
              }}
              onTestVoiceOnly={handleTestVoiceOnly}
              onDownloadWav={handleDownloadWav}
              onUploadAudioFile={handleUploadAudioFile}
            />

            {/* Background Music Selector, Upload & Audio Mix */}
            <BackgroundMusicPanel
              project={project}
              voiceoverVolume={voiceoverVolume}
              customMusicName={customMusicName}
              previewingTrackId={previewingTrackId}
              monitorDuringExport={monitorDuringExport}
              onUpdateProject={handleUpdateProject}
              onChangeVoiceoverVolume={setVoiceoverVolume}
              onTogglePreviewTrack={handleTogglePreviewMusic}
              onUploadCustomMusic={handleUploadCustomMusic}
              onClearCustomMusic={handleClearCustomMusic}
              onToggleMonitorDuringExport={() =>
                setMonitorDuringExport((prev) => !prev)
              }
            />

            {/* Live Timeline & Export Summary */}
            <div className="rounded-xl bg-zinc-900/40 border border-zinc-800/70 p-5 flex flex-col gap-3">
              <h3 className="text-xs font-semibold text-zinc-200 tracking-tight">
                Active Production Specs
              </h3>
              <dl className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-xs">
                <div>
                  <dt className="text-zinc-500">Trimmed Export</dt>
                  <dd className="text-zinc-200 font-mono tabular-nums mt-0.5">
                    {trimmedCutSec.toFixed(1)}s / {project.totalDurationSec}s
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Export Preset</dt>
                  <dd className="text-zinc-200 truncate mt-0.5">{activePreset.name}</dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Resolution</dt>
                  <dd className="text-zinc-200 font-mono tabular-nums mt-0.5">
                    {activePreset.width}×{activePreset.height}
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Bitrate</dt>
                  <dd className="text-zinc-200 font-mono tabular-nums mt-0.5">
                    {(activePreset.videoBitsPerSecond / 1_000_000).toFixed(1)} Mbps ·{" "}
                    {activePreset.estSizeNote}
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Exterior Shots</dt>
                  <dd className="text-zinc-200 font-mono tabular-nums mt-0.5">
                    {exteriorCount} photo{exteriorCount === 1 ? "" : "s"}
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Interior Shots</dt>
                  <dd className="text-zinc-200 font-mono tabular-nums mt-0.5">
                    {interiorCount} photo{interiorCount === 1 ? "" : "s"}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </section>

        {/* Dynamic Media Uploader (with AI Vision Tagging) & Branding Editor */}
        <MediaManager
          project={project}
          scenes={scenes}
          currentTime={currentTime}
          onSeek={handleSeek}
          onUpdateProject={handleUpdateProject}
          onUploadSingleAsset={handleUploadSingleAsset}
          onUploadGalleryFiles={handleUploadGalleryFiles}
          onUpdateMediaItem={handleUpdateMediaItem}
          onRemoveMediaItem={handleRemoveMediaItem}
          onMoveMediaItem={handleMoveMediaItem}
        />

        {/* Bottom Production Action Bar */}
        <section className="rounded-xl bg-zinc-900/70 border border-zinc-800/90 p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Ready to render {project.projectName || "your project"}?
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Renders your {trimmedCutSec.toFixed(1)}s trimmed cut using {activePreset.name} ({activePreset.width}×{activePreset.height}) with synced voiceover.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleSaveProject(false)}
              disabled={isSavingProject}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-zinc-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{project.id ? "Save Project" : "Record Project"}</span>
            </button>

            <button
              type="button"
              onClick={() => handleGenerateVideo({ forceFreshVoice: false })}
              disabled={isGeneratingVideo || !assetsReady}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Film className="w-4 h-4" />
              <span>
                {isGeneratingVideo
                  ? `Generating ${generationProgress}%`
                  : `Generate ${trimmedCutSec}s Video`}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                handleGenerateVideo({ forceFreshVoice: true, shuffleMotion: true })
              }
              disabled={isGeneratingVideo || !assetsReady}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Regenerate All</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadVideo}
              disabled={isGeneratingVideo || !assetsReady}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-zinc-100 hover:bg-white disabled:opacity-50 text-zinc-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{generatedVideoUrl ? "Download Video" : "Render & Download"}</span>
            </button>
          </div>
        </section>
      </main>

      {/* Clean Minimal Footer */}
      <footer className="border-t border-zinc-900 py-5 mt-8">
        <div className="max-w-[1380px] mx-auto px-6 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500">
          <span>
            {project.brandName || "Walkthrough Studio"}
            {project.locationLine ? ` · ${project.locationLine}` : ""}
          </span>
          <span>{project.outroLine2 || project.bottomText}</span>
        </div>
      </footer>
    </div>
  );
}
