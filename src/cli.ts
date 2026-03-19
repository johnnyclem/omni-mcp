#!/usr/bin/env node

import { Command } from "commander";

const program = new Command();

program
  .name("omni-mcp")
  .description("CLI for managing OmniMCP router")
  .version("0.1.0");

const DEFAULT_SERVER = process.env.OMNI_MCP_SERVER ?? "http://localhost:3000";
const TOKEN = process.env.OMNI_MCP_TOKEN;

function getHeaders(): Record<string, string> {
  if (!TOKEN) {
    console.error(
      "Error: Set OMNI_MCP_TOKEN environment variable or use `omni-mcp init` first."
    );
    process.exit(1);
  }
  return {
    Authorization: `Bearer ${TOKEN}`,
    "Content-Type": "application/json",
  };
}

async function apiCall(
  path: string,
  method: string,
  body?: unknown
): Promise<unknown> {
  const url = `${DEFAULT_SERVER}${path}`;
  const res = await fetch(url, {
    method,
    headers: getHeaders(),
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    console.error(`Error (${res.status}):`, (err as Record<string, string>).error ?? err);
    process.exit(1);
  }

  return res.json();
}

// --- init: create user and get token ---
program
  .command("init")
  .description("Create a new user and get an auth token")
  .option("--github-pat <pat>", "GitHub Personal Access Token for private repos")
  .action(async (opts: { githubPat?: string }) => {
    const url = `${DEFAULT_SERVER}/api/users`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ githubPat: opts.githubPat }),
    });

    if (!res.ok) {
      console.error("Failed to create user");
      process.exit(1);
    }

    const data = (await res.json()) as Record<string, unknown>;
    console.log("User created successfully!\n");
    console.log(`  User ID:    ${data.userId}`);
    console.log(`  Auth Token: ${data.authToken}`);
    console.log(`  MCP URL:    ${DEFAULT_SERVER}/mcp/sse`);
    console.log(
      `\nSet this in your environment:\n  export OMNI_MCP_TOKEN=${data.authToken}`
    );
    console.log(
      `\nAdd to your mcpServers.json:\n${JSON.stringify(
        {
          "omni-mcp": {
            url: `${DEFAULT_SERVER}/mcp/sse`,
            headers: { Authorization: `Bearer ${data.authToken}` },
          },
        },
        null,
        2
      )}`
    );
  });

// --- route commands ---
const route = program.command("route").description("Manage active repositories");

route
  .command("list")
  .description("List currently active repositories")
  .action(async () => {
    const data = (await apiCall("/api/routes", "GET")) as {
      activeRepositories: string[];
    };
    if (data.activeRepositories.length === 0) {
      console.log("No active repositories.");
    } else {
      console.log(
        `Active repositories (${data.activeRepositories.length}/5):`
      );
      for (const repo of data.activeRepositories) {
        console.log(`  - ${repo}`);
      }
    }
  });

route
  .command("add <repository>")
  .description("Add a repository (owner/repo format)")
  .action(async (repository: string) => {
    const data = (await apiCall("/api/routes/add", "POST", {
      repository,
    })) as { activeRepositories: string[] };
    console.log(`Added ${repository}`);
    console.log(
      `Active repositories: ${data.activeRepositories.join(", ")}`
    );
  });

route
  .command("remove <repository>")
  .description("Remove a repository from active routes")
  .action(async (repository: string) => {
    const data = (await apiCall("/api/routes/remove", "POST", {
      repository,
    })) as { activeRepositories: string[] };
    console.log(`Removed ${repository}`);
    console.log(
      `Active repositories: ${data.activeRepositories.join(", ") || "(none)"}`
    );
  });

route
  .command("switch <repositories...>")
  .description("Replace all active repos with a new set (up to 5)")
  .action(async (repositories: string[]) => {
    const data = (await apiCall("/api/routes/switch", "POST", {
      repositories,
    })) as { activeRepositories: string[] };
    console.log(
      `Switched to: ${data.activeRepositories.join(", ")}`
    );
  });

// --- settings ---
program
  .command("set-pat <pat>")
  .description("Set your GitHub Personal Access Token")
  .action(async (pat: string) => {
    await apiCall("/api/settings/github-pat", "POST", { pat });
    console.log("GitHub PAT updated successfully.");
  });

program.parse();
