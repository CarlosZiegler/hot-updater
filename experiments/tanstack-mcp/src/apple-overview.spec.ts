import { expect, it } from "vitest";

import { appleOverview } from "./apple-overview.ts";

const base = {
  version: "1.2.3",
  expectedBuild: "2",
  activeInternalBuild: "1",
  appleBuild: null,
  uploadAttempts: [{ state: "AWAITING_UPLOAD" }],
  pendingFileCount: 0,
  attachedBuildId: null,
  storeState: "PREPARE_FOR_SUBMISSION",
  groups: [{ name: "private" }],
  appId: "private",
};
it("keeps the active beta separate from a reserved number", () => {
  expect(appleOverview(base)).toMatchObject({
    delivery: "empty",
    activeInternalBuild: "1",
    selection: "none",
  });
  expect(appleOverview({ ...base, pendingFileCount: 1 }).delivery).toBe(
    "pending",
  );
  expect(appleOverview({ ...base, uploadAttempts: [] }).delivery).toBe(
    "missing",
  );
  expect(
    appleOverview({
      ...base,
      uploadAttempts: [...base.uploadAttempts, { state: "COMPLETE" }],
    }).delivery,
  ).toBe("unknown");
});
it("prefers processed builds over leftover attempts without exporting IDs", () => {
  const data = {
    ...base,
    appleBuild: { id: "private", processing: "VALID", expired: false },
    attachedBuildId: "private",
  };
  expect(appleOverview(data)).toMatchObject({
    delivery: "valid",
    selection: "selected",
  });
  expect(JSON.stringify(appleOverview(data))).not.toContain("private");
  expect(
    appleOverview({
      ...data,
      appleBuild: { ...data.appleBuild, expired: true },
    }).delivery,
  ).toBe("expired");
});
