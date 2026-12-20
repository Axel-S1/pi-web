"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/hooks/useI18n";
import { formatActiveDuration, formatCompactCount, formatCostShort } from "@/lib/session-stats-format";
import { CONTEXT_COMPOSITION_KEYS } from "@/lib/context-composition-keys";
import type {
  ContextCompositionKey,
  ContextCompositionPart,
  ContextStats,
  ContextTimingSpan,
} from "@/lib/session-context-stats";
import css from "./ContextPanel.module.css";

export interface ContextPanelProps {
  /** The session whose context is shown; null before one is chosen. */
  sessionId: string | null;
  /** The tab a user is looking at: a hidden tab stops polling. */
  active: boolean;
  /**
   * A turn is under way in this session.
   *
   * The payload is a whole-session read (megabytes of file for a long one), so
   * refetching it every couple of seconds while a turn streams is waste: the
   * figures barely move until the turn settles. The panel reads on mount and
   * again at each turn boundary, and keeps what it has while a turn runs.
   */
  running: boolean;
}

/**
 * One hue per kind of thing the panel draws, shared by every card.
 *
 * The hues come from `globals.css`'s chart palette and are grouped by meaning:
 * a category and a timing phase that describe the same thing share a hue (tool
 * results and tool runs are both teal, answers and assistant messages both
 * rose, tool calls and tool arguments both blue). Cool-to-warm ordering keeps
 * neighbouring categories apart in the ribbon's stack.
 */
const COMPOSITION_COLORS: Record<ContextCompositionKey, string> = {
  systemPrompt: "var(--chart-indigo)",
  toolDefinitions: "var(--chart-amber)",
  userMessages: "var(--chart-green)",
  injectedContext: "var(--chart-purple)",
  skillInjection: "var(--chart-orange)",
  toolCalls: "var(--chart-blue)",
  assistantMessages: "var(--chart-violet)",
  toolResults: "var(--chart-teal)",
};

/** The context card's icon: a ring, the shape the panel's own ring draws. */
export function ContextIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3v9l6.4 6.4" />
      <path d="M12 12h9" />
    </svg>
  );
}

/**
 * The right panel's context tab: dsh-context's cards, fed from pi.
 *
 * A tab is its own root, as the git tab is: it asks the route itself and shows
 * nothing about its neighbours. It reads once when opened and again at each turn
 * boundary, because the read parses the whole session file: a two-second poll
 * meant megabytes of parsing per tick for figures that only move when a turn ends.
 */
