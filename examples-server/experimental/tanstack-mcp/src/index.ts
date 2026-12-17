import { readFileSync } from "node:fs";

import { serveMCPStdio } from "@tanstack/ai-mcp/server/stdio";

import { createSnapshotServer } from "./server.ts";

const [path, app, ...extra] = process.argv.slice(2);
if (!path || extra.length) {
  console.error("Usage: node src/index.ts <snapshot.json> [app]");
  process.exit(1);
}

try {
  const server = createSnapshotServer(
    JSON.parse(readFileSync(path, "utf8")),
    app,
  );
  serveMCPStdio(server);
} catch {
  // Parsing errors can contain private fields from the input.
  console.error(
    "Cannot load the Hot Updater snapshot. Check the path and schema.",
  );
  process.exitCode = 1;
}
