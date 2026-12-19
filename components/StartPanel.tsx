"use client";

import { useMemo, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { useI18n } from "@/hooks/useI18n";
import { ChangesIcon, FolderIcon, MessageIcon, TerminalIcon } from "./SidebarIcons";
import css from "./StartPanel.module.css";

/**
 * Where a Start card leads. The panel only renders cards; the calls are the
 * ones the sidebar's own keys make, so a card is an entry point and nothing
 * more.
 */
export interface StartPanelActions {
  /** The sidebar's files view, or its files section below the sessions. */
  onOpenFiles: () => void;
  /** The sidebar's files view, opened on the changes. */
  onOpenChanges: () => void;
  /** A shell in the folder the panel is showing (AppShell.handleNewTerminal). */
  onNewTerminal: () => void;
  /** A side chat forked from the current family (AppShell.handleNewSideChat). */
  onNewSideChat: () => void;
}

export interface StartPanelProps extends StartPanelActions {
  /** The folder the cards act on; absent means there is nothing to start in. */
  cwd: string | null;
  /** Git changes in `cwd`; 0 hides the count and disables the card. */
  changesCount: number;
  /** A side chat needs a started turn to fork from. */
  canStartSideChat: boolean;
  /** Why the last card that was pressed did nothing (a side chat refused), or null. */
  error?: string | null;
}

/** One card: what it shows and what it does, and the hue of its icon. */
interface StartCard {
  key: string;
  title: string;
  description: string;
  icon: ComponentType<{ size?: number }>;
  /** The icon's colour, a theme token: one hue per card, so the grid reads at a glance. */
  tint: string;
  disabled: boolean;
  run: () => void;
}

/**
 * The right panel's start page: the panel's first tab, and where it goes back
 * to when its last file, terminal or agent tab closes. Each card is a way in to
 * something that already works.
 *
 * The columns come from the grid itself (`auto-fit`, 240px): two of them in a
 * normally sized panel, one when the panel is dragged narrow.
 */
export function StartPanel({
  cwd,
  changesCount,
  canStartSideChat,
  error = null,
  onOpenFiles,
  onOpenChanges,
  onNewTerminal,
  onNewSideChat,
}: StartPanelProps) {
  const { t } = useI18n();

  const cards = useMemo<StartCard[]>(() => [
    {
      key: "files",
      title: t("start.files"),
      description: t("start.filesDesc"),
      icon: FolderIcon,
      tint: "var(--warning)",
      disabled: cwd === null,
      run: onOpenFiles,
    },
    {
      key: "changes",
      title: t("start.changes"),
      description: changesCount > 0
        ? t("start.changesDesc", { count: changesCount })
        : t("start.changesNone"),
      icon: ChangesIcon,
      tint: "var(--success)",
      disabled: cwd === null || changesCount === 0,
      run: onOpenChanges,
    },
    {
      key: "terminal",
      title: t("start.terminal"),
      description: t("start.terminalDesc"),
      icon: TerminalIcon,
      tint: "var(--accent)",
      disabled: cwd === null,
      run: onNewTerminal,
    },
    {
      key: "sideChat",
      title: t("start.sideChat"),
      description: canStartSideChat ? t("start.sideChatDesc") : t("start.sideChatNeedsTurn"),
      icon: MessageIcon,
      tint: "var(--ansi-magenta)",
      disabled: !canStartSideChat,
      run: onNewSideChat,
    },
  ], [cwd, changesCount, canStartSideChat, onOpenFiles, onOpenChanges, onNewTerminal, onNewSideChat, t]);

  const cardNode = (card: StartCard): ReactNode => {
    const Icon = card.icon;
    return (
      <div
        key={card.key}
        className={css.card}
        data-start-card={card.key}
        style={{ "--card-tint": card.tint } as CSSProperties}
      >
        <button
          type="button"
          className={css.cardMain}
          aria-label={`${card.title} ${card.description}`}
          disabled={card.disabled}
          onClick={card.run}
        >
          <span className={css.cardIcon} aria-hidden="true"><Icon size={18} /></span>
          <span className={css.cardText}>
            <span className={css.cardTitle}>{card.title}</span>
            <span className={css.cardDesc}>{card.description}</span>
          </span>
        </button>
      </div>
    );
  };

  return (
    <div className={css.root} data-start-panel="">
      <div className={css.content}>
        <div className={css.grid}>{cards.map(cardNode)}</div>
      </div>
      {error === null ? null : <p className={css.error} role="alert">{error}</p>}
    </div>
  );
}
