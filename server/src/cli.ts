import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { stat, readFile } from "node:fs/promises";
import { adminPassword, adminUsername, setAdminCredentials } from "./auth/admin-password";
import { AdminService, connectionBatch } from "./admin.service";
import { object, text } from "./pilot/inputs";
import { Database } from "./database/database";
import { migrate } from "./database/migrate";
import { linkCompanyName } from "./pilot/companies";
import { PilotOperationsService } from "./pilot/operations.service";

async function importConnections(operatorId: string, path: string, apply: boolean) {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(operatorId)) throw new Error("Use an operator account ID.");
  const file = await stat(path);
  if (file.size > 50_000_000) throw new Error("Migration file exceeds 50 MB.");
  const manifest = object(JSON.parse(await readFile(path, "utf8")));
  if (!Array.isArray(manifest.batches) || !manifest.batches.length || manifest.batches.length > 1_000) {
    throw new Error("Choose a migration file downloaded from Connection imports.");
  }
  const ids = new Set<string>();
  const batches = manifest.batches.map(raw => {
    const batch = object(raw);
    if (typeof batch.id !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(batch.id)) {
      throw new Error("Invalid migration batch ID.");
    }
    if (ids.has(batch.id)) throw new Error("Duplicate migration batch ID.");
    ids.add(batch.id);
    return { id: batch.id, entries: connectionBatch(batch.entries) };
  });
  if (!apply) {
    const submitted = batches.reduce((sum, batch) => sum + batch.entries.length, 0);
    console.log(`Validated ${submitted} profiles in ${batches.length} batches. Use --apply to save private drafts.`);
    return;
  }

  const db = new Database();
  try {
    const admin = new AdminService(db);
    for (const batch of batches) {
      const result = await admin.importConnections(operatorId, batch.id, batch.entries, "CLI");
      console.log(JSON.stringify({ batch: batch.id, ...result }));
    }
  } finally {
    await db.onApplicationShutdown();
  }
}

async function promptAdminPassword() {
  if (!process.stdin.isTTY) throw new Error("Run this command from an interactive terminal to set the password.");
  const silent = new Writable({ write(_chunk, _encoding, callback) { callback(); } });
  const input = createInterface({ input: process.stdin, output: silent, terminal: true, historySize: 0 });
  const abort = new AbortController();
  input.on("SIGINT", () => abort.abort());
  input.on("close", () => abort.abort());
  try {
    process.stdout.write("Admin password (15–256 characters): ");
    const password = await input.question("", { signal: abort.signal });
    process.stdout.write("\nConfirm password: ");
    const confirm = await input.question("", { signal: abort.signal });
    if (!adminPassword(password)) throw new Error("Use a password of 15–256 characters.");
    if (password !== confirm) throw new Error("The passwords did not match.");
    return password;
  } finally {
    input.close();
    process.stdout.write("\n");
  }
}

async function run() {
  const [action, value, secondValue, flag] = process.argv.slice(2);
  if (action === "import-connections") {
    if (!value || !secondValue || (flag && flag !== "--apply")) {
      throw new Error("Usage: import-connections <operator-id> <file> [--apply]");
    }
    return importConnections(value, secondValue, flag === "--apply");
  }
  const db = new Database();
  const operations = new PilotOperationsService(db);
  try {
    if (action === "migrate") {
      await migrate(db);
      console.log("Migrations applied.");
    } else if (action === "invite" && (!value || value === "--operator")) {
      const invite = await operations.issueInvite(value ? "operator" : "participant", "operator-cli");
      console.log(invite.url);
    } else if (action === "admin-create" && value && secondValue) {
      if (!adminUsername(value)) throw new Error("Use a username of 3–64 letters, numbers, periods, underscores or hyphens.");
      const id = await setAdminCredentials(db, { name: text(secondValue, "Display name", 1, 150) }, value, await promptAdminPassword());
      console.log("Admin account created. Operator ID " + id);
    } else if (action === "admin-password" && value && secondValue && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) {
      if (!adminUsername(secondValue)) throw new Error("Use a username of 3–64 letters, numbers, periods, underscores or hyphens.");
      await setAdminCredentials(db, { id: value }, secondValue, await promptAdminPassword());
      console.log("Admin credentials saved and previous admin sessions ended.");
    } else if (action === "remove-account" && value && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) {
      const removed = await db.pool.query("DELETE FROM users WHERE id = $1", [value]);
      console.log(removed.rowCount ? "Account and associated data removed." : "Account not found.");
    } else if (action === "link-company-name" && value && secondValue) {
      await linkCompanyName(db, value, secondValue);
      console.log("Company names linked.");
    } else if (action === "metrics") {
      console.log(JSON.stringify(await operations.metrics(), null, 2));
    } else if (action === "prune") {
      await db.transaction(async (client) => {
        await client.query("DELETE FROM sessions WHERE expires_at <= now()");
        await client.query("DELETE FROM oauth_attempts WHERE expires_at <= now()");
        await client.query("DELETE FROM invites WHERE expires_at <= now()");
        await client.query("DELETE FROM operations_events WHERE created_at < now() - interval '90 days'");
        await client.query("DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'");
      });
      console.log("Expired authentication, rate-limit and operations records removed.");
    } else {
      throw new Error("Usage: migrate | invite [--operator] | admin-create <username> <display-name> | admin-password <operator-id> <username> | remove-account <user-id> | link-company-name <canonical-name> <alias> | metrics | import-connections <operator-id> <file> [--apply] | prune");
    }
  } finally {
    await db.onApplicationShutdown();
  }
}

run().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
