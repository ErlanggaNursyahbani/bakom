// Container healthcheck for the web image (distroless has no curl/wget).
// Healthy = GET /api/health answers 200 within 3 s. That route must ping the DB and be public in src/proxy.ts.
const http = require("node:http");

const req = http.get(
  { host: "127.0.0.1", port: Number(process.env.PORT) || 3000, path: "/api/health", timeout: 3000 },
  (res) => process.exit(res.statusCode === 200 ? 0 : 1),
);
req.on("timeout", () => req.destroy(new Error("timeout")));
req.on("error", () => process.exit(1));
