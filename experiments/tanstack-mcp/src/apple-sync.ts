import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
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

async function sync() {
  const dir = join(homedir(), ".config/hu-workspace-preview");
  const config = settings.parse(read(join(dir, "sync.json")));
  const cmd = { command: "status", app: config.app } as const;
  const source = selectProject(cmd, read(join(dir, "apple.json")));
  const release = checkRelease(
    source,
    read(join(source.root, "apps/mobile/zietec-ios.json")),
  );
  const adapter = await import(
    pathToFileURL(join(source.root, "scripts", source.script + "-store.mjs"))
      .href
  );
  const run: Asc = adapter.appleClient();
  adapter.assertCorporateApp(run, release);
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
  const report = queryApple(cmd, { ...release, ...latest }, run);
  const sql = projectionSql(config.project, config.app, report);
  if (process.argv.length === 3 && process.argv[2] === "--publish") {
    const result = spawnSync(
      config.wrangler,
      [
        "d1",
        "execute",
        "RELEASE_DB",
        "--remote",
        "--config",
        join(dir, "release-db.json"),
        "--command",
        sql,
        "--json",
      ],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 60000,
        env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" },
      },
    );
    if (result.status !== 0 || JSON.parse(result.stdout)?.[0]?.success !== true)
      throw new Error("Publish failed.");
    console.log("Published Apple summary.");
  } else if (process.argv.length === 2)
    console.log("Verified Apple summary (dry run).");
  else throw new Error("Unknown arguments.");
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  sync().catch(() => {
    console.error(
      "Apple summary unavailable. The last successful update is retained.",
    );
    process.exitCode = 1;
  });
}
