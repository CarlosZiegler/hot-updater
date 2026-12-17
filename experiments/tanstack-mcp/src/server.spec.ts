import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterAll, beforeAll, expect, it } from "vitest";

import { createSnapshotServer } from "./server.ts";
import { openSnapshot } from "./snapshot.ts";

const data = JSON.parse(readFileSync("example.json", "utf8"));
const client = new Client({ name: "test-client", version: "0.1.0" });
const temp = mkdtempSync(join(tmpdir(), "mcp-snapshot-"));

beforeAll(async () => {
  const file = join(temp, "snapshot.json");
  const input = structuredClone(data);
  input.apps[0].nativeBuilds[1].artifact_storage_uri =
    "storage://private/example";
  input.apps[0].metadataValidation.issues = [
    { file: "private-metadata.json", message: "sensitive feedback" },
  ];
  writeFileSync(file, JSON.stringify(input));
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["src/index.ts", file],
    }),
  );
});

afterAll(async () => {
  try {
    await client.close();
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

it("offers only read-only tools over stdio", async () => {
  const { tools } = await client.listTools();
  expect(tools.map((tool) => tool.name).sort()).toEqual([
    "compare_fingerprints",
    "get_insights",
    "get_metadata_validation",
    "list_apps",
    "list_bundles",
    "list_native_builds",
    "list_submissions",
  ]);
  for (const tool of tools) expect(tool.annotations?.readOnlyHint).toBe(true);
  const response = await client.callTool({ name: "list_apps", arguments: {} });
  expect(response.structuredContent).toEqual({
    asOf: data.asOf,
    apps: [
      { name: "Atlas", nativeBuilds: 2, bundles: 0 },
      { name: "Compass", nativeBuilds: 0, bundles: 1 },
    ],
  });
});

it("filters by channel, sorts before limiting and drops storage locations", async () => {
  const response = await client.callTool({
    name: "list_native_builds",
    arguments: { app: "Atlas", channel: "beta", limit: 1 },
  });
  expect(response.structuredContent).toMatchObject({
    total: 2,
    results: [{ channel: "beta", build_number: "19", submitted_to: null }],
  });
  expect(JSON.stringify(response)).not.toContain("storage://private");
});

it("keeps OTA releases separate across projects and platforms", async () => {
  for (const [app, platform, total] of [
    ["Atlas", "android", 0],
    ["Compass", "ios", 0],
    ["Compass", "android", 1],
  ]) {
    const response = await client.callTool({
      name: "list_bundles",
      arguments: { app, platform },
    });
    expect(response.structuredContent).toMatchObject({ app, total });
  }
});

it.each([
  { app: "Unknown" },
  { app: "Atlas", limit: 51 },
  { app: "Atlas", path: "other.json" },
])("rejects unsupported filters %o", async (args) => {
  const response = await client.callTool({
    name: "list_native_builds",
    arguments: args,
  });
  expect(response.isError).toBe(true);
});

it("rejects duplicate app names instead of aggregating records", () => {
  expect(() =>
    createSnapshotServer({ ...data, apps: [...data.apps, data.apps[0]] }),
  ).toThrow("Duplicate app name");
});

it("lets the host restrict the MCP session to one project", async () => {
  const scoped = new Client({ name: "scoped-client", version: "0.1.0" });
  try {
    await scoped.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ["src/index.ts", "example.json", "Compass"],
      }),
    );
    const response = await scoped.callTool({
      name: "list_apps",
      arguments: {},
    });
    expect(response.structuredContent).toMatchObject({
      apps: [{ name: "Compass" }],
    });
    const denied = await scoped.callTool({
      name: "list_native_builds",
      arguments: { app: "Atlas" },
    });
    expect(denied.isError).toBe(true);
    expect(JSON.stringify(denied)).not.toContain("testflight");
  } finally {
    await scoped.close();
  }
});

it("reports only builds with recorded submissions", async () => {
  const response = await client.callTool({
    name: "list_submissions",
    arguments: { app: "Atlas", limit: 1 },
  });
  expect(response.structuredContent).toMatchObject({
    total: 1,
    results: [
      {
        build_number: "18",
        submitted_version: "1.0.0 (18)",
        submitted_to: "testflight",
      },
    ],
  });
});

it("orders by recorded submission time and keeps unknown times last", () => {
  const input = structuredClone(data);
  const latestBuild = input.apps[0].nativeBuilds[1];
  latestBuild.submitted_to = "testflight";
  for (const submittedAt of [null, 1772323200000]) {
    latestBuild.submitted_at_ms = submittedAt;
    expect(
      openSnapshot(input).select("submissions", { app: "Atlas", limit: 1 }),
    ).toMatchObject({
      total: 2,
      results: [{ build_number: "18" }],
    });
  }
});

