# ntfy-me for Claude Code

Notifications from Claude on your phone, through [ntfy](https://ntfy.sh). The plugin adds the [ntfy-me-mcp](https://github.com/gitmotion/ntfy-me-mcp#readme) server, and a skill that teaches Claude when a notification is worth sending and what to put in it.

In Claude Code:

```
/plugin install ntfy-me --marketplace gitmotion/ntfy-me-mcp
```

It needs Node.js 24 or newer, and asks for:

| Setting | |
| --- | --- |
| Topic | The ntfy topic to send to and read from. On ntfy.sh, anyone who knows it can read it, so choose one that is hard to guess. Subscribe to it in the [ntfy app](https://ntfy.sh/app). |
| ntfy server | The address of your own server, or `https://ntfy.sh`. |
| Access token | Only for a protected topic. Claude Code stores it with your other credentials, not in a settings file. |

To change them later, run `/plugin configure ntfy-me@ntfy-me-mcp`.
