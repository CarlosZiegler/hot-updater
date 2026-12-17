import { decodeChannelKey } from "@hot-updater/protocol";
import { z } from "zod";

const platform = z.enum(["ios", "android"]);
const row = z.object({
  id: z.uuid(),
  platform,
  channel_id: z
    .string()
    .startsWith("channel:")
    .transform((id) => decodeChannelKey(id.slice("channel:".length))),
  created_at_ms: z.int().nonnegative(),
});

// Project the CLI records to a small allowlist before any tool can return them.
export const build = row.extend({
  native_app_version: z.string().max(255).nullable(),
  build_number: z.string().max(64).nullable(),
  fingerprint_hash: z
    .string()
    .regex(/^[A-Za-z0-9._-]{1,255}$/)
    .nullish(),
  artifact_kind: z.enum(["ipa", "app", "apk", "aab"]),
  submitted_to: z.string().max(64).nullable(),
  submitted_at_ms: z.int().nonnegative().nullish(),
  submitted_version: z.string().max(255).nullish(),
});
export const bundle = row.extend({
  enabled: z.boolean(),
  rollout_cohort_count: z.int().min(0).max(1000),
});
const channel = z.string().min(1).max(255);
export const buildRun = z.object({
  build: z.object({ platform, channel }),
  cache: z.object({
    hit: z.enum(["storage", "local"]).nullable(),
    uncacheable: z
      .string()
      .nullable()
      .transform((reason) => reason !== null),
  }),
});
const app = z.string().min(1).max(100);
export const validationReport = z
  .object({
    filesScanned: z.int().nonnegative(),
    errorCount: z.int().nonnegative(),
    warningCount: z.int().nonnegative(),
    valid: z.boolean(),
  })
  .refine(
    (report) =>
      report.valid === (report.errorCount === 0 && report.filesScanned > 0),
  );

const snapshot = z.object({
  asOf: z.iso.datetime(),
  apps: z
    .array(
      z.object({
        name: app,
        source: z.enum(["EAS", "Hot Updater"]).optional(),
        nativeBuilds: z.array(build),
        bundles: z.array(bundle),
        buildRuns: z.array(buildRun).optional(),
        metadataValidation: validationReport.optional(),
      }),
    )
    .max(100),
});
export const scope = z.strictObject({
  app,
  channel: channel.optional(),
  platform: platform.optional(),
});
export const filters = scope.extend({
  limit: z.int().min(1).max(50).optional(),
});
export const projectFilter = z.strictObject({ app });
export const comparison = z.strictObject({
  app,
  from: z.uuid(),
  to: z.uuid(),
});

