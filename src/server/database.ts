import "server-only";
import { Pool, type PoolClient } from "pg";

let workspacePool: Pool | undefined;

export function postgres() {
  if (workspacePool) return workspacePool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is missing.");
  workspacePool = new Pool({
    connectionString,
    max: 4,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
  });
  workspacePool.on("error", () =>
    console.warn("Workspace PostgreSQL idle connection interrupted."),
  );
  return workspacePool;
}

export async function withTransaction<T>(
  run: (connection: PoolClient) => Promise<T>,
) {
  const connection = await postgres().connect();
  try {
    await connection.query("BEGIN");
    try {
      const result = await run(connection);
      await connection.query("COMMIT");
      return result;
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    }
  } finally {
    connection.release();
  }
}
