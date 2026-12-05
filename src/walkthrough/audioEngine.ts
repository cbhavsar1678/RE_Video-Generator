import {
  getExportPresetById,
  type ExportPreset,
  type MusicTrackId,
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

export interface SoundtrackScheduleOptions {
  trackId: MusicTrackId;
  customMusicBuffer?: AudioBuffer | null;
  voiceWindowSec?: { start: number; end: number } | null;
}

/**
 * Routes a voiceover AudioBufferSourceNode through broadcast vocal-clarity EQ
 * (highpass rumble cut + 2.8 kHz speech presence boost) at full clear loudness.
 */
export function connectClearVoiceChain(
  ctx: AudioContext,
  source: AudioNode,
  destination: AudioNode,
  voiceVolume = 1.0
): AudioNode[] {
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.setValueAtTime(85, ctx.currentTime);

  const presence = ctx.createBiquadFilter();
  presence.type = "peaking";
  presence.frequency.setValueAtTime(2800, ctx.currentTime);
  presence.Q.setValueAtTime(1.1, ctx.currentTime);
  presence.gain.setValueAtTime(2.8, ctx.currentTime);

  const voiceGain = ctx.createGain();
  voiceGain.gain.setValueAtTime(Math.max(0.2, Math.min(2.4, voiceVolume * 1.75)), ctx.currentTime);

  source.connect(hp);
  hp.connect(presence);
  presence.connect(voiceGain);
  voiceGain.connect(destination);
  return [hp, presence, voiceGain];
}

/**
 * Helper to create a short filtered noise burst for soft modern percussion (shaker / hi-hat).
 */
function createNoiseBuffer(ctx: AudioContext, durationSec = 0.08): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buf = ctx.createBuffer(1, length, sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.28));
  }
  return buf;
}

/**
 * Schedules rich, clearly audible real-estate background music (4 synthesized musical styles
 * or a custom uploaded AudioBuffer) with smooth fades and automatic voiceover ducking.
 */
