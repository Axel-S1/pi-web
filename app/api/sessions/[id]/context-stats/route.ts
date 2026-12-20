import { NextResponse } from "next/server";
import { getAgentDir, type SettingsManager } from "@earendil-works/pi-coding-agent";
import { getLiveRpcSession } from "@/lib/rpc-manager";
import { openSessionManager, resolveSessionPath } from "@/lib/session-reader";
import { computeSessionTotalActiveMs } from "@/lib/session-timing";
import { computeContextStats, type ContextStats } from "@/lib/session-context-stats";
import { createSettingsManagerForCwd, getModelRuntimeForCwd } from "@/lib/model-runtime";

export const dynamic = "force-dynamic";

/**
 * GET /api/sessions/[id]/context-stats — the right panel's context tab.
 *
 * Everything dsh-context's cards show, answered from this session: billed
 * totals over the whole file, pi's own context estimate over the active
 * branch, the model's window, and the per-request timeline.
 *
 * Reads like `GET /api/sessions/[id]`: the live wrapper's in-memory
 * `SessionManager` when one runs, else the cached file. It never starts an
 * AgentSession. The model's context window is the one number entries do not
 * carry, so it comes from the runtime — a read that runs no provider.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const liveRpc = getLiveRpcSession(id);
    const filePath = liveRpc ? null : await resolveSessionPath(id);
    if (!liveRpc && !filePath) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const sm = liveRpc?.inner.sessionManager ?? openSessionManager(filePath!);
    const entries = sm.getEntries();
    const header = sm.getHeader();
    const leafId = sm.getLeafId();
    const cwd = header?.cwd ?? "";

    // The window and compaction settings are settings, not entries: resolved
    // the way a session resolves them, but without starting one.
    let contextWindow: number | null = null;
    let compaction: ReturnType<SettingsManager["getCompactionSettings"]> | undefined;
    try {
      const agentDir = getAgentDir();
      const settings = createSettingsManagerForCwd(cwd, agentDir);
      compaction = settings.getCompactionSettings();
      const { provider, modelId } = lastModelOf(entries) ?? {};
      if (provider && modelId) {
        const runtime = await getModelRuntimeForCwd(cwd, settings, agentDir);
        contextWindow = runtime.getModel(provider, modelId)?.contextWindow ?? null;
      }
    } catch {
      // A missing or unreadable settings file must not take the panel down:
      // the tab draws without a window, and its percentages read "—".
    }

    const stats: ContextStats = computeContextStats(entries, leafId, {
      contextWindow,
      compaction,
      activeMs: computeSessionTotalActiveMs(entries),
    });
    return NextResponse.json(stats, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

/** The model the file last recorded on a response, before any runtime work. */
function lastModelOf(entries: ReturnType<ReturnType<typeof openSessionManager>["getEntries"]>): { provider: string; modelId: string } | null {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index];
    if (entry.type !== "message" || entry.message.role !== "assistant") continue;
    const message = entry.message as { provider?: unknown; model?: unknown };
    if (typeof message.provider === "string" && typeof message.model === "string") {
      return { provider: message.provider, modelId: message.model };
    }
  }
  return null;
}
