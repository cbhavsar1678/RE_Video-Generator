import React, { useRef, useState } from "react";
import {
  Upload,
  Trash2,
  ArrowLeft,
  ArrowRight,
  ImagePlus,
  Building2,
  Home,
  X,
  Wand2,
  Loader2,
} from "lucide-react";
import type {
  ProjectMediaItem,
  WalkthroughProject,
  WalkthroughScene,
} from "../walkthrough/config";
import { imageUrlToCompactJpegBase64 } from "../lib/mediaVault";

interface MediaManagerProps {
  project: WalkthroughProject;
  scenes: WalkthroughScene[];
  currentTime: number;
  onSeek: (timeSec: number) => void;
  onUpdateProject: (patch: Partial<WalkthroughProject>) => void;
  onUploadSingleAsset: (slot: "logo" | "intro" | "outro", file: File) => void;
  onUploadGalleryFiles: (category: "exterior" | "interior", files: FileList | File[]) => void;
  onUpdateMediaItem: (id: string, patch: Partial<ProjectMediaItem>) => void;
  onRemoveMediaItem: (id: string) => void;
  onMoveMediaItem: (id: string, direction: "prev" | "next") => void;
}

export const MediaManager: React.FC<MediaManagerProps> = ({
  project,
  scenes,
  currentTime,
  onSeek,
  onUpdateProject,
  onUploadSingleAsset,
  onUploadGalleryFiles,
  onUpdateMediaItem,
  onRemoveMediaItem,
  onMoveMediaItem,
}) => {
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const introInputRef = useRef<HTMLInputElement | null>(null);
  const outroInputRef = useRef<HTMLInputElement | null>(null);
  const extInputRef = useRef<HTMLInputElement | null>(null);
  const intInputRef = useRef<HTMLInputElement | null>(null);

  const [dragZone, setDragZone] = useState<"exterior" | "interior" | null>(null);
  const [analyzingIds, setAnalyzingIds] = useState<Set<string>>(new Set());
  const [isAnalyzingAll, setIsAnalyzingAll] = useState(false);
  const [aiMediaError, setAiMediaError] = useState<string | null>(null);

  const exteriorItems = project.mediaItems.filter((m) => m.category === "exterior");
  const interiorItems = project.mediaItems.filter((m) => m.category === "interior");
  const sceneById = new Map(scenes.map((s) => [s.id, s]));

  const handleDrop = (
    e: React.DragEvent<HTMLDivElement>,
    category: "exterior" | "interior"
  ) => {
    e.preventDefault();
    setDragZone(null);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadGalleryFiles(category, e.dataTransfer.files);
    }
  };

  const analyzeSinglePhoto = async (item: ProjectMediaItem) => {
    setAiMediaError(null);
    setAnalyzingIds((prev) => new Set(prev).add(item.id));
    try {
      const imageBase64 = await imageUrlToCompactJpegBase64(item.imageSrc);
      const resp = await fetch("/api/ai/analyze-photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64 }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || "Photo analysis failed.");
      onUpdateMediaItem(item.id, {
        category: data.category,
        title: data.title,
        motion: data.recommendedMotion,
      });
    } catch (err: unknown) {
      setAiMediaError(err instanceof Error ? err.message : "AI photo tagging failed.");
    } finally {
      setAnalyzingIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  };

  const handleAnalyzeAllPhotos = async () => {
    if (project.mediaItems.length === 0 || isAnalyzingAll) return;
    setIsAnalyzingAll(true);
    setAiMediaError(null);
    try {
      for (const item of project.mediaItems) {
        await analyzeSinglePhoto(item);
      }
    } finally {
      setIsAnalyzingAll(false);
    }
  };

  return (
    <div className="flex flex-col gap-10">
      {/* Section 1: Brand Assets & Key Frames */}
      <section id="media" className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-3">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100 tracking-tight">
              Project Media &amp; Brand Assets
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Upload your brand logo, intro &amp; end-frame backdrops, and exterior/interior property photos.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-zinc-500 font-mono tabular-nums">
              {exteriorItems.length} exterior · {interiorItems.length} interior ·{" "}
              {project.totalDurationSec}s
            </span>
            {project.mediaItems.length > 0 && (
              <button
                type="button"
                onClick={handleAnalyzeAllPhotos}
                disabled={isAnalyzingAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-100 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                {isAnalyzingAll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-400" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5 text-orange-400" />
                )}
                <span>
                  {isAnalyzingAll
                    ? "AI Tagging Photos…"
                    : "AI Auto-Tag & Caption All"}
                </span>
              </button>
            )}
          </div>
        </div>

        {aiMediaError && (
          <div className="rounded-lg bg-red-950/40 border border-red-900/60 px-3.5 py-2.5 text-xs text-red-200">
            {aiMediaError}
          </div>
        )}

        {/* 3 Core Asset Slots */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Logo Upload */}
          <div className="rounded-xl bg-zinc-900/60 border border-zinc-800/80 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-zinc-100">Brand Logo</div>
                <div className="text-[11px] text-zinc-500">
                  Animated intro · Top-right pin · End frame
                </div>
              </div>
              {project.logoSrc && (
                <button
                  type="button"
                  onClick={() => onUpdateProject({ logoSrc: null, logoRef: "" })}
                  aria-label="Remove logo"
                  className="p-1 rounded text-zinc-500 hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div
              onClick={() => logoInputRef.current?.click()}
              className="relative h-28 rounded-lg bg-[#09090B] border border-dashed border-zinc-700 hover:border-orange-500/80 flex items-center justify-center overflow-hidden cursor-pointer transition-colors p-3"
            >
              {project.logoSrc ? (
                <img
                  src={project.logoSrc}
                  alt="Uploaded brand logo"
                  referrerPolicy="no-referrer"
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <div className="flex flex-col items-center gap-1.5 text-zinc-500">
                  <Upload className="w-4 h-4" />
                  <span className="text-xs">Upload PNG / SVG logo</span>
                </div>
              )}
            </div>

            <input
              ref={logoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadSingleAsset("logo", file);
                e.target.value = "";
              }}
            />

            <button
              type="button"
              onClick={() => logoInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{project.logoSrc ? "Replace Logo" : "Upload Logo"}</span>
            </button>
          </div>

          {/* Intro Building Backdrop */}
          <div className="rounded-xl bg-zinc-900/60 border border-zinc-800/80 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-zinc-100">
                  Intro Building Backdrop
                </div>
                <div className="text-[11px] text-zinc-500 font-mono tabular-nums">
                  0.0s – {project.introDurationSec.toFixed(1)}s behind animated logo
                </div>
              </div>
              {project.introImageSrc && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProject({ introImageSrc: null, introImageRef: "" })
                  }
                  aria-label="Remove intro backdrop"
                  className="p-1 rounded text-zinc-500 hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div
              onClick={() => introInputRef.current?.click()}
              className="relative h-28 rounded-lg bg-[#09090B] border border-dashed border-zinc-700 hover:border-orange-500/80 flex items-center justify-center overflow-hidden cursor-pointer transition-colors"
            >
              {project.introImageSrc ? (
                <img
                  src={project.introImageSrc}
                  alt="Intro building backdrop"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center gap-1.5 text-zinc-500">
                  <ImagePlus className="w-4 h-4" />
                  <span className="text-xs">Upload hero building image</span>
                </div>
              )}
            </div>

            <input
              ref={introInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadSingleAsset("intro", file);
                e.target.value = "";
              }}
            />

            <button
              type="button"
              onClick={() => introInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {project.introImageSrc ? "Replace Intro Image" : "Upload Intro Image"}
              </span>
            </button>
          </div>

          {/* End Frame Backdrop */}
          <div className="rounded-xl bg-zinc-900/60 border border-zinc-800/80 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-zinc-100">
                  End Frame Backdrop
                </div>
                <div className="text-[11px] text-zinc-500 font-mono tabular-nums">
                  Final {project.outroDurationSec.toFixed(1)}s behind centered logo &amp; CTA
                </div>
              </div>
              {project.outroImageSrc && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProject({ outroImageSrc: null, outroImageRef: "" })
                  }
                  aria-label="Remove end frame backdrop"
                  className="p-1 rounded text-zinc-500 hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div
              onClick={() => outroInputRef.current?.click()}
              className="relative h-28 rounded-lg bg-[#09090B] border border-dashed border-zinc-700 hover:border-orange-500/80 flex items-center justify-center overflow-hidden cursor-pointer transition-colors"
            >
              {project.outroImageSrc ? (
                <img
                  src={project.outroImageSrc}
                  alt="End frame backdrop"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center gap-1.5 text-zinc-500">
                  <ImagePlus className="w-4 h-4" />
                  <span className="text-xs">Upload closing backdrop</span>
                </div>
              )}
            </div>

            <input
              ref={outroInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadSingleAsset("outro", file);
                e.target.value = "";
              }}
            />

            <button
              type="button"
              onClick={() => outroInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {project.outroImageSrc ? "Replace End Backdrop" : "Upload End Backdrop"}
              </span>
            </button>
          </div>
        </div>

        {/* Multi-file Upload Dropzones */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragZone("exterior");
            }}
            onDragLeave={() => setDragZone(null)}
            onDrop={(e) => handleDrop(e, "exterior")}
            className={`rounded-xl border border-dashed p-5 flex items-center justify-between gap-4 transition-colors ${
              dragZone === "exterior"
                ? "border-orange-500 bg-orange-950/20"
                : "border-zinc-800 bg-zinc-900/40 hover:border-zinc-700"
            }`}
          >
            <div className="flex items-start gap-3">
              <Building2 className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold text-zinc-100">
                  Exterior Walkthrough Photos ({exteriorItems.length})
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Drag &amp; drop building facade, garden, pool, clubhouse, or amenity shots.
                </p>
              </div>
            </div>
            <input
              ref={extInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onUploadGalleryFiles("exterior", e.target.files);
                }
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => extInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Add Exterior</span>
            </button>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragZone("interior");
            }}
            onDragLeave={() => setDragZone(null)}
            onDrop={(e) => handleDrop(e, "interior")}
            className={`rounded-xl border border-dashed p-5 flex items-center justify-between gap-4 transition-colors ${
              dragZone === "interior"
                ? "border-orange-500 bg-orange-950/20"
                : "border-zinc-800 bg-zinc-900/40 hover:border-zinc-700"
            }`}
          >
            <div className="flex items-start gap-3">
              <Home className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold text-zinc-100">
                  Interior Walkthrough Photos ({interiorItems.length})
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Drag &amp; drop living room, kitchen, bedroom, or balcony photos.
                </p>
              </div>
            </div>
            <input
              ref={intInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onUploadGalleryFiles("interior", e.target.files);
                }
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => intInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Add Interior</span>
            </button>
          </div>
        </div>

        {/* Dynamic Storyboard Grid */}
        {project.mediaItems.length === 0 ? (
          <div className="rounded-xl bg-zinc-900/30 border border-zinc-800/70 p-8 text-center">
            <p className="text-sm font-medium text-zinc-300">
              No walkthrough photos uploaded yet
            </p>
            <p className="text-xs text-zinc-500 mt-1">
              Upload Exterior and Interior photos above to build your animated walkthrough sequence.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[...exteriorItems, ...interiorItems].map((item, idx) => {
              const scene = sceneById.get(item.id);
              const isActive =
                scene !== undefined &&
                currentTime >= scene.startSec &&
                currentTime < scene.endSec;
              const isTagging = analyzingIds.has(item.id);

              return (
                <div
                  key={item.id}
                  className={`rounded-xl overflow-hidden border bg-zinc-900/60 flex flex-col transition-all ${
                    isActive
                      ? "border-orange-500 ring-1 ring-orange-500/40"
                      : "border-zinc-800/80 hover:border-zinc-700"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => scene && onSeek(scene.startSec + 0.05)}
                    className="relative aspect-[16/10] w-full overflow-hidden bg-zinc-950 text-left cursor-pointer group"
                  >
                    <img
                      src={item.imageSrc}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                    <span className="absolute bottom-2 left-2.5 text-[11px] font-medium text-zinc-200">
                      {String(idx + 1).padStart(2, "0")}.{" "}
                      {item.category === "exterior" ? "Exterior" : "Interior"}
                    </span>
                    {scene && (
                      <span className="absolute bottom-2 right-2.5 font-mono tabular-nums text-[11px] text-zinc-300">
                        {scene.startSec.toFixed(1)}s–{scene.endSec.toFixed(1)}s
                      </span>
                    )}
                  </button>

                  <div className="p-3 flex flex-col gap-2.5">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={item.title}
                        onChange={(e) =>
                          onUpdateMediaItem(item.id, { title: e.target.value })
                        }
                        aria-label="Scene caption title"
                        placeholder="Scene caption…"
                        className="min-w-0 flex-1 rounded-md bg-zinc-950 border border-zinc-800 focus:border-orange-500 focus:outline-none px-2.5 py-1.5 text-xs text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={() => analyzeSinglePhoto(item)}
                        disabled={isTagging}
                        title="AI auto-tag & caption this photo"
                        aria-label="AI caption photo"
                        className="p-1.5 rounded-md bg-zinc-800/90 hover:bg-zinc-700 text-orange-400 disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {isTagging ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Wand2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateMediaItem(item.id, {
                            category:
                              item.category === "exterior" ? "interior" : "exterior",
                          })
                        }
                        className="px-2 py-1 rounded bg-zinc-800/90 hover:bg-zinc-700 text-[11px] text-zinc-300 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {item.category === "exterior" ? "To Interior" : "To Exterior"}
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onMoveMediaItem(item.id, "prev")}
                          aria-label="Move earlier"
                          className="p-1 rounded bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
                        >
                          <ArrowLeft className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveMediaItem(item.id, "next")}
                          aria-label="Move later"
                          className="p-1 rounded bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
                        >
                          <ArrowRight className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveMediaItem(item.id)}
                          aria-label="Remove photo"
                          className="p-1 rounded bg-zinc-800/80 hover:bg-red-950/70 text-zinc-400 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1 border-t border-zinc-800/70 text-[11px] text-zinc-500">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProject({
                            introImageSrc: item.imageSrc,
                            introImageRef: item.imageRef,
                          })
                        }
                        className="hover:text-orange-400 transition-colors cursor-pointer"
                      >
                        Use as Intro
                      </button>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProject({
                            outroImageSrc: item.imageSrc,
                            outroImageRef: item.imageRef,
                          })
                        }
                        className="hover:text-orange-400 transition-colors cursor-pointer"
                      >
                        Use as End Frame
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Project Identity, Timing & On-Screen Copy */}
      <section
        id="branding"
        className="rounded-xl bg-zinc-900/50 border border-zinc-800/80 p-6 flex flex-col gap-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-zinc-100 tracking-tight">
              Project Identity, Timing &amp; On-Screen Text
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Customize every text element, contact bar, and video duration for any property campaign.
            </p>
          </div>
          <span className="text-xs text-zinc-500">
            Updates live in preview and final video export
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="project-name" className="text-xs font-medium text-zinc-300">
              Project Name
            </label>
            <input
              id="project-name"
              type="text"
              value={project.projectName}
              onChange={(e) => onUpdateProject({ projectName: e.target.value })}
              placeholder="e.g. Siddhraj Zoey"
              className="rounded-lg bg-zinc-950 border border-zinc-800 focus:border-orange-500 focus:outline-none px-3 py-2 text-sm text-zinc-100"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="brand-name" className="text-xs font-medium text-zinc-300">
              Agency / Brand Name
            </label>
            <input
              id="brand-name"
              type="text"
              value={project.brandName}
              onChange={(e) => onUpdateProject({ brandName: e.target.value })}
              placeholder="e.g. Saiven Realty"
              className="rounded-lg bg-zinc-950 border border-zinc-800 focus:border-orange-500 focus:outline-none px-3 py-2 text-sm text-zinc-100"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="location-line" className="text-xs font-medium text-zinc-300">
              Location Line
            </label>
            <input
              id="location-line"
              type="text"
              value={project.locationLine}
              onChange={(e) => onUpdateProject({ locationLine: e.target.value })}
              placeholder="e.g. Randesan, Gandhinagar"
              className="rounded-lg bg-zinc-950 border border-zinc-800 focus:border-orange-500 focus:outline-none px-3 py-2 text-sm text-zinc-100"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="property-tagline" className="text-xs font-medium text-zinc-300">
              Property Tagline
            </label>
            <input
              id="property-tagline"
              type="text"
              value={project.propertyTagline}
              onChange={(e) => onUpdateProject({ propertyTagline: e.target.value })}
              placeholder="e.g. 3 BHK Residences · Resale & Rent"
              className="rounded-lg bg-zinc-950 border border-zinc-800 focus:border-orange-500 focus:outline-none px-3 py-2 text-sm text-zinc-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="bottom-text" className="text-xs font-medium text-zinc-300">
              Bottom Display Bar (Walkthrough)
            </label>
            <input
              id="bottom-text"
              type="text"
              value={project.bottomText}
              onChange={(e) => onUpdateProject({ bottomText: e.target.value })}
              placeholder="Call: 9904033396 | @saivenrealty"
              className="rounded-lg bg-zinc-950 border border-zinc-800 focus:border-orange-500 focus:outline-none px-3 py-2 text-sm text-zinc-100"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="outro-line-1" className="text-xs font-medium text-zinc-300">
              End Frame · Primary Call / DM Line
            </label>
            <input
              id="outro-line-1"
              type="text"
              value={project.outroLine1}
              onChange={(e) => onUpdateProject({ outroLine1: e.target.value })}
              placeholder="DM or call :9904033396"
              className="rounded-lg bg-zinc-950 border border-zinc-800 focus:border-orange-500 focus:outline-none px-3 py-2 text-sm text-zinc-100"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="outro-line-2" className="text-xs font-medium text-zinc-300">
              End Frame · Website &amp; Social Handle
            </label>
            <input
              id="outro-line-2"
              type="text"
              value={project.outroLine2}
              onChange={(e) => onUpdateProject({ outroLine2: e.target.value })}
              placeholder="www.saivenrealty.in | @saivenrealty.in"
              className="rounded-lg bg-zinc-950 border border-zinc-800 focus:border-orange-500 focus:outline-none px-3 py-2 text-sm text-zinc-100"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-zinc-800/80">
          <div className="flex flex-wrap items-center gap-5">
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={project.showSubtleCaptions}
                onChange={(e) =>
                  onUpdateProject({ showSubtleCaptions: e.target.checked })
                }
                className="accent-orange-500 rounded w-3.5 h-3.5"
              />
              <span>Show scene captions</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={project.keepCornerLogoOnOutro}
                onChange={(e) =>
                  onUpdateProject({ keepCornerLogoOnOutro: e.target.checked })
                }
                className="accent-orange-500 rounded w-3.5 h-3.5"
              />
              <span>Keep top-right logo on end frame</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400 whitespace-nowrap">Video Length</span>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
                {[15, 20, 25, 30].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() =>
                      onUpdateProject({
                        totalDurationSec: sec,
                        trimStartSec: Math.min(project.trimStartSec, sec - 2),
                        trimEndSec: sec,
                      })
                    }
                    className={`px-2.5 py-1 rounded text-xs font-mono tabular-nums font-medium transition-colors cursor-pointer ${
                      project.totalDurationSec === sec
                        ? "bg-zinc-100 text-zinc-950"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400 whitespace-nowrap">End Frame</span>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
                {[4, 5, 6].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => onUpdateProject({ outroDurationSec: sec })}
                    className={`px-2.5 py-1 rounded text-xs font-mono tabular-nums font-medium transition-colors cursor-pointer ${
                      project.outroDurationSec === sec
                        ? "bg-zinc-100 text-zinc-950"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