export function ContextPanel({ sessionId, active, running }: ContextPanelProps) {
  const { t } = useI18n();
  const [stats, setStats] = useState<ContextStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const requestRef = useRef(0);

  useEffect(() => {
    if (!sessionId) {
      setStats(null);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const request = requestRef.current + 1;
    requestRef.current = request;
    setLoading(true);
    fetch(`/api/sessions/${encodeURIComponent(sessionId)}/context-stats`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<ContextStats>;
      })
      .then((next) => {
        if (requestRef.current !== request) return;
        setStats(next);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted || requestRef.current !== request) return;
        setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted && requestRef.current === request) setLoading(false);
      });
    return () => controller.abort();
  }, [sessionId]);

  // A turn boundary is the only moment the figures can have moved much, so that
  // is when the panel reads again: when a turn settles, and when the tab is
  // shown after missing a settle. While a turn streams the previous read
  // stands, because a whole-session read every two seconds is megabytes of
  // parsing for figures that only move when the turn ends.
  const wasRunning = useRef(running);
  useEffect(() => {
    const settled = wasRunning.current && !running;
    wasRunning.current = running;
    if (!settled || !active || !sessionId) return;
    const request = requestRef.current + 1;
    requestRef.current = request;
    fetch(`/api/sessions/${encodeURIComponent(sessionId)}/context-stats`)
      .then(async (res) => (res.ok ? (res.json() as Promise<ContextStats>) : null))
      .then((next) => {
        if (next === null || requestRef.current !== request) return;
        setStats(next);
        setError(null);
      })
      // A failed re-read keeps the last figures: a restart is not an error here.
      .catch(() => {});
  }, [active, running, sessionId]);

  // Shown again: read what a settle that passed while hidden would have read.
  const settledKey = `${active}:${sessionId}:${running}`;
  const lastSettledKey = useRef(settledKey);
  useEffect(() => {
    if (lastSettledKey.current === settledKey) return;
    lastSettledKey.current = settledKey;
    if (!active || !sessionId || running) return;
    const controller = new AbortController();
    const request = requestRef.current + 1;
    requestRef.current = request;
    fetch(`/api/sessions/${encodeURIComponent(sessionId)}/context-stats`, { signal: controller.signal })
      .then(async (res) => (res.ok ? (res.json() as Promise<ContextStats>) : null))
      .then((next) => {
        if (next === null || requestRef.current !== request) return;
        setStats(next);
        setError(null);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [active, sessionId, running, settledKey]);

  if (!sessionId) {
    return (
      <div className={css.root} data-context-panel="">
        <div className={css.empty}>
          <span className={css.emptyTitle}>{t("context.noSession")}</span>
          <span className={css.emptyHint}>{t("context.noSessionHint")}</span>
        </div>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className={css.root} data-context-panel="">
        <div className={css.empty}>
          <span className={css.emptyTitle}>{error ? t("context.error") : t("context.loading")}</span>
          {error ? <span className={css.emptyHint}>{error}</span> : null}
        </div>
      </div>
    );
  }

  return (
    <div className={css.root} data-context-panel="" aria-busy={loading}>
      <div className={css.grid}>
        <SessionCard stats={stats} />
        <TokensCard stats={stats} />
        <TimingCard stats={stats} />
        <CurrentContextCard stats={stats} />
        <TimelineCard stats={stats} />
      </div>
    </div>
  );
}

/** A card: a titled panel, the unit dsh's grid is made of. */
function Card({ title, aside, children, className }: {
  title: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`${css.card} ${className ?? ""}`}>
      <header className={css.cardHead}>
        <h2 className={css.cardTitle}>{title}</h2>
        {aside ? <span className={css.cardAside}>{aside}</span> : null}
      </header>
      {children}
    </section>
  );
}

/** A big number with its label, dsh's "stat box". */
function Stat({ value, label, detail }: { value: ReactNode; label: string; detail?: ReactNode }) {
  return (
    <div className={css.stat}>
      <span className={css.statValue}>{value}</span>
      <span className={css.statLabel}>{label}</span>
      {detail ? <span className={css.statDetail}>{detail}</span> : null}
    </div>
  );
}

function SessionCard({ stats }: { stats: ContextStats }) {
  const { t } = useI18n();
  const cost = formatCostShort(stats.billed.cost);
  const inputItems = stats.io.userPrompts + stats.io.reads + stats.io.writes + stats.io.images;
  const topTools = stats.toolMix.slice(0, 4);
  const restTools = stats.toolMix.length - topTools.length;

  return (
    <Card
      title={t("context.stats")}
      className={css.full}
      aside={t("context.statsHint")}
    >
      <div className={css.stats}>
        <Stat value={stats.counts.turns} label={t("context.turns")} />
        <Stat value={stats.counts.steps} label={t("context.steps")} />
        <Stat
          value={stats.skillLoads === null ? "—" : stats.skillLoads}
          label={t("context.skillLoads")}
          detail={stats.skillLoads === null ? t("context.notRecorded") : undefined}
        />
        <Stat value={stats.counts.modelReplies} label={t("context.modelReplies")} />
      </div>

      <div className={css.halves}>
        <div className={css.half}>
          <div className={css.halfHead}>
            <span>{t("context.io")}</span>
            <span className={css.halfTotal}>{inputItems}</span>
          </div>
          <ul className={css.rows}>
            <Row label={t("context.ioPrompts")} value={stats.io.userPrompts} color={COMPOSITION_COLORS.userMessages} />
            <Row label={t("context.ioReads")} value={stats.io.reads} />
            <Row label={t("context.ioWrites")} value={stats.io.writes} />
            <Row label={t("context.ioImages")} value={stats.io.images} />
            <Row label={t("context.commands")} value={stats.io.commands} />
          </ul>
        </div>

        <div className={css.half}>
          <div className={css.halfHead}>
            <span>{t("context.tools")}</span>
            <span className={css.halfTotal}>{stats.counts.steps}</span>
          </div>
          <ul className={css.rows}>
            {topTools.map((tool) => (
              <Row key={tool.name} label={tool.name} value={tool.count} mono />
            ))}
            {restTools > 0 ? <Row label={t("context.toolsMore", { count: restTools })} value={null} /> : null}
          </ul>
        </div>
      </div>

      <div className={css.foot}>
        <span>{t("context.events")}</span>
        <span className={css.footValue}>
          <strong>{t("context.eventsInjected")}</strong> {stats.events.injected}
          <Dot />
          <strong>{t("context.eventsCompacted")}</strong> {stats.events.compacted}
          <Dot />
          <strong>{t("context.eventsPruned")}</strong> {stats.events.pruned}
        </span>
      </div>

      {cost === null ? null : (
        <div className={css.foot}>
          <span>{t("context.cost")}</span>
          <span className={css.footValue}>
            <strong>{cost}</strong>
            <Dot />
            {t("context.costDetail", { tokens: formatCompactCount(stats.billed.total) })}
          </span>
        </div>
      )}
    </Card>
  );
}

function TokensCard({ stats }: { stats: ContextStats }) {
  const { t } = useI18n();
  const parts = stats.billedComposition;
  const total = stats.billed.total;
  const [hovered, setHovered] = useState<string | null>(null);

  return (
    <Card
      title={t("context.tokens")}
      aside={stats.billed.cacheHitRate === null ? null : (
        <>{t("context.cacheHit")} <strong>{(stats.billed.cacheHitRate * 100).toFixed(1)}%</strong></>
      )}
    >
      <div className={css.ringRow}>
        <Ring
          parts={parts}
          colors={COMPOSITION_COLORS}
          center={formatCompactCount(total)}
          hovered={hovered}
        />
        <ul className={css.legend}>
          {parts.map((part) => (
            <LegendRow
              key={part.key}
              partKey={part.key}
              color={COMPOSITION_COLORS[part.key]}
              label={t(`context.composition.${part.key}`)}
              ratio={part.ratio}
              value={`≈${formatCompactCount(part.tokens)}`}
              hovered={hovered}
              onHover={setHovered}
            />
          ))}
        </ul>
      </div>
      <StackedBar parts={parts} hovered={hovered} />
      <p className={css.caption}>{t("context.tokensHint")}</p>
    </Card>
  );
}

/**
 * dsh's Timing hues: one per phase of a response, plus tool runs and the rest.
 * The order is dsh's own, so the legend reads the same way it does there.
 */
const TIMING_COLORS: Record<string, string> = {
  ttft: "var(--chart-blue)",
  reasoning: "var(--chart-violet)",
  text: "var(--chart-pink)",
  toolArg: "var(--chart-amber)",
  tools: "var(--chart-teal)",
  other: "var(--chart-slate)",
};

/** A strip band's label, for the tooltip a hovered band shows. */
const STRIP_KIND_LABEL = {
  reasoning: "context.timing.reasoning",
  text: "context.timing.text",
  toolArg: "context.timing.toolArg",
  tools: "context.timing.tools",
  other: "context.timing.other",
} as const;

/** dsh's five phases, in its order, each a legend row. */
const TIMING_ROWS = ["ttft", "reasoning", "text", "toolArg", "tools"] as const;

function TimingCard({ stats }: { stats: ContextStats }) {
  const { t } = useI18n();
  const { activeMs, outputSpeed, overheadMs, phases } = stats.timing;
  const [hovered, setHovered] = useState<string | null>(null);
  // The donut is the same five phases over the whole active clock, so its slices
  // and the strip below it always show the same thing.
  const parts = TIMING_ROWS
    .map((key) => ({ key, phase: phases[key], color: TIMING_COLORS[key] }))
    .filter((part) => part.phase.ms !== null && part.phase.ms > 0);
  const colors = Object.fromEntries(parts.map((part) => [part.key, part.color]));
  const shares = parts.map((part) => ({
    key: part.key,
    ratio: (part.phase.ms ?? 0) / Math.max(activeMs, 1),
    tokens: part.phase.ms ?? 0,
  }));
  const labelOf = (key: (typeof TIMING_ROWS)[number]) => t(`context.timing.${key}`);

  return (
    <Card
      title={t("context.timing")}
      aside={outputSpeed === null ? null : (
        <>{t("context.timingSpeed")} <strong>{Math.round(outputSpeed)} tok/s</strong></>
      )}
    >
      <div className={css.ringRow}>
        <Ring
          parts={shares}
          colors={colors}
          center={formatActiveDuration(activeMs)}
          centerSub={t("context.timingTotal")}
          compact
          hovered={hovered}
        />
        <ul className={css.legend}>
          {TIMING_ROWS.map((key) => {
            const phase = phases[key];
            const missing = phase.ms === null;
            return (
              <li
                key={key}
                className={css.legendRow}
                data-dimmed={hovered !== null && hovered !== key ? "true" : undefined}
                data-missing={missing ? "true" : undefined}
                onMouseEnter={() => setHovered(key)}
                onMouseLeave={() => setHovered(null)}
              >
                <span className={css.swatch} style={{ background: TIMING_COLORS[key] }} aria-hidden="true" />
                <span className={css.legendLabel}>{labelOf(key)}</span>
                <span className={css.legendValue}>
                  {missing ? "—" : formatActiveDuration(phase.ms as number)}
                  {missing || phase.units <= 0 ? null : (
                    <span className={css.legendCount}>
                      {" · "}
                      {t(`context.timingUnits.${key}`, { count: formatCompactCount(phase.units) })}
                    </span>
                  )}
                </span>
                <span className={css.legendShare}>
                  {missing ? "—" : `${((phase.ms as number) / Math.max(activeMs, 1) * 100).toFixed(1)}%`}
                </span>
              </li>
            );
          })}
          {overheadMs > 0 ? (
            <li
              className={css.legendRow}
              data-dimmed={hovered !== null && hovered !== "other" ? "true" : undefined}
              onMouseEnter={() => setHovered("other")}
              onMouseLeave={() => setHovered(null)}
            >
              <span className={css.swatch} style={{ background: TIMING_COLORS.other }} aria-hidden="true" />
              <span className={css.legendLabel}>{t("context.timing.other")}</span>
              <span className={css.legendValue}>{formatActiveDuration(overheadMs)}</span>
              <span className={css.legendShare}>
                {(overheadMs / Math.max(activeMs, 1) * 100).toFixed(1)}%
              </span>
            </li>
          ) : null}
        </ul>
      </div>
      <TimingStrip spans={stats.timingSpans} activeMs={activeMs} hovered={hovered} onHover={setHovered} />
      <p className={css.caption}>{t("context.timingHint")}</p>
    </Card>
  );
}

/**
 * The chronological strip under the ring: every band of active time in order,
 * with a duration axis above it (dsh's own `lc-tstrip`). Hovering a kind hides
 * the others, so one kind's rhythm across the session is readable.
 */
function TimingStrip({ spans, activeMs, hovered, onHover }: {
  spans: ContextTimingSpan[];
  activeMs: number;
  hovered: string | null;
  onHover: (key: string | null) => void;
}) {
  const { t } = useI18n();
  const total = activeMs > 0 ? activeMs : 0;
  if (spans.length === 0 || total <= 0) {
    return <div className={css.stripReserve} aria-hidden="true" />;
  }
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className={css.strip} role="img" aria-label={t("context.timingStrip")}>
      <div className={css.stripAxis}>
        {ticks.map((frac, index) => (
          <span
            key={frac}
            className={css.stripTick}
            data-edge={index === 0 ? "first" : index === ticks.length - 1 ? "last" : undefined}
            style={{ left: `${frac * 100}%` }}
          >
            {frac === 0 ? "0" : formatActiveDuration(total * frac)}
          </span>
        ))}
      </div>
      <div
        className={css.stripBar}
        onMouseLeave={() => onHover(null)}
      >
        {spans.map((span, index) => (
          <span
            key={`${span.kind}-${index}`}
            className={css.stripSeg}
            data-kind={span.kind}
            data-on={hovered === span.kind ? "true" : undefined}
            data-dimmed={hovered !== null && hovered !== span.kind ? "true" : undefined}
            style={{
              left: `${(span.start / total) * 100}%`,
              width: `${((span.end - span.start) / total) * 100}%`,
            }}
            onMouseEnter={() => onHover(span.kind)}
            title={`${t(STRIP_KIND_LABEL[span.kind])} ${formatActiveDuration(span.end - span.start)}`}
          />
        ))}
      </div>
    </div>
  );
}

