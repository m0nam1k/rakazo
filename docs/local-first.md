# Independent local-first edition (initial development)

This is an experimental addition to Rakazo by its upstream maintainer and contributors
([upstream](https://github.com/elie222/rakazo)). The upstream Apache-2.0 LICENSE
and NOTICE remain unchanged, including third-party notices. This fork is not an
official Rakazo service. New local-first files are Apache-2.0 licensed.

## Run on your own Linux PC

Requirements: a dedicated fresh source checkout, Node.js 24, Docker Engine
with Compose v2 (the local default Docker context), and an operator-controlled
OpenAI-compatible model server such as Ollama. On Windows, try WSL2 with
Docker integration; this combination has not yet been tested. The Docker
daemon must be running locally, not pointing to a cloud host.

For a small GPU start with a quantized tool-capable 4B model. For example, on
an already installed Ollama server, run `ollama pull qwen3:4b`. This is a
download, not a hosted API subscription. Check that the selected model is
actually served locally and that you accept its license. Avoid cloud model
aliases and forwarding proxies.

Make the inference endpoint reachable from both the API and worker containers.
The launcher defaults to `http://host.docker.internal:11434/v1`. Docker Desktop
usually provides this host; Linux Compose adds a host-gateway alias. A server
bound solely to host loopback may be unreachable on native Linux. Do not bind
an unauthenticated inference server to the public internet; restrict its
listener/firewall to the required local Docker bridge or trusted network.
Alternatively, supply a private LAN IPv4 URL you control.

From the fork checkout:

```sh
node infra/compose/local-first.mjs init qwen3:4b
node infra/compose/local-first.mjs up
node infra/compose/local-first.mjs ps
node infra/compose/local-first.mjs setup-link
```

Open the privately printed setup link in your browser and create your first
account. See [account setup](self-host-accounts.md#first-account-setup-link).
The app is on http://127.0.0.1:5173. To stop it without deleting state:

```sh
node infra/compose/local-first.mjs stop
```

The launcher creates `.env.local-first.local` once with independent generated
secrets, mode 0600. It refuses to overwrite an existing configuration.
Never commit it. Back it up encrypted alongside the database and data
directory; changing encryption keys without a migration can lose access to
data. Docker Desktop filesystems can have different permission behavior.

Edit only the model settings in that file to change models. Set
`LOCAL_MODEL_VISION=true` only if the selected endpoint actually accepts
images; otherwise screenshot-based agent tools are unavailable. Restart with
`up` after changing the settings. The initial limits are 16,384 context and
2,048 output tokens; these are not hardware guarantees. Larger or complex
agent runs can exceed the model's capabilities.

This uses the existing **source-build** Compose stack, not official Rakazo
hosted app images or an updater. It builds from the checkout with PostgreSQL,
API, worker, supervisor, computer, and web services. Builds download dependencies
and base images and may take substantial disk space and time. The upstream
source stack binds its persistent `data/` directory in the checkout, so use a
fresh dedicated checkout and do not run it alongside another Rakazo stack
sharing that directory or ports 3100/5173. No volume deletion is performed.

## Audit and decisions

Initial source review: upstream main at
`17e3cf5bd71615dcb80fe5f40b8413013fa6e0b2`. This is targeted, not a complete
security or licensing review.

| Area | Finding and local-first decision |
| --- | --- |
| Billing | `docs/self-host-billing.md` and `apps/api/src/app.ts`: Stripe is opt-in. The launcher supplies neither Stripe credentials nor model-credit offerings. No changes to Stripe, credit accounting, refunds, webhooks or purchase gates. |
| Entitlements | `packages/adapters/src/models/model-provider-allowlist.ts` controls provider connection, runs and imports. Use `local` only; no fabricated credits or subscriptions. Hosted-only plans/managed feature capabilities do not become local services. |
| Local inference | `packages/adapters/src/models/deployment-model.ts` and `packages/adapters/src/runtime/pi/models/pi-local-provider.ts`: local provider uses the configured OpenAI-compatible endpoint. The launcher sets the default and host credentials, requires a private endpoint, and disables live catalog probing. It does not change model code. |
| Storage | Source Compose uses PostgreSQL, separate migration/runtime roles, encrypted content and local files. No object-storage or external key-store credentials are supplied. Keyword memory works without embeddings; optional semantic search is not enabled. |
| Computers | Source Compose builds the computer and supervisor locally; supervisor has Docker socket access. Cloud sandbox credentials and user-device command execution are excluded. Computer egress is upstream `auto`, not guaranteed restricted. |
| Integrations | Paid media, paid-services, cloud agents, payment wallet and credential proxy are disabled. No Composio, Pipedream, email, messaging, meeting or telephony keys are inherited. Built-in keyless web search still sends queries to DuckDuckGo; remote MCP and user-configured integrations can use external services. |
| Telemetry | Live model catalog disabled, analytics provider none; no Sentry, Axiom or OTEL credentials/endpoints are inherited. This is not a comprehensive outbound network audit. |
| Docker and release | Source Dockerfile uses pinned Node bases, pnpm frozen installs, and runtime dependencies. Compose also uses PostgreSQL 18 and other upstream images. Source build is independent of Rakazo app-image releases; initial dependencies still require downloads. No publish or deploy workflow was enabled. |

The launcher deliberately accepts only a small private configuration and
constructs a clean Compose environment. Host cloud credentials, proxy variables,
other Compose profiles and Docker host overrides are not inherited. Authenticated
model servers are outside this first version; the launcher accepts one keyless
endpoint. Operators are responsible for ensuring the chosen private model
server does not forward prompts to a paid upstream. A private IP or hostname
is not itself proof of local computation.

## Remaining limitations and safety

- No Docker daemon or model server was available in the development environment.
  The source build, database migrations, setup flow, end-to-end chat and computer
  execution still need integration testing on an actual local Docker host.
- This is not air-gapped: initial builds/downloads, web search, integrations,
  links, model endpoints, and bot browser/terminal tools can reach the network.
  Review [SECURITY.md](../SECURITY.md) and
  [restricted computer egress](self-host-docker-computers.md#restricted-computer-egress).
  On a supported native Linux host, install and verify upstream egress rules;
  `auto` can otherwise permit open egress. Run only on a trusted machine.
- Do not expose ports or the Docker socket publicly; the supervisor's socket
  mount has elevated host privileges. Local Docker computers and shared spaces
  are not hardened isolation for untrusted tenants. This release is for
  single-operator development.
- The allowlist governs model selection; it is not a network firewall. Existing
  database settings and user-connected integrations may still call outside
  providers. Use a fresh database and review connected apps, bot permissions
  and approval rules. Keep purchase approvals and spending limits enabled.
- Voice, remote app connections, email delivery, larger models, and some media
  or hosted computer capabilities need further implementation or operator-owned
  services. No cloud API service is made free by this launcher.
- Electricity, storage, network usage, and actual third-party services can
  cost money. No paid API key, deployment or service subscription is needed
  by this initial local profile.

## Verification

Run the deterministic, dependency-free launcher tests:

```sh
node --test infra/compose/local-first.test.mjs
node --check infra/compose/local-first.mjs
```

Next integration gate: build with local Docker, confirm the first-account
setup link, send a chat and inspect the local inference logs; verify billing
is absent, cloud providers cannot be selected, bot tools operate locally,
the host ports listen only on loopback, and data survives a restart. Review
outbound traffic and validate local computer isolation before wider use.
