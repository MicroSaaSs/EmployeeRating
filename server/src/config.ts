function appOrigin(value: string, setting: string) {
  const url = new URL(value);
  if (url.href !== url.origin + "/" || !["http:", "https:"].includes(url.protocol)) {
    throw new Error(setting + " must be an HTTP or HTTPS origin");
  }
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
    throw new Error(setting + " must use HTTPS in production");
  }
  return url.origin;
}

export function clientOrigin() {
  return appOrigin(process.env.CLIENT_APP_URL || "http://localhost:4028", "CLIENT_APP_URL");
}

export function adminOrigin() {
  const value = process.env.ADMIN_APP_URL;
  if (!value) return undefined;
  const origin = appOrigin(value, "ADMIN_APP_URL");
  if (origin === clientOrigin()) throw new Error("Use a separate ADMIN_APP_URL");
  return origin;
}

export function linkedInConfig(admin = false) {
  const clientId = process.env.LINKEDIN_CLIENT_ID;
  const clientSecret = process.env.LINKEDIN_CLIENT_SECRET;
  const origin = admin ? adminOrigin() : clientOrigin();
  if (!origin) throw new Error("The administration app is unavailable");
  const expected = origin + "/api/auth/linkedin/callback";
  const redirectUri = admin ? expected : process.env.LINKEDIN_REDIRECT_URI || expected;
  if (!clientId || !clientSecret || redirectUri !== expected) {
    throw new Error("LinkedIn OIDC credentials and a matching callback URL are required");
  }
  return { clientId, clientSecret, redirectUri };
}
