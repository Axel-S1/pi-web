"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/hooks/useI18n";
import { sendAgentCommand } from "@/lib/agent-client";
import type { ToolEntry } from "@/lib/tool-presets";
import { ConfigEmptyState, ConfigSectionTitle } from "./SettingsUi";
import { ToolDefinitionsPanel } from "./ToolDefinitionsPanel";

interface Props {
  /** The open session, whose prompt and tools these are; null when none is open. */
  sessionId: string | null;
}

/**
 * Settings › System: the exact prompt the model is sent, and the tools it can
 * call. It used to be a dropdown on the top bar, which is where a session's
 * state does not belong — the bar is navigation, Settings is where a session
 * is inspected.
 *
 * The two reads are the session's own (`get_state`, `get_tools`), so they run
 * here rather than through the chat's toolbar feed: a panel that is open for
 * one session must not show another's prompt, and Settings can be open with
 * no session at all.
 */
export function SystemSettings({ sessionId }: Props) {
  const { t } = useI18n();
  const [prompt, setPrompt] = useState<string | null>(null);
  const [tools, setTools] = useState<ToolEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionId) {
      setPrompt(null);
      setTools(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const [state, toolList] = await Promise.all([
          sendAgentCommand<{ systemPrompt?: string }>(sessionId, { type: "get_state" }),
          sendAgentCommand<ToolEntry[]>(sessionId, { type: "get_tools" }),
        ]);
        if (cancelled) return;
        setPrompt(state?.systemPrompt ?? "");
        setTools(toolList ?? []);
      } catch (cause) {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [sessionId]);

  if (!sessionId) return <ConfigEmptyState>{t("system.noSession")}</ConfigEmptyState>;

  return (
    <div className="settings-system">
      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("system.prompt")}</h3>
        {error ? (
          <p className="settings-general-description" role="alert">{error}</p>
        ) : prompt ? (
          <pre className="settings-system-prompt">{prompt}</pre>
        ) : (
          <p className="settings-general-description">
            {prompt === "" ? t("system.empty") : loading ? t("system.loading") : t("system.load")}
          </p>
        )}
      </section>
      <section className="settings-general-section">
        <ConfigSectionTitle>{t("tools.title")}</ConfigSectionTitle>
        <div className="settings-system-tools">
          <ToolDefinitionsPanel loading={loading} tools={tools} translate={t} />
        </div>
      </section>
    </div>
  );
}
