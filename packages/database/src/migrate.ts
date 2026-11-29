import path from "node:path";
import dotenv from "dotenv";
import fs from "node:fs/promises";
import postgres from "postgres";

dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required to run migrations.");

const client = postgres(connectionString, { max: 1, prepare: false, ssl: "require" });
try {
  await client`
    CREATE TABLE IF NOT EXISTS _1964_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  const migrationName = "0001_init.sql";
  const migrationPath = path.resolve(process.cwd(), "migrations", migrationName);
  const contents = await fs.readFile(migrationPath, "utf8");
  const applied = await client`SELECT 1 FROM _1964_migrations WHERE name = ${migrationName} LIMIT 1`;
  if (applied.length === 0) {
    await client.begin(async (tx) => {
      for (const statement of contents.split(";").map((s) => s.trim()).filter(Boolean)) {
        await tx.unsafe(statement);
      }
      await tx`INSERT INTO _1964_migrations (name) VALUES (${migrationName})`;
    });
    console.info(`Applied ${migrationName}`);
  } else {
    console.info("Database migrations are up to date.");
  }
} finally {
  await client.end({ timeout: 5 });
}
