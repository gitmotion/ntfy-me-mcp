FROM node:24-alpine AS build

WORKDIR /app

# Install all dependencies needed to compile the TypeScript source.
COPY package*.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src

RUN npm run build
RUN npm prune --omit=dev && npm cache clean --force

FROM node:24-alpine AS runtime

WORKDIR /app

# Create a non-root user for the final runtime image.
RUN adduser -D mcp_user

ENV NODE_ENV=production
LABEL org.opencontainers.image.source="https://github.com/gitmotion/ntfy-me-mcp"

COPY --from=build /app/package*.json ./
COPY --from=build --chown=mcp_user:mcp_user /app/node_modules ./node_modules
COPY --from=build --chown=mcp_user:mcp_user /app/build ./build

USER mcp_user

# MCP_TRANSPORT=streamable-http requires MCP_AUTH_TOKEN. Set MCP_HOST=0.0.0.0 in containers (MCP_PORT defaults to 3000).
CMD ["node", "build/index.js"]

# The following environment variables can be passed when running the container:
# - NTFY_TOPIC: Your ntfy topic name
# - NTFY_URL: Your ntfy server URL (default: https://ntfy.sh)
# - NTFY_TOKEN: Authentication token for protected topics (only sent to NTFY_URL)
# - NTFY_TOPICS_ALLOWLIST: comma-separated topics the agent may choose from, plus NTFY_TOPIC (wins over the override below)
# - NTFY_ALLOW_TOPIC_OVERRIDE: "true" to let the agent choose a per-call topic (default: locked to NTFY_TOPIC)
# - NTFY_ALLOW_URL_OVERRIDE: "true" to let the agent choose a per-call server url (default: locked to NTFY_URL)
# - NTFY_EMAIL: address notifications can also be emailed to, or "yes" for the ntfy account's verified address
# - NTFY_EMAIL_DEFAULT: "true" to email every notification unless a call passes email: false
# - NTFY_AUTO_ATTACH: "false" to turn automatic images off: none is attached, and markdown images become links (default: on)
# - NTFY_DESCRIPTION: with profiles, when to use this destination
# - NTFY_DEFAULT_PROFILE: with profiles, the one for calls that name none (default: main)
# and NTFY_PROFILE_<NAME>_URL, _TOPIC, _TOKEN and so on for every profile
