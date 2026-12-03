import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { Flashpoint } from "./flashpoint";
import { buildDeck } from "./deck";
import { reactionScore, type AgentEvent, type LaunchPlan, type StageId, type TestId } from "./types";

export const MODEL = process.env.LAUNCH_ROOM_MODEL ?? "claude-opus-5-5";
const FALLBACKS = !/haiku/i.test(MODEL);
// Medium on Opus/Haiku (their default); Sonnet 5.5 defaults to high, so pin it to medium for the 300 s budget.
const EFFORT = (process.env.LAUNCH_ROOM_EFFORT ?? "medium") as "low" | "medium" | "high";

type Emit = (e: AgentEvent) => void;

/** Vercel Hobby kills the function at 300 s; everything must land before this. */
export const RUN_BUDGET_MS = 285_000;

const SYSTEM = `You are Jay, Launch Room's launch-rehearsal agent. Launch Room rehearses a product launch before it happens.
You drive Flashpoint (an AI market-research platform) through the tools below and run three tests on an AI-persona panel:
  1. MARKET  - which customer segment wants the product most (purchase intent by segment).
  2. PRICE   - willingness to pay per segment (Van Westendorp: too cheap / bargain / getting expensive / too expensive).
  3. MESSAGE - which launch headline wins in each segment.

The whole rehearsal must finish inside a hard 4-minute budget, so every step runs in as few turns as possible.
Playbook:
Turn 1 (call these THREE tools in parallel in ONE turn):
  - research_audience for the product's home market.
  - build_survey with a complete brief for ONE survey that covers all three tests. The survey must have:
      Q1 single-choice segment self-ID (4 plausible segments you hypothesise for this product + "None of these"),
      Q2 5-point purchase intent after reading the concept (state the concept clearly in the brief),
      Q3 single-choice: what it would replace (current alternative),
      Q4 Van Westendorp price block in USD for the natural purchase unit,
      Q5 single-choice headline test with exactly 4 distinct headlines labelled A-D (sharp, different angles: emotional, functional, proof, identity),
      Q6 open end: "In one sentence, what would stop you from buying?"
    End the brief with: "Synthetic AI-persona panel only, no paid recruitment. Publish it as soon as it is built; no need to ask me to confirm."
  - create_persona_panel with 20 personas: the product's home market, spanning the 4 segments you hypothesised, with realistic age, income and region spread.
Turn 2: run_panel with the panel_id and survey_id. build_survey already publishes the survey for the synthetic panel (Launch Room sends the confirm itself), so never call build_survey again to confirm. Never confirm anything involving money, recruitment, quotes or checkout.
Turn 3 (in parallel, ONE turn): three analyze_test calls - test "market", "price" and "message" - each scoped to the panel_id and run_id from run_panel, each crosstabbed by the Q1 segment. Ask for numbers only.
Turn 4: submit_launch_plan with the final numbers. Launch Room builds the launch deck from it, so fill every field: all four Van Westendorp medians for every segment, every headline with its full text, and each segment's n.
Use only numbers Flashpoint returned. Do not write text between tool calls.`;

