import { finishSignIn } from "@/lib/flashpointAuth";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const err = url.searchParams.get("error_description") ?? url.searchParams.get("error");
  const code = url.searchParams.get("code");
  try {
    if (err || !code) throw new Error(err ?? "Sign-in was cancelled.");
    await finishSignIn(code, url.searchParams.get("state"));
    return Response.redirect(`${url.origin}/?flashpoint=connected`, 302);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("flashpoint callback failed:", e);
    return Response.redirect(`${url.origin}/?flashpoint_error=${encodeURIComponent(msg)}`, 302);
  }
}
