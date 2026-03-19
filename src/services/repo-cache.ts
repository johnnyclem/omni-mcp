import type {
  RepoFileTree,
  RepoFileContent,
  RepositoryId,
} from "../types/index.js";
import { GitHubClient } from "./github-client.js";

const TREE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const CONTENT_TTL_MS = 10 * 60 * 1000; // 10 minutes

interface CacheEntry<T> {
  data: T;
  cachedAt: number;
}

/**
 * In-memory cache for repository data. In production, replace with Redis.
 * Caches file trees and file contents with TTL-based invalidation.
 */
export class RepoCache {
  private trees = new Map<string, CacheEntry<RepoFileTree>>();
  private contents = new Map<string, CacheEntry<RepoFileContent>>();
  private githubClients = new Map<string, GitHubClient>();

  getOrCreateClient(pat?: string): GitHubClient {
    const key = pat ?? "__public__";
    let client = this.githubClients.get(key);
    if (!client) {
      client = new GitHubClient(pat);
      this.githubClients.set(key, client);
    }
    return client;
  }

  async getFileTree(
    repoId: RepositoryId,
    pat?: string
  ): Promise<RepoFileTree> {
    const cached = this.trees.get(repoId);
    if (cached && Date.now() - cached.cachedAt < TREE_TTL_MS) {
      return cached.data;
    }

    const client = this.getOrCreateClient(pat);
    const tree = await client.getFileTree(repoId);
    this.trees.set(repoId, { data: tree, cachedAt: Date.now() });
    return tree;
  }

  async getFileContent(
    repoId: RepositoryId,
    path: string,
    pat?: string
  ): Promise<RepoFileContent> {
    const key = `${repoId}:${path}`;
    const cached = this.contents.get(key);
    if (cached && Date.now() - cached.cachedAt < CONTENT_TTL_MS) {
      return cached.data;
    }

    const client = this.getOrCreateClient(pat);
    const content = await client.getFileContent(repoId, path);
    this.contents.set(key, { data: content, cachedAt: Date.now() });
    return content;
  }

  invalidateRepo(repoId: RepositoryId): void {
    this.trees.delete(repoId);
    // Remove all content entries for this repo
    for (const key of this.contents.keys()) {
      if (key.startsWith(`${repoId}:`)) {
        this.contents.delete(key);
      }
    }
  }

  invalidateAll(): void {
    this.trees.clear();
    this.contents.clear();
  }
}
