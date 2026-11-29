import { and, eq, isNull } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { getDb, mcpConnections, auditLogs } from "@1964/database";
import { checkGuildAccess } from "@/lib/discord-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ guildId: string; connectionId: string }> };

export async function DELETE(request: NextRequest, context: RouteContext) {
  const { guildId, connectionId } = await context.params;
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).host !== request.nextUrl.host) {
        return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
    }
  }

  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const [revoked] = await getDb().update(mcpConnections)
    .set({ revokedAt: new Date() })
    .where(and(
      eq(mcpConnections.id, connectionId),
      eq(mcpConnections.guildId, guildId),
      isNull(mcpConnections.revokedAt)
    ))
    .returning({ id: mcpConnections.id, label: mcpConnections.label });

  if (!revoked) return NextResponse.json({ error: "Connection not found or already revoked." }, { status: 404 });

  await getDb().insert(auditLogs).values({
    guildId,
    actorUserId: access.session.userId,
    action: "mcp.connection.revoked",
    targetId: revoked.id,
    metadata: { label: revoked.label }
  });
  return NextResponse.json({ ok: true });
}
