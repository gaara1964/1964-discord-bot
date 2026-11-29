import { createServer } from "node:http";
import { Client, Events, GatewayIntentBits, Partials } from "discord.js";
import { closeDb, getDb, guildSettings } from "@1964/database";
import { env, privilegedIntents } from "./env";
import { commandDefinitions } from "./commands";
import { registerGuildCreate } from "./events/guildCreate";
import { registerInteractionCreate } from "./events/interactionCreate";
import { registerMessageCreate } from "./events/messageCreate";
import { registerGuildMemberEvents } from "./events/guildMembers";
import { startJobProcessor } from "./jobs/processor";

const intents: GatewayIntentBits[] = [
  GatewayIntentBits.Guilds,
  GatewayIntentBits.GuildMessages
];
if (privilegedIntents.guildMembers) intents.push(GatewayIntentBits.GuildMembers);
if (privilegedIntents.messageContent) intents.push(GatewayIntentBits.MessageContent);

const client = new Client({
  intents,
  partials: [Partials.Channel, Partials.Message, Partials.GuildMember]
});

// Render Free uses a web service for this persistent Gateway process.
// The endpoint provides health checks; it is not a Discord interaction endpoint.
const healthServer = createServer((request, response) => {
  const pathname = (request.url ?? "/").split("?")[0];
  if (request.method !== "GET" || pathname !== "/healthz") {
    response.writeHead(404, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: "not_found" }));
    return;
  }
  response.writeHead(200, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  response.end(JSON.stringify({
    status: "ok",
    discordReady: client.isReady(),
    guildCount: client.guilds.cache.size,
    uptimeSeconds: Math.floor(process.uptime())
  }));
});

const port = Number(process.env.PORT ?? 10000);
healthServer.listen(port, "0.0.0.0", () => {
  console.info(`[health] listening on port ${port}`);
});

client.once(Events.ClientReady, readyClient => {
  console.info(`[ready] logged in as ${readyClient.user.tag}`);
  console.info(`[ready] serving ${readyClient.guilds.cache.size} guild(s)`);
  void getDb().insert(guildSettings).values(
    readyClient.guilds.cache.map(guild => ({ guildId: guild.id }))
  ).onConflictDoNothing({ target: guildSettings.guildId })
    .then(() => console.info("[guilds] settings rows synchronised"))
    .catch(error => console.error("[guilds] startup sync failed", error));
  void readyClient.application.commands.set(commandDefinitions)
    .then(commands => console.info(`[commands] registered ${commands.size} global commands`))
    .catch(error => console.error("[commands] global registration failed", error));
});

registerGuildCreate(client);
registerInteractionCreate(client);
registerMessageCreate(client);
if (privilegedIntents.guildMembers) registerGuildMemberEvents(client);

const stopJobs = startJobProcessor(client);
let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`[shutdown] received ${signal}`);
  stopJobs();
  client.destroy();
  await new Promise<void>(resolve => healthServer.close(() => resolve()));
  await closeDb().catch(error => console.error("[shutdown] database close failed", error));
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

client.login(env.DISCORD_TOKEN).catch(async error => {
  console.error("[startup] Discord login failed", error);
  stopJobs();
  healthServer.close();
  await closeDb().catch(() => undefined);
  process.exit(1);
});
