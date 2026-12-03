"use client";
import type { LaunchPlan } from "@/lib/types";

export const HEADLINE_COLORS: Record<string, string> = { A: "var(--color-s1)", B: "var(--color-s2)", C: "var(--color-s3)", D: "var(--color-s4)" };

/** Market test: purchase intent (top-2-box) per segment, beachhead highlighted. */
export function IntentBars({ plan }: { plan: LaunchPlan }) {
  const rows = [...plan.segments].sort((a, b) => b.intentTop2 - a.intentTop2);
  return (
    <div className="space-y-2.5" role="table" aria-label="Purchase intent by segment">
      {rows.map((s, i) => {
        const beach = s.name === plan.beachheadSegment;
        return (
          <div key={s.name} role="row" className="rise" style={{ animationDelay: `${i * 80}ms` }} title={`${s.name}: ${s.intentTop2}% would buy (n=${s.n})`}>
            <div className="flex justify-between text-xs mb-1">
              <span className={beach ? "text-ink font-medium" : "text-ink-2"}>
                {s.name}
                {beach && <span className="ml-2 rounded-full bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">Beachhead</span>}
              </span>
              <span className="font-mono tabular-nums text-ink">{Math.round(s.intentTop2)}%</span>
            </div>
            <div className="h-2 rounded-full bg-white/5">
              <div className="grow h-2 rounded-r-[4px] rounded-l-sm" style={{ width: `${s.intentTop2}%`, background: beach ? "var(--color-accent)" : "rgb(255 255 255 / 0.28)" }} />
            </div>
          </div>
        );
      })}
      <p className="pt-1 text-[11px] text-ink-2">
        Share answering “probably” or “definitely would buy”. Overall: <span className="text-ink font-mono">{plan.overallIntentTop2}%</span>
      </p>
    </div>
  );
}

/** Price test: Van Westendorp ladder per segment on one shared $ axis. */
export function PriceLadder({ plan }: { plan: LaunchPlan }) {
  const all = plan.segments.flatMap((s) => [s.wtp.tooCheap, s.wtp.tooExpensive]);
  const lo = Math.floor(Math.min(...all, plan.price.acceptableLow) - 1);
  const hi = Math.ceil(Math.max(...all, plan.price.acceptableHigh) + 1);
  const x = (v: number) => ((v - lo) / (hi - lo)) * 100;
  const ticks = Array.from({ length: 5 }, (_, i) => Math.round(lo + ((hi - lo) * i) / 4));
  return (
    <div>
      <div className="relative space-y-3">
        {plan.segments.map((s, i) => (
          <div
            key={s.name}
            className="rise"
            style={{ animationDelay: `${i * 80}ms` }}
            title={`${s.name}: too cheap $${s.wtp.tooCheap} · bargain $${s.wtp.bargain} · getting expensive $${s.wtp.expensive} · too expensive $${s.wtp.tooExpensive}`}
          >
            <div className="mb-1 text-xs text-ink-2">{s.name}</div>
            <div className="relative h-3">
              <div className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-white/25" style={{ left: `${x(s.wtp.tooCheap)}%`, width: `${x(s.wtp.tooExpensive) - x(s.wtp.tooCheap)}%` }} />
              <div className="grow absolute top-0 h-3 rounded-[4px] bg-accent/70" style={{ left: `${x(s.wtp.bargain)}%`, width: `${x(s.wtp.expensive) - x(s.wtp.bargain)}%` }} />
              <div className="absolute -top-1 h-5 border-l-2 border-dashed border-good" style={{ left: `${x(plan.price.recommended)}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="relative mt-2 h-4 text-[10px] font-mono text-ink-2">
        {ticks.map((t) => (
          <span key={t} className="absolute -translate-x-1/2" style={{ left: `${x(t)}%` }}>
            ${t}
          </span>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-ink-2">
        <span className="inline-block h-2 w-3 rounded-sm bg-accent/70 align-middle" /> bargain → getting expensive{" "}
        <span className="ml-2 inline-block h-0.5 w-3 bg-white/40 align-middle" /> too cheap → too expensive{" "}
        <span className="ml-2 inline-block h-3 border-l-2 border-dashed border-good align-middle" /> recommended ${plan.price.recommended} / {plan.price.unit}
      </p>
    </div>
  );
}

/** Message test: overall headline share + winner per segment. */
export function HeadlineBoard({ plan }: { plan: LaunchPlan }) {
  const rows = [...plan.headlines].sort((a, b) => b.overallShare - a.overallShare);
  return (
    <div className="space-y-3">
      {rows.map((h, i) => (
        <div key={h.id} className="rise" style={{ animationDelay: `${i * 80}ms` }} title={`Headline ${h.id}: ${h.overallShare}% overall`}>
          <div className="mb-1 flex items-start gap-2 text-xs">
            <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-[10px] font-bold text-black" style={{ background: HEADLINE_COLORS[h.id] }}>
              {h.id}
            </span>
            <span className="flex-1 text-ink">“{h.text}”</span>
            <span className="font-mono tabular-nums">{h.overallShare}%</span>
          </div>
          <div className="ml-6 h-1.5 rounded-full bg-white/5">
            <div className="grow h-1.5 rounded-r-[4px]" style={{ width: `${h.overallShare}%`, background: HEADLINE_COLORS[h.id] }} />
          </div>
        </div>
      ))}
      <div className="mt-3 grid grid-cols-1 gap-1.5 border-t border-line pt-3">
        <div className="text-[10px] uppercase tracking-wider text-ink-2">Winner by segment</div>
        {plan.segments.map((s) => (
          <div key={s.name} className="flex items-center justify-between text-xs">
            <span className="text-ink-2">{s.name}</span>
            <span className="flex items-center gap-1.5">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded text-[10px] font-bold text-black" style={{ background: HEADLINE_COLORS[s.winningHeadline] ?? "#999" }}>
                {s.winningHeadline}
              </span>
              <span className="font-mono tabular-nums">{s.winningHeadlineShare}%</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
