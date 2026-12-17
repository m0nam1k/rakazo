// SPDX-License-Identifier: Apache-2.0
// Independent local-first addition to Rakazo.
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const configPath = fileURLToPath(new URL("../../.env.local-first.local", import.meta.url));
const composePath = fileURLToPath(new URL("./docker-compose.yml", import.meta.url));
const root = fileURLToPath(new URL("../../", import.meta.url));
const secretNames = [
  "POSTGRES_PASSWORD",
  "POSTGRES_APP_PASSWORD",
  "BETTER_AUTH_SECRET",
  "ENCRYPTION_KEY",
  "SANDBOX_SUPERVISOR_TOKEN",
  "SCREEN_PROXY_SECRET",
];

function validateModel(model, endpoint, vision) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(model ?? ""))
    throw new Error("Specify a single local model ID, e.g. qwen3:4b.");
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error("Specify an HTTP(S) local model URL ending in /v1.");
  }
  const host = url.hostname;
  const octets = host.split(".").map(Number);
  const privateIp =
    octets.length === 4 &&
    (octets[0] === 10 ||
      (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
      (octets[0] === 192 && octets[1] === 168));
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !(host === "host.docker.internal" || privateIp) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/v1"
  )
    throw new Error("Use host.docker.internal or a private LAN IPv4 address with /v1, without credentials.");
  if (!["true", "false"].includes(vision))
    throw new Error("LOCAL_MODEL_VISION must be true or false.");
  return url.href;
}

export function createConfig(model = "qwen3:4b", endpoint = "http://host.docker.internal:11434/v1") {
  const values = {
    LOCAL_MODEL: model,
    LOCAL_MODEL_URL: validateModel(model, endpoint, "false"),
    LOCAL_MODEL_VISION: "false",
  };
  for (const name of secretNames) values[name] = randomBytes(32).toString("hex");
  return values;
}

export function localEnvironment(config, host = {}) {
  const known = new Set([...secretNames, "LOCAL_MODEL", "LOCAL_MODEL_URL", "LOCAL_MODEL_VISION"]);
  if (Object.keys(config).some((key) => !known.has(key)))
    throw new Error("Unsupported setting in local-first config; hosted credentials are not accepted.");
  for (const name of secretNames) {
    if (!/^[a-f0-9]{64}$/.test(config[name] ?? ""))
      throw new Error("Missing or invalid generated secret: " + name);
  }
  if (new Set(secretNames.map((name) => config[name])).size !== secretNames.length)
    throw new Error("Generated secrets must be distinct.");
  const model = config.LOCAL_MODEL;
  const endpoint = validateModel(model, config.LOCAL_MODEL_URL, config.LOCAL_MODEL_VISION);
  return {
    // Do not inherit provider keys, proxies, Compose profiles, or Docker host overrides.
    PATH: host.PATH ?? "/usr/local/bin:/usr/bin:/bin",
    HOME: host.HOME ?? "",
    ...Object.fromEntries(secretNames.map((name) => [name, config[name]])),
    NODE_ENV: "production",
    PI_DEFAULT_PROVIDER: "local",
    PI_DEFAULT_MODEL: model,
    PI_DEFAULT_CREDENTIALS: "host",
    RAKAZO_MODEL_PROVIDER_ALLOWLIST: "local",
    RAKAZO_LOCAL_MODELS: model,
    RAKAZO_LOCAL_MODELS_URL: endpoint,
    RAKAZO_LOCAL_VISION_MODELS: config.LOCAL_MODEL_VISION === "true" ? model : "",
    RAKAZO_LOCAL_CONTEXT_WINDOW: "16384",
    RAKAZO_LOCAL_MAX_TOKENS: "2048",
    RAKAZO_LIVE_MODEL_CATALOG: "off",
    RAKAZO_OPENAI_COMPAT_ALLOW_PUBLIC: "0",
    RAKAZO_MAX_PARALLEL_SUBAGENTS: "1",
    SANDBOX_PROVIDER: "docker",
    COMPUTER_SETTINGS_ENABLED: "false",
    SANDBOX_COMPUTER_EGRESS: "auto",
    SECRET_STORE: "encrypted",
    CONTENT_ENCRYPTION: "on",
    SIGNUPS_ENABLED: "false",
    RAKAZO_FIRST_ACCOUNT_SETUP: "true",
    USER_DEVICES_ENABLED: "false",
    BETTER_AUTH_URL: "http://127.0.0.1:5173",
    WEB_ORIGIN: "http://127.0.0.1:5173",
    API_URL: "http://127.0.0.1:3100",
    RAKAZO_WEB_BIND: "127.0.0.1",
    ANALYTICS_PROVIDER: "none",
    WEB_PROVIDER: "keyless-http",
    MEDIA_GENERATION_PROVIDER: "disabled",
    PAID_SERVICES_PROVIDER: "disabled",
    CREDENTIAL_PROXY_PROVIDER: "disabled",
    CLOUD_AGENT_PROVIDER: "none",
    PAYMENT_WALLET_PROVIDER: "none",
    MCP_STDIO_ENABLED: "false",
    PHONE_CALLS_ENABLED: "false",
    MESSAGING_OPEN_SIGNUP: "false",
  };
}

function main([command, ...args]) {
  if (command === "init" && args.length <= 2) {
    const config = createConfig(...args);
    writeFileSync(configPath, Object.entries(config).map(([k, v]) => k + "=" + v).join("\n") + "\n", {
      flag: "wx",
      mode: 0o600,
    });
    console.log("Created private local-first configuration. Existing configuration is never overwritten.");
    return;
  }
  const commands = {
    up: ["up", "-d", "--build"],
    ps: ["ps"],
    stop: ["stop"],
    "setup-link": ["exec", "-T", "api", "node", "dist/cli/first-account-link.js"],
  };
  if (!Object.hasOwn(commands, command) || args.length)
    throw new Error("Usage: node infra/compose/local-first.mjs init [model] [url] | up | ps | stop | setup-link");
  if (process.platform !== "linux") throw new Error("Run this launcher on Linux or WSL.");
  const env = localEnvironment(parseEnv(readFileSync(configPath, "utf8")), process.env);
  const result = spawnSync(
    "docker",
    ["--context", "default", "compose", "--env-file", "/dev/null", "-p", "rakazo-local-first", "-f", composePath, ...commands[command]],
    { cwd: root, env, stdio: "inherit" },
  );
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    // Never print environment contents or the setup link outside its explicit command.
    console.error("Local-first:", error.code === "EEXIST" ? "Configuration already exists." : error.message);
    process.exitCode = 1;
  }
}
