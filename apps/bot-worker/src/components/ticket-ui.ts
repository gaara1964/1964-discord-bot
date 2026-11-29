import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  type APIButtonComponent,
} from "discord.js";

export type TicketCategoryButton = {
  id: string;
  name: string;
  description?: string | null;
  emoji?: string | null;
};

export type RolePanelOption = {
  roleId: string;
  label: string;
  emoji?: string | null;
};

export function ticketPanelMessage(categories: TicketCategoryButton[] = []) {
  const buttons = categories.slice(0, 25).map(category =>
    new ButtonBuilder()
      .setCustomId(`1964:ticket:open:${category.id}`)
      .setLabel(category.name.slice(0, 80))
      .setEmoji(category.emoji || "🎫")
      .setStyle(ButtonStyle.Primary)
  );

  const rows = [];
  if (buttons.length === 0) {
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId("1964:ticket:create")
        .setLabel("Open a ticket")
        .setEmoji("🎫")
        .setStyle(ButtonStyle.Primary)
    ));
  } else {
    for (let i = 0; i < buttons.length; i += 5) {
      rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons.slice(i, i + 5)));
    }
  }

  const description = categories.length
    ? "Choose the support department that best matches your question. 1964 will create a private channel for you and the relevant support team."
    : "Need help from the team? Open a private support ticket and a staff member will be with you shortly.";

  return {
    embeds: [
      new EmbedBuilder()
        .setColor(0x8b5cf6)
        .setTitle("1964 Support")
        .setDescription(description)
        .setFooter({ text: "1964 • Member support" })
    ],
    components: rows
  };
}

export function rolePanelMessage(
  panelId: string,
  title: string,
  description: string,
  options: RolePanelOption[]
) {
  if (!options.length || options.length > 25) {
    throw new Error("A role panel must contain between 1 and 25 role buttons.");
  }

  const buttons = options.map(option =>
    new ButtonBuilder()
      .setCustomId(`1964:role-panel:${panelId}:${option.roleId}`)
      .setLabel(option.label.slice(0, 80))
      .setStyle(ButtonStyle.Secondary)
      .setEmoji(option.emoji || "🏷️")
  );

  const rows = [];
  for (let i = 0; i < buttons.length; i += 5) {
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons.slice(i, i + 5)));
  }

  return {
    embeds: [
      new EmbedBuilder()
        .setColor(0x8b5cf6)
        .setTitle(title.slice(0, 256))
        .setDescription(description.slice(0, 4000))
        .setFooter({ text: "1964 • Self-service roles · Press again to remove" })
    ],
    components: rows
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
