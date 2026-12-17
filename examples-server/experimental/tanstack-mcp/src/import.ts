import { encodeChannelKey } from "@hot-updater/protocol";
import { z } from "zod";

import {
  build,
  buildRun,
  bundle,
  projectFilter,
  validationReport,
} from "./snapshot.ts";

const options = projectFilter.extend({ "as-of": z.iso.datetime() });
// Fail closed if a file path or a URL lands in a version label.
const version = z
  .string()
  .max(255)
  .regex(/^[A-Za-z0-9._+() -]+$/);
const lookup = z.object({
  nativeBuild: build
    .extend({
      native_app_version: version.nullable().default(null),
      build_number: version.max(64).nullable(),
      submitted_version: version.nullish(),
      submitted_to: z
        .enum([
          "testflight",
          "play-internal",
          "play-closed",
          "play-open",
          "play-production",
        ])
        .nullable(),
    })
    .nullable(),
});

function encodeRow<T extends { channel_id: string }>(row: T) {
  return { ...row, channel_id: "channel:" + encodeChannelKey(row.channel_id) };
}

// Keep one row per ID but count every cache attempt, including repeated hits.
export function importSnapshot(args: unknown, captures: unknown[]) {
  const { app, "as-of": asOf } = options.parse(args);
  const builds = new Map<string, z.output<typeof build>>();
  const bundles = new Map<string, z.output<typeof bundle>>();
  const runs: z.input<typeof buildRun>[] = [];
  let metadataValidation: z.output<typeof validationReport> | undefined;
  for (const capture of captures) {
    if (Array.isArray(capture)) {
      for (const row of bundle.array().parse(capture))
        bundles.set(row.id, encodeRow(row));
    } else if (
      capture &&
      typeof capture === "object" &&
      "nativeBuild" in capture
    ) {
      const { nativeBuild } = lookup.parse(capture);
      if (nativeBuild) builds.set(nativeBuild.id, encodeRow(nativeBuild));
      if ("cache" in capture) {
        const { build, cache } = buildRun.parse(capture);
        runs.push({
          build,
          cache: {
            hit: cache.hit,
            uncacheable: cache.uncacheable ? "skipped" : null,
          },
        });
      }
    } else {
      metadataValidation = validationReport.parse(capture);
    }
  }
  return {
    asOf,
    apps: [
      {
        name: app,
        nativeBuilds: [...builds.values()],
        bundles: [...bundles.values()],
        buildRuns: runs.length ? runs : undefined,
        metadataValidation,
      },
    ],
  };
}
