import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Put, Query, Req } from "@nestjs/common";
import type { Request } from "express";
import { AuthService } from "./auth/auth.service";
import { AdminService, connectionBatch } from "./admin.service";
import { object, pageNumber } from "./pilot/inputs";

@Controller("admin")
export class AdminController {
  constructor(private readonly auth: AuthService, private readonly admin: AdminService) {}

  @Get("trends")
  async trends(@Req() req: Request, @Query("days") days: unknown) {
    await this.auth.requireOperator(req);
    if (days === undefined || days === "30") return this.admin.trends(30);
    if (days === "7") return this.admin.trends(7);
    if (days === "90") return this.admin.trends(90);
    throw new BadRequestException("Choose 7, 30 or 90 days.");
  }

  @Get("events")
  async events(@Req() req: Request, @Query("kind") kind: unknown, @Query("page") page: unknown) {
    await this.auth.requireOperator(req);
    if (kind !== "error" && kind !== "admin_action") throw new BadRequestException("Choose errors or admin actions.");
    return this.admin.events(kind, pageNumber(page));
  }

  @Get("connection-imports")
  async history(@Req() req: Request) {
    return this.admin.importHistory((await this.auth.requireOperator(req)).id);
  }

  @Put("connection-imports/:id")
  async importConnections(@Req() req: Request, @Param("id", new ParseUUIDPipe({ version: "4" })) id: string, @Body() body: unknown) {
    const user = await this.auth.requireOperator(req);
    return this.admin.importConnections(user.id, id, connectionBatch(object(body).entries));
  }
}
