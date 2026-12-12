import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import express from "express";
import { createHash, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { AdminService } from "./admin.service";
import { AppModule } from "./app.module";
import { adminOrigin, clientOrigin, linkedInConfig } from "./config";

export function configureApp(app: NestExpressApplication) {
  const origin = clientOrigin();
  const apiOnly = process.env.EPRORATE_HEROKU_ROLE === "api";
  const secret = process.env.CLIENT_PROXY_SECRET;
  if (apiOnly && !/^[a-f0-9]{64}$/.test(secret || "")) {
    throw new Error("Invalid CLIENT_PROXY_SECRET");
  }
  const hash = (value: string) => createHash("sha256").update(value).digest();
  const adminUrl = adminOrigin();
  const adminSecret = process.env.ADMIN_PROXY_SECRET;
  if (adminUrl && (!apiOnly || !/^[a-f0-9]{64}$/.test(adminSecret || "") || adminSecret === secret)) {
    throw new Error("Administration requires a separate ADMIN_PROXY_SECRET and API deployment");
  }
  const adminDigest = adminUrl && adminSecret ? hash(adminSecret) : undefined;
  const operations = app.get(AdminService);
  const operationsLogger = new Logger("Operations");
  const proxyDigest = apiOnly && secret ? hash(secret) : undefined;
  const dist = resolve(process.env.CLIENT_DIST || "../client/build");
  const index = resolve(dist, "index.html");
  if (!apiOnly && process.env.NODE_ENV === "production" && !existsSync(index)) {
    throw new Error("The production client build is missing");
  }
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS || 0);
  if (!Number.isSafeInteger(proxyHops) || proxyHops < 0) throw new Error("Invalid TRUST_PROXY_HOPS");

  app.set("trust proxy", proxyHops);
  app.enable("case sensitive routing");
  app.disable("x-powered-by");
  app.setGlobalPrefix("api");
  app.use(cookieParser());
  app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
    res.set("Referrer-Policy", "no-referrer");
    res.set("X-Content-Type-Options", "nosniff");
    res.set("X-Frame-Options", "DENY");
    res.set("Content-Security-Policy", [
      "default-src 'self'",
      "script-src 'self' 'wasm-unsafe-eval'",
      "worker-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: https://*.licdn.com https://*.licdn-ei.com",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ].join("; "));
    if (/^\/api(?:\/|$)/i.test(req.path)) {
      res.set("Cache-Control", "no-store");
      const publicHealth = ["GET", "HEAD"].includes(req.method) && req.path === "/api/health";
      const presented = hash(req.get("x-eprorate-proxy") || "");
      const admin = Boolean(adminDigest && timingSafeEqual(adminDigest, presented));
      if (proxyDigest && !publicHealth && !admin && !timingSafeEqual(proxyDigest, presented)) {
        res.status(403).json({ message: "Use the E-ProRate client to access the API." });
        return;
      }
      const source = admin ? adminUrl : origin;
      res.locals.admin = admin;
      res.locals.appOrigin = source;
      const safeMethod = ["GET", "HEAD", "OPTIONS"].includes(req.method);
      if (!safeMethod && req.get("origin") !== source) {
        res.status(403).json({ message: "This request must come from E-ProRate." });
        return;
      }
      const started = performance.now();
      res.once("finish", () => {
        const actor: string | undefined = res.locals.operatorId;
        const path = req.route?.path;
        const route = typeof path === "string" && /^\/api\/[a-zA-Z0-9_/:.-]{1,150}$/.test(path)
          ? path : "/api";
        const imported = route === "/api/admin/connection-imports/:id" && res.statusCode === 200;
        const kind = res.statusCode >= 500 ? "error" : !safeMethod && actor && !imported ? "admin_action" : undefined;
        if (kind) void operations.record(kind, actor, route, req.method, res.statusCode,
          Math.round(performance.now() - started)).catch(() => operationsLogger.warn("Could not save an operations event."));
      });
    }
    next();
  });

  if (!apiOnly && existsSync(index)) {
    const staticFiles = express.static(dist, { index: false });
    app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (/^\/api(?:\/|$)/i.test(req.path)) return next();
      staticFiles(req, res, () => {
        if ((req.method === "GET" || req.method === "HEAD") && req.accepts("html") && !req.path.startsWith("/assets/")) {
          res.set("Cache-Control", "no-cache").sendFile(index);
        } else {
          next();
        }
      });
    });
  }
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  if (process.env.NODE_ENV === "production") linkedInConfig();
  configureApp(app);
  app.enableShutdownHooks();
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
  await app.listen(port, host);
  Logger.log(`API listening on port ${port}`, "Bootstrap");
}

if (require.main === module) {
  bootstrap().catch(() => {
    Logger.error("Server startup failed. Check environment configuration and dependency access.", "Bootstrap");
    process.exitCode = 1;
  });
}
