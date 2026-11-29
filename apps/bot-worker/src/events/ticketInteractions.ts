import {
  ChannelType,
  Events,
  PermissionFlagsBits,
  type ButtonInteraction,
  type Client,
  type OverwriteResolvable
} from "discord.js";
import { and, eq } from "drizzle-orm";
import { getDb, guildSettings, tickets } from "@1964/database";
import { ticketCloseRow } from "../components/ticket-ui";

type TicketSettings = {
  ticketSupportRoleId?: string | null;
  ticketCategoryId?: string | null;
};

export function registerTicketInteractions(client: Client): void {
  client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.isButton()) return;
    if (interaction.customId !== "1964:ticket:create" && interaction.customId !== "1964:ticket:close") return;
    try {
      if (!interaction.guild) {
        await interaction.reply({ content: "Tickets can only be used inside a server.", ephemeral: true });
        return;
      }
      if (interaction.customId === "1964:ticket:create") {
        await openTicket(interaction);
      } else {
        await closeTicket(interaction);
      }
    } catch (error) {
      console.error("[tickets] button interaction failed", error);
      const response = { content: "The ticket operation failed. Check the bot's channel permissions and try again.", ephemeral: true };
      if (interaction.replied || interaction.deferred) await interaction.followUp(response).catch(() => undefined);
      else await interaction.reply(response).catch(() => undefined);
    }
  });
}

async function getTicketConfig(guildId: string) {
  const [config] = await getDb().select().from(guildSettings)
    .where(eq(guildSettings.guildId, guildId)).limit(1);
  return config;
}

async function openTicket(interaction: ButtonInteraction): Promise<void> {
  const guild = interaction.guild!;
  const config = await getTicketConfig(guild.id);
  if (!config?.ticketsEnabled) {
    await interaction.reply({ content: "The ticket system is not enabled for this server.", ephemeral: true });
    return;
  }

  const [existing] = await getDb().select().from(tickets).where(and(
    eq(tickets.guildId, guild.id),
    eq(tickets.ownerUserId, interaction.user.id),
    eq(tickets.status, "open")
  )).limit(1);

  if (existing?.channelId) {
    await interaction.reply({ content: `You already have an open ticket: <#${existing.channelId}>`, ephemeral: true });
    return;
  }

  await interaction.deferReply({ ephemeral: true });
  const settings = (config.settings ?? {}) as TicketSettings;
  const permissionOverwrites: OverwriteResolvable[] = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: interaction.user.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles
      ]
    },
    {
      id: clientUserId(interaction),
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.ManageChannels
      ]
    }
  ];
  if (settings.ticketSupportRoleId) {
    permissionOverwrites.push({
      id: settings.ticketSupportRoleId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory
      ]
    });
  }

  const safeName = interaction.user.username.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 40) || "member";
  const channel = await guild.channels.create({
    name: `ticket-${safeName}`,
    type: ChannelType.GuildText,
    parent: settings.ticketCategoryId || undefined,
    permissionOverwrites,
    reason: `Support ticket opened by ${interaction.user.tag}`
  });

  await getDb().insert(tickets).values({
    guildId: guild.id,
    channelId: channel.id,
    ownerUserId: interaction.user.id,
    status: "open",
    subject: "Member support"
  });

  await channel.send({
    content: `Welcome <@${interaction.user.id}>. Please describe the issue and a staff member will respond.`,
    components: ticketCloseRow(),
    allowedMentions: { users: [interaction.user.id] }
  });
  await interaction.editReply({ content: `Your private ticket is ready: <#${channel.id}>` });
}

function clientUserId(interaction: ButtonInteraction): string {
  const id = interaction.client.user?.id;
  if (!id) throw new Error("Bot client is not ready.");
  return id;
}

async function closeTicket(interaction: ButtonInteraction): Promise<void> {
  const guild = interaction.guild!;
  const [ticket] = await getDb().select().from(tickets).where(and(
    eq(tickets.guildId, guild.id),
    eq(tickets.channelId, interaction.channelId || ""),
    eq(tickets.status, "open")
  )).limit(1);

  if (!ticket) {
    await interaction.reply({ content: "This ticket is already closed or was not created by 1964.", ephemeral: true });
    return;
  }

  const config = await getTicketConfig(guild.id);
  const settings = (config?.settings ?? {}) as TicketSettings;
  const member = await guild.members.fetch(interaction.user.id);
  const isOwner = ticket.ownerUserId === interaction.user.id;
  const isManager = member.permissions.has(PermissionFlagsBits.ManageChannels);
  const isSupport = Boolean(settings.ticketSupportRoleId && member.roles.cache.has(settings.ticketSupportRoleId));
  if (!isOwner && !isManager && !isSupport) {
    await interaction.reply({ content: "Only the ticket owner or support staff can close this ticket.", ephemeral: true });
    return;
  }

  await interaction.deferReply();
  const channel = interaction.channel;
  if (channel && "permissionOverwrites" in channel) {
    await channel.permissionOverwrites.edit(ticket.ownerUserId, { SendMessages: false }).catch(() => undefined);
    if ("setName" in channel) {
      const closedName = channel.name.startsWith("closed-") ? channel.name : `closed-${channel.name}`.slice(0, 95);
      await channel.setName(closedName).catch(() => undefined);
    }
  }
  await getDb().update(tickets).set({ status: "closed", closedAt: new Date() })
    .where(eq(tickets.id, ticket.id));
  await interaction.editReply({ content: `Ticket closed by <@ ${interaction.user.id}>. This channel is now read-only.` });
}
