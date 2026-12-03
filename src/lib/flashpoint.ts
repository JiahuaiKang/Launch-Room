import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { FLASHPOINT_MCP_URL } from "./flashpointAuth";

/**
 * Thin wrapper around the Flashpoint MCP server.
 * Server-side only: credentials never reach the browser.
 */
export class Flashpoint {
  private client: Client | null = null;

  constructor(
    private token?: string,
    private url = FLASHPOINT_MCP_URL,
  ) {}

  private async connect(): Promise<Client> {
    if (this.client) return this.client;
    const headers: Record<string, string> = {};
    if (this.token) headers["Authorization"] = `Bearer ${this.token}`;
    const transport = new StreamableHTTPClientTransport(new URL(this.url), { requestInit: { headers } });
    const client = new Client({ name: "launch-room", version: "1.0.0" });
    await client.connect(transport);
    this.client = client;
    return client;
  }

  /** Call a Flashpoint tool and return its parsed JSON (or raw text). */
  async call(name: string, args: Record<string, unknown>, timeoutMs = 600_000): Promise<unknown> {
    try {
      return await this.callOnce(name, args, timeoutMs);
    } catch (err) {
      // Flashpoint can drop the MCP session mid-run ("Session not found"). Open a fresh session and retry once.
      if (!isLostSession(err)) throw err;
      console.warn(`[launch-room] Flashpoint session lost during ${name}; reconnecting`);
      await this.close();
      return await this.callOnce(name, args, timeoutMs);
    }
  }

  private async callOnce(name: string, args: Record<string, unknown>, timeoutMs: number): Promise<unknown> {
    const client = await this.connect();
    const res = await client.callTool({ name, arguments: stripNulls(args) }, undefined, {
      timeout: timeoutMs,
      resetTimeoutOnProgress: true,
      maxTotalTimeout: timeoutMs,
    });
    if ("structuredContent" in res && res.structuredContent) return res.structuredContent;
    const content = (res as { content?: { type: string; text?: string }[] }).content ?? [];
    const text = content
      .filter((c) => c.type === "text")
      .map((c) => c.text ?? "")
      .join("\n");
    if ((res as { isError?: boolean }).isError) throw new Error(text || `Flashpoint ${name} failed`);
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }

  async close() {
    await this.client?.close().catch(() => {});
    this.client = null;
  }
}

function isLostSession(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  return /session not found|-32600|\b404\b|session.*(expired|terminated)/i.test(msg);
}

function stripNulls(o: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ""));
}
