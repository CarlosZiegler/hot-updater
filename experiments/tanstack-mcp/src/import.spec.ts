import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { expect, it } from "vitest";

import { importSnapshot } from "./import.ts";
import { openSnapshot } from "./snapshot.ts";

const { asOf, apps } = JSON.parse(readFileSync("example.json", "utf8"));
const args = { app: "Sample", "as-of": asOf };
const nativeBuild = {
  ...apps[0].nativeBuilds[0],
  artifact_storage_uri: "private://storage",
};
const attempt = {
  nativeBuild,
  build: { platform: "ios", channel: "beta", artifactPath: "private.ipa" },
  cache: {
    hit: null,
    key: "private-key",
    changed: ["private.ts"],
    uncacheable: "private-path",
  },
  devices: ["private-id"],
  downloadUrl: "https://private.example/download",
};

it("imports CLI captures in order, preserving only allowlisted fields", () => {
  const result = importSnapshot(args, [
    { ...attempt, nativeBuild: { ...nativeBuild, submitted_to: null } },
    attempt,
    { nativeBuild: null },
    [{ ...apps[1].bundles[0], message: "private-notes" }],
    { ...apps[0].metadataValidation, issues: ["private message"] },
  ]);
  expect(JSON.stringify(result)).not.toContain("private");
  const snapshot = openSnapshot(result);
  expect(snapshot.listApps().apps).toEqual([
    { name: "Sample", nativeBuilds: 1, bundles: 1 },
  ]);
  expect(
    snapshot.select("submissions", { app: "Sample", channel: "beta" }),
  ).toMatchObject({
    total: 1,
    results: [{ submitted_to: "testflight" }],
  });
  expect(snapshot.insights({ app: "Sample" })).toMatchObject({
    cache: { runs: 2, skipped: 2 },
    ota: { releases: 1 },
  });
  expect(snapshot.metadata({ app: "Sample" }).validation?.valid).toBe(true);
});

it("imports one capture over stdin and emits a valid scoped snapshot", () => {
  const result = spawnSync(
    process.execPath,
    ["src/cli.ts", "import", "--app", "Sample", "--as-of", asOf, "-"],
    {
      input: JSON.stringify(attempt),
      encoding: "utf8",
    },
  );
  expect(result.status).toBe(0);
  expect(result.stdout + result.stderr).not.toContain("private");
  expect(openSnapshot(JSON.parse(result.stdout)).listApps().apps[0].name).toBe(
    "Sample",
  );
});

it("rejects malformed or unknown captures before emitting any records", () => {
  const result = spawnSync(
    process.execPath,
    ["src/cli.ts", "import", "--app", "Sample", "--as-of", asOf, "-"],
    {
      input: JSON.stringify({ downloadUrl: "private" }),
      encoding: "utf8",
    },
  );
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).not.toContain("private");
  expect(() =>
    importSnapshot(args, [attempt, { nativeBuild: { id: "invalid" } }]),
  ).toThrow();
  expect(() => importSnapshot({ app: "Sample" }, [attempt])).toThrow();
});

it("rejects links or paths passed as version metadata", () => {
  for (const field of [
    "submitted_version",
    "submitted_to",
    "native_app_version",
    "build_number",
  ]) {
    expect(() =>
      importSnapshot(args, [
        {
          nativeBuild: {
            ...nativeBuild,
            [field]: "https://private.example/download",
          },
        },
      ]),
    ).toThrow();
  }
});
