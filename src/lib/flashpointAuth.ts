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

const PENDING = "fp_oauth"; // client registration + PKCE verifier + state, during sign-in
const TOKEN = "fp_token"; // access token after sign-in

type Pending = { client?: OAuthClientInformationMixed; verifier?: string; state?: string; redirect?: string };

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
  constructor(
    private redirect: string,
    public pending: Pending,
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
    this.pending.state ??= randomBytes(16).toString("hex");
    return this.pending.state;
  }
  clientInformation() {
    return this.pending.client;
  }
  saveClientInformation(info: OAuthClientInformationMixed) {
    this.pending.client = info;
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
    this.pending.verifier = v;
  }
  codeVerifier() {
    if (!this.pending.verifier) throw new Error("Sign-in expired. Connect Flashpoint again.");
    return this.pending.verifier;
  }
}

const secure = process.env.NODE_ENV === "production";

/** Start sign-in: returns the Flashpoint authorization URL to redirect to. */
export async function beginSignIn(origin: string): Promise<URL> {
  const redirect = callbackFor(origin);
  const provider = new CookieProvider(redirect, { redirect });
  const result = await auth(provider, { serverUrl: FLASHPOINT_MCP_URL });
  if (result !== "REDIRECT" || !provider.authorizationUrl) throw new Error("Flashpoint did not return a sign-in page.");
  (await cookies()).set(PENDING, JSON.stringify(provider.pending), { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 1800 });
  return provider.authorizationUrl;
}

/** Finish sign-in: exchange the code for a token and store it. */
export async function finishSignIn(code: string, state: string | null) {
  const jar = await cookies();
  const raw = jar.get(PENDING)?.value;
  if (!raw) throw new Error("Sign-in expired. Connect Flashpoint again.");
  const pending = JSON.parse(raw) as Pending;
  if (!state || state !== pending.state) throw new Error("Sign-in state mismatch. Connect Flashpoint again.");
  if (!pending.redirect) throw new Error("Sign-in expired. Connect Flashpoint again.");
  const provider = new CookieProvider(pending.redirect, pending);
  await auth(provider, { serverUrl: FLASHPOINT_MCP_URL, authorizationCode: code });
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
