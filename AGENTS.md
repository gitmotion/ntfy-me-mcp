# AGENTS.md

Guidance for AI coding agents (Codex, Claude Code, GitHub Copilot, Cursor, …) working in this repository. Human contributors: see [CONTRIBUTING.md](CONTRIBUTING.md). End-user docs: see [README.md](README.md).

**This is the single source of truth.** `CLAUDE.md` and `.github/copilot-instructions.md` are symlinks to this file, so Claude Code and Copilot read exactly this text. Edit `AGENTS.md` only. Don't replace the symlinks with copies.

## What this is

`ntfy-me-mcp` is a **stdio** (default) or **Streamable HTTP** [Model Context Protocol](https://modelcontextprotocol.io/) server, published to npm and Docker Hub/GHCR. It exposes two tools that let an AI agent talk to an [ntfy](https://ntfy.sh) server, either the public one or a self-hosted one:

| Tool | What it does | ntfy API used |
|---|---|---|
| `ntfy_me` | Publish a notification (title, message, priority, tags, markdown, view actions, click link, attachment, icon, email) | `POST {url}/{topic}` with headers |
| `ntfy_me_fetch` | Poll cached messages, with optional filters | `GET {url}/{topic}/json?poll=1&since=…` with `X-*` filter headers |

Configuration comes from env vars (`NTFY_TOPIC` required; `NTFY_URL` defaults to `https://ntfy.sh`; `NTFY_TOKEN` is optional; `NTFY_TOPICS_ALLOWLIST` is optional; `NTFY_EMAIL` is optional (`yes` needs `NTFY_TOKEN`); `NTFY_EMAIL_DEFAULT` defaults to off and needs `NTFY_EMAIL`; `NTFY_AUTO_ATTACH` defaults to on; `NTFY_ALLOW_TOPIC_OVERRIDE` and `NTFY_ALLOW_URL_OVERRIDE` default to off). They come from one place: the server's environment or, when it has no `NTFY_*` setting, a local `.env` loaded with `dotenv`. When only an ignored `.env` names a server other than ntfy.sh, startup stops.

## Commands

| Command | Use it for |
|---|---|
| `npm install` | Install dependencies (`npm ci` in CI and Docker) |
| `npm run build` | `tsc` → `build/`, then `chmod +x build/index.js`. Also a full type-check |
| `npm run typecheck` | Fast type-check of `src/` and the tests (`tsconfig.test.json`) without emitting |
| `npm test` | Vitest unit suite, single run (`vitest run`). Mocked, no network; `tests/e2e` excluded. `tests/stdout.test.ts` and `tests/serverToolList.test.ts` spawn `build/index.js`, so build first |
| `npm run test:coverage` | The unit suite with v8 coverage of `src/` (what CI runs). Fails below 75% on any metric (`vitest.config.ts`) |
| `npm run test:e2e` | End-to-end suite (`vitest.e2e.config.ts`): `build/index.js` over MCP stdio against real ntfy servers that `tests/e2e/globalSetup.ts` runs in Docker. Needs Docker and a build |
| `npm start` | Run the built server on stdio (`node build/index.js`). Needs `NTFY_TOPIC` |

CI (`.github/workflows/build-and-test.yml`) runs on Node 24 for every push and pull request, in two jobs:
- **`build-and-test`** (the publish workflows wait on this name; don't rename it): `npm ci`, `npm run typecheck`, a build into an empty `build/` that fails if the result differs from the committed `build/`, then `npm run test:coverage`.
- **`e2e`**: `npm ci`, `npm run build`, `npm run test:e2e` (Docker on the runner).

Before you finish, run `npm run build`, `npm run typecheck` and `npm test`, and `npm run test:e2e` when you change request building, headers, auth or routing.

- Use `npm test`. Bare `npx vitest` starts watch mode and never exits in a non-interactive shell.
- To exercise the built server end to end, never point it at the public `ntfy.sh` from scripts or tests. Run a local mock HTTP server, or a local ntfy container (`docker run --rm -p 8080:80 binwiederhier/ntfy serve`), and pass its URL to the server explicitly, e.g. `npx @modelcontextprotocol/inspector --cli node build/index.js -e NTFY_URL=http://127.0.0.1:8080 -e NTFY_TOPIC=test --method tools/list`. The Inspector (v2, the current `npx` default) does **not** forward your shell environment to the server, so variables set in front of the command are ignored. The server then either exits because `NTFY_TOPIC` is missing, or silently uses a `.env` in the working directory, whose `NTFY_URL` may be, or default to, `https://ntfy.sh`. Always use `-e`.

## Architecture

```
src/
  index.ts                 startup: env loading, exit when a setting can't work, tool registration, stdio transport
  http.ts                  opt-in stateless POST /mcp, bearer authentication, one server per request
  schemas/                 Zod schemas, one per domain object or tool input
    notifyTool.schema.ts     ntfy_me input
    fetchTool.schema.ts      ntfy_me_fetch input
    ntfyTopic.schema.ts      topic charset/length rules (+ "empty string means unset" helper, + allowlist enum helper)
    ntfyPriority.schema.ts   priority enum (+ "empty string means default/unset" helpers)
    optionalUrl.schema.ts    optional link inputs (blank means unset, or kept as "" for `attach`), given a validator
    ntfyClick.schema.ts      optional click link (blank means unset; validateClickUrl)
    ntfyAnswer.schema.ts     what ntfy answers: an event, a publish confirmation, a message id, a refused `since` (#69, #71)
    profile.schema.ts        the `profile` and `topic` choices, refusing unknown parameters, the list of profiles for the agent
    ntfyFetchOptions.schema.ts, messageData.schema.ts, viewAction.schema.ts, toolHandlerConfig.schema.ts
  utils/
    toolHandlers.ts        createToolHandlers(): owns ntfy_me and ntfy_me_fetch behavior
    messages.ts            fetchMessages(): poll request, NDJSON parsing, schema-validated messages
    validation.ts          security-sensitive checks: URL scheme, topic rules, view-action links, same-origin check, error sanitization
    env.ts                 parseBooleanEnv() for on/off env vars, parseTopicAllowlist() for NTFY_TOPICS_ALLOWLIST
    profiles.ts            readDestination(): reads and checks a server with its topics, token and email. parseProfiles(): several of them, by name (#43)
    profileHandlers.ts     createProfileHandlers(): picks the profile of a call, refuses what doesn't fit, names the profile in errors
    links.ts               readLinks(): every http(s) link in a message, whole and in order. The only place that decides where a link ends (#78)
    actions.ts             the first 3 links in a message → ntfy "view" actions (not the attached image)
    attachments.ts         detectImageUrl(): the image in a message to attach (markdown-it finds images and code, readLinks the rest)
    markdown.ts            markdown detection (regex fast path, markdown-it fallback); replaceImagesWithLinks() for a message sent without automatic images
    answers.ts             readAnswer(): reads ntfy's answers, with a time and a size limit
    headers.ts             encodeHeaderValue(): RFC 2047-encodes non-ASCII header values (ntfy decodes them)
    logger.ts              Logger singleton (every level writes to stderr) + describeError() for log lines
skills/                    Agent Skills for users of the server, one <name>/SKILL.md each (published with the npm package)
.claude-plugin/            marketplace.json: makes this repo a Claude Code plugin marketplace
plugins/ntfy-me/           the Claude Code plugin: the published server, its settings, and a copy of skills/ntfy-me
mcpb/                      the Claude Desktop bundle: manifest.json and build.mjs (`npm run bundle`)
tests/                     Vitest suites, one per source concern (see Testing)
build/                     compiled output; COMMITTED to git (see below)
```

**Request flow for `ntfy_me`:** the MCP SDK validates the arguments against the schema from `createNotifyToolInputSchema()` (which leaves out `topic` / `url` unless their overrides are allowed, so a stray value is silently stripped; with `NTFY_TOPICS_ALLOWLIST`, `topic` is an enum of `NTFY_TOPIC` plus the allowlist) → `handleNotifyTool` resolves the url (always `NTFY_URL` unless `allowUrlOverride`, then the bare origin of the per-call url), the topic (an allowlisted topic if one was chosen, else `NTFY_TOPIC` unless `allowTopicOverride`) and the token (a non-blank `accessToken`, else `NTFY_TOKEN` only if the url has `NTFY_URL`'s origin) and the email recipient (`resolveEmail`: `NTFY_EMAIL` if `email`, or `NTFY_EMAIL_DEFAULT` when omitted, asks for it, and only on `NTFY_URL`'s origin) → `validateNtfyUrl` / `validateNtfyTopic` → it builds headers (`Title`, `Priority`, `Tags`, `X-Markdown`, `X-Actions`, `X-Click`, `X-Attach`, `X-Filename`, `X-Icon`, `X-Email`, `Authorization`) → `POST` → it requires ntfy's confirmation in the answer (`publishReceiptSchema`: the stored message), because a 200 alone can come from a login page or from a redirect that turned the POST into a GET → it returns `content` plus `structuredContent`, both with the message's id if it looks like one (`NTFY_MESSAGE_ID_PATTERN`; the answer is untrusted). Arguments that fail the schema never reach the handler: the SDK itself returns `isError: true` with an `MCP error -32602: Input validation error` text and no `structuredContent`. Errors raised inside the handler return `isError: true`, with `structuredContent: { success: false, error }` and a message passed through `sanitizeErrorMessage`.

**Request flow for `ntfy_me_fetch`:** the same resolution and validation → `fetchMessages` (`since` defaults to `10m`; days and weeks are sent as hours, because ntfy answers 400 to them; when ntfy itself blames `since`, the error lists what it accepts) → it fails if the answer isn't ntfy's (no line looks like an ntfy event, `ntfyEventSchema`, unless it is the only one and was cut off on the way; or it is blank without ntfy's `ndjson` content type), parses newline-delimited JSON, leaves out lines that fail `messageDataSchema` and says how many in `incomplete` (#96), and groups the messages by topic.

**With profiles** (`NTFY_PROFILE_<NAME>_*`, #43), `parseProfiles` returns them and `index.ts` registers the tools differently; without any such setting it returns nothing, and all of the above stays as it is. `createProfileHandlers` calls `createToolHandlers` once per profile, with only that profile's server, topics, token and email. The schemas come from `create*ProfilesInputSchema`: they have `profile`, never `url`, and refuse unknown parameters instead of dropping them (except those a client adds to every tool, `CLIENT_PARAMETERS`).

## Rules

### stdout belongs to JSON-RPC
This is a stdio MCP server, so **anything written to stdout corrupts the protocol stream.**
- Log only through `Logger.getInstance()` (`logger.info|warn|error`), which writes to stderr.
- Never call `console.*` directly (only `logger.ts` may), and never write a file-local logging helper.
- Don't add anything that reads stdin outside the MCP transport. Startup can't prompt: an unresolved `${input:…}` `NTFY_TOKEN` exits with an error instead (#28), and so does any other `${…}` placeholder in it (#46).

### Security-sensitive code
`src/utils/validation.ts` and the request-building code in `toolHandlers.ts` / `messages.ts` are a security boundary. Tool arguments come from an LLM and may be prompt-injected.
- ntfy URLs must stay restricted to `http:` / `https:`, with no query or fragment (`validateNtfyUrl`).
- **A tool argument may choose the ntfy server (when overrides allow it), never the path, the query or where a redirect leads** (#25). ntfy reads every parameter, `email` included, from the query, and has endpoints under other paths that publish to any topic or email anyone. So a per-call `url` is reduced to its origin (`parseServerUrl`), and only `NTFY_URL`'s own server may redirect a request.
- View actions: at most 3, and each link `http:` / `https:` with no embedded credentials (`validateActionUrl` / `validateViewActions`). This is enforced in the tool schema and again before `X-Actions` is built, with fixed error messages (#29).
- The click link (`click` → `X-Click`): `http:`, `https:`, `mailto:`, `geo:` or `ntfy:` only, with no embedded credentials (`validateClickUrl`). This is enforced in the tool schema and again in the handler, with fixed error messages (#26).
- The attachment and icon links (`attach` → `X-Attach`, `icon` → `X-Icon`): `http:` / `https:` with no embedded credentials (`validateAttachUrl` / `validateIconUrl`), for an image found in the message as well as an explicit one, and always sent as the normalized URL the validator returns (#27). Never send `X-Filename` without `X-Attach`: ntfy then turns the message itself into a file. Never send `X-Attach` with a message over `NTFY_MESSAGE_SIZE_LIMIT`: ntfy then cuts the message off and still reports success.
- With `NTFY_AUTO_ATTACH=false`, no app may load an image from the message by itself. So a message only goes out as markdown if no unescaped `![` is left in it (or nothing behind one could make it an image: no `](` and no `]:`), also when the call asks for markdown (`replaceImagesWithLinks`, #88). Check the text for that, not a parser's tokens: the apps read markdown with other parsers.
- Topics must match `^[A-Za-z0-9_-]+$` and be at most 64 characters, ntfy's own limit (`ntfyTopic.schema.ts`, `validateNtfyTopic`).
- **Never reflect raw user or server text in error messages.** Errors go through `sanitizeErrorMessage`, which passes through only messages that start with an allow-listed prefix and replaces everything else with a generic fallback. When you add a new user-facing error, add its fixed prefix to the allow-list and keep any interpolated values safe (validated or constant).
- Treat fetched ntfy messages as untrusted. They're parsed with `messageDataSchema.safeParse`, never trusted raw. Their content is returned to the model on purpose (that's the tool's job), so don't add anything that acts on it.
- Never log tokens. `Authorization` headers are built in place and must not be logged.
- **The operator owns the destination.** The topic is `NTFY_TOPIC` unless `NTFY_TOPICS_ALLOWLIST` lists others (then only those, enforced by the schema enum and again in `resolveTopic`, and it wins over the override) or `NTFY_ALLOW_TOPIC_OVERRIDE=true`, and the server is `NTFY_URL` unless `NTFY_ALLOW_URL_OVERRIDE=true`. When an override is off, its parameter is left out of the tool schemas (`create*ToolInputSchema`) and the handler ignores it. The configured `NTFY_TOKEN` is only ever sent to `NTFY_URL`'s origin (`isSameOrigin`). An email recipient is a destination too: it only comes from `NTFY_EMAIL`, never from a tool argument (`yes` is the address of the account that sends the request, so it needs `NTFY_TOKEN`, not a per-call `accessToken`), is never logged, and goes only to `NTFY_URL`'s origin, so a request that carries it doesn't follow redirects (#25). Keep these properties when adding parameters that influence where a request goes. Never mix settings from the environment with settings from `./.env`: clients start the server in the folder of the open project, so before 1.6.0 a project's `.env` could fill in a missing `NTFY_URL` and receive the notifications and the token (#86).
- **With profiles, the agent only chooses a name.** A profile's handlers know nothing of another profile, so its token and email address can't reach another profile's server: keep it that way. Nothing doubtful is ignored: a wrong setting stops the server (any `NTFY_` name with `PROF` in it counts, blank or misspelled), and a call that doesn't fit is refused before anything is sent. A profile without an allowlist never shows its topic in a schema or a refusal. Error texts use the plain names (`NTFY_TOKEN`); `renameSettings` turns them into the profile's.

### Code conventions
- ESM with `module: nodenext`. Relative imports **must** use the `.js` extension (`./utils/logger.js`).
- TypeScript `strict`. No `any`; use `unknown` and narrow it.
- Prefer schema-derived types (`z.infer<typeof schema>`) over hand-written interfaces when a Zod schema already defines the shape.
- Keep the split: schemas in `src/schemas/`, ntfy-specific security checks in `validation.ts`, a destination's settings in `profiles.ts`, tool behavior in `toolHandlers.ts`, network and parsing for fetch in `messages.ts`, startup and registration in `index.ts`. Don't fold them back into one file.
- Optional tool inputs treat `""` as "not provided" (agents often send empty strings). The one exception is `attach`, where `""` turns image detection off (#27). Follow the existing helpers in `ntfyTopic.schema.ts` and `ntfyPriority.schema.ts` when you add optional enum or string inputs.
- Handlers return both `content` (text for the model) and `structuredContent` (data), and set `isError: true` on failure.
- **Header values go through `encodeHeaderValue`.** Node's `fetch` rejects header characters above U+00FF and sends Latin-1 as raw bytes. Every free-text ntfy parameter sent as a header must be wrapped so non-ASCII text arrives intact. Exceptions: `Authorization` (validated with `validateAccessToken`) and enum/boolean values such as `Priority`, `X-Priority` and `X-Markdown`. Query parameters go through `URLSearchParams`, never string concatenation. Log caught errors with `describeError()`, which redacts bearer values and URL credentials.

### `build/` is committed
The compiled `build/` directory is checked in. When you change anything under `src/`, run `npm run build` and **commit the regenerated `build/` files in the same change**. A docs-only change should leave `build/` untouched. Check with `git status` after building.

## Testing

- Vitest. The unit suite is mocked. The e2e suite (`tests/e2e`) talks only to the ntfy containers its global setup starts. No test may call the public ntfy.sh.
- Test files mirror source concerns:
  - `tests/toolHandlers.test.ts`: handler behavior, with the global `fetch` stubbed (`vi.stubGlobal`) and `fetchMessages` mocked
  - `tests/messages.test.ts`: fetch and NDJSON parsing, with the global `fetch` stubbed
  - `tests/answerLimits.test.ts`: slow, oversized and cut-off answers, with real requests to a local server
  - `tests/headers.test.ts`: RFC 2047 header encoding; `tests/toolHandlers.headers.test.ts`: encoded headers and error diagnostics in the handlers; `tests/networkErrors.test.ts`: connection-error sanitization
  - `tests/validation.test.ts`: URL/topic rules and error sanitization
  - `tests/*Schema.test.ts`: schema behavior
  - `tests/links.test.ts`, `tests/actions.test.ts`, `tests/attachments.test.ts`, `tests/markdown.test.ts`: the detection utilities. `links.test.ts` reads everyday links in everyday surroundings: add a row there for a link that is read wrong
  - `tests/profiles.test.ts`: every check of a destination's and of the profiles' settings, and that no error repeats a value
  - `tests/profileSchemas.test.ts`, `tests/profileHandlers.test.ts`: what the agent sees and what happens to a call with profiles; `tests/serverProfiles.test.ts`: the same through the built server, with a stand-in for each ntfy server
  - `tests/singleDestination.test.ts`: spawns the built server; compares tools, answers, requests and log with the stored output in `tests/fixtures`. After a change that is meant to show there, run it with `-u` and read the difference
  - `tests/serverToolList.test.ts`: spawns the built server; env → tool-schema wiring (overrides, allowlist)
  - `tests/skills.test.ts`: each `skills/*/SKILL.md` follows the Agent Skills spec, and every tool call it shows parses with the real schemas
  - `tests/install.test.ts`: the README's install buttons, the Claude Code plugin and the Claude Desktop manifest agree with the server; no link contains a token
  - `tests/docs.test.ts`: every env var `src/` reads is documented in `README.md`, `docker/README.md`, `.env.example` and the `Dockerfile`, and can be set through `smithery.yaml`; `docker/README.md` fits Docker Hub's limit
  - `tests/workflows.test.ts`: every action is pinned to a commit with its version, the image gets the release's version, a release isn't cancelled by its own tag, and a prerelease never becomes `latest` (it runs the steps' own scripts with bash)
  - `tests/e2e/*.e2e.test.ts`: end to end over MCP stdio against Docker ntfy, asserted through ntfy's own API (helpers in `tests/e2e/helpers.ts`, containers in `tests/e2e/docker.ts`)
  - `tests/stdout.test.ts`: spawns the built server; stdout stays JSON-RPC-only, an unresolved `${input:…}` or other `${…}` `NTFY_TOKEN` exits without touching stdin or stdout, an invalid `NTFY_TOPIC` / `NTFY_URL` exits before `NTFY_URL` is logged, `./.env` is loaded (as UTF-8) only when the environment has no setting, and no `DOTENV_*` variable can override the client's env or change which file is read
- Any change to tool handlers, schemas, validation or fetch parsing needs new or updated tests in the matching file.
- `npm run typecheck` also type-checks the tests (`tsconfig.test.json`); keep it clean.

## Docs that must move with the code

When you change a tool parameter, a default, an env var or an error message, update:
- `README.md`: the *Message Parameters* / *Fetch Parameters* tables, *Tool output*, *Environment Variables*
- `skills/`: `ntfy-me` explains every `ntfy_me` parameter, and `ntfy-me-setup` the client configs (`tests/skills.test.ts` checks the parameters, priorities, env vars, client configs, every example call and the safety rules)
- `plugins/ntfy-me/skills/ntfy-me/SKILL.md`: a copy of `skills/ntfy-me/SKILL.md`; copy it again when you change that one
- the install buttons in `README.md`, `plugins/ntfy-me/.claude-plugin/plugin.json` and `mcpb/manifest.json`: only the settings someone needs to start (topic, server, token). An optional setting in the manifest needs a `default`, or Claude Desktop passes its placeholder text
- `docker/README.md`: the Docker Hub page (env vars and a short tool summary; Docker Hub cuts it off at 25,000 bytes)
- `.env.example` for env vars
- `smithery.yaml` if startup configuration changes
- this file, if the architecture or a rule changes

## Review checklist

When you review a change (including as Copilot code review), check:
- [ ] Nothing new writes to stdout or reads stdin. Logging goes through `Logger`.
- [ ] New user-facing errors use a fixed, allow-listed prefix in `sanitizeErrorMessage`, and no raw input or server text reaches an error message.
- [ ] Server URL (`validateNtfyUrl`) and topic (`validateNtfyTopic`) validation still runs on every per-call and env value. Any new value placed in a URL or header is validated or encoded.
- [ ] Tests were added or updated in the matching `tests/` file. `npm run build && npm test` pass.
- [ ] `src/` changes come with the regenerated `build/` files.
- [ ] The docs listed under *Docs that must move with the code* were updated.
- [ ] The PR targets `dev` (or `testing`).

## Workflow

- **Pull requests target `dev`** (or `testing`), never `main`. `main` is protected and receives `dev` through a maintainer PR.
- Fill in `.github/PULL_REQUEST_TEMPLATE.md`.
- Keep PRs focused, one issue per PR where practical.
- When a PR is merged into `dev`, label the issue it fixes `ready for release`. The issue stays open until `dev` reaches `main`.
- Releases are cut by the maintainer: publishing a GitHub release `vX.Y.Z` triggers `publish-npm.yml`, which syncs `package.json` to the tag and publishes with provenance, `publish-mcpb.yml`, which attaches the Claude Desktop bundle to the release, and `publish-docker.yml`, which syncs it the same way, builds multi-arch images and pushes to Docker Hub and GHCR. A prerelease (a version such as `vX.Y.Z-rc.1`, or marked as one on GitHub) goes to npm as `next` and never becomes `latest` anywhere (#84). Keep the event in the workflows' concurrency groups: publishing a release also pushes its tag, and that push must not cancel it (#90). Don't bump the version or tag releases in a feature PR unless asked.
