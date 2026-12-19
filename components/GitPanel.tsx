"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/hooks/useI18n";
import { buildSearchTree } from "@/lib/search-tree";
import { getRelativeFilePath } from "@/lib/file-paths";
import type { GitFileStatus, GitStatusResponse } from "@/lib/git-types";
import type { ChangesViewMode } from "@/lib/sidebar-prefs";
import { ChangeRow, ChangesTreeRows, GIT_STATUS_COLORS, type OpenFileHandler } from "./GitChangeRows";

/** A changed file's status as the summary counts it: by kind, not by code. */
function countByKind(files: readonly GitFileStatus[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const file of files) counts.set(file.status, (counts.get(file.status) ?? 0) + 1);
  return counts;
}

export interface GitPanelProps {
  /** The folder whose changes are listed (a repository's subfolder lists its own). */
  cwd: string;
  onOpenFile: OpenFileHandler;
  onAtMention?: (relativePath: string, isDir: boolean) => void;
  /** A file changed elsewhere (a tool wrote it, a tab saved): re-read the status. */
  refreshKey?: number;
  /** The tab's own keys: kept here so the panel's row does not grow a toolbar. */
  viewMode: ChangesViewMode;
  onViewModeChange: (mode: ChangesViewMode) => void;
}

/**
 * The right panel's git tab: what changed in the folder, as a summary and a
 * list (or a folder tree), each row opening the file's diff.
 *
 * This is the sidebar files section's changes list given a panel: the same
 * rows, the same colours, at the panel's 120%. It asks `/api/git/status`
 * itself rather than reaching into the tree, because a tab is its own root —
 * the tree next door polls for its own badges, and both reads are cheap and
 * cached by the browser.
 */
export function GitPanel({
  cwd,
  onOpenFile,
  onAtMention,
  refreshKey = 0,
  viewMode,
  onViewModeChange,
}: GitPanelProps) {
  const { t } = useI18n();
  const [status, setStatus] = useState<GitStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // The changes tree's folders, folded once a path is closed (`collapsed`, so a
  // fresh listing starts open).
  const [collapsedDirs, setCollapsedDirs] = useState<Set<string>>(() => new Set());
  const [localRefreshKey, setLocalRefreshKey] = useState(0);
  const requestRef = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const request = requestRef.current + 1;
    requestRef.current = request;
    setLoading(true);
    const params = new URLSearchParams({ cwd });
    fetch(`/api/git/status?${params.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<GitStatusResponse>;
      })
      .then((next) => {
        // A newer request replaced this one: its answer is the one to keep.
        if (requestRef.current !== request) return;
        setStatus(next);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted || requestRef.current !== request) return;
        setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted && requestRef.current === request) setLoading(false);
      });
    return () => controller.abort();
  }, [cwd, refreshKey, localRefreshKey]);

  // A window focus or a file written here re-reads: a tree next door is not the
  // only way a file changes, and a stale "3 files" is worse than a poll.
  useEffect(() => {
    const refresh = () => setLocalRefreshKey((key) => key + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  const files = useMemo(
    () => (status?.isGitRepository ? status.files : []),
    [status],
  );
  const counts = useMemo(() => countByKind(files), [files]);
  const statusByPath = useMemo(() => new Map(files.map((file) => [getRelativeFilePath(file.filePath, cwd), file])), [files, cwd]);
  const tree = useMemo(() => buildSearchTree([...statusByPath.keys()]), [statusByPath]);
  const additions = status?.additions ?? 0;
  const deletions = status?.deletions ?? 0;

  const handleToggleDir = useCallback((path: string, open: boolean) => {
    setCollapsedDirs((prev) => {
      const next = new Set(prev);
      if (open) next.delete(path); else next.add(path);
      return next;
    });
  }, []);

  const toggleViewMode = useCallback(() => {
    onViewModeChange(viewMode === "list" ? "tree" : "list");
  }, [onViewModeChange, viewMode]);

  const branch = status?.branch ?? null;

  return (
    <div className="right-panel-git">
      <div className="right-panel-git-summary">
        {branch !== null && (
          <span className="right-panel-git-branch" title={t("files.branch")}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 3v12" /><path d="M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
              <path d="M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /><path d="M18 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
              <path d="M9 12h6" /><path d="M12 12v3" />
            </svg>
            <span dir="auto">{branch}</span>
          </span>
        )}
        <span className="right-panel-git-count">{t("files.changedCount", { count: files.length })}</span>
        <span className="right-panel-git-stats">
          <span style={{ color: GIT_STATUS_COLORS.added }}>+{additions}</span>
          <span style={{ color: GIT_STATUS_COLORS.deleted }}>-{deletions}</span>
        </span>
        <span className="right-panel-git-spacer" />
        {files.length > 0 && (
          <button
            type="button"
            className="right-panel-git-view"
            onClick={toggleViewMode}
            title={viewMode === "list" ? t("files.viewAsTree") : t("files.viewAsList")}
            aria-label={viewMode === "list" ? t("files.viewAsTree") : t("files.viewAsList")}
            aria-pressed={viewMode === "tree"}
          >
            {viewMode === "tree" ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M8 6h13" /><path d="M8 12h13" /><path d="M8 18h13" />
                <path d="M3 6h.01" /><path d="M3 12h.01" /><path d="M3 18h.01" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 3v12" /><path d="M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
                <path d="M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /><path d="M18 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
                <path d="M9 12h6" /><path d="M12 12v3" />
              </svg>
            )}
          </button>
        )}
      </div>
      {/* One line per kind with its count, as the status a repository shows. */}
      {files.length > 0 && (
        <div className="right-panel-git-kinds">
          {(["modified", "added", "untracked", "deleted", "renamed", "conflict"] as const).map((kind) => {
            const count = counts.get(kind) ?? 0;
            if (count === 0) return null;
            return (
              <span key={kind} className="right-panel-git-kind" style={{ color: GIT_STATUS_COLORS[kind] }}>
                <span className="right-panel-git-kind-dot" aria-hidden="true" />
                {t(`files.${kind}`)}{" "}
                <span className="right-panel-git-kind-count">{count}</span>
              </span>
            );
          })}
        </div>
      )}
      <div className="right-panel-git-list">
        {loading && status === null ? (
          <div className="right-panel-git-note">{t("files.loading")}</div>
        ) : error !== null ? (
          <div className="right-panel-git-note is-error" role="alert">{error}</div>
        ) : status !== null && !status.isGitRepository ? (
          <div className="right-panel-git-note">{t("files.notARepository")}</div>
        ) : files.length === 0 ? (
          <div className="right-panel-git-note">{t("files.noChanges")}</div>
        ) : viewMode === "tree" ? (
          <ChangesTreeRows
            nodes={tree}
            depth={0}
            cwd={cwd}
            statusByPath={statusByPath}
            collapsedPaths={collapsedDirs}
            onToggleExpanded={handleToggleDir}
            onOpenFile={onOpenFile}
            onAtMention={onAtMention}
            t={t}
          />
        ) : (
          files.map((file) => (
            <ChangeRow
              key={file.filePath}
              status={file}
              cwd={cwd}
              onOpenFile={onOpenFile}
              onAtMention={onAtMention}
              t={t}
            />
          ))
        )}
      </div>
    </div>
  );
}
