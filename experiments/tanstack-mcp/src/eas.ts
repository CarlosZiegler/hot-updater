import { encodeChannelKey } from "@hot-updater/protocol";
import { z } from "zod";

import { projectFilter } from "./snapshot.ts";

const label = z.string().regex(/^[A-Za-z0-9._+ -]{1,64}$/);
const record = z.object({
  app: z.object({ id: z.uuid() }),
  id: z.uuid(),
  distribution: z.literal("STORE"),
  status: z.literal("FINISHED"),
  platform: z.enum(["ANDROID", "IOS"]),
  appVersion: label,
  appBuildVersion: label,
  updateChannel: z.object({ name: label }).nullish(),
  createdAt: z.iso.datetime({ offset: true }),
  fingerprint: z
    .object({ hash: z.string().regex(/^[a-f0-9]{32,64}$/i) })
    .nullish(),
  artifacts: z.object({
    applicationArchiveUrl: z.url({ protocol: /^https$/ }),
  }),
});

export function importEas(options: unknown, input: unknown) {
  const { app, "as-of": asOf } = projectFilter
    .extend({ "as-of": z.iso.datetime() })
    .parse(options);
  const rows = z.array(record).max(100).parse(input);
  if (
    new Set(rows.map((r) => r.app.id)).size > 1 ||
    new Set(rows.map((r) => r.id)).size !== rows.length
  )
    throw new Error("Expected distinct builds from one project");
  const nativeBuilds = rows.map((r) => {
    const file = new URL(r.artifacts.applicationArchiveUrl).pathname;
    const platform = r.platform === "IOS" ? "ios" : "android";
    const kind = file.split(".").at(-1);
    if (platform === "ios" ? kind !== "ipa" : kind !== "aab" && kind !== "apk")
      throw new Error("Unsupported archive");
    return {
      id: r.id,
      platform,
      channel_id:
        "channel:" + encodeChannelKey(r.updateChannel?.name ?? "unassigned"),
      native_app_version: r.appVersion,
      build_number: r.appBuildVersion,
      created_at_ms: Date.parse(r.createdAt),
      artifact_kind: kind,
      fingerprint_hash: r.fingerprint?.hash ?? null,
      submitted_to: null,
    };
  });
  return {
    asOf,
    apps: [{ name: app, source: "EAS", nativeBuilds, bundles: [] }],
  };
}
