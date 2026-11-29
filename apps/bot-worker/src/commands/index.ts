import {
  ChannelType,
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction
} from "discord.js";
import { eq } from "drizzle-orm";
import { getDb, guildSettings } from "@1964/database";
import { ticketPanelMessage } from "../components/ticket-ui";

export const commandDefinitions = [
  new SlashCommandBuilder().setName("ping").setDescription("Check whether 1964 is responding."),
  new SlashCommandBuilder().setName("about").setDescription("Learn what 1964 can do."),
  new SlashCommandBuilder().setName("server").setDescription("Show information about this server."),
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
    .addChannelOption(option => option.setName("channel").setDescription("Text channel for the panel").setRequired(false).addChannelTypes(ChannelType.GuildText))
].map(command => command.toJSON());

type FeatureKey = "xpEnabled" | "economyEnabled" | "automodEnabled" | "ticketsEnabled" | "aiEnabled";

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
  const [config] = await getDb().select().from(guildSettings)
    .where(eq(guildSettings.guildId, interaction.guildId)).limit(1);
  if (!config?.ticketsEnabled) {
    await interaction.reply({content:"Enable Tickets in the 1964 dashboard first.",ephemeral:true});
    return;
  }
  const channel = interaction.options.getChannel("channel") ?? interaction.channel;
  if (!channel?.isTextBased() || !("send" in channel)) {
    await interaction.reply({content:"Choose a text channel for the ticket panel.",ephemeral:true});
    return;
  }
  await channel.send(ticketPanelMessage());
  await interaction.reply({content:`Ticket panel published in <#${channel.id}>.`,ephemeral:true});
}

const handlers: Record<string,(interaction:ChatInputCommandInteraction)=>Promise<void>> = {
  async ping(interaction) {
    await interaction.reply({content:`Pong! Gateway latency: ${Math.max(0,Math.round(interaction.client.ws.ping))} ms.`,ephemeral:true});
  },
  async about(interaction) {
    const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle("1964")
      .setDescription("A Discord administration platform for moderation, server tools, welcome flows, tickets, and custom commands.")
      .addFields({name:"Architecture",value:"Discord Gateway + Neon PostgreSQL",inline:true},{name:"Release",value:"Admin foundation",inline:true})
      .setFooter({text:"1964 • Built for your community"});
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
        {name:"Server ID",value:guild.id,inline:true},
        {name:"Created",value:`<t:${Math.floor(guild.createdTimestamp/1000)}:D>`,inline:true}
      );
    await interaction.reply({embeds:[embed],ephemeral:true});
  },
  setFeature,
  "ticket-panel": publishTicketPanel
};

export async function handleCommand(interaction: ChatInputCommandInteraction): Promise<void> {
  const handler = handlers[interaction.commandName];
  if (!handler) {
    await interaction.reply({content:"That command is not available yet.",ephemeral:true});
    return;
  }
  await handler(interaction);
}
