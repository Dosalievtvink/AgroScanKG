import pg from "pg";
import { readFile, readdir } from "node:fs/promises";

const connectionString =
  process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!connectionString) throw new Error("A PostgreSQL connection is required.");

const migrations = new URL("../db/migrations/", import.meta.url);
const files = (await readdir(migrations))
  .filter((file) => /^\d+_[\w-]+\.sql$/.test(file))
  .sort();
const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 15_000 });

try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    try {
      await client.query("SELECT pg_advisory_xact_lock(87163031)");
      await client.query("CREATE SCHEMA IF NOT EXISTS agroscan");
      await client.query(`CREATE TABLE IF NOT EXISTS agroscan.schema_migrations (
        name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
      )`);
      const applied = new Set(
        (
          await client.query("SELECT name FROM agroscan.schema_migrations")
        ).rows.map(({ name }) => name),
      );
      const completed = [];
      for (const file of files) {
        if (applied.has(file)) continue;
        await client.query(await readFile(new URL(file, migrations), "utf-8"));
        await client.query(
          "INSERT INTO agroscan.schema_migrations (name) VALUES ($1)",
          [file],
        );
        completed.push(file);
      }
      await client.query("COMMIT");
      console.log(
        completed.length
          ? "Applied: " + completed.join(", ")
          : "Database is up to date.",
      );
    } catch (error) {
      await client.query("ROLLBACK");
      console.error(
        "Migration failed:",
        error instanceof Error ? error.message : "unknown database error",
      );
      process.exitCode = 1;
    }
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
