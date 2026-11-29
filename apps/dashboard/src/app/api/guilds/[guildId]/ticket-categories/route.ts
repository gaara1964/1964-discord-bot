import { and, desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { getDb, ticketCategories as categories, auditLogs } from "@1964/database";
import { checkGuildAccess } from "@/lib/discord-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ guildId: string }> };
const snowflake = /^\d{15,22}$/;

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
  const rows = await getDb().select().from(categories)
    .where(eq(categories.guildId, guildId))
    .orderBy(desc(categories.createdAt));
  return NextResponse.json({ categories: rows });
}

export async function POST(request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  if (!validOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const emoji = typeof body.emoji === "string" && body.emoji.trim() ? body.emoji.trim().slice(0, 16) : "🎫";
  const categoryChannelId = typeof body.categoryChannelId === "string" && body.categoryChannelId.trim() ? body.categoryChannelId.trim() : null;
  const supportRoleId = typeof body.supportRoleId === "string" && body.supportRoleId.trim() ? body.supportRoleId.trim() : null;

  if (!name || name.length > 80) return NextResponse.json({ error: "Category name must be 1–80 characters." }, { status: 400 });
  if (description.length > 1000) return NextResponse.json({ error: "Category description must be at most 1000 characters." }, { status: 400 });
  if (categoryChannelId && !snowflake.test(categoryChannelId)) return NextResponse.json({ error: "Invalid Discord category channel ID." }, { status: 400 });
  if (supportRoleId && !snowflake.test(supportRoleId)) return NextResponse.json({ error: "Invalid Discord support role ID." }, { status: 400 });

  try {
    const [created] = await getDb().insert(categories).values({
      guildId, name, description, emoji, categoryChannelId, supportRoleId, enabled: true
    }).returning();
    await getDb().insert(auditLogs).values({
      guildId, actorUserId: access.session.userId, action: "ticket.category.created",
      targetId: created.id, metadata: { name, categoryChannelId, supportRoleId }
    });
    return NextResponse.json({ category: created }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("ticket_categories_guild_name_unique")) {
      return NextResponse.json({ error: "A ticket category with that name already exists." }, { status: 409 });
    }
    throw error;
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  if (!validOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }

  const id = typeof body.id === "string" ? body.id : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid category ID." }, { status: 400 });
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if ("name" in body) {
    if (typeof body.name !== "string" || !body.name.trim() || body.name.length > 80) return NextResponse.json({ error: "Category name must be 1–80 characters." }, { status: 400 });
    updates.name = body.name.trim();
  }
  if ("description" in body) {
    if (typeof body.description !== "string" || body.description.length > 1000) return NextResponse.json({ error: "Description must be at most 1000 characters." }, { status: 400 });
    updates.description = body.description.trim();
  }
  if ("emoji" in body) {
    if (typeof body.emoji !== "string" || body.emoji.length > 16) return NextResponse.json({ error: "Emoji is invalid." }, { status: 400 });
    updates.emoji = body.emoji || "🎫";
  }
  for (const field of ["categoryChannelId", "supportRoleId"] as const) {
    if (field in body) {
      const value = body[field];
      if (value !== null && value !== "" && (typeof value !== "string" || !snowflake.test(value))) return NextResponse.json({ error: `${field} must be a Discord ID or blank.` }, { status: 400 });
      updates[field] = value || null;
    }
  }
  if ("enabled" in body) {
    if (typeof body.enabled !== "boolean") return NextResponse.json({ error: "enabled must be boolean." }, { status: 400 });
    updates.enabled = body.enabled;
  }
  const [updated] = await getDb().update(categories).set(updates)
    .where(and(eq(categories.id, id), eq(categories.guildId, guildId)))
    .returning();
  if (!updated) return NextResponse.json({ error: "Ticket category not found." }, { status: 404 });
  await getDb().insert(auditLogs).values({
    guildId, actorUserId: access.session.userId, action: "ticket.category.updated",
    targetId: id, metadata: { updates: Object.keys(updates) }
  });
  return NextResponse.json({ category: updated });
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  if (!validOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const id = request.nextUrl.searchParams.get("id") || "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid category ID." }, { status: 400 });
  const [deleted] = await getDb().delete(categories)
    .where(and(eq(categories.id, id), eq(categories.guildId, guildId)))
    .returning({ id: categories.id, name: categories.name });
  if (!deleted) return NextResponse.json({ error: "Ticket category not found." }, { status: 404 });
  await getDb().insert(auditLogs).values({
    guildId, actorUserId: access.session.userId, action: "ticket.category.deleted",
    targetId: id, metadata: { name: deleted.name }
  });
  return NextResponse.json({ ok: true });
}
