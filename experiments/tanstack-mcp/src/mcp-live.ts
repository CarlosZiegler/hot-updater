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
const approved = z.object({ project: z.string(), expires: z.number() });
const stored = z.strictObject({
  origin: z.string(),
  token,
  expires: z.number(),
});
const projection = z.object({
  asOf: z.iso.datetime(),
  project: z.object({
    name: z.string(),
    slug: z.string(),
    expires: z.number(),
  }),
  builds: z
    .array(
      z.object({
        version: z.string(),
        platform: z.string(),
        channel: z.string(),
        source: z.string(),
        created: z.number(),
        cache: z.string().nullable(),
      }),
    )
    .max(100),
  activity: z
    .array(
      z.object({ action: z.string(), state: z.string(), created: z.number() }),
    )
    .max(100),
});
type Projection = z.infer<typeof projection>;

const metadata = { annotations: { readOnlyHint: true, openWorldHint: false } };
const filters = z.strictObject({
  limit: z.number().int().min(1).max(100).default(10),
});

export function createLiveServer(load: () => Promise<Projection>) {
  return createMCPServer({
    name: "hot-updater-project",
    version: "0.1.0",
    tools: [
      toolDefinition({
        name: "list_apps",
        description: "Show the only project authorized for this connection.",
        inputSchema: z.strictObject({}),
        metadata,
      }).server(async () => {
        const { asOf, project } = await load();
        return { asOf, apps: [project] };
      }),
      toolDefinition({
        name: "list_native_builds",
        description:
          "List the project's latest recorded builds. Source window is the most recent 100 builds.",
        inputSchema: filters,
        metadata,
      }).server(async ({ limit }) => {
        const { asOf, project, builds } = await load();
        return { asOf, project, builds: builds.slice(0, limit) };
      }),
      toolDefinition({
        name: "list_activity",
        description:
          "Read recent operation outcomes. Completion of a local command does not indicate store approval.",
        inputSchema: filters,
        metadata,
      }).server(async ({ limit }) => {
        const { asOf, project, activity } = await load();
        return { asOf, project, activity: activity.slice(0, limit) };
      }),
      toolDefinition({
        name: "list_submissions",
        description:
          "Find recorded submit operations among the last 100 operations. This does not contact app stores.",
        inputSchema: filters,
        metadata,
      }).server(async ({ limit }) => {
        const { asOf, project, activity } = await load();
        return {
          asOf,
          project,
          submissions: activity
            .filter((row) => row.action === "submit")
            .slice(0, limit),
        };
      }),
      toolDefinition({
        name: "get_insights",
        description:
          "Count builds, platforms and failed operations in the last 100 recorded builds and 100 operations.",
        inputSchema: z.strictObject({}),
        metadata,
      }).server(async () => {
        const { asOf, project, builds, activity } = await load();
        return {
          asOf,
          project,
          builds: builds.length,
          ios: builds.filter((b) => b.platform.toLowerCase() === "ios").length,
          android: builds.filter((b) => b.platform.toLowerCase() === "android")
            .length,
          operations: activity.length,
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
  async function send(proof: string, action: string, issued?: number) {
    const response = await host.fetch(origin + "/api/auth/mcp", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + proof,
      },
      body: JSON.stringify({ action, issued }),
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
        "/projects?settings=mcp\nSelect one project and enter this code within three minutes. Do not share it.\n" +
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
  async function load() {
    if (session.expires <= host.now()) throw new McpError(loginMessage);
    try {
      return projection.parse(await send(session.token, "read"));
    } catch {
      throw new McpError(
        "This project connection is unavailable. Check access and reconnect.",
      );
    }
  }
  const { project } = await load();
  if (command === "status") return project;
  serveMCPStdio(createLiveServer(load));
}
