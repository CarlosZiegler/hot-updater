import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { OverviewBuild } from "@/lib/build-overview";

import { BuildComparison } from "./BuildComparison";
vi.mock("@/components/HashValueDisplay", () => ({
  HashValueDisplay: ({ value }: { value: string }) => <span>{value}</span>,
}));
const build: OverviewBuild = {
  id: "a",
  created: 0,
  submittedAt: null,
  submitted: null,
  version: "2.0",
  channel: "beta",
  bytes: 100,
  platform: "ios",
  artifact: "IPA",
  fingerprint: "one",
  key: null,
};
afterEach(cleanup);
it("requires two different builds on one platform", () => {
  render(
    <BuildComparison
      rows={[build, { ...build, id: "b", platform: "android" }]}
    />,
  );
  expect(screen.getByText(/at least two builds/)).toBeTruthy();
});
it("distinguishes missing keys from matching keys", () => {
  render(
    <BuildComparison rows={[build, { ...build, id: "b", version: "1.0" }]} />,
  );
  expect(screen.getByText("Build key · Unknown")).toBeTruthy();
  expect(screen.getByText("Fingerprint · Match")).toBeTruthy();
});
