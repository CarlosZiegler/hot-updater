import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { comparison, filters, openSnapshot, scope } from "./snapshot.ts";

const usage = `Usage: pnpm snapshot <command> <snapshot.json> [options]

  projects
  insights --app <name> [--platform ios|android] [--channel <name>]
  fingerprints --app <name> --from <build-id> --to <build-id>
  builds --app <name> [filters]
  submissions --app <name> [filters]
  bundles --app <name> [filters]

Filters: --platform ios|android, --channel <name>, --limit 1..50
App selection is exact and applies only to this command.`;

function run() {
  const { values, positionals } = parseArgs({
    options: {
      from: { type: "string" },
      to: { type: "string" },
      app: { type: "string" },
      platform: { type: "string" },
      channel: { type: "string" },
      limit: { type: "string" },
    },
    allowPositionals: true,
  });
  const [command, file] = positionals;
  if (positionals.length !== 2 || !file)
    throw new Error("Expected a command and file");
  const input: unknown = JSON.parse(readFileSync(file, "utf8"));
  const snapshot = openSnapshot(input, values.app);
  const args = {
    ...values,
    ...(values.limit === undefined ? {} : { limit: Number(values.limit) }),
  };

  switch (command) {
    case "fingerprints":
      return snapshot.compare(comparison.parse(args));
    case "insights":
      return snapshot.insights(scope.parse(args));
    case "projects":
      if (Object.keys(args).length) throw new Error("Unexpected options");
      return snapshot.listApps();
    case "builds":
      return snapshot.select("nativeBuilds", filters.parse(args));
    case "submissions":
      return snapshot.select("submissions", filters.parse(args));
    case "bundles":
      return snapshot.select("bundles", filters.parse(args));
    default:
      throw new Error("Unknown command");
  }
}

if (process.argv.length === 2 || process.argv.includes("--help")) {
  console.log(usage);
} else {
  try {
    console.log(JSON.stringify(run(), null, 2));
  } catch {
    // Invalid flags and input records can include private data.
    console.error("Check the command, project name and snapshot.\n" + usage);
    process.exitCode = 1;
  }
}
