import type {
  RepositoryId,
  RepoFileTree,
  RepoFileContent,
  SearchResult,
} from "../types/index.js";
import { toNamespacedPath, parseNamespacedPath } from "../types/index.js";
import { RepoCache } from "./repo-cache.js";

/**
 * Multiplexer: fans out requests across active repositories and
 * presents results in a unified namespace.
 */
export class Multiplexer {
  constructor(private cache: RepoCache) {}

  /**
   * Get unified file tree across all active repos, with namespace prefixing.
   */
  async getUnifiedFileTree(
    repos: RepositoryId[],
    pat?: string
  ): Promise<{ repoId: RepositoryId; path: string; type: "file" | "dir" }[]> {
    const results = await Promise.allSettled(
      repos.map((repoId) => this.cache.getFileTree(repoId, pat))
    );

    const unified: {
      repoId: RepositoryId;
      path: string;
      type: "file" | "dir";
    }[] = [];
    const warnings: string[] = [];

    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      const repoId = repos[i];
      if (result.status === "fulfilled") {
        for (const entry of result.value.entries) {
          unified.push({
            repoId,
            path: toNamespacedPath(repoId, entry.path),
            type: entry.type,
          });
        }
      } else {
        warnings.push(
          `Failed to load ${repoId}: ${result.reason?.message ?? "Unknown error"}`
        );
        // Inject warning entry per FR NFR4
        unified.push({
          repoId,
          path: toNamespacedPath(repoId, "_ROUTER_WARNING.txt"),
          type: "file",
        });
      }
    }

    return unified;
  }

  /**
   * Read a file using a namespaced path (e.g. "owner/repo/src/index.ts").
   */
  async readFile(
    namespacedPath: string,
    pat?: string
  ): Promise<RepoFileContent | string> {
    const { repoId, relativePath } = parseNamespacedPath(namespacedPath);

    // Handle synthetic warning files
    if (relativePath === "_ROUTER_WARNING.txt") {
      return `Warning: Repository ${repoId} failed to load. It may have been deleted, made private, or your access token may have been revoked.`;
    }

    return this.cache.getFileContent(repoId, relativePath, pat);
  }

  /**
   * Fan-out search across all active repos, returning namespaced results.
   */
  async searchCode(
    repos: RepositoryId[],
    query: string,
    pat?: string
  ): Promise<SearchResult[]> {
    const client = this.cache.getOrCreateClient(pat);

    const results = await Promise.allSettled(
      repos.map((repoId) => client.searchCode(repoId, query))
    );

    const unified: SearchResult[] = [];
    for (const result of results) {
      if (result.status === "fulfilled") {
        for (const hit of result.value) {
          unified.push({
            ...hit,
            path: toNamespacedPath(hit.repoId, hit.path),
          });
        }
      }
    }

    return unified;
  }
}
