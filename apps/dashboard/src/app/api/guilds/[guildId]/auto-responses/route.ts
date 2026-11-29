import { and, desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { getDb, autoResponses as responses, auditLogs } from "@1964/database";
import { checkGuildAccess } from "@/lib/discord-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ guildId: string }> };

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
  const rows = await getDb().select().from(responses)
    .where(eq(responses.guildId, guildId)).orderBy(desc(responses.createdAt));
  return NextResponse.json({ responses: rows });
}

export async function POST(request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  if (!validOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }

  const trigger = typeof body.trigger === "string" ? body.trigger.trim() : "";
  const response = typeof body.response === "string" ? body.response.trim() : "";
  const matchType = body.matchType === "exact" || body.matchType === "starts_with" ? body.matchType : "contains";
  const cooldownSeconds = Number(body.cooldownSeconds ?? 30);
  if (!trigger || trigger.length > 100) return NextResponse.json({ error: "Trigger must be 1–100 characters." }, { status: 400 });
  if (!response || response.length > 1900) return NextResponse.json({ error: "Reply must be 1–1900 characters." }, { status: 400 });
  if (!Number.isInteger(cooldownSeconds) || cooldownSeconds < 0 || cooldownSeconds > 86400) return NextResponse.json({ error: "Cooldown must be from 0 to 86400 seconds." }, { status: 400 });

  const [created] = await getDb().insert(responses).values({
    guildId, trigger, response, matchType, cooldownSeconds, enabled: true
  }).returning();
  await getDb().insert(auditLogs).values({
    guildId, actorUserId: access.session.userId, action: "auto_response.created",
    targetId: created.id, metadata: { trigger, matchType, cooldownSeconds }
  });
  return NextResponse.json({ response: created }, { status: 201 });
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
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid reply rule ID." }, { status: 400 });
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if ("enabled" in body) {
    if (typeof body.enabled !== "boolean") return NextResponse.json({ error: "enabled must be boolean." }, { status: 400 });
    updates.enabled = body.enabled;
  }
  if ("trigger" in body) {
    if (typeof body.trigger !== "string" || !body.trigger.trim() || body.trigger.length > 100) return NextResponse.json({ error: "Trigger must be 1–100 characters." }, { status: 400 });
    updates.trigger = body.trigger.trim();
  }
  if ("response" in body) {
    if (typeof body.response !== "string" || !body.response.trim() || body.response.length > 1900) return NextResponse.json({ error: "Reply must be 1–1900 characters." }, { status: 400 });
    updates.response = body.response.trim();
  }
  if ("matchType" in body) {
    if (!["exact","contains","starts_with"].includes(String(body.matchType))) return NextResponse.json({ error: "Invalid match type." }, { status: 400 });
    updates.matchType = body.matchType;
  }
  if ("cooldownSeconds" in body) {
    const n = Number(body.cooldownSeconds);
    if (!Number.isInteger(n) || n < 0 || n > 86400) return NextResponse.json({ error: "Cooldown must be from 0 to 86400 seconds." }, { status: 400 });
    updates.cooldownSeconds = n;
  }
  const [updated] = await getDb().update(responses).set(updates)
    .where(and(eq(responses.id, id), eq(responses.guildId, guildId))).returning();
  if (!updated) return NextResponse.json({ error: "Reply rule not found." }, { status: 404 });
  await getDb().insert(auditLogs).values({
    guildId, actorUserId: access.session.userId, action: "auto_response.updated",
    targetId: id, metadata: { changed: Object.keys(updates) }
  });
  return NextResponse.json({ response: updated });
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  if (!validOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const id = request.nextUrl.searchParams.get("id") || "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid reply rule ID." }, { status: 400 });
  const [deleted] = await getDb().delete(responses).where(and(
    eq(responses.id, id), eq(responses.guildId, guildId)
  )).returning({ id: responses.id, trigger: responses.trigger });
  if (!deleted) return NextResponse.json({ error: "Reply rule not found." }, { status: 404 });
  await getDb().insert(auditLogs).values({
    guildId, actorUserId: access.session.userId, action: "auto_response.deleted",
    targetId: id, metadata: { trigger: deleted.trigger }
  });
  return NextResponse.json({ ok: true });
}
