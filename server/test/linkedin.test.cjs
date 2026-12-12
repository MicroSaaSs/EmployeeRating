const assert = require("node:assert/strict");
const { test } = require("node:test");
const { exportJWK, generateKeyPair, SignJWT } = require("jose");
const { LinkedInService } = require("../dist/auth/linkedin.service");

test("validates LinkedIn ID tokens against the configured client and signing keys", async (context) => {
  process.env.LINKEDIN_CLIENT_ID = "test-client";
  process.env.LINKEDIN_CLIENT_SECRET = "test-secret";
  process.env.CLIENT_APP_URL = "http://localhost:4028";
  const origin = "https://www.linkedin.com";
  const issuer = origin + "/oauth";
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const foreign = await generateKeyPair("RS256");
  const key = { ...await exportJWK(publicKey), kid: "test-key", alg: "RS256" };
  const photo = "https://media.licdn-ei.com/dms/image/test-photo";
  const tokens = {
    valid: await signed(privateKey),
    withPhoto: await signed(privateKey, "test-client", "5 minutes", issuer, photo),
    untrustedPhoto: await signed(privateKey, "test-client", "5 minutes", issuer, "https://licdn.com.outside.test/photo"),
    wrongAudience: await signed(privateKey, "unknown-client"),
    wrongIssuer: await signed(privateKey, "test-client", "5 minutes", origin),
    foreignSignature: await signed(foreign.privateKey),
    expired: await signed(privateKey, "test-client", "1 hour ago"),
  };

  async function signed(signingKey, audience = "test-client", expiry = "5 minutes", tokenIssuer = issuer, picture) {
    return new SignJWT({ name: "Pilot Colleague", picture }).setProtectedHeader({ alg: "RS256", kid: key.kid })
      .setIssuer(tokenIssuer).setAudience(audience).setSubject("test-subject").setIssuedAt().setExpirationTime(expiry).sign(signingKey);
  }

  context.mock.method(global, "fetch", async (target, options) => {
    const url = new URL(target);
    if (url.href === "https://api.linkedin.com/v2/userinfo") {
      assert.equal(options.redirect, "error");
      assert.match(options.headers.Authorization, /^Bearer test-profile:/);
      return Response.json({
        sub: options.headers.Authorization.endsWith("match") ? "test-subject" : "other-subject",
        picture: photo,
      });
    }
    assert.equal(url.origin, origin);
    if (url.pathname === "/oauth/openid/jwks") return Response.json({ keys: [key] });
    assert.equal(url.pathname, "/oauth/v2/accessToken");
    assert.equal(options.body.get("grant_type"), "authorization_code");
    assert.equal(options.body.get("redirect_uri"), "http://localhost:4028/api/auth/linkedin/callback");
    const code = options.body.get("code");
    if (code.startsWith("profile:")) return Response.json({ id_token: tokens.valid, access_token: "test-" + code });
    return Response.json({ id_token: tokens[code] });
  });
  const service = new LinkedInService();
  assert.deepEqual(await service.verify("valid"), { issuer, subject: "test-subject", name: "Pilot Colleague", avatarUrl: null });
  assert.equal((await service.verify("withPhoto")).avatarUrl, photo);
  assert.equal((await service.verify("untrustedPhoto")).avatarUrl, null);
  assert.equal((await service.verify("profile:match")).avatarUrl, photo);
  assert.equal((await service.verify("profile:other")).avatarUrl, null);
  await assert.rejects(service.verify("wrongAudience"), /aud/);
  await assert.rejects(service.verify("wrongIssuer"), /iss/);
  await assert.rejects(service.verify("foreignSignature"), /signature/);
  await assert.rejects(service.verify("expired"), /exp/);
});
