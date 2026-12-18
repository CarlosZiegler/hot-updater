import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import type { AppleRelease } from "@/lib/apple-release";

import { AppleReleaseStatus } from "./AppleReleaseStatus";

const release: AppleRelease = {
  version: "1.0",
  checkedAt: Date.now(),
  delivery: "empty",
  selection: "none",
  activeInternalBuild: "1",
  build: "2",
  storeState: "PREPARE_FOR_SUBMISSION",
};
afterEach(cleanup);
it("keeps the previous beta visible while the next file is missing", () => {
  render(<AppleReleaseStatus release={release} />);
  expect(screen.getByText("Build 1")).toBeTruthy();
  expect(screen.getByText("Waiting for file")).toBeTruthy();
  expect(screen.getByText("No build selected")).toBeTruthy();
  expect(screen.getByText(/no files/)).toBeTruthy();
});
it("distinguishes a processed build from internal availability", () => {
  const { rerender } = render(
    <AppleReleaseStatus release={{ ...release, delivery: "valid" }} />,
  );
  expect(screen.getByText(/Check internal testing/)).toBeTruthy();
  rerender(
    <AppleReleaseStatus
      release={{ ...release, delivery: "valid", activeInternalBuild: "2" }}
    />,
  );
  expect(screen.getByText(/Select a build/)).toBeTruthy();
  expect(screen.getByText("Draft")).toBeTruthy();
});

it("names the app above a shared build registry", () => {
  render(<AppleReleaseStatus release={{ ...release, app: "Demo" }} />);
  expect(screen.getByText("Demo · iOS 1.0")).toBeTruthy();
});

it("keeps the previous facts but withholds advice on an outdated snapshot", () => {
  render(
    <AppleReleaseStatus
      release={{ ...release, checkedAt: Date.now() - 31 * 60000 }}
    />,
  );
  expect(screen.getByRole("alert").textContent).toContain("30 minutes");
  expect(screen.queryByText(/no files/)).toBeNull();
  expect(screen.getByText("Build 1")).toBeTruthy();
});
