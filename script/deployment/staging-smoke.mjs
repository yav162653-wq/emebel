const requestTimeoutMs = 15_000;

function assertStatus(response, expectedStatus, label) {
  if (response.status !== expectedStatus) {
    throw new Error(`${label} smoke check expected HTTP ${expectedStatus}, received ${response.status}.`);
  }
}

function sessionCookie(response, fallback) {
  const setCookie = response.headers.get("set-cookie");
  const match = setCookie?.match(/(?:^|,\s*)connect\.sid=([^;,]*)/);
  if (match?.[1]) return `connect.sid=${match[1]}`;
  if (fallback) return fallback;
  throw new Error("Smoke check did not establish the application session cookie.");
}

async function csrfToken(response, label) {
  const body = await response.json();
  if (!body || typeof body !== "object" || typeof body.token !== "string" || !body.token) {
    throw new Error(`${label} smoke check returned an invalid CSRF token.`);
  }
  return body.token;
}

export async function runStagingSmoke({
  baseUrl,
  username,
  password,
  fetcher = fetch,
}) {
  const origin = new URL(baseUrl);
  if (origin.protocol !== "https:" &&
      !["localhost", "127.0.0.1", "::1"].includes(origin.hostname)) {
    throw new Error("Staging smoke checks require HTTPS except for loopback test servers.");
  }

  const request = (path, init = {}) => fetcher(new URL(path, origin), {
    ...init,
    signal: AbortSignal.timeout(requestTimeoutMs),
  });

  const health = await request("/api/health");
  assertStatus(health, 200, "Health");

  const readiness = await request("/api/ready");
  assertStatus(readiness, 200, "Readiness");

  const catalog = await request("/api/products?limit=1");
  assertStatus(catalog, 200, "Product catalog");
  const catalogBody = await catalog.json();
  if (!catalogBody || typeof catalogBody !== "object" || Array.isArray(catalogBody)) {
    throw new Error("Product catalog smoke check returned an invalid response body.");
  }

  const loginCsrf = await request("/api/csrf-token");
  assertStatus(loginCsrf, 200, "Login CSRF token");
  const loginCookie = sessionCookie(loginCsrf);
  const loginCsrfToken = await csrfToken(loginCsrf, "Login CSRF token");
  const login = await request("/api/auth/login", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: loginCookie,
      origin: origin.origin,
      "x-csrf-token": loginCsrfToken,
    },
    body: JSON.stringify({ username, password }),
  });
  assertStatus(login, 200, "Login");
  const cookie = sessionCookie(login, loginCookie);

  const session = await request("/api/auth/me", { headers: { cookie } });
  assertStatus(session, 200, "Authenticated session");

  const logoutCsrf = await request("/api/csrf-token", { headers: { cookie } });
  assertStatus(logoutCsrf, 200, "Logout CSRF token");
  const logoutCookie = sessionCookie(logoutCsrf, cookie);
  const logoutCsrfToken = await csrfToken(logoutCsrf, "Logout CSRF token");
  const logout = await request("/api/auth/logout", {
    method: "POST",
    headers: {
      cookie: logoutCookie,
      origin: origin.origin,
      "x-csrf-token": logoutCsrfToken,
    },
  });
  assertStatus(logout, 200, "Logout");

  const revokedSession = await request("/api/auth/me", { headers: { cookie } });
  assertStatus(revokedSession, 401, "Revoked session");

  console.log("Staging smoke checks passed: health, readiness, catalog, login, session, and logout.");
}
