"use client";

import { useCallback, useRef, useState, type CSSProperties } from "react";
import { useI18n } from "@/hooks/useI18n";
import { useFileManager } from "@/hooks/useFileManager";
import { useIsMobile } from "@/hooks/useIsMobile";
import { useScrollbarVisibility } from "@/hooks/useScrollbarVisibility";
import { loadShowIgnoredFiles, saveShowIgnoredFiles } from "@/lib/sidebar-prefs";
import { uploadMenuItems } from "@/lib/sidebar-menus";
import { FileExplorer, type FileExplorerHandle, type FileExplorerToast } from "./FileExplorer";
import { menuFocusReturnTarget, SidebarMenu, type SidebarMenuAnchor, type SidebarMenuItem } from "./SidebarMenu";
import { SidebarToast, type SidebarToastData } from "./SidebarToast";
import { ToolbarIconButton } from "./ToolbarIconButton";
import {
  ChangesIcon,
  CheckIcon,
  EyeIcon,
  FolderPlusIcon,
  RefreshIcon,
  SearchIcon,
  UploadIcon,
} from "./SidebarIcons";
import { withMenuIcons } from "./sidebar-menu-icons";

export interface ExplorerPanelProps {
  /** The folder the tree lists (the panel's start page names it too). */
  cwd: string;
  onOpenFile: (filePath: string, fileName: string) => void;
  onAtMention?: (relativePath: string, isDir: boolean) => void;
  onAtMentions?: (entries: Array<{ path: string; isDir: boolean }>) => void;
  /** An entry moved or was renamed here, so open tabs of it can follow. */
  onEntryMoved?: (from: string, to: string) => void;
  onEntryDeleted?: (path: string) => void;
  /** A file changed outside pi-web: the same counter the sidebar's refresh key uses. */
  refreshKey?: number;
  /** The Changes key: the folder's git tab, where a panel has room for the list. */
  onOpenChanges?: (cwd: string) => void;
}

/**
 * The right panel's explorer tab: the file tree on its own, in a panel wide
 * enough for a preview beside it rather than a folder's list in the sidebar.
 *
 * It is the sidebar's tree and nothing else: the same `FileExplorer`, whose
 * rows open the same tabs through the same `onOpenFile`. What is new here is
 * only its toolbar, because the panel has no header row of its own to hold the
 * folder's keys (the sidebar's live in its files section).
 */
