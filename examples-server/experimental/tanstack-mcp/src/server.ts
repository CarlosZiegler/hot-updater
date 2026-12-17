import { toolDefinition } from "@tanstack/ai";
import { createMCPServer } from "@tanstack/ai-mcp/server";
import { z } from "zod";

import { filters, openSnapshot } from "./snapshot.ts";

const metadata = {
  annotations: { readOnlyHint: true, openWorldHint: false },
};

export function createSnapshotServer(input: unknown, onlyApp?: string) {
  const snapshot = openSnapshot(input, onlyApp);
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
      }).server(snapshot.listApps),
      toolDefinition({
        name: "list_native_builds",
        description:
          "List native builds in one app's snapshot, newest first. submitted_to only reflects Hot Updater records, not live store status.",
        inputSchema: filters,
        metadata,
      }).server((filter) => snapshot.select("nativeBuilds", filter)),
      toolDefinition({
        name: "list_submissions",
        description:
          "List one app's latest recorded destination per submitted build, by submission time with unknown times last. Store processing and tester access are not verified.",
        inputSchema: filters,
        metadata,
      }).server((filter) => snapshot.select("submissions", filter)),
      toolDefinition({
        name: "list_bundles",
        description:
          "List OTA releases in one app's snapshot, newest first. Divide rollout_cohort_count by ten for percent.",
        inputSchema: filters,
        metadata,
      }).server((filter) => snapshot.select("bundles", filter)),
    ],
  });
}
