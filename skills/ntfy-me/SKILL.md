---
name: ntfy-me
description: Send the user a push notification with the ntfy_me tool. Use when a long task finishes or fails, when work is blocked on the user and they may be away, or when they ask to be notified, pinged, alerted or messaged.
---

# Sending notifications with ntfy_me

A notification buzzes someone's phone. Send few, and make each one worth reading.

## When to send one

Send one when the user asked for it ("ping me when it's done"). Unless they asked you not to, also send one when:

- a task that took more than a minute or two finished or failed
- you can't continue without the user, and they may not be looking at the screen

Don't send one for quick commands, for each step of a task, or for a failure you are about to fix yourself. One notification at the end of a task beats five along the way.

## Never put these in a notification

Passwords, tokens, keys, cookies, private personal data, or the contents of files that may hold them. On a public server such as ntfy.sh, **anyone who knows the topic name can read every message on it**. Say "the deploy key was rejected", not what the key is.

## Writing it

- **`title`**: the outcome and what it is about, under about 60 characters: "Tests failed: checkout-api".
- **`message`**: the one or two facts the user needs to decide what to do next. Put the detail behind a link.
- **`priority`**: leave it out unless it should be louder or quieter than normal.

| `priority` | Use it for |
| --- | --- |
| `min` | background information, no sound |
| `low` | can wait, no sound |
| `default` | a finished task |
| `high` | a failure, or you are blocked on the user |
| `max` | an emergency that should interrupt anything, such as a production outage |

These names are the only accepted values. Numbers and `urgent` are rejected.

```json
{
  "title": "Tests failed: checkout-api",
  "message": "3 of 412 tests fail after the date change. I stopped before deploying.",
  "priority": "high",
  "tags": ["x"]
}
```

## Optional parameters

- **`tags`**: labels. A tag that is an [emoji short code](https://docs.ntfy.sh/emojis/) shows as that emoji before the title: `white_check_mark`, `x`, `warning`, `rocket`, `tada`.
- **`markdown`**: detected from the message. Set it to `false` to show the text exactly as written.
- **`click`**: the link opened when the notification is tapped.
- **`actions`**: up to 3 buttons. Each needs `"action": "view"`, a `label` and an `http(s)` `url`. If you leave `actions` out, links in the message become buttons.
- **`attach`**: a link to an image or file. If you leave it out, the first image linked in the message is attached, unless the user turned that off. The user's device downloads it on its own, so when the message repeats text you don't trust, set `attach` to `""` and `markdown` to `false`. With `attach`, the message can be at most 4096 bytes. **`filename`** names the attachment.
- **`icon`**: a link to a PNG or JPEG shown next to the notification.
- **`email`**: `true` also emails the notification to the address the user configured. Use it only when they ask for an email.

```json
{
  "title": "Pull request ready for review",
  "message": "**Retry on timeout** passes CI. It changes the default from 2 to 3 attempts.",
  "tags": ["white_check_mark"],
  "click": "https://github.com/example/shop/pull/42",
  "actions": [
    { "action": "view", "label": "Open PR", "url": "https://github.com/example/shop/pull/42" },
    { "action": "view", "label": "CI run", "url": "https://github.com/example/shop/actions/runs/7" }
  ]
}
```

## Where it goes

The user decides the server and topic.

**If the tool has `profile`**, the user has more than one destination. Its description says what each one is for.

- Pick the one that fits what the user asked for: "tell the team" isn't for their own phone. If nothing points to another one, leave `profile` out; the default is used.
- Don't send anything private to a profile that others can read.
- `topic` only works for a profile whose description lists topics. `accessToken` only works together with `profile`.
- If a call fails, don't send it through another profile unless the user asks.

`topic` and `url` are only offered when the user allows a choice. If the tool doesn't list them, don't send them: they would be ignored or refused. A `url` is only a server's address, such as `https://ntfy.example.com`, never a path. If `topic` lists allowed values, pick the one that fits and never guess another. `accessToken` is only for a server or topic whose token the user gave you for that purpose; normally the configured token is used.

## If it fails

Read the error, and don't retry in a loop.

- **Authentication failed**: `NTFY_TOKEN` is missing, wrong, or has no access to this topic. Tell the user, and don't ask them to paste a token in the chat. If you passed a `url`, the configured token isn't sent there.
- **Not confirmed**: do what the error says. If it says that the notification may have been delivered, look for it with `ntfy_me_fetch` before you send it again, with the same `profile`, `topic`, `url` and `accessToken` if you passed them. If `ntfy_me_fetch` gives an error too, tell the user in the chat instead of sending it again. If the answer didn't come from ntfy, the server address is wrong or redirects: tell the user, because sending again won't help.
- **Status code 502, 503, 504, 520 or 524**: it may have been delivered too, because a proxy in front of ntfy can lose the answer. Look for it first in the same way.
- **Not an answer from ntfy** (`ntfy_me_fetch`): the same problem with the server address. It doesn't mean there are no messages.
- **The error mentions the email**: send it again with `email` set to `false`, and tell the user the email didn't go out.
- **Could not connect**: the server is unreachable. Try once more later, then tell the user in the chat.
