import { expect, it } from "vitest";

import {
  latestTarget,
  projectionSql,
  publishProjection,
} from "./apple-sync.ts";
it("tracks newer builds, versions and pending transfers without editing the build plan", () => {
  const build = {
    version: "1.2",
    build: "3",
    uploaded: "2026-01-03T00:00:00Z",
  };
  const next = { version: "1.3", build: "1", created: "2026-01-04T00:00:00Z" };
  const past = { version: "1.2", build: "2", created: "2026-01-01T00:00:00Z" };
  expect(latestTarget([build], [past])).toEqual({
    version: "1.2",
    buildNumber: "3",
  });
  expect(latestTarget([build], [past, next])).toEqual({
    version: "1.3",
    buildNumber: "1",
  });
  expect(latestTarget([], [next])).toEqual({
    version: "1.3",
    buildNumber: "1",
  });
  expect(() => latestTarget([], [])).toThrow();
});
it("publishes only the summary and rejects unexpected identifiers", () => {
  const input = {
    version: "1.0",
    expectedBuild: "2",
    activeInternalBuild: "1",
    appleBuild: null,
    uploadAttempts: [],
    storeState: null,
    groups: ["private"],
    email: "private",
  };
  const sql = projectionSql("demo", "Demo", input);
  expect(sql).not.toContain("private");
  expect(sql).toContain("excluded.checked_at>apple_release.checked_at");
  expect(() => projectionSql("demo'", "Demo", input)).toThrow();
  expect(() => projectionSql("demo", "user@example.com", input)).toThrow();
});

it("retries the same projection after a lost response and bounds failures", async () => {
  const calls: string[] = [];
  const wait = async () => {};
  await publishProjection(
    "same",
    (sql) => {
      calls.push(sql);
      return {
        status: 0,
        stdout: calls.length === 1 ? "invalid" : '[{"success":true}]',
      };
    },
    wait,
  );
  expect(calls).toEqual(["same", "same"]);
  await expect(
    publishProjection(
      "private",
      () => {
        calls.push("retry");
        throw new Error("private");
      },
      wait,
    ),
  ).rejects.toThrow(/^Publish failed after three attempts\.$/);
  expect(calls).toHaveLength(5);
});
