import { ConflictException } from "@nestjs/common";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Database } from "../database/database";

export function adminUsername(value: unknown) {
  const name = typeof value === "string" ? value.trim().toLowerCase() : "";
  return /^[a-z0-9][a-z0-9._-]{2,63}$/.test(name) ? name : null;
}

export function adminPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 15 && value.length <= 256 && Buffer.byteLength(value) <= 1024;
}

export function hashAdminPassword(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 40 * 1024 * 1024 }, (error, hash) => {
      if (error) reject(error);
      else resolve(hash);
    });
  });
}

export function adminCredentialsFromEnvironment() {
  const username = adminUsername(process.env.ADMIN_USERNAME);
  const password = process.env.ADMIN_PASSWORD;
  return username && adminPassword(password) ? { username, password } : undefined;
}

export async function syncAdminCredentials(db: Database) {
  const configured = adminCredentialsFromEnvironment();

  return db.transaction(async client => {
    await client.query("SELECT pg_advisory_xact_lock(114010, 2)");
    const { rows: [current] } = await client.query<{
      user_id: string; username: string; password_salt: Buffer; password_hash: Buffer; enabled: boolean;
    }>("SELECT user_id,username,password_salt,password_hash,enabled FROM admin_credentials WHERE managed_by_env");

    if (!configured) {
      if (current?.enabled) {
        await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [current.user_id]);
        await client.query("UPDATE admin_credentials SET enabled=false WHERE user_id=$1", [current.user_id]);
      }
      await client.query("DELETE FROM sessions WHERE admin");
      return false;
    }

    const { username, password } = configured;
    if (current?.enabled && current.username === username) {
      const hash = await hashAdminPassword(password, current.password_salt);
      if (timingSafeEqual(hash, current.password_hash)) return true;
    }

    // Preserve the configured operator's ID across username changes and adopt a matching legacy account on first setup.
    const { rows: [byUsername] } = await client.query<{ user_id: string }>(
      "SELECT user_id FROM admin_credentials WHERE username=$1", [username],
    );
    if (current && byUsername && current.user_id !== byUsername.user_id) {
      throw new ConflictException("ADMIN_USERNAME is already attached to another operator.");
    }
    let userId = current?.user_id ?? byUsername?.user_id;
    if (!userId) {
      const { rows: [account] } = await client.query<{ id: string }>(
        `INSERT INTO users (issuer, subject, name, role)
         VALUES ('eprorate:admin-env', 'primary', 'Administrator', 'operator')
         ON CONFLICT (issuer, subject) DO UPDATE SET subject=EXCLUDED.subject RETURNING id`,
      );
      userId = account.id;
    }

    // Serialize password updates with the login transaction before revoking older sessions.
    await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [userId]);
    const salt = randomBytes(16);
    const hash = await hashAdminPassword(password, salt);
    await client.query(
      `INSERT INTO admin_credentials (user_id, username, password_salt, password_hash, managed_by_env, enabled)
       VALUES ($1,$2,$3,$4,true,true)
       ON CONFLICT (user_id) DO UPDATE SET username=EXCLUDED.username, password_salt=EXCLUDED.password_salt,
       password_hash=EXCLUDED.password_hash, managed_by_env=true, enabled=true`, [userId, username, salt, hash],
    );
    await client.query("DELETE FROM sessions WHERE admin");
    return true;
  });
}
