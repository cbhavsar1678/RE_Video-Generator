import React, { useRef } from "react";
import { Scissors, RotateCcw, Play } from "lucide-react";
import type { WalkthroughProject, WalkthroughScene } from "../walkthrough/config";

interface VideoTrimEditorProps {
  project: WalkthroughProject;
  scenes: WalkthroughScene[];
  currentTime: number;
  disabled?: boolean;
  onChangeTrim: (trimStartSec: number, trimEndSec: number) => void;
  onSeek: (timeSec: number) => void;
  onPlayTrimmed: () => void;
}

function roundTenth(v: number): number {
  return Math.round(v * 10) / 10;
}

export const VideoTrimEditor: React.FC<VideoTrimEditorProps> = ({
  project,
  scenes,
  currentTime,
  disabled = false,
  onChangeTrim,
  onSeek,
  onPlayTrimmed,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const total = Math.max(1, project.totalDurationSec);
  const trimStart = Math.max(0, Math.min(project.trimStartSec, total - 1));
  const trimEnd = Math.max(trimStart + 1, Math.min(project.trimEndSec, total));
  const cutDuration = roundTenth(trimEnd - trimStart);
  const isTrimmed = trimStart > 0.05 || trimEnd < total - 0.05;

  const startPct = (trimStart / total) * 100;
  const endPct = (trimEnd / total) * 100;
  const playheadPct = Math.max(0, Math.min(100, (currentTime / total) * 100));

  const clientXToTime = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return roundTenth(ratio * total);
  };

  const beginHandleDrag = (
    handle: "start" | "end",
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (disabled) return;
    e.preventDefault();
    e.stopPropagation();

    const onMove = (moveEvent: PointerEvent) => {
      const t = clientXToTime(moveEvent.clientX);
      if (handle === "start") {
        const nextStart = Math.max(0, Math.min(t, trimEnd - 1));
        onChangeTrim(nextStart, trimEnd);
        onSeek(nextStart);
      } else {
        const nextEnd = Math.min(total, Math.max(t, trimStart + 1));
        onChangeTrim(trimStart, nextEnd);
        onSeek(nextEnd);
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const introEnd = scenes[0]?.endSec ?? project.introDurationSec;
  const outroStart = scenes[scenes.length - 1]?.startSec ?? total - project.outroDurationSec;

  return (
    <div className="rounded-xl bg-zinc-900/60 border border-zinc-800/80 p-4 flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Scissors className="w-3.5 h-3.5 text-orange-400" />
          <span className="text-xs font-semibold text-zinc-100">
            Video Trim Editor
          </span>
          <span className="text-xs text-zinc-500">·</span>
          <span className="text-xs font-mono tabular-nums text-zinc-300">
            {trimStart.toFixed(1)}s – {trimEnd.toFixed(1)}s ({cutDuration.toFixed(1)}s export)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={onPlayTrimmed}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-zinc-200 transition-colors cursor-pointer"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Preview Cut</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => onChangeTrim(roundTenth(introEnd), roundTenth(outroStart))}
            className="px-2.5 py-1 rounded-md border border-zinc-800 hover:border-zinc-700 text-[11px] text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            Walkthrough Only
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => onChangeTrim(0, Math.min(15, total))}
            className="px-2.5 py-1 rounded-md border border-zinc-800 hover:border-zinc-700 text-[11px] text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            First 15s
          </button>

          {isTrimmed && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChangeTrim(0, total)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-800 hover:border-zinc-700 text-[11px] text-orange-300 hover:text-orange-200 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Visual Dual-Handle Trim Track */}
      <div
        ref={trackRef}
        onClick={(e) => {
          if (disabled) return;
          const t = clientXToTime(e.clientX);
          onSeek(t);
        }}
        className="relative h-12 rounded-lg bg-zinc-950 border border-zinc-800 overflow-hidden select-none cursor-pointer"
      >
        {/* Scene Segment Blocks */}
        <div className="absolute inset-0 flex">
          {scenes.map((scene) => {
            const wPct = ((scene.endSec - scene.startSec) / total) * 100;
            const bgClass =
              scene.category === "intro"
                ? "bg-amber-950/55 border-r border-zinc-800/80"
                : scene.category === "exterior"
                  ? "bg-zinc-900/90 border-r border-zinc-800/70"
                  : scene.category === "interior"
                    ? "bg-stone-900/90 border-r border-zinc-800/70"
                    : "bg-orange-950/50";
            return (
              <div
                key={scene.id}
                style={{ width: `${wPct}%` }}
                className={`h-full flex items-end px-1.5 pb-1 overflow-hidden ${bgClass}`}
              >
                <span className="text-[10px] text-zinc-400 truncate">
                  {scene.category === "intro"
                    ? "Intro"
                    : scene.category === "outro"
                      ? "End"
                      : scene.title}
                </span>
              </div>
            );
          })}
        </div>

        {/* Dimmed Trimmed-Out Left Region */}
        {startPct > 0 && (
          <div
            style={{ width: `${startPct}%` }}
            className="absolute inset-y-0 left-0 bg-black/70 pointer-events-none"
          />
        )}

        {/* Dimmed Trimmed-Out Right Region */}
        {endPct < 100 && (
          <div
            style={{ width: `${100 - endPct}%` }}
            className="absolute inset-y-0 right-0 bg-black/70 pointer-events-none"
          />
        )}

        {/* Active Trimmed Selection Frame */}
        <div
          style={{ left: `${startPct}%`, width: `${Math.max(1, endPct - startPct)}%` }}
          className="absolute inset-y-0 border-y-2 border-orange-500/90 pointer-events-none"
        />

        {/* Current Playhead */}
        <div
          style={{ left: `${playheadPct}%` }}
          className="absolute inset-y-0 w-0.5 bg-white/90 pointer-events-none"
        />

        {/* Left (In) Handle */}
        <button
          type="button"
          disabled={disabled}
          aria-label="Trim start handle"
          onPointerDown={(e) => beginHandleDrag("start", e)}
          style={{ left: `calc(${startPct}% - 7px)` }}
          className="absolute inset-y-0 w-3.5 bg-orange-500 hover:bg-orange-400 flex items-center justify-center cursor-ew-resize z-10 rounded-l"
        >
          <span className="w-0.5 h-4 bg-zinc-950 rounded-full" />
        </button>

        {/* Right (Out) Handle */}
        <button
          type="button"
          disabled={disabled}
          aria-label="Trim end handle"
          onPointerDown={(e) => beginHandleDrag("end", e)}
          style={{ left: `calc(${endPct}% - 7px)` }}
          className="absolute inset-y-0 w-3.5 bg-orange-500 hover:bg-orange-400 flex items-center justify-center cursor-ew-resize z-10 rounded-r"
        >
          <span className="w-0.5 h-4 bg-zinc-950 rounded-full" />
        </button>
      </div>

      {/* Exact Numeric In / Out Inputs */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-zinc-400">
            <span>In</span>
            <input
              type="number"
              min={0}
              max={roundTenth(trimEnd - 1)}
              step={0.5}
              disabled={disabled}
              value={trimStart}
              onChange={(e) => {
                const v = Math.max(0, Math.min(Number(e.target.value) || 0, trimEnd - 1));
                onChangeTrim(roundTenth(v), trimEnd);
              }}
              className="w-16 rounded bg-zinc-950 border border-zinc-800 px-2 py-1 font-mono tabular-nums text-zinc-100 focus:border-orange-500 focus:outline-none"
            />
            <span className="text-zinc-500">s</span>
          </label>

          <label className="inline-flex items-center gap-1.5 text-zinc-400">
            <span>Out</span>
            <input
              type="number"
              min={roundTenth(trimStart + 1)}
              max={total}
              step={0.5}
              disabled={disabled}
              value={trimEnd}
              onChange={(e) => {
                const v = Math.min(total, Math.max(Number(e.target.value) || total, trimStart + 1));
                onChangeTrim(trimStart, roundTenth(v));
              }}
              className="w-16 rounded bg-zinc-950 border border-zinc-800 px-2 py-1 font-mono tabular-nums text-zinc-100 focus:border-orange-500 focus:outline-none"
            />
            <span className="text-zinc-500">s</span>
          </label>
        </div>

        <span className="text-[11px] text-zinc-500">
          Drag orange handles or enter seconds to export an exact trimmed clip
        </span>
      </div>
    </div>
  );
};
