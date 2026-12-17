import { expect, it, vi } from "vitest";

import { checkRelease, dispatch, selectProject } from "./apple-host.ts";
import { assertUnused, parseApple, queryApple } from "./apple.ts";

const app = "Demo";
const version = "1.2.3";
const release = {
  version,
  buildNumber: "2",
  appId: "12345",
  bundleIdentifier: "com.example.demo",
};
const config = {
  name: app,
  appId: release.appId,
  bundleIdentifier: release.bundleIdentifier,
  root: "/demo",
  script: "release",
  workflow: {
    repository: "example/demo",
    file: "ios.yml",
    branch: "release",
    revision: "a".repeat(40),
  },
};
const parse = (...args: string[]) => parseApple([...args, "--app", app]);
const group = crypto.randomUUID();
const build = crypto.randomUUID();
const builds = {
  data: [
    {
      type: "builds",
      id: build,
      attributes: {
        version: "1",
        processingState: "VALID",
        expired: false,
        iconAssetToken: "private",
      },
      relationships: {
        preReleaseVersion: { data: { id: "v" } },
        buildBetaDetail: { data: { id: "b" } },
      },
    },
  ],
  included: [
    { type: "preReleaseVersions", id: "v", attributes: { version } },
    {
      type: "buildBetaDetails",
      id: "b",
      attributes: { internalBuildState: "IN_BETA_TESTING" },
    },
  ],
};
function fixture(args: string[]) {
  if (args[1] === "uploads") return { data: [] };
  if (args[0] === "versions")
    return {
      data: [
        {
          id: "s",
          type: "appStoreVersions",
          attributes: {
            versionString: version,
            appStoreState: "PREPARE_FOR_SUBMISSION",
          },
          relationships: { build: { data: null } },
        },
      ],
    };
  if (args[0] === "review") return { data: [] };
  if (args[0] === "testflight")
    return {
      data: [
        {
          type: "betaGroups",
          id: group,
          attributes: {
            name: "QA",
            isInternalGroup: true,
            hasAccessToAllBuilds: false,
            publicLink: "private",
          },
        },
      ],
    };
  if (args[1] === "list") return builds;
  return {};
}
it("separates the expected build, the latest processed build and the App Store draft", () => {
  const result = queryApple(parse("status"), release, fixture);
  expect(result).toMatchObject({
    appleBuild: null,
    latest: { build: "1", internal: "IN_BETA_TESTING" },
    attachedBuildId: null,
    submissions: [],
  });
  expect(JSON.stringify(result)).not.toContain("private");
});
it.each([true, false])(
  "checks missing beta details and reports only confirmed access (available: %s)",
  (available) => {
    const id = crypto.randomUUID();
    const recent = {
      ...builds.data[0],
      id,
      attributes: { ...builds.data[0].attributes, version: "2" },
      relationships: { preReleaseVersion: { data: { id: "v" } } },
    };
    const lookup = vi.fn((..._args: string[]) => {
      if (!available) throw new Error("No details yet");
      return {
        data: { attributes: { internalBuildState: "IN_BETA_TESTING" } },
      };
    });
    const result = queryApple(parse("status"), release, (args) => {
      if (args[0] === "builds" && args[1] === "list")
        return { ...builds, data: [recent, ...builds.data] };
      if (args[1] === "build-beta-detail") return lookup(...args);
      return fixture(args);
    });
    expect(lookup).toHaveBeenCalledWith(
      "builds",
      "build-beta-detail",
      "view",
      "--build-id",
      id,
    );
    expect(result).toMatchObject({
      activeInternalBuild: available ? "2" : "1",
      appleBuild: {
        build: "2",
        internal: available ? "IN_BETA_TESTING" : null,
      },
    });
  },
);
it("requires the exact named project and its release identity", () => {
  const cmd = parse("builds");
  expect(() => selectProject(cmd, [config, config])).toThrow();
  expect(() => selectProject(cmd, [{ ...config, name: "demo" }])).toThrow();
  expect(() => checkRelease(config, { ...release, appId: "1" })).toThrow();
  expect(() =>
    checkRelease(config, { ...release, bundleIdentifier: "wrong" }),
  ).toThrow();
  expect(checkRelease(config, release)).toEqual(release);
});
it.each([
  ["builds", "--confirm"],
  ["builds", "--limit", "1.5"],
  ["testflight", "--notify"],
  ["metadata", "plan", "--confirm"],
  ["metadata", "push", "--confirm", "--confirm"],
  ["submit", "--build", "2", "--verify", "--confirm"],
  ["submit", "--build", "latest"],
  ["status", "--app", "other"],
  ["build", "--ref", "main"],
  ["metadata", "apply"],
  ["build", "--", "--confirm"],
])("refuses ambiguous or unsupported flags %s", (...args) => {
  expect(() => parse(...args)).toThrow();
});
it("never dispatches the build by default even if TestFlight was selected", () => {
  const fake = vi.fn(() => config.workflow.revision);
  const cmd = parse("build", "--submit");
  if (cmd.command !== "build") throw Error();
  expect(dispatch(cmd, config, fake).action).toBe("preview");
  expect(fake).not.toHaveBeenCalled();
  expect(() =>
    dispatch({ ...cmd, confirm: true }, config, () => "other"),
  ).toThrow("branch changed");
  expect(dispatch({ ...cmd, confirm: true }, config, fake).action).toBe(
    "requested",
  );
  expect(fake).toHaveBeenLastCalledWith(
    "gh",
    [
      "workflow",
      "run",
      "ios.yml",
      "--repo",
      "example/demo",
      "--ref",
      "release",
      "-f",
      "submit=testflight",
    ],
    "/demo",
  );
});
it("uses the resolved build ID and a dry run before changing an internal group", () => {
  const args = ["distribute", "--build", "1", "--group", group];
  const run = vi.fn(fixture);
  expect(queryApple(parse(...args), release, run)).toMatchObject({
    action: "preview",
  });
  const add = ["builds", "add-groups", "--build-id", build, "--group", group];
  expect(run).toHaveBeenLastCalledWith([...add, "--dry-run"]);
  expect(run).not.toHaveBeenCalledWith(add);
  queryApple(parse(...args, "--confirm"), release, run);
  expect(run).toHaveBeenLastCalledWith(add);
});
it.each([
  "foreign",
  "external",
  "expired",
  "wrong-version",
  "ambiguous",
  "processing",
  "automatic",
])("never writes for %s", (reason) => {
  const run = vi.fn((args: string[]) => {
    const data = JSON.parse(JSON.stringify(fixture(args)));
    if (args[0] === "testflight") {
      if (reason === "foreign") data.data = [];
      if (reason === "external")
        data.data[0].attributes.isInternalGroup = false;
      if (reason === "automatic")
        data.data[0].attributes.hasAccessToAllBuilds = true;
    } else if (args[1] === "list") {
      if (reason === "wrong-version")
        data.included[0].attributes.version = "2.0";
      if (reason === "expired") data.data[0].attributes.expired = true;
      if (reason === "processing")
        data.data[0].attributes.processingState = "PROCESSING";
      if (reason === "ambiguous") data.data.push(data.data[0]);
    }
    return data;
  });
  const call = () =>
    queryApple(
      parse("distribute", "--build", "1", "--group", group, "--confirm"),
      release,
      run,
    );
  if (reason === "automatic")
    expect(call()).toMatchObject({ action: "automatic-access" });
  else expect(call).toThrow();
  expect(run.mock.calls.every(([args]) => !args.includes("add-groups"))).toBe(
    true,
  );
});

it("distinguishes an empty Apple upload record from a processed build", () => {
  const existing = (args: string[]) =>
    args[1] === "uploads" && args[2] === "list"
      ? {
          data: [
            {
              type: "buildUploads",
              id: "upload",
              attributes: {
                platform: "IOS",
                cfBundleVersion: "2",
                cfBundleShortVersionString: release.version,
                state: { state: "AWAITING_UPLOAD" },
              },
            },
          ],
        }
      : fixture(args);
  expect(queryApple(parse("status"), release, existing)).toMatchObject({
    pendingFileCount: 0,
    appleBuild: null,
    uploadCheck: "inspect-existing-upload",
  });
  const spy = vi.fn(existing);
  expect(() => assertUnused(release, spy)).toThrow("upload record");
  expect(spy).toHaveBeenCalledOnce();
  expect(() => assertUnused(release, fixture)).toThrow(
    "already has this build",
  );
  const empty = vi.fn(() => ({ data: [] }));
  assertUnused(release, empty);
  expect(empty).toHaveBeenCalledTimes(2);
});