const comparison = {
  app: "Atlas",
  from: data.apps[0].nativeBuilds[0].id,
  to: data.apps[0].nativeBuilds[1].id,
};

it("compares fingerprints only within a named project", async () => {
  const request = { name: "compare_fingerprints", arguments: comparison };
  expect((await client.callTool(request)).structuredContent).toEqual({
    ...comparison,
    asOf: data.asOf,
    platform: "ios",
    status: "different",
    sameChannel: true,
  });
  const denied = await client.callTool({
    ...request,
    arguments: { ...comparison, app: "Compass" },
  });
  expect(denied.isError).toBe(true);
});

it("distinguishes missing fingerprints from equal hashes and separate channels", () => {
  const input = structuredClone(data);
  const [before, after] = input.apps[0].nativeBuilds;
  before.channel_id = input.apps[1].bundles[0].channel_id;
  before.fingerprint_hash = after.fingerprint_hash;
  expect(openSnapshot(input).compare(comparison)).toMatchObject({
    status: "same",
    sameChannel: false,
  });
  delete before.fingerprint_hash;
  after.fingerprint_hash = null;
  expect(openSnapshot(input).compare(comparison).status).toBe("unknown");
});

it("refuses ambiguous or cross-platform comparisons", () => {
  const input = structuredClone(data);
  const entries = input.apps[0].nativeBuilds;
  entries[0].platform = "android";
  expect(() => openSnapshot(input).compare(comparison)).toThrow(
    "same platform",
  );
  entries.push(entries[0]);
  expect(() => openSnapshot(input).compare(comparison)).toThrow(
    "one matching build",
  );
});

it("reports cache activity per run, excluding other channels", async () => {
  const request = {
    name: "get_insights",
    arguments: { app: "Atlas", channel: "beta" },
  };
  const response = await client.callTool(request);
  expect(response.structuredContent).toMatchObject({
    cache: { runs: 3, storageHits: 1, localHits: 1, misses: 1, skipped: 0 },
    ota: { releases: 0 },
  });
  const result = await client.callTool({
    ...request,
    arguments: { app: "Compass", platform: "android" },
  });
  expect(result.structuredContent).toMatchObject({
    cache: null,
    ota: { releases: 1, enabled: 1, disabled: 0, partialRollouts: 1 },
  });
});

it("counts disabled and zero or full rollouts separately from partial rollouts", () => {
  const input = structuredClone(data);
  const items = input.apps[1].bundles;
  items.push(
    { ...items[0], enabled: false },
    { ...items[0], rollout_cohort_count: 0 },
    { ...items[0], rollout_cohort_count: 1000 },
  );
  expect(openSnapshot(input).insights({ app: "Compass" }).ota).toEqual({
    releases: 4,
    enabled: 3,
    disabled: 1,
    partialRollouts: 1,
  });
  expect(
    openSnapshot(input).insights({ app: "Compass", platform: "ios" }).ota
      .releases,
  ).toBe(0);
});

it("does not print file paths, cache keys or reasons", () => {
  const input = structuredClone(data);
  input.apps[0].buildRuns.push({
    build: { platform: "ios", channel: "beta", artifactPath: "private.ipa" },
    cache: { hit: null, key: "private-build-key", uncacheable: "private-path" },
  });
  const insights = openSnapshot(input).insights({ app: "Atlas" });
  expect(insights.cache?.skipped).toBe(2);
  expect(JSON.stringify(insights)).not.toContain("private");
});

it("reports only saved metadata counts and rejects file arguments", async () => {
  const name = "get_metadata_validation";
  const result = await client.callTool({ name, arguments: { app: "Atlas" } });
  expect(result.structuredContent).toEqual({
    app: "Atlas",
    asOf: data.asOf,
    validation: data.apps[0].metadataValidation,
  });
  expect(JSON.stringify(result)).not.toContain("private-metadata");
  const other = await client.callTool({ name, arguments: { app: "Compass" } });
  expect(other.structuredContent).toMatchObject({ validation: null });
  const denied = await client.callTool({
    name,
    arguments: { app: "Atlas", dir: "metadata" },
  });
  expect(denied.isError).toBe(true);
});

it("rejects contradictory validation summaries", () => {
  const input = structuredClone(data);
  input.apps[0].metadataValidation.errorCount = 1;
  expect(() => openSnapshot(input)).toThrow();
});
