import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, mcpConnections } from "@1964/database";
import { NodeStreamableHTTPServerTransport } from "@modelcontextprotocol/node";
import type { Server as McpServer } from "@modelcontextprotocol/server";
import { runWithMcpScope, type McpGuildScope } from "./client.js";

const MCP_PATH = "/mcp";
const BEARER = /^Bearer +(\\S+) *$/i;
const LOCALHOST = ["localhost", "127.0.0.1", "[::1]"];

function hostnameOf(raw: string): string | undefined {
  try { return new URL(`http://${raw}`).hostname.toLowerCase(); }
  catch { return undefined; }
}

function allowedHosts(): Set<string> {
  const configured = (process.env.DISCORD_MCP_HTTP_ALLOWED_HOSTS ?? "")
    .split(",").map(value => value.trim()).filter(Boolean);
  const renderHost = process.env.RENDER_EXTERNAL_HOSTNAME || "one964-bot-worker-b1t0.onrender.com";
  return new Set([...LOCALHOST, renderHost, ...configured].map(value => value.toLowerCase()));
}

function refuse(res: ServerResponse, status: number, message: string, headers: Record<string,string> = {}) {
  res.writeHead(status, { ...headers, "content-type": "application/json", connection: "close" });
  res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }));
}

type McpFactory = (scope: McpGuildScope) => McpServer;

/**
 * Handles the remote Streamable HTTP MCP endpoint on the worker's existing Render port.
 * Each bearer token is hashed, looked up in Neon, and restricted to one guild and its saved scopes.
 */
export async function handleMcpHttpRequest(
  req: IncomingMessage,
  res: ServerResponse,
  createMcpServer: McpFactory
): Promise<boolean> {
  if ((req.url ?? "").split("?")[0] !== MCP_PATH) return false;

  const hostname = hostnameOf(req.headers.host ?? "");
  if (!hostname || !allowedHosts().has(hostname)) {
    refuse(res, 403, "Forbidden: this Host is not allowed.");
    return true;
  }
  if (req.headers.origin !== undefined) {
    refuse(res, 403, "Forbidden: MCP requests with an Origin header are refused.");
    return true;
  }
  if (req.method !== "POST") {
    refuse(res, 405, "Method Not Allowed: this MCP endpoint accepts POST only.", { allow: "POST" });
    return true;
  }

  const authorization = req.headers.authorization ?? "";
  const token = BEARER.exec(authorization)?.[1];
  if (!token) {
    refuse(res, 401, "Unauthorized: provide an MCP connection token in the Authorization header.", {
      "www-authenticate": "Bearer"
    });
    return true;
  }

  try {
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const [connection] = await getDb().select().from(mcpConnections)
      .where(and(eq(mcpConnections.tokenHash, tokenHash), isNull(mcpConnections.revokedAt)))
      .limit(1);
    if (!connection || (connection.expiresAt && connection.expiresAt.getTime() <= Date.now())) {
      refuse(res, 401, "Unauthorized: this MCP connection token is invalid, expired, or revoked.", {
        "www-authenticate": 'Bearer error="invalid_token"'
      });
      return true;
    }

    const toolsets = Array.isArray(connection.toolsets)
      ? connection.toolsets.filter((value): value is string => typeof value === "string")
      : [];
    const scope: McpGuildScope = {
      connectionId: connection.id,
      guildId: connection.guildId,
      toolsets,
      readOnly: connection.readOnly,
      allowDestructive: connection.allowDestructive
    };

    await getDb().update(mcpConnections).set({ lastUsedAt: new Date() })
      .where(eq(mcpConnections.id, connection.id));

    const server = createMcpServer(scope);
    const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    transport.onerror = error => console.error("[mcp] transport error", error instanceof Error ? error.message : "unknown error");
    res.on("close", () => {
      void transport.close();
      void server.close();
    });

    await runWithMcpScope(scope, async () => {
      await server.connect(transport);
      await transport.handleRequest(req, res);
    });
    return true;
  } catch (error) {
    console.error("[mcp] request failed", error instanceof Error ? error.message : "unknown error");
    if (!res.headersSent) refuse(res, 500, "Internal MCP server error.");
    else res.destroy();
    return true;
  }
}
