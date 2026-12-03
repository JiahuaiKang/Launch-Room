"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { HeadlineBoard, IntentBars, PriceLadder } from "@/components/Charts";
import { loadRecording, useRehearsal, type State, type ToolCall } from "@/lib/useRehearsal";
import type { StageId, TestId } from "@/lib/types";

/** Live-run sample: a scenario based on a public Bain & Company case study (cited in the UI, not Bain's work). */
const CASE_SAMPLE = `Reserve by FrozenTreatCo — an established mass-market frozen-treat maker repositions into high-end ice cream. Reserve is a dense, slow-churned, small-batch line with real-ingredient flavors in 14oz pints, sold in US grocery freezers next to the brand's discount multipacks, backed by a bigger ad budget instead of trade promotions.`;
const CASE_SOURCE = {
  title: "A sweet new branding strategy",
  url: "https://www.bain.com/client-results/sweet-new-branding-strategy/",
};

/** The recorded run Replay plays. Swap these three lines to change the replay. */
const REPLAY = {
  url: "/replays/nightcap.json",
  deck: "/replays/nightcap-launch-plan.pptx",
  caseBased: false,
  product: `Nightcap — a sparkling non-alcoholic wind-down drink. Magnesium glycinate, L-theanine and tart cherry in a 12oz can, built to replace the evening glass of wine so you relax and sleep better. Launching in the US, sold in 4-packs.`,
};

const STAGES: { id: StageId; label: string }[] = [
  { id: "brief", label: "Brief" },
  { id: "audience", label: "Census" },
  { id: "survey", label: "Survey" },
  { id: "panel", label: "Personas" },
  { id: "market", label: "Market" },
  { id: "price", label: "Price" },
  { id: "message", label: "Message" },
  { id: "report", label: "Launch plan" },
];

