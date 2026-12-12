const assert = require("node:assert/strict");
const { randomBytes, randomUUID } = require("node:crypto");
const { test } = require("node:test");
const { Test } = require("@nestjs/testing");
const { Pool } = require("pg");
const { AppModule } = require("../dist/app.module");
const { LinkedInService } = require("../dist/auth/linkedin.service");
const { Database } = require("../dist/database/database");
const { migrate } = require("../dist/database/migrate");
const { configureApp } = require("../dist/main");

test("admin sign-in is isolated and connection imports are private and retryable", async () => {
  const base = process.env.DATABASE_URL;
  assert.ok(base);
  const pool = new Pool({ connectionString: base });
  const schema = "admin_test_" + randomBytes(8).toString("hex");
  const url = new URL(base);
  url.searchParams.set("options", "-c search_path=" + schema);
  const member = { origin: "http://localhost:4028", proxy: randomBytes(32).toString("hex") };
  const admin = { origin: "http://localhost:4041", proxy: randomBytes(32).toString("hex") };
  Object.assign(process.env, {
    DATABASE_URL: url.href,
    EPRORATE_HEROKU_ROLE: "api",
    CLIENT_APP_URL: member.origin,
    CLIENT_PROXY_SECRET: member.proxy,
    ADMIN_APP_URL: admin.origin,
    ADMIN_PROXY_SECRET: admin.proxy,
  });
  let app;
  try {
    await pool.query("CREATE SCHEMA " + schema);
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(LinkedInService).useValue({
      authorizationUrl: state => "https://www.linkedin.com/oauth/v2/authorization?state=" + state,
      verify: async code => ({ issuer: "local-test", subject: code, name: code, avatarUrl: null }),
    }).compile();
    app = module.createNestApplication({ logger: false });
    configureApp(app);
    const db = app.get(Database);
    await migrate(db);
    await db.pool.query(`INSERT INTO users (issuer,subject,name,role) VALUES
      ('local-test','operator','Operator','operator'), ('local-test','participant','Participant','participant')`);
    await app.listen(0, "127.0.0.1");
    const testOrigin = await app.getUrl();
    const api = (client, path, { method = "GET", body, cookie, origin = client.origin } = {}) =>
      fetch(testOrigin + "/api" + path, {
        method, redirect: "manual", body: body && JSON.stringify(body),
        headers: { origin, "x-eprorate-proxy": client.proxy, ...(cookie && { cookie }),
          ...(body && { "content-type": "application/json" }) },
      });
    const readCookie = (response, name) =>
      response.headers.getSetCookie().find(value => value.startsWith(name + "="))?.split(";")[0];
    async function begin(client) {
      const start = await api(client, "/auth/linkedin/start", { method: "POST", body: {} });
      assert.equal(start.status, 200);
      const { url } = await start.json();
      return { state: new URL(url).searchParams.get("state"), cookie: readCookie(start, "oauth_browser") };
    }
    function complete(client, identity, { state, cookie }) {
      return api(client, "/auth/linkedin/callback?code=" + identity + "&state=" + state, { cookie });
    }
    assert.equal((await api(member, "/auth/linkedin/start", { method: "POST", body: {}, origin: admin.origin })).status, 403);
    const attempt = await begin(admin);
    const crossed = await complete(member, "operator", attempt);
    assert.match(crossed.headers.get("location"), /error=signin/);
    const operatorSignIn = await complete(admin, "operator", attempt);
    assert.equal(operatorSignIn.headers.get("location"), admin.origin + "/");
    const cookie = readCookie(operatorSignIn, "sid");
    assert.ok(cookie);
    assert.equal((await api(member, "/auth/session", { cookie })).status, 204);
    assert.equal((await api(admin, "/auth/session", { cookie })).status, 200);
    for (const identity of ["participant", "unknown"]) {
      const denied = await complete(admin, identity, await begin(admin));
      assert.equal(denied.headers.get("location"), admin.origin + "/?error=invite");
      assert.equal(readCookie(denied, "sid"), undefined);
    }
    assert.equal((await db.pool.query("SELECT count(*)::int AS count FROM users")).rows[0].count, 2);

    const participantSignIn = await complete(member, "participant", await begin(member));
    const participant = readCookie(participantSignIn, "sid");
    const profileUrl = "https://www.linkedin.com/in/example-connection/";
    const entry = { name: "Example connection", linkedinProfileUrl: profileUrl, company: "Example company", title: "Analyst", history: [] };
    const batch = "/admin/connection-imports/" + randomUUID();
    assert.equal((await api(member, batch, { method: "PUT", cookie: participant, body: { entries: [entry] } })).status, 403);
    const send = (path, entries) => api(admin, path, { method: "PUT", cookie, body: { entries } });
    assert.equal((await send(batch, Array(101).fill(entry))).status, 400);
    const first = await send(batch, [entry, entry]);
    assert.equal(first.status, 200, first.status === 200 ? undefined : await first.text());
    const result = await first.json();
    assert.equal(result.imported, 1);
    assert.equal(result.submitted, 2);
    assert.deepEqual(await (await send(batch, [entry, entry])).json(), result);
    assert.equal((await send(batch, [{ ...entry, name: "Different profile name" }])).status, 409);
    assert.equal((await (await send("/admin/connection-imports/" + randomUUID(), [entry])).json()).imported, 0);
    assert.deepEqual(await (await api(member, "/colleague-drafts", { cookie: participant })).json(), []);
    const [draft] = await (await api(admin, "/colleague-drafts", { cookie })).json();
    assert.equal(draft.linkedinProfileUrl, profileUrl);
    assert.equal(draft.importedCompany, "Example company");
    assert.deepEqual(draft.history, []);
    assert.deepEqual(draft.overlappingRoleIndexes, []);
    const logged = await (await api(admin, "/admin/events?kind=admin_action", { cookie })).json();
    assert.ok(logged.events.some(event => event.route === "/api/admin/connection-imports/:id" && event.status === 200));
    assert.equal((await (await api(admin, "/admin/trends?days=7", { cookie })).json()).length, 7);
  } finally {
    await app?.close();
    await pool.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
    await pool.end();
    process.env.DATABASE_URL = base;
  }
});
