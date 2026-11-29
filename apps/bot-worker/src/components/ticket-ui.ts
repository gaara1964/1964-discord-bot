import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";

export function ticketPanelMessage() {
  return {
    embeds: [
      new EmbedBuilder()
        .setColor(0x8b5cf6)
        .setTitle("1964 Support")
        .setDescription("Need help from the team? Open a private support ticket and a staff member will be with you shortly.")
        .setFooter({ text: "1964 • Member support" })
    ],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId("1964:ticket:create")
          .setLabel("Open a ticket")
          .setEmoji("🎫")
          .setStyle(ButtonStyle.Primary)
      )
    ]
  };
}

export function ticketCloseRow() {
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId("1964:ticket:close")
        .setLabel("Close ticket")
        .setEmoji("🔒")
        .setStyle(ButtonStyle.Danger)
    )
  ];
}
