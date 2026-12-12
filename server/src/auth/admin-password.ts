import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { randomBytes, scrypt } from "node:crypto";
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

type Operator = { id: string } | { name: string };

export async function setAdminCredentials(db: Database, operator: Operator, usernameInput: string, password: string) {
  const username = adminUsername(usernameInput);
  if (!username) throw new BadRequestException("Use a username of 3–64 letters, numbers, periods, underscores or hyphens.");
  if (!adminPassword(password)) throw new BadRequestException("Use a password of 15–256 characters.");
  const salt = randomBytes(16);
  const hash = await hashAdminPassword(password, salt);

  return db.transaction(async client => {
    const { rows: [account] } = "id" in operator
      ? await client.query<{ id: string }>(
        "SELECT id FROM users WHERE id=$1 AND role='operator' AND suspended_at IS NULL FOR UPDATE", [operator.id],
      )
      : await client.query<{ id: string }>(
        `INSERT INTO users (issuer, subject, name, role) VALUES ('eprorate:admin', $1, $2, 'operator')
         ON CONFLICT (issuer, subject) DO NOTHING RETURNING id`, [username, operator.name],
      );
    if (!account) {
      if ("id" in operator) throw new NotFoundException("Active operator account not found.");
      throw new ConflictException("This admin username already exists. Set its password using the operator ID.");
    }
    const available = await client.query("SELECT 1 FROM admin_credentials WHERE username=$1 AND user_id<>$2", [username, account.id]);
    if (available.rowCount) throw new ConflictException("This admin username is already in use.");
    await client.query(
      `INSERT INTO admin_credentials (user_id, username, password_salt, password_hash)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (user_id) DO UPDATE SET username=EXCLUDED.username, password_salt=EXCLUDED.password_salt,
       password_hash=EXCLUDED.password_hash`, [account.id, username, salt, hash],
    );
    await client.query("DELETE FROM sessions WHERE user_id=$1 AND admin", [account.id]);
    return account.id;
  });
}
