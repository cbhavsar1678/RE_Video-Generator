import React, { useEffect, useRef } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Music,
  Download,
  RefreshCw,
  Shuffle,
  Film,
  X,
} from "lucide-react";
import {
  getExportPresetById,
  getPreviewDimensions,
  type ExportPreset,
  type WalkthroughProject,
  type WalkthroughScene,
} from "../walkthrough/config";
import { renderWalkthroughFrame, type LoadedAssetsMap } from "../walkthrough/renderer";
import { VideoTrimEditor } from "./VideoTrimEditor";
import { ExportPresetsBar } from "./ExportPresetsBar";

interface CinemaStageProps {
  assets: LoadedAssetsMap | null;
  assetsReady: boolean;
  project: WalkthroughProject;
  scenes: WalkthroughScene[];
  currentTime: number;
  isPlaying: boolean;
  isMuted: boolean;
  voiceoverReady: boolean;
  voiceoverLoading: boolean;
  isGeneratingVideo: boolean;
  generationStage: string;
  generationProgress: number;
  generatedVideoUrl: string | null;
  generatedVideoFilename: string;
  viewMode: "live" | "rendered";
  onChangeViewMode: (mode: "live" | "rendered") => void;
  onTogglePlay: () => void;
  onRestart: () => void;
  onSeek: (timeSec: number) => void;
  onPlayTrimmed: () => void;
  onChangeTrim: (trimStartSec: number, trimEndSec: number) => void;
  onToggleMute: () => void;
  onSelectExportPreset: (preset: ExportPreset) => void;
  onToggleAmbientMusic: () => void;
  onGenerateVideo: (options?: {
    forceFreshVoice?: boolean;
    shuffleMotion?: boolean;
    autoDownload?: boolean;
  }) => void;
  onDownloadVideo: () => void;
  onCancelGeneration: () => void;
}

function formatTimecode(sec: number, maxSec: number): string {
  const clamped = Math.max(0, Math.min(maxSec, sec));
  const whole = Math.floor(clamped);
  const tenths = Math.floor((clamped - whole) * 10);
  const s = String(whole).padStart(2, "0");
  return `00:${s}.${tenths}`;
}

