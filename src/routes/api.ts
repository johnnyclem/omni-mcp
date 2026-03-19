import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { z } from "zod";
import type { RouteStore } from "../services/route-store.js";
import type { RepoCache } from "../services/repo-cache.js";
import { RepositoryIdSchema } from "../types/index.js";

/**
 * Control plane REST API for managing user routes.
 */
export function registerApiRoutes(
  app: FastifyInstance,
  routeStore: RouteStore,
  cache: RepoCache
): void {
  // --- Create a new user / get auth token ---
  app.post(
    "/api/users",
    async (req: FastifyRequest, reply: FastifyReply) => {
      const body = z
        .object({ githubPat: z.string().optional() })
        .parse(req.body ?? {});

      const user = routeStore.createUser(body.githubPat);
      return reply.status(201).send({
        userId: user.userId,
        authToken: user.authToken,
        mcpUrl: "/mcp/sse",
        activeRepositories: user.activeRepositories,
      });
    }
  );

  // --- Get current user state ---
  app.get(
    "/api/routes",
    async (req: FastifyRequest, reply: FastifyReply) => {
      const user = authenticateRequest(req, routeStore);
      if (!user)
        return reply
          .status(401)
          .send({ error: "Invalid or missing auth token" });

      return {
        userId: user.userId,
        activeRepositories: user.activeRepositories,
      };
    }
  );

  // --- Add a repository ---
  app.post(
    "/api/routes/add",
    async (req: FastifyRequest, reply: FastifyReply) => {
      const user = authenticateRequest(req, routeStore);
      if (!user)
        return reply
          .status(401)
          .send({ error: "Invalid or missing auth token" });

      const body = z
        .object({ repository: RepositoryIdSchema })
        .parse(req.body);

      try {
        const updated = routeStore.addRepository(
          user.userId,
          body.repository
        );

        // Pre-warm cache in background
        cache
          .getFileTree(body.repository, user.githubPat)
          .catch(() => {});

        return {
          activeRepositories: updated.activeRepositories,
        };
      } catch (err) {
        return reply
          .status(400)
          .send({ error: (err as Error).message });
      }
    }
  );

  // --- Remove a repository ---
  app.post(
    "/api/routes/remove",
    async (req: FastifyRequest, reply: FastifyReply) => {
      const user = authenticateRequest(req, routeStore);
      if (!user)
        return reply
          .status(401)
          .send({ error: "Invalid or missing auth token" });

      const body = z
        .object({ repository: RepositoryIdSchema })
        .parse(req.body);

      try {
        const updated = routeStore.removeRepository(
          user.userId,
          body.repository
        );
        cache.invalidateRepo(body.repository);

        return {
          activeRepositories: updated.activeRepositories,
        };
      } catch (err) {
        return reply
          .status(400)
          .send({ error: (err as Error).message });
      }
    }
  );

  // --- Switch (replace all) repositories ---
  app.post(
    "/api/routes/switch",
    async (req: FastifyRequest, reply: FastifyReply) => {
      const user = authenticateRequest(req, routeStore);
      if (!user)
        return reply
          .status(401)
          .send({ error: "Invalid or missing auth token" });

      const body = z
        .object({
          repositories: z.array(RepositoryIdSchema).min(0).max(5),
        })
        .parse(req.body);

      try {
        const updated = routeStore.switchRepositories(
          user.userId,
          body.repositories
        );

        // Pre-warm caches in background
        for (const repo of body.repositories) {
          cache.getFileTree(repo, user.githubPat).catch(() => {});
        }

        return {
          activeRepositories: updated.activeRepositories,
        };
      } catch (err) {
        return reply
          .status(400)
          .send({ error: (err as Error).message });
      }
    }
  );

  // --- Set GitHub PAT ---
  app.post(
    "/api/settings/github-pat",
    async (req: FastifyRequest, reply: FastifyReply) => {
      const user = authenticateRequest(req, routeStore);
      if (!user)
        return reply
          .status(401)
          .send({ error: "Invalid or missing auth token" });

      const body = z.object({ pat: z.string().min(1) }).parse(req.body);
      routeStore.setGithubPat(user.userId, body.pat);

      return { success: true };
    }
  );
}

function authenticateRequest(
  req: FastifyRequest,
  routeStore: RouteStore
) {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) return null;
  return routeStore.getUserByToken(auth.slice(7));
}