function CurrentContextCard({ stats }: { stats: ContextStats }) {
  const { t } = useI18n();
  const { current, reserve } = stats;
  const percent = current.percent ?? 0;
  const windowLabel = current.contextWindow === null ? null : formatCompactCount(current.contextWindow);
  const triggerRatio = current.contextWindow !== null && current.contextWindow > 0
    ? Math.min(100, ((current.contextWindow - reserve.reserveTokens) / current.contextWindow) * 100)
    : null;
  const [hovered, setHovered] = useState<string | null>(null);
  // The running total is what is used of the window; the used part of the bar is
  // split by category, so the bar itself shows the shape (dsh's own segmented bar).
  const shareOfWindow = Math.min(100, percent);

  return (
    <Card
      title={t("context.current")}
      className={css.full}
      aside={stats.model === null ? null : <code className={css.model}>{stats.model.provider}/{stats.model.modelId}</code>}
    >
      <div className={css.currentHead}>
        <span className={css.currentValue}>
          {current.tokens === null ? "—" : formatCompactCount(current.tokens)}
          {windowLabel ? <span className={css.currentOf}> / {windowLabel}</span> : null}
        </span>
        <span className={css.currentPercent}>
          {windowLabel === null
            ? t("context.currentUnknown")
            : t("context.currentUsed", { percent: percent.toFixed(1), window: windowLabel })}
        </span>
      </div>

      <div
        className={css.bar}
        role="img"
        aria-label={t("context.currentUsed", { percent: percent.toFixed(1), window: windowLabel ?? "—" })}
      >
        <div className={css.barUsed} style={{ width: `${shareOfWindow}%` }}>
          {current.composition.map((part) => (
            <span
              key={part.key}
              className={css.barSegment}
              data-dimmed={hovered !== null && hovered !== part.key ? "true" : undefined}
              style={{ width: `${part.ratio * 100}%`, background: COMPOSITION_COLORS[part.key] }}
              onMouseEnter={() => setHovered(part.key)}
              onMouseLeave={() => setHovered(null)}
            />
          ))}
        </div>
        {triggerRatio === null ? null : (
          <span
            className={css.barTrigger}
            style={{ left: `${triggerRatio}%` }}
            title={reserve.enabled ? t("context.reserve", { tokens: formatCompactCount(reserve.triggerTokens ?? 0) }) : t("context.reserveOff")}
          />
        )}
      </div>

      {current.composition.length === 0 ? null : (
        <ul className={css.compositionList}>
          {current.composition.map((part) => (
            <LegendRow
              key={part.key}
              partKey={part.key}
              color={COMPOSITION_COLORS[part.key]}
              label={t(`context.composition.${part.key}`)}
              ratio={part.ratio}
              value={`≈${formatCompactCount(part.tokens)}`}
              estimated
              hovered={hovered}
              onHover={setHovered}
            />
          ))}
        </ul>
      )}
    </Card>
  );
}