export const CinemaStage: React.FC<CinemaStageProps> = ({
  assets,
  assetsReady,
  project,
  scenes,
  currentTime,
  isPlaying,
  isMuted,
  voiceoverReady,
  voiceoverLoading,
  isGeneratingVideo,
  generationStage,
  generationProgress,
  generatedVideoUrl,
  generatedVideoFilename,
  viewMode,
  onChangeViewMode,
  onTogglePlay,
  onRestart,
  onSeek,
  onPlayTrimmed,
  onChangeTrim,
  onToggleMute,
  onSelectExportPreset,
  onToggleAmbientMusic,
  onGenerateVideo,
  onDownloadVideo,
  onCancelGeneration,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { width, height } = getPreviewDimensions(project.aspectRatio);
  const activePreset = getExportPresetById(project.exportPresetId);
  const totalSec = project.totalDurationSec;
  const trimmedCutSec = Math.max(
    1,
    Math.round((project.trimEndSec - project.trimStartSec) * 10) / 10
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !assets || scenes.length === 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    renderWalkthroughFrame(ctx, width, height, currentTime, assets, project, scenes);
  }, [assets, currentTime, project, scenes, width, height]);

  const activeScene =
    scenes.find((s) => currentTime >= s.startSec && currentTime < s.endSec) ??
    scenes[scenes.length - 1];

  const isVertical = project.aspectRatio === "9:16";
  const isSquare = project.aspectRatio === "1:1";

  const frameClass = isVertical
    ? "w-full max-w-[300px] sm:max-w-[325px] aspect-[9/16]"
    : isSquare
      ? "w-full max-w-[430px] aspect-square"
      : "w-full aspect-video";

  return (
    <div className="flex flex-col gap-4">
      {/* Top Stage Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-zinc-400">
          <span className="font-medium text-zinc-100">
            {activeScene?.chapterLabel || "Preview"}
          </span>
          <span aria-hidden="true">·</span>
          <span className="truncate max-w-[190px]">{activeScene?.title}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-zinc-500">
            {activePreset.width}×{activePreset.height} · {activePreset.name}
          </span>
        </div>

        {generatedVideoUrl && !isGeneratingVideo && (
          <div className="flex items-center gap-1 rounded-lg bg-zinc-900 p-1 border border-zinc-800">
            <button
              type="button"
              onClick={() => onChangeViewMode("live")}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === "live"
                  ? "bg-zinc-100 text-zinc-950"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              Studio Editor
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode("rendered")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === "rendered"
                  ? "bg-orange-600 text-white"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>Generated Video</span>
            </button>
          </div>
        )}
      </div>

      {/* Main Cinema Viewport */}
      <div className="relative flex items-center justify-center rounded-xl bg-[#050505] border border-zinc-800/90 overflow-hidden p-3 sm:p-5 min-h-[380px] sm:min-h-[450px]">
        {viewMode === "rendered" && generatedVideoUrl && !isGeneratingVideo ? (
          <div className={`relative overflow-hidden rounded-lg bg-black shadow-2xl ${frameClass}`}>
            <video
              key={generatedVideoUrl}
              src={generatedVideoUrl}
              controls
              playsInline
              className="w-full h-full object-contain bg-black"
            />
          </div>
        ) : (
          <div
            className={`relative overflow-hidden rounded-lg bg-black shadow-2xl transition-all duration-200 ${frameClass}`}
          >
            <canvas
              ref={canvasRef}
              width={width}
              height={height}
              onClick={() => {
                if (!isGeneratingVideo) onTogglePlay();
              }}
              className="w-full h-full block cursor-pointer"
            />

            {isGeneratingVideo && (
              <div className="absolute inset-0 bg-black/55 backdrop-blur-[2px] flex flex-col items-center justify-center p-6 text-center">
                <div className="w-full max-w-xs flex flex-col gap-3">
                  <div className="text-sm font-semibold text-white">
                    {generationStage}
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full bg-orange-500 transition-all duration-150"
                      style={{ width: `${generationProgress}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-zinc-300 font-mono tabular-nums">
                    <span>{generationProgress}%</span>
                    <button
                      type="button"
                      onClick={onCancelGeneration}
                      className="inline-flex items-center gap-1 text-zinc-400 hover:text-white font-sans cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {!isPlaying && !isGeneratingVideo && assetsReady && (
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label="Play walkthrough preview"
                className="group absolute inset-0 flex flex-col items-center justify-center bg-black/25 hover:bg-black/35 transition-colors cursor-pointer"
              >
                <span className="flex items-center justify-center w-16 h-16 rounded-full bg-orange-600/95 text-white shadow-lg group-hover:scale-105 transition-transform">
                  <Play className="w-7 h-7 fill-current ml-0.5" />
                </span>
                <span className="mt-3 text-xs font-medium tracking-wide text-white/95 drop-shadow">
                  {voiceoverLoading
                    ? "Synthesizing Voiceover…"
                    : voiceoverReady
                      ? "Preview Walkthrough with Voiceover"
                      : "Preview Walkthrough"}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Transport Bar */}
      {viewMode === "live" && (
        <div className="rounded-xl bg-zinc-900/70 border border-zinc-800/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              disabled={!assetsReady || isGeneratingVideo}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-100 hover:bg-white disabled:opacity-50 text-zinc-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>
                    {currentTime > project.trimStartSec + 0.1 &&
                    currentTime < project.trimEndSec - 0.1
                      ? "Resume"
                      : "Play"}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onRestart}
              disabled={isGeneratingVideo}
              aria-label="Restart from trim start"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restart</span>
            </button>

            <span className="ml-2 font-mono tabular-nums text-xs text-zinc-300">
              {formatTimecode(currentTime, totalSec)}{" "}
              <span className="text-zinc-600">/</span>{" "}
              <span className="text-zinc-500">{formatTimecode(totalSec, totalSec)}</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleAmbientMusic}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                project.ambientMusicEnabled
                  ? "bg-zinc-800 border-zinc-700 text-zinc-100"
                  : "bg-transparent border-zinc-800 text-zinc-500 hover:text-zinc-300"
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              <span>{project.ambientMusicEnabled ? "Music On" : "Music Off"}</span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? "Unmute audio" : "Mute audio"}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 text-zinc-200 transition-colors shrink-0 cursor-pointer"
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4 text-zinc-400" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Interactive Dual-Handle Video Trim Editor */}
      <VideoTrimEditor
        project={project}
        scenes={scenes}
        currentTime={currentTime}
        disabled={isGeneratingVideo}
        onChangeTrim={onChangeTrim}
        onSeek={onSeek}
        onPlayTrimmed={onPlayTrimmed}
      />

      {/* Export Presets Picker */}
      <ExportPresetsBar
        selectedPresetId={project.exportPresetId}
        disabled={isGeneratingVideo}
        onSelectPreset={onSelectExportPreset}
      />

      {/* Generate / Regenerate / Download Action Strip */}
      <div className="rounded-xl bg-zinc-900/50 border border-zinc-800/80 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onGenerateVideo({ forceFreshVoice: false })}
            disabled={isGeneratingVideo || !assetsReady}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Film className="w-3.5 h-3.5" />
            <span>
              {generatedVideoUrl
                ? `Generate ${trimmedCutSec}s (${activePreset.aspectRatio})`
                : `Generate ${trimmedCutSec}s Video`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onGenerateVideo({ forceFreshVoice: true })}
            disabled={isGeneratingVideo || !assetsReady}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Regenerate Voice + Video</span>
          </button>

          <button
            type="button"
            onClick={() => onGenerateVideo({ shuffleMotion: true })}
            disabled={isGeneratingVideo || !assetsReady}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-800 hover:border-zinc-700 disabled:opacity-50 text-zinc-300 hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span>New Camera Motion</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onDownloadVideo}
          disabled={isGeneratingVideo || !assetsReady}
          title={
            generatedVideoUrl
              ? `Download ${generatedVideoFilename}`
              : "Renders and downloads your trimmed walkthrough video"
          }
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-100 hover:bg-white disabled:opacity-50 text-zinc-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{generatedVideoUrl ? "Download Video" : "Render & Download"}</span>
        </button>
      </div>
    </div>
  );
};
