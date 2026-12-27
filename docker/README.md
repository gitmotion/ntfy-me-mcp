# ntfy-me-mcp

A [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) server that lets AI agents send and read [ntfy](https://ntfy.sh) notifications, on ntfy.sh or your own ntfy server.

The image runs the stdio server as a non-root user on Node 24 (Alpine), for `linux/amd64` and `linux/arm64`.

**Full documentation:** [github.com/gitmotion/ntfy-me-mcp](https://github.com/gitmotion/ntfy-me-mcp#readme)

## Quick start

Your MCP client starts the container and talks to it over stdin and stdout, so `-i` is required and `-t` must not be used. To check that the image runs:

```bash
docker run -i --rm --init -e NTFY_TOPIC=test gitmotion/ntfy-me-mcp:latest
```

It logs `ntfy-me-mcp running on stdio` and waits for a client. It sends nothing on its own. Press Ctrl+C to stop it (`--init` makes that work; MCP clients stop the server by closing stdin, so they don't need it).

On ntfy.sh, anyone who knows a topic name can read it and publish to it, so pick one that is hard to guess, or use a protected topic with an access token.

## Client configuration

`-e NAME` without a value passes the variable through from the client's `env` block, which keeps your token out of the command line.

### Claude Code (`.mcp.json`), VS Code and Copilot CLI (`~/.copilot/mcp-config.json`)

```json
{
  "mcpServers": {
    "ntfy-me-mcp": {
      "type": "stdio",
      "command": "docker",
      "args": [
        "run", "-i", "--rm",
        "-e", "NTFY_TOPIC",
        "-e", "NTFY_URL",
        "-e", "NTFY_TOKEN",
        "gitmotion/ntfy-me-mcp:latest"
      ],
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

Replace `<your-topic>` with your topic: until then, the server doesn't start. If you run your own ntfy server, also replace `https://ntfy.sh`. For a protected topic, set your access token as the environment variable `NTFY_TOKEN` before you start the client. The config only refers to it.

### Other clients

The same block works in clients that use `mcpServers`. Leave out `tools`, and change the `NTFY_TOKEN` line:

- **Grok Build (formerly Cursor)**, in `~/.cursor/mcp.json`: `"${env:MY_NTFY_AUTH}"`, with the token in `MY_NTFY_AUTH`.
- **Claude Desktop**, in `claude_desktop_config.json`: it can't refer to a variable, so a token goes into that file. For a public topic, use `""`.

Codex, OpenCode and VS Code's older `servers` format are in the [full documentation](https://github.com/gitmotion/ntfy-me-mcp#quickstart---mcp-server-configuration).

To reach an ntfy server running on the same machine, use `http://host.docker.internal:<port>` as `NTFY_URL`: inside the container, `localhost` is the container itself. On Linux, also add `"--add-host=host.docker.internal:host-gateway"` to `args`, before the image name, and make sure ntfy isn't published on `127.0.0.1` only.

## Streamable HTTP

The default is `MCP_TRANSPORT=stdio`. For a trusted server-to-server client, set
`MCP_TRANSPORT=streamable-http` and supply a random `MCP_AUTH_TOKEN` (at least 32
bearer-token characters, e.g. the output of `openssl rand -hex 32`). Set these
in the process environment. A project?s `.env` cannot enable the listener.
`MCP_HOST` defaults to `127.0.0.1` (IP addresses only) and `MCP_PORT` to `3000`.

With `NTFY_TOPIC` and `MCP_AUTH_TOKEN` exported, run the image from the repository root:

```sh
docker build -t ntfy-me-local .
docker run --rm --init -p 127.0.0.1:3000:3000 -e MCP_HOST=0.0.0.0 \
  -e MCP_TRANSPORT=streamable-http -e MCP_AUTH_TOKEN -e NTFY_TOPIC ntfy-me-local
```

Connect to `http://127.0.0.1:3000/mcp` with `Authorization: Bearer <MCP_AUTH_TOKEN>`.
Each POST is stateless. The server returns JSON and rejects requests with an Origin
header. GET and DELETE return 405 after authentication. Keep the listener private
and terminate TLS at a reverse proxy for remote access. Everyone with the key can
publish and read using all configured profiles. Use a separate `NTFY_TOKEN` for ntfy.

## Environment variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NTFY_TOPIC` | Yes | none | Topic to publish to and read from. Letters, numbers, `_` and `-`, up to 64 characters |
| `NTFY_URL` | No | `https://ntfy.sh` | ntfy server URL (`http://` or `https://`) |
| `NTFY_TOKEN` | No | none | Access token for protected topics. Only ever sent to the `NTFY_URL` server |
| `NTFY_TOPICS_ALLOWLIST` | No | none | Comma-separated topics the agent may choose from, plus `NTFY_TOPIC` |
| `NTFY_ALLOW_TOPIC_OVERRIDE` | No | `false` | `true` lets the agent choose any topic. Ignored when `NTFY_TOPICS_ALLOWLIST` is set |
| `NTFY_ALLOW_URL_OVERRIDE` | No | `false` | `true` lets the agent choose another ntfy server |
| `NTFY_EMAIL` | No | none | Address notifications can also be emailed to, or `yes` for your ntfy account's verified address. Needs an ntfy server with email enabled |
| `NTFY_EMAIL_DEFAULT` | No | `false` | `true` emails every notification unless a call opts out. Needs `NTFY_EMAIL` |
| `NTFY_AUTO_ATTACH` | No | `true` | `false` (or any other text except `true`, `1` and `yes`) stops attaching the first image linked in a message, and sends images written in markdown as links. With profiles, set it for each one |
| `NTFY_DESCRIPTION` | No | none | With profiles only: tells the agent when to use this destination |
| `NTFY_DEFAULT_PROFILE` | No | `main` | With profiles only: the profile for calls that name none |

### Several ntfy servers or topics

From version 1.7.0, one container can serve several destinations, called profiles. Each has its own settings, `NTFY_PROFILE_<NAME>_URL`, `NTFY_PROFILE_<NAME>_TOPIC` and so on, and the agent picks one by name. Docker only passes on the variables you name, so add a `-e` for every setting, or keep them in a file and use `--env-file`. The [full documentation](https://github.com/gitmotion/ntfy-me-mcp#profiles-several-places-to-send-to) has an example.

## Tools

- **`ntfy_me`** sends a notification: title, message, priority (`min`, `low`, `default`, `high`, `max`), tags and emoji, markdown, action buttons, a tap link, an image or file, an icon and an optional email.
- **`ntfy_me_fetch`** reads recent messages, filtered by time, id, title, text, priority or tags.

Every parameter is described in the [full documentation](https://github.com/gitmotion/ntfy-me-mcp#tools--usage).

## Tags and registries

- `latest`, plus a version tag (for example `1.5.0`) and a `sha-<commit>` tag for each release. A prerelease (for example `1.7.0-rc.1`) never becomes `latest`
- Docker Hub: `gitmotion/ntfy-me-mcp`
- GitHub Container Registry: `ghcr.io/gitmotion/ntfy-me-mcp`

## Links

- [Source and full documentation](https://github.com/gitmotion/ntfy-me-mcp)
- [Report a problem](https://github.com/gitmotion/ntfy-me-mcp/issues)
- [License: GPL-3.0](https://github.com/gitmotion/ntfy-me-mcp/blob/main/LICENSE)
