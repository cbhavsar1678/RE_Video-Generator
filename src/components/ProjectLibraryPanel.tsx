import React, { useRef, useState } from "react";
import {
  FolderKanban,
  Save,
  CopyPlus,
  Trash2,
  FolderPlus,
  Pencil,
  Cloud,
  CloudUpload,
  LogIn,
  LogOut,
  Search,
  Loader2,
  HardDrive,
  Download,
  Upload,
  ExternalLink,
  Copy,
  Check,
  AlertTriangle,
} from "lucide-react";
import type { User } from "firebase/auth";
import type { SavedProjectSummary } from "../lib/projectStore";
import type { WalkthroughProject } from "../walkthrough/config";

export interface AuthDomainIssue {
  hostname: string;
  consoleUrl: string;
}

interface ProjectLibraryPanelProps {
  user: User | null;
  authReady: boolean;
  savedProjects: SavedProjectSummary[];
  activeProjectId: string | undefined;
  isLoadingList: boolean;
  isSaving: boolean;
  saveStatusMessage: string | null;
  storageError: string | null;
  authDomainIssue: AuthDomainIssue | null;
  localPendingCount: number;
  onSignIn: () => void;
  onSignOut: () => void;
  onSyncLocalToCloud: () => void;
  onSaveCurrent: () => void;
  onSaveAsNew: () => void;
  onNewProject: () => void;
  onLoadProject: (item: SavedProjectSummary) => void;
  onDuplicateProject: (item: SavedProjectSummary) => void;
  onDeleteProject: (item: SavedProjectSummary) => void;
  onExportProjectJson: (proj?: WalkthroughProject) => void;
  onImportProjectJson: (file: File) => void;
}

function formatUpdatedDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ms));
  } catch {
    return "";
  }
}

