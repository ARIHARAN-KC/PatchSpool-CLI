<div align="center">

<br />
<br />

<h1>PatchSpool</h1>

<p>A terminal-based AI coding agent.</p>

<p>Plan, chat, and build inside your local project with a Bun-powered CLI, Hono API, Prisma ORM, Clerk sign-in, Neon Postgres, and OpenRouter streaming.</p>

<br />

<p>
  <a href="https://bun.com/docs/installation"><img src="https://img.shields.io/badge/Bun-000000?style=for-the-badge&logo=bun&logoColor=white" alt="Bun" /></a>&nbsp;
  <a href="https://opentui.com/"><img src="https://img.shields.io/badge/OpenTUI-111111?style=for-the-badge" alt="OpenTUI" /></a>&nbsp;
  <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React" /></a>&nbsp;
  <a href="https://hono.dev/"><img src="https://img.shields.io/badge/Hono-E36002?style=for-the-badge&logo=hono&logoColor=white" alt="Hono" /></a>&nbsp;
  <a href="https://neon.com/"><img src="https://img.shields.io/badge/Neon-00E599?style=for-the-badge&logo=neon&logoColor=black" alt="Neon" /></a>&nbsp;
  <a href="https://dashboard.clerk.com/"><img src="https://img.shields.io/badge/Clerk-6C47FF?style=for-the-badge&logo=clerk&logoColor=white" alt="Clerk" /></a>
</p>

</div>

<br />

## Upstream tutorial

