import { createHash, randomBytes } from "node:crypto";
import {
  existsSync,
  lstatSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

import { toolDefinition } from "@tanstack/ai";
import { createMCPServer } from "@tanstack/ai-mcp/server";
import { serveMCPStdio } from "@tanstack/ai-mcp/server/stdio";
import { z } from "zod";

type Host = {
  fetch: typeof fetch;
  now: () => number;
  wait: (ms: number) => Promise<void>;
  print: (line: string) => void;
};

const token = z.string().regex(/^hu_mcp_[a-f0-9]{64}$/);
const approved = z.union([
  z.object({ project: z.string(), expires: z.number() }),
  z.object({
    scope: z.literal("organization"),
    organization: z.string(),
    expires: z.number(),
  }),
  z.object({ scope: z.literal("global"), expires: z.number() }),
]);
const stored = z.strictObject({
  origin: z.string(),
  token,
  expires: z.number(),
});
const build = z.object({
  version: z.string(),
  platform: z.string(),
  channel: z.string(),
  source: z.string(),
  created: z.number(),
  cache: z.string().nullable(),
});
const event = z.object({
  action: z.string(),
  state: z.string(),
  durationSeconds: z.int().nonnegative().optional(),
  cacheHits: z.int().nonnegative().nullish(),
  cacheTasks: z.int().nonnegative().nullish(),
  created: z.number(),
});
const labels = { organization: z.string(), project: z.string() };
const reports = z
  .array(
    z.object({
      ...labels,
      checkedAt: z.int().positive(),
      version: z.string(),
      build: z.string(),
      activeInternalBuild: z.string().nullable(),
      delivery: z.string(),
      storeState: z.string().nullable(),
      selection: z.string(),
    }),
  )
  .optional();
const projection = z.union([
  z.object({
    asOf: z.iso.datetime(),
    apple: reports,
    project: z.object({
      name: z.string(),
      slug: z.string(),
      expires: z.number(),
    }),
    builds: z.array(build).max(100),
    activity: z.array(event).max(100),
  }),
  z.object({
    asOf: z.iso.datetime(),
    apple: reports,
    scope: z.enum(["organization", "global"]),
    expires: z.number(),
    apps: z.array(
      z.object({
        name: z.string(),
        slug: z.string(),
        organization: z.string(),
        organizationName: z.string(),
      }),
    ),
    builds: z.array(build.extend(labels)).max(100),
    activity: z.array(event.extend(labels)).max(100),
  }),
]);
type Projection = z.infer<typeof projection>;
const metadata = { annotations: { readOnlyHint: true, openWorldHint: false } };
const scope = z.strictObject({
  organization: z
    .string()
    .min(1)
    .max(128)
    .optional()
    .describe("Organization slug from list_apps."),
  project: z
    .string()
    .min(1)
    .max(128)
    .optional()
    .describe("Project slug from list_apps. Also specify its organization."),
});
type Filter = z.infer<typeof scope>;
const filters = scope.extend({
  limit: z.number().int().min(1).max(100).default(10),
});
function context(data: Projection) {
  return "project" in data
    ? { asOf: data.asOf, project: data.project }
    : { asOf: data.asOf, scope: data.scope, apps: data.apps };
}
export function createLiveServer(
  load: (filter?: Filter) => Promise<Projection>,
) {
  return createMCPServer({
    name: "hot-updater-project",
    version: "0.2.0",
    tools: [
      toolDefinition({
        name: "list_apps",
        description:
          "List all projects visible to this connection. Use the organization and project slugs together to narrow a directory query.",
        inputSchema: z.strictObject({}),
        metadata,
      }).server(async () => {
        const data = await load();
        return {
          asOf: data.asOf,
          apps: "project" in data ? [data.project] : data.apps,
        };
      }),
      toolDefinition({
        name: "list_native_builds",
        description:
          "List the latest recorded builds across the selected scope, up to 100. Omit filters for single-project connections.",
        inputSchema: filters,
        metadata,
      }).server(async ({ limit, ...filter }) => {
        const data = await load(filter);
        return { ...context(data), builds: data.builds.slice(0, limit) };
      }),
      toolDefinition({
        name: "list_activity",
        description:
          "Read recent operation outcomes across the selected scope. Completion of a local command does not indicate store approval.",
        inputSchema: filters,
        metadata,
      }).server(async ({ limit, ...filter }) => {
        const data = await load(filter);
        return { ...context(data), activity: data.activity.slice(0, limit) };
      }),
      toolDefinition({
        name: "list_submissions",
        description:
          "Read the latest Apple and TestFlight snapshot per project, separately from CLI submission attempts. Empty attempts do not imply no upload. Check freshness before reporting availability.",
        inputSchema: filters,
        metadata,
      }).server(async ({ limit, ...filter }) => {
        const data = await load(filter);
        return {
          ...context(data),
          apple:
            data.apple?.slice(0, limit).map((row) => ({
              ...row,
              stale: Date.now() - row.checkedAt > 30 * 60_000,
            })) ?? [],
          appleReports: data.apple?.length ?? 0,
          submissions: data.activity
            .filter(
              (row) => row.action === "submit" || row.action === "build-submit",
            )
            .slice(0, limit),
        };
      }),
      toolDefinition({
        name: "get_insights",
        description:
          "Count platforms, CI duration, observed cache usage and failed operations in the last 100 builds and 100 operations across the selected scope. Narrow with both slugs to inspect one project.",
        inputSchema: scope,
        metadata,
      }).server(async (filter) => {
        const data = await load(filter);
        const { builds, activity } = data;
        return {
          ...context(data),
          builds: builds.length,
          ios: builds.filter((b) => b.platform.toLowerCase() === "ios").length,
          android: builds.filter((b) => b.platform.toLowerCase() === "android")
            .length,
          operations: activity.length,
          ciRuns: activity.filter((row) => row.durationSeconds != null).length,
          ciSeconds: activity.reduce(
            (n, row) => n + (row.durationSeconds ?? 0),
            0,
          ),
          cacheReports: activity.filter((row) => row.cacheTasks != null).length,
          cacheHits: activity.reduce((n, row) => n + (row.cacheHits ?? 0), 0),
          cacheTasks: activity.reduce((n, row) => n + (row.cacheTasks ?? 0), 0),
          buildsReportingCache: builds.filter((row) => row.cache != null)
            .length,
          appleReports: data.apple?.length ?? 0,
          staleAppleReports:
            data.apple?.filter(
              (row) => Date.now() - row.checkedAt > 30 * 60_000,
            ).length ?? 0,
          failed: activity.filter((o) => o.state === "failed").length,
        };
      }),
    ],
  });
}

export class McpError extends Error {}

export async function runMcp(
  args: string[],
  dir: string,
  origin: string,
  host: Host,
) {
  const [command = "serve", profile = "default"] = args;
  if (
    args.length > 2 ||
    !["login", "logout", "status", "serve"].includes(command) ||
    !/^[a-z0-9][a-z0-9_-]{0,47}$/.test(profile)
  )
    throw new McpError("Usage: hu mcp login|status|serve|logout [profile]");
  const file = join(dir, "mcp-" + profile + ".json");
  async function send(
    proof: string,
    action: string,
    issued?: number,
    filter?: Filter,
  ) {
    const response = await host.fetch(origin + "/api/auth/mcp", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + proof,
      },
      body: JSON.stringify({
        action,
        issued,
        organization: filter?.organization,
        project: filter?.project,
      }),
    });
    if (!response.ok) {
      if (action === "exchange" && response.status === 403) return null;
      throw new McpError(
        "MCP access unavailable. Check your project grant and run hu mcp login again.",
      );
    }
    return (await response.json()) as unknown;
  }
  const loginMessage =
    "Run hu mcp login " + profile + " to authorize this connection.";
  function readSession() {
    if (!existsSync(file)) throw new McpError(loginMessage);
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.mode & 0o077)
      throw new McpError("Keep the MCP connection file private (0600).");
    const session = stored.parse(JSON.parse(readFileSync(file, "utf8")));
    if (session.origin !== origin)
      throw new McpError(
        "The configured console changed. Revoke the old connection in its settings and use a new profile.",
      );
    return session;
  }
  if (command === "login") {
    if (existsSync(file)) {
      if (readSession().expires > host.now())
        throw new McpError(
          "This profile is in use. Run hu mcp logout " + profile + " first.",
        );
      unlinkSync(file);
    }
    const proof = "hu_mcp_" + randomBytes(32).toString("hex");
    const issued = host.now();
    const code =
      issued +
      "-" +
      createHash("sha256")
        .update("pair:" + issued + ":" + proof)
        .digest("hex")
        .slice(0, 32);
    host.print(
      "Open " +
        origin +
        "/projects?settings=mcp\nChoose Project, Organization or Global and enter this code within three minutes. Do not share it.\n" +
        code,
    );
    while (host.now() < issued + 180000) {
      await host.wait(2500);
      if (host.now() >= issued + 180000) break;
      const response = await send(proof, "exchange", issued);
      if (!response) continue;
      const grant = approved.parse(response);
      try {
        writeFileSync(
          file,
          JSON.stringify({ origin, token: proof, expires: grant.expires }),
          { flag: "wx", mode: 0o600 },
        );
      } catch {
        await send(proof, "logout").catch(() => null);
        throw new McpError(
          "Could not save this connection. Check your home directory and connected clients.",
        );
      }
      return grant;
    }
    throw new McpError("The MCP code expired. " + loginMessage);
  }
  const session = readSession();
  if (command === "logout") {
    await send(session.token, "logout");
    if (readSession().token === session.token) unlinkSync(file);
    return { signedOut: true };
  }
  // Pin this process to its original token. Replacing a profile cannot
  // silently move an already-running assistant to another project.
  async function load(filter?: Filter) {
    if (filter?.project && !filter.organization)
      throw new McpError("Select an organization and project using list_apps.");
    if (session.expires <= host.now()) throw new McpError(loginMessage);
    try {
      return projection.parse(
        await send(session.token, "read", undefined, filter),
      );
    } catch {
      throw new McpError(
        "This connection or project is unavailable. Check access and reconnect.",
      );
    }
  }
  const data = await load();
  if (command === "status")
    return "project" in data
      ? data.project
      : { scope: data.scope, expires: data.expires, apps: data.apps };
  serveMCPStdio(createLiveServer(load));
}
