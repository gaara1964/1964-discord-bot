import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

type Database = PostgresJsDatabase<typeof schema>;
let client: ReturnType<typeof postgres> | undefined;
let database: Database | undefined;

export function getDb(): Database {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured.");
  if (!client) {
    client = postgres(connectionString, {
      max: process.env.NODE_ENV === "production" ? 3 : 10,
      idle_timeout: 20,
      connect_timeout: 10,
      prepare: false,
      ssl: "require"
    });
    database = drizzle(client, { schema });
  }
  return database!;
}

export async function closeDb(): Promise<void> {
  if (!client) return;
  await client.end({ timeout: 5 });
  client = undefined;
  database = undefined;
}

export * from "./schema";
