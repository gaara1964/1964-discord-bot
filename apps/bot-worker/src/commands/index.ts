import {
  ChannelType,
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction
} from "discord.js";
import { and, eq } from "drizzle-orm";
import { getDb, guildSettings, ticketCategories, memberXp } from "@1964/database";
import { ticketPanelMessage } from "../components/ticket-ui";
import { managerCommandDefinitions, handleManagerCommand } from "../features/managerFeatures.js";

export const commandDefinitions = [
  new SlashCommandBuilder().setName("ping").setDescription("Check whether 1964 is responding."),
  new SlashCommandBuilder().setName("about").setDescription("Learn what 1964 can do."),
  new SlashCommandBuilder().setName("help").setDescription("Show member and staff commands."),
  new SlashCommandBuilder().setName("server").setDescription("Show information about this server."),
  new SlashCommandBuilder().setName("userinfo").setDescription("Show information about a server member.")
    .addUserOption(option => option.setName("user").setDescription("Member to inspect").setRequired(false)),
  new SlashCommandBuilder().setName("avatar").setDescription("Show a member's profile picture.")
    .addUserOption(option => option.setName("user").setDescription("Member whose avatar to show").setRequired(false)),
  new SlashCommandBuilder().setName("rules").setDescription("Show this server's rules."),
  new SlashCommandBuilder().setName("rank").setDescription("Show your server XP and level.")
    .addUserOption(option => option.setName("user").setDescription("Member to look up").setRequired(false)),
  new SlashCommandBuilder().setName("support").setDescription("Open the private support ticket menu."),
  new SlashCommandBuilder().setName("report").setDescription("Send a private report to the server staff.")
    .addUserOption(option => option.setName("member").setDescription("Member you are reporting").setRequired(true))
    .addStringOption(option => option.setName("reason").setDescription("What happened?").setMaxLength(1000).setRequired(true)),
  new SlashCommandBuilder().setName("suggest").setDescription("Send a suggestion to the server team.")
    .addStringOption(option => option.setName("suggestion").setDescription("Your idea for the server").setMaxLength(1500).setRequired(true)),
  new SlashCommandBuilder()
    .setName("feature").setDescription("Enable or disable a feature for this server.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(option => option.setName("name").setDescription("Feature to configure").setRequired(true).addChoices(
      {name:"XP and levels",value:"xpEnabled"},
      {name:"Economy",value:"economyEnabled"},
      {name:"Auto-moderation",value:"automodEnabled"},
      {name:"Tickets",value:"ticketsEnabled"},
      {name:"AI assistant",value:"aiEnabled"}
    ))
    .addBooleanOption(option => option.setName("enabled").setDescription("Turn the feature on or off").setRequired(true)),
  new SlashCommandBuilder()
    .setName("ticket-panel")
    .setDescription("Publish the member support ticket panel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption(option => option.setName("channel").setDescription("Text channel for the panel").setRequired(false).addChannelTypes(ChannelType.GuildText)),
  new SlashCommandBuilder()
    .setName("clear").setDescription("Delete a number of recent messages in this channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption(option => option.setName("amount").setDescription("Number of messages (1–100)").setMinValue(1).setMaxValue(100).setRequired(true)),
  new SlashCommandBuilder()
    .setName("slowmode").setDescription("Set the per-member message cooldown in this channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addIntegerOption(option => option.setName("seconds").setDescription("0 disables slowmode; maximum 21600").setMinValue(0).setMaxValue(21600).setRequired(true)),
  new SlashCommandBuilder()
    .setName("announce").setDescription("Publish an announcement in a selected channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption(option => option.setName("channel").setDescription("Where to post").setRequired(true).addChannelTypes(ChannelType.GuildText,ChannelType.GuildAnnouncement))
    .addStringOption(option => option.setName("message").setDescription("Announcement content").setMaxLength(1900).setRequired(true))
].map(command => command.toJSON()).concat(managerCommandDefinitions);

type FeatureKey = "xpEnabled" | "economyEnabled" | "automodEnabled" | "ticketsEnabled" | "aiEnabled";

async function getConfig(guildId: string) {
  const [config] = await getDb().select().from(guildSettings)
    .where(eq(guildSettings.guildId, guildId)).limit(1);
  return config;
}

async function setFeature(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guildId) {
    await interaction.reply({content:"Use this command inside a server.",ephemeral:true});
    return;
  }
  const name = interaction.options.getString("name", true) as FeatureKey;
  const enabled = interaction.options.getBoolean("enabled", true);
  const db = getDb();
  await db.insert(guildSettings).values({guildId:interaction.guildId,[name]:enabled,updatedAt:new Date()})
    .onConflictDoUpdate({target:guildSettings.guildId,set:{[name]:enabled,updatedAt:new Date()}});
  const labels: Record<FeatureKey,string> = {
    xpEnabled:"XP and levels",economyEnabled:"Economy",automodEnabled:"Auto-moderation",ticketsEnabled:"Tickets",aiEnabled:"AI assistant"
  };
  await interaction.reply({content:`${labels[name]} has been **${enabled ? "enabled" : "disabled"}** for this server.`,ephemeral:true});
}

async function publishTicketPanel(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guildId) {
    await interaction.reply({content:"Use this command inside a server.",ephemeral:true});
    return;
  }
  const config = await getConfig(interaction.guildId);
  if (!config?.ticketsEnabled) {
    await interaction.reply({content:"Enable Tickets in the 1964 dashboard first.",ephemeral:true});
    return;
  }
  if (!interaction.guild) {
    await interaction.reply({content:"Use this command inside a server.",ephemeral:true});
    return;
  }
  const selectedChannel = interaction.options.getChannel("channel");
  const channel = await interaction.guild.channels.fetch(selectedChannel?.id ?? interaction.channelId).catch(() => null);
  if (!channel?.isTextBased() || !("send" in channel)) {
    await interaction.reply({content:"Choose a text channel for the panel.",ephemeral:true});
    return;
  }
  const categories = await getDb().select().from(ticketCategories).where(and(
    eq(ticketCategories.guildId, interaction.guildId),
    eq(ticketCategories.enabled, true)
  ));
  await channel.send(ticketPanelMessage(categories));
  await interaction.reply({content:`Ticket panel published in <#${channel.id}>.`,ephemeral:true});
}

async function showSupportMenu(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guildId) {
    await interaction.reply({content:"Use this command inside a server.",ephemeral:true});
    return;
  }
  const config = await getConfig(interaction.guildId);
  if (!config?.ticketsEnabled) {
    await interaction.reply({content:"The support system is currently unavailable. Please contact a moderator.",ephemeral:true});
    return;
  }
  const categories = await getDb().select().from(ticketCategories).where(and(
    eq(ticketCategories.guildId, interaction.guildId),
    eq(ticketCategories.enabled, true)
  ));
  await interaction.reply({
    content:"Choose the team you need. 1964 will open a private support channel for you.",
    ...ticketPanelMessage(categories),
    ephemeral:true
  });
}

