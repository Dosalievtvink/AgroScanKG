import { createHash, randomBytes, randomUUID } from "node:crypto";
import { writeFile, unlink } from "node:fs/promises";
import pg from "pg";

const [rawName, file, existingOrganization] = process.argv.slice(2);
const name = rawName?.trim();
const url = process.env.BETTER_AUTH_URL;
const connectionString =
  process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!name || name.length > 120 || !file || !url || !connectionString) {
  throw new Error(
    "Supply an organization name, a new private HTML output path and the database/auth environment.",
  );
}

const token = randomBytes(32).toString("hex");
const key = createHash("sha256").update(token).digest("hex");
const link = new URL("/work/activate", url);
if (!["https:", "http:"].includes(link.protocol))
  throw new Error("Invalid activation origin.");
link.hash = token;
const htmlLink = link.href.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
const organization = existingOrganization ?? randomUUID();
const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 15_000 });
let fileCreated = false;
let committed = false;
try {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    try {
      if (existingOrganization) {
        const found = await db.query(
          "SELECT id FROM agroscan.organizations WHERE id=$1 AND name=$2",
          [organization, name],
        );
        if (!found.rowCount) throw new Error("Organization does not match.");
      } else {
        await db.query(
          "INSERT INTO agroscan.organizations (id,name) VALUES ($1,$2)",
          [organization, name],
        );
      }
      await db.query(
        "INSERT INTO agroscan.work_invites (token_hash,organization_id,expires_at) VALUES ($1,$2,now()+interval '48 hours')",
        [key, organization],
      );
      await writeFile(
        file,
        `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <title>Активация доступа AgroScanKG</title><main><h1>Активация доступа AgroScanKG</h1>
        <p>Одноразовая ссылка действует 48 часов. Откройте её и задайте свою почту и пароль.</p>
        <p><a href="${htmlLink}" rel="noreferrer">Активировать рабочий доступ</a></p></main></html>`,
        { flag: "wx", mode: 0o600 },
      );
      fileCreated = true;
      await db.query("COMMIT");
      committed = true;
      console.log("Invitation created for organization " + organization);
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
  } finally {
    db.release();
  }
} finally {
  await pool.end();
  if (fileCreated && !committed) await unlink(file);
}
