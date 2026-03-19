import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { RouteStore } from "../services/route-store.js";
import type { Multiplexer } from "../services/multiplexer.js";
import type { RepoFileContent, RepositoryId } from "../types/index.js";

/**
 * Creates an MCP server instance wired to the multiplexer.
 * Each SSE connection gets its own MCP server instance bound to a user.
 */
export function createMcpServer(
  userId: string,
  routeStore: RouteStore,
  multiplexer: Multiplexer
): McpServer {
  const server = new McpServer({
    name: "omni-mcp",
    version: "0.1.0",
  });

  function getUser() {
    const user = routeStore.getUserById(userId);
    if (!user) throw new Error("User not found");
    return user;
  }

  // --- Resources: list files across all active repos ---
  server.resource(
    "repo-files",
    "repo://files/{path}",
    {
      description: "Files from all active repositories, namespace-prefixed",
    },
    async (uri) => {
      const user = getUser();
      const path = uri.pathname.replace(/^\/\/files\//, "");
      const result = await multiplexer.readFile(path, user.githubPat);

      if (typeof result === "string") {
        return { contents: [{ uri: uri.href, text: result, mimeType: "text/plain" }] };
      }

      return {
        contents: [
          {
            uri: uri.href,
            text: result.content,
            mimeType: guessMimeType(result.path),
          },
        ],
      };
    }
  );

  // --- Tool: list_files ---
  server.tool(
    "list_files",
    "List all files across active multiplexed repositories. Returns namespace-prefixed paths (owner/repo/path).",
    {
      filter: z
        .string()
        .optional()
        .describe(
          "Optional glob-like filter (e.g. '*.ts'). Applied to the relative path within each repo."
        ),
    },
    async ({ filter }) => {
      const user = getUser();
      const entries = await multiplexer.getUnifiedFileTree(
        user.activeRepositories,
        user.githubPat
      );

      let files = entries.filter((e) => e.type === "file");
      if (filter) {
        const pattern = globToRegex(filter);
        files = files.filter((f) => pattern.test(f.path));
      }

      const text = files.map((f) => f.path).join("\n");
      return {
        content: [{ type: "text" as const, text: text || "(no files found)" }],
      };
    }
  );

  // --- Tool: get_file_content ---
  server.tool(
    "get_file_content",
    "Read the content of a file using its namespace-prefixed path (e.g. owner/repo/src/index.ts).",
    {
      path: z
        .string()
        .describe(
          "Namespace-prefixed file path (owner/repo/relative/path)"
        ),
    },
    async ({ path }) => {
      const user = getUser();
      const result = await multiplexer.readFile(path, user.githubPat);

      if (typeof result === "string") {
        return { content: [{ type: "text" as const, text: result }] };
      }

      return {
        content: [{ type: "text" as const, text: result.content }],
      };
    }
  );

  // --- Tool: search_code ---
  server.tool(
    "search_code",
    "Search for code across all active repositories. Returns results with namespace-prefixed paths.",
    {
      query: z.string().describe("Search query string"),
    },
    async ({ query }) => {
      const user = getUser();
      const results = await multiplexer.searchCode(
        user.activeRepositories,
        query,
        user.githubPat
      );

      if (results.length === 0) {
        return {
          content: [{ type: "text" as const, text: "No results found." }],
        };
      }

      const text = results
        .map(
          (r) =>
            `${r.path}${r.lineNumber ? `:${r.lineNumber}` : ""}\n  ${r.lineContent}`
        )
        .join("\n\n");

      return { content: [{ type: "text" as const, text }] };
    }
  );

  // --- Tool: list_repositories ---
  server.tool(
    "list_repositories",
    "List the currently active (routed) repositories.",
    {},
    async () => {
      const user = getUser();
      const repos = user.activeRepositories;
      if (repos.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: "No repositories are currently active. Use the control plane to add repositories.",
            },
          ],
        };
      }
      return {
        content: [
          {
            type: "text" as const,
            text: `Active repositories (${repos.length}/5):\n${repos.map((r) => `  - ${r}`).join("\n")}`,
          },
        ],
      };
    }
  );

  return server;
}

function guessMimeType(path: string): string {
  const ext = path.substring(path.lastIndexOf(".")).toLowerCase();
  const map: Record<string, string> = {
    ".ts": "text/typescript",
    ".tsx": "text/typescript",
    ".js": "text/javascript",
    ".jsx": "text/javascript",
    ".json": "application/json",
    ".md": "text/markdown",
    ".css": "text/css",
    ".html": "text/html",
    ".yaml": "text/yaml",
    ".yml": "text/yaml",
    ".xml": "text/xml",
    ".py": "text/x-python",
    ".rs": "text/x-rust",
    ".go": "text/x-go",
    ".java": "text/x-java",
    ".rb": "text/x-ruby",
    ".sh": "text/x-sh",
    ".sql": "text/x-sql",
  };
  return map[ext] ?? "text/plain";
}

function globToRegex(glob: string): RegExp {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\?/g, ".");
  return new RegExp(escaped);
}