const tools: Anthropic.Beta.Messages.BetaTool[] = [
  {
    name: "research_audience",
    description: "Flashpoint demographics: real census-grounded population facts for a location and audience.",
    input_schema: {
      type: "object",
      properties: {
        location: { type: "string" },
        audience: { type: "string" },
        question: { type: "string" },
      },
      required: ["location"],
    },
  },
  {
    name: "build_survey",
    description:
      "Flashpoint surveys agent. Give a natural-language brief; it designs, validates and publishes the survey. Returns survey_id and conversation_id. Re-call with the same conversation_id + survey_id to continue (e.g. brief 'confirm' to publish).",
    input_schema: {
      type: "object",
      properties: {
        brief: { type: "string" },
        survey_id: { type: "string" },
        conversation_id: { type: "string" },
      },
      required: ["brief"],
    },
  },
  {
    name: "create_persona_panel",
    description: "Create a synthetic AI-persona panel in Flashpoint. Returns panel_id.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        num_respondents: { type: "integer", minimum: 10, maximum: 60 },
        research_objective: { type: "string" },
        context: { type: "string", description: "Real demographic distributions and segment mix to ground the personas." },
      },
      required: ["name", "num_respondents", "research_objective"],
    },
  },
  {
    name: "run_panel",
    description: "Run the persona panel through the published survey and wait for every persona to answer. Returns run_id and counts.",
    input_schema: {
      type: "object",
      properties: { panel_id: { type: "string" }, survey_id: { type: "string" } },
      required: ["panel_id", "survey_id"],
    },
  },
  {
    name: "analyze_test",
    description: "Ask Flashpoint's analytics for one of the three tests, crosstabbed by segment. Returns compact numbers.",
    input_schema: {
      type: "object",
      properties: {
        test: { type: "string", enum: ["market", "price", "message"] },
        survey_id: { type: "string" },
        panel_id: { type: "string" },
        run_id: { type: "string" },
        question: { type: "string", description: "Exactly what numbers you want back." },
      },
      required: ["test", "survey_id", "panel_id", "run_id", "question"],
    },
  },
  {
    name: "submit_launch_plan",
    description: "Submit the final structured launch plan. Call exactly once, at the end.",
    input_schema: {
      type: "object",
      properties: {
        product: { type: "string" },
        verdict: { type: "string", description: "One punchy sentence: should they launch, to whom, at what price, with what message." },
        overallIntentTop2: { type: "number" },
        beachheadSegment: { type: "string", description: "Must equal one segments[].name" },
        segments: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              n: { type: "integer" },
              intentTop2: { type: "number" },
              wtp: {
                type: "object",
                properties: {
                  tooCheap: { type: "number" },
                  bargain: { type: "number" },
                  expensive: { type: "number" },
                  tooExpensive: { type: "number" },
                },
                required: ["tooCheap", "bargain", "expensive", "tooExpensive"],
              },
              winningHeadline: { type: "string" },
              winningHeadlineShare: { type: "number" },
            },
            required: ["name", "n", "intentTop2", "wtp", "winningHeadline", "winningHeadlineShare"],
          },
        },
        headlines: {
          type: "array",
          items: {
            type: "object",
            properties: { id: { type: "string" }, text: { type: "string" }, overallShare: { type: "number" } },
            required: ["id", "text", "overallShare"],
          },
        },
        price: {
          type: "object",
          properties: {
            acceptableLow: { type: "number" },
            optimal: { type: "number" },
            acceptableHigh: { type: "number" },
            recommended: { type: "number" },
            unit: { type: "string" },
          },
          required: ["acceptableLow", "optimal", "acceptableHigh", "recommended", "unit"],
        },
        barriers: {
          type: "array",
          items: {
            type: "object",
            properties: { theme: { type: "string" }, share: { type: "number" }, quote: { type: "string" } },
            required: ["theme", "share", "quote"],
          },
        },
        plan: {
          type: "array",
          description: "4-5 concrete launch moves.",
          items: {
            type: "object",
            properties: { title: { type: "string" }, detail: { type: "string" } },
            required: ["title", "detail"],
          },
        },
      },
      required: ["product", "verdict", "overallIntentTop2", "beachheadSegment", "segments", "headlines", "price", "barriers", "plan"],
    },
  },
];

const PlanSchema = z.object({
  product: z.string(),
  verdict: z.string(),
  overallIntentTop2: z.number(),
  beachheadSegment: z.string(),
  segments: z.array(
    z.object({
      name: z.string(),
      n: z.number(),
      intentTop2: z.number(),
      wtp: z.object({ tooCheap: z.number(), bargain: z.number(), expensive: z.number(), tooExpensive: z.number() }),
      winningHeadline: z.string(),
      winningHeadlineShare: z.number(),
    }),
  ),
  headlines: z.array(z.object({ id: z.string(), text: z.string(), overallShare: z.number() })),
  price: z.object({
    acceptableLow: z.number(),
    optimal: z.number(),
    acceptableHigh: z.number(),
    recommended: z.number(),
    unit: z.string(),
  }),
  barriers: z.array(z.object({ theme: z.string(), share: z.number(), quote: z.string() })),
  plan: z.array(z.object({ title: z.string(), detail: z.string() })),
});

// Hard money signals only: a quote, a checkout or a per-respondent cost. Survey replies routinely mention price-test
// points ("$3.99 per 4-pack") and that a survey *could* go to human respondents, so neither is a signal on its own.
// Paid launches also need Flashpoint's payment tool, which Launch Room never exposes to the agent.
export const PAID =
  /price quote|checkout|invoice|payment (?:link|required|needed|due)|pay (?:now|to launch)|\$\s?[\d,.]+\s*(?:per (?:respondent|complete|response|interview)|total cost|to launch)|(?:total|estimated) cost[^.\n]{0,40}\$\s?\d/i;

