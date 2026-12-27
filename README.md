# <img src="https://m2tg1pnwn0.ufs.sh/f/GMqNN8nd9I8l9tUbmif1CnFX8Baqr7mHeicYu0AULDyNVWJE" width=30 /> ntfy-me-mcp

[![TypeScript](https://img.shields.io/npm/dependency-version/ntfy-me-mcp/dev/typescript?logo=typescript&label=TypeScript&color=blue)](https://www.typescriptlang.org/)
[![Model Context Protocol](https://img.shields.io/npm/dependency-version/ntfy-me-mcp/@modelcontextprotocol/sdk?logo=anthropic&label=MCP%20SDK&color=green)](https://modelcontextprotocol.io/)
[![NPM Version](https://img.shields.io/npm/v/ntfy-me-mcp.svg?logo=npm&color=orange)](https://www.npmjs.com/package/ntfy-me-mcp)
[![Docker Image Version](https://img.shields.io/docker/v/gitmotion/ntfy-me-mcp?logo=docker&label=Docker)](https://hub.docker.com/r/gitmotion/ntfy-me-mcp)
[![License](https://img.shields.io/badge/license-GPL--3.0-blue.svg)](LICENSE)
[![GitHub](https://img.shields.io/github/stars/gitmotion/ntfy-me-mcp?style=social)](https://github.com/gitmotion/ntfy-me-mcp)
<a href="https://www.buymeacoffee.com/gitmotion" target="_blank" rel="noopener noreferrer">
<img src="https://www.buymeacoffee.com/assets/img/custom_images/yellow_img.png" alt="Buy me a coffee" width="105px" />
</a>

> A streamlined Model Context Protocol (MCP) server for sending and fetching notifications via the ntfy service (public or self-hosted, with token support) 📲

## Quick install

[![Install in VS Code](https://img.shields.io/badge/Install_in-VS_Code-0078D4?style=for-the-badge&logo=githubcopilot&logoColor=white)](https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522ntfy-me-mcp%2522%252C%2522command%2522%253A%2522npx%2522%252C%2522args%2522%253A%255B%2522-y%2522%252C%2522ntfy-me-mcp%2522%255D%252C%2522env%2522%253A%257B%2522NTFY_TOPIC%2522%253A%2522%253Cyour-topic%253E%2522%252C%2522NTFY_URL%2522%253A%2522https%253A%252F%252Fntfy.sh%2522%257D%257D)
[![Install in Grok Build (formerly Cursor)](https://img.shields.io/badge/Install_in-Grok_Build_%28Cursor%29-000000?style=for-the-badge&logo=cursor&logoColor=white)](https://cursor.com/install-mcp?name=ntfy-me-mcp&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIm50ZnktbWUtbWNwIl0sImVudiI6eyJOVEZZX1RPUElDIjoiPHlvdXItdG9waWM%2BIiwiTlRGWV9VUkwiOiJodHRwczovL250Znkuc2gifX0%3D)
[![Install in Claude Desktop](https://img.shields.io/badge/Install_in-Claude_Desktop-D97757?style=for-the-badge&logo=claude&logoColor=white)](https://github.com/gitmotion/ntfy-me-mcp/releases/latest/download/ntfy-me-mcp.mcpb)
[![Install in Claude Code](https://img.shields.io/badge/Install_in-Claude_Code-D97757?style=for-the-badge&logo=claudecode&logoColor=white)](#after-you-click)
[![Install in Codex](https://img.shields.io/badge/Install_in-Codex-000000?style=for-the-badge)](#after-you-click)

### After you click

| Button | What to do |
| --- | --- |
| VS Code (GitHub Copilot) | Choose **Install** on the page that opens. If VS Code offers to migrate the server, accept: that moves it to the file Copilot reads. Then run the command **MCP: Open User Configuration**, pick `mcp-config.json` (or `mcp.json` if you didn't migrate), and replace `<your-topic>` with your topic. |
| Grok Build (formerly Cursor) | Confirm the install, then replace `<your-topic>` with your topic in `~/.cursor/mcp.json`. |
| Claude Desktop | Open the downloaded file. Claude Desktop asks for your topic, server and token, and you don't need Node.js. |
| Claude Code | Run `/plugin install ntfy-me --marketplace gitmotion/ntfy-me-mcp` in Claude Code 2.1.275 or newer. It asks for your topic, server and token, and includes the [`ntfy-me` skill](#agent-skills). If you added this server before, first run `claude mcp remove ntfy-me-mcp` in a terminal. Otherwise Claude Code keeps using that entry and ignores what you fill in here. |
| Codex | Run `codex mcp add ntfy-me-mcp --env "NTFY_TOPIC=<your-topic>" --env NTFY_URL=https://ntfy.sh -- npx -y ntfy-me-mcp`, with your topic in place of `<your-topic>`. |

- **Node.js 24 or newer** is needed for all of these except Claude Desktop.
- **Your topic:** on ntfy.sh, anyone who knows it can read it and publish to it, so choose one that is hard to guess. Until `<your-topic>` is replaced, the server doesn't start.
- **Your own ntfy server:** also replace `https://ntfy.sh` with its address.
- **A protected topic:** in VS Code, Grok Build and Codex, add your access token as shown in [Keeping your token out of config files](#keeping-your-token-out-of-config-files).
- **To get the notifications:** [subscribe to your topic](#setting-up-the-notification-receiver) in the ntfy app.

For any other client, or to set it up by hand, see the [configuration examples](#configuration-examples).

## Overview

ntfy-me-mcp provides AI assistants with the ability to send real-time notifications to your devices through the [ntfy.sh](https://ntfy.sh) service (either public or selfhosted with token support). Get notified when your AI completes tasks, encounters errors, or reaches important milestones - all without constant monitoring.

The server includes intelligent features like automatic URL detection for creating view actions and smart markdown formatting detection, making it easier for AI assistants to create rich, interactive notifications without extra configuration.

<table>
  <thead>
    <tr>
      <th width="50%">Preview</th>
      <th width="50%">Available via</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td valign="top"><img src="https://m2tg1pnwn0.ufs.sh/f/GMqNN8nd9I8lvhAeasbt6OQorL7fKJdgMSekE0Wanp5HXNIm" alt="autodetect-preview" width="100%"></td>
      <td valign="top">
        <table>
          <thead>
            <tr><th>Name</th><th>Link / Badge</th></tr>
          </thead>
          <tbody>
            <tr>
              <td>ntfy.sh</td>
              <td><a href="https://docs.ntfy.sh/integrations/#projects-scripts">Featured on ntfy.sh</a></td>
            </tr>
            <tr>
              <td>Glama.ai</td>
              <td><a href="https://glama.ai/mcp/servers/@gitmotion/ntfy-me-mcp"><img width="250" src="https://glama.ai/mcp/servers/@gitmotion/ntfy-me-mcp/badge" alt="ntfy-me-mcp MCP server" /></a></td>
            </tr>
            <tr>
              <td>LightNow</td>
              <td><a href="https://lightnow.ai/servers/io.github.gitmotion/ntfy-me-mcp"><img src="https://lightnow.ai/badge/io.github.gitmotion/ntfy-me-mcp" alt="LightNow capabilities" /></a></td>
            </tr>
            <tr>
              <td>MseeP.ai</td>
              <td><a href="https://mseep.ai/app/gitmotion-ntfy-me-mcp"><img width="150" src="https://mseep.net/pr/gitmotion-ntfy-me-mcp-badge.png" alt="ntfy-me-mc-mseepai" /></a></td>
            </tr>
            <tr>
              <td>Archestra.ai</td>
              <td><a href="https://archestra.ai/mcp-catalog/gitmotion__ntfy-me-mcp"><img src="https://archestra.ai/mcp-catalog/api/badge/quality/gitmotion/ntfy-me-mcp" alt="Trust Score" /></a></td>
            </tr>
          </tbody>
        </table>
      </td>
    </tr>
  </tbody>
</table>

## Features
- 🚀 **Quick Setup**: [Install buttons](#quick-install) for VS Code, Grok Build, Claude and Codex, or run it with npx or Docker
- 🔔 **Real-time Notifications**: Get updates on your phone/desktop when tasks complete
- 🎨 **Rich Notifications**: Support for topic, title, priorities, emoji tags, and detailed messages
- 🔍 **Notification Fetching**: Fetch and filter cached messages from your ntfy topics
- 🎯 **Smart Action Links**: Automatically detects URLs in messages and creates view actions
- 🔗 **Click URLs**: Choose the link that opens when the notification is tapped
- 📄 **Intelligent Markdown**: Auto-detects and enables markdown formatting when present
- 🖼️ **Images**: Shows the first image linked in a message as a preview, or attach an image, file or icon by link
- 🔒 **Secure**: Optional authentication with access tokens
- 🔑 **Input Masking**: Securely store your ntfy token in your vs config!
- 📨 **Email**: Also send notifications to your email address (needs an ntfy server with email enabled)
- 🌐 **Self-hosted Support**: Works with both ntfy.sh and self-hosted ntfy instances
- 🧭 **Profiles**: Reach [several ntfy servers](#profiles-several-places-to-send-to) from one server entry; the agent picks one by name

## Table of Contents

<table>
  <thead>
    <tr>
      <th>Section</th>
      <th>Topics</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><a href="#quick-install">Quick install</a></td>
      <td>
        <a href="#after-you-click">After You Click</a>
      </td>
    </tr>
    <tr>
      <td><a href="#quickstart---mcp-server-configuration">Quickstart - MCP Server Configuration</a></td>
      <td>
        <a href="#configuration-examples">Configuration Examples</a>
      </td>
    </tr>
    <tr>
      <td><a href="#installation">Installation</a></td>
      <td>
        <a href="#setting-up-the-notification-receiver">Setting Up the Notification Receiver</a>
      </td>
    </tr>
    <tr>
      <td><a href="#configuration">Configuration</a></td>
      <td>
        <a href="#environment-variables">Environment Variables</a><br/>
        <a href="#profiles-several-places-to-send-to">Profiles</a><br/>
        <a href="#authentication">Authentication</a><br/>
        &nbsp;&nbsp;&nbsp;&nbsp;<a href="#keeping-your-token-out-of-config-files">↳ Keeping your token out of config files</a>
      </td>
    </tr>
    <tr>
      <td><a href="#tools--usage">Tools &amp; Usage</a></td>
      <td>
        <a href="#ntfy_me-sending-notifications">ntfy_me: Sending Notifications</a><br/>
        &nbsp;&nbsp;&nbsp;&nbsp;<a href="#using-natural-language">↳ Using Natural Language</a><br/>
        &nbsp;&nbsp;&nbsp;&nbsp;<a href="#example-usage">↳ Example Usage</a><br/>
        &nbsp;&nbsp;&nbsp;&nbsp;<a href="#message-parameters">↳ Message Parameters</a><br/>
        <a href="#ntfy_me_fetch-polling-notifications">ntfy_me_fetch: Polling Notifications</a><br/>
        &nbsp;&nbsp;&nbsp;&nbsp;<a href="#using-natural-language-1">↳ Using Natural Language</a><br/>
        &nbsp;&nbsp;&nbsp;&nbsp;<a href="#example-usage-1">↳ Example Usage</a><br/>
        &nbsp;&nbsp;&nbsp;&nbsp;<a href="#fetch-parameters">↳ Fetch Parameters</a><br/>
        <a href="#tool-output">Tool output</a>
      </td>
    </tr>
    <tr>
      <td><a href="#agent-skills">Agent Skills</a></td>
      <td></td>
    </tr>
    <tr>
      <td><a href="#security">Security</a></td>
      <td></td>
    </tr>
    <tr>
      <td><a href="#development--contributions">Development &amp; Contributions</a></td>
      <td></td>
    </tr>
    <tr>
      <td><a href="#license">License</a></td>
      <td></td>
    </tr>
  </tbody>
</table>

## Quickstart - MCP Server Configuration

Choose the example that matches your client, and replace `<your-topic>` with your topic: until then, the server doesn't start. If you run your own ntfy server, also replace `https://ntfy.sh`. For a protected topic, set your access token as the environment variable `NTFY_TOKEN` before you start the client: the examples that mention it only refer to that variable (see [Keeping your token out of config files](#keeping-your-token-out-of-config-files)).

> **Tested with Ontheia:** [Ontheia](https://ontheia.ai), a self-hosted, open-source AI agent platform, reports that ntfy-me-mcp works with it and lists it among its [compatible MCP servers](https://docs.ontheia.ai/en/getting-started/03_compatible-mcp-servers/).

> **Requirements:** Node.js 24 or newer for the npx, global and local options. CI and the Docker image use Node 24. Node 22 and earlier aren't supported (npm warns `EBADENGINE`). The Docker option needs only Docker.

### Configuration Examples

<table>
  <thead>
    <tr>
      <th width="20%">Type</th>
      <th width="40%">Use Case</th>
      <th width="40%">Example</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>NPM / NPX</td>
      <td>Recommended for most MCP clients when you want the lightest setup. Goes inside the client's <code>mcpServers</code>. For a protected topic, also add the <code>NTFY_TOKEN</code> line from your client's example below to <code>env</code>. The same goes for the next two.</td>
      <td>
        <details>
          <summary>Show config</summary>
          <pre><code>{
  "ntfy-me-mcp": {
    "command": "npx",
    "args": ["-y", "ntfy-me-mcp"],
    "env": {
      "NTFY_TOPIC": "&lt;your-topic&gt;",
      "NTFY_URL": "https://ntfy.sh"
    }
  }
}</code></pre>
        </details>
      </td>
    </tr>
    <tr>
      <td>Local</td>
      <td>Use a local checkout when you are developing or changing the server yourself.
        <br>Replace <code>/absolute/path/to/ntfy-me-mcp/build/index.js</code> after building.
      </td>
      <td>
        <details>
          <summary>Show config</summary>
          <pre><code>{
  "ntfy-me-mcp": {
    "command": "node",
    "args": ["/absolute/path/to/ntfy-me-mcp/build/index.js"],
    "env": {
      "NTFY_TOPIC": "&lt;your-topic&gt;",
      "NTFY_URL": "https://ntfy.sh"
    }
  }
}</code></pre>
        </details>
      </td>
    </tr>
    <tr>
      <td>Docker</td>
      <td>Use a containerized setup when Docker is already part of your environment.
        <br/>&nbsp;&nbsp; - DockerHub: <code>gitmotion/ntfy-me-mcp:latest</code><br/>&nbsp;&nbsp; - GHCR: <code>ghcr.io/gitmotion/ntfy-me-mcp:latest</code>
      </td>
      <td>
        <details>
          <summary>Show config</summary>
          <pre><code>{
  "ntfy-me-mcp": {
    "command": "docker",
    "args": [
      "run",
      "-i",
      "--rm",
      "-e",
      "NTFY_TOPIC",
      "-e",
      "NTFY_URL",
      "-e",
      "NTFY_TOKEN",
      "gitmotion/ntfy-me-mcp:latest"
    ],
    "env": {
      "NTFY_TOPIC": "&lt;your-topic&gt;",
      "NTFY_URL": "https://ntfy.sh"
    }
  }
}</code></pre>
        </details>
      </td>
    </tr>
    <tr>
      <td>OpenCode</td>
      <td>Add to <code>opencode.json</code> in your project root (for project-level config) or <code>~/.config/opencode/opencode.json</code> (for global config). Uses <code>"mcp"</code> as the top-level key with <code>type: "local"</code> and <code>command</code> as an array.</td>
      <td>
        <details>
          <summary>Show config</summary>
          <pre><code>{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "ntfy-me-mcp": {
      "type": "local",
      "command": ["npx", "-y", "ntfy-me-mcp"],
      "environment": {
        "NTFY_TOPIC": "&lt;your-topic&gt;",
        "NTFY_URL": "https://ntfy.sh",
        "NTFY_TOKEN": "{env:NTFY_TOKEN}"
      }
    }
  }
}</code></pre>
        </details>
      </td>
    </tr>
    <tr>
      <td>Claude Code</td>
      <td>Quickest: run <code>claude mcp add ntfy-me-mcp -e "NTFY_TOPIC=&lt;your-topic&gt;" -e NTFY_URL=https://ntfy.sh -- npx -y ntfy-me-mcp</code> (add <code>--scope user</code> for all projects, or <code>--scope project</code> to write <code>.mcp.json</code>). For a token, add <code>-e 'NTFY_TOKEN=${NTFY_TOKEN:-}'</code> before the <code>--</code>. Keep the single quotes: they store the reference instead of the token.
        <br/>Or add it by hand to <code>.mcp.json</code> at your project root, which you share with your team through version control. On a public server, don't commit your topic's name: anyone who knows it can read your notifications. <code>${NTFY_TOKEN:-}</code> reads the token from your shell environment and falls back to empty.</td>
      <td>
        <details>
          <summary>Show config</summary>
          <pre><code>{
  "mcpServers": {
    "ntfy-me-mcp": {
      "command": "npx",
      "args": ["-y", "ntfy-me-mcp"],
      "env": {
        "NTFY_TOPIC": "&lt;your-topic&gt;",
        "NTFY_URL": "https://ntfy.sh",
        "NTFY_TOKEN": "${NTFY_TOKEN:-}"
      }
    }
  }
}</code></pre>
        </details>
      </td>
    </tr>
    <tr>
      <td>VS Code (GitHub Copilot) and Copilot CLI</td>
      <td>Add to <code>~/.copilot/mcp-config.json</code>. For one project only, put the same block in <code>.mcp.json</code> at its root, which Claude Code reads too. Copilot sessions reject VS Code's older <code>servers</code> format when it asks for the token, and the Local agent that supports it <a href="#vs-codes-older-local-agent">will be removed</a>.</td>
      <td>
        <details>
          <summary>Show config</summary>
          <pre><code>{
  "mcpServers": {
    "ntfy-me-mcp": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "ntfy-me-mcp"],
      "tools": ["*"],
      "env": {
        "NTFY_TOPIC": "&lt;your-topic&gt;",
        "NTFY_URL": "https://ntfy.sh",
        "NTFY_TOKEN": "${NTFY_TOKEN:-}"
      }
    }
  }
}</code></pre>
        </details>
      </td>
    </tr>
    <tr>
      <td>Grok Build (formerly Cursor)</td>
      <td>Add to <code>~/.cursor/mcp.json</code>, or to <code>.cursor/mcp.json</code> in one project. Put the token in <code>MY_NTFY_AUTH</code>: versions before 3.37 don't pass on variables whose name ends in <code>_TOKEN</code>. For a public topic, leave the <code>NTFY_TOKEN</code> line out.</td>
      <td>
        <details>
          <summary>Show config</summary>
          <pre><code>{
  "mcpServers": {
    "ntfy-me-mcp": {
      "command": "npx",
      "args": ["-y", "ntfy-me-mcp"],
      "env": {
        "NTFY_TOPIC": "&lt;your-topic&gt;",
        "NTFY_URL": "https://ntfy.sh",
        "NTFY_TOKEN": "${env:MY_NTFY_AUTH}"
      }
    }
  }
}</code></pre>
        </details>
      </td>
    </tr>
    <tr>
      <td>Claude Desktop</td>
      <td>Add to <code>claude_desktop_config.json</code> (Settings → Developer → Edit Config, in newer versions under Settings → Desktop app). It can't refer to an environment variable, so for a protected topic the token goes into this file: add a line <code>"NTFY_TOKEN": "your-access-token"</code>, and don't share it.</td>
      <td>
        <details>
          <summary>Show config</summary>
          <pre><code>{
  "mcpServers": {
    "ntfy-me-mcp": {
      "command": "npx",
      "args": ["-y", "ntfy-me-mcp"],
      "env": {
        "NTFY_TOPIC": "&lt;your-topic&gt;",
        "NTFY_URL": "https://ntfy.sh"
      }
    }
  }
}</code></pre>
        </details>
      </td>
    </tr>
    <tr>
      <td>Codex</td>
      <td>Run <code>codex mcp add ntfy-me-mcp --env "NTFY_TOPIC=&lt;your-topic&gt;" --env NTFY_URL=https://ntfy.sh -- npx -y ntfy-me-mcp</code>, or add the block to <code>~/.codex/config.toml</code> by hand. <code>env_vars</code> passes the token on from your environment. It must stand above the <code>[….env]</code> line.</td>
      <td>
        <details>
          <summary>Show config</summary>
          <pre><code>[mcp_servers.ntfy-me-mcp]
command = "npx"
args = ["-y", "ntfy-me-mcp"]
env_vars = ["NTFY_TOKEN"]

[mcp_servers.ntfy-me-mcp.env]
NTFY_TOPIC = "&lt;your-topic&gt;"
NTFY_URL = "https://ntfy.sh"</code></pre>
        </details>
      </td>
    </tr>
  </tbody>
</table>

## Installation

If you need to install and run the server directly (alternative to the MCP configuration above):

<table>
  <thead>
    <tr>
      <th>Option</th>
      <th>Example</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td valign="top"><b>Install globally</b><br/>Install once, run anywhere with the <code>ntfy-me-mcp</code> command.</td>
      <td>
        <code>npm install -g ntfy-me-mcp</code>
      </td>
    </tr>
    <tr>
      <td valign="top"><b>Run with npx</b><br/>No install needed — ideal for a quick one-off run or testing.</td>
      <td>
        <code>npx ntfy-me-mcp</code>
      </td>
    </tr>
    <tr>
      <td valign="top"><b>Install locally</b><br/>Clone the repo, install deps, build, and run via <code>npm start</code>.</td>
      <td>
        <details>
          <summary>Show steps</summary>
          <pre><code># Clone repo, install deps, configure .env, build, run<br/>
git clone https://github.com/gitmotion/ntfy-me-mcp.git
cd ntfy-me-mcp
npm install
cp .env.example .env
npm run build
npm start
</code></pre>
        </details>
      </td>
    </tr>
  </tbody>
</table>

### Setting Up the Notification Receiver

<details>
<summary>View ntfy receiver Section</summary>

1. Install the [ntfy app](https://ntfy.sh/app) on your device
    - or deploy your own ntfy server: https://docs.ntfy.sh/install/
2. Subscribe to your chosen topic (the same as your `NTFY_TOPIC` setting)

</details>

## Configuration

### Streamable HTTP

The default is `MCP_TRANSPORT=stdio`. For a trusted server-to-server client, set
`MCP_TRANSPORT=streamable-http` and supply a random `MCP_AUTH_TOKEN` (at least 32
bearer-token characters, e.g. the output of `openssl rand -hex 32`). Set these
in the process environment. A project?s `.env` cannot enable the listener.
`MCP_HOST` defaults to `127.0.0.1` (IP addresses only) and `MCP_PORT` to `3000`.

With `NTFY_TOPIC` and `MCP_AUTH_TOKEN` exported, run the image built from this checkout:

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

### Environment Variables

Set these in your MCP client's config. If you run the server yourself, you can use a `.env` file instead: `cp .env.example .env` (see [`.env.example`](.env.example)).

All settings come from one place. A `.env` file in the folder the server starts in is only read when the server's environment (your client's config or your shell) sets no `NTFY_*` variable. Blank variables count as not set. If an ignored `.env` is the only place that names your own ntfy server, the server stops and says so.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NTFY_TOPIC` | Yes | — | The ntfy topic to publish notifications to |
| `NTFY_URL` | No | `https://ntfy.sh` | ntfy server URL — change this for self-hosted instances<br/>(include port if needed, e.g. `https://your-server.com:8443`) |
| `NTFY_TOKEN` | No | — | Access token for protected topics or private servers. Only ever sent to the `NTFY_URL` server |
| `NTFY_ALLOW_TOPIC_OVERRIDE` | No | `false` | Set to `true` to let the agent choose a per-call `topic`. When off (the default), the `topic` parameter isn't offered to the agent and every notification and fetch uses `NTFY_TOPIC` |
| `NTFY_TOPICS_ALLOWLIST` | No | — | Comma-separated topics you subscribe to, e.g. `alerts,builds,deploys`. When set, the agent may send to or fetch from `NTFY_TOPIC` or one of these topics, and no other topic. The `topic` parameter is offered as a list of exactly those topics. Takes precedence over `NTFY_ALLOW_TOPIC_OVERRIDE`. An invalid entry, or a value that lists no topics (e.g. `,`), stops the server at startup |
| `NTFY_ALLOW_URL_OVERRIDE` | No | `false` | Set to `true` to let the agent choose a per-call server `url`. When off (the default), the `url` parameter isn't offered and every request goes to `NTFY_URL`. Even when on, `NTFY_TOKEN` is only sent to `NTFY_URL` |
| `NTFY_EMAIL` | No | — | The address notifications can also be emailed to: one plain address (`user@example.com`), or `yes` for the verified address of the ntfy account `NTFY_TOKEN` belongs to (so it needs `NTFY_TOKEN`). The agent can ask for an email but never choose the address. An invalid value stops the server at startup. See [Email](#email) |
| `NTFY_EMAIL_DEFAULT` | No | `false` | Set to `true` to email every notification unless a call passes `email: false`. Needs `NTFY_EMAIL`: without it the server stops at startup |
| `NTFY_AUTO_ATTACH` | No | `true` | Set to `false` to turn automatic images off: the first image linked in a message isn't attached any more, and images written in markdown are sent as links. The agent can still attach one with `attach`. Only `true`, `1` and `yes` keep it on; any other value turns it off. With [profiles](#profiles-several-places-to-send-to), set it for each one |
| `NTFY_DESCRIPTION` | No | — | Only used with [profiles](#profiles-several-places-to-send-to): one line that tells the agent when to use this destination |
| `NTFY_DEFAULT_PROFILE` | No | `main` | Only used with [profiles](#profiles-several-places-to-send-to): the profile for calls that name none. Required when `NTFY_TOPIC` isn't set |

### Profiles: several places to send to

One server entry can hold several destinations, each with its own ntfy server, topics, token and email address. The agent picks one by name for each call. You need version 1.7.0 or newer.

For example, you get your notifications on your own ntfy server, and now want to reach your team's server too. Keep what you have, and add the new one as a profile:

```json
{
  "mcpServers": {
    "ntfy-me-mcp": {
      "command": "npx",
      "args": ["-y", "ntfy-me-mcp"],
      "env": {
        "NTFY_URL": "https://ntfy.home.example",
        "NTFY_TOPIC": "<your-topic>",
        "NTFY_DESCRIPTION": "My phone: personal messages",

        "NTFY_PROFILE_WORK_URL": "https://ntfy.work.example",
        "NTFY_PROFILE_WORK_TOPIC": "builds",
        "NTFY_PROFILE_WORK_TOPICS_ALLOWLIST": "deploys,oncall",
        "NTFY_PROFILE_WORK_TOKEN": "${WORK_NTFY_TOKEN:-}",
        "NTFY_PROFILE_WORK_DESCRIPTION": "The team: builds, deploys and incidents"
      }
    }
  }
}
```

This is for Claude Code, VS Code (GitHub Copilot) and Copilot CLI. Set `WORK_NTFY_TOKEN` as shown in [Keeping your token out of config files](#keeping-your-token-out-of-config-files), with this name instead of `NTFY_TOKEN`. That section also shows how other clients refer to a variable. In Claude Desktop, the token itself has to be in the config.

"Notify me when it's done" now goes to your phone, and "tell the team that the deploy is done" to `work`. Every answer says which profile was used.

| Setting | Required | Description |
| --- | --- | --- |
| `NTFY_PROFILE_<NAME>_URL` | Yes | The profile's ntfy server. It never falls back to ntfy.sh |
| `NTFY_PROFILE_<NAME>_TOPIC` | Yes | The topic for calls that name none |
| `NTFY_PROFILE_<NAME>_DESCRIPTION` | Recommended | One line, up to 200 characters. The agent chooses by it, so say what belongs there |
| `NTFY_PROFILE_<NAME>_TOPICS_ALLOWLIST` | No | More topics the agent may use, separated by commas |
| `NTFY_PROFILE_<NAME>_TOKEN` | No | Access token, only ever sent to this profile's server |
| `NTFY_PROFILE_<NAME>_EMAIL`, `…_EMAIL_DEFAULT`, `…_AUTO_ATTACH` | No | As [above](#environment-variables), for this profile |

- **Names:** the agent sees `WORK` as `work` and `MY_TEAM` as `my-team`. Use capital letters, digits and single underscores. `MAIN` and `DEFAULT` are taken.
- **Your settings without `PROFILE_` are the profile `main`.** It's the default, and it needs `NTFY_URL` too, even for ntfy.sh. If you don't want it, leave `NTFY_TOPIC` out and set `NTFY_DEFAULT_PROFILE`.
- **Profiles share nothing.** One without a token sends without a token, even if another profile on the same server has one. Use a variable of its own for each token. `NTFY_AUTO_ATTACH=false` only turns automatic images off for `main`, so set `NTFY_PROFILE_<NAME>_AUTO_ATTACH=false` for the others too.
- **Don't make a public topic the default.** Every call that names no profile goes there.
- **A mistake stops the server**, so that nothing goes to the wrong place: a missing server or topic, a misspelled `NTFY_PROFILE_…` setting, or a placeholder your client didn't replace. The log names the setting. Not everything stops it: without a token, for example, it starts, and the log says `without a token`. So check the log once, as shown below.
- **`NTFY_ALLOW_TOPIC_OVERRIDE` and `NTFY_ALLOW_URL_OVERRIDE` have no effect with profiles.** List the topics in `…_TOPICS_ALLOWLIST` instead.

The install buttons for Claude Code (a plugin) and Claude Desktop only have fields for one destination. To use profiles there, remove what the button installed and add the server to your config by hand, as in this section and in [Quickstart](#quickstart---mcp-server-configuration).

**Check it once.** Versions before 1.7.0 ignore profiles and send everything to `NTFY_TOPIC`. The server's log has a line for every profile:

```text
Profile main (default): https://ntfy.home.example, one topic, without a token, without an email address.
Profile work: https://ntfy.work.example, 3 topics, with a token, without an email address.
```

In Claude Code, `claude --debug-file ntfy.log mcp list` writes it to `ntfy.log`. In VS Code, run **MCP: List Servers**, choose the server, then **Show Output**. Claude Desktop keeps it in `~/Library/Logs/Claude` (macOS) or `%APPDATA%\Claude\logs` (Windows).

<details>
<summary>Codex, Docker and other ways to pass the settings</summary>

**Codex**, in `~/.codex/config.toml`. The token stays in the environment variable of the same name:

```toml
[mcp_servers.ntfy-me-mcp]
command = "npx"
args = ["-y", "ntfy-me-mcp"]
env_vars = ["NTFY_PROFILE_WORK_TOKEN"]

[mcp_servers.ntfy-me-mcp.env]
NTFY_URL = "https://ntfy.home.example"
NTFY_TOPIC = "<your-topic>"
NTFY_PROFILE_WORK_URL = "https://ntfy.work.example"
NTFY_PROFILE_WORK_TOPIC = "builds"
NTFY_PROFILE_WORK_DESCRIPTION = "The team: builds, deploys and incidents"
```

**Docker** only passes on the variables you name. Add a `-e` for every setting, or put them all in a file and use `--env-file`:

```json
{
  "mcpServers": {
    "ntfy-me-mcp": {
      "command": "docker",
      "args": ["run", "-i", "--rm", "--env-file", "/home/you/ntfy.env", "gitmotion/ntfy-me-mcp:latest"]
    }
  }
}
```

</details>

<details>
<summary>Asking you before one profile is used</summary>

An agent can choose the wrong profile, and one that has read hostile text could be talked into it. Claude Code 2.1.352 and newer can ask you first, for example before anything goes to the profile `public`. In `~/.claude/settings.json`:

```json
{
  "permissions": {
    "ask": ["mcp__ntfy-me-mcp__ntfy_me(profile:public)"]
  }
}
```

The part after `mcp__` is the name your config gives the server, here `ntfy-me-mcp`. The rule only sees a profile that the call names, so don't make that profile the default. Other clients can only ask for a whole tool. If you want "always allow" for one destination and not for another, use one server entry for each instead of profiles.

</details>

### Email

ntfy can also [email a notification](https://docs.ntfy.sh/publish/#e-mail-notifications). Set `NTFY_EMAIL`, and the agent can ask for it with `email: true`; or set `NTFY_EMAIL_DEFAULT=true` to email everything.

- **The address is yours, not the agent's.** It only comes from `NTFY_EMAIL`, so a prompt-injected agent can't send mail to anyone else. With `yes`, a call that brings its own `accessToken` is never emailed, because ntfy would use that account's address. It's never logged, and it's only sent to the `NTFY_URL` server: with `NTFY_ALLOW_URL_OVERRIDE=true`, a notification to another server is never emailed.
- **Your ntfy server must have email enabled.** Self-hosted servers need the [`smtp-sender-*` settings](https://docs.ntfy.sh/config/#e-mail-notifications). ntfy.sh limits how many emails you can send per day.
- **If the server refuses the email, it drops the whole notification**, not just the email. The tool then returns an error that says how to send it without the email. A success means ntfy accepted the notification, not that the email arrived.
- **`NTFY_URL` must be the server's final address.** A notification with an email isn't sent on when the server redirects, for example from `http://` to `https://`.

### Authentication

This MCP server supports both authenticated and unauthenticated ntfy endpoints:

- **Public Topics**: When using public topics on ntfy.sh or other public servers, no authentication is required.
- **Protected Topics**: 
  - For protected topics or private servers, you need to provide an access token via `NTFY_TOKEN` env variable or in the `accessToken` parameter of the tool.
  - If authentication is required but not provided, you'll receive a clear error message explaining how to add your token.

<a id="secure-token-handling-vscode"></a>

#### Keeping your token out of config files

Set the token as an environment variable before you start the client, and only refer to it in the config:

| Client | In the config |
| --- | --- |
| Claude Code, VS Code (GitHub Copilot), Copilot CLI | `"NTFY_TOKEN": "${NTFY_TOKEN:-}"` |
| VS Code's own `mcp.json`, where its install button puts the server | `"NTFY_TOKEN": "${env:NTFY_TOKEN}"` |
| Grok Build (formerly Cursor) | `"NTFY_TOKEN": "${env:MY_NTFY_AUTH}"`, with the token in `MY_NTFY_AUTH` |
| OpenCode | `"NTFY_TOKEN": "{env:NTFY_TOKEN}"` |
| Codex | `env_vars = ["NTFY_TOKEN"]`, directly below `[mcp_servers.ntfy-me-mcp]` |
| Claude Desktop | Can't refer to a variable. The token has to be in `claude_desktop_config.json`, so don't share that file |

The client itself has to see the variable. If you start it from a terminal, set the variable there first. These commands ask for the token, so it doesn't end up in your shell's history. For Grok Build, write `MY_NTFY_AUTH` instead of `NTFY_TOKEN` in them.

| Where | Command |
| --- | --- |
| Linux and macOS terminal (bash, zsh) | `printf 'ntfy token: '; read -rs NTFY_TOKEN; export NTFY_TOKEN`. On Linux, also start desktop apps from this terminal, not from the menu |
| macOS, for apps you start from the Dock | the line above, then `launchctl setenv NTFY_TOKEN "$NTFY_TOKEN"`. Repeat it after a restart |
| Windows (PowerShell) | `[Environment]::SetEnvironmentVariable('NTFY_TOKEN', [Net.NetworkCredential]::new('', (Read-Host 'ntfy token' -AsSecureString)).Password, 'User')`, then restart the client |

If a client passes a reference on without filling it in, the server gets text such as `${NTFY_TOKEN}` instead of your token. It then exits at startup and says so in the client's MCP server log, because ntfy servers with auth enabled, such as ntfy.sh, would reject every request.

##### VS Code's older Local agent

Its `mcp.json` uses `servers` instead of `mcpServers`, and can ask for the token and store it. VS Code [removes the Local agent in February 2027](https://code.visualstudio.com/docs/agents/reference/mcp-configuration), and Copilot sessions reject this format's `${input:…}` prompts, so use it only if you still work with the Local agent.

<details>
<summary>Show the older VS Code mcp.json</summary>

```json
{
  "inputs": [
    {
      "type": "promptString",
      "id": "ntfy_token",
      "description": "ntfy access token",
      "password": true
    }
  ],
  "servers": {
    "ntfy-me-mcp": {
      "command": "npx",
      "args": ["-y", "ntfy-me-mcp"],
      "env": {
        "NTFY_TOPIC": "<your-topic>",
        "NTFY_URL": "https://ntfy.sh",
        "NTFY_TOKEN": "${input:ntfy_token}"
      }
    }
  }
}
```

</details>

> The `PROTECTED_TOPIC` env var was removed in `v1.4.0`. For protected topics, set `NTFY_TOKEN`, resolved by your client, instead.

## Tools & Usage

### `ntfy_me`: Sending Notifications

#### Using Natural Language

- When working with your AI assistant, you can use natural phrases to request notifications:

```
"ntfyme with a summary of the task when complete"
"Send me a notification when the build is complete"
"Notify me when the task is done"
"Alert me after generating the code"
"Message me when the process finishes"
"Send an alert with high priority"
```

#### Example Usage

<table>
  <thead>
    <tr>
      <th width="50%">Input</th>
      <th width="50%">Output</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td valign="top"><pre><code>{
  "title": "Code Generation Complete",
  "message": "Your React component is ready, with full TypeScript types.",
  "priority": "high",
  "tags": ["white_check_mark", "code", "react"]
}</code></pre></td>
      <td valign="top"><pre><code>{
  "success": true,
  "endpoint": "https://ntfy.sh/ntfymetest"
}</code></pre></td>
    </tr>
  </tbody>
</table>

#### Message Parameters

<table>
  <thead>
    <tr>
      <th width="10%">Parameter</th>
      <th width="40%">Description</th>
      <th width="10%">Required</th>
      <th width="40%">Details / Example</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td valign="top"><code>title</code></td>
      <td valign="top">The notification title. Unicode and emoji are supported</td>
      <td valign="top">Yes</td>
      <td valign="top">—</td>
    </tr>
    <tr>
      <td valign="top"><code>message</code></td>
      <td valign="top">The notification body</td>
      <td valign="top">Yes</td>
      <td valign="top">—</td>
    </tr>
    <tr>
      <td valign="top"><code>profile</code></td>
      <td valign="top">The name of the destination to use. <b>Only offered with <a href="#profiles-several-places-to-send-to">profiles</a></b>. Then <code>url</code> isn't, <code>topic</code> only works for a profile with a list of topics, and <code>accessToken</code> only together with <code>profile</code></td>
      <td valign="top">No</td>
      <td valign="top"><i>Default: <code>NTFY_DEFAULT_PROFILE</code>, or <code>main</code></i></td>
    </tr>
    <tr>
      <td valign="top"><code>url</code></td>
      <td valign="top">Address of another ntfy server, without a path. <b>Only offered when <code>NTFY_ALLOW_URL_OVERRIDE=true</code></b>. <code>NTFY_TOKEN</code> is only sent to the <code>NTFY_URL</code> server; pass <code>accessToken</code> for another server</td>
      <td valign="top">No</td>
      <td valign="top"><i>Default: <code>NTFY_URL</code></i></td>
    </tr>
    <tr>
      <td valign="top"><code>topic</code></td>
      <td valign="top">Custom ntfy topic. <b>Only offered when <code>NTFY_TOPICS_ALLOWLIST</code> is set (then limited to <code>NTFY_TOPIC</code> and those topics) or <code>NTFY_ALLOW_TOPIC_OVERRIDE=true</code></b>; otherwise every notification goes to <code>NTFY_TOPIC</code></td>
      <td valign="top">No</td>
      <td valign="top"><i>Default: <code>NTFY_TOPIC</code></i></td>
    </tr>
    <tr>
      <td valign="top"><code>accessToken</code></td>
      <td valign="top">Access token for protected topics. A blank value (<code>""</code>, spaces) counts as not provided</td>
      <td valign="top">No</td>
      <td valign="top"><i>Default: <code>NTFY_TOKEN</code></i></td>
    </tr>
    <tr>
      <td valign="top"><code>priority</code></td>
      <td valign="top">Message priority level</td>
      <td valign="top">No</td>
      <td valign="top"><i>Default: <code>"default"</code></i><br/>Options: <code>min</code>, <code>low</code>, <code>default</code>, <code>high</code>, <code>max</code></td>
    </tr>
    <tr>
      <td valign="top"><code>tags</code></td>
      <td valign="top">Array of notification tags. Supports emoji shortcodes for visual indicators — see the <a href="https://docs.ntfy.sh/emojis/">full list</a>.</td>
      <td valign="top">No</td>
      <td valign="top">
        <code>warning</code> → ⚠️<br/>
        <code>white_check_mark</code> → ✅<br/>
        <code>rocket</code> → 🚀<br/>
        <code>tada</code> → 🎉
      </td>
    </tr>
    <tr>
      <td valign="top"><code>markdown</code></td>
      <td valign="top">Boolean to enable markdown formatting. Auto-detected when markdown syntax is present (headers, lists, code blocks, links, bold/italic) — no need to set explicitly. Can be overridden manually. With <code>NTFY_AUTO_ATTACH=false</code> (with <a href="#profiles-several-places-to-send-to">profiles</a>, for each one), images in it are sent as links.</td>
      <td valign="top">No</td>
      <td valign="top">
        <i>Auto-detection: no configuration needed.</i><br/><br/>
        <details>
          <summary>Manual override example</summary>
          <pre><code>{
  title: "Task Complete",
  message: "Regular plain text message",
  markdown: false  // Force disable
}</code></pre>
        </details>
      </td>
    </tr>
    <tr>
      <td valign="top"><code>actions</code></td>
      <td valign="top">Array of view action objects for clickable links (at most 3 per notification). Links in the message get a button automatically (the first 3, except <code>localhost</code>). For manual control, each action requires <code>action</code>, <code>label</code>, and an <code>http://</code> or <code>https://</code> <code>url</code> without embedded credentials, with an optional <code>clear</code> flag.</td>
      <td valign="top">No</td>
      <td valign="top">
        <details>
          <summary>Auto-detection example</summary>
          <pre><code>{
  title: "Build Complete",
  message: "View at https://github.com/org/repo/pull/123"
}</code></pre>
          Automatically creates view actions for detected URLs.
        </details>
        <details>
          <summary>Manual configuration example</summary>
          <pre><code>{
  title: "Pull Request Review",
  message: "Ready for final checks",
  actions: [
    {
      action: "view",
      label: "View PR",
      url: "https://github.com/org/repo/pull/123"
    },
    {
      action: "view",
      label: "View Changes",
      url: "https://github.com/org/repo/pull/123/files",
      clear: true
    }
  ]
}</code></pre>
        </details>
      </td>
    </tr>
    <tr>
      <td valign="top"><code>click</code></td>
      <td valign="top">Link opened when the notification itself is tapped (ntfy's <a href="https://docs.ntfy.sh/publish/#click-action">click action</a>). Must be <code>http://</code>, <code>https://</code>, <code>mailto:</code>, <code>geo:</code> or <code>ntfy://</code>, without embedded credentials. A blank value counts as not provided</td>
      <td valign="top">No</td>
      <td valign="top"><code>{ "click": "https://github.com/user/repo/actions/runs/123" }</code></td>
    </tr>
    <tr>
      <td valign="top"><code>attach</code></td>
      <td valign="top">Link to an image or file to <a href="https://docs.ntfy.sh/publish/#attach-file-from-a-url">attach</a>. ntfy apps show images as a preview. If you leave it out, the first image in the message is attached: a markdown image (<code>![alt](link)</code>), otherwise a link whose path ends in <code>.png</code>, <code>.jpg</code>, <code>.jpeg</code>, <code>.gif</code> or <code>.webp</code>. Links inside code, SVGs, and links a phone can't reach (<code>localhost</code>, <code>127.0.0.1</code>, host names without a dot) are ignored. Set it to <code>""</code> to attach nothing, or turn automatic images off for every call with <code>NTFY_AUTO_ATTACH=false</code> (with <a href="#profiles-several-places-to-send-to">profiles</a>, for each one).<br/><br/>ntfy cuts off a message with an attachment after 4096 bytes (its default limit; on a server with a lower one, use <code>""</code> for longer messages). So a longer message is sent without its image, and one with <code>attach</code> returns an error and isn't sent. The attached image gets no automatic action button. Links must be <code>http://</code> or <code>https://</code>, without embedded credentials</td>
      <td valign="top">No</td>
      <td valign="top"><code>{ "attach": "https://example.com/chart.png" }</code></td>
    </tr>
    <tr>
      <td valign="top"><code>filename</code></td>
      <td valign="top">Name shown for the attachment. Ignored when there is no attachment</td>
      <td valign="top">No</td>
      <td valign="top"><code>{ "filename": "chart.png" }</code></td>
    </tr>
    <tr>
      <td valign="top"><code>icon</code></td>
      <td valign="top">Link to a PNG or JPEG shown as the notification's <a href="https://docs.ntfy.sh/publish/#icons">icon</a>. Same link rules as <code>attach</code>. A blank value counts as not provided</td>
      <td valign="top">No</td>
      <td valign="top"><code>{ "icon": "https://example.com/logo.png" }</code></td>
    </tr>
    <tr>
      <td valign="top"><code>email</code></td>
      <td valign="top"><code>true</code> also emails this notification to the address set in <code>NTFY_EMAIL</code>; <code>false</code> skips the email when <code>NTFY_EMAIL_DEFAULT=true</code>. If <code>NTFY_EMAIL</code> isn't set, <code>true</code> returns an error and nothing is sent. See <a href="#email">Email</a></td>
      <td valign="top">No</td>
      <td valign="top"><i>Default: <code>NTFY_EMAIL_DEFAULT</code></i><br/><br/><code>{ "email": true }</code></td>
    </tr>
  </tbody>
</table>

### `ntfy_me_fetch`: Polling Notifications

#### Using Natural Language

AI assistants understand various ways to request message fetching:

```
"Show me my recent notifications"
"Get messages from the last hour"
"Find notifications with title 'Build Complete'"
"Search for messages with the test_tube tag"
"Show notifications from the updates topic from the last 24hr"  # needs updates in NTFY_TOPICS_ALLOWLIST (or NTFY_ALLOW_TOPIC_OVERRIDE=true)
"Check my latest alerts"
```

#### Example Usage

<table>
  <thead>
    <tr>
      <th width="50%">Input</th>
      <th width="50%">Output</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td valign="top"><pre><code>{
  "since": "6h"
}</code></pre></td>
      <td valign="top"><pre><code>{
  "success": true,
  "messageCount": 1,
  "topics": {
    "ntfymetest": [
      {
        "id": "On4Jeo1ENDCB",
        "time": 1775859291,
        "event": "message",
        "topic": "ntfymetest",
        "message": "Test",
        "title": "Test",
        "priority": 3,
        "expires": 1775902491
      }
    ]
  }
}</code></pre></td>
    </tr>
  </tbody>
</table>

#### Fetch Parameters

<table>
  <thead>
    <tr>
      <th>Parameter</th>
      <th>Description</th>
      <th>Required</th>
      <th>Details / Example</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td valign="top"><code>profile</code></td>
      <td valign="top">The name of the destination to use. <b>Only offered with <a href="#profiles-several-places-to-send-to">profiles</a></b>. Then <code>url</code> isn't, <code>topic</code> only works for a profile with a list of topics, and <code>accessToken</code> only together with <code>profile</code></td>
      <td valign="top">No</td>
      <td valign="top"><i>Default: <code>NTFY_DEFAULT_PROFILE</code>, or <code>main</code></i></td>
    </tr>
    <tr>
      <td valign="top"><code>url</code></td>
      <td valign="top">Address of another ntfy server, without a path. <b>Only offered when <code>NTFY_ALLOW_URL_OVERRIDE=true</code></b>. <code>NTFY_TOKEN</code> is only sent to the <code>NTFY_URL</code> server; pass <code>accessToken</code> for another server</td>
      <td valign="top">No</td>
      <td valign="top"><i>Default: <code>NTFY_URL</code></i></td>
    </tr>
    <tr>
      <td valign="top"><code>topic</code></td>
      <td valign="top">Topic to fetch messages from. <b>Only offered when <code>NTFY_TOPICS_ALLOWLIST</code> is set (limited to <code>NTFY_TOPIC</code> and those topics) or <code>NTFY_ALLOW_TOPIC_OVERRIDE=true</code></b></td>
      <td valign="top">No</td>
      <td valign="top"><i>Default: <code>NTFY_TOPIC</code></i><br/><br/><code>{ "topic": "updates", "since": "all" }</code></td>
    </tr>
    <tr>
      <td valign="top"><code>accessToken</code></td>
      <td valign="top">Access token for protected topics. A blank value (<code>""</code>, spaces) counts as not provided</td>
      <td valign="top">No</td>
      <td valign="top"><i>Default: <code>NTFY_TOKEN</code></i></td>
    </tr>
    <tr>
      <td valign="top"><code>since</code></td>
      <td valign="top">How far back to retrieve messages</td>
      <td valign="top">No</td>
      <td valign="top">
        <i>Default: <code>"10m"</code></i><br/>
        Options: a time span (<code>'10m'</code>, <code>'1h'</code>, <code>'1d'</code>, <code>'1w'</code>), a Unix timestamp in seconds, <code>'all'</code>, or a message ID for what came after that message. ntfy v2.31.0 and newer can then also repeat other messages from the same second, so skip the ones you have already seen. A message ID that ntfy no longer has returns all cached messages<br/>
        Example: <code>{ "since": "30m" }</code>
      </td>
    </tr>
    <tr>
      <td valign="top"><code>messageId</code></td>
      <td valign="top">Find a specific message by its ID</td>
      <td valign="top">No</td>
      <td valign="top"><code>{ "messageId": "xxxxXXXXxxxx" }</code></td>
    </tr>
    <tr>
      <td valign="top"><code>messageText</code></td>
      <td valign="top">Find messages containing exact text content</td>
      <td valign="top">No</td>
      <td valign="top"><code>{ "messageText": "Build Complete" }</code></td>
    </tr>
    <tr>
      <td valign="top"><code>messageTitle</code></td>
      <td valign="top">Find messages with exact title/subject</td>
      <td valign="top">No</td>
      <td valign="top"><code>{ "messageTitle": "Build Complete", "priorities": "high", "since": "1d" }</code></td>
    </tr>
    <tr>
      <td valign="top"><code>priorities</code></td>
      <td valign="top">Find messages with specific priority levels. A single value or an array.</td>
      <td valign="top">No</td>
      <td valign="top"><code>{ "priorities": "high" }</code><br/><code>{ "priorities": ["high", "max"] }</code></td>
    </tr>
    <tr>
      <td valign="top"><code>tags</code></td>
      <td valign="top">Find messages with specific tags. A single tag or an array; every listed tag must be present.</td>
      <td valign="top">No</td>
      <td valign="top"><code>{ "tags": "error" }</code><br/><code>{ "tags": ["error", "warning"] }</code></td>
    </tr>
  </tbody>
</table>

### Tool output

Both tools return human-readable `content` for the model and a machine-readable `structuredContent` object. For `ntfy_me_fetch`, `content` also includes the fetched messages as JSON. That text comes from whoever published to the topic, so treat it as untrusted (see [Security](#security)).

| Tool | Success (`structuredContent`) |
| --- | --- |
| `ntfy_me` | `{ "success": true, "endpoint": "https://ntfy.sh/your-topic", "id": "xE73Iyuabi37" }`<br/>`id` is the new message's ID. Replies are the messages that `ntfy_me_fetch` lists after it |
| `ntfy_me_fetch` | `{ "success": true, "messageCount": 1, "topics": { "your-topic": [ /* messages */ ] } }`<br/>When the server returns an empty response (no cached messages in the requested window): `{ "success": true, "topic": "your-topic", "messages": [] }`<br/>When messages are missing, `incomplete` says which ones and what to do: ntfy cut the list off, at its size limit or partway because of a limit or an error, or lines of its answer couldn't be read |

**With [profiles](#profiles-several-places-to-send-to)**, both also return `profile` and `endpoint`, which say where the call went, and errors name the profile. If the ntfy server passed a request on to another server, `endpoint` is that server's address without the path. A parameter the tool doesn't have is refused instead of ignored.

**Invalid arguments** (a missing `title`, a malformed `topic`, an unknown `priority`, …) are rejected by the MCP SDK's schema validation before the tool runs. They come back with `isError: true` and a text-only `MCP error -32602: Input validation error: …` message that names the field and the expected format, with no `structuredContent`.

**Failures inside the tool** set `isError: true` and return `{ "success": false, "error": "<message>" }`. The error message is specific for an invalid `url`, `topic`, link (`actions`, `click`, `attach`, `icon`) or attachment, an authentication failure (HTTP 401/403), an answer that isn't ntfy's (`... not confirmed.` / `... not an answer from ntfy.`, for example from a login page, or because `NTFY_URL` redirects), a server that keeps redirecting, a connection that broke before the whole answer arrived, no complete answer within 45 seconds, an answer larger than 64 MB, a non-2xx status code (`... Status code: 500`, with advice if the notification asked for an email or ntfy refused `since`), an email that can't be sent (`Invalid email configuration: ...`), or a server that can't be reached (`... could not connect to the ntfy server (ECONNREFUSED)`, with Node's error code). Anything else is reported generically (`Failed to send ntfy notification` / `Failed to fetch ntfy messages`), so raw input or server text is never echoed back to the model. The full underlying error is written to the server's stderr log.

**When `ntfy_me` can't know whether the notification was delivered**, the error says so, and that the agent should check with `ntfy_me_fetch` before sending it again. That is the case when the connection broke before ntfy's whole answer arrived, when the answer took too long or couldn't be read, and when a proxy in front of ntfy may have lost it (`... Status code: 502`, `503` or `504`, and Cloudflare's `520` and `524`).

**`Status code: 500` from your own ntfy server, now and then:** without a `cache-file`, ntfy keeps its messages in memory, and can answer with a 500 when several requests meet (its log says `database table is locked`). The notification may have reached your devices all the same, because ntfy sends it to them before it stores it. Set `cache-file` on the ntfy server, and `cache-startup-queries` [as ntfy's docs show](https://docs.ntfy.sh/config/#message-cache_1).

## Agent Skills

The tools tell an agent how to send a notification. These optional [Agent Skills](https://agentskills.io) teach it when to send one and what to put in it. They work in Claude Code, Codex, GitHub Copilot, Cursor and other agents that support skills. The agent loads one only when it needs it. The [Claude Code plugin](#quick-install) already includes `ntfy-me`.

| Skill | What it teaches |
| --- | --- |
| [`ntfy-me`](skills/ntfy-me/SKILL.md) | When a notification is worth sending, how to write it, what to keep out of it, and what to do when it fails |
| [`ntfy-me-setup`](skills/ntfy-me-setup/SKILL.md) | How to add this server to your client, choose a safe topic, and test it |
| [`ntfy-me-ask`](skills/ntfy-me-ask/SKILL.md) | How to ask you a question through ntfy and wait for your reply. **Anyone who can publish to the topic can answer**, so install it only if your topic is access-controlled |

```bash
# The first two, in the current project (add -g for all your projects)
npx skills add gitmotion/ntfy-me-mcp --skill ntfy-me ntfy-me-setup

# Asking questions through ntfy, if you want it
npx skills add gitmotion/ntfy-me-mcp --skill ntfy-me-ask
```

Without any skill, the server still sends every MCP client a few lines of basic guidance (MCP `instructions`).

## Security

ntfy-me-mcp treats every tool argument as untrusted, because it comes from a model that may have read prompt-injected content.

- **URLs:** only `http://` and `https://` server URLs without a query (`?`) or fragment (`#`) are accepted, from both the `url` argument and `NTFY_URL`. URLs with embedded credentials (`https://user:pass@…`) are rejected; use `NTFY_TOKEN` or `accessToken`.
- **Startup checks:** a missing or invalid `NTFY_TOPIC`, or an invalid `NTFY_URL` (not http(s), or containing `user:pass@`, `?` or `#`), stops the server at startup. The error names the variable and is written to stderr, which your MCP client shows in its server log. The server checks these before logging `NTFY_URL`, so embedded credentials never reach the log.
- **Tokens and logs:** access tokens must be printable ASCII without spaces. Errors are written to stderr with bearer values and URL credentials redacted.
- **Topics:** letters, numbers, `_` and `-` only, up to 64 characters.
- **Error messages:** only a fixed set of known-safe messages reaches the model. Everything else is replaced with a generic message, so attacker-controlled text is never reflected back (see [#13](https://github.com/gitmotion/ntfy-me-mcp/issues/13)).
- **Fetched messages are untrusted input.** `ntfy_me_fetch` hands message content to the model, and anyone who knows a public topic's name can publish to it. On ntfy.sh, use a hard-to-guess topic name, or a protected topic with an access token.
- **Destination control:** by default, every notification and fetch goes to `NTFY_TOPIC` on `NTFY_URL`. The agent is never offered the `topic` or `url` parameters, so a prompt-injected call can't send your notifications, or your topic name (which is effectively a password on public ntfy.sh), to another topic or server (see [#21](https://github.com/gitmotion/ntfy-me-mcp/issues/21)).
  - `NTFY_TOPICS_ALLOWLIST=alerts,builds` lets the agent choose among the topics you actually subscribe to, plus `NTFY_TOPIC`, and no other topic (see [#34](https://github.com/gitmotion/ntfy-me-mcp/issues/34)). Any other topic is rejected before a request is made, with no silent fallback. These topic names, **including `NTFY_TOPIC`**, appear in the tool schema, so the model and your MCP client can see them. Without an allowlist, the tool schema never contains a topic name. On public ntfy.sh, a topic name works like a password, so only use the allowlist with names you're comfortable sharing with them, or with protected topics.
  - `NTFY_ALLOW_TOPIC_OVERRIDE=true` and `NTFY_ALLOW_URL_OVERRIDE=true` opt back in to any topic or server, independently. If `NTFY_TOPICS_ALLOWLIST` is also set, it wins over `NTFY_ALLOW_TOPIC_OVERRIDE`.
  - A per-call `url` can only be a server's address, such as `https://ntfy.example.com`. A path is rejected and that server's redirects aren't followed, because ntfy has other addresses that publish to any topic or email anyone.
  - Even with url overrides on, `NTFY_TOKEN` and `NTFY_EMAIL` are only ever sent to the `NTFY_URL` server. Other servers get no credentials unless the call supplies its own `accessToken`.
  - With [profiles](#profiles-several-places-to-send-to), the agent can only choose between the destinations you set up. Each token and email address only goes to its own profile's server. A call with an unknown profile, or with a topic of another one, is refused before a request is made. The agent can still choose the wrong profile, so give each a clear description, and don't make a public topic the default.
- **Attachments and icons:** ntfy doesn't download these links; the devices receiving the notification do, often as soon as it arrives. So the link must be reachable from them, and whoever runs the linked server learns the device's IP address and anything the agent put in the link. The device makes that request to any address it can reach, your ntfy server and home network included. Only `http://` and `https://` links without embedded credentials are accepted. This applies to images found in the message too, so an agent that repeats untrusted text can attach an image from it. The ntfy web and Android apps also load an image written in markdown (`![alt](link)`) as soon as the message is on screen. For one call, `attach: ""` and `markdown: false` prevent that. `NTFY_AUTO_ATTACH=false` prevents it for all of them: images written in markdown are then sent as links. With [profiles](#profiles-several-places-to-send-to), set it for each one. If the server can't be sure that no image is left, because `![` stands inside code or the message is longer than 4096 characters, it sends the whole message as plain text, without formatting.
- **Tokens:** keep `NTFY_TOKEN` in an environment variable and [refer to it](#keeping-your-token-out-of-config-files) instead of writing it into a config file.

Found a vulnerability? Please report it privately through [GitHub security advisories](https://github.com/gitmotion/ntfy-me-mcp/security/advisories/new) rather than in a public issue.

## Development & Contributions

Contributions are welcome! Please see [CONTRIBUTING.md](CONTRIBUTING.md), which include general guidelines, setup steps, etc.

## License

This project is licensed under the GNU General Public License v3.0 - see the [LICENSE](LICENSE) file for details.

---

Made with ❤️ by [gitmotion](https://github.com/gitmotion)