export const ProjectLibraryPanel: React.FC<ProjectLibraryPanelProps> = ({
  user,
  authReady,
  savedProjects,
  activeProjectId,
  isLoadingList,
  isSaving,
  saveStatusMessage,
  storageError,
  authDomainIssue,
  localPendingCount,
  onSignIn,
  onSignOut,
  onSyncLocalToCloud,
  onSaveCurrent,
  onSaveAsNew,
  onNewProject,
  onLoadProject,
  onDuplicateProject,
  onDeleteProject,
  onExportProjectJson,
  onImportProjectJson,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = savedProjects.filter((entry) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const p = entry.project;
    return (
      p.projectName.toLowerCase().includes(q) ||
      p.brandName.toLowerCase().includes(q) ||
      p.locationLine.toLowerCase().includes(q)
    );
  });

  const handleCopyHostname = () => {
    if (!authDomainIssue?.hostname) return;
    navigator.clipboard?.writeText(authDomainIssue.hostname).then(() => {
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 1800);
    });
  };

  return (
    <section
      id="projects"
      className="rounded-xl bg-zinc-900/60 border border-zinc-800/80 p-5 sm:p-6 flex flex-col gap-5"
    >
      {/* Library Header + Auth Sync + Save & Backup Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800/80 pb-4">
        <div className="flex items-start gap-3">
          <FolderKanban className="w-5 h-5 text-orange-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold text-zinc-100 tracking-tight">
              Recorded Projects Library
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              <span>
                {savedProjects.length} saved project{savedProjects.length === 1 ? "" : "s"}
              </span>
              <span aria-hidden="true">·</span>
              {user ? (
                <span className="inline-flex items-center gap-1 text-zinc-300">
                  <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Cloud Synced ({user.email})</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-zinc-400">
                  <HardDrive className="w-3.5 h-3.5 text-zinc-500" />
                  <span>Local Workspace · Sign in for Cloud Sync</span>
                </span>
              )}
              {saveStatusMessage && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-400">{saveStatusMessage}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSaveCurrent}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSaving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{activeProjectId ? "Save Changes" : "Save Project"}</span>
          </button>

          {activeProjectId && (
            <button
              type="button"
              onClick={onSaveAsNew}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CopyPlus className="w-3.5 h-3.5" />
              <span>Save as New</span>
            </button>
          )}

          <button
            type="button"
            onClick={onNewProject}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 hover:border-zinc-700 text-zinc-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>Add New</span>
          </button>

          <button
            type="button"
            onClick={() => onExportProjectJson()}
            title="Download active project backup file (.json)"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-zinc-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>

          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            title="Import a downloaded project backup (.json)"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-zinc-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import JSON</span>
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportProjectJson(file);
              e.target.value = "";
            }}
          />

          {user && localPendingCount > 0 && (
            <button
              type="button"
              onClick={onSyncLocalToCloud}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-700/60 text-emerald-300 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>Sync {localPendingCount} Local to Cloud</span>
            </button>
          )}

          {authReady &&
            (user ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 hover:border-zinc-700 text-zinc-400 hover:text-zinc-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In with Google</span>
              </button>
            ))}
        </div>
      </div>

      {/* Actionable Authorized Domain Guide for Netlify / Custom Domains */}
      {authDomainIssue && (
        <div className="rounded-lg bg-amber-950/30 border border-amber-800/60 p-4 flex flex-col gap-2.5 text-xs text-amber-100">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="flex-1">
              <div className="font-semibold text-amber-200">
                Authorize "{authDomainIssue.hostname}" in Firebase to enable Google Login &amp; Cloud Save
              </div>
              <p className="text-amber-200/80 mt-1 leading-relaxed">
                Firebase blocks Google Sign-In on new domains until they are allowlisted. In the Firebase Console, open{" "}
                <span className="font-medium text-amber-100">
                  Authentication → Settings → Authorized domains
                </span>{" "}
                and click <span className="font-medium text-amber-100">Add domain</span> for{" "}
                <code className="px-1.5 py-0.5 rounded bg-black/40 font-mono text-amber-200">
                  {authDomainIssue.hostname}
                </code>
                . Meanwhile, Local Save &amp; Export JSON work immediately on this domain.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-6">
            <button
              type="button"
              onClick={handleCopyHostname}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-900/50 hover:bg-amber-900/80 border border-amber-700/60 text-amber-100 text-xs font-medium transition-colors cursor-pointer"
            >
              {copiedDomain ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                  <span>Copied {authDomainIssue.hostname}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Domain</span>
                </>
              )}
            </button>
            <a
              href={authDomainIssue.consoleUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition-colors"
            >
              <span>Open Firebase Authorized Domains</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      )}

      {storageError && !authDomainIssue && (
        <div className="rounded-lg bg-red-950/40 border border-red-900/60 px-3.5 py-2.5 text-xs text-red-200">
          {storageError}
        </div>
      )}

      {/* Search Bar when projects exist */}
      {savedProjects.length > 2 && (
        <div className="relative max-w-sm">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter projects by name, brand, or location…"
            className="w-full rounded-lg bg-zinc-950 border border-zinc-800 focus:border-orange-500 focus:outline-none pl-8 pr-3 py-1.5 text-xs text-zinc-100"
          />
        </div>
      )}

      {/* Project List Grid */}
      {isLoadingList ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading recorded projects…</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg bg-zinc-950/60 border border-dashed border-zinc-800 p-6 text-center">
          <p className="text-xs font-medium text-zinc-300">
            {savedProjects.length === 0
              ? "No recorded projects yet"
              : "No projects match your filter"}
          </p>
          <p className="text-[11px] text-zinc-500 mt-1">
            Click <span className="text-zinc-300">Save Project</span> to record your active walkthrough so you can edit, export, or delete it anytime.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filtered.map((item) => {
            const p = item.project;
            const isCurrent = item.id === activeProjectId;
            const thumb = p.introImageSrc || p.mediaItems[0]?.imageSrc || null;
            const isConfirming = confirmDeleteId === item.id;
            const trimLen = Math.max(1, p.trimEndSec - p.trimStartSec);

            return (
              <div
                key={item.id}
                className={`rounded-xl border bg-zinc-950/75 overflow-hidden flex flex-col transition-colors ${
                  isCurrent
                    ? "border-orange-500 ring-1 ring-orange-500/30"
                    : "border-zinc-800/90 hover:border-zinc-700"
                }`}
              >
                <div className="flex gap-3 p-3.5">
                  <div className="w-24 h-16 rounded-lg overflow-hidden bg-zinc-900 shrink-0 border border-zinc-800/80">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={p.projectName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[10px] text-zinc-600">
                        No Cover
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="text-sm font-semibold text-zinc-100 truncate">
                        {p.projectName}
                      </div>
                      <div className="text-xs text-zinc-400 truncate mt-0.5">
                        {[p.brandName, p.locationLine].filter(Boolean).join(" · ") ||
                          "Real Estate Walkthrough"}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 font-mono tabular-nums mt-1.5">
                      <span>{trimLen.toFixed(0)}s</span>
                      <span aria-hidden="true">·</span>
                      <span>{p.aspectRatio}</span>
                      <span aria-hidden="true">·</span>
                      <span>{p.mediaItems.length} shots</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate font-sans">
                        {formatUpdatedDate(item.updatedAtMs)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Row Actions */}
                <div className="px-3.5 py-2.5 bg-zinc-900/50 border-t border-zinc-800/70 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onLoadProject(item)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      isCurrent
                        ? "bg-orange-600/20 text-orange-300"
                        : "bg-zinc-800 hover:bg-zinc-700 text-zinc-100"
                    }`}
                  >
                    <Pencil className="w-3 h-3" />
                    <span>{isCurrent ? "Editing Now" : "Open & Edit"}</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onExportProjectJson(item.project)}
                      aria-label={`Download backup for ${p.projectName}`}
                      title="Download project backup (.json)"
                      className="p-1.5 rounded-md bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDuplicateProject(item)}
                      aria-label={`Duplicate ${p.projectName}`}
                      title="Duplicate project"
                      className="p-1.5 rounded-md bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 transition-colors cursor-pointer"
                    >
                      <CopyPlus className="w-3.5 h-3.5" />
                    </button>

                    {isConfirming ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteProject(item);
                          }}
                          className="px-2 py-1 rounded bg-red-600 hover:bg-red-500 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 rounded bg-zinc-800 text-[11px] text-zinc-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.id)}
                        aria-label={`Delete ${p.projectName}`}
                        title="Delete project"
                        className="p-1.5 rounded-md bg-zinc-800/80 hover:bg-red-950/70 text-zinc-400 hover:text-red-300 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
