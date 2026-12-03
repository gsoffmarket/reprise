import postgres from "postgres";

let pool: postgres.Sql | undefined;

/** db returns the shared read-only pool. DATABASE_URL is required; the app fails loudly without it. */
export function db(): postgres.Sql {
  if (pool !== undefined) return pool;
  const url = process.env.DATABASE_URL;
  if (url === undefined || url === "") throw new Error("DATABASE_URL is not set: point the web app at the Reprise read model");
  pool = postgres(url, { max: 5, idle_timeout: 20, connect_timeout: 10 });
  return pool;
}