PatchSpool builds on the NightCode tutorial. The original repository has a branch for each chapter. [NightCode tutorial](https://github.com/code-with-antonio/nightcode)

| Branch | Chapter |
|--------|---------|
| `main` | Final project |
| `01-project-setup-component-architecture` | Project setup and component architecture |
| `02-ui-infrastructure` | Terminal UI infrastructure |
| `03-routing-screen-layout` | Routing and screen layout |
| `04-server-shared-database` | Server, shared package, and database |
| `05-ai-chat-streamiing` | AI chat streaming |
| `06-session-management-config` | Session management and configuration |
| `07-tool-calling` | Tool calling |
| `08-user-experience` | User experience polish |
| `09-billing` | Billing and credit metering |
| `10-client-side-tool-execution` | Client-side tool execution |
| `11-the-end` | Final tutorial state |

```bash
git checkout 07-tool-calling  # Run in the upstream tutorial repository
```

## Features

- **Terminal AI Chat** - Run an AI coding assistant directly in your terminal with an OpenTUI and React interface
- **Plan and Build Modes** - Use read-only planning tools or enable write, edit, and shell execution tools for implementation
- **Streaming Responses** - Stream model output through the AI SDK with persisted session history
- **Local Project Tools** - Read files, list directories, glob, grep, write files, edit files, and run shell commands inside the current project
- **Multi-Model Support** - Choose from free OpenRouter models with tool calling
- **Persistent Sessions** - Store authenticated user sessions and messages in Neon Postgres via Prisma
- **Clerk OAuth** - Authenticate the CLI through a browser-based Clerk OAuth flow

## Getting Started

### Prerequisites

- [Bun](https://bun.com/docs/installation) installed
- A project on the [Neon Free plan](https://neon.com/pricing)
- A [Clerk Hobby application](https://clerk.com/pricing) configured for OAuth
- An [OpenRouter API key](https://openrouter.ai/keys) for free models

### 1. Install dependencies

From the PatchSpool project root, run the install command.

```bash
bun install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Set `OPENROUTER_API_KEY` in the root `.env`. The default model, `openrouter/free`, routes to a free model that supports the features used by the request, including tool calling. Use `/models` to select a specific free model. PatchSpool enforces the free model list on the server. Free capacity and rate limits apply. [OpenRouter free models and limits](https://openrouter.ai/collections/free-models)

### 3. Set up Clerk OAuth

PatchSpool opens Clerk sign-in in your browser. Clerk sends the result to the API at `/auth/callback`, and the CLI completes sign-in through that same API. Keep the server and CLI running until PatchSpool displays **Signed in**.

In your [Clerk](https://dashboard.clerk.com/) dashboard:

1. Go to **Configure > Developers > OAuth applications**.
2. Click **Add OAuth application**.
3. Name it `PatchSpool CLI` to show that name on the consent screen.
4. Select the `openid`, `email`, and `profile` scopes.
5. Turn on **Public**. This is required for the Authorization Code with PKCE flow used by the CLI.
6. Turn on **Consent screen** so users can approve the requested scopes.
7. Add `http://localhost:3000/auth/callback` as a redirect URI for local development.
8. Add your deployed callback URL as another redirect URI for production, for example `https://your-deployment.com/auth/callback`.

You can keep both local and production redirect URIs on the same OAuth application.

Copy the generated application credentials into `.env`:

| Environment variable | Clerk value |
|----------------------|-------------|
| `CLERK_OAUTH_CLIENT_ID` | OAuth application Client ID |
| `CLERK_FRONTEND_API` | Clerk frontend API URL |
| `CLERK_PUBLISHABLE_KEY` | Clerk publishable key |
| `CLERK_SECRET_KEY` | Clerk secret key |

### 4. Set up Neon Postgres

1. Create a project on Neon's Free plan and open **Connect** in the Neon console.
2. Copy the pooled connection string into `DATABASE_URL`. Turn off **Connection pooling** and copy the direct connection string into `DATABASE_URL_UNPOOLED`. Use the same branch, database, and role for both. Keep the TLS options from Neon. [Neon connection setup](https://neon.com/docs/guides/prisma)
3. Apply the schema from the repository root. The install step generates the Prisma client.

```bash
bun run --cwd packages/database db:push
```

To keep existing sessions when moving from another Postgres host, restore the database into Neon before pointing PatchSpool at it. Keep the same Clerk application so the stored sessions remain associated with the same users.

### 5. Run the server

```bash
bun run dev:server
```

The API runs on `http://localhost:3000`.

### 6. Run the CLI

In another terminal:

```bash
bun run dev:cli
```

Run `/login` in PatchSpool to sign in, then enter a prompt. To build and link the local CLI binary, run the following commands.

```bash
bun run link:cli
patchspool
```

## Project Structure

```
packages/
├── cli/                         # OpenTUI + React terminal client
│   ├── bin/                     # patchspool executable shim
│   └── src/
│       ├── components/          # Terminal UI components, dialogs, messages
│       ├── hooks/               # Chat and UI hooks
│       ├── layouts/             # Root terminal layouts
│       ├── lib/                 # API client, auth, OAuth, local tool execution
│       ├── providers/           # Dialog, keyboard, prompt, theme, toast providers
│       └── screens/             # Home, new session, and session screens
├── database/                    # Prisma schema, generated client, database exports
├── server/                      # Hono API for auth, sessions, and chat
└── shared/                      # Shared schemas, tool contracts, and model registry
```

## Scripts

| Command | Description |
|---------|-------------|
| `bun run dev:cli` | Start the CLI in watch mode |
| `bun run dev:server` | Start the Hono server with hot reload |
| `bun run build:cli` | Build the CLI package |
| `bun run link:cli` | Build and link the `patchspool` executable |
| `bun run --cwd packages/database db:generate` | Generate the Prisma client |
| `bun run --cwd packages/database db:push` | Apply the Prisma schema to Neon Postgres |

## Packages

| Package | Description |
|---------|-------------|
| `@patchspool/cli` | Terminal UI and client-side tool execution |
| `@patchspool/server` | Hono API, OpenRouter streaming, and auth checks |
| `@patchspool/database` | Prisma client and database schema |
| `@patchspool/shared` | Shared Zod schemas, AI tool contracts, and model definitions |
