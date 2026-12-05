import React, { useRef } from "react";
import {
  Music,
  Play,
  Square,
  Upload,
  Volume2,
  X,
  Headphones,
} from "lucide-react";
import {
  MUSIC_TRACKS,
  type MusicTrackId,
  type WalkthroughProject,
} from "../walkthrough/config";

interface BackgroundMusicPanelProps {
  project: WalkthroughProject;
  voiceoverVolume: number;
  customMusicName: string | null;
  previewingTrackId: MusicTrackId | null;
  monitorDuringExport: boolean;
  onUpdateProject: (patch: Partial<WalkthroughProject>) => void;
  onChangeVoiceoverVolume: (vol: number) => void;
  onTogglePreviewTrack: (trackId: MusicTrackId) => void;
  onUploadCustomMusic: (file: File) => void;
  onClearCustomMusic: () => void;
  onToggleMonitorDuringExport: () => void;
}

export const BackgroundMusicPanel: React.FC<BackgroundMusicPanelProps> = ({
  project,
  voiceoverVolume,
  customMusicName,
  previewingTrackId,
  monitorDuringExport,
  onUpdateProject,
  onChangeVoiceoverVolume,
  onTogglePreviewTrack,
  onUploadCustomMusic,
  onClearCustomMusic,
  onToggleMonitorDuringExport,
}) => {
  const musicInputRef = useRef<HTMLInputElement | null>(null);
  const volumePct = Math.round(project.ambientMusicVolume * 100);
  const voicePct = Math.round(voiceoverVolume * 100);

  return (
    <section
      id="music"
      className="rounded-xl bg-zinc-900/60 border border-zinc-800/80 p-5 flex flex-col gap-4"
    >
      {/* Header + Master Music Toggle */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-100 tracking-tight flex items-center gap-2">
            <Music className="w-4 h-4 text-orange-400 shrink-0" />
            <span>Background Music &amp; Mix</span>
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            Select a built-in soundtrack or upload your own MP3/WAV. Auto-ducks under voiceover.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            onUpdateProject({ ambientMusicEnabled: !project.ambientMusicEnabled })
          }
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            project.ambientMusicEnabled
              ? "bg-orange-600 hover:bg-orange-500 text-white"
              : "bg-zinc-800 hover:bg-zinc-700 text-zinc-400"
          }`}
        >
          {project.ambientMusicEnabled ? "Music On" : "Music Off"}
        </button>
      </div>

      {/* Curated Real-Estate Soundtrack Options */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {MUSIC_TRACKS.map((track) => {
          const isSelected =
            project.ambientMusicEnabled && project.musicTrackId === track.id;
          const isPreviewing = previewingTrackId === track.id;

          return (
            <div
              key={track.id}
              onClick={() =>
                onUpdateProject({
                  ambientMusicEnabled: true,
                  musicTrackId: track.id,
                })
              }
              className={`rounded-lg border px-3 py-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                isSelected
                  ? "bg-orange-600/15 border-orange-500 text-zinc-100"
                  : "bg-zinc-950/70 border-zinc-800 hover:border-zinc-700 text-zinc-300"
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{track.name}</div>
                <div className="text-[11px] text-zinc-500 truncate mt-0.5">
                  {track.mood} · {track.bpm} BPM
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePreviewTrack(track.id);
                }}
                aria-label={isPreviewing ? `Stop ${track.name}` : `Preview ${track.name}`}
                title={isPreviewing ? "Stop preview" : "Preview track"}
                className={`inline-flex items-center justify-center w-7 h-7 rounded-md shrink-0 transition-colors cursor-pointer ${
                  isPreviewing
                    ? "bg-orange-600 text-white"
                    : "bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                }`}
              >
                {isPreviewing ? (
                  <Square className="w-3 h-3 fill-current" />
                ) : (
                  <Play className="w-3 h-3 fill-current ml-0.5" />
                )}
              </button>
            </div>
          );
        })}
      </div>

      {/* Custom Uploaded Music Slot */}
      <div className="rounded-lg bg-zinc-950/75 border border-zinc-800/90 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium text-zinc-200 truncate">
            {customMusicName ? customMusicName : "Custom Background Music (Optional)"}
          </div>
          <div className="text-[11px] text-zinc-500">
            {customMusicName
              ? project.musicTrackId === "custom"
                ? "Active · Loops smoothly to match video length"
                : "Uploaded · Click Use to activate"
              : "Upload any MP3, WAV, or M4A music track from your device"}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {customMusicName && (
            <>
              <button
                type="button"
                onClick={() => onTogglePreviewTrack("custom")}
                className={`inline-flex items-center justify-center w-7 h-7 rounded-md transition-colors cursor-pointer ${
                  previewingTrackId === "custom"
                    ? "bg-orange-600 text-white"
                    : "bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                }`}
                title="Preview custom track"
              >
                {previewingTrackId === "custom" ? (
                  <Square className="w-3 h-3 fill-current" />
                ) : (
                  <Play className="w-3 h-3 fill-current ml-0.5" />
                )}
              </button>
              {project.musicTrackId !== "custom" && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProject({
                      ambientMusicEnabled: true,
                      musicTrackId: "custom",
                    })
                  }
                  className="px-2.5 py-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-[11px] font-medium cursor-pointer"
                >
                  Use
                </button>
              )}
              <button
                type="button"
                onClick={onClearCustomMusic}
                aria-label="Remove custom music"
                className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => musicInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{customMusicName ? "Replace" : "Upload Music"}</span>
          </button>
          <input
            ref={musicInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadCustomMusic(file);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {/* Voiceover (Full) & Background Music (Low) Mix Sliders */}
      <div className="flex flex-col gap-3 pt-1">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="voice-vol-slider"
              className="text-zinc-300 font-medium inline-flex items-center gap-1.5"
            >
              <Volume2 className="w-3.5 h-3.5 text-orange-400" />
              <span>Voiceover Volume (Full Clarity)</span>
            </label>
            <span className="font-mono tabular-nums text-zinc-100">{voicePct}%</span>
          </div>
          <input
            id="voice-vol-slider"
            type="range"
            min={0.5}
            max={1.4}
            step={0.05}
            value={voiceoverVolume}
            onChange={(e) => onChangeVoiceoverVolume(Number(e.target.value))}
            className="studio-slider w-full"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="music-vol-slider"
              className="text-zinc-400 inline-flex items-center gap-1.5"
            >
              <Volume2 className="w-3.5 h-3.5 text-zinc-500" />
              <span>Background Music (Soft Bed)</span>
            </label>
            <span className="font-mono tabular-nums text-zinc-200">{volumePct}%</span>
          </div>
          <input
            id="music-vol-slider"
            type="range"
            min={0.05}
            max={1}
            step={0.05}
            value={project.ambientMusicVolume}
            disabled={!project.ambientMusicEnabled}
            onChange={(e) =>
              onUpdateProject({ ambientMusicVolume: Number(e.target.value) })
            }
            className="studio-slider w-full disabled:opacity-40"
          />
        </div>

        <label className="flex items-center justify-between gap-3 text-xs text-zinc-400 cursor-pointer select-none pt-1 border-t border-zinc-800/70">
          <span className="inline-flex items-center gap-1.5">
            <Headphones className="w-3.5 h-3.5 text-zinc-500" />
            <span>Play live audio while generating video</span>
          </span>
          <input
            type="checkbox"
            checked={monitorDuringExport}
            onChange={onToggleMonitorDuringExport}
            className="accent-orange-500 w-4 h-4 cursor-pointer"
          />
        </label>
      </div>
    </section>
  );
};
