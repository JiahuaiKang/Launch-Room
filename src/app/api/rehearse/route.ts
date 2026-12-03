import { MODEL, RUN_BUDGET_MS, runRehearsal } from "@/lib/agent";
import { callbackFor, flashpointToken } from "@/lib/flashpointAuth";
import type { AgentEvent } from "@/lib/types";

// 300 s is the Hobby-plan ceiling; on Pro this can go up to 800. A rehearsal is tuned to land in ~3-4 min.
export const maxDuration = 300;

export async function GET(req: Request) {
  const pasteBack = !callbackFor(new URL(req.url).origin).startsWith(new URL(req.url).origin);
  const flashpoint = Boolean(await flashpointToken());
  const anthropic = Boolean(process.env.ANTHROPIC_API_KEY);
  return Response.json({ live: flashpoint && anthropic, flashpoint, anthropic, passcode: Boolean(process.env.DEMO_PASSCODE), pasteBack, model: MODEL });
}

export async function POST(req: Request) {
  const { product, passcode } = (await req.json().catch(() => ({}))) as { product?: string; passcode?: string };
  if (!product || product.trim().length < 10) return Response.json({ error: "Describe the product first." }, { status: 400 });
  if (process.env.DEMO_PASSCODE && passcode !== process.env.DEMO_PASSCODE)
    return Response.json({ error: "Live runs need the demo passcode." }, { status: 401 });
  if (!process.env.ANTHROPIC_API_KEY)
    return Response.json({ error: "Live mode isn't configured on this deployment. Use Replay." }, { status: 503 });
  const token = await flashpointToken();
  if (!token) return Response.json({ error: "Connect Flashpoint first." }, { status: 401 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: AgentEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {}
      };
      let closed = false;
      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(ping);
        clearTimeout(budget);
        try {
          controller.close();
        } catch {}
      };
      const ping = setInterval(() => {
        try {
          controller.enqueue(encoder.encode("\n"));
        } catch {}
      }, 15_000);
      // End cleanly just before Vercel's 300 s kill, so the browser keeps everything that already landed.
      const abort = new AbortController();
      req.signal.addEventListener("abort", () => abort.abort());
      const budget = setTimeout(() => {
        send({ type: "error", message: "Time budget reached before the deck finished. Results so far are shown; Replay has the full run." });
        abort.abort();
        close();
      }, RUN_BUDGET_MS);
      try {
        await runRehearsal(product.trim().slice(0, 4000), (e) => !closed && send(e), abort.signal, token);
      } catch (err) {
        if (!closed) send({ type: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        close();
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
