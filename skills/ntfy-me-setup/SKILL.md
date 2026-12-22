---
name: ntfy-me-setup
description: Install and configure the ntfy-me-mcp server in Claude Code, VS Code, Cursor, Claude Desktop or Codex, choose a safe topic, and check that a notification arrives. Use when the user wants to set up ntfy notifications for their agent or fix a setup that doesn't work.
---

# Setting up ntfy-me-mcp

It needs Node.js 24 or newer (check with `node --version`), or [Docker](https://hub.docker.com/r/gitmotion/ntfy-me-mcp).

## 1. Choose the server and topic

Ask the user whether they have their own ntfy server. If not, use the public one, `https://ntfy.sh`.

On ntfy.sh a topic name works like a password: anyone who knows it can read and send messages. Suggest a random one, and don't use a name from the project:

```bash
node -e 'console.log("alerts-" + require("node:crypto").randomBytes(8).toString("hex"))'
```

A topic may contain letters, numbers, `_` and `-`, up to 64 characters.

Have the user subscribe to it now, in the [ntfy app](https://ntfy.sh/app) or their server's web page.

## 2. Handle the token safely

Only a protected topic needs an access token (`NTFY_TOKEN`). **Never ask the user to paste it in the chat, put it on a command line (`-e`, `--env`), or write it into a file that is committed.** Each client below has a way to read it from somewhere safer. Tell the user where to put it, and let them do it.

On a public server, treat the topic name the same way: keep it out of files that are committed.

## 3. Add the server

Leave out `NTFY_URL` for ntfy.sh, and `NTFY_TOKEN` for a public topic.

### Claude Code

```bash
claude mcp add ntfy-me-mcp --scope user -e NTFY_TOPIC=your-topic -e NTFY_URL=https://ntfy.sh -- npx -y ntfy-me-mcp
```

The `--` is required. With a token, add this to `.mcp.json` in the project instead. It reads the token from the `NTFY_TOKEN` environment variable, which the user must set before starting Claude Code, and Claude Code asks them to approve the server:

```json
{
  "mcpServers": {
    "ntfy-me-mcp": {
      "command": "npx",
      "args": ["-y", "ntfy-me-mcp"],
      "env": {
        "NTFY_TOPIC": "your-topic",
        "NTFY_URL": "https://ntfy.example.com",
        "NTFY_TOKEN": "${NTFY_TOKEN:-}"
      }
    }
  }
}
```

### Cursor

The same `mcpServers` format, in `~/.cursor/mcp.json`, but Cursor only understands `"NTFY_TOKEN": "${env:NTFY_TOKEN}"`. The variable must be visible to the Cursor app, not only to a terminal.

### Claude Desktop

The same `mcpServers` format, in `claude_desktop_config.json`. It doesn't fill in `${...}` references, so the user enters the token itself there. Leave the `NTFY_TOKEN` line out for a public topic.

### VS Code

In the user-level `mcp.json` (command: "MCP: Open User Configuration"), or `.vscode/mcp.json` if the topic may be shared with everyone who has the project. The key is `servers`, and VS Code can ask for the token and store it securely:

```json
{
  "inputs": [
    { "type": "promptString", "id": "ntfy_token", "description": "ntfy access token", "password": true }
  ],
  "servers": {
    "ntfy-me-mcp": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "ntfy-me-mcp"],
      "env": {
        "NTFY_TOPIC": "your-topic",
        "NTFY_URL": "https://ntfy.sh",
        "NTFY_TOKEN": "${input:ntfy_token}"
      }
    }
  }
}
```

### Codex

```bash
codex mcp add ntfy-me-mcp --env NTFY_TOPIC=your-topic --env NTFY_URL=https://ntfy.sh -- npx -y ntfy-me-mcp
```

With a token, the user sets the `NTFY_TOKEN` environment variable, and you add this line under `[mcp_servers.ntfy-me-mcp]` in `~/.codex/config.toml` so Codex passes it on:

```toml
env_vars = ["NTFY_TOKEN"]
```

Optional settings, such as more than one topic (`NTFY_TOPICS_ALLOWLIST`) or email (`NTFY_EMAIL`), are in the [README](https://github.com/gitmotion/ntfy-me-mcp#environment-variables).

## 4. Test it

Restart the client so it loads the server, then call `ntfy_me`:

```json
{
  "title": "ntfy is set up",
  "message": "Your agent can now send you notifications.",
  "tags": ["tada"]
}
```

Ask the user whether it arrived. The tool reporting success only means the ntfy server accepted it.

## If it doesn't work

- **The server doesn't start**: read its log in the client. It exits with a message naming the setting that is wrong, such as `NTFY_TOPIC` or `NTFY_URL`.
- **"unresolved" placeholder in the log**: the client passed `${...}` through as text. Use a form that client supports, or the token itself.
- **Authentication failed**: the topic is protected, and `NTFY_TOKEN` is missing, wrong, or has no access to it.
- **Success, but nothing arrives**: compare the topic and the server in the app with the configured ones, letter by letter.
