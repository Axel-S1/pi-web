"use client";

import type { GitFileStatus, GitFileStatusKind } from "@/lib/git-types";
import type { Translate } from "@/lib/i18n/types";
import { GIT_STATUS_COLORS } from "./GitChangeRows";

/** The kinds a summary counts, in the order a summary lists them. */
const SUMMARY_KINDS: readonly GitFileStatusKind[] = ["modified", "added", "untracked", "deleted", "renamed", "conflict"];

/** How many files of each kind there are, by kind rather than by code. */
export function countChangeKinds(files: readonly GitFileStatus[]): Map<GitFileStatusKind, number> {
  const counts = new Map<GitFileStatusKind, number>();
  for (const file of files) counts.set(file.status, (counts.get(file.status) ?? 0) + 1);
  return counts;
}

export interface ChangesSummaryProps {
  files: readonly GitFileStatus[];
  additions: number;
  deletions: number;
  t: Translate;
  /**
   * One chip per kind, in the kind's colour. The panel has the width for it;
   * the sidebar's column does not, and shows the counts alone.
   */
  kinds?: boolean;
  /** The list/tree key, drawn at the row's end when the caller has one. */
  viewToggle?: React.ReactNode;
}

/**
 * What changed in a folder, as one row: how many files, the lines added and
 * removed, and (where there is room) a chip per kind.
 *
 * The sidebar's files section and the right panel's git tab both show this,
 * so a count means the same thing in both and a colour is picked once
 * (GIT_STATUS_COLORS). The caller owns the row's edges: the sidebar puts it
 * under its picker, the panel under its branch line.
 */
export function ChangesSummary({ files, additions, deletions, t, kinds = false, viewToggle }: ChangesSummaryProps) {
  const counts = countChangeKinds(files);
  return (
    <div className={`changes-summary${kinds ? " has-kinds" : ""}`}>
      <div
        className="changes-summary-line"
        aria-label={t("files.changeStats", { count: files.length, additions, deletions })}
      >
        <span className="changes-summary-count">{t("files.changedCount", { count: files.length })}</span>
        <span className="changes-summary-add" style={{ color: GIT_STATUS_COLORS.added }}>+{additions}</span>
        <span className="changes-summary-del" style={{ color: GIT_STATUS_COLORS.deleted }}>-{deletions}</span>
        {viewToggle !== undefined && <span className="changes-summary-spacer" />}
        {viewToggle}
      </div>
      {kinds && (
        <div className="changes-summary-kinds">
          {SUMMARY_KINDS.map((kind) => {
            const count = counts.get(kind) ?? 0;
            if (count === 0) return null;
            return (
              <span key={kind} className="changes-summary-kind" style={{ color: GIT_STATUS_COLORS[kind] }}>
                <span className="changes-summary-kind-dot" aria-hidden="true" />
                {t(`files.${kind}`)}{" "}
                <span className="changes-summary-kind-count">{count}</span>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