/**
 * The Context Timeline: dsh's stacked ribbon.
 *
 * Each request is one column; the bands stack that request's prompt by
 * category, so the top edge is the prompt size and a band's thickness is what
 * that category contributed. Compaction and prune points are flagged, and a
 * crosshair follows the pointer.
 */
function TimelineCard({ stats }: { stats: ContextStats }) {
  const { t } = useI18n();
  const points = stats.timeline;
  const [hover, setHover] = useState<number | null>(null);
  const [focusCat, setFocusCat] = useState<ContextCompositionKey | null>(null);
  const { bands, peak, u } = useMemo(() => buildRibbon(points), [points]);
  // The categories this session actually uses, biggest at the end, for the
  // legend the card always shows (dsh's own legend is always visible too).
  const legend = useMemo(() => {
    const last = points[points.length - 1];
    return last ? summarizeParts(last.parts) : [];
  }, [points]);

  // The y axis reads in tokens, at dsh's quarter steps.
  const axisLabels = useMemo(() => {
    const at = (fraction: number) => formatCompactCount(Math.round(peak * fraction));
    return [at(1), at(0.75), at(0.5), at(0.25), "0"];
  }, [peak]);

  // Flags at the quarter points, so a long session stays readable.
  const flags = useMemo(() => {
    if (points.length < 2) return [];
    const seen = new Set<number>();
    const out: { index: number; label: number }[] = [];
    for (const fraction of [0.25, 0.5, 0.75, 1]) {
      const index = Math.round(fraction * (points.length - 1));
      if (index <= 0 || seen.has(index)) continue;
      seen.add(index);
      out.push({ index, label: points[index].index });
    }
    return out;
  }, [points]);

  const hovered = hover !== null ? points[hover] : null;
  const breakdown = hovered === null ? [] : summarizeParts(hovered.parts);

  return (
    <Card
      title={t("context.timeline")}
      className={css.full}
      aside={t("context.timelineHint")}
    >
      {points.length === 0 ? (
        <p className={css.caption}>{t("context.timelineEmpty")}</p>
      ) : (
        <>
        <ul className={css.ribbonLegend}>
          {legend.map((part) => (
            <li
              key={part.key}
              className={css.ribbonLegendItem}
              data-dimmed={focusCat !== null && focusCat !== part.key ? "true" : undefined}
              onMouseEnter={() => setFocusCat(part.key)}
              onMouseLeave={() => setFocusCat(null)}
            >
              <span className={css.swatch} style={{ background: COMPOSITION_COLORS[part.key] }} aria-hidden="true" />
              <span>{t(`context.composition.${part.key}`)}</span>
              <span className={css.ribbonLegendShare}>{(part.ratio * 100).toFixed(0)}%</span>
            </li>
          ))}
        </ul>
        <div className={css.ribbon} data-focus={focusCat ?? undefined}>
          <div className={css.ribbonAxis}>
            {axisLabels.map((label, index) => (
              <span key={index} className={css.ribbonAxisLabel}>{label}</span>
            ))}
          </div>

          <div className={css.ribbonPlot}>
            <svg
              className={css.ribbonSvg}
              viewBox={`0 0 ${u} 100`}
              preserveAspectRatio="none"
              role="img"
              aria-label={t("context.timelineTitle")}
            >
              {bands.map((band) => (
                <polygon
                  key={band.key}
                  className={css.ribbonBand}
                  data-dimmed={focusCat !== null && focusCat !== band.key ? "true" : undefined}
                  style={{ fill: COMPOSITION_COLORS[band.key] }}
                  points={band.points}
                />
              ))}
            </svg>

            {/* dsh's grid: a rule at the top, the quarters and the zero line. */}
            <div className={css.ribbonGrid} aria-hidden="true">
              <span style={{ top: "0%" }} />
              <span style={{ top: "25%" }} />
              <span style={{ top: "50%" }} />
              <span style={{ top: "75%" }} />
              <span className={css.ribbonZero} style={{ top: "100%" }} />
            </div>

            {flags.map((flag) => (
              <span
                key={flag.index}
                className={css.ribbonFlag}
                style={{ left: `${(flag.index / u) * 100}%` }}
                aria-hidden="true"
              >
                <span className={css.ribbonFlagLabel}>{flag.label}</span>
              </span>
            ))}

            {hover !== null ? (
              <span
                className={css.ribbonCursor}
                style={{ left: `${(hover / u) * 100}%` }}
                aria-hidden="true"
              />
            ) : null}

            {/* One column per request, so the pointer picks a request. */}
            <div className={css.ribbonHit} onMouseLeave={() => setHover(null)}>
              {points.map((point, index) => (
                <span
                  key={point.index}
                  className={css.ribbonCell}
                  onMouseEnter={() => setHover(index)}
                  title={`#${point.index} · ${formatCompactCount(point.promptTokens)}`}
                />
              ))}
            </div>
          </div>

          <p className={css.ribbonTip} data-shown={hovered === null ? undefined : "true"}>
            {hovered === null ? t("context.timelineHover") : (
              <>
                <strong>#{hovered.index}</strong>
                {" · "}
                {formatCompactCount(hovered.promptTokens)}
                {" "}
                <span className={css.ribbonTipDelta} data-negative={hovered.deltaTokens < 0 ? "true" : undefined}>
                  ({hovered.deltaTokens >= 0 ? "+" : ""}{formatCompactCount(hovered.deltaTokens)})
                </span>
                {breakdown.map((part) => (
                  <span key={part.key} className={css.ribbonTipPart}>
                    <span className={css.swatch} style={{ background: COMPOSITION_COLORS[part.key] }} aria-hidden="true" />
                    {t(`context.composition.${part.key}`)}
                    {" "}
                    {formatCompactCount(part.tokens)}
                  </span>
                ))}
              </>
            )}
          </p>
        </div>
        </>
      )}
    </Card>
  );
}

