import { deliveries, selections, type AppleRelease } from "../apple-release";
import { OVERVIEW_BUILD_LIMIT, type OverviewBuild } from "../build-overview";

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

function release(input: unknown): AppleRelease | null {
  if (input === undefined) return null;
  if (!input || typeof input !== "object")
    throw new Error("Invalid Apple summary");
  const {
    checkedAt,
    version,
    build,
    activeInternalBuild,
    delivery,
    selection,
    storeState,
  } = input as AppleRelease;
  const number = (v: unknown) =>
    typeof v === "string" && /^[1-9]\d{0,8}$/.test(v);
  if (
    !number(build) ||
    (activeInternalBuild !== null && !number(activeInternalBuild)) ||
    typeof version !== "string" ||
    !/^\d{1,10}(?:\.\d{1,10}){1,2}$/.test(version) ||
    !deliveries.includes(delivery) ||
    !selections.includes(selection) ||
    (storeState !== null &&
      (typeof storeState !== "string" || !/^[A-Z_]{1,60}$/.test(storeState)))
  )
    throw new Error("Invalid Apple summary");
  return {
    checkedAt: timestamp(checkedAt),
    version,
    build,
    activeInternalBuild,
    delivery,
    selection,
    storeState,
  };
}

/** An optional release must never replace or interrupt the live registry. */
export function readAppleRelease(json: string): AppleRelease | null {
  try {
    const { app, apple } = JSON.parse(json);
    const summary = release(apple);
    return summary && { ...summary, app: label(app) };
  } catch {
    return null;
  }
}

/** Only the projected summary is sent to browsers. No links or artifact paths. */
export function readOverviewSnapshot(json: string) {
  const { source, asOf, rows, apple } = JSON.parse(json);
  if (
    (source !== "EAS" && source !== "Hot Updater") ||
    !Array.isArray(rows) ||
    rows.length > OVERVIEW_BUILD_LIMIT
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
      createdAtMs: row.created,
      version: label(row.version),
      channel: label(row.channel),
      platform,
      artifact,
      fingerprintHash: row.fingerprint == null ? null : label(row.fingerprint),
      buildKey: null,
      byteSize: 0,
      submittedTo: null,
      submittedAtMs: null,
      isSandbox: false,
    };
  });
  return {
    apple: release(apple),
    source: String(source),
    nowMs: captured,
    nextBuildAtMs: null,
    builds: builds.sort((a, b) => b.createdAtMs - a.createdAtMs),
  };
}

// Resolve on every authorized request, even when the host config is cached.
export async function loadAppleRelease(
  source: string | (() => Promise<string | null>),
) {
  try {
    const json = typeof source === "function" ? await source() : source;
    return json ? readAppleRelease(json) : null;
  } catch {
    return null;
  }
}
