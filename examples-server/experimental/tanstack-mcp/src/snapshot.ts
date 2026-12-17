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
const build = row.extend({
  native_app_version: z.string().max(255).nullable(),
  build_number: z.string().max(64).nullable(),
  artifact_kind: z.enum(["ipa", "app", "apk", "aab"]),
  submitted_to: z.string().max(64).nullable(),
  submitted_at_ms: z.int().nonnegative().nullish(),
  submitted_version: z.string().max(255).nullish(),
});
const bundle = row.extend({
  enabled: z.boolean(),
  rollout_cohort_count: z.int().min(0).max(1000),
});
const app = z.string().min(1).max(100);
const snapshot = z.object({
  asOf: z.iso.datetime(),
  apps: z
    .array(
      z.object({
        name: app,
        nativeBuilds: z.array(build),
        bundles: z.array(bundle),
      }),
    )
    .max(100),
});
export const filters = z.strictObject({
  app,
  channel: z.string().min(1).max(255).optional(),
  platform: platform.optional(),
  limit: z.int().min(1).max(50).optional(),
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

  function select(
    kind: "nativeBuilds" | "bundles" | "submissions",
    filter: z.output<typeof filters>,
  ) {
    const entry = project(filter.app);
    const inScope = (record: z.output<typeof row>) =>
      (!filter.platform || filter.platform === record.platform) &&
      (!filter.channel || filter.channel === record.channel_id);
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
    listApps: () => ({
      asOf,
      apps: projects.map(({ name, nativeBuilds, bundles }) => ({
        name,
        nativeBuilds: nativeBuilds.length,
        bundles: bundles.length,
      })),
    }),
    select,
  };
}
