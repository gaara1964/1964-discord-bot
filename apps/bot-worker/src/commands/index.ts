import { EmbedBuilder, PermissionFlagsBits, SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import { getDb, guildSettings } from "@1964/database";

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
    .addBooleanOption(option => option.setName("enabled").setDescription("Turn the feature on or off").setRequired(true))
].map(command => command.toJSON());

type FeatureKey = "xpEnabled" | "economyEnabled" | "automodEnabled" | "ticketsEnabled" | "aiEnabled";

async function setFeature(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guildId) {
    await interaction.reply({content:"Use this command inside a server.",ephemeral:true});
    return;
  }
  const name = interaction.options.getString("name", true) as FeatureKey;
  const enabled = interaction.options.getBoolean("enabled", true);
  const values: Record<FeatureKey, boolean> = {
    xpEnabled: false, economyEnabled: false, automodEnabled: false, ticketsEnabled: false, aiEnabled: false
  };
  values[name] = enabled;
  const db = getDb();
  await db.insert(guildSettings).values({guildId:interaction.guildId,[name]:enabled,updatedAt:new Date()})
    .onConflictDoUpdate({target:guildSettings.guildId,set:{[name]:enabled,updatedAt:new Date()}});
  const labels: Record<FeatureKey,string> = {
    xpEnabled:"XP and levels",economyEnabled:"Economy",automodEnabled:"Auto-moderation",ticketsEnabled:"Tickets",aiEnabled:"AI assistant"
  };
  await interaction.reply({content:`${labels[name]} has been **${enabled ? "enabled" : "disabled"}** for this server.`,ephemeral:true});
}

const handlers: Record<string,(interaction:ChatInputCommandInteraction)=>Promise<void>> = {
  async ping(interaction) {
    await interaction.reply({content:`Pong! Gateway latency: ${Math.max(0,Math.round(interaction.client.ws.ping))} ms.`,ephemeral:true});
  },
  async about(interaction) {
    const embed = new EmbedBuilder().setColor(0x8b5cf6).setTitle("1964")
      .setDescription("A multi-purpose Discord bot for moderation, economy, XP, tickets, and AI.")
      .addFields({name:"Architecture",value:"Persistent Gateway worker + Neon PostgreSQL",inline:true},{name:"Release",value:"Foundation",inline:true})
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
  setFeature
};

export async function handleCommand(interaction: ChatInputCommandInteraction): Promise<void> {
  const handler = handlers[interaction.commandName];
  if (!handler) {
    await interaction.reply({content:"That command is not available yet.",ephemeral:true});
    return;
  }
  await handler(interaction);
}
