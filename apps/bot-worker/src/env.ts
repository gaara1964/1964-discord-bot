import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });
const schema = z.object({
  DISCORD_TOKEN: z.string().min(1),
  DISCORD_CLIENT_ID: z.string().min(1),
  DISCORD_GUILD_ID: z.string().optional(),
  DATABASE_URL: z.string().min(1),
  ENABLE_GUILD_MEMBERS_INTENT: z.string().default("false"),
  ENABLE_MESSAGE_CONTENT_INTENT: z.string().default("false")
});
const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid worker environment:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}
export const env = parsed.data;
export const privilegedIntents = {
  guildMembers: env.ENABLE_GUILD_MEMBERS_INTENT.toLowerCase() === "true",
  messageContent: env.ENABLE_MESSAGE_CONTENT_INTENT.toLowerCase() === "true"
};
