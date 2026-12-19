"use client";

import { getFileIcon, FolderIcon } from "./FileIcons";
import { MentionPathIcon } from "./SidebarIcons";
import { getFileName, getRelativeFilePath } from "@/lib/file-paths";
import type { GitFileStatus, GitFileStatusKind } from "@/lib/git-types";
import type { SearchTreeNode } from "@/lib/search-tree";
import type { MessageKey } from "@/lib/i18n/types";
import type { Translate } from "@/lib/i18n/types";

/** What a change row's click opens: the file, in the diff view. */
export type OpenFileHandler = (
  filePath: string,
  fileName: string,
  options?: { sourceSessionId?: string | null; modeHint?: "diff" },
) => void;

const GIT_STATUS_KEYS: Record<GitFileStatusKind, MessageKey> = {
  modified: "files.modified",
  added: "files.added",
  deleted: "files.deleted",
  renamed: "files.renamed",
  untracked: "files.untracked",
  conflict: "files.conflict",
};

/**
 * A change's colour, by what happened to it: amber for edited, green for new,
 * red for gone or conflicting. Each is a theme token, so a light and a dark
 * theme both keep the status readable (app/status-color-contrast.test.mjs).
 */
export const GIT_STATUS_COLORS: Record<GitFileStatusKind, string> = {
  modified: "var(--warning)",
  added: "var(--success)",
  deleted: "var(--danger)",
  renamed: "var(--ansi-blue)",
  untracked: "var(--ansi-green)",
  conflict: "var(--danger)",
};

/** The status letter a row opens with: M, A, D, R, U or C, in its status colour. */
export function GitStatusBadge({ status, t }: { status: GitFileStatus; t: Translate }) {
  return (
    <span
      title={t(GIT_STATUS_KEYS[status.status])}
      aria-label={t(GIT_STATUS_KEYS[status.status])}
      style={{
        width: 14,
        height: 14,
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: GIT_STATUS_COLORS[status.status],
        fontFamily: "var(--font-mono)",
        fontSize: "calc(11px * var(--tree-scale))",
        fontWeight: 600,
      }}
    >
      {status.code}
    </span>
  );
}

/**
 * One changed file: its status letter, its icon, its path with the folder part
 * dimmed, and Mention where a composer can take one.
 *
 * `panel`: the right panel's tab renders a row taller and larger (its
 * `--tree-scale` is 120%), and there the path is the whole relative one rather
 * than name-last, since a panel has the width for a deep path.
 */
export function ChangeRow({
  status,
  cwd,
  onOpenFile,
  onAtMention,
  t,
  depth = 0,
  treeMode = false,
}: {
  status: GitFileStatus;
  cwd: string;
  onOpenFile: OpenFileHandler;
  onAtMention?: (relativePath: string, isDir: boolean) => void;
  t: Translate;
  depth?: number;
  treeMode?: boolean;
}) {
  const name = getFileName(status.filePath);
  const rel = getRelativeFilePath(status.filePath, cwd);
  // Split the path so the directory part ellipsizes while the file name stays fully visible
  const lastSlash = rel.lastIndexOf("/");
  const dirPart = !treeMode && lastSlash >= 0 ? rel.slice(0, lastSlash + 1) : "";
  const baseName = treeMode ? name : (lastSlash >= 0 ? rel.slice(lastSlash + 1) : rel);
  return (
    <div
      className="file-tree-row"
      onClick={() => onOpenFile(status.filePath, name, { modeHint: "diff" })}
      title={status.filePath}
      style={{
        display: "flex",
        alignItems: "center",
        gap: treeMode ? 4 : 6,
        paddingLeft: treeMode ? `calc(8px + 10px + ${depth} * var(--tree-indent))` : 10,
        paddingRight: 8,
        height: "var(--tree-row-height)",
        cursor: "pointer",
        borderRadius: 4,
        userSelect: "none",
        position: "relative",
      }}
    >
      <GitStatusBadge status={status} t={t} />
      {treeMode && <span style={{ width: 10, flexShrink: 0 }} />}
      <span style={{ flexShrink: 0, display: "flex", alignItems: "center", opacity: 0.85 }}>
        {getFileIcon(name, "var(--tree-icon)")}
      </span>
      <span
        title={status.filePath}
        style={{
          fontSize: "calc(12px * var(--tree-scale))",
          color: "var(--text)",
          display: "flex",
          alignItems: "center",
          minWidth: 0,
          flex: 1,
        }}
      >
        {dirPart && (
          <span
            style={{
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              flex: "0 1 auto",
              minWidth: 0,
              color: "var(--text-dim)",
            }}
          >
            {dirPart}
          </span>
        )}
        <span
          style={{
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            flexShrink: treeMode ? 1 : 0,
            maxWidth: "100%",
          }}
        >
          {baseName}
        </span>
      </span>
      {onAtMention && (
        <button
          type="button"
          // Its only action: shown without hover too, where there is none.
          className="file-tree-action file-tree-wide-action file-tree-change-mention"
          onClick={(e) => {
            e.stopPropagation();
            onAtMention(rel, false);
          }}
          title={t("files.insertPath")}
          aria-label={t("files.insertPath")}
        >
          <MentionPathIcon />
        </button>
      )}
    </div>
  );
}

