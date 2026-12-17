import { overviewLimit, type OverviewBuild } from "../build-overview";

function label(value: unknown) {
  if (typeof value !== "string" || !/^[a-z0-9._+() -]{1,100}$/i.test(value))
    throw new Error("Invalid snapshot label");
  return value;
}

function timestamp(value: unknown) {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > 8640000000000000
  )
    throw new Error("Invalid snapshot date");
  return value;
}

/** Only the projected summary is sent to browsers. No links or artifact paths. */
export function readOverviewSnapshot(json: string) {
  const { source, asOf, rows } = JSON.parse(json);
  if (
    (source !== "EAS" && source !== "Hot Updater") ||
    !Array.isArray(rows) ||
    rows.length > overviewLimit
  )
    throw new Error("Invalid overview snapshot");
  const captured = timestamp(asOf);
  const builds = rows.map((row, index): OverviewBuild => {
    const { platform, artifact } = row;
    const valid =
      (platform === "ios" && ["IPA", "APP"].includes(artifact)) ||
      (platform === "android" && ["APK", "AAB"].includes(artifact));
    if (!valid || timestamp(row.created) > captured)
      throw new Error("Invalid snapshot build");
    return {
      id: String(index),
      created: row.created,
      version: label(row.version),
      channel: label(row.channel),
      platform,
      artifact,
      fingerprint: row.fingerprint == null ? null : label(row.fingerprint),
      key: null,
      bytes: 0,
      submitted: null,
      submittedAt: null,
    };
  });
  return {
    source: String(source),
    asOf: captured,
    rows: builds.sort((a, b) => b.created - a.created),
  };
}
