import { finishSignIn } from "@/lib/flashpointAuth";

/** Paste-back flow: the visitor pastes the 127.0.0.1 address Flashpoint sent them to. */
export async function POST(req: Request) {
  const { url } = (await req.json().catch(() => ({}))) as { url?: string };
  try {
    const u = new URL((url ?? "").trim());
    const err = u.searchParams.get("error_description") ?? u.searchParams.get("error");
    const code = u.searchParams.get("code");
    if (err || !code) throw new Error(err ?? "That address has no sign-in code in it. Copy the whole address bar.");
    await finishSignIn(code, u.searchParams.get("state"));
    return Response.json({ ok: true });
  } catch (e) {
    console.error("flashpoint finish failed:", e);
    const msg = e instanceof TypeError ? "Paste the full address, starting with http://127.0.0.1" : e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: 400 });
  }
}
