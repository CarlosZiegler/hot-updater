import { expect, it } from "vitest";

import { importEas } from "./eas.ts";
import { openSnapshot } from "./snapshot.ts";
const options = { app: "Demo", "as-of": "2026-03-05T00:00:00Z" };
const build = {
  id: crypto.randomUUID(),
  app: { id: crypto.randomUUID() },
  platform: "IOS",
  status: "FINISHED",
  distribution: "STORE",
  createdAt: "2026-03-04T00:00:00Z",
  appVersion: "1.0",
  appBuildVersion: "12",
  updateChannel: { name: "production" },
  artifacts: {
    applicationArchiveUrl: "https://example.com/private.ipa?private=yes",
  },
  initiatingActor: { name: "private" },
};
it("keeps build history separate from store submission and strips EAS links", () => {
  const data = importEas(options, [build]);
  expect(JSON.stringify(data)).not.toContain("private");
  const view = openSnapshot(data);
  expect(view.listApps().apps[0]).toMatchObject({
    source: "EAS",
    nativeBuilds: 1,
  });
  expect(view.select("submissions", { app: "Demo" }).total).toBe(0);
  expect(view.select("nativeBuilds", { app: "Demo" }).results[0]).toMatchObject(
    { channel: "production", artifact_kind: "ipa" },
  );
});
it("handles an empty project without inventing releases", () => {
  expect(
    openSnapshot(importEas(options, [])).listApps().apps[0]?.nativeBuilds,
  ).toBe(0);
});
it("refuses mixed projects, repeated IDs and unsupported records", () => {
  for (const change of [
    { app: { id: crypto.randomUUID() } },
    { platform: "ANDROID" },
    { distribution: "INTERNAL" },
    { status: "CANCELED" },
  ])
    expect(() =>
      importEas(options, [
        build,
        { ...build, id: crypto.randomUUID(), ...change },
      ]),
    ).toThrow();
  expect(() => importEas(options, [build, build])).toThrow();
});