const handlers: Record<string,(interaction:ChatInputCommandInteraction)=>Promise<void>> = {
  async ping(interaction) {
    await interaction.reply({content:`Pong! Gateway latency: ${Math.max(0,Math.round(interaction.client.ws.ping))} ms.`,ephemeral:true});
  },
  async about(interaction) {
    const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle("1964")
      .setDescription("A Discord administration platform for moderation, server tools, welcome flows, tickets, self-roles, and customer support.")
      .addFields({name:"Platform",value:"Discord Gateway + Neon PostgreSQL",inline:true},{name:"Support",value:"Tickets + automatic replies",inline:true})
      .setFooter({text:"1964 • Built for your community"});
    await interaction.reply({embeds:[embed],ephemeral:true});
  },
  async help(interaction) {
    const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle("1964 Command Guide")
      .setDescription("Member commands are available to everyone. Staff commands require the matching Discord permission.")
      .addFields(
        {name:"Member commands",value:"`/support` open private support · `/rules` view rules · `/report` contact staff · `/suggest` submit an idea · `/userinfo` member details · `/avatar` profile picture · `/rank` XP status",inline:false},
        {name:"Server commands",value:"`/ping` health · `/server` server details · `/about` about 1964",inline:false},
        {name:"Staff commands",value:"`/clear` or `/purge` delete recent messages · `/slowmode` cooldown · `/lock channel`, `/lock unlock`, `/lock lockdown`, `/lock unlockall` · `/announce` publish news · `/feature` configure modules",inline:false},
        {name:"Tickets and roles",value:"`/setup_server` initial setup · `/ticket_setup` · `/ticket_option_add`, `/ticket_option_remove`, `/ticket_options`, `/ticket_panel` · `/ticket_summary`, `/ticket_ai_reply`, `/ticket_add_user`, `/ticket_remove_user`, `/ticket_rename` · `/role_panel` · `/selfrole_category_add/remove` · `/selfrole_role_add/remove`",inline:false},
        {name:"Commerce and safety",value:"`/giveaway_create`, `/giveaway_reroll` · `/order_create`, `/order_status`, `/customer_add` · `/warn`, `/timeout` · `/trap set/unset/duration/immune/list` · `/backup_create` · `/welcome_setup`, `/welcome_test` · `/set_chat_channel`, `/ai_context_channels`",inline:false}
      )
      .setFooter({text:"Owner AI tools require BOT_OWNER_IDS and an AI provider key. See the 1964 dashboard for website controls."});
    await interaction.reply({embeds:[embed],ephemeral:true});
  },
  async server(interaction) {
    if (!interaction.guild) {
      await interaction.reply({content:"Use this command inside a server.",ephemeral:true});
      return;
    }
    const guild = interaction.guild;
    const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle(guild.name)
      .setThumbnail(guild.iconURL({size:256}) ?? null)
      .addFields(
        {name:"Members",value:String(guild.memberCount),inline:true},
        {name:"Channels",value:String(guild.channels.cache.size),inline:true},
        {name:"Roles",value:String(guild.roles.cache.size),inline:true},
        {name:"Server ID",value:guild.id,inline:true},
        {name:"Created",value:`<t:${Math.floor(guild.createdTimestamp/1000)}:D>`,inline:true}
      );
    await interaction.reply({embeds:[embed],ephemeral:true});
  },
  async userinfo(interaction) {
    const user = interaction.options.getUser("user") ?? interaction.user;
    const guild = interaction.guild;
    const member = guild ? await guild.members.fetch(user.id).catch(() => null) : null;
    const roles = member
      ? member.roles.cache.filter(role => role.id !== guild!.id).map(role => role.toString()).slice(0, 15).join(" ")
      : "Not a member of this server";
    const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle(user.tag)
      .setThumbnail(user.displayAvatarURL({size:256}))
      .addFields(
        {name:"User ID",value:user.id,inline:true},
        {name:"Bot account",value:user.bot ? "Yes" : "No",inline:true},
        {name:"Account created",value:`<t:${Math.floor(user.createdTimestamp/1000)}:R>`,inline:true},
        ...(member ? [
          {name:"Joined server",value:member.joinedTimestamp ? `<t:${Math.floor(member.joinedTimestamp/1000)}:R>` : "Unknown",inline:true},
          {name:"Nickname",value:member.nickname || "None",inline:true},
          {name:"Roles",value:roles || "No additional roles",inline:false}
        ] : [])
      );
    await interaction.reply({embeds:[embed],ephemeral:true});
  },
  async avatar(interaction) {
    const user = interaction.options.getUser("user") ?? interaction.user;
    const url = user.displayAvatarURL({size:1024});
    const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle(`${user.username}'s avatar`).setImage(url);
    await interaction.reply({embeds:[embed],ephemeral:true});
  },
  async rules(interaction) {
    if (!interaction.guildId) {
      await interaction.reply({content:"Use this command inside a server.",ephemeral:true});
      return;
    }
    const config = await getConfig(interaction.guildId);
    const settings = (config?.settings ?? {}) as Record<string,unknown>;
    const rulesText = typeof settings.rulesText === "string" ? settings.rulesText.trim() : "";
    if (!rulesText) {
      await interaction.reply({content:"The server rules have not been configured yet. Ask a moderator to add them in the 1964 dashboard.",ephemeral:true});
      return;
    }
    const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle(`${interaction.guild?.name ?? "Server"} • Rules`)
      .setDescription(rulesText.slice(0,4000));
    await interaction.reply({embeds:[embed],ephemeral:true});
  },
  async rank(interaction) {
    if (!interaction.guildId) {
      await interaction.reply({content:"Use this command inside a server.",ephemeral:true});
      return;
    }
    const user = interaction.options.getUser("user") ?? interaction.user;
    const [row] = await getDb().select().from(memberXp).where(and(
      eq(memberXp.guildId, interaction.guildId),
      eq(memberXp.userId, user.id)
    )).limit(1);
    const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle(`${user.username}'s server rank`)
      .setThumbnail(user.displayAvatarURL({size:128}))
      .addFields(
        {name:"XP",value:String(row?.xp ?? 0),inline:true},
        {name:"Level",value:String(row?.level ?? 0),inline:true}
      );
    await interaction.reply({embeds:[embed],ephemeral:true});
  },
  async support(interaction) { await showSupportMenu(interaction); },
  async report(interaction) {
    if (!interaction.guildId || !interaction.guild) {
      await interaction.reply({content:"Use this command inside a server.",ephemeral:true});
      return;
    }
    const member = interaction.options.getUser("member",true);
    const reason = interaction.options.getString("reason",true).slice(0,1000);
    const config = await getConfig(interaction.guildId);
    if (!config?.logChannelId) {
      await interaction.reply({content:"The staff report channel has not been configured. Please contact a moderator directly.",ephemeral:true});
      return;
    }
    const channel = await interaction.guild.channels.fetch(config.logChannelId).catch(() => null);
    if (!channel?.isTextBased() || !("send" in channel)) {
      await interaction.reply({content:"The staff report channel is unavailable. Please contact a moderator directly.",ephemeral:true});
      return;
    }
    const embed = new EmbedBuilder().setColor(0xf59e0b).setTitle("Member report")
      .addFields(
        {name:"Reported member",value:`<@${member.id}> (${member.id})`,inline:false},
        {name:"Reported by",value:`<@${interaction.user.id}>`,inline:true},
        {name:"Channel",value:interaction.channel ? `<#${interaction.channel.id}>` : "Unknown",inline:true},
        {name:"Reason",value:reason,inline:false}
      ).setTimestamp();
    await channel.send({embeds:[embed],allowedMentions:{users:[]}});
    await interaction.reply({content:"Your report was sent privately to the server staff. Thank you.",ephemeral:true});
  },
  async suggest(interaction) {
    if (!interaction.guildId || !interaction.guild) {
      await interaction.reply({content:"Use this command inside a server.",ephemeral:true});
      return;
    }
    const suggestion = interaction.options.getString("suggestion",true).slice(0,1500);
    const config = await getConfig(interaction.guildId);
    const settings = (config?.settings ?? {}) as Record<string,unknown>;
    const channelId = typeof settings.suggestionChannelId === "string" ? settings.suggestionChannelId : "";
    if (!channelId) {
      await interaction.reply({content:"The suggestions channel has not been configured yet.",ephemeral:true});
      return;
    }
    const channel = await interaction.guild.channels.fetch(channelId).catch(() => null);
    if (!channel?.isTextBased() || !("send" in channel)) {
      await interaction.reply({content:"The suggestions channel is unavailable. Please contact a moderator.",ephemeral:true});
      return;
    }
    const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle("New community suggestion")
      .setDescription(suggestion).setFooter({text:`Submitted by ${interaction.user.tag}`}).setTimestamp();
    const posted = await channel.send({embeds:[embed],allowedMentions:{parse:[]}});
    await posted.react("👍").catch(() => undefined);
    await posted.react("👎").catch(() => undefined);
    await interaction.reply({content:"Your suggestion has been submitted. Thank you for helping improve the server.",ephemeral:true});
  },
  async clear(interaction) {
    const amount = interaction.options.getInteger("amount",true);
    const channel = interaction.channel;
    if (!channel || !("bulkDelete" in channel) || typeof channel.bulkDelete !== "function") {
      await interaction.reply({content:"This command only works in a text channel.",ephemeral:true});
      return;
    }
    await interaction.deferReply({ephemeral:true});
    const deleted = await channel.bulkDelete(amount,true);
    await interaction.editReply(`Deleted ${deleted.size} recent message(s). Messages older than 14 days are skipped by Discord.`);
  },
  async slowmode(interaction) {
    const seconds = interaction.options.getInteger("seconds",true);
    const channel = interaction.channel;
    if (!channel || !("setRateLimitPerUser" in channel) || typeof channel.setRateLimitPerUser !== "function") {
      await interaction.reply({content:"This channel does not support slowmode.",ephemeral:true});
      return;
    }
    await channel.setRateLimitPerUser(seconds, `Changed by ${interaction.user.tag} through 1964`);
    await interaction.reply({content:seconds === 0 ? "Slowmode disabled." : `Slowmode set to ${seconds} seconds.`,ephemeral:true});
  },
  async lock(interaction) {
    const guild = interaction.guild;
    const channel = interaction.channel;
    if (!guild || !channel || !("permissionOverwrites" in channel)) {
      await interaction.reply({content:"This command only works in a server channel.",ephemeral:true});
      return;
    }
    await channel.permissionOverwrites.edit(guild.roles.everyone,{SendMessages:false}, {reason:`Locked by ${interaction.user.tag} through 1964`});
    await interaction.reply({content:"🔒 This channel is now locked for regular members.",ephemeral:true});
  },
  async unlock(interaction) {
    const guild = interaction.guild;
    const channel = interaction.channel;
    if (!guild || !channel || !("permissionOverwrites" in channel)) {
      await interaction.reply({content:"This command only works in a server channel.",ephemeral:true});
      return;
    }
    await channel.permissionOverwrites.edit(guild.roles.everyone,{SendMessages:null}, {reason:`Unlocked by ${interaction.user.tag} through 1964`});
    await interaction.reply({content:"🔓 Regular members can send messages in this channel again.",ephemeral:true});
  },
  async announce(interaction) {
    if (!interaction.guild) {
      await interaction.reply({content:"Use this command inside a server.",ephemeral:true});
      return;
    }
    const selectedChannel = interaction.options.getChannel("channel",true);
    const channel = await interaction.guild.channels.fetch(selectedChannel.id).catch(() => null);
    const message = interaction.options.getString("message",true);
    if (!channel?.isTextBased() || !("send" in channel)) {
      await interaction.reply({content:"Choose a text or announcement channel.",ephemeral:true});
      return;
    }
    await channel.send({
      embeds:[new EmbedBuilder().setColor(0x8b5cf6).setDescription(message).setFooter({text:`Announcement by ${interaction.user.tag}`}).setTimestamp()],
      allowedMentions:{parse:[]}
    });
    await interaction.reply({content:`Announcement published in <#${channel.id}>.`,ephemeral:true});
  },
  setFeature,
  "ticket-panel": publishTicketPanel
};

export async function handleCommand(interaction: ChatInputCommandInteraction): Promise<void> {
  if (await handleManagerCommand(interaction)) return;
  const handler = handlers[interaction.commandName];
  if (!handler) {
    await interaction.reply({content:"That command is not available yet.",ephemeral:true});
    return;
  }
  await handler(interaction);
}
