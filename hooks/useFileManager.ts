"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useI18n } from "@/hooks/useI18n";
import { errorMessage } from "@/lib/errors";
import type { MessageKey } from "@/lib/i18n/types";

/** What the server says about raising a file-manager window for this browser. */
export interface FileManagerAvailability {
  supported: boolean;
  reason: string | null;
  platform: string;
}

// Server error codes with a translation; any other code is shown verbatim.
const FILE_MANAGER_ERROR_KEYS: Record<string, MessageKey> = {
  remote: "sidebar.openInExplorerRemoteOnly",
  "unsupported-platform": "sidebar.openInExplorerUnsupported",
};

export interface FileManagerReveal {
  label: string;
  reveal: (path: string) => Promise<string | null>;
}

/**
 * "Show in Finder" (Explorer, file manager): whether this browser can ask the
 * server for one, and the call that asks.
 *
 * Only the server raises a window, and only when the browser runs on that same
 * machine, so the answer is asked once and picks the button's label (Explorer,
 * Finder, generic) or leaves it out entirely.
 */
export function useFileManager() {
  const { t } = useI18n();
  const [availability, setAvailability] = useState<FileManagerAvailability | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/open-in-explorer")
      .then((res) => res.ok ? res.json() as Promise<FileManagerAvailability> : null)
      .then((data) => { if (!cancelled && data) setAvailability(data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  /**
   * Opens a folder (`cwd`: a project's menu) or shows a file or folder
   * selected in its own (`reveal`: a file row's menu) in the OS file manager.
   * Resolves the message to show where it was asked, or null.
   */
  const openInFileManager = useCallback(async (request: { cwd: string } | { reveal: string }): Promise<string | null> => {
    try {
      const res = await fetch("/api/open-in-explorer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      if (res.ok) return null;
      const data = await res.json().catch(() => ({})) as { error?: string };
      const code = data.error ?? `HTTP ${res.status}`;
      return t(FILE_MANAGER_ERROR_KEYS[code] ?? code);
    } catch (error) {
      return errorMessage(error);
    }
  }, [t]);

  const platformName = availability?.supported ? availability.platform : null;
  const label = t(
    platformName === "darwin" ? "sidebar.openInFinder"
      : platformName === "win32" ? "sidebar.openInExplorer"
        : "sidebar.openInFileManager",
  );
  // Offered only where the server can raise a window for this browser (not
  // from another computer, not on a platform without one).
  const reveal = useMemo<FileManagerReveal | undefined>(() => platformName === null ? undefined : {
    label: t(
      platformName === "darwin" ? "sidebar.showInFinder"
        : platformName === "win32" ? "sidebar.showInExplorer"
          : "sidebar.showInFileManager",
    ),
    reveal: (path: string) => openInFileManager({ reveal: path }),
  }, [platformName, openInFileManager, t]);

  return { platform: platformName, label, reveal, openInFileManager };
}
