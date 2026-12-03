import { beginSignIn } from "@/lib/flashpointAuth";

// ?json=1 returns the sign-in URL instead of redirecting (used by the paste-back flow).

export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  const json = new URL(req.url).searchParams.has("json");
  try {
    const url = await beginSignIn(origin);
    return json ? Response.json({ url: url.toString() }) : Response.redirect(url, 302);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("flashpoint connect failed:", err);
    if (json) return Response.json({ error: msg }, { status: 502 });
    return Response.redirect(`${origin}/?flashpoint_error=${encodeURIComponent(msg)}`, 302);
  }
}
