import {
  getExportPresetById,
  type ExportPreset,
  type WalkthroughProject,
  type WalkthroughScene,
} from "./config";
import { renderWalkthroughFrame, type LoadedAssetsMap } from "./renderer";

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Schedules a subtle, warm architectural ambient chord progression
 * bounded cleanly to the active playback or trimmed export range.
 */
export function scheduleAmbientSoundtrack(
  ctx: AudioContext,
  destination: AudioNode,
  rangeStartSec: number,
  playbackStartTime: number,
  volume: number,
  totalDurationSec: number,
  rangeEndSec = totalDurationSec
): AudioNode[] {
  const createdNodes: AudioNode[] = [];
  if (volume <= 0.001) return createdNodes;

  const clippedEnd = Math.min(totalDurationSec, Math.max(rangeStartSec + 0.2, rangeEndSec));
  const remaining = Math.max(0.2, clippedEnd - rangeStartSec);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.0001, playbackStartTime);
  masterGain.gain.linearRampToValueAtTime(volume * 0.42, playbackStartTime + Math.min(0.8, remaining * 0.25));

  const fadeOutStart = playbackStartTime + Math.max(0.1, remaining - Math.min(1.4, remaining * 0.3));
  masterGain.gain.setValueAtTime(volume * 0.42, fadeOutStart);
  masterGain.gain.linearRampToValueAtTime(0.0001, playbackStartTime + remaining);

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(920, playbackStartTime);
  filter.Q.setValueAtTime(0.7, playbackStartTime);

  filter.connect(masterGain);
  masterGain.connect(destination);
  createdNodes.push(masterGain, filter);

  const chordBank: number[][] = [
    [146.83, 220.0, 277.18, 329.63, 369.99],
    [123.47, 185.0, 220.0, 293.66, 369.99],
    [196.0, 246.94, 293.66, 369.99, 440.0],
    [146.83, 220.0, 293.66, 369.99, 440.0],
  ];

  const barLen = totalDurationSec / chordBank.length;

  chordBank.forEach((freqs, idx) => {
    const chordStart = idx * barLen;
    const chordEnd = Math.min(clippedEnd, (idx + 1) * barLen + 0.25);
    if (chordEnd <= rangeStartSec || chordStart >= clippedEnd) return;

    const relStart = Math.max(0, chordStart - rangeStartSec);
    const relEnd = Math.max(relStart + 0.1, chordEnd - rangeStartSec);
    const absStart = playbackStartTime + relStart;
    const absEnd = playbackStartTime + relEnd;

    for (const freq of freqs) {
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, absStart);

      oscGain.gain.setValueAtTime(0.0001, absStart);
      oscGain.gain.linearRampToValueAtTime(
        0.16,
        absStart + Math.min(1.1, (absEnd - absStart) * 0.35)
      );
      oscGain.gain.setValueAtTime(0.14, Math.max(absStart + 0.1, absEnd - 1.0));
      oscGain.gain.linearRampToValueAtTime(0.0001, absEnd);

      osc.connect(oscGain);
      oscGain.connect(filter);
      osc.start(absStart);
      osc.stop(absEnd + 0.05);
      createdNodes.push(osc, oscGain);
    }
  });

  return createdNodes;
}

export interface ExportResult {
  blob: Blob;
  mimeType: string;
  extension: string;
  preset: ExportPreset;
  trimmedDurationSec: number;
}

