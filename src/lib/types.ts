export type TestId = "market" | "price" | "message";
export type StageId = "brief" | "audience" | "survey" | "panel" | TestId | "report";

export interface SegmentResult {
  name: string;
  n: number;
  /** % answering top-2-box purchase intent (0-100) */
  intentTop2: number;
  /** Van Westendorp medians, USD */
  wtp: { tooCheap: number; bargain: number; expensive: number; tooExpensive: number };
  winningHeadline: string; // headline id, e.g. "A"
  winningHeadlineShare: number; // 0-100
}

export interface Headline {
  id: string;
  text: string;
  overallShare: number; // 0-100
}

export interface Barrier {
  theme: string;
  share: number; // 0-100
  quote: string;
}

export interface LaunchPlan {
  product: string;
  verdict: string;
  overallIntentTop2: number;
  beachheadSegment: string;
  segments: SegmentResult[];
  headlines: Headline[];
  price: { acceptableLow: number; optimal: number; acceptableHigh: number; recommended: number; unit: string };
  barriers: Barrier[];
  plan: { title: string; detail: string }[];
  reactionScore?: number;
  deck?: { url?: string; base64?: string; filename: string };
}

export type AgentEvent =
  | { type: "run"; mode: "live" | "replay"; product: string; startedAt: number }
  | { type: "stage"; stage: StageId; state: "active" | "done" | "error"; note?: string }
  | { type: "thinking"; text: string }
  | { type: "text"; text: string }
  | { type: "tool_start"; id: string; name: string; label: string; test?: TestId; input: unknown }
  | { type: "tool_progress"; id: string; message: string; progress?: number }
  | { type: "tool_end"; id: string; ok: boolean; summary: string; ms: number }
  | { type: "plan"; plan: LaunchPlan }
  | { type: "deck"; deck: NonNullable<LaunchPlan["deck"]> }
  | { type: "error"; message: string }
  | { type: "done"; ms: number };

/** Timestamped event as stored in a recording. */
export interface RecordedEvent {
  t: number; // ms since run start
  e: AgentEvent;
}

export function reactionScore(p: Pick<LaunchPlan, "overallIntentTop2" | "segments" | "beachheadSegment">): number {
  const beach = p.segments.find((s) => s.name === p.beachheadSegment) ?? p.segments[0];
  if (!beach) return Math.round(p.overallIntentTop2);
  // Weighted: how much the whole market wants it, how hot the beachhead is,
  // and how clearly one message wins there.
  const score = 0.4 * p.overallIntentTop2 + 0.4 * beach.intentTop2 + 0.2 * beach.winningHeadlineShare;
  return Math.max(0, Math.min(100, Math.round(score)));
}
