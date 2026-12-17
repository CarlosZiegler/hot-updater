import { expect, it } from "vitest";

import { readOverviewSnapshot } from "./overview-snapshot.server";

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
  expect(data.rows.map((r) => r.created)).toEqual([2, 1]);
  expect(data.rows[1]?.submitted).toBeNull();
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
  expect(read([]).rows).toEqual([]);
});
