// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { test } from "node:test";
import { createConfig, localEnvironment } from "./local-first.mjs";

test("local model and closed signup defaults, cloud credentials not inherited", () => {
  const env = localEnvironment(createConfig(), {
    PATH: "/bin",
    HOME: "/home/test",
    STRIPE_SECRET_KEY: "not-a-real-key",
    MODEL_CREDIT_OFFERINGS: "not-a-real-offering",
    OPENAI_API_KEY: "not-a-real-key",
    COMPOSE_PROFILES: "tailscale",
    DOCKER_HOST: "tcp://example.test:2375",
    HTTP_PROXY: "http://example.test",
    SENTRY_DSN: "https://example.test",
  });
  assert.equal(env.PI_DEFAULT_PROVIDER, "local");
  assert.equal(env.PI_DEFAULT_MODEL, "qwen3:4b");
  assert.equal(env.RAKAZO_MODEL_PROVIDER_ALLOWLIST, "local");
  assert.equal(env.RAKAZO_WEB_BIND, "127.0.0.1");
  assert.equal(env.SIGNUPS_ENABLED, "false");
  assert.equal(env.SANDBOX_PROVIDER, "docker");
  for (const key of ["STRIPE_SECRET_KEY", "MODEL_CREDIT_OFFERINGS", "OPENAI_API_KEY", "COMPOSE_PROFILES", "DOCKER_HOST", "HTTP_PROXY", "SENTRY_DSN"])
    assert.equal(env[key], undefined);
});

test("rejects public endpoints, credential URLs, and malformed model IDs", () => {
  for (const url of ["https://api.example.test/v1", "http://8.8.8.8/v1", "http://172.32.0.1/v1", "http://user:pass@192.168.1.1/v1", "http://host.docker.internal/v1?key=test", "http://host.docker.internal/v2"])
    assert.throws(() => createConfig("qwen3:4b", url));
  assert.throws(() => createConfig("qwen3:4b,cloud:model"));
  assert.doesNotThrow(() => createConfig("llama3.1:8b", "http://192.168.1.10:11434/v1"));
});

test("rejects unexpected configuration and invalid or reused secrets", () => {
  const config = createConfig();
  assert.throws(() => localEnvironment({ ...config, STRIPE_SECRET_KEY: "test" }));
  assert.throws(() => localEnvironment({ ...config, ENCRYPTION_KEY: "weak" }));
  assert.throws(() => localEnvironment({ ...config, ENCRYPTION_KEY: config.BETTER_AUTH_SECRET }));
  assert.throws(() => localEnvironment({ ...config, LOCAL_MODEL_VISION: "maybe" }));
  assert.equal(localEnvironment({ ...config, LOCAL_MODEL_VISION: "true" }).RAKAZO_LOCAL_VISION_MODELS, config.LOCAL_MODEL);
});