/** A folder in the changes tree: folded by default, its files below it. */
function ChangesFolderRow({
  node,
  depth,
  open,
  onToggle,
}: {
  node: SearchTreeNode;
  depth: number;
  open: boolean;
  onToggle: (path: string, open: boolean) => void;
}) {
  return (
    <div
      className="file-tree-row"
      onClick={() => onToggle(node.path, !open)}
      title={node.path}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 4,
        paddingLeft: `calc(8px + ${depth} * var(--tree-indent))`,
        paddingRight: 8,
        height: "var(--tree-row-height)",
        cursor: "pointer",
        borderRadius: 4,
        userSelect: "none",
      }}
    >
      <svg
        width="10" height="10" viewBox="0 0 10 10" fill="none"
        stroke="var(--text-dim)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
        style={{ flexShrink: 0, transform: open ? "rotate(90deg)" : "none", transition: "transform 0.1s" }}
        aria-hidden="true"
      >
        <polyline points="3 2 7 5 3 8" />
      </svg>
      <span style={{ flexShrink: 0, display: "flex", alignItems: "center" }}>
        <FolderIcon size="var(--tree-icon)" open={open} />
      </span>
      <span
        style={{
          fontSize: "calc(12px * var(--tree-scale))",
          color: "var(--text)",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
          flex: 1,
        }}
      >
        {node.name}
      </span>
    </div>
  );
}

/** The changes as folders: a path's directories fold, its files below them. */
export function ChangesTreeRows({
  nodes,
  depth,
  cwd,
  statusByPath,
  collapsedPaths,
  onToggleExpanded,
  onOpenFile,
  onAtMention,
  t,
}: {
  nodes: SearchTreeNode[];
  depth: number;
  cwd: string;
  statusByPath: Map<string, GitFileStatus>;
  collapsedPaths: Set<string>;
  onToggleExpanded: (path: string, open: boolean) => void;
  onOpenFile: OpenFileHandler;
  onAtMention?: (relativePath: string, isDir: boolean) => void;
  t: Translate;
}) {
  return (
    <>
      {nodes.map((node) => {
        if (node.isDir) {
          const open = !collapsedPaths.has(node.path);
          return (
            <div key={`dir:${node.path}`}>
              <ChangesFolderRow
                node={node}
                depth={depth}
                open={open}
                onToggle={onToggleExpanded}
              />
              {open && (
                <ChangesTreeRows
                  nodes={node.children}
                  depth={depth + 1}
                  cwd={cwd}
                  statusByPath={statusByPath}
                  collapsedPaths={collapsedPaths}
                  onToggleExpanded={onToggleExpanded}
                  onOpenFile={onOpenFile}
                  onAtMention={onAtMention}
                  t={t}
                />
              )}
            </div>
          );
        }
        const status = statusByPath.get(node.path);
        if (!status) return null;
        return (
          <ChangeRow
            key={status.filePath}
            status={status}
            cwd={cwd}
            onOpenFile={onOpenFile}
            onAtMention={onAtMention}
            t={t}
            depth={depth}
            treeMode
          />
        );
      })}
    </>
  );
}