export default function Home() {
  const { state, replay, live, stop, saveRecording } = useRehearsal();
  const [product, setProduct] = useState(REPLAY.product);
  const [mode, setMode] = useState<"replay" | "live">("replay");
  const [speed, setSpeed] = useState(4);
  const [status, setStatus] = useState<{ flashpoint: boolean; anthropic: boolean; passcode: boolean; pasteBack: boolean } | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [pasted, setPasted] = useState("");
  const [fpError, setFpError] = useState<string | null>(null);
  const [passcode, setPasscode] = useState("");

  useEffect(() => {
    loadRecording(REPLAY.url).catch(() => {});
    fetch(REPLAY.deck).catch(() => {});
    const q = new URLSearchParams(window.location.search);
    const err = q.get("flashpoint_error");
    const justConnected = q.has("flashpoint");
    if (err || justConnected) window.history.replaceState(null, "", "/");
    fetch("/api/rehearse")
      .then((r) => r.json())
      .then((j) => {
        setStatus({ flashpoint: Boolean(j.flashpoint), anthropic: Boolean(j.anthropic), passcode: Boolean(j.passcode), pasteBack: Boolean(j.pasteBack) });
        if (err) setFpError(err);
        if (j.live || justConnected || err) {
          setMode("live");
          setProduct(CASE_SAMPLE);
        }
      })
      .catch(() => setStatus({ flashpoint: false, anthropic: false, passcode: false, pasteBack: false }));
  }, []);

  const disconnect = () =>
    fetch("/api/flashpoint/disconnect", { method: "POST" }).then(() => setStatus((s) => (s ? { ...s, flashpoint: false } : s)));
  const liveReady = Boolean(status?.flashpoint && status?.anthropic);

  const beginConnect = async () => {
    setFpError(null);
    const tab = window.open("", "_blank");
    const j = await fetch("/api/flashpoint/connect?json=1").then((r) => r.json()).catch(() => ({ error: "Couldn't reach Launch Room." }));
    if (j.url) {
      if (tab) tab.location.href = j.url;
      else window.location.href = j.url;
      setSigningIn(true);
    } else {
      tab?.close();
      setFpError(j.error ?? "Couldn't start Flashpoint sign-in.");
    }
  };
  const finishConnect = async () => {
    setFpError(null);
    const r = await fetch("/api/flashpoint/finish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: pasted }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      setSigningIn(false);
      setPasted("");
      setStatus((s) => (s ? { ...s, flashpoint: true } : s));
    } else setFpError(j.error ?? "Sign-in failed. Try Connect again.");
  };

  const running = state.status === "running";
  const start = () => (mode === "live" ? live(product, passcode || undefined) : replay(REPLAY.url, speed));

  return (
    <main className="mx-auto max-w-[1400px] px-5 pb-16 pt-6">
      <header className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-accent/15 ring-1 ring-accent/40">
            <svg viewBox="0 0 24 24" className="h-5 w-5 text-accent" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 19c2-6 6-12 14-14-2 8-8 12-14 14z" />
              <path d="M9 15l-3 3" />
            </svg>
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Launch Room</h1>
            <p className="text-xs text-ink-2">Rehearse your launch before it happens</p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-ink-2">
          <span className="rounded-full border border-line px-2 py-1">Jay agent</span>
          <span className="rounded-full border border-line px-2 py-1">Flashpoint MCP</span>
          <span className="rounded-full border border-line px-2 py-1">AI-persona panels</span>
        </div>
      </header>

      <section className="mb-5 grid gap-4 lg:grid-cols-[1fr_auto]">
        <div className="rounded-2xl border border-line bg-panel p-4">
          <label htmlFor="product" className="mb-2 block text-[11px] font-medium uppercase tracking-wider text-ink-2">
            What are you launching?
          </label>
          <textarea
            id="product"
            value={product}
            onChange={(e) => setProduct(e.target.value)}
            disabled={running || mode === "replay"}
            rows={3}
            className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-ink outline-none placeholder:text-ink-2 disabled:opacity-80"
            placeholder="Describe the product, who it's for, where it launches…"
          />
          {mode === "replay" && <p className="mt-1 text-[11px] text-ink-2">Replay plays back a real recorded Flashpoint run for this sample product.</p>}
          {((mode === "replay" && REPLAY.caseBased) || (mode === "live" && product === CASE_SAMPLE)) && (
            <p className="mt-1 text-[11px] text-ink-2">
              Scenario based on Bain &amp; Company&apos;s public case study{" "}
              <a href={CASE_SOURCE.url} target="_blank" rel="noreferrer" className="underline hover:text-ink">
                &ldquo;{CASE_SOURCE.title}&rdquo;
              </a>
              . Not affiliated with Bain; the personas and results come from Flashpoint.
            </p>
          )}
        </div>
        <div className="flex min-w-[260px] flex-col justify-between gap-3 rounded-2xl border border-line bg-panel p-4">
          <div className="flex rounded-lg bg-white/5 p-0.5 text-xs" role="tablist">
            {(["live", "replay"] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                disabled={running}
                onClick={() => {
                  setMode(m);
                  setProduct(m === "replay" ? REPLAY.product : CASE_SAMPLE);
                }}
                className={`flex-1 rounded-md px-3 py-1.5 capitalize transition ${mode === m ? "bg-panel-2 text-ink shadow" : "text-ink-2 hover:text-ink"}`}
              >
                {m === "live" ? "Live run" : "Replay"}
              </button>
            ))}
          </div>
          {mode === "replay" ? (
            <div className="flex items-center justify-between text-xs text-ink-2">
              <span>Playback speed</span>
              <div className="flex gap-1">
                {[1, 4, 10].map((s) => (
                  <button key={s} onClick={() => setSpeed(s)} disabled={running} className={`rounded px-2 py-0.5 font-mono ${speed === s ? "bg-accent/20 text-accent" : "hover:text-ink"}`}>
                    {s}×
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-2 text-xs text-ink-2">
              {status && !status.anthropic ? (
                <span className="text-warn">Live mode isn&apos;t set up on this deployment; use Replay.</span>
              ) : status && !status.flashpoint ? (
                <>
                  {status.pasteBack ? (
                    <button
                      onClick={beginConnect}
                      className="block w-full rounded-md border border-accent/50 px-2 py-1.5 text-center font-medium text-accent hover:bg-accent/10"
                    >
                      {signingIn ? "Open Flashpoint sign-in again" : "Connect Flashpoint"}
                    </button>
                  ) : (
                    <a
                      href="/api/flashpoint/connect"
                      className="block rounded-md border border-accent/50 px-2 py-1.5 text-center font-medium text-accent hover:bg-accent/10"
                    >
                      Connect Flashpoint
                    </a>
                  )}
                  {signingIn ? (
                    <div className="space-y-1.5">
                      <p className="max-w-[260px] text-[11px]">
                        Sign in on the new tab. It ends on a page that won&apos;t load (127.0.0.1). Copy that tab&apos;s whole address and paste it here.
                      </p>
                      <div className="flex gap-1">
                        <input
                          value={pasted}
                          onChange={(e) => setPasted(e.target.value)}
                          placeholder="http://127.0.0.1:8976/callback?code=…"
                          className="min-w-0 flex-1 rounded-md border border-line bg-transparent px-2 py-1.5 text-ink outline-none focus:border-accent"
                        />
                        <button onClick={finishConnect} disabled={!pasted} className="rounded-md bg-accent px-2 text-white disabled:opacity-40">
                          Finish
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px]">Sign in with your Flashpoint account. Runs use AI personas only.</p>
                  )}
                  {fpError && <p className="max-w-[260px] text-[11px] text-warn">{fpError}</p>}
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <span className="whitespace-nowrap text-good">● Flashpoint connected</span>
                    <button onClick={disconnect} disabled={running} className="hover:text-ink">
                      Disconnect
                    </button>
                  </div>
                  {status?.passcode && (
                    <input
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder="Demo passcode"
                      className="w-full rounded-md border border-line bg-transparent px-2 py-1.5 text-ink outline-none focus:border-accent"
                    />
                  )}
                </>
              )}
            </div>
          )}
          <button
            onClick={running ? stop : start}
            disabled={!running && mode === "live" && !liveReady}
            className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition ${running ? "bg-white/10 text-ink hover:bg-white/15" : "bg-accent text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"}`}
          >
            {running ? "Stop" : state.status === "idle" ? "Rehearse launch" : "Run again"}
          </button>
          {state.mode === "live" && !running && (state.status === "done" || state.status === "error") && (
            <button onClick={saveRecording} className="text-[11px] text-ink-2 underline hover:text-ink">
              Save this run as a replay
            </button>
          )}
        </div>
      </section>

      <StageRail state={state} />

      <section className="mt-5 grid gap-5 xl:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <ScoreBanner state={state} />
          <div className="grid gap-5 lg:grid-cols-3">
            <TestCard state={state} test="market" title="Market" question="Which segment wants it most?">
              {state.plan && <IntentBars plan={state.plan} />}
            </TestCard>
            <TestCard state={state} test="price" title="Price" question="What will each segment pay?">
              {state.plan && <PriceLadder plan={state.plan} />}
            </TestCard>
            <TestCard state={state} test="message" title="Message" question="Which headline wins, and where?">
              {state.plan && <HeadlineBoard plan={state.plan} />}
            </TestCard>
          </div>
          <PlanPanel state={state} />
        </div>
        <AgentFeed state={state} />
      </section>
    </main>
  );
}

function useElapsed(state: State) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (state.status !== "running") return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [state.status]);
  if (!state.startedAt) return 0;
  if (state.status !== "running") return state.totalMs ?? 0;
  return Math.max(0, now - state.startedAt);
}

function StageRail({ state }: { state: State }) {
  const elapsed = useElapsed(state);
  return (
    <div className="flex items-center gap-2 overflow-x-auto rounded-2xl border border-line bg-panel px-4 py-3">
      {STAGES.map((s, i) => {
        const st = state.stages[s.id];
        return (
          <div key={s.id} className="flex items-center gap-2">
            <div className="flex items-center gap-2 whitespace-nowrap">
              <span
                className={`grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold ${
                  st === "done" ? "bg-good text-black" : st === "active" ? "pulse bg-accent text-white" : st === "error" ? "bg-bad text-black" : "bg-white/10 text-ink-2"
                }`}
              >
                {st === "done" ? "✓" : i + 1}
              </span>
              <span className={`text-xs ${st ? "text-ink" : "text-ink-2"}`}>{s.label}</span>
            </div>
            {i < STAGES.length - 1 && <span className={`h-px w-6 ${st === "done" ? "bg-good/60" : "bg-white/10"}`} />}
          </div>
        );
      })}
      <div className="ml-auto pl-4 font-mono text-xs tabular-nums text-ink-2">
        {state.status !== "idle" && (
          <>
            {state.mode === "replay" && <span className="mr-2 rounded bg-white/5 px-1.5 py-0.5">REPLAY</span>}
            {fmt(elapsed)}
          </>
        )}
      </div>
    </div>
  );
}

function ScoreBanner({ state }: { state: State }) {
  const target = state.plan?.reactionScore ?? 0;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let v = 0;
    const t = setInterval(() => {
      if (!target) {
        setShown(0);
        return clearInterval(t);
      }
      v = Math.min(target, v + Math.max(1, Math.round(target / 30)));
      setShown(v);
      if (v >= target) clearInterval(t);
    }, 30);
    return () => clearInterval(t);
  }, [target]);
  const R = 46;
  const C = 2 * Math.PI * R;
  const band = target >= 65 ? { label: "Strong launch", c: "var(--color-good)" } : target >= 45 ? { label: "Launch, with focus", c: "var(--color-accent)" } : { label: "Rework before launch", c: "var(--color-warn)" };
  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-line bg-panel p-5 md:flex-row md:items-center">
      <div className="relative h-[120px] w-[120px] shrink-0" title="Launch Reaction Score = 0.4 × overall intent + 0.4 × beachhead intent + 0.2 × winning-message share in the beachhead">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          <circle cx="60" cy="60" r={R} fill="none" stroke="rgb(255 255 255 / 0.07)" strokeWidth="10" />
          <circle cx="60" cy="60" r={R} fill="none" stroke={state.plan ? band.c : "transparent"} strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - shown / 100)} style={{ transition: "stroke-dashoffset .1s linear" }} />
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="font-mono text-3xl font-semibold tabular-nums">{state.plan ? shown : "—"}</div>
            <div className="text-[10px] uppercase tracking-wider text-ink-2">of 100</div>
          </div>
        </div>
      </div>
      <div className="flex-1">
        <div className="text-[11px] font-medium uppercase tracking-wider text-ink-2">Predicted launch reaction</div>
        {state.plan ? (
          <div className="rise">
            <div className="mt-1 text-sm font-semibold" style={{ color: band.c }}>
              {band.label}
            </div>
            <p className="mt-1 text-lg leading-snug text-ink">{state.plan.verdict}</p>
          </div>
        ) : state.status === "error" ? (
          <p className="mt-2 text-sm text-bad">{state.error}</p>
        ) : (
          <p className="mt-2 text-sm text-ink-2">
            {state.status === "running" ? "The agent is running three tests on an AI-persona panel. The score lands when all three report back." : "Describe a product and rehearse its launch. The agent builds a census-grounded persona panel in Flashpoint and runs a market, price and message test."}
          </p>
        )}
      </div>
    </div>
  );
}

function TestCard({ state, test, title, question, children }: { state: State; test: TestId; title: string; question: string; children?: React.ReactNode }) {
  const st = state.stages[test];
  const tool = Object.values(state.tools).find((t) => t.test === test);
  const waiting = state.status === "running" && !st;
  return (
    <div className={`flex min-h-[320px] flex-col rounded-2xl border bg-panel p-4 transition ${st === "active" ? "border-accent/50" : "border-line"}`}>
      <div className="mb-3 flex items-start justify-between">
        <div>
          <div className="text-[11px] font-medium uppercase tracking-wider text-ink-2">{title} test</div>
          <div className="text-sm text-ink">{question}</div>
        </div>
        <StatusDot st={st} waiting={waiting} />
      </div>
      <div className="flex-1">
        {children ? (
          children
        ) : st === "active" ? (
          <div className="space-y-2.5">
            {[80, 60, 45, 30].map((w) => (
              <div key={w} className="shimmer h-3 rounded" style={{ width: `${w}%` }} />
            ))}
            <p className="pt-2 text-xs text-ink-2">{tool?.label}…</p>
          </div>
        ) : st === "done" && state.testSummaries[test] ? (
          <p className="rise text-sm leading-relaxed text-ink">{state.testSummaries[test]}</p>
        ) : (
          <p className="text-xs text-ink-2">{waiting ? "Queued: runs once the personas finish the survey." : "Not started."}</p>
        )}
      </div>
    </div>
  );
}

function StatusDot({ st, waiting }: { st?: string; waiting?: boolean }) {
  if (st === "done") return <span className="whitespace-nowrap rounded-full bg-good/15 px-2 py-0.5 text-[10px] font-semibold text-good">✓ Done</span>;
  if (st === "active") return <span className="whitespace-nowrap rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-semibold text-accent">● Running</span>;
  if (waiting) return <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-ink-2">Queued</span>;
  return null;
}

function PlanPanel({ state }: { state: State }) {
  const p = state.plan;
  const deckHref = useMemo(() => {
    const d = state.deck;
    if (!d) return null;
    if (d.url) return d.url;
    if (d.base64) return `data:application/vnd.openxmlformats-officedocument.presentationml.presentation;base64,${d.base64}`;
    return null;
  }, [state.deck]);
  if (!p) return null;
  return (
    <div className="rise grid gap-5 lg:grid-cols-[1.3fr_1fr]">
      <div className="rounded-2xl border border-line bg-panel p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="text-[11px] font-medium uppercase tracking-wider text-ink-2">Launch plan</div>
          {deckHref ? (
            <a href={deckHref} download={state.deck?.filename} target="_blank" rel="noreferrer" className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:brightness-110">
              Download deck (.pptx)
            </a>
          ) : (
            <span className="text-xs text-ink-2">{state.status === "running" ? "Deck generating…" : "Deck in Flashpoint library"}</span>
          )}
        </div>
        <ol className="space-y-3">
          {p.plan.map((s, i) => (
            <li key={s.title} className="rise flex gap-3" style={{ animationDelay: `${i * 90}ms` }}>
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/5 font-mono text-xs text-ink-2">{i + 1}</span>
              <div>
                <div className="text-sm font-medium text-ink">{s.title}</div>
                <div className="text-sm text-ink-2">{s.detail}</div>
              </div>
            </li>
          ))}
        </ol>
      </div>
      <div className="rounded-2xl border border-line bg-panel p-5">
        <div className="mb-3 text-[11px] font-medium uppercase tracking-wider text-ink-2">What would stop them</div>
        <div className="space-y-4">
          {p.barriers.map((b) => (
            <div key={b.theme}>
              <div className="flex justify-between text-sm">
                <span className="text-ink">{b.theme}</span>
                <span className="font-mono tabular-nums text-ink-2">{b.share}%</span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-white/5">
                <div className="grow h-1.5 rounded-r-[4px] bg-warn/80" style={{ width: `${b.share}%` }} />
              </div>
              <p className="mt-1.5 text-xs italic text-ink-2">“{b.quote}”</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function AgentFeed({ state }: { state: State }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: "smooth" });
  }, [state.feed]);
  return (
    <aside className="flex h-[calc(100vh-120px)] min-h-[520px] flex-col rounded-2xl border border-line bg-panel xl:sticky xl:top-5">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="text-[11px] font-medium uppercase tracking-wider text-ink-2">Agent log</div>
        <div className="text-[11px] text-ink-2">{Object.keys(state.tools).length} Flashpoint calls</div>
      </div>
      <div ref={ref} className="flex-1 space-y-2 overflow-y-auto p-3">
        {state.feed.length === 0 && <p className="p-2 text-xs text-ink-2">Every tool call and the agent&apos;s reasoning stream here, live.</p>}
        {state.feed.map((f, i) =>
          f.kind === "thought" ? (
            <div key={i} className="rise rounded-lg bg-white/[0.03] px-3 py-2 text-xs italic leading-relaxed text-ink-2">
              {f.text}
            </div>
          ) : (
            <ToolRow key={f.id} t={state.tools[f.id]} />
          ),
        )}
        {state.status === "done" && (
          <div className="rise rounded-lg border border-good/30 bg-good/10 px-3 py-2 text-xs text-good">Rehearsal complete{state.runMs ? ` · ${fmt(state.runMs)} of real Flashpoint time` : ""}.</div>
        )}
      </div>
    </aside>
  );
}

const TOOL_NAMES: Record<string, string> = {
  research_audience: "demographics",
  build_survey: "tool_survey",
  create_persona_panel: "panel.create",
  run_panel: "panel.run",
  analyze_test: "tool_survey · analytics",
  build_deck: "presentation",
  submit_launch_plan: "launch plan",
};

function ToolRow({ t }: { t?: ToolCall }) {
  if (!t) return null;
  return (
    <div className={`rise rounded-lg border px-3 py-2 ${t.status === "error" ? "border-bad/40" : "border-line"} bg-panel-2`}>
      <div className="flex items-center gap-2">
        {t.status === "running" ? (
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-accent border-t-transparent" />
        ) : t.status === "ok" ? (
          <span className="text-xs text-good">✓</span>
        ) : (
          <span className="text-xs text-bad">✕</span>
        )}
        <span className="flex-1 text-xs font-medium text-ink">{t.label}</span>
        {t.ms != null && <span className="font-mono text-[10px] tabular-nums text-ink-2">{(t.ms / 1000).toFixed(1)}s</span>}
      </div>
      <div className="mt-0.5 pl-5 font-mono text-[10px] text-accent/80">{TOOL_NAMES[t.name] ?? t.name}</div>
      {t.status === "running" && t.progress != null && (
        <div className="ml-5 mt-1.5 h-1 rounded-full bg-white/5">
          <div className="grow h-1 rounded-full bg-accent" style={{ width: `${Math.round(t.progress * 100)}%` }} />
        </div>
      )}
      {t.status === "running" && t.progressMsg && <div className="mt-1 pl-5 text-[11px] text-ink-2">{t.progressMsg}</div>}
      {t.summary && <div className="mt-1 pl-5 text-[11px] leading-snug text-ink-2">{t.summary}</div>}
    </div>
  );
}

function fmt(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
