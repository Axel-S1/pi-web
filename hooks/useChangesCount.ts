"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * How many files `cwd` has changed, for the start page's Changes card. The
 * sidebar's Files view answers the same question for its own folder; this one
 * asks for whichever folder the panel is showing, and re-asks when the explorer
 * refreshes and every few seconds, so a card does not point at a stale count.
 */
const CHANGES_POLL_MS = 15000;

export interface ChangesCountState {
  count: number;
  /** The folder the count belongs to; null while none was read. */
  cwd: string | null;
}

export function useChangesCount(
  cwd: string | null,
  refreshKey: number,
  /** False while the panel is closed: a hidden card asks nothing. */
  enabled = true,
): ChangesCountState {
  const [state, setState] = useState<ChangesCountState>({ count: 0, cwd: null });

  const read = useCallback(async (signal: AbortSignal): Promise<void> => {
    if (cwd === null) {
      setState({ count: 0, cwd: null });
      return;
    }
    try {
      const res = await fetch(`/api/git/status?${new URLSearchParams({ cwd }).toString()}`, {
        signal,
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json() as { isGitRepository?: boolean; files?: unknown[] };
      // A folder outside Git has no changes to show, not an error.
      const count = data.isGitRepository === false ? 0 : (data.files?.length ?? 0);
      setState({ count, cwd });
    } catch (error) {
      if (signal.aborted) return;
      void error;
      setState({ count: 0, cwd });
    }
  }, [cwd]);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void read(controller.signal);
    const timer = window.setInterval(() => {
      const next = new AbortController();
      void read(next.signal);
    }, CHANGES_POLL_MS);
    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [enabled, read, refreshKey]);

  return state;
}
