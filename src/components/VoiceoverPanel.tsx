import React, { useRef, useState } from "react";
import {
  Mic,
  RefreshCw,
  Download,
  Upload,
  Volume2,
  AlertCircle,
  Wand2,
  Copy,
  Check,
  Loader2,
} from "lucide-react";
import type { WalkthroughProject } from "../walkthrough/config";
import { postJsonApi } from "../lib/apiClient";

interface VoiceoverPanelProps {
  project: WalkthroughProject;
  voiceoverBase64: string | null;
  voiceoverDurationSec: number | null;
  isGenerating: boolean;
  error: string | null;
  isVoiceDirty: boolean;
  onUpdateProject: (patch: Partial<WalkthroughProject>) => void;
  onRegenerate: () => void;
  onTestVoiceOnly: () => void;
  onDownloadWav: () => void;
  onUploadAudioFile: (file: File) => void;
}

export const VoiceoverPanel: React.FC<VoiceoverPanelProps> = ({
  project,
  voiceoverBase64,
  voiceoverDurationSec,
  isGenerating,
  error,
  isVoiceDirty,
  onUpdateProject,
  onRegenerate,
  onTestVoiceOnly,
  onDownloadWav,
  onUploadAudioFile,
}) => {
  const audioUploadRef = useRef<HTMLInputElement | null>(null);
  const [aiLanguage, setAiLanguage] = useState<"hinglish" | "hindi" | "english">("hinglish");
  const [aiHighlights, setAiHighlights] = useState("");
  const [aiWriting, setAiWriting] = useState(false);
  const [aiFitting, setAiFitting] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [socialCaption, setSocialCaption] = useState<string | null>(null);
  const [copiedCaption, setCopiedCaption] = useState(false);

  const trimmedDurationSec = Math.max(
    5,
    Math.round((project.trimEndSec - project.trimStartSec) * 10) / 10
  );

  const effectiveDuration =
    voiceoverDurationSec && project.voicePlaybackRate > 0
      ? voiceoverDurationSec / project.voicePlaybackRate
      : null;

  const handleAiWriteScript = async () => {
    setAiWriting(true);
    setAiError(null);
    try {
      const data = await postJsonApi<{
        voiceoverScript: string;
        propertyTagline?: string;
        socialCaption?: string;
      }>("/api/ai/script", {
        projectName: project.projectName,
        brandName: project.brandName,
        locationLine: project.locationLine,
        propertyTagline: project.propertyTagline,
        highlights: aiHighlights,
        language: aiLanguage,
        tone: project.voiceTone,
        durationSec: trimmedDurationSec,
      });

      const patch: Partial<WalkthroughProject> = {
        voiceoverScript: data.voiceoverScript,
      };
      if (data.propertyTagline && !project.propertyTagline.trim()) {
        patch.propertyTagline = data.propertyTagline;
      }
      onUpdateProject(patch);
      if (data.socialCaption) {
        setSocialCaption(data.socialCaption);
      }
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : "Could not generate script.");
    } finally {
      setAiWriting(false);
    }
  };

  const handleAiFitToDuration = async () => {
    if (!project.voiceoverScript.trim()) return;
    setAiFitting(true);
    setAiError(null);
    try {
      const data = await postJsonApi<{ voiceoverScript: string }>("/api/ai/fit-script", {
        script: project.voiceoverScript,
        targetDurationSec: trimmedDurationSec,
        tone: project.voiceTone,
      });
      onUpdateProject({ voiceoverScript: data.voiceoverScript });
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : "Could not optimize script.");
    } finally {
      setAiFitting(false);
    }
  };

  const handleCopySocial = () => {
    if (!socialCaption) return;
    navigator.clipboard?.writeText(socialCaption).then(() => {
      setCopiedCaption(true);
      setTimeout(() => setCopiedCaption(false), 1800);
    });
  };

  return (
    <section
      id="voiceover"
      className="rounded-xl bg-zinc-900/60 border border-zinc-800/80 p-5 flex flex-col gap-5"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-100 tracking-tight">
            AI Script &amp; Voiceover Studio
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            Generate timed real-estate scripts with AI and synthesize studio female narration.
          </p>
        </div>
        <Mic className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
      </div>

      {/* AI Script Assistant Controls */}
      <div className="rounded-lg bg-zinc-950/75 border border-zinc-800/90 p-3.5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5">
            <Wand2 className="w-3.5 h-3.5 text-orange-400" />
            <span>AI Script Writer</span>
          </span>
          <div className="flex items-center gap-1 rounded-md bg-zinc-900 p-0.5 border border-zinc-800">
            {(["hinglish", "hindi", "english"] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setAiLanguage(lang)}
                className={`px-2 py-0.5 rounded text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                  aiLanguage === lang
                    ? "bg-zinc-100 text-zinc-950"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {lang}
              </button>
            ))}
          </div>
        </div>

        <input
          type="text"
          value={aiHighlights}
          onChange={(e) => setAiHighlights(e.target.value)}
          placeholder="Key highlights (e.g. Near GIFT City, swimming pool, 3 BHK resale & rent)…"
          className="w-full rounded-md bg-zinc-900/90 border border-zinc-800 focus:border-orange-500 focus:outline-none px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAiWriteScript}
            disabled={aiWriting || aiFitting}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-100 hover:bg-white disabled:opacity-50 text-zinc-950 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
          >
            {aiWriting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Wand2 className="w-3.5 h-3.5" />
            )}
            <span>{aiWriting ? "Writing Script…" : `AI Write (${trimmedDurationSec}s)`}</span>
          </button>

          <button
            type="button"
            onClick={handleAiFitToDuration}
            disabled={aiWriting || aiFitting || !project.voiceoverScript.trim()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 disabled:opacity-45 text-zinc-200 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            {aiFitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3 h-3" />
            )}
            <span>{aiFitting ? "Fitting…" : "AI Fit to Trim"}</span>
          </button>
        </div>

        {aiError && <div className="text-[11px] text-red-300">{aiError}</div>}

        {socialCaption && (
          <div className="pt-2 border-t border-zinc-800/80 flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-zinc-400">
                AI Social Post Caption
              </span>
              <button
                type="button"
                onClick={handleCopySocial}
                className="inline-flex items-center gap-1 text-[11px] text-orange-400 hover:text-orange-300 cursor-pointer"
              >
                {copiedCaption ? (
                  <>
                    <Check className="w-3 h-3" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <p className="text-[11px] text-zinc-300 leading-relaxed">{socialCaption}</p>
          </div>
        )}
      </div>

      {/* Script Editor */}
      <div className="flex flex-col gap-2">
        <label htmlFor="vo-script" className="text-xs font-medium text-zinc-300">
          Narration Script
        </label>
        <textarea
          id="vo-script"
          rows={4}
          value={project.voiceoverScript}
          onChange={(e) => onUpdateProject({ voiceoverScript: e.target.value })}
          className="w-full rounded-lg bg-zinc-950 border border-zinc-800 focus:border-orange-500 focus:outline-none px-3.5 py-2.5 text-sm leading-relaxed text-zinc-100 resize-none"
          placeholder="Type your project voiceover script or generate one with AI above…"
        />
        <div className="flex items-center justify-between text-xs text-zinc-500">
          <span>
            {effectiveDuration
              ? `${effectiveDuration.toFixed(1)}s paced · 24 kHz WAV`
              : isGenerating
                ? "Synthesizing studio audio…"
                : project.voiceoverScript.trim()
                  ? "Ready to synthesize"
                  : "Optional · Add script for voiceover"}
          </span>
          <span className="font-mono tabular-nums">
            {project.voiceoverScript.length} chars
          </span>
        </div>
      </div>

      {/* Delivery Style Selector */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-zinc-300">Delivery Energy</span>
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
          <button
            type="button"
            onClick={() =>
              onUpdateProject({ voiceTone: "excited", voicePlaybackRate: 1.12 })
            }
            className={`px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              project.voiceTone === "excited"
                ? "bg-orange-600 text-white"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            Excited &amp; Upbeat
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateProject({ voiceTone: "calm", voicePlaybackRate: 0.94 })
            }
            className={`px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              project.voiceTone === "calm"
                ? "bg-zinc-100 text-zinc-950"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            Warm &amp; Slow
          </button>
        </div>
      </div>

      {/* Female Voice Persona Selector */}
      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-zinc-300">Female Voice Profile</span>
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
          <button
            type="button"
            onClick={() => onUpdateProject({ voiceName: "Kore" })}
            className={`px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              project.voiceName === "Kore"
                ? "bg-zinc-100 text-zinc-950"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            Kore · Bright &amp; Crisp
          </button>
          <button
            type="button"
            onClick={() => onUpdateProject({ voiceName: "Zephyr" })}
            className={`px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              project.voiceName === "Zephyr"
                ? "bg-zinc-100 text-zinc-950"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            Zephyr · Lively &amp; Light
          </button>
        </div>
      </div>

      {/* Pace & Cue Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="vo-rate" className="text-zinc-400">
              Narration Pace
            </label>
            <span className="font-mono tabular-nums text-zinc-200">
              {project.voicePlaybackRate.toFixed(2)}×
            </span>
          </div>
          <input
            id="vo-rate"
            type="range"
            min={0.85}
            max={1.25}
            step={0.02}
            value={project.voicePlaybackRate}
            onChange={(e) =>
              onUpdateProject({ voicePlaybackRate: Number(e.target.value) })
            }
            className="studio-slider w-full"
          />
          <span className="text-[11px] text-zinc-500">Higher = faster delivery</span>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="vo-offset" className="text-zinc-400">
              Voice Start Cue
            </label>
            <span className="font-mono tabular-nums text-zinc-200">
              {project.voiceStartOffsetSec.toFixed(1)}s
            </span>
          </div>
          <input
            id="vo-offset"
            type="range"
            min={0.4}
            max={3.5}
            step={0.2}
            value={project.voiceStartOffsetSec}
            onChange={(e) =>
              onUpdateProject({ voiceStartOffsetSec: Number(e.target.value) })
            }
            className="studio-slider w-full"
          />
          <span className="text-[11px] text-zinc-500">Begins as logo transitions</span>
        </div>
      </div>

      {error && (
        <div className="rounded-lg bg-red-950/40 border border-red-900/60 p-3 flex items-start gap-2.5 text-xs text-red-200">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Voice Actions */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={onRegenerate}
          disabled={isGenerating || !project.voiceoverScript.trim()}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 ${
            isVoiceDirty || !voiceoverBase64
              ? "bg-orange-600 hover:bg-orange-500 text-white"
              : "bg-zinc-800 hover:bg-zinc-700 text-zinc-100"
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isGenerating ? "animate-spin" : ""}`} />
          <span>
            {isGenerating
              ? "Generating Voice…"
              : voiceoverBase64
                ? isVoiceDirty
                  ? "Apply Voice Changes"
                  : "Regenerate Voice"
                : "Generate Voiceover"}
          </span>
        </button>

        <button
          type="button"
          onClick={onTestVoiceOnly}
          disabled={!voiceoverBase64 || isGenerating}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer"
        >
          <Volume2 className="w-3.5 h-3.5" />
          <span>Listen</span>
        </button>

        <button
          type="button"
          onClick={onDownloadWav}
          disabled={!voiceoverBase64 || isGenerating}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>WAV</span>
        </button>

        <button
          type="button"
          onClick={() => audioUploadRef.current?.click()}
          disabled={isGenerating}
          title="Upload your own MP3, WAV, or M4A voiceover file"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Upload Audio</span>
        </button>
        <input
          ref={audioUploadRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadAudioFile(file);
            e.target.value = "";
          }}
        />
      </div>
    </section>
  );
};
