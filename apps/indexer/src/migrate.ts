// Applies packages/db/migrations in filename order, each once, inside a transaction.
import { readFileSync, readdirSync } from "node:fs";
import { connect } from "./database.ts";

const directory = new URL("../../../packages/db/migrations/", import.meta.url);

const sql = connect(process.env);
await sql`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
const applied = new Set((await sql<{ name: string }[]>`SELECT name FROM schema_migrations`).map((row) => row.name));
for (const name of readdirSync(directory).filter((file) => file.endsWith(".sql")).sort()) {
  if (applied.has(name)) continue;
  await sql.begin(async (transaction) => {
    await transaction.unsafe(readFileSync(new URL(name, directory), "utf8"));
    await transaction`INSERT INTO schema_migrations (name) VALUES (${name})`;
  });
  console.log(JSON.stringify({ level: "info", msg: "migration applied", name }));
}
await sql.end();
