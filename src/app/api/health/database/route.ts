import { Pool } from "pg";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

let pool: Pool | undefined;

function databasePool(connectionString: string) {
  const connection = new Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 3_000,
    query_timeout: 3_000,
    idleTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  });
  connection.on("error", () => console.warn("PostgreSQL idle connection interrupted."));
  return connection;
}

export async function GET() {
  const connection = process.env.DATABASE_URL;
  if (!connection)
    return Response.json({ status: "unconfigured" }, { status: 503 });

  try {
    pool ??= databasePool(connection);
    const { rows } = await pool.query<{ ready: boolean }>(`
      SELECT EXISTS (
        SELECT 1 FROM agroscan.schema_migrations WHERE name = '001_core.sql'
      ) AS ready
    `);
    return rows[0]?.ready === true
      ? Response.json({ status: "ready" }, { headers: { "Cache-Control": "s-maxage=60" } })
      : Response.json({ status: "unavailable" }, { status: 503 });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}
