const http = require("node:http");
const crypto = require("node:crypto");

const PORT = Number(process.env.PORT || 3000);
const API_TOKEN = process.env.JB_RPE_API_TOKEN || "";
const MAX_EVENTS = 500;
const events = [];
const startedAt = new Date().toISOString();
const allowedSeverities = new Set(["info", "low", "medium", "high", "critical"]);
const allowedTypes = new Set(["heartbeat", "auth_failure", "suspicious_login", "malware_alert", "policy_violation", "system_health", "test"]);

function send(res, status, body) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  res.end(JSON.stringify(body));
}
function authorized(req) {
  if (!API_TOKEN) return false;
  const supplied = req.headers.authorization?.replace(/^Bearer\s+/i, "") || req.headers["x-api-key"];
  return typeof supplied === "string" && crypto.timingSafeEqual(
    Buffer.from(supplied.padEnd(API_TOKEN.length, "\0").slice(0, API_TOKEN.length)),
    Buffer.from(API_TOKEN)
  ) && supplied.length === API_TOKEN.length;
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", chunk => {
      data += chunk;
      if (data.length > 16384) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try { resolve(JSON.parse(data || "{}")); }
      catch { reject(new Error("Invalid JSON")); }
    });
    req.on("error", reject);
  });
}
function summary() {
  const counts = { info: 0, low: 0, medium: 0, high: 0, critical: 0 };
  for (const event of events) counts[event.severity] = (counts[event.severity] || 0) + 1;
  return {
    name: "JB RPE",
    status: "operational",
    mode: "defensive-monitoring",
    startedAt,
    uptimeSeconds: Math.floor(process.uptime()),
    eventsStored: events.length,
    maxEvents: MAX_EVENTS,
    severityCounts: counts,
    latestEventAt: events[0]?.timestamp || null,
    storage: "in-memory; events reset when the service restarts"
  };
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    return res.end(require("node:fs").readFileSync("public/index.html"));
  }
  if (req.method === "GET" && url.pathname === "/healthz") {
    return send(res, 200, { ok: true, service: "jb-rpe", uptimeSeconds: Math.floor(process.uptime()) });
  }
  if (req.method === "GET" && url.pathname === "/api/status") return send(res, 200, summary());
  if (req.method === "GET" && url.pathname === "/api/events") {
    if (!authorized(req)) return send(res, 401, { error: "Valid API token required" });
    return send(res, 200, { events });
  }
  if (req.method === "POST" && url.pathname === "/api/events") {
    if (!authorized(req)) return send(res, 401, { error: "Valid API token required" });
    try {
      const input = await readBody(req);
      const type = String(input.type || "");
      const severity = String(input.severity || "info").toLowerCase();
      if (!allowedTypes.has(type)) return send(res, 400, { error: "Unsupported event type" });
      if (!allowedSeverities.has(severity)) return send(res, 400, { error: "Unsupported severity" });
      const event = {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        type,
        severity,
        source: String(input.source || "unspecified").slice(0, 80),
        message: String(input.message || "").slice(0, 500),
        metadata: input.metadata && typeof input.metadata === "object" && !Array.isArray(input.metadata) ? input.metadata : {}
      };
      events.unshift(event);
      if (events.length > MAX_EVENTS) events.length = MAX_EVENTS;
      return send(res, 201, { accepted: true, eventId: event.id });
    } catch (error) {
      return send(res, 400, { error: error.message || "Invalid request" });
    }
  }
  send(res, 404, { error: "Not found" });
});
server.listen(PORT, "0.0.0.0", () => {
  console.log(`JB RPE listening on port ${PORT}`);
  if (!API_TOKEN) console.warn("JB_RPE_API_TOKEN is not configured; event ingestion remains locked.");
});
process.on("SIGTERM", () => server.close(() => process.exit(0)));
