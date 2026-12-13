const webUrl = requireUrl("MOTION_STUDIO_WEB_URL");
const apiBase = requireUrl("MOTION_STUDIO_API_URL");
const workspacePassword = process.env.MOTION_STUDIO_WORKSPACE_PASSWORD;

if (!workspacePassword) {
  throw new Error("MOTION_STUDIO_WORKSPACE_PASSWORD is required. Add it as a GitHub Actions secret.");
}
if (!apiBase.pathname.replace(/\\/+$/, "").endsWith("/api/v1")) {
  throw new Error("MOTION_STUDIO_API_URL must include the /api/v1 path.");
}

function requireUrl(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(name + " is required.");
  let url;
  try { url = new URL(value); } catch {
    throw new Error(name + " must be a valid absolute URL.");
  }
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error(name + " must use HTTPS outside local development.");
  }
  return url;
}

function apiUrl(path) {
  return new URL(path.replace(/^\\/+/, ""), apiBase.toString().replace(/\\/+$/, "") + "/");
}

async function request(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
    redirect: "follow",
  });
  const contentType = response.headers.get("content-type") ?? "";
  const payload = contentType.includes("application/json")
    ? await response.json().catch(() => ({}))
    : await response.text().catch(() => "");
  return { response, payload };
}

function expectOk(label, result) {
  if (!result.response.ok) {
    const message = result.payload?.error?.message ?? result.payload?.message ?? result.response.statusText;
    throw new Error(label + " failed with HTTP " + result.response.status + ": " + message);
  }
}

console.info("Checking Motion Studio production endpoints…");

const web = await request(webUrl);
expectOk("Frontend", web);
console.info("PASS frontend: HTTP " + web.response.status);

const health = await request(apiUrl("health"));
expectOk("API liveness", health);
if (health.payload?.status !== "ok") throw new Error("API liveness payload is not healthy.");
console.info("PASS API liveness");

const readiness = await request(apiUrl("health/ready"));
expectOk("API readiness", readiness);
if (readiness.payload?.checks?.database !== "ok" || readiness.payload?.checks?.renderWorker !== "ok") {
  throw new Error("API readiness did not confirm both database and render worker health.");
}
console.info("PASS database + render worker readiness");

const login = await request(apiUrl("auth/login"), {
  method: "POST",
  headers: {
    "content-type": "application/json",
    origin: webUrl.origin,
  },
  body: JSON.stringify({ password: workspacePassword }),
});
expectOk("Workspace login", login);
if (login.payload?.data?.authenticated !== true) {
  throw new Error("Workspace login did not return an authenticated session.");
}

const setCookies = typeof login.response.headers.getSetCookie === "function"
  ? login.response.headers.getSetCookie()
  : [login.response.headers.get("set-cookie") ?? ""];
const cookie = setCookies.map((value) => value.split(";")[0]).filter(Boolean).join("; ");
if (login.payload?.data?.enabled === true && !cookie) {
  throw new Error("Workspace login succeeded but did not return a session cookie.");
}
console.info("PASS workspace authentication");

const session = await request(apiUrl("auth/session"), {
  headers: cookie ? { cookie } : {},
});
expectOk("Workspace session", session);
if (session.payload?.data?.authenticated !== true) {
  throw new Error("Workspace session could not be verified.");
}
console.info("PASS session verification");

const projects = await request(apiUrl("projects?page=1&pageSize=1"), {
  headers: cookie ? { cookie } : {},
});
expectOk("Authenticated project API", projects);
if (!Array.isArray(projects.payload?.data) || typeof projects.payload?.meta?.total !== "number") {
  throw new Error("The project API returned an unexpected response shape.");
}
console.info("PASS authenticated project API (" + projects.payload.meta.total + " projects)");

console.info("Production smoke check passed.");
