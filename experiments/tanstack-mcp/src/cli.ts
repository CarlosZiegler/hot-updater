import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { AppleError, appleUsage, parseApple } from "./apple.ts";
import { importEas } from "./eas.ts";
import { importSnapshot } from "./import.ts";
import { validateMetadata } from "./metadata.ts";
import {
  comparison,
  filters,
  openSnapshot,
  projectFilter,
  scope,
} from "./snapshot.ts";

const usage = `Usage: pnpm snapshot <command> <snapshot.json> [options]

  projects
  overview --app <name> [--apple]  Add a live iOS status check to the saved history
  metadata --app <name>
  insights --app <name> [--platform ios|android] [--channel <name>]
  fingerprints --app <name> --from <build-id> --to <build-id>
  builds --app <name> [filters]
  submissions --app <name> [filters]
  bundles --app <name> [filters]

Filters: --platform ios|android, --channel <name>, --limit 1..50
App selection is exact and applies only to this command.

Import: pnpm snapshot import --app <name> --as-of <UTC-time> <capture.json> ...
EAS store builds: pnpm snapshot import-eas --app <name> --as-of <UTC-time> <builds.json or ->
Offline ASC validation: pnpm snapshot metadata-validate <metadata-directory>

${appleUsage}`;

async function run() {
  const { values, positionals } = parseArgs({
    options: {
      apple: { type: "boolean" },
      "as-of": { type: "string" },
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
  if (values.apple && command !== "overview")
    throw new Error("Apple status requires overview");
  if (command === "import-eas" && file && positionals.length === 2) {
    return importEas(
      values,
      JSON.parse(readFileSync(file === "-" ? 0 : file, "utf8")),
    );
  }
  if (command === "import" && file) {
    const captures = positionals
      .slice(1)
      .map((path) => JSON.parse(readFileSync(path === "-" ? 0 : path, "utf8")));
    return importSnapshot(values, captures);
  }
  if (positionals.length !== 2 || !file)
    throw new Error("Expected a command and file");
  if (command === "metadata-validate") {
    if (Object.keys(values).length) throw new Error("Unexpected options");
    try {
      const report = validateMetadata(file);
      if (!report.valid) process.exitCode = 1;
      return report;
    } catch {
      console.error(
        "Could not validate metadata. Check the directory, file format and ASC installation.",
      );
      process.exitCode = 1;
      return;
    }
  }
  const input: unknown = JSON.parse(readFileSync(file, "utf8"));
  const snapshot = openSnapshot(input, values.app);
  const args = {
    ...values,
    ...(values.limit === undefined ? {} : { limit: Number(values.limit) }),
  };

  switch (command) {
    case "overview": {
      const { apple, ...options } = args;
      const filter = projectFilter.parse(options);
      const overview = snapshot.overview(filter);
      if (!apple) return overview;
      const { runApple } = await import("./apple-host.ts");
      const { appleOverview } = await import("./apple-overview.ts");
      const report = await runApple({ command: "status", app: filter.app });
      return { ...overview, apple: appleOverview(report) };
    }
    case "fingerprints":
      return snapshot.compare(comparison.parse(args));
    case "insights":
      return snapshot.insights(scope.parse(args));
    case "metadata":
      return snapshot.metadata(projectFilter.parse(args));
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

if (process.argv[2] === "apple") {
  if (process.argv.length === 3 || process.argv.includes("--help"))
    console.log(appleUsage);
  else {
    try {
      const command = parseApple(process.argv.slice(3));
      const { runApple } = await import("./apple-host.ts");
      console.log(JSON.stringify(await runApple(command), null, 2));
    } catch (error) {
      console.error(
        error instanceof AppleError
          ? error.message
          : "Apple command failed. Check the arguments, local adapter, and Apple access. Verify remote state before retrying a write.",
      );
      process.exitCode = 1;
    }
  }
} else if (process.argv.length === 2 || process.argv.includes("--help")) {
  console.log(usage);
} else {
  try {
    const result = await run();
    if (result !== undefined) console.log(JSON.stringify(result, null, 2));
  } catch {
    // Invalid flags and input records can include private data.
    console.error("Check the command, project name and snapshot.\n" + usage);
    process.exitCode = 1;
  }
}
