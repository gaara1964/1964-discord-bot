import {
  Events,
  EmbedBuilder,
  PermissionFlagsBits,
  type Client,
  type GuildMember,
  type PartialGuildMember,
  type TextChannel
} from "discord.js";
import { eq } from "drizzle-orm";
import { getDb, guildSettings, auditLogs } from "@1964/database";

type ExperienceSettings = {
  autoRoleIds?: string[];
  welcomeMessage?: string;
  goodbyeMessage?: string;
  welcomeBannerUrl?: string;
};

function renderTemplate(template: string, member: GuildMember | PartialGuildMember): string {
  return template
    .replaceAll("{user}", member.user.username)
    .replaceAll("{member}", `<@${member.id}>`)
    .replaceAll("{mention}", `<@${member.id}>`)
    .replaceAll("{server}", member.guild.name)
    .replaceAll("{memberCount}", String(member.guild.memberCount))
    .slice(0, 1900);
}

export function registerGuildMemberEvents(client: Client): void {
  client.on(Events.GuildMemberAdd, async (member: GuildMember) => {
    try {
      const [config] = await getDb().select().from(guildSettings)
        .where(eq(guildSettings.guildId, member.guild.id)).limit(1);
      if (!config) return;

      const settings = (config.settings ?? {}) as ExperienceSettings;
      const autoRoleIds = Array.isArray(settings.autoRoleIds)
        ? [...new Set(settings.autoRoleIds.filter(id => typeof id === "string" && /^\d{15,22}$/.test(id)))]
        : [];

      const assigned: string[] = [];
      for (const roleId of autoRoleIds) {
        const role = await member.guild.roles.fetch(roleId).catch(() => null);
        if (!role || role.managed || role.id === member.guild.id || !role.editable) continue;
        if (role.permissions.has(PermissionFlagsBits.Administrator)) continue;
        await member.roles.add(role, "1964 join auto-role").then(() => assigned.push(role.id))
          .catch(error => console.warn("[auto-role] failed to assign role", roleId, error instanceof Error ? error.message : "unknown error"));
      }

      if (assigned.length) {
        await getDb().insert(auditLogs).values({
          guildId: member.guild.id,
          actorUserId: client.user?.id ?? null,
          action: "member.auto_roles_assigned",
          targetId: member.id,
          metadata: { roleIds: assigned }
        });
      }

      if (config.welcomeChannelId) {
        const channel = await member.guild.channels.fetch(config.welcomeChannelId).catch(() => null);
        if (channel?.isTextBased() && "send" in channel) {
          const message = renderTemplate(
            typeof settings.welcomeMessage === "string" && settings.welcomeMessage.trim()
              ? settings.welcomeMessage
              : "Welcome {mention} to **{server}**! You are member #{memberCount}.",
            member
          );
          const embed = new EmbedBuilder().setColor(0x5865f2).setDescription(message);
          if (typeof settings.welcomeBannerUrl === "string" && /^https:\/\//i.test(settings.welcomeBannerUrl)) {
            embed.setImage(settings.welcomeBannerUrl);
          }
          await (channel as TextChannel).send({
            embeds: [embed],
            allowedMentions: { users: [member.id] }
          });
        }
      }
    } catch (error) {
      console.error("[welcome] member join processing failed", error);
    }
  });

  client.on(Events.GuildMemberRemove, async (member: GuildMember | PartialGuildMember) => {
    try {
      const [config] = await getDb().select().from(guildSettings)
        .where(eq(guildSettings.guildId, member.guild.id)).limit(1);
      if (!config?.goodbyeChannelId) return;
      const settings = (config.settings ?? {}) as ExperienceSettings;
      const channel = await member.guild.channels.fetch(config.goodbyeChannelId).catch(() => null);
      if (channel?.isTextBased() && "send" in channel) {
        const message = renderTemplate(
          typeof settings.goodbyeMessage === "string" && settings.goodbyeMessage.trim()
            ? settings.goodbyeMessage
            : "**{user}** has left **{server}**.",
          member
        );
        await (channel as TextChannel).send({ content: message, allowedMentions: { parse: [] } });
      }
    } catch (error) {
      console.error("[goodbye] member leave processing failed", error);
    }
  });
}
