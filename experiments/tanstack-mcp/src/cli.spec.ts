import { spawnSync } from "node:child_process";

import { expect, it } from "vitest";

function cli(...args: string[]) {
  return spawnSync(process.execPath, ["src/cli.ts", ...args], {
    encoding: "utf8",
  });
}

it("lists projects and selects an exact project for one command", () => {
  const projects = cli("projects", "example.json");
  expect(projects.status).toBe(0);
  expect(JSON.parse(projects.stdout).apps).toMatchObject([
    { name: "Atlas" },
    { name: "Compass" },
  ]);
  const builds = cli(
    "builds",
    "example.json",
    "--app",
    "Atlas",
    "--limit",
    "1",
  );
  expect(builds.status).toBe(0);
  expect(JSON.parse(builds.stdout)).toMatchObject({
    app: "Atlas",
    total: 2,
    results: [{ build_number: "19" }],
  });
  const bundles = cli(
    "bundles",
    "example.json",
    "--app",
    "Compass",
    "--channel",
    "beta",
  );
  expect(JSON.parse(bundles.stdout)).toMatchObject({ total: 0 });
});

it.each([
  ["builds", "example.json"],
  ["builds", "example.json", "--app", "Unknown"],
  ["builds", "example.json", "--app", "Atlas", "--limit", "0"],
  ["projects", "private-file.json"],
  ["projects", "example.json", "--channel", "beta"],
  ["deploy", "example.json"],
])("rejects invalid requests without exposing inputs: %j", (...args) => {
  const result = cli(...args);
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).not.toContain("private-file");
});

it("lists recorded submissions for a single project in the terminal", () => {
  const result = cli(
    "submissions",
    "example.json",
    "--app",
    "Atlas",
    "--platform",
    "ios",
  );
  expect(JSON.parse(result.stdout)).toMatchObject({
    total: 1,
    results: [{ submitted_to: "testflight", build_number: "18" }],
  });
});

it("compares selected build IDs on the same platform", () => {
  const result = cli(
    "fingerprints",
    "example.json",
    "--app",
    "Atlas",
    "--from",
    "01900000-0000-7000-8000-00000000b001",
    "--to",
    "01900000-0000-7000-8000-00000000b002",
  );
  expect(JSON.parse(result.stdout)).toMatchObject({ status: "different" });
});

it("summarizes all selected attempts without a list limit", () => {
  const result = cli("insights", "example.json", "--app", "Atlas");
  expect(JSON.parse(result.stdout).cache).toEqual({
    runs: 4,
    storageHits: 1,
    localHits: 1,
    misses: 1,
    skipped: 1,
  });
  expect(
    cli("insights", "example.json", "--app", "Atlas", "--limit", "1").status,
  ).toBe(1);
});

it("reads the stored validation report without ASC", () => {
  expect(
    JSON.parse(cli("metadata", "example.json", "--app", "Atlas").stdout),
  ).toMatchObject({
    validation: { valid: true, filesScanned: 2 },
  });
});

it.each(["--check-urls", "--confirm", "--app"])(
  "refuses extra ASC options (%s)",
  (flag) => {
    expect(cli("metadata-validate", "metadata", flag, "example").status).toBe(
      1,
    );
  },
);

it("exports an overview with local fingerprint groups instead of build identifiers", () => {
  const view = JSON.parse(
    cli("overview", "example.json", "--app", "Atlas").stdout,
  );
  expect(view.source).toBe("Hot Updater");
  expect(view.rows.map((r: { fingerprint: string }) => r.fingerprint)).toEqual([
    "group-1",
    "group-2",
  ]);
  expect(JSON.stringify(view)).not.toContain("01900000");
  expect(JSON.stringify(view)).not.toContain("aaaaaaa");
});
