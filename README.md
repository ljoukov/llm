# @ljoukov/llm

[![npm version](https://img.shields.io/npm/v/@ljoukov/llm.svg)](https://www.npmjs.com/package/@ljoukov/llm)
[![npm downloads](https://img.shields.io/npm/dm/@ljoukov/llm.svg)](https://www.npmjs.com/package/@ljoukov/llm)
[![CI](https://github.com/ljoukov/llm/actions/workflows/ci.yml/badge.svg)](https://github.com/ljoukov/llm/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/@ljoukov/llm.svg)](./LICENSE)

Unified TypeScript wrapper over:

- **OpenAI Responses API** and **ChatGPT subscription access** (`provider: "openai"`)
- **Anthropic Claude API** and **Claude Code subscription access** (`provider: "anthropic"`)
- **Google Gemini** via **Vertex AI** or the **Gemini Developer API** (`provider: "google"`)
- **Vercel AI Gateway** with namespaced model passthrough (`provider: "vercel"`)
- **Fireworks** for selected DeepSeek, GLM, Kimi, and MiniMax serverless models (`provider: "fireworks"`)
- **xAI Grok API** and **Grok CLI subscription access** (`provider: "xai"`)
- **Native System 1 decisions** with Google, OpenAI, Fireworks Rune, and TypeSafe Jev via `decide()`
- **Agentic orchestration with subagents** via `runAgentLoop()` + built-in delegation control tools

Designed around a single streaming API that yields:

- response text deltas
- thought (reasoning summary) deltas
- usage token counts + reported or estimated USD cost, with unknown prices represented explicitly

## Migrating to v17

Public OpenAI Images and hosted Responses image tools now accept GPT Image 2.6. Update public
`gpt-image-2` selections in image requests, agent settings, and hosted tool configuration:

| v16 selection | v17 replacement |
| --- | --- |
| `{ model: "openai:api:gpt-image-2" }` | `{ model: "openai:api:gpt-image-2.6-sunburst" }` |
| `{ provider: "openai", model: "gpt-image-2" }` | `{ provider: "openai", model: "gpt-image-2.6-flare" }` |
| `{ type: "image-generation", model: "gpt-image-2" }` | `{ type: "image-generation", model: "gpt-image-2.6-sunburst" }` |

For Codex subscription images, use `{ model: "openai:subscription:gpt-image-2" }`. See
[Image Generation](#image-generation) for route-specific options and examples.

## Migrating to v16

Update saved configuration, qualified model strings, and CLI arguments that select a retired OpenAI
text model. The direct OpenAI API and ChatGPT subscription allowlists each contain four text models.

| Previous OpenAI model | Replacement |
| --- | --- |
| `gpt-6-astra` | `gpt-6.2-astra` |
| `gpt-6.1-sol`, `gpt-6-sol`, `gpt-5.6-sol`, `gpt-5.6` | `gpt-6.2-sol` |
| `gpt-5.6-terra` | `gpt-6.1-terra` |
| `gpt-5.6-luna` | `gpt-6-luna` |

```ts
await generateText({ model: "openai:api:gpt-6.2-sol", input: "Hello" });
await generateText({
  model: "openai:subscription:gpt-6.2-astra",
  speed: "ultrafast",
  input: "Hello",
});
```

Keep speed in the separate `speed` field, or use `--speed ultrafast` with supported CLI selections.
Both GPT-6.2 models use `low` as their lowest reasoning effort. Check the
[processing speeds](#processing-speed) for tier availability.

## Migrating to v15

Rename `FIREWORKS_TOKEN` to `FIREWORKS_API_KEY` in your environment and deployment secrets.
Fireworks now reads only `FIREWORKS_API_KEY`; the old variable is ignored.

```bash
export FIREWORKS_API_KEY="your-api-key"
```

## Migrating reasoning settings in v14.1

Reasoning now adapts known unsupported levels by default. Existing Grok calls can keep `thinkingLevel: "max"`;
Grok 4.6/4.7 receive `xhigh`, and Grok 4.5 receives `high`. `ultra` selects the highest known level while retaining
its existing agent delegation behavior. No model-list request is required before generation.

```ts
// Portable intent; adapts to the selected model's known levels.
await generateText({ model: "xai:subscription:grok-4.7", input: "Hello", thinkingLevel: "max" });
// Exact named level, with local rejection if known to be unsupported.
await generateText({ model: "xai:subscription:grok-4.7", input: "Hello", thinkingLevel: "xhigh", thinkingLevelPolicy: "strict" });
```

Audit `thinking.requestedLevel`, `thinking.effectiveLevel`, and `thinking.source` on results and traces.
See [reasoning resolution and discovery](#discovering-reasoning-controls) for caching and unknown-model behavior.

## Migrating to v14

v14 intentionally removes the old gateway environment names without compatibility aliases:

| Previous setting | Replacement |
| --- | --- |
| `CHATGPT_AUTH_TOKEN_PROVIDER_URL` | `LLM_AUTH_URL` |
| `CHATGPT_AUTH_TOKEN_PROVIDER_API_KEY` | `LLM_AUTH_API_KEY` |
| `CHATGPT_AUTH_ADMIN_API_KEY` / Worker `CHATGPT_AUTH_API_KEY` | `LLM_AUTH_ADMIN_API_KEY` |
| `CHATGPT_CODEX_PROXY_URL` | `LLM_PROXY_URL` |
| `CHATGPT_CODEX_PROXY_API_KEY` / proxy `CODEX_PROXY_API_KEY` | `LLM_PROXY_API_KEY` |

Remove `CHATGPT_AUTH_TOKEN_PROVIDER_STORE`; selection and refresh coordination always use D1.
Deployment configuration uses `LLM_AUTH_WORKER_NAME`, `LLM_AUTH_DATABASE_NAME`, `LLM_AUTH_DATABASE_ID`,
and optional `LLM_AUTH_HOSTNAME`. The source directories are now `workers/llm-auth` and `vercel/llm-proxy`.
Deploy a new Worker and new proxy alongside the old deployments to keep old clients running. The new
service uses separate `llm_auth_*` tables and uniquely named migrations; it can share a D1 database
with the old service without reusing its accounts, keys, or refresh tokens. Connect new sessions.

```ts
// Same remote settings work for both selections:
await generateText({ model: "openai:subscription:gpt-6.2-sol", input: "Hello" });
await generateText({ model: "xai:subscription:grok-4.7", input: "Hello" });
```

## Install

```bash
npm i @ljoukov/llm
```

Requires Node.js 22 or newer.

## Model selection

Use a typed provider, a model ID, and an optional access mode on every generation or agent request:

```ts
import { generateText, parseModelRef, type LlmModelRef } from "@ljoukov/llm";

const model = {
  provider: "vercel",
  model: "reflection/beam-free",
} satisfies LlmModelRef;

const result = await generateText({ ...model, input: "Return exactly: OK" });

const subscriptionResult = await generateText({
  provider: "openai",
  model: "gpt-6.2-sol",
  access: "subscription",
  speed: "fast",
  input: "Return exactly: OK",
});

// Qualified strings work directly in every generation and agent request.
const configuredResult = await generateText({
  model: "openai:subscription:gpt-6.2-sol",
  speed: "fast",
  input: "Return exactly: OK",
});

// The parser also builds a reusable structured selection from configuration.
const selection = parseModelRef("openai:subscription:gpt-6.2-sol");
const parsedResult = await generateText({ ...selection, speed: "fast", input: "Return exactly: OK" });
```

`access` is `"api"` by default. `"subscription"` selects the provider's locally authenticated subscription transport;
it never falls back to a paid API key. An explicit provider always takes precedence over environment-based selection.
The discriminated `LlmModelRef` type rejects unsupported provider/model/access combinations.

| Provider | Access | Models |
| --- | --- | --- |
| `openai` | API or subscription | Separate closed literal allowlists of native `gpt-*` IDs; speed is a separate modifier |
| `anthropic` | API or subscription | Native `claude-*` IDs on either route |
| `google` | API | Supported Gemini IDs, authenticated with a Gemini key or Vertex service account |
| `fireworks` | API | The short IDs in the Fireworks pricing table |
| `vercel` | API | Known short IDs or a namespaced `publisher/model` ID |
| `xai` | API or subscription | Grok models exposed by the respective route |

Vercel namespaced IDs use the template literal type `` `${string}/${string}` ``. The library accepts future catalog
entries without a package release and validates nonempty namespace/model segments and whitespace at runtime.
For example, all of these are valid Vercel selections:

```ts
const models = [
  { provider: "vercel", model: "reflection/beam-free" },
  { provider: "vercel", model: "nvidia/nemotron-3.5-lightning-free" },
  { provider: "vercel", model: "moonshotai/kimi-k3.1-pro" },
  { provider: "vercel", model: "minimax/minimax-m3" },
  { provider: "vercel", model: "zai/glm-5.3" },
] satisfies LlmModelRef[];
```

A namespaced ID requires an explicit Vercel provider. Accepting an ID passes the request through; the provider still
controls availability, credentials, limits, supported modalities, tools, structured outputs, and reasoning options.
OpenAI IDs remain closed allowlists; selecting another provider does not open the direct OpenAI route to arbitrary strings.

`parseModelRef()` requires all three fields: `"<provider>:<api|subscription>:<model>"`. Qualified strings in the
request's `model` field use the same format. Both forms normalize to the same validated route; contradictory explicit
`provider` or `access` fields are rejected. The first two colons delimit routing fields and the remaining model ID is
preserved, including provider-native colons. There is no speed suffix, fourth colon component, or query-string syntax.
For known short IDs, omitting `provider` retains model-based inference and Vercel/Fireworks preference. Subscription-only
models require an explicit subscription route even when supplied as a bare string.

### Processing speed

Use `speed: "standard" | "fast" | "ultrafast"` independently of model identity and `thinkingLevel`:

```ts
const selection = {
  provider: "openai",
  access: "subscription",
  model: "gpt-6.2-sol",
  speed: "fast",
} satisfies LlmModelRef;

const result = await generateText({ ...selection, input: "Hello" });
```

Omitting `speed` preserves the provider's default; explicit `"standard"` requests standard processing. Supported speeds
depend on provider, access mode, and model. Unsupported combinations fail validation.

GPT-6.2 Sol and Astra support Ultrafast on the API and eligible subscriptions. At launch, Pro 500
subscribers can use Ultrafast with either model and Pro 200 subscribers can use it with Sol. Eligible
Enterprise and Edu workspaces can enable access through their administrator.
See [OpenAI's launch announcement](https://openai.com/index/introducing-gpt-6-2-astra-sol/).

Anthropic fast processing is supported on Claude Opus 5.5 and Claude Fable 5.2. On Vercel AI Gateway,
`openai/gpt-6.2-astra` and `openai/gpt-6.2-sol` support Fast and Ultrafast. Vercel also supports
Fast on other known OpenAI text IDs and `anthropic/claude-opus-5-5`. Use `listModels()` to inspect
each route's `supportedSpeeds`. See [Vercel's GPT-6.2 announcement](https://vercel.com/changelog/gpt-6-2-astra-and-sol-now-available-on-ai-gateway).

Adapters follow [OpenAI Fast mode](https://developers.openai.com/api/docs/guides/fast-mode),
[OpenAI Ultrafast mode](https://developers.openai.com/api/docs/guides/ultrafast-mode),
[Anthropic speed](https://platform.claude.com/docs/en/build-with-claude/fast-mode), and
[Vercel fast routing](https://vercel.com/docs/ai-gateway/models-and-providers/fast-mode).
Claude Code fast processing uses usage credits rather than included subscription limits;
see [Claude Code fast mode](https://code.claude.com/docs/en/fast-mode).

Results and usage metadata keep the native `modelVersion` and expose `requestedSpeed`, `effectiveSpeed`, and
`serviceTier` separately when available. Actual serving metadata takes precedence in cost estimates when a provider
serves a different tier. Subagents inherit the complete resolved provider, access, model, and speed; agent-facing tools
do not expose model or speed overrides.

### Migrating to version 13

Version 13 removes synthetic `-fast` model IDs completely. Leading `chatgpt-` route aliases are also rejected.
There are no backward-compatibility aliases or automatic suffix/prefix rewrites. Update configuration strings,
application requests, scripts, benchmarks, and saved agent settings before upgrading. The table records version 13
replacements. For the current Sol ID, see [Migrating to v16](#migrating-to-v16).

| Removed selection | Version 13 replacement |
| --- | --- |
| `{ model: "gpt-6.1-sol-fast" }` | `{ model: "gpt-6.1-sol", speed: "fast" }` |
| `{ provider: "openai", access: "subscription", model: "gpt-6.1-sol-fast" }` | `{ provider: "openai", access: "subscription", model: "gpt-6.1-sol", speed: "fast" }` |
| `{ model: "chatgpt-gpt-6.1-sol-fast" }` | `{ model: "openai:subscription:gpt-6.1-sol", speed: "fast" }` |
| `{ model: "chatgpt-gpt-6.1-sol" }` | `{ model: "openai:subscription:gpt-6.1-sol" }` |
| `parseModelRef("openai:subscription:gpt-6.1-terra-fast")` | `{ ...parseModelRef("openai:subscription:gpt-6.1-terra"), speed: "fast" }` |
| `{ model: "chatgpt-gpt-image-2" }` | `{ model: "openai:subscription:gpt-image-2" }` |
| CLI `--model openai:subscription:gpt-6.1-sol-fast` | `--model openai:subscription:gpt-6.1-sol --speed fast` |

`listModels()` returns each base model once and describes supported speeds separately. Pricing estimators also take
`speed` explicitly; passing a removed model ID does not recover its previous rates. Known Gateway fast-serving aliases
are also rejected and excluded from discovery: select their base model with `speed: "fast"`. Unrelated provider-native
IDs whose names happen to end in `-fast` remain opaque catalog IDs and are never rewritten by this package.

The `CHATGPT_*` environment variables still configure the OpenAI subscription transport and its token-provider/proxy
services. The separate `experimental-chatgpt-*` namespace remains an explicit subscription-only exception for private
model suffixes; it does not restore the removed leading `chatgpt-` aliases or arbitrary direct API model IDs.

## Environment variables

This package optionally loads `.env.local`, then `.env`, from `process.cwd()` (Node.js) on first use using
dotenv-style `KEY=value` syntax. Existing `process.env` values take priority, followed by `.env.local`, then `.env`.

See Node.js docs on environment variables and dotenv files: https://nodejs.org/api/environment_variables.html#dotenv

### OpenAI

- `OPENAI_API_KEY`
- `OPENAI_RESPONSES_WEBSOCKET_MODE` (`auto` | `off` | `only`, default: `auto`)
- `OPENAI_BASE_URL` (optional; defaults to `https://api.openai.com/v1`)

### TypeSafe Jev decisions

- `TYPESAFE_API_KEY`
- `TYPESAFE_BASE_URL` (optional; defaults to `https://api.typesafe.ai/v1`)
- `TYPESAFE_TIMEOUT_MS` (optional request timeout; defaults to `900000`)

TypeSafe is available through `decide({ provider: "typesafe", ... })` for native decision requests.

### Gemini

Use one backend:

- `GEMINI_API_KEY` or `GOOGLE_API_KEY` for the Gemini Developer API
- `GOOGLE_SERVICE_ACCOUNT_JSON` for Vertex AI (the contents of a service account JSON key file, not a file path)
- `LLM_FILES_GCS_BUCKET` for canonical file storage used by `files.create()` and automatic large-attachment offload
- `LLM_FILES_GCS_PREFIX` (optional object-name prefix inside `LLM_FILES_GCS_BUCKET`)
- `VERTEX_GCS_BUCKET` for Vertex-backed Gemini file attachments / `file_id` inputs
- `VERTEX_GCS_PREFIX` (optional object-name prefix inside `VERTEX_GCS_BUCKET`)

`GOOGLE_SERVICE_ACCOUNT_JSON` selects Vertex AI when set, including when an API key is also present. Otherwise,
`GEMINI_API_KEY` or `GOOGLE_API_KEY` selects the Gemini Developer API. Unset the service account variable to use an API key.

Canonical files are stored in GCS with a default `48h` TTL. OpenAI and ChatGPT consume those files via signed HTTPS
URLs. Gemini still mirrors canonical files lazily into provider-native storage when needed:

- Gemini Developer API mirrors into Gemini Files
- Vertex-backed Gemini mirrors into `VERTEX_GCS_BUCKET` and uses `gs://...` URIs

Configure lifecycle rules on those buckets if you want hard 48-hour cleanup for mirrored objects.

#### Vertex AI service account setup

You need a **Google service account key JSON** for your Firebase / GCP project (this is what you put into
`GOOGLE_SERVICE_ACCOUNT_JSON`).

- **Firebase Console:** your project -> Project settings -> **Service accounts** -> **Generate new private key**
- **Google Cloud Console:** IAM & Admin -> **Service Accounts** -> select/create an account -> **Keys** -> **Add key** ->
  **Create new key** -> JSON

Either path is enough. Both produce the same kind of service account key `.json` file.

Official docs: https://docs.cloud.google.com/iam/docs/keys-create-delete

Store the JSON on one line (recommended):

```bash
jq -c . < path/to/service-account.json
```

Set it for local dev:

```bash
export GOOGLE_SERVICE_ACCOUNT_JSON="$(jq -c . < path/to/service-account.json)"
```

If deploying to Cloudflare Workers/Pages:

```bash
jq -c . < path/to/service-account.json | wrangler secret put GOOGLE_SERVICE_ACCOUNT_JSON
```

### Anthropic Claude API

- `ANTHROPIC_API_KEY`

Keep provider keys in server-side environment variables or a git-ignored `.env.local` file.

### Claude Code subscription models

Install Claude Code and sign in with your Claude subscription using `claude auth login`. For headless environments,
generate a subscription token with `claude setup-token` and supply it as `CLAUDE_CODE_OAUTH_TOKEN` at runtime.
Requests with `provider: "anthropic", access: "subscription"` use that token or the local login through the Claude
Agent SDK, which launches Claude Code as a subprocess. They require a
Node.js environment where Claude Code can run; the subscription route is unsuitable for edge runtimes.
The library resolves `claude` on `PATH` to an absolute executable path before launching the SDK;
set `LLM_CLAUDE_EXECUTABLE` to use a specific installation.

The library keeps API-key authentication separate from this route so a parent process's `ANTHROPIC_API_KEY` cannot
silently turn a subscription call into an API-key call. The explicit OAuth environment token is forwarded only to
Claude Code; the library does not extract credentials from Claude Code's login store. Token authentication can omit
the SDK's subscription-plan metadata; the library checks the selected credential source and lets Claude Code validate
the token. Missing metadata without an explicit OAuth token, API-key sources, and cloud-provider routes are rejected.
Claude subscription limits and any enabled Claude Code extra usage apply.

In a cloud environment, make the token available to the process running this library, install Claude Code on `PATH`
(or set `LLM_CLAUDE_EXECUTABLE`), and permit its outbound connections. A successful standalone `claude -p` check
verifies the CLI's authentication; also test the library route:

```sh
LLM_INTEGRATION_CLAUDE_SUBSCRIPTION=1 \
LLM_INTEGRATION_MODELS=anthropic:subscription:claude-haiku-5-5 \
npm run test:integration:claude-subscription
```

### Vercel AI Gateway and Fireworks

- `VERCEL_AI_GATEWAY_API_KEY` for Vercel AI Gateway
- `FIREWORKS_API_KEY` for Fireworks
- `LLM_PROVIDER` (optional: `vercel` or `fireworks`)

For `deepseek-v4.1-flash-1017`, `glm-5.3`, and `kimi-k3`, the library prefers Vercel AI Gateway when
`VERCEL_AI_GATEWAY_API_KEY` is present and otherwise uses Fireworks. Keep both keys to switch providers without changing
credentials. Set `LLM_PROVIDER` to choose a process-wide default, or pass `provider: "vercel"` or
`provider: "fireworks"` on a text-generation, tool-loop, or agent-loop request to override it for that request.
An explicitly selected provider requires its own key.

```ts
const result = await generateText({
  model: "kimi-k3",
  provider: "fireworks",
  input: "Return exactly: OK",
});
```

This automatic preference applies to the shared short IDs when `provider` is omitted. An explicit provider
always wins. Namespaced Vercel IDs require `provider: "vercel"`. Other providers require their own credentials; the
presence of a Vercel key does not redirect an explicit OpenAI, Anthropic, Google, Fireworks, or xAI request.

### ChatGPT subscription models

Requests with `provider: "openai", access: "subscription"` reuse the ChatGPT OAuth tokens stored by the Codex CLI:

- `${CODEX_HOME:-~/.codex}/auth.json`

Use the shared subscription service for remote deployments or a pool of ChatGPT and Grok accounts:

```dotenv
LLM_AUTH_URL=https://llm-auth.<your-domain>
LLM_AUTH_API_KEY=<named-application-key>
```

These settings apply to both `openai:subscription:*` and `xai:subscription:*`. The library requests
`GET /v1/token?provider=openai` or `?provider=xai`; the service selects only an enabled account of that
provider permitted by the key. Remote configuration takes priority over local CLI credentials. Set both
variables together: incomplete configuration, authentication failures, unavailable accounts, and invalid
responses fail without falling back to a local login or API billing. Without either variable, existing
local Codex and Grok CLI logins continue to work. API access is unaffected.

The service owns refresh-token rotation; applications receive access tokens only. Refreshable sessions
must have one owner. Connect accounts through the dashboard's browser approval or an isolated CLI login;
avoid importing a login still used by another CLI or token service.

The included `workers/llm-auth/` service provides a SvelteKit/shadcn-svelte dashboard, Google sign-in with
an email allowlist, provider-labelled accounts, per-key account permissions, rotation/revocation, and
grant activity. ChatGPT supports account-limit snapshots; Grok limits are currently unavailable. Grant
statistics count credential issuance, not model tokens, inference success, or billing. Open the dashboard:

```sh
npm run llm-auth -- dashboard
npm run llm-auth -- login --provider openai
npm run llm-auth -- login --provider xai --device-auth
```

Administration uses `LLM_AUTH_ADMIN_API_KEY`. Application deployments use a named `LLM_AUTH_API_KEY`;
the library does not accept the admin setting as an application-key fallback.

Inference goes directly to the provider by default. Where ChatGPT blocks the caller's network, optionally
set `LLM_PROXY_URL` and `LLM_PROXY_API_KEY` to the separate `vercel/llm-proxy/` deployment. Its server-side
`LLM_AUTH_URL` and named `LLM_AUTH_API_KEY` select ChatGPT credentials. The relay currently serves OpenAI
subscription text and images only; Grok does not use it. A single relay credential shares the relay's
configured account permissions. Use the auth service directly for distinct per-application permissions.
Keep all credentials in server-side environment variables.

See [service deployment and management](workers/llm-auth/README.md).

#### Dictation with a ChatGPT subscription

Use `transcribeChatGptAudio({ audio, signal })` to turn a recording into `{ text }` with the
same Codex login or subscription broker. Pass a WAV, MP3, M4A, WebM, or Ogg `Blob` of up to
12 MiB and an optional `AbortSignal`. The call goes directly to the Codex dictation endpoint.
Run it on the server to keep subscription credentials out of the browser.

```ts
import { readFile } from "node:fs/promises";
import { transcribeChatGptAudio } from "@ljoukov/llm";

const audio = new Blob([await readFile("dictation.webm")], { type: "audio/webm" });
const { text } = await transcribeChatGptAudio({ audio });
```

For live dictation, call `startChatGptDictation({ sampleRate, signal, onTranscript })` on the
server. After `session.ready` resolves, pass mono signed 16-bit little-endian PCM frames to
`session.appendAudio(frame)`. The callback receives the full interim transcript, which may be
revised as more audio arrives. Call `session.finish()` after the last frame and await
`session.result` for the final `{ text }`. Call `session.close()` or abort the signal to cancel.
The stream connects directly to the ChatGPT dictation service using the same subscription credentials.

### xAI Grok

- `XAI_API_KEY` for API access
- `XAI_BASE_URL` (optional API endpoint override; defaults to `https://api.x.ai/v1`)
- `XAI_TIMEOUT_MS` (optional request timeout in milliseconds)

Grok API/subscription and Fireworks HTTP requests honor `HTTP_PROXY`, `HTTPS_PROXY`, and `NO_PROXY`
(and their lowercase variants, which take precedence). Set proxy variables before the first request;
`NO_PROXY` can exclude hosts from proxying. Provider timeout and retry settings still apply.

For local subscription access without `LLM_AUTH_URL` / `LLM_AUTH_API_KEY`, install the official Grok CLI and sign in:

```sh
npm i -g @xai-official/grok
grok login
# For a headless login, use: grok login --device-auth
```

In local mode, the library reuses the Grok CLI login in `~/.grok/auth.json`; `GROK_HOME` or `GROK_AUTH_PATH` can select the CLI's
alternate auth location. The official CLI owns token refresh and refresh-token rotation, including its cross-process
lock. Expired or rejected credentials may invoke `grok --no-auto-update models` to refresh through that CLI.

Subscription inference goes directly to the official CLI chat proxy at `https://cli-chat-proxy.grok.com/v1`, using
its streaming chat-completions interface as documented in the
[Grok CLI README](https://github.com/xai-org/grok-build/blob/main/crates/codegen/xai-grok-shell/README.md#using-authjson-for-api-access). The package retains control of its own tool loop. Subscription traffic does
not use `XAI_BASE_URL` or fall back to `XAI_API_KEY`. A valid subscription session and its plan's model access are required;
authentication failures direct you back to `grok login`.

### Responses transport

For both OpenAI API and subscription requests, this library tries **Responses WebSocket transport first** and falls back
to HTTP/SSE automatically when needed.

- `auto` (default): try WebSocket first, then fall back to SSE
- `off`: use SSE only
- `only`: require WebSocket (no fallback)

When fallback is triggered by an unsupported WebSocket upgrade response (for example `426`), the library keeps using
SSE for the rest of the process to avoid repeated failing upgrade attempts.

### Adaptive per-model concurrency

Provider calls use adaptive, overload-aware per-model concurrency. Configure hard caps in code (clamped to `1..64`):

```ts
import { configureModelConcurrency } from "@ljoukov/llm";

configureModelConcurrency({
  globalCap: 16,
  providerCaps: {
    openai: 16,
    google: 3,
    vercel: 16,
    fireworks: 8,
    anthropic: 4,
    xai: 4,
  },
  modelCaps: {
    "gpt-6-luna": 24,
  },
  providerModelCaps: {
    google: {
      "gemini-3.1-pro-preview": 2,
    },
  },
});
```

`globalCap` supplies a per-model default, and `providerCaps` supplies a per-model default for each provider. Neither
is an aggregate process-wide limit. More specific settings take precedence: `providerModelCaps`, then `modelCaps`,
then `providerCaps`, then `globalCap`. For example, five Vercel models can each have 16 calls in flight; use an
application-level queue to cap the total across models. Bound memory-heavy tools separately from inference calls.

Vercel starts at its configured cap without an artificial delay between request starts. Exhausted overload retries
reduce its adaptive concurrency; successful requests gradually restore it. Changes to the configuration also apply
to subsequent calls for Vercel and Anthropic API models that have already been used.

Default caps (without configuration):

- OpenAI: `12`
- Google preview models (`*preview*`): `2`
- Other Google models: `4`
- Vercel AI Gateway: `16`
- Fireworks: `6`
- Anthropic: `4`
- Anthropic subscription access: `2`
- xAI API: `6`
- xAI subscription access: `2`

### Rate limits and retries

[Vercel documents](https://vercel.com/docs/ai-gateway/rate-limits) no Gateway rate limit on its paid tier. Free-tier
limits vary by model, and upstream providers can return `429` on either tier. A concurrency cap controls local
in-flight calls; it does not guarantee an upstream request or token rate.

Vercel, Fireworks, xAI, and native Anthropic API calls make at most four HTTP attempts for connection failures,
`408`, `409`, `429`, and `5xx` responses, unless the server sends `x-should-retry: false`. Retries honor valid
`Retry-After` seconds or HTTP dates and `retry-after-ms`, with exponential backoff and jitter as a minimum.
Rate-limit cooldowns are shared by concurrent calls to the same model in this process. Abort signals cancel queueing, backoff, and requests. Authentication,
permission, invalid-request, and budget errors such as `400`, `401`, `402`, and `403` are surfaced without retrying.

These HTTP retries stop once a successful response has been handed to the stream reader. A later stream failure
is surfaced instead of replaying a partially delivered answer or tool call. Google permits at most three attempts,
only before its first stream chunk. OpenAI retains its SDK's two retries and existing WebSocket-to-SSE fallback.
Provider timing metrics include retry attempts and backoff delays for the shared HTTP retry layer.

## Usage

Use OpenAI-style request fields:

- `input`: string or message array
- `instructions`: optional top-level system instructions
- message roles: `developer`, `system`, `user`, `assistant`

### Basic (non-streaming)

```ts
import { generateText } from "@ljoukov/llm";

const result = await generateText({
  provider: "openai",
  model: "gpt-6-luna",
  input: "Write one sentence about TypeScript.",
});

console.log(result.text);
console.log(result.usage, result.costUsd, result.costSource);
```

### Image Generation

`generateImages()` calls the image endpoint directly. Set `provider: "openai"` and select an image
model for your credential route.

| Access | Model IDs | Authentication and billing |
| --- | --- | --- |
| `"api"` (default) | `gpt-image-2.6-sunburst`, `gpt-image-2.6-flare` | `OPENAI_API_KEY` / public API billing |
| `"subscription"` | `gpt-image-2` | ChatGPT/Codex login / subscription allowance |

For public API callers migrating from `{ model: "gpt-image-2" }`, use
`{ model: "gpt-image-2.6-sunburst" }` or `{ model: "gpt-image-2.6-flare" }`. The same replacements
apply to hosted Responses image tools and explicit public API `imageGenerationTool` selections.
OpenAI retires the old model on the public API on February 10, 2027. See
[OpenAI's deprecation schedule](https://developers.openai.com/api/docs/deprecations).

Providing `styleImages` selects the corresponding edit endpoint. Otherwise, the generation
endpoint is used. The subscription path calls GPT Image 2 directly; it does not send the prompt
through Responses or an orchestrating text model.

#### Direct public API

```ts
import {
  generateImages,
  type LlmOpenAiImageResolution,
  OPENAI_IMAGE_QUALITY_LEVELS,
  OPENAI_GPT_IMAGE_2_RESOLUTIONS,
  OPENAI_GPT_IMAGE_2_SEMANTIC_SIZE_RESOLUTIONS,
  OPENAI_GPT_IMAGE_2_SIZE_CONSTRAINTS,
} from "@ljoukov/llm";

const customResolution = "1440x960" satisfies LlmOpenAiImageResolution;

const images = await generateImages({
  provider: "openai",
  model: "gpt-image-2.6-sunburst",
  stylePrompt: "Warm amber desk light, deep blue night, cinematic laboratory mood.",
  imagePrompts: ["A compact lab bench still life with glassware and an open notebook"],
  imageSize: "landscape",
  imageQuality: "low",
  numImages: 1,
});

console.log(OPENAI_GPT_IMAGE_2_RESOLUTIONS, OPENAI_IMAGE_QUALITY_LEVELS);
console.log(OPENAI_GPT_IMAGE_2_SEMANTIC_SIZE_RESOLUTIONS);
console.log(OPENAI_GPT_IMAGE_2_SIZE_CONSTRAINTS);
console.log(images[0]?.mimeType, images[0]?.data.byteLength);

// Use imageResolution instead when exact/custom dimensions are required.
const exactImages = await generateImages({
  provider: "openai",
  model: "gpt-image-2.6-flare",
  stylePrompt: "Technical product illustration.",
  imagePrompts: ["An exploded view of a mechanical keyboard switch"],
  imageResolution: customResolution,
  imageQuality: "medium",
  outputFormat: "webp",
  outputCompression: 80,
});
```

The public image models have two mutually exclusive size controls.

- `imageSize`: `"square"` → `1024x1024`, `"landscape"` → `1536x1024`, `"portrait"` →
  `1024x1536`, or `"auto"`.
- `imageResolution`: `"auto"` or an exact `WIDTHxHEIGHT` string, including custom dimensions.

Do not pass both. `OPENAI_GPT_IMAGE_2_RESOLUTIONS` exposes the popular exact presets plus
`"auto"`. Custom resolutions must satisfy `OPENAI_GPT_IMAGE_2_SIZE_CONSTRAINTS`: each edge is at
most 3840px and a multiple of 16px, the aspect ratio is at most 3:1, and total pixels are between
655,360 and 8,294,400. Resolutions above 3,686,400 pixels are experimental. Gemini image requests
also use a property named `imageSize`, but their model-discriminated values are `"1K"`, `"2K"`,
or `"4K"`.

The direct public route supports `imageSize` or `imageResolution`, `imageQuality`, `numImages`,
`background`, `outputFormat`, `outputCompression`, and `moderation`. `stylePrompt`, `styleImages`,
and `imagePrompts` compose the generation/edit prompt. `imagePrompts` produces one request per
entry, while `numImages` controls `n` within each request. `partialImages` is reserved for a
streaming image API and is rejected by the non-streaming `generateImages()` call.

Both models accept `low`, `medium`, `high`, `xhigh`, `max`, and `auto` quality. Standard rates per
million tokens are $5 for prompt text, $8 for input images, and $30 for image output. The library
uses reported token usage. The total cost is unknown for hosted Responses calls that render an
image without reporting the renderer's token usage. Use the [OpenAI image generation cost calculator](https://developers.openai.com/api/docs/guides/image-generation#calculating-costs)
for a per-image estimate by quality and resolution.

#### Direct ChatGPT subscription API

To use ChatGPT/Codex subscription-backed image generation, select `provider: "openai", access: "subscription"`
with the model ID used by Codex, `gpt-image-2`. See the
[Codex image generation guide](https://learn.chatgpt.com/docs/image-generation#generate-or-edit-an-image).

```ts
const images = await generateImages({
  provider: "openai",
  access: "subscription",
  model: "gpt-image-2",
  stylePrompt: "Warm amber desk light, deep blue night, cinematic laboratory mood.",
  imagePrompts: [
    "Create a tall upright 2:3 portrait canvas showing a compact lab bench with glassware and an open notebook. The final image must be taller than it is wide.",
  ],
  background: "auto",
});
```

This route reuses the same ChatGPT auth setup as OpenAI subscription text requests. It supports
`background`; up to five `styleImages` can be supplied for an edit. It returns one image per
`imagePrompts` entry, so repeat or vary entries when multiple images are needed. The library always
sends `n: 1`, `size: "auto"`, and `quality: "auto"`, and therefore does not expose structured image
count, size, resolution, or quality properties on `LlmSubscriptionGenerateImagesRequest`. The current
subscription endpoint returns PNG and does not expose request controls for `outputFormat`,
`outputCompression`, `moderation`, or `action`. Telemetry sets `costUsd` to `null` and records an
`apiEquivalentCostUsd` estimate from returned usage, or the service's returned quality/size when usage is absent.
These estimates are for comparison; they are not subscription charges or remaining plan allowance.

Put the desired canvas orientation or aspect ratio directly in `imagePrompts`. In a live check on
July 13, 2026, prompt instructions selected all three canvas shapes while the request kept size,
quality, and background on `auto`:

| Prompt intent | Observed service quality | Observed PNG dimensions |
| --- | --- | --- |
| Very wide panoramic 3:1 landscape canvas | `medium` | `2172x724` |
| Tall upright 2:3 portrait canvas | `low` | `1024x1536` |
| Exact 1:1 square icon canvas | `low` | `1254x1254` |

Structured non-auto size requests were normalized by the private service and are intentionally not
part of the subscription API. Prompt-driven aspect ratios work, but exact pixel dimensions remain
service-selected. Use a public GPT Image 2.6 model with `imageResolution` when pixel dimensions are a hard
requirement.

#### Image generation in agent loops

For the common agent case, enable `imageGenerationTool` on `runAgentLoop()`. The outer `model` is
always the text/reasoning model that decides whether to invoke image generation:

```ts
import { runAgentLoop } from "@ljoukov/llm";

const result = await runAgentLoop({
  provider: "openai",
  access: "subscription",
  model: "gpt-6.2-sol",
  input:
    "Create a very wide panoramic 3:1 landscape canvas illustrating a moonlit paper-cut forest. The final image must be much wider than it is tall.",
  imageGenerationTool: true,
});

console.log(result.steps.flatMap((step) => step.toolCalls));
```

By default, the convenience option follows the outer model's credential route:

- An OpenAI API text model such as `gpt-6.2-sol` receives the provider-hosted Responses
  `image_generation` tool with nested `model: "gpt-image-2.6-sunburst"`.
- A ChatGPT-authenticated text model receives a runtime `image_generation` function tool that
  directly calls the subscription Images endpoint with `model: "gpt-image-2"`.

To select Flare explicitly, set `imageGenerationTool` to
`{ provider: "openai", access: "api", model: "gpt-image-2.6-flare" }`.
Structured size and quality options require API access; subscription
tools derive aspect ratio from the prompt and let the service select quality automatically.

For advanced routing, wire the tool explicitly. This example deliberately uses a public OpenAI
text model for orchestration and the ChatGPT subscription for rendering:

```ts
import { createImageGenerationTool, runToolLoop } from "@ljoukov/llm";

const result = await runToolLoop({
  provider: "openai",
  model: "gpt-6.2-sol",
  input:
    "Generate a tall upright 2:3 portrait poster canvas of a glass observatory above the clouds. The final image must be taller than it is wide.",
  tools: {
    image_generation: createImageGenerationTool({
      provider: "openai",
      access: "subscription",
      model: "gpt-image-2",
    }),
  },
});
```

To expose the public hosted Responses tool directly, use `modelTools`. Hosted image output is
returned as an `inlineData` part in `result.content`:

```ts
const result = await runToolLoop({
  provider: "openai",
  model: "gpt-6.2-sol",
  input: "Generate a wide watercolor panorama of a coastal village.",
  tools: {},
  modelTools: [
    {
      type: "image-generation",
      model: "gpt-image-2.6-sunburst",
      imageSize: "landscape",
      imageQuality: "high",
      outputFormat: "webp",
      background: "opaque",
    },
  ],
});

const generated = result.content?.parts.find((part) => part.type === "inlineData");
```

The hosted public tool additionally exposes `action`, `outputFormat`, `outputCompression`,
`moderation`, and `inputImageMask`. It is only available with OpenAI API text models. For a
ChatGPT-authenticated outer model, use `imageGenerationTool` or `createImageGenerationTool()` so
rendering happens through the direct subscription endpoint. GPT Image models process input images
at high fidelity. The library returns completed images.

### Streaming (response + thoughts + usage)

```ts
import { streamText } from "@ljoukov/llm";

const call = streamText({
  provider: "openai",
  model: "gpt-6-luna",
  input: "Explain what a hash function is in one paragraph.",
});

for await (const event of call.events) {
  if (event.type === "delta" && event.channel === "thought") {
    process.stderr.write(event.text);
  }
  if (event.type === "delta" && event.channel === "response") {
    process.stdout.write(event.text);
  }
  if (event.type === "usage") {
    console.log("\n\nusage:", event.usage, "costUsd:", event.costUsd);
  }
}

const result = await call.result;
console.log("\nmodelVersion:", result.modelVersion);
```

### Full conversation (multi-turn)

Pass a full message array via `input`.

```ts
import { generateText, type LlmInputMessage } from "@ljoukov/llm";

const input: LlmInputMessage[] = [
  {
    role: "system",
    content: "You are a concise assistant.",
  },
  {
    role: "user",
    content: "Summarize: Rust is a systems programming language.",
  },
  {
    role: "assistant",
    content: "Rust is a fast, memory-safe systems language.",
  },
  {
    role: "user",
    content: "Now rewrite it in 1 sentence.",
  },
];

const result = await generateText({ provider: "openai", model: "gpt-6-luna", input });
console.log(result.text);
```

### Files API

The library now exposes an OpenAI-like canonical files API:

```ts
import fs from "node:fs";
import { files, generateText, type LlmInputMessage } from "@ljoukov/llm";

const stored = await files.create({
  data: fs.readFileSync("report.pdf"),
  filename: "report.pdf",
  mimeType: "application/pdf",
});

const input: LlmInputMessage[] = [
  {
    role: "user",
    content: [
      { type: "text", text: "Summarize the PDF in 5 bullets." },
      { type: "input_file", file_id: stored.id, filename: stored.filename },
    ],
  },
];

const result = await generateText({ provider: "openai", model: "gpt-6-luna", input });
console.log(result.text);
```

Canonical storage now uses GCS-backed objects with a `48h` TTL.

- OpenAI and ChatGPT models resolve that `file_id` to a signed HTTPS URL.
- Gemini Developer API mirrors the file lazily into Gemini Files when needed.
- Vertex-backed Gemini mirrors the file lazily into `VERTEX_GCS_BUCKET` and uses `gs://...` URIs.

Available methods:

- `files.create({ path | data, filename?, mimeType? })`
- `files.retrieve(fileId)`
- `files.delete(fileId)`
- `files.content(fileId)`

### Attachments (files / images)

Use `inlineData` parts to attach base64-encoded bytes (intermixed with text). `inlineData.data` is base64 (not a data
URL).

Optional: set `filename` on `inlineData` to preserve the original file name when the provider supports it.

Note: `inlineData` is mapped based on `mimeType`.

- `image/*` -> image input (`input_image`)
- otherwise -> file input (`input_file`, e.g. `application/pdf`)

You can also pass OpenAI-style file/image parts directly:

- `input_file` with `file_id`
- `input_image` with `file_id`

When the combined inline attachment payload in a single request would exceed about `20 MiB` of base64/data-URL text,
the library automatically uploads those attachments to the canonical files store first and swaps the prompt to file
references:

- OpenAI / ChatGPT: use signed HTTPS URLs for canonical files
- Gemini Developer API: mirrors to Gemini Files and sends `fileData.fileUri`
- Vertex AI: mirrors to `VERTEX_GCS_BUCKET` and sends `gs://...` URIs

```ts
import fs from "node:fs";
import { generateText, type LlmInputMessage } from "@ljoukov/llm";

const imageB64 = fs.readFileSync("image.png").toString("base64");

const input: LlmInputMessage[] = [
  {
    role: "user",
    content: [
      { type: "text", text: "Describe this image in 1 paragraph." },
      { type: "inlineData", mimeType: "image/png", data: imageB64 },
    ],
  },
];

const result = await generateText({ provider: "openai", model: "gpt-6-luna", input });
console.log(result.text);
```

You can mix direct `file_id` parts with `inlineData`. Small attachments stay inline; oversized turns are upgraded to
canonical files automatically. Tool loops do the same for large tool outputs, and they also re-check the combined size
after parallel tool calls so a batch of individually-small images/files still gets upgraded to canonical-file
references before the next model request if the aggregate payload is too large.

You can also control image analysis fidelity with request-level `mediaResolution`:

- `low`, `medium`, `high`, `original`, `auto`
- OpenAI / ChatGPT map this onto image `detail`
- Gemini maps this onto media resolution/tokenization settings

```ts
const result = await generateText({
  provider: "openai",
  model: "gpt-6.2-sol",
  mediaResolution: "original",
  input,
});
```

OpenAI-style direct file-id example:

```ts
import { files, generateText, type LlmInputMessage } from "@ljoukov/llm";

const stored = await files.create({
  path: "doc.pdf",
});

const input: LlmInputMessage[] = [
  {
    role: "user",
    content: [
      { type: "text", text: "Summarize the attachment." },
      { type: "input_file", file_id: stored.id, filename: stored.filename },
    ],
  },
];

const result = await generateText({ provider: "google", model: "gemini-3.8-flash", input });
console.log(result.text);
```

PDF attachment example:

```ts
import fs from "node:fs";
import { generateText, type LlmInputMessage } from "@ljoukov/llm";

const pdfB64 = fs.readFileSync("doc.pdf").toString("base64");

const input: LlmInputMessage[] = [
  {
    role: "user",
    content: [
      { type: "text", text: "Summarize this PDF in 5 bullet points." },
      { type: "inlineData", mimeType: "application/pdf", data: pdfB64 },
    ],
  },
];

const result = await generateText({ provider: "openai", model: "gpt-6-luna", input });
console.log(result.text);
```

Intermixed text + multiple images (e.g. compare two images):

```ts
import fs from "node:fs";
import { generateText, type LlmInputMessage } from "@ljoukov/llm";

const a = fs.readFileSync("a.png").toString("base64");
const b = fs.readFileSync("b.png").toString("base64");

const input: LlmInputMessage[] = [
  {
    role: "user",
    content: [
      { type: "text", text: "Compare the two images. List the important differences." },
      { type: "text", text: "Image A:" },
      { type: "inlineData", mimeType: "image/png", data: a },
      { type: "text", text: "Image B:" },
      { type: "inlineData", mimeType: "image/png", data: b },
    ],
  },
];

const result = await generateText({ provider: "openai", model: "gpt-6-luna", input });
console.log(result.text);
```

### Gemini

```ts
import { generateText } from "@ljoukov/llm";

const result = await generateText({
  provider: "google",
  model: "gemini-4-argon",
  thinkingLevel: "low",
  input: "Return exactly: OK",
});

console.log(result.text);
```

The Gemini 4 text models are `gemini-4-neon`, `gemini-4-hydrogen`, `gemini-4-carbon`, and `gemini-4-argon`.
They support text streaming, structured JSON, function tools, and `low`, `medium`, or `high` thinking.
Neon and Hydrogen also accept `xhigh`. The default thinking policy maps `max` and `ultra` to each model's
highest supported level. Context resolution uses a unified 1,048,576-token window and up to 65,536 output tokens
per streamed segment. See the [Gemini 4 model guide](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/start/get-started-with-gemini-4).

The Gemini 3 text options include `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`,
and `gemini-3.1-flash-lite`. On Vertex, Gemini 3.6 Flash retires on January 28, 2027 and Gemini 2.5 Pro
is already retired. See the [Google Cloud model lifecycle](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/model-versions).

For image generation, use `gemini-nano-banana-2.1`, `gemini-3-pro-image`, or `gemini-3.1-flash-lite-image`.
Flash-Lite Image generates 1K images, which is also its default in `generateImages()`. To migrate from
`gemini-3.1-flash-image-preview` or `gemini-3-pro-image-preview`, use `gemini-3.1-flash-image` or
`gemini-3-pro-image`, respectively. The wrapper still accepts the preview IDs for accounts that can serve them.
Google recommends Nano Banana 2.1 for new projects using the Flash Image family.
See the [Gemini image generation guide](https://aistudio.google.com/docs/image-generation).

### Anthropic Claude API

```ts
import { generateText } from "@ljoukov/llm";

const result = await generateText({
  provider: "anthropic",
  model: "claude-sonnet-5-5",
  thinkingLevel: "low",
  input: "Return exactly: OK",
});

console.log(result.provider, result.access); // "anthropic", "api"
console.log(result.text, result.usage, result.costUsd);
```

Supported native IDs are `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`, `claude-fable-5-1`,
and `claude-fable-5-2`.
The API route uses the native Messages API with response/thought streaming, validated JSON outputs, and JSON function
tools. Tool loops accept `maxOutputTokens` (default `32_000`, maximum `128_000`), including reasoning. Unsupported
hosted tools and freeform tools return explicit errors.

### Claude Code subscription access

Select the same native model with `access: "subscription"`:

```ts
const result = await generateText({
  provider: "anthropic",
  model: "claude-sonnet-5-5",
  access: "subscription",
  thinkingLevel: "low",
  input: "Return exactly: OK",
});

console.log(result.provider, result.access); // "anthropic", "subscription"
```

Each call launches the Claude Code runtime through the Agent SDK and uses `CLAUDE_CODE_OAUTH_TOKEN` when supplied,
or its existing local subscription login.
Fable 5.2 requires Claude Code v2.1.321 or later and can use paid usage credits depending on your plan.
See [Claude Code model configuration](https://code.claude.com/docs/en/model-config#work-with-fable).
The subscription route supports text/thought streaming, schema-validated JSON, application function tools, terminal
tools, cancellation, steering, and inherited subagent models. Only the caller's tools are enabled; Claude Code's
built-in tools and local project customizations are disabled. Previous messages are supplied as a role-labeled
transcript because the Agent SDK accepts a user prompt rather than a Messages API history; user images and PDFs
remain native media blocks. Tool schemas must describe a Zod object. The Claude concurrency cap limits top-level
sessions; nested calls with the inherited selection share their ancestor's slot to avoid waiting on themselves.

Subscription results use `costUsd: null` and `costSource: "subscription"`. The separate `apiEquivalentCostUsd` field
provides a token-value estimate where pricing is known; it is not a subscription charge or remaining plan allowance.
To run integration tests against the local subscription, opt in explicitly:

```sh
LLM_INTEGRATION_CLAUDE_SUBSCRIPTION=1 npm run test:integration:claude-subscription
```

### Gemini and Claude token costs

Known models include input, output, cached-input, and supported cache-write rates. Subscription estimates use the
corresponding API rates where available. A model without known prices has an unknown cost; it is never reported as
free solely because the library has no pricing data.

Paid Standard rates checked November 24, 2026 against the [Gemini Developer API pricing](https://aistudio.google.com/docs/pricing)
and [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing) pages.
Prices below are USD per million tokens. Output rates include billed reasoning tokens.

| Model | Input | Cached input | Output | Cache writes (5m / 1h) |
| --- | ---: | ---: | ---: | ---: |
| `gemini-4-neon` | $3 | $0.15 | $15 | — |
| `gemini-4-hydrogen` | $1.50 | $0.075 | $7.50 | — |
| `gemini-4-carbon`, through Nov 30, 2026 | $2 | $0.10 | $10 | — |
| `gemini-4-carbon`, from Dec 1, 2026 | $4 | $0.20 | $20 | — |
| `gemini-4-argon`, through Nov 30, 2026 | $2 | $0.10 | $10 | — |
| `gemini-4-argon`, from Dec 1, 2026 | $4 | $0.20 | $20 | — |
| `gemini-3.8-flash`, `gemini-3.6-flash`, through Dec 31, 2026 | $0.75 | $0.075 | $3.75 | — |
| `gemini-3.8-flash`, `gemini-3.6-flash`, from Jan 1, 2027 | $1.50 | $0.15 | $7.50 | — |
| `gemini-3.5-flash-lite` | $0.30 | $0.03 | $2.50 | — |
| `gemini-3.1-flash-lite`, text/image/video input | $0.25 | $0.025 | $1.50 | — |
| `claude-haiku-5-5`, prompt ≤100,000 tokens | $0.10 | $0.01 | $0.50 | $0.125 / $0.20 |
| `claude-haiku-5-5`, prompt >100,000 tokens | $0.50 | $0.05 | $2.50 | $0.625 / $1 |
| `claude-sonnet-5-5` | $2 | $0.10 | $10 | $2.50 / $4 |
| `claude-opus-5-5` | $4 | $0.20 | $20 | $5 / $8 |
| `claude-fable-5-1` | $10 | $0.25 | $50 | $12.50 / $20 |
| `claude-fable-5-2` | $8 | $0.20 | $40 | $10 / $16 |

Fast mode doubles the listed token rates for Claude Opus 5.5 and Claude Fable 5.2.

The estimator applies scheduled Gemini rate changes at midnight UTC. Gemini Argon supports implicit caching
only. Haiku's threshold includes uncached input, cache reads, and cache writes; the higher rates apply to the whole
request. Claude `usage.promptTokens` includes all three categories, while `usage.responseTokens` already includes
reasoning, so it is charged once. Cache-write usage is priced when reported; the library does not enable caching
implicitly. Estimates cover token inference; search/tool charges, cache storage, taxes, and account-specific discounts
are excluded.

Gemini `latest` aliases use the concrete response model version's rate when known. The November 24 Developer API
check observed `gemini-flash-latest` serving `gemini-3.8-flash` and `gemini-flash-lite-latest` serving
`gemini-3.5-flash-lite`. On the Gemini Developer API, requests to `gemini-2.5-pro` and `gemini-2.5-flash` switch to
the prices of `gemini-3.8-flash` and `gemini-3.5-flash-lite` respectively on December 1, 2026. See the
[Gemini release notes](https://aistudio.google.com/docs/changelog#11-02-2026).
Generation estimates use paid Standard Developer API or global Vertex rates according to the serving backend.
Google model discovery lists Developer API rates.

Gemini image rates are USD per million tokens. When the API omits image-token counts, estimates use the
number of generated images and the requested resolution. See [Google Cloud image pricing](https://cloud.google.com/model-garden/pricing#nano-banana).

| Model | Input | Cached input (global Vertex) | Text output | Image output |
| --- | ---: | ---: | ---: | ---: |
| `gemini-nano-banana-2.1` | $1.50 | $0.15 | $7.50 | $30 |
| `gemini-3-pro-image` | $2 | $0.20 | $12 | $120 |
| `gemini-3.1-flash-lite-image` | $0.25 | $0.025 | $1.50 | $30 |
| `gemini-3.1-flash-image` | $0.50 | $0.05 | $3 | $60 |

### Vercel AI Gateway and Fireworks

The shared short model IDs work with either provider. Vercel also accepts namespaced IDs directly. Requests use the
[OpenAI-compatible AI Gateway API](https://vercel.com/docs/ai-gateway/openai-compat) at
`https://ai-gateway.vercel.sh/v1` with these model IDs:

| Library model ID | Vercel AI Gateway model ID |
| --- | --- |
| `deepseek-v4.1-flash-1017` | `deepseek/deepseek-v4.1-flash-1017` |
| `glm-5.3` | `zai/glm-5.3` |
| `kimi-k3` | `moonshotai/kimi-k3` |
| `glm-5.3-flash` | `zai/glm-5.3-flash` |
| `kimi-k3.1-pro` | `moonshotai/kimi-k3.1-pro` |
| `minimax-m3.1-flash` | `minimax/minimax-m3.1-flash` |

Set `VERCEL_AI_GATEWAY_API_KEY` to prefer Vercel automatically, or choose either provider using `LLM_PROVIDER` or the
request's `provider` option. The resolved provider is reported as `"vercel"` or `"fireworks"` in results and events.
Vercel requests set `providerOptions.gateway.sort` to `"cost"` for cost-sorted upstream routing. Availability and
Gateway settings, including stored provider credentials (BYOK), can affect the selected upstream and its price.
`costUsd` uses the Gateway's reported charge when available. For BYOK requests, it also adds any separately
reported upstream inference cost; that upstream value is an estimate and can differ from your provider contract.
When reported cost is unavailable, the library uses the [public Gateway catalog](https://ai-gateway.vercel.sh/v1/models)'s
base token rates, which can differ from the selected upstream's rates or long-context tariffs. Catalog data is cached
in RAM. The library includes fallback rates for selected models.

#### Fireworks pricing

Use the short library model IDs below to select the direct Fireworks serverless models. Standard rates checked
November 24, 2026. [Fireworks serverless pricing](https://docs.fireworks.ai/serverless/pricing) ·
[MiniMax M3.1 Flash rates](https://fireworks.ai/models/fireworks/minimax-m3p1-flash)

| Library model ID | Fireworks model suffix | Input / cached / output USD per million tokens |
| --- | --- | --- |
| `deepseek-v4.1-flash-1017` | `deepseek-v4p1-flash-1017` | $0.3 / $0.006 / $1.2 |
| `glm-5.3` | `glm-5p3` | $1.4 / $0.26 / $4.4 |
| `kimi-k3` | `kimi-k3` | $3 / $0.3 / $15 |
| `glm-5.3-flash` | `glm-5p3-flash` | $0.15 / $0.03 / $0.50 |
| `kimi-k3.1-pro` | `kimi-k3p1-pro` | $2 / $0.20 / $10 |
| `minimax-m3.1-flash` | `minimax-m3p1-flash` | $0.15 / $0.015 / $0.60 |

Use Vercel's explicit namespaced route for other Gateway models.
The separate [Decisions API](#decisions-system-1) also supports Fireworks Rune.

#### Shared streaming and tool-loop behavior

For both providers, the resolved `thinkingLevel` is sent as `reasoning_effort`. Cached Gateway effort metadata can
clamp it; unknown capabilities retain passthrough behavior (`ultra` falls back to `max`). When omitted, each model
retains its native default. Reasoning in `reasoning_content` is included in `thoughts` and thought events, and is
replayed unchanged across tool calls. The provider's reported reasoning-token counts are kept in `usage.thinkingTokens`.
See [reasoning resolution](#discovering-reasoning-controls) and [Fireworks reasoning](https://docs.fireworks.ai/guides/reasoning).

Vercel and Fireworks text generation and tool loops request streaming completions, including when you await `generateText()` or `runToolLoop()`. Thought and response deltas arrive while inference is running. Fragmented tool calls are assembled before execution, and usage is collected from the final stream chunk.


Vercel and Fireworks `runToolLoop()` and `streamToolLoop()` accept optional `maxOutputTokens`, forwarded as `max_tokens` for each completion and including reasoning tokens. Omission preserves the provider default. It must be a positive safe integer. xAI and Anthropic tool loops, including subscription access, also accept this option; Gemini tool loops also accept it as `config.maxOutputTokens`, defaulting to `32_000` when omitted. OpenAI tool loops reject it. This option is not available on text-generation requests. Gemini tool-loop steps, model events, and native response metadata retain the raw completion reason, including `MAX_TOKENS`, without automatically retrying a truncated response. Provider output limits may differ from the model vendor's own service and are not inferred from context size.

Vercel and Fireworks tool-loop steps and `model` events expose the raw optional `finishReason`. In particular, `"length"` indicates an output or context budget limit, including completions containing only reasoning and no final text. It must not be interpreted as a completed mathematical answer. `"stop"` and `"tool_calls"` retain their provider meanings; unknown reasons are preserved. The library does not automatically retry or add a continuation when a limit is reached. See [Fireworks completion limits](https://docs.fireworks.ai/api-reference/post-chatcompletions#body-max-tokens).

```ts
import { generateText } from "@ljoukov/llm";

const result = await generateText({
  model: "kimi-k3",
  input: "Return exactly: OK",
});

console.log(result.text);
```

### xAI Grok API and subscription access

```ts
import { generateText } from "@ljoukov/llm";

const result = await generateText({
  provider: "xai",
  model: "grok-4.7",
  access: "subscription",
  input: "Return exactly: OK",
});

console.log(result.text, result.usage);
```

Omit `access` or use `access: "api"` for API-key billing. Native `grok-*` IDs are accepted, with runtime validation of
the model name. API and subscription catalogs can expose different models; discover the selected route's available
models with `listModels({ provider: "xai", access: "subscription" })`. Passing an accepted model name does not grant
account access to that model. The same streaming and application function-tool loop are used on both routes.

`grok-4.3`, `grok-4.20-multi-agent-0309`, `grok-4.20-0309-reasoning`, and `grok-4.20-0309-non-reasoning`
share global Standard API rates of $1.25 input, $0.20 cached input, and $2.50 output per million tokens. Those rates double
for the full request at 200,000 input tokens or more. See [xAI API pricing](https://docs.x.ai/developers/pricing#text-api).

Reasoning levels depend on the model and route. As of November 3, 2026, xAI documents `low`, `medium`, `high`
(default), and `xhigh` for Grok 4.6/4.7; Grok 4.5 documents only `low`, `medium`, and `high`.
For Grok 4.6/4.7, use `thinkingLevel: "xhigh"` for the highest documented effort. `max` is not a documented
xAI effort. The library automatically maps `thinkingLevel: "max"` and `"ultra"` to `xhigh` on these models,
and to `high` on Grok 4.5. Use `thinkingLevelPolicy: "strict"` to reject a known unsupported explicit level
instead of adapting it. A native unsupported-effort HTTP 400 is a configuration failure, not evidence of
model reasoning performance. See
[xAI reasoning](https://docs.x.ai/developers/model-capabilities/text/reasoning) and
[discovering reasoning controls](#discovering-reasoning-controls) below; future models and subscription routes can differ.

This release uses Chat Completions for both xAI routes. Live subscription checks with `grok-4.7` passed text
streaming, validated JSON, and a two-turn function-tool round trip. xAI's
[best-practices guide](https://docs.x.ai/developers/model-capabilities/text/best-practices) recommends the Responses API
and replaying encrypted reasoning items across turns. This transport does not preserve those Responses encrypted
reasoning items, which can affect reasoning continuity in longer conversations and agent loops.

### OpenAI subscription access

Use the same native text model IDs with explicit subscription access. These calls reuse ChatGPT/Codex authentication:

```ts
import { generateText } from "@ljoukov/llm";

const result = await generateText({
  provider: "openai",
  model: "gpt-6.2-astra",
  access: "subscription",
  thinkingLevel: "high",
  input: "Return exactly: OK",
});

console.log(result.text);
```

Both OpenAI access routes use the Responses API for streaming, structured outputs, and tool loops.
A subscription selection uses ChatGPT/Codex credentials without falling back to `OPENAI_API_KEY`.

Both OpenAI access routes support the following native text IDs.

| Model ID | Supported speeds |
| --- | --- |
| `gpt-6.2-astra` | `standard`, `fast`, `ultrafast` |
| `gpt-6.2-sol` | `standard`, `fast`, `ultrafast` |
| `gpt-6.1-terra` | `standard`, `fast` |
| `gpt-6-luna` | `standard`, `fast` |

For images using ChatGPT/Codex, select `{ model: "openai:subscription:gpt-image-2" }`.
The explicit OpenAI subscription route also accepts the `experimental-chatgpt-*` prefix for private model suffixes.
Experimental prices remain unknown unless a supported `pricingModelId` is supplied to the estimator.

`speed: "standard"` sends `service_tier: "default"`. Fast sends `"fast"` to the public API and
`"priority"` to the subscription endpoint. Ultrafast sends `"ultrafast"` on either route.
The reported service tier takes precedence in usage estimates when available.

The table shows Standard short-context API rates per million tokens, including cache writes with the default
30-minute retention.

| Model ID | Input | Cached input | Cache writes | Output |
| --- | ---: | ---: | ---: | ---: |
| `gpt-6.2-astra` | $8.00 | $0.40 | $10.00 | $40.00 |
| `gpt-6.2-sol` | $2.00 | $0.10 | $2.50 | $10.00 |
| `gpt-6.1-terra` | $1.00 | $0.05 | $1.25 | $5.00 |
| `gpt-6-luna` | $0.10 | $0.01 | $0.125 | $0.50 |

Fast costs 2× Standard at the same context length. For GPT-6.2 Astra and Sol, Ultrafast costs 3× Standard
through February 28, 2027, and 6× starting March 1, 2027, Pacific time. Above 272,000 input tokens, the full
request uses 2× input and cache rates and 1.5× output rates. Subscription estimates represent equivalent API usage.
See [OpenAI API pricing](https://developers.openai.com/api/docs/pricing).

## Decisions (System 1)

`decide()` evaluates Boolean, choice, and ordered-rubric questions through native decision endpoints and returns
typed answers with probabilities. It supports these API routes:

| Provider | Model IDs | Input supported by this wrapper |
| --- | --- | --- |
| `google` | `gemini-decision-1` | Text, images, audio, video, and PDF documents |
| `openai` | `gpt-6-luna` | Text and images |
| `fireworks` | `accounts/fireworks/models/rune` | Text |
| `typesafe` | `jev-1.14.0`, `jev-1.13.0`, `jev-latest`, `jev-preview` | Text |

Google launched Gemini Decision 1 on November 11, 2026. See the native
[Google](https://aistudio.google.com/docs/decisions-api),
[OpenAI](https://developers.openai.com/api/docs/guides/decisions),
[Fireworks](https://docs.fireworks.ai/api-reference/post-decisions), and
[TypeSafe](https://docs.typesafe.ai/api/system-one) API documentation for provider behavior.
Fireworks serves Rune; Jev uses the direct TypeSafe route and `TYPESAFE_API_KEY`.

```ts
import { decide } from "@ljoukov/llm";

const result = await decide({
  model: "google:api:gemini-decision-1",
  input: "I was charged twice. Please refund the duplicate charge.",
  questions: {
    requestsRefund: {
      type: "boolean",
      instructions: "Does the customer request a refund?",
    },
    team: {
      type: "choice",
      instructions: "Which team should handle the request?",
      criteria: { billing: "Charges, payments, and refunds", support: "Product help" },
    },
    urgency: {
      type: "score",
      instructions: "How urgent is the request?",
      criteria: ["Routine", "Time-sensitive", "Immediate action required"],
    },
  },
});

const refund = result.answers.requestsRefund;
if (refund.type === "boolean") console.log(refund.probability);
console.log(result.usage, result.costUsd, result.costSource);
```

Question names are preserved as answer keys. Boolean answers return `probability`; choice answers return `choice`
and a `probabilities` map; score answers return a continuous `score` over zero-based rubric indices and per-level
`probabilities`. Provider-reported `confidence` is optional. Any question can return `{ type: "refusal" }`, so check
the answer's `type` before reading its value. `rawResponse` retains the unmodified provider response.

Boolean questions can add `criteria: { true: "...", false: "..." }`. Choice criteria map option IDs to descriptions;
score criteria are ordered descriptions. Google question names accept 1–64 letters, digits, underscores, or hyphens.
Requests accept an `AbortSignal` through `signal` and the existing `telemetry` option.

For media, pass `input: [{ type: "image", mimeType: "image/jpeg", uri: "https://..." }]`, or replace `uri` with
base64 `data`. Google also accepts `audio`, `video`, and `document` blocks. Image/video blocks can specify
`resolution`; OpenAI images accept only `"low"` or `"high"`. TypeSafe's experimental image and box primitives are
not exposed by this wrapper.

Decisions require API access and reject subscription access and speed modifiers. Google Decisions currently
requires `GEMINI_API_KEY` or `GOOGLE_API_KEY`; Vertex AI is unsupported. Unset `GOOGLE_SERVICE_ACCOUNT_JSON` to use
the API-key backend when both credentials are present. Decision-only IDs are rejected by text-generation and
tool-loop APIs. Decision pricing is tracked separately from text-generation pricing; unavailable usage or rates
produce `costUsd: null` with `costSource: "unknown"`.

## Model discovery and costs

```ts
import { listModels, generateText } from "@ljoukov/llm";

const models = await listModels({ provider: "vercel" });
const freshModels = await listModels({ provider: "vercel", refresh: true });
const subscriptionModels = await listModels({ provider: "xai", access: "subscription" });

for (const model of models) {
  console.log(model.model, model.contextWindow, model.pricing, model.pricingSource);
}

const result = await generateText({
  provider: "vercel",
  model: "reflection/beam-free",
  input: "Return exactly: OK",
});
console.log(result.costUsd, result.costSource);
```

`listModels()` returns model selections plus available names, descriptions, context/output limits, capabilities, and
pricing, and supported processing speeds. Base models appear once; speed choices are metadata. Vercel reads its [public `/v1/models` API](https://ai-gateway.vercel.sh/v1/models); no credential is sent to that catalog. xAI queries the authenticated
API or subscription catalog. Other providers return the package's supported local allowlist. Discovery does not
expand OpenAI's closed model types.

Filter a provider's catalogue for decision capability, or inspect the synchronous known-ID arrays:

```ts
import { listModels, LLM_MODEL_IDS, LLM_DECISION_MODEL_IDS } from "@ljoukov/llm";

const googleDecisions = await listModels({ provider: "google", capability: "decisions" });
const jevModels = await listModels({ provider: "typesafe", capability: "decisions" });
console.log(googleDecisions.map(({ model }) => model), jevModels);
console.log(LLM_MODEL_IDS); // Known text/image IDs; excludes dynamic catalogue-only IDs.
console.log(LLM_DECISION_MODEL_IDS); // Known decision IDs across the supported native routes.
```

`provider` is required; `access` defaults to `"api"`. The decision filter returns routes supported by `decide()`;
it returns an empty list for Vercel, Anthropic, and xAI. Catalogue `decisionPricing` describes
the native decision tariff when known. For OpenAI Luna, `pricing` remains its text-generation tariff and
`decisionPricing` records the separate Decisions tariff with zero output-token charges.

Run opt-in live decision checks with canonical model references:

```sh
LLM_DECISION_INTEGRATION_MODELS=google:api:gemini-decision-1,fireworks:api:accounts/fireworks/models/rune npm run test:integration:decisions
```

### Discovering reasoning controls

Applications normally just set `thinkingLevel`; they do not need to list models before calling:

```ts
const result = await generateText({
  model: "xai:subscription:grok-4.7",
  thinkingLevel: "max",
  input: "Solve this problem...",
});
console.log(result.thinking);
// { requestedLevel: "max", effectiveLevel: "xhigh", source: "model" }
```

The default `thinkingLevelPolicy: "clamp"` uses `low < medium < high < xhigh < max`. A supported level is kept;
otherwise it chooses the greatest supported level below the request, or the minimum supported level if none is lower.
`ultra` selects the highest known level. Known fixed-reasoning models omit the effort parameter.
Supported means the library knows how to express the level, not that a provider has confirmed an exact amount of thinking.

Resolution uses cached metadata for the selected route, then bundled mappings for known models, then native passthrough
for unknown models. It adds no discovery requests to generation. Known Grok mappings work on the first call, including
subscription routes without metadata. OpenAI and supported Claude models retain `max`; Gemini retains its existing
high-level or token-budget mapping. Unrecognized models/controls retain passthrough behavior and can still reject a level.

`result.thinking`, tool-loop `steps[].thinking`, and `model` / `usage` stream events expose `requestedLevel`,
`effectiveLevel` (the level passed to the adapter, absent for fixed reasoning), and `source`: `"catalog"`, `"model"`,
or `"passthrough"`. A resolution is pinned for the call/tool loop. `thinkingLevelPolicy: "strict"` rejects a known
unsupported explicit level locally; `ultra` still means highest known level. Unknown-model strict requests pass the
explicit native level through without claiming validation. Subagents inherit the parent's level and policy.

To preview resolution without inference or network calls, use
`resolveThinkingLevel({ model: "xai:subscription:grok-4.7", thinkingLevel: "max" })`.
Omitting `thinkingLevel` preserves existing defaults and produces no resolution metadata.

`LlmThinkingLevel` is the shared vocabulary, not a promise that every model natively accepts every level.
For optional discovery, `listModels()` exposes `reasoningOptions` with provider-native controls:

```ts
import { listModels } from "@ljoukov/llm";

const models = await listModels({ provider: "xai", access: "subscription" });
// Also supported: listModels({ provider: "vercel", refresh: true }).
const grok = models.find((model) => model.model === "grok-4.7");
const effort = grok?.reasoningOptions?.find((option) => option.type === "effort");
console.log(effort?.values); // e.g. ["low", "medium", "high", "xhigh"], when reported
console.log(grok?.defaultReasoningEffort); // provider-reported default, when available
```

`ModelReasoningOption` describes three native controls:

| `type` | Metadata |
| --- | --- |
| `"effort"` | `values`: allowed native strings, including future levels |
| `"budget_tokens"` | Optional `min` / `max` token bounds |
| `"toggle"` | An on/off control |

These describe the provider, not additional request options. `thinkingLevel` still accepts only its declared values.
The metadata does not add request support for native `none`/`minimal`, arbitrary future strings, token budgets, or toggles.
An absent `reasoningOptions` means unknown, not unsupported. An empty array means the catalogue reports no controls.
A `reasoning` capability tag alone does not establish that effort is configurable. `defaultReasoningEffort` is absent
when the provider does not publish a structured default; the library does not guess it from the model name.

- Vercel reads `reasoning_options` from its public `/v1/models` catalogue, including effort, budget, and toggle entries.
  It uses the same five-minute RAM cache and `refresh: true` behavior as prices. Vercel does not publish a structured
  default in this catalogue. Gateway mappings can differ from direct provider behavior.
- xAI reads `capabilities.reasoning_effort` and `default_reasoning_effort` from the selected authenticated route's
  `/v1/models`. If controls are missing, it attempts `/v1/language-models` on that same route with a 1.5-second deadline.
  Enrichment only applies to already-listed model IDs or their advertised aliases. If unavailable, the model list still
  succeeds with unknown controls. Each explicit xAI discovery call fetches fresh metadata; reported controls are kept
  in RAM for local effort resolution until the next discovery, separated by access route and API endpoint.
  A known snapshot does not expire into unsupported native passthrough between calls.
  A November 3, 2026 check of the configured Grok subscription catalogue returned model IDs without reasoning controls;
  use the official model documentation when this route reports unknown metadata.
- Other direct providers currently leave this metadata unknown; consult the selected model's official documentation.

This follows the distinction in [Vercel's reasoning guide](https://vercel.com/docs/ai-gateway/models-and-providers/reasoning):
discover native controls, then check that the request format can express them. AI SDK's portable reasoning levels and
its [xAI-specific options](https://ai-sdk.dev/providers/ai-sdk-providers/xai#reasoning-effort) also have different allowed
values. There is no universal model-discovery schema for reasoning levels; xAI's fields are documented in its
[model API reference](https://docs.x.ai/developers/rest-api-reference/inference/models).

The reasoning resolver does not fetch catalogues or retry a rejected request at another level. Metadata can change
or be incomplete; the generation endpoint remains authoritative. Only known level names are ranked; future native
names are retained in discovery but do not gain an invented ordering. Optional discovery can update mappings without
a package release; no background model-list requests are started. Vercel's existing cost lookup can also populate its cache.
For reproducible comparisons, store the resolved provider/access/model, requested `thinkingLevel`, native mapping,
catalogue snapshot and fetch time, and any configuration errors alongside the result. A successful response or
nonzero reasoning-token count alone does not prove the provider honored an exact effort level.

### Catalogue caching and cost provenance

Vercel catalog prices are cached in RAM for five minutes and shared across concurrent calls. `refresh: true` bypasses
the cached age. Catalog fetches have a 1.5-second timeout. Failed refreshes retain the last successful catalog and wait 30 seconds before retrying. A first-time
catalog failure makes `listModels()` reject; generation can still use static fallback prices for known models or
report an unknown cost. No browser scraping or disk price cache is involved.

Generation results and usage events distinguish cost provenance:

| `costSource` | Meaning of `costUsd` |
| --- | --- |
| `"reported"` | Charge reported by the provider, including a reported zero |
| `"catalog"` | Token estimate from the fetched Vercel catalog |
| `"estimate"` | Token estimate from the package's static price table |
| `"unknown"` | `null`; insufficient pricing or usage data |
| `"subscription"` | `null`; the call uses subscription access |

Subscription results may include `apiEquivalentCostUsd`, a separate comparison estimate rather than a billed charge.
Missing prices stay unknown. A zero is only reported when the available price or provider-reported charge establishes
zero; a model's `-free` name alone is insufficient.

Catalog `pricing` uses USD per token (`inputRate`, `outputRate`, optional `cachedRate` and `cacheWriteRate`), with
`pricingSource` set to `"catalog"` or `"estimate"`. Multiply by one million to display rates per million tokens.
Catalog estimates can differ from the selected upstream route or account-specific rate. Call results prefer reported
charges over estimates. Other providers retain static rates until a suitable pricing API is available.

For an explicit synchronous estimate, use `estimateCallCostUsd({ modelId, provider, tokens, responseImages: 0 })`.
It reads already-cached Vercel prices or static rates and returns `number | null`; it does not fetch. Use
`resolveCallCostUsd()` for the asynchronous route-aware resolver, including catalog refresh and subscription metadata.

## JSON outputs

`generateJson()` validates the output with Zod and returns the parsed value.

- OpenAI API models use structured outputs (`json_schema`) when possible.
- Gemini uses `responseJsonSchema`.
- The Anthropic API uses native JSON schema outputs; Claude Code subscription calls use the SDK's structured output.
  Both validate the result with Zod.
- OpenAI subscription requests try to use structured outputs too; if the endpoint/account/model rejects `json_schema`, the call
  retries with best-effort JSON parsing.

```ts
import { generateJson } from "@ljoukov/llm";
import { z } from "zod";

const schema = z.object({
  ok: z.boolean(),
  message: z.string(),
});

const { value } = await generateJson({
  provider: "openai",
  model: "gpt-6-luna",
  input: "Return a JSON object with ok=true and message='hello'.",
  schema,
});

console.log(value.ok, value.message);
```

For calls that should use a smaller reasoning budget, pass the cross-model `thinkingLevel` option:

```ts
const { value } = await generateJson({
  provider: "google",
  model: "gemini-flash-latest",
  input: "Return a JSON object with ok=true and message='hello'.",
  schema,
  thinkingLevel: "low",
});
```

`thinkingLevel` accepts `low`, `medium`, `high`, `xhigh`, `max`, and `ultra`; each model and route accepts a subset.
Known unsupported levels are adapted locally by default. Omitting it retains the route's existing default behavior.
See [reasoning resolution and discovery](#discovering-reasoning-controls) for mappings, metadata, and strict mode.

`ultra` is a library preset that selects the highest known supported level: for example, `max` on supported OpenAI
and Claude models, `xhigh` on Grok 4.6/4.7, and `high` on Grok 4.5. Gemini uses its model-specific high level or token
budget. With unknown capabilities, it falls back to native `max`; it cannot guarantee support for unknown models.
In `runAgentLoop()` and `streamAgentLoop()`, `ultra` additionally enables the built-in subagent tools and Codex-style
proactive delegation prompt. Pass `subagentTool: false` to opt out of delegation while retaining that preset's
provider reasoning mapping.

### Streaming JSON outputs

Use `streamJson()` to stream thought deltas and get best-effort partial JSON snapshots while the model is still
generating.

```ts
import { streamJson } from "@ljoukov/llm";
import { z } from "zod";

const schema = z.object({
  ok: z.boolean(),
  message: z.string(),
});

const call = streamJson({
  provider: "openai",
  model: "gpt-6-luna",
  input: "Return a JSON object with ok=true and message='hello'.",
  schema,
});

for await (const event of call.events) {
  if (event.type === "delta" && event.channel === "thought") {
    process.stdout.write(event.text);
  }
  if (event.type === "json" && event.stage === "partial") {
    console.log("partial:", event.value);
  }
}

const { value } = await call.result;
console.log("final:", value);
```

If you only want thought deltas (no partial JSON), set `streamMode: "final"`.

```ts
const call = streamJson({
  provider: "openai",
  model: "gpt-6-luna",
  input: "Return a JSON object with ok=true and message='hello'.",
  schema,
  streamMode: "final",
});
```

If you want to keep `generateJson()` but still stream thoughts, pass an `onEvent` callback.

```ts
const { value } = await generateJson({
  provider: "openai",
  model: "gpt-6-luna",
  input: "Return a JSON object with ok=true and message='hello'.",
  schema,
  onEvent: (event) => {
    if (event.type === "delta" && event.channel === "thought") {
      process.stdout.write(event.text);
    }
  },
});
```

## Telemetry

Telemetry is one shared API across the library:

- direct calls: `generateText()`, `streamText()`, `generateJson()`, `streamJson()`, `generateImages()`
- agent loops: `runAgentLoop()`, `streamAgentLoop()`

Configure it once for the process with `configureTelemetry()` and override or disable it per call with `telemetry`.

```ts
import { configureTelemetry, generateJson, runAgentLoop } from "@ljoukov/llm";
import { z } from "zod";

configureTelemetry({
  includeStreamEvents: false,
  sink: {
    emit: (event) => {
      // event.type:
      //   "llm.call.started" | "llm.call.stream" | "llm.call.completed" |
      //   "agent.run.started" | "agent.run.stream" | "agent.run.completed"
    },
    flush: async () => {},
  },
});

const { value } = await generateJson({
  provider: "openai",
  model: "gpt-6-luna",
  input: "Return { ok: true }.",
  schema: z.object({ ok: z.boolean() }),
});

await runAgentLoop({
  provider: "openai",
  model: "gpt-6-luna",
  input: "Inspect the repo and update the file.",
  filesystemTool: true,
});
```

Per-call opt-out:

```ts
await generateJson({
  provider: "openai",
  model: "gpt-6-luna",
  input: "Return { ok: true }.",
  schema: z.object({ ok: z.boolean() }),
  telemetry: false,
});
```

See `docs/telemetry.md` for the event schema and adapter guidance.

## Tools

There are three tool-enabled call patterns:

1. `generateText()` for provider-native/server-side tools (for example web search).
2. `runToolLoop()` for your runtime JS/TS tools (function tools executed in your process).
3. `runAgentLoop()` for full agentic loops (a convenience wrapper around `runToolLoop()` with built-in subagent orchestration and optional filesystem tools).

Architecture note:

- Built-in filesystem tools are not a separate execution system.
- `runAgentLoop()` can construct a filesystem toolset, merges your optional custom tools, and calls the same `runToolLoop()` engine.
- This behavior is model-agnostic at API level; profile selection only adapts tool shape for model compatibility.

### Provider-Native Tools (`generateText()`)

Use this when the model provider executes the tool remotely (for example search/code-exec/shell style tools).

```ts
import { generateText } from "@ljoukov/llm";

const result = await generateText({
  provider: "openai",
  model: "gpt-6.2-sol",
  input: "Run python --version in a hosted shell and summarize the result.",
  tools: [{ type: "shell" }],
});

console.log(result.text);
```

`{ type: "shell" }` uses OpenAI hosted shell containers by default. It is only supported for OpenAI API models; ChatGPT-authenticated, Gemini, and Fireworks providers reject it.

When the shell writes artifacts under `/mnt/data`, `generateText()` returns the
OpenAI container reference and the library can retrieve the resulting files:

```ts
import { downloadOpenAiContainerFile, generateText, listOpenAiContainerFiles } from "@ljoukov/llm";

const result = await generateText({
  provider: "openai",
  model: "gpt-6.2-sol",
  input:
    "Use the shell to write /mnt/data/report.txt containing 'hello'. Reply only when done.",
  tools: [{ type: "shell" }],
});

const containerId = result.openAi?.containers.find((c) => c.toolType === "shell")?.containerId;
if (!containerId) throw new Error("The response did not include a hosted shell container.");

const files = await listOpenAiContainerFiles(containerId);
const report = files.find((file) => file.path === "/mnt/data/report.txt");
if (!report) throw new Error("The shell did not create report.txt.");

const bytes = await downloadOpenAiContainerFile({
  containerId,
  fileId: report.id,
});
```

For persistent multi-step shell work, create a container first, upload any input
assets, then pass it back as a `container-reference`:

```ts
import {
  createOpenAiContainer,
  generateText,
  uploadOpenAiContainerFile,
} from "@ljoukov/llm";

const container = await createOpenAiContainer({ name: "latex-build", memoryLimit: "1g" });
const cover = await uploadOpenAiContainerFile({
  containerId: container.id,
  filename: "cover.png",
  data: coverPngBytes,
  mimeType: "image/png",
});

await generateText({
  provider: "openai",
  model: "gpt-6.2-sol",
  input: `Use ${cover.path}, write LaTeX, run xelatex, and save /mnt/data/article.pdf.`,
  tools: [{ type: "shell", environment: { type: "container-reference", containerId: container.id } }],
});
```

### Runtime Tools (`runToolLoop()`)

Use this when the model should call your local runtime functions.

```ts
import { runToolLoop, tool } from "@ljoukov/llm";
import { z } from "zod";

const result = await runToolLoop({
  provider: "openai",
  model: "gpt-6-luna",
  input: "What is 12 * 9? Use the tool.",
  tools: {
    multiply: tool({
      description: "Multiply two integers.",
      inputSchema: z.object({ a: z.number(), b: z.number() }),
      execute: ({ a, b }) => ({ value: a * b }),
    }),
  },
});

console.log(result.text);
```

Use `customTool()` only when you need freeform/non-JSON tool input grammar.

### Mid-Run Steering (Queued Input)

You can queue user steering while a tool loop is already running. Steering is applied on the next model step (it does
not interrupt the current generation/tool execution).

```ts
import { streamToolLoop, tool } from "@ljoukov/llm";
import { z } from "zod";

const call = streamToolLoop({
  provider: "openai",
  access: "subscription",
  model: "gpt-6-luna",
  input: "Start implementing the feature.",
  tools: {
    echo: tool({
      inputSchema: z.object({ text: z.string() }),
      execute: ({ text }) => ({ text }),
    }),
  },
});

// Append steering while run is active.
call.append("Focus on tests first, then refactor.");

const result = await call.result;
console.log(result.text);
```

If you already manage your own run lifecycle, you can create and pass a steering channel directly:

```ts
import { createToolLoopSteeringChannel, runAgentLoop } from "@ljoukov/llm";

const steering = createToolLoopSteeringChannel();
const run = runAgentLoop({
  provider: "openai",
  access: "subscription",
  model: "gpt-6-luna",
  input: "Implement the task.",
  filesystemTool: true,
  steering,
});

steering.append("Do not interrupt; apply this guidance on the next turn.");
const result = await run;
```

### Agentic Loop (`runAgentLoop()`)

`runAgentLoop()` is the high-level agentic API. It supports:

- optional filesystem workspace tools,
- built-in subagent orchestration (delegate work across spawned agents),
- your own custom runtime tools.

Subagents inherit the parent run's resolved provider, model, and access mode. The subagent control tools do not expose a model override.

For interactive runs where you want to stream events and inject steering mid-run, use `streamAgentLoop()`:

```ts
import { streamAgentLoop } from "@ljoukov/llm";

const call = streamAgentLoop({
  provider: "openai",
  access: "subscription",
  model: "gpt-6-luna",
  input: "Start implementation.",
  filesystemTool: true,
});

call.append("Prioritize a minimal diff and update tests.");
const result = await call.result;
console.log(result.text);
```

#### 1) Filesystem agent loop

For read/search/write tasks in a workspace, enable `filesystemTool`. The library auto-selects a tool profile by model
when `profile: "auto"`:

- OpenAI text models, for either API or subscription access: Codex-compatible filesystem tool shape.
- Gemini models: Gemini-compatible filesystem tool shape.
- Other models: model-agnostic profile (currently Gemini-style).

Confinement/policy is set through `filesystemTool.options`:

- `cwd`: workspace root for path resolution.
- `fs`: backend (`createNodeAgentFilesystem()` or `createInMemoryAgentFilesystem()`).
- `checkAccess`: hook for allow/deny policy + audit.
- `allowOutsideCwd`: opt-out confinement (default is false).
- `mediaResolution`: default image fidelity for built-in `view_image` outputs.

Detailed reference: `docs/agent-filesystem-tools.md`.

Filesystem-only example:

```ts
import { createInMemoryAgentFilesystem, runAgentLoop } from "@ljoukov/llm";

const fs = createInMemoryAgentFilesystem({
  "/repo/src/a.ts": "export const value = 1;\n",
});

const result = await runAgentLoop({
  provider: "openai",
  access: "subscription",
  model: "gpt-6-luna",
  input: "Change value from 1 to 2 using filesystem tools.",
  filesystemTool: {
    profile: "auto",
    options: {
      cwd: "/repo",
      fs,
    },
  },
});

console.log(result.text);
```

#### 2) Add subagent orchestration

Enable `subagentTool` to allow delegation via Codex-style control tools:

- `spawn_agent`, `send_input`, `resume_agent`, `wait`, `close_agent`
- optional limits: `maxAgents`, `maxDepth`, wait timeouts
- root and subagent tool loops default to 64 model steps when `maxSteps` is omitted
- `spawn_agent.agent_type` supports built-ins aligned with codex-rs-style roles: `default`, `researcher`, `worker`, `reviewer`
- delegation guidance keeps critical-path work local, favors independent sidecar tasks with disjoint write scopes, and waits only when an agent result blocks the next step

```ts
import { runAgentLoop } from "@ljoukov/llm";

const result = await runAgentLoop({
  provider: "openai",
  access: "subscription",
  model: "gpt-6-luna",
  input: "Plan the work, delegate in parallel where useful, and return a final merged result.",
  subagentTool: {
    enabled: true,
    maxAgents: 4,
    maxDepth: 2,
  },
});

console.log(result.text);
```

#### 3) Combine filesystem + subagents

```ts
import { createInMemoryAgentFilesystem, runAgentLoop } from "@ljoukov/llm";

const fs = createInMemoryAgentFilesystem({
  "/repo/src/a.ts": "export const value = 1;\n",
});

const result = await runAgentLoop({
  provider: "openai",
  access: "subscription",
  model: "gpt-6-luna",
  input: "Change value from 1 to 2 using filesystem tools.",
  filesystemTool: {
    profile: "auto",
    options: {
      cwd: "/repo",
      fs,
    },
  },
  subagentTool: {
    enabled: true,
    maxAgents: 4,
    maxDepth: 2,
  },
});

console.log(result.text);
```

### Compaction

Long-running `runToolLoop()`, `streamToolLoop()`, `runAgentLoop()`, and `streamAgentLoop()` runs can
compact their active conversation. Enable it with `compaction: {}` to use a model-dependent budget.

```ts
import { runAgentLoop } from "@ljoukov/llm";

const result = await runAgentLoop({
  provider: "openai", access: "subscription", model: "gpt-6.2-sol",
  input: "Investigate the issue, implement the fix, and verify it.",
  tools,
  compaction: {}, // Prefer native server compaction with a model-dependent threshold.
  onEvent: (event) => {
    if (event.type === "compaction") {
      console.log(event.phase, event.mode, event.beforeStep);
    }
  },
});

console.log(result.compactions);
```

The default `thresholdRatio: 0.8` triggers compaction at 80% of the selected model's context budget,
capped by its input limit and the space reserved for output in a shared context window. The output
reserve comes from `reserveOutputTokens`, then the loop's `maxOutputTokens`, then the model's reported
output limit capped at `32_000` tokens (or `32_000` when that limit is unavailable). There is no fixed
token threshold across models.

Set `thresholdTokens` for an explicit trigger. When supplied without `contextWindowTokens`, it skips
model-limit discovery, so the caller owns the context and output budget. Set `contextWindowTokens` to
override a private deployment's total context window; the resolved threshold is then checked against
that budget. If model metadata is unavailable, supply one of these explicit overrides.

`resolveModelContextWindow(selection, options?)` exposes the route-specific limits and their source.
Successful discoveries are cached for one hour, and concurrent lookups share a request;
`clearModelContextWindowCache()` discards that cache. Discovery uses provider metadata where available.
OpenAI's public Models resource omits token limits, so its literal API model catalog uses limits checked
against the official model pages. Subscription limits come from Codex model metadata. If those limits
are unavailable, supply `thresholdTokens` or `contextWindowTokens`. Google's
[Models resource](https://ai.google.dev/api/models) reports separate input and output token limits.

| Route | `mode: "auto"` behavior |
| --- | --- |
| OpenAI API | Responses API `context_management` server-side compaction |
| OpenAI subscription | Codex V2 server compaction through ordinary `/responses` with `compaction_trigger` and its beta header |
| Anthropic API, supported models | On-demand server compaction with a signed compaction block |
| xAI API | Responses API `POST /responses/compact` |
| Google, Fireworks, Vercel, xAI subscription, unsupported Anthropic models | Prompt-based summary fallback |
| Claude subscription | Claude Agent SDK manages compaction inside its own loop; see restrictions below |

`mode: "server"` requires native server support and rejects unsupported routes. `mode: "summary"`
forces the portable summary fallback. Authentication, rate-limit, and transient server errors do not
silently switch a native request to summary mode. Pass `compaction: false` or omit the option to leave
library-managed compaction disabled.

Codex V2 carries native encrypted continuation state and does not ask the model for a text summary.
It sends `x-codex-beta-features: remote_compaction_v2` with the compaction request.
The older unary `/responses/compact` transport remains available internally for older deployments;
it is not the default subscription path.

The fallback accepts `prompt`, `maxSummaryTokens` (default `4096`), and
`preserveRecentMessages` (default `4`). Its default prompt is adapted from Codex's checkpoint handoff:
preserve the current goal, user constraints and corrections, decisions, completed work, unresolved
questions, next actions, and exact identifiers or references needed to continue. Set `prompt` to replace
it for your task, or build on the exported `DEFAULT_COMPACTION_PROMPT`. Summary calls inherit the
running agent's resolved provider, access, model, and speed; there is no separate summarizer model
override. System and developer instructions remain explicit, and recent history is retained at complete
conversation boundaries so tool calls keep their results.

`maxSummaryTokens` is passed as an output cap on API fallback routes. Forced Codex prompt-summary
compaction uses it as an advisory target because that subscription transport does not support the cap.

Compaction runs between completed tool turns. Client-managed thresholds use reported token usage where
available and a text-size estimate; they are not an exact tokenizer or a guarantee that an already
oversized request can be recovered. Gemini additionally validates the replacement with its native
`countTokens` API, including the system instruction and tool definitions. The ordinary Gemini
`generateContent` route uses this summary fallback; compaction in Live or managed-agent products is a
separate capability.

An empty, blocked, or non-shrinking summary stops the run while preserving the original history. Saved
model receipts include rejected summaries, so checkpoint recovery does not pay to generate the same
summary again. Native encrypted or signed compaction state is carried forward unchanged. In particular,
a standalone compact endpoint's entire returned window is canonical and is
not reduced to just its compaction item. Checkpoints retain completed compaction calls so recovery can
reuse them along with ordinary model responses.

`result.compactions`, when present, records `beforeStep`, `mode`, optional `inputTokensBefore` and
`usage`, and `costUsd` for each compaction. Streaming emits `type: "compaction"` with `phase: "started"`
or `"completed"` and the same fields. Separate compaction charges are included in `totalCostUsd`;
inline OpenAI server compaction is already charged in the ordinary generation step, so its compaction
record has `costUsd: 0`.

Claude subscription accepts automatic window controls when the resolved threshold is from `100_000`
to `1_000_000` tokens, or `compaction: false`. These map to the SDK's `autoCompactWindow` and
`autoCompactEnabled` settings. Its SDK owns the conversation and compaction process, so
`server`/`summary` modes and custom prompt,
summary-budget, or recent-message controls are rejected rather than approximated. Omitting the option
preserves the SDK's own defaults.

Compaction is lossy: retain source files or external records for details that must remain exact. The
fallback follows [Anthropic's context-engineering guidance](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
to preserve essential state and discard redundant history. Google's
[Gemini CLI compression implementation](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/context/chatCompressionService.ts)
and [checkpoint prompt](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/prompts/snippets.ts)
also inform the continuation-summary design. Native contracts are documented in
[OpenAI compaction](https://developers.openai.com/api/docs/guides/compaction),
[Anthropic on-demand compaction](https://platform.claude.com/docs/en/build-with-claude/compaction-on-demand),
and [xAI context compaction](https://docs.x.ai/developers/advanced-api-usage/context-compaction).

### Restartable tool and agent loops

Pass `persistence` to `runToolLoop()` or `runAgentLoop()` to recover completed model/tool boundaries.
The experiment definition and tools remain ordinary TypeScript code. Only execution state is serialized.

```ts
import { runAgentLoop, type ToolLoopCheckpoint } from "@ljoukov/llm";

const result = await runAgentLoop({
  provider: "openai", access: "subscription", model: "gpt-6-luna",
  input: prompt, tools, maxSteps: 100,
  filesystemTool: false, subagentTool: false,
  persistence: {
    identity: frozenTaskToolsAndEnvironmentDigest,
    load: async (): Promise<ToolLoopCheckpoint | null> => store.load(),
    // Commit atomically before resolving. A storage failure stops advancement.
    save: async checkpoint => store.commit(checkpoint),
    retryInterruptedTools: ["workspace_python"],
  },
});
```

The library saves complete model responses before executing runtime tools, journals each tool before and
after execution, and reconstructs native provider history from saved responses and receipts without
requesting completed generations or executing completed tools again. Persistent tool execution is serial,
including when a model returns several tool calls. The original maximum step count spans restarts.
Changed prompts, routes, settings or tool definitions reject recovery; `identity` must additionally pin
caller-owned tool code, task files and environment. A stored completed result is returned directly.

The caller owns durable atomic storage, exclusive ownership of each run, and consistent workspace snapshots.
The save callback must pair the checkpoint with its filesystem state if tools generate code or mutate files.
Before resuming, restore that paired workspace. An interrupted tool defaults to `ToolLoopRecoveryError`;
list it in `retryInterruptedTools` only after restoring its effects or establishing idempotency. External
side effects are not made exactly-once. An unfinished model request may run again, with unknown prior cost.
Temporary provider file references can still require provider-side availability; local persistence is not
a backup of remote hosted containers or provider uploads.

Checkpoint payloads contain prompts, native provider responses and tool results, including opaque reasoning
state. They are sensitive execution data, separate from redacted readable logs. OpenAI API persistence
replays native output items instead of depending on a stored `previous_response_id`. Subscription persistence
also preserves available public messages and opaque reasoning items; raw reasoning-text events remain ignored.
Logging and `onEvent` continue exposing provider-supplied summaries independently of checkpointing.

The current implementation supports OpenAI API/subscription, xAI, Fireworks, Vercel, Anthropic API and Gemini.
Claude Agent SDK subscription loops, subagents and steering are rejected with persistence enabled until
their additional session/agent state can be restored safely. Native hosted-tool resources need their own
recovery policy.

### Agent Logging (Console + Files + Redirects)

`runAgentLoop()` enables logging by default. It writes:

- console lines,
- `<workspace>/agent.log`,
- per-call artifacts under `<workspace>/llm_calls/<timestamp>-<n>/<model-id>/` by default.

Each LLM call writes:

- `request.txt`, `request.metadata.json`, `tool_call_response.txt` plus `tool_call_response.json` (when the request includes tool outputs), and `input-<n>.<ext>` attachments immediately,
- streamed `thoughts.txt` and `response.txt` deltas during generation, batched to disk every five seconds while data is pending,
- `tool_call.txt` plus `tool_call.json` when the model asks to call tools, `output-<n>.<ext>` for inline output media, and `response.metadata.json` at completion,
- `error.txt` plus `response.metadata.json` on failure.

Both request and response metadata record the public `provider`, `access`, requested `modelId`, serving speed,
and `thinking: { requestedLevel, effectiveLevel, source }` when a level was specified. Responses also record
`modelVersion`: the model identity returned by the provider when available, otherwise the requested model ID.
`provider` identifies the library route (for example `xai`, `openai`, or `vercel`); it does not identify an unreported
upstream behind a gateway. Internal transport aliases, when recorded, use the separate `transportProvider` field.

`agent.log` model/usage lines and per-step summaries include the provider, access route, returned `modelVersion`,
`requestedThinkingLevel`, `effectiveThinkingLevel`, and `thinkingLevelSource`. Run summaries include the final step's
model version and thinking resolution. Stream events and completion telemetry carry the same structured fields.
For example, a Grok trace can contain:

```text
model: grok-4.7 provider=xai access=subscription requestedThinkingLevel=max effectiveThinkingLevel=xhigh thinkingLevelSource=model
```

`effectiveThinkingLevel` records the level sent to the adapter, not a provider attestation of internal computation.
Gemini may translate that level to a token budget. If a known model has fixed reasoning, the trace says `omitted`;
if no level was requested, the library leaves thinking resolution absent rather than inventing a provider default.
Failed calls retain the resolved request configuration in their per-call metadata when a call was started.

Completion, failure, and an explicit logging-session `flush()` immediately drain pending file deltas. Thought lines in `agent.log` are also batched every five seconds and flushed before other events and at the end of a run. Stream events themselves remain immediate. Only reasoning that the provider sends can be logged; an already-running non-streaming request must finish or be restarted with the updated library to gain live traces.

`image_url` data URLs are redacted in text/metadata logs (`data:...,...`) so base64 payloads are not printed inline.

Native text logs, metadata, console mirrors and custom log sinks redact known credential values of at least eight characters from environment variables with names containing API key, token, password, secret, credential, private key, service account or cookie. Values are read when logging, so credentials loaded after SDK import are covered; JSON-escaped values are covered too. Possible credential prefixes are withheld across streamed thought/response flushes; terminal fragments of at least eight characters are redacted, while harmless shorter tails are released. Ordinary thought/response text remains available. This changes logging only: requests, returned responses/errors, stream events and binary attachments are unchanged. It does not detect arbitrary secrets absent from those environment variables or remove sensitive files already written by earlier versions.
Every canonical upload or provider mirror is also appended to `agent.log` as a `[upload] ...` line with source,
backend, bytes, and latency. Direct `generateText()` / `streamText()` calls inherit the same upload logging when you run
them inside an agent logging session, and their `response.metadata.json` includes an `uploads` summary.

```ts
import path from "node:path";
import { runAgentLoop } from "@ljoukov/llm";

await runAgentLoop({
  provider: "openai",
  access: "subscription",
  model: "gpt-6-luna",
  input: "Do the task",
  filesystemTool: true,
  logging: {
    workspaceDir: path.join(process.cwd(), "logs", "agent"), // optional; defaults to filesystem cwd or process.cwd()
    callLogsDir: "llm_calls", // optional; relative paths resolve from workspaceDir
    mirrorToConsole: false, // useful for CLI UIs that already render stream events
    sink: {
      append: (line) => {
        // Optional extra destination (file, socket, queue, etc.)
      },
      flush: async () => {},
    },
  },
});
```

Set `logging: false` to disable logger output for a run.

If you need exact control over tool definitions, build the filesystem toolset yourself and call `runToolLoop()` directly.

```ts
import {
  createFilesystemToolSetForModel,
  createInMemoryAgentFilesystem,
  runToolLoop,
} from "@ljoukov/llm";

const fs = createInMemoryAgentFilesystem({ "/repo/a.ts": "export const n = 1;\n" });
const tools = createFilesystemToolSetForModel("gpt-6-luna", {
  cwd: "/repo",
  fs,
});

const result = await runToolLoop({
  provider: "openai",
  access: "subscription",
  model: "gpt-6-luna",
  input: "Update n to 2.",
  tools,
});
```

## Agent benchmark (filesystem extraction)

For filesystem extraction/summarization evaluation across Codex, Fireworks, and Gemini models:

```bash
npm run bench:agent
```

Standard full refresh (all tasks, auto-write `LATEST_RESULTS.md`, refresh `traces/latest`, prune old traces):

```bash
npm run bench:agent:latest
```

Estimate-only:

```bash
npm run bench:agent:estimate
```

See `benchmarks/agent/README.md` for options and output format.

## Examples

Interactive CLI chat with mid-run steering, thought streaming, filesystem tools rooted at
the current directory, subagents enabled, and `Esc` interrupt support:

```bash
npm run example:cli-chat -- --model openai:subscription:gpt-6.2-sol --speed fast
```

The CLI's implicit default model uses fast speed. Supplying `--model` without `--speed` preserves that model's provider
default, so selecting a model with standard speed only does not implicitly request fast processing.

## Testing

Unit tests:

```bash
npm run test:unit
```

Standard integration suite:

```bash
npm run test:integration
```

Run only the six Gemini/Claude models added in 10.2 (streams, JSON schemas, and function-tool round trips):

```bash
npm run test:integration:new-models
```

`LLM_INTEGRATION_MODELS` can narrow a matrix to a comma-separated list of canonical `provider:access:model` selections:

```sh
LLM_INTEGRATION_MODELS=openai:subscription:gpt-6-luna,openai:subscription:gpt-6.2-sol LLM_INTEGRATION_SPEEDS=standard,fast,ultrafast npm run test:integration:openai-models
```

`LLM_INTEGRATION_SPEEDS` selects a comma-separated list of processing speeds; the matrix filters unsupported
model/speed combinations. The OpenAI matrix runs selected models and speeds in parallel. To test the Gemini Developer API
when a Vertex service account is configured in `.env.local`, use `GOOGLE_SERVICE_ACCOUNT_JSON= npm run test:integration:new-models`.

Large-file live integration tests are opt-in because they upload multi-megabyte fixtures to real canonical/provider
file stores:

```bash
LLM_INTEGRATION_LARGE_FILES=1 npm run test:integration
```

Those tests generate valid PDFs programmatically so the canonical upload path, signed-URL reuse, and automatic large
attachment offload all exercise real provider APIs. The unit suite also covers direct-call upload logging plus
`runAgentLoop()` upload telemetry/logging for combined-image overflow, and the integration suite includes provider
format coverage for common document and image attachments.

## License

MIT
