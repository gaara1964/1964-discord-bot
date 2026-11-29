import { and, desc, eq } from "drizzle-orm";
import { ChannelType, PermissionFlagsBits } from "discord.js";
import { z } from "zod";
import { getDb, tickets as ticketRows } from "@1964/database";
import { discord } from "../client.js";
import { defineTool, defineModule, guildId, intIn, structured } from "./define.js";

const ticketSummary = z.object({
  id: z.string(),
  channelId: z.string().nullable(),
  ownerUserId: z.string(),
  status: z.string(),
  subject: z.string().nullable(),
  createdAt: z.string(),
  closedAt: z.string().nullable()
});

const tools = [
  defineTool({
    name: "discord_list_tickets",
    description: "List 1964 support tickets stored for this Discord server. Filter by open or closed status and use the result to identify a ticket before taking action. Read-only.",
    annotations: { title: "List support tickets", readOnlyHint: true, openWorldHint: true },
    schema: z.object({
      guild_id: guildId,
      status: z.enum(["open", "closed", "all"]).default("open"),
      limit: intIn(1, 100).default(25)
    }),
    outputSchema: z.object({ tickets: z.array(ticketSummary) }),
    handle: async ({ guild_id, status, limit }) => {
      const predicates = [eq(ticketRows.guildId, guild_id)];
      if (status !== "all") predicates.push(eq(ticketRows.status, status));
      const rows = await getDb().select().from(ticketRows)
        .where(and(...predicates))
        .orderBy(desc(ticketRows.createdAt))
        .limit(limit);
      return structured({
        tickets: rows.map(ticket => ({
          id: ticket.id,
          channelId: ticket.channelId,
          ownerUserId: ticket.ownerUserId,
          status: ticket.status,
          subject: ticket.subject,
          createdAt: ticket.createdAt.toISOString(),
          closedAt: ticket.closedAt?.toISOString() ?? null
        }))
      });
    }
  }),
  defineTool({
    name: "discord_get_ticket_messages",
    description: "Read the latest messages in a ticket channel that belongs to this server. Requires the bot to have View Channel and Read Message History.",
    annotations: { title: "Read ticket messages", readOnlyHint: true, openWorldHint: true },
    schema: z.object({
      guild_id: guildId,
      ticket_id: z.string().uuid(),
      limit: intIn(1, 100).default(25)
    }),
    outputSchema: z.object({
      ticket: ticketSummary,
      messages: z.array(z.object({
        id: z.string(),
        authorId: z.string(),
        author: z.string(),
        content: z.string(),
        createdAt: z.string()
      }))
    }),
    handle: async ({ guild_id, ticket_id, limit }) => {
      const [ticket] = await getDb().select().from(ticketRows).where(and(
        eq(ticketRows.id, ticket_id),
        eq(ticketRows.guildId, guild_id)
      )).limit(1);
      if (!ticket || !ticket.channelId) {
        return { content: [{ type: "text", text: "Ticket not found in this server." }], isError: true };
      }
      const channel = await discord.channels.fetch(ticket.channelId);
      if (!channel || !channel.isTextBased() || !("messages" in channel)) {
        return { content: [{ type: "text", text: "The ticket channel no longer exists or cannot hold messages." }], isError: true };
      }
      const messages = await channel.messages.fetch({ limit });
      return structured({
        ticket: {
          id: ticket.id,
          channelId: ticket.channelId,
          ownerUserId: ticket.ownerUserId,
          status: ticket.status,
          subject: ticket.subject,
          createdAt: ticket.createdAt.toISOString(),
          closedAt: ticket.closedAt?.toISOString() ?? null
        },
        messages: [...messages.values()].reverse().map(message => ({
          id: message.id,
          authorId: message.author.id,
          author: message.author.tag,
          content: message.content,
          createdAt: message.createdAt.toISOString()
        }))
      });
    }
  }),
  defineTool({
    name: "discord_close_ticket",
    description: "Close a 1964 ticket, make the owner's channel posting permission read-only, rename it with a closed- prefix, and update the shared ticket record. This changes server state.",
    annotations: { title: "Close support ticket", readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    schema: z.object({
      guild_id: guildId,
      ticket_id: z.string().uuid(),
      reason: z.string().max(300).optional()
    }),
    outputSchema: z.object({ ok: z.boolean(), ticketId: z.string(), channelId: z.string().nullable(), status: z.string() }),
    handle: async ({ guild_id, ticket_id, reason }) => {
      const [ticket] = await getDb().select().from(ticketRows).where(and(
        eq(ticketRows.id, ticket_id),
        eq(ticketRows.guildId, guild_id),
        eq(ticketRows.status, "open")
      )).limit(1);
      if (!ticket) return { content: [{ type: "text", text: "No open ticket with that ID exists in this server." }], isError: true };
      if (ticket.channelId) {
        const channel = await discord.channels.fetch(ticket.channelId).catch(() => null);
        if (channel && "permissionOverwrites" in channel) {
          await channel.permissionOverwrites.edit(ticket.ownerUserId, { SendMessages: false }, {
            reason: reason || "Ticket closed through 1964 MCP"
          });
          if ("setName" in channel && typeof channel.setName === "function" && !channel.name.startsWith("closed-")) {
            await channel.setName(`closed-${channel.name}`.slice(0, 100), reason || "Ticket closed through 1964 MCP");
          }
        }
      }
      await getDb().update(ticketRows).set({ status: "closed", closedAt: new Date() })
        .where(eq(ticketRows.id, ticket.id));
      return structured({ ok: true, ticketId: ticket.id, channelId: ticket.channelId, status: "closed" });
    }
  }),
  defineTool({
    name: "discord_reopen_ticket",
    description: "Reopen a closed 1964 ticket, restore the owner's channel posting permission, remove the closed- prefix and update the shared ticket record. This changes server state.",
    annotations: { title: "Reopen support ticket", readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    schema: z.object({
      guild_id: guildId,
      ticket_id: z.string().uuid(),
      reason: z.string().max(300).optional()
    }),
    outputSchema: z.object({ ok: z.boolean(), ticketId: z.string(), channelId: z.string().nullable(), status: z.string() }),
    handle: async ({ guild_id, ticket_id, reason }) => {
      const [ticket] = await getDb().select().from(ticketRows).where(and(
        eq(ticketRows.id, ticket_id),
        eq(ticketRows.guildId, guild_id),
        eq(ticketRows.status, "closed")
      )).limit(1);
      if (!ticket) return { content: [{ type: "text", text: "No closed ticket with that ID exists in this server." }], isError: true };
      if (ticket.channelId) {
        const channel = await discord.channels.fetch(ticket.channelId).catch(() => null);
        if (channel && "permissionOverwrites" in channel) {
          await channel.permissionOverwrites.edit(ticket.ownerUserId, { SendMessages: true }, {
            reason: reason || "Ticket reopened through 1964 MCP"
          });
          if ("setName" in channel && typeof channel.setName === "function" && channel.name.startsWith("closed-")) {
            await channel.setName(channel.name.slice("closed-".length), reason || "Ticket reopened through 1964 MCP");
          }
        }
      }
      await getDb().update(ticketRows).set({ status: "open", closedAt: null })
        .where(eq(ticketRows.id, ticket.id));
      return structured({ ok: true, ticketId: ticket.id, channelId: ticket.channelId, status: "open" });
    }
  })
];

export default defineModule(tools);