export function ExplorerPanel({
  cwd,
  onOpenFile,
  onAtMention,
  onAtMentions,
  onEntryMoved,
  onEntryDeleted,
  refreshKey = 0,
  onOpenChanges,
}: ExplorerPanelProps) {
  const { t } = useI18n();
  const isMobile = useIsMobile();
  const { reveal: fileManager } = useFileManager();
  const explorerRef = useRef<FileExplorerHandle>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  useScrollbarVisibility(scrollRef);

  const [showIgnoredFiles, setShowIgnoredFiles] = useState(() => loadShowIgnoredFiles());
  // The tree's own changes section stays folded in a panel: the panel's git tab
  // is the same list with the room to show it (the Changes key opens it).
  const changesCollapsed = true;
  const [changesCount, setChangesCount] = useState(0);
  const [fileSearchOpen, setFileSearchOpen] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [refreshed, setRefreshed] = useState(false);
  const [treeKey, setTreeKey] = useState(0);
  const refreshedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uploadButtonRef = useRef<HTMLButtonElement>(null);
  const [uploadMenu, setUploadMenu] = useState<{ anchor: SidebarMenuAnchor; opener: HTMLElement } | null>(null);

  // One notice at a time, as the sidebar's: an upload's result, a move's Undo.
  const toastIdRef = useRef(0);
  const [toast, setToast] = useState<SidebarToastData | null>(null);
  const showToast = useCallback((next: FileExplorerToast) => {
    toastIdRef.current += 1;
    setToast({ id: toastIdRef.current, message: next.message, actions: next.actions ?? [], ...(next.sticky || next.question ? { sticky: true } : {}) });
  }, []);

  const handleRefresh = useCallback(() => {
    setTreeKey((key) => key + 1);
    setRefreshed(true);
    if (refreshedTimerRef.current) clearTimeout(refreshedTimerRef.current);
    refreshedTimerRef.current = setTimeout(() => setRefreshed(false), 2000);
  }, []);

  const uploadItems: SidebarMenuItem[] = withMenuIcons(uploadMenuItems((kind) => {
    explorerRef.current?.openUploadPicker(kind);
  }, t));

  const changesDisabled = changesCount === 0;

  return (
    <div className="right-panel-explorer" style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      <div
        className="sidebar-files-actions right-panel-explorer-actions"
        role="group"
        aria-label={t("sidebar.fileActions")}
      >
        <ToolbarIconButton
          ref={uploadButtonRef}
          onClick={() => {
            const opener = uploadButtonRef.current;
            if (!opener) return;
            const rect = opener.getBoundingClientRect();
            setUploadMenu((current) => current === null
              ? { anchor: { kind: "rect", rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }, align: "end" }, opener }
              : null);
          }}
          disabled={uploadBusy}
          menu
          expanded={uploadMenu !== null}
          title={t("sidebar.uploadFilesTitle")}
        >
          <UploadIcon size={14} />
        </ToolbarIconButton>
        <ToolbarIconButton onClick={() => explorerRef.current?.createFolder()} title={t("files.newFolder")}>
          <FolderPlusIcon size={14} />
        </ToolbarIconButton>
        <ToolbarIconButton onClick={handleRefresh} title={t("sidebar.refreshExplorer")} done={refreshed}>
          {refreshed ? <CheckIcon size={14} /> : <RefreshIcon size={14} />}
        </ToolbarIconButton>
        <ToolbarIconButton
          onClick={() => {
            const next = !showIgnoredFiles;
            setShowIgnoredFiles(next);
            saveShowIgnoredFiles(next);
          }}
          pressed={showIgnoredFiles}
          title={t("sidebar.showIgnoredFiles")}
        >
          <EyeIcon size={14} />
        </ToolbarIconButton>
        <ToolbarIconButton
          onClick={() => onOpenChanges?.(cwd)}
          disabled={changesDisabled || !onOpenChanges}
          pressed={!changesDisabled}
          title={t("sidebar.changedFiles", { count: changesCount })}
        >
          <ChangesIcon size={14} />
        </ToolbarIconButton>
        <ToolbarIconButton
          onClick={() => setFileSearchOpen((open) => !open)}
          expanded={fileSearchOpen}
          controls="right-panel-file-search"
          title={t("sidebar.searchFiles")}
        >
          <SearchIcon size={14} />
        </ToolbarIconButton>
      </div>
      <div ref={scrollRef} className="sidebar-files-scroll scrollbar-subtle" style={{ flex: 1, minHeight: 0 } as CSSProperties}>
        <FileExplorer
          ref={explorerRef}
          cwd={cwd}
          onOpenFile={onOpenFile}
          onToast={showToast}
          fileManager={fileManager}
          mobile={isMobile}
          onEntryMoved={onEntryMoved}
          onEntryDeleted={onEntryDeleted}
          refreshKey={refreshKey + treeKey}
          onAtMention={onAtMention}
          onAtMentions={onAtMentions}
          onUploadBusyChange={setUploadBusy}
          changesCollapsed={changesCollapsed}
          onChangesCountChange={setChangesCount}
          fileSearchOpen={fileSearchOpen}
          onFileSearchOpenChange={setFileSearchOpen}
          showHidden={showIgnoredFiles}
        />
      </div>
      <SidebarToast
        toast={toast}
        onDismiss={() => setToast(null)}
        dismissLabel={t("sidebar.dismiss")}
        regionClassName="sidebar-files-toast-region"
      />
      <SidebarMenu
        open={uploadMenu !== null}
        anchor={uploadMenu?.anchor ?? null}
        sheet={isMobile}
        ariaLabel={t("sidebar.uploadFilesTitle")}
        items={uploadItems}
        cancelLabel={t("sidebar.cancel")}
        returnFocusTo={menuFocusReturnTarget(uploadMenu?.opener ?? null)}
        onClose={() => setUploadMenu(null)}
      />
    </div>
  );
}
