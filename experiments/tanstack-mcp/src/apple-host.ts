import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { z } from "zod";

import {
  AppleError,
  assertUnused,
  queryApple,
  type AppleCommand,
  type Asc,
} from "./apple.ts";

const directory = z.string().refine(isAbsolute);
const project = z.strictObject({
  name: z.string().min(1),
  appId: z.string().regex(/^[1-9]\d+$/),
  bundleIdentifier: z.string().regex(/^[\w.-]+$/),
  root: directory,
  script: z.string().regex(/^[a-z][a-z0-9-]*$/),
  mobile: directory.optional(),
  workflow: z
    .strictObject({
      repository: z.string().regex(/^[a-z0-9][a-z0-9-]*\/[\w.-]+$/i),
      file: z.string().regex(/^[\w-]+\.ya?ml$/),
      branch: z.string().regex(/^[\w][\w./-]*$/),
      revision: z.string().regex(/^[a-f0-9]{40}$/),
    })
    .optional(),
});
const target = z.object({
  appId: z.string(),
  bundleIdentifier: z.string(),
  version: z.string().regex(/^\d+(?:\.\d+){1,2}$/),
  buildNumber: z.string().regex(/^[1-9]\d*$/),
});
function read(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}
type Project = z.output<typeof project>;
type Release = z.output<typeof target>;
type Invoke = (tool: string, args: string[], cwd: string) => string;
const invoke: Invoke = (tool, args, cwd) => {
  const result = spawnSync(tool, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 600_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  if (result.status !== 0)
    throw new AppleError(
      "Command failed. Check the project and its release tools before retrying.",
    );
  return result.stdout.trim();
};

export function dispatch(
  cmd: Extract<AppleCommand, { command: "build" }>,
  config: Project,
  run = invoke,
) {
  const w = config.workflow;
  if (!w) throw new AppleError("No build workflow configured.");
  const submit = cmd.submit ? "testflight" : "none";
  if (!cmd.confirm) return { ...w, submit, action: "preview" };
  const head = run(
    "gh",
    [
      "api",
      "repos/" + w.repository + "/branches/" + w.branch,
      "--jq",
      ".commit.sha",
    ],
    config.root,
  );
  if (head !== w.revision)
    throw new AppleError(
      "The workflow branch changed. Review the new revision first.",
    );
  run(
    "gh",
    [
      "workflow",
      "run",
      w.file,
      "--repo",
      w.repository,
      "--ref",
      w.branch,
      "-f",
      "submit=" + submit,
    ],
    config.root,
  );
  return { ...w, submit, action: "requested" };
}

export function selectProject(cmd: AppleCommand, settings: unknown) {
  const matches = project
    .array()
    .parse(settings)
    .filter((p) => p.name === cmd.app);
  if (matches.length !== 1)
    throw new AppleError(
      "Expected one configured Apple project with that exact name.",
    );
  return matches[0];
}

export function checkRelease(config: Project, input: unknown) {
  const release = target.parse(input);
  if (
    release.appId !== config.appId ||
    release.bundleIdentifier !== config.bundleIdentifier
  )
    throw new AppleError(
      "The release does not match the configured Apple app.",
    );
  return release;
}

// The locally installed release adapter owns signing, artifact checks and credentials.
type StoreAdapter = {
  appleClient: () => Asc;
  assertCorporateApp: (client: Asc, release: Release) => void;
};
type UploadAdapter = {
  plan: (args: string[]) => Release & {
    mode: "upload" | "preview" | "verify";
    nativeBuildId: string;
  };
  execute: (
    plan: ReturnType<UploadAdapter["plan"]>,
    options: { download: (id: string, path: string) => void },
  ) => string;
};
export async function runApple(cmd: AppleCommand) {
  const config = selectProject(
    cmd,
    read(join(homedir(), ".config/hu-workspace-preview/apple.json")),
  );
  const { root, script } = config;
  const release = checkRelease(
    config,
    read(join(root, "apps/mobile/zietec-ios.json")),
  );
  const store = join(root, "scripts", script + "-store.mjs");
  const info = { app: config.name, appId: release.appId };
  const verifiedClient = async () => {
    const adapter: StoreAdapter = await import(pathToFileURL(store).href);
    const client = adapter.appleClient();
    adapter.assertCorporateApp(client, release);
    return client;
  };
  if (cmd.command === "build") {
    if (cmd.submit && cmd.confirm)
      assertUnused(release, await verifiedClient());
    return { ...info, ...dispatch(cmd, config) };
  }
  if (cmd.command === "metadata") {
    const output = invoke(
      process.execPath,
      [store, cmd.action, ...(cmd.confirm ? ["--confirm"] : [])],
      root,
    );
    const summary = output
      .split("\n")
      .filter((line) =>
        /^(Validated \d+ App Store metadata files\.|Proposed changes: \d+ additions, \d+ updates, \d+ deletions\.|[a-z]{2}-[A-Z]{2} IPHONE_\d+: \d+ valid, \d+ approved for upload|Matches the saved review plan\.|Saved review is stale\.|Preview only\. No screenshots approved\.)/.test(
          line,
        ),
      );
    return {
      ...info,
      version: release.version,
      action: cmd.action,
      confirmed: !!cmd.confirm,
      workspace: join(
        root,
        ".scratch",
        script + "-store",
        release.appId,
        release.version,
      ),
      summary,
    };
  }
  if (cmd.command === "submit") {
    const adapter: UploadAdapter = await import(
      pathToFileURL(join(root, "scripts", script + ".mjs")).href
    );
    const plan = adapter.plan([
      "submit",
      "ios",
      "--build",
      cmd.build,
      ...(cmd.ipa ? ["--ipa", resolve(cmd.ipa)] : []),
      ...(cmd.verify ? ["--verify"] : []),
      ...(cmd.confirm ? ["--confirm"] : []),
    ]);
    checkRelease(config, plan);
    if (
      plan.version !== release.version ||
      plan.buildNumber !== cmd.build ||
      plan.mode !==
        (cmd.confirm ? "upload" : cmd.verify || cmd.ipa ? "verify" : "preview")
    )
      throw new AppleError("Unexpected upload plan.");
    if (cmd.confirm) assertUnused(plan, await verifiedClient());
    const result = adapter.execute(plan, {
      download: (id, file) => {
        if (!config.mobile || id !== plan.nativeBuildId)
          throw new AppleError("Supply the reviewed IPA with --ipa.");
        invoke(
          join(config.mobile, "node_modules/.bin/hot-updater"),
          [
            "native-build",
            "download",
            z.uuid().parse(id),
            "--output",
            file,
            "--json",
          ],
          config.mobile,
        );
      },
    });
    return {
      ...info,
      version: plan.version,
      build: plan.buildNumber,
      action: plan.mode,
      result,
    };
  }
  return { ...info, ...queryApple(cmd, release, await verifiedClient()) };
}
