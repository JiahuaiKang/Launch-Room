import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { auth, type OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import type { OAuthClientInformationMixed, OAuthClientMetadata, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";

/**
 * Flashpoint has no API keys: MCP clients sign in with OAuth 2.1 (PKCE + dynamic client registration).
 * Launch Room is that client. The visitor signs in once; their 24h token lives in an httpOnly cookie
 * and is only ever read server-side.
 */
export const FLASHPOINT_MCP_URL = process.env.FLASHPOINT_MCP_URL ?? "https://api.flashpoint.ai/mcp";

const PENDING = "fp_oauth"; // client registration + recent sign-in attempts (state + PKCE verifier)
const TOKEN = "fp_token"; // access token after sign-in
const ATTEMPT_TTL_MS = 30 * 60_000;
const MAX_ATTEMPTS = 6;

type Attempt = { state: string; verifier: string; at: number };
/**
 * Every "Open Flashpoint sign-in" click is kept, not just the latest, so an address pasted from an
 * older sign-in tab still finishes. The client registration is reused across attempts for the same reason.
 */
type Pending = { client?: OAuthClientInformationMixed; redirect?: string; attempts: Attempt[] };

function readPending(raw: string | undefined): Pending | undefined {
  if (!raw) return undefined;
  try {
    const p = JSON.parse(raw) as Pending & { verifier?: string; state?: string };
    // Cookie written before attempts were kept: one state + verifier.
    const attempts = p.attempts ?? (p.state && p.verifier ? [{ state: p.state, verifier: p.verifier, at: Date.now() }] : []);
    return { client: p.client, redirect: p.redirect, attempts: attempts.filter((a) => Date.now() - a.at < ATTEMPT_TTL_MS) };
  } catch {
    return undefined;
  }
}

/**
 * Flashpoint only accepts loopback redirect URIs (or callbacks it has allowlisted).
 * Running locally, the callback is this app itself. On a hosted deployment we register a loopback
 * callback; the browser lands on an unreachable 127.0.0.1 page whose address carries the code, and
 * the visitor pastes that address back into Launch Room. Set FLASHPOINT_HOSTED_CALLBACK=1 once
 * Flashpoint allowlists the deployment's own callback.
 */
const LOOPBACK = "http://127.0.0.1:8976/callback";
export function callbackFor(origin: string) {
  const host = new URL(origin).hostname;
  if (host === "localhost" || host === "127.0.0.1" || process.env.FLASHPOINT_HOSTED_CALLBACK === "1")
    return `${origin}/api/flashpoint/callback`;
  return LOOPBACK;
}

class CookieProvider implements OAuthClientProvider {
  authorizationUrl?: URL;
  token?: OAuthTokens;
  verifier?: string;
  constructor(
    private redirect: string,
    public client: OAuthClientInformationMixed | undefined,
    public stateValue: string,
  ) {}
  get redirectUrl() {
    return this.redirect;
  }
  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: "Launch Room",
      redirect_uris: [this.redirect],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    };
  }
  state() {
    return this.stateValue;
  }
  clientInformation() {
    return this.client;
  }
  saveClientInformation(info: OAuthClientInformationMixed) {
    this.client = info;
  }
  tokens() {
    return undefined;
  }
  saveTokens(tokens: OAuthTokens) {
    this.token = tokens;
  }
  redirectToAuthorization(url: URL) {
    this.authorizationUrl = url;
  }
  saveCodeVerifier(v: string) {
    this.verifier = v;
  }
  codeVerifier() {
    if (!this.verifier) throw new Error(EXPIRED);
    return this.verifier;
  }
}

const secure = process.env.NODE_ENV === "production";

const EXPIRED = "This sign-in has expired. Click \u201cOpen Flashpoint sign-in again\u201d and paste the address from the new tab.";

/** Start sign-in: returns the Flashpoint authorization URL to redirect to. */
export async function beginSignIn(origin: string): Promise<URL> {
  const jar = await cookies();
  const redirect = callbackFor(origin);
  const prev = readPending(jar.get(PENDING)?.value);
  const keep = prev?.redirect === redirect ? prev : undefined;
  const provider = new CookieProvider(redirect, keep?.client, randomBytes(16).toString("hex"));
  const result = await auth(provider, { serverUrl: FLASHPOINT_MCP_URL });
  if (result !== "REDIRECT" || !provider.authorizationUrl || !provider.verifier) throw new Error("Flashpoint did not return a sign-in page.");
  // A new client registration invalidates attempts made under the old one.
  const sameClient = keep && keep.client?.client_id === provider.client?.client_id;
  const attempts = [...(sameClient ? keep.attempts : []), { state: provider.stateValue, verifier: provider.verifier, at: Date.now() }].slice(-MAX_ATTEMPTS);
  const pending: Pending = { client: provider.client, redirect, attempts };
  jar.set(PENDING, JSON.stringify(pending), { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: ATTEMPT_TTL_MS / 1000 });
  return provider.authorizationUrl;
}

/** Finish sign-in: exchange the code for a token and store it. */
export async function finishSignIn(code: string, state: string | null) {
  const jar = await cookies();
  const pending = readPending(jar.get(PENDING)?.value);
  if (!pending?.redirect || !pending.attempts.length)
    throw new Error("No sign-in in progress in this browser. Click \u201cOpen Flashpoint sign-in\u201d here first, then paste the address from that tab.");
  const attempt = state ? pending.attempts.find((a) => a.state === state) : pending.attempts.length === 1 ? pending.attempts[0] : undefined;
  if (!attempt) throw new Error(EXPIRED);
  const provider = new CookieProvider(pending.redirect, pending.client, attempt.state);
  provider.verifier = attempt.verifier;
  try {
    await auth(provider, { serverUrl: FLASHPOINT_MCP_URL, authorizationCode: code });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/invalid_grant|expired|already|used|invalid code/i.test(msg))
      throw new Error("That sign-in address was already used or has expired. Click \u201cOpen Flashpoint sign-in again\u201d and paste the new address.");
    throw e;
  }
  if (!provider.token?.access_token) throw new Error("Flashpoint did not return a token.");
  const maxAge = Math.min(provider.token.expires_in ?? 86_400, 86_400) - 60;
  jar.set(TOKEN, provider.token.access_token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge });
  jar.delete(PENDING);
}

/** Token for this request: the visitor's own sign-in, else an optional server-wide token. */
export async function flashpointToken(): Promise<string | undefined> {
  return (await cookies()).get(TOKEN)?.value || process.env.FLASHPOINT_TOKEN || undefined;
}

export async function signOut() {
  (await cookies()).delete(TOKEN);
}
