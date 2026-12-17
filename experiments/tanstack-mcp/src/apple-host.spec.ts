import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, expect, it } from "vitest";

let home: string;
const release = {
  appId: "12345",
  bundleIdentifier: "com.example.demo",
  version: "1.2.3",
  buildNumber: "2",
};
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "apple-host-"));
  for (const dir of [".config/hu-workspace-preview", "apps/mobile", "scripts"])
    mkdirSync(join(home, dir), { recursive: true });
  writeFileSync(
    join(home, ".config/hu-workspace-preview/apple.json"),
    JSON.stringify([
      {
        appId: release.appId,
        bundleIdentifier: release.bundleIdentifier,
        name: "Example",
        root: home,
        script: "example",
      },
    ]),
  );
  writeFileSync(
    join(home, "apps/mobile/zietec-ios.json"),
    JSON.stringify(release),
  );
  writeFileSync(
    join(home, "scripts/example-store.mjs"),
    `
    import { writeFileSync } from "node:fs";
    export function assertCorporateApp(){}
    export function appleClient(){return ()=>({data:[]})}
    if(process.argv[2]==="push"){
      console.log("Proposed changes: 1 additions, 0 updates, 0 deletions.");
      console.log("private response");
      if(process.argv.includes("--confirm"))writeFileSync("approved","yes");
    }
  `,
  );
  writeFileSync(
    join(home, "scripts/example.mjs"),
    `
    export const plan = args => ({...${JSON.stringify(release)}, mode: args.includes("--confirm")?"upload":args.includes("--verify")?"verify":"preview"});
    export const execute = plan => plan.mode;
  `,
  );
});
afterEach(() => rmSync(home, { recursive: true, force: true }));
function cli(...args: string[]) {
  return spawnSync(
    process.execPath,
    ["src/cli.ts", "apple", ...args, "--app", "Example"],
    {
      encoding: "utf8",
      env: { HOME: home, PATH: process.env.PATH },
    },
  );
}

it("keeps local metadata review and application separate", () => {
  const preview = cli("metadata", "push");
  expect(preview.status).toBe(0);
  expect(preview.stdout).not.toContain("private response");
  expect(JSON.parse(preview.stdout).summary).toHaveLength(1);
  expect(existsSync(join(home, "approved"))).toBe(false);
  expect(cli("metadata", "push", "--confirm").status).toBe(0);
  expect(readFileSync(join(home, "approved"), "utf8")).toBe("yes");
});
it("routes preview, verification and explicit upload through the release adapter", () => {
  for (const [mode, flags] of [
    ["preview", []],
    ["verify", ["--verify"]],
    ["upload", ["--confirm"]],
  ] as const) {
    const run = cli("submit", "--build", "2", ...flags);
    expect(run.status).toBe(0);
    expect(JSON.parse(run.stdout).result).toBe(mode);
  }
  expect(cli("submit", "--build", "3", "--confirm").status).toBe(1);
});
it("does not print raw client errors", () => {
  writeFileSync(
    join(home, "scripts/example-store.mjs"),
    'throw new Error("private response");',
  );
  const run = cli("builds");
  expect(run.status).toBe(1);
  expect(run.stderr + run.stdout).not.toContain("private response");
});
