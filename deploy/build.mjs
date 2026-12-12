import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";

const role = process.env.EPRORATE_HEROKU_ROLE;
if (!["client", "admin", "api"].includes(role)) {
  throw new Error("EPRORATE_HEROKU_ROLE must be client, admin, or api");
}

const directory = role === "api" ? "server" : "client";
if (role === "admin") process.env.VITE_EPRORATE_ADMIN = "true";
if (role === "client" && process.env.ADMIN_APP_URL) {
  const adminUrl = new URL(process.env.ADMIN_APP_URL);
  if (adminUrl.protocol !== "https:" || adminUrl.href !== adminUrl.origin + "/") throw new Error("Invalid ADMIN_APP_URL");
  process.env.VITE_ADMIN_APP_URL = adminUrl.origin;
}
function npm(...args) {
  const result = spawnSync("npm", [...args, "--prefix", directory], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

npm("ci", "--include=dev");
npm("run", "build");
if (role === "api") {
  npm("prune", "--omit=dev");
} else {
  rmSync("client/node_modules", { recursive: true, force: true });
}
