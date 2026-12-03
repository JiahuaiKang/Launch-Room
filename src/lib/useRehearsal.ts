"use client";
import { useCallback, useReducer, useRef } from "react";
import type { AgentEvent, LaunchPlan, RecordedEvent, StageId, TestId } from "./types";

export interface ToolCall {
  id: string;
  name: string;
  label: string;
  test?: TestId;
  status: "running" | "ok" | "error";
  summary?: string;
  progress?: number;
  progressMsg?: string;
  ms?: number;
  startedAt: number;
}

export type FeedItem = { kind: "thought"; text: string; at: number } | { kind: "tool"; id: string; at: number };

export interface State {
  status: "idle" | "running" | "done" | "error";
  mode: "live" | "replay";
  product: string;
  startedAt: number;
  stages: Partial<Record<StageId, "active" | "done" | "error">>;
  tools: Record<string, ToolCall>;
  feed: FeedItem[];
  plan?: LaunchPlan;
  deck?: LaunchPlan["deck"];
  error?: string;
  totalMs?: number;
  /** Real Flashpoint wall-clock time of the run (for replays: the original run). */
  runMs?: number;
  testSummaries: Partial<Record<TestId, string>>;
}

const initial: State = { status: "idle", mode: "replay", product: "", startedAt: 0, stages: {}, tools: {}, feed: [], testSummaries: {} };

type Action = { type: "reset" } | { type: "event"; e: AgentEvent; now: number };

function reducer(s: State, a: Action): State {
  if (a.type === "reset") return initial;
  const e = a.e;
  switch (e.type) {
    case "run":
      return { ...initial, status: "running", mode: e.mode, product: e.product, startedAt: a.now };
    case "stage":
      return { ...s, stages: { ...s.stages, [e.stage]: e.state } };
    case "thinking": {
      const last = s.feed[s.feed.length - 1];
      if (last?.kind === "thought") return { ...s, feed: [...s.feed.slice(0, -1), { ...last, text: last.text + e.text }] };
      return { ...s, feed: [...s.feed, { kind: "thought", text: e.text, at: a.now }] };
    }
    case "text":
      return s;
    case "tool_start":
      return {
        ...s,
        tools: { ...s.tools, [e.id]: { id: e.id, name: e.name, label: e.label, test: e.test, status: "running", startedAt: a.now } },
        feed: [...s.feed, { kind: "tool", id: e.id, at: a.now }],
      };
    case "tool_progress": {
      const t = s.tools[e.id];
      if (!t) return s;
      return { ...s, tools: { ...s.tools, [e.id]: { ...t, progress: e.progress, progressMsg: e.message } } };
    }
    case "tool_end": {
      const t = s.tools[e.id];
      if (!t) return s;
      const testSummaries = t.test && e.ok ? { ...s.testSummaries, [t.test]: e.summary } : s.testSummaries;
      return { ...s, testSummaries, tools: { ...s.tools, [e.id]: { ...t, status: e.ok ? "ok" : "error", summary: e.summary, ms: e.ms, progress: 1 } } };
    }
    case "plan":
      return { ...s, plan: e.plan, deck: e.plan.deck ?? s.deck };
    case "deck":
      return { ...s, deck: e.deck };
    case "error":
      return { ...s, status: "error", error: e.message };
    case "done":
      return { ...s, status: s.status === "error" ? "error" : "done", totalMs: a.now - s.startedAt, runMs: e.ms };
  }
  return s;
}

const recordings = new Map<string, Promise<{ events: RecordedEvent[] }>>();
/** Fetch a recording once and keep it in memory, so Replay still works if the network drops. */
export function loadRecording(url: string) {
  if (!recordings.has(url)) recordings.set(url, fetch(url).then((r) => r.json()));
  return recordings.get(url)!;
}

export function useRehearsal() {
  const [state, dispatch] = useReducer(reducer, initial);
  const cancel = useRef<() => void>(() => {});
  // Every event of the last live run with its time offset, so a real run can be saved as a replay.
  const recording = useRef<{ recordedAt: string; product: string; events: RecordedEvent[] } | null>(null);

  const push = useCallback((e: AgentEvent) => dispatch({ type: "event", e, now: Date.now() }), []);
  const pushEvent = push;

  const replay = useCallback(
    async (url: string, speed: number) => {
      cancel.current();
      dispatch({ type: "reset" });
      const rec = await loadRecording(url);
      let stopped = false;
      const timers: ReturnType<typeof setTimeout>[] = [];
      cancel.current = () => {
        stopped = true;
        timers.forEach(clearTimeout);
      };
      for (const { t, e } of rec.events) {
        timers.push(
          setTimeout(() => {
            if (!stopped) push(e.type === "done" ? { ...e } : e);
          }, t / speed),
        );
      }
    },
    [push],
  );

  const live = useCallback(
    async (product: string, passcode?: string) => {
      cancel.current();
      dispatch({ type: "reset" });
      const ctrl = new AbortController();
      cancel.current = () => ctrl.abort();
      const t0 = Date.now();
      const rec = { recordedAt: new Date(t0).toISOString(), product, events: [] as RecordedEvent[] };
      recording.current = rec;
      const push = (e: AgentEvent) => {
        rec.events.push({ t: Date.now() - t0, e });
        pushEvent(e);
      };
      try {
        const res = await fetch("/api/rehearse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ product, passcode }),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) {
          const j = await res.json().catch(() => ({}));
          push({ type: "run", mode: "live", product, startedAt: Date.now() });
          push({ type: "error", message: j.error ?? `Request failed (${res.status})` });
          return;
        }
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        let finished = false;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, i).trim();
            buf = buf.slice(i + 1);
            if (line) {
              const e = JSON.parse(line) as AgentEvent;
              if (e.type === "done" || e.type === "error") finished = true;
              push(e);
            }
          }
        }
        if (!finished) push({ type: "error", message: "The server stopped before the rehearsal finished (time limit). Results so far are shown; switch to Replay for the full run." });
      } catch (err) {
        if (ctrl.signal.aborted) return;
        // A dropped stream surfaces as a bare TypeError ("network error"); say what it almost always means.
        const dropped = err instanceof TypeError;
        push({
          type: "error",
          message: dropped
            ? "The connection dropped before the rehearsal finished, usually the server's 5-minute limit. Results so far are shown; switch to Replay for the full run."
            : err instanceof Error
              ? err.message
              : String(err),
        });
      }
    },
    [pushEvent],
  );

  const stop = useCallback(() => {
    cancel.current();
    dispatch({ type: "reset" });
  }, []);

  /** Download the last live run as a replay file (public/replays/<name>.json format). */
  const saveRecording = useCallback(() => {
    const rec = recording.current;
    if (!rec || rec.events.length === 0) return;
    const blob = new Blob([JSON.stringify(rec)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `launch-room-run-${rec.recordedAt.slice(0, 19).replace(/[:T]/g, "-")}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5_000);
  }, []);

  return { state, replay, live, stop, saveRecording };
}