/** One category's band across the timeline: its polygon and its key. */
interface RibbonBand {
  key: ContextCompositionKey;
  points: string;
}

/**
 * Stack the requests into bands, oldest request first, biggest category at the
 * bottom — the same ordering the ring and its legend use, so a band's hue means
 * the same thing in both cards.
 */
function buildRibbon(points: ContextStats["timeline"]): {
  bands: RibbonBand[];
  peak: number;
  u: number;
} {
  const n = points.length;
  if (n === 0) return { bands: [], peak: 1, u: 1 };
  const u = Math.max(1, n - 1);
  let peak = 1;
  for (const point of points) peak = Math.max(peak, point.promptTokens);

  // Which categories actually appear, in ring order.
  const present = CONTEXT_COMPOSITION_KEYS.filter((key) =>
    points.some((point) => (point.parts[key] ?? 0) > 0),
  );

  // A running stack: each band sits on everything drawn beneath it.
  const baseline = new Array<number>(n).fill(0);
  const bands: RibbonBand[] = [];
  for (const key of present) {
    const upper = points.map((point, index) => baseline[index] + (point.parts[key] ?? 0));
    const coords: string[] = [];
    for (let index = 0; index < n; index += 1) {
      const x = n === 1 ? 0 : index;
      coords.push(`${x},${100 - (upper[index] / peak) * 100}`);
    }
    for (let index = n - 1; index >= 0; index -= 1) {
      const x = n === 1 ? 0 : index;
      coords.push(`${x},${100 - (baseline[index] / peak) * 100}`);
    }
    bands.push({ key, points: coords.join(" ") });
    for (let index = 0; index < n; index += 1) baseline[index] = upper[index];
  }
  // Biggest first: the reverse of the stack order draws large areas behind.
  return { bands: bands.reverse(), peak, u };
}

