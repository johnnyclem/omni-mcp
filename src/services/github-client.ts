import { Octokit } from "octokit";
import type {
  RepoFileEntry,
  RepoFileTree,
  RepoFileContent,
  RepositoryId,
  SearchResult,
} from "../types/index.js";

interface GitHubTreeItem {
  path?: string;
  type?: string;
  size?: number;
  sha?: string;
}

interface GitHubSearchItem {
  path?: string;
  repository?: { full_name?: string };
  text_matches?: Array<{
    fragment?: string;
    matches?: Array<{ indices?: number[] }>;
  }>;
}

export class GitHubClient {
  private octokit: Octokit;

  constructor(pat?: string) {
    this.octokit = new Octokit(pat ? { auth: pat } : undefined);
  }

  private parseRepoId(repoId: RepositoryId): { owner: string; repo: string } {
    const [owner, repo] = repoId.split("/");
    return { owner, repo };
  }

  async getFileTree(
    repoId: RepositoryId,
    ref = "HEAD"
  ): Promise<RepoFileTree> {
    const { owner, repo } = this.parseRepoId(repoId);

    const { data } = await this.octokit.rest.git.getTree({
      owner,
      repo,
      tree_sha: ref,
      recursive: "true",
    });

    const entries: RepoFileEntry[] = (data.tree as GitHubTreeItem[])
      .filter((item) => item.path && !isBinaryPath(item.path))
      .map((item) => ({
        path: item.path!,
        type: item.type === "tree" ? ("dir" as const) : ("file" as const),
        size: item.size,
        sha: item.sha,
      }));

    return {
      repoId,
      entries,
      fetchedAt: new Date(),
    };
  }

  async getFileContent(
    repoId: RepositoryId,
    path: string,
    ref?: string
  ): Promise<RepoFileContent> {
    const { owner, repo } = this.parseRepoId(repoId);

    const params: { owner: string; repo: string; path: string; ref?: string } =
      { owner, repo, path };
    if (ref) params.ref = ref;

    const { data } = await this.octokit.rest.repos.getContent(params);

    if (Array.isArray(data) || data.type !== "file") {
      throw new Error(`Path ${path} is not a file in ${repoId}`);
    }

    const content =
      data.encoding === "base64"
        ? Buffer.from(data.content, "base64").toString("utf-8")
        : data.content;

    return {
      repoId,
      path,
      content: content ?? "",
      encoding: "utf-8",
      size: data.size,
      sha: data.sha,
    };
  }

  async searchCode(
    repoId: RepositoryId,
    query: string
  ): Promise<SearchResult[]> {
    const { owner, repo } = this.parseRepoId(repoId);
    const qualifiedQuery = `${query} repo:${owner}/${repo}`;

    try {
      const { data } = await this.octokit.rest.search.code({
        q: qualifiedQuery,
        per_page: 20,
        headers: {
          accept: "application/vnd.github.text-match+json",
        },
      });

      return (data.items as GitHubSearchItem[]).map((item) => ({
        repoId,
        path: item.path ?? "",
        lineContent:
          item.text_matches?.[0]?.fragment ?? "",
        matchIndices: item.text_matches?.[0]?.matches?.map(
          (m) => (m.indices as [number, number]) ?? [0, 0]
        ),
      }));
    } catch {
      // Search API can fail for various reasons (rate limits, etc.)
      return [];
    }
  }
}

const BINARY_EXTENSIONS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".ico", ".svg",
  ".woff", ".woff2", ".ttf", ".eot", ".otf",
  ".zip", ".tar", ".gz", ".bz2", ".7z", ".rar",
  ".pdf", ".doc", ".docx", ".xls", ".xlsx",
  ".exe", ".dll", ".so", ".dylib", ".o", ".a",
  ".pyc", ".class", ".wasm",
  ".mp3", ".mp4", ".avi", ".mov", ".wav",
  ".sqlite", ".db",
]);

function isBinaryPath(path: string): boolean {
  const ext = path.substring(path.lastIndexOf(".")).toLowerCase();
  return BINARY_EXTENSIONS.has(ext);
}
