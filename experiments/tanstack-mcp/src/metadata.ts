import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

import { validationReport } from "./snapshot.ts";

// Only the CLI can run ASC. Keep its file arguments and subprocess out of MCP.
export function validateMetadata(directory: string) {
  const result = spawnSync(
    "asc",
    ["metadata", "validate", "--dir", resolve(directory), "--output", "json"],
    {
      encoding: "utf8",
      env: { PATH: process.env.PATH },
      timeout: 30_000,
      stdio: ["ignore", "pipe", "ignore"],
    },
  );
  if (result.error || (result.status !== 0 && result.status !== 1)) {
    throw new Error("Cannot run ASC.");
  }
  const report = validationReport.parse(JSON.parse(result.stdout));
  if (report.valid !== (result.status === 0))
    throw new Error("Unexpected ASC status.");
  return report;
}
