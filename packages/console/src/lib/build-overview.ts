import type { NativeBuildRow } from "@hot-updater/plugin-core";

import {
  nativeBuildArtifacts,
  nativeBuildChannel,
  nativeBuildVersionLabel,
} from "./native-builds";

export const overviewLimit = 100;
export function overviewBuild(row: NativeBuildRow) {
  return {
    id: row.id,
    platform: row.platform,
    artifact: nativeBuildArtifacts[row.artifact_kind].label,
    channel: nativeBuildChannel(row),
    version:
      nativeBuildVersionLabel(row) ?? row.native_app_version ?? row.app_version,
    bytes: row.byte_size,
    created: row.created_at_ms,
    submitted: row.submitted_to,
    submittedAt: row.submitted_at_ms,
    fingerprint: row.fingerprint_hash,
    key: row.build_key,
  };
}
export type OverviewBuild = ReturnType<typeof overviewBuild>;

const day = 86_400_000;
/** Both event series are computed from the same bounded sample. A submission
 * may happen days after a build or have no recorded time on an older row. */
export function buildActivity(
  rows: readonly OverviewBuild[],
  days: 7 | 14 | 30,
  now: number,
  platform: string,
) {
  const start = Math.floor(now / day) * day - (days - 1) * day;
  const daily = Array.from({ length: days }, (_, index) => ({
    date: new Date(start + index * day),
    builds: 0,
    submissions: 0,
  }));
  const builds: OverviewBuild[] = [];
  const submissions: OverviewBuild[] = [];
  for (const row of rows) {
    if (platform !== "all" && platform !== row.platform) continue;
    if (row.created >= start && row.created <= now) {
      daily[Math.floor((row.created - start) / day)].builds++;
      builds.push(row);
    }
    if (
      row.submitted &&
      row.submittedAt !== null &&
      row.submittedAt >= start &&
      row.submittedAt <= now
    ) {
      daily[Math.floor((row.submittedAt - start) / day)].submissions++;
      submissions.push(row);
    }
  }
  return {
    daily,
    builds: builds.sort((a, b) => b.created - a.created),
    submissions: submissions.sort(
      (a, b) => (b.submittedAt ?? 0) - (a.submittedAt ?? 0),
    ),
  };
}
