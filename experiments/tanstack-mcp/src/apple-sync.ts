import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import { z } from "zod";

import { checkRelease, selectProject } from "./apple-host.ts";
import { appleOverview } from "./apple-overview.ts";
import { queryApple, type Asc } from "./apple.ts";

const name = z.string().regex(/^[A-Za-z0-9._ -]{1,80}$/);
const project = z.string().regex(/^[a-z0-9-]{1,60}$/);
const settings = z.strictObject({
  app: name,
  project,
  wrangler: z.string().startsWith("/"),
});
const read = (file: string) =>
  JSON.parse(readFileSync(file, "utf8")) as unknown;
const number = z.string().regex(/^[1-9]\d{0,8}$/);
const version = z.string().regex(/^\d+(?:\.\d+){1,2}$/);

// Follow the most recent iOS upload even after the local build plan changes.
export function latestTarget(builds: unknown, uploads: unknown) {
  const build = z
    .array(
      z.object({
        version: version.nullable(),
        build: number,
        uploaded: z.string().nullish(),
      }),
    )
    .parse(builds)[0];
  const attempts = z
    .array(z.object({ version, build: number, created: z.string().nullish() }))
    .parse(uploads);
  const time = (date?: string | null) => (date ? Date.parse(date) || 0 : 0);
  const attempt = attempts.sort((a, b) => time(b.created) - time(a.created))[0];
  const candidate =
    attempt && (!build || time(attempt.created) > time(build.uploaded))
      ? attempt
      : build;
  if (!candidate?.version) throw new Error("No identifiable iOS build.");
  return { version: candidate.version, buildNumber: candidate.build };
}

export function projectionSql(id: string, app: string, input: unknown) {
  const apple = appleOverview(input);
  const json = JSON.stringify({ app: name.parse(app), apple });
  if (json.includes("'") || json.length > 1024)
    throw new Error("Unexpected release summary.");
  return (
    "INSERT INTO apple_release (project_id, checked_at, summary) VALUES ('" +
    project.parse(id) +
    "'," +
    apple.checkedAt +
    ",'" +
    json +
    "') " +
    "ON CONFLICT(project_id) DO UPDATE SET checked_at=excluded.checked_at,summary=excluded.summary WHERE excluded.checked_at>apple_release.checked_at"
  );
}

// Every attempt must reuse the exact same checked_at. A late retry must
// never overwrite a newer report, even when the previous response was lost.
export async function publishProjection(
  sql: string,
  execute: (statement: string) => { status: number | null; stdout: string },
  wait: (ms: number) => Promise<void> = sleep,
) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const result = execute(sql);
      if (
        result.status === 0 &&
        JSON.parse(result.stdout)?.[0]?.success === true
      )
        return;
    } catch {
      // Neither provider error bodies nor process arguments are safe to log.
    }
    if (attempt < 3) await wait(attempt * 2000);
  }
  throw new Error("Publish failed after three attempts.");
}

let stage = "configuration";
async function sync() {
  const publish = process.argv.length === 3 && process.argv[2] === "--publish";
  if (!publish && process.argv.length !== 2)
    throw new Error("Unknown arguments.");
  const dir = join(homedir(), ".config/hu-workspace-preview");
  const config = settings.parse(read(join(dir, "sync.json")));
  const cmd = { command: "status", app: config.app } as const;
  const source = selectProject(cmd, read(join(dir, "apple.json")));
  const release = checkRelease(
    source,
    read(join(source.root, "apps/mobile/zietec-ios.json")),
  );
  stage = "Apple account";
  const adapter = await import(
    pathToFileURL(join(source.root, "scripts", source.script + "-store.mjs"))
      .href
  );
  const run: Asc = adapter.appleClient();
  adapter.assertCorporateApp(run, release);
  stage = "Apple history";
  const builds = queryApple(
    { command: "builds", app: config.app, limit: 1 },
    release,
    run,
  );
  const uploads = queryApple(
    { command: "uploads", app: config.app, limit: 20 },
    release,
    run,
  );
  if (!("builds" in builds) || !("uploads" in uploads))
    throw new Error("Missing Apple history.");
  const latest = latestTarget(builds.builds, uploads.uploads);
  stage = "Apple status";
  const report = queryApple(cmd, { ...release, ...latest }, run);
  const sql = projectionSql(config.project, config.app, report);
  if (publish) {
    stage = "database publish";
    await publishProjection(sql, (statement) =>
      spawnSync(
        config.wrangler,
        [
          "d1",
          "execute",
          "RELEASE_DB",
          "--remote",
          "--config",
          join(dir, "release-db.json"),
          "--command",
          statement,
          "--json",
        ],
        {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
          timeout: 90000,
          killSignal: "SIGKILL",
          env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" },
        },
      ),
    );
    console.log("Published Apple summary.");
  } else console.log("Verified Apple summary (dry run).");
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  sync().catch(() => {
    console.error(
      "Apple sync failed during " +
        stage +
        ". The last successful update is retained.",
    );
    process.exitCode = 1;
  });
}
