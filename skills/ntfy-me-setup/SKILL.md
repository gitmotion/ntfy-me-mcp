---
name: ntfy-me-setup
description: Install and configure the ntfy-me-mcp server in Claude Code, VS Code, Grok Build (formerly Cursor), Claude Desktop or Codex, choose a safe topic, and check that a notification arrives. Use when the user wants to set up ntfy notifications for their agent or fix a setup that doesn't work.
---

# Setting up ntfy-me-mcp

It needs Node.js 24 or newer (check with `node --version`), or [Docker](https://hub.docker.com/r/gitmotion/ntfy-me-mcp).

The client examples below use stdio. For a standalone Streamable HTTP server, set `MCP_TRANSPORT=streamable-http` and a separate random `MCP_AUTH_TOKEN` of at least 32 bearer-token characters in the process environment. The default endpoint is `http://127.0.0.1:3000/mcp` (`MCP_HOST`, `MCP_PORT`). Configure bearer authentication through the client’s secret store. Never paste the key into chat.

## 1. Choose the server and topic

Ask the user whether they have their own ntfy server. If not, use the public one, `https://ntfy.sh`.

On ntfy.sh a topic name works like a password: anyone who knows it can read and send messages. Suggest a random one, and don't use a name from the project:

```bash
node -e 'console.log("alerts-" + require("node:crypto").randomBytes(8).toString("hex"))'
```

A topic may contain letters, numbers, `_` and `-`, up to 64 characters.

Have the user subscribe to it now, in the [ntfy app](https://ntfy.sh/app) or their server's web page.

## 2. Handle the token safely

Only a protected topic needs an access token. **Never ask the user to paste it in the chat, put it on a command line, or write it into a file that is committed.** Have the user set it as the environment variable `NTFY_TOKEN` before they start the client. The client itself must see it: a desktop app may not get variables set only in a terminal (on macOS, `launchctl setenv`). The configs below only refer to that variable. For a public topic, leave the token out.

**On a public server, keep the topic name out of committed files too.** Prefer the user-level configs below to one in the project.

## 3. Add the server

Replace `<your-topic>` with the topic, and `https://ntfy.sh` if the user has their own server.

### Claude Code

```bash
claude mcp add ntfy-me-mcp --scope user -e "NTFY_TOPIC=<your-topic>" -e NTFY_URL=https://ntfy.sh -- npx -y ntfy-me-mcp
```

For a token, add `-e 'NTFY_TOKEN=${NTFY_TOKEN:-}'` before the `--`. **Keep the single quotes:** they store the reference instead of the token.

### Codex

```bash
codex mcp add ntfy-me-mcp --env "NTFY_TOPIC=<your-topic>" --env NTFY_URL=https://ntfy.sh -- npx -y ntfy-me-mcp
```

For a token, add this to `~/.codex/config.toml`, directly below the line `[mcp_servers.ntfy-me-mcp]`. Further down it would land in another section, and Codex wouldn't start:

```toml
env_vars = ["NTFY_TOKEN"]
```

### VS Code and Copilot CLI

In `~/.copilot/mcp-config.json`:

```json
{
  "mcpServers": {
    "ntfy-me-mcp": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "ntfy-me-mcp"],
      "tools": ["*"],
      "env": {
        "NTFY_TOPIC": "<your-topic>",
        "NTFY_URL": "https://ntfy.sh",
        "NTFY_TOKEN": "${NTFY_TOKEN:-}"
      }
    }
  }
}
```

If the user's VS Code already has a `mcp.json` with a `servers` key, leave it and add this server to the file above anyway: Copilot sessions reject that format's `${input:…}` prompts. Only for the deprecated Local harness, follow the [README](https://github.com/gitmotion/ntfy-me-mcp#secure-token-handling-vscode).

### Grok Build (formerly Cursor)

The same `mcpServers` format, in `~/.cursor/mcp.json`, but refer to the token as `"NTFY_TOKEN": "${env:MY_NTFY_AUTH}"` and have the user set `MY_NTFY_AUTH` instead. Cursor before version 3.37 doesn't pass on variables whose name ends in `_TOKEN`.

### Claude Desktop

The same `mcpServers` format, in `claude_desktop_config.json`. It doesn't fill in `${...}` references, so for a protected topic the user has to type the token into that file. For a public topic, delete the `NTFY_TOKEN` line.

Optional settings, such as more than one topic (`NTFY_TOPICS_ALLOWLIST`) or email (`NTFY_EMAIL`), are in the [README](https://github.com/gitmotion/ntfy-me-mcp#environment-variables).

### A second server, or a place for something else

When the user already has a working entry and wants to reach another ntfy server or topic too, don't add a second entry. Add a profile to the `env` of the one they have:

```json
{
  "mcpServers": {
    "ntfy-me-mcp": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "ntfy-me-mcp"],
      "env": {
        "NTFY_URL": "https://ntfy.home.example",
        "NTFY_TOPIC": "<your-topic>",
        "NTFY_DESCRIPTION": "My phone: personal messages",
        "NTFY_PROFILE_WORK_URL": "https://ntfy.work.example",
        "NTFY_PROFILE_WORK_TOPIC": "builds",
        "NTFY_PROFILE_WORK_TOKEN": "${WORK_NTFY_TOKEN:-}",
        "NTFY_PROFILE_WORK_DESCRIPTION": "The team: builds, deploys and incidents"
      }
    }
  }
}
```

- It needs version 1.7.0 or newer. The first settings are then the profile `main`, and they need `NTFY_URL`.
- Ask the user what each profile is for and write it into its description. You will choose by it later.
- `main` is the default: every message that names no profile goes there. If others can read it, make another one the default with `NTFY_DEFAULT_PROFILE`.
- The Claude Code plugin and the Claude Desktop button only hold one destination. To use profiles, remove them and add the server by hand as above.
- Each token is a reference to a variable of its own, written as shown for that client above.
- Profiles share no settings. If the user turned automatic images off with `NTFY_AUTO_ATTACH=false`, set `NTFY_PROFILE_WORK_AUTO_ATTACH` to `false` too.
- `NTFY_ALLOW_TOPIC_OVERRIDE` and `NTFY_ALLOW_URL_OVERRIDE` have no effect with profiles. List the topics the user needs in `NTFY_PROFILE_WORK_TOPICS_ALLOWLIST`, or in `NTFY_TOPICS_ALLOWLIST` for `main`.

Everything else about profiles is in the [README](https://github.com/gitmotion/ntfy-me-mcp#profiles-several-places-to-send-to).

## 4. Test it

Restart the client so it loads the server, then call `ntfy_me`:

```json
{
  "title": "ntfy is set up",
  "message": "Your agent can now send you notifications.",
  "tags": ["tada"]
}
```

Ask the user whether it arrived. The tool reporting success only means the ntfy server accepted it. With profiles, send one to each, and ask where they arrived.

## If it doesn't work

- **The server doesn't start**: read its log in the client. It exits with a message naming the setting that is wrong, such as `NTFY_TOPIC` or `NTFY_URL`.
- **"unresolved" placeholder in the log**: the client passed `${...}` through as text. Use the reference shown for that client above, and check that the variable was set before the client started, without printing it: `[ -n "$NTFY_TOKEN" ] && echo set`.
- **Authentication failed**: the topic is protected, and `NTFY_TOKEN` is missing, wrong, or has no access to it.
- **Success, but nothing arrives**: compare the topic and the server in the app with the configured ones, letter by letter.
