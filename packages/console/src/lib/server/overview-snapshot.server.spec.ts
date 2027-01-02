import { expect, it } from "vitest";

import {
  loadAppleRelease,
  readAppleRelease,
  readOverviewSnapshot,
} from "./overview-snapshot.server";

const row = {
  version: "1.0 (1)",
  platform: "ios",
  artifact: "IPA",
  channel: "store",
  created: 1,
};
const read = (rows: unknown[]) =>
  readOverviewSnapshot(JSON.stringify({ asOf: 10, source: "EAS", rows }));
it("sorts imported builds and drops private fields and unverified submissions", () => {
  const data = read([
    { ...row, url: "private", submitted: "testflight" },
    { ...row, created: 2 },
  ]);
  expect(data.builds.map((build) => build.createdAtMs)).toEqual([2, 1]);
  expect(data.builds[1]?.submittedTo).toBeNull();
  expect(JSON.stringify(data)).not.toContain("private");
});
it("refuses oversized or inconsistent snapshots", () => {
  for (const bad of [
    { version: "https://example.com" },
    { artifact: "APK" },
    { created: 11 },
  ])
    expect(() => read([{ ...row, ...bad }])).toThrow();
  expect(() => read(Array(101).fill(row))).toThrow();
  expect(read([]).builds).toEqual([]);
});

it("only returns release summary fields and rejects unsafe values", () => {
  const apple = {
    checkedAt: 10,
    version: "1.2.3",
    build: "2",
    delivery: "empty",
    activeInternalBuild: "1",
    storeState: "PREPARE_FOR_SUBMISSION",
    selection: "none",
  };
  expect(
    readAppleRelease(
      JSON.stringify({
        app: "Demo",
        apple: { ...apple, tester: "private" },
        rows: ["private"],
      }),
    ),
  ).toEqual({ ...apple, app: "Demo" });
  for (const invalid of [
    "{",
    "null",
    JSON.stringify({ apple }),
    JSON.stringify({ app: "demo@example.com", apple }),
    JSON.stringify({ app: "Demo", apple: { ...apple, version: "bad" } }),
  ])
    expect(readAppleRelease(invalid)).toBeNull();
  const parse = (fields: object) =>
    readOverviewSnapshot(
      JSON.stringify({
        source: "Hot Updater",
        rows: [],
        asOf: 9,
        apple: { ...apple, ...fields },
      }),
    );
  expect(parse({ tester: "private", uploadId: "private" }).apple).toEqual(
    apple,
  );
  for (const fields of [
    { delivery: "uploaded" },
    { activeInternalBuild: "private" },
    { storeState: "address@example.com" },
    { version: "url" },
    { checkedAt: -1 },
  ])
    expect(() => parse(fields)).toThrow();
  expect(read([]).apple).toBeNull();
});

it("refreshes the projection and keeps build history available during outages", async () => {
  let checkedAt = 1;
  const source = async () =>
    JSON.stringify({
      app: "Demo",
      apple: {
        checkedAt,
        build: "3",
        version: "1.0",
        delivery: "valid",
        activeInternalBuild: "3",
        storeState: null,
        selection: "unknown",
        tester: "private",
      },
    });
  expect((await loadAppleRelease(source))?.checkedAt).toBe(1);
  checkedAt++;
  expect((await loadAppleRelease(source))?.checkedAt).toBe(2);
  expect(
    await loadAppleRelease(async () => {
      throw new Error("Offline");
    }),
  ).toBeNull();
  expect(await loadAppleRelease(async () => null)).toBeNull();
  expect(await loadAppleRelease(await source())).toEqual(
    await loadAppleRelease(source),
  );
});
