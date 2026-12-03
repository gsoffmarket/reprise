import postgres from "postgres";

/** connect opens the indexer's pool. DATABASE_URL is required and checked once at startup. */
export function connect(env: NodeJS.ProcessEnv) {
  const url = env.DATABASE_URL;
  if (url === undefined || url === "") throw new Error("DATABASE_URL is not set: point it at the Reprise PostgreSQL");
  return postgres(url, { max: 4, idle_timeout: 30, connect_timeout: 10 });
}

export type Database = ReturnType<typeof connect>;
