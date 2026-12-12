const assert = require("node:assert/strict");
const { randomBytes, randomUUID } = require("node:crypto");
const { test } = require("node:test");
const { Test } = require("@nestjs/testing");
const { Pool } = require("pg");
const { AppModule } = require("../dist/app.module");
const { syncAdminCredentials } = require("../dist/auth/admin-password");
const { LinkedInService } = require("../dist/auth/linkedin.service");
const { Database } = require("../dist/database/database");
const { migrate } = require("../dist/database/migrate");
const { configureApp } = require("../dist/main");

test("password-only admin sign-in is isolated and imports are private and retryable", async () => {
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
    const username = "admin.test";
    const password = "A local-only test password";
    delete process.env.ADMIN_USERNAME;
    delete process.env.ADMIN_PASSWORD;
    const passwordLogin = (client, input = { username, password }, origin) =>
      api(client, "/auth/admin/login", { method: "POST", body: input, origin });

    assert.equal((await api(admin, "/auth/linkedin/start", { method: "POST", body: {} })).status, 404);
    assert.equal((await api(admin, "/auth/linkedin/callback")).status, 404);
    assert.equal((await passwordLogin(member)).status, 404);
    assert.equal((await passwordLogin(admin)).status, 503);
    Object.assign(process.env, { ADMIN_USERNAME: username, ADMIN_PASSWORD: password });
    assert.equal(await syncAdminCredentials(db), true);
    const { rows: [operator] } = await db.pool.query(
      "SELECT user_id AS id FROM admin_credentials WHERE managed_by_env AND enabled",
    );
    const operatorId = operator.id;
    assert.equal((await passwordLogin(admin, { username, password }, member.origin)).status, 403);
    const denied = await passwordLogin(admin, { username, password: "This password is wrong" });
    const unknown = await passwordLogin(admin, { username: "unknown", password });
    assert.equal(denied.status, 401);
    assert.equal(unknown.status, 401);
    assert.deepEqual(await denied.json(), await unknown.json());
    assert.equal(readCookie(denied, "sid"), undefined);

    const authenticated = await passwordLogin(admin, { username: " Admin.Test ", password });
    assert.equal(authenticated.status, 200);
    assert.equal((await authenticated.json()).user.id, operatorId);
    const cookie = readCookie(authenticated, "sid");
    assert.ok(cookie);
    assert.equal((await api(member, "/auth/session", { cookie })).status, 204);
    assert.equal((await api(admin, "/auth/session", { cookie })).status, 200);

    const operatorMemberSignIn = await complete(member, "operator", await begin(member));
    const operatorMember = readCookie(operatorMemberSignIn, "sid");
    assert.equal((await api(member, "/pilot/metrics", { cookie: operatorMember })).status, 403);
    assert.equal((await api(admin, "/auth/session", { cookie: operatorMember })).status, 204);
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
    const history = [
      { company: "Example company", title: "Analyst", start: "2021-01-10", end: null },
      { company: "Earlier company", title: "Researcher", start: "2018-05-01", end: "2020-12-31" },
    ];
    const historyBatch = "/admin/connection-imports/" + randomUUID();
    const moreEntries = [
      entry,
      { ...entry, name: "Alternate profile spelling", history },
      { ...entry, name: "Another connection", linkedinProfileUrl: "https://www.linkedin.com/in/another-connection/" },
    ];
    const historyResponse = await send(historyBatch, moreEntries);
    assert.equal(historyResponse.status, 200, historyResponse.status === 200 ? undefined : await historyResponse.text());
    const historyResult = await historyResponse.json();
    assert.equal(historyResult.submitted, 3);
    assert.equal(historyResult.imported, 1);
    assert.equal(historyResult.enriched, 1);
    assert.deepEqual(await (await send(historyBatch, moreEntries)).json(), historyResult);
    const attemptedOverwrite = await (await send("/admin/connection-imports/" + randomUUID(),
      [{ ...entry, history: [{ ...history[0], title: "Unreviewed title" }] }])).json();
    assert.equal(attemptedOverwrite.imported, 0);
    assert.equal(attemptedOverwrite.enriched, 0);
    const storedDrafts = await (await api(admin, "/colleague-drafts", { cookie })).json();
    const updated = storedDrafts.find(item => item.id === draft.id);
    assert.equal(updated.name, entry.name);
    assert.deepEqual(updated.history, history);
    assert.equal(storedDrafts.length, 2);
    const batchHistory = await (await api(admin, "/admin/connection-imports", { cookie })).json();
    assert.equal(batchHistory.find(item => item.id === historyBatch.split("/").at(-1)).enriched, 1);
    const logged = await (await api(admin, "/admin/events?kind=admin_action", { cookie })).json();
    assert.ok(logged.events.some(event => event.route === "/api/admin/connection-imports/:id" && event.status === 200));
    assert.equal((await (await api(admin, "/admin/trends?days=7", { cookie })).json()).length, 7);
    assert.equal(await syncAdminCredentials(db), true);
    assert.equal((await api(admin, "/auth/session", { cookie })).status, 200, "A routine release keeps admin sessions active");
    Object.assign(process.env, { ADMIN_USERNAME: "renamed.admin", ADMIN_PASSWORD: "A rotated test password" });
    assert.equal(await syncAdminCredentials(db), true);
    assert.equal((await api(admin, "/auth/session", { cookie })).status, 204);
    assert.equal((await passwordLogin(admin)).status, 401);
    const rotated = await passwordLogin(admin, { username: "renamed.admin", password: "A rotated test password" });
    const newCookie = readCookie(rotated, "sid");
    assert.equal(rotated.status, 200);
    assert.equal((await rotated.json()).user.id, operatorId, "Credential rotation preserves the operator and its imports");
    assert.equal((await api(admin, "/auth/logout", { method: "POST", cookie: newCookie })).status, 204);
    assert.equal((await api(admin, "/auth/session", { cookie: newCookie })).status, 204);
    const beforeDisable = await passwordLogin(admin, { username: "renamed.admin", password: "A rotated test password" });
    const revokeCookie = readCookie(beforeDisable, "sid");
    assert.ok(revokeCookie);
    delete process.env.ADMIN_PASSWORD;
    assert.equal(await syncAdminCredentials(db), false);
    assert.equal((await api(admin, "/auth/session", { cookie: revokeCookie })).status, 204);
    assert.equal((await passwordLogin(admin)).status, 503);
    process.env.ADMIN_PASSWORD = "A rotated test password";
    assert.equal(await syncAdminCredentials(db), true);
    assert.equal((await api(admin, "/auth/session", { cookie: revokeCookie })).status, 204);
  } finally {
    await app?.close();
    await pool.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
    await pool.end();
    process.env.DATABASE_URL = base;
  }
});
