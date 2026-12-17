import { decodeChannelKey } from "@hot-updater/protocol";
import { toolDefinition } from "@tanstack/ai";
import { createMCPServer } from "@tanstack/ai-mcp/server";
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
const filters = z.strictObject({
  app,
  channel: z.string().min(1).max(255).optional(),
  platform: platform.optional(),
  limit: z.int().min(1).max(50).optional(),
});
const metadata = {
  annotations: { readOnlyHint: true, openWorldHint: false },
};

export function createSnapshotServer(input: unknown) {
  const { asOf, apps } = snapshot.parse(input);
  const byName = new Map(apps.map((entry) => [entry.name, entry]));
  if (byName.size !== apps.length) throw new Error("Duplicate app name");

  function select(
    kind: "nativeBuilds" | "bundles",
    filter: z.output<typeof filters>,
  ) {
    const entry = byName.get(filter.app);
    if (!entry) throw new Error("Unknown app. Check list_apps.");
    const matches = entry[kind]
      .filter(
        (record) =>
          (!filter.platform || filter.platform === record.platform) &&
          (!filter.channel || filter.channel === record.channel_id),
      )
      .sort((a, b) => b.created_at_ms - a.created_at_ms);
    const results = matches
      .slice(0, filter.limit ?? 10)
      .map(({ channel_id, ...record }) => ({
        ...record,
        channel: channel_id,
      }));
    return { asOf, app: entry.name, total: matches.length, results };
  }

  return createMCPServer({
    name: "hot-updater-snapshot",
    version: "0.1.0",
    tools: [
      toolDefinition({
        name: "list_apps",
        description:
          "List app names and counts in the loaded offline snapshot.",
        inputSchema: z.strictObject({}),
        metadata,
      }).server(() => ({
        asOf,
        apps: apps.map(({ name, nativeBuilds, bundles }) => ({
          name,
          nativeBuilds: nativeBuilds.length,
          bundles: bundles.length,
        })),
      })),
      toolDefinition({
        name: "list_native_builds",
        description:
          "List native builds in one app's snapshot, newest first. submitted_to only reflects Hot Updater records, not live store status.",
        inputSchema: filters,
        metadata,
      }).server((filter) => select("nativeBuilds", filter)),
      toolDefinition({
        name: "list_bundles",
        description:
          "List OTA releases in one app's snapshot, newest first. Divide rollout_cohort_count by ten for percent.",
        inputSchema: filters,
        metadata,
      }).server((filter) => select("bundles", filter)),
    ],
  });
}
