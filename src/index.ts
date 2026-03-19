import Fastify from "fastify";
import cors from "@fastify/cors";
import { RouteStore } from "./services/route-store.js";
import { RepoCache } from "./services/repo-cache.js";
import { Multiplexer } from "./services/multiplexer.js";
import { registerMcpTransport } from "./mcp/transport.js";
import { registerApiRoutes } from "./routes/api.js";

const PORT = parseInt(process.env.PORT ?? "3000", 10);
const HOST = process.env.HOST ?? "0.0.0.0";

async function main() {
  const app = Fastify({ logger: true });

  await app.register(cors, { origin: true });

  // Core services
  const routeStore = new RouteStore();
  const cache = new RepoCache();
  const multiplexer = new Multiplexer(cache);

  // Register MCP SSE transport
  registerMcpTransport(app, routeStore, multiplexer);

  // Register control plane REST API
  registerApiRoutes(app, routeStore, cache);

  // Health check
  app.get("/health", async () => ({ status: "ok", version: "0.1.0" }));

  await app.listen({ port: PORT, host: HOST });
  console.log(`OmniMCP server listening on ${HOST}:${PORT}`);
  console.log(`MCP SSE endpoint: http://${HOST}:${PORT}/mcp/sse`);
  console.log(`Control plane API: http://${HOST}:${PORT}/api/`);
}

main().catch((err) => {
  console.error("Failed to start OmniMCP:", err);
  process.exit(1);
});
