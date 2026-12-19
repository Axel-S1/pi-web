"use client";

import type { ReactNode } from "react";
import type { SidebarMenuEntry, SidebarMenuIcon } from "@/lib/sidebar-menus";
import type { SidebarMenuItem } from "./SidebarMenu";
import {
  ArchiveIcon,
  ChevronIcon,
  DotIcon,
  DotOutlineIcon,
  FileIcon,
  FolderIcon,
  FolderOpenIcon,
  ForkIcon,
  MessageIcon,
  OpenInNewTabIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  RestoreIcon,
  TrashIcon,
} from "./SidebarIcons";

const MENU_ICONS: Record<SidebarMenuIcon, ReactNode> = {
  "open-new-tab": <OpenInNewTabIcon />,
  message: <MessageIcon />,
  pin: <PinIcon />,
  "pin-off": <PinOffIcon />,
  pencil: <PencilIcon />,
  fork: <ForkIcon />,
  "dot-outline": <DotOutlineIcon />,
  dot: <DotIcon />,
  archive: <ArchiveIcon />,
  restore: <RestoreIcon />,
  trash: <TrashIcon />,
  folder: <FolderIcon />,
  "folder-open": <FolderOpenIcon />,
  file: <FileIcon />,
  chevron: <ChevronIcon />,
  "chevron-up": <ChevronIcon className="sidebar-icon-up" />,
  "chevron-down": <ChevronIcon className="sidebar-icon-down" />,
};

/** A menu's entries with their icons drawn: an entry names one, a menu needs a node. */
export function withMenuIcons(entries: readonly SidebarMenuEntry[]): SidebarMenuItem[] {
  return entries.map((entry) => (entry.type === "item" ? { ...entry, icon: MENU_ICONS[entry.icon] } : entry));
}
