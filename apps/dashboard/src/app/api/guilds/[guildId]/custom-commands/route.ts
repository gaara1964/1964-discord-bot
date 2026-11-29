import { NextRequest, NextResponse } from "next/server";
import { getDb, customCommands } from "@1964/database";
import { and, eq } from "drizzle-orm";
import { checkGuildAccess } from "@/lib/discord-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ guildId: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const commands = await getDb().select().from(customCommands)
    .where(eq(customCommands.guildId, guildId)).orderBy(customCommands.name);
  return NextResponse.json({ commands });
}

export async function POST(request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.nextUrl.host) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }

  const name = typeof body.name === "string" ? body.name.trim().toLowerCase() : "";
  const response = typeof body.response === "string" ? body.response.trim() : "";
  if (!/^[a-z0-9][a-z0-9_-]{1,31}$/.test(name)) {
    return NextResponse.json({ error: "Command name must be 2–32 lowercase letters, numbers, underscores or hyphens." }, { status: 400 });
  }
  if (!response || response.length > 1900) {
    return NextResponse.json({ error: "Response must contain 1–1900 characters." }, { status: 400 });
  }
  const current = await getDb().select({ id: customCommands.id }).from(customCommands)
    .where(eq(customCommands.guildId, guildId));
  if (current.length >= 50) return NextResponse.json({ error: "This server has reached the 50 custom-command limit." }, { status: 409 });

  try {
    const [command] = await getDb().insert(customCommands).values({
      guildId, name, response, enabled: true
    }).returning();
    return NextResponse.json({ command }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "A command with that name already exists." }, { status: 409 });
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }
  const id = typeof body.id === "string" ? body.id : "";
  if (!id || typeof body.enabled !== "boolean") return NextResponse.json({ error: "Provide command id and enabled boolean." }, { status: 400 });
  const [command] = await getDb().update(customCommands).set({ enabled: body.enabled, updatedAt: new Date() })
    .where(and(eq(customCommands.guildId, guildId), eq(customCommands.id, id))).returning();
  if (!command) return NextResponse.json({ error: "Command not found." }, { status: 404 });
  return NextResponse.json({ command });
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const id = request.nextUrl.searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "Command id is required." }, { status: 400 });
  const deleted = await getDb().delete(customCommands).where(
    and(eq(customCommands.guildId, guildId), eq(customCommands.id, id))
  ).returning({ id: customCommands.id });
  if (!deleted.length) return NextResponse.json({ error: "Command not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
