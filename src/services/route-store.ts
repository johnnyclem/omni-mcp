import { nanoid } from "nanoid";
import type { RepositoryId, UserRoute } from "../types/index.js";
import { MAX_REPOSITORIES } from "../types/index.js";

type RouteChangeListener = (userId: string, routes: RepositoryId[]) => void;

/**
 * In-memory route store. In production, replace with PostgreSQL/Redis.
 * Provides user routing state management with change notifications.
 */
export class RouteStore {
  private routes = new Map<string, UserRoute>();
  private tokenIndex = new Map<string, string>(); // authToken -> userId
  private listeners: RouteChangeListener[] = [];

  createUser(githubPat?: string): UserRoute {
    const userId = nanoid(12);
    const authToken = `omni_${nanoid(32)}`;
    const route: UserRoute = {
      userId,
      authToken,
      activeRepositories: [],
      githubPat,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.routes.set(userId, route);
    this.tokenIndex.set(authToken, userId);
    return route;
  }

  getUserByToken(token: string): UserRoute | undefined {
    const userId = this.tokenIndex.get(token);
    if (!userId) return undefined;
    return this.routes.get(userId);
  }

  getUserById(userId: string): UserRoute | undefined {
    return this.routes.get(userId);
  }

  addRepository(userId: string, repoId: RepositoryId): UserRoute {
    const route = this.routes.get(userId);
    if (!route) throw new Error(`User ${userId} not found`);
    if (route.activeRepositories.length >= MAX_REPOSITORIES) {
      throw new Error(
        `Maximum of ${MAX_REPOSITORIES} repositories reached. Remove one first.`
      );
    }
    if (route.activeRepositories.includes(repoId)) {
      return route; // Already active
    }
    route.activeRepositories.push(repoId);
    route.updatedAt = new Date();
    this.notifyListeners(userId, route.activeRepositories);
    return route;
  }

  removeRepository(userId: string, repoId: RepositoryId): UserRoute {
    const route = this.routes.get(userId);
    if (!route) throw new Error(`User ${userId} not found`);
    route.activeRepositories = route.activeRepositories.filter(
      (r) => r !== repoId
    );
    route.updatedAt = new Date();
    this.notifyListeners(userId, route.activeRepositories);
    return route;
  }

  switchRepositories(
    userId: string,
    repoIds: RepositoryId[]
  ): UserRoute {
    if (repoIds.length > MAX_REPOSITORIES) {
      throw new Error(`Maximum of ${MAX_REPOSITORIES} repositories allowed`);
    }
    const route = this.routes.get(userId);
    if (!route) throw new Error(`User ${userId} not found`);
    route.activeRepositories = [...repoIds];
    route.updatedAt = new Date();
    this.notifyListeners(userId, route.activeRepositories);
    return route;
  }

  setGithubPat(userId: string, pat: string): void {
    const route = this.routes.get(userId);
    if (!route) throw new Error(`User ${userId} not found`);
    route.githubPat = pat;
    route.updatedAt = new Date();
  }

  onRouteChange(listener: RouteChangeListener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notifyListeners(userId: string, repos: RepositoryId[]): void {
    for (const listener of this.listeners) {
      listener(userId, repos);
    }
  }
}