/** A timeline point's parts, biggest first, for the tooltip. */
function summarizeParts(parts: Record<ContextCompositionKey, number>): ContextCompositionPart[] {
  const total = CONTEXT_COMPOSITION_KEYS.reduce((sum, key) => sum + (parts[key] ?? 0), 0);
  if (total <= 0) return [];
  return CONTEXT_COMPOSITION_KEYS
    .filter((key) => (parts[key] ?? 0) > 0)
    .map((key) => ({ key, tokens: parts[key], ratio: parts[key] / total }))
    .sort((a, b) => b.tokens - a.tokens);
}

function Row({ label, value, mono, color }: { label: string; value: number | null; mono?: boolean; color?: string }) {
  return (
    <li className={css.row}>
      {color ? <span className={css.swatch} style={{ background: color }} aria-hidden="true" /> : null}
      <span className={mono ? css.rowLabelMono : css.rowLabel}>{label}</span>
      {value === null ? null : <span className={css.rowValue}>{formatCompactCount(value)}</span>}
    </li>
  );
}

/**
 * A legend row: a hue, a label, the amount and the share. Hovering one dims
 * every other row, the ring and the bars, so the eye can follow one category
 * (dsh's hover behaviour).
 */
function LegendRow({ partKey, color, label, ratio, value, estimated, hovered, onHover }: {
  partKey: string;
  color: string;
  label: string;
  ratio: number;
  value?: string;
  estimated?: boolean;
  hovered?: string | null;
  onHover?: (key: string | null) => void;
}) {
  const dimmed = hovered != null && hovered !== partKey;
  return (
    <li
      className={css.legendRow}
      data-dimmed={dimmed ? "true" : undefined}
      onMouseEnter={() => onHover?.(partKey)}
      onMouseLeave={() => onHover?.(null)}
    >
      <span className={css.swatch} style={{ background: color }} aria-hidden="true" />
      <span className={css.legendLabel}>{label}</span>
      <span className={css.legendValue}>
        {estimated ? <span className={css.estimated}>≈</span> : null}
        {value}
      </span>
      <span className={css.legendShare}>{(ratio * 100).toFixed(1)}%</span>
    </li>
  );
}