export function openSnapshot(input: unknown, onlyApp?: string) {
  const { asOf, apps } = snapshot.parse(input);
  if (new Set(apps.map(({ name }) => name)).size !== apps.length) {
    throw new Error("Duplicate app name");
  }
  const projects =
    onlyApp === undefined ? apps : apps.filter(({ name }) => name === onlyApp);
  if (onlyApp !== undefined && !projects.length) {
    throw new Error("Unknown app. Check list_apps.");
  }

  function project(name: string) {
    const entry = projects.find((item) => item.name === name);
    if (!entry) throw new Error("Unknown app. Check list_apps.");
    return entry;
  }

  function compare({ app, from, to }: z.output<typeof comparison>) {
    const { nativeBuilds } = project(app);
    function find(id: string) {
      const builds = nativeBuilds.filter((record) => record.id === id);
      if (builds.length !== 1)
        throw new Error("Expected one matching build in this app.");
      return builds[0];
    }
    const before = find(from);
    const after = find(to);
    if (before.platform !== after.platform)
      throw new Error("Choose builds on the same platform.");
    const status =
      !before.fingerprint_hash || !after.fingerprint_hash
        ? "unknown"
        : before.fingerprint_hash === after.fingerprint_hash
          ? "same"
          : "different";
    return {
      asOf,
      app,
      platform: before.platform,
      from,
      to,
      status,
      sameChannel: before.channel_id === after.channel_id,
    };
  }

  function matchesScope(
    filter: z.output<typeof scope>,
    platform: string,
    channel: string,
  ) {
    return (
      (!filter.platform || filter.platform === platform) &&
      (!filter.channel || filter.channel === channel)
    );
  }

  function insights(filter: z.output<typeof scope>) {
    const { buildRuns, bundles } = project(filter.app);
    const runs = buildRuns?.filter(({ build }) =>
      matchesScope(filter, build.platform, build.channel),
    );
    const releases = bundles.filter((record) =>
      matchesScope(filter, record.platform, record.channel_id),
    );
    const enabled = releases.filter((record) => record.enabled);
    return {
      asOf,
      ...filter,
      cache:
        runs === undefined
          ? null
          : {
              runs: runs.length,
              localHits: runs.filter(({ cache }) => cache.hit === "local")
                .length,
              storageHits: runs.filter(({ cache }) => cache.hit === "storage")
                .length,
              misses: runs.filter(
                ({ cache }) => cache.hit === null && !cache.uncacheable,
              ).length,
              skipped: runs.filter(
                ({ cache }) => cache.hit === null && cache.uncacheable,
              ).length,
            },
      ota: {
        releases: releases.length,
        enabled: enabled.length,
        disabled: releases.length - enabled.length,
        partialRollouts: enabled.filter(
          ({ rollout_cohort_count: count }) => count > 0 && count < 1000,
        ).length,
      },
    };
  }

  function select(
    kind: "nativeBuilds" | "bundles" | "submissions",
    filter: z.output<typeof filters>,
  ) {
    const entry = project(filter.app);
    const inScope = (record: z.output<typeof row>) =>
      matchesScope(filter, record.platform, record.channel_id);
    const matches =
      kind === "submissions"
        ? entry.nativeBuilds
            .filter((record) => inScope(record) && record.submitted_to !== null)
            .sort(
              (a, b) => (b.submitted_at_ms ?? -1) - (a.submitted_at_ms ?? -1),
            )
        : entry[kind]
            .filter(inScope)
            .sort((a, b) => b.created_at_ms - a.created_at_ms);
    const results = matches
      .slice(0, filter.limit ?? 10)
      .map(({ channel_id, ...record }) => ({
        ...record,
        channel: channel_id,
      }));
    return { asOf, app: entry.name, total: matches.length, results };
  }

  return {
    overview: ({ app }: z.output<typeof projectFilter>) => {
      const entry = project(app);
      const groups = new Map<string, string>();
      const rows = [...entry.nativeBuilds]
        .sort((a, b) => b.created_at_ms - a.created_at_ms)
        .slice(0, 100)
        .map((row) => {
          const key = row.fingerprint_hash;
          if (key && !groups.has(key))
            groups.set(key, "group-" + (groups.size + 1));
          const version =
            row.native_app_version ?? row.artifact_kind.toUpperCase();
          return {
            platform: row.platform,
            created: row.created_at_ms,
            version: row.build_number
              ? version + " (" + row.build_number + ")"
              : version,
            channel: row.channel_id,
            artifact: row.artifact_kind.toUpperCase(),
            fingerprint: key ? groups.get(key) : null,
          };
        });
      return {
        asOf: Date.parse(asOf),
        source: entry.source ?? "Hot Updater",
        rows,
      };
    },
    listApps: () => ({
      asOf,
      apps: projects.map(({ name, source, nativeBuilds, bundles }) => ({
        ...(source ? { source } : {}),
        name,
        nativeBuilds: nativeBuilds.length,
        bundles: bundles.length,
      })),
    }),
    metadata: ({ app }: z.output<typeof projectFilter>) => ({
      asOf,
      app,
      validation: project(app).metadataValidation ?? null,
    }),
    select,
    compare,
    insights,
  };
}
