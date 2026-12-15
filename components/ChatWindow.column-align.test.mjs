import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const chatWindow = await readFile(new URL("./ChatWindow.tsx", import.meta.url), "utf8");
const chatInput = await readFile(new URL("./ChatInput.tsx", import.meta.url), "utf8");

test("the composer's column centres in the transcript's box, its scrollbar gutter included (#1991)", () => {
  const transcript = chatWindow.match(/ref=\{scrollContainerRef\}[\s\S]*?className="([^"]+)"/)[1].split(/\s+/);
  assert.ok(transcript.includes("[scrollbar-gutter:stable]"));
  assert.ok(!transcript.some((name) => /^(p|px|pl|pr|border|border-[lrx])(-|$)/.test(name)), "border box less content box must be the gutter alone");
  assert.match(chatWindow, /ref=\{scrollContainerRef\}[\s\S]*?<div style=\{\{ minWidth: 0, padding: `0 \$\{CHAT_COLUMN_PADDING\}px` \}\}>/);
  assert.match(chatWindow, /<div\s+ref=\{chatRootRef\}\s+className="chat-content /);
  assert.match(chatWindow, /observer\.observe\(container\);/);
  assert.match(chatWindow, /const next = `\$\{Math\.max\(0, border - content\)\}px`;/);
  assert.match(chatWindow, /root\.style\.setProperty\("--chat-scrollbar", next\);/);
  assert.match(chatWindow, /root\.style\.removeProperty\("--chat-scrollbar"\);/);
  assert.match(chatInput, /paddingRight: compact \? 0 : `calc\(16px \+ var\(--chat-scrollbar, 0px\)\)`,/);
  assert.match(chatInput, /padding: compact \? 0 : "0 16px 8px",/);
  assert.match(chatWindow, /right: "var\(--chat-scrollbar, 0px\)",\s*display: "flex",\s*justifyContent: "center",/);
  assert.doesNotMatch(chatWindow, /CHAT_MINIMAP_WIDTH/);
});

test("turn navigation is a horizontal bar at the top of the chat, its height reserved while hidden", () => {
  assert.match(chatWindow, /const CHAT_MINIMAP_HEIGHT = 36;/);
  assert.match(chatWindow, /const showsMinimapBar = !isMobile && !isEmptyNew;/);
  assert.match(chatWindow, /\{showsMinimapBar && \(\s*<div style=\{\{ height: CHAT_MINIMAP_HEIGHT, flexShrink: 0, width: "100%" \}\}>\s*\{pendingScrollRestore \? null : \(\s*<ChatMinimap/);
  assert.doesNotMatch(chatWindow, /position: "absolute", top: 0, right: 0, bottom: 0, display: "flex", width: CHAT_MINIMAP/);
  assert.doesNotMatch(chatWindow, /marginRight: showsMinimap/);
});