export function scheduleAmbientSoundtrack(
  ctx: AudioContext,
  destination: AudioNode,
  rangeStartSec: number,
  playbackStartTime: number,
  volume: number,
  totalDurationSec: number,
  rangeEndSec = totalDurationSec,
  options?: SoundtrackScheduleOptions
): AudioNode[] {
  const createdNodes: AudioNode[] = [];
  if (volume <= 0.005) return createdNodes;

  const trackId: MusicTrackId = options?.trackId || "upbeat-promo";
  const customBuffer = options?.customMusicBuffer || null;
  const voiceWindow = options?.voiceWindowSec || null;

  const clippedEnd = Math.min(totalDurationSec, Math.max(rangeStartSec + 0.2, rangeEndSec));
  const duration = Math.max(0.25, clippedEnd - rangeStartSec);

  // Master music bus kept gently low so voiceover always stays crystal clear & dominant
  const masterGain = ctx.createGain();
  const baseLevel = Math.min(0.55, Math.max(0.015, volume * 0.34));
  const duckedLevel = baseLevel * 0.26;

  masterGain.gain.setValueAtTime(0.0001, playbackStartTime);
  const fadeInDur = Math.min(0.45, duration * 0.18);
  masterGain.gain.linearRampToValueAtTime(baseLevel, playbackStartTime + fadeInDur);

  // Deep smooth auto-ducking while voiceover speaks so every word is crystal clear
  if (voiceWindow) {
    const vStartRel = Math.max(fadeInDur, voiceWindow.start - rangeStartSec);
    const vEndRel = Math.min(duration - 0.5, voiceWindow.end - rangeStartSec);
    if (vEndRel > vStartRel + 0.25) {
      masterGain.gain.setValueAtTime(baseLevel, playbackStartTime + Math.max(fadeInDur, vStartRel - 0.15));
      masterGain.gain.linearRampToValueAtTime(duckedLevel, playbackStartTime + vStartRel + 0.18);
      masterGain.gain.setValueAtTime(duckedLevel, playbackStartTime + Math.max(vStartRel + 0.22, vEndRel - 0.18));
      masterGain.gain.linearRampToValueAtTime(baseLevel, playbackStartTime + Math.min(duration - 0.2, vEndRel + 0.35));
    }
  }

  const fadeOutDur = Math.min(1.2, duration * 0.25);
  const fadeOutStart = playbackStartTime + Math.max(fadeInDur + 0.05, duration - fadeOutDur);
  masterGain.gain.setValueAtTime(
    voiceWindow &&
      voiceWindow.end - rangeStartSec > duration - fadeOutDur &&
      voiceWindow.start - rangeStartSec < duration - fadeOutDur
      ? duckedLevel
      : baseLevel,
    fadeOutStart
  );
  masterGain.gain.linearRampToValueAtTime(0.0001, playbackStartTime + duration);

  masterGain.connect(destination);
  createdNodes.push(masterGain);

  // Case 1: Custom Uploaded MP3/WAV/M4A Music Track
  if (trackId === "custom" && customBuffer) {
    const src = ctx.createBufferSource();
    src.buffer = customBuffer;
    src.loop = true;
    const offset = customBuffer.duration > 0 ? rangeStartSec % customBuffer.duration : 0;
    src.connect(masterGain);
    src.start(playbackStartTime, offset, duration + 0.05);
    createdNodes.push(src);
    return createdNodes;
  }

  // Shared warm tone-shaping lowpass filter
  const musicFilter = ctx.createBiquadFilter();
  musicFilter.type = "lowpass";
  musicFilter.frequency.setValueAtTime(
    trackId === "upbeat-promo"
      ? 3600
      : trackId === "warm-acoustic"
        ? 2900
        : trackId === "luxury-piano"
          ? 2400
          : 1550,
    playbackStartTime
  );
  musicFilter.Q.setValueAtTime(0.6, playbackStartTime);
  musicFilter.connect(masterGain);
  createdNodes.push(musicFilter);

  const scheduleTone = (
    type: OscillatorType,
    freq: number,
    startSec: number,
    durSec: number,
    peakGain: number,
    attackSec = 0.02,
    releaseSec = 0.18
  ) => {
    const absStart = playbackStartTime + startSec;
    const absEnd = absStart + Math.max(0.04, durSec);
    if (startSec >= duration) return;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, absStart);

    const a = Math.min(attackSec, durSec * 0.45);
    const r = Math.min(releaseSec, durSec * 0.65);

    g.gain.setValueAtTime(0.0001, absStart);
    g.gain.linearRampToValueAtTime(peakGain, absStart + a);
    if (absEnd - r > absStart + a) {
      g.gain.setValueAtTime(peakGain * 0.72, absEnd - r);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, absEnd);

    osc.connect(g);
    g.connect(musicFilter);
    osc.start(absStart);
    osc.stop(absEnd + 0.03);
    createdNodes.push(osc, g);
  };

  // Case 2: Upbeat Modern Promo (114 BPM - bright energetic real-estate showcase)
  if (trackId === "upbeat-promo") {
    const beat = 60 / 114;
    const chords = [
      { bass: 130.81, notes: [261.63, 329.63, 392.0, 493.88], arp: [523.25, 659.25, 783.99, 659.25] }, // Cmaj7
      { bass: 110.0, notes: [220.0, 261.63, 329.63, 392.0], arp: [440.0, 523.25, 659.25, 523.25] }, // Am7
      { bass: 87.31, notes: [174.61, 220.0, 261.63, 329.63], arp: [523.25, 587.33, 659.25, 523.25] }, // Fmaj7
      { bass: 98.0, notes: [196.0, 246.94, 293.66, 392.0], arp: [587.33, 659.25, 783.99, 587.33] }, // G6
    ];
    const noiseBuf = createNoiseBuffer(ctx, 0.055);
    const totalBeats = Math.ceil(duration / beat);

    for (let b = 0; b < totalBeats; b++) {
      const t = b * beat;
      if (t >= duration) break;
      const chordIdx = Math.floor(b / 4) % chords.length;
      const chord = chords[chordIdx];
      const beatInBar = b % 4;

      // Soft warm pulse on beats 0 and 2 (gentle so it never masks speech)
      if (beatInBar === 0 || beatInBar === 2) {
        const absStart = playbackStartTime + t;
        const kickOsc = ctx.createOscillator();
        const kickGain = ctx.createGain();
        kickOsc.type = "sine";
        kickOsc.frequency.setValueAtTime(112, absStart);
        kickOsc.frequency.exponentialRampToValueAtTime(48, absStart + 0.1);
        kickGain.gain.setValueAtTime(0.16, absStart);
        kickGain.gain.exponentialRampToValueAtTime(0.0001, absStart + 0.14);
        kickOsc.connect(kickGain);
        kickGain.connect(masterGain);
        kickOsc.start(absStart);
        kickOsc.stop(absStart + 0.16);
        createdNodes.push(kickOsc, kickGain);
      }

      // Light airy shaker on off-beats
      if (t + beat * 0.5 < duration) {
        const hatStart = playbackStartTime + t + beat * 0.5;
        const hatSrc = ctx.createBufferSource();
        hatSrc.buffer = noiseBuf;
        const hatFilter = ctx.createBiquadFilter();
        hatFilter.type = "highpass";
        hatFilter.frequency.setValueAtTime(6000, hatStart);
        const hatGain = ctx.createGain();
        hatGain.gain.setValueAtTime(0.035, hatStart);
        hatGain.gain.exponentialRampToValueAtTime(0.0001, hatStart + 0.05);
        hatSrc.connect(hatFilter);
        hatFilter.connect(hatGain);
        hatGain.connect(masterGain);
        hatSrc.start(hatStart);
        createdNodes.push(hatSrc, hatFilter, hatGain);
      }

      // Warm bass pulse
      if (beatInBar === 0 || beatInBar === 2) {
        scheduleTone("triangle", chord.bass, t, beat * 1.4, 0.24, 0.015, 0.2);
      }

      // Electric piano chord stab on beat 0 & syncopated beat 2.5
      if (beatInBar === 0) {
        for (const n of chord.notes) {
          scheduleTone("triangle", n, t, beat * 2.2, 0.11, 0.02, 0.45);
        }
      } else if (beatInBar === 2 && t + beat * 0.5 < duration) {
        for (const n of chord.notes) {
          scheduleTone("sine", n, t + beat * 0.5, beat * 1.3, 0.095, 0.015, 0.35);
        }
      }

      // Bright sparkling pluck arpeggio on eighth notes
      const arpNote = chord.arp[beatInBar % chord.arp.length];
      scheduleTone("sine", arpNote, t, beat * 0.75, 0.09, 0.01, 0.22);
      if (t + beat * 0.5 < duration) {
        const arpNote2 = chord.arp[(beatInBar + 1) % chord.arp.length];
        scheduleTone("triangle", arpNote2, t + beat * 0.5, beat * 0.55, 0.065, 0.01, 0.18);
      }
    }
    return createdNodes;
  }

  // Case 3: Luxury Lounge Piano (86 BPM - warm Rhodes & delicate penthouse melody)
  if (trackId === "luxury-piano") {
    const beat = 60 / 86;
    const progression = [
      { bass: 146.83, chord: [293.66, 369.99, 440.0, 554.37], melody: [587.33, 659.25, 739.99, 659.25] }, // Dmaj7
      { bass: 123.47, chord: [246.94, 293.66, 369.99, 440.0], melody: [554.37, 587.33, 659.25, 587.33] }, // Bm7
      { bass: 98.0, chord: [196.0, 246.94, 293.66, 369.99], melody: [493.88, 587.33, 659.25, 739.99] }, // Gmaj7
      { bass: 110.0, chord: [220.0, 277.18, 329.63, 392.0], melody: [554.37, 659.25, 587.33, 493.88] }, // A7sus
    ];
    const barDur = beat * 4;
    const totalBars = Math.ceil(duration / barDur);

    for (let bar = 0; bar < totalBars; bar++) {
      const barStart = bar * barDur;
      if (barStart >= duration) break;
      const p = progression[bar % progression.length];

      // Deep warm bass
      scheduleTone("sine", p.bass, barStart, barDur * 0.92, 0.25, 0.04, 0.6);

      // Rolled Rhodes chord voicing
      p.chord.forEach((freq, idx) => {
        scheduleTone("triangle", freq, barStart + idx * 0.045, barDur * 0.88, 0.125, 0.02, 0.75);
        scheduleTone("sine", freq * 2, barStart + idx * 0.045, barDur * 0.45, 0.032, 0.015, 0.35);
      });

      // Delicate upper piano melody notes
      p.melody.forEach((note, idx) => {
        const noteTime = barStart + idx * beat + (idx % 2 === 1 ? beat * 0.25 : 0);
        if (noteTime < duration) {
          scheduleTone("sine", note, noteTime, beat * 1.15, 0.11, 0.015, 0.45);
        }
      });
    }
    return createdNodes;
  }

  // Case 4: Warm Acoustic Breeze (96 BPM - fingerpicked acoustic guitar + soft body)
  if (trackId === "warm-acoustic") {
    const eighth = (60 / 96) / 2;
    const patterns = [
      [196.0, 293.66, 392.0, 493.88, 392.0, 293.66, 440.0, 392.0], // G add9
      [164.81, 246.94, 329.63, 392.0, 329.63, 246.94, 392.0, 329.63], // Em7
      [130.81, 261.63, 329.63, 392.0, 329.63, 261.63, 392.0, 329.63], // Cadd9
      [146.83, 220.0, 293.66, 369.99, 293.66, 220.0, 329.63, 293.66], // D
    ];
    const totalSteps = Math.ceil(duration / eighth);
    for (let s = 0; s < totalSteps; s++) {
      const t = s * eighth;
      if (t >= duration) break;
      const bar = Math.floor(s / 8) % patterns.length;
      const pat = patterns[bar];
      const freq = pat[s % 8];

      // Plucked acoustic string tone (triangle + crisp harmonic)
      scheduleTone("triangle", freq, t, eighth * 2.4, s % 8 === 0 ? 0.22 : 0.145, 0.008, 0.36);
      scheduleTone("sine", freq * 2, t, eighth * 0.9, 0.04, 0.005, 0.14);

      // Gentle warm pad underneath each bar
      if (s % 8 === 0) {
        scheduleTone("sine", pat[0] * 0.5, t, eighth * 7.8, 0.14, 0.12, 0.6);
      }
    }
    return createdNodes;
  }

  // Case 5: Cinematic Showcase (Lush architectural pad + harmonic shimmer)
  const chordBank: number[][] = [
    [146.83, 220.0, 277.18, 329.63, 440.0],
    [123.47, 185.0, 220.0, 293.66, 369.99],
    [196.0, 246.94, 293.66, 369.99, 440.0],
    [146.83, 220.0, 293.66, 369.99, 587.33],
  ];
  const barLen = Math.max(2.5, duration / chordBank.length);
  chordBank.forEach((freqs, idx) => {
    const start = idx * barLen;
    if (start >= duration) return;
    const segDur = Math.min(barLen + 0.4, duration - start);
    freqs.forEach((freq, fIdx) => {
      scheduleTone(
        fIdx === 0 ? "sine" : "triangle",
        freq,
        start,
        segDur,
        fIdx === 0 ? 0.2 : 0.115,
        Math.min(0.85, segDur * 0.3),
        Math.min(0.95, segDur * 0.35)
      );
    });
    // Subtle shimmering bell pulse halfway through each chord
    if (start + barLen * 0.45 < duration) {
      scheduleTone("sine", freqs[freqs.length - 1] * 2, start + barLen * 0.45, 1.4, 0.06, 0.03, 0.9);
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

/**
 * Always selects a MediaRecorder MIME type that explicitly includes an audio codec
 * so exported videos NEVER lose their soundtrack/voiceover track.
 */
function pickSupportedRecorderMimeType(): { mimeType: string; extension: string } {
  const candidates: Array<{ mimeType: string; extension: string }> = [
    { mimeType: "video/webm;codecs=vp9,opus", extension: "webm" },
    { mimeType: "video/webm;codecs=vp8,opus", extension: "webm" },
    { mimeType: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", extension: "mp4" },
    { mimeType: "video/webm", extension: "webm" },
    { mimeType: "video/mp4", extension: "mp4" },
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

export interface ExportVideoOptions {
  /** Pre-unlocked AudioContext from user click gesture so browsers never silence audio */
  audioContext?: AudioContext | null;
  /** Optional custom uploaded music AudioBuffer */
  customMusicBuffer?: AudioBuffer | null;
  /** Play sound live through user's speakers while rendering */
  monitorAudio?: boolean;
  /** Voiceover loudness multiplier (default 1.0 = full clear speech) */
  voiceoverVolume?: number;
  signal?: AbortSignal;
}

/**
 * Renders the exact trimmed [trimStartSec, trimEndSec] range using the chosen
 * ExportPreset resolution, FPS, and bitrate with synced voiceover & background music.
 */
export async function exportWalkthroughVideo(
  assets: LoadedAssetsMap,
  project: WalkthroughProject,
  scenes: WalkthroughScene[],
  voiceoverBase64: string | null,
  onProgress: (percent: number, timeSec: number) => void,
  options?: ExportVideoOptions
): Promise<ExportResult> {
  const signal = options?.signal;
  const monitorAudio = Boolean(options?.monitorAudio);
  const customMusicBuffer = options?.customMusicBuffer ?? null;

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

  // Reuse pre-unlocked AudioContext if supplied, otherwise create & resume cleanly
  const ownsAudioCtx = !options?.audioContext || options.audioContext.state === "closed";
  const audioCtx = ownsAudioCtx ? new AudioContext() : options.audioContext!;
  if (audioCtx.state === "suspended") {
    await audioCtx.resume();
  }

  const audioDest = audioCtx.createMediaStreamDestination();

  // Mastering bus with gentle DynamicsCompressor so voiceover + music stay clean & loud
  const mixBus = audioCtx.createGain();
  mixBus.gain.value = 1.0;

  const compressor = audioCtx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-16, audioCtx.currentTime);
  compressor.knee.setValueAtTime(18, audioCtx.currentTime);
  compressor.ratio.setValueAtTime(3.2, audioCtx.currentTime);
  compressor.attack.setValueAtTime(0.01, audioCtx.currentTime);
  compressor.release.setValueAtTime(0.18, audioCtx.currentTime);

  mixBus.connect(compressor);
  compressor.connect(audioDest);

  // Optional live speaker monitoring so user hears sound while generating the video
  let monitorGain: GainNode | null = null;
  if (monitorAudio) {
    monitorGain = audioCtx.createGain();
    monitorGain.gain.value = 0.85;
    compressor.connect(monitorGain);
    monitorGain.connect(audioCtx.destination);
  }

  // Keep-alive sub-audible signal ensures MediaStreamAudioDestinationNode delivers
  // active audio packets immediately when MediaRecorder.start() runs
  const keepAliveOsc = audioCtx.createOscillator();
  const keepAliveGain = audioCtx.createGain();
  keepAliveOsc.frequency.value = 60;
  keepAliveGain.gain.value = 0.00002;
  keepAliveOsc.connect(keepAliveGain);
  keepAliveGain.connect(audioDest);
  keepAliveOsc.start();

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

  const activeNodes: AudioNode[] = [mixBus, compressor, keepAliveOsc, keepAliveGain];
  if (monitorGain) activeNodes.push(monitorGain);

  return new Promise<ExportResult>((resolve, reject) => {
    let rafId = 0;
    let aborted = false;

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      for (const node of activeNodes) {
        try {
          if ("stop" in node && typeof (node as OscillatorNode).stop === "function") {
            (node as OscillatorNode).stop();
          }
          node.disconnect();
        } catch {
          // Already stopped
        }
      }
      combinedStream.getTracks().forEach((t) => t.stop());
      videoStream.getTracks().forEach((t) => t.stop());
      if (ownsAudioCtx) {
        audioCtx.close().catch(() => {});
      }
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

    // Schedule ALL audio sources BEFORE recorder.start() so the audio stream is hot on frame 0
    const audioStart = audioCtx.currentTime + 0.08;
    let voiceWindowSec: { start: number; end: number } | null = null;

    if (voiceBuffer) {
      const rate = project.voicePlaybackRate;
      const voiceStartInTimeline = project.voiceStartOffsetSec;
      const voiceDurationInTimeline = voiceBuffer.duration / rate;
      const voiceEndInTimeline = voiceStartInTimeline + voiceDurationInTimeline;

      const overlapStart = Math.max(trimStart, voiceStartInTimeline);
      const overlapEnd = Math.min(trimEnd, voiceEndInTimeline);

      if (overlapEnd > overlapStart) {
        voiceWindowSec = { start: overlapStart, end: overlapEnd };
        const voiceSource = audioCtx.createBufferSource();
        voiceSource.buffer = voiceBuffer;
        voiceSource.playbackRate.value = rate;
        const voiceNodes = connectClearVoiceChain(
          audioCtx,
          voiceSource,
          mixBus,
          options?.voiceoverVolume ?? 1.0
        );

        const delayIntoExport = overlapStart - trimStart;
        const bufferOffset = (overlapStart - voiceStartInTimeline) * rate;
        const playBufferDuration = (overlapEnd - overlapStart) * rate;

        voiceSource.start(
          audioStart + delayIntoExport,
          Math.max(0, bufferOffset),
          Math.max(0.05, playBufferDuration)
        );
        activeNodes.push(voiceSource, ...voiceNodes);
      }
    }

    if (project.ambientMusicEnabled) {
      const musicNodes = scheduleAmbientSoundtrack(
        audioCtx,
        mixBus,
        trimStart,
        audioStart,
        project.ambientMusicVolume,
        project.totalDurationSec,
        trimEnd,
        {
          trackId: project.musicTrackId || "upbeat-promo",
          customMusicBuffer,
          voiceWindowSec,
        }
      );
      activeNodes.push(...musicNodes);
    }

    recorder.start(250);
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

      if (elapsedSec >= cutDurationSec + 0.12) {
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
