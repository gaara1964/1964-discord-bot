import { createHash, randomBytes } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { getDb, mcpConnections, auditLogs } from "@1964/database";
import { checkGuildAccess } from "@/lib/discord-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ guildId: string }> };

const MCP_ENDPOINT = "https://one964-bot-worker-b1t0.onrender.com/mcp";
const READ_TOOLSETS = [
  "discovery", "messages", "channels", "permissions", "members",
  "roles", "moderation", "stats", "forums", "scheduled_events",
  "invites", "polls", "tickets", "community"
];
const ADMIN_TOOLSETS = [
  ...READ_TOOLSETS, "screening", "webhooks", "dm"
];

function validOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).host === request.nextUrl.host; }
  catch { return false; }
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const rows = await getDb().select({
    id: mcpConnections.id,
    label: mcpConnections.label,
    toolsets: mcpConnections.toolsets,
    readOnly: mcpConnections.readOnly,
    allowDestructive: mcpConnections.allowDestructive,
    createdAt: mcpConnections.createdAt,
    lastUsedAt: mcpConnections.lastUsedAt,
    expiresAt: mcpConnections.expiresAt,
    revokedAt: mcpConnections.revokedAt
  }).from(mcpConnections)
    .where(eq(mcpConnections.guildId, guildId))
    .orderBy(desc(mcpConnections.createdAt));
  return NextResponse.json({ endpoint: MCP_ENDPOINT, connections: rows });
}

export async function POST(request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  if (!validOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }

  const label = typeof body.label === "string" ? body.label.trim() : "";
  const profile = body.profile === "admin" ? "admin" : body.profile === "read" ? "read" : null;
  const allowDestructive = body.allowDestructive === true;
  if (!label || label.length > 60) {
    return NextResponse.json({ error: "Connection name must be between 1 and 60 characters." }, { status: 400 });
  }
  if (!profile) return NextResponse.json({ error: "Choose read or admin access." }, { status: 400 });
  if (profile === "read" && allowDestructive) {
    return NextResponse.json({ error: "Read-only connections cannot enable destructive actions." }, { status: 400 });
  }

  const token = `1964mcp_${randomBytes(32).toString("base64url")}`;
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const toolsets = profile === "read" ? READ_TOOLSETS : ADMIN_TOOLSETS;
  const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);

  const [created] = await getDb().insert(mcpConnections).values({
    guildId,
    label,
    tokenHash,
    toolsets,
    readOnly: profile === "read",
    allowDestructive: profile === "admin" && allowDestructive,
    createdBy: access.session.userId,
    expiresAt
  }).returning({
    id: mcpConnections.id,
    label: mcpConnections.label,
    toolsets: mcpConnections.toolsets,
    readOnly: mcpConnections.readOnly,
    allowDestructive: mcpConnections.allowDestructive,
    createdAt: mcpConnections.createdAt,
    expiresAt: mcpConnections.expiresAt
  });

  await getDb().insert(auditLogs).values({
    guildId,
    actorUserId: access.session.userId,
    action: "mcp.connection.created",
    targetId: created.id,
    metadata: { label, profile, allowDestructive, toolsetCount: toolsets.length }
  });

  // The bearer token is returned exactly once. Only its SHA-256 hash is persisted.
  return NextResponse.json({
    connection: created,
    endpoint: MCP_ENDPOINT,
    token,
    authorization: `Bearer ${token}`
  }, { status: 201 });
}
