import { and, desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { getDb, rolePanels as panels, jobs, auditLogs } from "@1964/database";
import { checkGuildAccess } from "@/lib/discord-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ guildId: string }> };
const snowflake = /^\d{15,22}$/;

export async function GET(_request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const rows = await getDb().select().from(panels)
    .where(eq(panels.guildId, guildId)).orderBy(desc(panels.createdAt));
  return NextResponse.json({ panels: rows });
}

export async function POST(request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  const origin = request.headers.get("origin");
  if (origin) {
    try { if (new URL(origin).host !== request.nextUrl.host) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 }); }
    catch { return NextResponse.json({ error: "Invalid request origin." }, { status: 403 }); }
  }
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }

  const channelId = typeof body.channelId === "string" ? body.channelId.trim() : "";
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "Choose the roles you want.";
  const options = Array.isArray(body.options) ? body.options : [];
  if (!snowflake.test(channelId)) return NextResponse.json({ error: "Select a valid destination channel ID." }, { status: 400 });
  if (!title || title.length > 256) return NextResponse.json({ error: "Panel title must be 1–256 characters." }, { status: 400 });
  if (description.length > 4000) return NextResponse.json({ error: "Panel description must be at most 4000 characters." }, { status: 400 });
  if (!options.length || options.length > 25) return NextResponse.json({ error: "A role panel must have 1–25 buttons." }, { status: 400 });

  const parsedOptions: Array<{roleId:string;label:string;emoji?:string}> = [];
  const seen = new Set<string>();
  for (const item of options) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return NextResponse.json({ error: "Each role option must be an object." }, { status: 400 });
    const option = item as Record<string, unknown>;
    const roleId = typeof option.roleId === "string" ? option.roleId.trim() : "";
    const label = typeof option.label === "string" ? option.label.trim() : "";
    const emoji = typeof option.emoji === "string" ? option.emoji.trim() : "";
    if (!snowflake.test(roleId) || !label || label.length > 80 || emoji.length > 16) return NextResponse.json({ error: "Each role needs a valid role ID, label (1–80 chars) and optional emoji." }, { status: 400 });
    if (seen.has(roleId)) return NextResponse.json({ error: "A role may only appear once in a panel." }, { status: 400 });
    seen.add(roleId);
    parsedOptions.push({ roleId, label, ...(emoji ? { emoji } : {}) });
  }

  const [created] = await getDb().insert(panels).values({
    guildId, channelId, title, description, options: parsedOptions, enabled: true
  }).returning();
  const [job] = await getDb().insert(jobs).values({
    queue: "admin_action",
    payload: { action: "publish_role_panel", guildId, actorUserId: access.session.userId, panelId: created.id }
  }).returning({ id: jobs.id, status: jobs.status });
  await getDb().insert(auditLogs).values({
    guildId, actorUserId: access.session.userId, action: "role_panel.created",
    targetId: created.id, metadata: { title, channelId, optionCount: parsedOptions.length }
  });
  return NextResponse.json({ panel: created, job }, { status: 201 });
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const origin = request.headers.get("origin");
  if (origin) {
    try { if (new URL(origin).host !== request.nextUrl.host) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 }); }
    catch { return NextResponse.json({ error: "Invalid request origin." }, { status: 403 }); }
  }
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }
  const id = typeof body.id === "string" ? body.id : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid panel ID." }, { status: 400 });
  if (typeof body.enabled !== "boolean") return NextResponse.json({ error: "enabled must be boolean." }, { status: 400 });
  const [updated] = await getDb().update(panels).set({ enabled: body.enabled, updatedAt: new Date() })
    .where(and(eq(panels.id, id), eq(panels.guildId, guildId))).returning();
  if (!updated) return NextResponse.json({ error: "Role panel not found." }, { status: 404 });
  await getDb().insert(auditLogs).values({
    guildId, actorUserId: access.session.userId,
    action: body.enabled ? "role_panel.enabled" : "role_panel.disabled",
    targetId: id, metadata: { title: updated.title }
  });
  return NextResponse.json({ panel: updated });
}