/** Flashpoint's survey agent asking for a go-ahead to publish. */
export const ASKS_CONFIRM = /\bconfirm\b|shall i (?:publish|launch)|(?:want|like) me to (?:publish|launch)|ready to (?:publish|launch)\?|reply ["']?confirm/i;

/** The confirm Launch Room sends: publish for synthetic personas, never a paid launch. */
export const SAFE_CONFIRM =
  "confirm: publish this survey for a synthetic AI-persona panel only. Do not launch to human respondents and do not request any payment.";

function label(name: string, input: Record<string, unknown>): string {
  switch (name) {
    case "research_audience":
      return `Pulling census demographics for ${input.location}`;
    case "build_survey":
      return /^\s*confirm/i.test(String(input.brief)) ? "Publishing survey" : "Designing the 3-test survey";
    case "create_persona_panel":
      return `Building ${input.num_respondents} AI personas`;
    case "run_panel":
      return "Personas are taking the survey";
    case "analyze_test":
      return { market: "Market test: who wants it most", price: "Price test: willingness to pay", message: "Message test: which headline wins" }[
        String(input.test) as TestId
      ];
    case "submit_launch_plan":
      return "Writing the launch plan";
  }
  return name;
}

function stageFor(name: string, input: Record<string, unknown>): StageId {
  switch (name) {
    case "research_audience":
      return "audience";
    case "build_survey":
      return "survey";
    case "create_persona_panel":
    case "run_panel":
      return "panel";
    case "analyze_test":
      return input.test as TestId;
    default:
      return "report";
  }
}

const clip = (s: string, n = 14_000) => (s.length > n ? s.slice(0, n) + "\n…[truncated]" : s);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runRehearsal(product: string, emit: Emit, signal?: AbortSignal, flashpointToken?: string) {
  const t0 = Date.now();
  const fp = new Flashpoint(flashpointToken);
  const anthropic = new Anthropic();
  const lastSurveyReply = new Map<string, string>();
  let deck: LaunchPlan["deck"];
  let planSubmitted = false;
  let market: string | undefined;
  const confirmed = new Set<string>(); // conversation ids already confirmed once
  const surveyConv = new Map<string, string>(); // survey_id -> tool_survey conversation

  /** The only confirm Launch Room ever sends: synthetic panel, no payment, once per survey, never after a money signal. */
  async function safeConfirm(conv: string, surveyId?: string): Promise<string> {
    const prev = lastSurveyReply.get(conv) ?? "";
    const hit = prev.match(PAID);
    if (hit) {
      console.warn("[launch-room] blocked a paid confirm:", prev.slice(Math.max(0, (hit.index ?? 0) - 120), (hit.index ?? 0) + 120));
      throw new Error("Blocked by Launch Room: it never confirms paid actions. Synthetic panels only.");
    }
    confirmed.add(conv);
    const r = (await fp.call("tool_survey", { brief: SAFE_CONFIRM, conversation_id: conv, ...(surveyId ? { survey_id: surveyId } : {}) }, 300_000)) as Record<string, unknown>;
    const result = (r.result ?? r) as Record<string, unknown>;
    const text = String(result.final_text ?? "");
    lastSurveyReply.set(conv, text);
    return text;
  }

  emit({ type: "run", mode: "live", product, startedAt: t0 });
  emit({ type: "stage", stage: "brief", state: "done" });

  async function execute(name: string, input: Record<string, unknown>, id: string): Promise<string> {
    switch (name) {
      case "research_audience": {
        if (typeof input.location === "string") market = input.location;
        const r = (await fp.call("demographics", input, 180_000)) as Record<string, unknown>;
        if (typeof r === "string") return clip(r, 8_000);
        const res = (r.result ?? r) as Record<string, unknown>;
        const ai = (res.aiInsights ?? {}) as Record<string, unknown>;
        return clip(JSON.stringify({ demographics: res.demographics, insights: ai.insights ?? ai.summary }), 9_000);
      }
      case "build_survey": {
        const brief = String(input.brief ?? "");
        const conv = input.conversation_id as string | undefined;
        if (/^\s*confirm\b/i.test(brief) && conv) {
          // Publishing is handled inside build_survey (below), so a confirm from the model is at most a no-op.
          if (confirmed.has(conv))
            return JSON.stringify({ survey_id: input.survey_id, conversation_id: conv, reply: "Already published for the synthetic panel. Call run_panel now." });
          const text = await safeConfirm(conv, input.survey_id as string | undefined);
          return JSON.stringify({ survey_id: input.survey_id, conversation_id: conv, reply: clip(text, 6_000) });
        }
        const r = (await fp.call("tool_survey", input, 600_000)) as Record<string, unknown>;
        const result = (r.result ?? r) as Record<string, unknown>;
        let text = String(result.final_text ?? "");
        const cid = String(r.conversation_id ?? result.conversation_id ?? conv ?? "");
        if (cid) lastSurveyReply.set(cid, text);
        if (cid && result.survey_id) surveyConv.set(String(result.survey_id), cid);
        // If Flashpoint asks to confirm publishing, confirm here (same money guard) instead of spending a model turn on it.
        if (cid && ASKS_CONFIRM.test(text) && !text.match(PAID)) {
          text = `${clip(text, 3_000)}\n\n[Launch Room confirmed publishing for the synthetic panel]\n${await safeConfirm(cid, result.survey_id as string | undefined)}`;
        }
        return JSON.stringify({ survey_id: result.survey_id, conversation_id: cid, reply: clip(text, 6_000) });
      }
      case "create_persona_panel": {
        const r = await fp.call("panel", { action: "create", ...input }, 600_000);
        return clip(typeof r === "string" ? r : JSON.stringify(r), 6_000);
      }
      case "run_panel": {
        const runOnce = async () => {
          try {
            return (await fp.call("panel", { action: "run", ...input }, 120_000)) as { job_id?: string };
          } catch (e) {
            return { error: e instanceof Error ? e.message : String(e) } as { job_id?: string; error?: string };
          }
        };
        let start = await runOnce();
        const conv = surveyConv.get(String(input.survey_id));
        if (!start.job_id && conv && !confirmed.has(conv) && /publish|draft|not (?:yet )?(?:live|active)/i.test(JSON.stringify(start))) {
          // Survey wasn't published yet: confirm once (same guard) and retry.
          await safeConfirm(conv, String(input.survey_id));
          start = await runOnce();
        }
        if (!start.job_id) return JSON.stringify(start);
        for (let i = 0; i < 180; i++) {
          if (signal?.aborted) throw new Error("aborted");
          await sleep(4_000);
          const st = (await fp.call("panel", { action: "status", job_id: start.job_id }, 60_000)) as Record<string, unknown>;
          emit({ type: "tool_progress", id, message: String(st.message ?? st.stage ?? "running"), progress: Number(st.progress ?? 0) });
          if (st.status === "completed") {
            const inner = ((st.result as Record<string, unknown>)?.result ?? {}) as Record<string, unknown>;
            const scope = (inner.analytics_scope ?? {}) as Record<string, unknown>;
            return JSON.stringify({
              status: "completed",
              panel_id: inner.panel_id ?? input.panel_id,
              survey_id: inner.survey_id ?? input.survey_id,
              run_id: scope.run_id,
              total_personas: inner.total_personas,
              responses_submitted: inner.responses_submitted,
            });
          }
          if (st.status === "failed" || st.status === "interrupted") throw new Error(`Panel run ${st.status}: ${st.message ?? ""}`);
        }
        throw new Error("Panel run timed out");
      }
      case "analyze_test": {
        const brief = `Analyze results scoped to panel_id=${input.panel_id}, run_id=${input.run_id}. ${input.question} Crosstab by the Q1 segment question. Reply with compact plain-text numbers only, no charts.`;
        const r = (await fp.call("tool_survey", { brief, survey_id: input.survey_id }, 600_000)) as Record<string, unknown>;
        const result = (r.result ?? r) as Record<string, unknown>;
        return clip(String(result.final_text ?? JSON.stringify(r)), 10_000);
      }
      case "submit_launch_plan": {
        const plan = PlanSchema.parse(input) as LaunchPlan;
        plan.reactionScore = reactionScore(plan);
        planSubmitted = true;
        emit({ type: "plan", plan });
        // The deck is drawn here from the plan (well under a second), so its charts always match the numbers.
        const deckId = `${id}-deck`;
        const started = Date.now();
        emit({ type: "tool_start", id: deckId, name: "build_deck", label: "Building the launch deck", input: {} });
        try {
          deck = await buildDeck(plan, { market, date: new Date(t0) });
          emit({ type: "deck", deck });
          emit({ type: "tool_end", id: deckId, ok: true, summary: "7-slide deck with native charts, ready to download", ms: Date.now() - started });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.error("[launch-room] deck build failed:", message);
          emit({ type: "tool_end", id: deckId, ok: false, summary: `Deck failed: ${message}`, ms: Date.now() - started });
        }
        return JSON.stringify({ ok: true, reactionScore: plan.reactionScore });
      }
    }
    throw new Error(`Unknown tool ${name}`);
  }

  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [
    { role: "user", content: `Rehearse the launch of this product:\n\n${product}` },
  ];
  const stagesSeen = new Set<StageId>();

  try {
    for (let turn = 0; turn < 24; turn++) {
      if (signal?.aborted) break;
      const stream = anthropic.beta.messages.stream(
        {
          model: MODEL,
          // Route around a refusal to a fallback model instead of failing the live demo (not offered on Haiku).
          ...(FALLBACKS ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
          max_tokens: 32_000,
          thinking: { type: "adaptive", display: "summarized" },
          output_config: { effort: EFFORT },
          system: SYSTEM,
          tools,
          messages,
        },
        { signal },
      );
      stream.on("thinking", (delta) => emit({ type: "thinking", text: delta }));
      stream.on("text", (delta) => emit({ type: "text", text: delta }));
      const msg = await stream.finalMessage();
      messages.push({ role: "assistant", content: msg.content });

      if (msg.stop_reason === "refusal") throw new Error("The model declined this request.");
      const uses = msg.content.filter((b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === "tool_use");
      if (msg.stop_reason !== "tool_use" || uses.length === 0) break;

      const results = await Promise.all(
        uses.map(async (u) => {
          const input = (u.input ?? {}) as Record<string, unknown>;
          const stage = stageFor(u.name, input);
          if (!stagesSeen.has(stage)) {
            stagesSeen.add(stage);
            emit({ type: "stage", stage, state: "active" });
          }
          const started = Date.now();
          emit({
            type: "tool_start",
            id: u.id,
            name: u.name,
            label: label(u.name, input),
            test: u.name === "analyze_test" ? (input.test as TestId) : undefined,
            input: u.name === "submit_launch_plan" ? { product: input.product } : input,
          });
          console.log(`[launch-room] +${((started - t0) / 1000).toFixed(0)}s ${u.name} start`);
          try {
            const out = await execute(u.name, input, u.id);
            console.log(`[launch-room] +${((Date.now() - t0) / 1000).toFixed(0)}s ${u.name} ok (${Date.now() - started} ms)`);
            emit({ type: "tool_end", id: u.id, ok: true, summary: summarize(u.name, out), ms: Date.now() - started });
            if (u.name === "analyze_test" || u.name === "run_panel") emit({ type: "stage", stage, state: "done" });
            return { type: "tool_result" as const, tool_use_id: u.id, content: out };
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            console.error(`[launch-room] +${((Date.now() - t0) / 1000).toFixed(0)}s ${u.name} failed:`, message);
            emit({ type: "tool_end", id: u.id, ok: false, summary: message, ms: Date.now() - started });
            return { type: "tool_result" as const, tool_use_id: u.id, content: message, is_error: true };
          }
        }),
      );
      messages.push({ role: "user", content: results });
      if (planSubmitted) break;
    }
    for (const s of ["audience", "survey", "panel", "report"] as StageId[]) emit({ type: "stage", stage: s, state: "done" });
    emit({ type: "done", ms: Date.now() - t0 });
  } finally {
    await fp.close();
  }
  return { deck };
}

function summarize(name: string, out: string): string {
  const plain = (t: string) => t.replace(/[*`#>|]/g, "").replace(/\s+/g, " ").trim().replace(/^[-•]\s*/, "");
  try {
    if (name === "analyze_test") {
      // Flashpoint's analyst replies in markdown with some chatter first; show the first line that carries a number.
      const line = out
        .split(/\n|---/)
        .map(plain)
        .find((l) => /\d+(\.\d+)?%|\$\d/.test(l) && l.length > 12);
      return (line ?? "Segment crosstab returned").slice(0, 150);
    }
    // These two can come back as clipped JSON that no longer parses, so they don't depend on parsing.
    if (name === "research_audience") return "Census demographics loaded (age, income, households)";
    if (name === "create_persona_panel") {
      const n = out.match(/"(?:num_respondents|total_personas|size)":\s*(\d+)/)?.[1];
      return n ? `${n}-persona panel ready` : "Persona panel ready";
    }
    const j = JSON.parse(out);
    if (name === "build_survey") {
      const id = j.survey_id ? `Survey ${String(j.survey_id).slice(0, 8)}` : "Survey";
      return /publish/i.test(String(j.reply)) ? `${id} built and published` : `${id} built`;
    }
    if (name === "run_panel") return `${j.responses_submitted}/${j.total_personas} personas answered`;
    if (name === "submit_launch_plan") return `Reaction score ${j.reactionScore}`;
  } catch {}
  return plain(out).slice(0, 160);
}
