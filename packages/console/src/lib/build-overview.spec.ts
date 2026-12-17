import { expect, it } from "vitest";

import { buildActivity, type OverviewBuild } from "./build-overview";
const now = Date.parse("2026-03-10T12:00Z");
const row: OverviewBuild = {
  id: "a",
  created: Date.parse("2026-03-04T00:00Z"),
  submittedAt: now,
  submitted: "testflight",
  version: "1.0",
  channel: "beta",
  bytes: 100,
  platform: "ios",
  artifact: "IPA",
  fingerprint: null,
  key: null,
};

it("counts a late submission independently from its build date, with zeroes for quiet days", () => {
  const result = buildActivity(
    [row, { ...row, created: row.created - 1, id: "b" }],
    7,
    now,
    "all",
  );
  expect(result.daily.map((d) => d.builds)).toEqual([1, 0, 0, 0, 0, 0, 0]);
  expect(result.daily.map((d) => d.submissions)).toEqual([0, 0, 0, 0, 0, 0, 2]);
  expect(result.submissions.length).toBe(2);
  expect(result.daily[0]?.date.toISOString()).toBe("2026-03-04T00:00:00.000Z");
});
it("never guesses a submission time or counts events in the future or on another platform", () => {
  const result = buildActivity(
    [
      { ...row, submittedAt: null },
      { ...row, platform: "android" },
      { ...row, created: now + 1, submittedAt: now + 1 },
    ],
    14,
    now,
    "ios",
  );
  expect(result.builds).toHaveLength(1);
  expect(result.submissions).toEqual([]);
});