/** dsh's wide stacked bar under the ring: the same shares, as one strip. */
function StackedBar({ parts, colors, hovered }: {
  parts: { key: string; ratio: number }[];
  colors?: Record<string, string>;
  hovered: string | null;
}) {
  if (parts.length === 0) return null;
  return (
    <div className={css.stackedBar} role="img" aria-hidden="true">
      {parts.map((part) => (
        <span
          key={part.key}
          className={css.stackedPart}
          data-dimmed={hovered !== null && hovered !== part.key ? "true" : undefined}
          style={{ width: `${part.ratio * 100}%`, background: colors?.[part.key] ?? hueOf(part.key) }}
        />
      ))}
    </div>
  );
}

/** A composition hue by key, for callers that only carry the key as a string. */
function hueOf(key: string): string {
  return COMPOSITION_COLORS[key as ContextCompositionKey] ?? "var(--text-dim)";
}

function Dot() {
  return <span className={css.dot} aria-hidden="true">·</span>;
}

/** A donut of parts; `colors` overrides the composition hues for other rings. */
function Ring({ parts, center, centerSub, colors, compact, hovered }: {
  parts: { key: string; ratio: number; tokens: number }[];
  center: string;
  /** A caption under the center figure, as dsh's Timing donut has ("total"). */
  centerSub?: string;
  colors?: Record<string, string>;
  compact?: boolean;
  hovered?: string | null;
}) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className={`${css.ring}${compact ? ` ${css.ringCompact}` : ""}`}>
      <svg viewBox="0 0 88 88" aria-hidden="true">
        <circle cx="44" cy="44" r={radius} className={css.ringTrack} />
        {parts.map((part) => {
          const length = Math.max(0, part.ratio) * circumference;
          const dash = `${length} ${circumference - length}`;
          const element = (
            <circle
              key={part.key}
              cx="44"
              cy="44"
              r={radius}
              className={css.ringPart}
              data-dimmed={hovered != null && hovered !== part.key ? "true" : undefined}
              data-hovered={hovered === part.key ? "true" : undefined}
              stroke={colors?.[part.key] ?? hueOf(part.key)}
              strokeDasharray={dash}
              strokeDashoffset={-offset}
            />
          );
          offset += length;
          return element;
        })}
      </svg>
      <span className={css.ringCenter}>
        {center}
        {centerSub ? <span className={css.ringCenterSub}>{centerSub}</span> : null}
      </span>
    </div>
  );
}
