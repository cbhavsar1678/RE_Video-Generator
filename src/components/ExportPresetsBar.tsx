import React from "react";
import { SlidersHorizontal } from "lucide-react";
import {
  EXPORT_PRESETS,
  type ExportPreset,
  type ExportPresetId,
} from "../walkthrough/config";

interface ExportPresetsBarProps {
  selectedPresetId: ExportPresetId;
  disabled?: boolean;
  onSelectPreset: (preset: ExportPreset) => void;
}

export const ExportPresetsBar: React.FC<ExportPresetsBarProps> = ({
  selectedPresetId,
  disabled = false,
  onSelectPreset,
}) => {
  return (
    <div className="rounded-xl bg-zinc-900/50 border border-zinc-800/80 p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-3.5 h-3.5 text-orange-400" />
          <span className="text-xs font-semibold text-zinc-100">Export Presets</span>
        </div>
        <span className="text-[11px] text-zinc-500">
          Automatically sets resolution, aspect ratio, and bitrate
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2">
        {EXPORT_PRESETS.map((preset) => {
          const isSelected = preset.id === selectedPresetId;
          return (
            <button
              key={preset.id}
              type="button"
              disabled={disabled}
              onClick={() => onSelectPreset(preset)}
              className={`text-left rounded-lg p-3 border transition-all cursor-pointer disabled:opacity-50 ${
                isSelected
                  ? "bg-zinc-800/90 border-orange-500 text-zinc-50"
                  : "bg-zinc-950/70 border-zinc-800/90 hover:border-zinc-700 text-zinc-300"
              }`}
            >
              <div className="text-xs font-semibold truncate">{preset.name}</div>
              <div className="mt-1 text-[11px] text-zinc-400 truncate">
                {preset.platform}
              </div>
              <div className="mt-1.5 text-[10px] font-mono tabular-nums text-zinc-500">
                {preset.aspectRatio} · {(preset.videoBitsPerSecond / 1_000_000).toFixed(1)} Mbps
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