function pickSupportedRecorderMimeType(): { mimeType: string; extension: string } {
  const candidates: Array<{ mimeType: string; extension: string }> = [
    { mimeType: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", extension: "mp4" },
    { mimeType: "video/mp4", extension: "mp4" },
    { mimeType: "video/webm;codecs=vp9,opus", extension: "webm" },
    { mimeType: "video/webm;codecs=vp8,opus", extension: "webm" },
    { mimeType: "video/webm", extension: "webm" },
  ];
  for (const c of candidates) {
    if (
      typeof MediaRecorder !== "undefined" &&
      MediaRecorder.isTypeSupported(c.mimeType)
    ) {
      return c;
    }
  }
  return { mimeType: "video/webm", extension: "webm" };
}

/**
 * Renders the exact trimmed [trimStartSec, trimEndSec] range using the chosen
 * ExportPreset resolution, FPS, and bitrate with synced voiceover & ambient bed.
 */
export async function exportWalkthroughVideo(
  assets: LoadedAssetsMap,
  project: WalkthroughProject,
  scenes: WalkthroughScene[],
  voiceoverBase64: string | null,
  onProgress: (percent: number, timeSec: number) => void,
  signal?: AbortSignal
): Promise<ExportResult> {
  const preset = getExportPresetById(project.exportPresetId);
  const trimStart = Math.max(0, Math.min(project.trimStartSec, project.totalDurationSec - 1));
  const trimEnd = Math.max(trimStart + 1, Math.min(project.trimEndSec, project.totalDurationSec));
  const cutDurationSec = trimEnd - trimStart;

  const canvas = document.createElement("canvas");
  canvas.width = preset.width;
  canvas.height = preset.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize HD canvas context for video generation.");
  }

  renderWalkthroughFrame(ctx, preset.width, preset.height, trimStart, assets, project, scenes);

  const videoStream = canvas.captureStream(preset.fps);
  const audioCtx = new AudioContext();
  await audioCtx.resume();
  const audioDest = audioCtx.createMediaStreamDestination();

  let voiceBuffer: AudioBuffer | null = null;
  if (voiceoverBase64) {
    try {
      const arrayBuf = base64ToArrayBuffer(voiceoverBase64);
      voiceBuffer = await audioCtx.decodeAudioData(arrayBuf.slice(0));
    } catch {
      voiceBuffer = null;
    }
  }

  const combinedStream = new MediaStream([
    ...videoStream.getVideoTracks(),
    ...audioDest.stream.getAudioTracks(),
  ]);

  const { mimeType, extension } = pickSupportedRecorderMimeType();
  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: preset.videoBitsPerSecond,
    audioBitsPerSecond: preset.audioBitsPerSecond,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  return new Promise<ExportResult>((resolve, reject) => {
    let rafId = 0;
    let aborted = false;

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      combinedStream.getTracks().forEach((t) => t.stop());
      videoStream.getTracks().forEach((t) => t.stop());
      audioCtx.close().catch(() => {});
    };

    const onAbort = () => {
      aborted = true;
      if (recorder.state !== "inactive") {
        recorder.stop();
      }
      cleanup();
      reject(new Error("Video generation cancelled."));
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }

    recorder.onerror = () => {
      cleanup();
      reject(new Error("Video encoding failed during generation."));
    };

    recorder.onstop = () => {
      if (signal) signal.removeEventListener("abort", onAbort);
      cleanup();
      if (aborted) return;
      onProgress(100, trimEnd);
      resolve({
        blob: new Blob(chunks, { type: mimeType }),
        mimeType,
        extension,
        preset,
        trimmedDurationSec: cutDurationSec,
      });
    };

    recorder.start(200);

    const audioStart = audioCtx.currentTime + 0.05;

    // Schedule voiceover precisely clipped to [trimStart, trimEnd]
    if (voiceBuffer) {
      const rate = project.voicePlaybackRate;
      const voiceStartInTimeline = project.voiceStartOffsetSec;
      const voiceDurationInTimeline = voiceBuffer.duration / rate;
      const voiceEndInTimeline = voiceStartInTimeline + voiceDurationInTimeline;

      const overlapStart = Math.max(trimStart, voiceStartInTimeline);
      const overlapEnd = Math.min(trimEnd, voiceEndInTimeline);

      if (overlapEnd > overlapStart) {
        const voiceSource = audioCtx.createBufferSource();
        voiceSource.buffer = voiceBuffer;
        voiceSource.playbackRate.value = rate;
        const voiceGain = audioCtx.createGain();
        voiceGain.gain.value = 1.05;
        voiceSource.connect(voiceGain);
        voiceGain.connect(audioDest);

        const delayIntoExport = overlapStart - trimStart;
        const bufferOffset = (overlapStart - voiceStartInTimeline) * rate;
        const playBufferDuration = (overlapEnd - overlapStart) * rate;

        voiceSource.start(
          audioStart + delayIntoExport,
          Math.max(0, bufferOffset),
          Math.max(0.05, playBufferDuration)
        );
      }
    }

    if (project.ambientMusicEnabled) {
      scheduleAmbientSoundtrack(
        audioCtx,
        audioDest,
        trimStart,
        audioStart,
        project.ambientMusicVolume,
        project.totalDurationSec,
        trimEnd
      );
    }

    const startPerf = performance.now();

    const tick = (now: number) => {
      if (aborted) return;
      const elapsedSec = (now - startPerf) / 1000;
      const timelineSec = Math.min(trimEnd, trimStart + elapsedSec);

      renderWalkthroughFrame(
        ctx,
        preset.width,
        preset.height,
        timelineSec,
        assets,
        project,
        scenes
      );
      onProgress(
        Math.min(99, Math.round((elapsedSec / cutDurationSec) * 100)),
        timelineSec
      );

      if (elapsedSec >= cutDurationSec + 0.08) {
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });
}
