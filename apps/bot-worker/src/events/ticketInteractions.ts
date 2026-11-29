import {
  ChannelType,
  Events,
  PermissionFlagsBits,
  type ButtonInteraction,
  type Client,
  type OverwriteResolvable
} from "discord.js";
import { and, eq } from "drizzle-orm";
import { getDb, guildSettings, tickets, ticketCategories, rolePanels } from "@1964/database";
import { ticketCloseRow } from "../components/ticket-ui";

type TicketSettings = {
  ticketSupportRoleId?: string | null;
  ticketCategoryId?: string | null;
};

const SELF_ASSIGN_BLOCKED_PERMISSIONS = [
  PermissionFlagsBits.Administrator,
  PermissionFlagsBits.ManageGuild,
  PermissionFlagsBits.ManageRoles,
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.ManageWebhooks,
  PermissionFlagsBits.ManageMessages,
  PermissionFlagsBits.ManageThreads,
  PermissionFlagsBits.ModerateMembers,
  PermissionFlagsBits.KickMembers,
  PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.MentionEveryone
];

export function registerTicketInteractions(client: Client): void {
  client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.isButton()) return;
    const isTicketButton =
      interaction.customId === "1964:ticket:create" ||
      interaction.customId === "1964:ticket:close" ||
      interaction.customId.startsWith("1964:ticket:open:");
    const isRolePanelButton = interaction.customId.startsWith("1964:role-panel:");
    if (!isTicketButton && !isRolePanelButton) return;

    try {
      if (!interaction.guild) {
        await interaction.reply({ content: "This button can only be used inside a server.", ephemeral: true });
        return;
      }
      if (isRolePanelButton) {
        await toggleSelfRole(interaction);
        return;
      }
      if (interaction.customId === "1964:ticket:close") {
        await closeTicket(interaction);
      } else {
        const categoryId = interaction.customId.startsWith("1964:ticket:open:")
          ? interaction.customId.slice("1964:ticket:open:".length)
          : null;
        await openTicket(interaction, categoryId);
      }
    } catch (error) {
      console.error("[community-buttons] interaction failed", error);
      const response = {
        content: "That action could not be completed. Check the bot's permissions and try again.",
        ephemeral: true
      };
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

async function openTicket(interaction: ButtonInteraction, categoryId: string | null): Promise<void> {
  const guild = interaction.guild!;
  const config = await getTicketConfig(guild.id);
  if (!config?.ticketsEnabled) {
    await interaction.reply({ content: "The ticket system is not enabled for this server.", ephemeral: true });
    return;
  }

  const category = categoryId
    ? (await getDb().select().from(ticketCategories).where(and(
        eq(ticketCategories.id, categoryId),
        eq(ticketCategories.guildId, guild.id),
        eq(ticketCategories.enabled, true)
      )).limit(1))[0]
    : undefined;

  if (categoryId && !category) {
    await interaction.reply({ content: "That support category is no longer available. Ask a server administrator to republish the ticket panel.", ephemeral: true });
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
  const supportRoleId = category?.supportRoleId || settings.ticketSupportRoleId || null;
  const parentCategoryId = category?.categoryChannelId || settings.ticketCategoryId || undefined;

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
  if (supportRoleId) {
    permissionOverwrites.push({
      id: supportRoleId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory
      ]
    });
  }

  const categorySlug = (category?.name || "support").toLowerCase()
    .replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "support";
  const userSlug = interaction.user.username.toLowerCase()
    .replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").slice(0, 24) || "member";
  const channel = await guild.channels.create({
    name: `ticket-${categorySlug}-${userSlug}`.slice(0, 95),
    type: ChannelType.GuildText,
    parent: parentCategoryId,
    permissionOverwrites,
    reason: `Support ticket opened by ${interaction.user.tag}`
  });

  const [ticket] = await getDb().insert(tickets).values({
    guildId: guild.id,
    channelId: channel.id,
    ownerUserId: interaction.user.id,
    categoryId: category?.id ?? null,
    status: "open",
    subject: category?.name || "Member support"
  }).returning({ id: tickets.id });

  const welcomeMessage = category?.description?.trim()
    ? category.description.slice(0, 1500)
    : "Please describe your question or issue. A staff member will reply here as soon as possible.";
  await channel.send({
    content: [
      `Welcome <@${interaction.user.id}>.`,
      category ? `**Department:** ${category.name}` : "",
      supportRoleId ? `<@&${supportRoleId}> a new ticket needs attention.` : "The support team has been notified.",
      welcomeMessage,
      `Ticket reference: \`${ticket.id.slice(0, 8).toUpperCase()}\``
    ].filter(Boolean).join("\n\n"),
    components: ticketCloseRow(),
    allowedMentions: {
      users: [interaction.user.id],
      roles: supportRoleId ? [supportRoleId] : []
    }
  });
  await getDb().insert((await import("@1964/database")).auditLogs).values({
    guildId: guild.id,
    actorUserId: interaction.user.id,
    action: "ticket.created",
    targetId: channel.id,
    metadata: { ticketId: ticket.id, categoryId: category?.id ?? null }
  });
  await interaction.editReply({ content: `Your private ticket is ready: <#${channel.id}>` });
}

function clientUserId(interaction: ButtonInteraction): string {
  const id = interaction.client.user?.id;
  if (!id) throw new Error("Bot client is not ready.");
  return id;
}

async function toggleSelfRole(interaction: ButtonInteraction): Promise<void> {
  const parts = interaction.customId.split(":");
  const panelId = parts[2] || "";
  const roleId = parts[3] || "";
  const guild = interaction.guild!;
  const [panel] = await getDb().select().from(rolePanels).where(and(
    eq(rolePanels.id, panelId),
    eq(rolePanels.guildId, guild.id),
    eq(rolePanels.enabled, true)
  )).limit(1);
  if (!panel) {
    await interaction.reply({ content: "This role menu is no longer active.", ephemeral: true });
    return;
  }

  const options = Array.isArray(panel.options) ? panel.options as Array<{roleId?:string;label?:string}> : [];
  if (!options.some(option => option.roleId === roleId)) {
    await interaction.reply({ content: "That role is not part of this role menu.", ephemeral: true });
    return;
  }

  await interaction.deferReply({ ephemeral: true });
  const role = await guild.roles.fetch(roleId).catch(() => null);
  if (!role || role.id === guild.id || role.managed || !role.editable) {
    await interaction.editReply("That role can no longer be self-assigned. Contact a server administrator.");
    return;
  }
  if (role.permissions.any(SELF_ASSIGN_BLOCKED_PERMISSIONS)) {
    await interaction.editReply("This role has staff-level permissions and cannot be self-assigned.");
    return;
  }

  const member = await guild.members.fetch(interaction.user.id);
  if (member.roles.cache.has(role.id)) {
    await member.roles.remove(role, "Self-service role button");
    await interaction.editReply(`Removed **${role.name}** from your roles.`);
  } else {
    await member.roles.add(role, "Self-service role button");
    await interaction.editReply(`Added **${role.name}** to your roles.`);
  }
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
  const category = ticket.categoryId
    ? (await getDb().select().from(ticketCategories).where(and(
        eq(ticketCategories.id, ticket.categoryId),
        eq(ticketCategories.guildId, guild.id)
      )).limit(1))[0]
    : undefined;
  const supportRoleId = category?.supportRoleId || settings.ticketSupportRoleId;
  const member = await guild.members.fetch(interaction.user.id);
  const isOwner = ticket.ownerUserId === interaction.user.id;
  const isManager = member.permissions.has(PermissionFlagsBits.ManageChannels);
  const isSupport = Boolean(supportRoleId && member.roles.cache.has(supportRoleId));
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
  await interaction.editReply(`Ticket closed by <@${interaction.user.id}>. This channel is now read-only.`);
}
