import { Body, ConflictException, Controller, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Put, Query, Req } from "@nestjs/common";
import type { Request } from "express";
import { AuthService } from "./auth/auth.service";
import { Database } from "./database/database";
import { pageNumber, text } from "./pilot/inputs";

const uuid = new ParseUUIDPipe({ version: "4" });

@Controller()
export class SupportController {
  constructor(private readonly auth: AuthService, private readonly db: Database) {}

  @Get("support/requests")
  async ownRequests(@Req() req: Request, @Query("page") page: unknown) {
    const user = await this.auth.requireUser(req);
    return this.listRequests(user.id, pageNumber(page));
  }

  @Put("support/requests/:id")
  @HttpCode(204)
  async createRequest(@Req() req: Request, @Param("id", uuid) id: string, @Body("message") body: unknown) {
    const user = await this.auth.requireUser(req);
    const content = text(body, "Message", 1, 3000);
    await this.db.limit("support:" + user.id, 10);
    const result = await this.db.pool.query(
      "INSERT INTO support_requests (id, account_id, message) VALUES ($1,$2,$3) ON CONFLICT (id) DO NOTHING",
      [id, user.id, content],
    );
    if (result.rowCount) return;
    const retry = await this.db.pool.query(
      "SELECT 1 FROM support_requests WHERE id=$1 AND account_id=$2 AND message=$3", [id, user.id, content],
    );
    if (!retry.rowCount) throw new ConflictException("This message reference is already in use.");
  }

  @Get("pilot/support-requests")
  async inbox(@Req() req: Request, @Query("page") page: unknown) {
    await this.auth.requireOperator(req);
    return this.listRequests(null, pageNumber(page));
  }

  @Put("pilot/support-requests/:id/reply")
  @HttpCode(204)
  async reply(@Req() req: Request, @Param("id", uuid) id: string, @Body("reply") body: unknown) {
    const operator = await this.auth.requireOperator(req);
    const content = text(body, "Reply", 1, 3000);
    const result = await this.db.pool.query(
      "UPDATE support_requests SET reply=$2, replied_at=now(), replied_by=$3 WHERE id=$1 AND reply IS NULL",
      [id, content, operator.id],
    );
    if (result.rowCount) return;
    const { rows: [existing] } = await this.db.pool.query<{ reply: string | null }>(
      "SELECT reply FROM support_requests WHERE id=$1", [id],
    );
    if (!existing) throw new NotFoundException("Support request not found.");
    if (existing.reply !== content) throw new ConflictException("A reply has already been sent.");
  }

  private async listRequests(accountId: string | null, page: number) {
    const operator = accountId === null;
    const pageSize = 20;
    const { rows } = await this.db.pool.query(
      `SELECT r.id, r.message, r.created_at AS "createdAt", r.reply, r.replied_at AS "repliedAt"
       ${operator ? ', r.account_id AS "accountId", u.name AS "accountName"' : ""}
       FROM support_requests r JOIN users u ON u.id=r.account_id
       WHERE ($1::uuid IS NULL OR r.account_id=$1)
       ORDER BY ${operator ? "(r.reply IS NOT NULL), " : ""}r.created_at DESC,r.id DESC LIMIT $2 OFFSET $3`,
      [accountId, pageSize + 1, pageSize * (page - 1)],
    );
    return { requests: rows.slice(0, pageSize), hasMore: rows.length > pageSize };
  }
}
