import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import type { RouteStore } from "../services/route-store.js";
import type { Multiplexer } from "../services/multiplexer.js";
import { createMcpServer } from "./server.js";

interface ActiveSession {
  transport: SSEServerTransport;
  userId: string;
}

/**
 * Registers SSE-based MCP transport endpoints on a Fastify server.
 * - GET /mcp/sse — SSE connection endpoint (requires Bearer token)
 * - POST /mcp/messages — message endpoint for the MCP client
 */
export function registerMcpTransport(
  app: FastifyInstance,
  routeStore: RouteStore,
  multiplexer: Multiplexer
): void {
  const sessions = new Map<string, ActiveSession>();

  // SSE connection endpoint
  app.get(
    "/mcp/sse",
    async (req: FastifyRequest, reply: FastifyReply) => {
      const token = extractBearerToken(req);
      if (!token) {
        return reply.status(401).send({ error: "Missing or invalid Authorization header" });
      }

      const user = routeStore.getUserByToken(token);
      if (!user) {
        return reply.status(401).send({ error: "Invalid auth token" });
      }

      const transport = new SSEServerTransport("/mcp/messages", reply.raw);
      const sessionId = transport.sessionId;

      sessions.set(sessionId, { transport, userId: user.userId });

      const mcpServer = createMcpServer(user.userId, routeStore, multiplexer);

      // Clean up on disconnect
      req.raw.on("close", () => {
        sessions.delete(sessionId);
      });

      await mcpServer.connect(transport);
    }
  );

  // Message endpoint for MCP client
  app.post(
    "/mcp/messages",
    async (req: FastifyRequest, reply: FastifyReply) => {
      const sessionId =
        (req.query as Record<string, string>).sessionId;

      if (!sessionId) {
        return reply.status(400).send({ error: "Missing sessionId query parameter" });
      }

      const session = sessions.get(sessionId);
      if (!session) {
        return reply.status(404).send({ error: "Session not found" });
      }

      await session.transport.handlePostMessage(req.raw, reply.raw);
    }
  );

  // Listen for route changes and notify connected clients
  routeStore.onRouteChange((userId) => {
    for (const [, session] of sessions) {
      if (session.userId === userId) {
        // Send a notification that resources have changed
        // The MCP SDK transport will handle this via the SSE connection
        // We trigger a reconnect by closing and letting client reconnect
        // In a more sophisticated implementation, we'd send notifications/resources/list_changed
        try {
          session.transport.close?.();
        } catch {
          // Ignore close errors
        }
      }
    }
  });
}

function extractBearerToken(req: FastifyRequest): string | null {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) return null;
  return auth.slice(7);
}
