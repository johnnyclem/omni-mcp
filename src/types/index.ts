import { z } from "zod";

export const RepositoryIdSchema = z
  .string()
  .regex(/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/, "Must be in owner/repo format");

export type RepositoryId = z.infer<typeof RepositoryIdSchema>;

export interface UserRoute {
  userId: string;
  authToken: string;
  activeRepositories: RepositoryId[];
  githubPat?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface RepoFileEntry {
  path: string;
  type: "file" | "dir";
  size?: number;
  sha?: string;
}

export interface RepoFileTree {
  repoId: RepositoryId;
  entries: RepoFileEntry[];
  fetchedAt: Date;
}

export interface RepoFileContent {
  repoId: RepositoryId;
  path: string;
  content: string;
  encoding: string;
  size: number;
  sha: string;
}

export interface SearchResult {
  repoId: RepositoryId;
  path: string;
  lineNumber?: number;
  lineContent: string;
  matchIndices?: [number, number][];
}

export interface NamespacedPath {
  repoId: RepositoryId;
  relativePath: string;
}

export const MAX_REPOSITORIES = 5;

export function parseNamespacedPath(namespacedPath: string): NamespacedPath {
  const parts = namespacedPath.split("/");
  if (parts.length < 3) {
    throw new Error(
      `Invalid namespaced path: ${namespacedPath}. Expected format: owner/repo/path/to/file`
    );
  }
  const repoId = `${parts[0]}/${parts[1]}` as RepositoryId;
  const relativePath = parts.slice(2).join("/");
  return { repoId, relativePath };
}

export function toNamespacedPath(
  repoId: RepositoryId,
  relativePath: string
): string {
  return `${repoId}/${relativePath}`;
}
