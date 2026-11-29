import { NextRequest, NextResponse } from "next/server";
import { getDb, jobs } from "@1964/database";
import { checkGuildAccess } from "@/lib/discord-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ guildId: string }> };
const snowflake = /^\d{15,22}$/;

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

  const action = typeof body.action === "string" ? body.action : "";
  const details: Record<string, unknown> = {};
  const textValue = (key: string, max = 200) => typeof body[key] === "string" ? (body[key] as string).trim().slice(0, max) : "";
  const targetUserId = textValue("targetUserId");
  const reason = textValue("reason", 500) || "No reason provided";
  const roleId = textValue("roleId");
  const channelId = textValue("channelId");

  if (["warn", "timeout", "untimeout", "kick", "ban"].includes(action)) {
    if (!snowflake.test(targetUserId)) return NextResponse.json({ error: "A valid target user ID is required." }, { status: 400 });
    details.targetUserId = targetUserId;
    details.reason = reason;
    if (action === "timeout") {
      const seconds = Number(body.durationSeconds);
      if (!Number.isInteger(seconds) || seconds < 60 || seconds > 2_419_200) {
        return NextResponse.json({ error: "Timeout duration must be between 60 seconds and 28 days." }, { status: 400 });
      }
      details.durationSeconds = seconds;
    }
  } else if (action === "create_channel") {
    const name = textValue("name", 90).toLowerCase().replace(/[^a-z0-9-_]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
    const channelType = textValue("channelType");
    if (!name || !["text", "voice", "category"].includes(channelType)) return NextResponse.json({ error: "Provide a channel name and type (text, voice or category)." }, { status: 400 });
    details.name = name;
    details.channelType = channelType;
    if (body.parentId) {
      if (typeof body.parentId !== "string" || !snowflake.test(body.parentId)) return NextResponse.json({ error: "Invalid parent category ID." }, { status: 400 });
      details.parentId = body.parentId;
    }
  } else if (action === "create_role") {
    const name = textValue("name", 100);
    if (!name) return NextResponse.json({ error: "Role name is required." }, { status: 400 });
    details.name = name;
  } else if (action === "assign_role" || action === "remove_role") {
    if (!snowflake.test(targetUserId) || !snowflake.test(roleId)) return NextResponse.json({ error: "A valid member ID and role ID are required." }, { status: 400 });
    details.targetUserId = targetUserId;
    details.roleId = roleId;
    details.reason = reason;
  } else if (action === "rename_server") {
    const name = textValue("name", 100);
    if (name.length < 2) return NextResponse.json({ error: "Server name must be at least 2 characters." }, { status: 400 });
    details.name = name;
    details.reason = reason;
  } else if (action === "edit_channel") {
    if (!snowflake.test(channelId)) return NextResponse.json({ error: "A valid channel ID is required." }, { status: 400 });
    const name = textValue("name", 90).toLowerCase().replace(/[^a-z0-9-_]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
    const topic = textValue("topic", 1024);
    if (!name && !topic) return NextResponse.json({ error: "Provide a new channel name or topic." }, { status: 400 });
    details.channelId = channelId;
    if (name) details.name = name;
    if (topic) details.topic = topic;
    details.reason = reason;
  } else if (action === "edit_role") {
    if (!snowflake.test(roleId)) return NextResponse.json({ error: "A valid role ID is required." }, { status: 400 });
    const name = textValue("name", 100);
    const color = textValue("color", 7);
    if (!name && !/^#[0-9a-fA-F]{6}$/.test(color)) return NextResponse.json({ error: "Provide a role name or a valid six-digit hex color." }, { status: 400 });
    details.roleId = roleId;
    if (name) details.name = name;
    if (color) {
      if (!/^#[0-9a-fA-F]{6}$/.test(color)) return NextResponse.json({ error: "Role color must be a six-digit hex value such as #8b5cf6." }, { status: 400 });
      details.color = color;
    }
    details.reason = reason;
  } else if (action === "delete_channel") {
    if (!snowflake.test(channelId)) return NextResponse.json({ error: "A valid channel ID is required." }, { status: 400 });
    details.channelId = channelId;
    details.reason = reason;
  } else if (action === "ticket_panel" || action === "ticket_category_panel") {
    if (!snowflake.test(channelId)) return NextResponse.json({ error: "Select a valid text channel ID." }, { status: 400 });
    details.channelId = channelId;
  } else if (action === "publish_role_panel") {
    const panelId = textValue("panelId", 36);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(panelId)) {
      return NextResponse.json({ error: "A valid role panel ID is required." }, { status: 400 });
    }
    details.panelId = panelId;
  } else {
    return NextResponse.json({ error: "Unsupported administration action." }, { status: 400 });
  }

  const [job] = await getDb().insert(jobs).values({
    queue: "admin_action",
    payload: { action, guildId, actorUserId: access.session.userId, ...details }
  }).returning({ id: jobs.id, status: jobs.status, createdAt: jobs.createdAt });
  return NextResponse.json({ accepted: true, job }, { status: 202 });
}
