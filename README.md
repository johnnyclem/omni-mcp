# OmniMCP

A dynamic, multiplexing MCP (Model Context Protocol) server router for coding agents. Point your AI agent at a single static endpoint, then dynamically route it to up to 5 GitHub repositories simultaneously.

## Features

- **Single Static Endpoint**: One MCP SSE URL for your agent configuration — never edit `mcpServers.json` again
- **Dynamic Rerouting**: Switch repositories on the fly via REST API or CLI
- **Repository Multiplexing**: Index and query up to 5 repositories as a unified workspace
- **Unified Namespace**: All file paths are prefixed with `owner/repo/` to avoid collisions
- **Fan-out Search**: `search_code` queries all active repos concurrently
- **Caching**: In-memory cache with TTL to minimize GitHub API calls
- **Partial Failure Resilience**: If a repo fails to load, the rest still work

## Quick Start

```bash
# Install dependencies
npm install

# Start the server
npm run dev

# Create a user and get your auth token
npx tsx src/cli.ts init --github-pat ghp_YOUR_TOKEN

# Add repositories
export OMNI_MCP_TOKEN=omni_YOUR_TOKEN
npx tsx src/cli.ts route add facebook/react
npx tsx src/cli.ts route add vercel/next.js

# Check active repos
npx tsx src/cli.ts route list
```

## Agent Configuration

Add to your `mcpServers.json`:

```json
{
  "omni-mcp": {
    "url": "http://localhost:3000/mcp/sse",
    "headers": {
      "Authorization": "Bearer omni_YOUR_TOKEN"
    }
  }
}
```

## MCP Tools

| Tool | Description |
|------|-------------|
| `list_files` | List all files across active repos (namespace-prefixed) |
| `get_file_content` | Read a file by its `owner/repo/path` |
| `search_code` | Fan-out code search across all active repos |
| `list_repositories` | Show currently active repositories |

## REST API

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/users` | POST | Create user, get auth token |
| `/api/routes` | GET | List active repositories |
| `/api/routes/add` | POST | Add a repository |
| `/api/routes/remove` | POST | Remove a repository |
| `/api/routes/switch` | POST | Replace all active repos |
| `/api/settings/github-pat` | POST | Set GitHub PAT |
| `/health` | GET | Health check |

## CLI Commands

```
omni-mcp init [--github-pat <pat>]   Create user and get token
omni-mcp route list                   List active repos
omni-mcp route add <owner/repo>       Add a repository
omni-mcp route remove <owner/repo>    Remove a repository
omni-mcp route switch <repos...>      Replace all active repos
omni-mcp set-pat <pat>                Set GitHub PAT
```

## Architecture

```
┌─────────────────┐    SSE     ┌─────────────────────────────┐
│   AI Agent      │◄──────────►│  OmniMCP Server             │
│ (Claude/Cursor) │   HTTP     │                             │
└─────────────────┘            │  ┌─────────────────────┐    │
                               │  │ MCP Transport (SSE)  │    │
┌─────────────────┐            │  └──────────┬──────────┘    │
│   CLI / Web     │───REST────►│  ┌──────────▼──────────┐    │
│   Dashboard     │            │  │ Multiplexer          │    │
└─────────────────┘            │  │ (fan-out + namespace) │    │
                               │  └──────────┬──────────┘    │
                               │  ┌──────────▼──────────┐    │
                               │  │ Cache + GitHub API   │    │
                               │  └─────────────────────┘    │
                               │  ┌─────────────────────┐    │
                               │  │ Route Store (state)  │    │
                               │  └─────────────────────┘    │
                               └─────────────────────────────┘
```

## Tech Stack

- **TypeScript** + **Fastify** — HTTP server
- **@modelcontextprotocol/sdk** — MCP protocol implementation
- **Octokit** — GitHub API client
- **Commander** — CLI framework
- **Zod** — Runtime validation
