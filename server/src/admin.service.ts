import { BadRequestException, ConflictException, ForbiddenException, Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { Database } from "./database/database";
import { colleagueDraftInput, object, text } from "./pilot/inputs";

export function connectionBatch(value: unknown) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) {
    throw new BadRequestException("Select 1 to 100 profiles per batch.");
  }

  return value.map((value, index) => {
    try {
      const entry = object(value);
      return {
        ...colleagueDraftInput(value, true),
        company: text(entry.company, "Current company", 0, 120) || null,
        title: text(entry.title, "Current title", 0, 120) || null,
      };
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      throw new BadRequestException(`Profile ${index + 1}. ${error.message}`);
    }
  });
}

type EventKind = "error" | "admin_action";
type BatchResult = { submitted: number; imported: number; enriched: number; createdAt: Date };

@Injectable()
export class AdminService {
  constructor(private readonly db: Database) {}

  async importConnections(operatorId: string, batchId: string, entries: ReturnType<typeof connectionBatch>, source: "PUT" | "CLI" = "PUT") {
    const started = performance.now();
    const digest = createHash("sha256").update(JSON.stringify(entries)).digest("hex");
    const profiles = new Map<string, (typeof entries)[number]>();
    for (const entry of entries) {
      const earlier = profiles.get(entry.linkedinProfileUrl);
      if (!earlier || (!earlier.history.length && entry.history.length)) profiles.set(entry.linkedinProfileUrl, entry);
    }
    return this.db.transaction(async client => {
      const operator = await client.query(
        "SELECT 1 FROM users WHERE id=$1 AND role='operator' AND suspended_at IS NULL FOR NO KEY UPDATE", [operatorId],
      );
      if (!operator.rowCount) throw new ForbiddenException();

      const { rows: [batch] } = await client.query<BatchResult>(
        `INSERT INTO connection_import_batches (id, operator_id, input_digest, submitted, imported)
         VALUES ($1,$2,$3,$4,0) ON CONFLICT (id) DO NOTHING
         RETURNING submitted, imported, enriched, created_at AS "createdAt"`, [batchId, operatorId, digest, entries.length],
      );
      if (!batch) {
        const { rows: [previous] } = await client.query<BatchResult>(
          `SELECT submitted, imported, enriched, created_at AS "createdAt" FROM connection_import_batches
           WHERE id=$1 AND operator_id=$2 AND input_digest=$3`, [batchId, operatorId, digest],
        );
        if (!previous) throw new ConflictException("This batch ID already belongs to a different import.");
        return previous;
      }

      const { rows: [counts] } = await client.query<Pick<BatchResult, "imported" | "enriched">>(
        `WITH candidates AS (
           SELECT entry.* FROM jsonb_to_recordset($2::jsonb)
             AS entry("linkedinProfileUrl" text, name text, history jsonb, company text, title text)
           WHERE NOT EXISTS (SELECT 1 FROM users WHERE linkedin_profile_url=entry."linkedinProfileUrl")
             AND NOT EXISTS (SELECT 1 FROM colleague_profiles WHERE linkedin_profile_url=entry."linkedinProfileUrl" AND shared)
         ), histories_added AS (
           UPDATE colleague_drafts draft SET history=candidate.history, updated_at=now()
           FROM candidates candidate
           WHERE draft.owner_id=$1 AND draft.linkedin_profile_url=candidate."linkedinProfileUrl"
             AND draft.history='[]'::jsonb AND candidate.history<>'[]'::jsonb
             AND draft.invitation_requested_at IS NULL AND draft.invitation_id IS NULL
           RETURNING draft.id
         ), new_drafts AS (
           INSERT INTO colleague_drafts (owner_id, linkedin_profile_url, name, history, imported_company, imported_title)
           SELECT $1, candidate."linkedinProfileUrl", candidate.name, candidate.history, candidate.company, candidate.title
           FROM candidates candidate
           WHERE NOT EXISTS (SELECT 1 FROM colleague_drafts
             WHERE owner_id=$1 AND linkedin_profile_url=candidate."linkedinProfileUrl")
           ON CONFLICT (owner_id, linkedin_profile_url) DO NOTHING
           RETURNING id
         )
         SELECT (SELECT count(*)::integer FROM new_drafts) AS imported,
           (SELECT count(*)::integer FROM histories_added) AS enriched`, [operatorId, JSON.stringify([...profiles.values()])],
      );
      await client.query(
        "UPDATE connection_import_batches SET imported=$2,enriched=$3 WHERE id=$1", [batchId, counts.imported, counts.enriched],
      );
      await client.query(
        `INSERT INTO operations_events (kind, actor_id, route, method, status, duration_ms)
         VALUES ('admin_action', $1, '/api/admin/connection-imports/:id', $2, 200, $3)`,
        [operatorId, source, Math.round(performance.now() - started)],
      );
      return { ...batch, ...counts };
    });
  }

  async importHistory(operatorId: string) {
    const { rows } = await this.db.pool.query(
      `SELECT id, submitted, imported, enriched, created_at AS "createdAt" FROM connection_import_batches
       WHERE operator_id=$1 ORDER BY created_at DESC,id DESC LIMIT 30`, [operatorId],
    );
    return rows;
  }

  async record(kind: EventKind, actor: string | undefined, route: string, method: string, status: number, durationMs: number) {
    await this.db.pool.query(
      `INSERT INTO operations_events (kind,actor_id,route,method,status,duration_ms) VALUES ($1,$2,$3,$4,$5,$6)`,
      [kind, actor ?? null, route, method, status, durationMs],
    );
  }

  async events(kind: EventKind, page: number) {
    const { rows } = await this.db.pool.query(
      `SELECT e.id::text, e.route, e.method, e.status, e.duration_ms AS "durationMs",
         e.created_at AS "createdAt", u.name AS operator
       FROM operations_events e LEFT JOIN users u ON u.id=e.actor_id
       WHERE e.kind=$1 ORDER BY e.created_at DESC,e.id DESC LIMIT 51 OFFSET $2`, [kind, (page - 1) * 50],
    );
    return { events: rows.slice(0, 50), hasMore: rows.length > 50 };
  }

  async trends(days: 7 | 30 | 90) {
    const { rows } = await this.db.pool.query(
      `WITH start AS (
         SELECT (now() AT TIME ZONE 'UTC')::date - ($1::integer - 1) AS day
       ), days AS (
         SELECT generate_series(day, day + ($1::integer - 1), interval '1 day')::date AS day FROM start
       ), accounts AS (
         SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*)::integer AS count
         FROM users WHERE issuer <> 'eprorate:colleague-draft'
           AND created_at >= (SELECT day::timestamp AT TIME ZONE 'UTC' FROM start) GROUP BY 1
       ), ratings_created AS (
         SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*)::integer AS count
         FROM ratings WHERE created_at >= (SELECT day::timestamp AT TIME ZONE 'UTC' FROM start) GROUP BY 1
       ), errors AS (
         SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*)::integer AS count
         FROM operations_events WHERE kind='error' AND created_at >= (SELECT day::timestamp AT TIME ZONE 'UTC' FROM start) GROUP BY 1
       )
       SELECT days.day::text AS day, coalesce(accounts.count,0) AS users, coalesce(ratings_created.count,0) AS ratings,
         coalesce(errors.count,0) AS errors
       FROM days LEFT JOIN accounts USING (day) LEFT JOIN ratings_created USING (day) LEFT JOIN errors USING (day)
       ORDER BY days.day`, [days],
    );
    return rows;
  }
}
